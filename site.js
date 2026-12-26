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

  const themeButton = $('.appearance');
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const art = $('.scenery source');
  const scene = $('.scenery img');
  function linkedTheme() {
    const value = new URLSearchParams(location.search).get('theme');
    return value === 'dark' || value === 'light' ? value : null;
  }
  const currentMode = () => root.dataset.theme === 'dark' ? 'dark' : 'light';

  function updateThemeLabel() {
    const label = currentMode() === 'dark'
      ? text('切换至浅色外观', 'Switch to light mode')
      : text('切换至深色外观', 'Switch to dark mode');
    themeButton.setAttribute('aria-label', label);
    themeButton.title = label;
  }
  function setAppearance(mode) {
    root.dataset.theme = mode;
    const media = mode === 'dark' ? 'all' : 'not all';
    if (art.media !== media) art.media = media;
    $('meta[name="theme-color"]').content = mode === 'dark' ? '#0b1014' : '#ffffff';
    updateThemeLabel();
  }
  function initAppearance() {
    themeButton.hidden = false;
    setAppearance(currentMode());
    const systemSetting = () => systemTheme.matches ? 'dark' : 'light';
    const update = () => {
      let saved;
      try { saved = localStorage.getItem('kaiwei-theme'); } catch {}
      setAppearance(linkedTheme() || (saved === 'dark' || saved === 'light' ? saved : systemSetting()));
    };
    systemTheme.addEventListener('change', update);
    window.addEventListener('pageshow', e => { if (e.persisted) update(); });
    window.addEventListener('storage', e => { if (e.key === 'kaiwei-theme') update(); });
    themeButton.addEventListener('click', () => {
      const mode = currentMode() === 'dark' ? 'light' : 'dark';
      if (linkedTheme() && location.protocol !== 'file:') {
        const url = new URL(location.href);
        url.searchParams.delete('theme');
        history.replaceState(null, '', url);
        setLanguageLinks();
      }
      try {
        if (mode === systemSetting()) localStorage.removeItem('kaiwei-theme');
        else localStorage.setItem('kaiwei-theme', mode);
      } catch {}
      if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setAppearance(mode);
        return;
      }
      document.startViewTransition(async () => {
        setAppearance(mode);
        // Avoid holding up navigation when the image needs time to download.
        await Promise.race([scene.decode().catch(() => {}), new Promise(resolve => setTimeout(resolve, 240))]);
      });
    });
  }

  function setLanguageLinks() {
    const target = new URL(location.href);
    target.searchParams.set('lang', text('en', 'zh'));
    language.href = target.href;
    language.hreflang = text('en', 'zh');
    for (const link of all('[data-local]')) {
      const path = link.getAttribute('href').split('?')[0];
      const query = new URLSearchParams({lang: text('zh', 'en')});
      if (linkedTheme()) query.set('theme', linkedTheme());
      link.setAttribute('href', path + '?' + query);
    }
  }

  function localize() {
    document.title = isLife
      ? text('研究之外 · 陈凯伟', 'Life · Kaiwei Chen')
      : text('陈凯伟 · 浙江大学', 'Kaiwei Chen · Zhejiang University');
    for (const [el, zh, en] of labels) el.setAttribute('aria-label', text(zh, en));
    setLanguageLinks();
    updateThemeLabel();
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
    const entries = all('main > section, .paper, .chapter, .entries article, .awards > div, .recognition');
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
      align();
    }
    function change(topic) {
      select(topic);
      history.replaceState(null, '', '#' + topic);
      setLanguageLinks();
    }
    for (const control of [...links, ...points]) {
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
      if (notes.some(p => p.id === location.hash.slice(1))) select(location.hash.slice(1));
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
    const modal = $('dialog');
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
