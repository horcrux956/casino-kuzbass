import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { fileURLToPath } from 'url';
import { db, save, flush, listeners, UPLOADS, DEFAULT_CONFIG } from './store.js';
import * as G from './game.js';
import { EFFECTS, CATEGORIES, KIND_NAMES } from './effects.js';
import { searchGames, steamSearch } from './lookup.js';
import * as MG from './minigames.js';
import * as PK from './poker.js';
import * as LU from './lute.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '200kb' }));

/* ---------- сессии ---------- */
const COOKIE = 'korchma_sid';
function cookies(req) { return Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))])); }
function setSession(res, userId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[token] = { uid: userId, ts: Date.now() };
  save();
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${90 * 86400}${process.env.SECURE_COOKIE ? '; Secure' : ''}`);
}
function auth(req) { const t = cookies(req)[COOKIE]; const s = t && db.sessions[t]; return s && db.users[s.uid] ? s.uid : null; }
const isOwner = id => !!(db.users[id] && db.users[id].owner);

const wrap = fn => async (req, res) => {
  try {
    const out = await fn(req, res);
    if (out && out._session) { setSession(res, out._session); delete out._session; }
    if (!res.headersSent) res.json(out === undefined ? { ok: true } : out);
  } catch (e) {
    if (e instanceof G.GameError) res.status(400).json({ error: e.message });
    else { console.error(e); res.status(500).json({ error: 'Ошибка сервера. Попробуйте ещё раз.' }); }
  }
};
function me(req) { const id = auth(req); if (!id || !db.players[id]) throw new G.GameError('Нужно войти.'); return db.players[id]; }
function owner(req) { const p = me(req); if (!isOwner(p.id)) throw new G.GameError('Только для владельца сайта.'); return p; }

/* ---------- регистрация и вход ---------- */
app.post('/api/register', wrap(async req => {
  const { login, password, nick, invite } = req.body || {};
  const l = String(login || '').trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,24}$/.test(l)) throw new G.GameError('Логин: 3–24 латинские буквы, цифры, точка, дефис или подчёркивание.');
  if (String(password || '').length < 6) throw new G.GameError('Пароль минимум 6 символов.');
  const n = String(nick || '').trim().slice(0, 24);
  if (n.length < 2) throw new G.GameError('Ник минимум 2 символа.');
  const pass = await bcrypt.hash(String(password), 10);
  const first = !Object.keys(db.users).length;
  if (!first && db.config.inviteCode && String(invite || '').trim() !== db.config.inviteCode) throw new G.GameError('Неверный код приглашения.');
  if (Object.values(db.users).some(u => u.login === l)) throw new G.GameError('Такой логин уже занят.');
  if (Object.values(db.players).some(p => p.nick.toLowerCase() === n.toLowerCase())) throw new G.GameError('Такой ник уже занят.');
  const id = G.uid();
  db.users[id] = { id, login: l, pass, createdAt: Date.now(), owner: first };
  db.players[id] = G.newPlayer(id, n);
  G.log(db.players[id], 'Вступил в ивент');
  return { ok: true, _session: id };
}));
app.post('/api/login', wrap(async req => {
  const { login, password } = req.body || {};
  const u = Object.values(db.users).find(x => x.login === String(login || '').trim().toLowerCase());
  if (!u || !(await bcrypt.compare(String(password || ''), u.pass))) throw new G.GameError('Неверный логин или пароль.');
  return { ok: true, _session: u.id };
}));
app.post('/api/logout', wrap(async (req, res) => {
  const t = cookies(req)[COOKIE]; if (t) delete db.sessions[t]; save();
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; Max-Age=0`);
}));
app.post('/api/password', wrap(async req => {
  const p = me(req); const u = db.users[p.id];
  if (!(await bcrypt.compare(String(req.body.old || ''), u.pass))) throw new G.GameError('Старый пароль неверный.');
  if (String(req.body.new || '').length < 6) throw new G.GameError('Новый пароль минимум 6 символов.');
  u.pass = await bcrypt.hash(String(req.body.new), 10); save();
}));

/* ---------- состояние ---------- */
const online = new Map(); // uid -> число подключений
function publicGameResult(game) {
  if (game.result !== 'done' || game.completionCrowns != null) return game;
  // В старых записях crowns содержал сумму до Агонии и турнира.
  const adjustments = (game.lines || []).reduce((total, [label, amount]) => {
    return typeof amount === 'number' && (label === 'Агония' || label.startsWith('Рыцарский турнир:')) ? total + amount : total;
  }, 0);
  return adjustments ? { ...game, crowns: game.crowns + adjustments } : game;
}

function publicPlayer(p, viewer) {
  return {
    id: p.id, nick: p.nick, links: p.links, joined: p.joined,
    crowns: p.crowns, coins: p.coins, rolls: p.rolls, phase: p.phase, game: p.game,
    games: p.games.map(publicGameResult), past: (p.past || []).map(publicGameResult), effects: p.effects, streak: p.streak, done: p.done, drops: p.drops,
    playedMs: p.playedMs, rollStats: p.rollStats, vileToday: G.vileToday(p),
    vileLimit: db.config.vileLimit + p.effects.filter(e => e.id === 'x_mark' && e.until > Date.now()).length,
    online: (online.get(p.id) || 0) > 0, cosm: p.cosm, turnDoneAt: p.turnDoneAt,
    lastRoll: p.lastRoll, pending: p.id === viewer ? p.pending : null,
    log: p.log.slice(0, 120), owner: isOwner(p.id)
  };
}
function snapshot(viewer) {
  const c = db.config;
  return {
    me: viewer, now: Date.now(),
    config: { name: c.name, endAt: c.endAt, priceK: c.priceK, priceB: c.priceB, rollEveryH: c.rollEveryH, rollBase: c.rollBase, rollStep: c.rollStep, vileLimit: c.vileLimit, resetHour: c.resetHour, tz: c.tz, globalEveryH: c.globalEveryH, inviteCode: isOwner(viewer) ? c.inviteCode : undefined, startCoins: c.startCoins, prizes: c.prizes },
    players: G.ranking().map(p => publicPlayer(p, viewer)),
    globals: { active: db.globals.active.filter(g => g.until > Date.now()), nextAt: db.globals.nextAt },
    champions: db.champions, board: db.board.slice(0, 80), feed: db.feed.slice(0, 40),
    songs: Object.values(db.songs).sort((a, b) => b.ts - a.ts), songOfDay: LU.songOfDay(),
    seasons: db.seasons.map(s => ({ name: s.name, ts: s.ts, table: s.table }))
  };
}
app.get('/api/catalog', (req, res) => res.json({ effects: EFFECTS, categories: CATEGORIES, kinds: KIND_NAMES, bots: PK.BOTS, hands: PK.HANDS, cosmetics: COSMETICS, limits: MG.LIMITS, luteLimit: LU.LUTE_LIMIT }));
app.get('/api/state', wrap(async req => snapshot(auth(req))));

const clients = new Set();
app.get('/api/stream', (req, res) => {
  const id = auth(req);
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  const c = { res, id };
  clients.add(c);
  if (id) online.set(id, (online.get(id) || 0) + 1);
  res.write(`data: ${JSON.stringify(snapshot(id))}\n\n`);
  if (id) broadcastSoon();
  req.on('close', () => { clients.delete(c); if (id) { online.set(id, Math.max(0, (online.get(id) || 1) - 1)); broadcastSoon(); } });
});
let bt = null;
function broadcastSoon() { if (bt) return; bt = setTimeout(() => { bt = null; for (const c of clients) c.res.write(`data: ${JSON.stringify(snapshot(c.id))}\n\n`); }, 150); }
listeners.push(broadcastSoon);
setInterval(() => { for (const c of clients) c.res.write(': ping\n\n'); }, 25000);

/* ---------- профиль ---------- */
app.post('/api/profile', wrap(async req => {
  const p = me(req); const b = req.body || {};
  if (b.nick != null) {
    const n = String(b.nick).trim().slice(0, 24);
    if (n.length < 2) throw new G.GameError('Ник минимум 2 символа.');
    if (Object.values(db.players).some(x => x.id !== p.id && x.nick.toLowerCase() === n.toLowerCase())) throw new G.GameError('Такой ник уже занят.');
    p.nick = n;
  }
  if (b.links) {
    const L = {};
    for (const k of ['telegram', 'twitch', 'kick', 'youtube', 'vk', 'steam']) { const v = String(b.links[k] || '').trim(); if (v && /^https:\/\//.test(v)) L[k] = v.slice(0, 200); }
    p.links = L;
  }
  save();
}));

/* ---------- игры и ход ---------- */
app.get('/api/search', wrap(async req => {
  me(req);
  return searchGames(req.query.q);
}));
app.get('/api/steam-search', wrap(async req => ({ items: await steamSearch(String(req.query.q || '').slice(0, 80)) })));
app.post('/api/game/start', wrap(async req => G.startGame(me(req), req.body || {})));
app.post('/api/game/timer', wrap(async req => G.toggleTimer(me(req))));
app.post('/api/game/finish', wrap(async req => G.finishGame(me(req), req.body || {})));
app.post('/api/game/drop', wrap(async req => G.dropGame(me(req), req.body || {})));
app.post('/api/game/donate', wrap(async req => ({ rolls: G.donate(me(req), G.P(req.body.to), req.body.coins) })));
app.post('/api/turn/end', wrap(async req => G.endTurn(me(req))));
app.post('/api/roll', wrap(async req => G.roll(me(req), req.body.kind, req.body.target)));
app.post('/api/roll/reroll', wrap(async req => G.reroll(me(req))));
app.post('/api/effect/use', wrap(async req => G.useEffect(me(req), req.body.uid)));
app.post('/api/effect/doppler', wrap(async req => G.chooseDoppler(me(req), req.body.id)));

/* ---------- мини-игры ---------- */
app.post('/api/mg/start', wrap(async req => MG.startGame(me(req), req.body.game, req.body.mode, req.body.opts || {})));
app.post('/api/mg/act', wrap(async req => MG.act(me(req), req.body.sid, req.body.action, req.body.data || {})));
app.get('/api/mg/limits', wrap(async req => { const p = me(req); return Object.fromEntries(Object.entries(MG.LIMITS).map(([k, v]) => [k, G.dailyLeft(p, k, v)])); }));

/* ---------- кости-покер ---------- */
app.get('/api/poker', wrap(async req => PK.state(me(req))));
app.post('/api/poker/bot', wrap(async req => PK.vsBot(me(req), req.body.bot, req.body.stake, req.body.euid)));
app.post('/api/poker/pvp', wrap(async req => PK.createPvp(me(req), req.body.stake, req.body.invite)));
app.post('/api/poker/join', wrap(async req => PK.join(me(req), req.body.id)));
app.post('/api/poker/cancel', wrap(async req => PK.cancel(me(req), req.body.id)));
app.post('/api/poker/reroll', wrap(async req => PK.reroll(me(req), req.body.id, req.body.keep)));

/* ---------- Лютня Hero ---------- */
const upSong = multer({
  dest: path.join(UPLOADS, 'tmp'),
  limits: { fileSize: 60 * 1024 * 1024, files: 1, fields: 0 }
});
const uploadSong = upSong.single('file');
app.post('/api/lute/upload', (req, res, next) => {
  if (!auth(req)) return res.status(401).json({ error: 'Нужно войти.' });
  uploadSong(req, res, err => {
    if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Архив должен быть не больше 60 МБ.' : 'Не удалось загрузить файл.' });
    next();
  });
}, wrap(async req => {
  const p = me(req); const f = req.file;
  if (!f) throw new G.GameError('Файл не получен.');
  try { return LU.upload(p, f.path, f.originalname); } finally { fs.rmSync(f.path, { force: true }); }
}));
app.get('/api/lute/chart', wrap(async req => { me(req); return LU.chart(req.query.song, req.query.diff); }));
app.get('/api/lute/scores', wrap(async req => {
  me(req);
  const scores = db.scores[req.query.diff];
  return Array.isArray(scores) ? scores.slice(0, 50).map(s => ({ ...s, nick: G.nick(s.uid) })) : [];
}));
app.post('/api/lute/begin', wrap(async req => LU.begin(me(req), req.body.song, req.body.diff, req.body.euid)));
app.post('/api/lute/score', wrap(async req => LU.submitScore(me(req), req.body || {})));
app.post('/api/lute/accept', wrap(async req => LU.acceptDance(me(req), req.body.euid)));
app.post('/api/lute/delete', wrap(async req => { const p = me(req); LU.removeSong(p, req.body.song, isOwner(p.id)); }));

/* ---------- объявления ---------- */
app.post('/api/board', wrap(async req => {
  const p = me(req); const t = String(req.body.text || '').trim().slice(0, 500);
  if (!t) throw new G.GameError('Пустое объявление.');
  db.board.unshift({ id: G.uid(), by: p.id, text: t, ts: Date.now() });
  if (db.board.length > 200) db.board.length = 200;
  save();
}));
app.post('/api/board/delete', wrap(async req => {
  const p = me(req); const i = db.board.findIndex(b => b.id === req.body.id);
  if (i < 0) return;
  if (db.board[i].by !== p.id && !isOwner(p.id)) throw new G.GameError('Удалить может только автор.');
  db.board.splice(i, 1); save();
}));

/* ---------- косметика ---------- */
const COSMETICS = [
  { id: 'portrait_winter_guest', type: 'portrait', n: 'Гость зимней корчмы', v: '/images/portraits/winter-guest.webp', cost: 0 },
  { id: 'portrait_traveler', type: 'portrait', n: 'Путник', v: '/images/portraits/traveler.png', cost: 0 },
  { id: 'portrait_bard', type: 'portrait', n: 'Бард у очага', v: '/images/portraits/hearth-bard.png', cost: 0 },
  { id: 'portrait_blacksmith', type: 'portrait', n: 'Кузнец', v: '/images/portraits/blacksmith.png', cost: 0 },
  { id: 'portrait_scout', type: 'portrait', n: 'Дозорный', v: '/images/portraits/scout.png', cost: 0 },
  { id: 'portrait_messenger', type: 'portrait', n: 'Северный гонец', v: '/images/portraits/messenger.png', cost: 0 },
  { id: 'portrait_guide', type: 'portrait', n: 'Проводник', v: '/images/portraits/guide.png', cost: 0 },
  { id: 'portrait_fighter', type: 'portrait', n: 'Боец', v: '/images/portraits/fighter.png', cost: 0 },
  { id: 'portrait_jungle_veteran', type: 'portrait', n: 'Ветеран джунглей', v: '/images/portraits/jungle-veteran.png', cost: 0 },
  ...[
    ['ash-warden', 'Смотритель пепла'],
    ['boar-patron', 'Кабан-меценат'],
    ['boar-rider', 'Кабан на колёсах'],
    ['moss-alchemist', 'Моховой алхимик'],
    ['rose-pug', 'Мопс с розой'],
    ['quiet-herald', 'Хмурый глашатай'],
    ['grumbling-bard', 'Ворчливый бард'],
    ['astonished-musician', 'Застигнутый музыкант'],
    ['old-scribe', 'Хранитель летописей'],
    ['leather-courier', 'Курьер в коже'],
    ['grey-weaver', 'Серый ткач'],
    ['winter-passenger', 'Зимний попутчик'],
    ['card-masquerade', 'Карточный маскарад'],
    ['checkered-scarf', 'Клетчатый шарф'],
    ['dark-cloak', 'Гость в чёрном плаще'],
    ['bead-merchant', 'Торговец бусами'],
    ['black-fur-traveler', 'Странник в чёрном меху'],
  ].map(([slug, name]) => ({
    id: 'portrait_' + slug.replaceAll('-', '_'),
    type: 'portrait',
    n: name,
    v: '/images/portraits/tavern-guests/' + slug + '.png',
    cost: 0
  })),
  { id: 'c_gold', type: 'color', n: 'Золотое имя', v: '#c9952b', cost: 150 },
  { id: 'c_ember', type: 'color', n: 'Имя цвета углей', v: '#b4472c', cost: 150 },
  { id: 'c_frost', type: 'color', n: 'Морозное имя', v: '#3f7a9a', cost: 150 },
  { id: 'c_venom', type: 'color', n: 'Ядовитое имя', v: '#4f7d2f', cost: 150 },
  { id: 'c_violet', type: 'color', n: 'Чародейское имя', v: '#6d3f8f', cost: 200 },
  { id: 'c_cranberry', type: 'color', n: 'Клюква', v: '#a43e57', cost: 90 },
  { id: 'c_jade', type: 'color', n: 'Нефрит', v: '#127367', cost: 110 },
  { id: 'c_iris', type: 'color', n: 'Ирис', v: '#5653a1', cost: 110 },
  { id: 'c_copper', type: 'color', n: 'Чеканная медь', v: '#985525', cost: 130 },
  { id: 'c_blue', type: 'color', n: 'Синий фарфор', v: '#2a5c9f', cost: 140 },
  { id: 'c_ruby', type: 'color', n: 'Рубин', v: '#a32e3b', cost: 165 },
  { id: 'c_pine', type: 'color', n: 'Хвоя', v: '#35623c', cost: 180 },
  { id: 'c_amethyst', type: 'color', n: 'Аметист', v: '#82438b', cost: 210 },
  { id: 'f_iron', type: 'frame', n: 'Железная рамка', v: 'iron', cost: 200 },
  { id: 'f_silver', type: 'frame', n: 'Серебряная рамка', v: 'silver', cost: 350 },
  { id: 'f_gold', type: 'frame', n: 'Золотая рамка', v: 'gold', cost: 600 },
  { id: 'f_runes', type: 'frame', n: 'Рунная рамка', v: 'runes', cost: 900 },
  { id: 'f_oak', type: 'frame', n: 'Морёный дуб', v: 'oak', cost: 100 },
  { id: 'f_brass', type: 'frame', n: 'Старая латунь', v: 'brass', cost: 150 },
  { id: 'f_frost', type: 'frame', n: 'Северное серебро', v: 'frost', cost: 225 },
  { id: 'f_jade', type: 'frame', n: 'Нефритовая печать', v: 'jade', cost: 300 },
  { id: 'f_ember', type: 'frame', n: 'Угольная ковка', v: 'ember', cost: 375 },
  { id: 'f_night', type: 'frame', n: 'Звёздный обод', v: 'night', cost: 500 },
  { id: 'f_burgundy', type: 'frame', n: 'Бордовый бархат', v: 'burgundy', cost: 525 },
  { id: 'f_ivory', type: 'frame', n: 'Слоновая кость', v: 'ivory', cost: 700 },
  { id: 'b_ember', type: 'backdrop', n: 'У очага', v: 'ember', cost: 0 },
  { id: 'b_frost', type: 'backdrop', n: 'Морозное стекло', v: 'frost', cost: 0 },
  { id: 'b_pine', type: 'backdrop', n: 'Хвойная тень', v: 'pine', cost: 100 },
  { id: 'b_velvet', type: 'backdrop', n: 'Бархатная ложа', v: 'velvet', cost: 150 },
  { id: 'b_stars', type: 'backdrop', n: 'Зимнее созвездие', v: 'stars', cost: 200 },
  { id: 'b_sun', type: 'backdrop', n: 'Латунное солнце', v: 'sun', cost: 260 },
  { id: 'b_moon', type: 'backdrop', n: 'Лунная дымка', v: 'moon', cost: 340 },
  { id: 'b_aurora', type: 'backdrop', n: 'Северное сияние', v: 'aurora', cost: 420 },
  { id: 't_regular', type: 'title', n: 'Завсегдатай', v: 'Завсегдатай', cost: 100 },
  { id: 't_bard', type: 'title', n: 'Бард', v: 'Бард', cost: 200 },
  { id: 't_dice', type: 'title', n: 'Шулер', v: 'Шулер', cost: 300 },
  { id: 't_hunter', type: 'title', n: 'Охотник на чудовищ', v: 'Охотник на чудовищ', cost: 500 },
  { id: 't_lord', type: 'title', n: 'Хозяин корчмы', v: 'Хозяин корчмы', cost: 1000 },
  { id: 't_ember', type: 'title', n: 'У очага свой', v: 'У очага свой', cost: 0 },
  { id: 't_dawn', type: 'title', n: 'Гость до рассвета', v: 'Гость до рассвета', cost: 90 },
  { id: 't_wayfinder', type: 'title', n: 'Знаток троп', v: 'Знаток троп', cost: 140 },
  { id: 't_winter', type: 'title', n: 'Друг зимы', v: 'Друг зимы', cost: 180 },
  { id: 't_deal', type: 'title', n: 'Ловец удачи', v: 'Ловец удачи', cost: 250 },
  { id: 't_scribe', type: 'title', n: 'Летописец аука', v: 'Летописец аука', cost: 320 },
  { id: 't_key', type: 'title', n: 'Хранитель ключей', v: 'Хранитель ключей', cost: 450 },
  { id: 't_north', type: 'title', n: 'Легенда севера', v: 'Легенда севера', cost: 750 },
  ...[
    ['king_young', 'Король молодых'],
    ['ugly', 'Уебище'],
    ['ilya_diarrhea', 'Понос Илюхи'],
    ['ilya', 'Ебал Илюху'],
    ['love_blowjob', 'Люблю делать минет'],
    ['sniff', 'Нюхаю пуки'],
    ['scary_fart', 'Пукаю страшно'],
    ['stylish_fart', 'Пукаю стильно'],
    ['dumplings', 'Сру пельменями'],
    ['shit_boss', 'Босс говна'],
    ['urine_disposal', 'Утилизатор мочи'],
    ['mega_ugly', 'Мега уебище'],
    ['six_seven', 'Сикс севен мразь'],
    ['sweet_bastard', 'Милый ублюдок'],
    ['kazakh', 'Я казах'],
    ['anal', 'Ебусь в жопу'],
    ['anal_2500', 'Анал 2500']
  ].map(([id, name]) => ({ id: 't_custom_' + id, type: 'title', n: name, v: name, cost: 100 }))
];
app.post('/api/shop/buy', wrap(async req => {
  const p = me(req); const c = COSMETICS.find(x => x.id === req.body.id);
  if (!c) throw new G.GameError('Нет такого товара.');
  if (p.cosm.owned.includes(c.id)) throw new G.GameError('Уже куплено.');
  if (p.coins < c.cost) throw new G.GameError('Не хватает монет.');
  p.coins -= c.cost; p.cosm.owned.push(c.id); p.cosm[c.type] = c.id;
  G.log(p, `Купил «${c.n}» за ${c.cost} монет`); save();
  return { coins: p.coins, cosm: p.cosm };
}));
app.post('/api/shop/equip', wrap(async req => {
  const p = me(req); const c = COSMETICS.find(x => x.id === req.body.id);
  if (!c || (c.cost > 0 && !p.cosm.owned.includes(c.id))) throw new G.GameError('Сначала купите.');
  p.cosm[c.type] = p.cosm[c.type] === c.id ? '' : c.id; save();
  return { coins: p.coins, cosm: p.cosm };
}));

/* ---------- владелец ---------- */
app.post('/api/admin/config', wrap(async req => {
  owner(req); const b = req.body || {}; const c = db.config;
  const num = (k, min, max) => { if (b[k] != null && b[k] !== '') { const v = Number(b[k]); if (!(v >= min && v <= max)) throw new G.GameError(`Неверное значение: ${k}`); c[k] = v; } };
  if (b.name != null) c.name = String(b.name).trim().slice(0, 40) || DEFAULT_CONFIG.name;
  if (b.endAt !== undefined) c.endAt = b.endAt ? new Date(b.endAt).toISOString() : null;
  if (b.prizes != null) c.prizes = String(b.prizes).slice(0, 3000);
  if (b.inviteCode != null) c.inviteCode = String(b.inviteCode).trim().slice(0, 40);
  if (b.tz != null) { try { new Intl.DateTimeFormat('ru', { timeZone: b.tz }); c.tz = b.tz; } catch { throw new G.GameError('Неизвестный часовой пояс.'); } }
  num('priceK', 0.1, 50); num('priceB', -100, 100); num('rollEveryH', 0.25, 48); num('rollBase', 1, 10000); num('rollStep', 0, 10000);
  num('vileLimit', 0, 50); num('resetHour', 0, 23); num('globalEveryH', 1, 720); num('startCoins', 0, 100000);
  save();
}));
app.post('/api/admin/season', wrap(async req => { owner(req); G.newSeason(req.body.name); }));
app.post('/api/admin/global', wrap(async req => { owner(req); G.startGlobal(req.body.id || undefined); }));
app.post('/api/admin/kick', wrap(async req => {
  const o = owner(req); const id = req.body.id;
  if (id === o.id) throw new G.GameError('Себя удалить нельзя.');
  delete db.players[id]; delete db.users[id];
  for (const [t, s] of Object.entries(db.sessions)) if (s.uid === id) delete db.sessions[t];
  save();
}));
app.post('/api/admin/reset-password', wrap(async req => {
  owner(req); const u = db.users[req.body.id];
  if (!u) throw new G.GameError('Нет такого участника.');
  const pass = crypto.randomBytes(4).toString('hex');
  u.pass = await bcrypt.hash(pass, 10); save();
  return { password: pass };
}));

/* ---------- статика ---------- */
app.use('/files', express.static(UPLOADS, { maxAge: '7d', fallthrough: false }));
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: 0 }));
app.get(/^\/(?!api|files).*/, (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

setInterval(() => { try { G.tickGlobals(); PK.tick(); } catch (e) { console.error(e); } }, 20000);
app.listen(PORT, process.env.HOST || '0.0.0.0', () => console.log(`Корчма работает: http://localhost:${PORT}`));
process.on('exit', flush);
