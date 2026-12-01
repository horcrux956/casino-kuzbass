/* Преобразование формата .osu в четыре дорожки Лютни Hero. */
const maxTime = 15 * 60e3;
const laneGap = 60;
const releaseGap = 55;
const closestLanes = [[0, 1, 2, 3], [1, 2, 0, 3], [2, 1, 3, 0], [3, 2, 1, 0]];
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

function readSections(text) {
  const sections = new Map();
  let section;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    const match = /^\[([^\]]+)\]$/.exec(line);
    if (match) {
      section = [];
      sections.set(match[1], section);
    } else section?.push(line);
  }
  return sections;
}

function readFields(lines = []) {
  const values = {};
  for (const line of lines) {
    const end = line.indexOf(':');
    if (end > 0) values[line.slice(0, end).trim()] = line.slice(end + 1).trim();
  }
  return values;
}

function adaptObjects(objects, mode) {
  const notes = [];
  const previous = [null, null, null, null];
  let right = false;
  for (const { time, x, sound, end } of objects) {
    const preferred = mode === 1
      ? ((sound & (2 | 8)) ? (right ? 3 : 0) : (right ? 2 : 1))
      : clamp(Math.floor(x / 128), 0, 3);
    right = !right;
    const lane = closestLanes[preferred].find(i => !previous[i] || time - previous[i][0] >= laneGap);
    if (lane === undefined) continue;
    const prior = previous[lane];
    if (prior?.length === 3 && prior[2] > time - releaseGap) {
      const tail = time - releaseGap;
      if (tail - prior[0] >= 100) prior[2] = tail;
      else prior.pop();
    }
    const note = end - time >= 100 ? [time, lane, end] : [time, lane];
    notes.push(note);
    previous[lane] = note;
  }
  return notes;
}

export function parseOsu(text) {
  const sections = readSections(text);
  const general = readFields(sections.get('General'));
  const meta = readFields(sections.get('Metadata'));
  const difficulty = readFields(sections.get('Difficulty'));
  const mode = Number(general.Mode ?? 0);
  if (!Number.isInteger(mode) || mode < 0 || mode > 3 || !general.AudioFilename) return null;
  const adapted = mode !== 3 || Number(difficulty.CircleSize) !== 4;
  const objects = [];
  for (const line of sections.get('HitObjects') || []) {
    const [sx, , st, flags, sound, param, spans, length] = line.split(',');
    const x = Number(sx), time = Number(st), type = Number(flags);
    if (!Number.isFinite(x) || !Number.isSafeInteger(time) || time < 0 || time > maxTime || !(type & (1 | 2 | 8 | 128))) continue;
    objects.push({ time, x, type, sound: Number(sound), param, spans: Number(spans), length: Number(length), end: 0 });
  }
  objects.sort((a, b) => a.time - b.time);
  if (!objects.length || objects.length > 25000) return null;

  const points = (sections.get('TimingPoints') || []).map(line => {
    const [time, beat, , , , , flag] = line.split(',');
    return { time: Number(time), beat: Number(beat), inherited: flag === '0' };
  }).filter(p => Number.isFinite(p.time) && Number.isFinite(p.beat)).sort((a, b) => a.time - b.time);
  let beat = points.find(p => !p.inherited && p.beat > 0)?.beat || 500;
  let speed = 1;
  let pointIndex = 0;
  const sliderMultiplier = clamp(Number(difficulty.SliderMultiplier) || 1.4, .1, 10);
  for (const note of objects) {
    while (pointIndex < points.length && points[pointIndex].time <= note.time) {
      const point = points[pointIndex++];
      if (!point.inherited && point.beat > 0) {
        beat = point.beat;
        speed = 1;
      } else if (point.inherited && point.beat < 0) speed = clamp(-100 / point.beat, .1, 10);
    }
    let tail = 0;
    if (note.type & 128) tail = Number(note.param?.split(':')[0]);
    else if (adapted && note.type & 8) tail = Number(note.param);
    else if (adapted && note.type & 2 && note.spans > 0 && note.length > 0) {
      tail = note.time + beat * note.length * note.spans / (sliderMultiplier * 100 * speed);
    }
    if (Number.isFinite(tail) && tail > note.time) note.end = Math.min(maxTime, Math.round(tail));
  }

  const notes = adapted ? adaptObjects(objects, mode) : objects.map(({ time, x, end }) => {
    const lane = clamp(Math.floor(x / 128), 0, 3);
    return end > time ? [time, lane, end] : [time, lane];
  });
  let background = '';
  for (const event of sections.get('Events') || []) {
    const match = /^(?:0|Background)\s*,\s*-?\d+\s*,\s*(?:"([^"]+)"|([^,]+))/i.exec(event);
    if (match) { background = (match[1] || match[2]).trim(); break; }
  }
  return {
    audio: general.AudioFilename, background, offset: clamp(Number(general.AudioLeadIn) || 0, 0, 5000),
    title: (meta.TitleUnicode || meta.Title || 'Без названия').slice(0, 120),
    artist: (meta.ArtistUnicode || meta.Artist || '').slice(0, 100),
    creator: (meta.Creator || '').slice(0, 60), version: (meta.Version || 'Normal').slice(0, 80),
    mode, adapted, notes
  };
}
