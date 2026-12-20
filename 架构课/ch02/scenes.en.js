// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 2 课 · 用数字思考「草稿纸上算出一座城」
// 复用：闯关动画 ch02 全章（title / why / power / latency / nines / series / qps / storage / peak / knob / end），旁白重写；
// decide（数字落到架构上）为新做；series 加了「冗余 + 可降级」的对策，nines 加了取舍卡。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, tank, silo, ring, halo, mesh, mat, glowMat, setGlow, place, holo, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tag, camK, inn, fadeOut } from '../lib/props.js';

export const meta = {
  no: 2, title: 'Thinking in Numbers', en: 'Thinking in Numbers', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Size a city on scratch paper',
  objectives: ['Learn three cheat sheets', 'Estimate QPS, storage, machines', 'Let numbers drive the design'],
  stars: [{ word: 'Calculate first', sub: 'Numbers shape the architecture' }, { word: 'Write assumptions', sub: 'With units; change one parameter' }, { word: 'Plan for the peak', sub: 'Averages lie' }],
  events: [
    { type: 'point', text: 'Cheat sheet: powers of two', at: ['power', 'then a quadrillion', 0.4] },
    { type: 'point', text: 'Cheat sheet: latency numbers', at: ['latency', 'So memory is fast', 0] },
    { type: 'point', text: 'Cheat sheet: the nines', at: ['nines', 'Each extra nine', 0] },
    { type: 'objective', idx: 0, at: ['nines', 'vEnd', 0.3] },
    { type: 'problem', text: 'Dependencies in series', at: ['series', 0.5] },
    { type: 'solved', text: 'Critical: redundant. Optional: degrade', at: ['series', 'make critical steps redundant', 0.2] },
    { type: 'problem', text: 'The average trap', at: ['peak', 0.5] },
    { type: 'solved', text: 'Size for the peak, plus headroom', at: ['peak', 'needs twenty instances', 0.2] },
    { type: 'objective', idx: 1, at: ['peak', 'vEnd', 0.2] },
    { type: 'point', text: 'Decision: scale horizontally', at: ['decide', 'the case for horizontal scaling', 0] },
    { type: 'point', text: 'Decision: object storage + CDN', at: ['decide', 'serve it through a CDN', 0.2] },
    { type: 'objective', idx: 2, at: ['decide', 'vEnd', 0.2] },
    { type: 'point', text: 'Change one parameter', at: ['knob', 'not eight', 0] },
  ],
};

const Y = 1.2; // 岛面高度
const KAI = '"Kaiti SC","STKaiti","Songti SC",serif';
const LB = {
  ok: { color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime },
  bad: { color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red },
  amb: { color: '#ffe7b0', bg: 'rgba(40,30,8,0.86)', border: PAL.amber },
  cy: { color: '#cff6ff', border: PAL.cyan },
  ind: { color: '#e0e1ff', border: PAL.indigo },
  pk: { color: '#ffe0f4', bg: 'rgba(60,10,48,0.86)', border: PAL.pink },
  plain: { color: '#dcdaff', bg: null },
};
const L = (root, text, preset, size, x = 0, y = 0, z = 0, extra = {}) => place(root, label(text, { size, ...LB[preset], ...extra }), x, y, z);
const out = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));

// ───────── 本章道具 ─────────
/** 城：岛 + 塔楼 + 储罐 */
function city(root, { seed = 2 } = {}) {
  place(root, island({ r: 15, seed, tiles: true }), 0, 0, 0);
  const towers = [[-1, -4, 9, 3.6, 0x3b3f82], [-6.5, -1.5, 6, 3, 0x463a7e], [4.5, -7, 7.5, 3.2, 0x33437e], [-4.5, -9, 7, 3, 0x3a3570], [8.5, -2.5, 5, 2.8, 0x2f3c74], [-10, -6, 4.5, 2.6, 0x403a78]]
    .map(([x, z, h, w, c], i) => place(root, tower({ w, d: w, h, color: c, seed: seed * 10 + i }), x, Y, z));
  const silos = [[4, 2, 1.5, 3.4, PAL.indigo], [8, 4, 1.2, 2.6, PAL.pink], [-9, 3, 1.3, 3, PAL.cyan]].map(([x, z, r, h, c]) => place(root, silo({ r, h, color: c }), x, Y, z));
  return { towers, silos };
}
/** 草稿纸：米色横线纸 + 手写算式 */
function paper(lines, w = 8.4, h = 5.2) {
  const p = holo(w, h, { px: 110, frame: false });
  p.draw('paper', (x, W, H) => {
    x.fillStyle = 'rgba(244,236,214,0.95)'; x.beginPath(); x.roundRect(0, 0, W, H, 22); x.fill();
    x.strokeStyle = 'rgba(80,110,200,0.25)'; x.lineWidth = 2;
    for (let yy = 128; yy < H - 20; yy += 112) { x.beginPath(); x.moveTo(30, yy); x.lineTo(W - 30, yy); x.stroke(); }
    x.strokeStyle = 'rgba(220,80,90,0.4)'; x.beginPath(); x.moveTo(84, 0); x.lineTo(84, H); x.stroke();
    x.fillStyle = '#2a2350'; x.font = `600 50px ${KAI}`;
    lines.forEach((l, i) => x.fillText(l, 108, 116 + i * 112));
  });
  return p;
}
/** 发光数据包（小方块 + 光晕） */
function packet(color, s = 0.42) {
  const g = new THREE.Group(); const m = glowMat(color, 2.2);
  g.add(new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.2), m)); const h = halo(color, s * 4, 0.7); g.add(h);
  return { g, at(x, y, z) { g.position.set(x, y, z); return this; }, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); return this; }, tint(c) { setGlow(m, c, 2.2); h.material.color.set(c).multiplyScalar(0.7); return this; } };
}
/** 箱子（存储） */
function crate(color, w = 1, h = w, d = w) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.3, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.12), m); b.position.y = h / 2; const g = new THREE.Group(); g.add(b);
  return { g, m, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return this; } };
}
/** 平台：圆角厚板 + 发光边 */
function slab(w, d, color, h = 0.5) {
  const g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(w, h, d, 3, 0.15), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 }))).position.y = h / 2;
  const em = glowMat(color, 1.6);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, h + 0.02, sz); g.add(e); }
  g.userData.glow = (k, c = color) => setGlow(em, c, 0.5 + 1.6 * k);
  return g;
}
/** 10×10×10 的格子立方体（二的幂） */
const PITCH = 0.7;
function lattice() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.28, roughness: 0.35, clearcoat: 1 });
  const im = new THREE.InstancedMesh(new RoundedBoxGeometry(0.6, 0.6, 0.6, 2, 0.08), m, 1000); im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true;
  const g = new THREE.Group(); g.add(im);
  const cells = [], M = new THREE.Matrix4();
  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) for (let k = 0; k < 10; k++) cells.push(V((i - 4.5) * PITCH, (j - 4.5) * PITCH, (k - 4.5) * PITCH));
  const o = {
    g, im, cells,
    tint(c) { m.color.set(c); m.emissive.set(c); return o; },
    set(fn) { for (let n = 0; n < 1000; n++) { const s = Math.max(0.0001, fn(n)); M.makeScale(s, s, s).setPosition(cells[n]); im.setMatrixAt(n, M); } im.instanceMatrix.needsUpdate = true; return o; },
  };
  o.set(() => 1); return o;
}
/** 漏斗（人数 × 次数 → ÷ 时间） */
function funnel(color = PAL.cyan) {
  const g = new THREE.Group();
  const prof = [[0.42, 0], [0.42, 0.9], [0.62, 1.3], [1.5, 2.4], [2.9, 3.6], [3.5, 4.2]].map(([r, h]) => new THREE.Vector2(r, h));
  const glass = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), new THREE.MeshPhysicalMaterial({ color: 0xbfd8ff, roughness: 0.05, transparent: true, opacity: 0.2, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
  glass.renderOrder = 5; g.add(glass);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.09, 10, 96), glowMat(color, 2.6)); rim.rotation.x = Math.PI / 2; rim.position.y = 4.2; g.add(rim);
  const neck = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.08, 8, 48), glowMat(PAL.amber, 2.6)); neck.rotation.x = Math.PI / 2; neck.position.y = 0.95; g.add(neck);
  return { g, rim, neck };
}
/** 半圆仪表盘：set(v) v∈[0,1] */
function gauge(r = 2.4, hotFrom = 0.75) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CircleGeometry(r, 48, 0, Math.PI), mat(0x1c1d3a, { rough: 0.4, clearcoat: 0.8 })));
  const back = mesh(new THREE.CylinderGeometry(r, r, 0.3, 48, 1, false, -Math.PI / 2, Math.PI), mat(0x2b2a5a, { rough: 0.4 })); back.rotation.x = Math.PI / 2; back.position.z = -0.16; g.add(back);
  const arc = new THREE.Mesh(new THREE.RingGeometry(r - 0.28, r - 0.1, 48, 1, Math.PI * (1 - hotFrom), Math.PI * hotFrom), glowMat(PAL.cyan, 1.6)); arc.position.z = 0.02; g.add(arc);
  const hot = new THREE.Mesh(new THREE.RingGeometry(r - 0.28, r - 0.1, 24, 1, 0, Math.PI * (1 - hotFrom)), glowMat(PAL.amber, 2)); hot.position.z = 0.02; g.add(hot);
  for (let i = 0; i <= 8; i++) { const a = Math.PI * (1 - i / 8); const t = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.02), glowMat(0xffffff, 1.2)); t.position.set(Math.cos(a) * (r - 0.55), Math.sin(a) * (r - 0.55), 0.03); t.rotation.z = a - Math.PI / 2; g.add(t); }
  const needle = new THREE.Group(); const nb = new THREE.Mesh(new THREE.BoxGeometry(r - 0.5, 0.12, 0.06), glowMat(0xffffff, 2.4)); nb.position.x = (r - 0.5) / 2; needle.add(nb); needle.position.z = 0.08; g.add(needle);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 20), glowMat(PAL.amber, 2)); hub.rotation.x = Math.PI / 2; hub.position.z = 0.1; g.add(hub);
  const post = mesh(new THREE.CylinderGeometry(0.15, 0.2, 2, 8), mat(0x2b2846, { metal: 0.5, rough: 0.4 })); post.position.y = -1; g.add(post);
  return { g, set(v) { needle.rotation.z = Math.PI * (1 - clamp(v)); } };
}
/** 立着的钟面：hand(a) */
function clockFace(r = 2) {
  const g = new THREE.Group();
  const disc = mesh(new THREE.CylinderGeometry(r, r, 0.35, 48), mat(0x23244a, { rough: 0.4, clearcoat: 0.8 })); disc.rotation.x = Math.PI / 2; g.add(disc);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 8, 64), glowMat(PAL.cyan, 2.2)); rim.position.z = 0.18; g.add(rim);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; const t = new THREE.Mesh(new THREE.BoxGeometry(0.06, i % 6 ? 0.18 : 0.36, 0.02), glowMat(0xffffff, 1.1)); t.position.set(Math.sin(a) * (r - 0.3), Math.cos(a) * (r - 0.3), 0.19); t.rotation.z = -a; g.add(t); }
  const hand = new THREE.Group(); const hb = new THREE.Mesh(new THREE.BoxGeometry(0.1, r - 0.4, 0.04), glowMat(PAL.amber, 2.4)); hb.position.y = (r - 0.4) / 2; hand.add(hb); hand.position.z = 0.22; g.add(hand);
  const post = mesh(new THREE.CylinderGeometry(0.15, 0.22, 2.4, 8), mat(0x2b2846, { metal: 0.5, rough: 0.4 })); post.position.y = -r - 0.9; g.add(post);
  return { g, rim, hand(a) { hand.rotation.z = -a; } };
}
function crowd(root, n, color = PAL.cyan, scale = 1) { return Array.from({ length: n }, () => place(root, bit({ color, scale }))); }
const fmt = (n) => Math.round(n).toLocaleString('en-US');

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const c = city(K.root, { seed: 2 });
      const pp = place(K.root, paper(['300M × 50% = 150M', '× 2 ÷ 86,400 s ≈ 3,500/s', 'Peak × 2 ≈ 7,000/s', '30 TB × 365 × 5 ≈ 55 PB']), 0, 0, 0);
      const bits = crowd(K.root, 14);
      return { c, pp, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-34, -26, p), lerp(24, 18, p), lerp(36, 32, p)], [lerp(-9, -8, p), 4.5, 0], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      for (const tw of s.c.towers) tw.blink(lt);
      s.pp.g.position.set(1.8, Y + 9.8 + Math.sin(lt * 0.8) * 0.25, 9); s.pp.g.rotation.set(-0.12, -0.62 + Math.sin(lt * 0.5) * 0.05, 0.05); s.pp.alpha(eOut(P(lt, 1.0, 2.2)));
      s.bits.forEach((b, i) => {
        const a = rnd(i) * 6.28 + lt * (0.2 + rnd(i + 3) * 0.3) * (i % 2 ? 1 : -1), r = 4 + rnd(i + 9) * 5;
        b.at(Math.cos(a) * r, Y + hop((lt * 1.6 + rnd(i)) % 1) * 0.25, 4 + Math.sin(a) * r * 0.6).face(a + (i % 2 ? Math.PI / 2 : -Math.PI / 2)).tint(PAL.cyan).show(1);
      });
    },
  },

  // ───────── 估算是什么：漏斗 ─────────
  why: {
    mood: 'calm', stage: 'Basics · What estimation is', portrait: { view: { w: 1120 } },
    build(K) {
      place(K.root, island({ r: 15, seed: 5, tiles: true }), 0, 0, 0);
      const fn = place(K.root, funnel(), 0, Y + 2.6, 0);
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.6; const leg = mesh(new THREE.CylinderGeometry(0.08, 0.12, 6.8, 6), mat(0x2b2846, { metal: 0.5, rough: 0.4 })); leg.position.set(Math.cos(a) * 3.5, Y + 3.4, Math.sin(a) * 3.5); K.root.add(leg); }
      const towers = [[9.5, -2.5, 6.5], [12.2, 0.5, 5], [10, 3, 4]].map(([x, z, h], i) => place(K.root, tower({ w: 2.6, d: 2.6, h, color: [0x3b3f82, 0x463a7e, 0x33437e][i], seed: 50 + i }), x, Y, z));
      const sl = place(K.root, silo({ r: 1.2, h: 2.8, color: PAL.indigo }), 6.5, Y, -5);
      const flow = beam([[0, Y + 2.2, 0], [0.8, Y + 0.9, 0.6], [4, Y + 0.6, 1], [8, Y + 0.6, 0.4]], { color: PAL.cyan, r: 0.08, k: 1.4 }); K.root.add(flow.g);
      // 人群：6×4 个用户，轮流跳进漏斗，再回到原位（新一轮请求）
      const N = 24, home = [];
      for (let i = 0; i < N; i++) home.push([-13.2 + (i % 6) * 1.15 + (rnd(i) - 0.5) * 0.3, -2.6 + Math.floor(i / 6) * 1.5 + (rnd(i + 7) - 0.5) * 0.3]);
      const order = home.map((h, i) => i).sort((a, b) => home[b][0] - home[a][0]);
      const bits = crowd(K.root, N, PAL.cyan, 0.9);
      const pk = Array.from({ length: 16 }, () => place(K.root, packet(PAL.cyan, 0.38)));
      const tA = K.say('people times actions'), tB = K.say('divided by time'), tC = K.say('Average first'), tPk = K.say('then multiply by the peak'), tU = K.say('with a unit on every number'), tGo = K.say('The recipe');
      const lA = L(K.root, 'People × actions', 'cy', 0.8, -5.4, Y + 8.2, 0);
      const lB = L(K.root, '÷ time', 'amb', 0.75, 3.4, Y + 3.6, 0.5);
      const lC = L(K.root, '= average QPS', 'cy', 0.75, 3.6, Y + 0.9, 3.4);
      const lD = L(K.root, '× peak → peak QPS', 'amb', 0.75, 9.2, Y + 8.6, 0);
      const gap = 0.42, period = N * gap, t0 = 0.6;
      return { fn, towers, sl, flow, home, order, bits, pk, tA, tB, tC, tPk, tU, tGo, lA, lB, lC, lD, gap, period, t0, N };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tGo - 1.0, s.tGo + 1.6));
      K.cam.set([lerp(-4.5, 2, k), lerp(12, 11, k), lerp(31, 28, k)], [lerp(-3.2, 1.5, k), Y + 3.6, 0], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const peak = lt > s.tPk;
      // 用户：每人一个出发时刻（周期循环）
      s.pk.forEach((p) => p.show(0));
      s.order.forEach((i, r) => {
        const b = s.bits[i], [hx, hz] = s.home[i];
        let c = Math.floor((lt - s.t0 - r * s.gap) / s.period), st = s.t0 + r * s.gap + c * s.period;
        const k2 = lt - st;
        // 发出的数据包（本轮与上一轮）
        for (const cc of [c, c - 1]) {
          const ss = s.t0 + r * s.gap + cc * s.period, e = ss + 2.2, kp = (lt - e) / 1.6;
          if (cc < 0 || kp < 0 || kp > 1) continue;
          const n = cc * s.N + r; const two = ss > s.tPk - 2.2;
          const p0 = s.flow.at(eIn(kp) * 0.5 + kp * 0.5);
          s.pk[n % 8].at(p0.x, p0.y + 0.25, p0.z).tint(two ? PAL.amber : PAL.cyan).show(1);
          if (two) { const kq = clamp(kp - 0.12), p1 = s.flow.at(eIn(kq) * 0.5 + kq * 0.5); s.pk[8 + (n % 8)].at(p1.x, p1.y + 0.25, p1.z + 0.35).tint(PAL.amber).show(kp > 0.12 ? 1 : 0); }
        }
        if (c < 0 || k2 > 2.9) { // 在原地待命
          const back = c < 0 ? 1 : eBack(P(k2, 2.9, 3.3));
          b.at(hx, Y + hop((lt * 1.5 + rnd(i)) % 1) * 0.18, hz).look(0, 0).tint(PAL.cyan).squash(1).show(c < 0 ? 1 : back);
          return;
        }
        if (k2 < 1.0) { // 跳到漏斗口
          const u = eIO(k2 / 1.0), tx = Math.cos(i * 2.3) * 2.2, tz = Math.sin(i * 2.3) * 2.2;
          b.at(lerp(hx, tx, u), lerp(Y, Y + 6.6, u) + hop(k2 / 1.0) * 3.2, lerp(hz, tz, u)).look(0, 0).tint(PAL.cyan).squash(1).show(1);
        } else if (k2 < 2.2) { // 在漏斗里打旋下落
          const u = (k2 - 1.0) / 1.2, a = i * 2.3 + u * 7, r = lerp(2.2, 0.2, eIn(u));
          b.at(Math.cos(a) * r, lerp(Y + 6.4, Y + 3.0, eIn(u)), Math.sin(a) * r).face(-a).tint(peak ? PAL.amber : PAL.cyan).squash(1).show(lerp(0.9, 0.45, u));
        } else b.show(0);
      });
      s.flow.flow(lt * 1.2).draw(1).color(peak ? PAL.amber : PAL.cyan, peak ? 1.9 : 1.4);
      setGlow(s.fn.neck.material, PAL.amber, 2.2 + 1.2 * pulse(lt, s.tB, s.tB + 1.4, 0.2));
      setGlow(s.fn.rim.material, PAL.cyan, 2.4 + 1.2 * pulse(lt, s.tA, s.tA + 1.4, 0.2));
      s.towers.forEach((t, i) => { t.load(peak ? 1 : 0.55 + 0.1 * Math.sin(lt * 3 + i)); t.blink(lt); });
      const u = lt > s.tU;
      s.lA.set(u ? 'people × actions/day' : 'People × actions').show(eOut(P(lt, s.tA - 0.2, s.tA + 0.3)));
      s.lB.set(u ? '÷ 86,400 s/day' : '÷ time').show(eOut(P(lt, s.tB - 0.2, s.tB + 0.3)));
      s.lC.set(u ? '= actions/s (average)' : '= average QPS').show(eOut(P(lt, s.tC - 0.2, s.tC + 0.3)));
      s.lD.show(eOut(P(lt, s.tPk - 0.2, s.tPk + 0.3)));
    },
    hud(s, lt, d, H, K) {
      const items = [['Will it work?', 'FEASIBILITY', 'Will it work?'], ['Where is the bottleneck?', 'BOTTLENECK', 'Where is the bottleneck?'], ['How much capacity?', 'CAPACITY', 'How much capacity?']];
      const off = 1 - eIn(P(lt, s.tA - 0.2, s.tA + 0.3));
      const t1 = K.say('Running code', -0.2), t2 = K.say('Estimation takes', -0.3);
      H.card(1356, 380, 500, { tag: 'WHY ESTIMATE', title: 'It works ≠ it survives', lines: [['Survival depends on three things:', H.COL.mute], ['QPS · storage · peak load', H.COL.amber]], color: H.COL.amber, a: pulse(lt, t1, t2, 0.35), size: 24 });
      items.forEach(([t, tag, ph], i) => { const t0 = K.say(ph, -0.3); H.card(1386, 340 + i * 124, 470, { title: t, tag, color: H.COL.cyan, a: eOut(P(lt, t0, t0 + 0.5)) * off }); });
    },
  },

  // ───────── 速算表一：二的幂 ─────────
  power: {
    mood: 'calm', stage: 'Cheat sheet 1 · Powers of two',
    build(K) {
      place(K.root, island({ r: 11, seed: 9, tiles: true }), 0, 0, 0);
      const ped = place(K.root, slab(8.2, 8.2, PAL.indigo, 0.5), 0, Y, 0);
      const C = V(0, Y + 0.5 + 4.5 * PITCH + 0.32, 0), Lc = V(4.5 * PITCH, -4.5 * PITCH, 4.5 * PITCH), Pc = C.clone().add(Lc);
      const g1 = place(K.root, lattice(), 0, 0, 0), g2 = place(K.root, lattice(), C.x, C.y, C.z);
      const one = place(K.root, crate(0x9aa3c7, 0.6), Pc.x, Pc.y - 0.3, Pc.z);
      const T = [0.15, K.say('the twentieth is about a million', -0.5), K.say('the thirtieth about a billion', -0.5), K.say('then a trillion', -0.4), K.say('then a quadrillion', -0.3)];
      const D = T.map((t, i) => (i === 0 ? 2.0 : i < 4 ? Math.min(1.8, (T[i + 1] - t) * 0.9) : 1.5));
      const dist = g2.cells.map((c) => c.distanceTo(Lc)), md = Math.max(...dist);
      const top = L(K.root, '1 cell = 1 byte', 'cy', 1.0, C.x, C.y + 5.0, C.z, { font: SANS });
      const x1k = L(K.root, '× 1000', 'amb', 0.9, Pc.x + 2.8, Pc.y + 3.6, Pc.z + 2.8, { font: MONO });
      const fx = place(K.root, burst({ color: PAL.amber, n: 30, spread: 3, up: 2.5 }), Pc.x, Pc.y, Pc.z);
      return { C, Lc, Pc, g1, g2, one, T, D, dist, md, top, x1k, fx, tGi: K.say('Watch the units') };
    },
    update(s, lt, d, K) {
      const COLS = [0x9aa3c7, PAL.cyan, PAL.indigo, PAL.amber, PAL.pink, 0x6ff2c2];
      const TXT = ['2¹⁰ ≈ 10³ · thousand · KB', '2²⁰ ≈ 10⁶ · million · MB', '2³⁰ ≈ 10⁹ · billion · GB', '2⁴⁰ ≈ 10¹² · trillion · TB', '2⁵⁰ ≈ 10¹⁵ · quadrillion · PB'];
      const p = eIO(P(lt, 0, d));
      { const az = lerp(28, 52, p) * Math.PI / 180; K.cam.orbit([s.C.x + Math.cos(az) * 3.4, s.C.y - 0.2, s.C.z - Math.sin(az) * 3.4], lerp(28, 52, p), 24, 29, 38); }
      K.fx.dof(0.5, 0.26, 1.8);
      let m = -1; s.T.forEach((t, i) => { if (lt >= t) m = i; });
      const u = m >= 0 ? (lt - s.T[m]) / s.D[m] : 0, inT = m >= 0 && u < 1;
      let s1 = 1, c1 = COLS[0], show1 = true, show2 = false, showOne = false;
      if (m < 0) { show1 = false; showOne = true; }
      else if (inT) {
        if (m === 0) { show1 = false; showOne = true; } else { s1 = lerp(1, 0.1, eIO(P(u, 0, 0.45))); c1 = COLS[m]; }
        show2 = m === 0 || u > 0.4; const c2 = COLS[m + 1];
        const w0 = m === 0 ? 0.0 : 0.45, ws = m === 0 ? 0.55 : 0.4; s.g2.tint(c2).set((n) => (n === 909 ? 0 : eBack(P(u, w0 + ws * s.dist[n] / s.md, w0 + 0.15 + ws * s.dist[n] / s.md))));
      } else c1 = COLS[m + 1];
      s.g1.tint(c1); s.g1.g.visible = show1; s.g1.g.scale.setScalar(s1); s.g1.g.position.copy(s.Pc).addScaledVector(s.Lc, -s1);
      s.g2.g.visible = show2; s.one.show(showOne ? (m < 0 ? eBack(P(lt, 0, 0.3)) : 1) : 0);
      const lvl = m < 0 ? -1 : inT && u < 0.55 ? m - 1 : m;
      s.top.set(lvl < 0 ? '1 cell = 1 byte' : TXT[lvl], lvl < 0 ? '#e6e8ff' : '#' + COLS[lvl + 1].toString(16).padStart(6, '0'));
      s.top.g.position.set(s.C.x, s.C.y + 4.4, s.C.z); s.top.show(eOut(P(lt, 0.2, 0.6)));
      const xk = m >= 0 ? pulse(lt, s.T[m], s.T[m] + s.D[m] + 0.2, 0.2) : 0; s.x1k.set(m === 0 ? '× 1000 ≈ 2¹⁰' : '× 1000').show(xk);
      s.fx.play(m >= 1 ? P(lt, s.T[m] + s.D[m] * 0.4, s.T[m] + s.D[m] * 0.4 + 1) : 0);
    },
    hud(s, lt, d, H, K) {
      const rows = [['2¹⁰', '≈ 10³', 'thousand', 'KB', H.COL.cyan], ['2²⁰', '≈ 10⁶', 'million', 'MB', H.COL.indigo], ['2³⁰', '≈ 10⁹', 'billion', 'GB', H.COL.amber], ['2⁴⁰', '≈ 10¹²', 'trillion', 'TB', H.COL.pink], ['2⁵⁰', '≈ 10¹⁵', 'quadrillion', 'PB', '#6ff2c2']];
      const o = out(lt, d), a0 = eOut(P(lt, 0.1, 0.5)) * o;
      if (a0 <= 0) return;
      H.panel(1400, 330, 460, 330, { accent: H.COL.cyan, a: a0 });
      H.txt('Every 10 powers ≈ × 1000', 1424, 370, { size: 22, weight: 800, color: H.COL.amber, a: a0 });
      rows.forEach(([p2, p10, zh, u, col], i) => {
        const ti = i === 0 ? 0.4 : s.T[i] + s.D[i] * 0.55; const a = eOut(P(lt, ti, ti + 0.4)) * o, y = 424 + i * 54;
        H.txt(p2, 1424, y, { size: 30, weight: 800, color: col, a, f: SANS });
        H.txt(p10, 1510, y, { size: 26, weight: 600, a, f: SANS });
        H.txt(zh, 1640, y, { size: 26, weight: 600, a });
        H.txt(u, 1840, y, { size: 28, weight: 800, color: col, align: 'right', a, f: MONO });
      });
      const ag = eOut(P(lt, s.tGi - 0.2, s.tGi + 0.4)) * o;
      H.card(1400, 684, 460, { tag: 'UNITS', title: 'GB ≠ GiB', lines: [['GB = 10⁹ bytes (decimal)', H.COL.ink], ['GiB = 2³⁰ = 1,073,741,824 bytes', H.COL.mute]], color: H.COL.amber, a: ag, size: 22 });
    },
  },

  // ───────── 速算表二：延迟数字（对数赛道） ─────────
  latency: {
    mood: 'action', stage: 'Cheat sheet 2 · Latency numbers', portrait: { view: { w: 1000 } },
    build(K) {
      const road = slab(37, 12.4, PAL.indigo, 0.6); place(K.root, road, 0, Y - 0.6, 0);
      for (let i = 0; i < 5; i++) place(K.root, island({ r: 3.5 + rnd(i) * 2, seed: 60 + i }), -20 + i * 10, -2 - rnd(i + 3) * 2, -12 - rnd(i + 7) * 3);
      const lx = (ns) => -17 + (Math.log10(ns) + 1) / 10 * 34;
      const LAT = [['L1 cache', 0.5, 'L1 cache: half', '0.5 ns', PAL.cyan], ['Main memory', 100, 'Main memory: a hundred', '100 ns', PAL.cyan], ['SSD random read', 1.5e5, 'SSD random read', '150 µs', PAL.amber], ['Disk seek', 1e7, 'Hard disk seek', '10 ms', PAL.amber], ['Cross-region round trip', 1.5e8, 'Cross-region round trip', '150 ms', PAL.pink]];
      const lanes = LAT.map(([name, ns, ph, val, col], i) => {
        const z = 4 - i * 2, x = lx(ns), t0 = K.say(ph, -0.2), dur = 0.35 + 1.1 * (x + 17) / 31;
        const strip = mesh(new THREE.BoxGeometry(34, 0.04, 1.3), mat(0x2a2852, { rough: 0.7 })); strip.position.set(0, Y + 0.02, z); K.root.add(strip);
        const bm = beam([[-17, Y + 0.25, z], [x, Y + 0.25, z]], { color: col, r: 0.13, k: 2.0, segs: 120 }); K.root.add(bm.g);
        const b = place(K.root, bit({ color: col, scale: 0.85 }));
        const lb = L(K.root, val, 'ind', 0.7, x + 0.2, Y + 1.7, z, { border: col, font: SANS });
        const nm = L(K.root, name, 'ind', 0.55, -19.8, Y + 0.4, z, { border: col });
        return { name, x, z, t0, dur, col, bm, b, lb, nm };
      });
      const start = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 10.6), glowMat(PAL.white, 1.8)); start.position.set(-17, Y + 0.05, 0); K.root.add(start);
      const ticks = [[1, '1 ns'], [1e3, '1 µs'], [1e6, '1 ms'], [1e9, '1 s']].map(([ns, t]) => {
        const x = lx(ns); const ln = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 10.6), glowMat(PAL.amber, 1.2, { opacity: 0.7 })); ln.position.set(x, Y + 0.04, 0); K.root.add(ln);
        return L(K.root, t, 'amb', 0.6, x, Y + 0.3, 6.7, { font: SANS });
      });
      const scaleL = L(K.root, 'Log scale: × 1000 each (example)', 'ind', 0.55, -4, Y + 0.3, -7.4);
      const pack = place(K.root, crate(PAL.pink, 1.0, 0.8, 0.8), 0, 0, 0);
      const zfx = place(K.root, burst({ color: PAL.pink, n: 18, spread: 1.6, up: 1.4 }), lanes[4].x, Y + 2.6, lanes[4].z);
      const fast = L(K.root, '✓ Memory is fast', 'ok', 0.8, -10.6, Y + 3.0, 3.5);
      const slow = L(K.root, 'Disk is slow', 'amb', 0.75, 7.2, Y + 3.6, -1);
      const seek = slow;
      const zip = L(K.root, 'Compress before the internet', 'pk', 0.7, 14, Y + 5.4, -4);
      return { lanes, ticks, scaleL, pack, zfx, fast, slow, seek, zip, tCon: K.say('So memory is fast'), tFast: K.say('memory is fast'), tSlow: K.say('disk is slow'), tSeek: K.say('Avoid seeks'), tZip: K.say('Avoid seeks', 0.7), tHot: K.say('keep hot data in memory', -0.3) };
    },
    update(s, lt, d, K) {
      const [a, b, c, dd, e] = s.lanes.map((l) => l.t0);
      const tx = keys(lt, [[0, -8], [a, -8], [b + 0.6, -7], [c + 0.3, -1], [dd + 0.3, 4], [e + 0.6, 7], [s.tCon - 0.4, 7], [s.tCon + 0.8, -7], [s.tSlow - 0.2, -7], [s.tSlow + 1.0, 7], [s.tHot - 0.2, 7], [s.tHot + 1.0, -6]]);
      K.cam.set([tx + 1.5, 15, 21], [tx, Y + 0.6, -0.5], 42);
      K.fx.dof(0.5, 0.28, 1.6);
      s.lanes.forEach((l, i) => {
        const k = P(lt, l.t0, l.t0 + l.dur), x = lerp(-17, l.x, eOut(k));
        const col = i < 2 && lt > s.tFast ? PAL.lime : l.col;
        l.bm.draw(lt < l.t0 ? 0 : Math.max(0.01, eOut(k))).flow(lt * 1.5).color(col, 2.0 + (i >= 2 && i < 4 ? 1.2 * pulse(lt, s.tSlow, s.tSlow + 1.6, 0.3) : 0));
        l.b.at(x, Y + 0.25 + (k < 1 && k > 0 ? hop((lt * 3) % 1) * 0.3 : hop((lt * 1.2 + i * 0.3) % 1) * 0.12), l.z).face(Math.PI / 2).tint(col).show(lt < l.t0 - 0.6 ? eBack(P(lt, 0.4 + i * 0.12, 0.8 + i * 0.12)) : 1);
        l.lb.show(eOut(P(lt, l.t0 + l.dur - 0.1, l.t0 + l.dur + 0.3))); l.nm.show(eOut(P(lt, 0.5 + i * 0.12, 0.9 + i * 0.12)));
      });
      s.ticks.forEach((t, i) => t.show(eOut(P(lt, 0.6 + i * 0.15, 1.0 + i * 0.15))));
      s.scaleL.show(eOut(P(lt, 1.0, 1.5)));
      s.fast.set(lt > s.tHot + 0.3 ? '✓ Hot data here' : '✓ Memory is fast').show(eOut(P(lt, s.tFast - 0.1, s.tFast + 0.4))); s.slow.set(lt > s.tSeek ? 'Slow: ✕ avoid seeks' : 'Disk is slow', lt > s.tSeek ? '#ffd1d6' : '#ffe7b0').show(eOut(P(lt, s.tSlow - 0.1, s.tSlow + 0.4)) * (1 - P(lt, s.tHot, s.tHot + 0.4)));
      const R = s.lanes[4], zk = P(lt, s.tZip, s.tZip + 0.6);
      s.pack.g.position.set(R.x, Y + 1.25, R.z); s.pack.g.scale.set(lerp(1, 0.42, eBack(zk)), 1, 1); s.pack.g.visible = lt > R.t0 + R.dur;
      s.zfx.play(P(lt, s.tZip + 0.3, s.tZip + 1.1)); s.zip.show(eOut(P(lt, s.tZip + 0.2, s.tZip + 0.7)));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.tHot + 0.2), fadeOut(lt, d));
      H.card(1356, 610, 500, { tag: 'SO WHAT', title: 'Hot data goes in memory', lines: [['~100,000× faster than a disk seek', H.COL.ink], ['Lesson 3: Caching', H.COL.cyan]], color: H.COL.cyan, a, size: 24 });
    },
  },

  // ───────── 速算表三：几个九 ─────────
  nines: {
    mood: 'calm', stage: 'Cheat sheet 3 · The nines',
    build(K) {
      place(K.root, island({ r: 15, seed: 21, tiles: true }), 0, 0, 0);
      const TX = 2.5;
      const tk = place(K.root, tank({ r: 2.1, h: 7.6, color: PAL.cyan }), TX, Y, 0);
      const liqM = new THREE.MeshPhysicalMaterial({ color: PAL.red, emissive: PAL.red, emissiveIntensity: 0.55, roughness: 0.2, transparent: true, opacity: 0.85 });
      const liq = mesh(new THREE.CylinderGeometry(1.92, 1.92, 1, 48), liqM); K.root.add(liq);
      const surf = new THREE.Mesh(new THREE.CircleGeometry(1.92, 48), glowMat(PAL.red, 2.0)); surf.rotation.x = -Math.PI / 2; K.root.add(surf);
      const LV = [7.0, 5.6, 4.2, 2.8, 1.4];
      const TIME = ['3.65 days', '8.8 hours', '52 min', '5.3 min', '31.56 s'];
      const notches = LV.map((h) => { const r = new THREE.Mesh(new THREE.TorusGeometry(2.16, 0.05, 8, 64), glowMat(PAL.amber, 1.4)); r.rotation.x = Math.PI / 2; r.position.set(TX, Y + 0.4 + h, 0); K.root.add(r); return r; });
      const nl = LV.map((h, i) => L(K.root, TIME[i], 'amb', 0.62, TX + 3.8, Y + 0.4 + h, 0, { font: SANS }));
      const div = LV.slice(1).map((h) => L(K.root, '÷ 10', 'plain', 0.55, TX - 3.1, Y + 0.4 + h + 0.7, 0, { color: '#ffe7b0', font: MONO }));
      const tl = L(K.root, 'Yearly downtime budget', 'cy', 0.7, TX, Y + 9.4, 0);
      const CH = ['9', '9', '.', '9', '9', '9', '9'];
      const bricks = CH.map((ch) => { const c = crate(ch === '.' ? PAL.indigo : 0x4a4aa8, ch === '.' ? 0.6 : 1.2, 1.6, 0.9); place(K.root, c, 0, 0, 0); return c; });
      const bl = CH.map((ch) => L(K.root, ch, 'plain', 1.5, 0, 0, 0, { color: '#ffffff', font: MONO }));
      const pct = place(K.root, crate(0x2f3c74, 1.2, 1.6, 0.9), 0, 0, 0), pl = L(K.root, '%', 'plain', 1.3, 0, 0, 0, { color: '#cff6ff', font: MONO });
      const name = L(K.root, 'Two nines', 'cy', 0.9, -6.5, Y + 4.6, 0);
      const fm = L(K.root, 'Downtime min/yr ≈ 365 × 24 × 60 × (1 − availability)', 'amb', 0.62, -9.4, Y + 6.4, 0, { font: SANS });
      const fx = place(K.root, burst({ color: PAL.red, n: 22, spread: 1.6, up: 1.6 }), TX, Y, 0);
      const T = ['Two nines', 'Three nines', 'Four nines', 'Five nines', 'Six nines'].map((p) => K.say(p, -0.2));
      return { fm, TX, tk, liq, surf, LV, notches, nl, div, tl, bricks, bl, pct, pl, name, fx, T, tEach: K.say('Each extra nine') };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-6, -2, p), lerp(10, 9, p), lerp(28, 25.5, p)], [-3, Y + 3.8, 0], 40);
      K.fx.dof(0.5, 0.28, 1.6);
      let lv = 0; s.T.forEach((t, i) => { if (lt >= t) lv = i; });
      // 液面：每多一个九降一格（对数刻度）
      let h = s.LV[0] * eOut(P(lt, s.T[0] - 0.4, s.T[0] + 0.6));
      for (let i = 1; i < 5; i++) if (lt >= s.T[i]) h = lerp(s.LV[i - 1], s.LV[i], eOut(P(lt, s.T[i] + 0.2, s.T[i] + 1.0)));
      h = Math.max(0.05, h);
      s.liq.scale.y = h; s.liq.position.set(s.TX, Y + 0.4 + h / 2, 0); s.surf.position.set(s.TX, Y + 0.41 + h, 0);
      const drop = s.T.slice(1).map((t) => pulse(lt, t + 0.2, t + 1.0, 0.15)), dk = Math.max(...drop);
      s.surf.material.color.set(PAL.red).multiplyScalar(2 + dk * 2);
      s.notches.forEach((n, i) => setGlow(n.material, i === lv ? PAL.amber : 0x8b8dfc, i === lv ? 2.6 : 0.9));
      s.nl.forEach((l, i) => l.show(lt >= s.T[i] - 0.1 ? eOut(P(lt, s.T[i] + (i ? 0.6 : 0.2), s.T[i] + (i ? 1.0 : 0.6))) : 0).set(s.nl[i].L.text, i === lv ? '#ffe7b0' : '#a9a6d6'));
      s.div.forEach((l, i) => l.show(eOut(P(lt, s.tEach - 0.2 + i * 0.15, s.tEach + 0.3 + i * 0.15))));
      s.tl.show(eOut(P(lt, 0.6, 1.1)));
      const last = s.T.findLastIndex((t) => lt >= t - 0.3);
      s.fx.at(s.TX, Y + 0.6 + h, 0).play(last >= 1 ? P(lt, s.T[last] + 0.25, s.T[last] + 1.1) : 0);
      // 数字砖：99% → 99.9% → … → 99.9999%
      const nVis = [2, 4, 5, 6, 7], appear = [0, 0, 1, 1, 2, 3, 4], X0 = -14, step = 1.38;
      const visN = lt < s.T[0] - 0.3 ? 2 : nVis[lv];
      let slot = 0;
      s.bricks.forEach((br, i) => {
        const ta = appear[i] === 0 ? s.T[0] - 0.6 : s.T[appear[i]] - 0.1, k = P(lt, ta, ta + 0.45);
        const x = X0 + slot * step + (i === 2 ? -0.2 : 0) + (i > 2 ? -0.4 : 0); slot++;
        const vis = i < visN || (appear[i] > 0 && lt >= ta);
        br.g.position.set(x, Y + (1 - eOut(k)) * 4, 0); br.show(vis ? (appear[i] === 0 ? eBack(P(lt, 0.4 + i * 0.15, 0.8 + i * 0.15)) : 1) : 0);
        s.bl[i].g.position.set(x, Y + 0.85 + (1 - eOut(k)) * 4, 0.6); s.bl[i].show(vis ? (appear[i] === 0 ? eOut(P(lt, 0.6 + i * 0.15, 1.0 + i * 0.15)) : eOut(k)) : 0);
      });
      const pi = visN, px = X0 + pi * step - (pi > 2 ? 0.6 : 0), pPrev = X0 + (lv > 0 ? nVis[lv - 1] : 2) * step - ((lv > 0 ? nVis[lv - 1] : 2) > 2 ? 0.6 : 0);
      const pk = lv > 0 ? eOut(P(lt, s.T[lv] - 0.4, s.T[lv])) : 1;
      s.pct.g.position.set(lerp(pPrev, px, pk), Y, 0); s.pct.show(eBack(P(lt, 0.8, 1.3)));
      s.pl.g.position.set(lerp(pPrev, px, pk), Y + 0.85, 0.6); s.pl.show(eOut(P(lt, 1.0, 1.4)));
      s.name.set(['Two nines', 'Three nines', 'Four nines', 'Five nines', 'Six nines'][lv]).show(eOut(P(lt, s.T[0] - 0.2, s.T[0] + 0.3)));
      s.name.g.position.set(-9.6, Y + 3.4, 0); s.fm.show(eOut(P(lt, s.tEach + 0.4, s.tEach + 0.9)));
    },
    hud(s, lt, d, H, K) {
      const t0 = K.say('but you pay more', -0.2), t1 = K.say('Do the math', -0.2);
      const a = Math.min(inn(lt, t0), fadeOut(lt, d));
      H.card(1404, 690, 460, { tag: 'TRADE-OFF', title: 'One more nine, more cost', lines: [['Redundancy · regions · ops', H.COL.amber], ['Weigh the budget, then decide', lt > t1 ? H.COL.lime : H.COL.dim]], color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 首领：串联陷阱 ─────────
  series: {
    mood: 'action', stage: 'Mistake · Dependencies in series', portrait: { view: { w: 1160 } },
    build(K) {
      const XS = [-8.5, 0, 8.5];
      XS.forEach((x, i) => place(K.root, island({ r: 3.8, seed: 70 + i, deco: false, top: [0x2c5e58, 0x3b4f72, 0x4a3f6e][i] }), x, 0, 0));
      const path = beam([[-18, Y + 0.3, 0], [18, Y + 0.3, 0]], { color: PAL.cyan, r: 0.07, k: 1.2, segs: 160 }); K.root.add(path.g);
      const api = place(K.root, gate({ w: 3.6, h: 3.4, color: PAL.indigo }), XS[0], Y, 0); api.g.rotation.y = Math.PI / 2;
      const db = place(K.root, silo({ r: 1.4, h: 3.2, color: PAL.indigo }), XS[1], Y, -1.2);
      const pay = place(K.root, gate({ w: 3.6, h: 3.4, color: PAL.indigo }), XS[2], Y, 0); pay.g.rotation.y = Math.PI / 2;
      const names = ['API', 'Database', 'Payment gateway'];
      const nl = XS.map((x, i) => L(K.root, `${names[i]} · 99.9%`, 'ind', 0.7, x, Y + 6.0, 0, { font: SANS }));
      // 每个组件一条“一年”时间条，故障时记下一段红色（宽度为示意）
      const bars = XS.map((x) => { const g = new THREE.Group(); g.add(mesh(new RoundedBoxGeometry(5.4, 0.4, 1.0, 2, 0.1), mat(0x23244a, { rough: 0.5 }))); const e = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.06, 0.06), glowMat(PAL.cyan, 1.4)); e.position.set(0, 0.22, 0.51); g.add(e); K.root.add(g); return g; });
      const NX = [-1.8, 0.2, 1.9];
      const notches = NX.map((nx) => { const n = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.46, 1.04), glowMat(PAL.red, 2.6)); n.position.x = nx; return n; });
      notches.forEach((n, i) => bars[i].add(n));
      const merged = L(K.root, 'Chain ≈ 99.7% · ~26 hours down a year', 'bad', 0.75, 0, Y - 1.6, 8.2);
      const yr = L(K.root, 'One year (example)', 'plain', 0.5, 0, 0, 0);
      const tNo = K.say('No.'), tM = K.say('Three nines cubed', -0.6), tAll = K.say('All three must be up');
      const down = [0, 1, 2].map((j) => [tNo + 0.1 + j * 1.25, tNo + 0.1 + j * 1.25 + 1.35]);
      // 请求：每 0.55 秒一个，从左往右依次过三关
      const spd = 4.6, reqs = [];
      for (let n = 0; n < 40; n++) {
        const s0 = 0.4 + n * 0.55; let fail = -1, tf = 0;
        for (let j = 0; j < 3; j++) { const ta = s0 + (XS[j] - 1.8 + 18) / spd; if (ta >= down[j][0] && ta <= down[j][1]) { fail = j; tf = ta; break; } }
        reqs.push({ s0, fail, tf });
      }
      const bits = reqs.map(() => place(K.root, bit({ color: PAL.cyan, scale: 0.8 })));
      const fx = reqs.map(() => place(K.root, burst({ color: PAL.red, n: 10, size: 0.1, spread: 1.2, up: 1.2 })));
      const twin = place(K.root, silo({ r: 1.1, h: 2.6, color: PAL.lime }), 2.4, Y, -1.8);
      const twinL = tag(K.root, 'Database + replica', 'ok', 0.66, 0.6, Y + 5.2, -1.4);
      // 次要依赖：发通知（示意），挂了也不影响付款
      const opt = new THREE.Group(); place(K.root, opt, 4.4, -0.4, -9); opt.add(island({ r: 2.2, seed: 77, deco: false, top: 0x4a3f2e }).g);
      const optT = tower({ w: 1.3, d: 1.3, h: 2.2, color: 0x463a7e, seed: 78, roof: false }); optT.g.position.set(0, Y, 0); opt.add(optT.g);
      const optB = beam([[8.0, Y + 1.2, -1.2], [6.8, Y + 2.0, -5], [4.9, Y + 1.0, -8.2]], { color: PAL.amber, r: 0.06, k: 1.3, dash: 10 }); K.root.add(optB.g);
      const degL = tag(K.root, 'Notify (example) · can degrade', 'warn', 0.58, 4.8, Y + 5.6, -9);
      const fxT = place(K.root, burst({ color: PAL.lime, n: 22, spread: 1.8, up: 2 }), 2.4, Y + 1.2, -1.8);
      return { XS, path, api, db, pay, nl, names, bars, notches, merged, yr, tNo, tM, tAll, down, reqs, bits, fx, spd, twin, twinL, degL, opt, optT, optB, fxT, tDef: K.say('make critical steps redundant', -0.2), tDeg: K.say('let optional dependencies', -0.2) };
    },
    update(s, lt, d, K) {
      const won = lt > s.tDef;
      K.fx.mood(0xff2244, 0.55 * (1 - P(lt, s.tDef, s.tDef + 1.5)) + (won ? 0 : 0.1 * Math.sin(lt * 2)));
      const mk = eIO(P(lt, s.tM, s.tM + 1.4));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(0, 7, p), lerp(14, 16, mk), lerp(29, 31, mk)], [4.2, Y + 1.8, lerp(1.0, 3.0, mk)], 40);
      const tw = eBack(P(lt, s.tDef, s.tDef + 0.5)); s.twin.g.visible = tw > 0.01; s.twin.g.scale.setScalar(Math.max(0.001, tw)); s.twin.fill(0.6);
      s.twinL.show(inn(lt, s.tDef + 0.3)); s.degL.show(inn(lt, s.tDeg + 0.2));
      { const ok = eBack(P(lt, s.tDeg - 0.2, s.tDeg + 0.3)); s.opt.visible = ok > 0.01; s.opt.scale.setScalar(Math.max(0.001, ok)); s.optT.load(0.2).hot(lt > s.tDeg + 0.9 ? 0.7 : 0); s.optB.flow(lt).draw(inn(lt, s.tDeg)); } s.fxT.play(P(lt, s.tDef + 0.1, s.tDef + 1.0));
      K.fx.dof(0.5, 0.28, 1.6);
      const isDown = (j, t) => t >= s.down[j][0] && t <= s.down[j][1] && t < s.tM;
      const dn = [0, 1, 2].map((j) => isDown(j, lt));
      [s.api, s.pay].forEach((g, k) => { const j = k * 2; g.open(dn[j] ? 0 : 0.9).lamp(dn[j] ? PAL.red : PAL.lime).color(dn[j] ? PAL.red : PAL.indigo); });
      s.db.color(dn[1] ? PAL.red : lt > s.tDef ? PAL.lime : PAL.indigo).fill(0.6);
      s.nl.forEach((l, j) => l.set(dn[j] ? `${s.names[j]} · down` : `${s.names[j]} · 99.9%`, dn[j] ? '#ffb3bd' : '#e0e1ff').show(eOut(P(lt, 0.6 + j * 0.2, 1.0 + j * 0.2)) * (j === 1 ? 1 - P(lt, s.tDef - 0.1, s.tDef + 0.3) : 1)));
      K.cam.shake(0.12 * Math.max(...dn.map((x) => (x ? 1 : 0))));
      s.path.flow(lt).draw(1);
      // 时间条：先各自挂在组件前，合并时三条叠成一条（同一年）
      s.bars.forEach((b, j) => {
        const x0 = s.XS[j], z0 = 4.6;
        b.position.set(lerp(x0, 0, mk), Y + lerp(0.2, 0.4 + (j - 1) * 0.02, mk), lerp(z0, 6.6, mk)); b.scale.set(lerp(1, 2.4, mk), 1, 1);
        b.visible = lt > 0.8; b.scale.y = eBack(P(lt, 0.8 + j * 0.15, 1.3 + j * 0.15)) || 0.001;
        const nk = P(lt, s.down[j][0], s.down[j][0] + 0.4); s.notches[j].visible = nk > 0; s.notches[j].scale.set(1, eBack(nk) || 0.001, 1);
      });
      s.yr.g.position.set(lerp(-4.2, -10.6, mk), Y + 0.2, lerp(4.6, 6.6, mk)); s.yr.show(eOut(P(lt, 1.2, 1.6)));
      s.merged.show(eOut(P(lt, s.tM + 1.4, s.tM + 1.9)));
      // 请求
      s.reqs.forEach((r, n) => {
        const b = s.bits[n], f = s.fx[n], k = lt - r.s0;
        f.play(0);
        if (k < 0) { b.show(0); return; }
        const x = -18 + k * s.spd;
        if (r.fail >= 0 && lt >= r.tf) {
          const k2 = lt - r.tf, fx0 = s.XS[r.fail] - 1.8;
          b.at(fx0 - eOut(P(k2, 0, 0.5)) * 1.2, Y + 0.3 + hop(P(k2, 0, 0.5)) * 1.2 - Math.max(0, k2 - 0.5) ** 2 * 6, 0).face(-Math.PI / 2).tint(PAL.red, 0.5).squash(k2 < 0.1 ? 0.7 : 1).show(1 - P(k2, 1.0, 1.4));
          f.at(fx0, Y + 0.8, 0).play(P(k2, 0, 0.7));
          return;
        }
        if (x > 18) { b.show(0); return; }
        b.at(x, Y + 0.3 + hop((k * 2.4) % 1) * 0.25, 0).face(Math.PI / 2).tint(x > s.XS[2] + 1.5 ? PAL.lime : PAL.cyan, 0.4).squash(1).show(eBack(P(k, 0, 0.3)) * (1 - P(x, 16, 18)));
      });
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tM + 0.6, s.tM + 1.2)) * out(lt, d);
      H.card(1330, 400, 530, { tag: 'SERIES: PROBABILITIES MULTIPLY', title: '0.999³ ≈ 99.7%', lines: [['~26 hours a year, 3× one service', H.COL.ink], ['Assumes independent failures', H.COL.mute], ['Fix: critical steps redundant,', lt > s.tDef ? H.COL.lime : H.COL.dim], ['optional dependencies degrade', lt > s.tDeg ? H.COL.lime : H.COL.dim]], color: lt > s.tDef ? H.COL.lime : H.COL.red, a, size: 23 });
    },
  },

  // ───────── 任务二：一个类推特应用的 QPS ─────────
  qps: {
    mood: 'action', stage: 'Let\'s calculate · QPS', portrait: { view: { w: 1190 } },
    build(K) {
      place(K.root, island({ r: 16, seed: 31, tiles: true }), 0, 0, 0);
      const crowdPad = place(K.root, slab(7.4, 5.4, PAL.cyan, 0.3), -11.5, Y, 0);
      const N = 40, home = []; for (let i = 0; i < N; i++) { const c = i % 8, r = Math.floor(i / 8); home.push([-14.3 + c * 0.8, -1.8 + r * 0.9, (c + r) % 2 === 0]); }
      const bits = crowd(K.root, N, PAL.cyan, 0.62);
      const hop1 = place(K.root, tank({ r: 1.6, h: 2.6, color: PAL.cyan }), -4, Y, 0);
      const fillM = glowMat(PAL.cyan, 1.4, { opacity: 0.55 }); const fill = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 1, 40), fillM); K.root.add(fill);
      const tw = home.filter((h) => h[2]).flatMap((h, i) => [0, 1].map((k) => ({ h, i, k })));
      const pk = tw.map(() => place(K.root, packet(PAL.cyan, 0.3)));
      const clk = place(K.root, clockFace(2.1), 3.2, Y + 3.4, 0);
      const flow = beam([[-4, Y + 0.6, 1.7], [0, Y + 0.5, 2.6], [3.2, Y + 0.5, 2.6], [7, Y + 0.5, 1.6], [10.6, Y + 0.5, 1.2]], { color: PAL.cyan, r: 0.09, k: 1.5 }); K.root.add(flow.g);
      const fpk = Array.from({ length: 14 }, () => place(K.root, packet(PAL.cyan, 0.3)));
      const gg = place(K.root, gauge(2.5), 11.5, Y + 3.0, 0);
      const stamp = place(K.root, burst({ color: PAL.amber, n: 26, spread: 2.4, up: 2 }), 3.2, Y + 3.4, 0.4);
      const lMAU = L(K.root, 'MAU 300M', 'cy', 0.72, -11.5, Y + 2.9, 0);
      const lDay = L(K.root, '× 2 posts = 300M/day', 'cy', 0.66, -2.6, Y + 4.6, 0);
      const lSec = L(K.root, '÷ 86,400 s/day', 'amb', 0.66, 3.2, Y + 6.5, 0, { font: SANS });
      const lQ = L(K.root, 'Average ≈ 3,500 posts/s', 'cy', 0.7, 11.5, Y + 0.4, 3.2, { font: SANS });
      const tMAU = K.say('three hundred million monthly users', -0.2), tDAU = K.say('half of them active'), tTw = K.say('Two posts each'), tDay = K.say('so that is three hundred million'), tSec = K.say('Divide by eighty-six'), tDiv = K.say('on average, about three thousand'), tRd = K.say('In your head'), tPk = K.say('Double it for the peak');
      return { bits, home, hop1, fill, tw, pk, clk, flow, fpk, gg, stamp, lMAU, lDay, lSec, lQ, tMAU, tDAU, tTw, tDay, tSec, tRd, tDiv, tPk };
    },
    update(s, lt, d, K) {
      const tx = keys(lt, [[0, -11], [s.tDAU + 0.8, -11], [s.tTw + 1.2, -7], [s.tSec + 0.4, 1], [s.tDiv + 0.8, 7], [s.tPk + 0.2, 7], [s.tPk + 1.8, 0]]);
      const wide = eIO(P(lt, s.tPk + 0.2, s.tPk + 1.8));
      K.cam.set([tx + 1, lerp(10.5, 14, wide), lerp(20, 27, wide)], [tx, Y + 2.2, 0], 40);
      K.fx.dof(0.5, 0.28, 1.6);
      const dau = P(lt, s.tDAU, s.tDAU + 0.8);
      s.bits.forEach((b, i) => { const [x, z, on] = s.home[i]; const dim = on ? 0 : dau; b.at(x, Y + 0.3 + hop((lt * 1.4 + rnd(i)) % 1) * 0.12 * (1 - dim), z).face(0).tint(on || dau < 0.5 ? PAL.cyan : 0x4a4870, on ? 0.32 + dau * 0.3 : 0.32 * (1 - dim)).squash(1).show((lt < s.tMAU - 0.4 ? eBack(P(lt, 0.4 + i * 0.02, 0.8 + i * 0.02)) : 1) * (1 - dim * 0.35)); });
      s.lMAU.set(lt > s.tDAU + 0.4 ? 'DAU = 300M × 50% = 150M' : 'MAU 300M').show(eOut(P(lt, s.tMAU - 0.2, s.tMAU + 0.3)));
      // 每个日活用户发两条推文，飞进“一天”的桶
      let landed = 0;
      s.tw.forEach(({ h, i, k }, n) => {
        const t0 = s.tTw + 0.2 + i * 0.09 + k * 0.05, u = P(lt, t0, t0 + 0.9), p = s.pk[n];
        if (u >= 1) landed++;
        if (u <= 0 || u >= 1) { p.show(0); return; }
        p.at(lerp(h[0], -4 + (rnd(n) - 0.5) * 1.6, eIO(u)), Y + 0.8 + hop(u) * 4 + (1 - u) * 0.2, lerp(h[1], (rnd(n + 9) - 0.5) * 1.6, eIO(u))).show(1);
      });
      const fh = Math.max(0.02, landed / s.tw.length * 2.0);
      s.fill.scale.y = fh; s.fill.position.set(-4, Y + 0.45 + fh / 2, 0);
      s.lDay.show(eOut(P(lt, s.tDay - 0.2, s.tDay + 0.3)));
      // 钟：一天 86,400 秒 ≈ 10⁵
      s.clk.hand(lt * 4); setGlow(s.clk.rim.material, lt > s.tRd ? PAL.amber : PAL.cyan, 2.2 + 2 * pulse(lt, s.tRd, s.tRd + 0.8, 0.15));
      s.clk.g.scale.setScalar(eBack(P(lt, s.tSec - 0.6, s.tSec)) || 0.001);
      s.lSec.set(lt > s.tRd + 0.3 ? '÷ 10⁵ s ≈ 3,000: same magnitude' : '÷ 86,400 s/day').show(eOut(P(lt, s.tSec - 0.2, s.tSec + 0.3)));
      s.stamp.play(P(lt, s.tRd + 0.2, s.tRd + 1.1));
      // 输出流 → 仪表
      const fl = eOut(P(lt, s.tDiv - 0.4, s.tDiv + 0.8)), pkOn = lt > s.tPk;
      s.flow.draw(fl).flow(lt * (pkOn ? 2.4 : 1.2)).color(pkOn ? PAL.amber : PAL.cyan, pkOn ? 2.0 : 1.5);
      s.fpk.forEach((p, j) => { const rate = j < 7 ? 1 : pkOn ? 1 : 0; const u = ((lt * 0.45 + j / 7) % 1); p.at(...s.flow.at(u).toArray()).tint(pkOn ? PAL.amber : PAL.cyan).show(fl >= 1 && rate ? Math.min(1, u * 8, (1 - u) * 8) : 0); if (j >= 7) { const v = s.flow.at((u + 0.5 / 7) % 1); p.at(v.x, v.y + 0.0, v.z); } });
      const v = lt < s.tDiv ? 0 : lt < s.tPk ? 3500 * eOut(P(lt, s.tDiv, s.tDiv + 1.2)) : lerp(3500, 7000, eBack(P(lt, s.tPk, s.tPk + 1.0)));
      s.gg.set(v / 8000); s.gg.g.scale.setScalar(eBack(P(lt, s.tDiv - 1.0, s.tDiv - 0.4)) || 0.001);
      s.lQ.set(lt > s.tPk + 0.4 ? 'Peak ≈ 2 × 3,500 = 7,000/s' : 'Average ≈ 3,500 posts/s', lt > s.tPk + 0.4 ? '#ffe7b0' : '#cff6ff').show(eOut(P(lt, s.tDiv + 0.4, s.tDiv + 0.9)));
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, K.say('Take an app like', -0.2), s.tTw + 0.4, 0.35);
      H.card(1356, 316, 500, { tag: 'EXAMPLE', title: 'An app like Twitter', lines: [['Count only one write: posting', H.COL.ink], ['Classic Twitter assumptions', H.COL.mute]], color: H.COL.cyan, a, size: 24 });
    },
  },

  // ───────── 任务二：存储 ─────────
  storage: {
    mood: 'action', stage: 'Let\'s calculate · Five years of storage', portrait: { view: { w: 1080 } },
    build(K) {
      place(K.root, island({ r: 17, seed: 41, tiles: true }), 0, 0, 0);
      const belt = mesh(new RoundedBoxGeometry(12, 0.4, 1.8, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); belt.position.set(-9, Y + 0.2, 7); K.root.add(belt);
      const tw = Array.from({ length: 10 }, (_, i) => ({ small: place(K.root, crate(PAL.cyan, 0.4)), big: i === 6 ? place(K.root, crate(PAL.amber, 1.1)) : null }));
      const day = place(K.root, crate(PAL.amber, 2.2), -1.5, Y, 7); day.m.emissiveIntensity = 0.06; day.m.clearcoat = 0.2; day.m.roughness = 0.6;
      // 5 年 × 365 天：每年 19×20 的方阵
      const n = 365 * 5, cs = 0.2, pitch = 0.25;
      const im = new THREE.InstancedMesh(new RoundedBoxGeometry(cs, cs, cs, 1, 0.03), new THREE.MeshPhysicalMaterial({ color: PAL.amber, emissive: PAL.amber, emissiveIntensity: 0.35, roughness: 0.3, clearcoat: 1 }), n);
      im.frustumCulled = false; im.castShadow = true; K.root.add(im);
      const pos = []; for (let i = 0; i < n; i++) { const yv = Math.floor(i / 365), dd = i % 365, c = dd % 19, r = Math.floor(dd / 19); pos.push(V(-12.4 + yv * 5.4 + c * pitch, Y + cs / 2 + 0.3, -7.6 + r * pitch)); }
      const pads = [0, 1, 2, 3, 4].map((yv) => place(K.root, slab(5.0, 5.4, PAL.amber, 0.3), -12.4 + yv * 5.4 + 9 * pitch, Y, -7.6 + 9.5 * pitch));
      const yl = [0, 1, 2, 3, 4].map((yv) => L(K.root, `Year ${yv + 1}`, 'amb', 0.5, -12.4 + yv * 5.4 + 9 * pitch, Y + 0.5, -4.4, { color: '#ffe7b0' }));
      const ghosts = [1, 2].map(() => { const g = new THREE.Group(); for (let yv = 0; yv < 5; yv++) { const b = new THREE.Mesh(new THREE.BoxGeometry(4.75, 0.2, 5.0), glowMat(PAL.indigo, 1.0, { opacity: 0.28, additive: true })); b.position.set(-12.4 + yv * 5.4 + 9 * pitch, 0, -7.6 + 9.5 * pitch); g.add(b); } K.root.add(g); return g; });
      const lS = L(K.root, 'ID + text · a few 100 B', 'cy', 0.6, -11.5, Y + 2.4, 7);
      const lM = L(K.root, 'Media · 1 MB', 'amb', 0.66, -6, Y + 3.3, 7);
      const lD = L(K.root, '300M × 10% × 1 MB = 30 TB/day', 'amb', 0.7, -1.5, Y + 4.4, 7);
      const lT = L(K.root, '30 TB × 365 × 5 ≈ 55 PB', 'amb', 0.95, 0, Y + 4.8, -5.2);
      const lG = L(K.root, '+ replicas, thumbnails, backups × 2–4', 'ind', 0.7, 0, Y + 4.0, -5.2);
      const tMed = K.say('Most of it is media'), tOne = K.say('one post in ten'), tMul = K.say('Three hundred million times'), tDay = K.say('is thirty terabytes a day'), t5 = K.say('Over five years'), t365 = K.say('times three hundred sixty-five'), t55 = K.say('about fifty-five'), tRaw = K.say('that is only raw data');
      return { tw, day, im, pos, pads, yl, ghosts, lS, lM, lD, lT, lG, tMed, tOne, tMul, tDay, t5, t365, t55, tRaw, M: new THREE.Matrix4() };
    },
    update(s, lt, d, K) {
      const pull = eIO(P(lt, s.t5 - 0.4, s.t5 + 2.2)), up = eIO(P(lt, s.tRaw, s.tRaw + 2));
      K.cam.set([lerp(-6.5, 0, pull), lerp(7.5, 19, pull) + up * 2, lerp(19, 22, pull) + up * 2], [lerp(-6, 0, pull), Y + lerp(1.4, 0.8, pull), lerp(6, -2, pull)], 40);
      K.fx.dof(0.5, 0.3, 1.5);
      // 传送带上的推文：小方块 = ID + 文字；每 10 条有 1 个大箱子 = 媒体
      s.tw.forEach((t, i) => {
        const per = 0.55, ph = ((lt * 1.0 / per + i) % 10) / 10, x = -15 + ph * 13.4, vis = lt < s.t5 + 0.3 ? 1 : 1 - P(lt, s.t5 + 0.3, s.t5 + 0.8);
        const into = P(x, -2.8, -1.6);
        t.small.g.position.set(x, Y + 0.4, 7); t.small.show(vis * (1 - into) * eOut(P(ph, 0, 0.05)));
        if (i === 1) s.lS.g.position.set(x, Y + 1.5, 7); if (t.big) { s.lM.g.position.set(x, Y + 2.6, 7); s.__mk = pulse(x, -14.4, -2.6, 0.8); t.big.g.position.set(x, Y + 0.4, 7); t.big.show(vis * (1 - into) * eOut(P(ph, 0, 0.05))); t.big.g.visible = t.big.g.visible && lt > s.tMed - 1.5; }
      });
      s.lS.show(eOut(P(lt, 0.9, 1.4)) * (1 - P(lt, s.t5, s.t5 + 0.5)) * pulse(s.lS.g.position.x, -11.6, -2.6, 0.8));
      s.lM.show(eOut(P(lt, s.tMed, s.tMed + 0.5)) * (1 - P(lt, s.t5, s.t5 + 0.5)) * (s.__mk ?? 1));
      // 一天的箱子长大，再缩进五年方阵的第一格
      const grow = eOut(P(lt, s.tMul - 0.3, s.tDay + 0.6)), into = eIO(P(lt, s.t5, s.t5 + 1.0));
      const p0 = s.pos[0];
      s.day.g.position.set(lerp(-1.5, p0.x, into), lerp(Y, p0.y - 0.1, into), lerp(7, p0.z, into)); s.day.show(lerp(0.2 + grow * 0.8, 0.09, into) * (lt < s.t5 + 1.0 ? 1 : 0) * (lt > s.tMed - 0.5 ? 1 : 0));
      s.lD.show(eOut(P(lt, s.tDay - 0.3, s.tDay + 0.2)) * (1 - P(lt, s.t5, s.t5 + 0.4)));
      // 方阵逐天填满：365 天 × 5 年
      const f0 = s.t5 + 0.9, f1 = s.t55 - 0.5, n = s.pos.length;
      for (let i = 0; i < n; i++) {
        const ti = f0 + (f1 - f0) * (i / n), k = P(lt, ti, ti + 0.25); const sc = i === 0 ? (lt > s.t5 + 1.0 ? 1 : 0) : eBack(k);
        s.M.makeScale(sc + 0.0001, sc + 0.0001, sc + 0.0001).setPosition(s.pos[i]); s.im.setMatrixAt(i, s.M);
      }
      s.im.instanceMatrix.needsUpdate = true;
      s.pads.forEach((p, yv) => { p.visible = lt > s.t5 + 0.5; p.userData.glow(P(lt, f0 + (f1 - f0) * (yv / 5), f0 + (f1 - f0) * ((yv + 1) / 5))); });
      s.yl.forEach((l, yv) => l.show(eOut(P(lt, f0 + (f1 - f0) * (yv / 5), f0 + (f1 - f0) * (yv / 5) + 0.3))));
      s.lT.set(lt < s.t55 - 0.2 ? '30 TB × 365 × 5' : '30 TB × 365 × 5 ≈ 55 PB').show(eOut(P(lt, s.t365 - 0.3, s.t365 + 0.2)));
      s.lT.g.position.set(0, Y + 4.8 + up * 2.6, -5.2);
      s.ghosts.forEach((g, i) => { const k = eOut(P(lt, s.tRaw + 0.6 + i * 0.5, s.tRaw + 1.4 + i * 0.5)); g.visible = k > 0.01; g.position.y = Y + 0.5 + k * (0.9 + i * 0.9); g.scale.set(1, Math.max(0.01, k), 1); });
      s.lG.g.position.set(0, Y + 3.9 + up * 0.6, -5.2); s.lG.show(eOut(P(lt, s.tRaw + 1.2, s.tRaw + 1.7)));
    },
  },

  // ───────── 首领：平均值陷阱 ─────────
  peak: {
    mood: 'action', stage: 'Mistake · Planning for the average',
    build(K) {
      place(K.root, island({ r: 15, seed: 51, top: 0x4a2f4e }), 0, 0, 0);
      // 一天 24 小时的流量（示意）：平均 = 1，峰值 = 2
      const raw = Array.from({ length: 24 }, (_, h) => 0.3 + 0.5 * Math.exp(-(((h - 12.5) / 3) ** 2)) + 1.05 * Math.exp(-(((h - 20.5) / 2.0) ** 2)));
      const mean = raw.reduce((a, b) => a + b) / 24, mx = Math.max(...raw), prof = raw.map((r) => 1 + (r - mean) / (mx - mean));
      const H0 = 2.0, BX = (h) => -11.5 + h;
      const lo = new THREE.MeshPhysicalMaterial({ color: PAL.cyan, emissive: PAL.cyan, emissiveIntensity: 0.3, roughness: 0.3, clearcoat: 1 });
      const hiM = new THREE.MeshPhysicalMaterial({ color: PAL.red, emissive: PAL.red, emissiveIntensity: 0.6, roughness: 0.3, clearcoat: 1 });
      const bars = prof.map((p, h) => { const a = mesh(new THREE.BoxGeometry(0.72, 1, 1.4), lo), b = mesh(new THREE.BoxGeometry(0.72, 1, 1.4), hiM); a.position.set(BX(h), 0, -3); b.position.set(BX(h), 0, -3); K.root.add(a, b); return { a, b, p }; });
      const capM = glowMat(PAL.indigo, 1.0, { opacity: 0.3, additive: true, side: THREE.DoubleSide });
      const cap = new THREE.Mesh(new THREE.BoxGeometry(25, 0.05, 2.6), capM); K.root.add(cap);
      const capE = new THREE.Mesh(new THREE.BoxGeometry(25, 0.08, 0.08), glowMat(PAL.indigo, 2.2)); K.root.add(capE);
      const avgL = new THREE.Mesh(new THREE.BoxGeometry(25, 0.04, 0.04), glowMat(0xffffff, 1.4)); avgL.position.set(0, Y + H0, -1.6); K.root.add(avgL);
      const cur = new THREE.Mesh(new THREE.BoxGeometry(0.1, 6, 0.1), glowMat(PAL.amber, 2.4)); K.root.add(cur);
      const towers = Array.from({ length: 26 }, (_, i) => place(K.root, tower({ w: 1.0, d: 1.0, h: 2.0, color: 0x3b3f82, seed: 90 + i, roof: false }), -9.6 + (i % 13) * 1.6, Y, i < 13 ? 3.6 : 5.4));
      const q = Array.from({ length: 14 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.7 })));
      const lAvg = L(K.root, 'Average 3,500', 'plain', 0.55, 13.2, Y + H0, -1.6, { color: '#ffffff', font: SANS });
      const lPk = L(K.root, 'Peak 7,000', 'amb', 0.6, BX(prof.indexOf(Math.max(...prof))), Y + H0 * 2 + 0.9, -3, { font: SANS });
      const lCap = L(K.root, '', 'ind', 0.72, 0, 0, 0, { font: SANS });
      const lDay = L(K.root, 'Traffic over 24 hours (example)', 'plain', 0.6, -8, Y + 5.4, -3.6);
      const lTo = L(K.root, 'Queues · timeouts', 'bad', 0.62, 7.5, Y + 2.2, 7.6);
      const tAvg = K.say('Buy machines for average traffic'), tEve = K.say('the evening peak'), tQ = K.say('Queues and timeouts'), tFix = K.say('Size for the peak'), t20 = K.say('needs twenty instances'), tM = K.say('Add thirty percent headroom'), t26 = K.say('twenty-six');
      return { bars, cap, capE, capM, avgL, cur, towers, q, lAvg, lPk, lCap, lDay, lTo, H0, BX, prof, tAvg, tEve, tQ, tFix, t20, tM, t26 };
    },
    update(s, lt, d, K) {
      const won = lt > s.t20;
      K.fx.mood(0xff2244, won ? 0.55 * (1 - P(lt, s.t20, s.t20 + 1.5)) : 0.5 + 0.12 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 3, p), 16.5, lerp(23, 21.5, p)], [0, Y + 2.0, 0.6], 42);
      K.fx.dof(0.5, 0.3, 1.5);
      // 容量线：10 台(按平均) → 20 台(按峰值) → 26 台(+30%)
      const nT = lt < s.t20 - 0.4 ? 10 : lt < s.t26 - 0.4 ? Math.round(lerp(10, 20, eOut(P(lt, s.t20 - 0.4, s.t20 + 0.8)))) : Math.round(lerp(20, 26, eOut(P(lt, s.t26 - 0.4, s.t26 + 0.6))));
      const capV = lt < s.tFix ? 1 : lt < s.tM ? lerp(1, 2, eOut(P(lt, s.t20 - 0.6, s.t20 + 0.6))) : lerp(2, 2.6, eOut(P(lt, s.tM, s.tM + 1.0)));
      const capY = Y + capV * s.H0;
      s.cap.position.set(0, capY, -3); s.capE.position.set(0, capY, -1.7);
      const cc = lt > s.tM ? PAL.lime : won ? PAL.indigo : PAL.indigo;
      setGlow(s.capM, cc, 1.0); setGlow(s.capE.material, cc, 2.2);
      // 时间游标扫过一天
      const hNow = lerp(-0.5, 23.5, P(lt, s.tAvg - 0.4, s.tFix - 0.2));
      const sweeping = lt > s.tAvg - 0.4 && lt < s.tFix;
      s.cur.visible = sweeping; s.cur.position.set(s.BX(clamp(hNow, 0, 23)), Y + 3, -3);
      let over = 0, Q = 0;
      s.bars.forEach(({ a, b, p }, h) => {
        const tall = p * s.H0, grow = eOut(P(lt, 0.5 + h * 0.04, 1.1 + h * 0.04)), H = tall * grow;
        const capH = capV * s.H0, lowH = Math.min(H, capH), hiH = Math.max(0, H - capH);
        a.scale.y = Math.max(0.001, lowH); a.position.y = Y + lowH / 2;
        b.visible = hiH > 0.01; b.scale.y = Math.max(0.001, hiH); b.position.y = Y + capH + hiH / 2;
        if (sweeping && h <= hNow && p > capV) { Q += (p - capV) * Math.min(1, hNow - h + 0.5); }
        if (sweeping && Math.abs(h - hNow) < 0.6 && p > capV) over = 1;
      });
      const drain = won ? 1 - P(lt, s.t20, s.t20 + 1.5) : 1;
      const nq = Math.round(Math.min(14, Q * 4) * drain * (sweeping || lt >= s.tFix ? 1 : 0));
      s.towers.forEach((t, i) => { const on = i < nT; t.g.visible = on; t.hot(won ? 0 : over * (0.7 + 0.3 * Math.sin(lt * 8 + i))).load(0.6 + over * 0.4); t.g.scale.setScalar(i >= 10 && on ? eBack(P(lt, (i < 20 ? s.t20 - 0.4 : s.t26 - 0.4) + (i % 10) * 0.05, (i < 20 ? s.t20 : s.t26) + (i % 10) * 0.05)) || 0.001 : 1); });
      K.cam.shake(0.15 * over);
      s.q.forEach((b, i) => { const on = i < nq; b.at(-2 + i * 0.85, Y, 7.4 + (i % 2) * 0.3).face(Math.PI).tint(i >= 8 ? PAL.red : PAL.cyan, 0.4).squash(1).show(on ? 1 : 0); });
      s.lTo.show(nq >= 9 ? 1 : 0);
      s.lAvg.show(eOut(P(lt, 1.2, 1.6))); s.lPk.show(eOut(P(lt, s.tEve, s.tEve + 0.4))); s.lDay.show(eOut(P(lt, 1.0, 1.4)) * (1 - P(lt, s.tFix, s.tFix + 0.5)));
      s.lCap.g.position.set(-4.5, capY + 0.75, -1.6);
      s.lCap.set(lt < s.t20 - 0.2 ? 'Average: 10 × 350 = 3,500 QPS' : lt < s.tM ? 'Peak: 7,000 ÷ 350 (load test) = 20' : `Plus 30% headroom: ${nT}`, lt > s.tM ? '#e6ffd6' : '#e0e1ff').show(eOut(P(lt, s.tAvg, s.tAvg + 0.4)));
    },
  },

  // ───────── 新做：数字落到架构上 ─────────
  decide: {
    mood: 'action', stage: 'Decision · From numbers to architecture', portrait: { hud: [1342, 366, 1870, 590] },
    build(K) {
      const R = K.root;
      place(R, island({ r: 16, seed: 81, tiles: true }), 0, 0, 0);
      // A：横向扩展（左半岛）
      const inB = beam([[-15.5, Y + 0.55, 4.5], [-13.8, Y + 0.55, 1.2], [-11.6, Y + 0.55, 0.2]], { color: PAL.amber, r: 0.09, k: 1.6 }); R.add(inB.g);
      const inPk = Array.from({ length: 10 }, () => place(R, packet(PAL.amber, 0.34)));
      const solo = place(R, tower({ w: 2.8, d: 2.8, h: 5.2, color: 0x3b3f82, seed: 81 }), -7.5, Y, -0.4);
      const lb = place(R, gate({ w: 4.4, h: 3.2, color: PAL.cyan, bars: 3 }), -11.2, Y, 0); lb.g.rotation.y = Math.PI / 2;
      const GRID = []; [7, 7, 6, 6].forEach((n, r) => { for (let c = 0; c < n; c++) GRID.push([-8.6 + c * 1.25 + (r % 2) * 0.62, -3.3 + r * 1.55]); });
      const fleet = GRID.map(([x, z], i) => place(R, tower({ w: 0.95, d: 0.95, h: 2.0, color: 0x33437e, seed: 300 + i, roof: false }), x, Y, z));
      const lSolo = tag(R, 'One ≈ 350 QPS (load test)', 'bad', 0.6, -7.5, Y + 6.9, -0.4);
      const lIn = tag(R, 'Peak 7,000/s', 'warn', 0.6, -14.2, Y + 2.0, 3.2);
      const lFleet = tag(R, 'Scaled out · 26 instances', 'ok', 0.64, -4.8, Y + 4.0, -1.0);
      const lSL = tag(R, 'Stateless', 'name', 0.58, -4.8, Y + 0.3, 4.2);
      const lLB = tag(R, 'Load balancer', 'name', 0.54, -11.2, Y + 5.0, 0);
      const fxSolo = place(R, burst({ color: PAL.red, n: 20, spread: 2, up: 2 }), -7.5, Y + 3, -0.4);
      // B：存储分工（右半岛）
      const db = place(R, silo({ r: 1.3, h: 3.2, color: PAL.indigo }), 4.6, Y, -1.0);
      const lDb = tag(R, 'Database', 'name', 0.58, 4.6, Y + 4.4, -1.0);
      const store = place(R, tank({ r: 2.3, h: 2.8, color: PAL.amber }), 10.6, Y, -2.6);
      const SL = []; for (let k = 0; k < 9; k++) SL.push([10.6 + ((k % 3) - 1) * 1.05, Y + 0.45 + Math.floor(k / 3) * 0.75, -2.6 + ((Math.floor(k / 3) + k) % 2 ? 0.45 : -0.45)]);
      const stock = SL.map(() => place(R, crate(PAL.amber, 0.7)));
      const lStore = tag(R, 'Object storage', 'warn', 0.6, 10.6, Y + 4.4, -2.6);
      const media = [0, 1, 2].map(() => place(R, crate(PAL.amber, 0.9)));
      const lMed = tag(R, 'Media 30 TB/day', 'warn', 0.58);
      const fxDb = place(R, burst({ color: PAL.red, n: 22, spread: 1.8, up: 1.8, seed: 9 }), 4.6, Y + 3.4, -1.0);
      const lNo = tag(R, '✕ Not in the database', 'bad', 0.6, 4.6, Y + 5.6, -1.0);
      const cdn = place(R, ring(4.0, { color: PAL.lime, w: 0.14, k: 2.0 }), 10.6, Y + 0.05, -2.6);
      const EDGE = [[14.6, 2.4], [7.6, 4.6], [14.8, -7.0]];
      const users = EDGE.map(() => place(R, bit({ color: PAL.cyan, scale: 0.9 })));
      const cb = EDGE.map(([x, z]) => { const b = beam([[10.6, Y + 2.2, -2.6], [(10.6 + x) / 2, Y + 3.2, (-2.6 + z) / 2], [x, Y + 0.9, z]], { color: PAL.lime, r: 0.06, k: 1.4 }); R.add(b.g); return b; });
      const lCdn = tag(R, 'CDN delivery', 'ok', 0.6, 14.4, Y + 2.6, 4.6);
      const lMeta = tag(R, 'IDs + text', 'ok', 0.58, 4.6, Y + 5.6, -1.0);
      // C：读写分开估
      const rd = beam([[-4.8, Y + 0.6, 2.4], [-1.5, Y + 0.6, 6.2], [3.0, Y + 0.6, 7.6], [7.0, Y + 0.6, 6.4]], { color: PAL.cyan, r: 0.09, k: 1.5 }); R.add(rd.g);
      const rdPk = Array.from({ length: 14 }, () => place(R, packet(PAL.cyan, 0.3)));
      const crowdR = Array.from({ length: 7 }, (_, i) => place(R, bit({ color: PAL.cyan, scale: 0.7 })));
      const lW = tag(R, 'Writes: peak 7,000/s', 'warn', 0.62, -14.2, Y + 2.0, 3.2);
      const lR = tag(R, 'Reads: far more · estimate apart', 'name', 0.62, 2.6, Y + 0.2, 10.2);
      const T = { pk: K.say('The peak needs more than twenty', -0.3), one: K.say('Too much for one machine', -0.2), h: K.say('the case for horizontal scaling', -0.4), sl: K.say('the case for horizontal scaling', 1.2), m: K.say('Thirty terabytes of media', -0.3), no: K.say('does not belong in a database', -0.2), obj: K.say('Put it in object storage', -0.3), cdn: K.say('serve it through a CDN', -0.3), meta: K.say('keep only IDs and text', -0.2), w: K.say('seven thousand is only writes', -0.3), r: K.say('Reads are usually far higher', -0.3) };
      return { inB, inPk, solo, lb, GRID, fleet, lSolo, lIn, lFleet, lSL, lLB, fxSolo, db, lDb, store, SL, stock, lStore, media, lMed, fxDb, lNo, cdn, EDGE, users, cb, lCdn, lMeta, rd, rdPk, crowdR, lW, lR, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-11, 15, 24], [-7, 1.5, 0]], [T.pk, [-11, 14, 22], [-7.5, 2, 0]], [T.sl + 0.6, [-9, 15, 24], [-6, 1.5, 0]], [T.m + 0.4, [5, 15, 24], [8, 1.5, -1]], [T.meta + 0.6, [6, 16, 25], [8.5, 1.5, -1]], [T.w + 0.6, [-0.5, 19, 27], [0, 0, 0.2]], [d, [0.5, 19.5, 27.5], [0, 0, 0.2]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      const split = lt > T.h;
      // 进来的流量（峰值）
      s.inB.flow(lt * 1.8).draw(eOut(P(lt, 0.3, 1.2)));
      const lbOn = eBack(P(lt, T.h, T.h + 0.5));
      s.lb.g.visible = lbOn > 0.01; s.lb.g.scale.setScalar(Math.max(0.001, lbOn)); s.lb.open(0.85).lamp(PAL.lime).color(PAL.cyan);
      s.inPk.forEach((p, j) => {
        const u = ((lt * 0.55 + j / 10) % 1 + 1) % 1, cyc = Math.floor(lt * 0.55 + j / 10);
        if (lt < 0.6) { p.show(0); return; }
        if (u < 0.45) { const q = s.inB.at(u / 0.45); p.at(q.x, q.y + 0.2, q.z).tint(PAL.amber).show(1); return; }
        const k = (u - 0.45) / 0.55;
        if (!split) { const a = [-11.6, Y + 0.75, 0.2], b = [-8.9, Y + 1.0, -0.2]; p.at(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)).tint(k > 0.6 ? PAL.red : PAL.amber).show(1 - P(k, 0.8, 1)); return; }
        const [tx, tz] = s.GRID[(j * 7 + cyc * 3) % s.GRID.length], a = [-11.2, Y + 1.0, 0];
        p.at(lerp(a[0], tx, eIO(k)), a[1] + hop(k) * 2.2, lerp(a[2], tz, eIO(k))).tint(PAL.amber).show(1 - P(k, 0.85, 1));
      });
      // 单机：过载 → 碎掉，换成一排实例
      const sk = P(lt, T.h, T.h + 0.4);
      s.solo.g.visible = sk < 1; s.solo.g.scale.setScalar(Math.max(0.001, 1 - eIn(sk))); s.solo.hot(lt > T.one - 0.3 ? 0.6 + 0.35 * Math.sin(lt * 9) : 0.15 + 0.1 * Math.sin(lt * 5)).load(1); s.solo.blink(lt);
      s.fxSolo.play(P(lt, T.h, T.h + 0.9));
      K.cam.shake(0.1 * pulse(lt, T.one, T.h, 0.2));
      s.fleet.forEach((t, i) => { const k = eBack(P(lt, T.h + 0.2 + i * 0.03, T.h + 0.6 + i * 0.03)); t.g.visible = k > 0.01; t.g.scale.setScalar(Math.max(0.001, k)); t.load(0.6 + 0.3 * Math.sin(lt * 3 + i)); t.hot(0); });
      s.lSolo.show(inn(lt, T.pk) * (1 - P(lt, T.h, T.h + 0.3)));
      s.lIn.show(inn(lt, 0.8) * (1 - P(lt, T.w - 0.4, T.w)));
      s.lFleet.show(inn(lt, T.h + 0.8) * (1 - P(lt, T.w - 0.4, T.w)));
      s.lSL.show(inn(lt, T.sl) * (1 - P(lt, T.r - 0.4, T.r)));
      s.lLB.show(inn(lt, T.h + 0.5) * (1 - P(lt, T.m, T.m + 0.4)));
      // 媒体：先撞数据库，再改送对象存储
      const bad = pulse(lt, T.no, T.obj + 0.4, 0.25);
      s.db.color(bad > 0.2 ? PAL.red : lt > T.meta ? PAL.lime : PAL.indigo).fill(lt > T.meta ? lerp(0.95, 0.3, eOut(P(lt, T.meta, T.meta + 0.8))) : lerp(0.3, 0.95, eOut(P(lt, T.m + 0.6, T.no + 0.3))));
      { const k = eBack(P(lt, T.m - 0.4, T.m + 0.1)); s.db.g.visible = k > 0.01; s.db.g.scale.setScalar(Math.max(0.001, k)); }
      s.fxDb.play(P(lt, T.no, T.no + 0.9));
      s.lNo.show(pulse(lt, T.no + 0.1, T.meta - 0.1, 0.3));
      s.lMeta.show(inn(lt, T.meta + 0.2)); s.lDb.show(inn(lt, T.m) * (1 - P(lt, T.no - 0.3, T.no + 0.1)));
      const SRC = [1.0, Y + 1.2, 4.0];
      let medPos = null;
      s.media.forEach((m, i) => {
        const t0 = T.m + i * 0.45, toDb = lt < T.obj;
        const k = toDb ? P(lt, t0, t0 + 1.1) : P(lt, T.obj + 0.2 + i * 0.35, T.obj + 1.3 + i * 0.35);
        const dst = toDb ? [4.6, Y + 3.6, -1.0] : s.SL[6 + i];
        const pos = [lerp(SRC[0], dst[0], eIO(k)), lerp(SRC[1], dst[1], eIO(k)) + hop(k) * 2.4, lerp(SRC[2], dst[2], eIO(k))];
        m.g.position.set(...pos); m.g.rotation.y = lt + i;
        const vis = lt > t0 - 0.2 && k < 1 && !(toDb && lt > T.no + 0.3);
        m.show(vis ? 1 : 0); if (vis && !medPos) medPos = pos;
      });
      if (medPos) { s.lMed.g.position.set(medPos[0], medPos[1] + 1.4, medPos[2]); } s.lMed.show(medPos ? 1 : 0);
      const stE = eBack(P(lt, T.obj - 0.2, T.obj + 0.3)); s.store.g.visible = stE > 0.01; s.store.g.scale.setScalar(Math.max(0.001, stE)); s.store.color(PAL.amber);
      s.stock.forEach((c, k) => { c.g.position.set(...s.SL[k]); c.show(k < 6 ? eBack(P(lt, T.obj + k * 0.08, T.obj + 0.3 + k * 0.08)) : lt > T.obj + 1.3 + (k - 6) * 0.35 ? 1 : 0); });
      s.lStore.show(inn(lt, T.obj + 0.2));
      // CDN：从对象存储分发到各地用户
      s.cdn.show(eBack(P(lt, T.cdn, T.cdn + 0.5))); s.cdn.color(PAL.lime, 1.8 + 0.4 * Math.sin(lt * 4));
      s.cb.forEach((b, i) => b.flow(lt * 1.4).draw(eOut(P(lt, T.cdn + 0.2 + i * 0.15, T.cdn + 0.9 + i * 0.15))));
      s.users.forEach((u, i) => { const [x, z] = s.EDGE[i]; u.at(x, Y + hop((lt * 1.5 + i * 0.3) % 1) * 0.2, z).look(10.6, -2.6).show(inn(lt, T.cdn + 0.3 + i * 0.15)); });
      s.lCdn.show(inn(lt, T.cdn + 0.4) * (1 - P(lt, T.r - 0.4, T.r)));
      // 读写分开估
      s.lW.show(inn(lt, T.w));
      s.rd.flow(lt * 2.0).draw(eOut(P(lt, T.r - 0.2, T.r + 0.8)));
      s.rdPk.forEach((p, j) => { const u = ((lt * 0.6 + j / 14) % 1 + 1) % 1, q = s.rd.at(u); p.at(q.x, q.y + 0.2, q.z).show(lt > T.r + 0.6 ? Math.min(1, u * 8, (1 - u) * 8) : 0); });
      s.crowdR.forEach((b, i) => b.at(7.6 + (i % 4) * 0.9, Y + hop((lt * 1.6 + rnd(i)) % 1) * 0.15, 6.2 + Math.floor(i / 4) * 1.0 + (i % 2) * 0.2).look(3, 7).show(inn(lt, T.r)));
      s.lR.show(inn(lt, T.r + 0.3));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      H.card(1356, 380, 500, { tag: 'NUMBER → DESIGN', title: '7,000 ÷ 350 = 20 or more', lines: [['Too much for one → scale out', lt > T.h ? H.COL.lime : H.COL.dim], ['Lesson 1: stateless + balancer', lt > T.sl ? H.COL.cyan : H.COL.dim]], color: H.COL.amber, a: pulse(lt, T.pk, T.m, 0.35), size: 24 });
      const a = Math.min(inn(lt, T.w + 0.3), fadeOut(lt, d));
      if (a <= 0) return;
      H.panel(560, 116, 490, 104, { accent: H.COL.amber, a });
      H.txt('NUMBERS → ARCHITECTURE', 586, 156, { size: 20, weight: 800, color: H.COL.amber, ls: 3, a });
      H.txt('7,000 counts only the writes', 586, 200, { size: 28, weight: 700, a });
    },
  },

  // ───────── 写下假设，只改一个参数 ─────────
  knob: {
    mood: 'calm', stage: 'Habit · Write it down, change one number', portrait: { view: { w: 1160 } },
    build(K) {
      place(K.root, island({ r: 15, seed: 61, tiles: true }), 0, 0, 0);
      const SX = [-10, -7, -4], max = [3, 12, 6];
      const rails = SX.map((x) => { const g = new THREE.Group(); g.add(mesh(new RoundedBoxGeometry(0.5, 5.2, 0.5, 2, 0.12), mat(0x23244a, { rough: 0.5 }))).position.y = 2.6; const gl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.8, 0.52), glowMat(PAL.indigo, 1.4)); gl.position.y = 2.6; g.add(gl); place(K.root, g, x, Y, 0); return g; });
      const knobs = SX.map((x) => place(K.root, crate(PAL.amber, 1.5, 0.5, 1.0), x, Y, 0));
      const kl = SX.map((x) => L(K.root, '', 'amb', 0.62, x, Y + 7.2, 0, { font: SANS }));
      const OX = [1.5, 4.5, 7.5], OC = [PAL.cyan, PAL.amber, PAL.indigo];
      const cols = OX.map((x, i) => { const m = new THREE.MeshPhysicalMaterial({ color: OC[i], emissive: OC[i], emissiveIntensity: 0.35, roughness: 0.3, clearcoat: 1 }); const c = mesh(new RoundedBoxGeometry(1.8, 1, 1.8, 2, 0.1), m); c.position.set(x, 0, 0); K.root.add(c); return c; });
      const ol = OX.map((x) => L(K.root, '', 'ind', 0.6, x, 0, 0, { font: SANS }));
      const wires = OX.map((x, i) => { const b = beam([[SX[i], Y + 0.3, 0.6], [(SX[i] + x) / 2, Y + 0.3, 2.6 + i * 0.4], [x, Y + 0.3, 1.2]], { color: OC[i], r: 0.06, k: 1.2 }); K.root.add(b.g); return b; });
      const fx = OX.map((x) => place(K.root, burst({ color: PAL.amber, n: 18, spread: 1.6, up: 1.6 }), x, Y, 0));
      const x5 = L(K.root, '× 5 (not × 8)', 'ok', 0.75, 4.5, Y + 0, 0);
      const one = L(K.root, 'Change just 1 parameter', 'amb', 0.7, -7, Y + 8.6, 0);
      const tW = K.say('write down your assumptions'), tU = K.say('label the units'), tP = K.say('The peak is really five times', 0.4), tOne = K.say('Change that one parameter'), tO = K.say('Two posts a day', 0.4), tX = K.say('QPS and storage both'), tN = K.say('not eight'), tMon = K.say('If it disagrees with monitoring');
      return { SX, max, rails, knobs, kl, OX, cols, ol, wires, fx, x5, one, tW, tU, tP, tOne, tO, tX, tN, tMon };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), late = eIO(P(lt, s.tMon - 0.6, s.tMon + 1.2));
      K.cam.set([lerp(-5, -3, p) + late * 5, lerp(9, 10, p) + late * 1.5, lerp(25, 23, p) + late * 5.5], [lerp(-1.8, -1.2, p) + late * 5, Y + 3.6, 0], 40);
      K.fx.dof(0.5, 0.28, 1.6);
      // 参数：日活（亿）、每人每天次数、峰值系数
      const pk = lt < s.tP ? 2 : lt < s.tO - 0.8 ? lerp(2, 5, eBack(P(lt, s.tP, s.tP + 0.8))) : lerp(5, 2, eIO(P(lt, s.tO - 0.8, s.tO - 0.2)));
      const ops = lt < s.tO ? 2 : lerp(2, 10, eBack(P(lt, s.tO, s.tO + 1.0)));
      const vals = [1.5, ops, pk];
      const avg = 1.5e8 * ops / 86400, peakQ = avg * pk, stor = 1.5e8 * ops * 0.1 / 1e6; // TB/天
      s.knobs.forEach((k, i) => { k.g.position.set(s.SX[i], Y + 0.3 + (vals[i] / s.max[i]) * 4.4, 0); k.show(eBack(P(lt, 0.4 + i * 0.15, 0.8 + i * 0.15))); });
      const units = lt > s.tU;
      const kt = [units ? 'DAU 150M people' : 'DAU 150M', units ? `${Math.round(ops)} posts/person/day` : `${Math.round(ops)} posts each`, `Peak × ${pk.toFixed(0)}`];
      s.kl.forEach((l, i) => { l.set(kt[i]).show(eOut(P(lt, s.tW - 0.2 + i * 0.2, s.tW + 0.3 + i * 0.2))); l.g.position.set(s.SX[i], Y + 6.6 + (i % 2) * 0.9, 0); });
      const OV = [avg / 3472, peakQ / 3472, stor / 30], u = 0.7;
      const ot = [units ? `Average ${fmt(Math.round(avg / 500) * 500)}/s` : `Average ${fmt(Math.round(avg / 500) * 500)}`, units ? `Peak ${fmt(Math.round(avg / 500) * 500 * Math.round(pk))}/s` : `Peak ${fmt(Math.round(avg / 500) * 500 * Math.round(pk))}`, units ? `Storage ${Math.round(stor)} TB/day` : `Storage ${Math.round(stor)}`];
      s.cols.forEach((c, i) => { const h = Math.max(0.05, OV[i] * u * eOut(P(lt, 0.6 + i * 0.15, 1.2 + i * 0.15))); c.scale.y = h; c.position.y = Y + h / 2; });
      s.ol.forEach((l, i) => { const h = OV[i] * u; l.set(ot[i]).show(eOut(P(lt, 1.0 + i * 0.15, 1.4 + i * 0.15))); l.g.position.set(s.OX[i], Y + h + 0.8 + (i % 2) * 0.85, 0); });
      const pkFlash = pulse(lt, s.tP, s.tP + 1.6, 0.2), opFlash = pulse(lt, s.tO, s.tO + 1.6, 0.2);
      s.wires.forEach((w, i) => w.flow(lt).draw(eOut(P(lt, 0.8, 1.6))).color(i === 2 ? PAL.amber : PAL.cyan, 1.2 + 2.2 * (i === 2 ? pkFlash : i === 1 ? opFlash : 0)));
      // 只有峰值那根柱子变化：其余两根变暗
      s.cols.forEach((c, i) => { c.material.emissiveIntensity = 0.35 * (pkFlash > 0.05 && i !== 1 ? 0.3 : 1) + (i === 1 ? pkFlash * 0.4 : opFlash * 0.4); });
      s.fx.forEach((f, i) => f.at(s.OX[i], Y + OV[i] * u, 0).play(i === 1 ? P(lt, s.tP + 0.3, s.tP + 1.2) : P(lt, s.tO + 0.4, s.tO + 1.3)));
      s.one.show(pulse(lt, s.tOne - 0.2, s.tO - 0.6, 0.25));
      s.x5.g.position.set(4.5, Y + 9.6, 0); s.x5.show(pulse(lt, s.tX, d - 0.4, 0.3));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tMon - 0.2, s.tMon + 0.4)) * out(lt, d);
      if (a <= 0) return;
      const steps = [['① Definitions and units', K.say('check definitions and units')], ['② Assumptions', K.say('then assumptions')], ['③ The code, last', K.say('the code last')]];
      H.card(1330, 330, 530, { tag: 'WHEN NUMBERS DISAGREE', title: 'What to check first', lines: steps.map(([t, t0]) => [t, lt > t0 - 0.2 ? H.COL.lime : H.COL.dim]), color: H.COL.cyan, a, size: 26 });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const c = city(K.root, { seed: 2 });
      const pp = place(K.root, paper(['Assume: DAU 150M, 2 posts/day', 'Units: posts/s · TB/day', 'Peak: × 2 → 7,000/s', 'Machines: 20 → 26']), 0, 0, 0); // 结算画面不显示
      const bits = crowd(K.root, 16);
      K.meta.stars[0].at = K.say('calculate before you decide', -0.3); K.meta.stars[1].at = K.say('write down assumptions', -0.3); K.meta.stars[2].at = K.say('plan capacity for the peak', -0.3);
      return { c, pp, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(30, 40, p), lerp(16, 26, p), lerp(36, 46, p)], [0, lerp(4, 6, p), 2], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      for (const tw of s.c.towers) tw.blink(lt);
      s.pp.alpha(0);
      s.bits.forEach((b, i) => { const a = (i / 16) * 6.28 + lt * 0.4; b.at(Math.cos(a) * 6.5, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.6, Math.sin(a) * 6.5 + 4).face(a + Math.PI).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(1); });
    },
  },
};

// ───────── 音效节拍 ─────────
scenes.why.cues = (K, s) => [[s.tA, 'select', 0.5], [s.tB, 'tick', 0.6], [s.tC, 'pop', 0.5], [s.tPk, 'rise', 0.6], [s.tU, 'chime', 0.5]];
scenes.power.cues = (K, s) => s.T.map((t, i) => [t + (i ? s.D[i] * 0.4 : 0.6), i ? 'impact' : 'rise', i ? 0.35 : 0.6]).concat([[s.tGi, 'select', 0.5]]);
scenes.latency.cues = (K, s) => [...s.lanes.map((l) => [l.t0, 'whoosh', 0.45]), ...s.lanes.map((l) => [l.t0 + l.dur, 'tick', 0.6]), [s.tFast, 'chime', 0.5], [s.tSeek, 'deny', 0.5], [s.tZip + 0.2, 'clink', 0.6]];
scenes.nines.cues = (K, s) => s.T.map((t, i) => [t, i ? 'drop' : 'pop', 0.55]).concat(s.T.slice(1).map((t) => [t + 0.3, 'tick', 0.4]));
scenes.series.cues = (K, s) => [...s.down.map(([t0]) => [t0, 'deny', 0.7]), ...s.reqs.filter((r) => r.fail >= 0).map((r) => [r.tf, 'drop', 0.45]), [s.tM + 0.4, 'clink', 0.6], [s.tDef, 'shield', 0.7]];
scenes.qps.cues = (K, s) => [[s.tDAU, 'select', 0.5], [s.tTw + 0.3, 'packet', 0.5], [s.tTw + 1.4, 'coin', 0.5], [s.tRd + 0.2, 'impact', 0.5], [s.tDiv, 'rise', 0.5], [s.tPk, 'ff', 0.6]];
scenes.storage.cues = (K, s) => [[s.tMed, 'pop', 0.5], [s.tDay, 'clink', 0.6], [s.t5 + 0.9, 'rain', 0.5], [s.t55, 'impact', 0.5], [s.tRaw + 0.6, 'rise', 0.5]];
scenes.peak.cues = (K, s) => [[s.tEve, 'boss', 0.4], [s.tQ, 'deny', 0.6], [s.t20, 'rise', 0.6], [s.t26, 'chime', 0.5]];
scenes.decide.cues = (K, s) => [[s.T.one, 'deny', 0.6], [s.T.h, 'impact', 0.6], [s.T.h + 0.4, 'rise', 0.5], [s.T.no, 'deny', 0.7], [s.T.obj + 0.2, 'drop', 0.5], [s.T.cdn, 'chime', 0.6], [s.T.meta, 'select', 0.5], [s.T.r, 'whoosh', 0.5]];
scenes.knob.cues = (K, s) => [[s.tP, 'select', 0.6], [s.tO, 'select', 0.6], [s.tN, 'chime', 0.5], [K.say('check definitions and units'), 'tick', 0.5], [K.say('then assumptions'), 'tick', 0.5], [K.say('the code last'), 'tick', 0.5]];
