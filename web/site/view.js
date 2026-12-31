// Draws the world: terrain, props, everyone in it, day and night, and hit effects.
const IDLE = 0, WALK = 1, RUN = 2, SWING = 3;
const css = ([r, g, b, a = 1]) => `rgb(${r * 255} ${g * 255} ${b * 255} / ${a})`;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const NUMBER_COLORS = ["#ffbfb8", "#ffd133", "#ff7326"];
const HEAL_COLOR = "#4de64d";

export async function loadImages(paths) {
  const images = {};
  await Promise.all([...new Set(paths)].map(async (path) => {
    const img = new Image();
    img.src = path;
    await img.decode();
    images[path] = img;
  }));
  return images;
}

const PEOPLE = ["idle", "walk", "run", "slash"].flatMap((a) => [`assets/sprites/character/${a}.png`, `assets/sprites/bandit/${a}.png`]);
const FIXED = [...PEOPLE, "assets/sprites/wolf/wolf.png", "assets/sprites/wolf/wolf_howl.png", "assets/icons/quest_board.png", "assets/icons/gold_icon.png"];

export function imagePaths(data) {
  const props = data.props.flatMap((p) => p.scatter ?? (p.tex ? [p.tex] : []));
  return [...FIXED, ...props, ...Object.values(data.items).map((i) => `assets/icons/${i.icon}`).filter((p) => p.endsWith(".png"))];
}

export class View {
  zoom = 1;
  x = 0;
  y = 0;
  following = true;
  manual = false;
  director = true;
  trauma = 0;
  effects = [];
  numbers = [];
  moves = new Map();
  tints = new Map();

  constructor(canvas, data, images) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.data = data;
    this.images = images;
    this.scenery = data.props.map((p) => this.prepare(p));
    this.input();
    this.resize();
    addEventListener("resize", () => this.resize());
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.w = innerWidth;
    this.h = innerHeight;
    this.canvas.width = this.w * this.dpr;
    this.canvas.height = this.h * this.dpr;
    // The world is 600px tall; larger windows magnify it instead of showing its edges.
    this.fit = Math.max(1, this.h / 720);
  }

  reset() {
    this.following = true;
    this.manual = false;
    this.zoom = 1;
    this.trauma = 0;
    this.effects = [];
    this.numbers = [];
    this.moves.clear();
    this.snap = true;
  }

  prepare(p) {
    if (p.scatter) {
      const marks = Array.from({ length: p.count }, () => ({
        img: this.images[p.scatter[Math.floor(Math.random() * p.scatter.length)]],
        x: p.x + Math.random() * p.w, y: p.y + Math.random() * p.h,
        s: 0.9 + Math.random() * 0.5, r: (Math.random() - 0.5) * 0.3,
      }));
      return { ...p, marks };
    }
    if (!p.tex) return { ...p, fill: css(p.color) };
    const sheet = this.tinted(p.tex, p.tint);
    if (!p.w) return { ...p, sheet, w: sheet.width * p.scale, h: sheet.height * p.scale, single: true };
    const pattern = this.ctx.createPattern(sheet, "repeat");
    pattern.setTransform(new DOMMatrix().translate(p.x, p.y).scale(p.scale ?? 1));
    return { ...p, fill: pattern };
  }

  /** An image multiplied by a tint; `bright` doubles it for the flash on a hit. */
  tinted(path, tint = [1, 1, 1], bright = false) {
    const img = this.images[path];
    if (!bright && tint[0] === 1 && tint[1] === 1 && tint[2] === 1) return img;
    const key = `${path}|${tint}|${bright}`;
    let sheet = this.tints.get(key);
    if (!sheet) {
      sheet = document.createElement("canvas");
      sheet.width = img.width;
      sheet.height = img.height;
      const c = sheet.getContext("2d");
      c.drawImage(img, 0, 0);
      c.globalCompositeOperation = "multiply";
      c.fillStyle = css([...tint.slice(0, 3)]);
      c.fillRect(0, 0, img.width, img.height);
      if (bright) {
        c.globalCompositeOperation = "lighter";
        c.fillStyle = "#999";
        c.fillRect(0, 0, img.width, img.height);
      }
      c.globalCompositeOperation = "destination-in";
      c.drawImage(img, 0, 0);
      this.tints.set(key, sheet);
    }
    return sheet;
  }

  input() {
    const touches = new Map();
    let pinch = 0;
    const spread = () => {
      const [a, b] = [...touches.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const el = this.canvas;
    el.addEventListener("pointerdown", (e) => {
      el.setPointerCapture(e.pointerId);
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) pinch = spread();
      this.following = false;
      this.manual = true;
    });
    el.addEventListener("pointermove", (e) => {
      const last = touches.get(e.pointerId);
      if (!last) return;
      if (touches.size === 1) {
        this.x -= (e.clientX - last.x) / this.scale;
        this.y -= (e.clientY - last.y) / this.scale;
      }
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        const now = spread();
        this.zoom = clamp(this.zoom * (now / pinch), 0.5, 2.5);
        pinch = now;
      }
    });
    for (const end of ["pointerup", "pointercancel"]) el.addEventListener(end, (e) => touches.delete(e.pointerId));
    el.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.manual = true;
      this.zoom = clamp(this.zoom - Math.sign(e.deltaY) * 0.1, 0.5, 2.5);
    }, { passive: false });
  }

  get scale() { return this.zoom * this.fit; }

  recenter() {
    this.following = true;
    this.manual = false;
  }

  toggleDirector() {
    this.director = !this.director;
    if (this.director) this.recenter();
    else {
      this.zoom = 1;
      this.trauma = 0;
    }
    return this.director;
  }

  /** Plays one frame's events. */
  react(frame) {
    for (const [kind, ...v] of frame.ev) {
      if (kind === "hit") {
        const [key, x, y, amount, type, size, kx, ky] = v;
        this.numbers.push({ x, y, text: `-${amount}${type === 1 ? "!" : ""}`, color: NUMBER_COLORS[type], size, rise: type === 1 ? 36 : 24, life: type === 1 ? 0.85 : 0.6, age: 0 });
        this.effects.push({ key, kx, ky, age: 0 });
      } else if (kind === "heal") {
        this.numbers.push({ x: v[0], y: v[1], text: `+${v[2]}`, color: HEAL_COLOR, size: 1, rise: 24, life: 0.6, age: 0 });
      } else if (kind === "shake") {
        this.trauma = Math.min(1, this.trauma + v[0]);
      } else if (kind === "die") {
        const last = this.moves.get(`e${v[0]}`);
        if (last?.pose) this.effects.push({ ghost: last.pose, age: 0 });
      }
    }
  }

  follow(frame, real, moving) {
    const [hx, hy] = frame.h, { boss, travel } = frame.hud;
    const directed = this.director && !this.manual;
    if (this.following) {
      let tx = hx, ty = hy;
      const foe = directed && boss && frame.e.find((e) => e[0] === boss[0]);
      if (foe) {
        tx += (foe[2] - hx) * boss[4];
        ty += (foe[3] - hy) * boss[4];
      }
      const far = Math.hypot(tx - this.x, ty - this.y) > 600;
      const k = !directed || far || this.snap ? 1 : 1 - Math.exp(-6 * moving);
      this.x += (tx - this.x) * k;
      this.y += (ty - this.y) * k;
      this.snap = false;
    }
    if (directed) this.zoom += ((boss ? 1.5 : travel ? 0.8 : 1) - this.zoom) * (1 - Math.exp(-3 * moving));
    this.trauma = this.director ? Math.max(0, this.trauma - 2.5 * real) : 0;
  }

  /** Draws `frame`. `real` is seconds since the last draw, `moving` the same in game time. */
  draw(frame, real, moving) {
    this.follow(frame, real, moving);
    const c = this.ctx, s = this.scale;
    const shake = moving > 0 ? this.trauma ** 2 * 14 : 0;
    const ox = this.x + (Math.random() * 2 - 1) * shake, oy = this.y + (Math.random() * 2 - 1) * shake;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = "#1b1a22";
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    c.setTransform(s * this.dpr, 0, 0, s * this.dpr, (this.w / 2 - ox * s) * this.dpr, (this.h / 2 - oy * s) * this.dpr);
    const left = ox - this.w / 2 / s, right = ox + this.w / 2 / s;
    this.terrain(left, right, frame.hud.dungeon);
    this.places(frame);
    for (const [, id, x, y] of frame.d) this.pickup(id, x, y, frame.t);

    this.effects = this.effects.filter((e) => (e.age += moving) < (e.ghost ? 0.25 : 0.18));
    const seen = new Set();
    const cast = [];
    frame.e.forEach(([uid, def, x, y, act, face, hp, max, windup]) => {
      const { sprite, size, tint } = this.data.enemies[def];
      cast.push({ key: `e${uid}`, sprite, size, tint, x, y, act, face, windup, bar: frame.hud.target?.[0] === uid && !frame.hud.boss ? hp / max : null });
    });
    frame.a.forEach(([x, y, act, face, dead, name], i) => {
      if (!dead) cast.push({ key: `a${i}`, sprite: "character", size: 40, tint: this.data.allies[i], x, y, act, face, name });
    });
    const [x, y, act, face, dead] = frame.h;
    if (!dead) cast.push({ key: "h", sprite: "character", size: 40, tint: this.data.jobs[frame.hud.job].tint, x, y, act, face, hero: true });
    cast.sort((a, b) => a.y - b.y);
    for (const who of cast) {
      seen.add(who.key);
      if (who.x > left - 80 && who.x < right + 80) this.person(who, frame.t);
    }
    for (const key of this.moves.keys()) if (!seen.has(key)) this.moves.delete(key);
    for (const e of this.effects) if (e.ghost) this.pose(e.ghost, 1 + 0.4 * (e.age / 0.25), 1 - e.age / 0.25);

    this.nightfall(frame.t);
    for (const who of cast) this.overhead(who);
    this.floating(moving);
  }

  terrain(left, right, dungeon) {
    const c = this.ctx;
    for (const p of this.scenery) {
      if (p.vault && !dungeon) continue;
      if (p.x > right + 100 || p.x + (p.w ?? 0) < left - 100) continue;
      if (p.marks) {
        for (const m of p.marks) {
          if (m.x < left - 40 || m.x > right + 40) continue;
          c.save();
          c.translate(m.x, m.y);
          c.rotate(m.r);
          c.drawImage(m.img, -m.img.width * m.s / 2, -m.img.height * m.s / 2, m.img.width * m.s, m.img.height * m.s);
          c.restore();
        }
      } else if (p.single) {
        c.drawImage(p.sheet, p.x - p.w / 2, p.y - p.h / 2, p.w, p.h);
      } else {
        c.fillStyle = p.fill;
        c.fillRect(p.x, p.y, p.w, p.h);
      }
    }
  }

  places({ t, hud }) {
    const c = this.ctx, board = this.images["assets/icons/quest_board.png"];
    c.textAlign = "center";
    for (const [x, y] of this.data.boards) {
      const w = board.width * 1.8, h = board.height * 1.8;
      c.drawImage(board, x - w / 2, y - h / 2, w, h);
      if (hud.marker) this.label("!", x, y - 32, 28, "#ffd91a");
    }
    const diamond = (x, y, w, h, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(x, y - h);
      c.lineTo(x + w, y);
      c.lineTo(x, y + h);
      c.lineTo(x - w, y);
      c.fill();
    };
    const disc = (x, y, r, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
    };
    const [jx, jy] = this.data.spots.JobCrystal, pulse = 1.07 - 0.07 * Math.cos(t / 1200 * Math.PI);
    diamond(jx, jy, 15 * pulse, 26 * pulse, "rgb(89 217 255 / .9)");
    diamond(jx, jy, 7, 14, "rgb(217 255 255 / .95)");
    this.label("Job Crystal", jx, jy + 44, 12, "#bff2ff");
    const [gx, gy] = this.data.spots.VaultGate, ring = 1.06 - 0.06 * Math.cos(t / 1000 * Math.PI);
    disc(gx, gy, 30 * ring, "rgb(140 64 217 / .85)");
    disc(gx, gy, 18, "rgb(31 10 56 / .95)");
    this.label("Vault Gate", gx, gy + 48, 12, "#d9b3ff");
  }

  pickup(id, x, y, t) {
    const img = this.images[`assets/icons/${id ? this.data.items[id].icon : "gold_icon.png"}`];
    if (!img) return;
    const bob = -1.5 + 1.5 * Math.cos(t / 700 * Math.PI), k = 16 / Math.max(img.width, img.height);
    this.ctx.drawImage(img, x - img.width * k / 2, y + bob - img.height * k / 2, img.width * k, img.height * k);
  }

  person(who, t) {
    let move = this.moves.get(who.key);
    if (!move || move.act !== who.act) {
      move = { act: who.act, since: t };
      this.moves.set(who.key, move);
    }
    const pose = { ...this.still(who.sprite, who.act, who.face, (t - move.since) / 1000), sprite: who.sprite, tint: who.tint, size: who.size, x: who.x, y: who.y };
    move.pose = pose;
    const hit = this.effects.findLast((e) => e.key === who.key);
    if (hit) {
      const back = 4 * Math.max(0, 1 - hit.age / 0.18);
      pose.x += hit.kx * back;
      pose.y += hit.ky * back;
    }
    if (who.windup) {
      this.ctx.fillStyle = `rgb(255 60 40 / ${0.2 + 0.15 * Math.sin(t / 60)})`;
      this.ctx.beginPath();
      this.ctx.arc(who.x, who.y, who.size * 0.8, 0, 7);
      this.ctx.fill();
    }
    this.pose({ ...pose, bright: hit && hit.age < 0.12 });
  }

  /** The sheet and source rectangle for one moment of an animation. */
  still(sprite, act, face, time) {
    const at = (fps, count, once) => (once ? Math.min(count - 1, Math.floor(time * fps)) : Math.floor(time * fps) % count);
    if (sprite === "wolf") {
      const flip = face === 1, sheet = "assets/sprites/wolf/wolf.png";
      if (act === IDLE) return { sheet: "assets/sprites/wolf/wolf_howl.png", sx: 0, sy: 0, sw: 64, sh: 64, flip };
      if (act === SWING) return { sheet, sx: at(10, 5, true) * 64, sy: 0, sw: 64, sh: 64, flip };
      return { sheet, sx: 320 + at(8, 4) * 64, sy: 0, sw: 64, sh: 40, flip };
    }
    const name = ["idle", "walk", "run", "slash"][act], folder = `assets/sprites/${sprite}/${name}.png`;
    // The hero's sword swing is drawn on a wider cell than the other animations.
    const cell = act === SWING && sprite === "character" ? 128 : 64;
    const i = act === IDLE ? at(2, 2) : act === WALK ? at(8, 9) : act === RUN ? at(12, 8) : at(12, 6, true);
    return { sheet: folder, sx: i * cell, sy: face * cell, sw: cell, sh: cell };
  }

  pose(p, grow = 1, alpha = 1) {
    const c = this.ctx, k = (p.size / 64) * grow, w = p.sw * k, h = p.sh * k;
    c.save();
    c.globalAlpha = alpha * (p.tint?.[3] ?? 1);
    c.translate(p.x, p.y);
    if (p.flip) c.scale(-1, 1);
    c.drawImage(this.tinted(p.sheet, p.tint, p.bright), p.sx, p.sy, p.sw, p.sh, -w / 2, -h / 2, w, h);
    c.restore();
  }

  overhead({ x, y, size, name, bar }) {
    const c = this.ctx;
    if (name) this.label(name, x, y - size * 0.62, 10, "#dfe9ff");
    if (bar !== null && bar !== undefined) {
      c.fillStyle = "#382414";
      c.fillRect(x - 16, y - size * 0.62 - 6, 32, 5);
      c.fillStyle = "#bf2626";
      c.fillRect(x - 16, y - size * 0.62 - 6, 32 * bar, 5);
    }
  }

  label(text, x, y, size, color) {
    const c = this.ctx;
    c.font = `600 ${size}px system-ui, sans-serif`;
    c.textAlign = "center";
    c.lineWidth = size / 5;
    c.lineJoin = "round";
    c.strokeStyle = "rgb(0 0 0 / .75)";
    c.strokeText(text, x, y);
    c.fillStyle = color;
    c.fillText(text, x, y);
  }

  floating(moving) {
    this.numbers = this.numbers.filter((n) => (n.age += moving) < n.life);
    for (const n of this.numbers) {
      const k = n.age / n.life;
      this.ctx.globalAlpha = 1 - k;
      this.label(n.text, n.x, n.y - 10 - n.rise * k, 14 * n.size, n.color);
    }
    this.ctx.globalAlpha = 1;
  }

  nightfall(t) {
    const frames = this.data.daynight, at = (t % 360000) / 360000;
    const i = Math.max(0, frames.findIndex((f, n) => n + 1 < frames.length && at >= f[0] && at <= frames[n + 1][0]));
    const [t0, a] = frames[i], [t1, b] = frames[i + 1], k = (at - t0) / (t1 - t0);
    const tint = a.map((v, n) => v + (b[n] - v) * k);
    if (tint[0] === 1 && tint[1] === 1 && tint[2] === 1) return;
    const c = this.ctx;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "multiply";
    c.fillStyle = css([...tint.slice(0, 3)]);
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    c.restore();
  }

  /** Draws a standing enemy or an icon into the codex portrait. */
  portrait(canvas, { enemy, item }) {
    const c = canvas.getContext("2d");
    c.clearRect(0, 0, 128, 128);
    c.imageSmoothingEnabled = false;
    if (enemy !== undefined) {
      const { sprite, tint } = this.data.enemies[enemy], s = this.still(sprite, IDLE, 2, 0);
      c.drawImage(this.tinted(s.sheet, tint), s.sx, s.sy, s.sw, s.sh, 0, 0, 128, 128);
    } else if (item !== undefined) {
      const img = this.images[`assets/icons/${Object.values(this.data.items)[item].icon}`];
      if (img) c.drawImage(img, 0, 0, 128, 128);
    }
  }
}
