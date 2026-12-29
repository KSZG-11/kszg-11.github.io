// Small moving subjects shared by the West Lake illustration and the camera.
window.LakeDrawing = (() => {
  'use strict';
  const tau = 2 * Math.PI;
  function ink(g, d, fill, stroke, weight = 1) {
    const shape = new Path2D(d);
    if (fill) {
      g.fillStyle = fill;
      g.fill(shape);
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = weight;
      g.stroke(shape);
    }
  }
  function oval(g, x, y, w, h, color) {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, w, h, 0, 0, tau);
    g.fill();
  }

  function swallow(g, x, y, size, beat, bank, night) {
    g.save();
    g.translate(x, y);
    g.rotate(bank);
    g.scale(size / 100, size / 100);
    g.lineJoin = 'round';
    const rim = night ? '#dceaf1' : '#243e55';
    const deep = night ? '#35658a' : '#1c344e';
    const front = Math.cos(beat),
      back = Math.cos(beat + 0.35);
    // Wing tips trail the wrist at the reversal of each stroke.
    function wing(d, far) {
      const a = far ? 1 : -1;
      const wrist = a * (12 + d * 8),
        tip = a * (10 + d * 29);
      const edge = -31 + (1 - d * d) * 11;
      ink(
        g,
        'M9 0 Q-7 ' +
          wrist +
          ' -16 ' +
          wrist * 0.91 +
          ' Q-26 ' +
          tip * 0.81 +
          ' ' +
          edge +
          ' ' +
          tip +
          ' Q-12 ' +
          tip * 0.94 +
          ' 2 ' +
          wrist * 1.12 +
          ' Q20 ' +
          wrist * 0.55 +
          ' 22 -2 Z',
        far ? '#618399' : deep,
        rim,
        1.2
      );
      if (!far)
        for (let i = 0; i < 3; i++) {
          ink(
            g,
            'M' + (-10 + i * 6) + ' ' + wrist * 0.84 + ' L' + (edge + 7 + i * 5) + ' ' + tip * 0.82,
            null,
            '#82acbf',
            1
          );
        }
    }
    wing(back, true);
    ink(g, 'M-12 1 Q-36 -3 -52 -14 Q-42 -4 -28 2 L-54 11 Q-41 12 -11 6Z', deep, rim, 1);
    ink(g, 'M-25 3 Q-5 -3 16 -6 Q30 -18 39 -6 L48 -3 L38 -1 Q26 13 -4 7Z', deep, rim, 1.1);
    ink(g, 'M-15 4 Q4 4 26 -2 L35 1 Q24 14 -15 4Z', '#f4f0dc');
    ink(g, 'M25 0 L36 -6 L38 -1 L31 5Z', '#ed9348');
    oval(g, 33, -7, 1.7, 1.7, '#fff');
    wing(front, false);
    g.restore();
  }

  function boat(g, x, y, width, t, night, stroke = 0, facing = -1, reflect = true) {
    g.save();
    g.translate(x, y);
    g.scale((-facing * width) / 300, width / 300);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const dark = night ? '#101c28' : '#392624';
    const light = night ? '#efad57' : '#ffda91';
    const timber = night ? '#774121' : '#a4632f';
    const edge = night ? '#7eafb1' : '#624127';
    if (reflect) {
      oval(g, 0, 1, 139, 6, '#06293066');
      for (let i = 0; i < 48; i++) {
        const rx = ((i * 67) % 256) - 128 + Math.sin(t * 3 + i) * 5;
        const ry = 2 + ((i * 27) % 40);
        g.globalAlpha = (1 - ry / 46) * 0.73;
        oval(g, rx, ry, 6 + ((i * 13) % 20), 1.1 + (i % 2), i % 5 === 0 ? light : dark);
      }
      for (const cx of [-102, 16, 62])
        for (let i = 0; i < 12; i++) {
          g.globalAlpha = (1 - i / 12) * (night ? 0.92 : 0.51);
          oval(g, cx + Math.sin(t * 3 + i * 3) * 6, i * 4.7 + 4, 4 + (i % 3) * 2, 1.25, light);
        }
      g.globalAlpha = 1;
      for (let i = 0; i < 10; i++) {
        oval(g, -127 + i * 35, 3 + (i % 3) * 5, 9 + (i % 4) * 4, 0.9, '#e1ffffa6');
      }
    }
    const phase = t * 2.8;
    g.rotate(Math.sin(t * 1.3) * 0.008 + stroke * 0.017 * Math.cos(phase));
    // Hull, coaming and the raised bow.
    ink(g, 'M-149 -39 Q-61 -23 148 -31 L117 -5 Q4 5 -115 -7 Q-139 -12 -149 -39Z', timber, dark, 3);
    ink(g, 'M-139 -25 Q-23 -5 140 -22 L116 -6 Q-5 4 -115 -7Z', dark);
    ink(g, 'M-147 -35 Q-52 -16 147 -28 M-134 -21 Q-15 -5 131 -19', null, light, 2.5);
    ink(g, 'M-129 -15 Q-41 -2 118 -11', null, '#995729', 2);
    ink(g, 'M-114 -32V-86H85V-27Z', night ? '#47272482' : '#fff1c738');
    for (const x of [-104, -74, -8, 22, 61, 87]) {
      g.fillStyle = dark;
      g.fillRect(x, -93, 5, 66);
      g.fillStyle = light;
      g.fillRect(x, -91, 1.5, 60);
    }
    for (let i = 0; i < 19; i++) {
      const u = -108 + 11 * i;
      ink(g, 'M' + u + ' -31v-14', null, dark, 4);
      ink(g, 'M' + u + ' -31v-14', null, light, 1.1);
    }
    ink(g, 'M-112 -47L94 -43M-112 -33L94 -30', null, dark, 4.2);
    ink(g, 'M-112 -47L94 -43M-112 -33L94 -30', null, light, 1.6);
    // Bamboo canopy, with curved ribs instead of a moving bitmap.
    const wash = g.createLinearGradient(0, -116, 0, -87);
    wash.addColorStop(0, night ? '#3a3131' : '#ffdd8e');
    wash.addColorStop(0.55, night ? '#82502a' : '#cb843c');
    wash.addColorStop(1, night ? '#b77835' : '#80502a');
    ink(g, 'M-123 -91 Q-106 -117 -64 -115 L56 -115 Q83 -116 99 -88 Z', wash, dark, 2.8);
    for (let i = 0; i < 18; i++) {
      const u = -114 + 9.7 * i;
      ink(g, 'M' + u + ' -91q12-19 31-22', null, i % 4 === 0 ? dark : light, i % 4 === 0 ? 2.5 : 1.3);
    }
    ink(g, 'M-123 -90L99 -87 M39 -88 Q64 -127 99 -88', null, dark, 5);
    ink(g, 'M-123 -88L99 -85 M40 -89 Q64 -127 99 -89', null, light, 2);
    for (const lx of [-112, 15, 65]) {
      if (night) {
        const halo = g.createRadialGradient(lx, -75, 0, lx, -75, 26);
        halo.addColorStop(0, '#ffa328ba');
        halo.addColorStop(1, '#ff893300');
        oval(g, lx, -75, 27, 27, halo);
      }
      ink(g, 'M' + lx + ' -86v30', null, '#dc6a23', 1.7);
      oval(g, lx, -74, 6.7, 10, '#de5120');
      oval(g, lx, -74, 4.8, 9, night ? '#fff2aa' : '#ffb141');
      oval(g, lx - 1, -76, 2, 4, '#fff3b5');
    }
    // Rowing hand, hinged oar and blade meet the wake on the power stroke.
    const lean = stroke * Math.sin(phase);
    const handX = 130 - lean * 7,
      handY = -38 + lean * 2;
    const bladeX = 182 + lean * 18,
      bladeY = 4 + stroke * 9 * Math.cos(phase);
    ink(g, 'M103 -33L95 -44L110 -55L127 -42L127 -31Z', '#203c53', dark, 2);
    ink(
      g,
      'M102 -42 Q99 -75 ' + (116 - lean * 6) + ' -65 L126 -40 Q117 -36 102 -42Z',
      night ? '#4383a0' : '#94bcc6',
      dark,
      2
    );
    oval(g, 113 - lean * 6, -66, 7, 9, '#a46137');
    ink(g, 'M' + (96 - lean * 6) + ' -68l17 -13 18 12Z', '#dba14d', dark, 1.8);
    ink(g, 'M' + (handX - 9) + ' ' + (handY - 8) + 'L' + bladeX + ' ' + bladeY, null, dark, 4.3);
    ink(g, 'M' + handX + ' ' + handY + 'L' + bladeX + ' ' + bladeY, null, light, 1.8);
    ink(g, 'M' + (bladeX - 14) + ' ' + (bladeY - 9) + 'l14 9', null, timber, 6);
    ink(g, 'M' + (110 - lean * 6) + ' -56Q108 -45 ' + handX + ' ' + handY, null, edge, 6);
    if (bladeY > 1 && reflect) {
      oval(g, bladeX, bladeY + 2, 9 + stroke * 6, 1, '#e3ffff');
      oval(g, bladeX + 14, bladeY + 5, 7, 0.9, '#fffecd');
    }
    g.restore();
  }
  return { swallow, boat };
})();
