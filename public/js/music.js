/* Музыка остаётся в одном проигрывателе при переходах по сайту. */
(() => {
  const tracks = [
    '9mice, ЕГОР КРИД, тёмный принц, madk1d — Jealous',
    'Kai Angel, 9mice — LIPSTICK',
    '9mice — FACE',
    '9mice — XO4ET',
    'madk1d — танцор',
    'Никита Гагин — соси мне нежно',
    'koya — отправь меня'
  ];
  const audio = new Audio();
  audio.volume = .45;
  const toggle = document.querySelector('#music-toggle');
  const skip = document.querySelector('#music-skip');
  const label = document.querySelector('#music-track');
  let queue = [];
  let current = null;
  let failures = 0;
  let wanted = false;
  let suspended = false;

  function draw() {
    toggle.textContent = wanted ? 'Ⅱ' : '▶';
    toggle.setAttribute('aria-label', wanted ? 'Пауза музыки' : 'Включить музыку');
    toggle.title = toggle.getAttribute('aria-label');
  }

  function next() {
    if (!queue.length) {
      queue = tracks.map((_, i) => i);
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
      if (queue[0] === current) [queue[0], queue[1]] = [queue[1], queue[0]];
    }
    current = queue.shift();
    audio.src = '/music/' + (current + 1) + '.m4a';
    label.textContent = tracks[current];
    label.title = tracks[current];
    if (wanted && !suspended) play();
  }

  async function play() {
    try {
      await audio.play();
    } catch (error) {
      if (error.name === 'AbortError' || !wanted || suspended) return;
      if (error.name === 'NotAllowedError') {
        wanted = false;
        label.textContent = 'Нажмите, чтобы включить музыку';
        draw();
      }
      // Ошибки загрузки обрабатывает событие error, чтобы пропустить битый файл один раз.
    }
  }

  toggle.onclick = () => {
    wanted = !wanted;
    draw();
    if (!wanted) return audio.pause();
    failures = 0;
    if (current === null || audio.error) return next();
    label.textContent = tracks[current];
    play();
  };
  skip.onclick = () => {
    failures = 0;
    wanted = true;
    draw();
    next();
  };
  audio.onended = () => { if (wanted) next(); };
  audio.onplaying = () => { failures = 0; };
  audio.onerror = () => {
    if (!wanted) return;
    failures++;
    if (failures < tracks.length) next();
    else {
      wanted = false;
      label.textContent = 'Музыка недоступна';
      draw();
    }
  };

  K.music = {
    suspend() {
      suspended = true;
      audio.pause();
      return () => {
        suspended = false;
        if (wanted) play();
      };
    }
  };
})();
