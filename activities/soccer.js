// Coordinates are in board units. The ball starts at the front of the blue robot.
(() => {
  'use strict';
  const goal = 909,
    top = 149,
    bottom = 371,
    ballR = 8,
    r = 22,
    center = 260;
  const a = top + ballR,
    b = bottom - ballR;
  const radToDeg = 180 / Math.PI;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));

  function angles(origin, blocks) {
    const dx = goal - origin.x;
    const angle = (y) => Math.atan2(y - origin.y, dx);
    let spans = [[angle(a), angle(b)]];
    // Inflate each disk by the radius of the ball; the field confines the
    // entire disk to the near side of the goal plane.
    for (const p of blocks) {
      const u = p.x - origin.x,
        v = p.y - origin.y,
        d = Math.hypot(u, v);
      if (d <= r + ballR) return { spans: [], ratio: 0, theta: null, width: 0 };
      const middle = Math.atan2(v, u),
        radius = Math.asin((r + ballR) / d);
      const low = middle - radius,
        high = middle + radius;
      spans = spans
        .flatMap(([l, h]) => [
          [l, Math.min(low, h)],
          [Math.max(high, l), h],
        ])
        .filter(([l, h]) => h - l > 1e-6);
    }
    let best = 0,
      theta = null,
      open = 0;
    for (const [lo, hi] of spans) {
      if (hi - lo > best) {
        theta = (hi + lo) / 2;
        best = hi - lo;
      }
      open += dx * (Math.tan(hi) - Math.tan(lo));
    }
    return { spans, ratio: clamp(open / (b - a), 0, 1), theta, width: best * radToDeg };
  }
  // Sweep the ball relative to each moving robot, including between frames.
  // A hit index of zero means that the ball reached the end of this segment.
  function firstHit(from, to, before, after = before) {
    let fraction = 1, hit = 0;
    for (let i = 0; i < before.length; i++) {
      const x = before[i].x - from.x, y = before[i].y - from.y;
      const dx = to.x - from.x - (after[i].x - before[i].x);
      const dy = to.y - from.y - (after[i].y - before[i].y);
      const speed2 = dx * dx + dy * dy;
      const along = x * dx + y * dy;
      const gap = x * x + y * y - (r + ballR) ** 2;
      const discriminant = along * along - speed2 * gap;
      if (gap > 0 && (along <= 0 || discriminant < 0)) continue;
      const entry = gap <= 0 ? 0 : gap / (along + Math.sqrt(discriminant));
      if (entry <= fraction) {
        fraction = entry;
        hit = i + 1;
      }
    }
    return { fraction, hit };
  }

  const directions = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
  };

  LifeStudio.register('soccer', (box, { t, icon, label, tap }) => {
    const $ = (s) => box.querySelector(s);
    $('.toolbar').innerHTML =
      '<button type="button" data-defense role="switch"><span></span><i aria-hidden="true"></i></button>' +
      '<div class="player-count"><button class="tool-ico" data-sub>' +
      icon('minus') +
      '</button><span></span><button class="tool-ico" data-add>' +
      icon('plus') +
      '</button></div><button class="tool-ico" data-reset>' +
      icon('reset') +
      '</button>';
    $('.workspace').innerHTML = `
      <div class="pitch-surface">
        <canvas width="960" height="520" role="img"></canvas><div class="pieces"></div>
        <div class="pitch-legend"><span></span><span></span><span></span></div>
      </div>
      <div class="studio-row">
        <div class="analyses"><div><small></small><strong></strong></div><div><small></small><strong></strong></div></div>
        <div class="shot-controls"><button type="button" class="studio-plain" data-best></button>
        <button type="button" class="studio-action" data-shoot aria-keyshortcuts="Space"></button></div>
      </div>
      <p class="shot-result" role="status"></p><p class="studio-help" id="soccer-help"></p>`;
    const canvas = $('canvas'),
      g = canvas.getContext('2d'),
      surface = $('.pitch-surface'),
      pieces = $('.pieces'),
      legend = $('.pitch-legend'),
      add = $('[data-add]'),
      sub = $('[data-sub]'),
      defense = $('[data-defense]'),
      trigger = $('[data-shoot]'),
      best = $('[data-best]'),
      result = $('.shot-result'),
      values = box.querySelectorAll('.analyses strong');
    const names = [
      ['射门机器人', 'Striker'],
      ['守门员', 'Keeper'],
      ['防守队员', 'Defender'],
    ];
    const initial = [
      [274, 287],
      [870, 238],
      [581, 262],
      [715, 134],
    ];
    let robots = [],
      selected = 0,
      auto = true,
      manual = null,
      solution,
      aim,
      target,
      blocked,
      shot = null,
      finished = null,
      active = false,
      visible = true,
      ownsKeys = false,
      raf = 0,
      previousTime = 0,
      holdFrom = 0,
      fast = false;
    const keys = new Set();
    const start = () => robots[0],
      opponents = () => robots.slice(1),
      impact = () => finished && finished.hold > 0;
    const reduced = matchMedia('(prefers-reduced-motion:reduce)');
    const colors = ['#3ed9f5', '#ffbd49', '#ff745f'];
    function line(x1, y1, x2, y2, color, width = 2) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    }
    function disc(x, y, radius, color, border, w = 2) {
      g.beginPath();
      g.arc(x, y, radius, 0, Math.PI * 2);
      g.fillStyle = color;
      g.fill();
      if (border) {
        g.strokeStyle = border;
        g.lineWidth = w;
        g.stroke();
      }
    }
    function field() {
      const turf = g.createLinearGradient(0, 0, 930, 520);
      turf.addColorStop(0, '#184547');
      turf.addColorStop(0.56, '#0e5452');
      turf.addColorStop(1, '#0a373f');
      g.fillStyle = turf;
      g.fillRect(0, 0, 960, 520);
      g.fillStyle = '#cdfad609';
      for (let x = 36; x < 910; x += 146) g.fillRect(x, 27, 73, 466);
      g.strokeStyle = '#caeadd80';
      g.lineWidth = 2.5;
      g.strokeRect(36, 27, goal - 36, 466);
      g.strokeRect(goal - 186, 85, 186, 350);
      g.beginPath();
      g.arc(36, 260, 114, -Math.PI / 2, Math.PI / 2);
      g.stroke();
      g.beginPath();
      g.arc(725, 260, 80, Math.PI * 0.5, Math.PI * 1.5);
      g.stroke();
      g.strokeStyle = '#c1d6cbb3';
      g.strokeRect(goal, top, 33, bottom - top);
      for (let y = top + 7; y < bottom; y += 9) line(goal, y, 942, y, '#ffffff40', 1);
      for (let x = goal + 7; x < 942; x += 8) line(x, top, x, bottom, '#ffffff40', 1);
      disc(800, 260, 3, '#cfebe79e');
      for (let x = 82; x < 900; x += 48) for (let y = 70; y < 490; y += 48) disc(x, y, 1.2, '#dafffc40');
    }
    function shooterCenter() {
      const p = start();
      return { x: p.x - 32 * Math.cos(aim), y: p.y - 32 * Math.sin(aim) };
    }
    function drawBot({ x, y }, i) {
      const color = colors[Math.min(i, 2)];
      g.save();
      g.translate(x, y);
      if (i === selected) {
        g.beginPath();
        g.arc(0, 0, 29, i ? 0 : aim + 0.36, i ? 2 * Math.PI : aim + 2 * Math.PI - 0.36);
        g.lineWidth = 2.8;
        g.strokeStyle = '#fff';
        g.stroke();
      }
      disc(0, 5, r + 2, '#0616199c');
      disc(0, 0, r, '#152128', '#07131d', 3);
      disc(0, 0, r - 4, color, '#ddeee744', 1.4);
      g.fillStyle = '#0d2631';
      g.font = 'bold 21px Arial';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(i === 0 ? 'S' : i === 1 ? 'G' : i - 1, 0, 1);
      g.rotate(i === 0 ? aim : Math.atan2(start().y - y, start().x - x));
      g.fillStyle = '#08171d';
      g.fillRect(r - 5, -10, 6, 20);
      g.fillStyle = color;
      g.fillRect(r - 1, -6, 3, 12);
      g.restore();
    }
    function draw() {
      field();
      const p = start(),
        dx = goal - p.x,
        project = (angle) => p.y + Math.tan(angle) * dx;
      for (const y of [a, b]) line(p.x, p.y, goal, y, '#d6f3e47a', 1.6);
      line(goal, a, goal, b, '#e48172', 6);
      for (const [lo, hi] of solution.spans) {
        const y1 = project(lo),
          y2 = project(hi);
        g.fillStyle = '#68f4bd52';
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(goal, y1);
        g.lineTo(goal, y2);
        g.fill();
        line(goal, y1, goal, y2, '#81ffb8', 8);
      }
      for (const y of [top, bottom]) disc(goal, y, 5, '#fff');
      const tint = blocked ? '#ff997f' : '#fff3a7';
      g.setLineDash([11, 8]);
      line(p.x, p.y, goal, target.y, tint, 2.5);
      g.setLineDash([]);
      disc(goal, target.y, 9, '#153535', tint, 3);
      disc(goal, target.y, 3, tint);
      for (let i = robots.length - 1; i >= 0; i--) drawBot(i ? robots[i] : shooterCenter(), i);
      const ball = shot || (impact() ? finished : p);
      const { x, y } = ball;
      if (ball !== p) line(p.x, p.y, x, y, '#ffdf7ecc', 4);
      disc(x, y + 3, ballR + 1, '#0b151c77');
      disc(x, y, ballR, '#fffcf3', '#6e7678', 1.3);
      disc(x - 2, y - 2, 2.8, '#273842');
      if (impact()) disc(x, y, 15, '#0000', finished.hit ? '#ff997f' : '#81ffb8', 3);
    }

    function status() {
      if (shot) return t('射门中…', 'Shooting…');
      if (finished) {
        if (!finished.hit) return t('进球！', 'Goal!');
        if (finished.hit === 1) return t('门将扑出了这一球。', 'Saved by the keeper.');
        const n = finished.hit - 1;
        return t(n + ' 号后卫挡下了射门。', 'Blocked by defender ' + n + '.');
      }
      if (solution.theta === null)
        return t('球门被封住了，移动射手寻找空当。', 'Goal covered. Move the striker to find space.');
      if (manual !== null)
        return blocked
          ? t('当前路线有阻挡。', 'This line is blocked.')
          : t('当前路线畅通。', 'Clear line of sight.');
      return t('虚线指向当前最大的空当。', 'The dashed line points to the widest opening.');
    }
    function setText(node, text) {
      if (node.textContent !== text) node.textContent = text;
    }
    function update() {
      const p = start();
      const blocks = opponents();
      solution = angles(p, blocks);
      // The aim is locked at kick-off even if a better opening appears in flight.
      if (!shot && !impact()) {
        aim = manual === null
          ? (solution.theta ?? Math.atan2(center - p.y, goal - p.x))
          : Math.atan2(manual - p.y, goal - p.x);
        target = { x: goal, y: p.y + Math.tan(aim) * (goal - p.x) };
      }
      blocked = firstHit(p, target, blocks).hit;
      setText(values[0], solution.width.toFixed(1) + '°');
      setText(values[1], (solution.ratio * 100).toFixed(0) + '%');
      [...pieces.children].forEach((button, i) => {
        const m = i ? robots[i] : shooterCenter();
        button.style.left = m.x / 9.6 + '%';
        button.style.top = m.y / 5.2 + '%';
      });
      // Keep the upper-left corner playable when a robot passes under the legend.
      legend.hidden = robots.some(({ x, y }) => x < 465 && y < 104);
      setText(result, status());
      trigger.toggleAttribute('disabled', !!shot);
      best.toggleAttribute('disabled', !!shot || manual === null);
      defense.toggleAttribute('disabled', !!shot);
      sub.toggleAttribute('disabled', !!shot || robots.length <= 2);
      add.toggleAttribute('disabled', !!shot || robots.length >= 6);
      draw();
    }
    function xy(e) {
      const bounds = canvas.getBoundingClientRect();
      return [
        ((e.clientX - bounds.left) / bounds.width) * 960,
        ((e.clientY - bounds.top) / bounds.height) * 520,
      ];
    }
    function move(i, x, y) {
      if (i === 1) {
        x = clamp(x, 766, 877);
        y = clamp(y, top - r, bottom + r);
      } else {
        x = clamp(x, i === 0 ? 98 : 64, i === 0 ? 773 : 874);
        y = clamp(y, 65, 455);
      }
      if (Math.hypot(robots[i].x - x, robots[i].y - y) < 1e-5) return false;
      if (robots.some((p, j) =>
        j !== i && Math.hypot(p.x - x, p.y - y) < (i === 0 || j === 0 ? 79 : 49)
      )) return false;
      robots[i] = { x, y };
      return true;
    }

    // Before a kick the keeper covers the near post and the defenders split
    // the shooting cone into lanes. They can't see a manually chosen aim.
    function mark(i) {
      const p = start();
      const dx = goal - p.x;
      if (i === 1) {
        const depth = clamp(dx * 0.075, 32, 57);
        return { x: goal - depth, y: center + (p.y - center) * (depth / dx + 0.08) };
      }
      const side = i % 2 ? -1 : 1;
      const depth = [0.61, 0.7, 0.42, 0.48][i - 2];
      const x = Math.min(p.x + dx * depth, i % 2 ? 800 : 754);
      const middle = p.y + ((center - p.y) * (x - p.x)) / dx;
      // Shift toward the ball side, leaving a far-post chance after a switch.
      // Extra defenders screen the flanks instead of all lining up in goal.
      const bias = clamp((p.y - center) * 0.14, -22, 22);
      const offset = i >= 4 ? 82 - Math.max(0, side * bias) : robots.length === 3 ? 0 : 26;
      const y = middle + side * offset + (i < 4 ? bias * depth : 0);
      return { x, y };
    }
    function defend(dt) {
      if (!auto) return false;
      let moved = false;
      for (let i = 1; i < robots.length; i++) {
        const p = robots[i];
        let dest, distance;
        if (shot) {
          // React only after the kick. Try to meet the ball at our own depth.
          const delay = i === 1 ? 0.2 : 0.27;
          const available = clamp(shot.elapsed + dt - delay, 0, dt);
          if (!available || p.x < shot.x - r - ballR) continue;
          dest = { x: p.x, y: shot.y + (p.x - shot.x) * Math.tan(aim) };
          distance = available * (i === 1 ? 155 : 108);
        } else {
          dest = mark(i);
          distance = reduced.matches ? Infinity : dt * (i === 1 ? 185 : 152);
        }
        const dx = dest.x - p.x, dy = dest.y - p.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-5) continue;
        const step = Math.min(1, distance / len);
        const x = p.x + dx * step, y = p.y + dy * step;
        // Allow a robot to slide along a blocked lane without passing through another.
        if (move(i, x, y) || move(i, x, p.y) || move(i, p.x, y)) moved = true;
      }
      return moved;
    }
    function advanceShot(dt) {
      dt = Math.min(dt, shot.remaining);
      const before = opponents();
      defend(dt);
      const next = { x: shot.x + shot.vx * dt, y: shot.y + shot.vy * dt };
      const { fraction, hit } = firstHit(shot, next, before, opponents());
      if (hit || dt >= shot.remaining) {
        // Stop both the defenders and the ball at the instant of contact.
        if (hit) before.forEach((p, i) => {
          const q = robots[i + 1];
          robots[i + 1] = { x: p.x + (q.x - p.x) * fraction, y: p.y + (q.y - p.y) * fraction };
        });
        finished = {
          hit, hold: 0.48,
          x: shot.x + (next.x - shot.x) * fraction,
          y: shot.y + (next.y - shot.y) * fraction,
        };
        shot = null;
      } else {
        Object.assign(shot, next);
        shot.elapsed += dt;
        shot.remaining -= dt;
      }
    }
    function shoot() {
      if (shot || !active) return;
      keys.clear();
      const reAim = impact();
      finished = null;
      if (reAim) update();
      const speed = 1160;
      const vx = speed * Math.cos(aim);
      shot = {
        ...start(), vx, vy: speed * Math.sin(aim),
        remaining: (goal - start().x) / vx, elapsed: 0,
      };
      // Reduced motion skips frames, but has the same reaction time and collisions.
      if (reduced.matches) while (shot) advanceShot(1 / 120);
      update();
      run();
    }
    function steer(dx, dy, distance) {
      const p = robots[selected];
      const step = distance / Math.hypot(dx, dy);
      const changed = move(selected, p.x + dx * step, p.y + dy * step);
      if (changed) finished = null;
      return changed;
    }
    function frame(now) {
      raf = 0;
      let dt = clamp((now - previousTime) / 1000, 0, 0.08);
      previousTime = now;
      // The callback timestamp may predate a key press in the same frame.
      if (!dt) {
        raf = requestAnimationFrame(frame);
        return;
      }
      let changed = false;
      if (keys.size && now > holdFrom && !shot) {
        let x = 0, y = 0;
        for (const key of keys) {
          x += directions[key][0];
          y += directions[key][1];
        }
        if (x || y) changed = steer(x, y, dt * (fast ? 335 : 200));
      }
      // Substep long frames so a slow screen doesn't change the defense.
      while (dt > 0) {
        const step = Math.min(dt, 1 / 120);
        dt -= step;
        if (shot) {
          advanceShot(step);
          changed = true;
        } else if (impact()) {
          finished.hold -= step;
          if (!impact()) changed = true;
        } else if (defend(step)) changed = true;
      }
      if (changed) update();
      if (changed || shot || impact() || keys.size) raf = requestAnimationFrame(frame);
    }
    function run() {
      if (raf || !active || !visible || document.hidden || document.querySelector('#terminal[open]')) return;
      previousTime = performance.now();
      raf = requestAnimationFrame(frame);
    }
    function pause() {
      keys.clear();
      cancelAnimationFrame(raf);
      raf = 0;
    }

    function select(i) {
      const changed = selected !== i;
      if (changed) keys.clear();
      selected = i;
      [...pieces.children].forEach((el, j) => el.setAttribute('aria-pressed', String(j === i)));
      if (changed) draw();
    }
    function focusRobot(i = selected) {
      select(i);
      pieces.children[i].focus({ preventScroll: true });
    }
    function setDefense(value) {
      auto = value;
      defense.setAttribute('aria-checked', String(value));
      finished = null;
      if (value) select(0);
      update();
      run();
    }
    function describe() {
      [...pieces.children].forEach((node, i) => {
        const name = t(...names[Math.min(i, 2)]) + (i >= 2 ? ' ' + (i - 1) : '');
        label(node, name + t('，拖动或按方向键移动', ' · Drag or move with arrow keys'));
      });
      const count = robots.length - 2;
      $('.player-count span').textContent = t('后卫 ' + count, count + (count === 1 ? ' back' : ' backs'));
    }
    function controls() {
      keys.clear();
      finished = null;
      pieces.replaceChildren();
      robots.forEach((_, i) => {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = 'robot-handle';
        node.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown ArrowLeft ArrowRight Space');
        node.setAttribute('aria-describedby', 'soccer-help');
        node.onfocus = () => select(i);
        node.onclick = () => {
          focusRobot(i);
          if (i && auto && !shot) setDefense(false);
        };
        let drag = null;
        node.onpointerdown = (e) => {
          if (e.button !== 0 || !e.isPrimary || shot) return;
          if (e.pointerType === 'mouse') e.preventDefault();
          focusRobot(i);
          keys.clear();
          if (i && auto) setDefense(false);
          node.setPointerCapture(e.pointerId);
          const [u, v] = xy(e);
          drag = [robots[i].x - u, robots[i].y - v, e.pointerId];
          node.classList.add('moving');
        };
        node.onpointermove = (e) => {
          if (!drag || drag[2] !== e.pointerId || shot) return;
          const [u, v] = xy(e);
          if (move(i, u + drag[0], v + drag[1])) {
            finished = null;
            update();
            run();
          }
        };
        node.onlostpointercapture = () => {
          node.classList.remove('moving');
          drag = null;
        };
        pieces.append(node);
      });
      select(selected < robots.length ? selected : 0);
      describe();
      const control = document.activeElement;
      update();
      if ((control === add || control === sub) && control.disabled) focusRobot();
      run();
    }
    function reset() {
      pause();
      shot = manual = null;
      selected = 0;
      robots = initial.map(([x, y]) => ({ x, y }));
      controls();
    }

    // A focused handle can remain off screen after the visitor scrolls away.
    function inView() {
      const rect = surface.getBoundingClientRect();
      const shown = Math.min(rect.bottom, innerHeight) - Math.max(0, rect.top);
      return rect.height > 0 && shown >= Math.min(rect.height, innerHeight) / 2;
    }
    // A late native #soccer jump can drop focus back onto <body>. Reclaim
    // it only if the user hasn't clicked or tabbed out of the board.
    function trackFocus(e) {
      ownsKeys = box.contains(e.target);
    }
    document.addEventListener('pointerdown', trackFocus, true);
    document.addEventListener('focusin', trackFocus);
    function lostToAnchor() {
      return active && ownsKeys && location.hash === '#soccer' &&
        document.activeElement === document.body && !document.querySelector('dialog[open]');
    }
    window.addEventListener('pageshow', () => {
      if (lostToAnchor()) focusRobot();
    });

    // Toolbar buttons reached by Tab retain their normal Space/Enter activation.
    document.addEventListener('keydown', (e) => {
      if (!active || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!box.contains(e.target) && !(e.target === document.body && lostToAnchor())) return;
      if (e.target.closest('input, textarea, select, [contenteditable]')) return;
      const direction = directions[e.key];
      const space = e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar';
      if (!direction && !space) {
        if (e.key === 'Shift') fast = true;
        return;
      }
      if ((space && e.target.closest('button:not(.robot-handle)')) || !inView()) return;
      e.preventDefault();
      if (shot || e.repeat) return;
      if (!pieces.contains(e.target)) focusRobot();
      if (space) {
        shoot();
        return;
      }
      if (selected && auto) setDefense(false);
      fast = e.shiftKey;
      if (!keys.size) holdFrom = performance.now() + 120;
      keys.add(e.key);
      if (steer(...direction, fast ? 21 : 7)) update();
      run();
    });
    box.addEventListener('keyup', (e) => {
      keys.delete(e.key);
      if (e.key === 'Shift') fast = false;
    });
    box.addEventListener('focusout', () => keys.clear());
    window.addEventListener('scroll', () => {
      if (keys.size && !inView()) keys.clear();
    }, { passive: true });
    box.addEventListener('click', (e) => {
      if (e.detail && !e.target.closest('.robot-handle, .enlarge-studio')) focusRobot();
    });
    surface.addEventListener('click', (e) => {
      if (e.target !== canvas || shot) return;
      focusRobot(0);
      const [x, y] = xy(e);
      if (x <= start().x) return;
      manual = clamp(start().y + ((y - start().y) * (goal - start().x)) / (x - start().x), a, b);
      finished = null;
      update();
      run();
    });
    best.onclick = () => {
      manual = finished = null;
      update();
      focusRobot(0);
      run();
    };
    defense.onclick = () => setDefense(!auto);
    tap(trigger, () => {
      focusRobot();
      shoot();
    });
    $('[data-reset]').onclick = reset;
    add.onclick = () => {
      for (const [x, y] of [
        [700, 340],
        [456, 185],
        [545, 370],
        [620, 152],
        [402, 365],
        [338, 170],
        [266, 200],
        [145, 298],
        [700, 245],
        [547, 93],
      ]) {
        if (robots.every((p) => Math.hypot(x - p.x, y - p.y) > 80)) {
          robots.push({ x, y });
          controls();
          break;
        }
      }
    };
    sub.onclick = () => {
      if (robots.length > 2) robots.pop();
      controls();
    };
    function translate() {
      label(sub, t('移除防守队员', 'Remove defender'));
      label(add, t('增加防守队员', 'Add defender'));
      label($('[data-reset]'), t('恢复初始站位', 'Reset positions'));
      label(canvas, t('射门路线和球门空当', 'Shot trajectory and openings'));
      const labels = [t('射手', 'Striker'), t('门将', 'Keeper'), t('防守', 'Defense')];
      box.querySelectorAll('.pitch-legend span').forEach((item, i) => (item.textContent = labels[i]));
      const measurements = box.querySelectorAll('.analyses small');
      measurements[0].textContent = t('最大空当角度', 'Widest angle');
      measurements[1].textContent = t('可用门宽占比', 'Open goal width');
      best.textContent = t('自动瞄准', 'Auto aim');
      trigger.innerHTML = icon('target') + t('射门', 'Shoot') +
        '<kbd aria-hidden="true">' + t('空格', 'Space') + '</kbd>';
      defense.querySelector('span').textContent = t('自主防守', 'Auto defense');
      defense.setAttribute('aria-checked', String(auto));
      $('.studio-help').innerHTML =
        '<span class="soccer-keys">' +
        t('方向键移动，按住 Shift 加速，空格射门。', 'Use the arrows to move, Shift to speed up and Space to shoot. ') +
        '</span>' +
        t(
          '拖动机器人调整站位，点击射手前方瞄准。绿色表示当前空当。点选门将或后卫可接管防守。',
          'Drag robots into position. Tap ahead of the striker to aim. Green shows open lanes. Tap the keeper or a defender to take over.'
        );
      describe();
      update();
    }
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) run();
      else pause();
    }).observe(surface);
    window.addEventListener('focus', run);
    document.addEventListener('visibilitychange', run);
    document.getElementById('terminal')?.addEventListener('close', run);
    reset();
    return {
      translate,
      active(value) {
        active = value;
        if (!value) pause();
        else {
          focusRobot(0);
          run();
        }
      },
      resize() {
        // The studio moves the board into or out of a dialog, then focuses Zoom.
        requestAnimationFrame(() => {
          if (active && document.activeElement === $('.enlarge-studio')) focusRobot();
        });
      },
      pause,
    };
  });
})();
