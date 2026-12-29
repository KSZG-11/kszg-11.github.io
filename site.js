(() => {
  'use strict';
  const root = document.documentElement;
  const $ = selector => document.querySelector(selector);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const text = (zh, en) => root.lang === 'en' ? en : zh;
  const language = $('.language');
  const chapters = $('.chapters');
  const isLife = document.body.classList.contains('life');
  const labels = all('[data-label]').map(el => [el, el.getAttribute('aria-label'), el.dataset.label]);

  const lake = window.WestLake;
  const themeButton = $('.appearance');
  const scene = $('.scenery img');
  const clockButton = $('.lake-clock');
  const lakePanel = $('#lake-panel');
  const names = { dawn: ['晨曦','Dawn'], light: ['白昼','Day'], dusk: ['黄昏','Dusk'], dark: ['夜色','Night'] };
  const linkedTheme = lake.linked;
  let clockTimer;

  function updateThemeLabel() {
    const label = root.dataset.theme === 'dark'
      ? text('切换至浅色外观', 'Switch to light mode')
      : text('切换至深色外观', 'Switch to dark mode');
    themeButton.setAttribute('aria-label', label);
    themeButton.title = label;
    if (!clockButton) return;
    const state = lake.state();
    const current = lake.clock(state.minute);
    const realTime = state.mode === 'auto' && state.seasonMode === 'auto' && state.weather === 'auto';
    const seasons = {spring: ['春','Spring'], summer: ['夏','Summer'], autumn: ['秋','Autumn'], winter: ['冬','Winter']};
    const title = text(seasons[state.season][0] + ' · ' + names[state.scene][0], seasons[state.season][1] + ' · ' + names[state.scene][1]);
    $('.scene-time').textContent = realTime ? current : text('预览','Preview');
    $('.scene-name').textContent = title;
    clockButton.title = text('选择季节、时段与天气','Choose a season, time and weather');
    clockButton.setAttribute('aria-label', text(
      '杭州西湖 ' + current + '，' + (realTime ? '实时' : '预览') + title + '。切换时段',
      'West Lake, Hangzhou, ' + current + '. ' + title + (realTime ? ', live.' : ' preview.') + ' Change scene'
    ));
    $('#hz-time').textContent = current;
    $('#sunrise').textContent = lake.clock(state.sunrise);
    $('#sunset').textContent = lake.clock(state.sunset);
    for (const button of all('[data-phase]')) {
      const phase = button.dataset.phase;
      button.setAttribute('aria-pressed', String(phase === 'auto' ? realTime : state.scene === phase));
      const preview = button.querySelector('img');
      if (preview && lakePanel.open) {
        const path = 'assets/seasons/' + state.season + '-' + phase + '-344.webp';
        if (preview.getAttribute('src') !== path) preview.src = path;
      }
    }
  }

  function applyAppearance(animate = false) {
    const state = lake.state();
    const source = isLife ? scene.dataset[state.theme] : lake.artwork(state);
    function paint() {
      root.dataset.theme = state.theme;
      root.dataset.scene = state.scene;
      root.dataset.season = state.season;
      if (scene.srcset !== source) scene.srcset = source;
      document.dispatchEvent(new CustomEvent('lakechange', {detail:state}));
      $('meta[name="theme-color"]').content = state.theme === 'dark' ? '#0b1014' : '#ffffff';
      updateThemeLabel();
    }
    if (animate && (root.dataset.scene !== state.scene || root.dataset.season !== state.season) && document.startViewTransition &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(async () => {
        paint();
        await Promise.race([scene.decode().catch(() => {}), new Promise(resolve => setTimeout(resolve, 280))]);
      });
    } else paint();
  }

  function refreshClock() {
    clearTimeout(clockTimer);
    if (document.hidden) return;
    applyAppearance(true);
    clockTimer = setTimeout(refreshClock, 60050 - Date.now() % 60000);
  }

  function setView(mode) {
    lake.save(mode);
    setLanguageLinks();
    applyAppearance(true);
  }

  function initAppearance() {
    themeButton.hidden = false;
    applyAppearance();
    refreshClock();
    document.addEventListener('visibilitychange', refreshClock);
    document.addEventListener('viewchange', () => { setLanguageLinks(); applyAppearance(true); });
    window.addEventListener('pageshow', refreshClock);
    window.addEventListener('pagehide', () => clearTimeout(clockTimer));
    window.addEventListener('storage', e => { if (e.key === lake.key || !e.key) refreshClock(); });
    lake.system.addEventListener('change', () => { if (lake.state().mode === 'system') refreshClock(); });
    themeButton.addEventListener('click', () => {
      const target = root.dataset.theme === 'dark' ? 'light' : 'dark';
      setView(target === lake.state(Date.now(), 'auto').theme ? 'auto' : target);
    });
    if (!lakePanel?.showModal) return;
    clockButton.hidden = false;
    clockButton.addEventListener('click', () => {
      lakePanel.showModal();
      updateThemeLabel();
    });
    $('.lake-close').addEventListener('click', () => lakePanel.close());
    lakePanel.addEventListener('click', event => {
      if (event.target !== lakePanel) return;
      const r = lakePanel.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) lakePanel.close();
    });
    for (const option of all('[data-phase]')) {
      option.addEventListener('click', () => {
        lakePanel.close();
        const chosen = option.dataset.phase;
        if (chosen === 'auto') {
          const url = new URL(location.href);
          for (const key of ['theme', 'season', 'weather']) url.searchParams.delete(key);
          if (location.protocol === 'file:' && location.search !== url.search) {
            lake.save('auto');
            location.assign(url);
            return;
          }
          history.replaceState(null, '', url);
          setView('auto');
          return;
        }
        // A preview is shareable and never changes the saved preference.
        const url = new URL(location.href);
        url.searchParams.set('theme', chosen);
        if (location.protocol === 'file:') { location.assign(url); return; }
        history.replaceState(null, '', url);
        setLanguageLinks();
        applyAppearance(true);
      });
    }
  }

  function setLanguageLinks() {
    const target = new URL(location.href);
    target.searchParams.set('lang', text('en', 'zh'));
    language.href = target.href;
    language.hreflang = text('en', 'zh');
    for (const link of all('[data-local]')) {
      const dest = new URL(link.href);
      const query = new URLSearchParams({lang: text('zh', 'en')});
      if (linkedTheme()) query.set('theme', linkedTheme());
      const current = lake.state();
      if (current.seasonMode !== 'auto') query.set('season', current.seasonMode);
      if (current.weather !== 'auto') query.set('weather', current.weather);
      dest.search = query;
      link.href = dest.href;
    }
  }

  function localize() {
    document.title = isLife
      ? text('研究之外 · 陈凯伟', 'Life · Kaiwei Chen')
      : text('陈凯伟 · 浙江大学', 'Kaiwei Chen · Zhejiang University');
    for (const [el, zh, en] of labels) el.setAttribute('aria-label', text(zh, en));
    setLanguageLinks();
    updateThemeLabel();
    document.dispatchEvent(new Event('languagechange'));
    try { localStorage.setItem('language', text('zh', 'en')); } catch {}
  }

  function plainClick(e) {
    return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
  }

  localize();
  language.addEventListener('click', event => {
    if (!plainClick(event) || location.protocol === 'file:') return;
    event.preventDefault();
    const destination = new URL(location.href);
    destination.searchParams.set('lang', text('en', 'zh'));
    history.replaceState(null, '', destination);
    // Keep the paragraph being read in view as the translated text reflows.
    const entries = all('main > section, .paper, .journey, .milestone:not([hidden]), .chapter, .entries article, .awards > div, .recognition');
    const bar = $('.masthead').offsetHeight;
    const anchor = entries.filter(el => el.getBoundingClientRect().top <= bar + 30).pop();
    const before = anchor?.getBoundingClientRect().top;
    root.lang = text('en', 'zh-CN');
    localize();
    if (anchor && scrollY > 0) window.scrollBy({top: anchor.getBoundingClientRect().top - before, behavior: 'instant'});
  });
  window.addEventListener('hashchange', setLanguageLinks);

  function initChapters() {
    const trigger = chapters.querySelector('summary');
    const links = all('.chapter-links a');
    chapters.addEventListener('toggle', () => {
      if (!chapters.open) return;
      const atEnd = scrollY + innerHeight >= root.scrollHeight - 2;
      const current = atEnd ? links[links.length - 1] : links.filter(a =>
        document.querySelector(a.hash).getBoundingClientRect().top < innerHeight * .35
      ).pop();
      for (const a of links) {
        if (a === current) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      }
    });
    document.addEventListener('click', e => {
      if (chapters.open && !trigger.contains(e.target)) chapters.open = false;
    });
    document.addEventListener('focusin', e => {
      if (!chapters.contains(e.target)) chapters.open = false;
    });
    document.addEventListener('keydown', e => {
      if (!chapters.open) return;
      if (e.key === 'Escape') {
        chapters.open = false;
        trigger.focus();
      }
      if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        const direction = e.key === 'ArrowDown' ? 1 : -1;
        const position = links.indexOf(document.activeElement);
        const next = position < 0 && direction === -1 ? links.length - 1 : (position + direction + links.length) % links.length;
        links[next].focus();
      }
    });
  }

  function initInterests() {
    const group = $('.choices');
    const links = all('.choices a');
    const points = all('.point');
    const notes = all('.notes section');
    const picker = document.createElement('span');
    picker.className = 'picker';
    group.prepend(picker);
    let selected;
    let activeTopic;
    function align() {
      picker.style.width = selected.offsetWidth + 'px';
      picker.style.transform = 'translateX(' + selected.offsetLeft + 'px)';
    }
    function select(topic) {
      selected = links.find(a => a.dataset.pick === topic) || $('#label-camera');
      const current = selected.dataset.pick;
      for (const a of links) {
        if (a === selected) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      }
      for (const point of points) {
        point.hidden = false;
        point.setAttribute('aria-pressed', String(point.dataset.pick === current));
      }
      for (const el of notes) el.hidden = el.id !== current;
      if (activeTopic !== current) {
        activeTopic = current;
        document.dispatchEvent(new CustomEvent('interestchange', {detail: current}));
      }
      align();
    }
    function change(topic) {
      select(topic);
      history.replaceState(null, '', '#' + topic);
      setLanguageLinks();
      document.dispatchEvent(new CustomEvent('explore', {detail:topic}));
      if (topic === 'piano' || topic === 'guitar') requestAnimationFrame(() => {
        const instrument = $('#instrument');
        if (instrument && !instrument.hidden && instrument.getBoundingClientRect().bottom > innerHeight - 20) {
          instrument.scrollIntoView({block: 'center'});
        }
      });
    }
    document.addEventListener('choose-interest', e => {
      if (links.some(a => a.dataset.pick === e.detail)) change(e.detail);
    });
    for (const control of [...links, ...points, ...all('.play-link, .open-camera')]) {
      control.addEventListener('click', e => {
        if (!plainClick(e)) return;
        e.preventDefault();
        control.focus({preventScroll: true});
        change(control.dataset.pick);
      });
    }
    function step(e) {
      const controls = group.contains(e.target) ? links : points;
      const i = controls.indexOf(e.target);
      if (i < 0) return;
      const next = {ArrowRight: (i + 1) % links.length, ArrowLeft: (i + links.length - 1) % links.length, Home: 0, End: links.length - 1}[e.key];
      if (next === undefined) return;
      e.preventDefault();
      controls[next].focus({preventScroll: true});
      change(controls[next].dataset.pick);
    }
    group.addEventListener('keydown', step);
    $('.still-life').addEventListener('keydown', step);
    select(location.hash.slice(1));
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(align);
      [group, ...links].forEach(el => observer.observe(el));
    } else {
      window.addEventListener('resize', align);
      language.addEventListener('click', align);
    }
    window.addEventListener('hashchange', () => {
      const next = location.hash.slice(1);
      if (notes.some(p => p.id === next)) {
        select(next);
        document.dispatchEvent(new CustomEvent('explore', {detail:next}));
      }
    });
  }

  // A selection fallback also works when clipboard access is restricted.
  async function copyText(el, message) {
    try {
      await navigator.clipboard.writeText(el.textContent.trim());
      message.textContent = text('已复制', 'Copied');
      return true;
    } catch {
      const range = document.createRange();
      range.selectNodeContents(el);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      message.textContent = text('已选中，请手动复制', 'Selected for manual copying');
      return false;
    }
  }

  function initContact() {
    const button = $('.copy-mail');
    const hint = $('.hint');
    button.hidden = false;
    let timer;
    button.addEventListener('click', async () => {
      clearTimeout(timer);
      const copied = await copyText($('.mail a'), hint);
      button.classList.toggle('copied', copied);
      timer = setTimeout(() => {
        button.classList.remove('copied');
        hint.textContent = '';
      }, 2100);
    });
  }

  function initPapers() {
    const modal = $('#paper-panel');
    if (!modal?.showModal) return;
    const viewer = $('.viewer');
    const viewport = $('.viewport');
    const image = viewport.querySelector('img');
    const citation = $('.citation');
    const code = $('.citation pre');
    const status = $('.cite-actions [role="status"]');
    const smaller = $('[data-zoom="out"]');
    const bigger = $('[data-zoom="in"]');
    const fit = $('[data-zoom="fit"]');
    let width, height, zoom = 1, limit = 4;
    let drag;

    function open(title, figure) {
      modal.classList.toggle('is-figure', figure);
      viewer.hidden = !figure;
      citation.hidden = figure;
      $('#popup-title').textContent = title;
      status.textContent = '';
      modal.showModal();
    }

    // Keep the same point of the diagram under the cursor or at the viewport center.
    function resize(value, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
      if (!modal.open || viewer.hidden) return;
      const old = image.getBoundingClientRect();
      const box = viewport.getBoundingClientRect();
      const rx = (x + box.left - old.left) / old.width;
      const ry = (y + box.top - old.top) / old.height;
      const available = Math.min(viewport.offsetWidth, viewport.offsetHeight * width / height);
      limit = Math.max(3, Math.min(10, width * 1.5 / available));
      zoom = Math.max(1, Math.min(limit, value));
      image.style.width = Math.floor(available * zoom) + 'px';
      viewport.classList.toggle('zoomed', zoom > 1);
      viewport.scrollLeft = value <= 1 ? 0 : image.clientWidth * rx - x;
      viewport.scrollTop = value <= 1 ? 0 : image.clientHeight * ry - y;
      smaller.disabled = zoom <= 1;
      bigger.disabled = zoom >= limit;
      fit.textContent = Math.round(zoom * 100) + '%';
      fit.title = text('适应窗口', 'Fit to window');
    }

    for (const a of all('[data-figure]')) {
      a.addEventListener('click', e => {
        if (!plainClick(e)) return;
        e.preventDefault();
        $('.original').href = a.href;
        width = Number(a.dataset.width);
        height = Number(a.dataset.height);
        image.width = width;
        image.height = height;
        image.alt = a.querySelector('img').alt;
        image.src = a.href;
        open(a.dataset.figure + text(' · 图 1', ' · Figure 1'), true);
        resize(1);
      });
    }
    for (const button of all('[data-cite]')) {
      button.hidden = false;
      button.addEventListener('click', () => {
        const id = button.dataset.cite;
        code.textContent = document.getElementById('ref-' + id).content.textContent;
        open(id + ' · BibTeX', false);
      });
    }
    $('.copy').addEventListener('click', () => copyText(code, status));
    $('.close').addEventListener('click', () => modal.close());
    modal.addEventListener('click', e => {
      if (e.target !== modal) return;
      const r = modal.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
    });
    modal.addEventListener('keydown', e => {
      if (viewer.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '-' || e.key === '+') {
        e.preventDefault();
        resize(e.key === '-' ? zoom / 1.6 : zoom * 1.6);
      }
      if (e.key === '0') resize(1);
    });
    smaller.addEventListener('click', () => resize(zoom / 1.6));
    bigger.addEventListener('click', () => resize(zoom * 1.6));
    fit.addEventListener('click', () => resize(1));
    window.addEventListener('resize', () => resize(1));
    // Touch uses native scrolling. Mouse users can also drag the enlarged figure.
    viewport.addEventListener('pointerdown', e => {
      drag = null;
      if (e.pointerType !== 'mouse' || zoom === 1 || e.button !== 0) return;
      drag = {x: e.clientX, y: e.clientY, left: viewport.scrollLeft, top: viewport.scrollTop, moved: false};
      viewport.setPointerCapture(e.pointerId);
      viewport.classList.add('dragging');
    });
    viewport.addEventListener('pointermove', e => {
      if (!drag || !viewport.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      viewport.scrollLeft = drag.left - dx;
      viewport.scrollTop = drag.top - dy;
    });
    viewport.addEventListener('lostpointercapture', () => viewport.classList.remove('dragging'));
    viewport.addEventListener('click', e => {
      if (drag?.moved || (zoom === 1 && e.target !== image)) return;
      const r = viewport.getBoundingClientRect();
      resize(zoom > 1 ? 1 : 2.5, e.clientX - r.left, e.clientY - r.top);
    });
  }

  initAppearance();
  // Print all public distinctions, then restore the reader's disclosure choices.
  let closedDetails = [];
  window.addEventListener('beforeprint', () => {
    closedDetails = all('.recognition:not([open])');
    closedDetails.forEach(detail => { detail.open = true; });
  });
  window.addEventListener('afterprint', () => {
    closedDetails.forEach(detail => { detail.open = false; });
    closedDetails = [];
  });

  if (isLife) initInterests();
  else {
    initChapters();
    initContact();
    initPapers();
  }
  root.classList.add('js');
})();
