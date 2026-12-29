(() => {
  'use strict';
  const lake = document.getElementById('lake');
  const canvas = document.querySelector('#water');
  const g = canvas.getContext('2d');
  const api = window.WestLake;
  const root = document.documentElement;
  const $ = (s) => document.querySelector(s);
  const text = (cn, en) => (root.lang === 'en' ? en : cn);
  const boatButton = $('.skiff'),
    birdsButton = $('.swallows'),
    waterButton = $('.skip-stone');
  const motionButton = $('#lake-motion');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const atmospheres = {
    clear: ['晴', 'Clear'],
    cloudy: ['多云', 'Cloudy'],
    rain: ['雨', 'Rain'],
    fog: ['雾', 'Mist'],
    snow: ['雪', 'Snow'],
    storm: ['雷雨', 'Storm'],
    overcast: ['阴', 'Overcast'],
  };
  let setting = api.state(),
    observation,
    failed = false,
    fetching = false;
  let sky = 'clear',
    breeze = 0,
    manualMotion = null,
    weatherTimer;
  const weatherKey = 'west-lake-current-v1';
  const source =
    'https://api.open-meteo.com/v1/forecast?latitude=30.245&longitude=120.146&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,precipitation,cloud_cover&timezone=Asia%2FShanghai&forecast_days=1';
  const quarter = 900000;

  function weatherKind(code) {
    if (code >= 95) return 'storm';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 51) return 'rain';
    if (code === 45 || code === 48) return 'fog';
    if (code === 3) return 'overcast';
    return code === 1 || code === 2 ? 'cloudy' : 'clear';
  }

  function valid(record) {
    return (
      record &&
      [record.at, record.fetched, record.temperature, record.wind, record.rain].every(Number.isFinite) &&
      Object.hasOwn(atmospheres, record.kind) &&
      Math.abs(Date.now() - record.at) < 5400000 &&
      Math.abs(Date.now() - record.fetched) < 3600000
    );
  }
  try {
    const saved = JSON.parse(localStorage.getItem(weatherKey));
    if (valid(saved)) observation = saved;
  } catch {}

  async function refreshWeather() {
    clearTimeout(weatherTimer);
    if (document.hidden || fetching || setting.weather !== 'auto') return;
    if (valid(observation) && Date.now() - observation.fetched < quarter) {
      weatherTimer = setTimeout(refreshWeather, Math.max(1000, observation.fetched + quarter - Date.now()));
      return;
    }
    fetching = true;
    const controller = new AbortController();
    const cutoff = setTimeout(() => controller.abort(), 8500);
    try {
      const response = await fetch(source, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
      if (!response.ok) throw Error('Weather unavailable');
      const { current } = await response.json();
      if (!Number.isInteger(current.weather_code)) throw Error('Weather code missing');
      const reading = {
        at: Date.parse(current.time + '+08:00'),
        fetched: Date.now(),
        kind: weatherKind(current.weather_code),
        temperature: current.temperature_2m,
        wind: -Math.sin((current.wind_direction_10m * Math.PI) / 180) * current.wind_speed_10m,
        rain: current.precipitation,
      };
      if (!valid(reading)) throw Error('Weather outside current time window');
      observation = reading;
      failed = false;
      try {
        localStorage.setItem(weatherKey, JSON.stringify(reading));
      } catch {}
    } catch {
      failed = true;
    } finally {
      fetching = false;
      clearTimeout(cutoff);
      describe();
      request();
      weatherTimer = setTimeout(refreshWeather, failed ? 180000 : quarter);
    }
  }

  function preview(key, value) {
    const url = new URL(location.href);
    if (value === 'auto') url.searchParams.delete(key);
    else url.searchParams.set(key, value);
    if (location.protocol === 'file:') {
      location.assign(url);
      return;
    }
    history.replaceState(null, '', url);
    document.dispatchEvent(new Event('viewchange'));
  }

  function motion() {
    return manualMotion ?? !reduced.matches;
  }
  function describe() {
    const live = setting.weather === 'auto';
    const weather = valid(observation) ? observation : null;
    const kind = live ? weather?.kind : setting.weather;
    sky = kind || 'clear';
    breeze = live && weather ? Math.min(1, Math.max(-1, weather.wind / 30)) : 0.36;
    lake.dataset.sky = kind || 'unknown';
    const status = $('#weather-observation');
    const chip = $('.sky-label');
    const condition = kind ? text(...atmospheres[kind]) : '';
    if (live && weather) {
      const stamp = api.clock(api.read(weather.at).minute);
      const temperature = Math.round(weather.temperature) + '°C';
      status.textContent =
        (failed ? text('缓存 ', 'Cached ') : '') + stamp + ' · ' + condition + ' ' + temperature;
      chip.textContent = condition + ' ' + Math.round(weather.temperature) + '°';
    } else if (!live) {
      status.textContent = text('预览 · ', 'Preview · ') + condition;
      chip.textContent = condition;
    } else {
      status.textContent = failed ? text('暂时无法更新', 'Update unavailable') : text('获取中…', 'Updating…');
      chip.textContent = '';
    }
    chip.hidden = !kind;
    for (const [key, active] of [
      ['season', setting.seasonMode],
      ['weather', setting.weather],
    ]) {
      document.querySelectorAll('[data-' + key + ']').forEach((button) => {
        if (button.tagName === 'BUTTON')
          button.setAttribute('aria-pressed', String(button.dataset[key] === active));
      });
    }
    motionButton.setAttribute('aria-pressed', String(motion()));
    $('.lake-clock').setAttribute('aria-describedby', 'weather-observation');
  }

  for (const key of ['season', 'weather']) {
    document.querySelectorAll('button[data-' + key + ']').forEach((button) => {
      button.addEventListener('click', () => {
        preview(key, button.dataset[key]);
      });
    });
  }

  const birds = [
    { x: 0.34, y: 0.16, size: 0.068, tilt: -0.28 },
    { x: 0.415, y: 0.222, size: 0.041, tilt: -0.46 },
    { x: 0.456, y: 0.157, size: 0.036, tilt: 0.12 },
  ];
  const waves = [];
  let width = 0,
    height = 0,
    ratio = 1,
    id = 0,
    last = -Infinity,
    visible = true;
  let boatX = 0.615,
    boatFrom = boatX,
    boatTo = boatX,
    boatStart = 0,
    boatDir = -1;
  let flying = 0;

  function request() {
    if (!id && visible && !document.hidden) id = requestAnimationFrame(render);
  }
  function measure() {
    width = lake.clientWidth;
    height = lake.clientHeight;
    if (!width || !height) return;
    ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    request();
  }
  function addWave(x, y, rain = false) {
    if (waves.length > 25) waves.shift();
    waves.push({ x, y, rain, start: performance.now() });
    request();
  }
  function water(x, y, now) {
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i],
        p = (now - w.start) / (w.rain ? 760 : motion() ? 1900 : 460);
      if (p >= 1) {
        waves.splice(i, 1);
        continue;
      }
      const r = (w.rain ? 10 : Math.min(106, x * 0.16)) * (motion() ? 0.1 + 0.9 * Math.sqrt(p) : 0.5);
      for (let j = 0; j < (w.rain ? 1 : 3); j++) {
        const radius = r - j * (0.06 * x) * 0.43;
        if (radius <= 0) continue;
        g.globalAlpha = (1 - p) * (0.95 - j * 0.12);
        for (const shade of [true, false]) {
          g.strokeStyle = shade ? '#074468a8' : '#f7fff9';
          g.lineWidth = w.rain ? 0.7 : 1.6;
          g.beginPath();
          g.ellipse(w.x * x, w.y * y + (shade ? 1.6 : 0), radius, radius * 0.255, 0, 0, Math.PI * 2);
          g.stroke();
        }
      }
    }
    g.globalAlpha = 1;
  }
  function atmosphere(t, night) {
    const precipitation = sky === 'rain' || sky === 'storm' || sky === 'snow';
    if (sky === 'cloudy' || sky === 'overcast') {
      g.save();
      g.scale(width / 1100, height / 520);
      for (let i = 0; i < 4; i++) {
        g.save();
        g.translate(340 + Math.sin(i * 1.4 + t * 0.03) * 270, 47 + i * 20);
        g.scale(1, 0.125);
        const cloud = g.createRadialGradient(0, 0, 0, 0, 0, 265);
        cloud.addColorStop(0, night ? '#8495ab35' : '#a5bace56');
        cloud.addColorStop(1, '#9baec000');
        g.fillStyle = cloud;
        g.fillRect(-265, -265, 530, 530);
        g.restore();
      }
      g.restore();
    }
    if (precipitation || sky === 'fog' || sky === 'overcast') {
      const fog = sky === 'fog',
        opacity = fog ? 0.58 : sky === 'overcast' ? 0.12 : 0.2;
      const gradient = g.createLinearGradient(0, 0, 0, height);
      const tone = night ? '130,166,197' : '200,220,228';
      gradient.addColorStop(0, 'rgba(' + tone + ',' + opacity * 0.65 + ')');
      gradient.addColorStop(0.46, 'rgba(' + tone + ',' + opacity + ')');
      gradient.addColorStop(1, 'rgba(' + tone + ',0)');
      g.fillStyle = gradient;
      g.fillRect(0, 0, width, height);
      if (fog)
        for (let i = 0; i < 5; i++) {
          g.save();
          g.translate(width * (0.48 + 0.41 * Math.sin(i * 9 + t * 0.045)), height * (0.32 + i * 0.064));
          g.scale(1, 0.18);
          const mist = g.createRadialGradient(0, 0, 0, 0, 0, width * 0.48);
          mist.addColorStop(0, night ? '#bccfd440' : '#fffffff0');
          mist.addColorStop(1, '#ffffff00');
          g.fillStyle = mist;
          g.fillRect(-width / 2, -width / 2, width, width);
          g.restore();
        }
    }
    if (!precipitation) return;
    const snow = sky === 'snow';
    const heavy = setting.weather === 'auto' && observation?.rain > 1.5;
    const count = Math.floor(
      Math.min(440, width * (snow ? 0.245 : 0.36) * (sky === 'storm' || heavy ? 1.45 : 1))
    );
    for (let i = 0; i < count; i++) {
      const variation = 0.45 + (0.55 * ((79 * i) % 127)) / 127;
      const speed = snow ? 0.13 : 0.96;
      const y = (i * 0.618034 + speed * t * variation) % 1;
      const x = (i * 0.75487767 + 4 + y * breeze * 0.22 + (snow ? 0.018 * Math.sin(t + i) : 0)) % 1;
      const px = width * x,
        py = y * height;
      g.globalAlpha = 0.18 + 0.65 * variation;
      if (snow) {
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(px, py, variation * (width > 520 ? 2.5 : 1.9), 0, 2 * Math.PI);
        g.fill();
      } else {
        g.strokeStyle = night ? '#c4e7ffb0' : '#f2fdffdd';
        g.lineWidth = 0.55 + variation * 0.6;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px - variation * breeze * 5, py - 13 * variation);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    if (!snow && motion() && Math.random() < 0.56)
      addWave(0.12 + Math.random() * 0.64, 0.56 + Math.random() * 0.24, true);
  }

  function render(ms) {
    id = 0;
    if (!width || !height || !visible || document.hidden) return;
    if (ms - last < 30) {
      request();
      return;
    }
    last = ms;
    const moving = motion(),
      time = moving ? ms / 1000 : 0;
    const night = setting.theme === 'dark';
    g.clearRect(0, 0, width, height);
    water(width, height, ms);
    let effort = 0;
    if (boatStart) {
      const a = moving ? Math.min(1, (ms - boatStart) / 5900) : 1;
      effort = Math.min(1, Math.sin(Math.PI * a) * 3);
      boatX = boatFrom + (boatTo - boatFrom) * (a * a * (3 - 2 * a));
      if (a >= 1) boatStart = 0;
    }
    const by = height * 0.698 + effort * Math.sin(time * 2) * 0.8;
    const size = Math.max(73, width * 0.183);
    LakeDrawing.boat(g, width * boatX, by, size, time, night, effort, boatDir);
    boatButton.style.left = boatX * 100 + '%';
    if (flying && (!moving || ms - flying > 4500)) flying = 0;
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const u = flying ? Math.max(0, (ms - flying - i * 95) / 4160) : 0;
      const p = u > 0.54 ? (u - 1) * 1.26 : u * 1.55;
      const v = flying ? 0.04 * Math.sin(u * 10) - 0.085 * Math.sin(Math.PI * u) : 0;
      LakeDrawing.swallow(
        g,
        width * (b.x + p),
        height * (b.y + v),
        Math.max(16, b.size * width),
        flying ? u * 90 + i : [0.52, 2.55, 0.94][i],
        flying ? -0.14 + 0.3 * Math.cos(u * 8) : b.tilt,
        night
      );
    }
    atmosphere(time, night);
    if (waves.length || boatStart || flying || (moving && ['rain', 'storm', 'snow', 'fog'].includes(sky)))
      request();
  }

  function sail() {
    const destination = boatStart ? (boatTo < 0.5 ? 0.615 : 0.32) : boatX > 0.5 ? 0.32 : 0.615;
    boatFrom = boatX;
    boatTo = destination;
    boatStart = performance.now();
    boatDir = boatTo > boatFrom ? 1 : -1;
    addWave(boatX, 0.704);
  }
  function fly() {
    if (!motion()) {
      birds.reverse();
      for (const bird of birds) bird.tilt = -bird.tilt;
    } else flying = performance.now();
    request();
  }
  boatButton.addEventListener('click', sail);
  birdsButton.addEventListener('click', fly);
  waterButton.addEventListener('click', (e) => {
    const r = lake.getBoundingClientRect();
    addWave(e.detail ? (e.clientX - r.left) / width : 0.51, e.detail ? (e.clientY - r.top) / height : 0.74);
  });
  for (const b of [boatButton, birdsButton, waterButton]) b.hidden = false;
  motionButton.addEventListener('click', () => {
    manualMotion = !motion();
    describe();
    request();
  });
  reduced.addEventListener('change', () => {
    manualMotion = null;
    describe();
    request();
  });
  document.addEventListener('languagechange', describe);
  document.addEventListener('lakechange', (event) => {
    const changed = event.detail.weather !== setting.weather;
    setting = event.detail;
    describe();
    request();
    if (changed) refreshWeather();
  });
  document.addEventListener('visibilitychange', () => {
    request();
    refreshWeather();
  });
  window.addEventListener('pageshow', () => {
    request();
    refreshWeather();
  });
  window.addEventListener('pagehide', () => {
    clearTimeout(weatherTimer);
    cancelAnimationFrame(id);
    id = 0;
  });
  new ResizeObserver(measure).observe(lake);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    request();
  }).observe(lake);
  describe();
  measure();
  refreshWeather();
})();
