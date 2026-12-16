// 第 17 关 · 附近好友「点亮好友雷达」
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, tank, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, canvasTex, tree, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, countUp } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 17, title: 'Nearby Friends', en: 'Nearby Friends', quest: 'Light Up the Friend Radar',
  objectives: ['Open a persistent connection', 'Push to nearby friends', 'Survive 10M+ pushes/s'],
  stars: [{ word: 'WebSocket', sub: 'server can push anytime' }, { word: 'Channels', sub: 'publish once, all friends hear' }, { word: 'Sharding', sub: 'survive 14M pushes/s' }],
  events: [
    { type: 'objective', idx: 0, at: ['ws', 'the server can push to it at any time', 1.6] },
    { type: 'achieve', text: 'Gear: Per-user channel', at: ['channel', 'every subscriber gets it at once', 0.8] },
    { type: 'achieve', text: 'Gear: Distance filter', at: ['filter', 'Dropped', 0.6] },
    { type: 'objective', idx: 1, at: ['filter', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Gear: TTL location cache', at: ['cache', 'we treat them as offline', 0] },
    { type: 'boss', text: 'Boss: The Push Flood', at: ['scale', 0.5] },
    { type: 'defeat', text: 'The Push Flood', at: ['shard', 'The flood is split up', 0.5] },
    { type: 'objective', idx: 2, at: ['shard', 'vEnd', 0.3] },
    { type: 'warn', text: 'Channel moves: resubscribe', at: ['move', 'When a channel moves', 0] },
    { type: 'achieve', text: 'Gear: Consistent hashing', at: ['move', 'Consistent hashing', 0.3] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, loc: PAL.amber, redis: PAL.pink, ws: PAL.indigo };
const TAU = Math.PI * 2;
const out = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));

// ───────── 本章专用道具 ─────────
/** 位置图钉：一次“位置上报”。发光球头 + 下尖 */
function pin(color = PAL.amber, s = 1) {
  const g = new THREE.Group(), m = glowMat(color, 2.2);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 14), m); head.position.y = 0.78; g.add(head);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.6, 16), m); tip.rotation.x = Math.PI; tip.position.y = 0.36; g.add(tip);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), glowMat(0x1a1840, 1)); dot.position.set(0, 0.82, 0.24); g.add(dot);
  const hl = halo(color, 2, 0.7); hl.position.y = 0.7; g.add(hl);
  const o = {
    g,
    at(x, y, z) { g.position.set(x, y, z); return o; },
    show(a = 1) { g.visible = a > 0.01; g.scale.setScalar(s * Math.max(0.001, a)); return o; },
    color(c, k = 2.2) { setGlow(m, c, k); hl.material.color.set(c).multiplyScalar(0.7); return o; },
  };
  return o;
}
/** 手机：屏幕上有一个定位点 */
function phone(root, x, y, z, ry = 0, s = 1) {
  const ph = new THREE.Group();
  ph.add(mesh(new RoundedBoxGeometry(2.4, 4.2, 0.4, 4, 0.3), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })));
  const scrM = glowMat(0x2a3a8a, 1.0); const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 3.7), scrM); scr.position.z = 0.21; ph.add(scr);
  const dotM = glowMat(PAL.amber, 2); const dot = new THREE.Mesh(new THREE.CircleGeometry(0.32, 24), dotM); dot.position.set(0, 0.4, 0.22); ph.add(dot);
  for (let k = 0; k < 3; k++) { const ln = new THREE.Mesh(new THREE.PlaneGeometry(1.4 - k * 0.3, 0.12), glowMat(0x6c7ad8, 1)); ln.position.set(0, -0.6 - k * 0.32, 0.22); ph.add(ln); }
  ph.children.forEach((m) => (m.position.y += 2.1));
  ph.rotation.y = ry; ph.scale.setScalar(s); place(root, ph, x, y, z);
  return { g: ph, flash(k, c = PAL.lime) { setGlow(scrM, new THREE.Color(0x2a3a8a).lerp(new THREE.Color(c), clamp(k)), 1 + k * 0.8); } };
}
/** 频道信标：Redis Pub/Sub 里的一个频道。pulse(k) = 发布时的扩散波 */
function beacon(color = PAL.pink, h = 3) {
  const g = new THREE.Group();
  addY(g, mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.4, 24), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })), 0.2);
  addY(g, mesh(new THREE.CylinderGeometry(0.18, 0.28, h, 12), mat(0x3a3d78, { rough: 0.35, clearcoat: 0.8 })), h / 2 + 0.3);
  const em = glowMat(color, 2.2);
  const rg = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.07, 8, 40), em); rg.rotation.x = Math.PI / 2; rg.position.y = h + 0.3; g.add(rg);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), em); orb.position.y = h + 0.3; g.add(orb);
  const hl = halo(color, 2.6, 0.8); hl.position.y = h + 0.3; g.add(hl);
  const wm = glowMat(color, 1.6, { opacity: 0.8, additive: true, side: THREE.DoubleSide });
  const wave = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.05, 48), wm); wave.rotation.x = -Math.PI / 2; wave.position.y = h + 0.3; g.add(wave);
  const o = {
    g, top: h + 0.3,
    glow(k, c = color) { setGlow(em, c, 0.5 + 2.2 * k); hl.material.color.set(c).multiplyScalar(0.25 + 0.6 * k); return o; },
    pulse(k) { wave.visible = k > 0 && k < 1; wave.scale.setScalar(1 + eOut(k) * 3.5); wm.opacity = 0.8 * (1 - k); return o; },
    show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
  };
  o.pulse(0); return o;
}
/** 粒子群（洪流）：InstancedMesh，set(i,x,y,z,s) 后 done() */
function swarm(n, color = PAL.cyan, size = 0.13, k = 2.6) {
  const im = new THREE.InstancedMesh(new THREE.OctahedronGeometry(size, 0), glowMat(color, k), n); im.frustumCulled = false;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(), Pp = V();
  const o = {
    g: im,
    set(i, x, y, z, s = 1) { Pp.set(x, y, z); S.setScalar(Math.max(0.0001, s)); M.compose(Pp, Q, S); im.setMatrixAt(i, M); return o; },
    done() { im.instanceMatrix.needsUpdate = true; return o; },
    color(c, kk = k) { setGlow(im.material, c, kk); return o; },
  };
  return o;
}
/** 雷达：外圈 + 内圈 + 旋转扇面。扇面覆盖角度 [a, a+0.8]（角度 = atan2(-z, x)） */
function radar(root, r, color = PAL.cyan) {
  const g = new THREE.Group(); root.add(g);
  const r1 = ring(r, { color, w: 0.14, k: 1.8 }); g.add(r1.g);
  const r2 = ring(r * 0.5, { color, w: 0.06, k: 1.1 }); g.add(r2.g);
  const sw = new THREE.Mesh(new THREE.CircleGeometry(r, 48, 0, 0.8), glowMat(color, 0.9, { opacity: 0.3, additive: true, side: THREE.DoubleSide }));
  sw.rotation.x = -Math.PI / 2; sw.position.y = 0.06; const swG = new THREE.Group(); swG.add(sw); g.add(swG);
  return { g, r1, r2, sw: swG, set(a) { swG.rotation.y = a; } };
}
/** 把网格加进组并设置它自己的高度（注意：g.add() 返回的是 g，不是网格） */
function addY(g, m, y) { m.position.y = y; g.add(m); return m; }
const angOf = (x, z) => Math.atan2(-z, x);
const wrap = (a) => ((a % TAU) + TAU) % TAU;
/** 地图浮岛：岛 + 发光街道 + 低矮街区。clear = [[x,z,r],...] 不放房子的区域 */
function mapIsland(root, { r = 16, seed = 1, top = 0x24365a, clear = [], houses = true, x = 0, y = 0, z = 0 } = {}) {
  const isl = place(root, island({ r, seed, top, deco: false }), x, y, z);
  const R = r - 0.6, step = 5.2, roads = [];
  for (let v = -R; v <= R; v += step) roads.push(v + step / 2);
  const tex = canvasTex(1024, 1024, (cx, w) => {
    cx.fillStyle = '#000'; cx.fillRect(0, 0, w, w);
    const toPx = (u) => ((u + R) / (2 * R)) * w;
    cx.lineCap = 'round';
    roads.forEach((v, i) => {
      const main = i % 2 === 0; cx.strokeStyle = main ? 'rgba(110,200,255,0.34)' : 'rgba(110,200,255,0.16)'; cx.lineWidth = main ? 11 : 5;
      cx.beginPath(); cx.moveTo(toPx(v), 0); cx.lineTo(toPx(v), w); cx.stroke(); cx.beginPath(); cx.moveTo(0, toPx(v)); cx.lineTo(w, toPx(v)); cx.stroke();
    });
    // 一条斜穿的林荫大道 + 一条河
    cx.strokeStyle = 'rgba(255,192,77,0.22)'; cx.lineWidth = 9; cx.beginPath(); cx.moveTo(0, w * 0.15); cx.lineTo(w, w * 0.9); cx.stroke();
    cx.strokeStyle = 'rgba(80,140,255,0.30)'; cx.lineWidth = 30; cx.beginPath(); cx.moveTo(w * 0.05, w * 0.75); cx.bezierCurveTo(w * 0.35, w * 0.6, w * 0.55, w * 1.0, w * 0.95, w * 0.62); cx.stroke();
  });
  const disk = new THREE.Mesh(new THREE.CircleGeometry(R, 72), new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  disk.rotation.x = -Math.PI / 2; disk.position.set(x, y + Y + 0.015, z); root.add(disk);
  if (houses) {
    const cols = [0x3b3f82, 0x463a7e, 0x33437e, 0x4a3f6e, 0x2f3c74];
    let n = 0;
    for (let i = 0; i < roads.length - 1; i++) for (let j = 0; j < roads.length - 1; j++) {
      const cxw = (roads[i] + roads[i + 1]) / 2, czw = (roads[j] + roads[j + 1]) / 2;
      for (let k = 0; k < 2; k++) {
        const hx = cxw + (rnd(seed * 31 + i * 7 + j * 13 + k) - 0.5) * 2.4, hz = czw + (rnd(seed * 17 + i * 11 + j * 5 + k * 3) - 0.5) * 2.4;
        if (Math.hypot(hx, hz) > R - 1.6) continue;
        if (clear.some(([qx, qz, qr]) => Math.hypot(hx - qx, hz - qz) < qr)) continue;
        if (rnd(seed * 3 + n * 1.7) < 0.35) { n++; continue; }
        const w = 0.8 + rnd(n * 5 + seed) * 0.9, h = 0.35 + Math.pow(rnd(n * 9 + seed), 2) * 1.6;
        const b = mesh(new RoundedBoxGeometry(w, h, w * (0.7 + rnd(n) * 0.5), 2, 0.1), mat(cols[n % cols.length], { rough: 0.5, clearcoat: 0.4, emissive: PAL.amber, ei: rnd(n * 3) < 0.3 ? 0.18 : 0 }));
        b.position.set(x + hx, y + Y + h / 2, z + hz); root.add(b); n++;
      }
    }
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + rnd(seed + i) * 0.4, d = R - 0.6; const t = tree(0.7 + rnd(i * 5 + seed) * 0.5, seed + i); t.position.set(x + Math.cos(a) * d, y + Y, z + Math.sin(a) * d); root.add(t); }
  }
  return isl;
}
/** 小精灵在地图上闲逛：返回 [x, z, 朝向] */
function wander(i, lt, cx, cz, rr = 1.6, sp = 0.35) {
  const a = rnd(i * 3 + 1) * TAU + lt * sp * (i % 2 ? 1 : -1), b = a * 2 + rnd(i) * 3;
  const x = cx + Math.cos(a) * rr, z = cz + Math.sin(b) * rr * 0.6;
  const dx = -Math.sin(a) * rr * (i % 2 ? 1 : -1), dz = Math.cos(b) * rr * 1.2 * (i % 2 ? 1 : -1);
  return [x, z, Math.atan2(dx, dz)];
}
/** 哈希环 + 节点（Redis 集群） */
function hashRing(root, R, n, { y = Y + 0.25, color = PAL.cyan } = {}) {
  const em = glowMat(color, 1.6);
  const tor = new THREE.Mesh(new THREE.TorusGeometry(R, 0.12, 10, 160), em); tor.rotation.x = Math.PI / 2; tor.position.y = y; root.add(tor);
  const tor2 = new THREE.Mesh(new THREE.TorusGeometry(R, 0.6, 2, 160), glowMat(color, 0.35, { opacity: 0.18, additive: true })); tor2.rotation.x = Math.PI / 2; tor2.scale.z = 0.05; tor2.position.y = y - 0.05; root.add(tor2);
  const ang = (i) => -Math.PI / 2 + (i / n) * TAU + (rnd(i * 7 + 3) - 0.5) * 0.12;
  const nodes = Array.from({ length: n }, (_, i) => {
    const a = ang(i), x = Math.cos(a) * R, z = Math.sin(a) * R;
    const s = place(root, silo({ r: 0.75, h: 1.9, color: PAL.pink, layers: 2 }), x, Y, z);
    return { s, a, x, z };
  });
  return { tor, em, nodes, R, pos: (a, r = R) => [Math.cos(a) * r, Math.sin(a) * r] };
}
/** 注册中心：ZooKeeper / etcd 灯塔（底座 + 旋转全息环） */
function registry(root, x, z) {
  const g = new THREE.Group(); place(root, g, x, Y, z);
  addY(g, mesh(new THREE.CylinderGeometry(1.5, 1.8, 0.6, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })), 0.3);
  addY(g, mesh(new THREE.CylinderGeometry(0.55, 0.8, 3.2, 6), mat(0x3a3d78, { rough: 0.4, clearcoat: 0.8 })), 2.2);
  const em = glowMat(PAL.amber, 2.4);
  const lampB = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), em); lampB.position.y = 4.2; g.add(lampB);
  const hl = halo(PAL.amber, 4, 0.8); hl.position.y = 4.2; g.add(hl);
  const rings = [0, 1].map((k) => { const r = new THREE.Mesh(new THREE.TorusGeometry(1.1 + k * 0.5, 0.05, 6, 64), glowMat(PAL.amber, 1.8)); r.position.y = 4.2; g.add(r); return r; });
  return { g, em, rings, spin(lt) { rings[0].rotation.set(1.1, lt * 1.2, 0); rings[1].rotation.set(-0.7, lt * -0.8, 0.4); } };
}
/** 在曲线上用 u∈[0,1] 取点 */
const along = (bm, u) => bm.at(clamp(u));

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      mapIsland(K.root, { r: 16, seed: 3, clear: [[0, 0, 2.6]] });
      const rd = radar(K.root, 9.5); rd.g.position.set(0, Y, 0);
      const you = place(K.root, bit({ color: C.req, scale: 1.5 }), 0, Y, 0);
      const fr = Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * TAU + rnd(i) * 0.5, d = 3.6 + rnd(i + 5) * 5.2; return { b: place(K.root, bit({ color: C.req, scale: 0.95 })), p: place(K.root, pin(C.loc, 0.9)), cx: Math.cos(a) * d, cz: Math.sin(a) * d }; });
      place(K.root, island({ r: 6, seed: 9, top: 0x3b4f72 }), 26, -3, -18);
      place(K.root, island({ r: 4.5, seed: 11, top: 0x4a3f6e }), -6, -5, -30);
      return { rd, you, fr };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-44, -30, p), lerp(36, 25, p), lerp(46, 40, p)], [lerp(-11, -9, p), 1, lerp(6, 4, p)], 30);
      K.fx.dof(0.5, 0.2, 2.4);
      const a = lt * 1.4; s.rd.set(a);
      s.you.face(lt * 0.3).show(1);
      s.fr.forEach((f, i) => {
        const [x, z, h] = wander(i, lt, f.cx, f.cz, 1.2, 0.3);
        const dd = wrap(a + 0.8 - angOf(x, z)), seen = dd < 2.2 ? 1 - dd / 2.2 : 0;
        f.b.at(x, Y + hop((lt * 1.7 + rnd(i)) % 1) * 0.2, z).face(h).tint(seen > 0.05 ? C.ok : C.req, 0.32 + seen * 0.4).show(1);
        f.p.at(x, Y + 1.25 + seen * 0.3, z).show(eBack(clamp(seen * 3))).color(C.loc);
      });
    },
  },

  // ───────── 局面：好友一直在走 ─────────
  problem: {
    mood: 'calm', stage: 'Scout · Friends Keep Moving',
    build(K) {
      const shopsAt = [[-9, -6], [-5, -9.5], [-11, 0.5], [-6.5, -2.5]];
      mapIsland(K.root, { r: 16, seed: 5, clear: shopsAt.map(([x, z]) => [x, z, 1.6]) });
      const shops = shopsAt.map(([x, z], i) => {
        const g = new THREE.Group(); place(K.root, g, x, Y, z);
        addY(g, mesh(new RoundedBoxGeometry(1.8, 1.3, 1.5, 2, 0.12), mat(0x5a3f6e, { rough: 0.5 })), 0.65);
        const aw = mesh(new RoundedBoxGeometry(2.0, 0.22, 0.7, 2, 0.08), mat(PAL.amber, { rough: 0.4, emissive: PAL.amber, ei: 0.3 })); aw.position.set(0, 1.2, 0.75); g.add(aw);
        const p = place(K.root, pin(PAL.amber, 1.1), x, Y + 1.5, z);
        return { g, p };
      });
      const fr = Array.from({ length: 6 }, (_, i) => { const a = -0.9 + (i / 6) * 2.4, d = 5 + rnd(i + 2) * 6; return { b: place(K.root, bit({ color: C.req, scale: 1.1 })), up: place(K.root, pin(PAL.cyan, 0.9)), cx: 4 + Math.cos(a) * d * 0.6, cz: Math.sin(a) * d }; });
      const lShop = place(K.root, label('Shops: barely move', { size: 0.7, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), -8, Y + 4.2, -4);
      const lFr = place(K.root, label('Friends: always moving', { size: 0.7, color: '#cff6ff', border: PAL.cyan }), 7, Y + 4.4, -1);
      // 扫描全库：红色扫描墙横扫整张地图
      const scan = new THREE.Group(); K.root.add(scan);
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(30, 5), glowMat(PAL.red, 1.0, { opacity: 0.25, additive: true, side: THREE.DoubleSide })); sw.rotation.y = Math.PI / 2; sw.position.y = 2.5; scan.add(sw);
      const sb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 30), glowMat(PAL.red, 2.6)); sb.position.y = 0.2; scan.add(sb);
      const lScan = place(K.root, label('✕ Scan the whole DB every refresh', { size: 0.8, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 0, Y + 4.5, 3);
      const tShop = K.say('Shops on a map barely move'), tFr = K.say('Friends move all the time'), tScan = K.say("so we can't scan"), tRep = K.say('every thirty seconds', -0.4), tQ = K.say('With ten million people');
      return { shops, fr, lShop, lFr, scan, lScan, tShop, tFr, tScan, tRep, tQ };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-6, 4, p), lerp(30, 27, p), lerp(36, 34, p)], [lerp(-1, 1, p), 0, lerp(0, 1, p)], 38);
      K.fx.dof(0.52, 0.24, 2.0);
      s.shops.forEach((sh, i) => { sh.p.at(sh.g.position.x, Y + 1.6 + Math.sin(lt * 2 + i) * 0.08, sh.g.position.z).show(eBack(P(lt, s.tShop - 0.2 + i * 0.12, s.tShop + 0.3 + i * 0.12))); });
      s.lShop.show(eOut(P(lt, s.tShop + 0.4, s.tShop + 0.9)) * (1 - P(lt, s.tScan - 0.2, s.tScan + 0.2)));
      s.lFr.show(eOut(P(lt, s.tFr, s.tFr + 0.5)) * (1 - P(lt, s.tScan - 0.2, s.tScan + 0.2)));
      const per = 2.6; // 上报周期（加速演示）
      s.fr.forEach((f, i) => {
        const mv = 0.4 + 0.8 * P(lt, s.tFr - 0.5, s.tFr + 0.5);
        const [x, z, h] = wander(i, lt * mv, f.cx, f.cz, 2.2, 0.45);
        f.b.at(x, Y + hop((lt * 2.2 + rnd(i)) % 1) * 0.28 * mv, z).face(h).tint(C.req).show(1);
        // 每隔一个周期发出一枚位置图钉，向上飞走
        const t0 = s.tRep + i * 0.22; let shown = 0;
        if (lt > t0) { const k = ((lt - t0) % per) / 1.3; if (k < 1) { f.up.at(x, Y + 1.2 + eIn(k) * 12, z).show(eBack(P(k, 0, 0.2)) * (1 - P(k, 0.8, 1))); shown = 1; } }
        if (!shown) f.up.show(0);
      });
      const sk = P(lt, s.tScan - 0.2, s.tScan + 2.2);
      s.scan.visible = sk > 0 && sk < 1; s.scan.position.set(lerp(-16, 16, eIO(sk)), Y, 0);
      s.lScan.show(pulse(lt, s.tScan + 0.2, s.tRep - 0.2, 0.3));
    },
    hud(s, lt, d, H, K) {
      const o = out(lt, d), a0 = eOut(P(lt, s.tRep + 0.3, s.tRep + 0.8)) * o;
      if (a0 > 0) { H.panel(1440, 330, 420, 96, { accent: H.COL.cyan, a: a0 }); H.txt('Online devices report', 1464, 370, { size: 24, color: H.COL.mute, a: a0 }); H.txt('Every 30 seconds', 1464, 410, { size: 34, weight: 800, a: a0 }); }
      const a = eOut(P(lt, s.tQ - 0.2, s.tQ + 0.4)) * o;
      H.card(1330, 450, 530, { tag: 'LOCATION UPDATE QPS', title: '~334K updates per second', lines: [['10M online ÷ 30 seconds', H.COL.ink], ['100M daily users × 10% online', H.COL.mute]], color: H.COL.cyan, a, size: 24 });
    },
  },

  // ───────── 任务一：接通长连接 ─────────
  ws: {
    mood: 'action', stage: 'Mission 1 · Persistent Connection',
    build(K) {
      place(K.root, island({ r: 7, seed: 21, top: 0x33305e }), 0, 0, -7);
      const tw = place(K.root, tower({ h: 8, w: 3.6, d: 3.6, color: 0x3b3f82, seed: 17 }), 0, Y, -8);
      const tl = place(K.root, label('WebSocket server', { size: 0.8, color: '#e0e1ff', border: PAL.indigo }), 0, Y + 11.2, -8);
      const PH = [[-12, 7, 0.5], [0, 10, 0], [12, 7, -0.5]];
      const ph = PH.map(([x, z, ry], i) => {
        place(K.root, island({ r: 3.8, seed: 30 + i, top: 0x3b4f72, deco: false }), x, -0.6, z);
        const p = phone(K.root, x - 0.6, Y - 0.6, z - 0.4, ry, 0.8);
        const b = place(K.root, bit({ color: C.req, scale: 1.1 }), x + 1.5, Y - 0.6, z + 0.8);
        return { p, b, x, z, top: [x - 0.6, Y - 0.6 + 3.6, z - 0.4] };
      });
      // 点对点：手机两两相连（粉色，不稳定）
      const pairs = [[0, 1], [1, 2], [0, 2]];
      const p2p = pairs.map(([i, j]) => { const a = ph[i].top, b = ph[j].top; const m = [(a[0] + b[0]) / 2, a[1] + (i === 0 && j === 2 ? 5 : 2.6), (a[2] + b[2]) / 2 + (i === 0 && j === 2 ? 3 : 1)]; const bm = beam([a, m, b], { color: PAL.pink, r: 0.07, k: 1.8, dash: 22 }); K.root.add(bm.g); return { bm, m }; });
      const brk = p2p.map(({ m }) => place(K.root, burst({ color: PAL.red, n: 18, spread: 1.6, up: 1.6 }), m[0], m[1] - 1, m[2]));
      const lp = place(K.root, label('✕ P2P: flaky network · battery drain', { size: 0.75, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 0, Y + 10.5, 11);
      // 长连接：手机 → 服务器
      const ws = ph.map((q) => { const a = q.top, b = [0, Y + 6.5, -6.2]; const bm = beam([a, [(a[0] + b[0]) / 2, a[1] + 2.4, (a[2] + b[2]) / 2], b], { color: PAL.cyan, r: 0.11, k: 2.2, dash: 10 }); K.root.add(bm.g); return bm; });
      const lw = place(K.root, label('WebSocket · always open', { size: 0.7, color: '#cff6ff', border: PAL.cyan }), 6.5, Y + 6.2, 5);
      const up = ph.map(() => place(K.root, pin(PAL.amber, 0.9))), down = ph.map(() => place(K.root, pin(PAL.lime, 0.9)));
      const rise = place(K.root, burst({ color: PAL.indigo, n: 30, spread: 4, up: 3 }), 0, Y, -8);
      return { tw, tl, ph, p2p, brk, lp, ws, lw, up, down, rise, tP: K.say('talk to each other directly', -0.6), tN: K.say('Mobile networks are flaky'), tX: K.say('No good'), tB: K.say('the backend relays everything', -0.3), tL: K.say('keeps a WebSocket connection'), tU: K.say('The device can send updates'), tD: K.say('the server can push to it at any time') };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tB - 0.5, s.tB + 1.8));
      K.cam.set([lerp(-4, 8, k), lerp(19, 22, k), lerp(38, 40, k)], [lerp(0, 1, k), lerp(3, 4, k), lerp(5, 0, k)], 40);
      K.fx.dof(0.52, 0.24, 2.0);
      // 点对点阶段
      s.p2p.forEach(({ bm }, i) => {
        const dr = eOut(P(lt, s.tP + i * 0.3, s.tP + 0.8 + i * 0.3)), dead = lt > s.tX + i * 0.15;
        const flick = lt > s.tN ? (Math.sin(lt * 37 + i * 5) > 0.1 ? 1 : 0.15) : 1;
        bm.draw(dr).flow(lt * 1.5).alpha(dead ? 0 : flick).color(lt > s.tN + 1.2 ? PAL.red : PAL.pink, 1.8);
        s.brk[i].play(P(lt, s.tX + i * 0.15, s.tX + 1.0 + i * 0.15));
      });
      s.lp.show(pulse(lt, s.tX + 0.2, s.tB + 1.2, 0.3));
      // 服务器升起
      const gr = eBack(P(lt, s.tB, s.tB + 0.9));
      s.tw.g.visible = gr > 0.02; s.tw.g.scale.set(1, Math.max(0.01, gr), 1); s.rise.play(P(lt, s.tB, s.tB + 1.1)); s.tw.blink(lt);
      s.tl.show(eOut(P(lt, s.tB + 0.5, s.tB + 1.0)));
      s.ws.forEach((bm, i) => bm.draw(eOut(P(lt, s.tL - 0.3 + i * 0.2, s.tL + 0.7 + i * 0.2))).flow(lt * 0.9));
      s.lw.show(eOut(P(lt, s.tL + 0.6, s.tL + 1.1)));
      // 上报：手机 → 服务器；推送：服务器 → 手机
      s.ph.forEach((q, i) => {
        q.b.at(q.x + 1.5, Y - 0.6 + hop((lt * 1.6 + i * 0.3) % 1) * 0.2, q.z + 0.8).face(-0.4 + i * 0.4).tint(lt > s.tX && lt < s.tB ? C.bad : C.req).show(1);
        const ku = P(lt, s.tU - 0.2 + i * 0.25, s.tU + 1.1 + i * 0.25), u = s.up[i];
        if (ku > 0 && ku < 1) { const pp = along(s.ws[i], eIO(ku)); u.at(pp.x, pp.y - 0.4, pp.z).show(1); } else u.show(0);
        const kd = P(lt, s.tD + 0.2 + i * 0.15, s.tD + 1.4 + i * 0.15), dn = s.down[i];
        if (kd > 0 && kd < 1) { const pp = along(s.ws[i], 1 - eIO(kd)); dn.at(pp.x, pp.y - 0.4, pp.z).show(1); } else dn.show(0);
        q.p.flash(pulse(lt, s.tD + 1.3 + i * 0.15, s.tD + 2.6 + i * 0.15, 0.2));
      });
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tU - 0.2, s.tU + 0.4)) * out(lt, d);
      H.card(1330, 330, 530, { tag: 'FULL DUPLEX', title: 'Talk both ways', lines: [['↑ device sends location', H.COL.amber], ['↓ server pushes anytime', H.COL.lime]], color: H.COL.cyan, a, size: 25 });
    },
  },

  // ───────── 核心装备：每人一个频道 ─────────
  channel: {
    mood: 'action', stage: 'Gear · Redis Pub/Sub',
    build(K) {
      place(K.root, island({ r: 17, seed: 23, tiles: true }), 0, 0, 0);
      const plat = mesh(new THREE.CylinderGeometry(6, 6.4, 0.5, 64), mat(0x2b2950, { rough: 0.4, clearcoat: 0.7 })); plat.position.set(0, Y + 0.25, -2); K.root.add(plat);
      const pr = place(K.root, ring(6.1, { color: PAL.pink, w: 0.12, k: 2 }), 0, Y + 0.48, -2);
      const lr = place(K.root, label('Redis Pub/Sub', { size: 0.75, color: '#ffe0f4', border: PAL.pink }), 0, Y + 0.6, 4.8);
      const names = ['C', 'B', 'A', 'D', 'E'], bx = [-4, -2, 0, 2, 4];
      const bcn = names.map((n, i) => ({ n, b: place(K.root, beacon(PAL.pink, n === 'A' ? 3.4 : 2.6), bx[i], Y + 0.5, -2 - Math.abs(bx[i]) * 0.25), l: place(K.root, label(n === 'A' ? 'Channel A' : n, { size: n === 'A' ? 0.75 : 0.6, color: '#ffe0f4', bg: n === 'A' ? 'rgba(60,10,48,0.88)' : null, border: n === 'A' ? PAL.pink : null }), bx[i], Y + (n === 'A' ? 5.4 : 4.2), -2 - Math.abs(bx[i]) * 0.25) }));
      const A = bcn[2];
      const srv = [[-11, 4, "A's server"], [10.5, -6, "B's server"], [11, 4, "C's server"]].map(([x, z, t], i) => ({ t: place(K.root, tower({ h: 6, w: 2.8, d: 2.8, color: 0x3b3f82, seed: 60 + i }), x, Y, z), l: place(K.root, label(t, { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), x, Y + 8.6, z), x, z }));
      const users = [[-8, 8, 'A'], [7.6, -3, 'B'], [8, 7.5, 'C']].map(([x, z, n]) => ({ b: place(K.root, bit({ color: C.req, scale: 1.2 }), x, Y, z), l: place(K.root, label(n, { size: 0.7, color: '#fff', bg: 'rgba(14,16,44,0.85)', border: PAL.cyan }), x, Y + 2, z), x, z }));
      const aTop = [0, Y + 0.5 + A.b.top, A.b.g.position.z];
      const pub = beam([[-11, Y + 5, 4], [-6, Y + 6.5, 2], aTop], { color: PAL.amber, r: 0.08, k: 2.2 }); K.root.add(pub.g);
      const subs = [srv[1], srv[2]].map((sv) => { const bm = beam([aTop, [(sv.x) / 2, Y + 6.8, (aTop[2] + sv.z) / 2], [sv.x, Y + 5.2, sv.z]], { color: PAL.pink, r: 0.08, k: 2.2 }); K.root.add(bm.g); return bm; });
      const lsub = place(K.root, label("Subscribed to A's channel", { size: 0.65, color: '#ffe0f4', bg: 'rgba(60,10,48,0.85)', border: PAL.pink }), 7, Y + 8.4, 1.5);
      const pA = place(K.root, pin(PAL.amber, 1.1)), pS = [0, 1].map(() => place(K.root, pin(PAL.amber, 1.0)));
      const tCh = K.say('Every user gets a channel', -0.8), tSub = K.say("B's server subscribes to A's channel", -0.4), tPub = K.say('When A reports'), tAll = K.say('every subscriber gets it at once', -0.6), tMem = K.say('Remember');
      return { bcn, A, srv, users, pub, subs, lsub, pA, pS, pr, lr, tCh, tSub, tPub, tAll, tMem };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-5, 4, p), lerp(16, 15, p), lerp(30, 29, p)], [lerp(1.5, 2.5, p), 2.6, 0.5], 40);
      K.fx.dof(0.52, 0.24, 2.0);
      s.bcn.forEach((c, i) => { const k = eBack(P(lt, s.tCh + i * 0.18, s.tCh + 0.5 + i * 0.18)); c.b.show(Math.max(0.001, k)).glow(c.n === 'A' ? 1 : 0.35); c.l.show(eOut(P(lt, s.tCh + 0.3 + i * 0.18, s.tCh + 0.7 + i * 0.18))); });
      s.srv.forEach((sv) => sv.t.blink(lt));
      s.srv.forEach((sv) => sv.l.show(1));
      s.subs.forEach((bm, i) => bm.draw(eOut(P(lt, s.tSub + i * 0.25, s.tSub + 1.2 + i * 0.25))).flow(lt * 0.8));
      s.lsub.show(eOut(P(lt, s.tSub + 0.8, s.tSub + 1.3)));
      s.pub.draw(eOut(P(lt, s.tPub - 0.4, s.tPub + 0.6))).flow(lt * 0.8);
      // A 的位置：A → A 的服务器 → 频道 A
      const kA = P(lt, s.tPub - 0.2, s.tPub + 1.4);
      if (kA > 0 && kA < 1) { const pp = along(s.pub, eIO(kA)); s.pA.at(pp.x, pp.y - 0.5, pp.z).show(1); } else s.pA.show(0);
      const tHit = s.tPub + 1.4;
      s.A.b.pulse(P(lt, tHit, tHit + 0.9)); if (lt > tHit) s.A.b.glow(1 + pulse(lt, tHit, tHit + 0.8, 0.1));
      s.pS.forEach((q, i) => { const k = P(lt, Math.max(tHit + 0.1, s.tAll), Math.max(tHit + 0.1, s.tAll) + 1.3); if (k > 0 && k < 1) { const pp = along(s.subs[i], eIO(k)); q.at(pp.x, pp.y - 0.5, pp.z).show(1); } else q.show(0); });
      const tGot = Math.max(tHit + 0.1, s.tAll) + 1.3;
      s.users.forEach((u, i) => {
        const got = i > 0 && lt > tGot, jmp = i > 0 ? hop(P(lt, tGot, tGot + 0.5)) * 0.8 : (lt > s.tPub - 0.6 && lt < s.tPub ? hop(P(lt, s.tPub - 0.6, s.tPub)) * 0.6 : 0);
        u.b.at(u.x, Y + jmp, u.z).face(i ? -1.2 : 0.8).tint(got ? C.ok : C.req, got ? 0.55 : 0.32).show(1); u.l.g.position.y = Y + 2 + jmp; u.l.show(1);
      });
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tMem - 0.2, s.tMem + 0.4)) * out(lt, d);
      H.card(1330, 640, 530, { tag: 'CHANNEL OWNER', title: 'Owned by the followed user', lines: [["A publishes to A's channel", H.COL.amber], ["Friends' servers subscribe", H.COL.pink]], color: H.COL.pink, a, size: 25 });
    },
  },

  // ───────── 一次上报的完整路径 ─────────
  flow: {
    mood: 'calm', stage: 'Route · Follow One Update',
    build(K) {
      place(K.root, island({ r: 4, seed: 41, top: 0x3b4f72, deco: false }), -22, -0.6, 4);
      const ph = phone(K.root, -22.5, Y - 0.6, 3.6, 0.6, 0.75);
      const ab = place(K.root, bit({ color: C.req, scale: 1.1 }), -20.6, Y - 0.6, 5.4);
      place(K.root, island({ r: 14, seed: 43, tiles: true }), 0, 0, 0);
      const lb = place(K.root, gate({ w: 3.4, h: 3.2, color: PAL.cyan }), -10.5, Y, 3); lb.g.rotation.y = Math.PI / 2;
      const ws = place(K.root, tower({ h: 6.5, w: 3, d: 3, color: 0x3b3f82, seed: 71 }), -3.5, Y, 2);
      const hist = place(K.root, silo({ r: 1.5, h: 3.4, color: PAL.indigo }), -2, Y, -6.5);
      const cache = place(K.root, silo({ r: 1.4, h: 3, color: PAL.pink }), 3.5, Y, -5);
      const bc = place(K.root, beacon(PAL.pink, 3.2), 6.5, Y, 4);
      place(K.root, island({ r: 6, seed: 47, top: 0x33305e }), 20, -0.6, 2);
      const sub = [[19, -1], [21.5, 5]].map(([x, z], i) => place(K.root, tower({ h: 5, w: 2.4, d: 2.4, color: 0x463a7e, seed: 80 + i }), x, Y - 0.6, z));
      const L = (t, x, y, z, col, bd) => place(K.root, label(t, { size: 0.62, color: col, bg: 'rgba(14,16,44,0.86)', border: bd }), x, y, z);
      const st = [
        L('1 · Load balancer', -10.5, Y + 5.6, 3, '#cff6ff', PAL.cyan),
        L('2 · WebSocket server', -3.5, Y + 9.2, 2, '#e0e1ff', PAL.indigo),
        L('3 · History DB', -2, Y + 5.2, -6.5, '#e0e1ff', PAL.indigo),
        L('4 · Location cache', 3.5, Y + 4.8, -5, '#ffe0f4', PAL.pink),
        L("5 · A's channel", 6.5, Y + 5.4, 4, '#ffe0f4', PAL.pink),
        L("6 · Friends' servers", 20, Y + 6.6, 2, '#e0e1ff', PAL.indigo),
      ];
      const P0 = [-22.5, Y + 2.4, 3.6], PLB = [-10.5, Y + 1.8, 3], PWS = [-3.5, Y + 3.5, 3.6];
      const b1 = beam([P0, [-16, Y + 4, 4.5], PLB], { color: PAL.cyan, r: 0.08, k: 2 });
      const b2 = beam([PLB, [-7, Y + 2.4, 3.6], PWS], { color: PAL.cyan, r: 0.08, k: 2 });
      const b3 = beam([PWS, [-3, Y + 5, -2.5], [-2, Y + 3.8, -6.5]], { color: PAL.indigo, r: 0.08, k: 2 });
      const b4 = beam([PWS, [0.5, Y + 5.5, -1.5], [3.5, Y + 3.4, -5]], { color: PAL.pink, r: 0.08, k: 2 });
      const b5 = beam([PWS, [1.5, Y + 5, 4.5], [6.5, Y + 3.6, 4]], { color: PAL.amber, r: 0.08, k: 2 });
      const b6 = [[19, -1], [21.5, 5]].map(([x, z]) => beam([[6.5, Y + 3.6, 4], [13, Y + 6.5, (4 + z) / 2], [x, Y + 4.2, z]], { color: PAL.pink, r: 0.08, k: 2 }));
      for (const b of [b1, b2, b3, b4, b5, ...b6]) K.root.add(b.g);
      const pm = place(K.root, pin(PAL.amber, 1.1)), p3 = place(K.root, pin(PAL.indigo, 0.9)), p4 = place(K.root, pin(PAL.pink, 0.9)), p6 = [0, 1].map(() => place(K.root, pin(PAL.amber, 1.0)));
      const T = [K.say('passes the load balancer', -0.6), K.say('rides the persistent connection', -0.2), K.say('writes it to the history database', -0.3), K.say('updates the location cache', -0.3), K.say("then publishes it to A's own channel", -0.2), K.say('Redis broadcasts it', -0.2)];
      return { ph, ab, lb, ws, hist, cache, bc, sub, st, b1, b2, b3, b4, b5, b6, pm, p3, p4, p6, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      // 镜头跟着包走
      const fx = keys(lt, [[0, -17], [T[0] + 0.6, -14], [T[1] + 0.8, -6], [T[3] + 1, -1], [T[4] + 1, 4], [T[5] + 1.2, 11], [d, 12]], eIO);
      K.cam.set([fx + 4, 15.5, 27], [fx, 2.8, 0], 40);
      K.fx.dof(0.52, 0.24, 2.0);
      const seg = (bm, t0, t1, pinO, rev = false) => { const k = P(lt, t0, t1); bm.draw(lt > t0 - 0.3 ? Math.max(eOut(P(lt, t0 - 0.3, t1)), 0) : 0).flow(lt * 0.8); return k; };
      const k1 = seg(s.b1, T[0], T[0] + 1.4), k2 = seg(s.b2, T[1], T[1] + 1.2), k3 = seg(s.b3, T[2], T[2] + 1.2), k4 = seg(s.b4, T[3], T[3] + 1.2), k5 = seg(s.b5, T[4], T[4] + 1.2);
      const k6 = P(lt, T[5], T[5] + 1.6); s.b6.forEach((b) => b.draw(eOut(P(lt, T[5] - 0.3, T[5] + 1.6))).flow(lt * 0.8));
      // 主图钉：1、2、5 段
      let mp = null;
      if (k1 > 0 && k1 < 1) mp = along(s.b1, eIO(k1)); else if (k1 >= 1 && k2 < 1) mp = k2 > 0 ? along(s.b2, eIO(k2)) : along(s.b1, 1); else if (k2 >= 1 && k5 <= 0) mp = along(s.b2, 1); else if (k5 > 0 && k5 < 1) mp = along(s.b5, eIO(k5)); else if (k5 >= 1 && k6 <= 0) mp = along(s.b5, 1);
      if (mp && lt > T[0] - 0.4) s.pm.at(mp.x, mp.y - 0.5, mp.z).show(eBack(P(lt, T[0] - 0.4, T[0]))); else s.pm.show(0);
      // 3、4：复制出去的两份
      if (k3 > 0 && k3 < 1) { const q = along(s.b3, eIO(k3)); s.p3.at(q.x, q.y - 0.5, q.z).show(1); } else s.p3.show(0);
      if (k4 > 0 && k4 < 1) { const q = along(s.b4, eIO(k4)); s.p4.at(q.x, q.y - 0.5, q.z).show(1); } else s.p4.show(0);
      s.p6.forEach((q, i) => { if (k6 > 0 && k6 < 1) { const pp = along(s.b6[i], eIO(k6)); q.at(pp.x, pp.y - 0.5, pp.z).show(1); } else q.show(0); });
      s.lb.open(pulse(lt, T[0] + 1.0, T[0] + 2.2, 0.2) * 0.9).lamp(lt > T[0] + 1 ? PAL.lime : PAL.cyan);
      s.ws.blink(lt); s.ws.load(0.7 + 0.5 * pulse(lt, T[1] + 1.1, T[4] + 0.4, 0.3));
      s.hist.fill(0.35 + 0.2 * eOut(P(lt, T[2] + 1.2, T[2] + 1.8)));
      s.cache.fill(0.5).color(PAL.pink, 2.4 + 2.5 * pulse(lt, T[3] + 1.1, T[3] + 1.8, 0.15));
      s.bc.glow(0.5 + 0.5 * P(lt, T[4] + 1.1, T[4] + 1.3)).pulse(P(lt, T[4] + 1.2, T[4] + 2.1));
      s.sub.forEach((t) => t.blink(lt).load(0.6 + 0.6 * pulse(lt, T[5] + 1.6, d, 0.3)));
      const ons = [T[0] + 0.2, T[1] + 0.6, T[2] + 0.6, T[3] + 0.6, T[4] + 0.6, T[5] + 0.8];
      s.st.forEach((l, i) => l.show(eOut(P(lt, ons[i], ons[i] + 0.4))));
      s.ph.flash(pulse(lt, T[0] - 0.6, T[0] + 0.4, 0.2), PAL.amber);
      s.ab.face(1.2).tint(C.req).at(-20.6, Y - 0.6 + hop((lt * 1.5) % 1) * 0.2, 5.4).show(1);
    },
  },

  // ───────── 最后一道关：算距离 ─────────
  filter: {
    mood: 'action', stage: 'Gear · Distance Filter',
    build(K) {
      const F = [[3.4, 2.6], [-4.2, 3.2], [1.2, -5.4], [10.5, 3.5], [-11, -4], [7, -10.5], [-7, 10], [12.5, -5]];
      mapIsland(K.root, { r: 17, seed: 7, clear: [[0, 0, 2.2], ...F.map(([x, z]) => [x, z, 1.4])] });
      const R5 = 7.2;
      const zone = place(K.root, ring(R5, { color: PAL.lime, w: 0.16, k: 2.0 }), 0, Y + 0.02, 0);
      const zf = floorGlow(PAL.lime, R5 * 2.4, 0.22); place(K.root, zf, 0, Y + 0.02, 0);
      const l5 = place(K.root, label('5-mile radius', { size: 0.7, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 0, Y + 0.4, R5 + 0.8);
      const a = place(K.root, bit({ color: PAL.amber, scale: 1.4 }), 0, Y, 0);
      const la = place(K.root, label('A just reported', { size: 0.65, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), 0, Y + 2.6, 0);
      const fr = F.map(([x, z]) => ({ x, z, b: place(K.root, bit({ color: C.req, scale: 1.1 })), inside: Math.hypot(x, z) < R5 }));
      // 订阅了 A 的服务器（浮在地图上方后侧）
      const sv = place(K.root, tower({ h: 5, w: 2.6, d: 2.6, color: 0x3b3f82, seed: 91 }), 0, Y + 2, -21);
      place(K.root, island({ r: 3.6, seed: 93, top: 0x33305e, deco: false }), 0, 2, -21);
      const ls = place(K.root, label("Friends' servers (B, C…)", { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), 0, Y + 9.4, -21);
      const meas = fr.map((f) => { const bm = beam([[0, Y + 0.3, 0], [f.x / 2, Y + 0.8, f.z / 2], [f.x, Y + 0.3, f.z]], { color: f.inside ? PAL.lime : PAL.red, r: 0.05, k: 1.8, dash: 30 }); K.root.add(bm.g); return bm; });
      const dl = fr.map((f) => place(K.root, label(f.inside ? '✓' : '✕', { size: 0.6, color: f.inside ? '#e6ffd6' : '#ffd1d6', bg: f.inside ? 'rgba(20,60,20,0.85)' : 'rgba(80,10,24,0.85)', border: f.inside ? PAL.lime : PAL.red }), f.x, Y + 2.2, f.z));
      const pushes = fr.map((f) => { const bm = beam([[0, Y + 4.5, -19.5], [f.x * 0.5, Y + 8, f.z * 0.5 - 6], [f.x, Y + 1.6, f.z]], { color: PAL.lime, r: 0.05, k: 1.6 }); K.root.add(bm.g); return bm; });
      const pp = fr.map(() => place(K.root, pin(PAL.lime, 0.9)));
      const drops = fr.map((f, i) => place(K.root, burst({ color: PAL.red, n: 12, spread: 1, up: 1.2, seed: 5 + i })));
      const fan = swarm(40, PAL.amber, 0.16); K.root.add(fan.g);
      const tD = K.say('one last check', -0.3), tIn = K.say('goes to their phone', -0.6), tOut = K.say('Anyone outside the radius', -0.2), tFan = K.say('The average user has four hundred friends'), tF40 = K.say('fans out to about forty', -0.5);
      return { zone, zf, l5, a, la, fr, sv, ls, meas, dl, pushes, pp, drops, fan, tD, tIn, tOut, tFan, tF40, R5 };
    },
    update(s, lt, d, K) {
      const up = eIO(P(lt, s.tFan - 0.5, s.tFan + 1.5));
      K.cam.set([lerp(2, 0, up), lerp(27, 33, up), lerp(29, 27, up)], [lerp(1, 0, up), 0, lerp(-5.5, -6, up)], lerp(44, 46, up));
      K.fx.dof(0.5, 0.26, 1.8);
      s.sv.blink(lt);
      s.zone.show(eBack(P(lt, s.tD - 0.2, s.tD + 0.5))); s.l5.show(eOut(P(lt, s.tD + 0.3, s.tD + 0.8)));
      s.a.at(0, Y + hop((lt * 1.3) % 1) * 0.15, 0).face(0.4).tint(PAL.amber, 0.4).show(1); s.la.show(1 - P(lt, s.tFan - 0.4, s.tFan));
      s.fr.forEach((f, i) => {
        const tm = s.tD + 0.3 + i * 0.18;
        s.meas[i].draw(eOut(P(lt, tm, tm + 0.5))).flow(lt).alpha(1 - P(lt, s.tFan - 0.6, s.tFan));
        s.dl[i].show(pulse(lt, tm + 0.4, s.tFan, 0.25));
        const tp = f.inside ? s.tIn + i * 0.12 : s.tOut + i * 0.1;
        const kk = P(lt, tp, tp + 1.2);
        let got = false;
        if (f.inside) {
          s.pushes[i].draw(eOut(P(lt, tp - 0.2, tp + 1.2))).flow(lt).alpha(1 - P(lt, s.tFan - 0.6, s.tFan));
          if (kk > 0 && kk < 1) { const q = along(s.pushes[i], eIO(kk)); s.pp[i].at(q.x, q.y - 0.4, q.z).show(1).color(PAL.lime); } else s.pp[i].show(0);
          got = lt > tp + 1.2; s.drops[i].play(0);
        } else {
          s.pushes[i].draw(0);
          // 在服务器旁变红、坠落、碎掉
          const k2 = P(lt, tp, tp + 1.1);
          if (k2 > 0 && k2 < 1) { const ox = (i % 3 - 1) * 1.1; s.pp[i].at(ox, Y + 4.6 - eIn(P(k2, 0.35, 1)) * 5, -18.5).show(1 - P(k2, 0.85, 1)).color(k2 > 0.25 ? PAL.red : PAL.lime); s.drops[i].at(ox, Y + 0.5, -18.5).play(P(k2, 0.8, 1.6)); }
          else { s.pp[i].show(0); s.drops[i].at((i % 3 - 1) * 1.1, Y + 0.5, -18.5).play(P(lt, tp + 0.88, tp + 1.76)); }
        }
        const [x, z, h] = wander(i, lt, f.x, f.z, 0.5, 0.3);
        f.b.at(x, Y + (got ? hop(P(lt, tp + 1.2, tp + 1.7)) * 0.8 : hop((lt * 1.4 + rnd(i)) % 1) * 0.15), z).face(h).tint(got ? C.ok : C.req, got ? 0.55 : 0.32).show(1);
        s.dl[i].g.position.set(x, Y + 2.2, z);
      });
      // 扇出：A 的一次上报，复制成约 40 份飞向在线好友（示意）
      const kf = P(lt, s.tF40 - 0.2, s.tF40 + 2.0);
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * TAU + rnd(i) * 0.1, r = eOut(kf) * (9 + rnd(i + 3) * 6), y = Y + 1 + hop(kf) * 3;
        s.fan.set(i, Math.cos(a) * r, y, Math.sin(a) * r, kf > 0 && kf < 1 ? 1 - P(kf, 0.8, 1) : 0);
      }
      s.fan.done();
    },
    hud(s, lt, d, H, K) {
      const o = out(lt, d), a = eOut(P(lt, s.tFan - 0.2, s.tFan + 0.4)) * o;
      if (a <= 0) return;
      H.card(1330, 330, 530, { tag: 'FAN-OUT', title: '1 update ≈ 40 copies', lines: [['400 friends avg × 10% online', H.COL.ink], ['then each is filtered by 5 miles', H.COL.mute]], color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 两座仓库：位置缓存 + 历史库 ─────────
  cache: {
    mood: 'calm', stage: 'Storage · Cache & History',
    build(K) {
      place(K.root, island({ r: 15, seed: 51, tiles: true }), 0, 0, 0);
      const wsT = place(K.root, tower({ h: 6, w: 2.8, d: 2.8, color: 0x3b3f82, seed: 101 }), -11, Y, 1);
      const lws = place(K.root, label('WebSocket server', { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), -11, Y + 8.6, 1);
      const cs = place(K.root, silo({ r: 1.6, h: 2.6, color: PAL.pink }), -1, Y, -3);
      const lcs = place(K.root, label('Location cache · Redis', { size: 0.7, color: '#ffe0f4', border: PAL.pink }), -1, Y - 0.1, 0.9);
      const hs = place(K.root, silo({ r: 1.7, h: 2.2, color: PAL.indigo }), 9, Y, -2);
      const lhs = place(K.root, label('History DB · Cassandra', { size: 0.7, color: '#e0e1ff', border: PAL.indigo }), 9, Y - 0.1, 2.1);
      const lan = place(K.root, label('Analytics only · not on the read path', { size: 0.58, color: '#c9c8ff', bg: 'rgba(14,16,44,0.85)', border: PAL.indigo }), 9, Y + 8.6, -2);
      // 缓存条目：三块悬浮记录板，每块一个 TTL 条
      const users = ['A', 'B', 'C'];
      const rec = users.map((n, i) => {
        const g = new THREE.Group(); place(K.root, g, -1, Y + 3.6 + i * 1.25, -3);
        const m = new THREE.MeshPhysicalMaterial({ color: 0x2a2a5c, emissive: PAL.pink, emissiveIntensity: 0.15, roughness: 0.3, clearcoat: 1 });
        g.add(mesh(new RoundedBoxGeometry(4.6, 0.8, 1.2, 2, 0.12), m));
        const barM = glowMat(PAL.lime, 2); const bar = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 0.06), barM); bar.position.set(0, -0.22, 0.62); g.add(bar);
        const l = place(K.root, label(`${n} → (lat, lng, ts)`, { size: 0.5, color: '#ffe0f4', bg: null, font: SANS }), -1, Y + 3.75 + i * 1.25, -2.2);
        return { n, g, m, bar, barM, l };
      });
      const lttl = place(K.root, label('TTL hits zero → entry expires = offline', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), -1, Y + 8.4, -3);
      // 历史库：每次上报追加一片
      const disks = Array.from({ length: 14 }, (_, i) => { const m = mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.16, 32), mat(0x6f72e0, { rough: 0.3, clearcoat: 1, emissive: PAL.indigo, ei: 0.35 })); m.position.set(9, Y + 2.45 + i * 0.2, -2); K.root.add(m); return m; });
      const bC = beam([[-11, Y + 4.8, 1], [-6, Y + 7, -1], [-1, Y + 6.4, -3]], { color: PAL.pink, r: 0.07, k: 2 });
      const bH = beam([[-11, Y + 4.8, 1], [0, Y + 9.5, 1], [9, Y + 3.2, -2]], { color: PAL.indigo, r: 0.07, k: 2 });
      K.root.add(bC.g, bH.g);
      const tS = K.say('The location cache keeps only the latest position', -0.6), tTTL = K.say('with an expiry time'), tStop = K.say('When a friend stops reporting'), tOff = K.say('we treat them as offline'), tH = K.say('The location history');
      // 上报事件：A、B 一直报；C 在 tStop 之前最后一次
      const per = 2.4, ev = [];
      for (let k = 0; k < 12; k++) for (let u = 0; u < 3; u++) { const t = tS + 0.3 + k * per + u * 0.75; if (u === 2 && t > tStop - 2.2) continue; if (t > 60) continue; ev.push({ t, u }); }
      const pins = Array.from({ length: 6 }, () => place(K.root, pin(PAL.amber, 0.8)));
      const pinsH = Array.from({ length: 6 }, () => place(K.root, pin(PAL.indigo, 0.7)));
      const fade = place(K.root, burst({ color: PAL.red, n: 18, spread: 1.6, up: 1.2 }), -1, Y + 6.1, -3);
      return { wsT, lws, cs, lcs, hs, lhs, lan, rec, lttl, disks, bC, bH, ev, pins, pinsH, fade, tS, tTTL, tStop, tOff, tH, TTL: 4.2 };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-5, 2, p), lerp(9.5, 9, p), lerp(20, 19, p)], [lerp(-2.5, 1.5, p), 5, -2], 40);
      K.fx.dof(0.5, 0.26, 1.8);
      s.wsT.blink(lt);
      s.bC.draw(eOut(P(lt, s.tS - 0.6, s.tS + 0.4))).flow(lt * 0.8); s.bH.draw(eOut(P(lt, s.tH - 0.8, s.tH + 0.2))).flow(lt * 0.8);
      // 每条记录最后一次写入的时刻
      const last = [-99, -99, -99]; let nH = 0; let pi = 0, ph = 0;
      s.pins.forEach((q) => q.show(0)); s.pinsH.forEach((q) => q.show(0));
      for (const e of s.ev) {
        const arrive = e.t + 1.0;
        if (arrive <= lt) last[e.u] = arrive;
        const k = P(lt, e.t, arrive);
        if (k > 0 && k < 1 && pi < s.pins.length) { const q = along(s.bC, eIO(k)); s.pins[pi++].at(q.x, q.y - 0.4, q.z).show(1); }
        if (lt > s.tH - 0.6) {
          const kh = P(lt, e.t, e.t + 1.4);
          if (e.t > s.tH - 0.6 && kh > 0 && kh < 1 && ph < s.pinsH.length) { const q = along(s.bH, eIO(kh)); s.pinsH[ph++].at(q.x, q.y - 0.4, q.z).show(1); }
          if (e.t > s.tH - 0.6 && lt > e.t + 1.4) nH++;
        }
      }
      s.rec.forEach((r, i) => {
        const age = lt - last[i], left = last[i] < 0 ? 0 : clamp(1 - age / s.TTL), on = eBack(P(lt, s.tS - 0.4 + i * 0.15, s.tS + 0.2 + i * 0.15));
        const dead = i === 2 && left <= 0 && lt > s.tStop;
        const deadK = i === 2 ? P(lt, last[2] + s.TTL, last[2] + s.TTL + 0.6) : 0;
        const fl = last[i] > 0 ? pulse(lt, last[i], last[i] + 0.5, 0.1) : 0;
        r.g.visible = on > 0.02 && deadK < 1; r.g.scale.setScalar(Math.max(0.01, on * (1 - deadK)));
        r.m.emissive.set(dead || (i === 2 && left < 0.25 && lt > s.tStop) ? PAL.red : PAL.pink); r.m.emissiveIntensity = 0.15 + fl * 0.6;
        const ttlOn = lt > s.tTTL - 0.3 ? 1 : 0;
        r.bar.visible = ttlOn > 0 && left > 0.01; r.bar.scale.x = Math.max(0.01, left); r.bar.position.x = -1.8 * (1 - left);
        setGlow(r.barM, left < 0.3 ? PAL.red : PAL.lime, 2);
        r.l.show(on * (1 - deadK));
      });
      s.fade.play(P(lt, last[2] + s.TTL, last[2] + s.TTL + 1.0));
      s.lttl.show(pulse(lt, last[2] + s.TTL - 0.2, d - 0.2, 0.3) * (lt > s.tStop ? 1 : 0));
      s.disks.forEach((m, i) => (m.visible = i < 2 + nH));
      s.lan.show(eOut(P(lt, K.say('for analytics', -0.2), K.say('for analytics', 0.4))));
      s.cs.fill(0.5); s.hs.fill(0.3 + 0.05 * nH);
    },
    hud(s, lt, d, H, K) {
      const o = out(lt, d), a = eOut(P(lt, s.tS + 0.4, s.tS + 1.0)) * o;
      if (a <= 0) return;
      H.panel(1300, 330, 560, 196, { accent: H.COL.pink, a });
      H.txt('LOCATION CACHE', 1324, 362, { size: 19, weight: 800, f: H.DISP, color: H.COL.pink, ls: 3, a });
      H.txt('user_id → (lat, lng, timestamp)', 1324, 410, { size: 28, weight: 700, a });
      const b = eOut(P(lt, s.tTTL - 0.2, s.tTTL + 0.4)) * o;
      H.txt('+ TTL expiry: latest position only', 1324, 454, { size: 23, weight: 600, color: H.COL.lime, a: a * b });
      const c = eOut(P(lt, s.tS + 1, s.tS + 1.6)) * o;
      H.txt('Intervals and TTL sped up (illustrative)', 1324, 500, { size: 22, weight: 600, color: H.COL.mute, a: c });
    },
  },

  // ───────── 为什么用发布订阅 ─────────
  why: {
    mood: 'calm', stage: 'Intel · Why Pub/Sub',
    build(K) {
      place(K.root, island({ r: 16, seed: 61, tiles: true }), 0, 0, 0);
      // 左：无订阅者的频道 vs 消息队列
      const bc = place(K.root, beacon(PAL.pink, 3), -10, Y, -1);
      const lb = place(K.root, label('Channel · no subscribers', { size: 0.62, color: '#ffe0f4', border: PAL.pink }), -10, Y + 5.2, -1);
      const tk = place(K.root, tank({ r: 1.5, h: 3.4, color: PAL.indigo }), -4.5, Y, -1);
      const lq = place(K.root, label('Message queue · keeps it', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), -4.5, Y + 5.2, -1);
      const evap = [0, 1, 2].map((i) => place(K.root, burst({ color: PAL.pink, n: 16, size: 0.1, spread: 1.4, up: 1.6, seed: 20 + i }), -10, Y + 3.6, -1));
      const dropB = [0, 1, 2].map(() => place(K.root, pin(PAL.amber, 0.8)));
      const dropQ = Array.from({ length: 6 }, () => place(K.root, pin(PAL.amber, 0.7)));
      const lgone = place(K.root, label('Published, then gone', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), -10, Y + 1.0, 2.4);
      // 右：提前约定好的频道名，一排暗着的信标
      const grid = [];
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) { const x = 4 + c * 2.6, z = -4 + r * 3.2; grid.push({ b: place(K.root, beacon(PAL.pink, 1.8), x, Y, z), l: place(K.root, label(`ch:${1001 + r * 4 + c}`, { size: 0.45, color: '#ffe0f4', bg: null, font: MONO }), x, Y + 3.2, z), u: place(K.root, bit({ color: C.req, scale: 0.8 })), x, z, on: rnd(r * 4 + c + 3) < 0.6 }); }
      const lname = place(K.root, label('Names agreed in advance · ready on login', { size: 0.62, color: '#ffe0f4', bg: 'rgba(60,10,48,0.85)', border: PAL.pink }), 8, Y + 3.2, 2.6);
      // 前：丢一个点没关系
      const ln = beam([[-6, Y + 1.4, 8], [0, Y + 2.6, 8.5], [6, Y + 1.4, 8]], { color: PAL.cyan, r: 0.07, k: 1.8 }); K.root.add(ln.g);
      const fb = place(K.root, bit({ color: C.req, scale: 1.0 }), 7, Y, 8);
      const lostP = place(K.root, pin(PAL.amber, 0.9)), nextP = place(K.root, pin(PAL.amber, 0.9));
      const lostB = place(K.root, burst({ color: PAL.steel, n: 14, spread: 1.2, up: 1 }), 0, Y + 1.5, 8.5);
      const llost = place(K.root, label('One point lost', { size: 0.6, color: '#ffd1d6', bg: 'rgba(80,10,24,0.85)', border: PAL.red }), -0.5, Y + 3.4, 9);
      const lnext = place(K.root, label('30 s later: a fresh one', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 4.5, Y + 3.4, 9);
      const tL = K.say('A channel with no subscribers', -0.4), tQ = K.say('like a message queue would'), tN = K.say('Channel names can be agreed in advance', -0.3), tLost = K.say('Lose a location point now and then', -0.3), tNext = K.say('thirty seconds later', -0.2);
      return { bc, lb, tk, lq, evap, dropB, dropQ, lgone, grid, lname, ln, fb, lostP, nextP, lostB, llost, lnext, tL, tQ, tN, tLost, tNext };
    },
    update(s, lt, d, K) {
      const c1 = [[-7, 10.5, 15.5], [-7.2, 2.6, -1]], c2 = [[7.5, 10, 10], [7.6, 2, -2.5]], c3 = [[0, 8.5, 19], [0.5, 2.4, 8]];
      const k12 = eIO(P(lt, s.tN - 0.6, s.tN + 0.8)), k23 = eIO(P(lt, s.tLost - 0.8, s.tLost + 0.6));
      const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
      const pos = mix(mix(c1[0], c2[0], k12), c3[0], k23), tgt = mix(mix(c1[1], c2[1], k12), c3[1], k23);
      K.cam.set(pos, tgt, 40);
      K.fx.dof(0.5, 0.26, 1.8);
      // 左：三条消息落向频道 → 散掉；落进队列 → 堆着
      s.dropB.forEach((q, i) => { const t0 = s.tL + 0.2 + i * 0.7, k = P(lt, t0, t0 + 0.7); if (k > 0 && k < 1) q.at(-10, Y + 9 - eIn(k) * 5.4, -1).show(1); else q.show(0); s.evap[i].play(P(lt, t0 + 0.7, t0 + 1.6)); });
      s.bc.glow(0.4 + 0.6 * Math.max(...[0, 1, 2].map((i) => pulse(lt, s.tL + 0.9 + i * 0.7, s.tL + 1.3 + i * 0.7, 0.1)))).pulse(0);
      s.dropQ.forEach((q, i) => { const t0 = s.tQ - 0.6 + i * 0.35, k = P(lt, t0, t0 + 0.7); const yy = Y + 0.75 + i * 0.5; if (lt < t0) { q.show(0); return; } q.at(-4.5 + (i % 2 ? 0.3 : -0.3), lerp(Y + 9, yy, eIn(k)), -1).show(1); });
      const hide = 1 - P(lt, s.tLost - 0.8, s.tLost - 0.2);
      s.lgone.show(eOut(P(lt, s.tL + 1.0, s.tL + 1.5)) * hide);
      s.lb.show(hide); s.lq.show(eOut(P(lt, s.tQ - 0.4, s.tQ)) * hide);
      // 右：用户上线，频道直接亮起（无需创建）
      s.grid.forEach((g, i) => { const t0 = s.tN + 0.6 + i * 0.25, on = g.on && lt > t0; g.b.show(1).glow(on ? 1 : 0.15); g.b.pulse(g.on ? P(lt, t0, t0 + 0.8) : 0); g.l.show(hide); g.u.at(g.x + 0.9, Y, g.z + 0.9).face(0.3).tint(C.req).show(g.on ? eBack(P(lt, t0 - 0.4, t0)) : 0); });
      s.lname.show(eOut(P(lt, s.tN + 0.6, s.tN + 1.1)) * hide);
      // 前：丢点 → 30 秒后新点到
      const kL = P(lt, s.tLost, s.tLost + 1.0);
      if (kL > 0 && kL < 1) { const q = along(s.ln, kL < 0.5 ? kL : 0.5); q.y -= kL < 0.5 ? 0 : eIn(P(kL, 0.5, 1)) * 3; s.lostP.at(q.x, q.y - 0.4, q.z).show(1).color(kL < 0.5 ? PAL.amber : 0x8a8fb0, 1.4); } else s.lostP.show(0);
      s.lostB.play(P(lt, s.tLost + 1.0, s.tLost + 1.8));
      s.llost.show(pulse(lt, s.tLost + 0.6, d - 0.2, 0.3));
      const kN = P(lt, s.tNext + 0.2, s.tNext + 1.4);
      if (kN > 0 && kN < 1) { const q = along(s.ln, eIO(kN)); s.nextP.at(q.x, q.y - 0.4, q.z).show(1); } else s.nextP.show(0);
      s.lnext.show(eOut(P(lt, s.tNext + 0.4, s.tNext + 0.9)));
      s.ln.draw(1).flow(lt * 0.8);
      const got = lt > s.tNext + 1.4;
      s.fb.at(7, Y + (got ? hop(P(lt, s.tNext + 1.4, s.tNext + 1.9)) * 0.7 : 0), 8).face(-1.2).tint(got ? C.ok : C.req, got ? 0.5 : 0.32).show(1);
    },
  },

  // ───────── 首领：推送洪流 ─────────
  scale: {
    mood: 'boss', stage: 'Boss · The Push Flood',
    build(K) {
      place(K.root, island({ r: 15, seed: 71, top: 0x4a2f4e }), 0, 0, 0);
      const sl = [-4.2, 4.2].map((x) => place(K.root, silo({ r: 2.4, h: 5.4, color: PAL.pink }), x, Y, -1));
      const ll = [-4.2, 4.2].map((x) => place(K.root, label('Redis · 100 GB', { size: 0.7, color: '#ffe0f4', border: PAL.pink }), x, Y - 0.2, 2.8));
      const lmem = place(K.root, label('✓ Memory: 200 GB fits on two', { size: 0.75, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 0, Y + 8.6, -1);
      const lcpu = place(K.root, label("✕ Throughput: can't keep up", { size: 0.85, color: '#ffd1d6', bg: 'rgba(80,10,24,0.92)', border: PAL.red }), 0, Y + 8.6, -1);
      const N = 520; const fl = swarm(N, PAL.amber, 0.14); K.root.add(fl.g);
      const booms = [0, 1, 2, 3].map((i) => place(K.root, burst({ color: PAL.red, n: 26, spread: 3, up: 3, seed: 30 + i }), (i % 2 ? 4.2 : -4.2), Y + 5.5, -1));
      const tF = K.say('is about fourteen million pushes per second', -0.6), tM = K.say('Memory is easy'), tC = K.say('But at one hundred thousand pushes', -0.2), tB = K.say('The real bottleneck');
      return { sl, ll, lmem, lcpu, fl, N, booms, tF, tM, tC, tB, tQ: K.say('Over three hundred thousand updates') };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.5 + 0.15 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-5, 4, p), lerp(13, 11, p), lerp(27, 24, p)], [0, 3.8, 0], 40);
      K.fx.dof(0.5, 0.26, 1.8);
      const over = P(lt, s.tC, s.tC + 1.6);
      s.sl.forEach((x, i) => { x.fill(eOut(P(lt, s.tM, s.tM + 1.5)) * 0.85).color(over > 0 ? new THREE.Color(PAL.pink).lerp(new THREE.Color(PAL.red), over).getHex() : PAL.pink, 2.4 + over * 1.5 * (0.6 + 0.4 * Math.sin(lt * 18 + i))); x.g.position.x = (i ? 4.2 : -4.2) + over * Math.sin(lt * 40 + i) * 0.06; });
      s.ll.forEach((l) => l.show(1));
      s.lmem.show(pulse(lt, s.tM + 1.0, s.tC + 0.4, 0.3)); s.lcpu.show(eOut(P(lt, s.tC + 0.8, s.tC + 1.3)));
      // 洪流：从天而降，砸向两台 Redis；过载后堆积在地面
      const rate = P(lt, s.tF - 0.2, s.tF + 0.8);
      for (let i = 0; i < s.N; i++) {
        const per = 1.3, t0 = s.tF - 0.2 + rnd(i) * per * 1.2, side = i % 2 ? 4.2 : -4.2;
        if (lt < t0) { s.fl.set(i, 0, -50, 0, 0); continue; }
        const k = ((lt - t0) % per) / per, cyc = Math.floor((lt - t0) / per);
        const jx = (rnd(i * 3 + cyc) - 0.5) * 5, jz = (rnd(i * 5 + cyc) - 0.5) * 4;
        // 过载后，一部分包落不进去，散落在地上
        const piled = over > 0.5 && rnd(i * 7) < 0.45 && lt > t0 + per;
        if (piled) { const a = rnd(i * 11) * TAU, r = 2.8 + rnd(i * 13) * 4.5; s.fl.set(i, side + Math.cos(a) * r, Y + 0.15, -1 + Math.sin(a) * r * 0.7, 0.9); continue; }
        const y = lerp(Y + 22, Y + 5.6, eIn(k));
        s.fl.set(i, side + jx * (1 - k * 0.8), y, -1 + jz * (1 - k * 0.8), k > 0.97 ? 0 : 1);
      }
      s.fl.color(over > 0.3 ? PAL.red : PAL.amber, 2.6).done();
      s.booms.forEach((b, i) => b.play(P(lt, s.tC + 0.6 + i * 0.55, s.tC + 1.6 + i * 0.55)));
      K.cam.shake(0.18 * pulse(lt, s.tC + 0.5, d - 0.3, 0.4));
    },
    hud(s, lt, d, H, K) {
      const o = out(lt, d);
      const a0 = eOut(P(lt, Math.max(3.9, s.tF - 0.3), Math.max(3.9, s.tF - 0.3) + 0.5)) * o;
      if (a0 > 0) { H.panel(1330, 290, 530, 112, { accent: H.COL.amber, a: a0 }); H.txt('334K updates/s × 40', 1354, 334, { size: 24, color: H.COL.mute, a: a0 }); H.txt('≈ 14M pushes/s', 1354, 384, { size: 38, weight: 800, a: a0, color: H.COL.amber }); }
      const a1 = eOut(P(lt, s.tM + 0.8, s.tM + 1.4)) * o;
      H.card(1330, 424, 530, { tag: 'MEMORY', title: '~200 GB → 2 servers', lines: [['100 GB each: it fits', H.COL.lime]], color: H.COL.lime, a: a1, size: 24 });
      const a2 = eOut(P(lt, s.tC + 0.6, s.tC + 1.2)) * o;
      H.card(1330, 586, 530, { tag: 'THROUGHPUT', title: 'At least ~140 servers', lines: [['14M ÷ 100K pushes/s per server', H.COL.red]], color: H.COL.red, a: a2, size: 24 });
    },
  },

  // ───────── 反击：分片到 Redis 集群 ─────────
  shard: {
    mood: 'boss', stage: 'Strike Back · Shard Channels',
    build(K) {
      place(K.root, island({ r: 17, seed: 81, tiles: true }), 0, 0, 0);
      const hr = hashRing(K.root, 9, 12);
      const lc = place(K.root, label('Redis Pub/Sub cluster (12 shown, illustrative)', { size: 0.62, color: '#ffe0f4', bg: 'rgba(60,10,48,0.85)', border: PAL.pink }), 0, Y + 0.3, 11.2);
      const rg = registry(K.root, 0, 0);
      const lr = place(K.root, label('ZooKeeper / etcd', { size: 0.7, color: '#ffe7b0', border: PAL.amber }), 0, Y + 6.6, 0);
      const hb = hr.nodes.map((n) => { const bm = beam([[0, Y + 5.4, 0], [n.x * 0.5, Y + 4.4, n.z * 0.5], [n.x, Y + 2.4, n.z]], { color: PAL.amber, r: 0.03, k: 1.4, dash: 30 }); K.root.add(bm.g); return bm; });
      const ws = place(K.root, tower({ h: 6, w: 2.8, d: 2.8, color: 0x3b3f82, seed: 111 }), -14, Y, 5);
      const lws = place(K.root, label('WebSocket server', { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), -14, Y + 9.6, 5);
      // 服务器内存里的小哈希环
      const mini = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.07, 8, 64), glowMat(PAL.cyan, 2.2)); mini.rotation.x = Math.PI / 2; mini.position.set(-14, Y + 6.6, 5); K.root.add(mini);
      const lmini = place(K.root, label('Hash ring cached in memory', { size: 0.55, color: '#cff6ff', bg: 'rgba(14,16,44,0.85)', border: PAL.cyan }), -10.2, Y + 7.8, 7.4);
      // 频道 A：哈希到环上某点，顺时针找到第一台节点
      const aA = 2.15, tgt = hr.nodes.reduce((b, n) => { const da = wrap(n.a - aA); return da < b.da ? { n, da } : b; }, { n: null, da: 9 }).n;
      const chip = place(K.root, pin(PAL.amber, 1.0));
      const lch = place(K.root, label('Channel A', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), 0, 0, 0);
      const toRing = beam([[-14, Y + 6.2, 5], [-10, Y + 6, 8], [Math.cos(aA) * 9, Y + 0.9, Math.sin(aA) * 9]], { color: PAL.amber, r: 0.06, k: 2 }); K.root.add(toRing.g);
      const lnode = place(K.root, label("→ owns A's channel", { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), tgt.x, Y + 4, tgt.z);
      const link = beam([[-14, Y + 5.2, 5], [(tgt.x - 14) / 2, Y + 7, (tgt.z + 5) / 2], [tgt.x, Y + 2.2, tgt.z]], { color: PAL.lime, r: 0.07, k: 2 }); K.root.add(link.g);
      const N = 480, fl = swarm(N, PAL.amber, 0.13); K.root.add(fl.g);
      const tS = K.say('Shard the channels', -0.5), tZ = K.say('ZooKeeper', -0.3), tMem = K.say('cache the hash ring in memory', -0.3), tCalc = K.say('work out which machine owns each channel', -0.2), tGo = K.say('subscribe and publish there', -0.3), tWin = K.say('The flood is split up', -0.8);
      return { hr, lc, rg, lr, hb, ws, lws, mini, lmini, aA, tgt, chip, lch, toRing, lnode, link, fl, N, tS, tZ, tMem, tCalc, tGo, tWin };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.5 * (1 - P(lt, s.tWin + 0.3, s.tWin + 1.8)));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-12, 5, p), lerp(22, 19, p), lerp(27, 27, p)], [lerp(-5, 0, p), 2.2, 1.5], 42);
      K.fx.dof(0.5, 0.28, 1.6);
      setGlow(s.hr.em, PAL.cyan, 1.0 + 0.8 * P(lt, s.tS, s.tS + 1));
      s.hr.nodes.forEach((n, i) => { const k = eBack(P(lt, s.tS + i * 0.1, s.tS + 0.5 + i * 0.1)); n.s.g.visible = k > 0.02; n.s.g.scale.setScalar(Math.max(0.01, k)); n.s.fill(0.45 + 0.15 * Math.sin(lt * 2 + i)).color(n === s.tgt && lt > s.tCalc + 1.6 ? PAL.lime : PAL.pink, 2.4); });
      s.lc.show(eOut(P(lt, s.tS + 1.2, s.tS + 1.7)));
      const rk = eBack(P(lt, s.tZ, s.tZ + 0.8)); s.rg.g.visible = rk > 0.02; s.rg.g.scale.setScalar(Math.max(0.01, rk)); s.rg.spin(lt); s.lr.show(eOut(P(lt, s.tZ + 0.4, s.tZ + 0.9)));
      s.hb.forEach((b, i) => b.draw(eOut(P(lt, s.tZ + 0.6 + i * 0.05, s.tZ + 1.4 + i * 0.05))).flow(lt * 1.2).alpha(1 - 0.6 * P(lt, s.tGo, s.tGo + 1)));
      s.ws.blink(lt);
      s.lws.show(1);
      const mk = eBack(P(lt, s.tMem, s.tMem + 0.7)); s.mini.visible = mk > 0.02; s.mini.scale.setScalar(Math.max(0.01, mk)); s.mini.rotation.z = lt * 0.8;
      s.lmini.show(pulse(lt, s.tMem + 0.4, s.tGo + 0.6, 0.3));
      // 频道 A：飞到环上的哈希点 → 顺时针滑到负责节点
      const k1 = P(lt, s.tCalc, s.tCalc + 1.0), k2 = P(lt, s.tCalc + 1.0, s.tCalc + 1.7);
      s.toRing.draw(eOut(P(lt, s.tCalc - 0.2, s.tCalc + 0.8))).flow(lt).alpha(1 - P(lt, s.tGo, s.tGo + 0.6));
      let cp = null;
      if (k1 > 0 && k1 < 1) cp = along(s.toRing, eIO(k1)).toArray();
      else if (k1 >= 1) { const a = lerp(s.aA, s.aA + wrap(s.tgt.a - s.aA), eIO(k2)); cp = [Math.cos(a) * 9, Y + 0.9, Math.sin(a) * 9]; }
      if (cp && lt < s.tWin) { s.chip.at(cp[0], cp[1] - 0.2, cp[2]).show(1); s.lch.g.position.set(cp[0], cp[1] + 1.9, cp[2]); s.lch.show(1); } else { s.chip.show(0); s.lch.show(0); }
      s.lnode.show(pulse(lt, s.tCalc + 1.6, s.tWin, 0.3));
      s.link.draw(eOut(P(lt, s.tGo, s.tGo + 0.9))).flow(lt).alpha(1 - P(lt, s.tWin, s.tWin + 0.6));
      // 洪流：均匀落到 12 台节点上，各自轻松
      const on = P(lt, s.tWin - 0.4, s.tWin + 0.4);
      for (let i = 0; i < s.N; i++) {
        const n = s.hr.nodes[i % 12], per = 1.4, t0 = s.tWin - 0.4 + rnd(i) * per;
        if (lt < t0) { s.fl.set(i, 0, -50, 0, 0); continue; }
        const k = ((lt - t0) % per) / per, cyc = Math.floor((lt - t0) / per);
        const jx = (rnd(i * 3 + cyc) - 0.5) * 2.4, jz = (rnd(i * 5 + cyc) - 0.5) * 2.4;
        s.fl.set(i, n.x + jx * (1 - k), lerp(Y + 18, Y + 2.2, eIn(k)), n.z + jz * (1 - k), k > 0.96 ? 0 : 1);
      }
      s.fl.color(PAL.amber, 2.4).done();
      setGlow(s.rg.em, PAL.amber, 2.4 + Math.sin(lt * 3) * 0.4);
    },
  },

  // ───────── 最后考验：频道搬家 ─────────
  move: {
    mood: 'action', stage: 'Trial · Scaling & Moving Channels',
    build(K) {
      place(K.root, island({ r: 15, seed: 91, tiles: true }), 0, 0, 0);
      const R = 8.5, hr = hashRing(K.root, R, 6);
      // 新节点插在第 1 台和第 2 台之间（环的右侧，离镜头近）
      const n0 = hr.nodes[1], n1 = hr.nodes[2], aN = n0.a + wrap(n1.a - n0.a) * 0.55;
      const nn = place(K.root, silo({ r: 0.75, h: 1.9, color: PAL.lime, layers: 2 }), Math.cos(aN) * R, Y, Math.sin(aN) * R);
      const lnn = place(K.root, label('New node', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), Math.cos(aN) * R, Y + 3.6, Math.sin(aN) * R);
      const rise = place(K.root, burst({ color: PAL.lime, n: 26, spread: 2.5, up: 3 }), Math.cos(aN) * R, Y, Math.sin(aN) * R);
      // 频道小方块：沿环分布，归顺时针第一台节点
      const chips = Array.from({ length: 24 }, (_, i) => {
        const a = -Math.PI / 2 + (i / 24) * TAU + 0.13 + (rnd(i * 3) - 0.5) * 0.08;
        const owner = hr.nodes.reduce((b, n, j) => { const da = wrap(n.a - a); return da < b.da ? { j, da } : b; }, { j: 0, da: 9 }).j;
        const moves = wrap(a - n0.a) < wrap(aN - n0.a);
        const m = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.7, 0.7, 2, 0.12), glowMat(PAL.pink, 1.6)); K.root.add(m);
        return { a, owner, moves, m };
      });
      const movers = chips.filter((c) => c.moves);
      // 两台订阅者服务器
      const subs = [[-12.5, 8], [12.5, 8]].map(([x, z], i) => ({ t: place(K.root, tower({ h: 5, w: 2.4, d: 2.4, color: 0x463a7e, seed: 120 + i }), x, Y, z), x, z }));
      const links = movers.slice(0, 2).map((c, i) => {
        const sv = subs[i], cx = Math.cos(c.a) * (R + 0.9), cz = Math.sin(c.a) * (R + 0.9);
        const old = beam([[sv.x, Y + 4.2, sv.z], [(sv.x + cx) / 2, Y + 6.5, (sv.z + cz) / 2], [Math.cos(n1.a) * R, Y + 2.2, Math.sin(n1.a) * R]], { color: PAL.pink, r: 0.07, k: 2 });
        const nu = beam([[sv.x, Y + 4.2, sv.z], [(sv.x + Math.cos(aN) * R) / 2, Y + 7, (sv.z + Math.sin(aN) * R) / 2], [Math.cos(aN) * R, Y + 2.2, Math.sin(aN) * R]], { color: PAL.lime, r: 0.07, k: 2 });
        K.root.add(old.g, nu.g); return { old, nu, sv };
      });
      const lost = [0, 1].map((i) => place(K.root, pin(PAL.amber, 0.85)));
      const lostB = [0, 1].map((i) => place(K.root, burst({ color: PAL.steel, n: 14, spread: 1.2, up: 1, seed: 50 + i })));
      const llost = place(K.root, label('While resubscribing: a few points lost (OK here)', { size: 0.6, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 0, Y + 9.6, 6);
      const am = n0.a + wrap(aN - n0.a) * 0.5;
      const lmv = place(K.root, label('This arc moves', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), Math.cos(am) * (R - 4.2), Y + 1.6, Math.sin(am) * (R - 4.2));
      const lstay = place(K.root, label('Other channels stay put', { size: 0.6, color: '#cff6ff', bg: 'rgba(14,16,44,0.85)', border: PAL.cyan }), -Math.cos(aN) * R * 0.6, Y + 4.6, -Math.sin(aN) * R * 0.6 - 1);
      const tX = K.say('One last test', -0.3), tSt = K.say('Channels carry subscription state'), tMv = K.say('When a channel moves', -0.3), tRe = K.say('its subscribers must resubscribe', -0.2), tLost = K.say('a few location points may be lost', -0.4), tLow = K.say('do it at off-peak hours'), tCH = K.say('Consistent hashing', -0.3);
      return { lmv, hr, R, n0, n1, aN, nn, lnn, rise, chips, movers, subs, links, lost, lostB, llost, lstay, tX, tSt, tMv, tRe, tLost, tLow, tCH };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 8, p), lerp(20, 18, p), lerp(25, 23, p)], [lerp(1, 3, p), 2.2, 1.5], 42);
      K.fx.dof(0.5, 0.28, 1.6);
      const nk = eBack(P(lt, s.tX + 0.4, s.tX + 1.3)); s.nn.g.visible = nk > 0.02; s.nn.g.scale.setScalar(Math.max(0.01, nk)); s.nn.fill(0.4).color(PAL.lime, 2.6);
      s.rise.play(P(lt, s.tX + 0.4, s.tX + 1.5)); s.lnn.show(eOut(P(lt, s.tX + 1.0, s.tX + 1.5)));
      s.hr.nodes.forEach((n, i) => n.s.fill(0.5).color(i === 2 && lt > s.tMv && lt < s.tMv + 2.5 ? PAL.amber : PAL.pink, 2.4));
      // 频道：搬家的那一段从旧主人滑到新节点
      const mk = eIO(P(lt, s.tMv + 0.3, s.tMv + 1.8));
      s.chips.forEach((c, i) => {
        let a = c.a, r = s.R + 0.9, y = Y + 0.6;
        const col = c.moves ? (mk > 0.5 ? PAL.lime : PAL.pink) : PAL.pink;
        if (c.moves) { y += hop(mk) * 2.2; r = s.R + 0.9 - hop(mk) * 0.8; }
        c.m.position.set(Math.cos(a) * r, y + Math.sin(lt * 2 + i) * 0.05, Math.sin(a) * r); c.m.rotation.y = lt * 0.6 + i;
        setGlow(c.m.material, col, c.moves && mk > 0 && mk < 1 ? 2.6 : 1.5);
      });
      s.lstay.show(pulse(lt, s.tMv + 1.6, s.tLow + 0.4, 0.3)); s.lmv.show(pulse(lt, s.tMv + 0.4, s.tLost + 0.2, 0.3));
      // 订阅：旧连线断开 → 重连到新节点；中间漏点
      s.links.forEach((L, i) => {
        L.old.draw(1).flow(lt).alpha(lt < s.tRe ? 1 : 1 - P(lt, s.tRe, s.tRe + 0.4)).color(lt > s.tMv ? PAL.red : PAL.pink, 2);
        L.nu.draw(eOut(P(lt, s.tLost + 1.6 + i * 0.3, s.tLost + 2.6 + i * 0.3))).flow(lt);
        const t0 = s.tLost + i * 0.3, k = P(lt, t0, t0 + 1.0);
        if (k > 0 && k < 1) { const x = lerp(Math.cos(s.aN) * s.R, L.sv.x, k * 0.55), z = lerp(Math.sin(s.aN) * s.R, L.sv.z, k * 0.55); s.lost[i].at(x, Y + 4.5 + hop(k * 0.5) * 2 - eIn(P(k, 0.5, 1)) * 4, z).show(1).color(k > 0.45 ? 0x8a8fb0 : PAL.amber, 1.6); } else s.lost[i].show(0);
        s.lostB[i].at(lerp(Math.cos(s.aN) * s.R, L.sv.x, 0.55), Y + 1, lerp(Math.sin(s.aN) * s.R, L.sv.z, 0.55)).play(P(lt, t0 + 1.0, t0 + 1.8));
        L.sv.t.blink(lt);
      });
      s.llost.show(pulse(lt, s.tLost + 0.4, s.tCH - 0.2, 0.3));
    },
    hud(s, lt, d, H, K) {
      const o = out(lt, d), a = eOut(P(lt, s.tLow - 0.2, s.tLow + 0.4)) * o;
      H.card(1330, 330, 530, { tag: 'OPS TIP', title: 'Move at off-peak hours', lines: [["Stateful: can't add/remove freely", H.COL.mute]], color: H.COL.amber, a, size: 23 });
      const b = eOut(P(lt, s.tCH + 0.4, s.tCH + 1.0)) * o;
      H.card(1330, 500, 530, { tag: 'CONSISTENT HASHING', title: 'Move only one arc', lines: [['New node takes only its neighbor arc', H.COL.lime]], color: H.COL.lime, a: b, size: 23 });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      mapIsland(K.root, { r: 16, seed: 3, clear: [[0, 0, 2.6]] });
      const rd = radar(K.root, 9.5, PAL.lime); rd.g.position.set(0, Y, 0);
      const you = place(K.root, bit({ color: C.req, scale: 1.5 }), 0, Y, 0);
      const fr = Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * TAU + rnd(i) * 0.5, dd = 3.6 + rnd(i + 5) * 5.4; return { b: place(K.root, bit({ color: C.ok, scale: 0.95 })), p: place(K.root, pin(PAL.amber, 0.9)), cx: Math.cos(a) * dd, cz: Math.sin(a) * dd }; });
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      K.meta.stars[0].at = K.say('Persistent connections:', -0.3); K.meta.stars[1].at = K.say('One channel per user:', -0.3); K.meta.stars[2].at = K.say('Sharding:', -0.3);
      return { rd, you, fr, fw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(28, 38, p), lerp(18, 28, p), lerp(34, 44, p)], [0, lerp(4, 6, p), 2], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.rd.set(lt * 1.6);
      s.you.at(0, Y + hop((lt * 1.6) % 1) * 0.4, 0).face(lt * 0.5).show(1);
      s.fr.forEach((f, i) => { const [x, z, h] = wander(i, lt, f.cx, f.cz, 1.0, 0.35); f.b.at(x, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.5, z).face(h).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(1); f.p.at(x, Y + 1.5, z).show(1); });
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.problem.cues = (K, s) => [[s.tShop, 'pop', 0.5], [s.tScan - 0.2, 'whoosh', 0.6], [s.tScan + 0.3, 'deny', 0.5], ...[0, 1, 2].map((k) => [s.tRep + k * 2.6, 'packet', 0.45]), [s.tQ, 'chime', 0.5]];
scenes.ws.cues = (K, s) => [[s.tP, 'packet', 0.5], [s.tX, 'impact', 0.6], [s.tB, 'rise'], [s.tL, 'lock', 0.6], [s.tU + 0.9, 'pass', 0.5], [s.tD + 1.3, 'pass', 0.6]];
scenes.channel.cues = (K, s) => [...[0, 1, 2, 3, 4].map((i) => [s.tCh + i * 0.18, 'pop', 0.4]), [s.tSub, 'lock', 0.5], [s.tPub - 0.2, 'packet', 0.5], [s.tPub + 1.4, 'chime', 0.6], [Math.max(s.tPub + 1.5, s.tAll) + 1.3, 'pass', 0.6]];
scenes.flow.cues = (K, s) => s.T.map((t, i) => [t + (i === 5 ? 1.6 : 1.1), i === 5 ? 'pass' : 'packet', 0.5]);
scenes.filter.cues = (K, s) => [[s.tD, 'select', 0.6], ...s.fr.map((f, i) => (f.inside ? [s.tIn + i * 0.12 + 1.2, 'pass', 0.45] : [s.tOut + i * 0.1 + 0.9, 'deny', 0.4])), [s.tF40, 'rise', 0.6]];
scenes.cache.cues = (K, s) => [...s.ev.filter((e) => e.t > s.tS && e.t < s.tS + 14).map((e) => [e.t + 1.0, 'tick', 0.35]), [s.tStop + 2.5, 'drop', 0.6]];
scenes.why.cues = (K, s) => [...[0, 1, 2].map((i) => [s.tL + 0.9 + i * 0.7, 'pop', 0.45]), ...[0, 1, 2, 3, 4, 5].map((i) => [s.tQ + 0.1 + i * 0.35, 'clink', 0.35]), [s.tN + 0.6, 'chime', 0.5], [s.tLost + 1.0, 'drop', 0.5], [s.tNext + 1.4, 'pass', 0.6]];
scenes.scale.cues = (K, s) => [[s.tF - 0.2, 'rain'], [s.tF + 1.4, 'rain', 0.7], [s.tC + 0.6, 'impact'], [s.tC + 1.7, 'impact', 0.7]];
scenes.shard.cues = (K, s) => [...[0, 3, 6, 9].map((i) => [s.tS + i * 0.1, 'pop', 0.45]), [s.tZ, 'rise', 0.6], [s.tMem, 'select', 0.5], [s.tCalc + 1.0, 'tick', 0.6], [s.tCalc + 1.7, 'chime', 0.6], [s.tGo, 'lock', 0.5], [s.tWin - 0.4, 'rain', 0.6], [s.tWin + 0.4, 'shield', 0.8]];
scenes.move.cues = (K, s) => [[s.tX + 0.4, 'rise', 0.6], [s.tMv + 0.3, 'whoosh', 0.6], [s.tRe, 'deny', 0.5], [s.tLost + 1.0, 'drop', 0.5], [s.tLost + 1.6, 'lock', 0.5], [s.tCH + 0.2, 'chime', 0.5]];
