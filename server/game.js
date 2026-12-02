import crypto from 'crypto';
import { db, save } from './store.js';
import { EFFECTS, E, CATEGORIES, CROWN_TABLES } from './effects.js';

export const cfg = () => db.config;
export const uid = () => crypto.randomBytes(6).toString('hex');
const rnd = arr => arr[Math.floor(Math.random() * arr.length)];
const H = 3600e3;

export class GameError extends Error {}
const fail = m => { throw new GameError(m); };

/* ---------------- время и сутки ---------------- */
function ymdIn(ts) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: cfg().tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
  return f.format(new Date(ts));
}
export function dayKey(ts = Date.now()) { return ymdIn(ts - (cfg().resetHour || 0) * H); }
export const eventOver = () => !!cfg().endAt && Date.now() > new Date(cfg().endAt).getTime();

/* ---------------- игроки ---------------- */
export function newPlayer(id, nick) {
  return {
    id, nick, links: {}, joined: Date.now(),
    crowns: 0, coins: cfg().startCoins,
    rolls: { normal: 0, charged: 0, vile: 0 },
    phase: 'pick', game: null, games: [], past: [],
    effects: [], turnNeg: [], streak: 0, done: 0, drops: 0, playedMs: 0,
    rollStats: { good: 0, bad: 0, neu: 0 },
    vileDay: { key: '', count: 0 },
    lastRoll: null, pending: null, turnDoneAt: 0,
    cosm: { owned: [], color: '', frame: '', title: '', portrait: '', backdrop: '' },
    daily: { key: '', c: {} },
    log: []
  };
}
export const P = id => db.players[id] || fail('Участник не найден');
export const nick = id => (db.players[id] && db.players[id].nick) || 'Незнакомец';

export function log(p, t, kind = 'info') {
  p.log.unshift({ ts: Date.now(), t, kind });
  if (p.log.length > 400) p.log.length = 400;
}
function feed(t) { db.feed.unshift({ ts: Date.now(), t }); if (db.feed.length > 300) db.feed.length = 300; }
function crowns(p, n, why) {
  if (!n) return;
  p.crowns += n;
  log(p, `${n > 0 ? '+' : ''}${n} ${plural(n, 'крона', 'кроны', 'крон')}: ${why}`, n > 0 ? 'good' : 'bad');
}
export function plural(n, a, b, c) { const m = Math.abs(n) % 100, l = m % 10; return m > 10 && m < 20 ? c : l > 1 && l < 5 ? b : l === 1 ? a : c; }

export function ranking() {
  return Object.values(db.players).sort((a, b) => b.crowns - a.crowns || b.done - a.done || a.joined - b.joined);
}
export function placeOf(id) { return ranking().findIndex(p => p.id === id) + 1; }

/* ---------------- цена игры ---------------- */
export function basePrice(h) { return Math.max(5, Math.round(cfg().priceK * h + cfg().priceB)); }
export function timeFactor(playedH, h) { return h > 0 ? Math.min(1, Math.max(0, playedH / h)) ** 0.45 : 1; }
export function playMs(g) { return g ? (g.accMs || 0) + (g.runSince ? Date.now() - g.runSince : 0) : 0; }

const has = (p, id) => p.effects.find(e => e.id === id);
const take = (p, id) => { const i = p.effects.findIndex(e => e.id === id); if (i < 0) return null; return p.effects.splice(i, 1)[0]; };
const removeUid = (p, u) => { const i = p.effects.findIndex(e => e.uid === u); if (i >= 0) p.effects.splice(i, 1); };
const activeGlobals = () => db.globals.active.filter(g => g.until > Date.now());
const globalOn = id => activeGlobals().find(g => g.id === id);

// Подсчёт крон за прохождение. Возвращает {total, lines}
export function settle(p, g, playedMs, opts = {}) {
  const lines = [];
  if (g.movie) return { total: 20, lines: [['Просмотр', 20]] };
  const h = g.hltbH, playedH = playedMs / H;
  const year = g.year || 0;
  const greed = !!has(p, 'x_greed');
  let base = g.price;
  lines.push(['Стоимость игры', base]);

  // Какие бонусы-источники сработают
  const src = [];
  const petri = has(p, 'p_petri'); if (petri) src.push('petri');
  const oil = p.effects.find(e => e.id === 'p_oil' && e.armed); if (oil) src.push('oil');
  const pers = has(p, 'p_personal');
  const ev = new Set(activeGlobals().map(x => x.id));
  if (pers && pers.data && pers.data.ev) ev.add(pers.data.ev);
  if (ev.has('g_short') && h < 8) src.push('g_short');
  if (ev.has('g_oldies') && year > 0 && year < 2012) src.push('g_oldies');
  if (ev.has('g_rave') && year >= 2012) src.push('g_rave');
  if (ev.has('g_theme') && opts.themeOk) src.push('g_theme');
  // Северный ветер гасит один случайный бонус
  if (has(p, 'v_north')) {
    const live = src.filter(s => !greed || s === 'petri' || s === 'oil');
    if (live.length) { const off = rnd(live); src.splice(src.indexOf(off), 1); lines.push([`Северный ветер погасил: ${srcName(off)}`, 0]); }
  }
  const sign = greed ? -1 : 1;

  let mult = 1;
  if (src.includes('petri')) { const k = petri.up ? 0.5 : 0.25; mult += k; lines.push([`Зелье Петри ×${1 + k}`, null]); }
  if (has(p, 'x_overload')) { mult -= 0.25; lines.push(['Перегруз ×0.75', null]); }
  if (has(p, 'v_half')) { mult -= 0.25; lines.push(['Половинчатый ×0.75', null]); }
  base = base * Math.max(0.1, mult);

  const f = timeFactor(playedH, h);
  let val = base * f;
  if (f < 1) lines.push([`Пройдено быстрее HLTB: ×${f.toFixed(2)}`, null]);

  if (src.includes('g_short')) { val += 7 * sign; lines.push(['Эпидемия коротышей' + (greed ? ' (покаяние)' : ''), 7 * sign]); }
  if (has(p, 'v_tax')) { val -= 6; lines.push(['Ведьмачий налог', -6]); }

  let pct = 0;
  if (src.includes('oil')) { const k = oil.up ? 25 : 15; pct += k; lines.push([`Масло против чудовищ +${k}%`, null]); }
  if (src.includes('g_oldies')) { pct += 15 * sign; lines.push([`Стариковский беспредел ${sign > 0 ? '+' : '−'}15%`, null]); }
  if (src.includes('g_rave')) { pct += 10 * sign; lines.push([`Молодёжный рейв ${sign > 0 ? '+' : '−'}10%`, null]); }
  if (src.includes('g_theme')) { pct += 10 * sign; lines.push([`Тематическая лихорадка ${sign > 0 ? '+' : '−'}10%`, null]); }
  val = val * (1 + pct / 100);

  if (val > 0 && has(p, 'x_horseshoe') && playedH < h - 3) {
    const loss = Math.min(10, val * 0.2); val -= loss; lines.push(['Ржавая подкова', -Math.round(loss)]);
  }
  return { total: Math.round(val), lines };
}
function srcName(s) { return { petri: 'Зелье Петри', oil: 'Масло против чудовищ', g_short: 'Эпидемия коротышей', g_oldies: 'Стариковский беспредел', g_rave: 'Молодёжный рейв', g_theme: 'Тематическая лихорадка' }[s] || s; }

/* ---------------- ход: игра ---------------- */
export function gameKey(t) { return String(t || '').toLowerCase().replace(/[^a-zа-яё0-9]+/gi, ' ').trim(); }

export function startGame(p, info) {
  if (eventOver()) fail('Ивент завершён.');
  if (p.phase !== 'pick') fail(p.phase === 'rolling' ? 'Сначала бросьте все кости и завершите ход.' : 'У вас уже есть текущая игра.');
  const title = String(info.title || '').trim().slice(0, 120);
  if (!title) fail('Укажите игру.');
  const movie = !!info.movie;
  if (movie) { if (!take(p, 'p_ticket')) fail('Нужен «Билет на Новиградское представление».'); }
  const h = movie ? 0 : Number(info.hltbH);
  if (!movie && !(h > 0 && h < 1000)) fail('Не удалось определить время HLTB.');
  const year = Number(info.year) || 0;
  if (!movie) {
    const old = has(p, 'n_old'), young = has(p, 'n_young');
    if (old && year && year > 2011) fail('На вас «Старческие бредни Весемира»: нужна игра до 2012 года.');
    if (young && year && year < 2012) fail('На вас «На вайбе юной Цири»: нужна игра с 2012 года.');
    if (old) take(p, 'n_old');
    if (young) take(p, 'n_young');
    const pers = has(p, 'p_personal');
    if (pers && !(pers.data && pers.data.ev)) {
      const ev = rnd(['g_short', 'g_oldies', 'g_rave', 'g_theme']);
      pers.data = { ev, cat: ev === 'g_theme' ? rnd(CATEGORIES) : null };
      log(p, `Личное событие: «${E[ev].n}»${pers.data.cat ? ' (' + pers.data.cat + ')' : ''}`);
    }
  }
  const key = gameKey(title);
  if (!movie && p.games.some(x => x.key === key)) fail('Эту игру вы уже брали на этом ивенте.');
  if (!movie && (p.past || []).some(x => x.key === key && x.result === 'done')) fail('Эту игру вы уже проходили на прошлом сезоне.');
  const champ = db.champions[key];
  p.game = {
    key, title, movie, cover: String(info.cover || '').slice(0, 500), hltbH: h, year,
    steamId: info.steamId || null, hltbId: info.hltbId || null,
    price: movie ? 20 : basePrice(h), startedAt: Date.now(), accMs: 0, runSince: null,
    donCoins: 0, donNext: cfg().rollBase, donRolls: 0, donors: {},
    challenge: !movie && champ && champ.uid !== p.id ? { uid: champ.uid, ms: champ.ms, champPlace: placeOf(champ.uid), myPlace: placeOf(p.id) } : null
  };
  p.phase = 'playing';
  log(p, movie ? `Начал просмотр «${title}»` : `Начал игру «${title}» (HLTB ${fmtH(h)}, до ${p.game.price} крон)`);
  feed(`${p.nick} ${movie ? 'смотрит' : 'начал'} «${title}»`);
  save();
}
export function fmtH(h) { const m = Math.round(h * 60); return `${Math.floor(m / 60)}ч ${m % 60}м`; }

export function toggleTimer(p) {
  const g = p.game; if (!g || p.phase !== 'playing') fail('Нет текущей игры.');
  if (g.runSince) { g.accMs += Date.now() - g.runSince; g.runSince = null; }
  else g.runSince = Date.now();
  save();
}
function stopTimer(g) { if (g.runSince) { g.accMs += Date.now() - g.runSince; g.runSince = null; } }

const END_OF_GAME = ['p_petri', 'p_personal', 'x_overload', 'x_greed', 'x_fisstech', 'v_tax', 'v_half', 'v_north'];
function consumeGameEnd(p, completed) {
  for (const id of END_OF_GAME) while (take(p, id));
  const oil = p.effects.find(e => e.id === 'p_oil' && e.armed); if (oil) removeUid(p, oil.uid);
  if (completed) for (const id of ['x_horseshoe', 'x_agony', 'x_lostdice', 'v_mug']) while (take(p, id));
}

export function finishGame(p, { rating, review, themeOk }) {
  const g = p.game; if (!g || p.phase !== 'playing') fail('Нет текущей игры.');
  stopTimer(g);
  const ms = g.accMs, playedH = ms / H;
  const res = settle(p, g, ms, { themeOk: !!themeOk });
  const completionCrowns = res.total;
  const balanceBefore = p.crowns;
  crowns(p, completionCrowns, `прохождение «${g.title}»`);

  // Агония
  if (!g.movie && has(p, 'x_agony')) { const a = g.hltbH <= 10 ? 3 : g.hltbH <= 20 ? 6 : 9; crowns(p, -a, 'Агония'); res.lines.push(['Агония', -a]); }
  // Ведьмачий налог: отправителю +3
  for (const e of p.effects.filter(e => e.id === 'v_tax' && e.from && db.players[e.from])) crowns(db.players[e.from], 3, `Ведьмачий налог с ${p.nick}`);

  // Заряженные броски
  let ch = globalOn('g_charged') ? 2 : 1;
  if (!g.movie) { const x = Math.min(playedH, g.hltbH); if (x >= 15) ch += 1 + Math.floor((x - 15) / 10); }
  const med = has(p, 'n_meditation'); if (med && !(med.data && med.data.chargedDone)) { ch += 1; med.data = { ...(med.data || {}), chargedDone: true }; }
  if (has(p, 'x_lostdice')) ch -= 1;
  if (has(p, 'v_mug')) ch -= 1;
  ch = Math.max(0, ch);
  p.rolls.charged += ch;
  addEndRolls(p, g, playedH);

  // Стрик и гнусные
  p.streak += 1; p.done += 1;
  if (p.streak >= 3) { p.streak -= 3; p.rolls.vile += 1; log(p, '+1 бросок гнусных костей за 3 прохождения подряд', 'good'); }

  // Рыцарский турнир
  let knight = null;
  if (!g.movie) knight = tournament(p, g, ms, res);
  res.total = p.crowns - balanceBefore;

  p.playedMs += ms;
  p.games.unshift({
    key: g.key, title: g.title, cover: g.cover, hltbH: g.hltbH, hltbId: g.hltbId, year: g.year, steamId: g.steamId, movie: g.movie,
    price: g.price, ms, result: 'done', crowns: res.total, completionCrowns, lines: res.lines, knight,
    rating: clampRating(rating), review: String(review || '').slice(0, 2000), ts: Date.now()
  });
  consumeGameEnd(p, true);
  p.game = null; p.phase = 'rolling';
  log(p, `Прошёл «${g.title}»: заряженных бросков ${ch}`, 'good');
  feed(`${p.nick} прошёл «${g.title}» · ${res.total > 0 ? '+' : ''}${res.total} крон`);
  save();
  return res;
}
function clampRating(r) { const n = Math.round(Number(r) * 2) / 2; return n >= 0 && n <= 10 ? n : null; }

function addEndRolls(p, g, playedH) {
  const t = g.movie ? 0 : Math.floor(playedH / (cfg().rollEveryH || 2));
  const n = t + (g.donRolls || 0);
  p.rolls.normal += n;
  if (n) log(p, `Обычных бросков за игру: ${n} (время ${t}, от друзей ${g.donRolls || 0})`);
}

function tournament(p, g, ms, res) {
  const key = g.key, champ = db.champions[key];
  if (!champ || champ.uid === p.id || !db.players[champ.uid]) {
    if (!champ || ms < champ.ms || !db.players[champ.uid]) db.champions[key] = { uid: p.id, ms, title: g.title };
    return { champ: p.id, ms: db.champions[key].ms };
  }
  const amount = Math.min(15, Math.round(g.price * 0.3));
  const other = db.players[champ.uid];
  const c = g.challenge || { champPlace: placeOf(champ.uid), myPlace: placeOf(p.id) };
  if (ms < champ.ms) {
    db.champions[key] = { uid: p.id, ms, title: g.title };
    if (c.champPlace - c.myPlace < 5) {
      crowns(p, amount, `рыцарский турнир против ${other.nick}`); crowns(other, -amount, `рыцарский турнир: ${p.nick} прошёл «${g.title}» быстрее`);
      res.lines.push([`Рыцарский турнир: победа над ${other.nick}`, amount]);
    } else res.lines.push([`Рыцарский турнир: вы новый чемпион`, 0]);
  } else if (c.myPlace - c.champPlace < 5) {
    crowns(p, -amount, `рыцарский турнир: ${other.nick} быстрее`); crowns(other, amount, `рыцарский турнир: защитил «${g.title}» от ${p.nick}`);
    res.lines.push([`Рыцарский турнир: поражение от ${other.nick}`, -amount]);
  }
  return { champ: db.champions[key].uid, ms: db.champions[key].ms };
}

export function dropGame(p, { review }) {
  const g = p.game; if (!g || p.phase !== 'playing') fail('Нет текущей игры.');
  stopTimer(g);
  if (!g.movie && g.accMs < H) { fail('Дроп разрешён только после часа игры по таймеру.'); }
  let pct = 0.5; const lines = [];
  if (!g.movie) {
    const bl = has(p, 'p_blizzard'), ch = has(p, 'x_cherry');
    if (bl && ch) { take(p, 'p_blizzard'); take(p, 'x_cherry'); lines.push(['Пурга и Черешня сгорели', null]); }
    else if (bl) { pct = bl.up ? 0.1 : 0.25; take(p, 'p_blizzard'); lines.push([`Пурга: ${pct * 100}%`, null]); }
    else if (ch) { pct = 1; take(p, 'x_cherry'); lines.push(['Черешня: 100%', null]); }
  }
  const loss = Math.round(g.price * pct);
  crowns(p, -loss, `дроп «${g.title}»`); lines.unshift(['Дроп', -loss]);
  addEndRolls(p, g, g.accMs / H);
  p.streak = 0; p.drops += 1; p.playedMs += g.accMs;
  p.games.unshift({ key: g.key, title: g.title, cover: g.cover, hltbH: g.hltbH, hltbId: g.hltbId, year: g.year, steamId: g.steamId, movie: g.movie, price: g.price, ms: g.accMs, result: 'drop', crowns: -loss, lines, rating: null, review: String(review || '').slice(0, 2000), ts: Date.now() });
  consumeGameEnd(p, false);
  p.game = null; p.phase = 'rolling';
  feed(`${p.nick} дропнул «${g.title}»`);
  save();
  return { loss };
}

export function endTurn(p) {
  if (p.phase !== 'rolling') fail('Сейчас нечего завершать.');
  const left = p.rolls.normal + p.rolls.charged + p.rolls.vile;
  if (left && !eventOver()) fail('Сначала бросьте все кости.');
  if (p.pending) fail('Сначала завершите выбор по эффекту.');
  if (left) { p.rolls = { normal: 0, charged: 0, vile: 0 }; log(p, 'Несброшенные кости сгорели: ивент завершён'); }
  p.phase = 'pick'; p.turnNeg = []; p.lastRoll = null; p.turnDoneAt = Date.now();
  save();
}

/* ---------------- «донаты» в шкалу ---------------- */
export function donate(from, to, coins) {
  coins = Math.floor(Number(coins));
  if (!(coins >= 1)) fail('Укажите сумму.');
  if (from.coins < coins) fail('Не хватает монет.');
  if (to.phase !== 'playing' || !to.game) fail('Шкала есть только у участника, который сейчас играет.');
  if (to.game.movie) fail('Во время просмотра шкала не работает.');
  from.coins -= coins;
  const g = to.game; g.donCoins += coins; g.donors[from.id] = (g.donors[from.id] || 0) + coins;
  let got = 0;
  while (g.donCoins >= g.donNext) { g.donCoins -= g.donNext; g.donNext += cfg().rollStep; g.donRolls++; got++; }
  log(to, `${from.id === to.id ? 'Вы' : from.nick} закинул в шкалу ${coins} монет${got ? `, +${got} ${plural(got, 'бросок', 'броска', 'бросков')}` : ''}`);
  if (from.id !== to.id) log(from, `Закинул ${coins} монет в шкалу ${to.nick}`);
  save();
  return got;
}

/* ---------------- гнусности ---------------- */
function vileLimit(p) { return cfg().vileLimit + p.effects.filter(e => e.id === 'x_mark' && e.until > Date.now()).length; }
export function vileToday(p) { return p.vileDay.key === dayKey() ? p.vileDay.count : 0; }
function bumpVile(p, n) { const k = dayKey(); if (p.vileDay.key !== k) p.vileDay = { key: k, count: 0 }; p.vileDay.count = Math.max(0, Math.min(vileLimit(p), p.vileDay.count + n)); }
export function canReceiveVile(p) { return vileToday(p) < vileLimit(p); }

function blockNegative(p, name) {
  const h = p.effects.find(e => e.id === 'p_honey' && e.armed);
  if (!h) return false;
  h.blocks = (h.blocks || 1) - 1;
  if (h.blocks <= 0) removeUid(p, h.uid);
  log(p, `Белый мёд заблокировал «${name}»`, 'good');
  return true;
}
function losePositive(p, all, why) {
  const pos = p.effects.filter(e => E[e.id] && E[e.id].k === 'pos');
  if (!pos.length) return 0;
  if (take(p, 'p_bear')) { log(p, `Доспех Школы Медведя спас эффекты от «${why}»`, 'good'); return 0; }
  const list = all ? pos : [rnd(pos)];
  for (const e of list) removeUid(p, e.uid);
  log(p, `${why}: потеряно ${list.map(e => '«' + E[e.id].n + '»').join(', ')}`, 'bad');
  return list.length;
}

export function receiveVile(target, effId, from, opts = {}) {
  const eff = E[effId];
  if (!opts.ignoreLimit && !canReceiveVile(target)) return { blocked: 'limit' };
  bumpVile(target, 1);
  const sender = from ? db.players[from] : null;
  const fromName = sender ? sender.nick : (opts.fromName || 'Неизвестный');
  if (blockNegative(target, eff.n)) return { blocked: 'honey' };
  if (effId === 'v_igni') losePositive(target, false, `Игни от ${fromName}`);
  else target.effects.push({ uid: uid(), id: effId, ts: Date.now(), from: from || null, fromName });
  log(target, `Гнусность «${eff.n}» от ${fromName}`, 'bad');
  return { ok: true };
}

/* ---------------- броски ---------------- */
const POS = EFFECTS.filter(e => e.k === 'pos'), NEU = EFFECTS.filter(e => e.k === 'neu'), NEG = EFFECTS.filter(e => e.k === 'neg'), VILE = EFFECTS.filter(e => e.k === 'vile');

function poolFor(p, kind) {
  const held = new Set(p.effects.map(e => e.id));
  const ok = e => e.rep || (e.k === 'neg' ? !p.turnNeg.includes(e.id) : !held.has(e.id));
  if (kind === 'charged') return POS.filter(ok);
  let pool = [...POS, ...NEU, ...NEG];
  const dis = has(p, 'v_discharged');
  const med = p.effects.find(e => e.id === 'n_meditation' && !(e.data && e.data.dischargeDone));
  if (dis || med) {
    pool = [...NEU, ...NEG];
    if (dis) take(p, 'v_discharged');
    else { med.data = { ...(med.data || {}), dischargeDone: true }; }
    log(p, 'Бросок без положительных эффектов');
  }
  return pool.filter(ok);
}

export function roll(p, kind, target) {
  if (p.pending) fail('Сначала завершите выбор по прошлому эффекту.');
  if (!['normal', 'charged', 'vile'].includes(kind)) fail('Неизвестные кости.');
  if (p.rolls[kind] <= 0) fail('Нет таких бросков.');
  if (p.phase === 'playing') fail('Кости бросаются после прохождения или дропа.');
  if (kind === 'charged' && p.rolls.normal > 0) fail('Сначала бросьте все обычные кости.');
  if (kind === 'vile' && (p.rolls.normal > 0 || p.rolls.charged > 0)) fail('Гнусные кости бросаются последними.');
  // Бич Катрионы: заряженные превращаются в гнусные в случайную цель
  if (kind === 'charged' && globalOn('g_katriona')) {
    const others = Object.values(db.players).filter(x => x.id !== p.id && canReceiveVile(x));
    p.rolls.charged--;
    if (!others.length) { log(p, 'Бич Катрионы: заряженный бросок сгорел — некуда кидать гнусность'); save(); return { kind, effect: null }; }
    const t = rnd(others), eff = rnd(VILE.filter(v => v.id !== 'v_doppler'));
    receiveVile(t, eff.id, p.id);
    log(p, `Бич Катрионы: заряженный бросок стал гнусностью «${eff.n}» в ${t.nick}`);
    p.lastRoll = { kind, id: eff.id, target: t.id, ts: Date.now() };
    save(); return { kind: 'vile', effect: eff.id, target: t.id, katriona: true };
  }
  if (kind === 'vile') {
    const t = db.players[target];
    if (!t || t.id === p.id) fail('Выберите, в кого кинуть гнусность.');
    if (!canReceiveVile(t)) fail(`У ${t.nick} уже лимит гнусностей на сегодня.`);
    p.rolls.vile--;
    const eff = rnd(VILE);
    let res;
    if (eff.id === 'v_doppler') {
      const opts = t.effects.filter(e => E[e.id] && E[e.id].k === 'pos').map(e => e.id);
      if (opts.length) p.pending = { type: 'doppler', target: t.id, options: [...new Set(opts)] };
      else log(p, `Зелье с кровью допплера: у ${t.nick} нет положительных эффектов`);
      res = { ok: true };
    } else res = receiveVile(t, eff.id, p.id);
    log(p, `Гнусность «${eff.n}» в ${t.nick}${res.blocked === 'honey' ? ' — заблокирована Белым мёдом' : ''}`);
    feed(`${p.nick} кинул гнусность «${eff.n}» в ${t.nick}`);
    p.lastRoll = { kind, id: eff.id, target: t.id, ts: Date.now() };
    save(); return { kind, effect: eff.id, target: t.id, blocked: res.blocked || null };
  }
  p.rolls[kind]--;
  const pool = poolFor(p, kind);
  const eff = rnd(pool.length ? pool : POS.filter(e => e.rep));
  const r = applyRolled(p, eff, kind === 'charged' ? 'Заряженные кости' : 'Обычные кости');
  p.lastRoll = { kind, id: eff.id, uid: r.uid || null, canReroll: !!eff.reroll && !r.blocked, ts: Date.now() };
  save();
  return { kind, effect: eff.id, ...r };
}

export function reroll(p) {
  const lr = p.lastRoll;
  if (!lr || !lr.canReroll) fail('Этот эффект нельзя перебросить.');
  if (lr.id === 'p_vilebones') p.rolls.vile = Math.max(0, p.rolls.vile - 1);
  else if (lr.uid) removeUid(p, lr.uid);
  log(p, `Отказ от «${E[lr.id].n}», переброс`);
  p.rolls[lr.kind]++;
  const pool = poolFor(p, lr.kind).filter(e => e.id !== lr.id);
  p.rolls[lr.kind]--;
  const eff = rnd(pool.length ? pool : POS.filter(e => e.rep));
  const r = applyRolled(p, eff, 'Переброс');
  p.lastRoll = { kind: lr.kind, id: eff.id, uid: r.uid || null, canReroll: false, ts: Date.now() };
  save();
  return { kind: lr.kind, effect: eff.id, ...r };
}

const ALCH = ['p_thunder', 'p_blizzard', 'p_honey', 'p_oil', 'p_petri'];
function tryAlchemy(p) {
  const al = has(p, 'p_alchemy'); if (!al) return;
  const cand = p.effects.filter(e => ALCH.includes(e.id) && !e.up);
  if (!cand.length) return;
  const e = rnd(cand); e.up = true;
  if (e.id === 'p_honey' && e.armed) e.blocks = 2;
  take(p, 'p_alchemy');
  log(p, `Продвинутая алхимия улучшила «${E[e.id].n}»`, 'good');
}

function applyRolled(p, eff, src) {
  const k = eff.k;
  p.rollStats[k === 'pos' ? 'good' : k === 'neg' ? 'bad' : 'neu']++;
  if (k === 'neg') { p.turnNeg.push(eff.id); if (blockNegative(p, eff.n)) return { blocked: true }; }
  log(p, `${src}: «${eff.n}»`, k === 'pos' ? 'good' : k === 'neg' ? 'bad' : 'info');
  const out = {};
  switch (eff.id) {
    case 'p_monster': crowns(p, 4, eff.n); break;
    case 'p_ghoul': crowns(p, 2, eff.n); break;
    case 'x_cow': crowns(p, -3, eff.n); break;
    case 'p_place': crowns(p, placeOf(p.id), eff.n); break;
    case 'p_vampire': {
      const others = Object.values(db.players).filter(x => x.id !== p.id);
      if (others.length) { const o = rnd(others); const n = o.effects.filter(e => E[e.id] && E[e.id].k === 'pos').length; out.note = `${o.nick}: ${n}`; crowns(p, n, `${eff.n} (${o.nick})`); }
      break;
    }
    case 'p_quen': bumpVile(p, 2); break;
    case 'x_naked': { const k2 = dayKey(); p.vileDay = { key: k2, count: 0 }; break; }
    case 'p_vilebones': p.rolls.vile += 1; break;
    case 'n_deal': {
      const pos = p.effects.filter(e => E[e.id] && E[e.id].k === 'pos').length;
      const neg = p.effects.filter(e => E[e.id] && (E[e.id].k === 'neg' || E[e.id].k === 'vile')).length;
      crowns(p, neg - pos, eff.n); break;
    }
    case 'n_elixir': {
      if (p.effects.length) { const e = rnd(p.effects); removeUid(p, e.uid); out.note = `снят «${E[e.id].n}»`; log(p, `Неизвестный эликсир снял «${E[e.id].n}»`); }
      break;
    }
    case 'x_taxes': { const n = Math.floor(p.rolls.normal / 3); crowns(p, -n, eff.n); break; }
    case 'x_vasya': { const v = rnd(VILE.filter(x => x.id !== 'v_doppler')); receiveVile(p, v.id, p.id, { ignoreLimit: true }); out.note = `«${v.n}»`; break; }
    case 'x_leprosy': losePositive(p, true, eff.n); break;
    case 'x_plague': losePositive(p, false, eff.n); break;
    case 'p_honey': {
      const negs = p.effects.filter(e => E[e.id] && (E[e.id].k === 'neg' || E[e.id].k === 'vile'));
      if (negs.length) { const e = rnd(negs); removeUid(p, e.uid); out.note = `снят «${E[e.id].n}»`; log(p, `Белый мёд снял «${E[e.id].n}»`, 'good'); }
      else { const card = { uid: uid(), id: eff.id, ts: Date.now(), armed: true, blocks: 1 }; p.effects.push(card); out.uid = card.uid; tryAlchemy(p); }
      break;
    }
    default: {
      if (eff.use === 'instant') break;
      const card = { uid: uid(), id: eff.id, ts: Date.now() };
      if (eff.id === 'n_theme') card.data = { cat: rnd(CATEGORIES) };
      if (eff.id === 'x_mark') card.until = Date.now() + eff.dur;
      if (eff.id === 'p_gamer') card.until = Date.now() + 24 * H;
      p.effects.push(card); out.uid = card.uid;
      if (eff.id === 'p_alchemy' || ALCH.includes(eff.id)) tryAlchemy(p);
    }
  }
  return out;
}

export function chooseDoppler(p, effId) {
  const pd = p.pending;
  if (!pd || pd.type !== 'doppler') fail('Нечего выбирать.');
  if (!pd.options.includes(effId)) fail('Такого эффекта нет у цели.');
  p.pending = null;
  p.effects.push({ uid: uid(), id: effId, ts: Date.now() });
  log(p, `Зелье с кровью допплера: скопировано «${E[effId].n}» у ${nick(pd.target)}`, 'good');
  if (ALCH.includes(effId)) tryAlchemy(p);
  save();
}

/* ---------------- ручное применение ---------------- */
export function useEffect(p, euid) {
  const e = p.effects.find(x => x.uid === euid); if (!e) fail('Эффект не найден.');
  const eff = E[e.id];
  if (eff.use === 'text') {
    removeUid(p, e.uid);
    if (eff.crownsOnDone) crowns(p, eff.crownsOnDone, eff.n);
    log(p, `Выполнил «${eff.n}»`); save(); return { done: true };
  }
  if (eff.use !== 'manual') fail('Этот эффект работает сам.');
  if (e.id === 'p_ticket') fail('Билет применяется при выборе следующей игры: «Взять просмотр».');
  if (e.id === 'p_oil' && e.armed) fail('Масло уже нанесено.');
  if (e.id === 'n_catcher') {
    if (p.phase !== 'rolling' || p.rolls.charged <= 0) fail('Ловец удачи применяется, когда у вас есть бросок заряженных костей.');
  }
  // Фисштех
  if (eff.k === 'pos' && has(p, 'x_fisstech') && Math.random() < 0.5) {
    removeUid(p, e.uid); log(p, `Фисштех: «${eff.n}» не сработал`, 'bad'); save(); return { failed: true };
  }
  if (e.id === 'p_oil') { e.armed = true; log(p, 'Масло против чудовищ нанесено на ' + (p.game ? 'текущую игру' : 'следующую игру')); }
  else if (e.id === 'n_catcher') { removeUid(p, e.uid); p.rolls.charged--; p.rolls.normal += 3; log(p, 'Ловец удачи: заряженный бросок обменян на 3 обычных'); }
  else { removeUid(p, e.uid); log(p, `Использовал «${eff.n}»`); }
  save(); return { ok: true };
}

// Итог мини-игры на кроны
export function crownGameResult(p, euid, raw) {
  const e = p.effects.find(x => x.uid === euid); if (!e) fail('Эффект уже сыгран.');
  const eff = E[e.id];
  let n = raw;
  if (p.effects.find(x => x.id === 'p_gamer' && x.until > Date.now())) n += 1;
  const loser = take(p, 'v_loser');
  if (loser) n = n > 0 ? 0 : n * 2;
  removeUid(p, e.uid);
  crowns(p, n, eff.n);
  save();
  return n;
}

/* ---------------- глобальные события ---------------- */
export function tickGlobals() {
  const now = Date.now();
  const before = db.globals.active.length;
  db.globals.active = db.globals.active.filter(g => g.until > now);
  let changed = before !== db.globals.active.length;
  for (const p of Object.values(db.players)) {
    const n = p.effects.length;
    p.effects = p.effects.filter(e => !e.until || e.until > now);
    if (p.effects.length !== n) changed = true;
  }
  if (!Object.keys(db.players).length || eventOver()) { if (changed) save(); return changed; }
  if (!db.globals.nextAt) { db.globals.nextAt = now + cfg().globalEveryH * H; save(); return true; }
  if (now >= db.globals.nextAt) { startGlobal(); return true; }
  if (changed) save();
  return changed;
}
export function startGlobal(id) {
  const now = Date.now();
  const list = EFFECTS.filter(e => e.k === 'glob' && e.id !== db.globals.last);
  const g = id ? E[id] : rnd(list);
  const ev = { id: g.id, start: now, until: now + g.dur * H };
  if (g.id === 'g_theme') ev.cat = rnd(CATEGORIES);
  db.globals.active.push(ev);
  db.globals.last = g.id;
  db.globals.nextAt = now + cfg().globalEveryH * H;
  feed(`Глобальное событие: «${g.n}»`);
  if (g.id === 'g_katriona') {
    for (const p of Object.values(db.players)) {
      const v = rnd(VILE.filter(x => x.id !== 'v_doppler'));
      receiveVile(p, v.id, null, { fromName: 'Бич Катрионы', ignoreLimit: true });
    }
  }
  save();
  return ev;
}

/* ---------------- суточные лимиты мини-игр ---------------- */
export function dailyUse(p, key, limit) {
  const k = dayKey();
  if (p.daily.key !== k) p.daily = { key: k, c: {} };
  const used = p.daily.c[key] || 0;
  if (limit != null && used >= limit) return false;
  p.daily.c[key] = used + 1;
  return true;
}
export function dailyLeft(p, key, limit) {
  const k = dayKey();
  const used = p.daily.key === k ? (p.daily.c[key] || 0) : 0;
  return Math.max(0, limit - used);
}

/* ---------------- новый сезон ---------------- */
export function newSeason(name) {
  const season = String(name || '').trim() || `Сезон ${db.seasons.length + 1}`;
  db.seasons.push({ name: season, ts: Date.now(), table: ranking().map((p, i) => ({ id: p.id, nick: p.nick, crowns: p.crowns, place: i + 1 })) });
  for (const p of Object.values(db.players)) {
    p.past = [...p.games.map(g => ({ ...g, season })), ...(p.past || [])];
    Object.assign(p, { crowns: 0, rolls: { normal: 0, charged: 0, vile: 0 }, phase: 'pick', game: null, games: [], effects: [], turnNeg: [], streak: 0, done: 0, drops: 0, playedMs: 0, rollStats: { good: 0, bad: 0, neu: 0 }, lastRoll: null, pending: null });
    log(p, `Начался новый сезон. Прошлый: «${season}»`);
  }
  db.champions = {}; db.globals = { active: [], nextAt: 0, last: null };
  save();
}

export { CROWN_TABLES };
