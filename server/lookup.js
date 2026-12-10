// Поиск игр по общему времени All Styles на HowLongToBeat и данным Steam.
import { cache, saveCache } from './store.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const HLTB = 'https://howlongtobeat.com';
const HLTB_SEARCH = HLTB + '/api/search/site';
const hltbHeaders = { 'User-Agent': UA, Referer: HLTB + '/', Origin: HLTB, Accept: 'application/json' };
const T = ms => AbortSignal.timeout(ms);

let hltbAuth;
let tokenRequest;
let retryAfter = 0;

async function hltbToken() {
  if (Date.now() < retryAfter) return null;
  if (hltbAuth?.until > Date.now()) return hltbAuth.token;
  if (tokenRequest) return tokenRequest;
  tokenRequest = (async () => {
    try {
      const r = await fetch(HLTB_SEARCH + '/init?t=' + Date.now(), { headers: hltbHeaders, signal: T(3000) });
      const data = r.ok && r.headers.get('content-type')?.includes('application/json') ? await r.json() : null;
      if (typeof data?.token === 'string' && data.token) {
        hltbAuth = { token: data.token, until: Date.now() + 4 * 60e3 };
        return data.token;
      }
    } catch {}
    retryAfter = Date.now() + 60e3;
    return null;
  })();
  try { return await tokenRequest; }
  finally { tokenRequest = null; }
}

function hltbBody(q) {
  const emptyFilter = () => ({ mode: 'include', values: [] });
  return {
    searchType: 'games', searchTerms: q.split(/\s+/), searchPage: 1, size: 15,
    searchOptions: {
      games: {
        userId: 0, platform: emptyFilter(), sortCategory: 'popular', rangeCategory: 'all',
        rangeTime: { min: null, max: null },
        gameplay: { perspective: emptyFilter(), flow: emptyFilter(), genre: emptyFilter() },
        year: emptyFilter(), modifier: ''
      },
      users: { sortCategory: 'postcount' }, lists: { sortCategory: 'follows' },
      filter: '', sort: 0, randomizer: 0
    },
    useCache: true
  };
}

function validHours(value) {
  const hours = Number(value);
  return Number.isFinite(hours) && hours > 0 && hours < 1000 ? Math.max(.01, Math.round(hours * 100) / 100) : null;
}

async function hltbSite(q) {
  const deadline = T(6500);
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await hltbToken();
    if (!token || deadline.aborted) return null;
    try {
      const r = await fetch(HLTB_SEARCH, {
        method: 'POST', headers: { ...hltbHeaders, 'Content-Type': 'application/json', 'x-auth-token': token },
        body: JSON.stringify(hltbBody(q)), signal: deadline
      });
      if ((r.status === 401 || r.status === 403) && attempt === 0) {
        if (hltbAuth?.token === token) hltbAuth = null;
        continue;
      }
      if (!r.ok) {
        if (r.status === 403 || r.status === 429) retryAfter = Date.now() + 60e3;
        return null;
      }
      const payload = await r.json();
      return Array.isArray(payload?.data) ? payload.data.filter(g => g?.game_name).map(g => ({
        src: 'hltb', hltbId: g.game_id, title: g.game_name,
        hltbH: validHours(Number(g.comp_all) / 3600), votes: g.comp_all_count || 0,
        year: Number(g.release_world) || null,
        cover: g.game_image ? HLTB + '/games/' + encodeURIComponent(g.game_image) : '',
        steamId: Number(g.profile_steam) || null
      })) : null;
    } catch { return null; }
  }
  return null;
}

async function hltbProvider(q) {
  if (!process.env.APISH_KEY) return null;
  const url = new URL('https://api.api.sh/howlongtobeat/v1/search');
  url.searchParams.set('q', q);
  try {
    const r = await fetch(url, { headers: { 'x-api-key': process.env.APISH_KEY }, signal: T(6500), redirect: 'error' });
    if (!r.ok) return null;
    const payload = await r.json();
    return Array.isArray(payload?.items) ? payload.items.filter(g => g?.name).map(g => ({
      src: 'hltb', hltbId: g.id, title: g.name, hltbH: validHours(g.all_styles_hours),
      votes: g.all_styles_count || 0, year: Number(g.release_year) || null,
      cover: typeof g.image === 'string' && g.image.startsWith('https://') ? g.image : '',
      steamId: null
    })) : null;
  } catch { return null; }
}


export async function steamSearch(q) {
  try {
    const r = await fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=russian&cc=US`, { headers: { 'User-Agent': UA }, signal: T(8000) });
    const j = await r.json();
    return (j.items || []).filter(i => i.type === 'app').map(i => ({ src: 'steam', steamId: i.id, title: i.name, cover: i.tiny_image || `https://cdn.cloudflare.steamstatic.com/steam/apps/${i.id}/capsule_231x87.jpg`, hltbH: null, year: null }));
  } catch { return []; }
}

const searches = new Map();
const searchKey = 'all-styles:';

function savedHltbResults(query) {
  const normalize = value => String(value).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const titleQuery = normalize(query);
  if (!titleQuery) return [];

  const matches = new Map();
  for (const [key, entry] of Object.entries(cache.search)) {
    if (!key.startsWith(searchKey) || !entry?.value?.hltb) continue;
    for (const game of entry.value.items || []) {
      if (game.src !== 'hltb' || !game.hltbId || !validHours(game.hltbH)) continue;
      const title = normalize(game.title);
      const score = title === titleQuery ? 3 : title.startsWith(titleQuery) ? 2 : title.includes(titleQuery) ? 1 : 0;
      if (!score || matches.get(game.hltbId)?.until >= entry.until) continue;
      matches.set(game.hltbId, { game, score, until: entry.until });
    }
  }
  return [...matches.values()]
    .sort((a, b) => b.score - a.score || b.game.votes - a.game.votes || b.until - a.until)
    .slice(0, 15).map(({ game }) => game);
}

export async function searchGames(q) {
  q = String(q || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (q.length < 2) return { items: [], hltb: true };
  const key = searchKey + q.toLowerCase();
  const cached = cache.search[key];
  if (cached?.until > Date.now()) return cached.value;
  if (searches.has(key)) return searches.get(key);
  const pending = (async () => {
    const hltb = process.env.APISH_KEY ? await hltbProvider(q) ?? await hltbSite(q) : await hltbSite(q);
    if (hltb === null) {
      if (cached?.value.hltb && cached.value.items.some(game => validHours(game.hltbH))) {
        return { ...cached.value, stale: true };
      }
      const saved = savedHltbResults(q);
      if (saved.length) return { items: saved, hltb: true, stale: true };
    }
    const items = hltb?.length ? hltb.slice(0, 15) : (await steamSearch(q)).slice(0, 10);
    const value = { items, hltb: hltb !== null };
    cache.search[key] = { until: Date.now() + (hltb?.length ? 6 * 3600e3 : 60e3), value };
    saveCache();
    return value;
  })();
  searches.set(key, pending);
  try { return await pending; }
  finally { searches.delete(key); }
}

const steamDetailRequests = new Map();
const STEAM_DETAILS_TTL = 14 * 86400e3;
const STEAM_REVIEW_RETRY = 2 * 60e3;

async function steamReviews(appid) {
  const url = new URL('https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/');
  url.searchParams.set('input_json', JSON.stringify({ appid, languages: ['russian', 'english'], num_per_page: 40, purchase_type: 1 }));
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: T(6000) });
  if (!res.ok) throw new Error(`Steam reviews: ${res.status}`);
  const { response } = await res.json();
  if (!response || !Array.isArray(response.reviews ?? []) || (!response.query_summary && !Array.isArray(response.reviews))) {
    throw new Error('Unexpected Steam reviews response');
  }
  return response;
}

function reviewExcerpt(reviews) {
  const candidates = reviews.map(({ review, language }) => ({ text: String(review || '').replace(/\s+/g, ' ').trim(), language }))
    .filter(({ text }) => text.length >= 20 && /\p{L}/u.test(text));
  const russian = candidates.filter(({ language }) => language === 'russian');
  const preferred = russian.length ? russian : candidates;
  const text = (preferred.find(item => item.text.length <= 280) || preferred[0])?.text || '';
  return text.length > 280 ? text.slice(0, 279).trimEnd() + '…' : text;
}

// Подробности игры из Steam (жанры, разработчик, скриншоты, отзыв и т.п.)
export async function steamDetails(appid) {
  appid = Number(appid);
  if (!appid) return null;
  if (steamDetailRequests.has(appid)) return steamDetailRequests.get(appid);
  const pending = loadSteamDetails(appid);
  steamDetailRequests.set(appid, pending);
  try { return await pending; }
  finally { steamDetailRequests.delete(appid); }
}

async function loadSteamDetails(appid) {
  let entry = cache.steam[appid];
  if (!entry || entry.at <= Date.now() - STEAM_DETAILS_TTL) {
    const game = await steamStoreDetails(appid);
    if (game) {
      entry = cache.steam[appid] = { at: Date.now(), v: game };
      saveCache();
    } else if (!entry) return null;
  }
  if (entry.apiReviewsAt > Date.now() - STEAM_DETAILS_TTL || entry.apiReviewsRetryAt > Date.now()) return entry.v;
  try {
    const { reviews, query_summary: summary } = await steamReviews(appid);
    const total = Number(summary?.total_reviews || 0);
    const positive = Number(summary?.total_positive ?? (total - Number(summary?.total_negative)));
    if (total > 0) {
      entry.v.reviews = total;
      if (positive >= 0 && positive <= total) entry.v.rating = Math.round(positive / total * 100);
    }
    entry.v.review = reviewExcerpt(reviews ?? []) || entry.v.review;
    entry.apiReviewsAt = Date.now();
    delete entry.apiReviewsRetryAt;
  } catch (error) {
    entry.apiReviewsRetryAt = Date.now() + STEAM_REVIEW_RETRY;
    console.warn(`Steam reviews ${appid}: ${error.message}`);
  }
  saveCache();
  return entry.v;
}

async function steamStoreDetails(appid) {
  try {
    const r = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appid}&l=russian&cc=US`, { headers: { 'User-Agent': UA }, signal: T(10000) });
    const j = await r.json();
    const d = j && j[appid] && j[appid].success ? j[appid].data : null;
    if (!d) return null;
    const yearM = String(d.release_date && d.release_date.date || '').match(/(19|20)\d\d/);
    return {
      steamId: appid, title: d.name,
      year: yearM ? Number(yearM[0]) : null,
      genres: (d.genres || []).map(g => g.description),
      tags: (d.categories || []).map(g => g.description).slice(0, 12),
      dev: d.developers || [], pub: d.publishers || [],
      ru: /Russian|русский/i.test(d.supported_languages || ''),
      metacritic: d.metacritic ? d.metacritic.score : null,
      reviews: d.recommendations?.total || 0,
      rating: null,
      screenshots: (d.screenshots || []).map(s => s.path_full).slice(0, 12),
      cover: d.header_image || '',
      review: ''
    };
  } catch { return null; }
}

export async function steamResolve(name) {
  const k = 'n:' + name.toLowerCase();
  if (cache.steam[k]) return cache.steam[k];
  const r = await steamSearch(name);
  const exact = r.find(i => i.title.toLowerCase() === name.toLowerCase()) || r[0];
  if (!exact) return null;
  cache.steam[k] = exact.steamId; saveCache();
  return exact.steamId;
}
