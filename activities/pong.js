'use strict';
// World axes in metres: X across the table, Y from player to opponent, Z up.
LifeStudio.register('pong', (box, { t, icon, label, clamp, tap }) => {
  const $ = (s) => box.querySelector(s);
  const buttons = (items, key) =>
    items.map((n, i) => '<button data-' + key + '="' + i + '"></button>').join('');
  const levels = [
    ['入门', 'Easy'],
    ['标准', 'Normal'],
    ['高手', 'Pro'],
  ];
  const types = [
    ['下旋', 'Backspin'],
    ['平击', 'Flat'],
    ['上旋', 'Topspin'],
  ];
  $('.toolbar').innerHTML =
    '<select id="opponent">' +
    levels.map((x, i) => '<option value="' + i + '"></option>').join('') +
    '</select><button type="button" class="tool-ico" data-reset>' +
    icon('reset') +
    '</button>';
  $('.workspace').innerHTML = `
    <div class="arena">
      <div class="match-hud"><div><span class="you"></span> <b class="your-score"></b> <i>:</i> <b class="rival-score"></b> CPU</div>
        <div><span class="rally-label"></span> <b class="rally-value"></b></div></div>
      <canvas tabindex="0" width="960" height="540" role="img"></canvas>
      <div class="match-message" role="status"></div>
    </div>
    <div class="studio-row">
      <div class="studio-tabs spin-options" role="group">${buttons(types, 'spin')}</div>
      <button class="studio-action serve"></button>
    </div>
    <p class="studio-help"></p>`;
  const court = $('canvas'),
    g = court.getContext('2d'),
    serve = $('.serve'),
    level = $('#opponent');
  const L = 2.74,
    H = L / 2,
    B = 0.7625,
    R = 0.022,
    net = 0.1525,
    dt = 1 / 180;
  const player = { x: 0, v: 0, tilt: 0, hit: 0 },
    cpu = { x: 0, v: 0, tilt: 0, hit: 0 };
  const score = [0, 0],
    trail = [],
    waves = [],
    keys = new Set();
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  let ball,
    target = 0,
    aim = 0,
    reaction = 0,
    mode = 1,
    spin = 0,
    state = 'ready',
    rally = 0,
    best = 0,
    won = null,
    reason = '';
  let active = false,
    frame = 0,
    last = 0,
    debt = 0,
    serveDelay = 0,
    visible = true;
  let aspect = 1,
    smallTable = false;
  function measure() {
    aspect = clamp((((court.clientWidth || 960) / (court.clientHeight || 540)) * 540) / 960, 0.5, 1.2);
    smallTable = court.clientWidth < 580;
    draw();
  }
  const random = (low, high) => low + Math.random() * (high - low);
  const project = (x, y, z = 0) => {
    const depth = 1 / (1 + 0.31 * y);
    return { x: 480 + x * 476 * depth, y: 460 - (y * 226 + z * 360) * depth, s: depth };
  };
  function path(points, fill, stroke, w = 1) {
    g.beginPath();
    points.forEach(({ x, y }, i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    if (fill) {
      g.closePath();
      g.fillStyle = fill;
      g.fill();
    }
    if (stroke) {
      g.lineWidth = w;
      g.strokeStyle = stroke;
      g.stroke();
    }
  }
  function oval(x, y, w, h, color, edge, lw = 1) {
    g.beginPath();
    g.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    if (edge) {
      g.strokeStyle = edge;
      g.lineWidth = lw;
      g.stroke();
    }
  }
  function surface() {
    const bg = g.createRadialGradient(480, 177, 0, 480, 255, 570);
    bg.addColorStop(0, '#21465b');
    bg.addColorStop(1, '#07121e');
    g.fillStyle = bg;
    g.fillRect(0, 0, 960, 540);
    oval(480, 471, 402, 45, '#0003');
    const sw = project(-B, 0),
      se = project(B, 0),
      nw = project(-B, L),
      ne = project(B, L);
    for (const side of [-0.57, 0.57]) {
      const at = project(side, 0.22);
      path(
        [
          { x: at.x - 15, y: at.y },
          { x: at.x + 15, y: at.y },
          { x: at.x + 21, y: 540 },
          { x: at.x - 20, y: 540 },
        ],
        '#0b1422',
        '#273942',
        2
      );
    }
    const edge = g.createLinearGradient(0, 460, 0, 490);
    edge.addColorStop(0, '#2a485e');
    edge.addColorStop(0.25, '#183345');
    edge.addColorStop(1, '#0a1826');
    path([sw, se, project(B, 0, -0.06), project(-B, 0, -0.06)], edge, '#324d5e', 2);
    path([project(-B, 0.01, -0.045), project(B, 0.01, -0.045)], null, '#4b7780', 1.4);
    const table = g.createLinearGradient(0, nw.y, 0, 460);
    table.addColorStop(0, '#249a98');
    table.addColorStop(0.52, '#0a797e');
    table.addColorStop(1, '#096772');
    path([nw, ne, se, sw], table, '#c9f7ee', 5);
    path([project(0, 0), project(0, L)], null, '#c4f4e2ab', 2);
    path(
      [project(-B, H - 0.075), project(B, H - 0.075), project(B, H + 0.02), project(-B, H + 0.02)],
      '#0420314f'
    );
    const targetPoint = project(target, 0);
    if (Math.abs(target - player.x) > 0.035) oval(targetPoint.x, 460, 20, 4, '#a4fbec80');
    for (const ripple of waves) {
      const v = project(ripple.x, ripple.y);
      g.globalAlpha = clamp(ripple.life / 0.38, 0, 1);
      oval(v.x, v.y, (0.45 - ripple.life) * 80 * v.s, (0.45 - ripple.life) * 29 * v.s, '#fff0', '#edffbc', 2);
      g.globalAlpha = 1;
    }
  }
  function mesh() {
    const a = project(-B - 0.04, H),
      b = project(B + 0.04, H),
      u = project(-B - 0.04, H, net),
      v = project(B + 0.04, H, net);
    path([a, b, v, u], '#0b1a31bc');
    for (let i = 0; i < 75; i++) {
      const x = a.x + ((b.x - a.x) * i) / 74;
      path(
        [
          { x, y: a.y },
          { x, y: u.y },
        ],
        null,
        '#80a9bf73'
      );
    }
    for (let y = u.y; y <= a.y; y += 7)
      path(
        [
          { x: a.x, y },
          { x: b.x, y },
        ],
        null,
        '#99b8c671'
      );
    path([u, v], null, '#e3f6ff', 5);
    for (const n of [u, v]) {
      g.fillStyle = '#12283d';
      g.fillRect(n.x - 7, n.y - 8, 14, a.y - n.y + 15);
      g.fillStyle = '#c5e9ef';
      g.fillRect(n.x - 7, n.y - 8, 14, 4);
    }
  }
  function paddle(bot, isUser) {
    const end = isUser ? 0 : L;
    const incoming = state === 'play' && (isUser ? ball.vy < 0 : ball.vy > 0);
    const dist = Math.abs(ball.y - end);
    const mix = incoming ? clamp(1 - dist / 0.64, 0, 1) : 0;
    const z = (isUser ? 0.114 : 0.12) * (1 - mix) + mix * clamp(ball.z, 0.065, 0.31);
    const v = project(bot.x, end, z);
    oval(v.x, project(0, end).y + 6, 55 * v.s, 9 * v.s, '#0513265f');
    g.save();
    g.translate(v.x, v.y + bot.hit * 13 * (isUser ? -1 : 1));
    const size = smallTable ? 1.16 : 1;
    g.scale(v.s * size, v.s * size * aspect);
    g.rotate(clamp(bot.v * 0.13, -0.4, 0.4) + (isUser ? -0.16 : 0.18) + (isUser ? spin * 0.1 : 0));
    if (!isUser) g.rotate(Math.PI);
    const wood = g.createLinearGradient(-15, 0, 15, 0);
    wood.addColorStop(0, '#926540');
    wood.addColorStop(0.45, '#ffe1a1');
    wood.addColorStop(1, '#a16b44');
    path(
      [
        { x: -12, y: 27 },
        { x: 12, y: 27 },
        { x: 17, y: 92 },
        { x: -17, y: 92 },
      ],
      wood,
      '#493528',
      2
    );
    g.fillStyle = '#375560';
    g.fillRect(-4, 40, 8, 51);
    oval(0, 4, 56, 45, '#744733', '#060d14', 3);
    oval(0, 0, 55, 44, '#ffe0aa');
    const rubber = g.createLinearGradient(0, -41, 15, 44);
    rubber.addColorStop(0, isUser ? '#ff826b' : '#a2ceff');
    rubber.addColorStop(1, isUser ? '#ba232d' : '#2262b5');
    oval(0, -2, 53, 42, rubber, '#f2f6ec', 1);
    oval(-5, -11, 33, 17, '#ffffff12');
    path(
      [
        { x: -12, y: 32 },
        { x: 12, y: 32 },
      ],
      null,
      '#ffffffa0',
      3
    );
    g.restore();
  }
  function orb() {
    const v = project(ball.x, ball.y, ball.z),
      s = project(ball.x, ball.y);
    const r = (11.8 + 2 * ball.z) * v.s * (smallTable ? 1.26 : 1);
    if (ball.y >= 0 && ball.y <= L) oval(s.x, s.y, Math.max(7, 16 * v.s), 4 * v.s, '#00122672');
    if (!quiet.matches && state === 'play') {
      for (let i = 0; i < trail.length; i++) {
        const w = trail[i];
        g.globalAlpha = (0.26 * (i + 1)) / trail.length;
        oval(w.x, w.y, r * 0.66, r * 0.66 * aspect, '#ffd673');
      }
      g.globalAlpha = 1;
    }
    const color = g.createRadialGradient(v.x - r * 0.4, v.y - r * 0.4, 0, v.x, v.y, r);
    color.addColorStop(0, '#ffffef');
    color.addColorStop(0.56, '#ffec84');
    color.addColorStop(1, '#f39125');
    oval(v.x, v.y, r, r * aspect, color, '#fffbd0', 1.25);
    g.save();
    g.translate(v.x, v.y);
    g.scale(1, aspect);
    g.rotate(ball.roll);
    oval(-r * 0.42, 0, r * 0.115, r * 0.44, '#b75e0f9e');
    g.restore();
  }
  function draw() {
    surface();
    paddle(cpu, false);
    if (ball.y > H) orb();
    mesh();
    paddle(player, true);
    if (ball.y <= H) orb();
  }

  // A stroke picks an intended first bounce, not a scripted endpoint. Integrate
  // gravity, a spin-dependent lift/curve and the restitution impulse at the table.
  function send(byUser, first = false) {
    const sign = byUser ? 1 : -1,
      racket = byUser ? player : cpu;
    const pace = byUser ? 3.76 : 3.64 + mode * 0.24;
    const angular = byUser ? spin : Math.round(random(-0.9, 0.95));
    const speed = pace + Math.min(rally * 0.106, 1.3) + angular * 0.24;
    const offset = clamp((ball.x - racket.x) / 0.148, -1, 1);
    let landing;
    if (byUser) {
      landing = clamp(-player.x * 0.4 + offset * 0.54 + clamp(player.v, -2, 2) * 0.15, -0.707, 0.707);
    } else {
      const reach = 0.4 + mode * 0.106;
      landing = random(-reach, reach);
      if (rally <= 1) landing *= 0.73;
    }
    const run = first ? 2.14 : random(1.99, 2.19);
    const duration = run / speed;
    const lift = angular * 1.54;
    ball.ax = byUser ? clamp(player.v * 0.7, -1.8, 1.8) : random(-0.48, 0.48);
    ball.az = -9.81 - lift;
    ball.vx = (landing - ball.x - 0.5 * ball.ax * duration * duration) / duration;
    ball.vy = sign * speed;
    ball.vz = (R - ball.z - 0.5 * ball.az * duration * duration) / duration;
    ball.omega = sign * (angular * 43 + 8);
    ball.top = angular;
    ball.bounced = false;
    ball.byUser = byUser;
    ball.service = first;
    if (first) {
      // Serve onto our own half first. Work backwards from the required second
      // bounce to derive release height and downward speed for the given spin.
      const serveY = 0.54,
        t1 = (serveY - ball.y) / speed;
      const t2 = (run - serveY) / (speed * (0.94 + 0.135 * angular));
      const incoming = (9.81 * t2 * 0.5) / (0.804 - angular * 0.045);
      ball.z = R + incoming * t1 + 0.5 * ball.az * t1 * t1;
      ball.vz = -incoming - ball.az * t1;
      ball.vx = (landing - ball.x) / (t1 + 0.88 * t2);
    }
    racket.hit = 1;
    reaction = [0.26, 0.175, 0.105][mode];
    aim = clamp(landing + random(-1, 1) * [0.18, 0.111, 0.059][mode], -B, B);
    trail.length = 0;
  }
  function moveTowards(who, x, speed) {
    const prev = who.x;
    who.x += clamp(x - who.x, -speed * dt, speed * dt);
    who.v = 0.87 * who.v + (0.13 * (who.x - prev)) / dt;
    who.hit = Math.max(0, who.hit - dt * 6);
  }
  function integrate() {
    if (keys.size)
      target = clamp(target + ((keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0)) * 1.82 * dt, -B, B);
    moveTowards(player, target, [5.2, 4.4, 3.7][mode]);
    if (state !== 'play') {
      ball.x = player.x;
      return;
    }
    reaction -= dt;
    if (ball.byUser && reaction <= 0) {
      // Estimate the intercept from the live flight with bounded tracking and delay.
      const remaining = Math.max(0, (L - ball.y) / ball.vy);
      const predicted = ball.x + ball.vx * remaining + 0.5 * ball.ax * remaining * remaining;
      const mix = clamp(0.42 + mode * 0.19 + rally * -0.012, 0.23, 0.9);
      moveTowards(cpu, clamp(aim * (1 - mix) + predicted * mix, -B, B), [0.86, 1.24, 1.82][mode]);
    } else if (!ball.byUser) moveTowards(cpu, 0, 0.51);
    const lastY = ball.y;
    ball.x += ball.vx * dt + 0.5 * ball.ax * dt * dt;
    ball.vx += ball.ax * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt + 0.5 * ball.az * dt * dt;
    ball.vz += ball.az * dt;
    ball.roll += ball.omega * dt;
    if ((lastY - H) * (ball.y - H) <= 0 && ball.z < net + R) {
      point(!ball.byUser, 'net');
      return;
    }
    if (ball.z <= R && ball.vz < 0) {
      const wrongHalf = ball.byUser ? ball.y <= H : ball.y >= H;
      if (ball.bounced) {
        point(ball.byUser, 'bounce');
        return;
      }
      if (wrongHalf !== ball.service || Math.abs(ball.x) > B || ball.y < 0 || ball.y > L) {
        point(!ball.byUser, 'out');
        return;
      }
      ball.z = 2 * R - ball.z;
      ball.vz = -ball.vz * (0.804 - ball.top * 0.045);
      ball.vy *= 0.94 + 0.135 * ball.top;
      ball.vx = ball.vx * 0.88 + ball.ax * 0.18;
      ball.az = -9.81;
      ball.ax *= 0.47;
      ball.omega *= 0.73;
      ball.bounced = !ball.service;
      ball.service = false;
      waves.push({ x: ball.x, y: ball.y, life: 0.38 });
    }
    for (let i = waves.length - 1; i >= 0; i--) {
      waves[i].life -= dt;
      if (waves[i].life < 0) waves.splice(i, 1);
    }
    if (ball.y >= L || ball.y <= 0) {
      const receiver = ball.byUser ? cpu : player;
      const radius = ball.byUser ? 0.14 : canvasReach();
      if (!ball.bounced) {
        point(!ball.byUser, 'out');
        return;
      }
      if (Math.abs(ball.x - receiver.x) > radius || ball.z > 0.45) {
        point(ball.byUser, 'miss');
        return;
      }
      ball.y = ball.byUser ? L : 0;
      rally++;
      best = Math.max(rally, best);
      $('.rally-value').textContent = rally;
      send(!ball.byUser);
    }
  }
  function canvasReach() {
    return smallTable ? 0.195 : 0.155;
  }
  function park() {
    ball = { x: player.x, y: 0.06, z: 0.221, roll: 0 };
    trail.length = waves.length = 0;
  }
  function point(you, why) {
    score[you ? 0 : 1]++;
    won = you;
    reason = why;
    state = Math.max(...score) >= 5 ? 'finished' : 'point';
    serveDelay = performance.now() + 410;
    translate();
    draw();
  }
  function reset() {
    score.fill(0);
    rally = best = 0;
    won = null;
    reason = '';
    state = 'ready';
    serveDelay = 0;
    keys.clear();
    target = 0;
    for (const bot of [player, cpu]) Object.assign(bot, { x: 0, v: 0, hit: 0 });
    park();
    translate();
    draw();
  }
  function tick(ms) {
    frame = 0;
    if (!visible || !active || document.hidden) return;
    const timeScale = state === 'play' ? [0.68, 0.85, 1][mode] : 1;
    debt += Math.min(0.06, (ms - last) / 1000) * timeScale;
    last = ms;
    while (debt >= dt && (state === 'play' || state === 'ready')) {
      integrate();
      debt -= dt;
    }
    if (state === 'play') {
      trail.push(project(ball.x, ball.y, ball.z));
      if (trail.length > 7) trail.shift();
    }
    draw();
    if (state === 'play' || (state === 'ready' && (keys.size || Math.abs(target - player.x) > 0.001)))
      frame = requestAnimationFrame(tick);
  }
  function run() {
    if (frame || !active || !visible) return;
    last = performance.now();
    debt = 0;
    frame = requestAnimationFrame(tick);
  }
  function pause() {
    keys.clear();
    cancelAnimationFrame(frame);
    frame = 0;
    if (state === 'play') {
      state = 'paused';
      translate();
    }
  }
  function toggle() {
    if (!active || performance.now() < serveDelay) return;
    if (state === 'play') {
      pause();
      return;
    }
    if (state === 'finished') {
      reset();
      return;
    }
    if (state !== 'paused') {
      rally = 0;
      cpu.x = 0;
      cpu.hit = 0;
      if (state === 'point') player.x = target = 0;
      park();
      send(true, true);
    }
    state = 'play';
    translate();
    run();
    court.focus({ preventScroll: true });
  }
  function steer(event) {
    const rect = court.getBoundingClientRect();
    target = clamp((((event.clientX - rect.left) / rect.width) * 960 - 480) / 476, -B, B);
    run();
  }
  court.onpointerdown = (e) => {
    if (e.button !== 0) return;
    court.setPointerCapture(e.pointerId);
    steer(e);
    court.focus({ preventScroll: true });
  };
  court.onpointermove = (e) => {
    if (e.pointerType === 'mouse' || court.hasPointerCapture(e.pointerId)) steer(e);
  };
  function dir(e) {
    if (['ArrowLeft', 'KeyA'].includes(e.code)) return 'left';
    if (['ArrowRight', 'KeyD'].includes(e.code)) return 'right';
  }
  document.addEventListener('keydown', (e) => {
    if (
      !active ||
      !visible ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.isComposing ||
      document.querySelector('#terminal[open]')
    )
      return;
    if (e.target.matches('select,textarea,input')) return;
    if (dir(e)) {
      e.preventDefault();
      keys.add(dir(e));
      run();
    }
    if (e.code === 'Space' && !e.repeat && !e.target.closest('button,a')) {
      e.preventDefault();
      toggle();
    }
  });
  document.addEventListener('keyup', (e) => keys.delete(dir(e)));
  court.addEventListener('focusout', () => keys.clear());
  level.onchange = () => {
    mode = Number(level.value);
    reset();
  };
  $('[data-reset]').onclick = reset;
  tap(serve, toggle);
  for (const b of box.querySelectorAll('[data-spin]'))
    b.onclick = () => {
      spin = Number(b.dataset.spin) - 1;
      translate();
      court.focus({ preventScroll: true });
    };
  function translate() {
    level.value = String(mode);
    label(level, t('电脑难度，切换后重新开始', 'CPU difficulty. Changing it resets the match.'));
    label($('[data-reset]'), t('重新开始', 'Reset match'));
    levels.forEach((n, i) => (level.options[i].textContent = t(...n)));
    label($('.spin-options'), t('击球旋转', 'Spin'));
    label(court, t('向左右移动红色球拍', 'Move the red paddle left and right'));
    for (const b of box.querySelectorAll('[data-spin]')) {
      b.textContent = t(...types[Number(b.dataset.spin)]);
      b.setAttribute('aria-pressed', String(Number(b.dataset.spin) - 1 === spin));
    }
    $('.you').textContent = t('你', 'You');
    $('.your-score').textContent = score[0];
    $('.rival-score').textContent = score[1];
    $('.rally-label').textContent = t('回合', 'Rally');
    $('.rally-value').textContent = rally;
    const labels = {
      ready: ['发球', 'Serve'],
      play: ['暂停', 'Pause'],
      point: ['下一球', 'Next point'],
      paused: ['继续', 'Resume'],
      finished: ['再来一局', 'Play again'],
    };
    serve.innerHTML =
      icon(state === 'play' ? 'pause' : state === 'finished' ? 'reset' : 'play') + t(...labels[state]);
    const msg = $('.match-message');
    msg.hidden = state === 'play' || state === 'ready';
    const notes = {
      miss: ['未接到球', 'Missed return'],
      net: ['触网', 'Net'],
      out: ['出界', 'Out'],
      bounce: ['二次落台', 'Double bounce'],
    };
    msg.textContent =
      state === 'paused'
        ? t('已暂停', 'Paused')
        : state === 'finished'
          ? (won ? t('你赢了', 'You win') : t('电脑获胜', 'CPU wins')) +
            ' · ' +
            t('最长回合 ', 'Longest rally ') +
            best
          : state === 'point'
            ? (won ? t('你得分', 'Your point') : t('电脑得分', 'CPU point')) + ' · ' + t(...notes[reason])
            : '';
    $('.studio-help').textContent = t(
      '横向拖动或用 ← → 移动红色球拍，对准球自动回击。击球位置和挥拍方向影响落点，先得 5 分获胜。',
      'Drag or use ← → to move your red paddle. Line it up to return automatically. Contact point and swing steer the ball. First to 5 wins.'
    );
  }
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (!visible) pause();
    else if (active) run();
  }).observe(court);
  reset();
  new ResizeObserver(measure).observe(court);
  return {
    active(v) {
      active = v;
      if (!v) pause();
      else draw();
    },
    resize: measure,
    translate,
    pause,
  };
});
