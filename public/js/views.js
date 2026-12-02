/* Экраны доски: участники, профиль, правила, эффекты, статистика + окна хода */
(() => {
  const { $, $$, esc, hms, hm, plural, date } = K;
  const pins = '<span class="pin tl"></span><span class="pin tr"></span><span class="pin bl"></span><span class="pin br"></span>';
  const panes = (left, right, cls = '') => `<div class="panes ${cls}"><section class="parch">${pins}<div class="scroll">${left}</div></section><div class="post" aria-hidden="true"></div><section class="parch">${pins}<div class="scroll" id="right">${right}</div></section></div>`;
  const USE = { instant: 'Моментальное применение', auto: 'Автоматическое применение', manual: 'Использовать по желанию', mg: 'Мини-игра на кроны', text: 'Выполнить и отметить' };
  const KIND = { pos: 'Положительный эффект', neu: 'Нейтральный эффект', neg: 'Отрицательный эффект', vile: 'Гнусность', glob: 'Глобальное событие' };
  const effName = (c) => { const e = K.eff(c.id); return e ? e.n : c.id; };
  const effDesc = (c) => { const e = K.eff(c.id); let d = e ? e.d : ''; if (c.data && c.data.cat) d = d.replace('{cat}', c.data.cat); return d; };
  const effectIcon = (e = {}) => `<span class="effect-emblem" data-kind="${esc(e.k)}" aria-hidden="true">${e.id
    ? `<svg viewBox="0 0 32 32"><use href="/images/effects.svg#${esc(e.id)}"></use></svg>` : K.ic.die('normal')}</span>`;
  const hltbPage = id => 'https://howlongtobeat.com/' + (/^\d+$/.test(String(id)) ? 'game/' + id : '');
  const signedCrowns = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
  const hltbNotice = r => {
    if (r.stale) return 'Показаны последние сохранённые данные HowLongToBeat.';
    if (r.hltb) return '';
    return r.items.length ? 'HowLongToBeat недоступен. Показаны результаты Steam. Часы можно указать вручную.' : 'HowLongToBeat недоступен. Игру и часы можно указать вручную.';
  };

  /* =================== УЧАСТНИКИ =================== */
  K.sel = null;
  K.views.players = () => {
    const ps = K.S.players;
    if (!K.sel || !K.pl(K.sel)) K.sel = (K.me() || ps[0] || {}).id;
    const list = `<div class="section-title"><h2>Участники</h2><span>${ps.length}</span></div><div class="ranking-label"><span>Место и игрок</span><span>Кроны</span></div>
      <ul class="plist" aria-label="Участники">${ps.map((p, i) => `<li><button class="prow ${p.id === K.sel ? 'on' : ''}" data-act="sel" data-arg="${p.id}" aria-pressed="${p.id === K.sel}">
      <span class="pl">${i + 1}</span><span class="dot ${p.online ? 'on' : ''}" title="${p.online ? 'онлайн' : 'офлайн'}"></span>
      <span><span class="nm"${K.nameStyle(p)}>${esc(p.nick)}</span><span class="st">${esc(K.status(p))}</span></span>
      <span class="cr num">${p.crowns}</span></button></li>`).join('')}</ul>`;
    return panes(list, card(K.pl(K.sel)), 'participants');
  };
  K.acts.sel = id => { K.sel = id; K.render(true); if (innerWidth < 900) $('#right') && $('#right').scrollIntoView({ behavior: 'smooth' }); };

  const diceRow = p => `<div class="dice-row">
    <span class="dc" title="Заряженные броски">x${p.rolls.charged}${K.ic.die('charged')}</span>
    <span class="dc" title="Обычные броски">x${p.rolls.normal}${K.ic.die('normal')}</span>
    <span class="dc" title="Гнусные броски">x${p.rolls.vile}${K.ic.die('vile')}</span>
    <span class="dc" title="Гнусностей получено сегодня: ${p.vileToday} из ${p.vileLimit}. Счётчик обнулится в ${K.S.config.resetHour}:00">${p.vileToday}/${p.vileLimit}${K.ic.pile}</span></div>`;
  const LINKS = { telegram: 'TG', twitch: 'TW', kick: 'K', youtube: 'YT', vk: 'VK', steam: 'ST' };
  const links = p => `<div class="links">${Object.entries(p.links || {}).filter(([, u]) => K.safeUrl(u)).map(([k, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener" title="${k}">${LINKS[k] || '?'}</a>`).join('')}</div>`;

  function effRibbon(p) {
    const list = p.effects;
    const glob = K.S.globals.active.map(g => ({ uid: 'g:' + g.id, id: g.id, data: g.cat ? { cat: g.cat } : null, glob: g }));
    const all = [...list, ...glob];
    return `<section class="active-effects" aria-label="Активные эффекты">
      <div class="effbar">Активные эффекты <b>${all.length}</b></div>
      ${all.length ? `<div class="effs">${all.map(c => { const e = K.eff(c.id); return `<button class="effc" data-kind="${esc(e?.k)}" data-act="effcard" data-arg="${esc(p.id + '|' + c.uid)}">
        ${effectIcon(e)}<span class="effect-chip-name">${esc(effName(c))}</span>${c.armed ? '<span class="arm">наготове</span>' : ''}${c.up ? '<span class="arm">улучшено</span>' : ''}${c.fromName && c.fromName !== p.nick ? `<span class="muted">от ${esc(c.fromName)}</span>` : ''}</button>`; }).join('')}</div>` : '<p class="empty">Эффектов нет.</p>'}
    </section>`;
  }

  function card(p) {
    if (!p) return '<p class="empty">Пока никого нет.</p>';
    const mine = p.id === K.S.me, g = p.game, title = K.titleOf(p);
    let game;
    if (g) game = `<div class="gameline">
        ${K.cover(g.cover, g.title)}
        <div><div class="gtitle">${esc(g.title)} ${g.steamId ? `<a href="https://store.steampowered.com/app/${Number(g.steamId)}" target="_blank" rel="noopener" title="Steam">${K.ic.steam}</a>` : ''}</div>
          <div class="muted">${g.movie ? 'Просмотр' : /^\d+$/.test(String(g.hltbId)) ? `<a href="${hltbPage(g.hltbId)}" target="_blank" rel="noopener">HLTB · ${hm(g.hltbH)}</a>` : 'HLTB · ' + hm(g.hltbH)}${g.year ? ' · ' + g.year : ''}</div>
          <div class="timer ${g.runSince ? 'run' : ''}"><span data-timer="${p.id}">${hms(K.playMs(g))}</span><small>${g.runSince ? 'идёт' : 'таймер'}</small></div>
          ${g.challenge ? `<p class="muted" style="margin:8px 0 0">Рыцарский турнир: чемпион ${esc((K.pl(g.challenge.uid) || {}).nick || '?')}, ${hms(g.challenge.ms)}</p>` : ''}
        </div>
        <div class="maxc"><div class="muted" style="text-transform:uppercase;font-size:14px">базовый максимум крон</div><div class="big">+<b>${g.price}</b></div><div><b data-cur="${p.id}">+${K.current(g)}</b> по таймеру</div></div>
      </div>
      ${g.movie ? '' : `<div class="scale"><div class="row" style="justify-content:space-between"><span>Шкала костей: ${g.donRolls} ${plural(g.donRolls, 'бросок', 'броска', 'бросков')} от монет · +1 за каждые ${K.S.config.rollEveryH} ч игры</span><span class="num">${g.donCoins} / ${g.donNext} ${K.coin}</span></div><div class="bar"><i style="width:${Math.min(100, g.donCoins / g.donNext * 100)}%"></i></div></div>`}`;
    else game = `<div class="game-empty"><span aria-hidden="true">${K.ic.knight}</span><div><h3>${p.phase === 'rolling' ? 'Игра завершена' : 'Игра ещё не выбрана'}</h3><p>${p.phase === 'rolling' ? 'Пора бросать кости.' : mine ? 'Выберите следующую игру для аукциона.' : 'Участник выбирает следующий лот.'}</p></div></div>`;
    let acts = '';
    if (mine) {
      if (p.phase === 'pick') acts = `<button class="btn gold" data-act="start">Взять игру</button>${p.effects.some(e => e.id === 'p_ticket') ? '<button class="btn" data-act="start-movie">Взять просмотр</button>' : ''}`;
      if (p.phase === 'playing') acts = `<button class="btn gold" data-act="timer">${g.runSince ? 'Пауза' : 'Старт таймера'}</button><button class="btn" data-act="finish">Прошёл</button><button class="btn red" data-act="drop">Дроп</button>`;
      if (p.phase === 'rolling') { const left = p.rolls.normal + p.rolls.charged + p.rolls.vile; acts = left ? `<button class="btn gold" data-act="roll">Бросить кости (${left})</button>` : `<button class="btn gold" data-act="endturn">Завершить ход</button>`; }
    } else if (g && !g.movie && K.me()) acts = `<button class="btn sm" data-act="donate" data-arg="${p.id}">Закинуть монет в шкалу</button>`;
    return `<div class="chead"><div><div class="player-caption">${mine ? 'Ваш ход' : 'Ход участника'} · ${K.place(p.id)} место</div><h2${K.nameStyle(p)}>${esc(p.nick)}</h2>${title ? `<div class="ttl">${esc(title)}</div>` : ''}</div>${diceRow(p)}${links(p)}</div>
      <div class="rule" style="margin-top:14px">Игра</div>
      ${game}
      ${acts ? `<div class="actions">${acts}</div>` : ''}
      <div class="medal"><span class="chev"><i></i><i></i><i></i></span><button data-act="profile" data-arg="${p.id}" aria-label="Профиль ${esc(p.nick)}">${K.ic.emblem}</button><span class="chev"><i></i><i></i><i></i></span></div>
      ${effRibbon(p)}`;
  }
  K.acts.profile = id => K.go('/p/' + id);

  /* ---------- окно эффекта ---------- */
  K.acts.effcard = arg => {
    const [pid, cu] = arg.split('|'); const p = K.pl(pid); if (!p) return;
    let c = p.effects.find(e => e.uid === cu);
    let glob = null;
    if (!c && cu.startsWith('g:')) { glob = K.S.globals.active.find(g => 'g:' + g.id === cu); if (glob) c = { id: glob.id, data: glob.cat ? { cat: glob.cat } : null }; }
    if (!c) return;
    const e = K.eff(c.id) || {}; const mine = pid === K.S.me;
    let btn = '';
    if (mine && !glob) {
      if (e.use === 'manual' && c.id !== 'p_ticket' && !c.armed) btn = `<button class="btn gold" data-act="useeff" data-arg="${c.uid}">Использовать</button>`;
      if (e.use === 'text') btn = `<button class="btn gold" data-act="useeff" data-arg="${c.uid}">Выполнено</button>`;
      if (e.use === 'mg') btn = `<button class="btn gold" data-act="playeff" data-arg="${c.uid}">Играть</button>`;
      if (c.id === 'p_ticket') btn = `<p class="muted">Билет применяется кнопкой «Взять просмотр», когда вы выбираете следующую игру.</p>`;
    }
    K.modal(`<div class="effect-detail" data-kind="${esc(e.k)}">
      <header class="effect-detail-head">${effectIcon(e)}<div><div class="effect-kind">${esc(KIND[e.k] || '')}</div><h2>${esc(effName(c))}</h2></div></header>
      <p class="effect-description">${esc(effDesc(c))}</p>
      ${glob ? `<p class="muted">Действует ещё <b data-left="${glob.until}">${hms(glob.until - K.now())}</b></p>` : ''}
      ${c.until && !glob ? `<p class="muted">Действует ещё <b data-left="${c.until}">${hms(c.until - K.now())}</b></p>` : ''}
      ${c.fromName ? `<p class="muted">Отправитель: ${esc(c.fromName)}</p>` : ''}
      ${e.use && USE[e.use] ? `<div class="effect-meta"><span>${USE[e.use]}</span></div>` : ''}
      ${btn ? `<div class="row effect-actions">${btn}</div>` : ''}</div>`, { theme: 'effect-detail' });
  };
  K.acts.useeff = async u => { const r = await K.try(() => K.api('/api/effect/use', { uid: u })); if (r) { K.closeModal(); K.toast(r.failed ? 'Фисштех: эффект не сработал.' : 'Готово.'); } };
  K.acts.playeff = u => { K.closeModal(); K.playEffect(u); };

  /* ---------- ход: игра ---------- */
  K.acts.timer = () => K.try(() => K.api('/api/game/timer', {}));
  K.acts.start = () => {
    const me = K.me();
    const warn = ['n_old', 'n_young', 'n_theme', 'n_chest', 'x_toxic', 'v_junk'].map(id => me.effects.find(e => e.id === id)).filter(Boolean);
    let picked = null, manualSource = null, timer = null;
    K.modal(`<h2>Новая игра</h2>
      ${warn.length ? `<div class="note">${warn.map(c => `<b>${esc(effName(c))}:</b> ${esc(effDesc(c))}`).join('<br>')}</div>` : ''}
      <div class="field"><label for="gs">Название игры</label><input class="inp" id="gs" placeholder="Начните вводить название…" autocomplete="off" autofocus></div>
      <div id="gsres" class="results" aria-live="polite"></div>
      <details style="margin-top:12px"><summary class="lbl" style="cursor:pointer">Нет в списке или не подтянулось время?</summary>
        <div class="row" style="margin-top:8px"><input class="inp" id="mt" aria-label="Название игры вручную" placeholder="Название" style="flex:2 1 200px"><input class="inp" id="mh" aria-label="Часов HLTB" type="number" min="0.01" max="999.99" step="0.01" placeholder="Часов HLTB" style="flex:1 1 110px"><input class="inp" id="my" aria-label="Год выхода" type="number" min="1970" max="2100" placeholder="Год" style="flex:1 1 90px"></div>
        <p class="muted" style="font-size:14px">Возьмите значение All Styles в HowLongToBeat. <a id="manual-hltb" href="${hltbPage()}" target="_blank" rel="noopener">Открыть HowLongToBeat</a></p></details>
      <div id="gspick" style="margin-top:14px"></div>`, { wide: true, mount: m => {
        const show = () => {
          const t = picked || (() => {
            const hours = Number($('#mh', m).value);
            const title = $('#mt', m).value.trim();
            return title && hours > 0 && hours < 1000 ? { ...manualSource, title, hltbH: hours, year: Number($('#my', m).value) || null } : null;
          })();
          $('#manual-hltb', m).href = hltbPage(picked?.hltbId ?? manualSource?.hltbId);
          $('#gspick', m).innerHTML = t ? `<div class="row" style="justify-content:space-between"><div><b style="font:600 20px var(--f-head);text-transform:uppercase">${esc(t.title)}</b><div class="muted">HLTB ${hm(t.hltbH)}${t.year ? ' · ' + t.year : ''} · максимум ${price(t.hltbH)} крон</div>${t.hltbId ? `<a href="${hltbPage(t.hltbId)}" target="_blank" rel="noopener">Страница игры в HowLongToBeat</a>` : ''}</div><button class="btn gold" id="gsgo">Начать игру</button></div>` : '';
          const go = $('#gsgo', m); if (go) go.onclick = async () => { const r = await K.try(() => K.api('/api/game/start', t)); if (r) { K.closeModal(); K.toast('Игра началась. Не забудьте запустить таймер.'); } };
        };
        ['#mt', '#mh', '#my'].forEach(s => $(s, m).oninput = () => { if (s === '#mt') manualSource = null; picked = null; show(); });
        $('#gs', m).oninput = e => {
          clearTimeout(timer); const q = e.target.value.trim();
          if (q.length < 2) { $('#gsres', m).innerHTML = ''; return; }
          $('#gsres', m).innerHTML = '<p class="muted">Ищем…</p>';
          const input = e.target;
          timer = setTimeout(async () => {
            const r = await K.try(() => K.api('/api/search?q=' + encodeURIComponent(q), undefined, { quiet: true }));
            if (!input.isConnected || input.value.trim() !== q) return;
            if (!r) { $('#gsres', m).innerHTML = '<p class="muted">Поиск сейчас недоступен. Введите игру вручную ниже.</p>'; return; }
            const items = r.items || [];
            const notice = hltbNotice(r);
            $('#gsres', m).innerHTML = (notice ? `<p class="note">${notice}</p>` : '') +
              (items.length ? items.map((it, i) => `<button class="res" data-i="${i}">${K.safeUrl(it.cover) ? `<img src="${esc(it.cover)}" alt="" referrerpolicy="no-referrer">` : '<span class="noimg"></span>'}<span><b>${esc(it.title)}</b><span class="muted">${it.year ? it.year + ' · ' : ''}${it.hltbH ? 'HLTB · ' + hm(it.hltbH) : (it.src === 'steam' ? 'Steam · ' : '') + 'время неизвестно'}</span></span><span class="pr">${it.hltbH ? '+' + price(it.hltbH) : ''}</span></button>`).join('') : '<p class="muted">Ничего не нашлось.</p>');
            $$('.res', m).forEach(b => b.onclick = () => {
              const it = items[b.dataset.i];
              $$('.res', m).forEach(x => x.classList.toggle('on', x === b));
              if (it.hltbH) { picked = { title: it.title, hltbH: it.hltbH, year: it.year, cover: it.cover, steamId: it.steamId, hltbId: it.hltbId }; }
              else { picked = null; manualSource = it; $('#mt', m).value = it.title; $('#mh', m).value = ''; $('#my', m).value = it.year || ''; m.querySelector('details').open = true; $('#mh', m).focus(); }
              show();
            });
          }, 400);
        };
      } });
  };
  const price = h => Math.max(5, Math.round(K.S.config.priceK * h + K.S.config.priceB));
  K.acts['start-movie'] = () => K.modal(`<h2>Просмотр</h2><p>Билет на Новиградское представление: фильм, сериал, мультфильм или аниме длиной от 1 до 3 часов. После просмотра +20 крон.</p>
    <form id="mvf"><div class="field"><label for="mvt">Что смотрите</label><input class="inp" id="mvt" required autofocus></div><div class="row" style="justify-content:center"><button class="btn gold">Начать просмотр</button></div></form>`,
    { mount: m => $('#mvf', m).onsubmit = async e => { e.preventDefault(); const r = await K.try(() => K.api('/api/game/start', { title: $('#mvt', m).value, movie: true })); if (r) K.closeModal(); } });

  function themeBox(me) {
    const cats = [];
    const g = K.S.globals.active.find(x => x.id === 'g_theme'); if (g) cats.push(g.cat);
    const pe = me.effects.find(e => e.id === 'p_personal' && e.data && e.data.ev === 'g_theme'); if (pe) cats.push(pe.data.cat);
    return cats.length ? `<label class="row" style="margin:8px 0"><input type="checkbox" id="thok" style="width:22px;height:22px"> Игра подходит под категорию «${esc(cats[0])}» (Тематическая лихорадка)</label>` : '';
  }
  K.acts.finish = () => {
    const me = K.me(), g = me.game;
    K.modal(`<h2>Игра пройдена</h2><p class="muted" style="text-align:center">${esc(g.title)} · <span data-timer="${me.id}">${hms(K.playMs(g))}</span> в игре</p>
      <p style="text-align:center;font-size:18px">По таймеру <b data-cur="${me.id}">+${K.current(g)}</b> из ${g.price} базовых крон. В итог войдут эффекты и рыцарский турнир.</p>
      <form id="fnf"><div class="field"><label for="fr">Оценка от 0 до 10</label><input class="inp" id="fr" type="number" min="0" max="10" step="0.5" value="7" required></div>
      <div class="field"><label for="fv">Рецензия</label><textarea class="inp" id="fv" maxlength="2000" placeholder="Пара слов об игре"></textarea></div>
      ${themeBox(me)}
      <div class="row" style="justify-content:center"><button class="btn gold">Записать прохождение</button></div></form>`, { mount: m => $('#fnf', m).onsubmit = async e => {
        e.preventDefault();
        const r = await K.try(() => K.api('/api/game/finish', { rating: $('#fr', m).value, review: $('#fv', m).value, themeOk: !!($('#thok', m) || {}).checked }));
        if (r) K.modal(`<h2>${signedCrowns(r.total)} ${plural(r.total, 'крона', 'кроны', 'крон')}</h2>${breakdown(r.lines)}<div class="row" style="justify-content:center;margin-top:16px"><button class="btn gold" data-act="roll">К костям</button></div>`);
      } });
  };
  const breakdown = lines => `<ul class="prose">${(lines || []).map(([t, v]) => `<li>${esc(t)}${v != null && v !== 0 ? `: <b>${v > 0 ? '+' : ''}${v}</b>` : ''}</li>`).join('')}</ul>`;
  K.acts.drop = () => {
    const me = K.me(), g = me.game;
    const ok = g.movie || K.playMs(g) >= 3600e3;
    const bl = me.effects.find(e => e.id === 'p_blizzard'), ch = me.effects.find(e => e.id === 'x_cherry');
    const pct = g.movie ? .5 : bl && ch ? .5 : bl ? (bl.up ? .1 : .25) : ch ? 1 : .5;
    K.modal(`<h2>Дроп игры</h2><p style="text-align:center;font-size:18px">${esc(g.title)}: потеряете <b>${Math.round(g.price * pct)}</b> крон (${pct * 100}% от максимума), серия прохождений обнулится.</p>
      ${ok ? '' : '<p class="note">Дроп разрешён только после часа игры по таймеру.</p>'}
      <form id="drf"><div class="field"><label for="dv">Почему дроп</label><textarea class="inp" id="dv" maxlength="2000"></textarea></div>
      <div class="row" style="justify-content:center"><button class="btn red" ${ok ? '' : 'disabled'}>Бросить игру</button></div></form>`, { mount: m => $('#drf', m).onsubmit = async e => {
        e.preventDefault(); const r = await K.try(() => K.api('/api/game/drop', { review: $('#dv', m).value })); if (r) { K.closeModal(); K.toast(`−${r.loss} крон. Пора бросать кости.`); }
      } });
  };
  K.acts.endturn = async () => { const r = await K.try(() => K.api('/api/turn/end', {})); if (r) { K.closeModal(); K.toast('Ход завершён. Можно брать следующую игру.'); } };
  K.acts.donate = to => {
    const p = K.pl(to), me = K.me(), g = p.game;
    K.modal(`<h2>Шкала ${esc(p.nick)}</h2><p>Монеты наполняют шкалу костей текущей игры. Следующий бросок стоит <b>${g.donNext}</b>, сейчас в шкале ${g.donCoins}. Каждый следующий на ${K.S.config.rollStep} дороже. Броски обязательны: обычные кости могут дать и хорошее, и плохое.</p>
      <form id="dnf" class="row"><input class="inp" id="dn" type="number" min="1" max="${me.coins}" value="${Math.min(me.coins, g.donNext - g.donCoins)}" style="flex:1 1 140px"><button class="btn gold">Закинуть</button></form><p class="muted">У вас ${me.coins} монет.</p>`,
      { mount: m => $('#dnf', m).onsubmit = async e => { e.preventDefault(); const r = await K.try(() => K.api('/api/game/donate', { to, coins: $('#dn', m).value })); if (r) { K.closeModal(); K.toast(r.rolls ? `+${r.rolls} ${plural(r.rolls, 'бросок', 'броска', 'бросков')} для ${p.nick}` : 'Монеты в шкале.'); } } });
  };

  /* ---------- броски костей ---------- */
  const KN = { normal: 'Обычные кости', charged: 'Заряженные кости', vile: 'Гнусные кости' };
  function nextKind(p) { return p.rolls.normal > 0 ? 'normal' : p.rolls.charged > 0 ? 'charged' : p.rolls.vile > 0 ? 'vile' : null; }
  K.acts.roll = () => {
    const me = K.me();
    if (me.pending) return dopplerPick();
    const k = nextKind(me);
    if (!k) return K.modal(`<h2>Кости брошены</h2><p style="text-align:center">Все кости за этот ход брошены.</p><div class="row" style="justify-content:center"><button class="btn gold" data-act="endturn">Завершить ход</button></div>`);
    const kat = k === 'charged' && K.S.globals.active.some(g => g.id === 'g_katriona');
    const others = K.S.players.filter(p => p.id !== me.id);
    const catcher = k === 'charged' && me.effects.find(e => e.id === 'n_catcher');
    K.modal(`<h2>${KN[k]}</h2>
      <div class="row" style="justify-content:center;gap:24px">${diceRow(me)}</div>
      <p style="text-align:center" class="muted">Порядок: сначала все обычные, потом заряженные, потом гнусные.${kat ? ' Действует «Бич Катрионы»: заряженный бросок станет гнусностью в случайного участника.' : ''}</p>
      ${k === 'vile' ? `<p class="lbl">В кого кинуть гнусность</p><div class="targets">${others.map(o => `<button data-act="vileroll" data-arg="${o.id}" ${o.vileToday >= o.vileLimit ? 'disabled' : ''}><b>${esc(o.nick)}</b>${o.vileToday}/${o.vileLimit} сегодня</button>`).join('') || '<p class="empty">Больше никого нет.</p>'}</div>`
        : `<div class="reel" id="reel"><div class="strip" id="strip"></div></div><div class="row" style="justify-content:center"><button class="btn gold" data-act="doroll" data-arg="${k}">Бросить</button>${catcher ? `<button class="btn" data-act="useeff" data-arg="${catcher.uid}">Ловец удачи: взять 3 обычных</button>` : ''}</div>`}
      <div id="rres"></div>`, { wide: true, mount: m => { const st = $('#strip', m); if (st) st.innerHTML = reelCells(k, 3); } });
  };
  function reelCells(k, n, end) {
    const pool = K.cat.effects.filter(e => k === 'charged' ? e.k === 'pos' : k === 'vile' ? e.k === 'vile' : ['pos', 'neu', 'neg'].includes(e.k));
    const cells = Array.from({ length: n }, () => pool[Math.floor(Math.random() * pool.length)].n);
    if (end) cells.push(end, pool[0].n);
    return cells.map(t => `<div class="cell">${esc(t)}</div>`).join('');
  }
  async function spin(k, req, rerolled) {
    const strip = $('#strip');
    K.modalLock = true; K.busy++;
    $$('#mbody button').forEach(b => b.disabled = true);
    let res;
    try { res = await req(); } catch { K.modalLock = false; K.busy--; $$('#mbody button').forEach(b => b.disabled = false); return; }
    const name = res.effect ? K.eff(res.effect).n : 'Пусто';
    if (strip) {
      strip.style.transition = 'none'; strip.style.transform = 'translateY(0)';
      strip.innerHTML = reelCells(res.kind || k, 30, name);
      const target = -(30 * 56) + 57;
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      requestAnimationFrame(() => { strip.style.transition = `transform ${reduce ? .2 : 2.6}s cubic-bezier(.12,.75,.2,1)`; strip.style.transform = `translateY(${target}px)`; });
      await new Promise(r => setTimeout(r, reduce ? 250 : 2700));
    }
    K.modalLock = false; K.busy--;
    res.rerolled = !!rerolled;
    showResult(res);
  }
  function showResult(res) {
    const me = K.me() || {};
    const e = res.effect ? K.eff(res.effect) : null;
    const left = me.rolls ? me.rolls.normal + me.rolls.charged + me.rolls.vile : 0;
    const tgt = res.target ? K.pl(res.target) : null;
    $('#rres').innerHTML = e ? `<div class="result"><h3><i class="kd ${e.k}"></i> ${esc(e.n)}</h3><p style="font-size:18px">${esc(e.d.replace('{cat}', '…'))}</p>
      ${res.note ? `<p class="muted">${esc(res.note)}</p>` : ''}${res.blocked ? '<p><b>Заблокировано.</b></p>' : ''}${tgt ? `<p>Цель: <b>${esc(tgt.nick)}</b></p>` : ''}
      <div class="row" style="justify-content:center">${e.reroll && !res.blocked && !res.rerolled && res.kind !== 'vile' ? '<button class="btn" data-act="reroll">Отказаться и перебросить</button>' : ''}<button class="btn gold" data-act="roll">${res.effect === 'v_doppler' ? 'Выбрать эффект' : 'Дальше'}</button></div></div>` : '<p class="result">Бросок сгорел.</p><div class="row" style="justify-content:center"><button class="btn gold" data-act="roll">Дальше</button></div>';
    $$('#mbody [data-act=doroll], #mbody .targets button').forEach(b => b.disabled = true);
  }
  K.acts.doroll = k => spin(k, () => K.api('/api/roll', { kind: k }));
  K.acts.vileroll = t => { $('#rres').innerHTML = '<div class="reel" id="reel"><div class="strip" id="strip"></div></div>'; spin('vile', () => K.api('/api/roll', { kind: 'vile', target: t })); };
  K.acts.reroll = () => { $('#rres').innerHTML = ''; spin('normal', () => K.api('/api/roll/reroll', {}), true); };
  function dopplerPick() {
    const pd = K.me().pending;
    K.modal(`<h2>Зелье с кровью допплера</h2><p style="text-align:center">Выберите эффект ${esc((K.pl(pd.target) || {}).nick || '')}, который хотите скопировать.</p>
      <div class="targets">${pd.options.map(id => `<button data-act="dopp" data-arg="${id}"><b>${esc(K.eff(id).n)}</b>${esc(K.eff(id).d.slice(0, 80))}…</button>`).join('')}</div>`);
  }
  K.acts.dopp = async id => { const r = await K.try(() => K.api('/api/effect/doppler', { id })); if (r) K.acts.roll(); };

  /* =================== ПРОФИЛЬ =================== */
  K.prof = { mode: 'games', q: '' };
  K.views.profile = () => {
    const p = K.pl(K.params.id);
    if (!p) return panes('<p class="empty">Участник не найден.</p>', '');
    const i = K.S.players.indexOf(p), prev = K.S.players[i - 1], next = K.S.players[i + 1];
    const q = K.prof.q.toLowerCase();
    const gitem = (g, live) => `<div class="hitem">
      ${K.cover(g.cover, g.title)}
      <div><div class="gtitle">${esc(g.title)} ${g.steamId ? `<a href="https://store.steampowered.com/app/${Number(g.steamId)}" target="_blank" rel="noopener">${K.ic.steam}</a>` : ''}</div>
        <div class="muted">${live ? `<span data-timer="${p.id}">${hms(K.playMs(g))}</span>` : hms(g.ms)} | ${g.movie ? 'просмотр' : 'HLTB · ' + hm(g.hltbH)}${g.season ? ' · ' + esc(g.season) : ''}</div>
        ${live ? '<p>Играет</p>' : `<div class="row" style="align-items:baseline">${g.rating != null ? `<span class="rating ${g.rating < 5 ? 'low' : ''}">${String(g.rating).replace('.', ',')}/10</span>` : ''}<span class="muted">${g.result === 'done' ? 'Пройдено' : 'Дроп'}</span></div>`}
        ${!live && g.knight ? `<div class="knight">${K.ic.knight}<span>Лучшее время:<br>${esc((K.pl(g.knight.champ) || {}).nick || '?')} <small class="muted">[${hms(g.knight.ms)}]</small></span></div>` : ''}
      </div>
      <div class="maxc"><div class="muted" style="text-transform:uppercase;font-size:14px">${live ? 'базовый максимум крон' : 'кроны за игру'}</div><div class="big">${live ? '+<b>' + g.price + '</b>' : `${g.crowns >= 0 ? '+' : '−'}<b>${Math.abs(g.crowns)}</b>`}</div><div>${live ? `<b data-cur="${p.id}">+${K.current(g)}</b> по таймеру` : `<b>${g.price}</b> базово`}</div></div>
      ${!live && g.review ? `<div class="review">${esc(g.review)}</div>` : ''}
      ${!live && g.lines && g.lines.length > 1 ? `<div class="lines">${g.lines.map(([t, v]) => `<span>${esc(t)}${v ? ` ${v > 0 ? '+' : ''}${v}` : ''}</span>`).join('')}</div>` : ''}
    </div>`;
    const flt = g => !q || g.title.toLowerCase().includes(q) || (g.review || '').toLowerCase().includes(q);
    const cur = p.game && flt(p.game) ? [gitem(p.game, true)] : [];
    const right = `<div class="row" style="justify-content:space-between"><div class="row"><div class="navarrows"><button data-act="profile" data-arg="${prev ? prev.id : ''}" ${prev ? '' : 'disabled'} aria-label="Предыдущий участник">◁</button><button data-act="profile" data-arg="${next ? next.id : ''}" ${next ? '' : 'disabled'} aria-label="Следующий участник">▷</button></div><h2 style="margin:0"${K.nameStyle(p)}>${esc(p.nick)}</h2></div><a href="/" data-go class="lnk">← Назад</a></div>
      <div class="chead"><span style="font:700 40px var(--f-head)">${p.crowns}</span><span style="font:500 22px var(--f-head);text-transform:uppercase">${plural(p.crowns, 'крона', 'кроны', 'крон')}</span>${diceRow(p)}${links(p)}</div>
      <div class="stats-line"><span>Время в игре ${hms(p.playedMs + (p.game ? K.playMs(p.game) : 0))}</span><span>Пройдено ${p.done}</span><span>Дропы ${p.drops}</span><span>Стрик ${p.streak}</span><span title="Хорошие роллы">Роллы <i class="kd pos"></i> ${p.rollStats.good}</span><span title="Плохие роллы">Роллы <i class="kd neg"></i> ${p.rollStats.bad}</span><span title="Нейтральные роллы">Роллы <i class="kd neu"></i> ${p.rollStats.neu}</span></div>
      ${effRibbon(p)}
      <div class="row" style="justify-content:space-between"><input class="inp" id="hq" placeholder="Поиск…" value="${esc(K.prof.q)}" style="max-width:240px"><div class="toggle"><button data-act="pmode" data-arg="games" class="${K.prof.mode === 'games' ? 'on' : ''}">Игры <i class="kd ${K.prof.mode === 'games' ? 'pos' : ''}"></i></button><button data-act="pmode" data-arg="all" class="${K.prof.mode === 'all' ? 'on' : ''}">Все <i class="kd ${K.prof.mode === 'all' ? 'pos' : ''}"></i></button></div></div>
      ${K.prof.mode === 'games' ? `<h2 style="margin-top:18px">Игры этого ивента</h2><div class="hist">${[...cur, ...p.games.filter(flt).map(g => gitem(g))].join('') || '<p class="empty">Пока ничего.</p>'}</div>
        <h2 style="margin-top:24px">Игры с прошлых ивентов</h2><div class="hist">${(p.past || []).filter(flt).map(g => gitem(g)).join('') || '<p class="empty">С прошлых ивентов игр нет.</p>'}</div>`
        : `<h2 style="margin-top:18px">Вся история</h2><ul class="prose" style="list-style:none;padding:0">${p.log.filter(l => !q || l.t.toLowerCase().includes(q)).map(l => `<li><span class="muted">${date(l.ts)}</span> ${l.kind === 'good' ? '<i class="kd pos"></i>' : l.kind === 'bad' ? '<i class="kd neg"></i>' : ''} ${esc(l.t)}</li>`).join('') || '<li class="empty">Пусто.</li>'}</ul>`}`;
    const portrait = K.portraitOf(p);
    const left = `<div class="character-stage profile-character${K.characterClasses(p)}">
      <div class="character-rank"><strong>#${i + 1}</strong><span><i class="kd ${p.online ? 'pos' : ''}" aria-hidden="true"></i>${p.online ? 'В сети' : 'Не в сети'}</span></div>
      ${K.portraitArt(p, portrait)}
      <div class="character-caption">
        ${portrait ? `<span>${esc(portrait.n)}</span>` : ''}
        ${p.id === K.S.me ? '<a class="btn sm" href="/tavern/cosmetics" data-go>Косметика</a>' : ''}
      </div>
    </div>`;
    return `<div class="panes profile-panes"><section class="parch profile-character-pane">${left}</section><div class="post"></div><section class="parch"><div class="scroll">${right}</div></section></div>`;
  };
  K.views.profile.after = () => { const q = $('#hq'); if (q) q.oninput = e => { K.prof.q = e.target.value; clearTimeout(K._hq); K._hq = setTimeout(() => { K.render(true); const n = $('#hq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); }; };
  K.acts.pmode = m => { K.prof.mode = m; K.render(true); };

  /* =================== ПРАВИЛА =================== */
  const RULES = [
    ['cycle', 'Цикл', () => `<ol>
      <li>Выбор игры: крутите колесо, как привыкли.</li>
      <li>Внесение игры на сайт: поиск сам подставит время по HowLongToBeat и цену в кронах.</li>
      <li>Прохождение или дроп, оценка и рецензия.</li>
      <li>Получение <b>крон</b> за прохождение или <b>потеря крон</b> за дроп.</li>
      <li>Броски <b>обычных костей</b> — положительные, нейтральные или негативные эффекты. Броски копятся за время в игре и за монеты, которые закидывают друзья.</li>
      <li>Броски <b>заряженных костей</b> — только положительные эффекты: 1 за прохождение и дополнительные за долгие игры.</li>
      <li>Броски <b>гнусных костей</b> — негатив для другого участника: 1 за каждые 3 прохождения подряд без дропов.</li>
      <li>Конец хода — и снова выбор игры.</li></ol>`],
    ['general', 'Общие правила', () => `<ul>
      <li>Побеждает участник с наибольшим числом <b>крон</b> к концу ивента.</li>
      <li>Таймер включается, только когда вы реально за компьютером и играете. Фармить время в AFK нельзя.</li>
      <li>Выбирайте <b>правильную версию</b> игры: основную игру без дополнений GOTY, если DLC не вшиты в сюжет. Ремастер можно засчитать как оригинал, только если он меняет лишь графику.</li>
      <li>Если у игры есть урезанная мобильная или консольная версия, проходите версию для ПК.</li>
      <li>Нельзя смотреть спидраны и прохождения игры без соответствующего эффекта.</li>
      <li>Спорные случаи решаете вместе, большинством голосов.</li></ul>`],
    ['choose', 'Выбор игры', () => `<ul>
      <li>Игра должна быть на ПК (или запускаться через удобный эмулятор) и быть доступной для покупки.</li>
      <li>Для расчёта берётся общее время HowLongToBeat в категории All Styles.</li>
      <li>DLC — только самостоятельные (stand-alone) или если основная игра уже пройдена на этом ивенте. Сборник — не больше трёх игр со своей страницей на HLTB.</li>
      <li>Нельзя брать игру, которую вы уже брали на этом ивенте или проходили в прошлых сезонах, а также другую версию той же игры.</li></ul>
      <h3>Запрещённые категории</h3><ul><li>VR и MMO.</li><li>Игры только с кооперативом (без эффекта на кооператив).</li><li>Песочницы и стратегии без сюжета и концовки.</li><li>Визуальные новеллы, текстовые игры и интерактивное кино (кроме игр с заметным геймплеем).</li><li>Викторины, обучающие программы, бесконечные кликеры.</li><li>Игры без русского или английского интерфейса и мобильные порты, заточенные под донат.</li></ul>
      <h3>Можно перекрутить по желанию</h3><ul><li>Игры длиннее 30 часов.</li><li>Игры длиннее, чем осталось времени до конца ивента.</li><li>Консольные игры, для которых нужен сторонний эмулятор.</li><li>Игры в раннем доступе.</li><li>Игры с неустранимыми техническими проблемами.</li></ul>`],
    ['complete', 'Прохождение игры', () => `<h3>Игра пройдена, если</h3><ul>
      <li>Показаны <b>финальные титры</b> основного сюжета. Ранние «шуточные» концовки и титры посреди игры не считаются.</li>
      <li>Получена альтернативная концовка, при которой пропущена лишь малая часть сюжета.</li>
      <li>В играх с уровнями: открыты все уровни и пройден финальный; если уровни открыты сразу — каждый пройден хотя бы на минимум. Бонусные уровни не нужны.</li>
      <li>В играх с программным рекордом — рекорд побит. В рогаликах — пройден один полный цикл.</li>
      <li>В стратегиях — пройдены все кампании основной игры. В LEGO-играх по фильмам — все части.</li></ul>
      <h3>Во время игры запрещено</h3><ul><li>Чит-коды, трейнеры, макросы и сторонние программы, влияющие на геймплей.</li><li>Ограничивать FPS ниже 30, менять файлы игры и ставить моды, влияющие на геймплей.</li><li>Читать внутриигровые мануалы и делать скриншоты в играх на память без эффекта.</li><li>Пользоваться бонусами издания GOTY, которых не было в оригинале, и донатить ради преимущества.</li><li>Смотреть прохождения, играть в коопе или с интеграцией чата, откатывать версию игры без эффекта.</li><li>Использовать гличи и баги из спидранов без эффекта — разрешён только glitchless.</li></ul>
      <h3>Подсказки</h3><p>Если долго застряли и вам подсказали куда идти — ничего страшного. Но пошаговое прохождение, рассказы о скрытых механиках, имбовых предметах и багах — недопустимы.</p>`],
    ['difficulty', 'Выбор сложности', () => `<p>Сложность выбирается обязательно, даже если игра сама предлагает лёгкую.</p><table>
      <tr><td>Лёгкая, средняя, высокая</td><td><b>Средняя</b></td></tr><tr><td>Пять уровней от очень лёгкой до очень высокой</td><td><b>Средняя</b></td></tr><tr><td>Больше трёх, первая лёгкая, вторая средняя</td><td><b>Средняя</b></td></tr>
      <tr><td>Лёгкая и средняя</td><td><b>Средняя</b></td></tr><tr><td>Средняя и высокая</td><td><b>Средняя</b></td></tr><tr><td>Лёгкая и высокая</td><td><b>Лёгкая</b></td></tr>
      <tr><td>Две со своими названиями</td><td><b>Первая</b></td></tr><tr><td>Несколько со своими названиями</td><td><b>Обычно вторая</b></td></tr><tr><td>Нет сложности, но есть режимы</td><td><b>Так же, а из двух — более простой</b></td></tr></table>
      <p class="note">Нельзя менять настройки, влияющие на сложность: количество жизней, силу врагов и т. п.</p>`],
    ['drop', 'Дроп игры', () => `<p>Дроп разрешён только после <b>часа игры</b> по таймеру. При дропе теряется <b>50% от максимальной стоимости</b> игры, серия прохождений обнуляется. Броски обычных костей, накопленные за игру, всё равно нужно сделать.</p>`],
    ['price', 'Кроны за игру', () => `<p>Базовый максимум — <b>${K.S.config.priceK} × часы HLTB ${K.S.config.priceB < 0 ? '−' : '+'} ${Math.abs(K.S.config.priceB)}</b>. Результат округляется до целых и составляет минимум 5 крон.</p>
      <p>До достижения времени HLTB база растёт по формуле <b>базовый максимум × (наиграно / HLTB)<sup>0,45</sup></b>. На половине времени получается около 73% базового максимума.</p>
      <p>При прохождении сначала применяются множители стоимости, затем учитывается наигранное время. После этого применяются фиксированные и процентные эффекты и Ржавая подкова. Агония и рыцарский турнир входят в итог.</p>`],
    ['dice', 'Игра в кости', () => `<ul>
      <li><b>Обычные кости.</b> +1 бросок за каждые ${K.S.config.rollEveryH} ч по таймеру и +1 за каждое заполнение шкалы монетами. Шкалу пополняет кто угодно, в том числе вы сами: первый бросок стоит ${K.S.config.rollBase} монет, каждый следующий на ${K.S.config.rollStep} дороже, с новой игрой цена сбрасывается.</li>
      <li>Обычные кости дают положительный, нейтральный или негативный эффект с равным шансом по количеству эффектов.</li>
      <li><b>Заряженные кости.</b> 1 бросок за прохождение и ещё по одному на 15, 25, 35… часах игры. Время сверх HLTB не учитывается. Только положительные эффекты.</li>
      <li><b>Гнусные кости.</b> 1 бросок за каждые 3 прохождения подряд без дропа. Гнусность получает выбранный вами участник. Один участник может получить не больше ${K.S.config.vileLimit} гнусностей за сутки, счётчик сбрасывается в ${K.S.config.resetHour}:00.</li>
      <li><b>Все броски обязательны.</b> Пока не брошены все кости за игру — сначала обычные, потом заряженные, потом гнусные — следующую игру взять нельзя. Когда ивент закончится, несброшенные кости сгорят.</li>
      <li>Негативные эффекты срабатывают сами. Положительные с пометкой «по желанию» используются кнопкой.</li>
      <li>Положительный эффект не выпадает повторно, пока он у вас есть; негативный — пока длится ход. Кроме эффектов на кроны.</li>
      <li><b>Глобальные события</b> запускаются сами раз в ${K.S.config.globalEveryH} ч и действуют 24–36 часов.</li></ul>`],
    ['knight', 'Рыцарский турнир', () => `<ul>
      <li>Если вы взяли игру, которую уже проходил другой участник, начинается турнир на скорость.</li>
      <li>Прошли <b>быстрее</b> чемпиона — забираете у него <b>30% стоимости игры</b>, но не больше 15 крон, и становитесь чемпионом.</li>
      <li>Прошли <b>медленнее</b> — сами отдаёте ему столько же.</li>
      <li>Следующие претенденты соревнуются только с действующим чемпионом. На дропнутые игры турнир не действует.</li>
      <li>Нельзя отобрать кроны у того, кто ниже вас на 5 мест и больше: если вы быстрее, просто становитесь чемпионом. А если вы сильно ниже чемпиона и медленнее — ничего не теряете.</li>
      <li>Места сравниваются на момент, когда претендент взял игру.</li></ul>`],
    ['coins', 'Монеты и корчма', () => `<ul><li>Монеты — валюта корчмы, на место в таблице не влияют. На старте у каждого ${K.S.config.startCoins}.</li>
      <li>Зарабатываются в мини-играх корчмы, в костях с соперниками и в Лютне Hero. У части игр есть суточный лимит попыток.</li>
      <li>Тратятся на шкалу костей (свою или чужую) и на косметику.</li>
      <li>Мини-игры из эффектов играются в той же корчме, но приносят и отнимают кроны по таблице эффекта.</li></ul>`],
    ['prizes', 'Награды и наказания', () => K.S.config.prizes ? `<p style="white-space:pre-wrap">${esc(K.S.config.prizes)}</p>` : '<p class="empty">Владелец сайта ещё не вписал награды и наказания. Это делается в настройках.</p>'],
    ['search', 'Поиск игр', () => `<p>Проверьте время игры на HowLongToBeat и её цену в кронах.</p><div class="field"><input class="inp" id="rsq" placeholder="Поиск по названию"></div><div id="rsres" class="results"></div>`]
  ];
  K.views.rules = () => {
    const cur = RULES.find(r => r[0] === K.params.sub) || RULES[0];
    return panes(`<ul class="rnav">${RULES.map(r => `<li><button data-act="rule" data-arg="${r[0]}" class="${r === cur ? 'on' : ''}">${r[1]}</button></li>`).join('')}</ul>`,
      `<article class="prose"><h2>${cur[1]}</h2>${cur[2]()}</article>`);
  };
  K.views.rules.after = () => {
    const q = $('#rsq'); if (!q) return; let t;
    const results = $('#rsres');
    q.oninput = () => {
      clearTimeout(t);
      const term = q.value.trim();
      results.innerHTML = '';
      if (term.length < 2) return;
      results.innerHTML = '<p class="muted">Ищем…</p>';
      t = setTimeout(async () => {
        const r = await K.try(() => K.api('/api/search?q=' + encodeURIComponent(term), undefined, { quiet: true }));
        if (!q.isConnected || q.value.trim() !== term) return;
        if (!r) { results.innerHTML = '<p class="note">Поиск сейчас недоступен.</p>'; return; }
        const notice = hltbNotice(r);
        results.innerHTML = (notice ? `<p class="note">${notice}</p>` : '') +
          (r.items.length ? r.items.map(it => `<div class="res">${K.safeUrl(it.cover) ? `<img src="${esc(it.cover)}" alt="" referrerpolicy="no-referrer">` : '<span class="noimg"></span>'}<span><b>${it.hltbId ? `<a href="${hltbPage(it.hltbId)}" target="_blank" rel="noopener">${esc(it.title)}</a>` : esc(it.title)}</b><span class="muted">${it.year ? it.year + ' · ' : ''}${it.hltbH ? 'HLTB · ' + hm(it.hltbH) : 'Время неизвестно'}${it.hltbH > 30 ? ' · можно перекрутить (дольше 30 ч)' : ''}</span></span><span class="pr">${it.hltbH ? '+' + price(it.hltbH) : ''}</span></div>`).join('') : '<p class="muted">Ничего не нашлось.</p>');
      }, 400);
    };
  };
  K.acts.rule = id => K.go('/rules/' + id, true);

  /* =================== ЭФФЕКТЫ =================== */
  K.views.effects = () => {
    const groups = ['pos', 'neu', 'neg', 'vile', 'glob'];
    const catalog = Array.isArray(K.cat.effects) ? K.cat.effects : [];
    const cur = catalog.find(e => e.id === K.params.sub) || catalog[0];
    if (!cur) return '<section class="parch effect-empty"><h2>Эффекты</h2><p role="status">Каталог пока недоступен. Обновите страницу.</p></section>';
    const available = catalog.filter(e => e.k === cur.k);
    const player = K.me();
    const owned = player?.effects.find(e => e.id === cur.id);
    const global = K.S.globals.active.find(e => e.id === cur.id);
    const card = owned || (global && { uid: 'g:' + global.id, data: global });
    const d = String(cur.d || '').replace('{cat}', card?.data?.cat || 'случайная категория');
    const duration = cur.dur && (cur.k === 'glob' ? cur.dur : Math.round(cur.dur / 3600e3));
    const effectLink = (e, label, active, css = '') => `<a href="/effects/${encodeURIComponent(e.id)}" data-eff-nav class="${css}${active ? ' on' : ''}" ${active ? 'aria-current="true"' : ''}>${label}</a>`;
    return `<section class="effects-catalog" data-kind="${esc(cur.k)}" aria-labelledby="effects-title">
      <header class="effects-header">
        <h2 id="effects-title">Эффекты</h2>
        <nav class="effect-filters" aria-label="Типы эффектов">${groups.map(g => {
          const first = catalog.find(e => e.k === g);
          return first ? effectLink(g === cur.k ? cur : first, `<i class="kd ${g}" aria-hidden="true"></i><span>${esc(K.cat.kinds?.[g] || KIND[g])}</span>`, g === cur.k, 'effect-filter') : '';
        }).join('')}</nav>
      </header>
      <article class="parch effect-panel" aria-labelledby="effect-name">
        <div class="effect-illustration" aria-hidden="true">${effectIcon(cur)}</div>
        <div class="effect-copy">
          <div class="effect-kind"><i class="kd ${esc(cur.k)}" aria-hidden="true"></i>${esc(KIND[cur.k])}</div>
          <h3 id="effect-name" tabindex="-1">${esc(cur.n)}</h3>
          <p>${esc(d)}</p>
          <div class="effect-meta">
            ${cur.use && USE[cur.use] ? `<span>${USE[cur.use]}</span>` : ''}
            ${duration ? `<span>${duration} ч</span>` : ''}
            ${global ? `<span>Действует ещё <b data-left="${global.until}">${hms(global.until - K.now())}</b></span>` : ''}
          </div>
          ${card && player ? `<button class="btn gold" data-act="effcard" data-arg="${esc(player.id + '|' + card.uid)}">${owned ? 'Мой эффект' : 'Текущее событие'}</button>` : ''}
        </div>
        ${['n_theme', 'g_theme'].includes(cur.id) ? `<div class="effect-categories"><h4>Категории игр</h4><ul>${(K.cat.categories || []).map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>` : ''}
      </article>
      <aside class="parch effect-sidebar" aria-labelledby="effect-list-title">
        <h3 id="effect-list-title">${esc(K.cat.kinds?.[cur.k] || KIND[cur.k])}<span>${available.length}</span></h3>
        <ul>${available.map(e => `<li>${effectLink(e, `${effectIcon(e)}<span><b>${esc(e.n)}</b>${USE[e.use] ? `<small>${USE[e.use]}</small>` : ''}</span>`, e.id === cur.id)}</li>`).join('')}</ul>
      </aside>
    </section>`;
  };
  K.views.effects.after = force => {
    if (!force) return;
    const list = $('.effect-sidebar');
    const selected = $('.effect-sidebar a.on');
    if (list && selected && list.scrollHeight > list.clientHeight) {
      list.scrollTop = Math.max(0, selected.offsetTop - list.clientHeight / 2);
    }
  };
  document.addEventListener('click', e => {
    const link = e.target.closest('[data-eff-nav]');
    if (!link || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const sidebar = link.closest('.effect-sidebar');
    K.go(link.getAttribute('href'));
    if (sidebar) {
      const heading = $('#effect-name');
      heading?.focus({ preventScroll: true });
      if (heading && heading.getBoundingClientRect().top < 0) $('.effect-panel').scrollIntoView({ block: 'start' });
    } else $('.effect-filter.on')?.focus({ preventScroll: true });
  });

  /* =================== СТАТИСТИКА =================== */
  K.st = { sort: 'place', dir: 1 };
  K.views.stats = () => {
    const all = K.S.players.flatMap(p => p.games.filter(g => g.result === 'done' && !g.movie).map(g => ({ ...g, who: p.nick })));
    const rec = (title, g, val) => `<div><dt>${title}</dt><dd>${g ? `${esc(g.title)} — ${esc(g.who)}<br><span class="muted" style="font:500 15px var(--f-body)">${val(g)}</span>` : '<span class="muted" style="font:500 15px var(--f-body)">Рекорд ещё не установлен</span>'}</dd></div>`;
    const by = (f, dir = 1) => all.length ? [...all].sort((a, b) => (f(b) - f(a)) * dir)[0] : null;
    const rows = K.S.players.map((p, i) => ({ p, place: i + 1, crowns: p.crowns, time: p.playedMs + (p.game ? K.playMs(p.game) : 0), done: p.done, eff: (p.playedMs + (p.game ? K.playMs(p.game) : 0)) > 0 ? p.crowns / ((p.playedMs + (p.game ? K.playMs(p.game) : 0)) / 3600e3) : 0, drops: p.drops }));
    const s = K.st; rows.sort((a, b) => (s.sort === 'place' ? a.place - b.place : b[s.sort] - a[s.sort]) * s.dir);
    const th = (k, n) => `<th><button data-act="ssort" data-arg="${k}">${n}${s.sort === k ? (s.dir > 0 ? ' ▾' : ' ▴') : ''}</button></th>`;
    const old = all.filter(g => g.year).sort((a, b) => a.year - b.year)[0];
    const seasons = K.S.seasons.length ? `<h2 style="margin-top:28px">Прошлые сезоны</h2>${K.S.seasons.slice().reverse().map(se => `<details><summary style="cursor:pointer;font:600 20px var(--f-head);text-transform:uppercase">${esc(se.name)} <span class="muted" style="font:400 14px var(--f-body)">${date(se.ts)}</span></summary><ol>${se.table.map(r => `<li>${esc(r.nick)} — ${r.crowns}</li>`).join('')}</ol></details>`).join('')}` : '';
    return `<div class="panes" style="grid-template-columns:minmax(0,1fr)"><section class="parch">${pins}<div class="scroll">
      <dl class="records">${rec('Самое долгое прохождение', by(g => g.ms), g => hms(g.ms))}${rec('Самая старая игра', old, g => g.year + ' год')}${rec('Больше всего крон за одну игру', by(g => g.crowns), g => signedCrowns(g.crowns) + ' крон')}${rec('Самое быстрое прохождение', by(g => g.ms, -1), g => hms(g.ms))}</dl>
      <div style="overflow-x:auto"><table class="st"><thead><tr>${th('place', 'Место')}<th>Участник</th>${th('crowns', 'Кроны')}${th('time', 'Время в игре')}${th('done', 'Пройдено')}${th('eff', 'КПД О/Ч')}${th('drops', 'Дропы')}</tr></thead>
      <tbody>${rows.map(r => `<tr><td>${r.place}</td><td><a href="/p/${r.p.id}" data-go${K.nameStyle(r.p)}>${esc(r.p.nick)}</a></td><td>${r.crowns}</td><td>${Math.floor(r.time / 3600e3)}</td><td>${r.done}</td><td>${r.eff.toFixed(1).replace('.', ',')}</td><td>${r.drops}</td></tr>`).join('')}</tbody></table></div>
      <h2 style="margin-top:28px">Лента</h2><ul class="prose" style="list-style:none;padding:0">${K.S.feed.map(f => `<li><span class="muted">${date(f.ts)}</span> ${esc(f.t)}</li>`).join('') || '<li class="empty">Пока тихо.</li>'}</ul>${seasons}
    </div></section></div>`;
  };
  K.acts.ssort = k => { if (K.st.sort === k) K.st.dir *= -1; else { K.st.sort = k; K.st.dir = 1; } K.render(true); };

  /* =================== ВЕРХНИЕ КНОПКИ =================== */
  K.acts.logout = async () => { await K.try(() => K.api('/api/logout', {})); K.S = null; K.reconnect(); };
  K.acts['global-info'] = () => {
    const a = K.S.globals.active;
    K.modal(`<h2>Глобальные события</h2>${a.length ? a.map(g => { const e = K.eff(g.id); return `<h3><i class="kd glob"></i> ${esc(e.n)}</h3><p>${esc(e.d.replace('{cat}', g.cat || ''))}</p><p class="muted">Осталось <b data-left="${g.until}">${hms(g.until - K.now())}</b></p>`; }).join('') : '<p class="empty" style="text-align:center">Сейчас событий нет.</p>'}
      ${K.S.globals.nextAt ? `<p class="note">Следующее случайное событие через <b data-left="${K.S.globals.nextAt}">${hms(K.S.globals.nextAt - K.now())}</b>.</p>` : ''}`);
  };
  K.acts['donate-help'] = () => K.modal(`<h2>Монеты и шкала</h2><p>У вас <b>${K.me().coins}</b> монет. Монеты зарабатываются в корчме и тратятся на шкалу костей и косметику.</p><p>Шкала есть у каждого, кто сейчас играет: закиньте монеты в неё через кнопку «Закинуть монет в шкалу» на карточке участника. Каждое заполнение шкалы даёт ему бросок обычных костей, и бросать его обязательно.</p><div class="row" style="justify-content:center"><a href="/tavern" data-go class="btn gold" onclick="K.closeModal()">В корчму</a></div>`);

  /* ---------- настройки ---------- */
  K.acts.settings = (tab = 'profile') => {
    const me = K.me(), c = K.S.config, own = K.isOwner();
    const tabs = [['profile', 'Профиль'], ['password', 'Пароль'], ...(own ? [['owner', 'Ивент'], ['people', 'Участники']] : [])];
    const L = me.links || {};
    let body = '';
    if (tab === 'profile') body = `<form id="stf">
      <div class="field"><label for="snk">Ник</label><input class="inp" id="snk" value="${esc(me.nick)}" maxlength="24"></div>
      ${['telegram', 'twitch', 'kick', 'youtube', 'vk', 'steam'].map(k => `<div class="field"><label for="sl-${k}">${k}</label><input class="inp" id="sl-${k}" value="${esc(L[k] || '')}" placeholder="https://…"></div>`).join('')}
      <div class="row" style="justify-content:center"><button class="btn gold">Сохранить</button></div></form>
      <p class="muted">Портреты, рамки и титулы выбираются в <a href="/tavern/cosmetics" data-go onclick="K.closeModal()">косметике корчмы</a>.</p>`;
    if (tab === 'password') body = `<form id="pwf"><div class="field"><label for="po">Старый пароль</label><input class="inp" id="po" type="password" autocomplete="current-password" required></div><div class="field"><label for="pn">Новый пароль</label><input class="inp" id="pn" type="password" autocomplete="new-password" minlength="6" required></div><div class="row" style="justify-content:center"><button class="btn gold">Сменить пароль</button></div></form>`;
    if (tab === 'owner') {
      const end = c.endAt ? new Date(c.endAt) : null; const pad2 = n => String(n).padStart(2, '0');
      const endV = end ? `${end.getFullYear()}-${pad2(end.getMonth() + 1)}-${pad2(end.getDate())}T${pad2(end.getHours())}:${pad2(end.getMinutes())}` : '';
      const f = (k, n, v, t = 'number', extra = '') => `<div class="field"><label for="c-${k}">${n}</label><input class="inp" id="c-${k}" name="${k}" type="${t}" value="${esc(v ?? '')}" ${extra}></div>`;
      body = `<form id="cfgf"><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 14px">
        ${f('name', 'Название ивента', c.name, 'text')}${f('endAt', 'Финал', endV, 'datetime-local')}${f('inviteCode', 'Код приглашения (пусто — свободная регистрация)', c.inviteCode, 'text')}${f('tz', 'Часовой пояс', c.tz, 'text')}
        ${f('priceK', 'Кроны: множитель часов HLTB', c.priceK, 'number', 'step="0.1"')}${f('priceB', 'Кроны: прибавка', c.priceB, 'number', 'step="1"')}${f('rollEveryH', 'Обычный бросок за каждые N часов', c.rollEveryH, 'number', 'step="0.25"')}
        ${f('rollBase', 'Цена первого броска в шкале', c.rollBase)}${f('rollStep', 'Прирост цены броска', c.rollStep)}${f('vileLimit', 'Гнусностей в сутки на одного', c.vileLimit)}${f('resetHour', 'Час сброса суточных счётчиков', c.resetHour)}${f('globalEveryH', 'Глобальное событие раз в N часов', c.globalEveryH)}${f('startCoins', 'Монет на старте у новичка', c.startCoins)}</div>
        <div class="field"><label for="c-prizes">Награды и наказания</label><textarea class="inp" id="c-prizes" name="prizes">${esc(c.prizes || '')}</textarea></div>
        <div class="row" style="justify-content:center"><button class="btn gold">Сохранить</button></div></form>
        <h3 style="margin-top:22px">Глобальное событие сейчас</h3><div class="row"><select class="inp" id="gsel" style="flex:1 1 220px"><option value="">Случайное</option>${K.cat.effects.filter(e => e.k === 'glob').map(e => `<option value="${e.id}">${esc(e.n)}</option>`).join('')}</select><button class="btn" data-act="force-global">Запустить</button></div>
        <h3 style="margin-top:22px">Новый сезон</h3><p class="muted">Кроны, броски, эффекты и текущие игры обнулятся, пройденные игры уйдут в «Игры с прошлых ивентов», таблица сохранится в статистике. Монеты и косметика останутся.</p><div class="row"><input class="inp" id="sname" placeholder="Название закончившегося сезона" style="flex:1 1 220px"><button class="btn red" data-act="season">Начать новый сезон</button></div>`;
    }
    if (tab === 'people') body = `<table class="st"><tbody>${K.S.players.map(p => `<tr><td style="text-align:left">${esc(p.nick)}${p.owner ? ' <span class="muted">(владелец)</span>' : ''}</td><td><button class="btn sm" data-act="resetpw" data-arg="${p.id}">Новый пароль</button> ${p.owner ? '' : `<button class="btn sm red" data-act="kick" data-arg="${p.id}">Удалить</button>`}</td></tr>`).join('')}</tbody></table>`;
    K.modal(`<h2>Настройки</h2><div class="toggle" style="justify-content:center;margin-bottom:14px">${tabs.map(([id, n]) => `<button data-act="settings" data-arg="${id}" class="${tab === id ? 'on' : ''}">${n}</button>`).join('')}</div>${body}`, { wide: tab === 'owner', mount: m => {
      const st = $('#stf', m); if (st) st.onsubmit = async e => { e.preventDefault(); const links = {}; ['telegram', 'twitch', 'kick', 'youtube', 'vk', 'steam'].forEach(k => links[k] = $('#sl-' + k, m).value.trim()); if (await K.try(() => K.api('/api/profile', { nick: $('#snk', m).value, links }))) K.toast('Сохранено.'); };
      const pw = $('#pwf', m); if (pw) pw.onsubmit = async e => { e.preventDefault(); if (await K.try(() => K.api('/api/password', { old: $('#po', m).value, new: $('#pn', m).value }))) { K.toast('Пароль изменён.'); K.closeModal(); } };
      const cf = $('#cfgf', m); if (cf) cf.onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(cf)); if (await K.try(() => K.api('/api/admin/config', d))) K.toast('Настройки сохранены.'); };
    } });
  };
  K.acts['force-global'] = async () => { if (await K.try(() => K.api('/api/admin/global', { id: $('#gsel').value }))) K.toast('Событие запущено.'); };
  K.acts.season = async () => { if (!confirmBox('Начать новый сезон? Кроны и игры текущего сезона уйдут в архив.')) return; if (await K.try(() => K.api('/api/admin/season', { name: $('#sname').value }))) { K.toast('Новый сезон начался.'); K.closeModal(); } };
  K.acts.resetpw = async id => { const r = await K.try(() => K.api('/api/admin/reset-password', { id })); if (r) K.modal(`<h2>Новый пароль</h2><p style="text-align:center">Новый пароль для ${esc(K.pl(id).nick)}:</p><p style="text-align:center;font:700 28px var(--f-head)">${esc(r.password)}</p><p class="muted" style="text-align:center">Передайте его участнику, он сможет сменить его в настройках.</p>`); };
  K.acts.kick = async id => { if (!confirmBox(`Удалить ${K.pl(id).nick} из ивента навсегда?`)) return; if (await K.try(() => K.api('/api/admin/kick', { id }))) K.acts.settings('people'); };
  const confirmBox = t => window.confirm(t);
})();
