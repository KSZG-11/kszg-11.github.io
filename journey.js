(() => {
  'use strict';
  const journey = document.getElementById('timeline');
  const rail = journey.querySelector('.journey-rail');
  const tabs = Array.from(rail.querySelectorAll('[role="tab"]'));
  const panels = tabs.map(t => document.getElementById(t.getAttribute('aria-controls')));
  const previous = journey.querySelector('.previous');
  const forward = journey.querySelector('.forward');
  const count = journey.querySelector('.journey-count');
  const controls = journey.querySelector('.journey-controls');
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const two = n => String(n).padStart(2, '0');
  let current = 0;

  function centerTab(smooth = true) {
    // Fit entire years on the rail, even on narrow screens and at larger text sizes.
    const px = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const minWidth = innerWidth <= 760 ? 6.2 : 7.25;
    const shown = Math.max(1, Math.min(tabs.length, Math.floor(rail.clientWidth / (minWidth * px))));
    rail.style.setProperty('--stops', shown);
    const start = Math.max(0, Math.min(tabs.length - shown, current - Math.floor(shown / 2)));
    const left = start * rail.clientWidth / shown;
    rail.scrollTo({left, behavior: smooth && !quiet.matches ? 'smooth' : 'instant'});
  }

  function select(index, focus = false, smooth = true) {
    current = Math.max(0, Math.min(index, tabs.length - 1));
    tabs.forEach((t, i) => {
      const active = current === i;
      t.tabIndex = active ? 0 : -1;
      t.setAttribute('aria-selected', String(active));
      t.classList.toggle('visited', i < current);
      panels[i].hidden = !active;
    });
    count.textContent = two(current + 1) + ' / ' + two(tabs.length);
    previous.disabled = current === 0;
    forward.disabled = current === tabs.length - 1;
    if (focus) tabs[current].focus({preventScroll: true});
    centerTab(smooth);
  }

  tabs.forEach((tab, index) => {
    const panel = panels[index];
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.tabIndex = 0;
    tab.addEventListener('click', () => select(index));
  });
  previous.addEventListener('click', () => select(current - 1));
  forward.addEventListener('click', () => select(current + 1));
  journey.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const to = {ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: tabs.length - 1}[event.key];
    if (to === undefined) return;
    event.preventDefault();
    select(to, true);
  });

  const pages = journey.querySelector('.journey-pages');
  let touch;
  pages.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' || event.target.closest('a')) return;
    touch = event.isPrimary ? {id: event.pointerId, x: event.clientX, y: event.clientY} : null;
  });
  pages.addEventListener('pointercancel', () => { touch = null; });
  pages.addEventListener('pointerup', event => {
    if (!touch || event.pointerId !== touch.id) return;
    const dx = event.clientX - touch.x;
    const dy = event.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > Math.max(42, 1.6 * Math.abs(dy))) select(current + (dx < 0 ? 1 : -1));
  });

  function locate() {
    const i = panels.findIndex(p => '#' + p.id === location.hash);
    if (i >= 0) {
      select(i, false, false);
      journey.scrollIntoView({behavior:'instant'});
    }
  }
  window.addEventListener('resize', () => centerTab(false));
  document.addEventListener('languagechange', () => centerTab(false));
  window.addEventListener('hashchange', locate);
  controls.hidden = rail.hidden = false;
  select(0, false, false);
  locate();
  document.fonts.ready.then(() => centerTab(false));
})();
