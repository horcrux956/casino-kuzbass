import fs from 'fs';
import path from 'path';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');
export const UPLOADS = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const FILE = path.join(DATA_DIR, 'db.json');
const CACHE_FILE = path.join(DATA_DIR, 'cache.json');

export const DEFAULT_CONFIG = {
  name: 'Казино-Кузбасс',
  endAt: null,            // ISO-строка финала
  inviteCode: '',         // код приглашения для регистрации (пусто — свободно)
  priceK: 5.3,            // кроны = priceK * часы HLTB + priceB
  priceB: -3,
  rollEveryH: 2,          // обычный бросок за каждые N часов в игре
  rollBase: 30,           // цена первого броска в шкале (монеты)
  rollStep: 15,           // прирост цены каждого следующего броска
  vileLimit: 4,           // гнусностей в сутки на одного
  resetHour: 21,          // час сброса суточных счётчиков
  tz: 'Asia/Omsk',        // часовой пояс ивента
  globalEveryH: 48,       // глобальное событие раз в N часов
  startCoins: 100,
  prizes: ''              // текст наград и наказаний
};

function fresh() {
  return {
    v: 2,
    config: { ...DEFAULT_CONFIG },
    users: {},        // id -> {id, login, pass, createdAt, owner}
    sessions: {},     // token -> userId
    players: {},      // id -> игровое состояние
    champions: {},    // ключ игры -> {uid, ms, title}
    globals: { active: [], nextAt: 0, last: null },
    board: [],
    songs: {},
    scores: {},
    seasons: [],
    feed: []
  };
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

export const db = Object.assign(fresh(), readJson(FILE, {}));
db.config = { ...DEFAULT_CONFIG, ...(db.config || {}) };
export const cache = readJson(CACHE_FILE, { steam: {}, hltb: {}, search: {} });

let t1 = null, t2 = null;
function writeAtomic(file, obj) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj));
  fs.renameSync(tmp, file);
}
export const listeners = [];
export function save() { listeners.forEach(f => f()); if (!t1) t1 = setTimeout(flush, 250); }
export function flush() { clearTimeout(t1); t1 = null; writeAtomic(FILE, db); }
export function saveCache() { if (!t2) t2 = setTimeout(() => { t2 = null; writeAtomic(CACHE_FILE, cache); }, 2000); }

process.on('SIGINT', () => { flush(); process.exit(0); });
process.on('SIGTERM', () => { flush(); process.exit(0); });
