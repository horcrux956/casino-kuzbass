/* Корчма: зал, мини-игры, кости-покер, объявления, косметика */
(() => {
  const { $, $$, esc, plural } = K;
  const layer = () => $('#layer');

  /* ---------- зал ---------- */
  const rooms = [
    ['mg-menu', '✧', 'Мини-игры', 'Загадки, викторины и другие игры'],
    ['poker', '⚄', 'Кости-покер', 'Партии с друзьями и ботами'],
    ['lute', '♬', 'Лютня Hero', 'Ритм-игра и рекорды'],
    ['board', '▤', 'Объявления', 'Записки участников'],
    ['shop', '◇', 'Косметика', 'Портреты, рамки, титулы и цвет ника']
  ];
  const openTavernSection = () => {
    const action = K.params.sub === 'games' ? 'mg-menu' : K.params.sub === 'cosmetics' ? 'shop' : '';
    if (action) { K.params.sub = null; K.acts[action](); }
  };

  K.views.tavern = () => {
    const me = K.me();
    let el = $('#tavern');
    if (el) {
      $('.tavern-coins', el).textContent = me.coins;
      openTavernSection();
      return;
    }
    el = document.createElement('main');
    el.id = 'tavern';
    el.className = 'tavern';
    el.innerHTML = `<div class="tavern-inner">
      <header class="tavern-top"><a class="btn" href="/" data-go>К аукциону</a><div class="account">
        <span class="account-balance">${K.coin}<b class="tavern-coins">${me.coins}</b> монет</span>
        <button class="tool-button" data-act="settings" aria-label="Настройки" title="Настройки">${K.ic.gear}</button>
      </div></header>
      <div class="tavern-title"><h1>Зал корчмы</h1></div>
      <div class="tavern-menu" aria-label="Занятия в корчме">${rooms.map(([act, icon, name, description]) => `<button type="button" class="tavern-room" data-act="${act}"><span class="room-icon" aria-hidden="true">${icon}</span><span><b>${name}</b><small>${description}</small></span></button>`).join("")}</div>
    </div>`;
    layer().appendChild(el);
    openTavernSection();
  };
  K.tavernClose = () => $("#tavern")?.remove();

  /* ---------- меню мини-игр ---------- */
  const ICONS = {
    wordle: `<svg viewBox="0 0 64 64" fill="none" stroke="#2a1f16" stroke-width="2.4"><rect x="4" y="8" width="56" height="14"/><path d="M15 8v14M26 8v14M37 8v14M48 8v14"/><rect x="4" y="28" width="56" height="12"/><rect x="4" y="44" width="56" height="12"/><path d="M15 28v28M26 28v28M37 28v28M48 28v28"/></svg>`,
    shot: `<svg viewBox="0 0 64 64" fill="none" stroke="#2a1f16" stroke-width="2.4"><rect x="4" y="6" width="50" height="38"/><path d="M8 38l12-14 10 10 8-6 12 10"/><circle cx="40" cy="16" r="4"/><circle cx="48" cy="48" r="10" fill="#e6d5b0"/><path d="M45 45a3 3 0 1 1 4 3v2M48 54v.5"/></svg>`,
    riddles: `<svg viewBox="0 0 64 64" fill="none" stroke="#2a1f16" stroke-width="2.4"><path d="M12 6h40v50H18c-4 0-6-3-6-6z"/><path d="M28 22a5 5 0 1 1 7 5c-2 1-3 2-3 5M32 38v1"/></svg>`,
    quiz: `<svg viewBox="0 0 64 64" fill="none" stroke="#2a1f16" stroke-width="2.4"><rect x="12" y="8" width="40" height="50" rx="3"/><rect x="24" y="4" width="16" height="8" rx="2"/><path d="M18 22l3 3 5-5M30 23h16M18 34l3 3 5-5M30 35h16M18 46h8M30 47h16"/></svg>`,
    straws: `<svg viewBox="0 0 64 64" fill="none" stroke="#2a1f16" stroke-width="2.4"><path d="M18 6l8 46M30 4l2 48M42 10l-6 42M24 52l-4 8h24l-4-8z"/></svg>`,
    converge: `<svg viewBox="0 0 64 64" fill="none" stroke="#2a1f16" stroke-width="2.4"><rect x="4" y="6" width="14" height="18"/><rect x="25" y="4" width="14" height="18"/><rect x="46" y="6" width="14" height="18"/><path d="M11 28l14 14M32 26v14M53 28L39 42"/><path d="M32 42l8 8-8 8-8-8z"/></svg>`
  };
  const GAMES = [
    ['wordle', 'Что-то на Старшей речи', 'Отгадывайте слово по буквам'],
    ['shot', 'Узнай по скриншоту', 'Отгадывайте игру по скриншотам'],
    ['riddles', 'Бардовские загадки', 'Отгадывайте загадки'],
    ['quiz', 'О, счастливчик!', 'Ответьте на пять вопросов с вариантами ответа'],
    ['straws', 'Игра в соломинки', 'Тяни жребий, рискуй ради большей награды'],
    ['converge', 'Сходится', 'Отгадывайте игру по общим признакам']
  ];
  const gameTitle = id => GAMES.find(game => game[0] === id)?.[1] || 'Мини-игры';
  function gameModal(game, html, options = {}) {
    K.modal(html, { ...options, theme: 'minigame-' + game, mount: body => {
      if (ICONS[game]) {
        const title = $('h2', body);
        title.classList.add('mg-title');
        title.insertAdjacentHTML('afterbegin', `<span aria-hidden="true">${ICONS[game]}</span>`);
      }
      options.mount?.(body);
    } });
  }

  K.acts['mg-menu'] = async () => {
    gameModal('menu', '<h2>Мини-игры</h2><p id="mg-loading" role="status">Загружаем игры…</p>', { wide: true });
    const loading = $('#mg-loading');
    const left = await K.try(() => K.api('/api/mg/limits', undefined, { quiet: true })) || {};
    if (!loading.isConnected) return;
    gameModal('menu', `<h2>Мини-игры</h2><div class="mg-grid">${GAMES.map(([id, n, d]) => `
      <button class="mg-card" data-game="${id}" data-act="mg" data-arg="${id}" ${left[id] === 0 ? 'disabled' : ''}>
        <span class="mg-emblem" aria-hidden="true">${ICONS[id]}</span><b>${n}</b><span class="mg-blurb">${d}</span>
        ${left[id] != null ? `<small>${left[id] ? 'Попыток сегодня: ' + left[id] : 'Попытки на сегодня закончились'}</small>` : id === 'straws' ? '<small>Ставка 3 монеты</small>' : ''}
      </button>`).join('')}</div>`, { wide: true });
  };
  K.acts.mg = id => {
    if (id !== 'wordle') return openGame(id, 'coins');
    gameModal('wordle', `<h2>${gameTitle(id)}</h2><p>Выберите длину слова. На ответ даётся шесть попыток.</p>
      <div class="opts">${[5, 6].map(len => `<button data-act="wordle-start" data-arg="${len}"><i>${len}</i>${len} букв</button>`).join('')}</div>`);
  };
  K.acts['wordle-start'] = len => openGame('wordle', 'coins', null, { len: Number(len) });

  /* ---------- запуск игр (монеты или кроны) ---------- */
  K.playEffect = euid => {
    const me = K.me(); const card = me.effects.find(e => e.uid === euid); if (!card) return;
    const e = K.eff(card.id);
    if (e.mg === 'poker') { K.go('/tavern'); setTimeout(() => pokerBot(null, null, euid), 50); return; }
    if (e.mg === 'lute') { K.go('/tavern'); setTimeout(() => K.openLute(euid), 50); return; }
    if (e.mg === 'geo' || e.mg === 'daily') return externalGame(e, euid);
    openGame(e.mg, 'crowns', euid);
  };
  let S = null;
  let actionPending = false;
  async function openGame(game, mode, euid, opts = {}) {
    if (game === 'converge' && mode === 'coins' && !opts.tier) return convergeTier();
    const steam = ['shot', 'converge'].includes(game);
    gameModal(game, `<h2>${gameTitle(game)}</h2><p id="mg-start-loading" role="status">${steam ? 'Загружаем данные из Steam…' : 'Готовим игру…'}</p>`);
    const loading = $('#mg-start-loading');
    const s = await K.try(() => K.api('/api/mg/start', { game, mode, opts: { ...opts, euid } }));
    if (!loading.isConnected) return;
    if (!s) {
      gameModal(game, `<h2>${gameTitle(game)}</h2><p>Не удалось начать игру.</p>${mode === 'coins' ? '<button class="btn" data-act="mg-menu">К мини-играм</button>' : ''}`);
      return;
    }
    S = { ...s, euid };
    typed = '';
    shotView = 0;
    draw();
  }
  async function act(action, data) {
    if (!S || S.done || actionPending) return;
    const round = S;
    const title = $('.mg-title');
    actionPending = true;
    const result = await K.try(() => K.api('/api/mg/act', { sid: round.sid, action, data }));
    actionPending = false;
    if (result && title?.isConnected && S === round) {
      S = { ...result, euid: round.euid };
      typed = '';
      draw();
    }
    return result;
  }
  const head = (left, right = '') => `<div class="mg-head"><span>${left}</span><span>${right}</span></div>`;
  const rew = n => `<span class="reward">${n > 0 ? '+' : ''}${n} ${K.coin}</span>`;
  function endLine() {
    if (!S.done) return '';
    const txt = S.mode === 'crowns' ? `<b>${S.crowns > 0 ? '+' : ''}${S.crowns ?? 0}</b> ${plural(S.crowns || 0, 'крона', 'кроны', 'крон')}` : S.reward ? rew(S.reward) : 'Без награды';
    const again = S.game === 'wordle' ? `data-act="wordle-start" data-arg="${S.len}"` : `data-act="mg" data-arg="${S.game}"`;
    return `<div class="mg-result"><span>Итог игры</span><strong>${txt}</strong></div><div class="row mg-result-actions">${S.mode === 'coins' ? `<button class="btn gold" ${again}>Ещё раз</button><button class="btn" data-act="mg-menu">Все игры</button>` : '<button class="btn gold" onclick="K.closeModal()">Готово</button>'}</div>`;
  }
  function draw() {
    const g = S.game;
    if (g === 'wordle') return drawWordle();
    if (g === 'riddles') return drawRiddles();
    if (g === 'quiz') return drawQuiz();
    if (g === 'straws') return drawStraws();
    if (g === 'shot') return drawShot();
    if (g === 'converge') return drawConverge();
  }

  /* ---------- Старшая речь ---------- */
  let typed = '';
  const KB = ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю'];
  function kbd(marks, enter = 'ввод') {
    return `<div class="kbd">${KB.map((r, i) => `<div>${i === 2 ? '<button class="wide" data-k="back" aria-label="Стереть">⌫</button>' : ''}${[...r].map(c => `<button data-k="${c}" class="${marks[c] || ''}">${c.toUpperCase()}</button>`).join('')}${i === 2 ? `<button class="wide" data-k="enter">${enter}</button>` : ''}</div>`).join('')}</div>`;
  }
  function bindKbd(onKey) {
    const accept = key => { if (!actionPending) onKey(key); };
    $$('#mbody [data-k]').forEach(b => b.onclick = () => accept(b.dataset.k));
    K.kbdHandler = e => {
      if ($('#modal').hidden || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); accept('enter'); }
      else if (e.key === 'Backspace') { e.preventDefault(); accept('back'); }
      else if (/^[а-яё]$/i.test(e.key)) accept(e.key.toLowerCase().replace('ё', 'е'));
    };
    addEventListener('keydown', K.kbdHandler);
  }
  function drawWordle() {
    const marks = {};
    const pr = { no: 0, near: 1, ok: 2 };
    S.rows.forEach(r => [...r.w].forEach((c, i) => { if (!marks[c] || pr[r.m[i]] > pr[marks[c]]) marks[c] = r.m[i]; }));
    const reward = S.mode === 'crowns' ? '' : rew([12, 10, 8, 6, 4, 2][S.rows.length] || 0);
    const rows = Array.from({ length: 6 }, (_, i) => {
      const r = S.rows[i];
      const t = !r && i === S.rows.length && !S.done ? typed : '';
      return `<div class="wrow" style="grid-template-columns:repeat(${S.len},auto)">${Array.from({ length: S.len }, (_, j) => `<div class="wcell ${r ? r.m[j] : t[j] ? 'typing' : ''}">${r ? r.w[j] : (t[j] || '')}</div>`).join('')}</div>`;
    }).join('');
    gameModal('wordle', `<h2>Что-то на Старшей речи</h2>${head(S.done ? `Попыток: <b>${S.rows.length}</b> / 6` : `Попытка <b>${S.rows.length + 1}</b> / 6 · ${S.len} букв`)}
      <div class="row" style="justify-content:center;align-items:flex-start;gap:16px"><div class="wgrid" ${S.done ? '' : 'tabindex="-1" autofocus aria-label="Поле слова"'}>${rows}</div>${!S.done ? `<div style="padding-top:10px">${reward}</div>` : ''}</div>
      ${S.done ? `<p style="text-align:center;font-size:18px">Слово: <b style="text-transform:uppercase">${esc(S.word)}</b></p>${endLine()}` : kbd(marks)}`, { wide: true, mount: () => !S.done && bindKbd(k => {
        if (k === 'back') typed = typed.slice(0, -1);
        else if (k === 'enter') { if (typed.length === S.len) { act('guess', { word: typed }); return; } }
        else if (typed.length < S.len) typed += k;
        drawWordle();
      }) });
  }

  /* ---------- загадки ---------- */
  function drawRiddles() {
    const dots = `<div class="dots">${Array.from({ length: S.n }, (_, i) => `<i class="${i < S.marks.length ? (S.marks[i] ? 'ok' : 'no') : i === S.i ? 'cur' : ''}"></i>`).join('')}</div>`;
    const last = S.last ? `<p style="text-align:center">${S.last.ok ? '<b style="color:var(--green)">Верно!</b>' : `Ответ: <b>${esc(S.last.answer)}</b>`}</p>` : '';
    if (S.done) return gameModal('riddles', `<h2>Бардовские загадки</h2>${head(`Отгадано ${S.ok} из ${S.n}`, dots)}${last}${endLine()}`, { wide: true });
    const L = S.q.len;
    gameModal('riddles', `<h2>Бардовские загадки</h2>${head(`Загадка <b>${S.i + 1}</b> / ${S.n} · ${L} букв`, dots)}
      ${last}<div class="card-note">${esc(S.q.text)}</div>
      <div class="row" style="justify-content:center;gap:16px"><div class="riddle-answer" tabindex="-1" autofocus aria-label="Поле ответа">${Array.from({ length: L }, (_, j) => `<div class="wcell ${typed[j] ? 'typing' : ''}">${typed[j] || ''}</div>`).join('')}</div>${S.mode === 'coins' ? rew(3) : ''}</div>
      ${kbd({})}<div class="row" style="justify-content:center;margin-top:10px"><button class="lnk" data-act="rskip">Не знаю</button></div>`, { wide: true, mount: () => bindKbd(k => {
        if (k === 'back') typed = typed.slice(0, -1);
        else if (k === 'enter') { if (typed.length) { act('answer', { answer: typed }); return; } }
        else if (typed.length < L) typed += k;
        drawRiddles();
      }) });
  }
  K.acts.rskip = () => act('skip', {});

  /* ---------- О, счастливчик ---------- */
  function drawQuiz() {
    const dots = `<div class="dots">${Array.from({ length: S.n }, (_, i) => `<i class="${i < S.marks.length ? (S.marks[i] ? 'ok' : 'no') : i === S.i ? 'cur' : ''}"></i>`).join('')}</div>`;
    const last = S.last ? `<p style="text-align:center">${S.last.ok ? '<b style="color:var(--green)">Верно!</b>' : `Правильно: <b>${esc(S.last.answer)}</b>`}</p>` : '';
    if (S.done) return gameModal('quiz', `<h2>О, счастливчик!</h2>${head(`Верных ответов: ${S.ok} из ${S.n}`, dots)}${last}${endLine()}`);
    gameModal('quiz', `<h2>О, счастливчик!</h2>${head(`Вопрос <b>${S.i + 1}</b> / ${S.n} · сложность ${S.q.diff} ${S.mode === 'coins' ? '+' + S.q.diff + ' ' + K.coin : ''}`, dots)}${last}
      <div class="card-note">${esc(S.q.text)}</div>
      <div class="opts">${S.q.options.map((o, i) => `<button data-act="qopt" data-arg="${i}"><i>${i + 1}</i>${esc(o)}</button>`).join('')}</div>
      <p class="muted" style="text-align:center;font-size:13px">Ответить можно и клавишами 1–4</p>`, { mount: () => {
        K.kbdHandler = e => { if (!$('#modal').hidden && /^[1-4]$/.test(e.key)) K.acts.qopt(Number(e.key) - 1); };
        addEventListener('keydown', K.kbdHandler);
      } });
  }
  K.acts.qopt = i => act('answer', { option: Number(i) });

  /* ---------- соломинки ---------- */
  function drawStraws() {
    const tbl = S.table;
    const rows = [5, 4, 3, 2, 1].map(n => {
      const shorts = n, longs = 6 - n;
      return `<div class="${n === S.step + 1 && !S.done ? 'cur' : n <= S.step ? 'done' : ''}"><i>${n}</i><span class="sticks">${'<span></span>'.repeat(longs)}${'<span class="s"></span>'.repeat(shorts)}</span><b>+${tbl[n - 1]} ${S.mode === 'coins' ? K.coin : 'кр.'}</b></div>`;
    }).join('');
    const hand = `<svg viewBox="0 0 300 380" class="hand" aria-hidden="true">${Array.from({ length: 6 }, (_, i) => `<g data-act="${S.done ? '' : 'sdraw'}" style="cursor:${S.done ? 'default' : 'pointer'}"><rect x="${60 + i * 32}" y="${30 + Math.abs(2.5 - i) * 8}" width="16" height="200" rx="6" fill="#e9c879" stroke="#9c7a2e" stroke-width="2" transform="rotate(${(i - 2.5) * 6} ${68 + i * 32} 230)"/></g>`).join('')}
      <path d="M40 220 q20-40 100-40 q110 0 130 40 q20 60-10 120 q-40 50-120 40 q-90-10-100-80z" fill="#e2a886"/><path d="M70 230 q60-20 180 0 M80 270 q60-14 170 4 M90 308 q60-10 150 6" stroke="#b5775a" stroke-width="4" fill="none"/></svg>`;
    const status = S.done ? (S.lost ? '<p class="verdict" style="color:#ff9b88">Короткая соломинка!</p>' : '<p class="verdict" style="color:var(--gold2)">Награда забрана</p>') : `<p>Попытка ${S.step + 1} из 5. В кулаке коротких: <b style="color:#ff9b88">${S.step + 1}</b> из 6.</p>`;
    gameModal('straws', `<h2>Игра в соломинки</h2><div class="dark"><div class="straws-wrap"><div><p>${S.mode === 'coins' ? 'Ставка 3 монеты. Вытяните длинную — награда ваша, а ставка вернётся.' : 'Награда в кронах.'} Забрать можно после любой удачной попытки. Короткая соломинка ${S.mode === 'coins' ? 'забирает ставку' : 'отнимает 5 крон'}.</p>
      <div class="stable">${rows}</div>${status}
      <div class="row">${!S.done ? `<button class="btn gold" data-act="sdraw">Тянуть</button>${S.step ? `<button class="btn" data-act="stake">Забрать +${tbl[S.step - 1]}</button>` : ''}` : ''}</div></div>
      <div>${hand}</div></div></div>${endLine()}`, { wide: true });
  }
  K.acts.sdraw = () => act('draw', {});
  K.acts.stake = () => act('take', {});

  /* ---------- автодополнение игр Steam ---------- */
  function autocomplete(input, list, onPick) {
    let t, items = [], idx = -1;
    const show = () => { list.hidden = !items.length; list.innerHTML = items.map((it, i) => `<button type="button" class="${i === idx ? 'on' : ''}" data-i="${i}">${K.safeUrl(it.cover) ? `<img src="${esc(it.cover)}" alt="" referrerpolicy="no-referrer">` : ''}${esc(it.title)}</button>`).join(''); $$('button', list).forEach(b => b.onclick = () => { onPick(items[b.dataset.i]); items = []; show(); }); };
    input.oninput = () => {
      clearTimeout(t); delete input.dataset.id; items = []; idx = -1; show();
      const q = input.value.trim();
      if (q.length < 2) return;
      t = setTimeout(async () => {
        const r = await K.try(() => K.api('/api/steam-search?q=' + encodeURIComponent(q), undefined, { quiet: true }));
        if (!input.isConnected || input.value.trim() !== q) return;
        items = (r?.items || []).slice(0, 8);
        show();
      }, 300);
    };
    input.onkeydown = e => {
      if (e.key === 'ArrowDown') { idx = Math.min(items.length - 1, idx + 1); show(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { idx = Math.max(0, idx - 1); show(); e.preventDefault(); }
      else if (e.key === 'Enter') { e.preventDefault(); if (items[idx >= 0 ? idx : 0]) { onPick(items[idx >= 0 ? idx : 0]); items = []; show(); } else onPick(null); }
    };
  }

  /* ---------- Узнай по скриншоту ---------- */
  let shotView = 0;
  function drawShot() {
    const shots = S.shots;
    if (shotView >= shots.length) shotView = shots.length - 1;
    gameModal('shot', `<h2>Узнай по скриншоту</h2>${head(`Осталось попыток: <b>${5 - S.tries}</b> / 5`)}
      <div class="shots">${S.done && S.answer ? `<div class="row" style="justify-content:center">${K.safeUrl(S.answer.cover) ? `<img src="${esc(S.answer.cover)}" alt="" style="max-width:320px" referrerpolicy="no-referrer">` : ''}</div><p class="verdict">${S.win ? 'Угадано: ' : 'Это была '}${esc(S.answer.title)}</p>` : `<img class="main" src="${esc(shots[shotView] || '')}" alt="Скриншот ${shotView + 1}" referrerpolicy="no-referrer"><div class="muted" style="text-align:right;font-weight:600">СКРИНШОТ ${shotView + 1} / 5</div>`}
      <div class="thumbs">${Array.from({ length: 5 }, (_, i) => shots[i] ? `<button class="${i === shotView ? 'on' : ''}" data-act="shotv" data-arg="${i}" aria-label="Скриншот ${i + 1}" aria-pressed="${i === shotView}"><img src="${esc(shots[i])}" alt="" referrerpolicy="no-referrer"></button>` : `<button disabled aria-label="Скриншот ${i + 1} закрыт">${i + 1}</button>`).join('')}</div></div>
      ${S.guesses.length ? `<p class="muted">Было: ${S.guesses.map(g => esc(g.title)).join(', ')}</p>` : ''}
      ${S.done ? endLine() : `<p class="muted">Узнайте игру по скриншоту. Каждый промах или пропуск открывает следующий. Сейчас: ${rew([10, 8, 6, 4, 2][S.tries])}</p>
      <div class="row"><div class="ac" style="flex:1 1 300px"><input class="inp" id="shq" placeholder="Начните вводить название…" autocomplete="off"><div class="ac-list" id="shl" hidden></div></div><button class="btn gold" data-act="shotans">Ответить</button><button class="lnk" data-act="shotskip">Пропустить</button></div>`}`,
      { wide: true, mount: m => { const q = $('#shq', m); if (q) autocomplete(q, $('#shl', m), it => { if (it) { q.value = it.title; q.dataset.id = it.steamId; } K.acts.shotans(); }); } });
  }
  K.acts.shotv = i => {
    if (actionPending) return;
    const query = $('#shq')?.value;
    shotView = Number(i);
    drawShot();
    if (query && $('#shq')) $('#shq').value = query;
  };
  K.acts.shotans = () => { const q = $('#shq'); if (!q || !q.value.trim()) return; shotView = Math.min(4, S.tries + 1); act('guess', { title: q.value.trim(), steamId: q.dataset.id || null }); };
  K.acts.shotskip = () => { shotView = Math.min(4, S.tries + 1); act('skip', {}); };

  /* ---------- Сходится ---------- */
  const TIERS = [[1, 'Хиты'], [2, 'Известные'], [3, 'Любые'], [4, 'Для знатоков']];
  function convergeTier() {
    gameModal('converge', `<h2>Сходится</h2><p>Загадана игра. Каждая попытка показывает общие признаки: год, оценку, жанры и другие сведения. Отзыв откроется после третьей попытки.</p>
      <p class="lbl" style="text-align:center">Из каких игр загадать</p><div class="row" style="justify-content:center">${TIERS.map(([t, n]) => `<button class="btn ${t === 2 ? 'gold' : ''}" data-act="ctier" data-arg="${t}">${n}</button>`).join('')}</div>`);
  }
  K.acts.ctier = t => openGame('converge', 'coins', null, { tier: Number(t) });
  function drawConverge() {
    const k = S.known || {};
    const hint = (f, v, fmt) => { const h = k.hint && k.hint[f]; return v != null ? fmt(v) : h && h.a && h.a !== '?' ? `${h.a === '↑' ? 'больше' : 'меньше'} чем ${fmt(h.v)}` : '?'; };
    const fame = v => ['', 'малоизвестная', 'известная', 'популярная', 'хит'][v] || v;
    const list = arr => arr && arr.length ? arr.map(esc).join(', ') : '—';
    gameModal('converge', `<h2>Сходится</h2>${head(`Осталось попыток: <b>${10 - S.tries}</b> / 10`, S.done ? '' : rew(S.now))}
      ${S.done ? `<div class="row" style="justify-content:center;gap:16px">${S.answer && K.safeUrl(S.answer.cover) ? `<img src="${esc(S.answer.cover)}" alt="" style="max-width:280px" referrerpolicy="no-referrer">` : ''}<p class="verdict">${S.win ? 'Угадано: ' : 'Это была '}${esc(S.answer ? S.answer.title : '')}</p></div>${endLine()}`
        : `<p><b>${S.tries ? 'Следующая догадка?' : 'С какой игры начнём?'}</b> <span class="muted">Угадайте игру: каждая попытка показывает, что у неё общего с загаданной.</span></p>
      <div class="row"><div class="ac" style="flex:1 1 300px"><input class="inp" id="cvq" placeholder="Начните вводить название…" autocomplete="off"><div class="ac-list" id="cvl" hidden></div></div><button class="btn gold" data-act="cvans">Ответить</button></div>`}
      <div class="note" style="margin-top:10px">${S.review ? `<b>Отзыв из Steam</b><br>${esc(S.review)}` : S.tries < 3 ? 'Отзыв откроется после 3-й попытки' : 'Для этой игры пока не удалось подобрать отзыв в Steam.'}</div>
      <div class="known"><div class="vert">Что известно</div><div class="cells">
        <div><small>Год</small>${hint('year', k.year, v => v)}</div><div><small>Оценка Steam</small>${hint('rating', k.rating, v => v + '%')}</div><div><small>Известность</small>${hint('fame', k.fame, fame)}</div><div><small>Русский язык</small>${k.ru == null ? '?' : k.ru ? 'есть' : 'нет'}</div><div><small>Попыток</small>${S.tries}</div>
        <div class="wide"><div><small>Жанры</small>${list(k.genres)}</div><div><small>Метки</small>${list(k.tags)}</div><div><small>Разработчик</small>${list(k.dev)}</div><div><small>Издатель</small>${list(k.pub)}</div></div></div></div>
      <div>${S.guesses.length ? S.guesses.map(g => `<div class="guess">${K.safeUrl(g.cover) ? `<img src="${esc(g.cover)}" alt="" referrerpolicy="no-referrer">` : '<span></span>'}<div><b style="font:600 18px var(--f-head);text-transform:uppercase">${esc(g.title)}</b><div class="ginfo">
        <span class="${g.cmp.year.a === '=' ? 'hit' : g.cmp.year.a === '↑' ? 'up' : g.cmp.year.a === '↓' ? 'down' : ''}">${g.cmp.year.v || '?'}</span>
        <span class="${g.cmp.rating.a === '=' ? 'hit' : g.cmp.rating.a === '↑' ? 'up' : g.cmp.rating.a === '↓' ? 'down' : ''}">${g.cmp.rating.v != null ? g.cmp.rating.v + '%' : '?'}</span>
        <span class="${g.cmp.fame.a === '=' ? 'hit' : g.cmp.fame.a === '↑' ? 'up' : g.cmp.fame.a === '↓' ? 'down' : ''}">${fame(g.cmp.fame.v)}</span>
        ${[...g.cmp.genres, ...g.cmp.tags, ...g.cmp.dev, ...g.cmp.pub].map(x => `<span class="${x.hit ? 'hit' : ''}">${esc(x.v)}</span>`).join('')}<span class="${g.cmp.ru.hit ? 'hit' : ''}">рус: ${g.cmp.ru.v ? 'да' : 'нет'}</span></div></div></div>`).join('') : '<div class="card-note" style="margin-top:14px"><b style="font:700 22px var(--f-head)">ИГРА ЗАГАДАНА</b>\nНазовите любую игру, и начнём сужать круг.</div>'}</div>`,
      { wide: true, mount: m => { const q = $('#cvq', m); if (q) autocomplete(q, $('#cvl', m), it => { if (it) { q.value = it.title; q.dataset.id = it.steamId; K.acts.cvans(); } }); } });
  }
  K.acts.cvans = () => { const q = $('#cvq'); if (!q || !q.dataset.id) return K.toast('Выберите игру из подсказок.'); act('guess', { steamId: Number(q.dataset.id) }); };

  /* ---------- внешние эффекты (GeoGuessr, викторина) ---------- */
  function externalGame(e, euid) {
    const geo = e.mg === 'geo';
    K.modal(`<h2>${esc(e.n)}</h2><p>${esc(e.d)}</p>${geo ? '<p><a href="https://www.geoguessr.com/maps/world" target="_blank" rel="noopener">Открыть GeoGuessr</a></p>' : ''}
      <form id="exf" class="row"><input class="inp" id="exv" type="number" min="0" max="${geo ? 25000 : 10}" required placeholder="${geo ? 'Очки за 5 раундов' : 'Угадано из 10'}" style="flex:1 1 200px"><button class="btn gold">Записать результат</button></form>`,
      { mount: m => $('#exf', m).onsubmit = async ev => { ev.preventDefault();
        const s = await K.try(() => K.api('/api/mg/start', { game: e.mg, mode: 'crowns', opts: { euid } })); if (!s) return;
        const r = await K.try(() => K.api('/api/mg/act', { sid: s.sid, action: 'result', data: { value: $('#exv', m).value } }));
        if (r) K.modal(`<h2>${esc(e.n)}</h2><div class="note" style="text-align:center;font-size:20px">${r.crowns > 0 ? '+' : ''}${r.crowns} ${plural(r.crowns, 'крона', 'кроны', 'крон')}</div>`);
      } });
  }

  /* =================== КОСТИ-ПОКЕР =================== */
  let PS = null, poll = null, sel = [false, false, false, false, false], lastPhase = null;
  const HAND_EX = [[8, [6, 6, 6, 6, 6]], [7, [5, 5, 5, 5, 1]], [6, [4, 4, 4, 1, 1]], [5, [2, 3, 4, 5, 6]], [4, [1, 2, 3, 4, 5]], [3, [3, 3, 3, 1, 6]], [2, [5, 5, 2, 2, 6]], [1, [4, 4, 1, 3, 6]], [0, [1, 2, 4, 5, 6]]];
  function pokerScreen() {
    let el = $('#pokerscr');
    if (!el) {
      el = document.createElement('section');
      el.id = 'pokerscr';
      el.className = 'tavern poker-screen';
      el.setAttribute('aria-label', 'Кости-покер');
      layer().appendChild(el);
    }
    return el;
  }
  K.acts.poker = async () => { await refreshPoker(); renderPoker(); clearInterval(poll); poll = setInterval(async () => { if (!$('#pokerscr')) return clearInterval(poll); await refreshPoker(); renderPoker(); }, 1500); };
  async function refreshPoker() { PS = await K.try(() => K.api('/api/poker', undefined, { quiet: true })) || PS; }
  function renderPoker() {
    const el = pokerScreen(); const me = K.me(); const t = PS && PS.table;
    const hands = t && t.seats.map(s => s.hand);
    const combos = `<div class="parch combos"><h3>Комбинации</h3>${HAND_EX.map(([r, d]) => `<div class="${hands && hands.includes(K.cat.hands[r]) ? 'hit' : ''}"><span>${K.cat.hands[r]}</span><span>${d.join(' ')}</span></div>`).join('')}</div>`;
    let center = '';
    if (!t || (t.phase === 'done' && t.result && t.result.cancelled)) {
      center = `<h2 style="color:#f3e7cf;text-align:center">Выберите соперника</h2>
        <div class="choose">${Object.entries(K.cat.bots).map(([id, b]) => `<button data-act="pbot" data-arg="${id}"><b>${b.n}</b><em>${b.lvl}</em>Ставки от ${b.min} ${K.coin}</button>`).join('')}</div>
        <p class="bank" style="margin-top:18px">Против человека</p>
        <div class="choose"><button data-act="prand"><b>Случайный соперник</b>Ставки от ${PS ? PS.pvpMin : 20} ${K.coin}</button><button data-act="pfriend"><b>Играть с другом</b>Ставки от ${PS ? PS.pvpMin : 20} ${K.coin}</button></div>
        ${PS && PS.invites.length ? `<p class="bank" style="margin-top:18px">Вас зовут</p><div class="choose">${PS.invites.map(i => `<button data-act="pjoin" data-arg="${i.id}"><b>${esc(i.from)}</b>Ставка ${i.stake} ${K.coin} · принять</button>`).join('')}</div>` : ''}
        ${PS && PS.open.length ? `<p class="bank" style="margin-top:18px">Открытые столы</p><div class="choose">${PS.open.map(i => `<button data-act="pjoin" data-arg="${i.id}"><b>${esc(i.from)}</b>Ставка ${i.stake} ${K.coin}</button>`).join('')}</div>` : ''}`;
    } else if (t.phase === 'wait') {
      center = `<p class="verdict">Ждём соперника…</p><p class="bank">Ставка <b>${t.stake}</b> ${t.invite ? '· приглашение отправлено' : '· стол открыт для всех'}</p><div class="row" style="justify-content:center"><button class="btn" data-act="pcancel" data-arg="${t.id}">Отменить</button></div>`;
    } else {
      const mine = t.seats[t.me], opp = t.seats[1 - t.me];
      if (t.phase !== lastPhase && t.phase === 'reroll') sel = [false, false, false, false, false];
      const animate = t.phase !== lastPhase;
      lastPhase = t.phase;
      const tray = (s, clickable) => `<div class="tray">${(s.dice || []).map((v, i) => clickable ? `<button class="die ${sel[i] ? '' : 'keep'} ${animate ? 'roll' : ''}" data-act="pdie" data-arg="${i}" aria-pressed="${!sel[i]}" aria-label="Кубик ${v}${sel[i] ? ', перебросить' : ', оставить'}">${K.dieFace(v)}</button>` : `<span class="die ${animate ? 'roll' : ''}">${K.dieFace(v)}</span>`).join('')}</div>`;
      const res = t.phase === 'done' && t.result ? (t.result.win === -1 ? 'Ничья' : t.result.win === t.me ? 'Победа!' : 'Поражение') : '';
      center = `<div><p class="bank">${esc(opp.name)} · ${opp.hand || ''}${t.phase === 'reroll' && opp.ready ? ' · готов' : ''}</p>${tray(opp, false)}</div>
        <div style="display:grid;place-items:center;gap:8px"><p class="bank">${t.mode === 'crowns' ? 'Партия на кроны: победа +3, поражение −3' : `Банк <b>${t.bank}</b>`}</p>
          ${t.phase === 'reroll' ? (mine.ready ? '<p class="verdict">Ждём соперника…</p>' : `<p class="bank">Отметьте кубики, которые перебросить (по одному разу)</p><button class="btn gold" data-act="preroll" data-arg="${t.id}">${sel.some(Boolean) ? 'Перебросить отмеченные' : 'Оставить как есть'}</button>`) : `<p class="verdict" style="color:${res === 'Победа!' ? 'var(--gold2)' : res === 'Ничья' ? '#fff' : '#ff9b88'}">${res}</p>${t.result && t.result.crowns != null ? `<p class="bank">${t.result.crowns > 0 ? '+' : ''}${t.result.crowns} крон</p>` : ''}<button class="btn gold" data-act="pagain" data-arg="${t.id}">Новая партия</button>`}</div>
        <div>${tray(mine, t.phase === 'reroll' && !mine.ready)}<p class="bank">Вы · монеты <b>${me.coins}</b> · ${mine.hand || ''}</p></div>`;
    }
    el.innerHTML = `<div class="coinbar"><span class="balance">${K.coin} <b>${me.coins}</b></span></div>
      <div class="tv-top"><button class="dia" data-act="pexit" aria-label="Закрыть">✕</button></div>
      <div style="max-width:1200px;margin:70px auto 30px;padding:0 14px" class="ptable">${combos}<div class="felt">${center}</div></div>`;
  }
  K.acts.pdie = i => { sel[i] = !sel[i]; renderPoker(); };
  K.acts.pexit = () => { clearInterval(poll); const el = $('#pokerscr'); if (el) el.remove(); };
  async function pokerBot(bot, stake, euid) {
    if (!$('#pokerscr')) { await K.acts.poker(); }
    const r = await K.try(() => K.api('/api/poker/bot', { bot, stake, euid }));
    if (r) { await refreshPoker(); renderPoker(); }
  }
  K.acts.pbot = id => { const b = K.cat.bots[id]; stakeBox(`${b.n} · ставки от ${b.min}`, b.min, s => pokerBot(id, s)); };
  K.acts.prand = () => stakeBox('Случайный соперник', PS.pvpMin, async s => { if (await K.try(() => K.api('/api/poker/pvp', { stake: s }))) { await refreshPoker(); renderPoker(); } });
  K.acts.pfriend = () => {
    const others = K.S.players.filter(p => p.id !== K.S.me);
    K.modal(`<h2>Играть с другом</h2><form id="pff"><div class="field"><label for="pfw">Друг</label><select class="inp" id="pfw">${others.map(p => `<option value="${p.id}">${esc(p.nick)}${p.online ? ' (онлайн)' : ''}</option>`).join('')}</select></div><div class="field"><label for="pfs">Ставка</label><input class="inp" id="pfs" type="number" min="${PS.pvpMin}" value="${PS.pvpMin}"></div><div class="row" style="justify-content:center"><button class="btn gold">Позвать</button></div></form>`,
      { mount: m => $('#pff', m).onsubmit = async e => { e.preventDefault(); if (await K.try(() => K.api('/api/poker/pvp', { stake: $('#pfs', m).value, invite: $('#pfw', m).value }))) { K.closeModal(); await refreshPoker(); renderPoker(); } } });
  };
  function stakeBox(title, min, go) {
    K.modal(`<h2>Ставка</h2><p style="text-align:center">${esc(title)}. У вас ${K.me().coins} монет.</p><form id="stk" class="row"><input class="inp" id="stv" type="number" min="${min}" max="1000" value="${min}" style="flex:1 1 140px"><button class="btn gold">Играть</button></form>`,
      { mount: m => $('#stk', m).onsubmit = e => { e.preventDefault(); const v = Number($('#stv', m).value); K.closeModal(); go(v); } });
  }
  K.acts.pjoin = async id => { if (await K.try(() => K.api('/api/poker/join', { id }))) { await refreshPoker(); renderPoker(); } };
  K.acts.pcancel = async id => { if (await K.try(() => K.api('/api/poker/cancel', { id }))) { await refreshPoker(); renderPoker(); } };
  K.acts.preroll = async id => { const keep = sel.map(s => !s); if (await K.try(() => K.api('/api/poker/reroll', { id, keep }))) { await refreshPoker(); renderPoker(); } };
  K.acts.pagain = async id => { await K.try(() => K.api('/api/poker/cancel', { id }, { quiet: true })); PS.table = null; lastPhase = null; renderPoker(); };

  /* =================== ОБЪЯВЛЕНИЯ =================== */
  K.acts.board = () => {
    const posts = K.S.board;
    K.modal(`<h2>Объявления</h2><form id="bf"><div class="field"><label for="bt">Новое объявление</label><textarea class="inp" id="bt" maxlength="500" placeholder="Вызов, хвастовство или жалоба на трактирщика"></textarea></div><div class="row" style="justify-content:center"><button class="btn gold">Прибить к доске</button></div></form>
      <div class="posts">${posts.map(b => { const a = K.pl(b.by); return `<article class="postit"><header><b${a ? K.nameStyle(a) : ''}>${esc(a ? a.nick : 'Ушедший гость')}</b><span class="muted">${K.date(b.ts)}</span>${b.by === K.S.me || K.isOwner() ? `<button class="lnk" data-act="bdel" data-arg="${b.id}" style="margin-left:auto">Снять</button>` : ''}</header><p>${esc(b.text)}</p></article>`; }).join('') || '<p class="empty">Доска пустая.</p>'}</div>`,
      { wide: true, mount: m => $('#bf', m).onsubmit = async e => { e.preventDefault(); if (await K.try(() => K.api('/api/board', { text: $('#bt', m).value }))) setTimeout(K.acts.board, 300); } });
  };
  K.acts.bdel = async id => { if (await K.try(() => K.api('/api/board/delete', { id }))) setTimeout(K.acts.board, 300); };

  /* =================== КОСМЕТИКА =================== */
  const shopTabs = { portrait: 'Портреты', frame: 'Рамки', backdrop: 'Фоны', color: 'Цвет имени', title: 'Титулы' };
  K.acts.shop = tab => renderShop(Object.hasOwn(shopTabs, tab) ? tab : 'portrait');
  function shopSample(me, item) {
    if (item.type === 'portrait') return K.portraitArt(me, item, true);
    if (item.type === 'frame' || item.type === 'backdrop') {
      const sampleClass = item.type + '-' + esc(item.v);
      return `<span class="shop-sample-panel ${sampleClass}"><span>${esc(me.nick.slice(0, 1).toUpperCase())}</span></span>`;
    }
    if (item.type === 'color') return `<span class="shop-sample-name" style="--sample-color:${esc(item.v)}">${esc(me.nick)}</span>`;
    return `<span class="shop-sample-title">${esc(item.v)}</span>`;
  }
  function renderShop(tab, state, preview = '', ownedOnly = false) {
    const me = { ...K.me(), ...state };
    const owned = item => item.cost === 0 || me.cosm.owned.includes(item.id);
    const items = K.cat.cosmetics.filter(item => item.type === tab && (!ownedOnly || owned(item)));
    const selected = items.find(item => item.id === preview);
    const appearance = selected ? { ...me, cosm: { ...me.cosm, [tab]: selected.id } } : me;
    const title = K.titleOf(appearance);
    K.modal(`<h2>Косметика</h2><div class="shop-layout" data-shop-tab="${tab}" data-shop-owned="${ownedOnly}">
      <aside class="shop-preview" aria-label="Примерка">
        <div class="shop-preview-head"><span aria-live="polite">${selected ? 'Примерка · ' + esc(selected.n) : 'Твой профиль'}</span>
          ${selected ? '<button type="button" data-act="shop-preview" data-arg="" aria-label="Закрыть примерку">Сбросить</button>' : ''}</div>
        <div class="character-stage shop-character${K.characterClasses(appearance)}">
          ${K.portraitArt(appearance)}
          <div class="character-caption"><strong${K.nameStyle(appearance, '--preview-name')}>${esc(me.nick)}</strong>${title ? `<small>${esc(title)}</small>` : ''}</div>
        </div>
        <a class="shop-profile-link" href="/p/${esc(me.id)}" data-go onclick="K.closeModal()">Открыть профиль</a>
      </aside>
      <div class="shop-catalog">
        <div class="shop-head"><span class="shop-balance">${K.coin}<span>Баланс</span><b>${me.coins}</b></span>
          <button type="button" class="shop-owned" aria-pressed="${ownedOnly}" data-act="shop-owned">Доступные мне</button></div>
        <nav class="shop-tabs" aria-label="Категории косметики">
          ${Object.entries(shopTabs).map(([id, label]) => `<button type="button" class="${tab === id ? 'on' : ''}" aria-pressed="${tab === id}" data-act="shop-tab" data-arg="${id}">${label}</button>`).join('')}
        </nav>
        <div class="shop-items">${items.map(item => {
          const available = owned(item);
          const on = me.cosm[tab] === item.id;
          const status = on ? 'Выбрано' : item.cost === 0 ? 'Бесплатно' : available ? 'В коллекции' : `<span class="shop-price">${K.coin}${item.cost}</span>`;
          return `<article class="shop-item${on ? ' on' : ''}${selected?.id === item.id ? ' trying' : ''}">
            <button type="button" class="shop-sample" aria-label="Примерить: ${esc(item.n)}" aria-pressed="${selected?.id === item.id}" data-act="shop-preview" data-arg="${esc(item.id)}">${shopSample(me, item)}</button>
            <div class="shop-item-info"><h3>${esc(item.n)}</h3><span>${status}</span>
            <button type="button" class="btn sm ${on ? '' : 'gold'}" data-act="${available ? 'equip' : 'buy'}" data-arg="${esc(item.id)}" ${!available && me.coins < item.cost ? 'disabled' : ''}>${on ? 'Снять' : available ? 'Выбрать' : 'Купить'}</button></div>
          </article>`;
        }).join('') || '<p class="shop-empty">Здесь пока ничего нет.</p>'}</div>
      </div>
    </div>`, { wide: true, theme: 'cosmetic-shop' });
  }
  function updateShop(action, id, button) {
    const layout = button.closest('.shop-layout');
    if (!layout || layout.getAttribute('aria-busy') === 'true') return;
    const ownedOnly = layout.dataset.shopOwned === 'true';
    const tab = action === 'shop-tab' ? id : layout.dataset.shopTab;
    const preview = action === 'shop-preview' && button.getAttribute('aria-pressed') !== 'true' ? id : '';
    renderShop(tab, undefined, preview, action === 'shop-owned' ? !ownedOnly : ownedOnly);
    const focus = [...$$('.shop-layout [data-act]')].find(el => el.dataset.act === action && (el.dataset.arg || '') === (id || ''));
    (focus || $('.shop-tabs .on'))?.focus({ preventScroll: true });
  }
  for (const action of ['shop-tab', 'shop-preview', 'shop-owned']) K.acts[action] = (id, btn) => updateShop(action, id, btn);
  async function changeCosmetic(action, id, button) {
    const layout = button?.closest('.shop-layout');
    if (!layout || layout.getAttribute('aria-busy') === 'true') return;
    const viewer = K.S.me;
    layout.setAttribute('aria-busy', 'true');
    button.disabled = true;
    const result = await K.try(() => K.api('/api/shop/' + action, { id }));
    if (result && K.S.me === viewer) Object.assign(K.me(), result);
    if (!layout.isConnected) return;
    if (result) {
      renderShop(layout.dataset.shopTab, result, '', layout.dataset.shopOwned === 'true');
      $$('.shop-item-info button').find(control => control.dataset.arg === id)?.focus({ preventScroll: true });
    } else {
      layout.removeAttribute('aria-busy');
      button.disabled = false;
    }
  }
  K.acts.buy = (id, button) => changeCosmetic('buy', id, button);
  K.acts.equip = (id, button) => changeCosmetic('equip', id, button);
})();
