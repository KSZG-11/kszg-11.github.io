// Pitch classes are octave-independent. Frets and finger numbers run low E to high E.
(() => {
  'use strict';
  const el = document.getElementById('fretboard');
  const instrument = document.getElementById('instrument');
  const t = (cn, en) => (document.documentElement.lang === 'en' ? en : cn);
  const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const tuning = [40, 45, 50, 55, 59, 64];
  const kinds = {
    '': [0, 4, 7],
    m: [0, 3, 7],
    7: [0, 4, 7, 10],
    maj7: [0, 4, 7, 11],
    m7: [0, 3, 7, 10],
    sus4: [0, 5, 7],
    sus2: [0, 2, 7],
    dim: [0, 3, 6],
    aug: [0, 4, 8],
    6: [0, 4, 7, 9],
    m6: [0, 3, 7, 9],
    dim7: [0, 3, 6, 9],
    'm7♭5': [0, 3, 6, 10],
    add9: [0, 2, 4, 7],
  };
  const open = {
    C: ['x32010', '032010'],
    D: ['xx0232', '000132'],
    E: ['022100', '023100'],
    G: ['320003', '210003'],
    A: ['x02220', '001230'],
    F: ['133211', '134211'],
    Am: ['x02210', '002310'],
    Dm: ['xx0231', '000231'],
    Em: ['022000', '023000'],
    Cmaj7: ['x32000', '032000'],
    A7: ['x02020', '001020'],
    E7: ['020100', '020100'],
    D7: ['xx0212', '000213'],
    G7: ['320001', '320001'],
    Am7: ['x02010', '002010'],
    Em7: ['020000', '020000'],
    Asus2: ['x02200', '001200'],
    Dsus4: ['xx0233', '000134'],
    Dsus2: ['xx0230', '000130'],
  };
  const unique = (midi) => [...new Set(midi.map((n) => n % 12))];
  function recognize(midi) {
    const pcs = unique(midi);
    for (const root of pcs) {
      for (const [kind, intervals] of Object.entries(kinds)) {
        if (pcs.length === intervals.length && intervals.every((d) => pcs.includes((d + root) % 12))) {
          return { name: names[root] + kind, root, pcs: intervals.map((d) => (root + d) % 12) };
        }
      }
    }
  }
  const voicings = new Map();
  function fingering(chord) {
    if (voicings.has(chord.name)) return voicings.get(chord.name);
    const known = open[chord.name];
    if (known) return known[0].split('').map((v, i) => [v === 'x' ? -1 : Number(v), Number(known[1][i])]);
    // Search compact root-position voicings. Only adjacent sounding strings, at
    // most four fingers and one straight index barre, spanning at most four frets.
    let best,
      cost = Infinity;
    const allowed = chord.pcs;
    function consider(frets) {
      const actual = frets.map((n, i) => (n >= 0 ? (tuning[i] + n) % 12 : -1)).filter((n) => n >= 0);
      if (actual[0] !== chord.root || new Set(actual).size !== allowed.length) return;
      const positives = frets.filter((n) => n > 0);
      const start = Math.min(...positives),
        end = Math.max(...positives);
      if (end - start > 3) return;
      const indices = frets
        .map((_, i) => i)
        .filter((i) => frets[i] > 0)
        .sort((a, b) => frets[a] - frets[b]);
      const first = frets.indexOf(start),
        last = frets.lastIndexOf(start);
      const barre = first >= 0 && last > first && frets.slice(first, last + 1).every((f) => f >= start);
      const fingers = frets.map(() => 0);
      let used = 0;
      for (const i of indices) fingers[i] = barre && frets[i] === start && used ? 1 : ++used;
      if (used > 4) return;
      const rank =
        (6 - actual.length) * 1.65 + end * 0.42 + (end - start) * 0.5 + used * 0.42 + (barre ? 0.32 : 0);
      if (rank < cost) {
        cost = rank;
        best = frets.map((f, i) => [f, fingers[i]]);
      }
    }
    for (let start = 1; start <= 9; start++) {
      const options = tuning.map((n) =>
        [0, start, start + 1, start + 2, start + 3].filter((f) => allowed.includes((n + f) % 12))
      );
      function walk(frets) {
        if (frets.length === 6) {
          consider(frets);
          return;
        }
        const i = frets.length;
        if (i < 3 && frets.every((f) => f === -1)) walk([...frets, -1]);
        for (const f of options[i]) walk([...frets, f]);
      }
      walk([]);
    }
    voicings.set(chord.name, best);
    return best;
  }

  el.innerHTML =
    '<div class="neck-head"><div><span class="fret-kicker"></span><strong class="chord-name"></strong></div><button class="pluck-chord" type="button"><svg viewBox="0 0 24 24" aria-hidden="true" class="icon"><path d="m7 4 13 8-13 8Z" fill="currentColor"/></svg><span></span></button></div>' +
    '<div class="neck" role="group"></div><div class="chord-foot"><span class="neck-tip"></span><div class="chord-choices"></div></div>';
  const neck = el.querySelector('.neck'),
    choices = el.querySelector('.chord-choices');
  const chordButton = el.querySelector('.pluck-chord');
  let selected = recognize([60, 64, 67]),
    view = 'example',
    last = [],
    current = [],
    single = [],
    pluckable = [];
  const numbers = document.createElement('div');
  numbers.className = 'fret-numbers';
  let flashTimer;
  function resetFlash() {
    clearTimeout(flashTimer);
    instrument.querySelectorAll('.pluck-flash').forEach((k) => k.classList.remove('pluck-flash'));
  }
  function pluck(notes) {
    if (!notes.length) return;
    instrument.dispatchEvent(new CustomEvent('pluck', { detail: notes }));
    // The guitar can sound below the current keyboard range. Show the equivalent
    // pitch classes in its first octave, independently of the keys being held.
    resetFlash();
    const keys = instrument.querySelectorAll('.keybed button');
    for (const pc of unique(notes)) keys[pc]?.classList.add('pluck-flash');
    flashTimer = setTimeout(resetFlash, 730);
  }
  document.addEventListener('interestchange', resetFlash);
  document.addEventListener('studio-interrupt', resetFlash);
  const rows = tuning.map((n, i) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'g-string';
    row.style.setProperty('--gauge', 1.05 + (5 - i) * 0.32 + 'px');
    row.addEventListener('click', () => {
      if (!Number.isFinite(+row.dataset.tone)) return;
      pluck([+row.dataset.tone]);
      row.classList.remove('vibrate');
      void row.offsetWidth;
      row.classList.add('vibrate');
    });
    return row;
  });
  neck.append(numbers, ...rows.slice().reverse());
  for (const title of ['C', 'G', 'Am', 'F', 'D', 'Em']) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = title;
    b.onclick = () => {
      const spec = open[title][0];
      const chord = recognize([...spec].flatMap((f, i) => (f === 'x' ? [] : [tuning[i] + Number(f)])));
      selected = chord;
      view = 'example';
      current = [];
      last = [];
      draw();
    };
    choices.append(b);
  }
  function draw() {
    const mode = {
      example: t('示例和弦', 'Example'),
      live: t('当前和弦', 'Playing'),
      last: t('上次和弦', 'Last chord'),
      notes: t('琴音位置', 'Notes'),
    };
    let shape = selected ? fingering(selected) : null;
    const pitches = selected ? selected.pcs : single;
    const ordered = pitches.map((i) => names[i]).join(' · ');
    el.querySelector('.fret-kicker').textContent = mode[view];
    el.querySelector('.chord-name').textContent = selected ? selected.name : ordered;
    if (selected) el.querySelector('.chord-name').title = ordered;
    else el.querySelector('.chord-name').removeAttribute('title');
    for (const b of choices.children)
      b.setAttribute('aria-pressed', String(b.textContent === selected?.name));
    const base = shape ? Math.max(1, Math.max(...shape.map((s) => s[0])) - 4) : 1;
    numbers.replaceChildren();
    for (let i = 0; i < 5; i++) {
      const n = document.createElement('span');
      n.textContent = base + i;
      numbers.append(n);
    }
    neck.classList.toggle('open-position', base === 1);
    pluckable = [];
    rows.forEach((row, i) => {
      const frets = shape
        ? [shape[i][0]]
        : Array.from({ length: 6 }, (_, f) => f).filter((f) => pitches.includes((tuning[i] + f) % 12));
      const fret = frets[0] ?? -1;
      row.replaceChildren();
      const left = document.createElement('span'),
        right = document.createElement('span');
      left.textContent = fret < 0 ? '×' : fret === 0 ? '○' : names[tuning[i] % 12];
      left.className = 'string-label';
      right.className = 'string-tone';
      row.disabled = fret < 0;
      if (fret >= 0) {
        const tone = tuning[i] + fret;
        row.dataset.tone = tone;
        pluckable.push(tone);
        right.textContent = names[tone % 12];
      } else delete row.dataset.tone;
      row.setAttribute(
        'aria-label',
        t('第 ' + (6 - i) + ' 弦', 'String ' + (6 - i)) +
          ' · ' +
          (fret < 0
            ? t('不弹', 'mute')
            : fret === 0
              ? t('空弦', 'open')
              : t('第 ' + fret + ' 品', 'fret ' + fret)) +
          ' ' +
          right.textContent
      );
      row.append(left, right);
      for (const f of frets.filter((n) => n > 0)) {
        const mark = document.createElement('span');
        mark.className = 'finger';
        mark.style.setProperty('--col', f - base);
        mark.textContent = shape ? shape[i][1] : names[(tuning[i] + f) % 12];
        row.append(mark);
      }
    });
    chordButton.disabled = !shape;
    chordButton.querySelector('span').textContent = t('听吉他和弦', 'Play voicing');
    neck.setAttribute(
      'aria-label',
      t('标准调弦吉他指板，按弦可试听', 'Guitar in standard tuning. Tap a string to hear it.')
    );
    el.querySelector('.neck-tip').textContent = shape
      ? t(
          '弹和弦看指法，拨弦看同名琴键。1–4 对应食指至小指，○ 空弦，× 不弹。',
          'Play a chord or tap strings to see matching keys. 1–4 indicate fingers, ○ open, × mute.'
        )
      : t(
          '圆点标出同名音。试着一起按下 C、E、G 三个音。',
          'Dots show matching notes. Try playing C, E and G together.'
        );
  }
  chordButton.onclick = () => pluck(pluckable);
  instrument.addEventListener('notes', (e) => {
    const keys = e.detail.midi;
    if (keys.join(',') === current.join(',')) return;
    const pressed = keys.some((k) => !current.includes(k));
    current = keys;
    const chord = recognize(keys);
    if (chord) {
      selected = chord;
      last = keys;
      view = 'live';
    } else if (!pressed && last.length) {
      view = 'last';
    } else if (keys.length) {
      selected = null;
      last = [];
      single = unique(keys);
      view = 'notes';
    } else {
      selected = recognize([60, 64, 67]);
      view = 'example';
    }
    draw();
  });
  document.addEventListener('languagechange', draw);
  draw();
})();
