// Petite crotte paints one continuous trail behind the sprite. All coordinates
// are in screen pixels, so what has landed stays put when he turns around.
function createCrotteTrail(stage: HTMLElement, size: number, tone: (at: number, ms: number, from: number, to: number, gain: number, trill?: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.className = 'trail';
  stage.prepend(canvas);
  const c = canvas.getContext('2d')!;
  const spray = document.createElement('canvas');
  spray.className = 'trail';
  spray.width = 220;
  spray.height = 180;
  let coveredAt = 0;
  let cue = -1;
  const bugs = ['// TODO', 'as any', 'catch {}', '!important', '@ts-ignore', 'it.skip()'];
  const life = 7500;
  const path: { x: number; y: number; at: number; r: number; seed: number; code?: string }[] = [];
  let distance = 0;
  let bug = 0;
  let direction = 0;
  let lastSound = -Infinity;

  function oval(x: number, y: number, rx: number, ry: number, color: string, ctx = c) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Roll the rug over the actual footprint, including any bends in the trail.
  function unroll(x: number, floor: number, side: number, frame: number, left: number, right: number, top: number, bottom: number) {
    if (frame < 12) return;
    const drop = Math.min(1, (frame - 12) / 4);
    const opened = 1 - (1 - Math.min(1, Math.max(0, (frame - 16) / 12))) ** 2;
    const start = x + side * 37;
    const l = Math.min(left - 40, x - 18, start - 118);
    const r = Math.max(right + 40, x + 18, start + 118);
    const lo = start + (l - start) * opened;
    const hi = start + (r - start) * opened;
    const w = hi - lo, h = bottom - top + 92;
    const edge = side < 0 ? lo : hi;
    c.save();
    c.translate(0, top - 31 - (1 - drop * drop) * 90);
    c.transform(1, 0, -0.14, 1, h * 0.07, 0);
    if (w > 10) {
      c.fillStyle = '#35101c';
      c.fillRect(lo, 4, w, h);
      c.fillStyle = '#ac1835';
      c.fillRect(lo, 0, w, h);
      c.fillStyle = '#ffd37f';
      for (let dy = 0; dy < h; dy += 5) {
        c.fillRect(lo - 8, dy, 8, 2);
        c.fillRect(hi, dy, 8, 2);
      }
      c.strokeStyle = '#fec667';
      c.lineWidth = 3;
      c.strokeRect(lo + 5, 5, w - 10, h - 10);
      if (w > 26) {
        c.fillStyle = '#76172b';
        c.fillRect(lo + 12, 12, w - 24, h - 24);
        for (let cx = l + 36; cx < hi - 28; cx += 48) {
          if (cx < lo + 28) continue;
          c.save();
          c.translate(cx, h / 2);
          c.rotate(Math.PI / 4);
          c.fillStyle = '#dfa351';
          c.fillRect(-14, -14, 28, 28);
          c.fillStyle = '#b52035';
          c.fillRect(-10, -10, 20, 20);
          c.fillStyle = '#ffdb88';
          c.fillRect(-4, -4, 8, 8);
          c.restore();
        }
      }
    }
    const radius = 16 - opened * 12;
    const shade = c.createLinearGradient(edge - radius, 0, edge + radius, 0);
    shade.addColorStop(0, '#690b22');
    shade.addColorStop(0.35, '#f44951');
    shade.addColorStop(1, '#740922');
    c.fillStyle = shade;
    c.fillRect(edge - radius, -radius, 2 * radius, h + radius);
    c.fillStyle = '#ffd984';
    for (const band of [6, h - 13]) c.fillRect(edge - radius, band, 2 * radius, 5);
    oval(edge, h, radius, radius * 0.6, '#571322');
    oval(edge, h, radius * 0.63, radius * 0.4, '#e48842');
    c.restore();

    // A last fresh puddle on the rug catches all three rings at frames 18–22.
    const impact = x + side * 80;
    const splash = Math.min(1, (frame - 12) / 6);
    oval(impact, floor, 56 * splash, 15 * splash, '#421a0a');
    oval(impact, floor - 3, 54 * splash, 12 * splash, '#834413');
    for (let i = 0; i < 9; i++) {
      const px = impact + (i - 4) * 11 * splash;
      const py = floor + Math.sin(i * 19) * 9;
      oval(px, py, 12 * splash, 9 * splash, '#78380d');
      oval(px - 2, py - 4, 5 * splash, 1.5 * splash, '#c3742e');
    }
    for (let i = 0; i < 21; i++) {
      const t = (frame - 18 - (i % 3) * 2) / 8;
      if (t <= 0 || t >= 1) continue;
      const dx = Math.sin(i * 42) * (18 + t * 70);
      oval(impact + dx, floor - 180 * t * (1 - t), 4, 6, '#894011');
    }
  }

  // The storm has two depths: fountains behind him, running stains on his jeans.
  function storm(x: number, y: number, frame: number) {
    const force = Math.min(1, (frame - 6) / 6, (46 - frame) / 5);
    if (force <= 0) return;
    if (!spray.isConnected) stage.append(spray);
    spray.style.transform = `translate(${x - 110}px, ${y - 140}px)`;
    const front = spray.getContext('2d')!;
    front.clearRect(0, 0, spray.width, spray.height);
    front.globalAlpha = force;
    const time = frame / 15;
    const pulse = Math.sin(frame * 2.48);
    // Draw the shell before the highlights so adjacent blobs flow into each other.
    for (const [layer, color] of ['#51200e', '#874314', '#cd7332'].entries()) {
      for (let i = 0; i < 36; i++) {
        const dx = (i - 18) * 14 * force;
        const r = (20 + 6 * Math.sin(i * 27 + time * 6)) * force;
        if (!layer) oval(x + dx, y + 3, 1.65 * r, r, color);
        else if (layer === 1) oval(x + dx, y - 2, 1.6 * r, 0.72 * r, color);
        else oval(x + dx, y - r * 0.55, r * 0.48, 1.9, color);
      }
    }
    for (const side of [-1, 1]) {
      // Stagger the jets so the two sides don't pulse in unison.
      for (let j = 0; j < 3; j++) {
        const height = 115 + j * 36 + 34 * Math.sin(time * 10 + j + side);
        const reach = 128 + 56 * j + 20 * Math.sin(time * 6 + side);
        for (const [layer, color] of ['#58200d', '#98410f', '#df8837'].entries()) {
          for (let i = 0; i < 44; i++) {
            const u = i / 44;
            const wave = time * 25 - i * 0.63 + j;
            const px = x + side * (u * reach * force + 7 * Math.sin(wave));
            const py = y - 56 * (1 - u) - 4 * u * (1 - u) * height * force;
            const r = Math.max(0, 20 - 19 * u + 6 * Math.sin(wave)) * force;
            if (!layer) oval(px, py, r, 1.2 * r, color);
            else if (layer === 1) oval(px, py - 3, 0.76 * r, 0.89 * r, color);
            else if (i % 3 === 1) oval(px, py - r, r / 2, r / 5, color);
          }
        }
      }
      for (let i = 0; i < 52; i++) {
        const u = (time * (1.3 + i % 4 * 0.13) + i * 0.618) % 1;
        const px = x + side * (24 + u * (126 + (i * 73) % 215) * force);
        const py = y - (1 - u) * (48 + u * (500 + i % 9 * 75) * force);
        const r = (3 + i % 7) * (1 - 0.6 * u) * force;
        oval(px, py, r, 1.44 * r, '#74340c');
        oval(px - 1, py - r * 0.67, r / 2, r / 4, i % 6 ? '#dc8841' : '#ffda5c');
      }
    }
    for (const [layer, color] of ['#552109', '#8a420f', '#d57c36'].entries()) {
      for (let i = -4; i <= 4; i++) {
        const px = 110 + i * 7 + 4 * pulse;
        const r = 11 - Math.abs(i);
        const h = (16 + 9 * Math.sin(time * 12 + i * 17)) * force;
        if (!layer) oval(px, 84 + h * 0.6, r, h + 8, color, front);
        else if (layer === 1) oval(px - 1, 84 + h * 0.6, r * 0.77, h + 4, color, front);
        else oval(px - 2, 82 + h, 2, 3, color, front);
      }
    }
  }

  return (now: number, x: number, y: number, right: boolean, running: boolean, deadAt: number,
          action: 'normal' | 'cover' | 'hood' | 'storm', elapsed: number) => {
    // Match the 15 fps Blender actions. A skipped frame must not skip a sound.
    const frame = elapsed * 0.015;
    if (action === 'hood') {
      if (!coveredAt) {
        coveredAt = now;
        path.length = 0;
      }
      canvas.style.opacity = String(Math.max(0, 1 - (now - coveredAt) / 2100));
      cue = -1;
      return;
    }
    canvas.style.opacity = '1';
    if (action === 'storm') {
      if (canvas.width !== 800 || canvas.height !== 460) {
        canvas.width = 800;
        canvas.height = 460;
      }
      const ox = Math.round(x - 400), oy = Math.round(y - 390);
      canvas.style.transform = `translate(${ox}px, ${oy}px)`;
      c.setTransform(1, 0, 0, 1, -ox, -oy);
      c.clearRect(ox, oy, 800, 460);
      storm(x, y, frame);
      if (frame >= 7 && Math.floor(frame / 5) > cue) {
        cue = Math.floor(frame / 5);
        tone(0, 310, 790, 362 + cue * 30, 0.19, 17);
        tone(5, 300, 137, 42, 0.34, 41);
      }
      return;
    }
    if (spray.isConnected) spray.remove();
    const covering = action === 'cover';
    if (covering) {
      if (frame >= 12 && cue < 0) { tone(0, 320, 320, 72, 0.24); cue = 0; }
      if (frame >= 18 && cue < 1) { tone(0, 260, 200, 46, 0.29, 34); cue = 1; }
      if (frame >= 45 && cue < 2) { tone(0, 380, 450, 64, 0.3, 14); cue = 2; }
      now -= elapsed; // freeze the footprint while the rug rolls over it
    }
    if (deadAt && now - deadAt >= 1150) {
      canvas.remove();
      return;
    }
    const side = right ? -1 : 1;
    const t = now / 1000;
    const pulse = Math.sin(t * 15) + 0.5 * Math.sin(t * 29);
    const end = x + side * (running ? 115 : 81);
    const floor = y - 4;
    while (path.length && now - path[0].at >= life) path.shift();
    if (!deadAt && (!covering || !path.length)) {
      // Sample by distance, not frame rate. A turn starts a new stream on the other side.
      const last = path.at(-1);
      const gap = last && direction === side ? Math.hypot(end - last.x, floor - last.y) : 0;
      if (!last || direction !== side || gap >= 8) {
        const steps = Math.max(1, Math.min(64, Math.ceil(gap / 10)));
        for (let i = 1; i <= steps; i++) {
          const f = 1 - i / steps;
          const px = end + (last ? last.x - end : 0) * f;
          const py = floor + (last ? last.y - floor : 0) * f;
          distance += gap / steps;
          let code: string | undefined;
          if (distance >= 124 && px > 40 && px < innerWidth - 40 &&
              !path.some(p => p.code && Math.abs(px - p.x) < 92 && Math.abs(py - p.y) < 22)) {
            code = bugs[bug++ % bugs.length];
            distance = 0;
          }
          path.push({ x: px, y: py, at: now, r: 12 + 4 * Math.sin(px * 0.09) + 5 * Math.random(), seed: Math.random(), code });
        }
        direction = side;
        if (now - lastSound > 940 && end > 0 && end < innerWidth) {
          lastSound = now;
          tone(0, 110, 150, 48, 0.16, 26);
        }
      } else {
        last.at = now;
      }
    }

    // Only allocate a strip around the live portion of the trail, even on a 4K screen.
    if (!path.length) return;
    let left = end, top = floor, bottom = floor, rightEdge = end;
    for (const p of path) {
      left = Math.min(left, p.x);
      rightEdge = Math.max(rightEdge, p.x);
      top = Math.min(top, p.y);
      bottom = Math.max(bottom, p.y);
    }
    const w = Math.ceil((rightEdge - left + 400) / 256) * 256;
    const h = Math.ceil((bottom - top + 192) / 128) * 128;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ox = Math.floor(left - 200), oy = Math.floor(top - 128);
    canvas.style.transform = `translate(${ox}px, ${oy}px)`;
    c.setTransform(1, 0, 0, 1, -ox, -oy);
    c.clearRect(ox, oy, w, h);
    if (deadAt) canvas.style.opacity = String(1 - (now - deadAt) / 1150);

    // Overlapping wet edges, dark underneath and glistening on top.
    for (const [layer, color] of ['#351709', '#68300e', '#914618'].entries()) {
      for (const p of path) {
        const r = p.r * Math.min(1, (life - now + p.at) / 1500);
        oval(p.x, p.y + 3 - layer * 3, r * 1.53, r * (0.95 - layer * 0.19), color);
      }
    }
    for (const p of path) {
      const age = now - p.at;
      const r = p.r * Math.min(1, (life - age) / 1500);
      if (p.seed > 0.76) {
        // Viscous drips stretch below the edge, with a bead at the tip.
        const drop = r * (0.75 + p.seed * Math.min(1, age / 1600) * 1.6);
        oval(p.x, p.y + 5 + drop * 0.5, r * 0.25, drop * 0.45, '#53210b');
        oval(p.x, p.y + drop, r * 0.34, r * 0.4, '#662909');
        oval(p.x - 1, p.y + drop - 2, r * 0.12, r * 0.09, '#db8641');
      }
      oval(p.x, p.y - r * 0.48, r * p.seed * 0.56, r * 0.09, '#d9823b');
      if (p.seed < 0.24) oval(p.x, p.y + 3, r * 0.22, r * 0.14, '#e5ad39');
    }
    c.fillStyle = '#ffcb82';
    c.font = 'bold 12px monospace';
    c.textAlign = 'center';
    for (const p of path) {
      if (p.code && now - p.at < life - 1200) c.fillText(p.code, p.x, p.y + 4);
    }
    if (deadAt) return;
    if (covering) {
      unroll(x, floor, side, frame, left, rightEdge, top, bottom);
      return;
    }

    // A pulsing jet from just under the hoodie. The lower end spreads on impact.
    const start = x + side * size * 0.09;
    const high = floor - size * 0.165 + pulse * 1.5;
    const spread = running ? 46 : 21;
    for (const [layer, color] of ['#4d1f09', '#83390d', '#a35219', '#ea9a54'].entries()) {
      for (let i = 0; i <= 22; i++) {
        const u = i / 22;
        const wave = u * 18 - t * 32;
        const sx = start + (end - start) * (2 * u - u * u) + u * (3 * pulse + 2 * Math.sin(wave));
        const sy = high + (floor - high) * u * u - spread * u * (1 - u);
        const r = 9 + 4 * u + 2.4 * Math.sin(wave) + 1.3 * Math.cos(1.7 * wave);
        if (layer === 3) {
          if (Math.cos(wave) > 0.4) oval(sx + side * 4, sy - r * 0.59, r * 0.34, r * 0.13, color);
        } else {
          const radius = r * (1 - layer * 0.2);
          oval(sx + side * layer, sy - layer * 1.6, radius, radius, color);
        }
      }
    }
    oval(end, floor, 34 + 3 * pulse, 15, '#74310d');
    oval(end, floor - 4, 25 + pulse, 10, '#a6531b');
    oval(end - 8, floor - 9, 8, 2, '#edab66');
    for (let i = 0; i < 12; i++) {
      const u = (t * (1.8 + (i % 3) * 0.4) + i * 0.613) % 1;
      const dx = (i % 4 === 0 ? -1 : 1) * (28 + (i * 17) % 59) * u;
      const dy = (running ? 231 : 145) * u * (1 - u) * (0.6 + (i % 5) * 0.21);
      const r = (2 + i % 5) * (1 - u * u);
      oval(end + dx * side, floor - dy, r, r * 1.3, '#74300c');
      oval(end + dx * side - r * 0.27, floor - dy - r * 0.49, r * 0.45, r * 0.29, '#eca460');
    }
  };
}
