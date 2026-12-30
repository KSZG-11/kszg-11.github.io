// Deferred, self-contained activities. The illustrated landing page loads no game assets.
(() => {
  'use strict';
  const entries = new Map(),
    factories = new Map(),
    scripts = new Map();
  const stage = document.getElementById('activity-stage');
  const root = document.documentElement;
  const titles = {
    camera: ['虚拟相机', 'Virtual camera'],
    soccer: ['机器人足球战术板', 'Robot soccer board'],
    pong: ['乒乓球对战', 'Table tennis'],
  };
  const t = (zh, en) => (root.lang === 'en' ? en : zh);
  const icons = {
    expand: '<path d="M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    reset: '<path d="M3 5v6h6M3.5 10a9 9 0 1 1 .9 7.5"/>',
    play: '<path fill="currentColor" d="M6 4v16l14-8Z"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
    minus: '<path d="M5 12h14"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    grid: '<path d="M9 3v18m6-18v18M3 9h18M3 15h18"/>',
    save: '<path d="M12 2v13m-5-5 5 5 5-5M4 15v5h16v-5"/>',
    target: '<circle cx="12" cy="12" r="7.5"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/>',
    left: '<path d="M19 12H4m6-6-6 6 6 6"/>',
    right: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  };
  function icon(id) {
    return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + icons[id] + '</svg>';
  }
  function label(button, str) {
    button.title = str;
    button.setAttribute('aria-label', str);
  }
  function load(file) {
    if (!scripts.has(file))
      scripts.set(
        file,
        new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = file + '.js?v=' + (file === 'activities/soccer' ? 3 : 1);
          script.onload = resolve;
          script.onerror = () => {
            scripts.delete(file);
            script.remove();
            reject(new Error('Cannot load ' + file));
          };
          document.head.append(script);
        })
      );
    return scripts.get(file);
  }
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  // On some touch screens a fast drag consumes the next synthesized click.
  // Handle a deliberate release in the control as well as keyboard activation.
  function tap(button, handler) {
    let touchEnd = -Infinity;
    button.addEventListener('pointerup', (event) => {
      if (event.pointerType !== 'touch' || button.disabled) return;
      const r = button.getBoundingClientRect();
      if (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      )
        return;
      touchEnd = performance.now();
      handler();
    });
    button.addEventListener('click', (event) => {
      if (event.detail && performance.now() - touchEnd < 500) return;
      handler();
    });
  }
  const helpers = { t, icon, label, clamp, tap };
  window.LifeStudio = { register: (id, factory) => factories.set(id, factory) };
  let active = '',
    expanded,
    requestId = 0;

  function create(id) {
    const host = document.getElementById(id + '-mount');
    const container = document.createElement('div');
    container.className = 'activity-box studio-' + id;
    container.setAttribute('aria-live', 'off');
    container.innerHTML =
      '<div class="studio-top"><h3></h3><div class="toolbar"></div><button type="button" class="tool-ico enlarge-studio" aria-haspopup="dialog"></button></div><div class="workspace"></div>';
    host.replaceChildren(container);
    const zoom = container.querySelector('.enlarge-studio');
    const instance = factories.get(id)(container, helpers);
    function translate() {
      const full = container.parentNode === stage;
      container.querySelector('.studio-top h3').textContent = t(...titles[id]);
      zoom.innerHTML = icon(full ? 'close' : 'expand');
      label(zoom, full ? t('退出大屏', 'Exit focused view') : t('放大', 'Enlarge'));
      instance.translate();
    }
    const entry = { instance, container, host, zoom, translate };
    entries.set(id, entry);
    zoom.hidden = !stage.showModal;
    zoom.addEventListener('click', () => {
      if (stage.open) {
        stage.close();
        return;
      }
      expanded = entry;
      stage.append(container);
      stage.showModal();
      translate();
      zoom.focus({ preventScroll: true });
      instance.resize?.();
    });
    translate();
    return entry;
  }

  function deactivate() {
    if (stage.open) stage.close();
    entries.get(active)?.instance.active(false);
    active = '';
    requestId++;
  }
  async function show(id, instant = false) {
    if (!Object.hasOwn(titles, id)) return;
    if (active !== id) deactivate();
    const current = ++requestId;
    active = id;
    const slot = document.getElementById(id + '-mount');
    if (!entries.has(id)) {
      slot.textContent = t('正在准备…', 'Loading…');
      try {
        if (id === 'camera') await load('lake-drawing');
        await load('activities/' + id);
        if (current !== requestId) return;
        create(id);
      } catch (error) {
        if (current === requestId) {
          const retry = document.createElement('button');
          retry.className = 'studio-action';
          retry.textContent = t('重新加载', 'Try again');
          retry.onclick = () => show(id);
          slot.replaceChildren(retry);
        }
        return;
      }
    }
    if (current !== requestId) return;
    const entry = entries.get(id);
    entry.instance.active(true);
    if (id === 'camera') document.querySelector('.open-camera').hidden = true;
    function reveal() {
      if (current !== requestId) return;
      entry.instance.resize?.();
      const r = entry.container.getBoundingClientRect();
      if (r.bottom > innerHeight - 10 || r.top < 65)
        entry.container.scrollIntoView({
          block: r.height < innerHeight - 90 ? 'center' : 'start',
          behavior: instant ? 'instant' : 'auto',
        });
    }
    if (instant) reveal();
    else requestAnimationFrame(reveal);
  }
  stage.addEventListener('close', () => {
    if (!expanded) return;
    const e = expanded;
    expanded = null;
    e.host.append(e.container);
    e.translate();
    e.instance.resize?.();
    if (e === entries.get(active)) e.zoom.focus({ preventScroll: true });
  });
  stage.addEventListener('click', (event) => {
    if (event.target !== stage) return;
    const r = stage.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      stage.close();
  });
  document.addEventListener('languagechange', () => {
    for (const entry of entries.values()) entry.translate();
  });
  document.addEventListener('interestchange', (e) => {
    if (active !== e.detail) deactivate();
  });
  document.addEventListener('explore', (e) => show(e.detail));
  document.addEventListener('studio-interrupt', () => entries.get(active)?.instance.pause?.());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) entries.get(active)?.instance.pause?.();
  });
  window.addEventListener('blur', () => entries.get(active)?.instance.pause?.());
  window.addEventListener('pagehide', () => entries.get(active)?.instance.active(false));
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) entries.get(active)?.instance.active(true);
  });
  show(location.hash.slice(1), location.hash === '#soccer');
})();
