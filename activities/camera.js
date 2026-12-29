// A small three-plane virtual camera. It never requests device camera permissions.
'use strict';
LifeStudio.register('camera', (box, { t, label, icon, clamp, tap }) => {
  const q = (s) => box.querySelector(s);
  q('.toolbar').innerHTML = ['pause', 'grid', 'reset']
    .map((k) => '<button type="button" class="tool-ico" data-cam="' + k + '">' + icon(k) + '</button>')
    .join('');
  q('.workspace').innerHTML = `
    <div class="camera-body">
      <div class="viewfinder">
        <canvas class="view" width="1080" height="600" role="img"></canvas>
        <div class="thirds" aria-hidden="true"></div>
        <div class="focus-frame" aria-hidden="true"></div>
        <div class="exif"><span></span><span></span></div>
        <div class="developing"></div>
      </div>
      <div class="film-tools">
        <div class="focus-choices studio-tabs"><button data-plane="0"></button><button data-plane="1"></button><button data-plane="2"></button></div>
        <button class="shutter" type="button"></button>
        <div class="camera-mode"></div>
        <div class="print-tools" hidden>
          <button type="button" class="retake"></button>
          <a download="West-Lake.jpg" class="save-photo">${icon('save')}<span></span></a>
        </div>
      </div>
    </div>
    <div class="exposure"></div>
    <p class="studio-help"></p>`;
  const view = q('.view'),
    g = view.getContext('2d', { alpha: false }),
    sight = q('.focus-frame');
  const width = view.width,
    height = view.height;
  function surface(w = width, h = height) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
  }
  const background = surface(),
    boat = surface(),
    spindle = surface(),
    wheel = surface(420, 420);
  const motion = surface(420, 420),
    reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const picture = new Image();
  const settings = [
    {
      key: 'focal',
      title: ['焦距', 'Focal length'],
      values: [24, 28, 35, 40, 50, 58, 70, 85],
      initial: 2,
      display: (v) => v + ' mm',
    },
    {
      key: 'aperture',
      title: ['光圈', 'Aperture'],
      values: [1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16, 22],
      initial: 3,
      display: (v) => 'ƒ/' + v,
    },
    {
      key: 'shutter',
      title: ['快门', 'Shutter'],
      values: [4, 8, 15, 30, 60, 125, 250, 500, 1000, 2000],
      initial: 5,
      display: (v) => '1/' + v + ' s',
    },
  ];
  const planes = [
    ['风车', 'Pinwheel'],
    ['游船', 'Boat'],
    ['远山', 'Hills'],
  ];
  const distance = [900, 12000, 750000];
  const setup = {};
  const focusButtons = [...box.querySelectorAll('[data-plane]')];
  const pauseButton = q('[data-cam=pause]'),
    gridButton = q('[data-cam=grid]'),
    resetButton = q('[data-cam=reset]');
  let active = false,
    paused = reduced.matches,
    focus = 0,
    showGrid = true,
    frozen = false,
    visible = true;
  let time = 0,
    raf = 0,
    last = 0,
    badPhoto = false,
    url = '',
    phase = '',
    drag,
    scale = 1,
    panX = 0.54,
    panY = 0.49;
  let axle,
    craft,
    far,
    dirty = true,
    ready = false,
    flashTimer;
  const labelOf = (k) => settings.find((s) => s.key === k).display(setup[k]);
  for (const spec of settings) {
    const item = document.createElement('label');
    item.innerHTML = '<span></span><output></output><input type="range" min="0" step="1">';
    q('.exposure').append(item);
    spec.range = item.querySelector('input');
    spec.range.max = spec.values.length - 1;
    spec.range.id = 'cam-' + spec.key;
    spec.label = item.querySelector('span');
    spec.out = item.querySelector('output');
    spec.range.oninput = () => {
      setup[spec.key] = spec.values[+spec.range.value];
      refresh();
    };
  }

  function previewAsset() {
    const state = WestLake.state();
    const id = state.season + '-' + state.scene;
    if (phase === id) return;
    phase = id;
    const next = './assets/seasons/' + id + '-1774.webp';
    picture.onload = () => {
      ready = true;
      dirty = true;
      q('.shutter').disabled = false;
      request();
    };
    q('.shutter').disabled = true;
    picture.onerror = () => {
      ready = false;
      phase = '';
      q('.studio-help').textContent = t(
        '场景加载失败，请点重置重试。',
        'Scene unavailable. Use Reset to retry.'
      );
    };
    picture.src = next;
  }
  function pose() {
    scale = setup.focal / 24;
    // Physical frame is 36 mm across. Clamp panning so no blank area is exposed.
    panX = clamp(panX, 0.45 / scale, 1 - 0.45 / scale);
    panY = clamp(panY, 0.5 / scale, 1 - 0.5 / scale);
    const map = (x, y) => [width / 2 + (x - panX) * 1200 * scale, height / 2 + (y - panY) * 600 * scale];
    axle = map(0.427, 0.438);
    craft = map(0.609 + 0.057 * Math.sin(time * 0.37), 0.655);
    far = map(0.687, 0.287);
  }
  function centered(which) {
    const x = [0.427, 0.609 + 0.057 * Math.sin(time * 0.37), 0.687][which];
    const y = [0.438, 0.59, 0.287][which];
    // Favor the chosen subject as the lens gets longer.
    const k = clamp((setup.focal - 35) / 35, 0, 1);
    panX = 0.53 + (x - 0.53) * k;
    panY = 0.5 + (y - 0.5) * k;
  }
  function circleOfConfusion(i) {
    const f = setup.focal,
      s = distance[focus],
      z = distance[i];
    return (((f * f * Math.abs(z - s)) / (setup.aperture * z * (s - f))) * width) / 36;
  }
  const pyramid = [];
  function scaled(img, step, w, h) {
    const buffer = pyramid[step] || (pyramid[step] = surface(w, h));
    if (buffer.width !== w || buffer.height !== h) {
      buffer.width = w;
      buffer.height = h;
    }
    const ctx = buffer.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, 0, 0, w, h);
    return buffer;
  }
  function compose(ctx, img, blur, x = 0, y = 0, w = width, h = height) {
    if (blur < 0.45) {
      ctx.drawImage(img, x, y, w, h);
      return;
    }
    ctx.save();
    if ('filter' in ctx) {
      ctx.filter = 'blur(' + Math.min(32, blur).toFixed(2) + 'px)';
      ctx.drawImage(img, x, y, w, h);
    } else {
      // Successive down- and upsampling avoids sparse point samples on WebKit.
      const resolution = Math.min(42, Math.max(1.5, blur * 1.75));
      let step = 0,
        layer = img;
      for (let zoom = 2; zoom < resolution; zoom *= 2) {
        layer = scaled(layer, step++, Math.ceil(w / zoom), Math.ceil(h / zoom));
      }
      for (let zoom = resolution; zoom >= 1.5; zoom /= 2) {
        layer = scaled(layer, step++, Math.ceil(w / zoom), Math.ceil(h / zoom));
      }
      ctx.drawImage(layer, x, y, w, h);
    }
    ctx.restore();
  }

  function blades() {
    const c = wheel.getContext('2d');
    c.clearRect(0, 0, 420, 420);
    c.save();
    c.translate(210, 210);
    const palette = [
      ['#fe6235', '#f49945', '#93283a'],
      ['#27a39a', '#96e3d4', '#0c4d63'],
      ['#f19d26', '#ffe393', '#aa4e1a'],
      ['#e83156', '#ff9098', '#8c1d49'],
    ];
    c.lineJoin = 'round';
    for (let i = 0; i < 4; i++) {
      const colors = palette[i],
        paint = c.createLinearGradient(-165, -130, 18, 10);
      paint.addColorStop(0, colors[1]);
      paint.addColorStop(0.56, colors[0]);
      paint.addColorStop(1, colors[2]);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(-139, -139);
      c.lineTo(82, -139);
      c.bezierCurveTo(39, -116, 23, -63, 0, 0);
      c.closePath();
      c.fillStyle = paint;
      c.fill();
      c.strokeStyle = '#fffff070';
      c.lineWidth = 1.8;
      c.stroke();
      c.beginPath();
      c.moveTo(-139, -139);
      c.quadraticCurveTo(14, -135, 0, 0);
      c.closePath();
      c.fillStyle = colors[2] + 'a8';
      c.fill();
      c.beginPath();
      c.moveTo(-139, -139);
      c.lineTo(0, 0);
      c.stroke();
      c.rotate(Math.PI / 2);
    }
    c.restore();
  }
  blades();
  function staticLayers() {
    const ctx = background.getContext('2d');
    const w = 1200 * scale,
      h = 600 * scale;
    ctx.fillStyle = phase.endsWith('dark') || phase.endsWith('dusk') ? '#183553' : '#cfe0e6';
    ctx.fillRect(0, 0, width, height);
    const x = width / 2 - panX * w,
      y = height / 2 - panY * h;
    const blur = circleOfConfusion(2) * 0.26;
    // Crop a padded region before applying defocus, even at the longest focal length.
    const pad = 72;
    const tmp = surface(width + 2 * pad, height + 2 * pad);
    const tg = tmp.getContext('2d');
    tg.drawImage(picture, x + pad, y + pad, w, h);
    ctx.drawImage(tmp, -pad, -pad);
    compose(ctx, tmp, blur, -pad, -pad, tmp.width, tmp.height);
    const pole = spindle.getContext('2d');
    pole.clearRect(0, 0, width, height);
    pole.save();
    pole.translate(...axle);
    pole.rotate(-0.085);
    const wood = pole.createLinearGradient(-5 * scale, 0, 5 * scale, 0);
    wood.addColorStop(0, '#7f4e31');
    wood.addColorStop(0.5, '#f4d6a3');
    wood.addColorStop(1, '#844d26');
    pole.fillStyle = wood;
    pole.fillRect(-5 * scale, 0, 10 * scale, 1250);
    pole.restore();
    dirty = false;
  }
  function movingLayers() {
    const layer = boat.getContext('2d');
    layer.clearRect(0, 0, width, height);
    const lit = phase.endsWith('dark') || phase.endsWith('dusk');
    const point = craft;
    const d = 210 * scale;
    if (point[0] + d > 0 && point[0] - d < width && point[1] + d * 0.2 > 0 && point[1] - d * 0.43 < height) {
      LakeDrawing.boat(layer, ...point, d, time, lit, 0.68, Math.cos(time * 0.37) > 0 ? 1 : -1);
      compose(g, boat, circleOfConfusion(1) * 0.26);
    }
    const near = circleOfConfusion(0) * 0.26;
    compose(g, spindle, near);
    const c = motion.getContext('2d');
    c.clearRect(0, 0, 420, 420);
    const omega = 9.8;
    const arc = omega / setup.shutter;
    const samples = Math.min(48, Math.max(1, Math.ceil(arc * 24)));
    c.save();
    c.translate(210, 210);
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 1 / samples;
    for (let i = 0; i < samples; i++) {
      c.save();
      c.rotate(time * omega + 0.4 + arc * ((i + 0.5) / samples - 0.5));
      c.drawImage(wheel, -210, -210);
      c.restore();
    }
    c.restore();
    const metal = c.createRadialGradient(205, 203, 2, 210, 210, 17);
    metal.addColorStop(0, '#fffbdb');
    metal.addColorStop(0.45, '#ffd799');
    metal.addColorStop(0.8, '#93511b');
    metal.addColorStop(1, '#602b19');
    c.fillStyle = metal;
    c.beginPath();
    c.arc(210, 210, 17, 0, Math.PI * 2);
    c.fill();
    const radius = 85 * scale;
    compose(g, motion, near, axle[0] - radius, axle[1] - radius, radius * 2, radius * 2);
  }
  function draw() {
    if (!ready || frozen) return;
    pose();
    if (dirty) staticLayers();
    g.drawImage(background, 0, 0);
    movingLayers();
    const [x, y] = [axle, [craft[0], craft[1] - 36 * scale], far][focus];
    sight.style.left = clamp((x / width) * 100, 6, 94) + '%';
    sight.style.top = clamp((y / height) * 100, 10, 90) + '%';
  }
  function request() {
    if (!raf && active && visible && !document.hidden && !frozen) raf = requestAnimationFrame(step);
  }
  function step(now) {
    raf = 0;
    if (!active || !visible || frozen || document.hidden) return;
    if (now - last < 1000 / 28 && !dirty && !paused) {
      request();
      return;
    }
    if (!paused) time += Math.min(0.06, Math.max(0, (now - last) / 1000));
    last = now;
    draw();
    if (!paused && ready) request();
  }
  function refresh() {
    for (const s of settings) {
      const val = labelOf(s.key);
      s.out.textContent = val;
      s.range.setAttribute('aria-valuetext', val);
    }
    focusButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(focus === i)));
    q('.exif span').textContent = [labelOf('focal'), labelOf('aperture'), labelOf('shutter')].join('   ');
    q('.exif span:last-child').textContent = t(...planes[focus]);
    dirty = true;
    request();
  }
  function reset() {
    for (const s of settings) {
      s.range.value = s.initial;
      setup[s.key] = s.values[s.initial];
    }
    time = 0;
    focus = 0;
    panX = 0.53;
    panY = 0.5;
    showGrid = true;
    refresh();
    translate();
  }
  function setFocus(i) {
    if (frozen) return;
    focus = i;
    centered(i);
    refresh();
  }
  function capture() {
    if (!ready || frozen) return;
    draw();
    frozen = true;
    box.classList.add('is-developed');
    q('.developing').classList.add('flash');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => q('.developing').classList.remove('flash'), 350);
    q('.shutter').hidden = q('.focus-choices').hidden = q('.camera-mode').hidden = true;
    q('.print-tools').hidden = false;
    for (const s of settings) s.range.disabled = true;
    for (const b of [pauseButton, gridButton, resetButton]) b.disabled = true;
    const link = q('.save-photo');
    link.removeAttribute('href');
    badPhoto = false;
    link.hidden = false;
    q('.retake').focus({ preventScroll: true });
    try {
      view.toBlob(
        (blob) => {
          if (!frozen) return;
          if (!blob) {
            badPhoto = true;
            translate();
            return;
          }
          if (url) URL.revokeObjectURL(url);
          url = URL.createObjectURL(blob);
          link.href = url;
          link.download =
            'West-Lake-' +
            phase +
            '-' +
            setup.focal +
            'mm-f' +
            setup.aperture +
            '-1_' +
            setup.shutter +
            '.jpg';
        },
        'image/jpeg',
        0.95
      );
    } catch {
      badPhoto = true;
    }
    translate();
  }
  function retake() {
    frozen = false;
    badPhoto = false;
    box.classList.remove('is-developed');
    q('.shutter').hidden = q('.focus-choices').hidden = q('.camera-mode').hidden = false;
    q('.print-tools').hidden = true;
    for (const s of settings) s.range.disabled = false;
    for (const b of [pauseButton, gridButton, resetButton]) b.disabled = false;
    if (url) {
      URL.revokeObjectURL(url);
      url = '';
    }
    q('.shutter').focus({ preventScroll: true });
    previewAsset();
    translate();
    request();
  }
  function translate() {
    for (const s of settings) {
      s.label.textContent = t(...s.title);
      s.range.setAttribute('aria-label', s.label.textContent);
    }
    focusButtons.forEach((b, i) => (b.textContent = t(...planes[i])));
    label(gridButton, t('构图网格', 'Composition grid'));
    gridButton.setAttribute('aria-pressed', String(showGrid));
    q('.thirds').hidden = !showGrid;
    pauseButton.innerHTML = icon(paused ? 'play' : 'pause');
    label(pauseButton, paused ? t('恢复运动', 'Resume movement') : t('暂停运动', 'Pause movement'));
    label(resetButton, t('重置参数', 'Reset camera'));
    label(q('.shutter'), t('按下快门', 'Take picture'));
    label(view, t('西湖取景器，轻点对焦，拖动构图', 'West Lake viewfinder. Tap to focus, drag to compose.'));
    q('.camera-mode').textContent = t('西湖 · 模拟取景', 'West Lake · Simulation');
    q('.retake').textContent = t('重拍', 'Retake');
    q('.save-photo span').textContent = t('保存照片', 'Save photo');
    q('.save-photo').hidden = badPhoto;
    q('.studio-help').textContent = badPhoto
      ? t('请使用线上版本保存照片。', 'Use the online version to save a photo.')
      : frozen
        ? t('已定格。可将照片保存到本机。', 'Capture ready. Save the photo on your device.')
        : t(
            '轻点画面选焦，拖动构图。试试用慢快门拍风车，或打开大光圈虚化远山。曝光亮度自动补偿。',
            'Tap to focus or drag to frame. Slow the shutter to blur the pinwheel, or open the aperture to soften the hills. Exposure is compensated.'
          );
    refresh();
  }
  view.addEventListener('pointerdown', (e) => {
    if (frozen || !ready || e.button !== 0) return;
    view.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, u: panX, v: panY, id: e.pointerId, moved: false };
  });
  view.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId || !view.hasPointerCapture(e.pointerId)) return;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5 && !drag.moved) return;
    drag.moved = true;
    panX = drag.u - ((e.clientX - drag.x) * 0.9) / (view.clientWidth * scale);
    panY = drag.v - (e.clientY - drag.y) / (view.clientHeight * scale);
    dirty = true;
    request();
  });
  view.addEventListener('pointerup', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moved && axle) {
      const r = view.getBoundingClientRect(),
        x = ((e.clientX - r.left) * width) / r.width,
        y = ((e.clientY - r.top) * height) / r.height;
      focus =
        Math.hypot(x - axle[0], y - axle[1]) < 88 * scale
          ? 0
          : Math.abs(x - craft[0]) < 125 * scale && Math.abs(y - craft[1] + 36 * scale) < 58 * scale
            ? 1
            : 2;
      refresh();
    }
    drag = null;
  });
  view.onpointercancel = () => {
    drag = null;
  };
  focusButtons.forEach((b, i) => (b.onclick = () => setFocus(i)));
  tap(q('.shutter'), capture);
  q('.retake').onclick = retake;
  pauseButton.onclick = () => {
    paused = !paused;
    translate();
  };
  gridButton.onclick = () => {
    showGrid = !showGrid;
    translate();
  };
  resetButton.onclick = () => {
    reset();
    previewAsset();
    request();
  };
  for (const s of settings)
    if (s.key === 'focal')
      s.range.addEventListener('input', () => {
        centered(focus);
        dirty = true;
        request();
      });
  const observer = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    request();
  });
  observer.observe(box);
  document.addEventListener('lakechange', () => {
    if (active && !frozen) previewAsset();
  });
  document.addEventListener('visibilitychange', request);
  reset();
  return {
    translate,
    active(value) {
      active = value;
      if (active) {
        previewAsset();
        request();
      } else {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    resize: request,
    pause() {
      if (active && !frozen) {
        paused = true;
        translate();
      }
    },
  };
});
