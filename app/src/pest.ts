// /nuisible: a pest lives on the target's screen until they click it LIVES times.
// The pigeon walks and flies; Brigitte only walks, and stops for a smoke; Warrox drives and eats;
// Bigo shambles about with his joint, and a lady on a mission drags him away on a lead when he is hit.
// The overlay stays click-through: main only catches the mouse while it is over the pest (pestApi.hover).
{
  // Layout of <kind>.webp, see art/build.sh. Clips are [first frame, count, fps].
  const CELL = 384;
  const COLS = 8;
  type Own = 'stop' | 'open' | 'dazed' | 'light' | 'drag' | 'lady' | 'fall' | 'belly' | 'up' | 'shrug'
    | 'cover' | 'hoodrun' | 'hood' | 'storm';
  type Clip = 'walk' | 'idle' | 'fly' | 'dead' | Own;
  interface Kind {
    size: number; // px on screen for a cell
    clips: Record<Exclude<Clip, Own>, [number, number, number]> & Partial<Record<Own, [number, number, number]>>;
    impact?: [number, number, number]; // first cell, frame count, fps. Each frame spans two cells.
    stride?: number; // px covered by one walk cycle: legs are whole cycles, so she always stops feet together
    bits: number[]; // frames that burst out when hit, in turn
    walk: number; // px/s, matches the stride so the feet don't slide
    flee: number;
  }
  const KINDS: Record<PestKind, Kind> = {
    // Grin for 16 frames, then three bagels, one every 18 frames. See art/crotte.py.
    crotte: {
      size: 300,
      clips: {
        walk: [0, 24, 26], stop: [24, 8, 26], fly: [32, 16, 34], idle: [48, 70, 15],
        cover: [118, 66, 15], hoodrun: [184, 16, 34], hood: [200, 16, 12], storm: [216, 46, 15], dead: [262, 1, 1],
      },
      bits: [263], stride: 78, walk: 78 * 26 / 24, flee: 117 * 34 / 16,
    },
    // art/build-gadget.sh packs walk, stop, idle, then the wide impact frames.
    gadget: { size: 300, clips: { walk: [0, 24, 30], stop: [24, 8, 30], idle: [32, 48, 15], fly: [0, 24, 48], dead: [32, 1, 1] }, impact: [80, 32, 15], bits: [], stride: 67.1, walk: 67.1 * 30 / 24, flee: 67.1 * 48 / 24 },
    pigeon: { size: 210, clips: { walk: [0, 16, 26], idle: [16, 24, 12], fly: [40, 12, 26], dead: [52, 1, 1] }, bits: [53], walk: 86, flee: 1000 },
    // No flight: 'fly' is a panicked run. 'idle' is the cigarette. 'stop' goes from walking to standing, and backwards to set off.
    brigitte: { size: 300, clips: { walk: [0, 24, 26], stop: [24, 8, 26], fly: [32, 16, 40], idle: [48, 48, 15], dead: [96, 1, 1] }, bits: [97, 98, 97, 99, 98], stride: 83.4, walk: 90.4, flee: 345 },
    // 'fly' is fleeing without his jar, 'open' getting the next one out of his pocket.
    warrox: { size: 300, clips: { walk: [0, 24, 26], idle: [24, 48, 15], fly: [72, 12, 20], open: [84, 40, 18], dead: [124, 1, 1] }, bits: [126], walk: 80, flee: 300 },
    // The second time he is dragged flat out: 'fall', 'belly', then 'up', which is 'fall' backwards.
    // 'dazed' is just after a hit, 'light' a new joint, 'drag' him on the lead, 'lady' her walk (her frames follow the distance she covers).
    bigo: { size: 325, clips: { walk: [0, 24, 22], stop: [24, 8, 20], idle: [32, 48, 12], dazed: [80, 16, 12], drag: [96, 16, 14], light: [112, 20, 14], lady: [132, 24, 24], fly: [0, 24, 22], dead: [156, 1, 1], belly: [159, 16, 14], fall: [175, 10, 20], up: [175, 10, 14], shrug: [185, 24, 13] }, bits: [], stride: 64.7, walk: 59.3, flee: 59.3 },
  };
  const STOP_AT = 0.3; // point of the walk cycle where 'stop' takes over, see STOP in art/brigitte.py
  // Where the smoke comes out, in the cell, and when it does in the 'idle' clip.
  const SMOKERS: Partial<Record<PestKind, { x: number; y: number; from: number; to: number; big: number }>> = {
    brigitte: { x: 0.6, y: 0.34, from: 0.57, to: 0.88, big: 1 },
    bigo: { x: 0.63, y: 0.335, from: 0.62, to: 0.9, big: 1.5 },
  };
  // Bigo's lady, printed by art/bigo.py: the lead runs from her hand to his collar, both in cells.
  const GRIP = { x: 0.288, y: 0.519 };
  const GRIP_UP = { x: 0.376, y: 0.504 }; // at the top of her shrug
  const COLLAR = { x: 0.495, y: 0.402 };
  const COLLAR_LOW = { x: 0.626, y: 0.758 }; // flat on his belly
  const LEAD = 151; // px between them once it is taut
  const LEAD_LOW = 205; // same, flat on his belly
  const LADY_STRIDE = 83.6; // px covered by one cycle of her walk
  const JOINT = 157; // then one of his trainers
  const SHOE = 158;
  const CONDOM = 98; // Brigitte's sachets, each its own colour; the next frame is one unwrapped
  const JAR = 125; // Warrox's, then its lid and its gold seal
  const LID = 127;
  const SEAL = 128;
  const SLAP = 0.62; // point of 'open' where the lid flies off, see art/warrox.py
  const NAMES: Record<PestKind, string> = { pigeon: 'Pigeon', brigitte: 'Brigitte', warrox: 'Warrox', gadget: 'Inspecteur', bigo: 'Bigo', crotte: 'Petite crotte' };
  const LIVES = 3;
  const FEET = 0.86; // height of the feet in a cell

  const rand = (min: number, max: number) => min + Math.random() * (max - min);
  const el = <T extends HTMLElement>(tag: string, className: string) =>
    Object.assign(document.createElement(tag), { className }) as T;

  type Point = { x: number; y: number };
  const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

  interface ActivePest {
    stop(how?: PestEnd): void;
    tick(now: number): void;
    over(): boolean;
    hit(): void;
  }
  const active = new Map<string, ActivePest>();
  const pending = new Map<string, (how?: PestEnd) => void>();
  const senders = el('div', 'pest-senders');
  let mouse = { x: -1e4, y: -1e4 };
  let hovering = false;
  let raf = 0;
  let audio: AudioContext;

  function updateHover(on: boolean) {
    if (on !== hovering) pestApi.hover((hovering = on));
  }

  function animate(now: number) {
    let over = false;
    for (const pest of active.values()) {
      pest.tick(now);
      if (pest.over()) over = true;
    }
    updateHover(over && active.size > 0);
    if (active.size) raf = requestAnimationFrame(animate);
  }

  const onMove = (e: MouseEvent) => (mouse = { x: e.clientX, y: e.clientY });
  const onDown = (e: MouseEvent) => {
    onMove(e);
    // Insertion order matches the stacking order in the DOM.
    let target: ActivePest | undefined;
    for (const pest of active.values()) if (pest.over()) target = pest;
    target?.hit();
  };

  window.pestEnd = (how, id) => {
    if (id !== undefined) {
      const stop = active.get(id)?.stop ?? pending.get(id);
      stop?.(how);
      return;
    }
    // The global shortcut and older servers can still dismiss the whole group.
    for (const pest of active.values()) pest.stop(how);
    for (const stop of pending.values()) stop(how);
  };

  window.pest = async ({ id, kind = 'pigeon', author, entry }) => {
    if (active.has(id) || pending.has(id)) return;
    const { size: SIZE, clips: CLIPS, bits: BITS, walk: WALK, flee: FLEE, stride, impact } = KINDS[kind];
    const flies = kind === 'pigeon';
    const drives = kind === 'warrox';
    const smoker = SMOKERS[kind];
    const sheet = new Image();
    sheet.src = `${kind}.webp`;
    const stage = el('div', 'pest');
    const badge = el('div', 'from');
    const finish = () => {
      pending.delete(id);
      if (!active.delete(id)) return;
      stage.remove();
      badge.remove();
      if (active.size) return;
      cancelAnimationFrame(raf);
      removeEventListener('mousemove', onMove);
      removeEventListener('mousedown', onDown);
      senders.remove();
      audio.close();
      updateHover(false);
      window.visible('pest', false);
    };
    const report = (how: PestEnd) => pestApi.done(id, how);
    const stop = (how?: PestEnd) => {
      if (how && lives > 0) report(how);
      if (how || !stage.isConnected || deadAt || leaving) return finish();
      // Time is up: it flies away, out of reach.
      hitAt = 0;
      leaving = true;
      lives = 0;
      if (CLIPS.lady) return summon(); // she takes him home
      go(performance.now(), { x: x > innerWidth / 2 ? innerWidth + SIZE : -SIZE, y: flies ? -20 : y }, !drives, FLEE * 0.7);
    };
    pending.set(id, stop);

    // --- Sprite ---
    const canvas = el<HTMLCanvasElement>('canvas', 'bird');
    const px = Math.min(CELL, Math.round(SIZE * devicePixelRatio));
    const width = impact ? 2 : 1;
    canvas.width = width * px;
    canvas.height = px;
    canvas.style.height = `${SIZE}px`;
    canvas.style.width = `${width * SIZE}px`;
    const ctx = canvas.getContext('2d')!;
    const shadow = el('div', 'shadow');
    stage.append(shadow, canvas);
    if (author) {
      if (author.avatar) badge.append(Object.assign(new Image(), { src: author.avatar, alt: '' }));
      badge.append(`${NAMES[kind]} envoyé${kind === 'brigitte' || kind === 'crotte' ? 'e' : ''} par ${author.name}`);
    }
    const drawCell = (c: CanvasRenderingContext2D, i: number, size: number) => {
      c.clearRect(0, 0, size, size);
      c.drawImage(sheet, (i % COLS) * CELL, Math.floor(i / COLS) * CELL, CELL, CELL, 0, 0, size, size);
    };

    const OPEN_MS = CLIPS.open ? (CLIPS.open[1] / CLIPS.open[2]) * 1000 : 0;
    const STOP_MS = CLIPS.stop ? (CLIPS.stop[1] / CLIPS.stop[2]) * 1000 : 0;

    // --- State: x, y are where the feet stand ---
    let lives = LIVES;
    let clip: Clip = flies ? 'fly' : 'walk';
    let clipStart = 0;
    let drawn = -1;
    const fromLeft = entry ? !entry.startsWith('right') : Math.random() < 0.5;
    let x = fromLeft ? -SIZE / 2 : innerWidth + SIZE / 2;
    let y = innerHeight * (flies ? 0.3 : rand(0.55, 0.9));
    let from = { x, y };
    let to = { x, y };
    let legStart = 0;
    let legMs = 0;
    let idleUntil = 0;
    let faceRight = fromLeft;
    let lift = 0;
    let spin = 0;
    let hitAt = 0;
    let deadAt = 0;
    let leaving = false;
    let hasJar = drives;
    let her: Lady | null = null;
    let last = 0; // previous tick

    const setClip = (c: Clip, now: number) => {
      if (clip === c) return;
      clip = c;
      clipStart = now;
    };
    const go = (now: number, dest: { x: number; y: number }, fly: boolean, speed: number) => {
      from = { x, y };
      to = dest;
      faceRight = to.x >= x;
      legStart = now;
      if (stride && !fly) {
        to.x = x + Math.max(1, Math.round(Math.abs(to.x - x) / stride)) * stride * (faceRight ? 1 : -1);
        if (clip === 'idle') legStart += STOP_MS; // sets off first
      }
      legMs = stride ? (Math.abs(to.x - x) / speed) * 1000 : Math.max(300, (Math.hypot(to.x - x, to.y - y) / speed) * 1000);
      idleUntil = 0;
      setClip(fly ? 'fly' : 'walk', now);
    };
    const spot = () => ({ x: rand(SIZE * 0.6, innerWidth - SIZE * 0.6), y: rand(SIZE * 1.2, innerHeight - 12) });
    const wander = (now: number) => {
      if (flies && Math.random() < 0.35) return go(now, spot(), true, 520);
      const step = rand(160, 460) * (x < innerWidth * 0.25 ? 1 : x > innerWidth * 0.75 ? -1 : Math.random() < 0.5 ? 1 : -1);
      const nextX = impact || kind === 'crotte' ? Math.max(SIZE * .6, Math.min(innerWidth - SIZE * .6, x + step)) : x + step;
      go(now, { x: nextX, y: Math.min(innerHeight - 12, Math.max(SIZE * 1.2, y + (flies ? rand(-40, 40) : rand(-15, 15)))) }, false, WALK);
    };
    const flee = (now: number) => {
      // Far side of the screen from where it was hit.
      const dest = spot();
      dest.x = x > innerWidth / 2 ? rand(SIZE * 0.6, innerWidth * 0.35) : rand(innerWidth * 0.65, innerWidth - SIZE * 0.6);
      if (drives) dest.x = x + (x > innerWidth / 2 ? -1 : 1) * rand(260, 420); // not far: he is not fast
      if (!flies) dest.y = Math.min(innerHeight - 12, Math.max(SIZE, y + rand(-60, 60)));
      go(now, dest, true, FLEE);
    };

    // --- Bigo's lady: comes in on his side of the screen, walks past him, the lead goes taut and he follows ---
    interface Lady {
      x: number;
      y: number;
      dir: 1 | -1;
      mode: 'in' | 'lead' | 'out' | 'shrug';
      since: number; // start of the shrug
      exit: 1 | -1; // which way she leaves after it
      clipped: boolean; // the lead is on him
      end: number; // where she lets him go
      canvas: HTMLCanvasElement;
      shadow: HTMLElement;
      lead: SVGPathElement;
      drawn: number;
      walked: number;
    }
    const summon = () => {
      if (her?.mode === 'in') return;
      if (her?.mode === 'lead') {
        her.end = leaving ? her.dir * 1e5 : Math.min(innerWidth - 60, Math.max(60, her.end + her.dir * 200));
        return;
      }
      if (her) {
        // Already on her way out: turns round.
        her.dir = x > her.x ? 1 : -1;
        her.mode = 'in';
        return;
      }
      const dir = x > innerWidth / 2 ? -1 : 1;
      const c = el<HTMLCanvasElement>('canvas', 'bird');
      c.width = c.height = px;
      c.style.width = c.style.height = `${SIZE}px`;
      const s = el('div', 'shadow');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.style.cssText = 'width:100%;height:100%;overflow:visible';
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      for (const [k, v] of Object.entries({ fill: 'none', stroke: '#d9202b', 'stroke-width': '4', 'stroke-linecap': 'round' })) path.setAttribute(k, v);
      svg.append(path);
      canvas.before(s, c); // she passes behind him
      canvas.after(svg);
      her = { x: dir > 0 ? -SIZE / 2 : innerWidth + SIZE / 2, y, dir, mode: 'in', since: 0, exit: dir, clipped: false, end: 0, canvas: c, shadow: s, lead: path, drawn: -1, walked: 0 };
    };
    let flat = 0; // 0 on his feet, 1 on his belly
    const length = (c: Clip) => (CLIPS[c as 'walk'][1] / CLIPS[c as 'walk'][2]) * 1000;
    const played = (c: Clip, now: number) => clip === c && now - clipStart >= length(c);
    // Takes up the smoke where his hand is on the joint, already in his mouth.
    const resume = (now: number) => {
      setClip('idle', now);
      clipStart = now - IDLE_MS * 0.28;
      idleUntil = clipStart + IDLE_MS;
    };
    // He is gone: she turns to where he was, or comes to see.
    const mourn = (now: number) => {
      if (!her) return summon();
      her.clipped = false;
      if (her.mode === 'in' && (her.x - x) * her.dir < 0) return;
      her.mode = 'shrug';
      her.since = now + 900;
      her.exit = her.dir;
      her.dir = x > her.x ? 1 : -1;
    };
    const dismiss = () => {
      her?.canvas.remove();
      her?.shadow.remove();
      her?.lead.ownerSVGElement?.remove();
      her = null;
    };
    const walkHer = (now: number, dt: number) => {
      if (!her) return;
      const step = (her.mode === 'shrug' ? 0 : her.mode === 'lead' ? 135 : 300) * dt;
      her.x += her.dir * step;
      her.walked += step;
      const ahead = (her.x - x) * her.dir;
      if (her.mode === 'shrug' && now - her.since > length('shrug')) {
        her.mode = 'out';
        her.dir = her.exit;
      }
      if (deadAt && her.mode === 'in' && ahead > -LEAD * 0.6) {
        her.mode = 'shrug';
        her.since = now + 300;
        her.exit = her.dir;
      }
      if (!deadAt && her.mode === 'in' && !her.clipped && ahead > 0) {
        her.clipped = true;
        click();
      }
      if (!deadAt && her.mode === 'in' && ahead >= LEAD) {
        her.mode = 'lead';
        her.end = leaving ? her.dir * 1e5 : Math.min(innerWidth - SIZE * 0.5, Math.max(SIZE * 0.5, x + her.dir * rand(320, 460)));
        faceRight = her.dir > 0;
        setClip(lives === 1 ? 'fall' : 'drag', now);
        yelp();
      }
      if (her.mode === 'lead') {
        if (lives === 1 && clip === 'drag') setClip('fall', now); // hit again on the way
        if (played('fall', now)) setClip('belly', now);
        flat = clip === 'belly' ? 1 : clip === 'fall' ? (now - clipStart) / length('fall') : 0;
        const gap = LEAD + (LEAD_LOW - LEAD) * flat;
        x += her.dir * Math.max(0, (her.x - x) * her.dir - gap);
        if (leaving && (x < -SIZE / 2 || x > innerWidth + SIZE / 2)) return finish();
        if ((x - her.end) * her.dir >= 0) {
          her.mode = 'out';
          her.clipped = false;
          if (flat) setClip('up', now);
          else resume(now);
        }
      }
      if (her.x < -SIZE || her.x > innerWidth + SIZE) return dismiss();
      if (!deadAt) her.y = y; // she does not fall with him
      const shrug = her.mode === 'shrug' ? Math.min(0.999, Math.max(0, (now - her.since) / length('shrug'))) : -1;
      const [first, count] = shrug < 0 ? CLIPS.lady! : CLIPS.shrug!;
      const frame = first + (shrug < 0 ? Math.floor((her.walked / LADY_STRIDE) * count) % count : Math.floor(shrug * count));
      if (frame !== her.drawn) drawCell(her.canvas.getContext('2d')!, (her.drawn = frame), px);
      her.canvas.style.transform = `translate(${her.x - SIZE / 2}px, ${her.y - 4 - SIZE * FEET}px) scaleX(${her.dir})`;
      her.shadow.style.transform = `translate(${her.x - 50}px, ${her.y - 13}px) scale(1.5, 1.1)`;
      const smooth = (v: number) => ((v = Math.min(1, Math.max(0, v))), v * v * (3 - 2 * v));
      const raised = smooth((shrug - 0.32) / 0.13) - smooth((shrug - 0.74) / 0.2); // same curve as lady() in art/bigo.py
      const grip = shrug < 0 ? GRIP : mix({ x: 0.338, y: 0.574 }, GRIP_UP, raised);
      const collar = mix(COLLAR, COLLAR_LOW, flat);
      const hand = { x: her.x + (grip.x - 0.5) * SIZE * her.dir, y: her.y - 4 + (grip.y - FEET) * SIZE };
      // Hangs from her hand, or sags between them until it is taut.
      const neck = her.clipped ? { x: x + (collar.x - 0.5) * SIZE * her.dir, y: y + (collar.y - FEET) * SIZE } : { x: hand.x - 26 * her.dir, y: hand.y + 34 };
      const sag = her.clipped ? Math.max(8, (LEAD - Math.abs(ahead)) * 0.8) : 46;
      her.lead.setAttribute('d', `M${hand.x} ${hand.y} Q${(hand.x + neck.x) / 2} ${(hand.y + neck.y) / 2 + sag} ${neck.x} ${neck.y}`);
    };
    // While he waits for her he gets over it and lights another one.
    const wait = (now: number) => {
      if (clip === 'walk') setClip('dazed', now);
      else if (played('dazed', now)) setClip('light', now);
      else if (played('light', now)) resume(now);
      else if (clip === 'idle') smoke(now);
    };

    // --- Mouse ---
    const over = () => {
      if (!active.has(id)) return false;
      const low = clip === 'belly'; // lying down: wide and near the ground
      const dx = (mouse.x - x) / (SIZE * (low ? 0.42 : 0.36));
      const dy = (mouse.y - (y - lift - SIZE * (low ? 0.12 : 0.5))) / (SIZE * (low ? 0.24 : 0.46));
      return !hitAt && lives > 0 && dx * dx + dy * dy < 1;
    };
    const hit = () => {
      const now = performance.now();
      lives--;
      if (impact) {
        hitAt = now;
        squawk(!lives);
        if (!lives) report('killed');
        return;
      }
      if (kind === 'crotte' && lives) {
        hitAt = now;
        idleUntil = 0;
        from = { x, y };
        setClip(lives === 2 ? 'cover' : 'storm', now);
        squawk();
        return;
      }
      feathers(kind === 'crotte' ? 3 : lives ? 5 : 14);
      if (hasJar) piece(JAR, 74, 0.5);
      hasJar = false;
      if (CLIPS.lady) {
        if (clip !== 'dazed') piece(JOINT, 60, 0.6);
        if (!lives) for (let i = 0; i < 2; i++) piece(SHOE, 58, 0.15);
      }
      if (lives && CLIPS.lady) {
        squawk();
        summon();
        if (her?.mode === 'lead') return;
        idleUntil = 0;
        clip = 'dazed';
        clipStart = now;
      } else if (lives) {
        squawk();
        flee(now);
      } else {
        if (CLIPS.lady) mourn(now);
        report('killed');
        squawk(true);
        setClip('dead', now);
        deadAt = now;
        from = { x, y: y - lift };
        lift = 0;
      }
    };

    const feathers = (n: number) => {
      for (let i = 0; i < n; i++) {
        const bit = BITS[i % BITS.length];
        piece(bit, drives ? rand(22, 44) : kind === 'brigitte' && bit >= CONDOM ? 46 : 0);
      }
    };
    // One frame of the sheet thrown out of the pest. `size` in px, 0 for the stylesheet's. `high` is how far up it starts, in cells.
    const piece = (bit: number, size = 0, high = 0.55) => {
      const f = el<HTMLCanvasElement>('canvas', 'feather');
      f.width = f.height = size ? Math.max(96, size * 2) : 96;
      if (size) f.style.width = f.style.height = `${size}px`;
      drawCell(f.getContext('2d')!, bit, f.width);
      if (kind === 'brigitte' && bit === CONDOM) f.style.filter = `hue-rotate(${rand(0, 360)}deg)`;
      const cx = x - 24;
      const cy = y - lift - SIZE * high;
      const dx = rand(-130, 130);
      const up = rand(30, 130);
      const r = drives && bit !== BITS[0] ? 0 : rand(0, 360);
      stage.append(f);
      f.animate(
        [
          { transform: `translate(${cx}px, ${cy}px) rotate(${r}deg) scale(.5)`, opacity: 1, easing: 'ease-out' },
          { transform: `translate(${cx + dx}px, ${cy - up}px) rotate(${r + 90}deg) scale(1)`, opacity: 1, offset: 0.25, easing: 'ease-in-out' },
          { transform: `translate(${cx + dx * 0.6}px, ${cy + 60}px) rotate(${r - 30}deg) scale(1)`, opacity: 1, offset: 0.65, easing: 'ease-in-out' },
          { transform: `translate(${cx + dx * 1.3}px, ${cy + 200}px) rotate(${r + 60}deg) scale(1)`, opacity: 0 },
        ],
        { duration: flies ? rand(1300, 2100) : drives ? rand(2000, 2800) : rand(3200, 4600) },
      ).onfinish = () => f.remove();
    };

    // --- Sound: synthesized, no files ---
    const tone = (at: number, ms: number, f0: number, f1: number, gain: number, trill = 0) => {
      const volume = Number(document.body.dataset.volume ?? 0.7);
      if (!volume) return;
      const t = audio.currentTime + at / 1000;
      const d = ms / 1000;
      const osc = audio.createOscillator();
      const g = audio.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + d);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain * volume, t + d * 0.25);
      g.gain.linearRampToValueAtTime(0, t + d);
      osc.connect(g).connect(audio.destination);
      if (trill) {
        const lfo = audio.createOscillator();
        const depth = audio.createGain();
        lfo.frequency.value = trill;
        depth.gain.value = f0 * 0.06;
        lfo.connect(depth).connect(osc.frequency);
        lfo.start(t);
        lfo.stop(t + d);
      }
      osc.start(t);
      osc.stop(t + d);
    };
    const coo = () => {
      tone(0, 170, 300, 340, 0.22, 24);
      tone(210, 480, 350, 390, 0.3, 26);
      tone(730, 260, 340, 280, 0.2, 22);
    };
    // One rattling smoker's cough.
    const cough = () => {
      for (const at of [0, 260, 440]) {
        tone(at, 130, 210, 95, 0.35, 48);
        tone(at + 15, 90, 480, 180, 0.12, 60);
      }
    };
    const pop = () => {
      tone(0, 50, 180, 90, 0.5);
      tone(45, 110, 420, 1250, 0.4);
    };
    const munch = () => {
      for (const at of [0, 190, 380]) tone(at, 120, 170, 120, 0.2, 40);
    };
    const click = () => tone(0, 45, 2100, 1300, 0.25);
    const yelp = () => tone(0, 260, 520, 210, 0.35, 11);
    const squawk = (last = false) => {
      if (CLIPS.lady) return tone(0, last ? 1100 : 420, 165, last ? 55 : 105, 0.45, 7); // too far gone to shout
      if (impact) {
        tone(0, 80, 180, 62, 0.3);
        return tone(65, 380, 780, 165, 0.23, 16);
      }
      if (drives) {
        // Two honks and a groan.
        for (const at of [0, 170]) tone(at, 130, 470, 465, 0.3);
        return tone(330, last ? 900 : 300, 210, last ? 60 : 130, 0.4, 12);
      }
      if (!flies) {
        tone(0, 160, 240, 330, 0.35, 18);
        return tone(160, last ? 900 : 260, 330, last ? 70 : 190, 0.35, 14);
      }
      tone(0, 110, 620, 880, 0.3);
      tone(110, last ? 750 : 160, 820, last ? 110 : 480, 0.3, 30);
    };

    const trail = kind === 'crotte' ? createCrotteTrail(stage, SIZE, tone) : undefined;

    // Warrox licks his jar twice. Petite crotte takes three bites.
    const IDLE_MS = (CLIPS.idle[1] / CLIPS.idle[2]) * 1000;
    let munched = 0;
    const eat = (now: number) => {
      const cycle = (now - clipStart) / IDLE_MS;
      const bites = Math.floor(drives ? cycle * 2 + 0.4 : Math.max(0, cycle * CLIPS.idle[1] - 16) / 18 + 0.5);
      if (bites > munched) munch();
      munched = bites;
    };
    const unwrap = (now: number) => {
      if (hasJar || now - clipStart < OPEN_MS * SLAP) return;
      hasJar = true;
      pop();
      piece(LID, 46, 0.62);
      piece(SEAL, 40, 0.62);
    };

    // --- Smoke, blown out during part of each cycle of 'idle', see SMOKERS ---
    let puffed = 0;
    let coughed = 0;
    const smoke = (now: number) => {
      if (!smoker || now < clipStart) return;
      const cycle = (now - clipStart) / IDLE_MS;
      const k = cycle % 1;
      if (k > 0.92 && coughed !== Math.floor(cycle) + clipStart) {
        coughed = Math.floor(cycle) + clipStart;
        if (Math.random() < 0.5) cough();
      }
      if (k < smoker.from || k > smoker.to || now - puffed < 70) return;
      puffed = now;
      const side = faceRight ? 1 : -1;
      const px = x + (smoker.x - 0.5) * SIZE * side;
      const py = y + (smoker.y - FEET) * SIZE;
      const puff = el('div', 'puff');
      const far = rand(70, 150) * side;
      const up = rand(10, 60);
      stage.append(puff);
      puff.animate(
        [
          { transform: `translate(${px}px, ${py}px) scale(${0.25 * smoker.big})`, opacity: 0.85, easing: 'ease-out' },
          { transform: `translate(${px + far}px, ${py - up}px) scale(${1.1 * smoker.big})`, opacity: 0.5, offset: 0.45, easing: 'ease-in-out' },
          { transform: `translate(${px + far * 1.25}px, ${py - up - rand(60, 130)}px) scale(${2.1 * smoker.big})`, opacity: 0 },
        ],
        { duration: rand(1500, 2300) },
      ).onfinish = () => puff.remove();
    };

    // --- Loop ---
    const tick = (now: number) => {
      walkHer(now, last ? Math.min(0.1, (now - last) / 1000) : 0);
      last = now;
      if (!active.has(id)) return; // she took him off the screen
      if (trail && hitAt && played(clip, now)) {
        hitAt = 0;
        flee(now);
      }
      if (hitAt && impact && now - hitAt >= 1000 * impact[1] / impact[2]) {
        hitAt = 0;
        if (lives) flee(now);
        else {
          setClip('dead', now);
          deadAt = now;
          from = { x, y };
        }
      }
      if (deadAt) {
        // Little hop while it tips over, then drops off the bottom of the screen head first.
        const t = (now - deadAt) / 1000;
        y = from.y - 420 * t + 1100 * t * t;
        const tip = Math.min(1, t / 0.45);
        spin = (faceRight ? 1 : -1) * (180 * tip * tip * (3 - 2 * tip) + Math.sin(t * 14) * 6 * tip);
        if (y - SIZE > innerHeight && !her && !stage.querySelector('.feather')) return finish(); // lets the last pieces float down
      } else if (hitAt) {
        // Make room for the rug and the falling bagels if clicked at the screen edge.
        if (clip === 'cover') {
          const margin = Math.min(innerWidth / 2, SIZE * 0.47);
          const target = Math.max(margin, Math.min(innerWidth - margin, from.x));
          x = from.x + (target - from.x) * Math.min(1, Math.max(0, (now - hitAt) / 400));
        }
      } else if (clip === 'up') {
        flat = Math.max(0, 1 - (now - clipStart) / length('up'));
        if (played('up', now)) resume(now);
      } else if (her && her.mode !== 'out') {
        if (her.mode === 'in') wait(now);
      } else if (idleUntil) {
        if (clip === 'hood') {
          if (now > idleUntil) flee(now);
        } else if (now > idleUntil) wander(now);
        else if (clip === 'open') unwrap(now);
        else if (drives || kind === 'crotte') eat(now);
        else if (smoker) smoke(now);
      } else {
        const t = Math.min(1, Math.max(0, (now - legStart) / legMs));
        const e = flies && clip === 'fly' ? t * t * (3 - 2 * t) : t;
        x = from.x + (to.x - from.x) * e;
        y = from.y + (to.y - from.y) * e;
        lift = flies && clip === 'fly' ? Math.sin(Math.PI * t) * 110 : 0;
        if (t === 1 && leaving) return finish();
        if (t === 1 && trail && lives === 2) {
          setClip('hood', now);
          idleUntil = now + length('hood') * 2;
        } else if (t === 1 && drives && !hasJar) {
          setClip('open', now);
          idleUntil = now + OPEN_MS;
        } else if (t === 1) {
          munched = 0;
          setClip('idle', now);
          idleUntil = now + (flies ? rand(1100, 2600) : STOP_MS + IDLE_MS * (kind === 'crotte' || Math.random() < 0.6 ? 1 : 2));
          if (!flies) clipStart = now + STOP_MS;
          puffed = 0;
          if (flies && Math.random() < 0.7) coo();
        }
      }

      let frame: number;
      const until = clip === 'idle' ? clipStart - now : legStart - now;
      if (hitAt && impact) {
        frame = impact[0] + 2 * Math.max(0, Math.floor((now - hitAt) * impact[2] / 1000));
      } else if (CLIPS.stop && (clip === 'idle' || clip === 'walk') && until > 0) {
        const [first, count] = CLIPS.stop;
        const t = Math.min(count - 1, Math.floor((until / STOP_MS) * count));
        frame = first + (clip === 'walk' ? t : count - 1 - t);
      } else {
        const pose = clip === 'fly' && trail && lives === 2 ? 'hoodrun' : clip;
        const [first, count, fps] = CLIPS[pose]!;
        const at = stride && clip === 'walk' ? ((now - legStart) / 1000) * fps + (smoker ? STOP_AT * count : 0) : ((now - clipStart) / 1000) * fps;
        frame = first + Math.floor(Math.max(0, at)) % count;
        if (clip === 'up') frame = first + Math.max(0, count - 1 - Math.floor(at));
      }
      if (frame !== drawn) {
        drawn = frame;
        if (impact) {
          ctx.clearRect(0, 0, canvas.width, px);
          const cells = hitAt ? 2 : 1;
          ctx.drawImage(sheet, (frame % COLS) * CELL, Math.floor(frame / COLS) * CELL, CELL * cells, CELL,
            (canvas.width - cells * px) / 2, 0, cells * px, px);
        } else drawCell(ctx, frame, px);
      }
      if (trail) {
        const action = clip === 'cover' || clip === 'storm' ? clip : lives === 2 ? 'hood' : 'normal';
        trail(now, x, y, faceRight, clip === 'fly', deadAt, action, Math.max(0, now - hitAt));
      }
      const top = y - lift - SIZE * FEET;
      canvas.style.transform = `translate(${x - width * SIZE / 2}px, ${top}px) rotate(${spin}deg) scaleX(${faceRight ? 1 : -1})`;
      const far = 1 - lift / 220;
      shadow.style.transform = `translate(${x - 50}px, ${y - 11}px) scale(${far})`;
      shadow.style.opacity = deadAt ? '0' : String(0.9 * far);
    };

    try {
      await sheet.decode();
    } catch {
      if (pending.get(id) === stop) finish();
      return;
    }
    if (pending.get(id) !== stop) return;
    pending.delete(id);
    if (!active.size) {
      audio = new AudioContext();
      document.body.append(senders);
      window.visible('pest', true);
      addEventListener('mousemove', onMove);
      addEventListener('mousedown', onDown);
      raf = requestAnimationFrame(animate);
    }
    active.set(id, { stop, tick, over, hit });
    if (author) senders.append(badge);
    document.body.append(stage);
    const now = performance.now();
    clipStart = now;
    // Separate entry lanes for /gang. The inspector walks up from below.
    if (entry === 'bottom') {
      x = innerWidth / 2 - 2 * (stride ?? 0);
      y = innerHeight + SIZE * FEET;
      go(now, { x: innerWidth / 2, y: innerHeight - 20 }, false, WALK);
    } else if (entry) {
      y = Math.min(innerHeight - 20, Math.max(SIZE * FEET, innerHeight * { left: 0.42, right: 0.68, 'left-low': 0.88, 'right-high': 0.36 }[entry]));
      const inset = Math.min(SIZE * 0.85, innerWidth * 0.23);
      go(now, { x: fromLeft ? inset : innerWidth - inset, y }, false, WALK);
    } else if (flies) go(now, { x: innerWidth * rand(0.3, 0.7), y: innerHeight * rand(0.5, 0.85) }, true, 620);
    else go(now, { x: fromLeft ? SIZE * 0.8 : innerWidth - SIZE * 0.8, y }, false, WALK);
  };
}
