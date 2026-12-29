// Solar times for West Lake, Hangzhou. No location permission, server clock or network API needed.
window.WestLake = (() => {
  'use strict';
  const offset = 480; // China Standard Time, UTC+08:00, in minutes
  const rad = Math.PI / 180;
  const latitude = 30.245 * rad;
  const longitude = 120.146;
  const dayMs = 86400000;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const modes = ['auto', 'dawn', 'light', 'dusk', 'dark', 'system'];
  const key = 'kaiwei-theme';
  let cachedDay, times, fallbackMode;

  // NOAA solar equations. Re-evaluate declination and equation of time at each event.
  function solarPosition(ms) {
    const t = (ms / dayMs + 2440587.5 - 2451545) / 36525;
    const l = (280.46646 + t * (36000.76983 + .0003032 * t)) % 360 * rad;
    const m = (357.52911 + t * (35999.05029 - .0001537 * t)) * rad;
    const e = .016708634 - t * (.000042037 + .0000001267 * t);
    const c = (1.914602 - t * (.004817 + t * .000014)) * Math.sin(m)
      + (.019993 - t * .000101) * Math.sin(2 * m) + .000289 * Math.sin(3 * m);
    const node = (125.04 - 1934.136 * t) * rad;
    const lambda = l + (c - .00569 - .00478 * Math.sin(node)) * rad;
    const eps = (23 + (26 + (21.448 - t * (46.815 + t * (.00059 - .001813 * t))) / 60) / 60
      + .00256 * Math.cos(node)) * rad;
    const y = Math.tan(eps / 2) ** 2;
    const eq = y * Math.sin(2 * l) - 2 * e * Math.sin(m) + 4 * e * y * Math.sin(m) * Math.cos(2 * l)
      - .5 * y * y * Math.sin(4 * l) - 1.25 * e * e * Math.sin(2 * m);
    return { declination: Math.asin(Math.sin(eps) * Math.sin(lambda)), correction: 4 * eq / rad };
  }

  function schedule(day) {
    const midnight = day * dayMs - offset * 60000;
    function crossing(elevation, direction) {
      let min = 720 + direction * 360;
      for (let i = 0; i < 3; i++) {
        const {declination: dec, correction} = solarPosition(midnight + min * 60000);
        const cosine = (Math.sin(elevation * rad) - Math.sin(latitude) * Math.sin(dec))
          / (Math.cos(latitude) * Math.cos(dec));
        min = 720 + offset - 4 * longitude - correction + direction * 4 * Math.acos(cosine) / rad;
      }
      return Math.round(min);
    }
    // Civil twilight and low-angle sunlight frame the two golden-hour illustrations.
    return {
      dawn: crossing(-6, -1), sunrise: crossing(-.833, -1), day: crossing(7, -1),
      dusk: crossing(7, 1), sunset: crossing(-.833, 1), night: crossing(-6, 1)
    };
  }

  function read(now = Date.now()) {
    const local = now + offset * 60000;
    const day = Math.floor(local / dayMs);
    const minute = Math.floor((local - day * dayMs) / 60000);
    if (day !== cachedDay) {
      times = schedule(day);
      cachedDay = day;
    }
    const phase = minute < times.dawn || minute >= times.night ? 'dark'
      : minute < times.day ? 'dawn' : minute < times.dusk ? 'light' : 'dusk';
    return {minute, phase, ...times};
  }
  function clock(min) {
    const two = n => String(n).padStart(2, '0');
    return two(Math.floor(min / 60)) + ':' + two(min % 60);
  }
  function linked() {
    const name = new URLSearchParams(location.search).get('theme');
    return modes.includes(name) ? name : null;
  }
  function mode() {
    let stored;
    try { stored = localStorage.getItem(key); } catch { stored = fallbackMode; }
    return linked() || (modes.includes(stored) ? stored : 'auto');
  }
  const seasons = ['spring', 'summer', 'autumn', 'winter'];
  const skies = ['clear', 'cloudy', 'rain', 'fog', 'snow'];
  function selection(name, options) {
    const value = new URLSearchParams(location.search).get(name);
    return options.includes(value) ? value : 'auto';
  }
  function artwork(state) {
    return [860, 1220, 1774].map(w =>
      'assets/seasons/' + state.season + '-' + state.scene + '-' + w + '.webp ' + w + 'w'
    ).join(', ');
  }
  function state(now = Date.now(), setting = mode()) {
    const today = read(now);
    let scene = setting === 'auto' ? today.phase : setting;
    if (setting === 'system') scene = system.matches ? 'dark' : 'light';
    const month = new Date(now + offset * 60000).getUTCMonth() + 1;
    const seasonMode = selection('season', seasons);
    const season = seasonMode === 'auto' ? seasons[Math.floor(((month + 9) % 12) / 3)] : seasonMode;
    const weather = selection('weather', skies);
    return {...today, mode: setting, scene, season, seasonMode, weather,
      theme: ['dark', 'dusk'].includes(scene) ? 'dark' : 'light'};
  }
  function save(setting) {
    if (!modes.includes(setting)) return;
    fallbackMode = setting;
    try {
      if (setting === 'auto') localStorage.removeItem(key);
      else localStorage.setItem(key, setting);
    } catch {}
    const u = new URL(location.href);
    if (u.searchParams.has('theme') && location.protocol !== 'file:') {
      u.searchParams.delete('theme');
      history.replaceState(null, '', u);
    }
  }
  const root = document.documentElement;
  const lang = new URLSearchParams(location.search).get('lang');
  let previous;
  try { previous = localStorage.getItem('language'); } catch {}
  if (lang === 'en' || (lang !== 'zh' && previous === 'en')) root.lang = 'en';
  const initial = state();
  root.dataset.theme = initial.theme;
  root.dataset.scene = initial.scene;
  root.dataset.season = initial.season;
  return {read, state, clock, linked, save, system, key, artwork, seasons, skies};
})();
