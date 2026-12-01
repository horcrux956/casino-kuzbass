// Кости (покер на пяти кубиках): против ботов и против людей.
import { db, save } from './store.js';
import { GameError, uid, log, nick, crownGameResult } from './game.js';
import { E } from './effects.js';

const fail = m => { throw new GameError(m); };
const d6 = () => 1 + Math.floor(Math.random() * 6);
const roll5 = () => Array.from({ length: 5 }, d6);

export const BOTS = {
  guest: { n: 'Гость', lvl: 'лёгкий', min: 5 },
  regular: { n: 'Завсегдатай', lvl: 'средний', min: 10 },
  cheat: { n: 'Шулер', lvl: 'сложный', min: 20 }
};
export const PVP_MIN = 20;
export const HANDS = ['Без комбинации', 'Пара', 'Две пары', 'Тройка', 'Малый стрит', 'Большой стрит', 'Фулл-хаус', 'Каре', 'Покер'];

export function evalHand(d) {
  const c = {}; d.forEach(v => c[v] = (c[v] || 0) + 1);
  const g = Object.entries(c).map(([v, n]) => [n, +v]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const n = g.map(x => x[0]), s = [...d].sort().join('');
  let r = 0;
  if (n[0] === 5) r = 8; else if (n[0] === 4) r = 7; else if (n[0] === 3 && n[1] === 2) r = 6;
  else if (s === '23456') r = 5; else if (s === '12345') r = 4; else if (n[0] === 3) r = 3;
  else if (n[0] === 2 && n[1] === 2) r = 2; else if (n[0] === 2) r = 1;
  return { r, name: HANDS[r], key: [r, ...g.map(x => x[1])] };
}
function cmp(a, b) { for (let i = 0; i < Math.max(a.key.length, b.key.length); i++) { const x = (a.key[i] || 0) - (b.key[i] || 0); if (x) return x; } return 0; }

function botKeep(d, kind) {
  if (kind === 'guest') return d.map(() => Math.random() < 0.5);
  const h = evalHand(d);
  if (h.r >= 4) return d.map(() => true);
  const c = {}; d.forEach(v => c[v] = (c[v] || 0) + 1);
  let keep = d.map(v => c[v] >= 2);
  if (!keep.some(Boolean)) {
    const s = new Set(d);
    const run = [2, 3, 4, 5, 6].filter(v => s.has(v)).length >= 4 ? [2, 3, 4, 5, 6] : [1, 2, 3, 4, 5].filter(v => s.has(v)).length >= 4 ? [1, 2, 3, 4, 5] : null;
    const used = new Set();
    if (run) keep = d.map(v => run.includes(v) && !used.has(v) && used.add(v));
    else { const hi = Math.max(...d); let k = false; keep = d.map(v => v === hi && !k && (k = true)); }
  }
  return keep;
}
function rerollWith(d, keep, cheat) {
  const out = d.map((v, i) => keep[i] ? v : d6());
  if (cheat && Math.random() < 0.25) {
    const c = {}; out.forEach(v => c[v] = (c[v] || 0) + 1);
    const best = +Object.entries(c).sort((a, b) => b[1] - a[1])[0][0];
    const i = out.findIndex((v, j) => !keep[j] && v !== best);
    if (i >= 0) out[i] = best;
  }
  return out;
}

const tables = new Map();

function pub(t, me) {
  const seat = t.seats.findIndex(s => s.uid === me);
  return {
    id: t.id, kind: t.kind, bot: t.bot, stake: t.stake, bank: t.stake * 2, mode: t.mode, phase: t.phase, me: seat,
    seats: t.seats.map(s => ({ uid: s.uid, name: s.uid ? nick(s.uid) : (t.kind === 'bot' ? BOTS[t.bot].n : 'Ждём соперника'), dice: s.dice, hand: s.dice ? evalHand(s.dice).name : null, ready: !!s.ready, kept: t.phase === 'done' ? s.keep : null })),
    result: t.result, invite: t.invite || null, ts: t.ts
  };
}

export function state(p) {
  const mine = [...tables.values()].filter(t => t.seats.some(s => s.uid === p.id) && !(t.phase === 'done' && Date.now() - t.ts > 600e3));
  const invites = [...tables.values()].filter(t => t.phase === 'wait' && t.invite === p.id).map(t => ({ id: t.id, from: nick(t.seats[0].uid), stake: t.stake }));
  const open = [...tables.values()].filter(t => t.phase === 'wait' && !t.invite && t.seats[0].uid !== p.id).map(t => ({ id: t.id, from: nick(t.seats[0].uid), stake: t.stake }));
  const cur = mine.sort((a, b) => b.ts - a.ts)[0];
  return { table: cur ? pub(cur, p.id) : null, invites, open, bots: BOTS, pvpMin: PVP_MIN };
}

function pay(p, n, why) { p.coins += n; log(p, `${n > 0 ? '+' : ''}${n} монет: ${why}`, n > 0 ? 'good' : n < 0 ? 'bad' : 'info'); }

export function vsBot(p, bot, stake, euid) {
  for (const t of tables.values()) if (t.phase !== 'done' && t.seats.some(s => s.uid === p.id)) fail('Сначала доиграйте текущую партию.');
  let mode = 'coins';
  if (euid) {
    const card = p.effects.find(e => e.uid === euid && E[e.id].mg === 'poker');
    if (!card) fail('Эффект не найден.');
    mode = 'crowns'; bot = ['guest', 'regular', 'cheat'][Math.floor(Math.random() * 3)]; stake = 0;
  } else {
    if (!BOTS[bot]) fail('Нет такого соперника.');
    stake = Math.floor(Number(stake));
    if (!(stake >= BOTS[bot].min)) fail(`Ставка от ${BOTS[bot].min} монет.`);
    if (stake > 1000) fail('Ставка до 1000 монет.');
    if (p.coins < stake) fail('Не хватает монет.');
    p.coins -= stake;
  }
  const t = { id: uid(), kind: 'bot', bot, stake, mode, euid: euid || null, phase: 'reroll', ts: Date.now(), seats: [{ uid: p.id, dice: roll5() }, { uid: null, dice: roll5() }] };
  tables.set(t.id, t); save();
  return pub(t, p.id);
}

export function createPvp(p, stake, inviteUid) {
  for (const t of tables.values()) if (t.phase !== 'done' && t.seats.some(s => s.uid === p.id)) fail('Сначала доиграйте или отмените текущую партию.');
  stake = Math.floor(Number(stake));
  if (!(stake >= PVP_MIN)) fail(`Ставка от ${PVP_MIN} монет.`);
  if (p.coins < stake) fail('Не хватает монет.');
  if (inviteUid && (!db.players[inviteUid] || inviteUid === p.id)) fail('Выберите друга.');
  // случайный соперник: подсесть к открытому столу с той же ставкой
  if (!inviteUid) {
    const open = [...tables.values()].find(t => t.phase === 'wait' && !t.invite && t.stake === stake && t.seats[0].uid !== p.id);
    if (open) return join(p, open.id);
  }
  p.coins -= stake;
  const t = { id: uid(), kind: 'pvp', stake, mode: 'coins', phase: 'wait', invite: inviteUid || null, ts: Date.now(), seats: [{ uid: p.id, dice: null }, { uid: null, dice: null }] };
  tables.set(t.id, t); save();
  return pub(t, p.id);
}

export function join(p, id) {
  const t = tables.get(id);
  if (!t || t.phase !== 'wait') fail('Стол уже занят или закрыт.');
  if (t.invite && t.invite !== p.id) fail('Этот стол ждёт другого игрока.');
  if (t.seats[0].uid === p.id) fail('Это ваш стол.');
  if (p.coins < t.stake) fail('Не хватает монет.');
  p.coins -= t.stake;
  t.seats[1].uid = p.id;
  t.seats.forEach(s => s.dice = roll5());
  t.phase = 'reroll'; t.ts = Date.now(); t.deadline = Date.now() + 120e3;
  save();
  return pub(t, p.id);
}

export function cancel(p, id) {
  const t = tables.get(id);
  if (!t) fail('Стол не найден.');
  if (t.phase === 'wait' && t.seats[0].uid === p.id) { pay(p, t.stake, 'стол отменён, ставка возвращена'); t.phase = 'done'; t.result = { cancelled: true }; save(); return; }
  if (t.phase === 'wait' && t.invite === p.id) { const host = db.players[t.seats[0].uid]; if (host) pay(host, t.stake, `${p.nick} отказался, ставка возвращена`); t.phase = 'done'; t.result = { cancelled: true }; save(); return; }
  if (t.phase === 'done') { tables.delete(id); return; }
  fail('Партию уже не отменить.');
}

export function reroll(p, id, keep) {
  const t = tables.get(id);
  if (!t || t.phase !== 'reroll') fail('Сейчас нельзя перебрасывать.');
  const seat = t.seats.find(s => s.uid === p.id);
  if (!seat || seat.ready) fail('Вы уже сделали ход.');
  seat.keep = Array.from({ length: 5 }, (_, i) => !!(keep && keep[i]));
  seat.ready = true;
  if (t.kind === 'bot') {
    const b = t.seats[1]; b.keep = botKeep(b.dice, t.bot); b.ready = true;
  }
  if (t.seats.every(s => s.ready)) resolve(t);
  save();
  return pub(t, p.id);
}

export function tick() {
  for (const t of tables.values()) {
    if (t.phase === 'reroll' && t.kind === 'pvp' && t.deadline && Date.now() > t.deadline) {
      t.seats.forEach(s => { if (!s.ready) { s.keep = [1, 1, 1, 1, 1].map(Boolean); s.ready = true; } });
      resolve(t); save();
    }
    if (t.phase === 'done' && Date.now() - t.ts > 3600e3) tables.delete(t.id);
  }
}

function resolve(t) {
  t.seats.forEach((s, i) => { s.dice = rerollWith(s.dice, s.keep, t.kind === 'bot' && i === 1 && t.bot === 'cheat'); });
  const a = evalHand(t.seats[0].dice), b = evalHand(t.seats[1].dice), c = cmp(a, b);
  const win = c > 0 ? 0 : c < 0 ? 1 : -1;
  t.phase = 'done'; t.ts = Date.now();
  t.result = { win, hands: [a.name, b.name] };
  const p0 = db.players[t.seats[0].uid];
  if (t.mode === 'crowns') {
    t.result.crowns = crownGameResult(p0, t.euid, win === 0 ? 3 : win === 1 ? -3 : 0);
    return;
  }
  const bank = t.stake * 2;
  t.seats.forEach((s, i) => {
    const p = s.uid && db.players[s.uid];
    if (!p) return;
    const opp = t.kind === 'bot' ? BOTS[t.bot].n : nick(t.seats[1 - i].uid);
    if (win === -1) pay(p, t.stake, `кости: ничья с ${opp}`);
    else if (win === i) pay(p, bank, `кости: победа над ${opp} (${t.result.hands[i]})`);
    else log(p, `Кости: поражение от ${opp}, ставка ${t.stake} сгорела`, 'bad');
  });
}
