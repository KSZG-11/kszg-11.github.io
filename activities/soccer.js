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
  function ray(origin, blocks, theta) {
    const ux = Math.cos(theta),
      uy = Math.sin(theta);
    let range = (goal - origin.x) / ux,
      hit = false;
    for (const block of blocks) {
      const dx = block.x - origin.x,
        dy = block.y - origin.y;
      const along = dx * ux + dy * uy,
        side = dx * uy - dy * ux;
      const q = (r + ballR) ** 2 - side ** 2;
      if (q < 0 || along < 0) continue;
      const entry = along - Math.sqrt(q);
      if (entry < range) {
        range = Math.max(0, entry);
        hit = true;
      }
    }
    return { x: origin.x + range * ux, y: origin.y + range * uy, hit, range };
  }

  LifeStudio.register('soccer', (box, { t, icon, label, tap }) => {
    const $ = (s) => box.querySelector(s);
    $('.toolbar').innerHTML =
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
        <button type="button" class="studio-action" data-shoot></button></div>
      </div>
      <p class="shot-result" role="status"></p><p class="studio-help"></p>`;
    const canvas = $('canvas'),
      g = canvas.getContext('2d'),
      surface = $('.pitch-surface'),
      pieces = $('.pieces');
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
      manual = null,
      solution,
      aim,
      end,
      raf = 0,
      shot = null,
      finished = '',
      active = false;
    const start = () => robots[0],
      opponents = () => robots.slice(1);
    const theme = matchMedia('(prefers-reduced-motion:reduce)');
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
    function draw(time = performance.now()) {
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
      const targetY = project(aim);
      const tint = end.hit ? '#ff997f' : '#fff3a7';
      g.setLineDash([11, 8]);
      line(p.x, p.y, goal, targetY, tint, 2.5);
      g.setLineDash([]);
      disc(goal, targetY, 9, '#153535', tint, 3);
      disc(goal, targetY, 3, tint);
      for (let i = robots.length - 1; i >= 0; i--) drawBot(i ? robots[i] : shooterCenter(), i);
      const progress = shot ? clamp((time - shot.from) / shot.ms, 0, 1) : 0;
      const x = p.x + (end.x - p.x) * progress,
        y = p.y + (end.y - p.y) * progress;
      if (shot) line(p.x, p.y, x, y, '#ffdf7ecc', 4);
      disc(x, y + 3, ballR + 1, '#0b151c77');
      disc(x, y, ballR, '#fffcf3', '#6e7678', 1.3);
      disc(x - 2, y - 2, 2.8, '#273842');
      if (shot && progress >= 1) {
        disc(x, y, 15, '#0000', tint, 3);
        finished = end.hit ? 'blocked' : 'goal';
        shot = null;
        updateStatus();
      } else if (shot && active) raf = requestAnimationFrame(draw);
    }
    function updateStatus() {
      const message =
        finished === 'goal'
          ? t('进球！', 'Goal!')
          : finished === 'blocked'
            ? t('射门被挡下。', 'The shot was blocked.')
            : solution.theta === null
              ? t('球门被封住了。试试移动射门机器人。', 'Goal covered. Try moving the striker.')
              : manual !== null
                ? end.hit
                  ? t('当前路线有阻挡。', 'This line is blocked.')
                  : t('当前路线畅通。', 'Clear line of sight.')
                : t('虚线指向最大空当的角平分线。', 'The dashed shot bisects the widest opening.');
      $('.shot-result').textContent = message;
      $('[data-shoot]').disabled = !!shot || (manual === null && solution.theta === null);
      $('[data-best]').disabled = manual === null || solution.theta === null;
    }
    function update() {
      pause();
      finished = '';
      const p = start();
      solution = angles(p, opponents());
      aim =
        manual === null
          ? (solution.theta ?? Math.atan2(center - p.y, goal - p.x))
          : Math.atan2(manual - p.y, goal - p.x);
      end = ray(p, opponents(), aim);
      const values = box.querySelectorAll('.analyses strong');
      values[0].textContent = solution.width.toFixed(1) + '°';
      values[1].textContent = (solution.ratio * 100).toFixed(0) + '%';
      [...pieces.children].forEach((b, i) => {
        const m = i ? robots[i] : shooterCenter();
        b.style.left = m.x / 9.6 + '%';
        b.style.top = m.y / 5.2 + '%';
      });
      $('[data-sub]').disabled = robots.length <= 2;
      $('[data-add]').disabled = robots.length >= 6;
      $('.player-count span').textContent = t('防守 ', 'Defense ') + (robots.length - 2);
      updateStatus();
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
      const overlaps = robots.some(
        (other, j) => j !== i && Math.hypot(other.x - x, other.y - y) < (i === 0 || j === 0 ? 79 : 49)
      );
      if (overlaps) return;
      robots[i] = { x, y };
      update();
    }
    function controls() {
      pieces.replaceChildren();
      robots.forEach((p, i) => {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = 'robot-handle';
        const desc = t(...names[Math.min(i, 2)]) + (i >= 2 ? ' ' + (i - 1) : '');
        label(node, desc + t('，拖动或按方向键移动', ' · Drag or move with arrow keys'));
        let drag = null;
        node.onpointerdown = (e) => {
          if (e.button !== 0) return;
          if (e.pointerType === 'mouse') e.preventDefault();
          node.setPointerCapture(e.pointerId);
          const [u, v] = xy(e);
          drag = [robots[i].x - u, robots[i].y - v, e.pointerId];
          node.classList.add('moving');
        };
        node.onpointermove = (e) => {
          if (!drag || drag[2] !== e.pointerId) return;
          const [u, v] = xy(e);
          move(i, u + drag[0], v + drag[1]);
        };
        node.onlostpointercapture = () => {
          node.classList.remove('moving');
          drag = null;
        };
        node.onkeydown = (e) => {
          const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
          if (!dir) return;
          e.preventDefault();
          const n = e.shiftKey ? 24 : 7;
          move(i, robots[i].x + n * dir[0], robots[i].y + n * dir[1]);
        };
        pieces.append(node);
      });
      update();
    }
    function reset() {
      robots = initial.map(([x, y]) => ({ x, y }));
      manual = null;
      controls();
    }
    function shoot() {
      if (shot || !active) return;
      shot = { from: performance.now(), ms: theme.matches ? 1 : Math.max(270, end.range * 0.91) };
      finished = '';
      updateStatus();
      draw();
    }
    function pause() {
      cancelAnimationFrame(raf);
      if (shot) {
        shot = null;
        updateStatus();
        draw();
      }
    }
    surface.addEventListener('click', (e) => {
      if (e.target !== canvas) return;
      const [x, y] = xy(e);
      if (x <= start().x) return;
      manual = clamp(start().y + ((y - start().y) * (goal - start().x)) / (x - start().x), a, b);
      update();
    });
    $('[data-best]').onclick = () => {
      manual = null;
      update();
    };
    tap($('[data-shoot]'), shoot);
    $('[data-reset]').onclick = reset;
    $('[data-add]').onclick = () => {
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
    $('[data-sub]').onclick = () => {
      if (robots.length > 2) robots.pop();
      controls();
    };
    function translate() {
      label($('[data-sub]'), t('移除防守队员', 'Remove defender'));
      label($('[data-add]'), t('增加防守队员', 'Add defender'));
      label($('[data-reset]'), t('恢复初始站位', 'Reset positions'));
      label(canvas, t('射门路线和球门空当', 'Shot trajectory and openings'));
      const labels = [t('射手', 'Striker'), t('门将', 'Keeper'), t('防守', 'Defense')];
      box.querySelectorAll('.pitch-legend span').forEach((item, i) => (item.textContent = labels[i]));
      const measurements = box.querySelectorAll('.analyses small');
      measurements[0].textContent = t('最大空当角度', 'Widest angle');
      measurements[1].textContent = t('可用门宽占比', 'Open goal width');
      $('[data-best]').textContent = t('自动瞄准', 'Auto aim');
      $('[data-shoot]').innerHTML = icon('target') + t('射门', 'Shoot');
      $('.studio-help').textContent = t(
        '拖动场上机器人，或选中后按方向键移动。点击射手前方可手动瞄准，绿色扇形是可直射区域。此处用静态圆形障碍做几何演示。',
        'Drag the robots or focus one and use the arrows. Tap ahead of the striker to aim. Green wedges show clear shots in this static disk model.'
      );
      controls();
    }
    reset();
    return {
      translate,
      active(value) {
        active = value;
        if (!value) pause();
        else draw();
      },
      pause,
    };
  });
})();
