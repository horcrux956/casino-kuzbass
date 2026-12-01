/* Лютня Hero: библиотека карт, четыре дорожки и личные рекорды. */
(() => {
  const { $, $$, esc } = K;
  const keys = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
  const labels = ['D', 'F', 'J', 'K'];
  const colors = ['#89cde6', '#e9b568', '#e4a4b7', '#a2dbc6'];
  const osuModes = ['osu!standard', 'osu!taiko', 'osu!catch', 'osu!mania'];
  const windowMs = 145;
  const weights = [1, .7, .4, 0];
  const grades = ['Точно', 'Хорошо', 'На краю', 'Промах'];
  const gradeColors = ['#e1faff', '#fce0a2', '#efbad3', '#ffaaa1'];
  const query = (song, diff) => new URLSearchParams({ song, diff });
  const signed = n => (n > 0 ? '+' : '') + n;
  const artPath = path => /^songs\/[a-f0-9]{12}\/background-[a-f0-9]{20}\.(png|jpg|webp)$/.test(path || '') ? '/files/' + path : '';
  let selected;

  K.openLute = async (euid, selection) => {
    K.modal('<h2>Лютня Hero</h2><p id="lute-loading" role="status">Загружаем библиотеку…</p>', { wide: true, theme: 'minigame-lute' });
    const loading = $('#lute-loading');
    const data = await K.try(() => K.api('/api/state'));
    if (!loading.isConnected) return;
    if (!data) {
      loading.textContent = 'Не удалось загрузить библиотеку. Откройте Лютню Hero ещё раз.';
      return;
    }
    const viewer = data.players.find(p => p.id === data.me);
    const card = euid && viewer?.effects.find(e => e.uid === euid);
    if (euid && !card) {
      K.closeModal();
      return K.toast('Эффект уже сыгран или недоступен.', true);
    }
    const songs = euid ? data.songs.filter(s => s.id === data.songOfDay) : data.songs;
    const saved = selection || (!euid && selected);
    let song = songs.find(s => s.id === saved?.song) || songs.find(s => s.id === data.songOfDay) || songs[0];
    let diff = song?.diffs.find(d => d.id === saved?.diff) || song?.diffs[0];
    K.modal(`
      <h2>Лютня Hero</h2>
      <p class="lute-intro">${euid ? 'Танцы под балладу · Песня дня' : 'Выберите песню и сыграйте на четырёх дорожках.'}</p>
      <div class="lute-lib">
        <section class="lute-dark" aria-label="Библиотека песен">
          <h3>Песни</h3>
          <div class="songs">${songs.map(s => `<button class="song" type="button" data-song="${esc(s.id)}"><b>${esc(s.title)}</b><small>${[s.artist, s.id === data.songOfDay ? 'Песня дня' : ''].filter(Boolean).map(esc).join(' · ')}</small></button>`).join('') || '<p>Библиотека пуста.</p>'}</div>
          ${euid ? '' : `<form class="lute-upload">
            <label for="lute-file">Загрузить карту osu! (.osz)</label>
            <input id="lute-file" name="file" type="file" accept=".osz" required>
            <button type="submit" class="btn sm">Добавить песню</button>
          </form>`}
        </section>
        <section class="lute-detail" aria-label="Выбранная песня"></section>
      </div>`, { wide: true, theme: 'minigame-lute' });
    const detail = $('.lute-detail');
    const library = $('.lute-lib');
    const select = async () => {
      $$('.song', library).forEach(b => {
        const on = b.dataset.song === song?.id;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on);
      });
      if (!song || !diff) {
        detail.innerHTML = euid
          ? '<h3>Песни дня пока нет</h3><p>Загрузите карту в обычном режиме Лютни Hero и вернитесь к эффекту.</p>'
          : '<h3>Добавьте первую песню</h3><p>Выберите архив osu! с картой и аудио. Лютня разложит ноты на четыре дорожки. Размер архива до 60 МБ.</p>';
        return;
      }
      const current = song;
      const difficulty = diff;
      const choice = { song: current.id, diff: difficulty.id };
      if (!euid) selected = choice;
      const firstPlayed = card?.data?.tries > 0;
      const art = artPath(difficulty.background || current.background);
      detail.innerHTML = `
        <div class="lute-track">
          ${art ? `<img class="lute-track-art" src="${art}" alt="">` : ''}
          <div class="lute-track-title">
            <h3>${esc(current.title)}</h3>
            <p class="lute-meta">${[current.artist, current.creator].filter(Boolean).map(esc).join(' · ')}</p>
          </div>
        </div>
        <label for="lute-diff" class="lbl">Сложность</label>
        <select id="lute-diff" class="inp">${current.diffs.map(d => `<option value="${esc(d.id)}" ${d.id === difficulty.id ? 'selected' : ''}>${esc(d.name)} · ★ ${d.stars} · ${d.count} нот${d.adapted ? ' · ' + osuModes[d.mode] + ' → 4K' : ''}</option>`).join('')}</select>
        <p>Клавиши <kbd>D</kbd> <kbd>F</kbd> <kbd>J</kbd> <kbd>K</kbd> или кнопки на экране. Длинные ноты удерживайте до конца.</p>
        ${firstPlayed ? `<p>Первая попытка: <b>${Number(card.data.lastAcc).toFixed(2)}%</b>. Если переиграете, засчитается второй результат.</p>` : ''}
        <div class="row"><button id="lp-start" class="btn gold">${firstPlayed ? 'Сыграть второй раз' : 'Играть'}</button>
        ${firstPlayed ? '<button id="lp-accept" class="btn">Принять первый результат</button>' : ''}
        ${!euid && (current.by === K.S.me || K.isOwner()) ? '<button id="lp-delete" class="lnk">Удалить песню</button>' : ''}</div>
        <div class="rule">Рекорды</div><div class="lboard" role="status">Загружаем рекорды…</div>`;
      $('#lute-diff', detail).onchange = e => { diff = current.diffs.find(d => d.id === e.target.value); select(); };
      const start = $('#lp-start', detail);
      start.onclick = async () => {
        start.disabled = true;
        const map = await K.try(() => K.api('/api/lute/chart?' + query(current.id, difficulty.id)));
        if (!start.isConnected) return;
        start.disabled = false;
        if (map) play(current, difficulty, map, euid);
      };
      const accept = $('#lp-accept', detail);
      if (accept) accept.onclick = async () => {
        accept.disabled = true;
        start.disabled = true;
        const result = await K.try(() => K.api('/api/lute/accept', { euid }));
        if (result && accept.isConnected) {
          K.toast(`Танцы под балладу: ${signed(result.crowns)} крон`);
          K.closeModal();
        } else {
          accept.disabled = false;
          start.disabled = false;
        }
      };
      const remove = $('#lp-delete', detail);
      if (remove) remove.onclick = async () => {
        if (!confirm(`Удалить «${current.title}» и её рекорды?`)) return;
        remove.disabled = true;
        const result = await K.try(() => K.api('/api/lute/delete', { song: current.id }));
        if (!remove.isConnected) return;
        if (result) K.openLute(); else remove.disabled = false;
      };
      const board = $('.lboard', detail);
      const scores = await K.try(() => K.api('/api/lute/scores?' + query(current.id, difficulty.id), undefined, { quiet: true }));
      if (!board.isConnected) return;
      board.innerHTML = scores?.length ? scores.slice(0, 10).map((s, i) => `<div><span>${i + 1}. ${esc(s.nick)}</span><b>${s.score.toLocaleString('ru-RU')} · ${s.acc.toFixed(2)}%</b></div>`).join('') : scores ? 'Пока нет результатов.' : 'Рекорды сейчас недоступны.';
    };
    $$('.song', library).forEach(b => b.onclick = () => {
      song = songs.find(s => s.id === b.dataset.song);
      diff = song.diffs[0];
      select();
    });
    const form = $('.lute-upload', library);
    if (form) form.onsubmit = async e => {
      e.preventDefault();
      const button = $('button', form);
      button.disabled = true;
      button.textContent = 'Загружаем…';
      const result = await K.try(() => K.api('/api/lute/upload', new FormData(form)));
      if (!form.isConnected) return;
      if (result) K.openLute(null, { song: result.id });
      else {
        button.disabled = false;
        button.textContent = 'Добавить песню';
      }
    };
    select();
  };

  function play(song, diff, map, euid) {
    const resumeMusic = K.music?.suspend();
    const notes = map.notes.map(([time, lane, end]) => ({ time, lane, end, result: null }));
    const last = notes.reduce((end, n) => Math.max(end, n.end || n.time), 0);
    const audio = new Audio('/files/' + (diff.audio || song.audio));
    audio.preload = 'auto';
    const overlay = document.createElement('section');
    overlay.id = 'luteplay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Лютня Hero');
    const art = artPath(diff.background || song.background);
    overlay.innerHTML = `
      ${art ? `<img class="lp-art" src="${art}" alt="">` : ''}
      <canvas aria-hidden="true"></canvas>
      <header class="lp-hud">
        <div class="lp-track"><strong>${esc(song.title)}</strong><span>${[song.artist, diff.name].filter(Boolean).map(esc).join(' · ')}</span></div>
        <div class="lp-stats"><div><span>Точность</span><strong id="lp-accuracy">—</strong></div><div><span>Комбо</span><strong id="lp-combo">0×</strong></div></div>
        <progress class="lp-progress" aria-label="Прогресс карты" max="${Math.max(1, last)}" value="0"></progress>
      </header>
      <div class="lp-countdown" aria-hidden="true" hidden></div>
      <div class="lp-feedback" aria-hidden="true"></div>
      <div class="lp-keys">${labels.map((key, i) => `<button type="button" data-lane="${i}" style="--lane:${colors[i]}" aria-label="Дорожка ${key}">${key}</button>`).join('')}</div>
      <div class="lp-ctl"><button class="btn sm" id="lp-exit">Выйти</button></div>
      <div class="lp-over"><div class="lp-panel"><div class="lp-subtitle">${esc(diff.name)}</div><h3>${esc(song.title)}</h3><div class="lp-guide" aria-hidden="true">${labels.map((key, i) => `<kbd style="--lane:${colors[i]}">${key}</kbd>`).join('')}</div><p>Нажимайте D, F, J, K или кнопки на экране, когда ноты дойдут до линии.</p><button class="btn gold" id="lp-ready">Начать песню</button><p id="lp-status" role="status"></p></div></div>`;
    const backdrop = $('.lp-art', overlay);
    if (backdrop) backdrop.onerror = () => backdrop.remove();
    $('#layer').append(overlay);
    $('#modal').inert = true;
    $('#app').inert = true;
    if ($('#tavern')) $('#tavern').inert = true;
    const board = $('canvas', overlay);
    const ctx = board.getContext('2d');
    const status = $('#lp-status', overlay);
    const ready = $('#lp-ready', overlay);
    const prompt = $('.lp-over', overlay);
    const padRow = $('.lp-keys', overlay);
    const pads = $$('button', padRow);
    const hud = $('.lp-hud', overlay);
    const progress = $('.lp-progress', overlay);
    const feedback = $('.lp-feedback', overlay);
    const countdown = $('.lp-countdown', overlay);
    const comboLabel = $('#lp-combo', overlay);
    const accuracyLabel = $('#lp-accuracy', overlay);
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const lanes = labels.map((_, i) => notes.filter(n => n.lane === i));
    const heads = [0, 0, 0, 0];
    const held = [null, null, null, null];
    const pressed = new Set();
    const hits = [0, 0, 0, 0];
    const flashes = [0, 0, 0, 0];
    let judged = 0, weighted = 0, feedbackUntil = 0, shownSecond = 0;
    let combo = 0, bestCombo = 0, attempt, frame, launch, startTime, endedAt, renderStart = 0;
    let active = false;
    let saving = false;

    const clock = () => startTime ? audio.currentTime * 1000 + (endedAt ? Math.min(350, performance.now() - endedAt) : 0) : launch ? Math.min(-1, performance.now() - launch) : -1500;
    const result = (note, grade) => {
      if (note.result !== null) return;
      note.result = grade;
      hits[grade]++;
      judged++;
      weighted += weights[grade];
      combo = grade === 3 ? 0 : combo + 1;
      bestCombo = Math.max(bestCombo, combo);
      comboLabel.textContent = combo + '×';
      accuracyLabel.textContent = (weighted / judged * 100).toFixed(1) + '%';
      feedback.textContent = grades[grade];
      feedback.style.color = gradeColors[grade];
      feedbackUntil = performance.now() + 580;
      if (grade !== 3) flashes[note.lane] = performance.now() + 220;
    };
    const down = i => {
      if (!active || pressed.has(i)) return;
      pressed.add(i);
      pads[i].classList.add('on');
      const now = clock();
      const n = lanes[i][heads[i]];
      const error = n ? Math.abs(n.time - now) : Infinity;
      if (error > windowMs) return;
      heads[i]++;
      const grade = error <= 45 ? 0 : error <= 90 ? 1 : 2;
      if (n.end) held[i] = { note: n, grade };
      else result(n, grade);
    };
    const up = i => {
      pressed.delete(i);
      pads[i].classList.remove('on');
      if (!held[i]) return;
      const { note, grade } = held[i];
      const remaining = note.end - clock();
      result(note, remaining > 100 ? 3 : remaining > 45 ? Math.max(grade, 1) : grade);
      held[i] = null;
    };
    const close = () => {
      if (saving) return;
      active = false;
      controller.abort();
      cancelAnimationFrame(frame);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      overlay.remove();
      $('#modal').inert = false;
      $('#app').inert = false;
      if ($('#tavern')) $('#tavern').inert = false;
      resumeMusic?.();
      $('#lp-start')?.focus();
    };
    const exit = $('#lp-exit', overlay);
    exit.onclick = close;
    addEventListener('keydown', e => {
      if (e.code === 'Escape') { e.preventDefault(); close(); return; }
      const i = keys.indexOf(e.code);
      if (i !== -1 && active) { e.preventDefault(); if (!e.repeat) down(i); }
    }, options);
    addEventListener('keyup', e => { const i = keys.indexOf(e.code); if (i !== -1) up(i); }, options);
    addEventListener('blur', () => labels.forEach((_, i) => up(i)), options);
    pads.forEach((pad, i) => {
      pad.onpointerdown = e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); down(i); };
      pad.onlostpointercapture = () => up(i);
      pad.onpointerup = pad.onpointercancel = () => up(i);
      pad.onkeydown = e => {
        if (active && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); if (!e.repeat) down(i); }
      };
      pad.onkeyup = e => { if (e.code === 'Space' || e.code === 'Enter') up(i); };
    });
    audio.onended = () => { endedAt = performance.now(); };
    const playbackError = message => {
      if (controller.signal.aborted) return;
      active = false;
      audio.pause();
      cancelAnimationFrame(frame);
      countdown.hidden = true;
      prompt.hidden = false;
      $('.lp-panel', prompt).innerHTML = `<h3>Песня прервана</h3><p>${esc(message)}</p><button class="btn" id="lp-back">К библиотеке</button>`;
      $('#lp-back', prompt).onclick = close;
      $('#lp-back', prompt).focus();
    };
    audio.onerror = () => playbackError('Не удалось воспроизвести аудио этой карты.');
    function draw(now) {
      const w = board.clientWidth, h = board.clientHeight, dpr = Math.min(2, devicePixelRatio);
      if (board.width !== Math.round(w * dpr) || board.height !== Math.round(h * dpr)) {
        board.width = Math.round(w * dpr);
        board.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const chartWidth = padRow.clientWidth;
      const laneWidth = chartWidth / 4;
      const left = (w - chartWidth) / 2;
      const top = hud.offsetTop + hud.offsetHeight + 16;
      const line = Math.max(top + 50, padRow.offsetTop - 13);
      const y = ms => line - (ms - now) * (line - top) / 1500;
      const visualTime = performance.now();
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(left - 1, top, chartWidth + 2, Math.max(54, padRow.offsetTop - top + 2), 9);
      ctx.clip();
      const shadow = ctx.createLinearGradient(0, top, 0, line);
      shadow.addColorStop(0, '#0b13232e');
      shadow.addColorStop(.38, '#0a122196');
      shadow.addColorStop(1, '#080d18ef');
      ctx.fillStyle = shadow;
      ctx.fillRect(left, top, chartWidth, h);
      colors.forEach((color, i) => {
        const x = left + i * laneWidth;
        const flash = reducedMotion ? 0 : Math.max(0, (flashes[i] - visualTime) / 220);
        ctx.fillStyle = color + (pressed.has(i) ? '45' : i % 2 === 0 ? '18' : '0c');
        ctx.fillRect(x, top, laneWidth - 1, h);
        ctx.fillStyle = '#d9e7ff40';
        ctx.fillRect(x, top, 1, h);
        if (flash) {
          ctx.globalAlpha = flash * .45;
          ctx.fillStyle = color;
          ctx.fillRect(x + 2, line - 24, laneWidth - 4, 36);
          ctx.globalAlpha = 1;
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = pressed.has(i) ? 4 : 2;
        ctx.beginPath();
        ctx.roundRect(x + 8, line - 8, laneWidth - 16, 16, 5);
        ctx.stroke();
      });
      while (renderStart < notes.length && notes[renderStart].result !== null) renderStart++;
      for (let i = renderStart; i < notes.length && notes[i].time <= now + 1550; i++) {
        const n = notes[i];
        if (n.result !== null) continue;
        const x = left + n.lane * laneWidth + 9;
        const head = held[n.lane]?.note === n ? line : y(n.time);
        ctx.fillStyle = colors[n.lane];
        if (n.end) {
          ctx.globalAlpha = .5;
          ctx.fillRect(x + 8, y(n.end), laneWidth - 32, Math.max(0, head - y(n.end)));
          ctx.globalAlpha = 1;
        }
        ctx.beginPath();
        ctx.roundRect(x, head - 6, laneWidth - 18, 12, 4);
        ctx.fill();
        ctx.fillStyle = '#fff9';
        ctx.fillRect(x + 5, head - 4, laneWidth - 28, 1.5);
      }
      ctx.restore();
      const second = active && now < 0 ? Math.max(1, Math.ceil(-now / 1000)) : 0;
      if (second !== shownSecond) {
        countdown.hidden = !second;
        countdown.textContent = second || '';
        shownSecond = second;
      }
      feedback.style.opacity = visualTime < feedbackUntil ? (reducedMotion ? 1 : Math.min(1, (feedbackUntil - visualTime) / 180)) : 0;
      progress.value = Math.max(0, Math.min(last, now));
    }
    addEventListener('resize', () => { if (!active && !saving) draw(clock()); }, options);
    function step() {
      if (!active) return;
      const now = clock();
      lanes.forEach((lane, i) => {
        while (lane[heads[i]] && now - lane[heads[i]].time > windowMs) result(lane[heads[i]++], 3);
        if (held[i] && now >= held[i].note.end) {
          result(held[i].note, held[i].grade);
          held[i] = null;
        }
      });
      draw(now);
      if (now >= last + windowMs + 20) finish();
      else if (endedAt && performance.now() - endedAt > 400) playbackError('Аудио закончилось раньше нот. Проверьте карту .osz.');
      else frame = requestAnimationFrame(step);
    }

    async function finish() {
      active = false;
      audio.pause();
      notes.forEach(n => { if (n.result === null) result(n, 3); });
      feedbackUntil = 0;
      feedback.style.opacity = 0;
      const accuracy = hits.reduce((sum, n, i) => sum + n * weights[i], 0) / notes.length;
      prompt.hidden = false;
      $('.lp-panel', prompt).innerHTML = `
        <div class="lp-subtitle">${esc(song.title)}</div><h3>${(accuracy * 100).toFixed(2)}% <small>точности</small></h3>
        <div class="lp-result-stats"><div><strong>${Math.round(accuracy * 1e6).toLocaleString('ru-RU')}</strong><span>Очки</span></div><div><strong>${bestCombo}×</strong><span>Лучшее комбо</span></div><div><strong>${hits[3]}</strong><span>Промахи</span></div></div>
        <p id="lp-result" role="status"></p>
        <div class="row lp-result-buttons"><button class="btn gold" id="lp-library">К библиотеке</button><button class="btn" id="lp-retry" hidden>Повторить отправку</button></div>`;
      const summary = $('#lp-result', prompt);
      const back = $('#lp-library', prompt);
      const retry = $('#lp-retry', prompt);
      back.onclick = () => {
        close();
        K.openLute(resultData?.crowns != null ? null : euid, { song: song.id, diff: diff.id });
      };
      let resultData;
      const submit = async () => {
        saving = true;
        back.disabled = exit.disabled = true;
        retry.hidden = true;
        summary.textContent = 'Сохраняем результат…';
        resultData = await K.try(() => K.api('/api/lute/score', { attempt, hits, combo: bestCombo }, { quiet: true }));
        saving = false;
        back.disabled = exit.disabled = false;
        if (!resultData) {
          summary.textContent = 'Результат не сохранился.';
          retry.hidden = false;
          retry.focus();
          return;
        }
        const { coins, best, crowns } = resultData;
        summary.textContent = [euid ? crowns == null ? 'Первая попытка сохранена.' : `Танцы под балладу: ${signed(crowns)} крон` : `Монеты: +${coins}`, best ? 'Личный рекорд.' : ''].filter(Boolean).join(' ');
        back.focus();
      };
      retry.onclick = submit;
      await submit();
    }

    ready.onclick = async () => {
      ready.disabled = true;
      status.textContent = 'Готовим песню…';
      const round = await K.try(() => K.api('/api/lute/begin', { song: song.id, diff: diff.id, euid }));
      if (!ready.isConnected) return;
      if (!round) {
        ready.disabled = false;
        status.textContent = 'Не удалось начать попытку.';
        return;
      }
      attempt = round.attempt;
      active = true;
      prompt.hidden = true;
      exit.focus();
      const delay = Math.min(5000, Math.max(1500, Number(map.offset) || 0));
      launch = performance.now() + delay;
      frame = requestAnimationFrame(step);
      setTimeout(async () => {
        if (controller.signal.aborted || !active) return;
        try {
          await audio.play();
          if (!controller.signal.aborted && active) startTime = performance.now();
        } catch {
          playbackError('Браузер не смог запустить аудио. Откройте карту ещё раз.');
        }
      }, delay);
    };
    draw(-1500);
    ready.focus();
  }

  K.acts.lute = () => K.openLute();
})();
