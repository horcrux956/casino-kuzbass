// Лютня Hero: загрузка карт osu! (.osz) и рекорды.
import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import AdmZip from 'adm-zip';
import { db, save, UPLOADS } from './store.js';
import { GameError, uid, log, dayKey, dailyUse, dailyLeft } from './game.js';
import { luteCrowns, settleLute } from './minigames.js';
import { parseOsu } from './osu-chart.js';

const fail = m => { throw new GameError(m); };
const SONGS = path.join(UPLOADS, 'songs');
fs.mkdirSync(SONGS, { recursive: true });
export const LUTE_LIMIT = 5;
const attempts = new Map();
const attemptLifetime = 30 * 60e3;
const audioTypes = new Set(['.mp3', '.ogg', '.wav', '.m4a', '.aac', '.flac', '.opus']);
const imageTypes = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const maxBackground = 8 * 1024 ** 2;
const zipPath = name => path.posix.normalize(name.replace(/\\/g, '/')).normalize('NFC').toLowerCase();

function stars(notes) {
  const dur = (notes[notes.length - 1][0] - notes[0][0]) / 1000 || 1;
  const avg = notes.length / dur;
  let peak = 0;
  for (let i = 0, j = 0; i < notes.length; i++) { while (notes[i][0] - notes[j][0] > 4000) j++; peak = Math.max(peak, (i - j + 1) / 4); }
  return Math.round(Math.min(10, avg * 0.45 + peak * 0.3) * 10) / 10;
}

function readArchive(filePath) {
  let entries;
  try { entries = new AdmZip(filePath).getEntries(); } catch { fail('Не удалось открыть архив .osz.'); }
  const maps = entries.filter(e => !e.isDirectory && /\.osu$/i.test(e.entryName));
  if (maps.length > 40 || maps.reduce((sum, e) => sum + e.header.size, 0) > 8 * 1024 ** 2) fail('В архиве слишком много карт или они слишком большие.');
  const diffs = [];
  const tracks = new Map();
  const resources = new Map(entries.flatMap(e => {
    const name = zipPath(e.entryName);
    const type = path.extname(name);
    return !e.isDirectory && e.header.size && (audioTypes.has(type) || imageTypes.has(type)) ? [[name, e]] : [];
  }));
  const resourceFor = (map, file, types) => {
    if (!file) return null;
    const source = file.replace(/\\/g, '/');
    const name = zipPath(source);
    if (!types.has(path.extname(name))) return null;
    const relative = zipPath(path.posix.join(path.posix.dirname(zipPath(map.entryName)), source));
    const basename = path.posix.basename(name);
    return resources.get(relative) || resources.get(name)
      || [...resources].find(([key]) => path.posix.basename(key) === basename)?.[1];
  };
  const skipped = { chart: 0, audio: 0 };
  try {
    for (const e of maps) {
      const parsed = parseOsu(e.getData().toString('utf8'));
      if (!parsed || parsed.notes.length < 20) { skipped.chart++; continue; }
      const audio = resourceFor(e, parsed.audio, audioTypes);
      if (!audio) { skipped.audio++; continue; }
      if (!tracks.has(audio)) tracks.set(audio, 'audio-' + tracks.size + path.extname(zipPath(audio.entryName)));
      diffs.push({ ...parsed, filename: tracks.get(audio), image: resourceFor(e, parsed.background, imageTypes) });
    }
  } catch {
    fail('Архив повреждён.');
  }
  if (!diffs.length) {
    if (skipped.audio) fail('В архиве не найден аудиофайл для карты.');
    if (skipped.chart) fail('В архиве нужна карта, из которой можно получить не меньше 20 нот.');
    fail('В архиве нет карт osu! (.osu).');
  }
  if ([...tracks.keys()].reduce((sum, e) => sum + e.header.size, 0) > 60 * 1024 ** 2) fail('Аудиофайлы в архиве слишком большие.');
  return { diffs, tracks };
}

function writeBackgrounds(song, dir, pairs) {
  const saved = new Map();
  let budget = 24 * 1024 ** 2;
  let changed = 0;
  for (const [diff, entry] of pairs) {
    if (!entry || diff.background) continue;
    if (!saved.has(entry)) {
      saved.set(entry, null);
      if (entry.header.size > maxBackground || entry.header.size > budget) continue;
      budget -= entry.header.size;
      try {
        const image = entry.getData();
        const type = image.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? '.png'
          : image.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) ? '.jpg'
          : image.toString('ascii', 0, 4) === 'RIFF' && image.toString('ascii', 8, 12) === 'WEBP' ? '.webp' : '';
        if (!type) continue;
        const name = 'background-' + createHash('sha256').update(image).digest('hex').slice(0, 20) + type;
        fs.writeFileSync(path.join(dir, name), image);
        saved.set(entry, `songs/${song.id}/${name}`);
      } catch {
        // Повреждённая или неподдерживаемая обложка не блокирует загрузку песни.
      }
    }
    const background = saved.get(entry);
    if (!background) continue;
    diff.background = background;
    song.background ||= background;
    changed++;
  }
  return changed;
}

function applyArchiveBackgrounds(song, { diffs, tracks }) {
  if (song.title !== diffs[0].title || song.artist !== diffs[0].artist) return 0;
  const dir = path.join(SONGS, song.id);
  const sourceAudio = new Map([...tracks].map(([entry, name]) => [name, entry]));
  const checkedAudio = new Map();
  const pairs = [];
  for (const difficulty of song.diffs) {
    if (difficulty.background) continue;
    const candidates = diffs.filter(d => d.image && d.version === difficulty.name && d.notes.length === difficulty.count);
    if (!candidates.length) continue;
    try {
      const existing = JSON.stringify(chart(song.id, difficulty.id).notes);
      const match = candidates.find(d => JSON.stringify(d.notes) === existing);
      if (!match) continue;
      const audio = difficulty.audio || song.audio;
      const pair = audio + '|' + match.filename;
      if (!checkedAudio.has(pair)) {
        const entry = sourceAudio.get(match.filename);
        const current = fs.readFileSync(path.join(dir, path.basename(audio)));
        checkedAudio.set(pair, current.length === entry.header.size && current.equals(entry.getData()));
      }
      if (checkedAudio.get(pair)) pairs.push([difficulty, match.image]);
    } catch {
      // Пропускаем старую сложность, если её файлы отсутствуют или повреждены.
    }
  }
  return writeBackgrounds(song, dir, pairs);
}

export function restoreBackgrounds(songId, filePath) {
  const song = db.songs[songId];
  if (!song) fail('Песня не найдена.');
  const updated = applyArchiveBackgrounds(song, readArchive(filePath));
  if (updated) save();
  return updated;
}

export function upload(p, filePath, origName) {
  if (!/\.osz$/i.test(origName)) fail('Выберите архив .osz.');
  const archive = readArchive(filePath);
  const { diffs, tracks } = archive;
  for (const song of Object.values(db.songs)) {
    if (song.by !== p.id || song.diffs.every(d => d.background)) continue;
    if (applyArchiveBackgrounds(song, archive)) { save(); return song; }
  }
  const id = uid();
  const dir = path.join(SONGS, id);
  fs.mkdirSync(dir, { recursive: true });
  const song = { id, title: diffs[0].title, artist: diffs[0].artist, creator: diffs[0].creator, by: p.id, ts: Date.now(), audio: `songs/${id}/${diffs[0].filename}`, diffs: [] };
  try {
    for (const [entry, filename] of tracks) fs.writeFileSync(path.join(dir, filename), entry.getData());
    const pairs = [];
    for (const d of diffs) {
      const did = uid();
      fs.writeFileSync(path.join(dir, did + '.json'), JSON.stringify({ notes: d.notes, offset: d.offset }));
      const end = d.notes.reduce((last, note) => Math.max(last, note[2] ?? note[0]), 0);
      const difficulty = { id: did, name: d.version, mode: d.mode, adapted: d.adapted, stars: stars(d.notes), count: d.notes.length, len: Math.ceil(end / 1000), audio: `songs/${id}/${d.filename}` };
      song.diffs.push(difficulty);
      pairs.push([difficulty, d.image]);
    }
    writeBackgrounds(song, dir, pairs);
  } catch {
    fs.rmSync(dir, { recursive: true, force: true });
    fail('Не удалось сохранить карту и аудио.');
  }
  song.diffs.sort((a, b) => a.stars - b.stars);
  db.songs[id] = song;
  log(p, `Добавил песню «${song.title}» в Лютню Hero`);
  save();
  return song;
}

export function songOfDay() {
  const list = Object.values(db.songs).sort((a, b) => a.ts - b.ts);
  if (!list.length) return null;
  const k = dayKey(); let h = 0;
  for (const c of k) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list[h % list.length].id;
}

export function chart(songId, diffId) {
  const s = db.songs[songId];
  if (!s || !s.diffs.find(d => d.id === diffId)) fail('Песня не найдена.');
  return JSON.parse(fs.readFileSync(path.join(SONGS, songId, diffId + '.json'), 'utf8'));
}

export function removeSong(p, songId, isOwner) {
  const s = db.songs[songId];
  if (!s) fail('Песня не найдена.');
  if (s.by !== p.id && !isOwner) fail('Удалить может только тот, кто загрузил.');
  fs.rmSync(path.join(SONGS, songId), { recursive: true, force: true });
  for (const d of s.diffs) delete db.scores[d.id];
  delete db.songs[songId];
  save();
}

function requireDance(p, euid) {
  if (!p.effects.some(e => e.uid === euid && e.id === 'n_dance')) fail('Эффект уже сыгран или недоступен.');
}

export function begin(p, songId, diffId, euid) {
  if (euid) {
    requireDance(p, euid);
    if (songId !== songOfDay()) fail('Для эффекта нужна песня дня.');
  }
  const map = chart(songId, diffId);
  const now = Date.now();
  const end = map.notes.reduce((last, note) => Math.max(last, note[2] ?? note[0]), 0);
  for (const [key, round] of attempts) if (now - round.started > attemptLifetime || (round.player === p.id && !round.result)) attempts.delete(key);
  const attempt = uid();
  attempts.set(attempt, { player: p.id, euid, songId, diffId, started: now, end, count: map.notes.length });
  return { attempt };
}

export function acceptDance(p, euid) {
  requireDance(p, euid);
  return { crowns: settleLute(p, euid) };
}

export function submitScore(p, r) {
  const round = attempts.get(r.attempt);
  if (!round || round.player !== p.id || Date.now() - round.started > attemptLifetime) fail('Попытка истекла. Начните песню заново.');
  if (round.result) return round.result;
  if (Date.now() - round.started < round.end - 200) fail('Сначала доиграйте песню.');
  const { count, songId, diffId, euid } = round;
  const s = db.songs[songId];
  if (!s) fail('Песня удалена.');
  if (euid) requireDance(p, euid);
  const { hits, combo } = r;
  const bounded = n => Number.isSafeInteger(n) && n >= 0 && n <= count;
  if (!Array.isArray(hits) || hits.length !== 4 || !hits.every(bounded) || hits.reduce((a, b) => a + b, 0) !== count || !bounded(combo) || combo > count - hits[3]) fail('Некорректный результат.');
  const accuracy = (hits[0] + hits[1] * .7 + hits[2] * .4) / count;
  const acc = Math.round(accuracy * 10000) / 100;
  const score = Math.round(accuracy * 1000000);
  const list = db.scores[diffId] = db.scores[diffId] || [];
  const prev = list.find(x => x.uid === p.id);
  const best = !prev || score > prev.score;
  if (!prev) list.push({ uid: p.id, acc, score, combo, ts: Date.now() });
  else if (best) Object.assign(prev, { acc, score, combo, ts: Date.now() });
  list.sort((a, b) => b.score - a.score);
  let coins = 0;
  if (!euid && dailyLeft(p, 'lute', LUTE_LIMIT) > 0) {
    coins = Math.round(30 * Math.max(0, (acc - 60) / 40));
    dailyUse(p, 'lute', LUTE_LIMIT);
    if (coins) { p.coins += coins; log(p, `+${coins} монет: Лютня Hero, «${s.title}» ${acc.toFixed(2)}%`, 'good'); }
  }
  const crowns = euid ? luteCrowns(p, euid, acc) : null;
  round.result = { coins, best, crowns };
  save();
  return round.result;
}
