import { db, save } from './store.js';
import { E, CROWN_TABLES } from './effects.js';
import { GameError, uid, log, dailyUse, dailyLeft, crownGameResult } from './game.js';
import { WORDS_BY_LEN, RIDDLES, QUIZ, GAME_POOL } from './content.js';
import { steamDetails, steamResolve, steamReviewHint } from './lookup.js';

const fail = m => { throw new GameError(m); };
const rnd = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();

export const LIMITS = { wordle: 3, riddles: 3, quiz: 3, shot: 5, converge: 3, lute: 5 };
export const COIN_GAMES = ['wordle', 'shot', 'riddles', 'quiz', 'straws', 'converge'];

const sessions = new Map(); // sid -> session

function coins(p, n, why) { if (!n) return; p.coins += n; log(p, `${n > 0 ? '+' : ''}${n} монет: ${why}`, n > 0 ? 'good' : 'bad'); }

function finish(s, p, result) {
  s.done = true;
  if (s.mode === 'crowns') {
    const raw = CROWN_TABLES[s.table](result);
    s.crowns = crownGameResult(p, s.euid, raw);
  } else if (s.reward) coins(p, s.reward, s.title);
  save();
}

export async function startGame(p, game, mode, opts = {}) {
  let euid = null, table = game;
  if (mode === 'crowns') {
    const card = p.effects.find(e => e.uid === opts.euid);
    if (!card) fail('Эффект не найден.');
    const eff = E[card.id];
    if (eff.use !== 'mg' || eff.mg !== game) fail('Этот эффект играется в другую игру.');
    euid = card.uid;
  } else {
    mode = 'coins';
    if (!COIN_GAMES.includes(game)) fail('Неизвестная игра.');
    if (LIMITS[game] && dailyLeft(p, game, LIMITS[game]) <= 0) fail('На сегодня попытки в этой игре закончились. Счётчики обнуляются в ' + db.config.resetHour + ':00.');
  }
  for (const [k, v] of sessions) if (v.uid === p.id && v.game === game) sessions.delete(k);
  const s = { sid: uid(), uid: p.id, game, mode, euid, table, ts: Date.now(), done: false, reward: 0 };
  if (game === 'wordle') {
    const len = [5, 6].includes(Number(opts.len)) ? Number(opts.len) : 5;
    s.word = rnd(WORDS_BY_LEN[len]); s.len = len; s.rows = []; s.title = 'Что-то на Старшей речи';
  } else if (game === 'riddles') {
    s.list = shuffle(RIDDLES).slice(0, 5); s.i = 0; s.ok = 0; s.marks = []; s.title = 'Бардовские загадки';
  } else if (game === 'quiz') {
    s.list = [1, 2, 3, 4, 5].map(d => rnd(QUIZ.filter(q => q[3] === d))); s.i = 0; s.ok = 0; s.marks = []; s.title = 'О, счастливчик!';
  } else if (game === 'straws') {
    s.step = 0; s.title = 'Игра в соломинки';
    if (mode === 'coins') { if (p.coins < 3) fail('Нужно 3 монеты на ставку.'); p.coins -= 3; }
  } else if (game === 'shot' || game === 'converge') {
    const tier = Math.min(4, Math.max(1, Number(opts.tier) || 2));
    const pool = GAME_POOL.filter(g => g[1] <= tier || (tier === 4 && g[1] >= 3));
    let det = null;
    for (const g of shuffle(pool).slice(0, 6)) {
      const id = await steamResolve(g[0]);
      if (!id) continue;
      det = await steamDetails(id);
      if (det && (game === 'converge' || det.screenshots.length >= 5)) break;
      det = null;
    }
    if (!det) fail('Не удалось загрузить игры из Steam. Попробуйте позже.');
    s.target = det; s.tries = 0; s.guesses = []; s.tier = tier;
    s.title = game === 'shot' ? 'Узнай по скриншоту' : 'Сходится';
    s.shots = game === 'shot' ? shuffle(det.screenshots).slice(0, 5) : [];
    if (game === 'converge') s.review = await steamReviewHint(det);
  } else if (game === 'geo' || game === 'daily' || game === 'lute' || game === 'poker') {
    s.title = E[p.effects.find(e => e.uid === euid).id].n;
  } else fail('Неизвестная игра.');
  if (mode === 'coins' && LIMITS[game]) dailyUse(p, game, LIMITS[game]);
  sessions.set(s.sid, s);
  save();
  return view(s);
}

function view(s) {
  const v = { sid: s.sid, game: s.game, mode: s.mode, done: s.done, reward: s.reward, crowns: s.crowns, title: s.title };
  if (s.game === 'wordle') Object.assign(v, { len: s.len, rows: s.rows, word: s.done ? s.word : null, max: 6 });
  if (s.game === 'riddles' || s.game === 'quiz') {
    const q = s.list[s.i];
    Object.assign(v, { i: s.i, n: s.list.length, ok: s.ok, marks: s.marks });
    if (!s.done && q) v.q = s.game === 'riddles' ? { text: q[0], len: q[1].length } : { text: q[0], options: q[1], diff: q[3] };
    if (s.last) v.last = s.last;
  }
  if (s.game === 'straws') Object.assign(v, { step: s.step, shorts: s.step + 1, lost: s.lost || false, table: s.mode === 'crowns' ? [1, 2, 4, 6, 10] : [1, 2, 4, 8, 16] });
  if (s.game === 'shot') Object.assign(v, { tries: s.tries, shots: s.shots.slice(0, Math.min(5, s.tries + 1)), guesses: s.guesses, answer: s.done ? { title: s.target.title, cover: s.target.cover } : null, win: s.win || false });
  if (s.game === 'converge') Object.assign(v, { tries: s.tries, max: 10, guesses: s.guesses, review: s.tries >= 3 ? s.review : null, known: known(s), answer: s.done ? { title: s.target.title, cover: s.target.cover } : null, win: s.win || false, now: convergeReward(s) });
  return v;
}

const SHOT_REWARD = [10, 8, 6, 4, 2];
function convergeReward(s) { return Math.max(2, 20 - 2 * Math.max(0, s.tries - 1)); }

export async function act(p, sid, action, data = {}) {
  const s = sessions.get(sid);
  if (!s || s.uid !== p.id) fail('Игра не найдена. Начните заново.');
  if (s.done) return view(s);
  if (s.game === 'wordle') {
    const w = norm(data.word).replace(/ /g, '');
    if (w.length !== s.len || !/^[а-я]+$/.test(w)) fail(`Нужно слово из ${s.len} русских букв.`);
    s.rows.push({ w, m: marks(w, s.word) });
    if (w === s.word) { s.win = true; s.reward = [12, 10, 8, 6, 4, 2][s.rows.length - 1]; finish(s, p, s.rows.length); }
    else if (s.rows.length >= 6) finish(s, p, 0);
  } else if (s.game === 'riddles' || s.game === 'quiz') {
    const q = s.list[s.i];
    let ok;
    if (s.game === 'riddles') ok = action !== 'skip' && norm(data.answer).replace(/ /g, '') === norm(q[1]).replace(/ /g, '');
    else ok = Number(data.option) === q[2];
    if (ok) { s.ok++; s.reward += s.game === 'riddles' ? 3 : q[3]; }
    s.marks.push(ok);
    s.last = { ok, answer: s.game === 'riddles' ? q[1] : q[1][q[2]] };
    s.i++;
    if (s.i >= s.list.length) finish(s, p, s.ok);
  } else if (s.game === 'straws') {
    const tbl = s.mode === 'crowns' ? [0, 1, 2, 4, 6, 10] : [0, 1, 2, 4, 8, 16];
    if (action === 'take') {
      if (!s.step) fail('Сначала вытяните хотя бы одну соломинку.');
      s.reward = s.mode === 'coins' ? tbl[s.step] + 3 : 0;
      finish(s, p, s.step);
    } else {
      const shorts = s.step + 1;
      if (Math.random() < shorts / 6) {
        s.lost = true; s.reward = 0;
        if (s.mode === 'crowns') { s.done = true; s.crowns = crownGameResult(p, s.euid, -5); }
        else { s.done = true; log(p, 'Соломинки: короткая, ставка 3 монеты сгорела', 'bad'); save(); }
      } else {
        s.step++;
        if (s.step >= 5) { s.reward = s.mode === 'coins' ? tbl[5] + 3 : 0; finish(s, p, 5); }
      }
    }
  } else if (s.game === 'shot') {
    const hit = action !== 'skip' && isSame(data, s.target);
    if (action !== 'skip') s.guesses.push({ title: String(data.title || '').slice(0, 120), ok: hit });
    else s.guesses.push({ title: 'пропуск', ok: false });
    if (hit) { s.win = true; s.reward = SHOT_REWARD[s.tries]; finish(s, p, 1); }
    else { s.tries++; if (s.tries >= 5) finish(s, p, 0); }
  } else if (s.game === 'converge') {
    const id = Number(data.steamId);
    if (!id) fail('Выберите игру из списка подсказок.');
    if (s.guesses.some(g => g.steamId === id)) fail('Эту игру вы уже называли.');
    const g = await steamDetails(id);
    if (!g) fail('Не удалось загрузить эту игру из Steam.');
    const cmp = compare(g, s.target);
    s.tries++;
    s.guesses.unshift({ steamId: id, title: g.title, cover: g.cover, cmp });
    if (id === s.target.steamId) { s.win = true; s.reward = Math.max(2, 20 - 2 * Math.max(0, s.tries - 2)); finish(s, p, 1); }
    else if (s.tries >= 10) finish(s, p, 0);
  } else if (s.game === 'geo' || s.game === 'daily') {
    const n = Math.max(0, Math.floor(Number(data.value) || 0));
    finish(s, p, s.game === 'geo' ? Math.min(25000, n) : Math.min(10, n));
  }
  return view(s);
}

function isSame(data, t) {
  if (data.steamId && Number(data.steamId) === t.steamId) return true;
  const a = norm(data.title), b = norm(t.title);
  return a && (a === b || (a.length > 5 && b.startsWith(a)));
}

function marks(guess, word) {
  const res = Array(word.length).fill('no'), left = {};
  for (let i = 0; i < word.length; i++) { if (guess[i] === word[i]) res[i] = 'ok'; else left[word[i]] = (left[word[i]] || 0) + 1; }
  for (let i = 0; i < word.length; i++) if (res[i] !== 'ok' && left[guess[i]]) { res[i] = 'near'; left[guess[i]]--; }
  return res;
}

function arrow(a, b) { if (a == null || b == null) return '?'; return a === b ? '=' : a < b ? '↑' : '↓'; }
function overlap(a, b) { const s = new Set(b); return a.map(x => ({ v: x, hit: s.has(x) })); }
function fame(n) { return n == null ? null : n > 100000 ? 4 : n > 20000 ? 3 : n > 3000 ? 2 : 1; }
function compare(g, t) {
  return {
    year: { v: g.year, a: arrow(g.year, t.year) },
    rating: { v: g.rating, a: g.rating != null && t.rating != null && Math.abs(g.rating - t.rating) <= 3 ? '=' : arrow(g.rating, t.rating) },
    fame: { v: fame(g.reviews), a: arrow(fame(g.reviews), fame(t.reviews)) },
    genres: overlap(g.genres, t.genres), tags: overlap(g.tags.slice(0, 6), t.tags),
    dev: overlap(g.dev, t.dev), pub: overlap(g.pub, t.pub), ru: { v: g.ru, hit: g.ru === t.ru }
  };
}
function known(s) {
  const k = { year: null, rating: null, fame: null, genres: [], tags: [], dev: [], pub: [], ru: null };
  for (const g of s.guesses) {
    const c = g.cmp;
    if (c.year.a === '=') k.year = c.year.v;
    if (c.rating.a === '=') k.rating = c.rating.v;
    if (c.fame.a === '=') k.fame = c.fame.v;
    for (const f of ['genres', 'tags', 'dev', 'pub']) for (const x of c[f]) if (x.hit && !k[f].includes(x.v)) k[f].push(x.v);
    if (c.ru.hit) k.ru = c.ru.v;
  }
  // Подсказки-стрелки: последние известные направления
  const last = s.guesses[0];
  if (last) { k.hint = { year: last.cmp.year, rating: last.cmp.rating, fame: last.cmp.fame }; }
  return k;
}

// Итог «Танцев под балладу» из Лютни (до двух попыток)
export function luteCrowns(p, euid, acc) {
  const card = p.effects.find(e => e.uid === euid && e.id === 'n_dance');
  if (!card) fail('Эффект не найден.');
  card.data = card.data || { tries: 0 };
  card.data.tries++;
  card.data.lastAcc = acc;
  if (card.data.tries >= 2) return crownGameResult(p, euid, CROWN_TABLES.lute(acc));
  save();
  return null;
}

export function settleLute(p, euid) {
  const card = p.effects.find(e => e.uid === euid && e.id === 'n_dance');
  if (!card?.data?.tries || !Number.isFinite(card.data.lastAcc)) fail('Сначала сыграйте песню дня.');
  return crownGameResult(p, euid, CROWN_TABLES.lute(card.data.lastAcc));
}
