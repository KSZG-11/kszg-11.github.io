(() => {
  'use strict';

  // One voice per physical key. All sounds originate from a visitor's live input.
  // The main instrument uses Web Audio. No microphone or automatic playback.
  const panel = document.querySelector('#instrument');
  const bed = panel.querySelector('.keybed');
  const register = panel.querySelector('.range-label');
  const volume = panel.querySelector('#volume');
  const mute = panel.querySelector('.silent');
  const sustain = panel.querySelector('.sustain');
  const display = panel.querySelector('.notes-readout');
  const notice = panel.querySelector('.audio-notice');
  const stage = document.querySelector('#piano-stage');
  const pianoMount = document.querySelector('#piano-mount');
  const guitarMount = document.querySelector('#guitar-mount');
  let mount = pianoMount;
  const expand = panel.querySelector('.focus-keyboard');
  const shrink = panel.querySelector('.exit-keyboard');
  const down = panel.querySelector('[data-shift="-1"]');
  const up = panel.querySelector('[data-shift="1"]');
  const mobile = matchMedia('(max-width: 640px)');
  const labels = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  // Two rows of a QWERTY keyboard. Black keys are in the gaps between the white keys.
  const layout = 'ZSXDCVGBHNJMQ2W3ER5T6Y7UI'.split('');
  const codeOf = char => (/\d/.test(char) ? 'Digit' : 'Key') + char;
  const codes = new Map(layout.map((char, index) => [codeOf(char), index]));
  const contacts = new Map();
  const voices = new Map();
  const plucks = new Set();
  const pcmTails = new Map();
  bed.tabIndex = -1;
  let keys = [];
  let octave = 4;
  let enabled = false;
  let latched = false;
  let space = false;
  let muted = false;
  let context, output, mix, felt;
  const name = i => labels[i % 12] + (octave + Math.floor(i / 12));
  const text = (zh, en) => document.documentElement.lang === 'en' ? en : zh;

  function setVolume() {
    const value = Number(volume.value);
    const off = muted || value === 0;
    mute.setAttribute('aria-pressed', String(off));
    volume.setAttribute('aria-valuetext', value + '%');
    const level = off ? 0 : .87 * (value / 100) ** 1.2;
    if (off) for (const stop of pcmTails.values()) stop();
    if (context) output.gain.setTargetAtTime(level, context.currentTime, .014);
    for (const voice of voices.values()) {
      if (voice.note) {
        voice.note.muted = off;
        voice.note.volume = level * voice.velocity;
      }
    }
  }

  function noise(seconds, decay) {
    const count = Math.ceil(context.sampleRate * seconds);
    const buffer = context.createBuffer(1, count, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < count; i++) samples[i] = (2 * Math.random() - 1) * Math.exp(-i / count * decay);
    return buffer;
  }

  function audio() {
    if (!context) {
      const Engine = window.AudioContext || window.webkitAudioContext;
      if (!Engine) throw new Error('No Web Audio');
      context = new Engine({latencyHint: 'interactive'});
      mix = context.createGain();
      output = context.createGain();
      const limit = context.createDynamicsCompressor();
      limit.threshold.value = -14;
      limit.knee.value = 12;
      limit.ratio.value = 5;
      limit.attack.value = .002;
      limit.release.value = .19;
      mix.connect(limit);
      // A quiet, short soundboard tail links notes without obscuring their attack.
      const room = context.createConvolver();
      room.buffer = noise(.75, 6.5);
      const wet = context.createGain();
      wet.gain.value = .105;
      mix.connect(room).connect(wet).connect(limit);
      limit.connect(output).connect(context.destination);
      felt = noise(.05, 6);
      setVolume();
    }
    if (context.state !== 'running') {
      context.resume().then(() => { notice.hidden = context.state === 'running'; })
        .catch(() => { notice.hidden = false; });
    }
    return context;
  }

  // Media-element fallback for browsers without Web Audio. Three isolated, locally
  // synthesized tones keep playback rates between 0.5 and 2 across the key range.
  // These files load only when this fallback is needed, on a key press.
  function playPCM(index, midi, velocity) {
    const [key, center] = midi < 60 ? ['c3', 48] : midi < 82 ? ['a4', 69] : ['e6', 88];
    pcmTails.get(index)?.();
    const note = new Audio('assets/key-' + key + '.wav');
    note.preservesPitch = false;
    if ('webkitPreservesPitch' in note) note.webkitPreservesPitch = false;
    note.defaultPlaybackRate = note.playbackRate = 2 ** ((midi - center) / 12);
    const voice = {note, velocity};
    voices.set(index, voice);
    setVolume();
    function finish() {
      if (voices.get(index) === voice) {
        voices.delete(index);
        paint();
      }
    }
    note.onended = finish;
    note.play().then(() => { notice.hidden = true; }).catch(() => {
      if (voices.get(index) === voice) notice.hidden = false;
      finish();
    });
  }

  function strike(index, velocity) {
    const midi = 12 * (octave + 1) + index;
    const fundamental = 440 * 2 ** ((midi - 69) / 12);
    if (!window.AudioContext && !window.webkitAudioContext) {
      playPCM(index, midi, velocity);
      return;
    }
    const ctx = audio();
    const t = ctx.currentTime;
    const bus = ctx.createGain();
    const nodes = [];
    bus.connect(mix);
    const voice = {bus, nodes};
    const level = .20 * velocity * Math.min(1.15, (290 / fundamental) ** .15);
    const tail = Math.min(12, 7.2 * (262 / fundamental) ** .4);
    const brightness = Math.min(1.08, (460 / fundamental) ** .27) * (.45 + velocity * .55);
    // Stiff strings have slightly stretched partials. Upper partials fade sooner.
    const stiffness = .00014 * (1 + (fundamental / 950) ** 1.8);
    const harmonics = [1, .54, .29, .17, .105, .07, .04, .029, .02, .013, .009, .006];
    function string(frequency, gain, seconds, detune) {
      const osc = ctx.createOscillator();
      const envelope = ctx.createGain();
      osc.frequency.value = frequency;
      osc.detune.value = detune;
      envelope.gain.setValueAtTime(0, t);
      envelope.gain.linearRampToValueAtTime(gain, t + .004);
      envelope.gain.exponentialRampToValueAtTime(gain * .69, t + .08);
      envelope.gain.exponentialRampToValueAtTime(gain * .001, t + seconds);
      osc.connect(envelope).connect(bus);
      osc.start(t);
      osc.stop(t + seconds + .01);
      nodes.push(osc);
    }
    harmonics.forEach((weight, n) => {
      const k = n + 1;
      const f = fundamental * k * Math.sqrt((1 + stiffness * k * k) / (1 + stiffness));
      if (f > Math.min(13500, ctx.sampleRate * .45)) return;
      const a = level * weight * (n ? brightness : 1);
      const length = tail / (1 + n * .51);
      string(f, a * (k < 4 ? .68 : 1), length, 0);
      if (k < 4) string(f, a * .32, length * .92, k === 2 ? -2.7 : 1.8);
    });
    const hammer = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const impact = ctx.createGain();
    filter.type = 'bandpass';
    filter.frequency.value = Math.min(5500, 1250 + fundamental * 1.6);
    filter.Q.value = .65;
    hammer.buffer = felt;
    impact.gain.value = level * .22;
    hammer.connect(filter).connect(impact).connect(bus);
    hammer.start(t);
    nodes.push(hammer);
    nodes[0].onended = () => {
      bus.disconnect();
      if (voices.get(index) === voice) {
        voices.delete(index);
        paint();
      }
    };
    voices.set(index, voice);
  }

  function damp(index, fast = false) {
    const voice = voices.get(index);
    if (!voice) return;
    voices.delete(index);
    if (voice.note) {
      const note = voice.note;
      if (fast) {
        note.pause();
      } else {
        // On a cold cache the visitor can release before a sample has arrived.
        // Fade only after sound starts. Cancel stale taps, blur and retriggers.
        let steps = 9;
        const until = performance.now() + 2500;
        const stop = () => {
          clearInterval(fade);
          note.pause();
          pcmTails.delete(index);
        };
        const fade = setInterval(() => {
          if (note.ended || note.error || performance.now() > until) return stop();
          if (note.currentTime < .04) return;
          note.volume *= .65;
          if (--steps <= 0) stop();
        }, 16);
        pcmTails.set(index, stop);
      }
      return;
    }
    const t = context.currentTime;
    voice.bus.gain.setTargetAtTime(0, t, fast ? .009 : .035);
    for (const node of voice.nodes) node.stop(t + (fast ? .06 : .21));
  }

  function paint() {
    const active = new Set(contacts.values());
    const names = [];
    keys.forEach((button, index) => {
      const pressed = active.has(index);
      button.classList.toggle('down', pressed);
      button.classList.toggle('held', !pressed && voices.has(index));
      if (pressed) names.push(name(index));
    });
    sustain.setAttribute('aria-pressed', String(latched || space));
    display.textContent = names.slice(0, 5).join(' · ') + (names.length > 5 ? ' +' + (names.length - 5) : '');
    const sounding = new Set([...active, ...voices.keys()].filter(i => i >= 0 && i < keys.length));
    const base = 12 * (octave + 1);
    panel.dispatchEvent(new CustomEvent('notes', {
      detail: {base, midi: [...sounding].map(i => base + i).sort((a,b) => a-b)}
    }));
  }

  function pedal() {
    if (!latched && !space) {
      const active = new Set(contacts.values());
      for (const index of voices.keys()) if (!active.has(index)) damp(index);
    }
    paint();
  }

  function release(id) {
    if (!contacts.has(id)) return;
    const index = contacts.get(id);
    contacts.delete(id);
    if (!(latched || space) && !Array.from(contacts.values()).includes(index)) damp(index);
    paint();
  }

  function press(id, index, velocity = .85) {
    if (!enabled || index < 0 || index >= keys.length || contacts.get(id) === index) return;
    release(id);
    contacts.set(id, index);
    damp(index, true);
    try {
      strike(index, velocity);
    } catch {
      notice.hidden = false;
    }
    paint();
  }

  // Damped string synthesis. The visitor can pluck a string or sound one isolated voicing.
  function pluck(midi, level) {
    if (!window.AudioContext && !window.webkitAudioContext) {
      const index = -midi;
      damp(index,true);
      playPCM(index, midi, level);
      return;
    }
    const ctx = audio();
    const hz = 440 * 2 ** ((midi - 69) / 12);
    const period = ctx.sampleRate / hz - .5;
    const delay = Math.floor(period), fraction = period - delay;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 3.4), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    // Fractional-delay waveguide with an averaged, slightly lossy reflection.
    for (let n = 0; n < data.length; n++) {
      if (n < delay) data[n] = (Math.random() * 2 - 1) * .8;
      else {
        const sample = data[n-delay] * (1-fraction) + (data[n-delay-1] || 0) * fraction;
        data[n] = (sample + last) * .497;
        last = sample;
      }
    }
    const source = ctx.createBufferSource();
    const gain = ctx.createGain(), body = ctx.createBiquadFilter(), bass = ctx.createBiquadFilter();
    source.buffer = buffer;
    body.type = 'lowpass'; body.frequency.value = Math.min(5400, 1300 + 5 * hz);
    bass.type = 'highpass'; bass.frequency.value = 65;
    gain.gain.setValueAtTime(0,ctx.currentTime);
    gain.gain.linearRampToValueAtTime(.46 * level,ctx.currentTime+.004);
    gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+3.4);
    source.connect(bass).connect(body).connect(gain).connect(mix);
    source.onended = () => { plucks.delete(source); gain.disconnect(); };
    plucks.add(source);
    source.start();
  }
  panel.addEventListener('pluck', event => {
    if (!enabled) return;
    const notes = event.detail;
    try {
      for (const midi of notes) pluck(midi, notes.length === 1 ? .92 : .56);
    } catch { notice.hidden = false; }
  });

  function silence() {
    space = false;
    for (const node of plucks) node.stop();
    contacts.clear();
    for (const stop of pcmTails.values()) stop();
    for (const index of voices.keys()) damp(index, true);
    paint();
  }

  function updateLabels() {
    const max = keys.length - 1;
    register.textContent = name(0) + ' – ' + name(max);
    keys.forEach((key, index) => {
      key.querySelector('.note-name').textContent = name(index);
      const spoken = name(index).replace('♯', text(' 升号 ', ' sharp '));
      const description = spoken + text('，键盘 ', ', key ') + layout[index];
      key.setAttribute('aria-label', description);
      key.title = description;
    });
    down.disabled = octave === 2;
    up.disabled = octave === (mobile.matches ? 6 : 5);
  }

  function build() {
    silence();
    const count = mobile.matches ? 13 : 25;
    if (!mobile.matches) octave = Math.min(5, octave);
    let whites = 0;
    keys = Array.from({length: count}, (_, index) => {
      const button = document.createElement('button');
      const black = labels[index % 12].includes('♯');
      button.type = 'button';
      button.className = black ? 'ebony' : 'ivory';
      button.dataset.index = index;
      button.style.setProperty('--i', whites);
      if (!black) whites++;
      button.tabIndex = index === 0 ? 0 : -1;
      button.setAttribute('aria-keyshortcuts', layout[index]);
      const tone = document.createElement('span');
      tone.className = 'note-name';
      const shortcut = document.createElement('kbd');
      shortcut.textContent = layout[index];
      button.append(tone, shortcut);
      return button;
    });
    bed.style.setProperty('--whites', whites);
    bed.replaceChildren(...keys);
    updateLabels();
  }

  function shift(amount) {
    silence();
    octave = Math.max(2, Math.min(mobile.matches ? 6 : 5, octave + amount));
    updateLabels();
  }
  down.addEventListener('click', () => shift(-1));
  up.addEventListener('click', () => shift(1));
  volume.addEventListener('input', () => { muted = false; setVolume(); });
  mute.addEventListener('click', () => {
    if (!Number(volume.value)) { volume.value = 55; muted = false; }
    else muted = !muted;
    setVolume();
  });
  sustain.addEventListener('click', () => { latched = !latched; pedal(); });

  // Pointer capture keeps each finger independent, including when it slides off a key.
  function playPointer(event) {
    const node = document.elementFromPoint(event.clientX, event.clientY)?.closest('button[data-index]');
    const id = 'pointer' + event.pointerId;
    if (!node || !bed.contains(node)) { release(id); return; }
    const box = node.getBoundingClientRect();
    const velocity = .69 + .28 * (event.clientY - box.top) / box.height;
    press(id, Number(node.dataset.index), velocity);
  }
  bed.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    bed.setPointerCapture(event.pointerId);
    playPointer(event);
  });
  bed.addEventListener('pointermove', event => {
    if (bed.hasPointerCapture(event.pointerId)) playPointer(event);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    bed.addEventListener(type, event => {
      // Some touch browsers only unlock audio on a completed gesture.
      if (type === 'pointerup' && context?.state === 'suspended') {
        context.resume().catch(() => { notice.hidden = false; });
      }
      release('pointer' + event.pointerId);
    });
  }
  bed.addEventListener('contextmenu', event => event.preventDefault());
  bed.addEventListener('click', event => {
    const key = event.target.closest('button[data-index]');
    if (key && event.detail === 0) {
      const id = 'assist' + event.timeStamp;
      press(id, Number(key.dataset.index));
      setTimeout(() => release(id), 350);
    }
  });

  document.addEventListener('keydown', event => {
    if (!enabled || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target.matches('textarea,select,input:not([type="range"]),[contenteditable="true"]') || document.querySelector('#terminal[open]')) return;
    const bounds = panel.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= innerHeight) return;
    const i = codes.get(event.code);
    const keyIndex = keys.indexOf(target);
    if (keyIndex >= 0 && ['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const last = keys.length - 1;
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? last : Math.min(last, Math.max(0, keyIndex + delta));
      target.tabIndex = -1;
      keys[next].tabIndex = 0;
      keys[next].focus({preventScroll: true});
      return;
    }
    if (keyIndex >= 0 && event.code === 'Enter') {
      event.preventDefault();
      if (!event.repeat) press('Enter', keyIndex);
    } else if (i !== undefined && i < keys.length) {
      event.preventDefault();
      if (!event.repeat) {
        if (keyIndex < 0) bed.focus({preventScroll: true});
        press(event.code, i);
      }
    } else if (event.code === 'Space' &&
        (target.closest('[data-pick="piano"]') || !target.closest('a,button:not([data-index]),input'))) {
      event.preventDefault();
      if (!event.repeat) { space = true; pedal(); }
    }
  });
  document.addEventListener('keyup', event => {
    if (event.code === 'Space' && space) { space = false; pedal(); }
    release(event.code);
  });
  document.addEventListener('studio-interrupt', silence);
  window.addEventListener('blur', silence);
  document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); });
  window.addEventListener('pagehide', silence);
  document.addEventListener('languagechange', updateLabels);
  mobile.addEventListener('change', build);

  expand.hidden = !stage.showModal;
  expand.addEventListener('click', () => {
    silence();
    expand.hidden = true;
    shrink.hidden = false;
    stage.append(panel);
    stage.showModal();
    shrink.focus({preventScroll:true});
  });
  function closeStage() {
    if (stage.open) stage.close();
  }
  shrink.addEventListener('click', closeStage);
  stage.addEventListener('click', e => {
    if (e.target !== stage) return;
    const r = stage.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeStage();
  });
  stage.addEventListener('close', () => {
    silence();
    mount.append(panel);
    expand.hidden = false;
    shrink.hidden = true;
    if (enabled) expand.focus({preventScroll:true});
  });
  function setActive(topic) {
    silence();
    enabled = topic === 'piano' || topic === 'guitar';
    mount = topic === 'guitar' ? guitarMount : pianoMount;
    if (!stage.open && mount !== panel.parentElement) mount.append(panel);
    panel.classList.toggle('guitar-first',topic==='guitar');
    if (!enabled) {
      closeStage();
      latched = false;
      silence();
    }
    panel.hidden = !enabled;
  }
  build();
  setVolume();
  setActive(document.querySelector('.notes section:not([hidden])')?.id);
  document.addEventListener('interestchange', event => setActive(event.detail));
})();
