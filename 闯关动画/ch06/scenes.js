// 第 6 关 · 键值存储「守护环形宝库」
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 6, title: '键值存储', en: 'Key-Value Store', quest: '守护环形宝库',
  objectives: ['分区上环，复制三份', '副本读写不出错', '机器坏了能补齐'],
  stars: [{ word: '环', sub: '分区扩容量，复制抗故障' }, { word: '法定人数', sub: '在一致和延迟间取舍' }, { word: '向量时钟', sub: '识别冲突，不裁决对错' }],
  events: [
    { type: 'objective', idx: 0, at: ['ring', 'vEnd', 0.2] },
    { type: 'warn', text: '网络分区', at: ['cap', '网络断了', 0.3] },
    { type: 'achieve', text: '装备：法定人数', at: ['quorum', '这就是 W 加 R', 0] },
    { type: 'boss', text: '首领：读回退', at: ['regress', 0.5] },
    { type: 'defeat', text: '读回退', at: ['regress', '也拿到一', 0.2] },
    { type: 'boss', text: '首领：兄弟版本', at: ['vclock', '首领现身', 0] },
    { type: 'achieve', text: '装备：向量时钟', at: ['merge', '不替你选姓名', 0] },
    { type: 'defeat', text: '兄弟版本', at: ['merge', '冲突解决', 0] },
    { type: 'objective', idx: 1, at: ['merge', 'vEnd', 0.3] },
    { type: 'achieve', text: '装备：提示移交', at: ['heal', '提示移交', 0.4] },
    { type: 'achieve', text: '装备：默克尔树', at: ['merkle', '只同步它', 0] },
    { type: 'objective', idx: 2, at: ['merkle', 'vEnd', 0.3] },
    { type: 'achieve', text: '装备：布隆过滤器', at: ['lsm', '一定不存在', 0] },
  ],
};

const Y = 1.2; // 岛面高度
const D2R = Math.PI / 180;
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red };
const BLUE = 0x60a5fa, VIOLET = 0xb08cff;
const out = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));
const inn = (lt, t, f = 0.5) => eOut(P(lt, t, t + f));

// ───────── 本章专用小道具 ─────────
/** 数据包：小立方体 + 光晕，可改色 */
function packet(color, s = 0.5) {
  const m = glowMat(color, 2.4); const g = new THREE.Group(); g.add(new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, 0.1), m)); const h = halo(color, 2, 0.8); g.add(h);
  const o = { g, tint(c) { setGlow(m, c, 2.4); h.material.color.set(c).multiplyScalar(0.8); return o; } };
  return o;
}
/** 抛物线飞行：k∈(0,1) 时可见 */
function fly(o, a, b, k, h = 2) {
  o.g.visible = k > 0 && k < 1; if (!o.g.visible) return o;
  const e = eIO(k); o.g.position.set(lerp(a[0], b[0], e), lerp(a[1], b[1], e) + hop(k) * h, lerp(a[2], b[2], e)); o.g.rotation.set(k * 4, k * 6, 0);
  return o;
}
/** 发光宝石（哈希 / 树节点）：color 可变 */
function gem(color, s = 0.55) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.15, clearcoat: 1, flatShading: true });
  const g = new THREE.Group(); const c = mesh(new THREE.OctahedronGeometry(s, 0), m); g.add(c);
  return { g, c, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); return this; }, color(col, ei = 0.9) { m.color.set(col); m.emissive.set(col); m.emissiveIntensity = ei; return this; } };
}
/** 数据块（日志条目 / 内存表条目） */
function block(color, s = 0.7) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.3, clearcoat: 1 });
  const g = new THREE.Group(); g.add(mesh(new RoundedBoxGeometry(s, s * 0.7, s, 2, 0.08), m));
  return { g, m, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); return this; }, color(c, ei = 0.35) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; return this; } };
}
/** 平台：带发光边框的厚板 */
function slab(w, d, color, h = 0.5) {
  const g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(w, h, d, 3, 0.15), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 }))).position.y = h / 2;
  const em = glowMat(color, 1.6);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, h + 0.02, sz); g.add(e); }
  g.userData.glow = (k, c = color) => setGlow(em, c, 0.5 + 1.6 * k);
  return g;
}
/** 向量时钟版本：底座 + A/B 两根柱（高度 = 计数）+ 名字牌 + 向量牌 */
function version(root, name) {
  const g = new THREE.Group(); root.add(g);
  g.add(mesh(new RoundedBoxGeometry(3.4, 0.45, 2.2, 3, 0.15), mat(0x26285a, { rough: 0.4, clearcoat: 0.8 }))).position.y = 0.22;
  const rimM = glowMat(PAL.cyan, 1.6); const rim = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.07, 2.22), rimM); rim.position.y = 0.46; g.add(rim);
  const mk = (col, x) => { const m = new THREE.MeshPhysicalMaterial({ color: col, emissive: col, emissiveIntensity: 0.55, roughness: 0.25, clearcoat: 1 }); const b = mesh(new RoundedBoxGeometry(0.9, 1, 0.9, 2, 0.1), m); b.position.x = x; g.add(b); return b; };
  const bA = mk(PAL.indigo, -0.75), bB = mk(PAL.pink, 0.75);
  const nm = label(name, { size: 0.85, color: '#ffffff', border: PAL.cyan }); g.add(nm.g);
  const la = label('A1', { size: 0.7, color: '#dcdcff', bg: null, font: MONO }), lb = label('B1', { size: 0.7, color: '#ffd6f1', bg: null, font: MONO }); g.add(la.g, lb.g);
  const H = 0.75;
  const o = {
    g, nm,
    set(a, b, n, col = '#ffffff') {
      bA.scale.y = Math.max(0.01, a * H); bA.position.y = 0.47 + (a * H) / 2; bB.scale.y = Math.max(0.01, b * H); bB.position.y = 0.47 + (b * H) / 2;
      la.g.position.set(-0.75, 0.47 + a * H + 0.45, 0.6); lb.g.position.set(0.75, 0.47 + b * H + 0.45, 0.6);
      la.set(`A${Math.round(a)}`); lb.set(`B${Math.round(b)}`);
      nm.g.position.set(0, 0.47 + Math.max(a, b) * H + 1.35, 0); if (n) nm.set(n, col); return o;
    },
    show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); nm.show(k > 0.5 ? 1 : 0); la.show(k > 0.5 ? 1 : 0); lb.show(k > 0.5 ? 1 : 0); return o; },
    rim(c, k = 1.6) { setGlow(rimM, c, k); return o; },
    glowBar(i, k) { (i ? bB : bA).material.emissiveIntensity = 0.55 + k; return o; },
  };
  o.set(1, 1); return o;
}

// ───────── 哈希环：角度 θ 顺时针（从上方看），0° 在最远处 ─────────
const rp = (deg, r) => [Math.sin(deg * D2R) * r, -Math.cos(deg * D2R) * r];
/** nodes: [{deg, name, col, virt?:物理机下标}] */
function hashRing(K, { r = 10, nodes, isl = 16.5, seed = 6, h = 3.0, rot = 0 }) {
  place(K.root, island({ r: isl, seed, tiles: true }), 0, 0, 0);
  const pts = Array.from({ length: 96 }, (_, i) => { const [x, z] = rp((i / 96) * 360, r); return [x, Y + 0.08, z]; });
  const rg = beam(pts, { closed: true, color: PAL.indigo, r: 0.13, k: 1.7, dash: 48 }); K.root.add(rg.g);
  const N = nodes.map((n) => {
    const [px, pz] = rp(n.deg + rot, r);
    const padM = glowMat(n.col, 1.6);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.14, 32), padM); pad.position.set(px, Y + 0.07, pz); K.root.add(pad);
    const o = { ...n, px, pz, pad, padM };
    if (n.virt == null) {
      const [sx, sz] = rp(n.deg + rot, r + 2.9);
      o.s = place(K.root, silo({ r: 1.15, h, color: n.col }), sx, Y, sz); o.s.fill(0.15); o.sx = sx; o.sz = sz;
      o.l = place(K.root, label(n.name, { size: 0.62, color: '#ffffff', border: n.col, font: MONO }), sx, Y + h + 1.2, sz);
    }
    return o;
  });
  for (const o of N) if (o.virt != null) { const P0 = N[o.virt]; o.link = beam([[o.px, Y + 0.2, o.pz], [(o.px + P0.sx) / 2, Y + 6.5, (o.pz + P0.sz) / 2], [P0.sx, Y + h, P0.sz]], { color: P0.col, r: 0.05, k: 1.4, dash: 20 }); K.root.add(o.link.g); o.l = place(K.root, label(o.name, { size: 0.55, color: '#e0e1ff', bg: 'rgba(14,16,44,0.7)', border: P0.col }), ...(([a, b]) => [a, Y + 0.6, b])(rp(o.deg + rot, r - 2.6))); }
  return { rg, N, r, at: (deg, rr = r) => rp(deg + rot, rr) };
}
/** 精灵沿环顺时针走：从 d0 走到 d1（度），速度 v 度/秒 */
const walkDeg = (lt, t0, d0, d1, v) => d0 + Math.min(d1 - d0, Math.max(0, lt - t0) * v);
function onRing(b, H, deg, y = 0, s = 1) { const [x, z] = H.at(deg), [x2, z2] = H.at(deg + 6); b.at(x, Y + y, z).look(x2, z2).show(s); return b; }

// 环的配置：S2 在 210° 有一个虚拟节点
const RING6 = [
  { deg: 30, name: 'S1', col: PAL.cyan }, { deg: 90, name: 'S2', col: PAL.indigo }, { deg: 150, name: 'S3', col: PAL.pink },
  { deg: 210, name: 'S2 的虚拟节点', col: PAL.indigo, virt: 1 }, { deg: 270, name: 'S4', col: PAL.amber }, { deg: 330, name: 'S5', col: BLUE },
];

// ───────── 副本舞台：协调节点 + A/B/C 三个副本 ─────────
const REP = [[-6.5, -3.2], [0, -5.6], [6.5, -3.2]];
const COORD = [0, 5.8];
function replicaStage(K, seed) {
  place(K.root, island({ r: 14, seed, tiles: true }), 0, 0, 0);
  const cols = [PAL.cyan, PAL.indigo, PAL.pink];
  const R = REP.map(([x, z], i) => {
    const s = place(K.root, silo({ r: 1.3, h: 3.0, color: cols[i] }), x, Y, z); s.fill(0.35);
    const nl = place(K.root, label('副本 ' + 'ABC'[i], { size: 0.62, color: '#ffffff', bg: null }), x, Y + 0.3, z + 2.3);
    const vl = place(K.root, label('x = 0', { size: 0.8, color: '#e0e1ff', border: cols[i], font: MONO }), x, Y + 4.6, z);
    const fl = floorGlow(PAL.lime, 6, 0.9); place(K.root, fl, x, Y, z);
    const wr = place(K.root, ring(2.3, { color: PAL.lime, w: 0.14, k: 2.2 }), x, Y + 0.02, z);
    const rr = place(K.root, ring(2.75, { color: PAL.cyan, w: 0.14, k: 2.2 }), x, Y + 0.02, z);
    return { s, nl, vl, fl, wr, rr, x, z, col: cols[i] };
  });
  const gw = place(K.root, gate({ w: 3.8, h: 2.4, color: PAL.indigo, bars: 3 }), COORD[0], Y, COORD[1]);
  const gl = place(K.root, label('协调节点', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), COORD[0], Y + 0.2, COORD[1] + 1.9);
  return { R, gw, gl };
}
const cPos = (y = 2.2) => [COORD[0], Y + y, COORD[1] - 0.4];
const rPos = (i, y = 2.2) => [REP[i][0], Y + y, REP[i][1] + 1.2];

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const H = hashRing(K, { nodes: RING6 });
      const bits = Array.from({ length: 10 }, (_, i) => place(K.root, bit({ color: C.req, scale: 0.9 })));
      return { H, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-40, -30, p), lerp(36, 24, p), lerp(46, 36, p)], [lerp(-6, -5, p), 1, lerp(2, 1, p)], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      s.H.rg.flow(lt * 0.6).draw(1);
      s.H.N.forEach((n, i) => { if (n.s) n.s.fill(0.3 + 0.15 * Math.sin(lt * 1.3 + i)); n.l.show(0); if (n.link) n.link.alpha(0); });
      s.bits.forEach((b, i) => onRing(b, s.H, (i * 36 + lt * 14) % 360, hop((lt * 1.8 + rnd(i)) % 1) * 0.25).tint(C.req));
    },
  },

  // ───────── 单机装满 → 拆到多台 ─────────
  intro: {
    mood: 'action', stage: '宝库告急',
    build(K) {
      place(K.root, island({ r: 8, seed: 3, tiles: true }), 0, 0, 0);
      const tw = place(K.root, tower({ h: 5.5, w: 3, d: 3, color: 0x3b3f82, seed: 61 }), -3.4, Y, -2.2);
      const sl = place(K.root, silo({ r: 1.7, h: 3.6, color: PAL.cyan }), 2, Y, -1.2);
      const sll = place(K.root, label('内存哈希表', { size: 0.7, color: '#cff6ff', border: PAL.cyan }), 2, Y + 5.3, -1.2);
      const full = place(K.root, label('✕ 内存装满', { size: 0.8, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 2, Y + 6.6, -1.2);
      const fx = place(K.root, burst({ color: PAL.red, n: 26, spread: 2.4, up: 2.5 }), 2, Y + 3.6, -1.2);
      const tFill = K.say('就能存下', -1.2), tFull = K.say('总会装满'), tSplit = K.say('只能拆到');
      // 键值对一个个跳进储罐；装满后被弹回
      const arr = Array.from({ length: 16 }, (_, i) => ({ t: tFill + i * ((tFull - tFill) / 12), x: (rnd(i) - 0.5) * 3 }));
      const bits = arr.map(() => place(K.root, bit({ color: C.req, scale: 0.85 })));
      const sats = Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2 + 0.5, x = Math.cos(a) * 24, z = Math.sin(a) * 18 - 4;
        const g = new THREE.Group(); K.root.add(g); g.position.set(x, -1.5, z);
        place(g, island({ r: 4.5, seed: 20 + i, deco: false }), 0, 0, 0);
        const ss = place(g, silo({ r: 1.1, h: 2.6, color: [PAL.cyan, PAL.indigo, PAL.pink, PAL.amber, BLUE, VIOLET][i] }), 0, Y, 0); ss.fill(0.3);
        return { g, x, z };
      });
      return { tw, sl, sll, full, fx, arr, bits, sats, tFill, tFull, tSplit };
    },
    update(s, lt, d, K) {
      const pull = eIO(P(lt, s.tSplit - 0.3, s.tSplit + 2.6));
      K.cam.set([lerp(6, 14, pull), lerp(8, 34, pull), lerp(19, 52, pull)], [lerp(2.2, 4, pull), lerp(3, 0, pull), lerp(-1, -4, pull)], lerp(40, 36, pull));
      K.fx.dof(0.5, lerp(0.22, 0.3, pull), 2.4);
      const fillK = clamp(0.1 + 0.9 * P(lt, s.tFill, s.tFull));
      const isFull = lt > s.tFull - 0.1;
      s.sl.fill(fillK).color(isFull ? PAL.red : PAL.cyan);
      s.tw.blink(lt); s.tw.hot(isFull ? 0.6 : 0);
      s.sll.show(1 - pull); s.full.show(pulse(lt, s.tFull, s.tSplit + 1.2, 0.3));
      s.fx.play(P(lt, s.tFull, s.tFull + 1));
      s.arr.forEach((r, i) => {
        const b = s.bits[i], k = lt - r.t + 1.0; if (k < 0) { b.show(0); return; }
        const ok = r.t < s.tFull;
        if (k < 1.0) { b.at(r.x * 0.6 + 2, Y + hop((k * 2.4) % 1) * 0.3, lerp(8, 1.6, k)).face(Math.PI).tint(C.req).squash(1).show(eBack(P(k, 0, 0.3))); return; }
        const k2 = k - 1.0;
        if (ok) { const u = eIO(P(k2, 0, 0.5)); b.at(lerp(r.x * 0.6 + 2, 2, u), Y + hop(u) * 4.4 + u * 0.4, lerp(1.6, -1.2, u)).face(Math.PI).tint(C.req).show(1 - P(k2, 0.35, 0.5)); }
        else { b.at(r.x * 0.6 + 2, Y + hop(P(k2, 0, 0.6)) * 1.4, 1.6 + eOut(P(k2, 0, 1.2)) * 3.5).face(0).tint(C.bad, 0.45).squash(k2 < 0.1 ? 0.7 : 1).show(1 - P(k2, 1.0, 1.4)); }
      });
      s.sats.forEach((o, i) => { const k = eBack(P(lt, s.tSplit + 0.4 + i * 0.18, s.tSplit + 1.3 + i * 0.18)); o.g.visible = k > 0.01; o.g.scale.setScalar(Math.max(0.01, k)); o.g.position.y = lerp(-12, -1.5 + Math.sin(lt * 0.8 + i) * 0.3, k); });
    },
    hud(s, lt, d, H, K) {
      const a0 = inn(lt, K.say('一张内存哈希表', -0.2)) * (1 - inn(lt, s.tSplit - 0.4, 0.4));
      H.card(1330, 330, 530, { tag: 'SINGLE SERVER · 单机', title: 'put(key, value) · get(key)', lines: [['内存哈希表，键值对小于 10 KB', H.COL.mute]], color: H.COL.cyan, a: a0, size: 23 });
      const Q = [['key 放哪台？', '放哪台'], ['存几份？', '存几份'], ['成功要等几份？', '成功要等几份'], ['坏了怎么补？', '坏了怎么补']];
      const a = inn(lt, K.say('四个问题', -0.3)) * out(lt, d);
      if (a <= 0) return;
      H.panel(1330, 330, 530, 300, { accent: H.COL.amber, a });
      H.txt('四个问题', 1356, 372, { size: 20, weight: 800, f: H.DISP, color: H.COL.amber, ls: 4, a });
      Q.forEach(([q, ph], i) => { const b = inn(lt, K.say(ph, -0.2), 0.4) * a; H.txt(`${i + 1}`, 1360, 430 + i * 54, { size: 30, weight: 800, f: H.MONO, color: H.COL.amber, a: b }); H.txt(q, 1404, 430 + i * 54, { size: 28, weight: 700, a: b }); });
    },
  },

  // ───────── 任务一：分区与复制 ─────────
  ring: {
    portrait: { view: { w: 1600, cx: 752, cy: 640 } },
    mood: 'calm', stage: '任务一 · 分区与复制',
    build(K) {
      const H = hashRing(K, { nodes: RING6, seed: 8 });
      const tMap = K.say('映射到环上', -0.4), tHome = K.say('就是它的家'), tPart = K.say('不同的 key', -0.3), tRep = K.say('再从家开始'), tPhy = K.say('副本要落在');
      const key = place(K.root, bit({ color: C.req, scale: 1.6 }));
      const kl = place(K.root, label('key', { size: 0.6, color: '#cff6ff', font: MONO }), 0, 0, 0);
      const hashB = beam([[0, Y + 14, 0], [0, Y + 0.2, 0]], { color: PAL.cyan, r: 0.06, k: 2.2, dash: 8 }); K.root.add(hashB.g);
      // 分区：k1/k2/k3 落在不同位置
      const parts = [[350, 0], [120, 2], [300, 5]].map(([deg, home], i) => ({ deg, home, t: tPart + 0.3 + i * 0.55, b: place(K.root, bit({ color: C.req, scale: 1.3 })) }));
      // 复制：家 S2(90°) → S3(150°) → 跳过 S2 的虚拟节点(210°) → S4(270°)
      const copies = [0, 1].map(() => place(K.root, bit({ color: C.ok, scale: 1.4 })));
      const homeL = place(K.root, label('家', { size: 0.7, color: '#1a1206', bg: 'rgba(255,192,77,0.95)', border: PAL.amber }), 0, 0, 0);
      const repL = [1, 2, 4].map((ni, k) => place(K.root, label(`副本 ${k + 1}`, { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 0, 0, 0));
      const skip = place(K.root, label('✕ 同一台物理机，跳过', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 0, 0, 0);
      return { H, key, kl, hashB, parts, copies, homeL, repL, skip, tMap, tHome, tPart, tRep, tPhy };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(8.4, 8.0, p), 0, lerp(-1.5, -2.5, p)], lerp(-12, 8, p), lerp(58, 54, p), 60, 34);
      K.fx.dof(0.5, 0.3, 1.8);
      const H = s.H;
      H.rg.flow(lt * 0.6).draw(eOut(P(lt, 0.2, 1.6)));
      const vS = 30; // 度/秒
      // 主 key：从 60° 落下，顺时针走到 S2(90°)
      const kDeg = walkDeg(lt, s.tMap + 0.6, 60, 90, vS);
      const kf = P(lt, s.tMap, s.tMap + 0.6);
      const [hx, hz] = H.at(60); s.hashB.g.position.set(hx, 0, hz); s.hashB.flow(lt * 2).draw(pulse(lt, s.tMap - 0.5, s.tMap + 1.2, 0.3));
      if (lt < s.tMap) s.key.show(0);
      else if (kf < 1) { s.key.at(hx, Y + (1 - eIn(kf)) * 9, hz).face(0).tint(C.req).show(1); }
      else { const into = P(lt, s.tRep + 2.0, s.tRep + 2.5); onRing(s.key, H, kDeg, hop((lt * 2.4) % 1) * 0.25 * (kDeg < 90 ? 1 : 0), 1 - into).tint(lt > s.tHome - 0.2 ? C.ok : C.req, 0.4); }
      const kp = s.key.g.position; s.kl.g.position.set(kp.x, kp.y + 2.0, kp.z); s.kl.show(lt > s.tMap && lt < s.tRep ? 1 : 0);
      const home = lt > s.tHome - 0.3;
      const [h2x, h2z] = H.at(90, H.r - 2.2); s.homeL.g.position.set(h2x, Y + 1.0, h2z); s.homeL.show(home && lt < s.tRep + 0.8 ? inn(lt, s.tHome - 0.3, 0.4) : 0);
      // 分区：其他 key 走到各自的家
      const fillAdd = [0, 0, 0, 0, 0, 0];
      s.parts.forEach((r) => {
        const k = lt - r.t; if (k < 0) { r.b.show(0); return; }
        const target = H.N[r.home].deg + (H.N[r.home].deg < r.deg ? 360 : 0);
        const [x0, z0] = H.at(r.deg);
        if (k < 0.5) { r.b.at(x0, Y + (1 - eIn(k / 0.5)) * 8, z0).face(0).tint(C.req).show(1); return; }
        const dg = walkDeg(lt, r.t + 0.5, r.deg, target, 40), arr = r.t + 0.5 + (target - r.deg) / 40;
        if (lt < arr + 0.1) { onRing(r.b, H, dg, hop((k * 2.4) % 1) * 0.25).tint(C.req); return; }
        const k2 = lt - arr - 0.1, n = H.N[r.home], u = eIO(P(k2, 0, 0.5));
        r.b.at(lerp(n.px, n.sx, u), Y + hop(u) * 3.4, lerp(n.pz, n.sz, u)).face(0).tint(C.ok, 0.4).show(1 - P(k2, 0.35, 0.5));
        fillAdd[r.home] += 0.18 * P(k2, 0.3, 0.6);
      });
      // 复制：两份拷贝顺时针走向下一台
      const t1 = s.tRep + 0.2, arrS3 = t1 + 60 / vS, arrV = arrS3 + 60 / vS, bounce = 0.7, arrS4 = arrV + bounce + 60 / vS;
      s.copies.forEach((b, i) => {
        if (lt < t1) { b.show(0); return; }
        let dg;
        if (i === 0) dg = walkDeg(lt, t1, 90, 150, vS);
        else dg = lt < arrV ? walkDeg(lt, t1, 90, 210, vS) : lt < arrV + bounce ? 210 : walkDeg(lt, arrV + bounce, 210, 270, vS);
        const arrive = i === 0 ? arrS3 : arrS4, ni = i === 0 ? 2 : 4;
        if (lt < arrive + 0.1) { const bn = i === 1 && lt > arrV && lt < arrV + bounce; onRing(b, H, dg, bn ? hop(P(lt, arrV, arrV + bounce)) * 1.2 : hop(((lt - t1) * 2.4) % 1) * 0.25, eBack(P(lt, t1, t1 + 0.3))).tint(bn ? C.bad : C.ok, 0.45).squash(1); return; }
        const n = H.N[ni], k2 = lt - arrive - 0.1, u = eIO(P(k2, 0, 0.5));
        b.at(lerp(n.px, n.sx, u), Y + hop(u) * 3.4, lerp(n.pz, n.sz, u)).face(0).tint(C.ok, 0.4).show(1 - P(k2, 0.35, 0.5));
        fillAdd[ni] += 0.18 * P(k2, 0.3, 0.6);
      });
      const repT = [s.tRep + 2.0, arrS3 + 0.5, arrS4 + 0.5];
      [1, 2, 4].forEach((ni, k) => { const n = H.N[ni]; s.repL[k].g.position.set(n.px, Y + 1.8, n.pz); s.repL[k].show(inn(lt, repT[k], 0.4)); if (lt > repT[k]) fillAdd[ni] += k === 0 ? 0.18 : 0; });
      const [vx, vz] = H.at(210); s.skip.g.position.set(vx, Y + 2.2, vz); s.skip.show(lt > arrV - 0.1 ? Math.max(inn(lt, arrV - 0.1, 0.3) * (lt < s.tPhy - 0.5 ? 1 : 1), 0) : 0);
      H.N.forEach((n, i) => {
        if (n.s) n.s.fill(0.15 + fillAdd[i]);
        const lit = (i === 1 && home) || (lt > repT[1] && i === 2) || (lt > repT[2] && i === 4);
        setGlow(n.padM, lit ? PAL.lime : n.col, lit ? 2.4 : 1.4);
        n.l.show(eOut(P(lt, 0.6 + i * 0.1, 1.2 + i * 0.1)));
      });
      const vn = H.N[3]; vn.link.flow(lt).draw(eOut(P(lt, s.tPhy - 0.6, s.tPhy + 0.6))).alpha(pulse(lt, s.tPhy - 0.6, d, 0.3));
    },
    hud(s, lt, d, H, K) {
      const o = out(lt, d);
      H.card(1340, 330, 520, { tag: 'PARTITION · 分区', title: '不同数据放不同机器', lines: [['管容量：一台装不下，就分给多台', H.COL.mute]], color: H.COL.cyan, a: inn(lt, K.say('这是分区', -0.2)) * o, size: 23 });
      H.card(1340, 500, 520, { tag: 'REPLICATION · 复制', title: '同一数据存 N 份（N = 3）', lines: [['管故障：坏一台，还有别的副本', H.COL.mute]], color: H.COL.lime, a: inn(lt, K.say('这是复制', -0.2)) * o, size: 23 });
      H.card(1340, 670, 520, { tag: 'VIRTUAL NODE · 虚拟节点', title: '副本跳过同一物理机', lines: [], color: H.COL.indigo, a: inn(lt, s.tPhy - 0.2) * o, size: 23 });
    },
  },

  // ───────── 网络分区：CAP 二选一 ─────────
  cap: {
    portrait: { view: { w: 1450, cx: 774, cy: 650 } },
    mood: 'boss', stage: '警报 · 网络分区',
    build(K) {
      const pos = [[-7.5, -3], [-7.5, 6.5], [6.5, 2]];
      const N = pos.map(([x, z], i) => {
        place(K.root, island({ r: 5, seed: 40 + i, deco: true }), x, -0.4, z);
        const s = place(K.root, silo({ r: 1.4, h: 3.2, color: [PAL.cyan, PAL.indigo, PAL.pink][i] }), x, Y - 0.4, z - 0.5); s.fill(0.45);
        const nl = place(K.root, label(`n${i + 1}`, { size: 0.75, color: '#ffffff', bg: null, font: MONO }), x, Y - 0.1, z + 2.4);
        const vl = place(K.root, label('v1', { size: 0.8, color: '#e0e1ff', border: [PAL.cyan, PAL.indigo, PAL.pink][i], font: MONO }), x, Y + 4.2, z - 0.5);
        return { s, nl, vl, x, z };
      });
      const br = (a, b, bend) => { const A = N[a], B = N[b]; const g = beam([[A.x, Y + 1.4, A.z], [(A.x + B.x) / 2, Y + 2.4 + bend, (A.z + B.z) / 2], [B.x, Y + 1.4, B.z]], { color: PAL.cyan, r: 0.09, k: 2.2, dash: 16 }); K.root.add(g.g); return g; };
      const b12 = br(0, 1, 0), b13 = br(0, 2, 0.6), b23 = br(1, 2, 0.6);
      const cut = [place(K.root, burst({ color: PAL.red, n: 22, spread: 2, up: 2 }), -0.5, Y + 2.7, -0.5), place(K.root, burst({ color: PAL.red, n: 22, spread: 2, up: 2, seed: 7 }), -0.5, Y + 2.7, 4.2)];
      const cutL = place(K.root, label('✕ 失去联系', { size: 0.75, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 1.5, Y + 0.6, 7.0);
      const w1 = place(K.root, bit({ color: C.req, scale: 1.1 })), w2 = place(K.root, bit({ color: C.req, scale: 1.1 })), rd = place(K.root, bit({ color: C.req, scale: 1.1 }));
      const sh = new THREE.Mesh(new THREE.SphereGeometry(3.6, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(PAL.red, 0.8, { opacity: 0.2, additive: true, side: THREE.DoubleSide })); sh.position.set(-7.5, Y - 0.4, -3.5); K.root.add(sh);
      const cpL = place(K.root, label('✕ 拒绝写入', { size: 0.7, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), -11.5, Y + 2.0, -3.0);
      const oldL = place(K.root, label('读到旧值 v1', { size: 0.65, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), 6.5, Y + 5.6, 2);
      const pk = [place(K.root, packet(PAL.lime)), place(K.root, packet(PAL.lime))];
      const tCut = K.say('网络断了', -0.2), tCP = K.say('选一致性'), tAP = K.say('选可用性'), tOld = K.say('可能读到旧值'), tHeal = K.say('等网络恢复');
      return { N, b12, b13, b23, cut, cutL, w1, w2, rd, sh, cpL, oldL, pk, tCut, tCP, tAP, tOld, tHeal };
    },
    update(s, lt, d, K) {
      const bad = lt > s.tCut + 0.3 && lt < s.tHeal + 0.8;
      K.fx.mood(0xff2244, bad ? 0.45 : 0.15);
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(4, 6, p), lerp(18, 16, p), lerp(32, 30, p)], [lerp(3.6, 4.2, p), 3.0, 0.2], 40);
      K.fx.dof(0.5, 0.3, 1.8);
      K.cam.shake(0.25 * pulse(lt, s.tCut + 0.2, s.tCut + 1.0, 0.15));
      const brk = P(lt, s.tCut, s.tCut + 0.5), heal = eOut(P(lt, s.tHeal, s.tHeal + 1.0));
      s.b12.flow(lt).draw(1);
      for (const b of [s.b13, s.b23]) { b.flow(lt).color(lt > s.tCut && heal < 1 ? PAL.red : PAL.cyan, 2.2); b.alpha(lt < s.tCut ? 1 : heal > 0 ? heal : (1 - brk) * (0.6 + 0.4 * Math.sin(lt * 40))); if (heal <= 0 && brk >= 1) b.alpha(0); }
      s.cut.forEach((c) => c.play(P(lt, s.tCut, s.tCut + 1.0)));
      s.cutL.show(pulse(lt, s.tCut + 0.3, s.tHeal + 0.3, 0.3));
      // CP：写入 n1 被挡
      const kc = lt - s.tCP;
      if (kc < 0 || kc > 3.2) s.w1.show(0);
      else { const z = lerp(5, -0.6, eOut(P(kc, 0, 1.0))); const bz = kc < 1.0 ? z : -0.6 + eOut(P(kc, 1.0, 1.8)) * 3; s.w1.at(-4.7 + (kc > 1 ? eOut(P(kc, 1, 1.8)) * 1.8 : 0), Y - 0.4 + (kc > 1 ? hop(P(kc, 1, 1.6)) * 1.2 : hop((kc * 2.4) % 1) * 0.3), bz).look(-7.5, -3.5).tint(kc > 1 ? C.bad : C.req, 0.45).show(1 - P(kc, 2.6, 3.2)); }
      const shk = pulse(lt, s.tCP + 0.8, s.tAP - 0.1, 0.3); s.sh.visible = shk > 0.02; s.sh.scale.set(shk, shk * 0.9, shk);
      s.cpL.show(pulse(lt, s.tCP + 0.9, s.tAP - 0.1, 0.25));
      // AP：写入 n1 → n2 同步，n3 仍是旧值；恢复后同步
      const ka = lt - s.tAP;
      if (ka < 0 || ka > 2.0) s.w2.show(0); else s.w2.at(lerp(-3.5, -6.9, eIO(P(ka, 0, 1.2))), Y - 0.4 + hop((ka * 2.4) % 1) * 0.3, lerp(1, -2.4, eIO(P(ka, 0, 1.2)))).look(-7.5, -3.5).tint(C.ok, 0.4).show(1 - P(ka, 1.4, 2.0));
      const v2n1 = lt > s.tAP + 1.2, v2n2 = lt > s.tAP + 2.2, v2n3 = lt > s.tHeal + 1.6;
      fly(s.pk[0], [-7.5, Y + 2, -3.5], [-7.5, Y + 2, 6], P(lt, s.tAP + 1.2, s.tAP + 2.2), 1.5);
      fly(s.pk[1], [-7.5, Y + 2, -3.5], [6.5, Y + 2, 1.5], P(lt, s.tHeal + 0.6, s.tHeal + 1.6), 3);
      const vv = [v2n1, v2n2, v2n3];
      s.N.forEach((n, i) => { n.vl.set(vv[i] ? 'v2' : 'v1', vv[i] ? '#e6ffd6' : '#e0e1ff'); n.vl.show(1); n.s.fill(vv[i] ? 0.7 : 0.45); n.s.color(i === 2 && bad ? PAL.red : [PAL.cyan, PAL.indigo, PAL.pink][i]); n.nl.show(1); });
      const kr = lt - s.tOld + 1.0;
      if (kr < 0 || kr > 3.6) s.rd.show(0); else s.rd.at(lerp(10.5, 8.2, eIO(P(kr, 0, 1.0))), Y - 0.4 + hop((kr * 2.4) % 1) * 0.3 * (kr < 1 ? 1 : 0), lerp(6.5, 3.6, eIO(P(kr, 0, 1.0)))).look(6.5, 1.5).tint(kr > 1.1 ? PAL.amber : C.req, 0.45).show(1 - P(kr, 3.0, 3.6));
      s.oldL.show(pulse(lt, s.tOld + 0.2, s.tHeal + 0.6, 0.25));
    },
    hud(s, lt, d, H, K) {
      const o = out(lt, d);
      H.card(1340, 400, 520, { tag: 'CP · 选一致性', title: '挡住可能不一致的写入', lines: [['宁可报错，也不让副本分叉', H.COL.mute]], color: H.COL.red, a: inn(lt, s.tCP + 0.2) * o, size: 23 });
      H.card(1340, 570, 520, { tag: 'AP · 选可用性', title: '照常读写，事后同步', lines: [['可能读到旧值，网络恢复后收敛', H.COL.mute]], color: H.COL.amber, a: inn(lt, s.tAP + 0.2) * o, size: 23 });
    },
  },

  // ───────── 任务二：法定人数 ─────────
  quorum: {
    portrait: { view: { w: 1600, cx: 682, cy: 640 } },
    mood: 'action', stage: '任务二 · 法定人数',
    build(K) {
      const st = replicaStage(K, 11);
      const tN = K.say('N 是副本数'), tW = K.say('写拿到两个确认', -0.4), tR = K.say('读问两个副本', -0.2), tX = K.say('两组至少重合'), tF = K.say('这就是 W 加 R');
      const wr = place(K.root, bit({ color: C.req, scale: 1.15 })), rd = place(K.root, bit({ color: C.req, scale: 1.15 }));
      const wp = [0, 1, 2].map(() => place(K.root, packet(PAL.cyan))), ack = [0, 1].map(() => place(K.root, packet(PAL.lime)));
      const rq = [0, 1].map(() => place(K.root, packet(PAL.cyan))), rr = [0, 1].map(() => place(K.root, packet(PAL.amber)));
      const cnt = place(K.root, label('', { size: 0.7, color: '#e6ffd6', bg: 'rgba(14,16,44,0.88)', border: PAL.lime, font: MONO }), COORD[0] + 3.8, Y + 1.0, COORD[1] + 0.6);
      const ov = place(K.root, label('重合', { size: 0.7, color: '#1a1206', bg: 'rgba(255,192,77,0.95)', border: PAL.amber }), REP[1][0], Y + 6.0, REP[1][1]);
      const ret = place(K.root, label('返回 x = 1', { size: 0.7, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime, font: MONO }), 0, 0, 0);
      return { ...st, tN, tW, tR, tX, tF, wr, rd, wp, ack, rq, rr, cnt, ov, ret };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(1, 4, p), lerp(14, 13, p), lerp(24, 22, p)], [lerp(3.8, 4.3, p), 2.2, -2.4], 40);
      K.fx.dof(0.5, 0.3, 1.8);
      // 写：客户端 → 协调节点 → A/B/C；A、B 先确认，C 较慢
      const tw = s.tW - 1.6;
      const kw = lt - tw; s.wr.show(0);
      if (kw > 0 && kw < 2.0) s.wr.at(-1.2, Y + hop((kw * 2.4) % 1) * 0.3, lerp(13, 7.2, eOut(P(kw, 0, 1.2)))).face(Math.PI).tint(C.req).show(1 - P(kw, 1.5, 2.0));
      const t0 = tw + 1.3, arrive = [t0 + 0.8, t0 + 0.9, t0 + 6.5];
      s.wp.forEach((pk, i) => { const k = i < 2 ? P(lt, t0, arrive[i]) : P(lt, t0, t0 + 0.8) < 1 ? P(lt, t0, t0 + 0.8) * 0.45 : lerp(0.45, 1, P(lt, t0 + 0.8, arrive[2])); fly(pk, cPos(), rPos(i), k, 2.2); });
      s.ack.forEach((pk, i) => fly(pk, rPos(i), cPos(), P(lt, arrive[i] + 0.2, arrive[i] + 1.0), 2.2));
      const acks = (lt > arrive[0] + 1.0 ? 1 : 0) + (lt > arrive[1] + 1.0 ? 1 : 0);
      s.cnt.set(acks >= 2 ? '写确认 2/2 ✓' : `写确认 ${acks}/2`, acks >= 2 ? '#e6ffd6' : '#e0e1ff'); s.cnt.show(pulse(lt, t0, s.tR - 0.3, 0.3));
      s.R.forEach((r, i) => { const has = lt > arrive[i]; r.vl.set(has ? 'x = 1 · v2' : 'x = 0 · v1', has ? '#e6ffd6' : '#e0e1ff'); r.vl.show(inn(lt, s.tN + i * 0.3, 0.4)); r.nl.show(1); r.s.fill(has ? 0.6 : 0.35); });
      // 写集合 {A,B}，读集合 {B,C}
      const wS = pulse(lt, arrive[1] + 0.9, d - 0.3, 0.4), rS = pulse(lt, s.tR + 1.0, d - 0.3, 0.4), xS = pulse(lt, s.tX, d - 0.3, 0.3);
      s.R.forEach((r, i) => { r.wr.show(i < 2 ? wS : 0); r.rr.show(i > 0 ? rS : 0); r.fl.visible = i === 1 && xS > 0.02; r.fl.material.opacity = 1; r.fl.scale.setScalar(Math.max(0.01, xS * (1 + 0.1 * Math.sin(lt * 6)))); });
      s.ov.show(xS);
      // 读：问 B、C，挑出较新的 v2
      const kr = lt - (s.tR - 1.2);
      if (kr > 0 && kr < 2.4) s.rd.at(1.2, Y + hop((kr * 2.4) % 1) * 0.3, lerp(13, 7.2, eOut(P(kr, 0, 1.2)))).face(Math.PI).tint(C.req).show(1 - P(kr, 1.9, 2.4)); else s.rd.show(0);
      const tq = s.tR + 0.1;
      s.rq.forEach((pk, j) => fly(pk, cPos(), rPos(j + 1), P(lt, tq, tq + 0.8), 2.2));
      s.rr.forEach((pk, j) => fly(pk.tint(j === 0 ? PAL.lime : PAL.amber), rPos(j + 1), cPos(), P(lt, tq + 1.0, tq + 1.8), 2.2));
      s.ret.g.position.set(1.2, Y + 3.2, 8.2); s.ret.show(pulse(lt, tq + 1.9, d - 0.3, 0.3));
      s.gw.open(Math.max(pulse(lt, t0 - 0.3, t0 + 0.5, 0.15), pulse(lt, tq - 0.3, tq + 0.5, 0.15)) * 0.8).lamp(acks >= 2 ? PAL.lime : PAL.indigo); s.gl.show(1);
    },
    hud(s, lt, d, H, K) {
      const o = out(lt, d);
      const a0 = inn(lt, s.tN - 0.2) * (1 - inn(lt, s.tF - 0.5, 0.3));
      if (a0 > 0) {
        H.panel(1380, 330, 480, 196, { accent: H.COL.cyan, a: a0 });
        [['N = 3', '副本数', K.say('N 是副本数')], ['W = 2', '写要等的确认', K.say('W 是写入')], ['R = 2', '读要等的回复', K.say('R 是读取')]].forEach(([k, v, t], i) => { const b = inn(lt, t - 0.2, 0.4) * a0; H.txt(k, 1406, 382 + i * 54, { size: 34, weight: 800, f: H.MONO, color: H.COL.cyan, a: b }); H.txt(v, 1560, 380 + i * 54, { size: 25, weight: 600, color: H.COL.mute, a: b }); });
      }
      const a = inn(lt, s.tF - 0.3) * o;
      if (a > 0) {
        H.panel(1380, 330, 480, 160, { accent: H.COL.amber, a });
        H.txt('W + R > N', 1406, 396, { size: 46, weight: 800, f: H.MONO, color: H.COL.amber, a });
        H.txt('2 + 2 > 3 → 读写集合必有交集', 1406, 452, { size: 23, weight: 600, color: H.COL.ink, a });
        const b = inn(lt, K.say('少等几个', -0.2)) * o;
        H.card(1380, 512, 480, { tag: 'TRADE-OFF · 取舍', title: '少等几个，延迟更低', lines: [['R = 1, W = N：读得快', H.COL.ink], ['W = 1, R = N：写得快', H.COL.ink], ['W + R ≤ N：不保证读到最新', H.COL.red]], color: H.COL.amber, a: b, size: 23 });
      }
    },
  },

  // ───────── 首领：读回退 → 读修复 ─────────
  regress: {
    portrait: { view: { w: 1600, cx: 673, cy: 640 }, hud: [1330, 410, 1870, 630] },
    mood: 'boss', stage: '首领 · 读回退',
    build(K) {
      const st = replicaStage(K, 13);
      const tW = K.say('写 x 等于一', -0.3), tR1 = K.say('读一问', -0.3), tR2 = K.say('读二问', -0.3), tBad = K.say('数据却倒退了', -0.3), tFix = K.say('反击：读修复'), tWB = K.say('先把新版本写回'), tR2b = K.say('再读二', -0.4);
      const wp = [0, 1, 2].map(() => place(K.root, packet(PAL.cyan)));
      const q = Array.from({ length: 4 }, () => place(K.root, packet(PAL.cyan))), a = Array.from({ length: 4 }, () => place(K.root, packet(PAL.lime)));
      const fix = place(K.root, packet(PAL.amber, 0.6));
      const r1 = place(K.root, bit({ color: C.req, scale: 1.1 })), r2 = place(K.root, bit({ color: C.req, scale: 1.1 }));
      const l1 = place(K.root, label('', { size: 0.72, font: MONO, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), -3.2, Y + 2.6, 9.4);
      const l2 = place(K.root, label('', { size: 0.72, font: MONO, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 3.2, Y + 2.6, 9.4);
      const wl = place(K.root, label('写确认 1/2 · 未完成', { size: 0.62, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), COORD[0] + 4.6, Y + 1.0, COORD[1] + 0.6);
      const fixL = place(K.root, label('读修复：写回 B', { size: 0.65, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), -3.2, Y + 7.2, -4.4);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }), 3.2, Y + 3.0, 8.6);
      return { ...st, tW, tR1, tR2, tBad, tFix, tWB, tR2b, wp, q, a, fix, r1, r2, l1, l2, wl, fixL, boom };
    },
    update(s, lt, d, K) {
      const fixed = lt > s.tFix;
      K.fx.mood(0xff2244, fixed ? 0.5 * (1 - P(lt, s.tR2b + 1.5, s.tR2b + 3)) : 0.55 + 0.1 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 2, p), lerp(14, 13, p), lerp(25, 23, p)], [lerp(3.6, 4.0, p), 2.2, -2.2], 40);
      K.fx.dof(0.5, 0.3, 1.8);
      K.cam.shake(0.25 * pulse(lt, s.tBad, s.tBad + 1.0, 0.2));
      // 读档闪回
      const rw = pulse(lt, s.tFix - 0.1, s.tFix + 0.7, 0.2); K.fx.flash(0.6, 0.8, 1, rw * 0.35 + 0.22 * pulse(lt, s.tBad, s.tBad + 0.5, 0.12));
      // 写只到达 A
      const tw = s.tW + 0.4;
      s.wp.forEach((pk, i) => { const k = i === 0 ? P(lt, tw, tw + 0.8) : Math.min(0.5, P(lt, tw, tw + 0.8)); fly(pk.tint(i === 0 ? PAL.cyan : PAL.red), cPos(), rPos(i), lt > tw + 0.8 && i > 0 ? (lt < s.tR1 ? 0.5 : 0) : k, 2.2); if (i > 0) pk.g.visible = pk.g.visible && (Math.sin(lt * 18) > -0.3); });
      s.wl.show(pulse(lt, tw + 0.9, s.tR2 + 1.9, 0.3));
      // 每轮读：两条请求 + 两条回复
      const fixB = lt > s.tWB + 0.9; // 读修复后 B 已是 1
      const R1 = fixed ? s.tFix + 0.6 : s.tR1 + 0.2, R2 = fixed ? s.tR2b - 0.6 : s.tR2 + 0.2;
      const reads = [[R1, [0, 1], s.r1, -3.2], [R2, [1, 2], s.r2, 3.2]];
      reads.forEach(([t0, who, b, bx], j) => {
        const k = lt - (t0 - 1.0);
        if (k > 0 && k < 6) b.at(bx, Y + hop((k * 2.4) % 1) * 0.3 * (k < 1 ? 1 : 0), lerp(14, 8.6, eOut(P(k, 0, 1.0)))).face(Math.PI).tint(C.req).show(1); else b.show(0);
        who.forEach((ri, m) => { fly(s.q[j * 2 + m], [bx * 0.3, Y + 2.2, COORD[1] - 0.4], rPos(ri), P(lt, t0, t0 + 0.8), 2.2); const has1 = ri === 0 || (ri === 1 && fixB && (fixed)); fly(s.a[j * 2 + m].tint(has1 ? PAL.lime : PAL.red), rPos(ri), [bx * 0.3, Y + 2.2, COORD[1] - 0.4], P(lt, t0 + 1.0, t0 + 1.8), 2.2); });
      });
      // 读修复：A → B
      fly(s.fix, rPos(0, 3.0), rPos(1, 3.0), P(lt, s.tWB, s.tWB + 0.9), 2.4);
      s.fixL.show(pulse(lt, s.tWB - 0.2, s.tR2b + 0.5, 0.3));
      const v = [lt > tw + 0.8 ? 1 : 0, fixed && fixB ? 1 : 0, 0];
      s.R.forEach((r, i) => { r.vl.set(`x = ${v[i]}`, v[i] ? '#e6ffd6' : '#e0e1ff'); r.vl.show(1); r.nl.show(1); r.s.fill(v[i] ? 0.6 : 0.35); r.wr.show(0); r.rr.show(0); r.fl.visible = false; });
      // 读一 / 读二结果
      const res1 = lt > R1 + 1.8, res2 = lt > R2 + 1.8;
      s.l1.set('读一 → 1', '#e6ffd6'); s.l1.show(res1 ? inn(lt, R1 + 1.8, 0.3) * (fixed && lt < R1 ? 0 : 1) : 0);
      const good2 = fixed; s.l2.set(good2 ? '读二 → 1 ✓' : '读二 → 0 ✕', good2 ? '#e6ffd6' : '#ffd1d6'); s.l2.L.border = good2 ? '#9dff6a' : '#ff4d5e'; s.l2.L.bg = good2 ? 'rgba(20,60,20,0.88)' : 'rgba(80,10,24,0.88)';
      s.l2.show(res2 ? inn(lt, R2 + 1.8, 0.3) : 0);
      if (lt > s.tFix - 0.1 && lt < R1 + 1.8) s.l1.show(0);
      s.boom.play(fixed ? 0 : P(lt, R2 + 1.8, R2 + 2.8));
      s.gw.open(0).lamp(fixed ? PAL.amber : PAL.red); s.gl.show(1);
    },
    hud(s, lt, d, H, K) {
      const w = pulse(lt, s.tBad - 0.3, s.tFix - 0.2, 0.25);
      if (w > 0) H.card(1340, 420, 520, { tag: 'REGRESSION · 读回退', title: '先读到 1，又读到 0', lines: [['两次读都满足 R = 2', H.COL.mute], ['A 有新值，可写入还没凑够确认', H.COL.mute]], color: H.COL.red, a: w, size: 23 });
      const a = pulse(lt, s.tFix - 0.1, s.tFix + 1.1, 0.2);
      if (a > 0) { H.x.save(); H.x.globalAlpha = a; for (let i = 0; i < 18; i++) { H.x.fillStyle = `rgba(160,220,255,${0.05 + rnd(i + Math.floor(lt * 20)) * 0.08})`; H.x.fillRect(0, rnd(i * 3 + Math.floor(lt * 30)) * 1080, 1920, 2 + rnd(i) * 6); } H.x.restore(); H.txt('↺ 读档重来', 960, 560, { size: 64, weight: 800, align: 'center', color: '#bfe8ff', a, glow: 24 }); }
      const b = inn(lt, s.tR2b + 1.4) * out(lt, d);
      H.card(1340, 420, 520, { tag: 'NOT ENOUGH · 光有不等式不够', title: 'W + R > N 只是一部分', lines: [['还要：版本比较、读修复', H.COL.ink], ['还要：失败写处理、成员变化', H.COL.mute]], color: H.COL.lime, a: b, size: 23 });
    },
  },

  // ───────── 向量时钟：版本分叉 ─────────
  vclock: {
    mood: 'boss', stage: '版本分叉 · 向量时钟',
    build(K) {
      place(K.root, island({ r: 15, seed: 17, tiles: true }), 0, 0, 0);
      const tA = place(K.root, tower({ h: 6, w: 3, d: 3, color: 0x3b3f82, seed: 71 }), -9.5, Y, -5), tB = place(K.root, tower({ h: 6, w: 3, d: 3, color: 0x463a7e, seed: 72 }), 9.5, Y, -5);
      const la = place(K.root, label('服务器 A', { size: 0.7, color: '#e0e1ff', border: PAL.indigo }), -9.5, Y + 8.4, -5), lb = place(K.root, label('服务器 B', { size: 0.7, color: '#ffe0f4', border: PAL.pink }), 9.5, Y + 8.4, -5);
      const link = beam([[-9.5, Y + 4.5, -5], [0, Y + 6, -5.5], [9.5, Y + 4.5, -5]], { color: PAL.cyan, r: 0.08, k: 2.2, dash: 16 }); K.root.add(link.g);
      const cutFx = place(K.root, burst({ color: PAL.red, n: 26, spread: 2.5, up: 2 }), 0, Y + 6, -5.5);
      const v0 = version(K.root, '张敏'), vA = version(K.root, '张敏'), vB = version(K.root, '张敏');
      const wA = place(K.root, bit({ color: C.req, scale: 1.0 })), wB = place(K.root, bit({ color: C.req, scale: 1.0 }));
      const plusA = place(K.root, label('+1', { size: 0.8, color: '#1a1206', bg: 'rgba(255,192,77,0.95)', border: PAL.amber, font: MONO }), 0, 0, 0), plusB = place(K.root, label('+1', { size: 0.8, color: '#1a1206', bg: 'rgba(255,192,77,0.95)', border: PAL.amber, font: MONO }), 0, 0, 0);
      const zap = beam([[-2.6, Y + 1.4, 1], [-1, Y + 2.4, 1.4], [0, Y + 1.2, 0.8], [1, Y + 2.4, 1.4], [2.6, Y + 1.4, 1]], { color: PAL.red, r: 0.08, k: 3, dash: 10 }); K.root.add(zap.g);
      const sib = place(K.root, label('互不包含 → 兄弟版本', { size: 0.75, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 0, Y + 0.2, 4.2);
      const t0 = K.say('姓名原来是'), tCut = K.say('网络断开'), tA2 = K.say('A 改成张明', -0.2), tB2 = K.say('B 同时改成李敏', -0.2), tRule = K.say('哪台改'), tBoss = K.say('首领现身');
      return { tA, tB, la, lb, link, cutFx, v0, vA, vB, wA, wB, plusA, plusB, zap, sib, t0, tCut, tA2, tB2, tRule, tBoss };
    },
    update(s, lt, d, K) {
      const boss = lt > s.tBoss - 0.3;
      K.fx.mood(0xff2244, boss ? 0.55 + 0.1 * Math.sin(lt * 2) : lt > s.tCut ? 0.2 : 0);
      const p = eIO(P(lt, 0, d)), push = eIO(P(lt, s.tBoss - 0.6, s.tBoss + 1.2));
      K.cam.set([lerp(0, 0, p), lerp(13, 10, push), lerp(27, 19, push)], [0, lerp(3.6, 2.8, push), lerp(-1, 0, push)], 40);
      K.fx.dof(0.5, 0.3, 1.8);
      s.tA.blink(lt); s.tB.blink(lt);
      const cutK = P(lt, s.tCut, s.tCut + 0.5);
      s.link.flow(lt).color(lt > s.tCut ? PAL.red : PAL.cyan, 2.2).alpha(lt < s.tCut ? 1 : (1 - cutK) * (0.5 + 0.5 * Math.sin(lt * 40)));
      s.cutFx.play(P(lt, s.tCut, s.tCut + 1.0));
      // 原版本在中间，断网后分成两份，分别送往 A、B
      const split = eIO(P(lt, s.tCut + 0.2, s.tCut + 1.4));
      s.v0.g.position.set(0, Y, -1); s.v0.show(lt < s.tCut + 0.2 ? eBack(P(lt, s.t0 - 0.6, s.t0)) : 0); s.v0.set(1, 1, '张敏'); s.v0.rim(PAL.cyan);
      const meet = eIO(P(lt, s.tBoss - 0.4, s.tBoss + 0.8));
      const ax = lerp(lerp(0, -7, split), -3.4, meet), bx = lerp(lerp(0, 7, split), 3.4, meet), vz = lerp(lerp(-1, 0.5, split), 0.6, meet);
      const kA = eOut(P(lt, s.tA2 + 0.8, s.tA2 + 1.4)), kB = eOut(P(lt, s.tB2 + 0.8, s.tB2 + 1.4));
      s.vA.g.position.set(ax, Y, vz); s.vA.set(1 + kA, 1, kA > 0.5 ? '张明' : '张敏', kA > 0.5 ? '#cfd0ff' : '#ffffff'); s.vA.show(lt > s.tCut + 0.2 ? 1 : 0); s.vA.rim(boss ? PAL.red : PAL.indigo).glowBar(0, 1.2 * pulse(lt, s.tA2 + 0.8, s.tA2 + 2.2, 0.3) + 0.8 * pulse(lt, s.tRule, s.tRule + 1.6, 0.3));
      s.vB.g.position.set(bx, Y, vz); s.vB.set(1, 1 + kB, kB > 0.5 ? '李敏' : '张敏', kB > 0.5 ? '#ffd6f1' : '#ffffff'); s.vB.show(lt > s.tCut + 0.2 ? 1 : 0); s.vB.rim(boss ? PAL.red : PAL.pink).glowBar(1, 1.2 * pulse(lt, s.tB2 + 0.8, s.tB2 + 2.2, 0.3) + 0.8 * pulse(lt, s.tRule, s.tRule + 1.6, 0.3));
      // 写入者
      [[s.wA, s.tA2, -7, s.plusA, -7.75, 2], [s.wB, s.tB2, 7, s.plusB, 7.75, 2]].forEach(([b, t, x, pl, px]) => {
        const k = lt - t; if (k < 0 || k > 2.2) b.show(0); else b.at(x + (x < 0 ? -1 : 1) * 0.0, Y + hop((k * 2.4) % 1) * 0.3, lerp(8, 2.6, eOut(P(k, 0, 0.9)))).face(Math.PI).tint(C.req).show(1 - P(k, 1.6, 2.2));
        pl.g.position.set(px, Y + 3.6 + eOut(P(k, 0.8, 1.6)) * 0.6, 1.2); pl.show(pulse(lt, t + 0.8, t + 2.2, 0.2));
      });
      s.zap.flow(lt * 6).draw(eOut(P(lt, s.tBoss + 0.3, s.tBoss + 0.8))).alpha(boss ? 0.6 + 0.4 * Math.sin(lt * 30) : 0);
      s.sib.show(inn(lt, s.tBoss + 0.5, 0.4));
      s.la.show(1 - P(push, 0.2, 0.5)); s.lb.show(1 - P(push, 0.2, 0.5));
    },
    hud(s, lt, d, H, K) {
      const a = inn(lt, s.tRule - 0.2) * (1 - inn(lt, s.tBoss - 0.6, 0.3));
      H.card(1340, 330, 520, { tag: 'VECTOR CLOCK · 向量时钟', title: '哪台改，就给自己那项加一', lines: [['D([A, 计数], [B, 计数])', H.COL.mute]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 反击：比较与合并 ─────────
  merge: {
    portrait: { view: { w: 1550, cx: 748, cy: 640 } },
    mood: 'action', stage: '反击 · 比较与合并',
    build(K) {
      place(K.root, island({ r: 15, seed: 19, tiles: true }), 0, 0, 0);
      const anc = version(K.root, '张敏'), vA = version(K.root, '张明'), vB = version(K.root, '李敏'), vM = version(K.root, '张明');
      const ancL = place(K.root, label('每项都 ≤ → 祖先，可覆盖', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 0, 0, 0);
      const cmpA = place(K.root, label('A：2 > 1', { size: 0.62, color: '#dcdcff', bg: 'rgba(14,16,44,0.88)', border: PAL.indigo, font: MONO }), -3.4, Y + 4.7, 3.0);
      const cmpB = place(K.root, label('B：1 < 2', { size: 0.62, color: '#ffd6f1', bg: 'rgba(14,16,44,0.88)', border: PAL.pink, font: MONO }), 3.4, Y + 4.7, 3.0);
      const conf = place(K.root, label('并发冲突', { size: 0.8, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 0, Y + 6.4, 0.6);
      const user = place(K.root, bit({ color: C.ok, scale: 1.25 }));
      const pick = place(K.root, label('用户：选张明', { size: 0.65, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 0, 0, 0);
      const fx = place(K.root, burst({ color: PAL.lime, n: 34, spread: 3, up: 3 }), 0.4, Y + 2, 3.4);
      const beamA = beam([[-3.4, Y + 1.5, 0.6], [-1.5, Y + 3.5, 2.4], [0.4, Y + 1.5, 3.4]], { color: PAL.indigo, r: 0.07, k: 2, dash: 12 }), beamB = beam([[3.4, Y + 1.5, 0.6], [2.0, Y + 3.5, 2.4], [0.4, Y + 1.5, 3.4]], { color: PAL.pink, r: 0.07, k: 2, dash: 12 }); K.root.add(beamA.g, beamB.g);
      const tAnc = K.say('一个版本每一项'), tCov = K.say('可以被覆盖'), tSib = K.say('这两个互有大小'), tNo = K.say('向量时钟只发现冲突'), tUser = K.say('交给用户'), tMax = K.say('先取每项最大值'), tInc = K.say('再由 A 加一'), tWin = K.say('冲突解决');
      return { anc, vA, vB, vM, ancL, cmpA, cmpB, conf, user, pick, fx, beamA, beamB, tAnc, tCov, tSib, tNo, tUser, tMax, tInc, tWin };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.4 * (1 - P(lt, s.tWin - 0.5, s.tWin + 1)));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 1, p), lerp(10, 11, p), lerp(17, 18.5, p)], [lerp(1.0, 1.8, p), 2.6, -1.4], 41);
      K.fx.dof(0.5, 0.3, 1.8);
      // 祖先演示：张敏(1,1) 被 张明(2,1) 覆盖
      const ancK = 1 - P(lt, s.tCov + 0.4, s.tCov + 1.2);
      s.anc.g.position.set(-8.2, Y, 0.6); s.anc.set(1, 1, '张敏').rim(PAL.lime); s.anc.show(lt > s.tAnc - 0.5 ? eBack(P(lt, s.tAnc - 0.5, s.tAnc)) * ancK : 0);
      s.ancL.g.position.set(-5.8, Y + 0.2, 3.4); s.ancL.show(pulse(lt, s.tAnc + 0.5, s.tSib - 0.2, 0.3));
      const pickK = P(lt, s.tUser + 0.8, s.tUser + 1.6);
      s.vA.g.position.set(-3.4, Y, 0.6); s.vA.set(2, 1, '张明', '#cfd0ff').show(1 - 0.4 * P(lt, s.tMax, s.tMax + 0.6)).rim(pickK > 0 ? PAL.lime : lt > s.tSib ? PAL.red : PAL.indigo);
      s.vA.glowBar(0, 1.2 * pulse(lt, s.tSib, s.tNo, 0.3)).glowBar(1, 0);
      s.vB.g.position.set(3.4, Y, 0.6); s.vB.set(1, 2, '李敏', '#ffd6f1').show(1 - 0.6 * pickK).rim(lt > s.tSib && pickK === 0 ? PAL.red : PAL.pink);
      s.vB.glowBar(1, 1.2 * pulse(lt, s.tSib, s.tNo, 0.3)).glowBar(0, 0);
      s.cmpA.show(pulse(lt, s.tSib, s.tUser, 0.3)); s.cmpB.show(pulse(lt, s.tSib + 0.3, s.tUser, 0.3));
      s.conf.show(pulse(lt, s.tSib + 0.8, s.tUser + 0.3, 0.3));
      // 用户上场，选张明
      const ku = lt - s.tUser;
      if (ku < 0) s.user.show(0); else s.user.at(lerp(-3.4, -3.4, 0), Y + hop((ku * 2.4) % 1) * 0.3 * (ku < 1 ? 1 : 0), lerp(9, 3.4, eOut(P(ku, 0, 1.0)))).face(Math.PI).tint(C.ok, 0.4).show(1 - P(lt, s.tMax, s.tMax + 0.5));
      s.pick.g.position.set(-3.4, Y + 0.2, 5.6); s.pick.show(pulse(lt, s.tUser + 0.8, s.tMax + 0.4, 0.3));
      // 合并：先取最大值 (2,2)，再由 A 加一 → (3,2)
      const mk = eBack(P(lt, s.tMax, s.tMax + 0.6)), inc = eOut(P(lt, s.tInc + 0.4, s.tInc + 1.0));
      s.beamA.flow(lt * 2).draw(pulse(lt, s.tMax - 0.3, s.tInc + 0.6, 0.3)); s.beamB.flow(lt * 2).draw(pulse(lt, s.tMax - 0.3, s.tInc + 0.6, 0.3));
      s.vM.g.position.set(0.8, Y, 4.0); s.vM.set(2 + inc, 2, '张明', '#e6ffd6').show(mk).rim(lt > s.tWin - 0.2 ? PAL.lime : PAL.amber, 2).glowBar(0, 1.3 * pulse(lt, s.tInc + 0.4, s.tInc + 2, 0.3));
      s.fx.play(P(lt, s.tWin, s.tWin + 1.2));
    },
    hud(s, lt, d, H, K) {
      const a = inn(lt, s.tNo - 0.2) * (1 - inn(lt, s.tMax - 0.4, 0.3));
      H.card(1340, 330, 520, { tag: 'DETECT, NOT DECIDE', title: '向量时钟能做什么', lines: [['✓ 发现冲突（兄弟版本）', H.COL.lime], ['✕ 替你选出正确姓名', H.COL.red]], color: H.COL.amber, a, size: 24 });
      const b = inn(lt, s.tMax - 0.2) * out(lt, d);
      if (b > 0) {
        H.panel(1340, 330, 520, 200, { accent: H.COL.lime, a: b });
        H.txt('合并', 1366, 372, { size: 20, weight: 800, f: H.DISP, color: H.COL.lime, ls: 4, a: b });
        H.txt('max → (A2, B2)', 1366, 428, { size: 34, weight: 700, f: H.MONO, a: b });
        const c = inn(lt, s.tInc) * out(lt, d);
        H.txt('A 写入 +1 → (A3, B2)', 1366, 488, { size: 30, weight: 700, f: H.MONO, color: H.COL.lime, a: c });
      }
    },
  },

  // ───────── 任务三：临时故障 ─────────
  heal: {
    portrait: { view: { w: 1650, cx: 747, cy: 640 } },
    mood: 'action', stage: '任务三 · 临时故障',
    build(K) {
      const nodes = [{ deg: 18, name: 'A', col: PAL.cyan }, { deg: 90, name: 'B', col: PAL.indigo }, { deg: 162, name: 'C', col: PAL.pink }, { deg: 234, name: 'D', col: PAL.amber }, { deg: 306, name: 'E', col: BLUE }];
      const H = hashRing(K, { nodes, seed: 23, h: 2.6, rot: -100 });
      const hb = H.N.map((n) => place(K.root, label('心跳 0', { size: 0.58, color: '#e0e1ff', bg: 'rgba(14,16,44,0.85)', border: n.col, font: SANS }), n.sx, Y + 4.4, n.sz));
      const gp = Array.from({ length: 6 }, () => place(K.root, packet(PAL.cyan, 0.38)));
      const tG = K.say('互传心跳计数', -0.8), tFreeze = K.say('谁的计数', -0.8), tOff = K.say('就被标为离线'), tSl = K.say('宽松法定人数'), tSkip = K.say('跳过它'), tD = K.say('临时代收'), tHint = K.say('留下提示'), tBack = K.say('等它恢复'), tHand = K.say('提示移交');
      const key = place(K.root, bit({ color: C.req, scale: 1.6 })), cp = [0, 1].map(() => place(K.root, bit({ color: C.ok, scale: 1.5 })));
      const off = place(K.root, label('✕ 离线', { size: 0.7, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 0, 0, 0);
      const hint = place(K.root, label('提示：本属于 C', { size: 0.62, color: '#1a1206', bg: 'rgba(255,192,77,0.95)', border: PAL.amber }), 0, 0, 0);
      const hand = place(K.root, packet(PAL.amber, 0.6));
      const backL = place(K.root, label('✓ 已恢复', { size: 0.65, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 0, 0, 0);
      return { H, hb, gp, key, cp, off, hint, hand, backL, tG, tFreeze, tOff, tSl, tSkip, tD, tHint, tBack, tHand };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(8.4, 8.0, p), 0, lerp(-1.5, -2.5, p)], lerp(10, -8, p), lerp(58, 54, p), 60, 34);
      K.fx.dof(0.5, 0.3, 1.8);
      const H = s.H, Cn = H.N[2], Dn = H.N[3];
      H.rg.flow(lt * 0.6).draw(1);
      const down = lt > s.tOff - 0.2 && lt < s.tBack + 0.4;
      const frozeAt = s.tFreeze, back = s.tBack + 0.4;
      // 心跳计数：每台自己递增；C 冻结直到恢复
      H.N.forEach((n, i) => {
        const base = 40 + i * 7, rate = 1.6;
        let c = base + Math.floor(Math.max(0, lt - 0.3 * i) * rate);
        if (i === 2 && lt > frozeAt) c = base + Math.floor(Math.max(0, frozeAt - 0.6) * rate) + (lt > back ? Math.floor((lt - back) * rate) + 1 : 0);
        const frozen = i === 2 && lt > frozeAt && lt < back;
        s.hb[i].set(`${n.name} · 心跳 ${c}`, frozen ? '#ffb3bd' : '#e0e1ff'); s.hb[i].show(inn(lt, s.tG - 0.4 + i * 0.1, 0.4)); s.hb[i].L.border = frozen ? '#ff4d5e' : '#' + n.col.toString(16).padStart(6, '0');
        n.s.color(i === 2 && down ? PAL.red : n.col); n.l.show(0);
        setGlow(n.padM, i === 2 && down ? PAL.red : n.col, 1.4);
      });
      // Gossip 包：周期性随机互发（确定性），C 离线时不收不发
      s.gp.forEach((pk, j) => {
        const per = 2.0, ph = j * 0.37, cyc = Math.floor((lt - ph) / per), k = ((lt - ph) / per - cyc) * per / 0.9;
        const a = Math.floor(rnd(cyc * 7 + j) * 5), b = (a + 1 + Math.floor(rnd(cyc * 11 + j * 3) * 4)) % 5;
        const busy = lt > s.tG - 0.5 && (lt < s.tSl - 0.3 || lt > s.tHand + 1.5);
        const cDown = (a === 2 || b === 2) && lt > frozeAt && lt < back;
        if (!busy || cDown || k >= 1) { pk.g.visible = false; return; }
        const A = H.N[a], B = H.N[b]; fly(pk, [A.sx, Y + 3.3, A.sz], [B.sx, Y + 3.3, B.sz], k, 3);
      });
      { const [ox, oz] = H.at(162, H.r - 3); s.off.g.position.set(ox, Y + 0.8, oz); s.backL.g.position.set(ox, Y + 0.8, oz); } s.off.show(pulse(lt, s.tOff - 0.2, s.tBack + 0.4, 0.3));
      // 宽松法定人数：key 落在 350°，家是 A，副本 B、C；C 离线 → 交给 D
      const v = 60, tLand = s.tSl - 1.4, tGo = tLand + 0.6 + 28 / v;
      const kf = P(lt, tLand, tLand + 0.6); const [lx, lz] = H.at(350);
      if (lt < tLand) s.key.show(0);
      else if (kf < 1) s.key.at(lx, Y + (1 - eIn(kf)) * 8, lz).face(0).tint(C.req).show(1);
      else { const dg = walkDeg(lt, tLand + 0.6, 350, 378, v); const n = H.N[0], k2 = lt - tGo, u = eIO(P(k2, 0, 0.5)); if (k2 < 0) onRing(s.key, H, dg, hop((lt * 2.4) % 1) * 0.25).tint(C.ok, 0.4); else s.key.at(lerp(n.px, n.sx, u), Y + hop(u) * 3.2, lerp(n.pz, n.sz, u)).face(0).tint(C.ok, 0.4).show(1 - P(k2, 0.35, 0.5)); }
      const arrC = s.tSkip, startC = arrC - (162 - 18) / v, bounce = 0.6, arrD = Math.max(s.tD, arrC + bounce + (234 - 162) / v);
      s.cp.forEach((b, i) => {
        const st = i === 0 ? tGo : startC; if (lt < st) { b.show(0); return; }
        let dg, arrive, ni;
        if (i === 0) { dg = walkDeg(lt, st, 18, 90, v); arrive = st + 72 / v; ni = 1; }
        else { dg = lt < arrC ? walkDeg(lt, st, 18, 162, v) : lt < arrC + bounce ? 162 : walkDeg(lt, arrC + bounce, 162, 234, (234 - 162) / (arrD - arrC - bounce)); arrive = arrD; ni = 3; }
        if (lt < arrive + 0.1) { const bn = i === 1 && lt > arrC && lt < arrC + bounce; onRing(b, H, dg, bn ? hop(P(lt, arrC, arrC + bounce)) * 1.2 : hop(((lt - st) * 2.4) % 1) * 0.25, eBack(P(lt, st, st + 0.3))).tint(bn ? C.bad : C.ok, 0.45); }
        else { const n = H.N[ni], k2 = lt - arrive - 0.1, u = eIO(P(k2, 0, 0.5)); b.at(lerp(n.px, n.sx, u), Y + hop(u) * 3.2, lerp(n.pz, n.sz, u)).face(0).tint(C.ok, 0.4).show(1 - P(k2, 0.35, 0.5)); }
        if (i === 1) { const bp = b.g.position; s.hint.g.position.set(bp.x, bp.y + 2.1, bp.z); }
      });
      const hk = lt > arrD + 0.6 ? 1 : 0;
      if (hk) { const [hx, hz] = H.at(234, H.r - 3.2); s.hint.g.position.set(hx, Y + 0.8, hz); }
      s.hint.show(lt > s.tHint - 0.3 && lt < s.tHand + 1.2 ? inn(lt, s.tHint - 0.3, 0.3) * (1 - P(lt, s.tHand + 0.6, s.tHand + 1.2)) : 0);
      // 提示移交：D → C
      fly(s.hand, [Dn.sx, Y + 3, Dn.sz], [Cn.sx, Y + 3, Cn.sz], P(lt, s.tHand + 0.1, s.tHand + 1.1), 3.5);
      s.backL.show(pulse(lt, s.tBack + 0.5, d - 0.3, 0.3));
      H.N.forEach((n, i) => n.s.fill(0.3 + (i === 0 && lt > tGo + 0.5 ? 0.2 : 0) + (i === 1 && lt > tGo + 72 / v + 0.6 ? 0.2 : 0) + (i === 3 && lt > arrD + 0.6 && lt < s.tHand + 0.6 ? 0.2 : 0) + (i === 2 && lt > s.tHand + 1.1 ? 0.2 : 0)));
    },
    hud(s, lt, d, H, K) {
      const o = out(lt, d);
      H.card(1340, 330, 520, { tag: 'GOSSIP · 心跳传播', title: '计数久不增长 → 标为离线', lines: [['超时只是怀疑，最好多方印证', H.COL.mute]], color: H.COL.cyan, a: inn(lt, s.tOff - 0.2) * (1 - inn(lt, s.tSl - 0.3, 0.3)), size: 23 });
      H.card(1340, 330, 520, { tag: 'SLOPPY QUORUM · 宽松法定人数', title: '跳过离线节点，找健康的顶上', lines: [['代收方记下提示：数据本属于谁', H.COL.mute]], color: H.COL.amber, a: inn(lt, s.tSl) * (1 - inn(lt, s.tHand - 0.2, 0.3)), size: 23 });
      H.card(1340, 330, 520, { tag: 'HINTED HANDOFF · 提示移交', title: '原主恢复，把数据送回去', lines: [['临时替补可能不在原副本集合里', H.COL.mute]], color: H.COL.lime, a: inn(lt, s.tHand + 0.3) * o, size: 23 });
    },
  },

  // ───────── 默克尔树：只同步不同的桶 ─────────
  merkle: {
    portrait: { view: { w: 1550, cx: 716, cy: 640 } },
    mood: 'calm', stage: '任务三 · 默克尔树',
    build(K) {
      place(K.root, island({ r: 16, seed: 29, tiles: true }), 0, 0, 0);
      const H1 = { leaf: ['7a1', 'c42', '9e0', '51b'], mid: ['d3f', '08a'], root: 'e6c' }, H2 = { leaf: ['7a1', 'c42', '9e0', '2f7'], mid: ['d3f', 'b19'], root: '4d2' };
      const mk = (xc, hs, name, col) => {
        const lx = [-3.9, -1.3, 1.3, 3.9].map((x) => xc + x), mx = [xc - 2.6, xc + 2.6];
        const buckets = lx.map((x, i) => { const g = slab(2.1, 2.1, col, 0.4); place(K.root, g, x, Y, 1.2); const cs = [0, 1, 2].map((k) => { const b = block(col, 0.42); place(K.root, b, x - 0.5 + k * 0.5, Y + 0.6, 1.2 + (k % 2 ? 0.3 : -0.3)); return b; }); return { g, cs }; });
        const bl = lx.map((x, i) => place(K.root, label(`桶 ${i + 1}`, { size: 0.52, color: '#dcdaff', bg: null }), x, Y + 0.3, 3.0));
        const leaf = lx.map((x) => { const g = place(K.root, gem(col, 0.45), x, Y + 2.6, 1.2); return g; });
        const mid = mx.map((x) => place(K.root, gem(col, 0.55), x, Y + 4.8, 1.2));
        const root = place(K.root, gem(col, 0.7), xc, Y + 7.0, 1.2);
        const L = (s) => label(s, { size: 0.52, color: '#ffffff', bg: 'rgba(14,16,44,0.82)', font: MONO });
        const leafL = lx.map((x, i) => place(K.root, L(hs.leaf[i]), x, Y + 3.5, 1.2)), midL = mx.map((x, i) => place(K.root, L(hs.mid[i]), x + 1.1, Y + 4.8, 1.2)), rootL = place(K.root, L(hs.root), xc + 1.3, Y + 7.0, 1.2);
        const e = (a, b) => { const g = beam([a, b], { color: col, r: 0.04, k: 1.6, dash: 6 }); K.root.add(g.g); return g; };
        const edges = [...lx.map((x) => e([x, Y + 0.8, 1.2], [x, Y + 2.3, 1.2])), ...lx.map((x, i) => e([x, Y + 2.9, 1.2], [mx[i >> 1], Y + 4.5, 1.2])), ...mx.map((x) => e([x, Y + 5.1, 1.2], [xc, Y + 6.7, 1.2]))];
        const nl = place(K.root, label(name, { size: 0.72, color: '#ffffff', border: col }), xc, Y + 9.0, 1.2);
        return { buckets, bl, leaf, mid, root, leafL, midL, rootL, edges, nl, hs, col };
      };
      const T = [mk(-6.4, H1, '副本 1', PAL.cyan), mk(6.4, H2, '副本 2', PAL.indigo)];
      const cmp = [[-6.4 + 1.3, 6.4 - 1.3]];
      const rootLink = beam([[-5.6, Y + 7.0, 1.2], [0, Y + 8.4, 1.2], [5.6, Y + 7.0, 1.2]], { color: PAL.amber, r: 0.07, k: 2.2, dash: 14 }); K.root.add(rootLink.g);
      const syncP = place(K.root, packet(PAL.lime, 0.6));
      const verdict = place(K.root, label('', { size: 0.7, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 0, Y + 9.4, 1.2);
      const tB = Math.min(K.say('分成桶', -0.3), 1.0), tH = K.say('每个桶算一个哈希', -0.2), tM = K.say('逐层合并', -0.2), tR = K.say('直到根', -0.2), tC = K.say('先比根'), tD = K.say('逐层往下比'), tF = K.say('找到不一样的桶'), tS = K.say('只同步它');
      return { T, cmp, rootLink, syncP, verdict, tB, tH, tM, tR, tC, tD, tF, tS };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-0.5, 4.5, p), lerp(9.5, 10.5, p), lerp(31, 29, p)], [lerp(3.2, 4.0, p), 4.0, 1], 40);
      K.fx.dof(0.5, 0.32, 1.6);
      const synced = lt > s.tS + 1.0;
      s.T.forEach((t, ti) => {
        // 颜色：比较阶段 → 相同为绿，不同为红
        const diff = { root: ti >= 0 && !synced, mid: [false, !synced], leaf: [false, false, false, !synced] };
        const cR = lt > s.tC + 0.3, cM = lt > s.tD + 0.2, cL = lt > s.tD + 1.4;
        const C2 = (on, df) => (on ? (df ? PAL.red : PAL.lime) : t.col);
        t.buckets.forEach((b, i) => { b.g.visible = lt > s.tB - 0.4; b.g.scale.setScalar(Math.max(0.01, eBack(P(lt, s.tB - 0.4 + i * 0.1, s.tB + i * 0.1)))); b.g.userData.glow(i === 3 && cL ? 1 : 0.4, C2(cL && i === 3, diff.leaf[3])); b.cs.forEach((c, k) => c.show(eBack(P(lt, s.tB + i * 0.1 + k * 0.08, s.tB + 0.4 + i * 0.1 + k * 0.08))).color(ti === 1 && i === 3 && k === 1 && !synced ? PAL.red : t.col)); });
        t.bl.forEach((l, i) => l.show(lt > s.tB ? 1 : 0));
        t.leaf.forEach((g, i) => g.show(eBack(P(lt, s.tH + i * 0.12, s.tH + 0.4 + i * 0.12))).color(C2(cL && i >= 2, diff.leaf[i])));
        t.leafL.forEach((l, i) => { l.set(ti === 1 && i === 3 && synced ? '51b' : t.hs.leaf[i], cL && i >= 2 ? (diff.leaf[i] ? '#ffb3bd' : '#e6ffd6') : '#ffffff'); l.show(inn(lt, s.tH + 0.3 + i * 0.12, 0.3)); });
        t.mid.forEach((g, i) => g.show(eBack(P(lt, s.tM + i * 0.15, s.tM + 0.4 + i * 0.15))).color(C2(cM, diff.mid[i])));
        t.midL.forEach((l, i) => { l.set(ti === 1 && i === 1 && synced ? '08a' : t.hs.mid[i], cM ? (diff.mid[i] ? '#ffb3bd' : '#e6ffd6') : '#ffffff'); l.show(inn(lt, s.tM + 0.3 + i * 0.15, 0.3)); });
        t.root.show(eBack(P(lt, s.tR, s.tR + 0.5))).color(C2(cR, diff.root)); t.root.g.rotation.y = lt * 0.8;
        t.rootL.set(ti === 1 && synced ? 'e6c' : t.hs.root, cR ? (diff.root ? '#ffb3bd' : '#e6ffd6') : '#ffffff'); t.rootL.show(inn(lt, s.tR + 0.3, 0.3));
        t.edges.forEach((e, k) => e.flow(lt).draw(k < 4 ? eOut(P(lt, s.tH - 0.2, s.tH + 0.4)) : k < 8 ? eOut(P(lt, s.tM - 0.3, s.tM + 0.3)) : eOut(P(lt, s.tR - 0.3, s.tR + 0.3))));
        t.nl.show(inn(lt, s.tR, 0.4));
      });
      s.rootLink.flow(lt * 2).draw(pulse(lt, s.tC - 0.2, s.tD + 0.4, 0.3));
      s.verdict.set(synced ? '根相同 ✓ 已一致' : '根不同 → 往下比', synced ? '#e6ffd6' : '#ffd1d6'); s.verdict.L.border = synced ? '#9dff6a' : '#ff4d5e'; s.verdict.L.bg = synced ? 'rgba(20,60,20,0.9)' : 'rgba(80,10,24,0.9)';
      s.verdict.show(lt > s.tC + 0.3 && lt < s.tD + 0.2 ? 1 : synced ? inn(lt, s.tS + 1.0, 0.3) : 0);
      fly(s.syncP, [-6.4 + 3.9, Y + 1.2, 1.2], [6.4 + 3.9, Y + 1.2, 1.2], P(lt, s.tS - 0.1, s.tS + 1.0), 4);
    },
    hud(s, lt, d, H, K) {
      const a = inn(lt, s.tS + 0.4) * out(lt, d);
      H.card(1340, 330, 520, { tag: 'ANTI-ENTROPY · 反熵修复', title: '只传有差异的桶', lines: [['哈希值为示意；值也要算进哈希', H.COL.mute]], color: H.COL.lime, a, size: 23 });
    },
  },

  // ───────── 单机读写路径 ─────────
  lsm: {
    mood: 'action', stage: '最后一站 · 单机读写',
    build(K) {
      place(K.root, island({ r: 16, seed: 31, tiles: true }), 0, 0, 0);
      // 提交日志：一条轨道，条目从左往右追加
      const rail = mesh(new RoundedBoxGeometry(9.4, 0.3, 1.5, 3, 0.12), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); rail.position.set(-6.8, Y + 0.15, -4.2); K.root.add(rail);
      const logB = Array.from({ length: 9 }, (_, i) => place(K.root, block(i < 6 ? 0x6b6fb8 : PAL.amber, 0.8), -10.8 + i * 0.95, Y + 0.58, -4.2));
      const logL = place(K.root, label('提交日志 · 只追加', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), -6.8, Y + 2.2, -4.2);
      // 内存表
      const mem = slab(3.6, 3.0, PAL.cyan, 0.5); place(K.root, mem, -2.2, Y, 2.4);
      const memB = [0, 1, 2, 3].map((i) => place(K.root, block(PAL.cyan, 0.8), -2.2 + (i % 2 ? 0.75 : -0.75), Y + 0.85, 2.4 + (i < 2 ? -0.65 : 0.65)));
      const memL = place(K.root, label('内存表 memtable', { size: 0.62, color: '#cff6ff', bg: 'rgba(14,16,44,0.85)', border: PAL.cyan }), -2.2, Y + 2.6, 2.4);
      // 磁盘与 SSTable 栈（1 最旧 → 3 最新），每层前面一排布隆位
      const disk = mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.6, 48), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); disk.position.set(6.6, Y + 0.3, -1); K.root.add(disk);
      const diskL = place(K.root, label('磁盘', { size: 0.55, color: '#dcdaff', bg: null }), 6.6, Y + 0.2, 2.9);
      const BITS = [[1, 1, 0, 1, 0, 0, 0, 1], [0, 1, 0, 1, 1, 0, 1, 0], [1, 1, 0, 0, 1, 0, 1, 1]]; // [SST1, SST2, SST3]（示意）
      const Q = [1, 6]; // 查询 key 的两个哈希位（示意）
      const sst = [0, 1, 2].map((i) => {
        const g = slab(4.4, 2.4, [PAL.indigo, VIOLET, PAL.pink][i], 0.6); place(K.root, g, 6.6, Y + 0.6 + i * 0.95, -1);
        const cubes = BITS[i].map((v, k) => { const m = glowMat(v ? PAL.amber : 0x2a2850, v ? 1.4 : 1); const c = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.44, 0.2, 2, 0.05), m); c.position.set(6.6 - 1.82 + k * 0.52, Y + 0.6 + i * 0.95 + 0.32, 0.32); K.root.add(c); return { c, m, v }; });
        const l = place(K.root, label(`SSTable ${i + 1}`, { size: 0.55, color: '#e0e1ff', bg: 'rgba(14,16,44,0.85)', border: [PAL.indigo, VIOLET, PAL.pink][i], font: MONO }), 3.3, Y + 0.9 + i * 0.95, -1);
        const st = place(K.root, label('', { size: 0.58, color: '#ffffff', bg: 'rgba(14,16,44,0.9)', border: PAL.amber }), 2.4, Y + 0.95 + i * 0.95, -1);
        return { g, cubes, l, st };
      });
      const w = place(K.root, bit({ color: C.req, scale: 1.1 })), r = place(K.root, bit({ color: C.req, scale: 1.1 }));
      const memX = place(K.root, label('✕ 内存未命中', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), -2.2, Y + 3.8, 2.4);
      const probe = place(K.root, packet(PAL.amber, 0.45));
      const sstL = place(K.root, label('SSTable：有序，写出后不再修改', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), 6.6, Y + 5.0, -1);
      const tLog = K.say('先追加到提交日志', -0.3), tMem = K.say('再写进内存表', -0.2), tFl = K.say('满到阈值', -0.2), tRd = K.say('读取先查内存', -0.4), tMiss = K.say('没命中', -0.2), tBF = K.say('布隆过滤器', -0.2), tZero = K.say('看到零'), tOne = K.say('全是一'), tReal = K.say('还得真读一次'), tFP = K.say('因为它会误报');
      return { logB, logL, mem, memB, memL, diskL, sst, sstL, Q, w, r, memX, probe, tLog, tMem, tFl, tRd, tMiss, tBF, tZero, tOne, tReal, tFP };
    },
    update(s, lt, d, K) {
      const rd = eIO(P(lt, s.tMiss + 0.3, s.tBF + 0.8)), p = P(lt, 0, s.tRd);
      K.cam.set([lerp(lerp(-2, 0, p), 8.5, rd), lerp(11, 8.5, rd), lerp(17, 15, rd)], [lerp(lerp(-1.2, 0, p), 6.4, rd), lerp(1.8, 2.4, rd), lerp(-1.6, -1, rd)], lerp(44, 40, rd));
      s.sstL.show(pulse(lt, s.tFl + 1.2, s.tRd - 0.2, 0.3));
      K.fx.dof(0.5, 0.3, 1.8);
      // 写：精灵到日志旁 → 新条目追加 → 复制一份进内存表 → 满了刷盘
      const kw = lt - (s.tLog - 1.3);
      if (kw < 0 || kw > 2.4) s.w.show(0); else s.w.at(lerp(-9, -6.4, eOut(P(kw, 0, 1.2))), Y + hop((kw * 2.4) % 1) * 0.3, lerp(7, -2.0, eOut(P(kw, 0, 1.2)))).look(-6.4, -4).tint(C.req).show(1 - P(kw, 1.8, 2.4));
      s.logB.forEach((b, i) => { const t = i < 6 ? -9 : i === 6 ? s.tLog + 0.2 : i === 7 ? s.tFl + 2.2 : s.tFl + 3.0; const k = eBack(P(lt, t, t + 0.4)); b.show(k); b.g.position.y = Y + 0.58 + (1 - k) * 1.5; });
      s.logL.show(inn(lt, s.tLog, 0.4) * (1 - P(lt, s.tRd - 0.5, s.tRd)));
      const flushK = P(lt, s.tFl + 0.3, s.tFl + 1.3);
      s.memB.forEach((b, i) => {
        const tin = i < 3 ? -9 : s.tMem + 0.3;
        if (i === 3 && lt < tin + 0.8) { const k = P(lt, tin, tin + 0.8); b.g.visible = k > 0; b.g.position.set(lerp(-10.8 + 6 * 0.95, -1.45, eIO(k)), Y + 0.85 + hop(k) * 3, lerp(-4.2, 3.05, eIO(k))); b.g.scale.setScalar(1); return; }
        const bx = -2.2 + (i % 2 ? 0.75 : -0.75), bz = 2.4 + (i < 2 ? -0.65 : 0.65);
        if (flushK <= 0) { b.g.visible = lt > tin; b.g.position.set(bx, Y + 0.85, bz); b.g.scale.setScalar(1); return; }
        const u = eIO(flushK); b.g.visible = flushK < 0.95 || lt > s.tFl + 2.2; b.g.position.set(lerp(bx, 6.6, u), Y + 0.85 + hop(flushK) * 4 + u * 1.8, lerp(bz, -1, u)); b.g.scale.setScalar(Math.max(0.01, 1 - u * 0.7));
        if (lt > s.tFl + 2.2) { const k2 = eBack(P(lt, s.tFl + 2.2 + i * 0.15, s.tFl + 2.6 + i * 0.15)); b.g.visible = i < 2 && k2 > 0.01; b.g.position.set(bx, Y + 0.85, bz); b.g.scale.setScalar(Math.max(0.01, k2)); }
      });
      s.mem.userData.glow(0.5 + 0.8 * pulse(lt, s.tMem + 0.8, s.tFl + 1.2, 0.3), lt > s.tFl - 0.2 && lt < s.tFl + 1.3 ? PAL.amber : PAL.cyan);
      s.memL.show(1);
      // SSTable 3 是刚刷下去的
      const newK = eBack(P(lt, s.tFl + 1.1, s.tFl + 1.6));
      // 读：精灵来到内存表（未命中）→ 走到磁盘前，从最新的 SSTable 3 往下查
      const kr = lt - (s.tRd - 1.0);
      let rx = 0, rz = 0;
      if (kr < 0) s.r.show(0);
      else { rx = kr < 1.2 ? lerp(-2.2, -2.2, 0) : lerp(-2.2, 2.0, eIO(P(lt, s.tBF - 0.6, s.tBF + 0.4))); rz = kr < 1.2 ? lerp(9, 5.2, eOut(P(kr, 0, 1.2))) : lerp(5.2, 2.0, eIO(P(lt, s.tBF - 0.6, s.tBF + 0.4))); s.r.at(rx, Y + hop((kr * 2.4) % 1) * 0.3 * (kr < 1.2 || (lt > s.tBF - 0.6 && lt < s.tBF + 0.4) ? 1 : 0), rz).look(rx < 0 ? -2.2 : 6.6, rx < 0 ? 2.4 : -1).tint(C.req).show(1); }
      s.memX.show(pulse(lt, s.tMiss - 0.2, s.tBF + 0.2, 0.3));
      const chk = [s.tZero - 0.4, s.tOne - 0.4, s.tFP + 0.6]; // 依次检查 SST3、SST2、SST1
      const order = [2, 1, 0];
      s.sst.forEach((t, i) => {
        const j = order.indexOf(i), tc = chk[j], on = lt > tc;
        t.g.visible = i < 2 || newK > 0.01; t.g.scale.set(1, Math.max(0.01, i < 2 ? 1 : newK), 1);
        t.l.show((i < 2 || newK > 0.5 ? 1 : 0) * (1 - P(lt, s.tBF, s.tBF + 0.4)));
        const skipped = i === 2 && lt > tc + 0.5, fp = i === 1 && lt > s.tFP - 0.1, found = i === 0 && lt > tc + 1.0;
        t.g.userData.glow(on ? 0.6 : 0.3, skipped ? 0x555577 : fp ? PAL.red : found ? PAL.lime : on ? PAL.amber : [PAL.indigo, VIOLET, PAL.pink][i]);
        t.cubes.forEach((c, k) => { const q = s.Q.includes(k) && on; c.c.visible = i < 2 || newK > 0.5; const pul = q ? 1 + 0.25 * Math.sin(lt * 10) : 1; c.c.scale.set(pul, pul, pul); setGlow(c.m, c.v ? (q ? PAL.lime : PAL.amber) : q ? PAL.red : 0x2a2850, c.v ? (q ? 2.4 : 1.3) : q ? 2.2 : 1); });
        const txt = i === 2 ? '有 0 → 一定不存在，跳过' : i === 1 ? (fp ? '✕ 读了没有：误报' : '全是 1 → 可能存在，去读') : '✓ 读到了';
        const col = i === 2 ? '#c9c8ff' : i === 1 ? (fp ? '#ffd1d6' : '#ffe7b0') : '#e6ffd6';
        t.st.set(txt, col); t.st.L.border = i === 2 ? '#8b8dfc' : i === 1 ? (fp ? '#ff4d5e' : '#ffc04d') : '#9dff6a';
        t.st.show(i === 0 ? inn(lt, tc + 1.0, 0.3) : i === 2 ? pulse(lt, tc + 0.3, chk[1] + 0.6, 0.3) : inn(lt, tc + 0.3, 0.3));
      });
      // 读盘探针：SST2、SST1
      const pr = lt < s.tFP ? P(lt, s.tReal - 0.3, s.tReal + 0.6) : P(lt, s.tFP + 0.7, s.tFP + 1.3);
      const py = lt < s.tFP ? Y + 0.6 + 1 * 0.95 + 0.3 : Y + 0.6 + 0.3;
      fly(s.probe, [rx || 2, Y + 1.0, 2.0], [5.0, py, -0.2], pr, 1.0);
    },
    hud(s, lt, d, H, K) {
      const b = inn(lt, s.tOne) * out(lt, d);
      H.card(1340, 330, 520, { tag: 'BLOOM FILTER · 布隆过滤器', title: '0 可排除，全 1 只是嫌疑', lines: [['查询位 1、6；位数组为示意', H.COL.mute]], color: H.COL.amber, a: b, size: 23 });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const H = hashRing(K, { nodes: RING6, seed: 6 });
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      const bits = Array.from({ length: 14 }, () => place(K.root, bit({ color: C.ok, scale: 0.95 })));
      K.meta.stars[0].at = K.say('环，', -0.3); K.meta.stars[1].at = K.say('法定人数，', -0.3); K.meta.stars[2].at = K.say('向量时钟，', -0.3);
      return { H, fw, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(28, 38, p), lerp(20, 30, p), lerp(34, 44, p)], [0, lerp(3, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.H.rg.flow(lt).draw(1).color(PAL.lime, 1.8);
      s.H.N.forEach((n, i) => { if (n.s) n.s.fill(0.6 + 0.2 * Math.sin(lt * 2 + i)); setGlow(n.padM, PAL.lime, 2); n.l.show(0); if (n.link) n.link.alpha(0); });
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
      s.bits.forEach((b, i) => onRing(b, s.H, (i * (360 / 14) + lt * 20) % 360, hop((lt * 1.8 + i * 0.13) % 1) * 0.6).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]));
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.intro.cues = (K, s) => [...s.arr.filter((r) => r.t < s.tFull).map((r) => [r.t + 0.5, 'pop', 0.35]), [s.tFull, 'impact', 0.8], [s.tSplit + 0.4, 'rise', 0.8]];
scenes.ring.cues = (K, s) => [[s.tMap, 'drop', 0.6], [s.tHome, 'chime', 0.6], ...s.parts.map((r) => [r.t, 'pop', 0.45]), [s.tRep + 0.2, 'whoosh', 0.5], [s.tPhy - 0.3, 'deny', 0.5]];
scenes.cap.cues = (K, s) => [[s.tCut + 0.1, 'impact'], [s.tCP + 1.0, 'deny', 0.7], [s.tAP + 1.2, 'pass', 0.6], [s.tOld + 0.2, 'tick', 0.6], [s.tHeal, 'rise', 0.7], [s.tHeal + 1.6, 'chime', 0.6]];
scenes.quorum.cues = (K, s) => [[s.tW - 0.3, 'packet', 0.5], [s.tW + 0.7, 'clink', 0.5], [s.tW + 0.8, 'clink', 0.5], [s.tR + 0.1, 'packet', 0.5], [s.tX, 'chime', 0.6], [s.tR + 2.0, 'pass', 0.6]];
scenes.regress.cues = (K, s) => [[s.tW + 0.4, 'packet', 0.5], [s.tR1 + 0.2, 'packet', 0.5], [s.tR2 + 0.2, 'packet', 0.5], [s.tR2 + 2.0, 'impact'], [s.tFix, 'rewind'], [s.tWB, 'shield', 0.7], [s.tR2b + 1.2, 'pass', 0.7]];
scenes.vclock.cues = (K, s) => [[s.tCut, 'impact', 0.7], [s.tA2 + 0.8, 'coin', 0.6], [s.tB2 + 0.8, 'coin', 0.6], [s.tBoss + 0.3, 'deny', 0.7]];
scenes.merge.cues = (K, s) => [[s.tCov + 0.4, 'pop', 0.5], [s.tSib, 'clink', 0.6], [s.tUser + 0.8, 'select', 0.7], [s.tMax, 'rise', 0.6], [s.tInc + 0.4, 'coin', 0.7]];
scenes.heal.cues = (K, s) => [[s.tOff, 'deny', 0.7], [s.tSkip, 'jump', 0.6], [s.tHint, 'lock', 0.5], [s.tBack + 0.4, 'chime', 0.6], [s.tHand + 0.1, 'packet', 0.6]];
scenes.merkle.cues = (K, s) => [[s.tB, 'pop', 0.5], [s.tH, 'tick', 0.5], [s.tM, 'tick', 0.5], [s.tR, 'chime', 0.5], [s.tC + 0.3, 'deny', 0.6], [s.tD + 1.4, 'select', 0.6], [s.tS, 'packet', 0.7], [s.tS + 1.0, 'pass', 0.6]];
scenes.lsm.cues = (K, s) => [[s.tLog + 0.2, 'clink', 0.6], [s.tMem + 0.3, 'pop', 0.5], [s.tFl + 0.3, 'whoosh', 0.6], [s.tFl + 1.2, 'drop', 0.7], [s.tMiss, 'deny', 0.5], [s.tZero - 0.4, 'select', 0.6], [s.tOne - 0.4, 'select', 0.6], [s.tFP - 0.1, 'deny', 0.6], [s.tFP + 1.6, 'pass', 0.7]];
