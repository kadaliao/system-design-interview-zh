// 第 5 关 · 一致性哈希（英文版）
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, lamp, tree, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, countUp } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 5, title: 'Consistent Hashing', en: 'Consistent Hashing', quest: 'Grow Without Moving',
  objectives: ['Find each key its owner, clockwise', 'Scale with only a small move', 'Split the turf evenly'],
  stars: [{ word: 'Ring', sub: 'hash space, ends joined' }, { word: 'Clockwise', sub: 'first server owns it' }, { word: 'Virtual Nodes', sub: 'an even split' }],
  events: [
    { type: 'boss', text: 'Boss: The Great Rehash', at: ['rehash', 1.2] },
    { type: 'achieve', text: 'Item: Hash Ring', at: ['ring', 'you get a hash ring', 0.6] },
    { type: 'objective', idx: 0, at: ['lookup', 'vEnd', 0.2] },
    { type: 'defeat', text: 'The Great Rehash', at: ['add', 'stays put', 0.2] },
    { type: 'objective', idx: 1, at: ['remove', 'vEnd', 0.2] },
    { type: 'boss', text: 'Boss: Uneven Turf', at: ['skew', 1.0] },
    { type: 'achieve', text: 'Item: Virtual Nodes', at: ['vnode', 'takes many spots on the ring', 0.4] },
    { type: 'defeat', text: 'Uneven Turf', at: ['vnode', 'the bias cancels out', 0.3] },
    { type: 'objective', idx: 2, at: ['vnode', 'vEnd', 0.2] },
    { type: 'boss', text: 'Boss: The Hot Key', at: ['hot', 1.0] },
    { type: 'defeat', text: 'The Hot Key', at: ['hot', 'copy read-only hot data', 1.4] },
    { type: 'warn', text: 'Node lists out of sync', at: ['deploy', 'or one key gets sent', 0.4] },
  ],
};

const Y = 1.2;          // 岛面高度
const R = 11;           // 轨道（哈希环）中心线半径
const RT = R + 2.5;     // 服务器塔楼所在半径
const RP = R + 1.75;    // 虚拟节点信标所在半径
const TAU = Math.PI * 2;
const SC = { S1: PAL.cyan, S2: PAL.indigo, S3: PAL.amber, S4: PAL.lime };
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));

// ───────── 环坐标：0 在正前方，顺时针（俯视）递增 ─────────
const th = (v) => (v / 100) * TAU;
const vp = (v, r = R) => [-r * Math.sin(th(v)), r * Math.cos(th(v))];
const wrap = (v) => ((v % 100) + 100) % 100;
/** 第一个位置 ≥ v 的节点；都比 v 小就绕回最小的那个 */
function owner(v, nodes) { const s = [...nodes].sort((a, b) => a.v - b.v); for (const n of s) if (n.v >= v) return n; return s[0]; }
/** 线段 → 环：b=0 是一条直线（在环的最远端），b=1 首尾相接 */
function bendPos(v, b) {
  const s = v / 100 - 0.5;
  if (b < 0.002) return [TAU * R * s, -R, 0];
  const rho = R / b, a = s * TAU * b;
  return [rho * Math.sin(a), -R + rho - rho * Math.cos(a), -a];
}

// ───────── 哈希环轨道：100 块地砖（每块 = 一个哈希值），顶部灯条按归属着色 ─────────
function track(root) {
  const N = 100;
  const base = new THREE.InstancedMesh(new RoundedBoxGeometry(0.6, 0.3, 1.6, 2, 0.08), mat(0x262850, { rough: 0.5, clearcoat: 0.6 }), N);
  const glow = new THREE.InstancedMesh(new THREE.BoxGeometry(0.48, 0.06, 1.12), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
  base.castShadow = true; base.receiveShadow = true; base.frustumCulled = false; glow.frustumCulled = false;
  root.add(base, glow);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(1, 1, 1), Pp = V(), E = new THREE.Euler(), C = new THREE.Color(), UP = V(0, 1, 0);
  const o = {
    base, glow,
    /** b：弯曲程度；y：高度；sc(i)：每块的缩放（出现动画） */
    bend(b = 1, y = Y, sc = null) {
      for (let i = 0; i < N; i++) {
        const [x, z, r] = bendPos(i + 0.5, b), s = sc ? Math.max(0.001, sc(i)) : 1;
        Q.setFromAxisAngle(UP, r); S.setScalar(s);
        Pp.set(x, y + 0.15 * s, z); M.compose(Pp, Q, S); base.setMatrixAt(i, M);
        Pp.set(x, y + 0.31 * s, z); M.compose(Pp, Q, S); glow.setMatrixAt(i, M);
      }
      base.instanceMatrix.needsUpdate = true; glow.instanceMatrix.needsUpdate = true; return o;
    },
    /** fn(i) → [颜色, 亮度]；i 号地砖代表哈希值 i */
    paint(fn) { for (let i = 0; i < N; i++) { const [c, k] = fn(i); C.set(c).multiplyScalar(k); glow.setColorAt(i, C); } glow.instanceColor.needsUpdate = true; return o; },
    show(on) { base.visible = on; glow.visible = on; return o; },
  };
  o.paint(() => [0x4a4d8a, 0.5]); o.bend(1);
  return o;
}
const DIM = [0x585ca0, 0.55];
/** 归属着色：nodes=[{v,col,lit}]，lit∈[0,1] 控制这块地盘亮不亮 */
function territory(i, nodes, extra) {
  const n = owner(i, nodes); const lit = n.lit ?? 1;
  let c = new THREE.Color(DIM[0]).lerp(new THREE.Color(n.col), lit), k = lerp(DIM[1], 1.05, lit);
  if (extra) { const e = extra(i, n); if (e) { c = new THREE.Color(e[0]); k = e[1]; } }
  if (i % 25 === 0) k *= 1.35; // 0/25/50/75 刻度
  return [c, k];
}

// ───────── 环形浮岛 ─────────
function ringIsland(root, { Ri = 7.0, Ro = 15.9, seed = 5, deco = [8, 13, 37, 42, 71, 88, 93] } = {}) {
  const g = new THREE.Group(); root.add(g);
  const V2 = (a, b) => new THREE.Vector2(a, b), h = Y, b = 0.45, prof = [];
  prof.push(V2(Ri + 0.3, 0), V2(Ri, 0.25));
  for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI / 2; prof.push(V2(Ri + b - Math.cos(a) * b, h - b + Math.sin(a) * b)); }
  for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI / 2; prof.push(V2(Ro - b + Math.sin(a) * b, h - b + Math.cos(a) * b)); }
  prof.push(V2(Ro, 0.25), V2(Ro - 0.3, 0));
  g.add(mesh(new THREE.LatheGeometry(prof, 144), mat(0x2c5e58, { rough: 0.85, clearcoat: 0.05 }), false));
  g.add(mesh(new THREE.LatheGeometry([V2(Ro - 0.3, 0.02), V2(Ro - 0.9, -1.3), V2(Ri + 0.9, -1.3), V2(Ri + 0.3, 0.02)], 72), mat(0x5b3f4f, { rough: 0.95, clearcoat: 0, flat: true }), false));
  const Rm = (Ri + Ro) / 2;
  const rk = new THREE.LatheGeometry([V2(Ro - 0.9, -1.3), V2(Rm + 1.8, -3.6), V2(Rm + 0.6, -6.2), V2(Rm - 0.2, -8), V2(Rm - 1.4, -5.6), V2(Rm - 2.0, -3.4), V2(Ri + 0.9, -1.3)], 40);
  const pa = rk.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); if (y > -1.5) continue;
    const key = Math.round(x * 10) * 7 + Math.round(z * 10) * 13 + Math.round(y * 10) * 3 + seed;
    const k = 1 + (rnd(key) - 0.5) * 0.12; pa.setX(i, x * k); pa.setZ(i, z * k); pa.setY(i, y + (rnd(key + 5) - 0.5) * 1.6);
  }
  rk.computeVertexNormals(); g.add(mesh(rk, mat(0x332a55, { rough: 0.9, clearcoat: 0, flat: true }), false));
  for (let i = 0; i < 9; i++) {
    const a = rnd(seed * 31 + i) * TAU, d = Rm + (rnd(i + seed) - 0.5) * 4, s = 0.6 + rnd(i * 3 + seed) * 1.0;
    const st = mesh(new THREE.DodecahedronGeometry(s, 0), mat(0x332a55, { rough: 0.9, flat: true, clearcoat: 0 }), false);
    st.position.set(Math.cos(a) * d, -9 - rnd(i * 7 + seed) * 5, Math.sin(a) * d); st.rotation.set(rnd(i), rnd(i + 1), rnd(i + 2)); g.add(st);
  }
  for (const rr of [Ro - 0.05, Ri + 0.05]) { const t = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.05, 8, 160), glowMat(PAL.cyan, 1.05)); t.rotation.x = Math.PI / 2; t.position.y = 0.35; g.add(t); }
  deco.forEach((v, i) => {
    const [x, z] = vp(v, Ro - 0.95);
    const o = rnd(seed * 9 + i) < 0.6 ? tree(0.65 + rnd(i * 5 + seed) * 0.4, seed + i) : lamp();
    o.position.set(x, Y, z); g.add(o);
  });
  return g;
}

/** 中央小岛 + 哈希函数机（旋转的晶体） */
function hub(root, { machine = true } = {}) {
  const g = new THREE.Group(); root.add(g);
  g.add(island({ r: 4.6, seed: 9, deco: false, tiles: true, top: 0x3b4f72 }).g);
  let cr = null, hl = null;
  if (machine) {
    const ped = mesh(new THREE.CylinderGeometry(1.1, 1.4, 1.0, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8, flat: true })); ped.position.y = Y + 0.5; g.add(ped);
    const pr = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.06, 8, 48), glowMat(PAL.pink, 2.2)); pr.rotation.x = Math.PI / 2; pr.position.y = Y + 1.02; g.add(pr);
    cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), new THREE.MeshPhysicalMaterial({ color: PAL.pink, emissive: PAL.pink, emissiveIntensity: 0.9, roughness: 0.15, clearcoat: 1, flatShading: true }));
    cr.position.y = Y + 2.4; g.add(cr);
    hl = halo(PAL.pink, 3.4, 0.7); hl.position.y = Y + 2.4; g.add(hl);
  }
  return { g, spin(lt) { if (cr) { cr.rotation.y = lt * 1.4; cr.position.y = Y + 2.4 + Math.sin(lt * 2) * 0.15; hl.position.y = cr.position.y; } } };
}
const HUBP = [0, Y + 2.4, 0];

/** 一台服务器：塔楼 + 地面光圈 + 名牌（颜色 = 身份） */
function server(root, name, v, { h = 4.6, w = 2.3, seed = 1, r = RT, at = null } = {}) {
  const col = SC[name];
  const [x, z] = at || vp(v, r);
  const t = tower({ w, d: w, h, color: 0x363a74, seed });
  t.g.position.set(x, Y, z); t.g.rotation.y = Math.PI - th(v); root.add(t.g);
  setGlow(t.band.material, col, 2.4);
  const fr = place(root, ring(w * 0.85, { color: col, w: 0.14, k: 2.0 }), x, Y + 0.02, z);
  const lb = place(root, label(at ? name : `${name} · ${v}`, { size: 0.66, color: '#ffffff', border: col, font: SANS }), x, Y + h + 3.0, z);
  const o = {
    t, fr, lb, v, col, name, x, z, h,
    /** k∈[0,1]：升起 */
    rise(k) { k = Math.max(0, k); t.g.visible = k > 0.01; t.g.scale.set(1, Math.max(0.001, k), 1); fr.show(Math.min(1, k)); lb.show(P(k, 0.7, 1)); return o; },
    heat(k) { t.hot(k); setGlow(t.band.material, new THREE.Color(col).lerp(new THREE.Color(PAL.red), clamp(k)), 2.4 + k * 1.5); t.load(0.7 + 0.3 * k); return o; },
  };
  return o.rise(1).heat(0);
}
/** 停在服务器门口的位置（沿逆时针方向排队） */
const slotV = (sv, j) => sv - 1.3 - j * 2.7;

/** key 精灵 + 名牌 */
function keyBot(root, name, v, { scale = 1.1, color = PAL.cyan, tag = true } = {}) {
  const b = place(root, bit({ color, scale }));
  const lb = tag ? place(root, label(`${name} · ${v}`, { size: 0.56, color: '#eaf6ff', font: SANS })) : null;
  return { b, lb, name, v };
}
/** 把 key 放在环上值 v 处（可绕圈），y 为额外高度 */
function putKey(k, v, { y = 0, r = R, col = PAL.cyan, show = 1, tagShow = 1, tagY = 0, ei = 0.4, look = 1 } = {}) {
  const [x, z] = vp(v, r), [nx, nz] = vp(v + look, r);
  k.b.at(x, Y + 0.32 + y, z).look(nx, nz).tint(col, ei).show(show);
  if (k.lb) { k.lb.g.position.set(x, Y + 0.32 + y + 1.5 + tagY, z); k.lb.show(Math.min(show, tagShow)); }
}
/** 从 a 点到 b 点的抛物线 */
const arc3 = (a, b, k, hgt) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + hop(k) * hgt, lerp(a[2], b[2], k)];
const ringPt = (v, r = R, y = Y + 0.32) => { const [x, z] = vp(v, r); return [x, y, z]; };

/** 一整套环形世界 */
function ringWorld(K, { machine = true, deco } = {}) {
  const isl = ringIsland(K.root, { deco });
  const trk = track(K.root);
  const hb = hub(K.root, { machine });
  const ticks = [0, 25, 50, 75].map((v) => { const [x, z] = vp(v, R - 2.0); return place(K.root, label(String(v), { size: 0.58, color: '#c9cbff', bg: 'rgba(14,16,44,0.6)', font: MONO }), x, Y + 0.4, z); });
  return { isl, trk, hb, ticks };
}

/** 虚拟节点信标 */
function pylon(root, col) {
  const g = new THREE.Group(); root.add(g);
  g.add(mesh(new THREE.CylinderGeometry(0.28, 0.38, 1.5, 8), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.8 }))).position.y = 0.75;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), glowMat(col, 2.6)); tip.position.y = 1.75; g.add(tip);
  const hl = halo(col, 2.4, 0.8); hl.position.y = 1.75; g.add(hl);
  const fg = floorGlow(col, 2.2, 0.6); g.add(fg);
  return { g, at(x, y, z) { g.position.set(x, y, z); return this; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return this; } };
}
/** 发光小球（哈希结果 / 数据副本） */
function orb(root, col, size = 0.38) {
  const g = new THREE.Group(); root.add(g);
  g.add(new THREE.Mesh(new THREE.SphereGeometry(size, 16, 12), glowMat(col, 3)));
  g.add(halo(col, size * 7, 0.9));
  return { g, at(p) { g.position.set(p[0], p[1], p[2]); return this; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return this; } };
}
/** 数据包：小立方体 */
function packet(root, col) {
  const g = new THREE.Group(); root.add(g);
  g.add(new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.55, 0.55, 2, 0.1), glowMat(col, 2.4))); g.add(halo(col, 2, 0.7));
  return { g, at(p) { g.position.set(p[0], p[1], p[2]); return this; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return this; } };
}

// ───────── 取余码头（mod / rehash 共用） ─────────
const SLOT_X = [-10, -5, 0, 5, 10], TZ = -4;
const HASH = [42, 8, 63, 25, 91, 34, 56, 70, 3, 88, 11, 17];
function homeOf(h, N) {
  const idx = h % N, mem = HASH.filter((x) => x % N === idx), j = mem.indexOf(h), cnt = mem.length;
  return [SLOT_X[idx] + (j - (cnt - 1) / 2) * 1.25, Y, TZ + 3.4];
}
const MACH = [-2.5, Y, 9];
function dock(K, { db = false } = {}) {
  place(K.root, island({ r: 17, seed: 21, tiles: true }), 0, 0, 0);
  const T = SLOT_X.map((x, i) => place(K.root, tower({ w: 3, d: 3, h: 5.5, color: [0x3b3f82, 0x463a7e, 0x33437e, 0x3a3570, 0x2f3c74][i], seed: 50 + i }), x, Y, TZ));
  const TL = SLOT_X.map((x, i) => place(K.root, label(`Server ${i}`, { size: 0.72, color: '#ffffff', border: i === 4 ? PAL.lime : PAL.indigo }), x, Y + 8.6, TZ));
  // 哈希机：底座 + 旋转晶体 + 公式牌
  const ped = mesh(new THREE.CylinderGeometry(1.2, 1.5, 1.2, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8, flat: true })); ped.position.set(MACH[0], Y + 0.6, MACH[2]); K.root.add(ped);
  const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), new THREE.MeshPhysicalMaterial({ color: PAL.pink, emissive: PAL.pink, emissiveIntensity: 0.9, roughness: 0.15, clearcoat: 1, flatShading: true }));
  cr.position.set(MACH[0], Y + 2.2, MACH[2]); K.root.add(cr);
  const formula = place(K.root, label('hash(key) % 4', { size: 0.85, color: '#ffe0f4', border: PAL.pink, font: MONO }), MACH[0] - 4.2, Y + 1.6, MACH[2]);
  const bits = HASH.map((h) => ({ h, b: place(K.root, bit({ color: PAL.cyan, scale: 0.8 })), lb: place(K.root, label(String(h), { size: 0.55, color: '#eaf6ff', bg: 'rgba(14,16,44,0.78)', font: MONO })) }));
  let dbo = null;
  if (db) {
    place(K.root, island({ r: 5, seed: 27, deco: false, top: 0x3b4f72 }), 0, 4.5, -19);
    const s = place(K.root, silo({ r: 2.2, h: 4.5, color: PAL.indigo }), 0, 4.5 + Y, -19);
    const lb = place(K.root, label('Database', { size: 0.7, color: '#e0e1ff', border: PAL.indigo }), 0, 4.5 + Y + 6.6, -19);
    const beams = SLOT_X.map((x) => { const bm = beam([[x, Y + 1.2, TZ - 1.6], [x * 0.7, Y + 5.5, TZ - 7], [x * 0.2, 4.5 + Y + 3.2, -16.6]], { color: PAL.red, r: 0.1, k: 2.2, dash: 8 }); K.root.add(bm.g); return bm; });
    dbo = { s, lb, beams };
  }
  return { T, TL, cr, formula, bits, db: dbo };
}
/** key 的站姿（轻微呼吸） */
function standBit(r, p, lt, i, col = PAL.cyan, ei = 0.4) {
  r.b.at(p[0], p[1] + hop((lt * 0.9 + rnd(i)) % 1) * 0.08, p[2]).face(0).tint(col, ei).squash(1).show(1);
  r.lb.g.position.set(p[0], p[1] + 1.45, p[2]); r.lb.show(1);
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const W = ringWorld(K);
      const S = [server(K.root, 'S1', 20, { seed: 1 }), server(K.root, 'S2', 50, { seed: 2 }), server(K.root, 'S3', 80, { seed: 3 })];
      for (const s of S) s.lb.show(0);
      const nodes = S.map((s) => ({ v: s.v, col: s.col, lit: 1 }));
      W.trk.paint((i) => territory(i, nodes));
      const ks = Array.from({ length: 9 }, (_, i) => keyBot(K.root, '', 0, { tag: false, scale: 0.75 }));
      return { W, S, ks, nodes };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(-13, -11, p), 1, lerp(-1, 0, p)], lerp(-28, -16, p), lerp(30, 34, p), lerp(60, 54, p), 32);
      K.fx.dof(0.5, 0.22, 2.4);
      s.W.hb.spin(lt);
      for (const sv of s.S) { sv.t.blink(lt); sv.lb.show(0); }
      s.W.ticks.forEach((t) => t.show(0));
      s.ks.forEach((k, i) => { const v = i * 11.1 + 4 + lt * (3 + rnd(i) * 2); putKey(k, v, { y: hop((lt * 1.7 + rnd(i)) % 1) * 0.2, col: owner(Math.ceil(wrap(v)) % 100, s.nodes).col, ei: 0.45 }); });
    },
  },

  // ───────── 取余：hash % N ─────────
  mod: {
    mood: 'calm', stage: 'Hash Mod N',
    build(K) {
      const D = dock(K);
      const tA = K.say('Hash the key'), t17 = K.say('Say the hash is seventeen'), tCalc = K.say('Seventeen mod four is one'), tGo = K.say('so it lives on server one', -0.2), tFix = K.say('With a fixed number of servers');
      const sched = HASH.map((h, i) => (h === 17 ? t17 : tA + 0.2 + i * 0.42));
      const calc = place(K.root, label('17 % 4 = 1', { size: 0.85, color: '#ffffff', border: PAL.amber, font: MONO }));
      return { D, tA, t17, tCalc, tGo, tFix, sched, calc };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-4, 0, p), lerp(11, 10, p), lerp(29, 27, p)], [lerp(-1.5, -0.5, p), 4.4, -1.5], 36);
      K.fx.dof(0.52, 0.22, 2.2);
      s.D.T.forEach((t, i) => { t.g.visible = i < 4; t.blink(lt); t.load(0.85); });
      s.D.TL.forEach((l, i) => l.show(i < 4 ? 1 : 0));
      s.D.cr.rotation.y = lt * 1.5; s.D.formula.set('hash(key) % 4').show(eOut(P(lt, s.tA - 0.6, s.tA)));
      const hop17 = s.tGo;
      s.D.bits.forEach((r, i) => {
        const t0 = s.sched[i], h = r.h, top = [MACH[0], Y + 2.9, MACH[2]], home = homeOf(h, 4);
        if (lt < t0) { r.b.show(0); r.lb.show(0); return; }
        const fly0 = h === 17 ? hop17 : t0 + 0.3, k = P(lt, fly0, fly0 + 0.85);
        if (k <= 0) { // 在哈希机上方冒出来
          const pp = [top[0], top[1] + Math.sin(lt * 3) * 0.1, top[2]];
          r.b.at(...pp).face(0).tint(PAL.cyan, 0.5).show(eBack(P(lt, t0, t0 + 0.3))); r.lb.g.position.set(pp[0], pp[1] + 1.4, pp[2]); r.lb.show(eOut(P(lt, t0, t0 + 0.3))); return;
        }
        if (k < 1) { const pp = arc3(top, home, eIO(k), 3.2); r.b.at(...pp).look(home[0], home[2]).tint(PAL.cyan, 0.5).squash(1).show(1); r.lb.g.position.set(pp[0], pp[1] + 1.4, pp[2]); r.lb.show(1); return; }
        standBit(r, home, lt, i, PAL.cyan, h === 17 ? 0.4 + 0.5 * pulse(lt, fly0 + 0.85, fly0 + 2.2, 0.2) : 0.4);
        r.b.squash(lt - fly0 - 0.85 < 0.1 ? 0.75 : 1);
      });
      s.calc.g.position.set(MACH[0] + 3.6, Y + 2.6, MACH[2]); s.calc.show(pulse(lt, s.tCalc - 0.2, s.tFix + 1.0, 0.3));
      s.D.T[1].load(0.85 + 0.6 * pulse(lt, s.tGo + 0.8, s.tGo + 2.0, 0.2));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tFix - 0.3, s.tFix + 0.3)) * fadeOut(lt, d);
      H.card(1340, 400, 520, { tag: 'HASH % N', title: 'server = hash % N', lines: ['N = 4: remainder is 0 to 3', ['Fixed server count: works fine', H.COL.lime]], color: H.COL.cyan, a, size: 25 });
    },
  },

  // ───────── 首领：取余大搬家 ─────────
  rehash: {
    mood: 'boss', stage: 'Boss · The Great Rehash',
    build(K) {
      const D = dock(K, { db: true });
      const tN = K.say('Add one server'), tN5 = K.say('N goes from four to five'), t17 = K.say('Seventeen mod five is two'), t17m = K.say('so it must move to server two'), tOk = K.say('even though server one'), tMost = K.say('Most keys change homes'), tMiss = K.say('The cache misses everywhere'), tDB = K.say('requests fall through'), tPeak = K.say('a load spike');
      const moved = HASH.map((h) => h % 4 !== h % 5);
      let m = 0; const mt = HASH.map((h, i) => (h === 17 ? t17m : moved[i] ? tMost + 0.2 + (m++) * 0.2 : tMost + 0.2));
      const calc = place(K.root, label('17 % 5 = 2', { size: 0.85, color: '#ffffff', border: PAL.red, font: MONO }));
      const okL = place(K.root, label('Server 1 is fine', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), SLOT_X[1], Y + 10.2, TZ);
      const rise = place(K.root, burst({ color: PAL.lime, n: 30, spread: 3.5, up: 3 }), SLOT_X[4], Y, TZ);
      const miss = [0, 2, 4].map((ti) => place(K.root, label('✕ Miss', { size: 0.6, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), SLOT_X[ti], Y + 6.4, TZ + 1.8));
      const peak = place(K.root, label('Load spike', { size: 0.8, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 5.8, 4.5 + Y + 3.2, -19);
      return { D, tN, tN5, t17, t17m, tOk, tMost, tMiss, tDB, tPeak, moved, mt, calc, okL, rise, miss, peak };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.45 + 0.12 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d)), q = eIO(P(lt, s.tMiss - 1.0, s.tDB + 0.6));
      K.cam.set([lerp(1, 5, p), lerp(11, 19, q), lerp(28, 35, q)], [lerp(1.5, 4.0, p), lerp(4.0, 4.6, q), lerp(-1.5, -6.5, q)], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const r4 = eBack(P(lt, s.tN, s.tN + 1.0));
      s.D.T.forEach((t, i) => {
        if (i === 4) { t.g.visible = r4 > 0.01; t.g.scale.set(1, Math.max(0.001, r4), 1); } else t.g.visible = true;
        t.blink(lt); const missK = i !== 3 ? pulse(lt, s.tMiss, d - 0.4, 0.3) : 0; t.hot(missK * 0.6); t.load(0.85);
      });
      s.rise.play(P(lt, s.tN, s.tN + 1.1));
      s.D.TL.forEach((l, i) => l.show(i < 4 ? 1 : eOut(P(lt, s.tN + 0.6, s.tN + 1.1))));
      s.D.cr.rotation.y = lt * 1.5;
      const flip = lt > s.tN5; s.D.formula.set(flip ? 'hash(key) % 5' : 'hash(key) % 4', flip ? '#ffd1d6' : '#ffe0f4').show(1);
      
      s.D.bits.forEach((r, i) => {
        const a = homeOf(r.h, 4), b = homeOf(r.h, 5), t0 = s.mt[i], k = P(lt, t0, t0 + 0.9);
        const mv = s.moved[i], pp = mv ? arc3(a, b, eIO(k), 3.4) : arc3(a, b, eIO(k), 0);
        const missK = mv ? pulse(lt, s.tMiss + i * 0.05, d - 0.3, 0.2) : 0;
        const col = missK > 0.5 ? PAL.red : PAL.cyan;
        if (k > 0 && k < 1) { r.b.at(...pp).look(b[0], b[2]).tint(col, 0.5).squash(1).show(1); r.lb.g.position.set(pp[0], pp[1] + 1.45, pp[2]); r.lb.show(1); }
        else standBit(r, pp, lt, i, col, 0.45);
      });
      const b17 = homeOf(17, 4);
      s.calc.g.position.set(b17[0] + 0.5, Y + 3.6, b17[2] + 1.2); s.calc.show(pulse(lt, s.t17 - 0.2, s.t17m + 1.6, 0.3));
      s.okL.show(pulse(lt, s.tOk - 0.1, s.tMost + 0.4, 0.3));
      s.miss.forEach((l, i) => l.show(pulse(lt, s.tMiss + 0.2 + i * 0.25, d - 0.3, 0.25)));
      const dbk = P(lt, s.tDB - 0.2, s.tDB + 0.8);
      s.D.db.beams.forEach((bm, i) => bm.flow(lt * 1.6).draw(eOut(dbk)).alpha(i === 3 ? 0 : 1));
      s.D.db.s.fill(lerp(0.35, 1, eOut(P(lt, s.tDB, s.tPeak + 0.4)))).color(lt > s.tDB + 0.3 ? PAL.red : PAL.indigo);
      s.peak.show(eOut(P(lt, s.tPeak - 0.1, s.tPeak + 0.4)));
      K.cam.shake(0.22 * pulse(lt, s.tPeak - 0.2, s.tPeak + 1.2, 0.2));
      K.fx.flash(1, 0.2, 0.3, Math.max(0.2 * pulse(lt, s.tN5, s.tN5 + 0.5, 0.12), 0.18 * pulse(lt, s.tPeak - 0.1, s.tPeak + 0.5, 0.12)));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.t17 - 0.2, s.t17 + 0.4)) * fadeOut(lt, d);
      H.card(1340, 400, 520, { tag: 'N: 4 → 5', title: 'Same key, new server', lines: ['17 % 4 = 1', ['17 % 5 = 2', H.COL.red]], color: H.COL.red, a, size: 26 });
      const b = eOut(P(lt, s.tMost + 1.4, s.tMost + 2.0)) * fadeOut(lt, d);
      H.card(1340, 630, 520, { tag: 'ILLUSTRATIVE', title: '9 of 12 keys move', lines: [['Cache misses → database load', H.COL.mute]], color: H.COL.red, a: b, size: 25 });
    },
  },

  // ───────── 装备：哈希环 ─────────
  ring: {
    mood: 'action', stage: 'Item · Hash Ring',
    build(K) {
      const W = ringWorld(K);
      const isl2 = [W.isl, W.hb.g];
      const tLine = K.say('Stretch the hash space'), tSha = K.say('for example SHA-1'), tJoin = K.say('Now join the two ends'), tRing = K.say('you get a hash ring'), tSrv = K.say('Servers go through the same hash function'), tPos = K.say('land on the ring'), tNet = K.say('The ring is just a number space');
      const S = [server(K.root, 'S1', 20, { seed: 1 }), server(K.root, 'S2', 50, { seed: 2 }), server(K.root, 'S3', 80, { seed: 3 })];
      const orbs = S.map((sv) => orb(K.root, sv.col));
      const l0 = place(K.root, label('0', { size: 0.9, color: '#ffffff', border: PAL.cyan, font: MONO }));
      const l1 = place(K.root, label('2¹⁶⁰ − 1', { size: 0.9, color: '#ffffff', border: PAL.cyan, font: MONO }));
      const lm = place(K.root, label('SHA-1 hash space', { size: 0.8, color: '#dff8ff', bg: 'rgba(14,16,44,0.8)' }));
      const seam = place(K.root, label('Ends joined', { size: 0.75, color: '#fff3d6', bg: 'rgba(50,36,8,0.88)', border: PAL.amber }), 0, Y + 2.4, R + 0.4);
      const fl = place(K.root, burst({ color: PAL.amber, n: 36, spread: 3, up: 3 }), 0, Y + 0.5, R);
      const fL = place(K.root, label('f(IP)', { size: 0.7, color: '#ffe0f4', border: PAL.pink, font: MONO }), 0, Y + 4.4, 0);
      const sT = S.map((sv, i) => tSrv + 0.2 + i * 0.55);
      return { W, isl2, S, orbs, l0, l1, lm, seam, fl, fL, sT, tLine, tSha, tJoin, tRing, tSrv, tPos, tNet };
    },
    update(s, lt, d, K) {
      const camA = { pos: [0, 9, 40], tgt: [0, 0.5, -10], fov: 52 }, camB = { pos: [9, 38, 40], tgt: [6, 1.5, 0.5], fov: 34 };
      const k = eIO(P(lt, s.tJoin - 0.2, s.tRing + 1.6)), dr = P(lt, s.tRing + 1.6, d) * 4;
      K.cam.set(camA.pos.map((v, i) => lerp(v, camB.pos[i], k) + (i === 0 ? -dr : 0)), camA.tgt.map((v, i) => lerp(v, camB.tgt[i], k)), lerp(camA.fov, camB.fov, k));
      K.fx.dof(0.5, 0.24, 2.0);
      const b = eIO(P(lt, s.tJoin - 0.3, s.tRing + 0.1));
      s.W.trk.bend(Math.max(0.0001, b), Y, (i) => eBack(P(lt, s.tLine - 0.4 + i * 0.012, s.tLine - 0.1 + i * 0.012)));
      const joined = P(lt, s.tRing - 0.1, s.tRing + 0.4);
      s.W.trk.paint((i) => (b < 0.999 ? [PAL.cyan, 0.75 + 0.25 * Math.sin(i * 0.3 - lt * 4)] : [new THREE.Color(PAL.cyan).lerp(new THREE.Color(DIM[0]), joined), lerp(1.4, DIM[1], joined) * (i % 25 === 0 ? 1.35 : 1)]));
      const up = eOut(P(lt, s.tRing, s.tRing + 1.6));
      for (const g of s.isl2) { g.visible = up > 0.01; g.position.y = -30 * (1 - up); }
      s.W.hb.spin(lt);
      s.W.ticks.forEach((t, i) => t.show(i === 0 ? 0 : eOut(P(lt, s.tRing + 1.4, s.tRing + 2.0))));
      const [x0, z0] = bendPos(0.5, Math.max(0.0001, b)), [x1, z1] = bendPos(99.5, Math.max(0.0001, b));
      const endA = eOut(P(lt, s.tSha - 0.2, s.tSha + 0.3));
      s.l0.g.position.set(x0 - (1 - b) * 0.6, Y + 1.6, z0); s.l0.show(endA);
      s.l1.g.position.set(x1 + (1 - b) * 1.2, Y + 1.6, z1); s.l1.show(endA * (1 - P(b, 0.85, 1)));
      s.lm.g.position.set(0, Y + 2.0, -R); s.lm.show(pulse(lt, s.tSha - 0.2, s.tRing + 1.0, 0.3));
      s.seam.show(pulse(lt, s.tRing - 0.1, s.tSrv + 0.3, 0.3)); s.fl.play(P(lt, s.tRing - 0.2, s.tRing + 1.0));
      K.fx.flash(1, 0.85, 0.6, 0.18 * pulse(lt, s.tRing - 0.15, s.tRing + 0.35, 0.12));
      s.fL.show(pulse(lt, s.tSrv - 0.2, s.tNet, 0.3));
      s.S.forEach((sv, i) => {
        const t0 = s.sT[i], kf = P(lt, t0, t0 + 0.9), to = [sv.x, Y + 1.0, sv.z];
        s.orbs[i].at(arc3(HUBP, to, eIO(kf), 5)).show(kf > 0 && kf < 1 ? 1 : 0);
        sv.rise(eBack(P(lt, t0 + 0.85, t0 + 1.55))); sv.t.blink(lt);
      });
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tNet - 0.3, s.tNet + 0.3)) * fadeOut(lt, d);
      H.card(1340, 400, 520, { tag: 'NOTE', title: 'Ring = number space', lines: ['No real cable around the servers', ['Really: a node list sorted by hash', H.COL.mute]], color: H.COL.cyan, a, size: 24 });
    },
  },

  // ───────── 任务一：顺时针找负责人 ─────────
  lookup: {
    mood: 'action', stage: 'Mission 1 · Clockwise Lookup',
    build(K) {
      const W = ringWorld(K);
      const S = [server(K.root, 'S1', 20, { seed: 1 }), server(K.root, 'S2', 50, { seed: 2 }), server(K.root, 'S3', 80, { seed: 3 })];
      const t1 = K.say('A key lands on the ring too'), t2 = K.say('then walks clockwise'), t3 = K.say('The first server it meets'), t4 = K.say('Watch the key at ninety'), t5 = K.say('The closest server is S3'), t6 = K.say('across zero'), t7 = K.say('to S1.');
      const spec = [ // 名字, 哈希值, 负责人, 落环时刻, 出发时刻, 停靠位
        ['kA', 10, 0, t1, t2 + 0.1, 0], ['kB', 35, 1, t1 + 0.35, t2 + 0.1, 0], ['kC', 60, 2, t1 + 0.7, t2 + 0.1, 0], ['kD', 90, 0, t4 - 0.6, t6 - 0.9, 1],
      ].map(([n, v, o, tl, tw, j]) => {
        const to = slotV(S[o].v, j) + (S[o].v < v ? 100 : 0);
        return { n, v, o, tl, tw, to, te: tw + Math.max(1.1, (to - v) / 9), k: keyBot(K.root, n, v) };
      });
      const orbs = spec.map(() => orb(K.root, PAL.cyan, 0.3));
      const ghost = beam(Array.from({ length: 12 }, (_, i) => { const [x, z] = vp(90 - i * (9 / 11), R + 0.1); return [x, Y + 1.0 + Math.sin(i / 11 * Math.PI) * 0.8, z]; }), { color: PAL.red, r: 0.08, k: 2.2, dash: 6 }); K.root.add(ghost.g);
      const near = place(K.root, label('✕ Closest ≠ owner', { size: 0.66, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }));
      const cross = place(K.root, label('Across 0', { size: 0.7, color: '#fff3d6', bg: 'rgba(50,36,8,0.88)', border: PAL.amber }), 0, Y + 2.2, R + 0.2);
      const fl = place(K.root, burst({ color: PAL.amber, n: 24, spread: 2, up: 2.2 }), 0, Y + 0.6, R);
      return { W, S, spec, orbs, ghost, near, cross, fl, t1, t2, t3, t4, t5, t6, t7 };
    },
    update(s, lt, d, K) {
      const z = eIO(P(lt, s.t4 - 0.8, s.t4 + 0.6)) * (1 - eIO(P(lt, s.t7 + 0.3, s.t7 + 1.7)));
      K.cam.orbit([lerp(5, 0.5, z), lerp(1.5, 4.5, z), lerp(0.5, 1.5, z)], lerp(-6, 4, P(lt, 0, d)) + z * 8, lerp(50, 47, z), lerp(56, 49, z), 34);
      K.fx.dof(0.5, 0.26, 1.8);
      s.W.hb.spin(lt);
      const lit = [0, 0, 0], trail = [];
      for (const sp of s.spec) {
        const kk = sp.k, col = s.S[sp.o].col;
        if (lt < sp.tl) { kk.b.show(0); kk.lb.show(0); s.orbs[s.spec.indexOf(sp)].show(0); continue; }
        const f = P(lt, sp.tl, sp.tl + 0.8), ob = s.orbs[s.spec.indexOf(sp)];
        ob.at(arc3(HUBP, ringPt(sp.v, R, Y + 0.6), eIO(f), 4)).show(f < 1 ? 1 : 0);
        const w = eIO(P(lt, sp.tw, sp.te)), v = lerp(sp.v, sp.to, w), arrived = lt >= sp.te;
        if (lt > sp.tw && !arrived) trail.push([sp.v, v, col]);
        const step = lt > sp.tw && !arrived ? hop((lt * 2.6) % 1) * 0.3 : 0;
        putKey(kk, v, { y: step, col: arrived ? col : PAL.cyan, show: eBack(P(lt, sp.tl + 0.6, sp.tl + 0.95)), tagY: 0, ei: 0.45 });
        if (arrived) { kk.b.look(s.S[sp.o].x, s.S[sp.o].z); lit[sp.o] = Math.max(lit[sp.o], eOut(P(lt, sp.te, sp.te + 0.6))); }
      }
      const nodes = s.S.map((sv, i) => ({ v: sv.v, col: sv.col, lit: lit[i] }));
      s.W.trk.paint((i) => territory(i, nodes, (ii) => { for (const [a, b, c] of trail) { const x = ii < a ? ii + 100 : ii; if (x >= a && x <= b) return [c, 2.0]; } return null; }));
      s.S.forEach((sv, i) => { sv.t.blink(lt); sv.t.load(0.8 + 0.6 * pulse(lt, s.spec.find((q) => q.o === i).te, s.spec.find((q) => q.o === i).te + 1.0, 0.2)); });
      // kD：最近的是 S3，但只能顺时针
      const gk = pulse(lt, s.t5 - 0.1, s.t6 - 0.6, 0.25);
      s.ghost.flow(lt * 1.5).draw(eOut(P(lt, s.t5 - 0.1, s.t5 + 0.6))).alpha(gk);
      const [gx, gz] = vp(86, R + 0.2); s.near.g.position.set(gx, Y + 3.0, gz); s.near.show(gk);
      const kd = s.spec[3], vd = lerp(kd.v, kd.to, eIO(P(lt, kd.tw, kd.te)));
      const crossT = kd.tw + (kd.te - kd.tw) * 0.45;
      s.cross.show(pulse(lt, crossT - 0.6, s.t7 + 1.0, 0.25)); s.fl.play(P(lt, crossT - 0.3, crossT + 0.8));
      s.W.ticks.forEach((t) => t.show(1));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.t3 - 0.2, s.t3 + 0.4)) * fadeOut(lt, d) * (1 - pulse(lt, s.t4 - 0.4, s.spec[3].te + 0.2, 0.35)), kdIn = lt > s.spec[3].te;
      H.card(1340, 380, 520, { tag: 'LOOKUP · ILLUSTRATIVE 0–99', title: 'Who owns what', lines: [[`S1 = 20  owns (80, 20]   kA${kdIn ? ' kD' : ''}`, H.COL.cyan], ['S2 = 50  owns (20, 50]   kB', H.COL.indigo], ['S3 = 80  owns (50, 80]   kC', H.COL.amber]], color: H.COL.cyan, a, size: 25 });
    },
  },

  // ───────── 任务二：加入 S4 ─────────
  add: {
    mood: 'action', stage: 'Mission 2 · Scale Out: Add S4',
    build(K) {
      const W = ringWorld(K);
      const S = [server(K.root, 'S1', 20, { seed: 1 }), server(K.root, 'S2', 50, { seed: 2 }), server(K.root, 'S3', 80, { seed: 3 }), server(K.root, 'S4', 65, { seed: 4 })];
      const ks = [['kA', 10, 0, 0], ['kB', 35, 1, 0], ['kC', 60, 2, 0], ['kD', 90, 0, 1]].map(([n, v, o, j]) => ({ n, v, o, j, k: keyBot(K.root, n, v) }));
      const tS4 = K.say('Add S4'), tPos = K.say('at sixty-five'), tPred = K.say('Look counterclockwise'), tS2 = K.say('S2 at fifty'), tRange = K.say('Only the slice'), tMove = K.say('Key sixty moves'), tStill = K.say('Every other key');
      const o4 = orb(K.root, PAL.lime), scout = orb(K.root, PAL.white, 0.3);
      const rL = place(K.root, label('(50, 65]', { size: 0.85, color: '#efffe6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime, font: MONO }));
      const pL = place(K.root, label('Predecessor', { size: 0.66, color: '#ffffff', border: PAL.indigo }));
      const still = ks.filter((q) => q.n !== 'kC').map(() => place(K.root, label('Stays', { size: 0.56, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime })));
      const pk = packet(K.root, PAL.lime);
      return { W, S, ks, o4, scout, rL, pL, still, pk, tS4, tPos, tPred, tS2, tRange, tMove, tStill };
    },
    update(s, lt, d, K) {
      K.cam.orbit([lerp(5.5, 5, P(lt, 0, d)), 1.5, lerp(-1.5, -0.5, P(lt, 0, d))], lerp(14, 4, eIO(P(lt, 0, d))), 52, lerp(53, 50, P(lt, 0, d)), 34);
      K.fx.dof(0.5, 0.26, 1.8);
      s.W.hb.spin(lt); s.W.ticks.forEach((t) => t.show(1));
      const [S1, S2, S3, S4] = s.S;
      const fly = P(lt, s.tS4, s.tPos + 0.1); s.o4.at(arc3(HUBP, [S4.x, Y + 1, S4.z], eIO(fly), 5)).show(fly > 0 && fly < 1 ? 1 : 0);
      S4.rise(eBack(P(lt, s.tPos, s.tPos + 0.7)));
      for (const sv of s.S) sv.t.blink(lt);
      // 前驱侦察：从 65 逆时针跑到 50
      const sc = eIO(P(lt, s.tPred, s.tS2 + 0.1)), sv = lerp(65, 50, sc);
      s.scout.at(ringPt(sv, R, Y + 0.9)).show(lt > s.tPred && lt < s.tS2 + 0.5 ? 1 : 0);
      s.pL.g.position.set(S2.x, Y + S2.h + 4.3, S2.z); s.pL.show(pulse(lt, s.tS2 - 0.1, s.tRange + 1.2, 0.25));
      S2.t.load(0.8 + 0.7 * pulse(lt, s.tS2 - 0.1, s.tS2 + 1.0, 0.2));
      // 区间换主
      const flip = P(lt, s.tRange + 0.2, s.tRange + 1.2), blink = pulse(lt, s.tRange - 0.1, s.tMove + 0.6, 0.2);
      const nodes = [{ v: 20, col: S1.col }, { v: 50, col: S2.col }, { v: 80, col: S3.col }, ...(lt > s.tPos ? [{ v: 65, col: S4.col }] : [])];
      s.W.trk.paint((i) => territory(i, nodes, (ii) => {
        if (lt > s.tPred && lt < s.tS2 + 0.6 && ii <= 65 && ii >= sv) return [PAL.white, 1.6];
        if (ii > 50 && ii <= 65) { if (lt < s.tPos) return null; const c = new THREE.Color(S3.col).lerp(new THREE.Color(S4.col), lt > s.tPos ? eOut(flip) : 0); return [c, 1.05 + blink * (0.9 + 0.5 * Math.sin(lt * 9))]; }
        return null;
      }));
      const [rx, rz] = vp(57.5, R - 3.4); s.rL.g.position.set(rx, Y + 1.2, rz); s.rL.show(eOut(P(lt, s.tRange - 0.2, s.tRange + 0.3)) * fadeOut(lt, d));
      // key：kC 搬家，其他不动
      const mv = P(lt, s.tMove + 0.4, s.tMove + 1.5);
      let si = 0;
      for (const q of s.ks) {
        const sv0 = s.S[q.o];
        if (q.n === 'kC') {
          const a = ringPt(slotV(80, 0)), b = ringPt(slotV(65, 0)), pp = arc3(a, b, eIO(mv), 3.6);
          const col = mv >= 1 ? S4.col : S3.col;
          q.k.b.at(...pp).look(...(mv > 0 && mv < 1 ? [b[0], b[2]] : mv >= 1 ? [S4.x, S4.z] : [S3.x, S3.z])).tint(col, 0.45).squash(mv >= 1 && mv < 1.06 ? 0.75 : 1).show(1);
          q.k.lb.g.position.set(pp[0], pp[1] + 1.5, pp[2]); q.k.lb.show(1);
          s.pk.at([lerp(S3.x, S4.x, eIO(mv)), Y + S3.h * 0.6 + hop(mv) * 3, lerp(S3.z, S4.z, eIO(mv))]).show(mv > 0 && mv < 1 ? 1 : 0);
          continue;
        }
        const v = slotV(sv0.v, q.j);
        putKey(q.k, v, { col: sv0.col, ei: 0.45 }); q.k.b.look(sv0.x, sv0.z);
        const l = s.still[si++], [x, zz] = vp(v, R); l.g.position.set(x, Y + 3.0, zz); l.show(pulse(lt, s.tStill - 0.1, d - 0.3, 0.25)); q.k.lb.show(1 - pulse(lt, s.tStill - 0.1, d - 0.3, 0.25));
      }
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tRange - 0.2, s.tRange + 0.4)) * fadeOut(lt, d);
      H.card(1340, 400, 520, { tag: 'ADD S4 = 65', title: 'Only a small move', lines: ['Predecessor: S2 = 50', ['(50, 65]  S3 → S4', H.COL.lime], ['Only kC moves, others stay', H.COL.mute]], color: H.COL.lime, a, size: 25 });
    },
  },

  // ───────── 任务二：移除 S2 ─────────
  remove: {
    mood: 'calm', stage: 'Mission 2 · Scale In: Remove S2',
    build(K) {
      const W = ringWorld(K);
      const S = [server(K.root, 'S1', 20, { seed: 1 }), server(K.root, 'S2', 50, { seed: 2 }), server(K.root, 'S3', 80, { seed: 3 }), server(K.root, 'S4', 65, { seed: 4 })];
      const ks = [['kA', 10, 0, 0], ['kB', 35, 1, 0], ['kC', 60, 3, 0], ['kD', 90, 0, 1]].map(([n, v, o, j]) => ({ n, v, o, j, k: keyBot(K.root, n, v) }));
      const tRm = K.say('Remove S2'), tSeg = K.say('Its whole range'), tNext = K.say('goes to the next server'), tOther = K.say('No other range'), tRule = K.say('Remember the rule'), tCw = K.say('to find the owner'), tPre = K.say('To find the affected range');
      const dust = place(K.root, burst({ color: PAL.indigo, n: 34, spread: 3.2, up: 2.4 }), S[1].x, Y + 0.5, S[1].z);
      const rL = place(K.root, label('(20, 50]', { size: 0.85, color: '#ffffff', bg: 'rgba(14,16,44,0.9)', border: PAL.indigo, font: MONO }));
      const cw = beam(Array.from({ length: 61 }, (_, i) => { const [x, z] = vp(i * (100 / 60), R - 1.15); return [x, Y + 0.45, z]; }), { color: PAL.white, r: 0.05, k: 1.6, dash: 60, closed: false }); K.root.add(cw.g);
      return { W, S, ks, dust, rL, cw, tRm, tSeg, tNext, tOther, tRule, tCw, tPre };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(4.5, 5, p), 1.5, lerp(-1, 0, p)], lerp(-12, -2, p), lerp(52, 56, p), lerp(53, 54, p), 34);
      K.fx.dof(0.5, 0.26, 1.8);
      s.W.hb.spin(lt); s.W.ticks.forEach((t) => t.show(1));
      const [S1, S2, S3, S4] = s.S;
      const sink = eIn(P(lt, s.tRm, s.tRm + 0.9));
      S2.rise(1 - sink); s.dust.play(P(lt, s.tRm + 0.1, s.tRm + 1.2));
      for (const sv of s.S) sv.t.blink(lt);
      const sweep = P(lt, s.tNext, s.tNext + 1.2), hi = pulse(lt, s.tSeg - 0.1, s.tNext + 1.6, 0.2);
      const nodes = [{ v: 20, col: S1.col }, { v: 65, col: S4.col }, { v: 80, col: S3.col }, ...(sink < 1 ? [{ v: 50, col: S2.col }] : [])];
      s.W.trk.paint((i) => territory(i, nodes, (ii) => {
        if (ii > 20 && ii <= 50) { const done = (ii - 20) / 30 <= sweep; const c = done ? S4.col : S2.col; return [c, 1.05 + hi * (0.8 + 0.5 * Math.sin(lt * 9))]; }
        return null;
      }));
      const [rx, rz] = vp(35, R - 2.4); s.rL.g.position.set(rx, Y + 1.2, rz); s.rL.set(lt > s.tNext + 0.6 ? '(20, 50] → S4' : '(20, 50]', lt > s.tNext + 0.6 ? '#efffe6' : '#ffffff'); s.rL.show(eOut(P(lt, s.tSeg - 0.2, s.tSeg + 0.3)) * fadeOut(lt, d));
      const wk = eIO(P(lt, s.tNext + 0.2, s.tNext + 2.0));
      for (const q of s.ks) {
        if (q.n === 'kB') {
          const v = lerp(slotV(50, 0), slotV(65, 1), wk), moving = wk > 0 && wk < 1;
          putKey(q.k, v, { y: moving ? hop((lt * 2.6) % 1) * 0.3 : 0, col: wk >= 1 ? S4.col : S2.col, ei: 0.45 });
          if (!moving) q.k.b.look(...(wk >= 1 ? [S4.x, S4.z] : [S2.x, S2.z]));
          continue;
        }
        const sv0 = s.S[q.o], v = slotV(sv0.v, q.j); putKey(q.k, v, { col: sv0.col, ei: 0.45 }); q.k.b.look(sv0.x, sv0.z);
      }
      s.cw.flow(lt * 2.0).draw(eOut(P(lt, s.tCw - 0.3, s.tCw + 0.9))).alpha(0.9 * fadeOut(lt, d) * (lt > s.tCw - 0.3 ? 1 : 0));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tSeg - 0.2, s.tSeg + 0.4)) * fadeOut(lt, d);
      H.card(1340, 380, 520, { tag: 'REMOVE S2 = 50', title: 'Whole range to successor', lines: [['(20, 50] → S4', H.COL.lime], ['Other ranges untouched', H.COL.mute]], color: H.COL.indigo, a, size: 25 });
      const b = eOut(P(lt, s.tRule - 0.2, s.tRule + 0.4)) * fadeOut(lt, d);
      const l1 = eOut(P(lt, s.tCw - 0.1, s.tCw + 0.3)), l2 = eOut(P(lt, s.tPre - 0.1, s.tPre + 0.3));
      H.card(1340, 620, 520, { tag: 'RULE', title: 'The rule', lines: [[l1 > 0.5 ? 'Owner: go clockwise' : ' ', H.COL.ink], [l2 > 0.5 ? 'Affected range: predecessor' : ' ', H.COL.amber]], color: H.COL.amber, a: b, size: 27 });
    },
  },

  // ───────── 首领：地盘不均 ─────────
  skew: {
    mood: 'boss', stage: 'Boss · Uneven Turf',
    build(K) {
      const W = ringWorld(K);
      const S = [server(K.root, 'S1', 30, { seed: 11 }), server(K.root, 'S2', 46, { seed: 12 }), server(K.root, 'S3', 58, { seed: 13 })];
      const tPos = K.say('Server positions come from hashing'), tGap = K.say('the gaps are uneven'), tCrowd = K.say('These three are bunched'), tBig = K.say('S1 owns most of the ring'), tKey = K.say('Uneven slices mean uneven keys'), tLoad = K.say('all the pressure lands');
      const orbs = S.map((sv) => orb(K.root, sv.col));
      const KV = Array.from({ length: 30 }, (_, i) => 1.5 + i * 3.33);
      const dots = KV.map(() => place(K.root, bit({ color: PAL.cyan, scale: 0.5 })));
      const gaps = [[38, '16'], [55, '12'], [94, '72']].map(([v, t]) => { const [x, z] = vp(v, R - 4.0); return place(K.root, label(t, { size: 0.75, color: '#ffffff', bg: 'rgba(14,16,44,0.85)', border: PAL.indigo, font: MONO }), x, Y + 1.0, z); });
      return { W, S, orbs, KV, dots, gaps, tPos, tGap, tCrowd, tBig, tKey, tLoad, nodes: S.map((sv) => ({ v: sv.v, col: sv.col, sv })) };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.4 + 0.1 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d)), c = eIO(P(lt, s.tCrowd - 0.4, s.tCrowd + 1.0)) * (1 - eIO(P(lt, s.tKey - 0.6, s.tKey + 0.8)));
      K.cam.orbit([lerp(5, 4.5, p) - c * 7, 1.5, lerp(0.5, 1, p) - c * 6], lerp(4, -6, p), lerp(54, 58, p), lerp(56, 58, p) - c * 16, 34);
      K.fx.dof(0.5, 0.26, 1.8);
      s.W.hb.spin(lt); s.W.ticks.forEach((t) => t.show(1));
      s.S.forEach((sv, i) => {
        const t0 = s.tPos + i * 0.4, kf = P(lt, t0, t0 + 0.8);
        s.orbs[i].at(arc3(HUBP, [sv.x, Y + 1, sv.z], eIO(kf), 4.5)).show(kf > 0 && kf < 1 ? 1 : 0);
        sv.rise(eBack(P(lt, t0 + 0.75, t0 + 1.4))); sv.t.blink(lt);
      });
      const heat = eOut(P(lt, s.tLoad - 0.3, s.tLoad + 0.8));
      s.S[0].heat(heat); K.cam.shake(0.18 * pulse(lt, s.tLoad, s.tLoad + 1.2, 0.2));
      const big = pulse(lt, s.tBig - 0.1, s.tKey + 0.2, 0.25);
      const lit = eOut(P(lt, s.tGap - 0.2, s.tGap + 0.6));
      const nodes = s.nodes.map((n) => ({ v: n.v, col: n.col, lit: lt > s.tPos + 1.6 ? lit : 0 }));
      s.W.trk.paint((i) => territory(i, nodes, (ii, n) => (n.v === 30 && big > 0 ? [new THREE.Color(PAL.cyan).lerp(new THREE.Color(PAL.red), heat * 0.6), 1.05 + big * (0.7 + 0.5 * Math.sin(lt * 8))] : null)));
      s.gaps.forEach((g, i) => g.show(pulse(lt, s.tGap + i * 0.25, s.tKey + 0.5, 0.25)));
      s.dots.forEach((b, i) => {
        const v = s.KV[i], t0 = s.tKey - 0.4 + i * 0.05, f = P(lt, t0, t0 + 0.55), [x, z] = vp(v, R);
        const own = owner(Math.ceil(v), s.nodes);
        b.at(x, Y + 0.32 + (1 - eIn(f)) * 7, z).face(th(v)).tint(f >= 1 ? own.col : PAL.cyan, 0.5).squash(f >= 1 && f < 1.1 ? 0.7 : 1).show(f > 0 ? 1 : 0);
      });
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tKey + 0.6, s.tKey + 1.2)) * fadeOut(lt, d);
      if (a <= 0.003) return;
      H.panel(1340, 400, 520, 250, { a, accent: H.COL.red });
      H.txt('KEYS · ILLUSTRATIVE', 1364, 440, { size: 20, weight: 800, f: H.DISP, color: H.COL.red, ls: 3, a });
      [['S1', 22, H.COL.cyan], ['S2', 5, H.COL.indigo], ['S3', 3, H.COL.amber]].forEach(([n, c, col], i) => {
        H.statBar(1364, 498 + i * 52, 380, n, (c / 30) * countUp(lt, s.tKey + 0.8, s.tKey + 1.8, 0, 100) / 100, { color: i === 0 ? H.COL.red : col, a, size: 24 });
        H.txt(`${c} keys`, 1836, 498 + i * 52, { size: 24, color: H.COL.ink, align: 'right', a });
      });
    },
  },

  // ───────── 装备：虚拟节点 ─────────
  vnode: {
    mood: 'action', stage: 'Item · Virtual Nodes',
    build(K) {
      const W = ringWorld(K, { machine: false });
      const PT = [[-2.1, 1.5], [2.1, 1.5], [0, -2.1]];
      const S = ['S1', 'S2', 'S3'].map((n, i) => server(K.root, n, 0, { seed: 11 + i, h: 4.2, w: 1.8, at: PT[i] }));
      S.forEach((sv) => { sv.t.g.rotation.y = 0; });
      const VN = [[30, 0], [46, 1], [58, 2], [3, 1], [9, 2], [16, 0], [23, 1], [37, 2], [52, 0], [64, 1], [71, 0], [78, 2], [84, 1], [90, 0], [96, 2]];
      const tV = K.say('takes many spots on the ring'), tCut = K.say('Big slices are cut'), tStd = K.say('the more virtual nodes'), tCap = K.say('Bigger machines can take more'), tCost = K.say('But not too many');
      const vt = VN.map((_, i) => (i < 3 ? -9 : tV + 0.1 + (i - 3) * 0.24));
      const py = VN.map(([v, o]) => pylon(K.root, S[o].col));
      const links = VN.map(([v, o]) => { const [x, z] = vp(v, RP); const a = [S[o].x, Y + 4.6, S[o].z], b = [x, Y + 1.9, z]; const m = [(a[0] + b[0]) / 2, Y + 6.5, (a[2] + b[2]) / 2]; const bm = beam([a, m, b], { color: S[o].col, r: 0.05, k: 1.6, dash: 10, segs: 60 }); K.root.add(bm.g); return bm; });
      const orbs = VN.map(([, o]) => orb(K.root, S[o].col, 0.3));
      const KV = Array.from({ length: 30 }, (_, i) => 1.5 + i * 3.33);
      const dots = KV.map(() => place(K.root, bit({ color: PAL.cyan, scale: 0.5 })));
      const hubL = place(K.root, label('Physical servers', { size: 0.6, color: '#dcdaff', bg: 'rgba(14,16,44,0.75)' }), 0, Y + 0.3, 4.1);
      return { W, S, VN, vt, py, links, orbs, KV, dots, hubL, tV, tCut, tStd, tCap, tCost };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(5, 5.4, p), 1.5, lerp(0.8, 1.2, p)], lerp(-10, 8, p), lerp(56, 52, p), lerp(56, 54, p), 34);
      K.fx.dof(0.5, 0.28, 1.6);
      s.W.ticks.forEach((t) => t.show(1));
      for (const sv of s.S) { sv.t.blink(lt); sv.heat(0); }
      s.S[0].heat(0.8 * (1 - eOut(P(lt, s.tV, s.tCut + 0.6))));
      const live = [];
      s.VN.forEach(([v, o], i) => {
        const t0 = s.vt[i], f = P(lt, t0, t0 + 0.8), [x, z] = vp(v, RP), from = [s.S[o].x, Y + 4.6, s.S[o].z];
        s.orbs[i].at(arc3(from, [x, Y + 1.8, z], eIO(f), 5)).show(f > 0 && f < 1 ? 1 : 0);
        const land = eBack(P(lt, t0 + 0.75, t0 + 1.15));
        s.py[i].at(x, Y, z).show(land);
        s.links[i].flow(lt).draw(eOut(f)).alpha(i < 3 ? 0.22 : lerp(0.9, 0.22, P(lt, t0 + 0.8, t0 + 1.8)));
        if (land > 0.5) live.push({ v, col: s.S[o].col, o });
      });
      s.W.trk.paint((i) => territory(i, live));
      s.dots.forEach((b, i) => { const v = s.KV[i], [x, z] = vp(v, R), n = owner(Math.ceil(v), live); b.at(x, Y + 0.32, z).face(th(v)).tint(n.col, 0.5).show(1); });
      s.cnt = [0, 0, 0]; s.KV.forEach((v) => s.cnt[owner(Math.ceil(v), live).o]++);
      s.share = [0, 0, 0]; for (let i = 0; i < 100; i++) s.share[owner(i, live).o]++;
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, 0.8, 1.4)) * fadeOut(lt, d);
      if (a > 0.003) {
        H.panel(1340, 380, 520, 250, { a, accent: H.COL.cyan });
        H.txt('TURF SHARE · ILLUSTRATIVE', 1364, 420, { size: 20, weight: 800, f: H.DISP, color: H.COL.cyan, ls: 3, a });
        [['S1', H.COL.cyan], ['S2', H.COL.indigo], ['S3', H.COL.amber]].forEach(([n, col], i) => {
          H.statBar(1364, 478 + i * 52, 380, n, s.share[i] / 100, { color: col, a, size: 24 });
          H.txt(`${s.share[i]}%`, 1836, 478 + i * 52, { size: 24, color: H.COL.ink, align: 'right', a });
        });
      }
      const b = eOut(P(lt, s.tStd - 0.2, s.tStd + 0.4)) * fadeOut(lt, d);
      const L = [['More vnodes, smaller std dev', H.COL.ink, s.tStd], ['Bigger machine, more vnodes', H.COL.ink, s.tCap], ['Too many: bigger routing table', H.COL.amber, s.tCost]];
      H.card(1340, 660, 520, { tag: 'VIRTUAL NODES', title: 'Finer cuts, even split', lines: L.map(([t, c, t0]) => [lt > t0 - 0.2 ? t : ' ', c]), color: H.COL.cyan, a: b, size: 23 });
    },
  },

  // ───────── 首领：热门 key ─────────
  hot: {
    mood: 'boss', stage: 'Boss · The Hot Key',
    build(K) {
      const W = ringWorld(K, { machine: false });
      const PT = [[-2.1, 1.5], [2.1, 1.5], [0, -2.1]];
      const S = ['S1', 'S2', 'S3'].map((n, i) => server(K.root, n, 0, { seed: 11 + i, h: 4.2, w: 1.8, at: PT[i] }));
      S.forEach((sv) => { sv.t.g.rotation.y = 0; });
      const VN = [[30, 0], [46, 1], [58, 2], [3, 1], [9, 2], [16, 0], [23, 1], [37, 2], [52, 0], [64, 1], [71, 0], [78, 2], [84, 1], [90, 0], [96, 2]];
      const VX = [[6, 0], [12, 1], [19, 2], [27, 2], [34, 1], [41, 0], [49, 2], [55, 1], [68, 2], [75, 1], [81, 0], [93, 1]];
      const tK = K.say('Say ten million keys'), tHalf = K.say('gets half of all requests'), tMore = K.say('No matter how many virtual nodes'), tOne = K.say('it still lands on one machine'), tFix = K.say('copy read-only hot data'), tMerge = K.say('merge requests'), tSplit = K.say('split hot counters');
      const py = [...VN, ...VX].map(([, o]) => pylon(K.root, S[o].col));
      const KV = Array.from({ length: 30 }, (_, i) => 1.5 + i * 3.33).filter((v) => Math.abs(v - 61) > 2);
      const dots = KV.map(() => place(K.root, bit({ color: PAL.cyan, scale: 0.5 })));
      const HV = 61, [hx, hz] = vp(HV, R);
      const hk = place(K.root, bit({ color: PAL.white, scale: 1.45 }));
      const hl = place(K.root, label('Hot key', { size: 0.75, color: '#ffffff', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), hx, Y + 3.4, hz);
      const flame = halo(PAL.red, 6, 1.0); flame.position.set(hx, Y + 1.0, hz); K.root.add(flame);
      const reqs = Array.from({ length: 22 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.55 })));
      const routes = S.map((sv) => { const a = [hx, Y + 1.6, hz], b = [sv.x, Y + 4.4, sv.z], m = [(a[0] + b[0]) / 2, Y + 7.5, (a[2] + b[2]) / 2]; const bm = beam([a, m, b], { color: PAL.white, r: 0.12, k: 2.0, dash: 9, segs: 80 }); K.root.add(bm.g); return bm; });
      const copies = [0, 2].map(() => orb(K.root, PAL.white, 0.36));
      const one = place(K.root, label('Still only S2', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), S[1].x + 1.2, Y + 9.2, S[1].z);
      return { W, S, VN, VX, py, KV, dots, HV, hx, hz, hk, hl, flame, reqs, routes, copies, one, tK, tHalf, tMore, tOne, tFix, tMerge, tSplit };
    },
    update(s, lt, d, K) {
      const fixK = eOut(P(lt, s.tFix + 0.4, s.tFix + 1.8));
      K.fx.mood(0xff2244, (0.45 + 0.1 * Math.sin(lt * 2)) * (1 - fixK));
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(6.5, 6.0, p), 1.5, lerp(-1.5, -1, p)], lerp(18, 6, p), lerp(46, 50, p), lerp(48, 50, p), 34);
      K.fx.dof(0.5, 0.28, 1.6);
      s.W.ticks.forEach((t) => t.show(1));
      const nodes = [];
      [...s.VN, ...s.VX].forEach(([v, o], i) => {
        const extra = i >= s.VN.length, t0 = extra ? s.tMore + (i - s.VN.length) * 0.1 : -9, [x, z] = vp(v, RP);
        const sh = extra ? eBack(P(lt, t0, t0 + 0.4)) * 0.8 : 1;
        s.py[i].at(x, Y, z).show(sh); if (sh > 0.4) nodes.push({ v, col: s.S[o].col, o });
      });
      s.W.trk.paint((i) => territory(i, nodes, (ii) => (Math.abs(ii - s.HV) < 1.5 ? [PAL.white, 1.6] : null)));
      s.dots.forEach((b, i) => { const v = s.KV[i], [x, z] = vp(v, R); b.at(x, Y + 0.32, z).face(th(v)).tint(owner(Math.ceil(v), nodes).col, 0.5).show(1); });
      const on = eOut(P(lt, s.tHalf - 0.6, s.tHalf + 0.2));
      s.hk.at(s.hx, Y + 0.32 + hop((lt * 1.2) % 1) * 0.15, s.hz).look(0, 0).tint(PAL.white, 0.6 + 0.4 * on).show(eBack(P(lt, s.tK - 0.4, s.tK + 0.2)));
      s.hl.show(eOut(P(lt, s.tK, s.tK + 0.4)));
      s.flame.visible = on * (1 - fixK) > 0.02; s.flame.material.opacity = on * (1 - fixK) * (0.7 + 0.3 * Math.sin(lt * 7));
      // 请求雨：从外圈落到热门 key 上
      s.reqs.forEach((b, i) => {
        const per = 1.6, t0 = s.tHalf - 0.6 + (i / s.reqs.length) * per, k = lt - t0;
        if (k < 0) { b.show(0); return; }
        const ph = (k % per) / per, a = th(s.HV) + (rnd(i) - 0.5) * 0.6, r0 = R + 9 + rnd(i + 3) * 4;
        const from = [-r0 * Math.sin(a), Y + 5 + rnd(i + 7) * 3, r0 * Math.cos(a)], to = [s.hx, Y + 1.0, s.hz];
        const pp = arc3(from, to, eIn(ph), 1.5);
        b.at(...pp).look(to[0], to[2]).tint(PAL.cyan, 0.5).show((ph < 0.92 ? 1 : 0) * eOut(P(k, 0, 0.3)));
      });
      // 路由：先全走 S2；复制后三台分担
      s.routes.forEach((r, i) => r.flow(lt * 2).draw(i === 1 ? on : eOut(P(lt, s.tFix + 0.9, s.tFix + 1.6))).alpha(i === 1 ? 1 : 1));
      const st = s.S.map((_, i) => (i === 1 ? on * lerp(1, 0.25, fixK) : 0));
      s.S.forEach((sv, i) => { sv.heat(st[i]); sv.t.blink(lt); sv.t.load(0.7 + 0.3 * (i === 1 ? on : fixK)); });
      K.cam.shake(0.15 * pulse(lt, s.tHalf, s.tHalf + 1.2, 0.2));
      s.copies.forEach((c, j) => { const tgt = s.S[j === 0 ? 0 : 2], f = P(lt, s.tFix + 0.2, s.tFix + 1.0); c.at(arc3([s.S[1].x, Y + 4.6, s.S[1].z], [tgt.x, Y + 4.6, tgt.z], eIO(f), 2.5)).show(f > 0 && f < 1 ? 1 : 0); });
      s.one.show(pulse(lt, s.tOne - 0.2, s.tFix + 0.2, 0.25));
      s.load = [lerp(0.17, 0.33, fixK) * on + (1 - on) * 0.33, lerp(0.67, 0.34, fixK) * on + (1 - on) * 0.34, lerp(0.16, 0.33, fixK) * on + (1 - on) * 0.33];
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tK - 0.2, s.tK + 0.4)) * fadeOut(lt, d);
      if (a > 0.003) {
        H.panel(1340, 380, 520, 250, { a, accent: H.COL.red });
        H.txt('REQUEST LOAD · ILLUSTRATIVE', 1364, 420, { size: 20, weight: 800, f: H.DISP, color: H.COL.red, ls: 3, a });
        [['S1', H.COL.cyan], ['S2', H.COL.indigo], ['S3', H.COL.amber]].forEach(([n, col], i) => {
          const v = s.load[i];
          H.statBar(1364, 478 + i * 52, 380, n, v, { color: v > 0.5 ? H.COL.red : col, a, size: 24 });
          H.txt(`${Math.round(v * 100)}%`, 1836, 478 + i * 52, { size: 24, color: H.COL.ink, align: 'right', a });
        });
      }
      const b = eOut(P(lt, s.tFix - 0.2, s.tFix + 0.4)) * fadeOut(lt, d);
      const L = [['Replicate read-only hot data', H.COL.lime, s.tFix], ['Merge requests on a miss', H.COL.ink, s.tMerge], ['Split hot counters', H.COL.ink, s.tSplit]];
      H.card(1340, 660, 520, { tag: 'HOT KEY', title: 'Vnodes can\'t split it', lines: L.map(([t, c, t0]) => [lt > t0 - 0.2 ? t : ' ', c]), color: H.COL.amber, a: b, size: 24 });
    },
  },

  // ───────── 落地提醒 ─────────
  deploy: {
    mood: 'calm', stage: 'Before You Ship',
    build(K) {
      const W = ringWorld(K);
      const S = [server(K.root, 'S1', 20, { seed: 1 }), server(K.root, 'S2', 50, { seed: 2 }), server(K.root, 'S3', 80, { seed: 3 }), server(K.root, 'S4', 65, { seed: 4 })];
      const ks = [['kA', 10, 0, 0], ['kB', 35, 1, 0], ['kC', 60, 2, 0], ['kD', 90, 0, 1]].map(([n, v, o, j]) => ({ n, v, o, j, k: keyBot(K.root, n, v) }));
      const tCopy = K.say('copies'), tRate = K.say('throttles'), tCheck = K.say('verifies'), tRoute = K.say('then switches routing'), tCli = K.say('every client needs the same node list'), tDiff = K.say('or one key gets sent');
      const GV = 72.5, gt = gate({ w: 2.4, h: 1.8, bars: 3, color: PAL.amber }), [gx, gz] = vp(GV, R); gt.g.position.set(gx, Y, gz); gt.g.rotation.y = Math.PI - th(GV) + Math.PI / 2; K.root.add(gt.g);
      const pk = Array.from({ length: 6 }, () => packet(K.root, PAL.amber));
      const ok = place(K.root, label('✓ Verified', { size: 0.66, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), S[3].x, Y + S[3].h + 4.4, S[3].z);
      const rate = place(K.root, label('Throttle', { size: 0.6, color: '#fff3d6', bg: 'rgba(50,36,8,0.88)', border: PAL.amber }), gx, Y + 3.2, gz);
      const cl = [place(K.root, bit({ color: PAL.cyan, scale: 0.9 })), place(K.root, bit({ color: PAL.cyan, scale: 0.9 }))];
      const clp = [[2.2, Y, 1.6], [-0.6, Y, -2.6]];
      const cll = [place(K.root, label('Node list v8', { size: 0.58, color: '#e6ffd6', bg: 'rgba(14,16,44,0.85)', border: PAL.lime, font: SANS })), place(K.root, label('Node list v7 · stale', { size: 0.58, color: '#ffd1d6', bg: 'rgba(14,16,44,0.85)', border: PAL.red, font: SANS }))];
      const tgt = [S[3], S[2]].map((sv) => [sv.x, Y + 2.2, sv.z]);
      const shots = clp.map((c, i) => { const a = [c[0], Y + 1.2, c[2]], b = tgt[i], m = [(a[0] + b[0]) / 2, Y + 5.5, (a[2] + b[2]) / 2]; const bm = beam([a, m, b], { color: i ? PAL.red : PAL.lime, r: 0.09, k: 2.2, dash: 8, segs: 80 }); K.root.add(bm.g); return bm; });
      const two = place(K.root, label('One key, two servers', { size: 0.66, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 0, 0, 0);
      return { W, S, ks, GV, gt, pk, ok, rate, cl, clp, cll, shots, two, tCopy, tRate, tCheck, tRoute, tCli, tDiff };
    },
    update(s, lt, d, K) {
      const z = eIO(P(lt, s.tCli - 0.8, s.tCli + 0.8));
      K.cam.orbit([lerp(7, 5, z), 1.5, lerp(-1.5, -0.5, z)], lerp(20, 8, z) + P(lt, 0, d) * 3, lerp(48, 52, z), lerp(42, 51, z), 34);
      K.fx.dof(0.5, 0.28, 1.6);
      s.W.hb.spin(lt); s.W.ticks.forEach((t) => t.show(1));
      const [S1, S2, S3, S4] = s.S;
      for (const sv of s.S) sv.t.blink(lt);
      // 复制 + 限速：数据包从 S3 沿环逆时针送到 S4，过闸一个一个放
      let gOpen = 0;
      s.pk.forEach((pk, i) => {
        const t0 = s.tCopy + 0.1 + i * 0.5, k = P(lt, t0, t0 + 2.2), v = lerp(79, 66, k);
        pk.at(ringPt(v, R, Y + 0.95 + Math.sin(k * Math.PI) * 0.2)).show(k > 0 && k < 1 ? 1 : 0);
        if (Math.abs(v - s.GV) < 1.2 && k > 0 && k < 1) gOpen = 1;
      });
      s.gt.open(gOpen * 0.85).lamp(gOpen ? PAL.lime : PAL.amber);
      s.rate.show(pulse(lt, s.tRate - 0.2, s.tRoute + 0.8, 0.25));
      s.ok.show(pulse(lt, s.tCheck - 0.1, s.tCli + 0.6, 0.25)); S4.t.load(0.7 + 0.6 * pulse(lt, s.tCheck - 0.1, s.tCheck + 1.0, 0.2));
      // 切换路由：(50,65] 归 S4，kC 跳过去
      const sw = P(lt, s.tRoute + 0.1, s.tRoute + 0.9);
      const nodes = [{ v: 20, col: S1.col }, { v: 50, col: S2.col }, { v: 80, col: S3.col }, { v: 65, col: S4.col }];
      s.W.trk.paint((i) => territory(i, nodes, (ii) => (ii > 50 && ii <= 65 ? (sw < 1 ? [new THREE.Color(S3.col).lerp(new THREE.Color(S4.col), eOut(sw)), 1.05 + pulse(lt, s.tCopy, s.tRoute + 1.0, 0.3) * 0.5 * (1 + Math.sin(lt * 6))] : null) : null)));
      const mv = P(lt, s.tRoute + 0.2, s.tRoute + 1.2);
      for (const q of s.ks) {
        if (q.n === 'kC') {
          const a = ringPt(slotV(80, 0)), b = ringPt(slotV(65, 0)), pp = arc3(a, b, eIO(mv), 3.2);
          q.k.b.at(...pp).look(...(mv > 0 && mv < 1 ? [b[0], b[2]] : mv >= 1 ? [S4.x, S4.z] : [S3.x, S3.z])).tint(mv >= 1 ? S4.col : S3.col, 0.45).show(1);
          q.k.lb.g.position.set(pp[0], pp[1] + 1.5, pp[2]); q.k.lb.show(1);
          continue;
        }
        const sv0 = s.S[q.o], v = slotV(sv0.v, q.j); putKey(q.k, v, { col: sv0.col, ei: 0.45 }); q.k.b.look(sv0.x, sv0.z);
      }
      // 客户端节点表不一致
      const ca = eBack(P(lt, s.tCli - 0.2, s.tCli + 0.3));
      s.cl.forEach((b, i) => { const c = s.clp[i]; b.at(c[0], c[1] + hop((lt * 1.3 + i * 0.5) % 1) * 0.1, c[2]).look(s.S[i ? 2 : 3].x, s.S[i ? 2 : 3].z).tint(PAL.cyan, 0.45).show(ca); s.cll[i].g.position.set(c[0], Y + 2.1 + i * 0.0, c[2]); s.cll[i].show(eOut(P(lt, s.tCli, s.tCli + 0.4))); });
      s.shots.forEach((bm, i) => bm.flow(lt * 2).draw(eOut(P(lt, s.tDiff - 0.1 + i * 0.3, s.tDiff + 0.6 + i * 0.3))));
      s.two.g.position.set(1.5, Y + 0.6, 5.2); s.two.show(eOut(P(lt, s.tDiff + 0.8, s.tDiff + 1.3)));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tCopy - 0.6, s.tCopy)) * fadeOut(lt, d);
      if (a <= 0.003) return;
      const st = [['Copy the data', s.tCopy], ['Throttle', s.tRate], ['Verify', s.tCheck], ['Switch routing', s.tRoute]];
      H.panel(1340, 380, 520, 268, { a, accent: H.COL.amber });
      H.txt('MIGRATION · THE RING WON\'T MOVE DATA', 1364, 420, { size: 20, weight: 800, f: H.DISP, color: H.COL.amber, ls: 2, a });
      st.forEach(([t, t0], i) => {
        const on = eOut(P(lt, t0 - 0.2, t0 + 0.3));
        H.txt(`${i + 1}`, 1384, 474 + i * 48, { size: 26, weight: 800, f: H.MONO, color: on > 0.5 ? H.COL.lime : H.COL.dim, a });
        H.txt(t, 1424, 474 + i * 48, { size: 26, weight: 700, color: on > 0.5 ? H.COL.ink : H.COL.dim, a, glow: on * 10, glowC: H.COL.lime });
      });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const W = ringWorld(K);
      const S = [server(K.root, 'S1', 20, { seed: 1 }), server(K.root, 'S3', 80, { seed: 3 }), server(K.root, 'S4', 65, { seed: 4 })];
      S.forEach((sv) => sv.lb.show(0));
      const nodes = S.map((sv) => ({ v: sv.v, col: sv.col }));
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      const ks = Array.from({ length: 12 }, () => keyBot(K.root, '', 0, { tag: false, scale: 0.8 }));
      K.meta.stars[0].at = K.say('Ring:', -0.3); K.meta.stars[1].at = K.say('Clockwise:', -0.3); K.meta.stars[2].at = K.say('Virtual nodes:', -0.3);
      return { W, S, nodes, fw, ks };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([0, lerp(2, 5, p), 0], lerp(-20, 20, p), lerp(40, 48, p), lerp(46, 58, p), 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.W.hb.spin(lt); s.W.ticks.forEach((t) => t.show(0));
      for (const sv of s.S) { sv.t.blink(lt); sv.lb.show(0); }
      s.W.trk.paint((i) => territory(i, s.nodes, (ii) => [new THREE.Color(owner(ii, s.nodes).col), 1.0 + 0.5 * Math.max(0, Math.sin(ii * 0.25 - lt * 5))]));
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15, a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 4).play(P(lt, t0, t0 + 1.8)); });
      s.ks.forEach((k, i) => { const v = i * 8.33 + lt * 5; putKey(k, v, { y: hop((lt * 1.8 + i * 0.13) % 1) * 0.5, col: owner(Math.ceil(wrap(v)) % 100, s.nodes).col, ei: 0.5 }); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍 ─────────
scenes.mod.cues = (K, s) => [...s.sched.map((t, i) => [HASH[i] === 17 ? s.tGo + 0.85 : t + 1.15, 'pop', 0.4]), [s.tCalc, 'tick', 0.6]];
scenes.rehash.cues = (K, s) => [[s.tN, 'rise'], [s.tN5, 'clink', 0.7], ...s.mt.filter((_, i) => s.moved[i]).map((t) => [t + 0.85, 'jump', 0.35]), [s.tMiss + 0.2, 'deny', 0.7], [s.tDB, 'rain', 0.7], [s.tPeak, 'impact']];
scenes.ring.cues = (K, s) => [[s.tLine - 0.3, 'whoosh', 0.6], [s.tJoin, 'rise', 0.7], [s.tRing, 'lock', 0.8], ...s.sT.map((t) => [t + 0.9, 'drop', 0.5])];
scenes.lookup.cues = (K, s) => [...s.spec.map((sp) => [sp.tl, 'packet', 0.4]), ...s.spec.map((sp) => [sp.te, 'pass', 0.5]), [s.t5, 'deny', 0.5]];
scenes.add.cues = (K, s) => [[s.tS4, 'packet', 0.5], [s.tPos, 'rise', 0.7], [s.tPred, 'ff', 0.5], [s.tRange + 0.2, 'chime', 0.6], [s.tMove + 0.4, 'jump', 0.6], [s.tMove + 1.5, 'pass', 0.5]];
scenes.remove.cues = (K, s) => [[s.tRm, 'drop', 0.8], [s.tNext, 'reset', 0.6], [s.tNext + 2.0, 'pass', 0.5], [s.tCw, 'select', 0.6], [s.tPre, 'select', 0.6]];
scenes.skew.cues = (K, s) => [...[0, 1, 2].map((i) => [s.tPos + 0.75 + i * 0.4, 'drop', 0.5]), [s.tKey - 0.1, 'rain', 0.7], [s.tLoad, 'impact', 0.8]];
scenes.vnode.cues = (K, s) => [...s.vt.slice(3).map((t) => [t + 0.8, 'pop', 0.35]), [s.tStd, 'chime', 0.5]];
scenes.hot.cues = (K, s) => [[s.tHalf - 0.3, 'rain', 0.7], [s.tMore, 'pop', 0.5], [s.tOne, 'deny', 0.6], [s.tFix + 0.2, 'packet', 0.6], [s.tFix + 1.0, 'shield', 0.7]];
scenes.deploy.cues = (K, s) => [[s.tCopy + 0.1, 'packet', 0.5], [s.tRate, 'tick', 0.6], [s.tCheck, 'chime', 0.6], [s.tRoute + 0.3, 'jump', 0.5], [s.tDiff + 0.3, 'deny', 0.7]];
