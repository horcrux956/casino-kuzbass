/* Ядро: состояние, запросы, утилиты, оболочка доски */
window.K = (() => {
  const K = { S: null, cat: null, view: 'players', params: {}, busy: 0, dirty: false };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const hms = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };
  const hm = h => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}ч ${m % 60}м`; };
  const plural = (n, a, b, c) => { const m = Math.abs(n) % 100, l = m % 10; return m > 10 && m < 20 ? c : l > 1 && l < 5 ? b : l === 1 ? a : c; };
  const date = ts => { const d = new Date(ts); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const safeUrl = u => /^https:\/\//.test(u || '') || /^\/files\//.test(u || '') ? u : '';
  Object.assign(K, { $, $$, esc, hms, hm, plural, date, safeUrl });

  /* ---------- сеть ---------- */
  K.api = async (path, body, opts = {}) => {
    let r;
    try {
      r = await fetch(path, body === undefined ? {} : body instanceof FormData ? { method: 'POST', body } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } catch (error) {
      if (!opts.quiet) K.toast('Нет связи с сервером. Попробуйте ещё раз.', true);
      throw error;
    }
    let j = {}; try { j = await r.json(); } catch {}
    if (!r.ok) { if (!opts.quiet) K.toast(j.error || 'Не получилось. Попробуйте ещё раз.', true); throw new Error(j.error || 'error'); }
    return j;
  };
  K.try = async (fn) => { try { return await fn(); } catch (e) { return null; } };

  /* ---------- игрок, расчёты ---------- */
  K.me = () => K.S && K.S.players.find(p => p.id === K.S.me);
  K.pl = id => K.S && K.S.players.find(p => p.id === id);
  K.place = id => K.S.players.findIndex(p => p.id === id) + 1;
  K.eff = id => K.cat.effects.find(e => e.id === id);
  K.isOwner = () => !!(K.me() && K.me().owner);
  K.skew = 0;
  K.now = () => Date.now() + K.skew;
  K.playMs = g => g ? (g.accMs || 0) + (g.runSince ? K.now() - g.runSince : 0) : 0;
  K.factor = (ms, h) => h > 0 ? Math.min(1, Math.max(0, ms / 3600e3 / h)) ** 0.45 : 1;
  K.current = g => g.movie ? 20 : Math.round(g.price * K.factor(K.playMs(g), g.hltbH));
  K.status = p => {
    if (p.phase === 'playing' && p.game) return (p.game.movie ? 'смотрит ' : '') + p.game.title;
    if (p.phase === 'rolling') return (p.rolls.normal + p.rolls.charged + p.rolls.vile) ? 'играет в кости' : 'ход почти завершён';
    if (p.turnDoneAt) return 'ход завершён';
    return 'выбирает игру';
  };
  const cosmeticOf = (p, type) => K.cat.cosmetics.find(item => item.type === type && item.id === p.cosm?.[type]);
  K.nameStyle = (p, css = 'color') => { const c = cosmeticOf(p, 'color'); return c ? ` style="${css}:${esc(c.v)}"` : ''; };
  K.titleOf = p => cosmeticOf(p, 'title')?.v || '';
  K.characterClasses = p => {
    const frame = cosmeticOf(p, 'frame'), backdrop = cosmeticOf(p, 'backdrop');
    return (frame ? ' frame-' + esc(frame.v) : '') + (backdrop ? ' backdrop-' + esc(backdrop.v) : '');
  };
  K.portraitOf = p => cosmeticOf(p, 'portrait');
  K.portraitArt = (p, portrait = K.portraitOf(p), lazy = false) => portrait
    ? `<img class="character-art" src="${esc(portrait.v)}" alt="${lazy ? '' : esc(portrait.n)}" draggable="false" decoding="async"${lazy ? ' loading="lazy"' : ''}>`
    : `<span class="character-crest" aria-hidden="true">${esc(p.nick.slice(0, 1).toUpperCase())}</span>`;

  /* ---------- иконки ---------- */
  const pip = (cx, cy, c) => `<circle cx="${cx}" cy="${cy}" r="6" fill="${c}"/>`;
  K.ic = {
    die(kind) {
      const f = { charged: ['#e4b45a', '#9c6a1c', '#3b2508'], normal: ['#f3efe6', '#a7a196', '#2b2b2b'], vile: ['#3c3a36', '#16130f', '#d7cfbf'] }[kind];
      return `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M10 22 L34 12 L56 22 L56 46 L32 56 L10 46Z" fill="${f[1]}"/><path d="M10 22 L34 12 L56 22 L32 32Z" fill="${f[0]}"/><path d="M32 32 L56 22 L56 46 L32 56Z" fill="${f[0]}" opacity=".75"/>${pip(33, 22, f[2]).replace('r="6"', 'r="3.5"')}<circle cx="21" cy="34" r="3.2" fill="${f[2]}"/><circle cx="21" cy="44" r="3.2" fill="${f[2]}"/><circle cx="44" cy="33" r="3.2" fill="${f[2]}"/><circle cx="44" cy="45" r="3.2" fill="${f[2]}"/></svg>`;
    },
    pile: `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M8 54c0-6 6-9 12-9-2-6 3-11 10-11-1-6 4-11 10-10 0 4 4 6 6 9 3 3 1 7-2 9 6 1 10 5 10 12z" fill="#6b4a22"/><path d="M14 52c4-2 10-2 14 0M22 44c4-2 9-2 13 0M30 36c2-1 5-1 7 0" stroke="#3b2510" stroke-width="2" fill="none"/></svg>`,
    steam: `<svg viewBox="0 0 32 32" width="26" height="26" aria-label="Steam"><circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="21" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="11" cy="21" r="3" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M3 18l6 2.5M13.5 19.5 18 15" stroke="currentColor" stroke-width="2.2"/></svg>`,
    knight: `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 30c0-12 6-22 15-22 6 0 9 5 9 10v12z" fill="#2a1f16"/><path d="M13 20h18M13 24h18" stroke="#e6d5b0" stroke-width="2"/><path d="M20 8c2-5 8-6 12-3" stroke="#2a1f16" stroke-width="3" fill="none"/><rect x="7" y="30" width="27" height="4" rx="2" fill="#2a1f16"/></svg>`,
    emblem: '<img class="auction-emblem" src="/images/fedora-emblem.webp" alt="" width="34" height="34" draggable="false">',
    gear: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12M20 17h0"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="17" r="2"/></svg>`,
    exit: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/></svg>`,
    beer: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M5 7h10v13H5zM15 10h3v6h-3M5 7c0-3 10-3 10 0"/></svg>`,
    back: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5"><path d="M15 5l-7 7 7 7"/></svg>`,
    fwd: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5"><path d="M9 5l7 7-7 7"/></svg>`,
    hammer: `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M14 4l6 6-3 3-6-6zM12 9l-8 8 3 3 8-8"/></svg>`
  };
  K.dieFace = n => {
    const P = { 1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[28, 28], [50, 50], [72, 72]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]], 5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]], 6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]] }[n] || [];
    return `<svg viewBox="0 0 100 100" aria-label="${n}">${P.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#1f1a15"/>`).join('')}</svg>`;
  };
  K.coin = '<span class="coin" aria-label="монеты">ER</span>';
  K.cover = (src, title, cls = 'cover') => safeUrl(src) ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="${cls}">${esc(title || '')}</div>`;

  /* ---------- уведомления и окна ---------- */
  K.toast = (t, err) => {
    const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = t;
    $('#toasts').appendChild(el);
    setTimeout(() => el.style.opacity = 0, 3800); setTimeout(() => el.remove(), 4300);
  };
  K.modal = (html, { wide, onClose, mount, theme } = {}) => {
    const m = $('#modal');
    const box = $('.mbox', m);
    const scroll = !m.hidden && theme && box.dataset.theme === theme ? box.scrollTop : 0;
    if (K.kbdHandler) { removeEventListener('keydown', K.kbdHandler); K.kbdHandler = null; }
    $('#mbody').innerHTML = html;
    box.classList.toggle('wide', !!wide);
    box.dataset.theme = theme || '';
    const heading = $('#mbody h2');
    if (heading) {
      heading.id ||= 'modal-title';
      box.setAttribute('aria-labelledby', heading.id);
    } else box.removeAttribute('aria-labelledby');
    m.hidden = false; K.modalClose = onClose || null;
    if (mount) mount($('#mbody'));
    box.scrollTop = scroll;
    const f = $('#mbody [autofocus]') || $('#mbody input, #mbody button:not(.lnk)');
    if (f) f.focus({ preventScroll: true });
  };
  K.closeModal = () => {
    if (K.modalLock) return;
    const m = $('#modal'); if (m.hidden) return;
    if (K.kbdHandler) { removeEventListener('keydown', K.kbdHandler); K.kbdHandler = null; }
    m.hidden = true; $('#mbody').innerHTML = '';
    const cb = K.modalClose; K.modalClose = null; if (cb) cb();
    if (K.dirty) K.render();
  };
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('.mclose')) K.closeModal(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden && !document.getElementById('luteplay')) K.closeModal(); });

  /* ---------- маршруты ---------- */
  K.go = (path, replace) => { if (location.pathname !== path) history[replace ? 'replaceState' : 'pushState']({}, '', path); route(); };
  function route() {
    const p = location.pathname.split('/').filter(Boolean);
    K.params = {};
    if (!p.length) K.view = 'players';
    else if (p[0] === 'p' && p[1]) { K.view = 'profile'; K.params.id = p[1]; }
    else if (['rules', 'effects', 'stats', 'tavern'].includes(p[0])) { K.view = p[0]; K.params.sub = p[1]; }
    else K.view = 'players';
    K.render(true);
  }
  addEventListener('popstate', route);
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-go]');
    if (a) { e.preventDefault(); K.go(a.getAttribute('href')); }
  });

  /* ---------- оболочка ---------- */
  const TABS = [['/', 'players', 'Участники'], ['/rules', 'rules', 'Правила'], ['/effects', 'effects', 'Эффекты'], ['/stats', 'stats', 'Статистика']];
  function countdown() {
    const end = K.S && K.S.config.endAt ? new Date(K.S.config.endAt).getTime() : 0;
    if (!end) return 'Дата финала не задана';
    const left = end - K.now();
    if (left <= 0) return 'Ивент завершён';
    const d = Math.floor(left / 86400e3);
    return `До финала ${d} ${plural(d, 'день', 'дня', 'дней')}, ${hms(left % 86400e3)}`;
  }
  K.views = {};
  K.render = force => {
    if (!K.S || !K.cat) return;
    document.title = K.S.config.name;
    if (!K.S.me) { if (force || !$('#authf')) renderAuth(); return; }
    const active = document.activeElement;
    if (!force && (K.busy > 0 || (active && $('#app').contains(active) && /INPUT|TEXTAREA|SELECT/.test(active.tagName)))) { K.dirty = true; tick(); return; }
    K.dirty = false;
    if (K.view === 'tavern') { $('#app').innerHTML = ''; K.views.tavern(); tick(); return; }
    else if (K.tavernClose) K.tavernClose();
    const v = K.views[K.view] || K.views.players;
    const body = v();
    const me = K.me();
    const scrollAreas = '.board :is(.scroll, .effect-panel, .effect-sidebar)';
    const scrolls = force ? [] : $$(scrollAreas).map(p => p.scrollTop);
    const focus = active && $('#app').contains(active) ? [...$$('#app a, #app button')].indexOf(active) : -1;
    $('#app').innerHTML = `<div class="board">
      <header class="masthead">
        <a class="brand" href="/" data-go><span class="brand-mark">${K.ic.emblem}</span><span>${esc(K.S.config.name)}</span></a>
        <div class="account">
          <button class="account-balance" data-act="donate-help" title="Монеты и шкала">${K.coin}<span><b>${me.coins}</b> <span>монет</span></span></button>
          <button class="tool-button" data-act="global-info" title="Глобальные события" aria-label="Глобальные события">${K.ic.hammer}</button>
          <button class="tool-button" data-act="settings" title="Настройки" aria-label="Настройки">${K.ic.gear}</button>
          <button class="tool-button" data-act="logout" title="Выйти" aria-label="Выйти">${K.ic.exit}</button>
        </div>
      </header>
      <section class="event-banner" aria-label="Сведения об аукционе">
        <div><p>Игровой аукцион</p><h1>${esc(K.S.config.name)}</h1><span class="event-time" id="cd">${countdown()}</span></div>
        <div class="guest-window"><img src="/images/window-guest.webp" alt="Гость выглядывает из окна корчмы"></div>
        <a class="btn gold" href="/tavern" data-go>${K.ic.beer} В корчму</a>
      </section>
      <nav class="tabs" aria-label="Разделы">${TABS.map(([h, id, n]) => {
        const on = K.view === id || (id === 'players' && K.view === 'profile');
        return `<a href="${h}" data-go ${on ? 'class="on" aria-current="page"' : ''}>${n}</a>`;
      }).join('')}</nav>
      <main class="frame">${body}</main>
    </div>`;
    $$(scrollAreas).forEach((p, i) => { if (scrolls[i]) p.scrollTop = scrolls[i]; });
    if (!force && focus >= 0) $$('#app a, #app button')[focus]?.focus({ preventScroll: true });
    if (v.after) v.after(force);
    tick();
  };
  function tick() {
    const cd = $('#cd'); if (cd) cd.textContent = countdown();
    $$('[data-timer]').forEach(el => { const p = K.pl(el.dataset.timer); if (p && p.game) el.textContent = hms(K.playMs(p.game)); });
    $$('[data-cur]').forEach(el => { const p = K.pl(el.dataset.cur); if (p && p.game) el.textContent = '+' + K.current(p.game); });
    $$('[data-left]').forEach(el => { const t = Number(el.dataset.left) - K.now(); el.textContent = t > 0 ? hms(t) : 'скоро'; });
  }
  setInterval(tick, 1000);
  document.addEventListener('focusout', () => setTimeout(() => { if (K.dirty && !$('#app').contains(document.activeElement)) K.render(); }, 0));

  /* ---------- вход ---------- */
  function renderAuth() {
    $('#app').innerHTML = `<main class="auth-layout">
      <div class="auth-title"><span>Игровой аукцион</span><h1>${esc(K.S.config.name)}</h1><div class="guest-window"><img src="/images/window-guest.webp" alt="Гость выглядывает из окна корчмы"></div></div>
      <div class="parch mbox auth">
      <div class="tabs2"><button data-auth="login" class="${K.authTab !== 'reg' ? 'on' : ''}">Вход</button><button data-auth="reg" class="${K.authTab === 'reg' ? 'on' : ''}">Регистрация</button></div>
      <form id="authf">
        <div class="field"><label for="al">Логин</label><input class="inp" id="al" name="login" autocomplete="username" required></div>
        <div class="field"><label for="ap">Пароль</label><input class="inp" id="ap" name="password" type="password" autocomplete="${K.authTab === 'reg' ? 'new-password' : 'current-password'}" required></div>
        ${K.authTab === 'reg' ? `<div class="field"><label for="an">Ник на сайте</label><input class="inp" id="an" name="nick" maxlength="24" required></div>
        <div class="field"><label for="ai">Код приглашения</label><input class="inp" id="ai" name="invite" placeholder="если владелец его задал"></div>` : ''}
        <div class="row" style="justify-content:center"><button class="btn gold">${K.authTab === 'reg' ? 'Вступить в ивент' : 'Войти'}</button></div>
      </form>
      <p class="muted auth-hint">${K.authTab === 'reg' ? 'Первый зарегистрированный становится владельцем сайта и может менять настройки.' : 'Забыли пароль? Владелец сайта может выдать новый.'}</p></div></main>`;
    $('#authf').onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const button = $('button', e.target);
      button.disabled = true;
      const result = await K.try(() => K.api(K.authTab === 'reg' ? '/api/register' : '/api/login', f));
      button.disabled = false;
      if (result) connect();
    };
    $$('[data-auth]').forEach(b => b.onclick = () => { K.authTab = b.dataset.auth; renderAuth(); });
  }

  /* ---------- поток состояния ---------- */
  let es = null;
  function connect() {
    if (es) es.close();
    es = new EventSource('/api/stream');
    es.onmessage = ev => {
      const s = JSON.parse(ev.data);
      K.skew = s.now - Date.now();
      const first = !K.S || K.S.me !== s.me;
      K.S = s;
      if (first) route(); else K.render();
      if (K.onState) K.onState();
    };
    es.onerror = () => { /* браузер переподключится сам */ };
  }
  K.reconnect = connect;

  /* ---------- снег ---------- */
  (() => {
    const c = $('#snow'), x = c.getContext('2d');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let W, H, flakes;
    const size = () => { W = c.width = innerWidth; H = c.height = innerHeight; flakes = Array.from({ length: Math.round(W * H / 14000) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 2.2 + .6, s: Math.random() * .6 + .3, w: Math.random() * 2 })); };
    size(); addEventListener('resize', size);
    (function loop() {
      x.clearRect(0, 0, W, H); x.fillStyle = 'rgba(255,255,255,.85)';
      for (const f of flakes) { f.y += f.s; f.x += Math.sin((f.y + f.w * 100) / 60) * .4; if (f.y > H) { f.y = -5; f.x = Math.random() * W; } x.beginPath(); x.arc(f.x, f.y, f.r, 0, 7); x.fill(); }
      if (!document.hidden) requestAnimationFrame(loop); else setTimeout(() => requestAnimationFrame(loop), 1000);
    })();
  })();

  /* ---------- общие кнопки ---------- */
  K.acts = {};
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const f = K.acts[b.dataset.act];
    if (f) { e.preventDefault(); f(b.dataset.arg, b); }
  });

  /* ---------- старт ---------- */
  (async () => {
    try {
      [K.cat, K.S] = await Promise.all([K.api('/api/catalog'), K.api('/api/state')]);
      K.skew = K.S.now - Date.now();
      route();
      connect();
    } catch {
      $('#app').innerHTML = '<div class="parch mbox"><h2>Корчма недоступна</h2><p>Не удалось подключиться к серверу.</p><button class="btn gold" id="connect-retry">Обновить</button></div>';
      $('#connect-retry').onclick = () => location.reload();
    }
  })();
  return K;
})();
