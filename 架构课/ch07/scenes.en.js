// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 7 课 · 分区「一台装不下，就拆开放」
// 复用：闯关动画 ch05（mod / rehash / ring / lookup / add / remove / skew / vnode / hot / deploy 及其私有辅助函数）、ch01（shard / celeb 的布景与 crate）。
// 统一改动：分片、环上的节点一律画成数据库储罐（silo），颜色即身份；add 合并了 ch05 的 add + remove；vnode 以 skew 开场；split / cost 为新做。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, lamp, tree, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, countUp } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, tag, restyle, camK, packet, chip, txBox } from '../lib/props.js';

export const meta = {
  no: 7, title: 'Partitioning', en: 'Partitioning', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Too big for one machine? Split it',
  objectives: ['Split data; pick the shard key', 'Scaling moves one small slice', 'Even shares, no hotspots'],
  stars: [{ word: 'Shard key decides', sub: 'Common queries should hit one shard' }, { word: 'Move a small slice', sub: 'Consistent hashing + virtual nodes' }, { word: 'Isolate hotspots', sub: 'More shards can\'t split one key' }],
  events: [
    { type: 'point', text: 'Sharding', at: ['split', 'only its own part', 0] },
    { type: 'warn', text: 'Partitioning ≠ replication', at: ['split', 'Don\'t confuse this with replication', 0.2] },
    { type: 'objective', idx: 0, at: ['key', 'vEnd', 0.2] },
    { type: 'problem', text: 'Modulo moves most keys', at: ['rehash', 'The trouble starts', -0.1] },
    { type: 'point', text: 'Hash ring', at: ['ring', 'you have a hash ring', 0.6] },
    { type: 'solved', text: 'Consistent hashing moves one slice', at: ['add', 'To find the owner', 0.3] },
    { type: 'objective', idx: 1, at: ['add', 'vEnd', 0.2] },
    { type: 'warn', text: 'Uneven shares', at: ['vnode', 'the gaps are uneven', 0.3] },
    { type: 'point', text: 'Virtual nodes', at: ['vnode', 'many positions on the ring', 0.4] },
    { type: 'problem', text: 'Celebrity hotspot', at: ['hot', 'One last problem', -0.1] },
    { type: 'solved', text: 'Isolate hotspots', at: ['hot', 'copy it into several caches', 1.2] },
    { type: 'objective', idx: 2, at: ['hot', 'vEnd', 0.2] },
    { type: 'point', text: 'Four migration steps', at: ['migrate', 'finally switches the routing', 0.8] },
    { type: 'warn', text: 'Node tables disagree', at: ['migrate', 'Otherwise the same key', 0.4] },
    { type: 'warn', text: 'Cross-shard joins are hard', at: ['cost', 'Cross-shard joins are hard', 0.3] },
  ],
};

const Y = 1.2;          // 岛面高度
const R = 11;           // 轨道（哈希环）中心线半径
const RT = R + 2.5;     // 节点储罐所在半径
const RP = R + 1.75;    // 虚拟节点信标所在半径
const TAU = Math.PI * 2;
const SC = { S1: PAL.cyan, S2: PAL.indigo, S3: PAL.amber, S4: PAL.lime };
const DC = [PAL.cyan, PAL.indigo, PAL.amber, PAL.pink]; // 各分片里“不同的数据”

// ───────── 环坐标：0 在正前方，顺时针（俯视）递增（ch05） ─────────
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

// ───────── 哈希环轨道：100 块地砖（每块 = 一个哈希值），顶部灯条按归属着色（ch05） ─────────
function track(root) {
  const N = 100;
  const base = new THREE.InstancedMesh(new RoundedBoxGeometry(0.6, 0.3, 1.6, 2, 0.08), mat(0x262850, { rough: 0.5, clearcoat: 0.6 }), N);
  const glow = new THREE.InstancedMesh(new THREE.BoxGeometry(0.48, 0.06, 1.12), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
  base.castShadow = true; base.receiveShadow = true; base.frustumCulled = false; glow.frustumCulled = false;
  root.add(base, glow);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(1, 1, 1), Pp = V(), C = new THREE.Color(), UP = V(0, 1, 0);
  const o = {
    base, glow,
    bend(b = 1, y = Y, sc = null) {
      for (let i = 0; i < N; i++) {
        const [x, z, r] = bendPos(i + 0.5, b), s = sc ? Math.max(0.001, sc(i)) : 1;
        Q.setFromAxisAngle(UP, r); S.setScalar(s);
        Pp.set(x, y + 0.15 * s, z); M.compose(Pp, Q, S); base.setMatrixAt(i, M);
        Pp.set(x, y + 0.31 * s, z); M.compose(Pp, Q, S); glow.setMatrixAt(i, M);
      }
      base.instanceMatrix.needsUpdate = true; glow.instanceMatrix.needsUpdate = true; return o;
    },
    paint(fn) { for (let i = 0; i < N; i++) { const [c, k] = fn(i); C.set(c).multiplyScalar(k); glow.setColorAt(i, C); } glow.instanceColor.needsUpdate = true; return o; },
  };
  o.paint(() => [0x4a4d8a, 0.5]); o.bend(1);
  return o;
}
const DIM = [0x585ca0, 0.55];
function territory(i, nodes, extra) {
  const n = owner(i, nodes); const lit = n.lit ?? 1;
  let c = new THREE.Color(DIM[0]).lerp(new THREE.Color(n.col), lit), k = lerp(DIM[1], 1.05, lit);
  if (extra) { const e = extra(i, n); if (e) { c = new THREE.Color(e[0]); k = e[1]; } }
  if (i % 25 === 0) k *= 1.35; // 0/25/50/75 刻度
  return [c, k];
}

// ───────── 环形浮岛（ch05） ─────────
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

/** 环上的一个数据节点：储罐 + 地面光圈 + 名牌（颜色 = 身份）。由 ch05 server() 改成储罐 */
function node(root, name, v, { h = 3.8, r = 1.15, rr = RT, at = null } = {}) {
  const col = SC[name];
  const [x, z] = at || vp(v, rr);
  const s = silo({ r, h, color: col, layers: 3 }); s.g.position.set(x, Y, z); root.add(s.g);
  const fr = place(root, ring(r * 1.6, { color: col, w: 0.14, k: 2.0 }), x, Y + 0.02, z);
  const lb = place(root, label(at ? name : `${name} · ${v}`, { size: 0.66, color: '#ffffff', border: col, font: SANS }), x, Y + h + (at ? 1.4 : 2.4), z);
  const o = {
    s, fr, lb, v, col, name, x, z, h, top: Y + h + 0.3,
    rise(k) { k = Math.max(0, k); s.g.visible = k > 0.01; s.g.scale.set(1, Math.max(0.001, k), 1); fr.show(Math.min(1, k)); lb.show(P(k, 0.7, 1)); return o; },
    /** k：过载程度（变红、灌满）；b：一闪（被点名时） */
    heat(k = 0, b = 0) { s.color(new THREE.Color(col).lerp(new THREE.Color(PAL.red), clamp(k)), 2.4 + k * 1.5 + b * 1.6); s.fill(0.42 + 0.5 * clamp(k)); return o; },
  };
  return o.rise(1).heat(0);
}
/** 停在节点门口的位置（沿逆时针方向排队） */
const slotV = (sv, j) => sv - 1.3 - j * 2.7;

function keyBot(root, name, v, { scale = 1.1, color = PAL.cyan, withTag = true } = {}) {
  const b = place(root, bit({ color, scale }));
  const lb = withTag ? place(root, label(`${name} · ${v}`, { size: 0.56, color: '#eaf6ff', font: SANS })) : null;
  return { b, lb, name, v };
}
function putKey(k, v, { y = 0, r = R, col = PAL.cyan, show = 1, tagShow = 1, ei = 0.4, look = 1 } = {}) {
  const [x, z] = vp(v, r), [nx, nz] = vp(v + look, r);
  k.b.at(x, Y + 0.32 + y, z).look(nx, nz).tint(col, ei).show(show);
  if (k.lb) { k.lb.g.position.set(x, Y + 0.32 + y + 1.5, z); k.lb.show(Math.min(show, tagShow)); }
}
const arc3 = (a, b, k, hgt) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + hop(k) * hgt, lerp(a[2], b[2], k)];
const ringPt = (v, r = R, y = Y + 0.32) => { const [x, z] = vp(v, r); return [x, y, z]; };

function ringWorld(K, { machine = true, deco } = {}) {
  const isl = ringIsland(K.root, { deco });
  const trk = track(K.root);
  const hb = hub(K.root, { machine });
  const ticks = [0, 25, 50, 75].map((v) => { const [x, z] = vp(v, R - 2.0); return place(K.root, label(String(v), { size: 0.58, color: '#c9cbff', bg: 'rgba(14,16,44,0.6)', font: MONO }), x, Y + 0.4, z); });
  return { isl, trk, hb, ticks };
}

/** 虚拟节点信标（ch05 pylon） */
function pylon(root, col) {
  const g = new THREE.Group(); root.add(g);
  const st = mesh(new THREE.CylinderGeometry(0.28, 0.38, 1.5, 8), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.8 })); st.position.y = 0.75; g.add(st);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), glowMat(col, 2.6)); tip.position.y = 1.75; g.add(tip);
  const hl = halo(col, 2.4, 0.8); hl.position.y = 1.75; g.add(hl);
  g.add(floorGlow(col, 2.2, 0.6));
  return { g, at(x, y, z) { g.position.set(x, y, z); return this; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return this; } };
}
/** 发光小球（哈希结果 / 数据副本）（ch05 orb，改名避免与 props 冲突） */
function glowBall(root, col, size = 0.38) {
  const g = new THREE.Group(); root.add(g);
  g.add(new THREE.Mesh(new THREE.SphereGeometry(size, 16, 12), glowMat(col, 3)));
  g.add(halo(col, size * 7, 0.9));
  return { g, at(p) { g.position.set(p[0], p[1], p[2]); return this; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return this; } };
}
/** 数据记录箱（ch01 crate） */
function crate(color, w = 1.4, h = 0.8) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(w, h, w, 3, 0.12), m); const g = new THREE.Group(); g.add(b);
  const o = { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; }, glow(k) { m.emissiveIntensity = 0.04 + 0.3 * k; return o; }, tint(c) { m.color.set(c); m.emissive.set(c); return o; } };
  return o;
}

// ───────── 取余码头（key / rehash 共用，ch05 dock：塔楼换成分片储罐） ─────────
const SLOT_X = [-10, -5, 0, 5, 10], TZ = -4, SH = 4.2;
const HASH = [42, 8, 63, 25, 91, 34, 56, 70, 3, 88, 11, 17];
function homeOf(h, N) {
  const idx = h % N, mem = HASH.filter((x) => x % N === idx), j = mem.indexOf(h), cnt = mem.length;
  return [SLOT_X[idx] + (j - (cnt - 1) / 2) * 1.25, Y, TZ + 3.4];
}
const MACH = [1.0, Y, 8.4];
function dock(K) {
  place(K.root, island({ r: 17, seed: 21, tiles: true }), 0, 0, 0);
  const T = SLOT_X.map((x, i) => place(K.root, silo({ r: 1.6, h: SH, color: i === 4 ? PAL.lime : PAL.indigo }), x, Y, TZ));
  const TL = SLOT_X.map((x, i) => place(K.root, label(`Shard ${i}`, { size: 0.68, color: '#ffffff', border: i === 4 ? PAL.lime : PAL.indigo }), x, Y + SH + 2.0, TZ));
  const ped = mesh(new THREE.CylinderGeometry(1.2, 1.5, 1.2, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8, flat: true })); ped.position.set(MACH[0], Y + 0.6, MACH[2]); K.root.add(ped);
  const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), new THREE.MeshPhysicalMaterial({ color: PAL.pink, emissive: PAL.pink, emissiveIntensity: 0.9, roughness: 0.15, clearcoat: 1, flatShading: true }));
  cr.position.set(MACH[0], Y + 2.2, MACH[2]); K.root.add(cr);
  const formula = place(K.root, label('hash(user_id) % 4', { size: 0.8, color: '#ffe0f4', border: PAL.pink, font: MONO }), MACH[0] - 5.0, Y + 1.6, MACH[2]);
  const bits = HASH.map((h) => ({ h, b: place(K.root, bit({ color: PAL.cyan, scale: 0.8 })), lb: place(K.root, label(String(h), { size: 0.55, color: '#eaf6ff', bg: 'rgba(14,16,44,0.78)', font: MONO })) }));
  return { T, TL, cr, formula, bits };
}
function standBit(r, p, lt, i, col = PAL.cyan, ei = 0.4) {
  r.b.at(p[0], p[1] + hop((lt * 0.9 + rnd(i)) % 1) * 0.08, p[2]).face(0).tint(col, ei).squash(1).show(1);
  r.lb.g.position.set(p[0], p[1] + 1.45, p[2]); r.lb.show(1);
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title', portrait: { view: { cx: 430 } },
    build(K) {
      const W = ringWorld(K);
      const S = [node(K.root, 'S1', 20), node(K.root, 'S2', 50), node(K.root, 'S3', 80)];
      const nodes = S.map((s) => ({ v: s.v, col: s.col, lit: 1 }));
      W.trk.paint((i) => territory(i, nodes));
      const ks = Array.from({ length: 9 }, () => keyBot(K.root, '', 0, { withTag: false, scale: 0.75 }));
      return { W, S, ks, nodes };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(-13, -11, p), 1, lerp(-1, 0, p)], lerp(-28, -16, p), lerp(30, 34, p), lerp(60, 54, p), 32);
      K.fx.dof(0.5, 0.22, 2.4);
      s.W.hb.spin(lt);
      for (const sv of s.S) { sv.lb.show(0); sv.heat(0, 0.3 * Math.max(0, Math.sin(lt * 2 + sv.v))); }
      s.W.ticks.forEach((t) => t.show(0));
      s.ks.forEach((k, i) => { const v = i * 11.1 + 4 + lt * (3 + rnd(i) * 2); putKey(k, v, { y: hop((lt * 1.7 + rnd(i)) % 1) * 0.2, col: owner(Math.ceil(wrap(v)) % 100, s.nodes).col, ei: 0.45 }); });
    },
  },

  // ───────── 新做（ch01 shard 的布景）：一台装不下 → 分区；分区 ≠ 复制 ─────────
  split: {
    mood: 'calm', stage: 'Problem · One machine is not enough',
    build(K) {
      place(K.root, island({ r: 15, seed: 22, tiles: true }), 0, 0, 0);
      const big = place(K.root, silo({ r: 2.6, h: 5.2, color: PAL.indigo }), 0, Y, -2);
      const lbig = tag(K.root, 'Single database', 'name', 0.7, 0, Y + 7.4, -2);
      const SX = [-9, -3, 3, 9];
      const sh = SX.map((x) => place(K.root, silo({ r: 1.5, h: 3.4, color: PAL.indigo }), x, Y, -2));
      const lsh = SX.map((x, i) => tag(K.root, `Shard ${i}`, 'name', 0.6, x, Y + 6.4, -2));
      const rain = Array.from({ length: 8 }, (_, i) => place(K.root, crate(DC[i % 4], 0.9, 0.6)));
      const tops = SX.map((_, i) => place(K.root, crate(DC[i], 1.2, 0.7)));
      const boom = place(K.root, burst({ color: PAL.indigo, n: 30, spread: 5, up: 3, seed: 11 }), 0, Y + 3, -2);
      const cmpL = tag(K.root, '', 'warn', 0.66, 0, Y + 8.6, -2);
      const T = { cap: K.say('has a ceiling', -0.3), top: K.say('still growing', -0.2), sp: K.say('So we partition', -0.2), same: K.say('each shard stores', -0.3), own: K.say('only its own part', -0.3), cmp: K.say('Don\'t confuse this with replication', -0.2), rep: K.say('Replication puts the same data', -0.3), par: K.say('Partitioning puts different data', -0.3) };
      return { big, lbig, SX, sh, lsh, rain, tops, boom, cmpL, T };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 4, p), lerp(13, 14, p), lerp(24, 26, p)], [lerp(0, 2.6, p), 3.2, -2], 40);
      K.fx.dof(0.5, 0.24, 2.0);
      // 单库被灌满：箱子一个个落进去
      const gone = eIn(P(lt, T.sp, T.sp + 0.6)), full = lerp(0.35, 1, eOut(P(lt, 0.6, T.top + 0.4)));
      const over = P(lt, T.cap, T.cap + 0.6) * (1 - gone);
      const shk = 0.04 * Math.sin(lt * 10) * over;
      s.big.g.visible = gone < 0.99; s.big.g.scale.set(1 + shk, Math.max(0.01, 1 - gone), 1 + shk);
      s.big.fill(full); s.big.color(over > 0.3 && Math.sin(lt * 6) > 0 ? PAL.red : PAL.indigo);
      s.lbig.set(lt < T.cap ? 'Single database' : 'Scaling up has a limit', lt < T.cap ? '#e0e1ff' : '#ffd1d6'); restyle(s.lbig, lt < T.cap ? 'name' : 'bad');
      s.lbig.show(inn(lt, 0.4) * (1 - gone));
      s.rain.forEach((c, i) => {
        const t0 = 0.5 + i * ((T.top - 0.2) / 8), k = P(lt, t0, t0 + 0.7);
        c.g.position.set((rnd(i) - 0.5) * 1.6, lerp(Y + 12, Y + 5.0, eIn(k)), -2 + (rnd(i + 3) - 0.5) * 1.2); c.g.rotation.y = lt + i; c.show(k > 0 && k < 1 ? 1 : 0); c.glow(0.6);
      });
      s.boom.play(P(lt, T.sp + 0.2, T.sp + 1.4));
      // 四个分片升起
      s.sh.forEach((x, i) => { const k = eBack(P(lt, T.sp + 0.3 + i * 0.15, T.sp + 0.9 + i * 0.15)); x.g.visible = k > 0.02; x.g.scale.set(1, Math.max(0.01, k), 1); x.fill(0.35); x.color(PAL.indigo); });
      s.lsh.forEach((l) => l.show(inn(lt, T.sp + 0.9)));
      // 顶上的数据：各存各的 → 复制时全一样 → 分区时又各不相同
      const repK = pulse(lt, T.rep, T.par, 0.2) > 0.5;
      s.tops.forEach((c, i) => {
        const k = P(lt, T.same + i * 0.2, T.same + i * 0.2 + 0.6), x = s.SX[i];
        c.g.position.set(x, lerp(Y + 9, Y + 3.95, eIn(k)) + (k >= 1 ? hop((lt * 0.8 + i * 0.25) % 1) * 0.06 : 0), -2); c.g.rotation.y = lt * 0.6 + i;
        c.tint(repK ? PAL.amber : DC[i]).glow(0.7).show(k > 0 ? 1 : 0);
      });
      s.cmpL.set(repK ? 'Replication: same data' : 'Partitioning: own data'); restyle(s.cmpL, repK ? 'warn' : 'ok');
      s.cmpL.show(pulse(lt, T.rep, d, 0.3));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.cmp), fadeOut(lt, d));
      H.card(1330, 690, 530, { tag: 'PARTITION ≠ REPLICATION', title: 'Different, often combined', lines: [['Replicate: same data → survive faults', H.COL.amber], ['Partition: split data → capacity', H.COL.cyan]], color: H.COL.cyan, a, size: 23 });
    },
  },

  // ───────── 分片键 + 取余路由（ch05 mod） ─────────
  key: {
    mood: 'calm', stage: 'Naive way · Shard key modulo N', portrait: { view: { w: 1200, cx: 560 } },
    build(K) {
      const D = dock(K);
      const T = { key: K.say('The shard key decides'), user: K.say('split by user ID'), same: K.say('One person\'s data lands on one shard'), one: K.say('asks just one shard'), even: K.say('spread data evenly'), a: K.say('hash the key'), h17: K.say('Say the hash is seventeen'), calc: K.say('Divided by four'), go: K.say('it goes to shard one', -0.2), fix: K.say('While the shard count is fixed') };
      const sched = HASH.map((h, i) => (h === 17 ? T.h17 : T.user + 0.2 + i * 0.5));
      const calc = place(K.root, label('17 % 4 = 1', { size: 0.85, color: '#ffffff', border: PAL.amber, font: MONO }));
      return { D, T, sched, calc };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-1, 2, p), lerp(12, 11, p), lerp(30, 29, p)], [lerp(1.8, 2.2, p), 3.4, -1.5], 36);
      K.fx.dof(0.52, 0.22, 2.2);
      const cnt = [0, 0, 0, 0];
      s.D.cr.rotation.y = lt * 1.5; s.D.formula.set('hash(user_id) % 4').show(eOut(P(lt, T.user - 0.4, T.user + 0.2)));
      s.D.bits.forEach((r, i) => {
        const t0 = s.sched[i], h = r.h, top = [MACH[0], Y + 2.9, MACH[2]], home = homeOf(h, 4);
        if (lt < t0) { r.b.show(0); r.lb.show(0); return; }
        const fly0 = h === 17 ? T.go : t0 + 0.3, k = P(lt, fly0, fly0 + 0.85);
        if (k <= 0) {
          const pp = [top[0], top[1] + Math.sin(lt * 3) * 0.1, top[2]];
          r.b.at(...pp).face(0).tint(PAL.cyan, 0.5).show(eBack(P(lt, t0, t0 + 0.3))); r.lb.g.position.set(pp[0], pp[1] + 1.4, pp[2]); r.lb.show(eOut(P(lt, t0, t0 + 0.3))); return;
        }
        if (k < 1) { const pp = arc3(top, home, eIO(k), 3.2); r.b.at(...pp).look(home[0], home[2]).tint(PAL.cyan, 0.5).squash(1).show(1); r.lb.g.position.set(pp[0], pp[1] + 1.4, pp[2]); r.lb.show(1); return; }
        cnt[h % 4]++;
        standBit(r, home, lt, i, PAL.cyan, h === 17 ? 0.4 + 0.5 * pulse(lt, fly0 + 0.85, fly0 + 2.2, 0.2) : 0.4);
        r.b.squash(lt - fly0 - 0.85 < 0.1 ? 0.75 : 1);
      });
      s.D.T.forEach((t, i) => { t.g.visible = i < 4; t.fill(0.2 + cnt[i] * 0.16); t.color(PAL.indigo, i === 1 ? 2.4 + 2 * pulse(lt, T.go + 0.8, T.go + 2.0, 0.2) : 2.4); });
      s.D.TL.forEach((l, i) => l.show(i < 4 ? 1 : 0));
      s.calc.g.position.set(MACH[0] + 3.8, Y + 2.6, MACH[2]); s.calc.show(pulse(lt, T.calc - 0.2, T.fix + 1.0, 0.3));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      const a = pulse(lt, T.key, T.a + 0.4, 0.35);
      H.card(1340, 400, 520, { tag: 'SHARD KEY', title: 'Shard by user ID', lines: [[lt > T.same - 0.2 ? 'One person\'s data → one shard' : ' ', H.COL.ink], [lt > T.one - 0.2 ? 'Look up a person: ask one shard' : ' ', H.COL.lime], [lt > T.even - 0.2 ? 'It must also spread data evenly' : ' ', H.COL.amber]], color: H.COL.indigo, a, size: 24 });
      const b = eOut(P(lt, T.fix - 0.3, T.fix + 0.3)) * fadeOut(lt, d);
      H.card(1340, 400, 520, { tag: 'HASH % N', title: 'Shard = hash % N', lines: ['N = 4: remainder is 0 to 3', ['Fixed shard count: works well', H.COL.lime]], color: H.COL.cyan, a: b, size: 25 });
    },
  },

  // ───────── 首领：取余大搬家（ch05 rehash） ─────────
  rehash: {
    mood: 'action', stage: 'Problem · Modulo moves most keys', portrait: { view: { w: 1200, cx: 560 } },
    build(K) {
      const D = dock(K);
      const T = { n: K.say('Add one shard'), n5: K.say('N goes from four to five'), h17: K.say('Seventeen divided by five'), h17m: K.say('it has to move to shard two'), ok: K.say('even though shard one'), most: K.say('Most of the data changes places'), whole: K.say('a mass migration'), peak: K.say('the moving traffic') };
      const moved = HASH.map((h) => h % 4 !== h % 5);
      let m = 0; const mt = HASH.map((h, i) => (h === 17 ? T.h17m : moved[i] ? T.most + 0.2 + (m++) * 0.22 : T.most + 0.2));
      const calc = place(K.root, label('17 % 5 = 2', { size: 0.85, color: '#ffffff', border: PAL.red, font: MONO }));
      const okL = tag(K.root, 'Shard 1 is fine', 'ok', 0.62, SLOT_X[1], Y + SH + 3.4, TZ);
      const rise = place(K.root, burst({ color: PAL.lime, n: 30, spread: 3.5, up: 3 }), SLOT_X[4], Y, TZ);
      const peak = tag(K.root, 'Migration traffic · overload', 'bad', 0.78, 0, Y + SH + 5.0, TZ);
      const lanes = SLOT_X.map((x, i) => { const bm = beam([[x, Y + SH + 0.4, TZ], [x * 0.5 + (i % 2 ? 2 : -2), Y + SH + 3.2, TZ - 1], [SLOT_X[(i + 2) % 5], Y + SH + 0.4, TZ]], { color: PAL.red, r: 0.08, k: 2.0, dash: 8 }); K.root.add(bm.g); return bm; });
      return { D, T, moved, mt, calc, okL, rise, peak, lanes };
    },
    update(s, lt, d, K) {
      const T = s.T;
      K.fx.mood(0xff2244, 0.45 + 0.12 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d)), q = eIO(P(lt, T.most - 0.6, T.whole + 0.4));
      K.cam.set([lerp(3, 6, p), lerp(11.5, 13.5, q), lerp(31, 34, q)], [lerp(4.0, 5.2, p), lerp(3.6, 4.2, q), -1.5], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const r4 = eBack(P(lt, T.n, T.n + 1.0)), hotK = pulse(lt, T.peak - 0.2, d, 0.4);
      s.D.T.forEach((t, i) => {
        if (i === 4) { t.g.visible = r4 > 0.01; t.g.scale.set(1, Math.max(0.001, r4), 1); } else t.g.visible = true;
        const busy = i !== 3 && lt > T.most + 0.2 ? 0.6 + 0.4 * Math.sin(lt * 9 + i) : 0;
        const red = hotK > 0.3 && Math.sin(lt * 8 + i) > -0.4;
        t.color(red ? PAL.red : i === 4 ? PAL.lime : PAL.indigo, (i === 4 ? 1.5 : 2.4) + busy); t.fill(0.45 + 0.5 * hotK);
      });
      s.rise.play(P(lt, T.n, T.n + 1.1));
      s.D.TL.forEach((l, i) => l.show(i < 4 ? 1 : eOut(P(lt, T.n + 0.6, T.n + 1.1))));
      s.D.cr.rotation.y = lt * 1.5;
      const flip = lt > T.n5; s.D.formula.set(flip ? 'hash(user_id) % 5' : 'hash(user_id) % 4', flip ? '#ffd1d6' : '#ffe0f4').show(1);
      s.D.bits.forEach((r, i) => {
        const a = homeOf(r.h, 4), b = homeOf(r.h, 5), t0 = s.mt[i], k = P(lt, t0, t0 + 0.9);
        const mv = s.moved[i], pp = mv ? arc3(a, b, eIO(k), 3.4) : arc3(a, b, eIO(k), 0);
        const col = mv && lt > t0 ? PAL.red : PAL.cyan;
        if (k > 0 && k < 1) { r.b.at(...pp).look(b[0], b[2]).tint(col, 0.5).squash(1).show(1); r.lb.g.position.set(pp[0], pp[1] + 1.45, pp[2]); r.lb.show(1); }
        else standBit(r, pp, lt, i, col, 0.45);
      });
      const b17 = homeOf(17, 4);
      s.calc.g.position.set(b17[0] + 0.5, Y + 3.6, b17[2] + 1.2); s.calc.show(pulse(lt, T.h17 - 0.2, T.h17m + 1.6, 0.3));
      s.okL.show(pulse(lt, T.ok - 0.1, T.most + 0.4, 0.3));
      s.lanes.forEach((bm, i) => bm.flow(lt * 1.6).draw(eOut(P(lt, T.whole - 0.2 + i * 0.12, T.whole + 0.6 + i * 0.12))).alpha(0.9));
      s.peak.show(eOut(P(lt, T.peak - 0.1, T.peak + 0.4)));
      K.cam.shake(0.22 * pulse(lt, T.peak, T.peak + 1.4, 0.2));
      K.fx.flash(1, 0.2, 0.3, Math.max(0.2 * pulse(lt, T.n5, T.n5 + 0.5, 0.12), 0.18 * pulse(lt, T.peak, T.peak + 0.6, 0.12)));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.T.h17 - 0.2, s.T.h17 + 0.4)) * fadeOut(lt, d);
      H.card(1340, 400, 520, { tag: 'N: 4 → 5', title: 'Same user, new shard', lines: ['17 % 4 = 1', ['17 % 5 = 2', H.COL.red]], color: H.COL.red, a, size: 26 });
      const b = eOut(P(lt, s.T.most + 1.4, s.T.most + 2.0)) * fadeOut(lt, d);
      H.card(1340, 630, 520, { tag: 'EXAMPLE', title: '12 keys, 9 moved', lines: [['A new shard needs only a few', H.COL.mute]], color: H.COL.red, a: b, size: 25 });
    },
  },

  // ───────── 装备：哈希环（ch05 ring） ─────────
  ring: {
    mood: 'action', stage: 'Solution · Consistent hashing',
    build(K) {
      const W = ringWorld(K);
      const isl2 = [W.isl, W.hb.g];
      const T = { line: K.say('Lay the hash space'), sha: K.say('out as a line'), join: K.say('Join the two ends'), ring: K.say('you have a hash ring'), srv: K.say('Each node hashes its IP or name'), net: K.say('The ring is only a number space') };
      const S = [node(K.root, 'S1', 20), node(K.root, 'S2', 50), node(K.root, 'S3', 80)];
      const orbs = S.map((sv) => glowBall(K.root, sv.col));
      const l0 = place(K.root, label('0', { size: 0.9, color: '#ffffff', border: PAL.cyan, font: MONO }));
      const l1 = place(K.root, label('2¹⁶⁰ − 1', { size: 0.9, color: '#ffffff', border: PAL.cyan, font: MONO }));
      const lm = place(K.root, label('SHA-1 hash space', { size: 0.8, color: '#dff8ff', bg: 'rgba(14,16,44,0.8)' }));
      const seam = tag(K.root, 'Ends joined', 'warn', 0.75, 0, Y + 2.4, R + 0.4);
      const fl = place(K.root, burst({ color: PAL.amber, n: 36, spread: 3, up: 3 }), 0, Y + 0.5, R);
      const fL = place(K.root, label('f(IP)', { size: 0.7, color: '#ffe0f4', border: PAL.pink, font: MONO }), 0, Y + 4.4, 0);
      const sT = S.map((_, i) => T.srv + 0.2 + i * 0.55);
      return { W, isl2, S, orbs, l0, l1, lm, seam, fl, fL, sT, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const camA = { pos: [0, 24, 34], tgt: [0, -1, -8], fov: 58 }, camB = { pos: [9, 38, 40], tgt: [6, 1.5, 0.5], fov: 34 };
      const k = eIO(P(lt, T.join - 0.2, T.ring + 1.6)), dr = P(lt, T.ring + 1.6, d) * 4;
      K.cam.set(camA.pos.map((v, i) => lerp(v, camB.pos[i], k) + (i === 0 ? -dr : 0)), camA.tgt.map((v, i) => lerp(v, camB.tgt[i], k)), lerp(camA.fov, camB.fov, k));
      K.fx.dof(0.5, 0.24, 2.0);
      const b = eIO(P(lt, T.join - 0.3, T.ring + 0.1));
      s.W.trk.bend(Math.max(0.0001, b), Y, (i) => eBack(P(lt, T.line - 0.4 + i * 0.012, T.line - 0.1 + i * 0.012)));
      const joined = P(lt, T.ring - 0.1, T.ring + 0.4);
      s.W.trk.paint((i) => (b < 0.999 ? [PAL.cyan, 0.75 + 0.25 * Math.sin(i * 0.3 - lt * 4)] : [new THREE.Color(PAL.cyan).lerp(new THREE.Color(DIM[0]), joined), lerp(1.4, DIM[1], joined) * (i % 25 === 0 ? 1.35 : 1)]));
      const up = eOut(P(lt, T.ring, T.ring + 1.6));
      for (const g of s.isl2) { g.visible = up > 0.01; g.position.y = -30 * (1 - up); }
      s.W.hb.spin(lt);
      s.W.ticks.forEach((t, i) => t.show(i === 0 ? 0 : eOut(P(lt, T.ring + 1.4, T.ring + 2.0))));
      const [x0, z0] = bendPos(0.5, Math.max(0.0001, b)), [x1, z1] = bendPos(99.5, Math.max(0.0001, b));
      const endA = eOut(P(lt, T.sha - 0.2, T.sha + 0.3));
      s.l0.g.position.set(x0 - (1 - b) * 0.6, Y + 1.6, z0); s.l0.show(endA);
      s.l1.g.position.set(x1 + (1 - b) * 1.2, Y + 1.6, z1); s.l1.show(endA * (1 - P(b, 0.85, 1)));
      s.lm.g.position.set(0, Y + 2.0, -R); s.lm.show(pulse(lt, T.sha - 0.2, T.ring + 1.0, 0.3));
      s.seam.show(pulse(lt, T.ring - 0.1, T.srv + 0.3, 0.3)); s.fl.play(P(lt, T.ring - 0.2, T.ring + 1.0));
      K.fx.flash(1, 0.85, 0.6, 0.18 * pulse(lt, T.ring - 0.15, T.ring + 0.35, 0.12));
      s.fL.show(pulse(lt, T.srv - 0.2, T.net, 0.3));
      s.S.forEach((sv, i) => {
        const t0 = s.sT[i], kf = P(lt, t0, t0 + 0.9), to = [sv.x, Y + 1.0, sv.z];
        s.orbs[i].at(arc3(HUBP, to, eIO(kf), 5)).show(kf > 0 && kf < 1 ? 1 : 0);
        sv.rise(eBack(P(lt, t0 + 0.85, t0 + 1.55)));
      });
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.T.net - 0.3, s.T.net + 0.3)) * fadeOut(lt, d);
      H.card(1340, 400, 520, { tag: 'NOTE', title: 'Ring = number space', lines: ['No physical circle of machines', ['In practice: a sorted node table', H.COL.mute]], color: H.COL.cyan, a, size: 24 });
    },
  },

  // ───────── 顺时针找负责人（ch05 lookup） ─────────
  lookup: {
    mood: 'action', stage: 'Rule · Go clockwise to the owner',
    build(K) {
      const W = ringWorld(K);
      const S = [node(K.root, 'S1', 20), node(K.root, 'S2', 50), node(K.root, 'S3', 80)];
      const t1 = K.say('the key lands on the ring too'), t2 = K.say('Walk clockwise'), t3 = K.say('the first node you meet'), t4 = K.say('Look at key ninety'), t5 = K.say('The closest node is S3'), t6 = K.say('crosses zero'), t7 = K.say('belongs to S1');
      const spec = [
        ['kA', 10, 0, t1, t2 + 0.1, 0], ['kB', 35, 1, t1 + 0.35, t2 + 0.1, 0], ['kC', 60, 2, t1 + 0.7, t2 + 0.1, 0], ['kD', 90, 0, t4 - 0.6, t6 - 0.9, 1],
      ].map(([n, v, o, tl, tw, j]) => {
        const to = slotV(S[o].v, j) + (S[o].v < v ? 100 : 0);
        return { n, v, o, tl, tw, to, te: tw + Math.max(1.1, (to - v) / 9), k: keyBot(K.root, n, v) };
      });
      const orbs = spec.map(() => glowBall(K.root, PAL.cyan, 0.3));
      const ghost = beam(Array.from({ length: 12 }, (_, i) => { const [x, z] = vp(90 - i * (9 / 11), R + 0.1); return [x, Y + 1.0 + Math.sin(i / 11 * Math.PI) * 0.8, z]; }), { color: PAL.red, r: 0.08, k: 2.2, dash: 6 }); K.root.add(ghost.g);
      const near = tag(K.root, '✕ Closest ≠ owner', 'bad', 0.66);
      const cross = tag(K.root, 'Crosses 0', 'warn', 0.7, 0, Y + 2.2, R + 0.2);
      const fl = place(K.root, burst({ color: PAL.amber, n: 24, spread: 2, up: 2.2 }), 0, Y + 0.6, R);
      return { W, S, spec, orbs, ghost, near, cross, fl, t1, t2, t3, t4, t5, t6, t7 };
    },
    update(s, lt, d, K) {
      const z = eIO(P(lt, s.t4 - 0.8, s.t4 + 0.6)) * (1 - eIO(P(lt, s.t7 + 0.3, s.t7 + 1.7)));
      K.cam.orbit([lerp(5, -0.5, z), 1.5, lerp(0.5, 6.5, z)], lerp(-6, 4, P(lt, 0, d)) + z * 8, lerp(50, 42, z), lerp(56, 42, z), 34);
      K.fx.dof(0.5, 0.26, 1.8);
      s.W.hb.spin(lt);
      const lit = [0, 0, 0], trail = [];
      s.spec.forEach((sp, si) => {
        const kk = sp.k, col = s.S[sp.o].col, ob = s.orbs[si];
        if (lt < sp.tl) { kk.b.show(0); kk.lb.show(0); ob.show(0); return; }
        const f = P(lt, sp.tl, sp.tl + 0.8);
        ob.at(arc3(HUBP, ringPt(sp.v, R, Y + 0.6), eIO(f), 4)).show(f < 1 ? 1 : 0);
        const w = eIO(P(lt, sp.tw, sp.te)), v = lerp(sp.v, sp.to, w), arrived = lt >= sp.te;
        if (lt > sp.tw && !arrived) trail.push([sp.v, v, col]);
        const step = lt > sp.tw && !arrived ? hop((lt * 2.6) % 1) * 0.3 : 0;
        putKey(kk, v, { y: step, col: arrived ? col : PAL.cyan, show: eBack(P(lt, sp.tl + 0.6, sp.tl + 0.95)), ei: 0.45 });
        if (arrived) { kk.b.look(s.S[sp.o].x, s.S[sp.o].z); lit[sp.o] = Math.max(lit[sp.o], eOut(P(lt, sp.te, sp.te + 0.6))); }
      });
      const nodes = s.S.map((sv, i) => ({ v: sv.v, col: sv.col, lit: lit[i] }));
      s.W.trk.paint((i) => territory(i, nodes, (ii) => { for (const [a, b, c] of trail) { const x = ii < a ? ii + 100 : ii; if (x >= a && x <= b) return [c, 2.0]; } return null; }));
      s.S.forEach((sv, i) => { const te = s.spec.find((q) => q.o === i).te; sv.heat(0, pulse(lt, te, te + 1.0, 0.2)); });
      const gk = pulse(lt, s.t5 - 0.1, s.t6 - 0.6, 0.25);
      s.ghost.flow(lt * 1.5).draw(eOut(P(lt, s.t5 - 0.1, s.t5 + 0.6))).alpha(gk);
      const [gx, gz] = vp(86, R + 0.2); s.near.g.position.set(gx, Y + 3.0, gz); s.near.show(gk);
      const kd = s.spec[3], crossT = kd.tw + (kd.te - kd.tw) * 0.45;
      s.cross.show(pulse(lt, crossT - 0.6, s.t7 + 1.0, 0.25)); s.fl.play(P(lt, crossT - 0.3, crossT + 0.8));
      s.W.ticks.forEach((t) => t.show(1));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.t3 - 0.2, s.t3 + 0.4)) * fadeOut(lt, d) * (1 - pulse(lt, s.t4 - 0.4, s.spec[3].te + 0.2, 0.35)), kdIn = lt > s.spec[3].te;
      H.card(1340, 380, 520, { tag: 'LOOKUP · EXAMPLE 0–99', title: 'Who owns what', lines: [[`S1 = 20  owns (80, 20]   kA${kdIn ? ' kD' : ''}`, H.COL.cyan], ['S2 = 50  owns (20, 50]   kB', H.COL.indigo], ['S3 = 80  owns (50, 80]   kC', H.COL.amber]], color: H.COL.cyan, a, size: 25 });
    },
  },

  // ───────── 任务二：加入 S4 / 移除 S2（ch05 add + remove 合并） ─────────
  add: {
    mood: 'action', stage: 'Result · Scaling moves one small slice',
    build(K) {
      const W = ringWorld(K);
      const S = [node(K.root, 'S1', 20), node(K.root, 'S2', 50), node(K.root, 'S3', 80), node(K.root, 'S4', 65)];
      const ks = [['kA', 10, 0, 0], ['kB', 35, 1, 0], ['kC', 60, 2, 0], ['kD', 90, 0, 1]].map(([n, v, o, j]) => ({ n, v, o, j, k: keyBot(K.root, n, v) }));
      const T = { s4: K.say('add S4'), pos: K.say('position sixty-five'), pred: K.say('Look counterclockwise'), s2: K.say('S2 at fifty'), range: K.say('Only the stretch from fifty'), move: K.say('key sixty moves from S3 to S4'), still: K.say('nothing else moves'), rm: K.say('remove S2'), next: K.say('its whole stretch goes to the next node'), rule: K.say('To find the owner', -0.3), cw: K.say('To find the owner'), pre: K.say('To find the affected range') };
      const o4 = glowBall(K.root, PAL.lime), scout = glowBall(K.root, PAL.white, 0.3);
      const rL = place(K.root, label('(50, 65]', { size: 0.85, color: '#efffe6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime, font: MONO }));
      const pL = tag(K.root, 'Predecessor', 'name', 0.66);
      const still = ks.filter((q) => q.n !== 'kC').map(() => tag(K.root, 'Stays', 'ok', 0.56));
      const cube = glowBall(K.root, PAL.lime, 0.32);
      const dust = place(K.root, burst({ color: PAL.indigo, n: 34, spread: 3.2, up: 2.4 }), S[1].x, Y + 0.5, S[1].z);
      const rL2 = place(K.root, label('(20, 50]', { size: 0.85, color: '#ffffff', bg: 'rgba(14,16,44,0.9)', border: PAL.indigo, font: MONO }));
      return { W, S, ks, T, o4, scout, rL, pL, still, cube, dust, rL2 };
    },
    update(s, lt, d, K) {
      const T = s.T;
      // 镜头：前半段看 S4 加入，后半段看 S2 移除
      const m = eIO(P(lt, T.rm - 0.8, T.rm + 0.6)), pa = P(lt, 0, T.rm), pb = P(lt, T.rm, d);
      K.cam.orbit([lerp(lerp(5.5, 5.6, pa), lerp(6.0, 6.2, pb), m), 1.5, lerp(lerp(-1.5, -0.5, pa), lerp(-1, 0, pb), m)], lerp(lerp(14, 4, eIO(pa)), lerp(-8, -2, pb), m), lerp(52, 54, m), lerp(lerp(53, 50, pa), lerp(52, 54, pb), m), 34);
      K.fx.dof(0.5, 0.26, 1.8);
      s.W.hb.spin(lt); s.W.ticks.forEach((t) => t.show(1));
      const [S1, S2, S3, S4] = s.S;
      const fly = P(lt, T.s4, T.pos + 0.1); s.o4.at(arc3(HUBP, [S4.x, Y + 1, S4.z], eIO(fly), 5)).show(fly > 0 && fly < 1 ? 1 : 0);
      S4.rise(eBack(P(lt, T.pos, T.pos + 0.7))).heat(0, 0);
      const sink = eIn(P(lt, T.rm, T.rm + 0.9));
      S2.rise(1 - sink).heat(0, pulse(lt, T.s2 - 0.1, T.s2 + 1.0, 0.2)); s.dust.play(P(lt, T.rm + 0.1, T.rm + 1.2));
      S1.heat(0); S3.heat(0);
      // 前驱侦察：从 65 逆时针跑到 50
      const sc = eIO(P(lt, T.pred, T.s2 + 0.1)), sv = lerp(65, 50, sc);
      s.scout.at(ringPt(sv, R, Y + 0.9)).show(lt > T.pred && lt < T.s2 + 0.5 ? 1 : 0);
      s.pL.g.position.set(S2.x + 4.2, S2.top + 2.1, S2.z); s.pL.show(pulse(lt, T.s2 - 0.1, T.range + 1.2, 0.25));
      // 区间换主：(50,65] S3→S4；移除后 (20,50] 整段交给 S4
      const flip = P(lt, T.range + 0.2, T.range + 1.2), blink = pulse(lt, T.range - 0.1, T.move + 0.6, 0.2);
      const sweep = P(lt, T.next, T.next + 1.2), hi = pulse(lt, T.rm - 0.1, T.next + 1.6, 0.2);
      const nodes = [{ v: 20, col: S1.col }, { v: 80, col: S3.col }, ...(lt > T.pos ? [{ v: 65, col: S4.col }] : []), ...(sink < 1 ? [{ v: 50, col: S2.col }] : [])];
      s.W.trk.paint((i) => territory(i, nodes, (ii) => {
        if (lt > T.pred && lt < T.s2 + 0.6 && ii <= 65 && ii >= sv) return [PAL.white, 1.6];
        if (ii > 50 && ii <= 65 && lt > T.pos && lt < T.rm) { const c = new THREE.Color(S3.col).lerp(new THREE.Color(S4.col), eOut(flip)); return [c, 1.05 + blink * (0.9 + 0.5 * Math.sin(lt * 9))]; }
        if (ii > 20 && ii <= 50 && lt > T.rm - 0.1) { const done = (ii - 20) / 30 <= sweep; return [done ? S4.col : S2.col, 1.05 + hi * (0.8 + 0.5 * Math.sin(lt * 9))]; }
        return null;
      }));
      const [rx, rz] = vp(57.5, R - 3.4); s.rL.g.position.set(rx, Y + 1.2, rz); s.rL.show(pulse(lt, T.range - 0.2, T.rm, 0.3));
      const [rx2, rz2] = vp(35, R - 2.4); s.rL2.g.position.set(rx2, Y + 1.2, rz2); s.rL2.set(lt > T.next + 0.6 ? '(20, 50] → S4' : '(20, 50]', lt > T.next + 0.6 ? '#efffe6' : '#ffffff'); s.rL2.show(eOut(P(lt, T.rm + 0.2, T.rm + 0.7)) * fadeOut(lt, d));
      // key：kC 搬到 S4；其余不动；移除 S2 后 kB 走到 S4
      const mv = P(lt, T.move + 0.4, T.move + 1.5), wk = eIO(P(lt, T.next + 0.2, T.next + 2.0));
      let si = 0;
      for (const q of s.ks) {
        const sv0 = s.S[q.o];
        if (q.n === 'kC') {
          const a = ringPt(slotV(80, 0)), b = ringPt(slotV(65, 0)), pp = arc3(a, b, eIO(mv), 3.6);
          const col = mv >= 1 ? S4.col : S3.col;
          q.k.b.at(...pp).look(...(mv > 0 && mv < 1 ? [b[0], b[2]] : mv >= 1 ? [S4.x, S4.z] : [S3.x, S3.z])).tint(col, 0.45).squash(mv >= 1 && lt < T.move + 1.6 ? 0.75 : 1).show(1);
          q.k.lb.g.position.set(pp[0], pp[1] + 1.5, pp[2]); q.k.lb.show(1);
          s.cube.at([lerp(S3.x, S4.x, eIO(mv)), Y + S3.h * 0.7 + hop(mv) * 3, lerp(S3.z, S4.z, eIO(mv))]).show(mv > 0 && mv < 1 ? 1 : 0);
          continue;
        }
        const stillA = pulse(lt, T.still - 0.1, T.rm - 0.2, 0.25);
        if (q.n === 'kB') {
          const v = lerp(slotV(50, 0), slotV(65, 2), wk), moving = wk > 0 && wk < 1;
          putKey(q.k, v, { y: moving ? hop((lt * 2.6) % 1) * 0.3 : 0, col: wk >= 1 ? S4.col : S2.col, ei: 0.45, tagShow: 1 - stillA });
          if (!moving) q.k.b.look(...(wk >= 1 ? [S4.x, S4.z] : [S2.x, S2.z]));
        } else { const v = slotV(sv0.v, q.j); putKey(q.k, v, { col: sv0.col, ei: 0.45, tagShow: 1 - stillA }); q.k.b.look(sv0.x, sv0.z); }
        const l = s.still[si++], [x, zz] = vp(slotV(sv0.v, q.j), R); l.g.position.set(x, Y + 3.0, zz); l.show(stillA);
      }
    },
    hud(s, lt, d, H) {
      const T = s.T;
      const a = pulse(lt, T.range - 0.2, T.rm - 0.2, 0.35);
      H.card(1340, 400, 520, { tag: 'ADD S4 = 65', title: 'Only one slice moves', lines: ['Predecessor: S2 = 50', ['(50, 65]  S3 → S4', H.COL.lime], ['Only kC moves; the rest stay', H.COL.mute]], color: H.COL.lime, a, size: 25 });
      const b = Math.min(inn(lt, T.rm), fadeOut(lt, d));
      H.card(1340, 380, 520, { tag: 'REMOVE S2 = 50', title: 'The next node takes it all', lines: [['(20, 50] → S4', H.COL.lime], ['Other ranges are unaffected', H.COL.mute]], color: H.COL.indigo, a: b, size: 25 });
      const c = Math.min(inn(lt, T.rule - 0.2), fadeOut(lt, d));
      const l1 = lt > T.cw - 0.1, l2 = lt > T.pre - 0.1;
      H.card(1340, 610, 520, { tag: 'RULE', title: 'Remember', lines: [[l1 ? 'Find the owner: clockwise' : ' ', H.COL.ink], [l2 ? 'Affected range: predecessor' : ' ', H.COL.amber]], color: H.COL.amber, a: c, size: 27 });
    },
  },

  // ───────── 地盘不均 → 虚拟节点（ch05 skew 开场 + vnode） ─────────
  vnode: {
    mood: 'action', stage: 'How · Virtual nodes',
    build(K) {
      const W = ringWorld(K, { machine: false });
      const PT = [[-2.1, 1.5], [2.1, 1.5], [0, -2.1]];
      const S = ['S1', 'S2', 'S3'].map((n, i) => node(K.root, n, 0, { h: 3.2, r: 0.8, at: PT[i] }));
      const VN = [[30, 0], [46, 1], [58, 2], [3, 1], [9, 2], [16, 0], [23, 1], [37, 2], [52, 0], [64, 1], [71, 0], [78, 2], [84, 1], [90, 0], [96, 2]];
      const T = { gap: K.say('the gaps are uneven'), crowd: K.say('These three are bunched together'), big: K.say('S1 owns more than half the ring'), lean: K.say('load tilts with it'), v: K.say('many positions on the ring'), cut: K.say('cut into small pieces'), cap: K.say('Give bigger machines more'), cost: K.say('But not too many') };
      const vt = VN.map((_, i) => (i < 3 ? -9 : T.v + 0.1 + (((i - 3) * 5 + 8) % 12) * 0.24));
      const py = VN.map(([, o]) => pylon(K.root, S[o].col));
      const links = VN.map(([v, o]) => { const [x, z] = vp(v, RP); const a = [S[o].x, S[o].top + 0.2, S[o].z], b = [x, Y + 1.9, z]; const mm = [(a[0] + b[0]) / 2, Y + 6.5, (a[2] + b[2]) / 2]; const bm = beam([a, mm, b], { color: S[o].col, r: 0.05, k: 1.6, dash: 10, segs: 60 }); K.root.add(bm.g); return bm; });
      const orbs = VN.map(([, o]) => glowBall(K.root, S[o].col, 0.3));
      const KV = Array.from({ length: 30 }, (_, i) => 1.5 + i * 3.33);
      const dots = KV.map(() => place(K.root, bit({ color: PAL.cyan, scale: 0.5 })));
      const hubL = tag(K.root, 'Physical machines', 'info', 0.6, 0, Y + 0.3, 4.1);
      const gaps = [[38, '16'], [52, '12'], [94, '72']].map(([v, t]) => { const [x, z] = vp(v, R - 3.6); return place(K.root, label(t, { size: 0.75, color: '#ffffff', bg: 'rgba(14,16,44,0.85)', border: PAL.indigo, font: MONO }), x, Y + 1.0, z); });
      return { W, S, VN, vt, py, links, orbs, KV, dots, hubL, gaps, T, share: [72, 16, 12] };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.fx.mood(0xff2244, 0.28 * pulse(lt, T.big - 0.2, T.v, 0.4));
      K.cam.orbit([lerp(5, 5.4, p), 1.5, lerp(0.8, 1.2, p)], lerp(-10, 8, p), lerp(56, 52, p), lerp(56, 54, p), 34);
      K.fx.dof(0.5, 0.28, 1.6);
      s.W.ticks.forEach((t, i) => t.show(i === 2 ? 1 - pulse(lt, T.gap - 0.1, T.v, 0.25) : 1));
      const hot = eOut(P(lt, T.lean - 0.3, T.lean + 0.5)) * (1 - eOut(P(lt, T.v, T.cut + 0.6)));
      s.S.forEach((sv, i) => sv.heat(i === 0 ? hot * 0.85 : 0));
      const live = [];
      s.VN.forEach(([v, o], i) => {
        const t0 = s.vt[i], f = P(lt, t0, t0 + 0.8), [x, z] = vp(v, RP), from = [s.S[o].x, s.S[o].top + 0.2, s.S[o].z];
        s.orbs[i].at(arc3(from, [x, Y + 1.8, z], eIO(f), 5)).show(f > 0 && f < 1 ? 1 : 0);
        const land = eBack(P(lt, t0 + 0.75, t0 + 1.15));
        s.py[i].at(x, Y, z).show(land);
        s.links[i].flow(lt).draw(eOut(f)).alpha(i < 3 ? 0.22 : lerp(0.9, 0.22, P(lt, t0 + 0.8, t0 + 1.8)));
        if (land > 0.5) live.push({ v, col: s.S[o].col, o });
      });
      const big = pulse(lt, T.big - 0.1, T.v - 0.2, 0.25);
      s.W.trk.paint((i) => territory(i, live, (ii, n) => (n.o === 0 && big > 0 && lt < T.v ? [new THREE.Color(PAL.cyan).lerp(new THREE.Color(PAL.red), hot), 1.05 + big * (0.25 + 0.25 * Math.sin(lt * 8))] : null)));
      s.dots.forEach((b, i) => { const v = s.KV[i], [x, z] = vp(v, R), n = owner(Math.ceil(v), live); b.at(x, Y + 0.32, z).face(th(v)).tint(n.col, 0.5).show(1); });
      s.share = [0, 0, 0]; for (let i = 0; i < 100; i++) s.share[owner(i, live).o]++;
      s.gaps.forEach((g, i) => g.show(pulse(lt, T.gap + i * 0.25, T.v - 0.2, 0.25)));
      s.hubL.show(inn(lt, 0.8));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      const a = eOut(P(lt, 0.8, 1.4)) * fadeOut(lt, d);
      if (a > 0.003) {
        H.panel(1340, 380, 520, 250, { a, accent: lt < T.v ? H.COL.red : H.COL.cyan });
        H.txt('Share of the ring · example', 1364, 420, { size: 20, weight: 800, f: H.DISP, color: lt < T.v ? H.COL.red : H.COL.cyan, ls: 3, a });
        [['S1', H.COL.cyan], ['S2', H.COL.indigo], ['S3', H.COL.amber]].forEach(([n, col], i) => {
          H.statBar(1364, 478 + i * 52, 380, n, s.share[i] / 100, { color: i === 0 && s.share[0] > 50 ? H.COL.red : col, a, size: 24 });
          H.txt(`${s.share[i]}%`, 1836, 478 + i * 52, { size: 24, color: H.COL.ink, align: 'right', a });
        });
      }
      const b = eOut(P(lt, T.cut - 0.2, T.cut + 0.4)) * fadeOut(lt, d);
      const L = [['Small pieces cancel the skew', H.COL.ink, T.cut], ['Bigger machine: more positions', H.COL.ink, T.cap], ['Too many: bigger table, more upkeep', H.COL.amber, T.cost]];
      H.card(1340, 660, 520, { tag: 'VIRTUAL NODES', title: 'Smaller pieces, more even', lines: L.map(([t, c, t0]) => [lt > t0 - 0.2 ? t : ' ', c]), color: H.COL.cyan, a: b, size: 23 });
    },
  },

  // ───────── 首领：名人热点（ch05 hot + ch01 celeb 的名人） ─────────
  hot: {
    mood: 'action', stage: 'Problem · Celebrity hotspot', portrait: { view: { w: 1230, cx: 575 } },
    build(K) {
      const W = ringWorld(K, { machine: false });
      const PT = [[-2.1, 1.5], [2.1, 1.5], [0, -2.1]];
      const S = ['S1', 'S2', 'S3'].map((n, i) => node(K.root, n, 0, { h: 3.2, r: 0.8, at: PT[i] }));
      const VN = [[30, 0], [46, 1], [58, 2], [3, 1], [9, 2], [16, 0], [23, 1], [37, 2], [52, 0], [64, 1], [71, 0], [78, 2], [84, 1], [90, 0], [96, 2]];
      const VX = [[6, 0], [12, 1], [19, 2], [27, 2], [34, 1], [41, 0], [49, 2], [55, 1], [68, 2], [75, 1], [81, 0], [93, 1]];
      const T = { boss: K.say('One last problem'), celeb: K.say('A flood of requests', -0.2), one: K.say('the same user ID'), half: K.say('lands on one node'), more: K.say('Adding nodes or virtual nodes'), same: K.say('one key has one home'), fix: K.say('copy it into several caches'), split: K.say('a popular counter'), ded: K.say('give the celebrity a dedicated shard') };
      const py = [...VN, ...VX].map(([, o]) => pylon(K.root, S[o].col));
      const KV = Array.from({ length: 30 }, (_, i) => 1.5 + i * 3.33).filter((v) => Math.abs(v - 61) > 2);
      const dots = KV.map(() => place(K.root, bit({ color: PAL.cyan, scale: 0.5 })));
      const HV = 61, [hx, hz] = vp(HV, R);
      const hk = place(K.root, bit({ color: PAL.amber, scale: 1.45 }));
      const crown = mesh(new THREE.ConeGeometry(0.3, 0.45, 5), glowMat(PAL.amber, 2.6)); hk.g.children[0].add(crown); crown.position.y = 1.15;
      const hl = tag(K.root, 'Celebrity · user 42', 'warn', 0.72, hx, Y + 3.6, hz);
      const flame = halo(PAL.red, 4.5, 0.6); flame.position.set(hx, Y + 1.0, hz); K.root.add(flame);
      const reqs = Array.from({ length: 22 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.55 })));
      const routes = S.map((sv) => { const a = [hx, Y + 1.6, hz], b = [sv.x, sv.top, sv.z], m = [(a[0] + b[0]) / 2, Y + 7.5, (a[2] + b[2]) / 2]; const bm = beam([a, m, b], { color: PAL.white, r: 0.09, k: 1.0, dash: 9, segs: 80 }); K.root.add(bm.g); return bm; });
      const copies = [0, 2].map(() => glowBall(K.root, PAL.white, 0.36));
      const oneL = tag(K.root, 'Still only on S2', 'bad', 0.62, S[1].x + 3.6, Y + 6.4, S[1].z);
      // 名人专用分片：环外的小岛
      const [dx, dz] = vp(HV, 19.5), ded = new THREE.Group(); K.root.add(ded); ded.position.set(dx, 0, dz);
      ded.add(island({ r: 3, seed: 33, deco: false, top: 0x4a2f4e }).g); const ds = silo({ r: 1.1, h: 3.0, color: PAL.amber }); ds.g.position.set(0.6, Y, -0.6); ded.add(ds.g);
      const dedL = tag(K.root, 'Celebrity\'s shard', 'warn', 0.62, dx + 0.6, Y + 4.8, dz - 0.6);
      const cL = [0, 2].map((i) => tag(K.root, 'Cache copy', 'ext', 0.5, S[i].x - (i ? 0 : 1.4), S[i].top + (i ? 2.3 : -1.6), S[i].z));
      return { W, S, VN, VX, py, KV, dots, HV, hx, hz, hk, hl, flame, reqs, routes, copies, oneL, ded, ds, dedL, cL, dx, dz, T, load: [0.33, 0.34, 0.33] };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const fixK = eOut(P(lt, T.fix + 0.4, T.fix + 1.8));
      K.fx.mood(0xff2244, (0.45 + 0.1 * Math.sin(lt * 2)) * (1 - fixK));
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(6.5, 6.0, p), 1.5, lerp(-1.5, -1, p)], lerp(18, 6, p), lerp(46, 50, p), lerp(48, 50, p), 34);
      K.fx.dof(0.5, 0.28, 1.6);
      s.W.ticks.forEach((t) => t.show(1));
      const nodes = [];
      [...s.VN, ...s.VX].forEach(([v, o], i) => {
        const extra = i >= s.VN.length, t0 = extra ? T.more + (i - s.VN.length) * 0.1 : -9, [x, z] = vp(v, RP);
        const sh = extra ? eBack(P(lt, t0, t0 + 0.4)) * 0.8 : 1;
        s.py[i].at(x, Y, z).show(sh); if (sh > 0.4) nodes.push({ v, col: s.S[o].col, o });
      });
      s.W.trk.paint((i) => territory(i, nodes, (ii) => (Math.abs(ii - s.HV) < 1.5 ? [PAL.amber, 1.1] : null)));
      s.dots.forEach((b, i) => { const v = s.KV[i], [x, z] = vp(v, R); b.at(x, Y + 0.32, z).face(th(v)).tint(owner(Math.ceil(v), nodes).col, 0.5).show(1); });
      const on = eOut(P(lt, T.half - 0.6, T.half + 0.2));
      const mvK = eIO(P(lt, T.ded + 0.4, T.ded + 1.4)), hp = arc3([s.hx, Y + 0.32, s.hz], [s.dx - 1.0, Y, s.dz + 1.2], mvK, 3), up = eOut(P(lt, T.ded - 0.4, T.ded + 0.6));
      s.ded.visible = up > 0.01; s.ded.position.y = -14 * (1 - up); s.ds.fill(0.3 + 0.5 * mvK); s.dedL.show(inn(lt, T.ded + 0.5));
      s.cL.forEach((l) => l.show(pulse(lt, T.fix + 1.0, T.split + 0.4, 0.3)));
      s.hk.at(hp[0], hp[1] + hop((lt * 1.2) % 1) * 0.15, hp[2]).look(0, 0).tint(PAL.amber, 0.4).show(eBack(P(lt, T.celeb - 0.3, T.celeb + 0.3)));
      s.hl.show(eOut(P(lt, T.celeb + 0.1, T.celeb + 0.5)) * (1 - P(lt, T.ded, T.ded + 0.4)));
      s.flame.visible = on * (1 - fixK) > 0.02; s.flame.material.opacity = on * (1 - fixK) * (0.7 + 0.3 * Math.sin(lt * 7));
      // 请求雨：从外圈落到名人这个 key 上
      s.reqs.forEach((b, i) => {
        const per = 1.6, t0 = T.half - 0.6 + (i / s.reqs.length) * per, k = lt - t0;
        if (k < 0) { b.show(0); return; }
        const ph = (k % per) / per, a = th(s.HV) + (rnd(i) - 0.5) * 0.6, r0 = R + 6 + rnd(i + 3) * 4;
        const from = [-r0 * Math.sin(a), Y + 3.5 + rnd(i + 7) * 2.5, r0 * Math.cos(a)], to = [hp[0], hp[1] + 0.7, hp[2]];
        const pp = arc3(from, to, Math.pow(ph, 1.4), 1.5);
        b.at(...pp).look(to[0], to[2]).tint(PAL.cyan, 0.5).show((ph < 0.92 ? 1 : 0) * eOut(P(k, 0, 0.3)));
      });
      // 路由：先全走 S2；复制到多份缓存后三台分担
      s.routes.forEach((r, i) => r.flow(lt * 2).draw(i === 1 ? on : eOut(P(lt, T.fix + 0.9, T.fix + 1.6))).alpha(1 - mvK));
      s.S.forEach((sv, i) => sv.heat(i === 1 ? on * lerp(1, 0.25, fixK) : 0));
      K.cam.shake(0.15 * pulse(lt, T.half, T.half + 1.2, 0.2));
      s.copies.forEach((c, j) => { const tgt = s.S[j === 0 ? 0 : 2], f = P(lt, T.fix + 0.2, T.fix + 1.0); c.at(arc3([s.S[1].x, s.S[1].top, s.S[1].z], [tgt.x, tgt.top, tgt.z], eIO(f), 2.5)).show(f > 0 && f < 1 ? 1 : 0); });
      s.oneL.show(pulse(lt, T.same - 0.2, T.fix + 0.2, 0.25));
      s.load = [lerp(0.17, 0.33, fixK) * on + (1 - on) * 0.33, lerp(0.67, 0.34, fixK) * on + (1 - on) * 0.34, lerp(0.16, 0.33, fixK) * on + (1 - on) * 0.33].map((v, i) => lerp(v, i === 2 ? 0.16 : 0.17, mvK));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      const a = eOut(P(lt, T.one - 0.2, T.one + 0.4)) * fadeOut(lt, d);
      if (a > 0.003) {
        H.panel(1340, 380, 520, 250, { a, accent: H.COL.red });
        H.txt('Request load · example', 1364, 420, { size: 20, weight: 800, f: H.DISP, color: H.COL.red, ls: 3, a });
        [['S1', H.COL.cyan], ['S2', H.COL.indigo], ['S3', H.COL.amber]].forEach(([n, col], i) => {
          const v = s.load[i];
          H.statBar(1364, 478 + i * 52, 380, n, v, { color: v > 0.5 ? H.COL.red : col, a, size: 24 });
          H.txt(`${Math.round(v * 100)}%`, 1836, 478 + i * 52, { size: 24, color: H.COL.ink, align: 'right', a });
        });
      }
      const b = eOut(P(lt, T.fix - 0.2, T.fix + 0.4)) * fadeOut(lt, d);
      const L = [['Repeated reads: several caches', H.COL.lime, T.fix], ['Hot counter: sub-counters, then sum', H.COL.ink, T.split], ['Own shard: isolated, still limited', H.COL.amber, T.ded]];
      H.card(1340, 650, 520, { tag: 'HOT KEY', title: 'What is the hotspot doing?', lines: L.map(([t, c, t0]) => [lt > t0 - 0.2 ? t : ' ', c]), color: H.COL.amber, a: b, size: 22 });
    },
  },

  // ───────── 落地：迁移四步 + 节点表一致（ch05 deploy） ─────────
  migrate: {
    mood: 'calm', stage: 'In practice · How data moves', portrait: { view: { w: 1150, cx: 500 } },
    build(K) {
      const W = ringWorld(K, { machine: false });
      const S = [node(K.root, 'S1', 20), node(K.root, 'S2', 50), node(K.root, 'S3', 80), node(K.root, 'S4', 65)];
      const ks = [['kA', 10, 0, 0], ['kB', 35, 1, 0], ['kC', 60, 2, 0], ['kD', 90, 0, 1]].map(([n, v, o, j]) => ({ n, v, o, j, k: keyBot(K.root, n, v) }));
      const T = { copy: K.say('A real migration copies first'), rate: K.say('throttled all the way'), check: K.say('then verifies'), route: K.say('finally switches the routing'), cli: K.say('Every client\'s node table'), diff: K.say('Otherwise the same key') };
      const GV = 72.5, gt = gate({ w: 2.4, h: 1.8, bars: 3, color: PAL.amber }), [gx, gz] = vp(GV, R); gt.g.position.set(gx, Y, gz); gt.g.rotation.y = Math.PI - th(GV) + Math.PI / 2; K.root.add(gt.g);
      const pk = Array.from({ length: 6 }, () => glowBall(K.root, PAL.amber, 0.3));
      const ok = tag(K.root, '✓ Verified', 'ok', 0.66, S[3].x, S[3].top + 3.7, S[3].z);
      const rate = tag(K.root, 'Throttled', 'warn', 0.6, gx, Y + 3.2, gz);
      const cl = [place(K.root, bit({ color: PAL.cyan, scale: 0.9 })), place(K.root, bit({ color: PAL.cyan, scale: 0.9 }))];
      const clp = [[2.2, Y, 1.6], [-0.6, Y, -2.6]];
      const cll = [tag(K.root, 'Node table v8', 'ok', 0.58), tag(K.root, 'Node table v7 · old', 'bad', 0.58)];
      const tgt = [S[3], S[2]].map((sv) => [sv.x, Y + 2.2, sv.z]);
      const shots = clp.map((c, i) => { const a = [c[0], Y + 1.2, c[2]], b = tgt[i], m = [(a[0] + b[0]) / 2, Y + 5.5, (a[2] + b[2]) / 2]; const bm = beam([a, m, b], { color: i ? PAL.red : PAL.lime, r: 0.09, k: 2.2, dash: 8, segs: 80 }); K.root.add(bm.g); return bm; });
      const two = tag(K.root, 'One key, two destinations', 'bad', 0.66, 1.5, Y + 0.6, 5.2);
      return { W, S, ks, GV, gt, pk, ok, rate, cl, clp, cll, shots, two, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const z = eIO(P(lt, T.cli - 0.8, T.cli + 0.8));
      K.cam.orbit([lerp(7, 5, z), 1.5, lerp(-1.5, -0.5, z)], lerp(20, 8, z) + P(lt, 0, d) * 3, lerp(48, 52, z), lerp(49, 52, z), 34);
      K.fx.dof(0.5, 0.28, 1.6);
      s.W.hb.spin(lt); s.W.ticks.forEach((t) => t.show(1));
      const [S1, S2, S3, S4] = s.S;
      S1.heat(0); S2.heat(0); S3.heat(0, 0.6 * pulse(lt, T.copy, T.route, 0.3)); S4.heat(0, pulse(lt, T.check - 0.1, T.check + 1.0, 0.2));
      // 复制 + 限速：数据从 S3 沿环逆时针送到 S4，过闸一个一个放
      let gOpen = 0;
      s.pk.forEach((pk, i) => {
        const t0 = T.copy + 0.1 + i * 0.5, k = P(lt, t0, t0 + 2.2), v = lerp(79, 66, k);
        pk.at(ringPt(v, R, Y + 0.95 + Math.sin(k * Math.PI) * 0.2)).show(k > 0 && k < 1 ? 1 : 0);
        if (Math.abs(v - s.GV) < 1.2 && k > 0 && k < 1) gOpen = 1;
      });
      s.gt.open(gOpen * 0.85); s.gt.lamp(gOpen ? PAL.lime : PAL.amber);
      s.rate.show(pulse(lt, T.rate - 0.2, T.route + 0.8, 0.25));
      s.ok.show(pulse(lt, T.check - 0.1, T.cli + 0.6, 0.25));
      // 切换路由：(50,65] 归 S4，kC 跳过去
      const sw = P(lt, T.route + 0.1, T.route + 0.9);
      const nodes = [{ v: 20, col: S1.col }, { v: 50, col: S2.col }, { v: 80, col: S3.col }, { v: 65, col: S4.col }];
      s.W.trk.paint((i) => territory(i, nodes, (ii) => (ii > 50 && ii <= 65 && sw < 1 ? [new THREE.Color(S3.col).lerp(new THREE.Color(S4.col), eOut(sw)), 1.05 + pulse(lt, T.copy, T.route + 1.0, 0.3) * 0.5 * (1 + Math.sin(lt * 6))] : null)));
      const mv = P(lt, T.route + 0.2, T.route + 1.2);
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
      const ca = eBack(P(lt, T.cli - 0.2, T.cli + 0.3));
      s.cl.forEach((b, i) => { const c = s.clp[i]; b.at(c[0], c[1] + hop((lt * 1.3 + i * 0.5) % 1) * 0.1, c[2]).look(s.S[i ? 2 : 3].x, s.S[i ? 2 : 3].z).tint(PAL.cyan, 0.45).show(ca); s.cll[i].g.position.set(c[0], Y + 2.1, c[2]); s.cll[i].show(eOut(P(lt, T.cli, T.cli + 0.4))); });
      s.shots.forEach((bm, i) => bm.flow(lt * 2).draw(eOut(P(lt, T.diff - 0.1 + i * 0.3, T.diff + 0.6 + i * 0.3))));
      s.two.show(eOut(P(lt, T.diff + 0.8, T.diff + 1.3)));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      const a = eOut(P(lt, T.copy - 0.6, T.copy)) * fadeOut(lt, d);
      if (a <= 0.003) return;
      const st = [['Copy data (and new writes)', T.copy], ['Throttle throughout', T.rate], ['Verify', T.check], ['Switch routing', T.route]];
      H.panel(1340, 380, 520, 268, { a, accent: H.COL.amber });
      H.txt('Four steps · The ring won\'t move data', 1364, 420, { size: 20, weight: 800, f: H.DISP, color: H.COL.amber, ls: 2, a });
      st.forEach(([t, t0], i) => {
        const on = eOut(P(lt, t0 - 0.2, t0 + 0.3));
        H.txt(`${i + 1}`, 1384, 474 + i * 48, { size: 26, weight: 800, f: H.MONO, color: on > 0.5 ? H.COL.lime : H.COL.dim, a });
        H.txt(t, 1424, 474 + i * 48, { size: 26, weight: 700, color: on > 0.5 ? H.COL.ink : H.COL.dim, a, glow: on * 10, glowC: H.COL.lime });
      });
    },
  },

  // ───────── 新做：分区的代价（取舍） ─────────
  cost: {
    mood: 'calm', stage: 'Trade-off · The cost of partitioning',
    build(K) {
      const R0 = K.root;
      place(R0, island({ r: 15, seed: 81, tiles: true }), 0, 0, 0);
      const SX = [-9, -3, 3, 9], SZ = -3;
      const sh = SX.map((x) => place(R0, silo({ r: 1.5, h: 3.4, color: PAL.indigo }), x, Y, SZ));
      const lsh = SX.map((x, i) => tag(R0, `Shard ${i}`, 'name', 0.58, x, Y + 5.0, SZ));
      const app = place(R0, tower({ w: 2.6, d: 2.6, h: 2.0, color: 0x33437e, seed: 77, light: PAL.cyan, roof: false }), 0, Y, 8.2);
      const appL = tag(R0, 'App', 'name', 0.58, -2.6, Y + 1.0, 10.4);
      const q = SX.map(() => place(R0, packet(PAL.cyan, 0.6)));
      const qL = tag(R0, '', 'warn', 0.6);
      const mg = place(R0, ring(1.8, { color: PAL.amber, w: 0.14, k: 2 }), 0.8, Y + 0.05, 3.4);
      const join = beam([[-9, Y + 3.8, SZ], [-3, Y + 7.2, SZ - 1], [3, Y + 7.2, SZ - 1], [9, Y + 3.8, SZ]], { color: PAL.red, r: 0.07, k: 1.6 }); R0.add(join.g);
      const joinL = tag(R0, '', 'bad', 0.64, 0, Y + 8.6, SZ - 1);
      const den = place(R0, chip('User + city', PAL.amber, 4.2, 1.3));
      const tx = place(R0, txBox(10.2, 5.2, 4.4, PAL.red), 6, Y, SZ);
      const txL = tag(R0, 'One write, two shards → Lesson 13', 'warn', 0.56, 6, Y + 6.4, SZ);
      const T = { cost: K.say('Partitioning has a cost'), byId: K.say('Query by user ID', -0.3), one: K.say('you ask one shard', -0.3), city: K.say('Find users by city', -0.3), all: K.say('you ask every shard', -0.2), join: K.say('Cross-shard joins are hard', -0.3), den: K.say('we often denormalize', -0.2), tx: K.say('One operation that changes two shards', -0.3), wait: K.say('So don\'t rush to split', -0.2), first: K.say('a single database'), then: K.say('When they can\'t keep up') };
      const A0 = [0, Y + 2.6, 7.8], TOP = (i) => [SX[i], Y + 4.0, SZ], MG = [0.8, Y + 0.9, 3.4];
      return { sh, lsh, app, appL, q, qL, mg, join, joinL, den, tx, txL, T, SX, SZ, A0, TOP, MG };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-1, 17, 31], [2.5, 2, 0]], [T.city, [0, 18, 31], [2.5, 2, 0]], [T.join + 0.6, [1, 19, 30], [2.5, 3, -1]], [T.tx + 0.6, [4, 18, 29], [4, 3, -1]], [T.wait, [2, 20, 33], [3, 2, 0]], [d, [1.5, 20, 34], [3, 2, 0]]]);
      K.cam.set(cam[0], cam[1], 40);
      K.fx.dof(0.5, 0.25, 2.0);
      s.app.blink(lt); s.appL.show(1);
      s.sh.forEach((x, i) => { x.fill(0.45); x.color(PAL.indigo, 2.4); });
      s.lsh.forEach((l) => l.show(1));
      // ① 按用户 ID 查：只问 1 号分片
      const k1 = P(lt, T.byId, T.byId + 1.0), k1b = P(lt, T.one + 0.2, T.one + 1.1);
      // ② 按城市查：问遍四片，回到合并点
      const k2 = P(lt, T.city + 0.3, T.city + 1.3), k2b = P(lt, T.all + 0.4, T.all + 1.4);
      s.q.forEach((pk, i) => {
        let pos = null, col = PAL.cyan;
        if (i === 1 && k1 > 0 && k1b < 1 && lt < T.city) { pos = k1 < 1 ? arc3(s.A0, s.TOP(1), eIO(k1), 3) : arc3(s.TOP(1), s.A0, eIO(k1b), 3); col = k1 >= 1 ? PAL.lime : PAL.cyan; }
        else if (lt > T.city && k2 > 0 && k2b < 1) { pos = k2 < 1 ? arc3(s.A0, s.TOP(i), eIO(k2), 3) : arc3(s.TOP(i), s.MG, eIO(k2b), 3); col = k2 >= 1 ? PAL.amber : PAL.cyan; }
        if (pos) pk.at(pos).tint(col).show(1); else pk.show(0);
      });
      s.sh.forEach((x, i) => x.color(PAL.indigo, 2.4 + 1.6 * (i === 1 ? pulse(lt, T.byId + 0.9, T.one + 0.4, 0.15) : 0) + 1.6 * pulse(lt, T.city + 1.2, T.all + 0.5, 0.15)));
      s.mg.show(pulse(lt, T.all + 0.3, T.join, 0.3)); s.mg.color(PAL.amber, 1.8 + 0.6 * Math.sin(lt * 6));
      const qa = lt < T.city ? pulse(lt, T.byId + 0.2, T.city - 0.2, 0.25) : pulse(lt, T.city + 0.3, T.join - 0.1, 0.25);
      s.qL.set(lt < T.city ? 'By user ID: ask one shard' : 'By city: ask every shard, then merge'); restyle(s.qL, lt < T.city ? 'ok' : 'warn');
      s.qL.g.position.set(lt < T.city ? -3 : 0, Y + 7.6, s.SZ); s.qL.show(qa);
      // ③ 跨分片 JOIN → 反规范化
      const dn = lt > T.den;
      s.join.flow(lt).draw(eOut(P(lt, T.join, T.join + 0.6))).alpha(1 - P(lt, T.tx - 0.4, T.tx)); s.join.color(dn ? PAL.amber : PAL.red, 1.6);
      s.joinL.set(dn ? 'Denormalize: needed fields in one table' : 'Cross-shard JOIN ✕'); restyle(s.joinL, dn ? 'warn' : 'bad'); s.joinL.show(pulse(lt, T.join + 0.3, T.tx - 0.2, 0.3));
      const dk = P(lt, T.den + 0.3, T.den + 1.0);
      s.den.g.position.set(s.SX[1] - 1.2, lerp(Y + 9, Y + 0.5, eIn(dk)), s.SZ + 3.0); s.den.g.rotation.x = 0.45; s.den.show(dk > 0 ? 1 - P(lt, T.wait - 0.4, T.wait) : 0);
      // ④ 跨两片的事务
      const tk = eBack(P(lt, T.tx, T.tx + 0.5)), tf = 1 - P(lt, T.wait - 0.4, T.wait);
      s.tx.show(tk * tf); s.tx.color(PAL.red, 1.4 + 0.5 * Math.sin(lt * 5), 0.04);
      s.txL.show(inn(lt, T.tx + 0.3) * tf);
    },
    hud(s, lt, d, H) {
      const T = s.T;
      const a = pulse(lt, T.city, T.wait - 0.1, 0.35);
      const L = [['Cross-shard query: ask all, merge', H.COL.ink, T.city], ['Cross-shard JOIN → denormalize', H.COL.amber, T.join], ['Cross-shard transaction → Lesson 13', H.COL.red, T.tx]];
      H.card(1340, 330, 520, { tag: 'COST', title: 'What gets harder', lines: L.map(([t, c, t0]) => [lt > t0 - 0.2 ? t : ' ', c]), color: H.COL.amber, a, size: 24 });
      const b = Math.min(inn(lt, T.wait), fadeOut(lt, d));
      H.card(1340, 330, 520, { tag: 'WHEN TO SPLIT', title: 'Don\'t rush to split', lines: [[lt > T.first - 0.2 ? 'First: one DB + replicas + cache' : ' ', H.COL.lime], [lt > T.then - 0.2 ? 'Split when data or writes outgrow it' : ' ', H.COL.ink], [lt > T.then + 0.4 ? 'Wrong key: costly moves and queries' : ' ', H.COL.amber]], color: H.COL.lime, a: b, size: 24 });
    },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const W = ringWorld(K);
      const S = [node(K.root, 'S1', 20), node(K.root, 'S3', 80), node(K.root, 'S4', 65)];
      const nodes = S.map((sv) => ({ v: sv.v, col: sv.col }));
      const ks = Array.from({ length: 12 }, () => keyBot(K.root, '', 0, { withTag: false, scale: 0.8 }));
      K.meta.stars[0].at = K.say('the shard key decides', -0.3); K.meta.stars[1].at = K.say('scaling out moves only a small slice', -0.3); K.meta.stars[2].at = K.say('handle hotspots separately', -0.3);
      return { W, S, nodes, ks };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([0, lerp(2, 5, p), 0], lerp(-20, 20, p), lerp(40, 48, p), lerp(46, 58, p), 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.W.hb.spin(lt); s.W.ticks.forEach((t) => t.show(0));
      for (const sv of s.S) { sv.lb.show(0); sv.heat(0, 0.3 * Math.max(0, Math.sin(lt * 2 + sv.v))); }
      s.W.trk.paint((i) => territory(i, s.nodes, (ii) => [new THREE.Color(owner(ii, s.nodes).col), 1.0 + 0.5 * Math.max(0, Math.sin(ii * 0.25 - lt * 5))]));
      s.ks.forEach((k, i) => { const v = i * 8.33 + lt * 5; putKey(k, v, { y: hop((lt * 1.8 + i * 0.13) % 1) * 0.5, col: owner(Math.ceil(wrap(v)) % 100, s.nodes).col, ei: 0.5 }); });
    },
  },
};

// ───────── 音效节拍 ─────────
scenes.title.cues = () => [[2.0, 'whoosh', 0.4]];
scenes.split.cues = (K, s) => [...[0, 2, 4, 6].map((i) => [0.5 + i * ((s.T.top - 0.2) / 8) + 0.7, 'drop', 0.35]), [s.T.cap, 'deny', 0.5], [s.T.sp + 0.2, 'impact', 0.6], ...[0, 1, 2, 3].map((i) => [s.T.sp + 0.4 + i * 0.15, 'pop', 0.4]), ...[0, 1, 2, 3].map((i) => [s.T.same + i * 0.2 + 0.6, 'drop', 0.35]), [s.T.rep, 'clink', 0.5], [s.T.par, 'select', 0.5]];
scenes.key.cues = (K, s) => [...s.sched.map((t, i) => [HASH[i] === 17 ? s.T.go + 0.85 : t + 1.15, 'pop', 0.35]), [s.T.calc, 'tick', 0.6]];
scenes.rehash.cues = (K, s) => [[s.T.n, 'rise'], [s.T.n5, 'clink', 0.7], ...s.mt.filter((_, i) => s.moved[i]).map((t) => [t + 0.85, 'jump', 0.35]), [s.T.whole, 'rain', 0.7], [s.T.peak, 'impact']];
scenes.ring.cues = (K, s) => [[s.T.line - 0.3, 'whoosh', 0.6], [s.T.join, 'rise', 0.7], [s.T.ring, 'lock', 0.8], ...s.sT.map((t) => [t + 0.9, 'drop', 0.5])];
scenes.lookup.cues = (K, s) => [...s.spec.map((sp) => [sp.tl, 'packet', 0.4]), ...s.spec.map((sp) => [sp.te, 'pass', 0.5]), [s.t5, 'deny', 0.5]];
scenes.add.cues = (K, s) => [[s.T.s4, 'packet', 0.5], [s.T.pos, 'rise', 0.7], [s.T.pred, 'ff', 0.5], [s.T.range + 0.2, 'chime', 0.6], [s.T.move + 0.4, 'jump', 0.6], [s.T.move + 1.5, 'pass', 0.5], [s.T.rm, 'drop', 0.8], [s.T.next, 'reset', 0.6], [s.T.next + 2.0, 'pass', 0.5], [s.T.cw, 'select', 0.6], [s.T.pre, 'select', 0.6]];
scenes.vnode.cues = (K, s) => [[s.T.lean, 'deny', 0.5], ...s.vt.slice(3).map((t) => [t + 0.8, 'pop', 0.35]), [s.T.cut + 0.4, 'chime', 0.5]];
scenes.hot.cues = (K, s) => [[s.T.half - 0.3, 'rain', 0.7], [s.T.more, 'pop', 0.5], [s.T.same, 'deny', 0.6], [s.T.fix + 0.2, 'packet', 0.6], [s.T.fix + 1.0, 'shield', 0.7], [s.T.ded, 'lock', 0.5]];
scenes.migrate.cues = (K, s) => [[s.T.copy + 0.1, 'packet', 0.5], [s.T.rate, 'tick', 0.6], [s.T.check, 'chime', 0.6], [s.T.route + 0.3, 'jump', 0.5], [s.T.diff + 0.3, 'deny', 0.7]];
scenes.cost.cues = (K, s) => [[s.T.byId, 'packet', 0.5], [s.T.byId + 1.0, 'pass', 0.5], [s.T.city + 0.3, 'whoosh', 0.5], [s.T.all + 1.4, 'clink', 0.5], [s.T.join, 'deny', 0.6], [s.T.den + 1.0, 'drop', 0.5], [s.T.tx, 'lock', 0.6], [s.T.wait, 'chime', 0.5]];
