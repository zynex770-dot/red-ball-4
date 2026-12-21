(() => {
'use strict';

/* =====================================================================
   RED BALL ADVENTURE  –  vanilla JS + Canvas
   ===================================================================== */

/* ---------- helpers ---------- */
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const TAU = Math.PI * 2;
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hash(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

/* ---------- constants ---------- */
const R = 22, GRAV = 2000, JUMP = -780, MAXV = 300, MAXFALL = 1100;
const STEP = 1 / 120, DEATH_Y = 950, LEVELS = 10;
const SAVE_KEY = 'redball_adventure_v1';

const THEMES = [
  { skyTop:'#3d9cf5', skyBot:'#c4ebff', sun:'#fff3b0', mount:'#86a8d6', snow:'#ffffff', hill1:'#7fd17f', hill2:'#57bb5a', g1:'#7ddf5a', g2:'#3fae3f', d1:'#a8703a', d2:'#7a4a22', cloud:'#ffffff', bush:'#3fa646', leaf:'#2e9a3a' },
  { skyTop:'#2f86e6', skyBot:'#d2f1ff', sun:'#fffbd0', mount:'#7d9fd0', snow:'#ffffff', hill1:'#6fcf86', hill2:'#43b366', g1:'#6fe06a', g2:'#35a548', d1:'#9c6a3a', d2:'#6e4422', cloud:'#ffffff', bush:'#36a05a', leaf:'#2a9150' },
  { skyTop:'#5a8fe0', skyBot:'#ffe2b8', sun:'#fff0c0', mount:'#9a8fc4', snow:'#fff6ea', hill1:'#8cc766', hill2:'#5fae4a', g1:'#9be05a', g2:'#52a63a', d1:'#a06a38', d2:'#6c4220', cloud:'#fff5e6', bush:'#4fa23c', leaf:'#3d9230' },
  { skyTop:'#33468f', skyBot:'#ff9f7a', sun:'#ffd9a0', mount:'#6a5f9e', snow:'#ffe9e0', hill1:'#5b9a5a', hill2:'#3f8247', g1:'#63c24f', g2:'#2f8d3a', d1:'#8f5a2e', d2:'#5f3a1c', cloud:'#ffd0c0', bush:'#2f8a3c', leaf:'#257a33' }
];
const themeFor = n => THEMES[n <= 3 ? 0 : n <= 6 ? 1 : n <= 8 ? 2 : 3];

/* ---------- save data ---------- */
let save = { unlocked: 1, best: {}, sound: true };
try {
  const s = JSON.parse(localStorage.getItem(SAVE_KEY));
  if (s && typeof s === 'object') {
    if (Number.isFinite(s.unlocked)) save.unlocked = clamp(s.unlocked | 0, 1, LEVELS);
    if (s.best && typeof s.best === 'object') save.best = s.best;
    if (typeof s.sound === 'boolean') save.sound = s.sound;
  }
} catch (e) {}
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

/* ---------- audio (synthesised, no assets) ---------- */
let actx = null;
function ensureAudio() {
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) { try { actx = new AC(); } catch (e) { actx = null; } }
  }
  if (actx && actx.state === 'suspended') actx.resume().catch(() => {});
}
function tone(f, dur, type, vol, slide, delay) {
  if (!save.sound || !actx) return;
  const t = actx.currentTime + (delay || 0);
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type || 'square';
  o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), t + dur);
  g.gain.setValueAtTime(vol || 0.06, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(actx.destination);
  o.start(t); o.stop(t + dur + 0.03);
}
const SFX = {
  jump() { tone(330, .16, 'square', .05, 420); },
  coin() { tone(988, .07, 'square', .045); tone(1319, .12, 'square', .045, 0, .06); },
  star() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, .14, 'triangle', .07, 0, i * .07)); },
  stomp() { tone(240, .14, 'square', .07, -160); tone(520, .08, 'triangle', .05, 0, .03); },
  hurt() { tone(420, .35, 'sawtooth', .07, -340); },
  check() { tone(660, .1, 'triangle', .07); tone(880, .18, 'triangle', .07, 0, .09); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .2, 'triangle', .08, 0, i * .11)); },
  over() { [392, 330, 262, 196].forEach((f, i) => tone(f, .25, 'sawtooth', .06, 0, i * .18)); },
  click() { tone(520, .06, 'square', .04); },
  land() { tone(120, .08, 'sine', .08, -40); }
};

/* ---------- canvas / view ---------- */
const canvas = $('game'), ctx = canvas.getContext('2d');
let SW = 0, SH = 0, DPR = 1, scale = 1, viewW = 800, viewH = 560;
let vx0 = 0, vx1 = 0;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  SW = window.innerWidth; SH = window.innerHeight;
  canvas.width = Math.floor(SW * DPR); canvas.height = Math.floor(SH * DPR);
  canvas.style.width = SW + 'px'; canvas.style.height = SH + 'px';
  scale = Math.min(SH / 560, SW / 820);
  viewW = SW / scale; viewH = SH / scale;
}

/* ---------- game state ---------- */
const G = { state: 'menu', level: 1, lives: 3, score: 0, coins: 0, stars: 0, time: 0, t: 0, finished: false, finishT: 0 };
let lv = null;
const cam = { x: 0, y: 0 };
const P = {
  x: 0, y: 0, vx: 0, vy: 0, onGround: false, ground: null, coyote: 0, buffer: 0, jumping: false,
  angle: 0, dead: false, deadT: 0, invuln: 0, sq: 0, lookX: 0, lookY: 0, blinkT: 2, blinkAnim: 0, dustT: 0
};
let resp = { x: 0, y: 0 };
let acc = 0, last = performance.now();
const parts = [], texts = [];

/* ---------- input ---------- */
const input = { left: false, right: false, jump: false, edge: false };
const kb = { left: false, right: false, jump: false };
const tc = { left: false, right: false, jump: false };
function syncInput() { input.left = kb.left || tc.left; input.right = kb.right || tc.right; input.jump = kb.jump || tc.jump; }
function releaseKeys() {
  kb.left = kb.right = kb.jump = false; tc.left = tc.right = tc.jump = false;
  dp.clear(); syncInput();
  ['bLeft', 'bRight', 'bJump'].forEach(id => $(id).classList.remove('down'));
}

/* =====================================================================
   LEVEL GENERATION  (deterministic, 10 progressively harder levels)
   ===================================================================== */
function generateLevel(n) {
  const rnd = mulberry32(n * 7919 + 101);
  const rr = (a, b) => a + (b - a) * rnd();
  const ri = (a, b) => Math.floor(a + (b - a + 1) * rnd());
  const d = (n - 1) / 9;                 // difficulty 0..1
  const L = 3400 + (n - 1) * 640;        // length before the finish area
  const lv = { n, solids: [], movers: [], spikes: [], saws: [], coins: [], stars: [], enemies: [], checkpoints: [], decos: [], flag: null, start: null, length: 0 };

  const ground = (x, y, w) => lv.solids.push({ x, y, w, h: 1300, kind: 'ground' });
  const coin = (x, y) => lv.coins.push({ x, y, r: 12, got: false, ph: rnd() * 6.28 });
  const coinLine = (x, y, c) => { for (let i = 0; i < c; i++) coin(x + i * 38, y); };
  const coinArc = (x0, x1, by, h, c) => {
    for (let i = 0; i < c; i++) { const t = c === 1 ? .5 : i / (c - 1); coin(x0 + (x1 - x0) * t, by - 4 * h * t * (1 - t)); }
  };
  const walker = (x0, x1, y) => lv.enemies.push({
    type: 'walker', x: (x0 + x1) / 2, y: y - 20, r: 20, x0, x1, dir: rnd() < .5 ? -1 : 1,
    speed: 45 + d * 65 + rnd() * 20, alive: true, dead: 0, ph: rnd() * 6
  });
  const bat = (cx, cy) => lv.enemies.push({
    type: 'bat', cx, cy, x: cx, y: cy, r: 18, ax: rr(60, 130), ay: rr(20, 40), sp: rr(1.0, 1.5) + d * .5,
    t: rnd() * 6, alive: true, dead: 0
  });
  let stars = 0;
  const starX = [L * .2, L * .5, L * .78];
  const placeStar = (sx, sy) => { lv.stars.push({ x: sx, y: sy, r: 17, got: false, ph: rnd() * 6 }); stars++; };

  const wt = [['flat', 3], ['step', 2], ['gap', 2]];
  if (n >= 2) wt.push(['float', 2], ['spikes', 2]);
  if (n >= 4) wt.push(['mover', 2]);
  if (n >= 5) wt.push(['saw', 2]);
  const tot = wt.reduce((a, b) => a + b[1], 0);
  const pick = () => { let r = rnd() * tot; for (const [t, w] of wt) { if ((r -= w) < 0) return t; } return 'flat'; };

  let x = 0, gy = 420;
  ground(0, gy, 700);
  lv.start = { x: 120, y: gy - R - 1 };
  x = 700;
  let mustFlat = true, lastType = 'flat', lastCp = 0;

  while (x < L) {
    let type;
    if (mustFlat) { type = 'flat'; mustFlat = false; }
    else {
      type = pick();
      if (type === lastType && type !== 'flat' && type !== 'step') type = 'flat';
    }
    lastType = type;

    if (type === 'flat') {
      const w = ri(380, 640);
      ground(x, gy, w);
      const cpOK = x - lastCp > 1900 && x < L - 900;
      if (cpOK) { lv.checkpoints.push({ x: x + 70, y: gy, active: false }); lastCp = x; }
      else {
        const pe = n === 1 ? .4 : .3 + .5 * d;
        if (rnd() < pe) walker(x + 40, x + w - 40, gy);
        if (n >= 6 && rnd() < .4) bat(x + w / 2, gy - 125 - rr(0, 25));
      }
      coinLine(x + w / 2 - 76, gy - 40, 5);
      if (stars < 3 && x + w * .5 >= starX[stars]) placeStar(x + w / 2, gy - 105);
      x += w;
    }
    else if (type === 'step') {
      let ny = rnd() < .55 ? gy - ri(45, 85) : gy + ri(55, 100);
      ny = clamp(ny, 290, 480);
      if (Math.abs(ny - gy) < 30) ny = gy;
      gy = ny;
      const w = ri(340, 520);
      ground(x, gy, w);
      if (n >= 2 && rnd() < .3 + .3 * d) walker(x + 40, x + w - 40, gy);
      coinLine(x + w / 2 - 76, gy - 40, 5);
      x += w;
    }
    else if (type === 'gap') {
      const gw = Math.round(clamp(rr(95, 125) + 65 * d, 95, 190));
      const gy0 = gy;
      coinArc(x - 10, x + gw + 10, gy0 - 40, 80, 5);
      if (stars < 3 && x >= starX[stars]) placeStar(x + gw / 2, gy0 - 125);
      x += gw;
      gy = clamp(gy + ri(-45, 40), 300, 470);
      const w = ri(380, 560);
      ground(x, gy, w);
      if (n >= 2 && rnd() < .35) walker(x + 70, x + w - 40, gy);
      x += w;
    }
    else if (type === 'float') {
      const k = ri(2, 3), pwid = Math.round(rr(100, 128) - 22 * d), g = Math.round(rr(55, 85) + 45 * d);
      let cx = x, py = gy;
      const plats = [];
      for (let i = 0; i < k; i++) {
        cx += g;
        const y = clamp(py + ri(-55, 35), gy - 80, gy + 40);
        const p = { x: cx, y, w: pwid, h: 26, kind: 'plat' };
        lv.solids.push(p); plats.push(p);
        coinLine(cx + pwid / 2 - 38, y - 46, 3);
        cx += pwid; py = y;
      }
      cx += g;
      gy = clamp(py + ri(-50, 35), 300, 470);
      const w = ri(380, 540);
      ground(cx, gy, w);
      if (stars < 3 && x >= starX[stars]) { const p = plats[Math.floor(k / 2)]; placeStar(p.x + pwid / 2, p.y - 115); }
      x = cx + w;
    }
    else if (type === 'spikes') {
      const two = n >= 6;
      const w = two ? 820 : ri(520, 600);
      ground(x, gy, w);
      const cnt = () => ri(2, 2 + Math.round(2 * d));
      const addPatch = (px, c) => { lv.spikes.push({ x: px, y: gy, n: c, w: c * 30, h: 30 }); coinArc(px - 30, px + c * 30 + 30, gy - 40, 95, 5); };
      if (two) {
        addPatch(x + 200, cnt());
        const c2 = cnt(); addPatch(x + w - 210 - c2 * 30, c2);
      } else {
        const c = cnt(); addPatch(x + w / 2 - c * 15, c);
      }
      if (stars < 3 && x >= starX[stars]) placeStar(x + w / 2, gy - 135);
      x += w;
    }
    else if (type === 'mover') {
      const pw = ri(340, 440), mw = 120;
      const m = { x: x + 4, y: gy, w: mw, h: 26, kind: 'mover', x0: x + 4, x1: x + pw - mw - 4, dir: 1, speed: 70 + 55 * d, dx: 0 };
      lv.solids.push(m); lv.movers.push(m);
      coinArc(x, x + pw, gy - 60, 50, 6);
      if (stars < 3 && x >= starX[stars]) placeStar(x + pw / 2, gy - 130);
      x += pw;
      const w = ri(380, 520);
      ground(x, gy, w);
      x += w;
    }
    else if (type === 'saw') {
      const w = ri(560, 720);
      ground(x, gy, w);
      const cnt = d > .7 ? 2 : 1;
      for (let i = 0; i < cnt; i++) {
        const sx = cnt === 1 ? x + w / 2 : x + w * (i ? .7 : .3);
        const amp = (d > .5 && rnd() < .5) ? ri(40, 70) : 0;
        lv.saws.push({ x: sx, y: gy - 6, r: 27, amp, cx: sx, ph: rnd() * 6.28, spin: 0 });
        coinArc(sx - 60, sx + 60, gy - 40, 100, 5);
      }
      if (stars < 3 && x >= starX[stars]) placeStar(x + w / 2, gy - 135);
      x += w;
    }
  }

  // finish area
  ground(x, gy, 900);
  lv.flag = { x: x + 450, y: gy };
  lv.length = x + 900;
  coinLine(x + 120, gy - 40, 5);
  let j = 0;
  while (stars < 3) { placeStar(x + 150 + j * 140, gy - 100); j++; }

  // invisible walls
  lv.solids.push({ x: -60, y: -2000, w: 60, h: 4000, kind: 'wall' });
  lv.solids.push({ x: lv.length, y: -2000, w: 60, h: 4000, kind: 'wall' });

  // merge touching ground blocks of equal height (smooth rolling)
  const gs = lv.solids.filter(s => s.kind === 'ground').sort((a, b) => a.x - b.x);
  const merged = [];
  for (const s of gs) {
    const m = merged[merged.length - 1];
    if (m && m.y === s.y && Math.abs(m.x + m.w - s.x) < 0.5) m.w = s.x + s.w - m.x;
    else merged.push(s);
  }
  lv.solids = lv.solids.filter(s => s.kind !== 'ground').concat(merged);

  // decorations
  const nearHaz = px =>
    lv.spikes.some(s => px > s.x - 40 && px < s.x + s.w + 40) ||
    lv.saws.some(s => Math.abs(px - s.x) < 110) ||
    lv.checkpoints.some(c => Math.abs(px - c.x) < 50) ||
    Math.abs(px - lv.flag.x) < 60 || Math.abs(px - lv.start.x) < 30;
  for (const g of merged) {
    let dx = g.x + 50;
    while (dx < g.x + g.w - 50) {
      const t = rnd();
      if (!nearHaz(dx)) lv.decos.push({ x: dx, y: g.y, t: t < .35 ? 'bush' : t < .55 ? 'tree' : t < .8 ? 'flower' : 'rock', s: .8 + rnd() * .5 });
      dx += ri(90, 210);
    }
  }
  return lv;
}

/* =====================================================================
   PARTICLES / FLOATING TEXT
   ===================================================================== */
function spark(x, y, color, n, speed) {
  speed = speed || 160;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = speed * (.3 + Math.random() * .7);
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: .5 + Math.random() * .4, max: .9, size: 2 + Math.random() * 3, color, g: 500, kind: 0, rot: 0, vr: 0 });
  }
}
function dust(x, y, n) {
  for (let i = 0; i < n; i++) {
    parts.push({ x: x + (Math.random() - .5) * 16, y, vx: (Math.random() - .5) * 90, vy: -Math.random() * 60, life: .35 + Math.random() * .2, max: .5, size: 3 + Math.random() * 3, color: 'rgba(255,255,255,0.75)', g: 60, kind: 0, rot: 0, vr: 0 });
  }
}
function confetti(x, y) {
  const cols = ['#ff5252', '#ffd740', '#69f0ae', '#40c4ff', '#e040fb', '#ffffff'];
  for (let i = 0; i < 90; i++) {
    parts.push({ x, y, vx: (Math.random() - .5) * 520, vy: -200 - Math.random() * 520, life: 1.6 + Math.random() * 1.2, max: 2.8, size: 5 + Math.random() * 5, color: cols[i % cols.length], g: 700, kind: 1, rot: Math.random() * 6, vr: (Math.random() - .5) * 14 });
  }
}
function popText(x, y, txt, color) { texts.push({ x, y, txt, color: color || '#fff', life: 1.1 }); }
function updateParticles(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
  }
  for (let i = texts.length - 1; i >= 0; i--) {
    const t = texts[i]; t.life -= dt; t.y -= 45 * dt;
    if (t.life <= 0) texts.splice(i, 1);
  }
}

/* =====================================================================
   PHYSICS & GAMEPLAY
   ===================================================================== */
function collide(s) {
  const cx = clamp(P.x, s.x, s.x + s.w), cy = clamp(P.y, s.y, s.y + s.h);
  const dx = P.x - cx, dy = P.y - cy, d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return;
  let nx, ny, pen;
  if (d2 > 1e-6) { const d = Math.sqrt(d2); nx = dx / d; ny = dy / d; pen = R - d; }
  else {
    const l = P.x - s.x, r = s.x + s.w - P.x, t = P.y - s.y, b = s.y + s.h - P.y;
    const m = Math.min(l, r, t, b);
    if (m === t) { nx = 0; ny = -1; pen = t + R; }
    else if (m === l) { nx = -1; ny = 0; pen = l + R; }
    else if (m === r) { nx = 1; ny = 0; pen = r + R; }
    else { nx = 0; ny = 1; pen = b + R; }
  }
  P.x += nx * pen; P.y += ny * pen;
  const vn = P.vx * nx + P.vy * ny;
  if (vn < 0) { P.vx -= vn * nx; P.vy -= vn * ny; }
  if (ny < -0.55) { P.onGround = true; P.ground = s; }
}
function circleRect(cx, cy, r, rx, ry, rw, rh) {
  const x = clamp(cx, rx, rx + rw), y = clamp(cy, ry, ry + rh);
  const dx = cx - x, dy = cy - y;
  return dx * dx + dy * dy < r * r;
}

function kill() {
  if (P.dead || G.finished) return;
  P.dead = true; P.deadT = 0; G.lives--;
  SFX.hurt();
  spark(P.x, Math.min(P.y, DEATH_Y - 100), '#ff5252', 22, 260);
  spark(P.x, Math.min(P.y, DEATH_Y - 100), '#ffffff', 8, 200);
  updateHud();
}
function respawn() {
  P.x = resp.x; P.y = resp.y; P.vx = 0; P.vy = 0;
  P.dead = false; P.invuln = 1.8; P.ground = null; P.onGround = false; P.jumping = false;
  input.edge = false;
  updateCamera(0, true);
}
function finishLevel() {
  G.finished = true; G.finishT = 0;
  const bonus = 500 + G.lives * 200;
  G.score += bonus;
  popText(lv.flag.x, lv.flag.y - 190, 'BONUS +' + bonus, '#ffe14d');
  SFX.win(); confetti(lv.flag.x, lv.flag.y - 150);
  updateHud();
}

function updateEnemies(dt) {
  for (const e of lv.enemies) {
    if (!e.alive) { e.dead += dt; continue; }
    if (e.type === 'walker') {
      e.x += e.dir * e.speed * dt;
      if (e.x < e.x0) { e.x = e.x0; e.dir = 1; } else if (e.x > e.x1) { e.x = e.x1; e.dir = -1; }
      e.ph += dt * e.speed * 0.09;
    } else {
      e.t += dt;
      e.x = e.cx + Math.sin(e.t * e.sp) * e.ax;
      e.y = e.cy + Math.sin(e.t * e.sp * 1.7) * e.ay;
    }
  }
}

function update(dt) {
  G.time += dt;
  for (const m of lv.movers) {
    const ox = m.x;
    m.x += m.dir * m.speed * dt;
    if (m.x > m.x1) { m.x = m.x1; m.dir = -1; } else if (m.x < m.x0) { m.x = m.x0; m.dir = 1; }
    m.dx = m.x - ox;
    if (P.ground === m && !P.dead) P.x += m.dx;
  }
  updateEnemies(dt);
  for (const sw of lv.saws) { sw.spin += dt * 6; if (sw.amp) sw.x = sw.cx + Math.sin(G.time * 1.4 + sw.ph) * sw.amp; }

  if (P.dead) {
    P.deadT += dt;
    if (P.deadT > 0.9) { if (G.lives > 0) respawn(); else gameOver(); }
    return;
  }
  updatePlayer(dt);
  if (G.finished) {
    G.finishT += dt;
    if (G.finishT > 1.5 && G.state === 'playing') showComplete();
  }
}

function updatePlayer(dt) {
  const fin = G.finished;
  const dir = fin ? 0 : ((input.left ? -1 : 0) + (input.right ? 1 : 0));
  if (P.invuln > 0) P.invuln -= dt;

  // horizontal control
  if (dir !== 0) {
    let ac = P.onGround ? 2600 : 1700;
    if (P.vx * dir < 0) ac *= 1.7;
    P.vx += dir * ac * dt;
    if (Math.abs(P.vx) > MAXV) P.vx = Math.sign(P.vx) * MAXV;
  } else {
    const fr = (P.onGround ? 1500 : 320) * dt;
    if (Math.abs(P.vx) <= fr) P.vx = 0; else P.vx -= Math.sign(P.vx) * fr;
  }

  // jumping (coyote time + input buffer + variable height)
  if (P.onGround) P.coyote = 0.1; else P.coyote -= dt;
  if (input.edge) { P.buffer = 0.12; input.edge = false; } else P.buffer -= dt;
  if (!fin && P.buffer > 0 && P.coyote > 0) {
    P.vy = JUMP; P.buffer = 0; P.coyote = 0; P.onGround = false; P.ground = null; P.jumping = true; P.sq = 0.22;
    SFX.jump(); dust(P.x, P.y + R, 6);
  }
  if (P.jumping && !input.jump && P.vy < -380) P.vy = -380;
  if (P.vy >= 0) P.jumping = false;

  // integrate
  P.vy = Math.min(P.vy + GRAV * dt, MAXFALL);
  const wasG = P.onGround, preVy = P.vy;
  P.x += P.vx * dt; P.y += P.vy * dt;
  P.onGround = false; P.ground = null;
  for (let pass = 0; pass < 2; pass++) {
    for (const s of lv.solids) {
      if (s.x > P.x + R + 2 || s.x + s.w < P.x - R - 2 || s.y > P.y + R + 2 || s.y + s.h < P.y - R - 2) continue;
      collide(s);
    }
  }
  if (P.onGround && !wasG && preVy > 260) {
    P.sq = -clamp(preVy / 2600, 0.08, 0.3); dust(P.x, P.y + R, 5);
    if (preVy > 500) SFX.land();
  }
  P.angle += (P.onGround ? P.vx : P.vx * 0.6) * dt / R;
  P.dustT -= dt;
  if (P.onGround && Math.abs(P.vx) > 240 && P.dustT <= 0) { dust(P.x, P.y + R, 1); P.dustT = 0.07; }

  if (!fin) {
    // coins
    for (const c of lv.coins) {
      if (c.got) continue;
      const dx = P.x - c.x, dy = P.y - c.y;
      if (dx * dx + dy * dy < (R + c.r) * (R + c.r)) {
        c.got = true; G.coins++; G.score += 10; SFX.coin(); spark(c.x, c.y, '#ffd54f', 6, 120); updateHud();
      }
    }
    // stars
    for (const s of lv.stars) {
      if (s.got) continue;
      const dx = P.x - s.x, dy = P.y - s.y;
      if (dx * dx + dy * dy < (R + s.r) * (R + s.r)) {
        s.got = true; G.stars++; G.score += 100; SFX.star(); spark(s.x, s.y, '#ffe14d', 16, 240);
        popText(s.x, s.y - 20, '+100', '#ffe14d'); updateHud();
      }
    }
    // checkpoints
    for (const cp of lv.checkpoints) {
      if (!cp.active && Math.abs(P.x - cp.x) < 45 && P.y > cp.y - 220 && P.y < cp.y + 60) {
        cp.active = true; resp = { x: cp.x, y: cp.y - R - 2 };
        SFX.check(); popText(cp.x, cp.y - 110, 'CHECKPOINT!', '#9cff9c'); spark(cp.x, cp.y - 80, '#9cff9c', 14, 200);
      }
    }
    // finish
    const f = lv.flag;
    if (Math.abs(P.x - f.x) < 40 && P.y > f.y - 230 && P.y < f.y + 60) finishLevel();

    // hazards
    if (!G.finished && P.invuln <= 0) {
      for (const s of lv.spikes) {
        if (circleRect(P.x, P.y, R - 4, s.x + 4, s.y - s.h * 0.85, s.w - 8, s.h * 0.85)) { kill(); break; }
      }
      if (!P.dead) for (const sw of lv.saws) {
        const dx = P.x - sw.x, dy = P.y - sw.y;
        if (dx * dx + dy * dy < (R + sw.r - 5) * (R + sw.r - 5)) { kill(); break; }
      }
    }
    // enemies
    if (!P.dead && !G.finished) {
      for (const e of lv.enemies) {
        if (!e.alive) continue;
        const dx = P.x - e.x, dy = P.y - e.y;
        if (dx * dx + dy * dy < (R + e.r - 3) * (R + e.r - 3)) {
          if (P.vy > 0 && dy < -e.r * 0.3) {
            e.alive = false; e.dead = 0; G.score += 100; SFX.stomp();
            P.vy = input.jump ? -700 : -480; P.jumping = false; P.sq = 0.2;
            spark(e.x, e.y, e.type === 'walker' ? '#ab47bc' : '#7e57c2', 12, 200);
            popText(e.x, e.y - 30, '+100', '#fff'); updateHud();
          } else if (P.invuln <= 0) { kill(); break; }
        }
      }
    }
  }
  if (P.y > DEATH_Y) kill();
}

function animatePlayer(dt) {
  P.sq += (0 - P.sq) * Math.min(1, 10 * dt);
  const tx = G.finished ? 0 : clamp(P.vx / 300, -1, 1), ty = G.finished ? 0 : clamp(P.vy / 600, -1, 1);
  P.lookX += (tx - P.lookX) * Math.min(1, 10 * dt);
  P.lookY += (ty - P.lookY) * Math.min(1, 10 * dt);
  P.blinkT -= dt;
  if (P.blinkT < 0) { P.blinkAnim = 0.16; P.blinkT = 2 + Math.random() * 3; }
  if (P.blinkAnim > 0) P.blinkAnim -= dt;
}

function updateCamera(dt, snap) {
  const tx = P.x - viewW * 0.42 + clamp(P.vx, -300, 300) * 0.3;
  let ty = P.y - viewH * 0.62;
  ty = Math.min(ty, 400 - viewH * 0.42);
  const maxX = Math.max(0, lv.length - viewW);
  const cx = clamp(tx, 0, maxX);
  if (snap) { cam.x = cx; cam.y = ty; return; }
  cam.x += (cx - cam.x) * (1 - Math.exp(-5 * dt));
  cam.y += (ty - cam.y) * (1 - Math.exp(-3.5 * dt));
}

/* =====================================================================
   RENDERING
   ===================================================================== */
function rrect(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function circ(x, y, r) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }

const clouds = [];
for (let i = 0; i < 10; i++) clouds.push({ x: i * 260 + hash(i) * 120, y: 30 + hash(i + 40) * 200, s: .7 + hash(i + 80) * .9, sp: 4 + hash(i + 5) * 8 });

function drawCloud(x, y, s, col) {
  ctx.fillStyle = col; ctx.beginPath();
  circ(x, y, 22 * s); circ(x + 26 * s, y - 12 * s, 28 * s); circ(x + 56 * s, y, 24 * s); circ(x + 28 * s, y + 8 * s, 26 * s);
  ctx.fill();
}
function hillLayer(camX, par, base, amp, col, f1, f2, ph) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, viewH + 5);
  for (let xs = 0; xs <= viewW + 12; xs += 12) {
    const wx = xs + camX * par;
    ctx.lineTo(xs, base - (amp + amp * 0.55 * Math.sin(wx * f1 + ph) + amp * 0.3 * Math.sin(wx * f2 + ph * 2)));
  }
  ctx.lineTo(viewW + 12, viewH + 5); ctx.closePath(); ctx.fill();
}
function drawBackground(camX, camY, th) {
  const g = ctx.createLinearGradient(0, 0, 0, viewH);
  g.addColorStop(0, th.skyTop); g.addColorStop(1, th.skyBot);
  ctx.fillStyle = g; ctx.fillRect(0, 0, viewW, viewH);
  // sun
  const sx = viewW * 0.8, sy = 110;
  const sg = ctx.createRadialGradient(sx, sy, 10, sx, sy, 150);
  sg.addColorStop(0, 'rgba(255,255,220,.85)'); sg.addColorStop(1, 'rgba(255,255,220,0)');
  ctx.fillStyle = sg; ctx.fillRect(sx - 150, sy - 150, 300, 300);
  ctx.fillStyle = th.sun; ctx.beginPath(); ctx.arc(sx, sy, 40, 0, TAU); ctx.fill();
  // clouds
  const span = viewW + 500;
  for (const c of clouds) {
    let px = (c.x - camX * 0.08 + G.t * c.sp) % span; if (px < 0) px += span;
    drawCloud(px - 250, c.y, c.s, th.cloud);
  }
  // mountains
  const ay = 400 - camY, base = ay + 70, par = 0.12, sp = 480, off = camX * par;
  const i0 = Math.floor(off / sp) - 1, i1 = Math.ceil((off + viewW) / sp) + 1;
  for (let i = i0; i <= i1; i++) {
    const h = 150 + hash(i) * 130, w = sp * (0.8 + hash(i + 99) * .5), px = i * sp + hash(i + 7) * 80 - off;
    ctx.fillStyle = th.mount; ctx.beginPath();
    ctx.moveTo(px - w * .6, base); ctx.lineTo(px, base - h); ctx.lineTo(px + w * .6, base); ctx.closePath(); ctx.fill();
    const cap = h * .28, half = w * .6 * (cap / h);
    ctx.fillStyle = th.snow; ctx.beginPath();
    ctx.moveTo(px - half, base - h + cap); ctx.lineTo(px, base - h); ctx.lineTo(px + half, base - h + cap);
    ctx.lineTo(px + half * .4, base - h + cap * .72); ctx.lineTo(px, base - h + cap * 1.0);
    ctx.lineTo(px - half * .45, base - h + cap * .78); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = th.mount; ctx.fillRect(0, base, viewW, Math.max(0, viewH - base + 4));
  hillLayer(camX, 0.25, ay + 50, 34, th.hill1, 1 / 150, 1 / 57, 0);
  hillLayer(camX, 0.45, ay + 95, 26, th.hill2, 1 / 110, 1 / 41, 2);
}

function drawSolid(s, th) {
  if (s.kind === 'wall') return;
  if (s.x > vx1 || s.x + s.w < vx0) return;
  if (s.kind === 'mover') { drawMover(s); return; }
  const bottom = Math.min(s.y + s.h, cam.y + viewH + 30), h = bottom - s.y;
  if (h <= 0) return;
  const dg = ctx.createLinearGradient(0, s.y, 0, s.y + Math.min(h, 320));
  dg.addColorStop(0, th.d1); dg.addColorStop(1, th.d2);
  ctx.fillStyle = dg; rrect(s.x, s.y, s.w, h, s.kind === 'plat' ? 12 : 10); ctx.fill();
  if (s.kind === 'ground') {
    ctx.fillStyle = 'rgba(0,0,0,0.09)';
    const j0 = Math.floor(Math.max(s.x, vx0) / 70), j1 = Math.floor(Math.min(s.x + s.w, vx1) / 70);
    for (let j = j0; j <= j1; j++) for (let r = 0; r < 3; r++) {
      const px = j * 70 + hash(j * 3 + r) * 60, py = s.y + 45 + r * 85 + hash(j * 7 + r) * 40;
      if (px < s.x + 12 || px > s.x + s.w - 12 || py > bottom - 6) continue;
      ctx.beginPath(); ctx.ellipse(px, py, 9 + hash(j + r) * 8, 6, 0, 0, TAU); ctx.fill();
    }
  }
  const gh = s.kind === 'plat' ? 15 : 20;
  const gg = ctx.createLinearGradient(0, s.y, 0, s.y + gh);
  gg.addColorStop(0, th.g1); gg.addColorStop(1, th.g2);
  ctx.fillStyle = gg; rrect(s.x - 2, s.y - 3, s.w + 4, gh, 8); ctx.fill();
  ctx.fillStyle = th.g2;
  const a = Math.max(s.x, vx0 - 30), b = Math.min(s.x + s.w, vx1 + 30);
  for (let xx = Math.ceil((a + 6) / 24) * 24; xx < b - 6; xx += 24) {
    if (xx < s.x + 6 || xx > s.x + s.w - 6) continue;
    ctx.beginPath(); ctx.arc(xx, s.y + gh - 3, 6 + hash(xx * .37) * 4, 0, Math.PI); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(s.x + 8, s.y - 1, Math.max(0, s.w - 16), 3);
}
function drawMover(m) {
  ctx.fillStyle = '#8d5a22'; rrect(m.x, m.y, m.w, m.h, 8); ctx.fill();
  ctx.fillStyle = '#c98a3c'; rrect(m.x, m.y, m.w, 11, 6); ctx.fill();
  ctx.strokeStyle = 'rgba(60,30,5,.55)'; ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) { const px = m.x + i * m.w / 4; ctx.beginPath(); ctx.moveTo(px, m.y + 11); ctx.lineTo(px, m.y + m.h - 2); ctx.stroke(); }
  ctx.fillStyle = '#ffd54f';
  ctx.beginPath(); circ(m.x + 8, m.y + 18, 3); circ(m.x + m.w - 8, m.y + 18, 3); ctx.fill();
  ctx.fillStyle = '#fff';
  const cx = m.x + m.w / 2, cy = m.y + 18;
  ctx.beginPath(); ctx.moveTo(cx - 18, cy); ctx.lineTo(cx - 8, cy - 5); ctx.lineTo(cx - 8, cy + 5); ctx.closePath();
  ctx.moveTo(cx + 18, cy); ctx.lineTo(cx + 8, cy - 5); ctx.lineTo(cx + 8, cy + 5); ctx.closePath(); ctx.fill();
}

function drawDeco(d, th) {
  ctx.save(); ctx.translate(d.x, d.y); ctx.scale(d.s, d.s);
  if (d.t === 'bush') {
    ctx.fillStyle = th.bush; ctx.beginPath(); circ(-16, -10, 14); circ(0, -16, 18); circ(17, -10, 14); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); circ(-4, -22, 8); ctx.fill();
  } else if (d.t === 'tree') {
    ctx.fillStyle = '#7b4a1e'; rrect(-6, -52, 12, 54, 4); ctx.fill();
    ctx.fillStyle = th.leaf; ctx.beginPath(); circ(0, -72, 28); circ(-20, -54, 22); circ(20, -54, 22); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.beginPath(); circ(-8, -82, 12); ctx.fill();
  } else if (d.t === 'flower') {
    const cols = ['#ff5d8f', '#ffd54f', '#ffffff', '#ff8a65'];
    for (let i = -1; i <= 1; i++) {
      const fx = i * 11, fy = -12 - (i === 0 ? 8 : 0), col = cols[Math.floor(hash(d.x + i) * 4)];
      ctx.strokeStyle = '#2e7d32'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(fx, 0); ctx.lineTo(fx, fy); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath();
      for (let k = 0; k < 5; k++) circ(fx + Math.cos(k * 1.2566) * 4.5, fy + Math.sin(k * 1.2566) * 4.5, 3.4);
      ctx.fill();
      ctx.fillStyle = '#ff9800'; ctx.beginPath(); circ(fx, fy, 2.6); ctx.fill();
    }
  } else {
    ctx.fillStyle = '#9ea7b3'; ctx.beginPath(); ctx.ellipse(0, -8, 17, 11, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.beginPath(); ctx.ellipse(-5, -12, 7, 4, -.3, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawSpikes(s) {
  if (s.x > vx1 || s.x + s.w < vx0) return;
  for (let i = 0; i < s.n; i++) {
    const x = s.x + i * 30;
    ctx.fillStyle = '#cfd8dc'; ctx.beginPath(); ctx.moveTo(x, s.y + 1); ctx.lineTo(x + 15, s.y - s.h); ctx.lineTo(x + 30, s.y + 1); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8196a1'; ctx.beginPath(); ctx.moveTo(x + 15, s.y - s.h); ctx.lineTo(x + 30, s.y + 1); ctx.lineTo(x + 15, s.y + 1); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#455a64'; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x, s.y + 1); ctx.lineTo(x + 15, s.y - s.h); ctx.lineTo(x + 30, s.y + 1); ctx.closePath(); ctx.stroke();
  }
}
function drawSaw(s) {
  if (s.x > vx1 + 60 || s.x < vx0 - 60) return;
  ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.spin);
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12;
    ctx.lineTo(Math.cos(a) * s.r, Math.sin(a) * s.r);
    ctx.lineTo(Math.cos(a + Math.PI / 12) * s.r * .78, Math.sin(a + Math.PI / 12) * s.r * .78);
  }
  ctx.closePath(); ctx.fillStyle = '#dfe6ea'; ctx.fill();
  ctx.strokeStyle = '#455a64'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.fillStyle = '#90a4ae'; ctx.beginPath(); ctx.arc(0, 0, s.r * .45, 0, TAU); ctx.fill();
  ctx.fillStyle = '#e53935'; ctx.beginPath(); ctx.arc(0, 0, s.r * .16, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawCoin(c) {
  const w = Math.abs(Math.cos(G.t * 3 + c.ph)), y = c.y + Math.sin(G.t * 2.5 + c.ph) * 3, rx = c.r * (0.25 + 0.75 * w);
  ctx.fillStyle = '#ffb300'; ctx.beginPath(); ctx.ellipse(c.x, y, rx, c.r, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffe082'; ctx.beginPath(); ctx.ellipse(c.x, y, rx * .62, c.r * .68, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#e65100'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(c.x, y, rx, c.r, 0, 0, TAU); ctx.stroke();
}
function starPath(r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * .45 : r;
    ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
}
function drawStar(s) {
  const pulse = 1 + .08 * Math.sin(G.t * 4 + s.ph);
  ctx.save(); ctx.translate(s.x, s.y + Math.sin(G.t * 2 + s.ph) * 4); ctx.scale(pulse, pulse);
  ctx.fillStyle = 'rgba(255,240,150,.3)'; ctx.beginPath(); ctx.arc(0, 0, s.r * 1.5, 0, TAU); ctx.fill();
  starPath(s.r); ctx.fillStyle = '#ffe14d'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = '#ff9800'; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-4, -4, 3, 5, -.6, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawCheckpoint(c) {
  ctx.fillStyle = '#eceff1'; ctx.fillRect(c.x - 3, c.y - 92, 6, 92);
  ctx.fillStyle = '#ffca28'; ctx.beginPath(); ctx.arc(c.x, c.y - 94, 6, 0, TAU); ctx.fill();
  const w = Math.sin(G.t * 5) * 3;
  ctx.fillStyle = c.active ? '#43d35a' : '#9e9e9e';
  ctx.beginPath(); ctx.moveTo(c.x + 3, c.y - 88); ctx.lineTo(c.x + 42 + w, c.y - 74); ctx.lineTo(c.x + 3, c.y - 58); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#78909c'; rrect(c.x - 12, c.y - 6, 24, 8, 3); ctx.fill();
}
function drawFlag(f) {
  ctx.fillStyle = '#78909c'; rrect(f.x - 20, f.y - 12, 40, 14, 4); ctx.fill();
  ctx.fillStyle = '#eceff1'; ctx.fillRect(f.x - 4, f.y - 170, 8, 160);
  ctx.fillStyle = '#ffca28'; ctx.beginPath(); ctx.arc(f.x, f.y - 172, 8, 0, TAU); ctx.fill();
  for (let cx = 0; cx < 5; cx++) for (let cy = 0; cy < 3; cy++) {
    const wave = Math.sin(G.t * 5 + cx * .8) * 3 * (cx / 4 + .3);
    ctx.fillStyle = (cx + cy) % 2 ? '#212121' : '#ffffff';
    ctx.fillRect(f.x + 4 + cx * 12, f.y - 164 + cy * 12 + wave, 12.5, 12.5);
  }
}
function drawEnemy(e) {
  if (!e.alive && e.dead > 0.5) return;
  if (e.type === 'walker') {
    ctx.save(); ctx.translate(e.x, e.y + e.r);
    if (!e.alive) ctx.scale(1.25, 0.25);
    const g = ctx.createRadialGradient(-6, -e.r - 6, 2, 0, -e.r, e.r * 1.2);
    g.addColorStop(0, '#c46bd6'); g.addColorStop(1, '#6a1b9a');
    const st = Math.sin(e.ph) * 4;
    ctx.fillStyle = '#4a148c';
    ctx.beginPath(); ctx.ellipse(-9 + st, -2, 8, 5, 0, 0, TAU); ctx.ellipse(9 - st, -2, 8, 5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -e.r, e.r * 1.05, e.r, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#4a148c'; ctx.lineWidth = 2; ctx.stroke();
    const dx = e.dir * 1.6;
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(s * 7, -e.r - 2, 5.5, 6.5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(s * 7 + dx, -e.r - 1, 2.6, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = '#311b92'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-14, -e.r - 13); ctx.lineTo(-3, -e.r - 8); ctx.moveTo(14, -e.r - 13); ctx.lineTo(3, -e.r - 8); ctx.stroke();
    ctx.restore();
  } else {
    ctx.save(); ctx.translate(e.x, e.y);
    if (!e.alive) ctx.scale(1.2, 0.3);
    const fl = Math.sin(G.t * 16 + e.cx) * 0.6;
    ctx.fillStyle = '#5e35b1';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.scale(s, 1); ctx.rotate(-fl * .8);
      ctx.beginPath(); ctx.moveTo(6, -2); ctx.quadraticCurveTo(30, -26, 38, 2); ctx.quadraticCurveTo(26, -4, 22, 8); ctx.quadraticCurveTo(14, 0, 6, 8); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#4527a0'; ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-11, -8); ctx.lineTo(-8, -20); ctx.lineTo(-3, -11); ctx.moveTo(11, -8); ctx.lineTo(8, -20); ctx.lineTo(3, -11); ctx.fill();
    ctx.fillStyle = '#ffee58'; ctx.beginPath(); circ(-5.5, -2, 4); circ(5.5, -2, 4); ctx.fill();
    ctx.fillStyle = '#b71c1c'; ctx.beginPath(); circ(-5.5, -1.5, 1.8); circ(5.5, -1.5, 1.8); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-5, 5); ctx.lineTo(-3, 10); ctx.lineTo(-1, 5); ctx.moveTo(1, 5); ctx.lineTo(3, 10); ctx.lineTo(5, 5); ctx.fill();
    ctx.restore();
  }
}

function drawBall(x, y, ang, lx, ly, blink, sq, alpha, air) {
  const sy = 1 + sq, sx = 1 - sq * 0.8;
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.translate(x, y + R * (1 - sy)); ctx.scale(sx, sy);
  ctx.save(); ctx.rotate(ang);
  const g = ctx.createRadialGradient(-R * .35, -R * .4, R * .1, 0, 0, R);
  g.addColorStop(0, '#ff8a80'); g.addColorStop(.45, '#ef3b36'); g.addColorStop(1, '#a8100f');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(120,0,0,.35)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, R * .68, 0.2, 1.5); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, R * .68, 3.3, 4.6); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#7f0d0d'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, R - 1, 0, TAU); ctx.stroke();
  const ex = lx * 3, ey = -3 + ly * 2;
  for (const s of [-1, 1]) {
    const cx = ex + s * 7.5;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(cx, ey, 5.6, Math.max(.8, 7 * (1 - blink)), 0, 0, TAU); ctx.fill();
    if (blink < .7) {
      ctx.fillStyle = '#1b1b2f'; ctx.beginPath(); ctx.ellipse(cx + lx * 2, ey + ly * 2.2, 2.8, Math.max(.8, 3.6 * (1 - blink)), 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx + lx * 2 - 1, ey + ly * 2.2 - 1.4, 1, 0, TAU); ctx.fill();
    }
  }
  ctx.strokeStyle = '#7f0d0d'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath();
  if (air) ctx.ellipse(ex * .6, ey + 11, 3, 3.6, 0, 0, TAU); else ctx.arc(ex * .6, ey + 7, 5, 0.25, Math.PI - .25);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-9, -13, 5, 3, -0.7, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawParticles() {
  for (const p of parts) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1); ctx.fillStyle = p.color;
    if (p.kind === 0) { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill(); }
    else { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore(); }
  }
  ctx.globalAlpha = 1;
  ctx.font = '900 20px "Trebuchet MS",Verdana,sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
  for (const t of texts) {
    ctx.globalAlpha = clamp(t.life / .5, 0, 1);
    ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.strokeText(t.txt, t.x, t.y);
    ctx.fillStyle = t.color; ctx.fillText(t.txt, t.x, t.y);
  }
  ctx.globalAlpha = 1;
}

function renderMenuScene() {
  const th = THEMES[0];
  cam.x = G.t * 50; cam.y = 400 - viewH * 0.8;
  drawBackground(cam.x, cam.y, th);
  vx0 = cam.x - 80; vx1 = cam.x + viewW + 80;
  ctx.save(); ctx.translate(-cam.x, -cam.y);
  drawSolid({ x: cam.x - 100, y: 400, w: viewW + 200, h: 900, kind: 'ground' }, th);
  const bx = cam.x + ((G.t * 150) % (viewW + 120)) - 60;
  drawBall(bx, 400 - R, bx / R, 1, 0, 0, 0, 1, false);
  ctx.restore();
}

function render() {
  ctx.setTransform(DPR * scale, 0, 0, DPR * scale, 0, 0);
  const inGame = lv && (G.state === 'playing' || G.state === 'paused' || G.state === 'complete' || G.state === 'gameover');
  if (!inGame) { renderMenuScene(); return; }
  const th = themeFor(G.level);
  drawBackground(cam.x, cam.y, th);
  vx0 = cam.x - 80; vx1 = cam.x + viewW + 80;
  ctx.save(); ctx.translate(-cam.x, -cam.y);
  for (const d of lv.decos) if (d.x > vx0 - 60 && d.x < vx1 + 60) drawDeco(d, th);
  for (const s of lv.saws) drawSaw(s);
  for (const s of lv.solids) drawSolid(s, th);
  for (const s of lv.spikes) drawSpikes(s);
  for (const c of lv.checkpoints) if (c.x > vx0 - 60 && c.x < vx1 + 60) drawCheckpoint(c);
  if (lv.flag.x > vx0 - 100 && lv.flag.x < vx1 + 100) drawFlag(lv.flag);
  for (const c of lv.coins) if (!c.got && c.x > vx0 && c.x < vx1) drawCoin(c);
  for (const s of lv.stars) if (!s.got && s.x > vx0 && s.x < vx1) drawStar(s);
  for (const e of lv.enemies) { const ex = e.x; if (ex > vx0 - 60 && ex < vx1 + 60) drawEnemy(e); }
  if (!P.dead) {
    const blink = P.blinkAnim > 0 ? Math.sin((1 - P.blinkAnim / 0.16) * Math.PI) : 0;
    const flick = P.invuln > 0 && Math.floor(G.t * 14) % 2 === 0;
    drawBall(P.x, P.y, P.angle, P.lookX, P.lookY, blink, P.sq, flick ? 0.35 : 1, !P.onGround);
  }
  drawParticles();
  ctx.restore();
}

/* =====================================================================
   UI / FLOW
   ===================================================================== */
const SCREENS = ['menu', 'levels', 'pause', 'complete', 'gameover'];
function show(id) { SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id)); }
function hideAll() { SCREENS.forEach(s => $(s).classList.add('hidden')); }
function setPlaying(on) { document.body.classList.toggle('playing', on); }
function updateHud() {
  $('hLevel').textContent = 'LEVEL ' + G.level;
  $('hLives').textContent = '♥'.repeat(Math.max(0, G.lives)) + '♡'.repeat(Math.max(0, 3 - G.lives));
  $('hCoins').textContent = G.coins;
  $('hStars').textContent = G.stars + '/3';
  $('hScore').textContent = G.score;
}
function banner(txt) {
  const b = $('banner'); b.textContent = txt;
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
}
function updateSoundBtn() { $('btnSound').textContent = save.sound ? '🔊' : '🔇'; }
function toggleSound() { save.sound = !save.sound; writeSave(); updateSoundBtn(); ensureAudio(); if (save.sound) SFX.click(); }

function toMenu() { G.state = 'menu'; setPlaying(false); show('menu'); releaseKeys(); }
function toLevels() { G.state = 'levels'; setPlaying(false); buildLevels(); show('levels'); releaseKeys(); }
function buildLevels() {
  const grid = $('lvlGrid'); grid.innerHTML = '';
  let total = 0;
  for (let i = 1; i <= LEVELS; i++) {
    const b = document.createElement('button'); b.className = 'lvl';
    const un = i <= save.unlocked, best = save.best[i], st = best ? clamp(best.stars | 0, 0, 3) : 0;
    total += st;
    b.innerHTML = un ? `<span class="num">${i}</span><span class="st">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</span>`
                     : `<span class="num">🔒</span><span class="st">&nbsp;</span>`;
    b.disabled = !un;
    b.addEventListener('click', () => { SFX.click(); startLevel(i); });
    grid.appendChild(b);
  }
  $('totalStars').textContent = total;
}

function startLevel(n) {
  ensureAudio();
  lv = generateLevel(n);
  G.level = n; G.lives = 3; G.score = 0; G.coins = 0; G.stars = 0; G.time = 0; G.finished = false; G.finishT = 0;
  Object.assign(P, { x: lv.start.x, y: lv.start.y, vx: 0, vy: 0, onGround: false, ground: null, coyote: 0, buffer: 0, jumping: false, angle: 0, dead: false, deadT: 0, invuln: 0, sq: 0, lookX: 0, lookY: 0, blinkT: 2, blinkAnim: 0, dustT: 0 });
  resp = { x: lv.start.x, y: lv.start.y };
  parts.length = 0; texts.length = 0; input.edge = false; acc = 0;
  G.state = 'playing';
  updateCamera(0, true);
  hideAll(); setPlaying(true); releaseKeys(); updateHud();
  banner('LEVEL ' + n);
}
function restartLevel() { SFX.click(); startLevel(G.level); }

function togglePause() {
  if (G.state === 'playing') { G.state = 'paused'; releaseKeys(); show('pause'); }
  else if (G.state === 'paused') { G.state = 'playing'; hideAll(); }
}
function showComplete() {
  G.state = 'complete';
  const n = G.level;
  save.unlocked = Math.max(save.unlocked, Math.min(LEVELS, n + 1));
  const b = save.best[n] || { score: 0, stars: 0 };
  save.best[n] = { score: Math.max(b.score, G.score), stars: Math.max(b.stars, G.stars) };
  writeSave();
  $('cTitle').textContent = n >= LEVELS ? 'YOU WIN! 🏆' : 'LEVEL COMPLETE!';
  $('cScore').textContent = G.score; $('cCoins').textContent = G.coins;
  $('cStars').textContent = '★'.repeat(G.stars) + '☆'.repeat(3 - G.stars);
  $('cBest').textContent = save.best[n].score;
  $('cNext').classList.toggle('hidden', n >= LEVELS);
  setPlaying(false); releaseKeys(); show('complete');
}
function gameOver() {
  G.state = 'gameover'; SFX.over(); setPlaying(false); releaseKeys(); show('gameover');
}

/* ---------- buttons ---------- */
$('btnPlay').addEventListener('click', () => { ensureAudio(); SFX.click(); toLevels(); });
$('btnBack').addEventListener('click', () => { SFX.click(); toMenu(); });
$('btnReset').addEventListener('click', () => {
  if (confirm('Reset all saved progress?')) { save.unlocked = 1; save.best = {}; writeSave(); SFX.click(); }
});
$('btnPause').addEventListener('click', () => { SFX.click(); togglePause(); });
$('btnRestart').addEventListener('click', () => { if (G.state === 'playing' || G.state === 'paused') restartLevel(); });
$('btnSound').addEventListener('click', toggleSound);
$('pResume').addEventListener('click', () => { SFX.click(); togglePause(); });
$('pRestart').addEventListener('click', restartLevel);
$('pLevels').addEventListener('click', () => { SFX.click(); toLevels(); });
$('pMenu').addEventListener('click', () => { SFX.click(); toMenu(); });
$('cNext').addEventListener('click', () => { SFX.click(); startLevel(Math.min(LEVELS, G.level + 1)); });
$('cReplay').addEventListener('click', restartLevel);
$('cLevels').addEventListener('click', () => { SFX.click(); toLevels(); });
$('gRetry').addEventListener('click', restartLevel);
$('gLevels').addEventListener('click', () => { SFX.click(); toLevels(); });
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b) b.blur(); });

/* ---------- keyboard ---------- */
window.addEventListener('keydown', e => {
  ensureAudio();
  switch (e.code) {
    case 'ArrowLeft': case 'KeyA': kb.left = true; break;
    case 'ArrowRight': case 'KeyD': kb.right = true; break;
    case 'Space': case 'ArrowUp': case 'KeyW': if (!kb.jump) input.edge = true; kb.jump = true; break;
    case 'KeyP': case 'Escape': if (!e.repeat) togglePause(); break;
    case 'KeyR': if (!e.repeat && (G.state === 'playing' || G.state === 'paused')) restartLevel(); break;
    case 'KeyM': if (!e.repeat) toggleSound(); break;
  }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  syncInput();
});
window.addEventListener('keyup', e => {
  switch (e.code) {
    case 'ArrowLeft': case 'KeyA': kb.left = false; break;
    case 'ArrowRight': case 'KeyD': kb.right = false; break;
    case 'Space': case 'ArrowUp': case 'KeyW': kb.jump = false; break;
  }
  if (e.code === 'Space') e.preventDefault();
  syncInput();
});
window.addEventListener('blur', () => { releaseKeys(); if (G.state === 'playing') togglePause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'playing') togglePause(); });

/* ---------- touch controls ---------- */
const dpad = $('dpad'), dp = new Map();
function dpUpdate() {
  let l = false, r = false;
  for (const v of dp.values()) { if (v < 0) l = true; else r = true; }
  tc.left = l; tc.right = r; syncInput();
  $('bLeft').classList.toggle('down', l); $('bRight').classList.toggle('down', r);
}
function dpSet(e) { const rc = dpad.getBoundingClientRect(); dp.set(e.pointerId, (e.clientX - rc.left) < rc.width / 2 ? -1 : 1); }
dpad.addEventListener('pointerdown', e => { e.preventDefault(); ensureAudio(); try { dpad.setPointerCapture(e.pointerId); } catch (_) {} dpSet(e); dpUpdate(); });
dpad.addEventListener('pointermove', e => { if (dp.has(e.pointerId)) { dpSet(e); dpUpdate(); } });
const dpEnd = e => { dp.delete(e.pointerId); dpUpdate(); };
dpad.addEventListener('pointerup', dpEnd); dpad.addEventListener('pointercancel', dpEnd);
const bJump = $('bJump');
bJump.addEventListener('pointerdown', e => { e.preventDefault(); ensureAudio(); try { bJump.setPointerCapture(e.pointerId); } catch (_) {} tc.jump = true; input.edge = true; bJump.classList.add('down'); syncInput(); });
const jEnd = e => { e.preventDefault(); tc.jump = false; bJump.classList.remove('down'); syncInput(); };
bJump.addEventListener('pointerup', jEnd); bJump.addEventListener('pointercancel', jEnd);
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('touchstart', () => document.body.classList.add('touch'), { passive: true, once: true });
if ((window.matchMedia && matchMedia('(pointer:coarse)').matches) || 'ontouchstart' in window) document.body.classList.add('touch');
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

/* ---------- main loop ---------- */
function frame(now) {
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.1) dt = 0.1;
  G.t += dt;
  if (G.state === 'playing') {
    acc += dt;
    while (acc >= STEP) { update(STEP); acc -= STEP; if (G.state !== 'playing') break; }
    animatePlayer(dt);
    updateCamera(dt, false);
  }
  if (G.state !== 'paused') updateParticles(dt);
  render();
  requestAnimationFrame(frame);
}

/* ---------- init ---------- */
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 150));
resize();
updateSoundBtn();
toMenu();
requestAnimationFrame(frame);
})();
