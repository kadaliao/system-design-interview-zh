// Level 20 · Metrics Monitoring & Alerting "Night Watch" (English)
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, holo, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, noise1, countUp } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 20, title: 'Metrics & Alerting', en: 'Metrics Monitoring & Alerting', quest: 'Night Watch',
  objectives: ['Master series & cardinality', 'Land the data safely', 'Page only for real failures'],
  stars: [{ word: 'Cardinality', sub: 'Cap label combinations' }, { word: 'Queue', sub: 'No loss when the DB falls' }, { word: 'Duration', sub: 'Threshold + time, no flapping' }],
  events: [
    { type: 'boss', text: 'Boss: Cardinality Explosion', at: ['card', 0.5] },
    { type: 'defeat', text: 'Cardinality Explosion', at: ['card', 'the boss goes down', -0.2] },
    { type: 'objective', idx: 0, at: ['card', 'vEnd', 0.3] },
    { type: 'achieve', text: 'Gear: Consistent Hash Ring', at: ['pull', 'Each target belongs', 0.2] },
    { type: 'warn', text: 'Silent: down or cut off?', at: ['push', "You can't tell", -0.4] },
    { type: 'achieve', text: 'Gear: Kafka Buffer', at: ['queue', 'writing resumes after recovery', 0.6] },
    { type: 'achieve', text: 'Gear: Delta Compression', at: ['tsdb', 'the delta of deltas', 0.4] },
    { type: 'achieve', text: 'Gear: Downsampling', at: ['down', 'Store the max separately', 0.2] },
    { type: 'objective', idx: 1, at: ['down', 'vEnd', 0.3] },
    { type: 'boss', text: 'Boss: Flapping Alerts', at: ['alert', 'Final boss', -0.1] },
    { type: 'defeat', text: 'Flapping Alerts', at: ['alert', 'The duration is your weapon', 0] },
    { type: 'achieve', text: 'Gear: Alert Dedup', at: ['mgr', 'counts as one event', 0] },
    { type: 'warn', text: 'No data ≠ healthy', at: ['mgr', 'no data does not mean healthy', 0] },
    { type: 'objective', idx: 2, at: ['mgr', 'vEnd', 0.3] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, amber: PAL.amber, db: PAL.indigo, pink: PAL.pink };
const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));
const arcPts = (a, b, h, n = 16) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return V(lerp(a[0], b[0], u), lerp(a[1], b[1], u) + hop(u) * h, lerp(a[2], b[2], u)); });
const curve = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => (p.isVector3 ? p : V(...p))), false, 'catmullrom', 0.2);
const red = (t) => ({ size: 0.68, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red, ...t });
const grn = (t) => ({ size: 0.68, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime, ...t });
const amb = (t) => ({ size: 0.62, color: '#ffe7b0', bg: 'rgba(40,30,8,0.86)', border: PAL.amber, ...t });

// ───────── 本章道具 ─────────
/** 数据包：小发光方块 + 柔光（强度克制，避免近景糊成白团） */
function packet(color = PAL.cyan, s = 1) {
  const g = new THREE.Group(), m = glowMat(color, 1.7);
  const c = new THREE.Mesh(new RoundedBoxGeometry(0.42 * s, 0.42 * s, 0.42 * s, 2, 0.08 * s), m); g.add(c);
  const h = halo(color, 1.4 * s, 0.45); g.add(h);
  const o = { g, at(p) { g.position.copy(p); return o; }, set(x, y, z) { g.position.set(x, y, z); return o; }, show(a) { g.visible = a > 0.01; g.scale.setScalar(Math.max(0.001, a)); return o; }, color(c2) { setGlow(m, c2, 1.7); h.material.color.set(c2).multiplyScalar(0.45); return o; } };
  return o;
}
/** 采集器：带抛物面天线的观测站。aim(yaw) 让天线转向 */
function radar(color = PAL.cyan) {
  const g = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(1.2, 1.5, 1.1, 24), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.8 })); base.position.y = 0.55; g.add(base);
  const bandM = glowMat(color, 1.8);
  const band = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.06, 8, 48), bandM); band.rotation.x = Math.PI / 2; band.position.y = 0.95; g.add(band);
  const mast = mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.3, 10), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); mast.position.y = 1.75; g.add(mast);
  const yaw = new THREE.Group(); yaw.position.y = 2.4; g.add(yaw);
  const tilt = new THREE.Group(); yaw.add(tilt); tilt.rotation.x = -0.55;
  const dm = new THREE.MeshPhysicalMaterial({ color: 0xdfe3ff, roughness: 0.3, metalness: 0.3, clearcoat: 1, side: THREE.DoubleSide });
  const dish = mesh(new THREE.SphereGeometry(1.3, 32, 10, 0, Math.PI * 2, Math.PI - 0.85, 0.85), dm); dish.rotation.x = Math.PI / 2; dish.position.z = 1.0; tilt.add(dish);
  const horn = mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), mat(0x9aa3c7, { metal: 0.6 })); horn.rotation.x = Math.PI / 2; horn.position.z = 0.75; tilt.add(horn);
  const tipM = glowMat(color, 2.2); const tip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), tipM); tip.position.z = 1.3; tilt.add(tip);
  const o = { g, aim(a) { yaw.rotation.y = a; return o; }, look(x, z) { yaw.rotation.y = Math.atan2(x - g.position.x, z - g.position.z); return o; }, glow(c, k = 1.8) { setGlow(bandM, c, k); setGlow(tipM, c, k + 0.4); return o; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; } };
  return o;
}
/** 实例化柱子：时间序列的数据点 / 序列条带 */
function bars(n, { k = 1 } = {}) {
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(k) });
  const im = new THREE.InstancedMesh(geo, m, n); im.frustumCulled = false;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(), Pp = V(), Cc = new THREE.Color();
  for (let i = 0; i < n; i++) im.setColorAt(i, Cc.set(0xffffff));
  const o = {
    g: im, n,
    clear() { M.compose(Pp.set(0, -999, 0), Q, S.set(0.0001, 0.0001, 0.0001)); for (let i = 0; i < n; i++) im.setMatrixAt(i, M); return o; },
    set(i, x, y, z, w, h, d, color) { M.compose(Pp.set(x, y, z), Q, S.set(Math.max(0.0001, w), Math.max(0.0001, h), Math.max(0.0001, d))); im.setMatrixAt(i, M); im.setColorAt(i, Cc.set(color)); return o; },
    done() { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; return o; },
  };
  return o.clear().done();
}
/** 告警钟楼：swing(弧度) 摆动，lamp(颜色) 顶灯，heat(颜色,强度) 钟体发光 */
function bellTower() {
  const g = new THREE.Group(), pm = mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 });
  for (const sx of [-1, 1]) { const p = mesh(new RoundedBoxGeometry(0.5, 4.4, 0.5, 2, 0.1), pm); p.position.set(sx * 1.45, 2.2, 0); g.add(p); }
  const bm = mesh(new RoundedBoxGeometry(3.8, 0.5, 0.9, 2, 0.12), pm); bm.position.y = 4.55; g.add(bm);
  const roof = mesh(new THREE.ConeGeometry(2.4, 1.3, 4), mat(0x403b80, { rough: 0.4, flat: true })); roof.position.y = 5.45; roof.rotation.y = Math.PI / 4; g.add(roof);
  const piv = new THREE.Group(); piv.position.y = 4.3; g.add(piv);
  const prof = [[0.02, 0], [0.32, -0.05], [0.42, -0.35], [0.5, -0.9], [0.75, -1.35], [1.0, -1.55], [0.96, -1.62]].map(([a, b]) => new THREE.Vector2(a, b));
  const bellM = new THREE.MeshPhysicalMaterial({ color: 0xd9a441, metalness: 0.75, roughness: 0.3, clearcoat: 1, emissive: PAL.amber, emissiveIntensity: 0.05, side: THREE.DoubleSide });
  piv.add(mesh(new THREE.LatheGeometry(prof, 40), bellM));
  const clap = mesh(new THREE.SphereGeometry(0.2, 12, 8), mat(0x5a4a3a)); clap.position.y = -1.45; piv.add(clap);
  const lampM = glowMat(PAL.cyan, 2.2); const lb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), lampM); lb.position.y = 6.3; g.add(lb);
  const lh = halo(PAL.cyan, 2.2, 0.6); lh.position.y = 6.3; g.add(lh);
  const o = {
    g, swing(a) { piv.rotation.z = a; return o; },
    lamp(c, k = 2.2) { setGlow(lampM, c, k); lh.material.color.set(c).multiplyScalar(0.6); return o; },
    heat(c, ei) { bellM.emissive.set(c); bellM.emissiveIntensity = ei; return o; },
  };
  return o;
}
/** 横放的玻璃管：Kafka 队列 */
function tube(len = 10, r = 1, color = PAL.amber, post = 1.4) {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 48, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xffe2b0, roughness: 0.05, transparent: true, opacity: 0.14, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
  glass.rotation.z = Math.PI / 2; glass.renderOrder = 5; g.add(glass);
  const rm = glowMat(color, 2.0), dm = glowMat(color, 0.9);
  for (const sx of [-1, 1]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 10, 64), rm); t.rotation.y = Math.PI / 2; t.position.x = sx * len / 2; g.add(t); }
  for (let k = 1; k < Math.round(len / 1.6); k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 6, 48), dm); t.rotation.y = Math.PI / 2; t.position.x = -len / 2 + k * len / Math.round(len / 1.6); g.add(t); }
  const floor = mesh(new RoundedBoxGeometry(len, 0.12, r * 1.2, 2, 0.05), mat(0x2b2a5a, { rough: 0.4 })); floor.position.y = -r * 0.62; g.add(floor);
  const pm = mat(0x2e2b5e, { rough: 0.45 });
  for (const sx of [-1, 1]) { const p = mesh(new RoundedBoxGeometry(0.5, post, 0.5, 2, 0.1), pm); p.position.set(sx * (len / 2 - 0.8), -r - post / 2 + 0.3, 0); g.add(p); }
  return { g, len, r, color(c, k = 2) { setGlow(rm, c, k); } };
}
/** 告警管理器：玻璃漏斗 */
function funnel(color = PAL.amber) {
  const g = new THREE.Group();
  const ped = mesh(new THREE.CylinderGeometry(1.3, 1.6, 1.4, 32), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); ped.position.y = 0.7; g.add(ped);
  const gl = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 0.55, 2.8, 48, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xffe2b0, roughness: 0.05, transparent: true, opacity: 0.16, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
  gl.position.y = 2.8; gl.renderOrder = 5; g.add(gl);
  const rm = glowMat(color, 1.4);
  for (const [r, y] of [[2.5, 4.2], [1.55, 2.9], [0.58, 1.45]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 8, 64), rm); t.rotation.x = Math.PI / 2; t.position.y = y; g.add(t); }
  return { g, glow(c, k = 2) { setGlow(rm, c, k); } };
}
/** 通知渠道图标 */
function chanIcon(kind) {
  const g = new THREE.Group(), dark = mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 }), paper = mat(0xe8e6ff, { rough: 0.5 });
  if (kind === 0) { // 邮件
    const b = mesh(new RoundedBoxGeometry(1.8, 1.15, 0.2, 2, 0.06), paper); b.position.y = 1.1; g.add(b);
    for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.07, 0.05), glowMat(PAL.cyan, 1.6)); l.position.set(s * 0.42, 1.38, 0.12); l.rotation.z = s * 0.55; g.add(l); }
  } else if (kind === 1) { // 电话
    const b = mesh(new RoundedBoxGeometry(0.95, 1.7, 0.18, 3, 0.15), dark); b.position.y = 1.2; g.add(b);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 1.3), glowMat(0x2a3a8a, 1.2)); s.position.set(0, 1.25, 0.1); g.add(s);
    const btn = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), glowMat(PAL.lime, 1.8)); btn.position.set(0, 0.85, 0.11); g.add(btn);
  } else if (kind === 2) { // 寻呼（PagerDuty）
    const b = mesh(new RoundedBoxGeometry(1.5, 0.9, 0.5, 2, 0.12), dark); b.position.y = 0.75; g.add(b);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.4), glowMat(PAL.lime, 1.3)); s.position.set(0, 0.85, 0.26); g.add(s);
  } else { // Webhook
    const t = mesh(new THREE.TorusGeometry(0.55, 0.13, 10, 32, Math.PI * 1.4), mat(0x9aa3c7, { metal: 0.7, rough: 0.25 })); t.position.y = 1.1; t.rotation.z = -0.5; g.add(t);
    const s = mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.0, 10), mat(0x9aa3c7, { metal: 0.7, rough: 0.25 })); s.position.set(0.5, 1.75, 0); g.add(s);
  }
  return g;
}
/** 展示岛的仪表盘屏幕 */
function dashboard(wu = 7, hu = 4) {
  const h = holo(wu, hu, { px: 100, color: PAL.cyan });
  h.draw(1, (x, w, hh) => {
    x.fillStyle = 'rgba(10,12,40,0.88)'; x.fillRect(0, 0, w, hh);
    x.strokeStyle = 'rgba(139,141,252,0.25)'; x.lineWidth = 1; for (let i = 1; i < 8; i++) { x.beginPath(); x.moveTo(i * w / 8, 0); x.lineTo(i * w / 8, hh); x.stroke(); } for (let j = 1; j < 5; j++) { x.beginPath(); x.moveTo(0, j * hh / 5); x.lineTo(w, j * hh / 5); x.stroke(); }
    [['#3ee8ff', 1, 0.45], ['#ffc04d', 2, 0.62], ['#ff6ec7', 3, 0.3]].forEach(([c, s, b]) => { x.strokeStyle = c; x.lineWidth = 5; x.beginPath(); for (let i = 0; i <= 60; i++) { const v = b + 0.16 * noise1(i * 0.25, s) + 0.06 * Math.sin(i * 0.7 + s); x.lineTo(i * w / 60, hh * (1 - v)); } x.stroke(); });
  });
  return h;
}

// ───────── 共用：五座岛（采集 → 传输 → 存储 → 告警 → 展示） ─────────
const ISL = [[-26, 0, 5], [-13, 0, -3], [0, 0, 2], [13, 0, -4], [26, 0, 3]];
function archipelago(root) {
  ISL.forEach(([x, y, z], i) => place(root, island({ r: 6.2, seed: 60 + i, top: [0x2c5e58, 0x3b4f72, 0x2f4a6e, 0x4a3f6e, 0x2c5e58][i] }), x, y, z));
  const [A, B, Cc, D, E] = ISL;
  const tw = [[-1.8, -1.6, 4.2], [0.6, -2.4, 5.2], [2.6, -0.6, 3.4]].map(([dx, dz, h], i) => place(root, tower({ w: 1.7, d: 1.7, h, color: [0x3b3f82, 0x463a7e, 0x33437e][i], seed: 300 + i }), A[0] + dx, Y, A[2] + dz));
  const rd = place(root, radar(PAL.cyan), A[0] - 1.4, Y, A[2] + 2.2);
  const tb = place(root, tube(7.2, 1.0, PAL.amber, 1.2), B[0], Y + 1.6, B[2]);
  const sl = place(root, silo({ r: 1.9, h: 4.2, color: PAL.indigo }), Cc[0], Y, Cc[2]); sl.fill(0.6);
  const bt = place(root, bellTower(), D[0], Y, D[2]);
  const sc = dashboard(7, 4); place(root, sc, E[0], Y + 3.2, E[2]); sc.g.rotation.y = -0.35;
  { const st = mesh(new RoundedBoxGeometry(0.4, 1.4, 0.4, 2, 0.1), mat(0x2e2b5e)); st.position.set(E[0], Y + 0.7, E[2]); root.add(st); }
  const pts = []; ISL.forEach(([x, , z], i) => { pts.push([x, Y + 1.0, z]); if (i < 4) { const n = ISL[i + 1]; pts.push([(x + n[0]) / 2, Y + 2.6, (z + n[2]) / 2]); } });
  const path = beam(pts, { color: PAL.cyan, r: 0.08, k: 1.3 }); root.add(path.g);
  const names = ['Collect', 'Transmit', 'Store', 'Alert', 'Visualize'].map((t, i) => place(root, label(t, { size: 0.8, color: '#ffffff', border: [PAL.cyan, PAL.amber, PAL.indigo, PAL.red, PAL.lime][i] }), ISL[i][0], Y - 0.6, ISL[i][2] + 6.6));
  const pk = Array.from({ length: 12 }, (_, i) => place(root, packet([PAL.cyan, PAL.amber, PAL.lime][i % 3], 0.9)));
  return { tw, rd, tb, sl, bt, sc, path, names, pk };
}
function runArchipelago(s, lt) {
  for (const t of s.tw) t.blink(lt);
  s.path.flow(lt * 0.6).draw(1);
  s.rd.aim(Math.sin(lt * 0.8) * 1.2);
  s.pk.forEach((p, i) => { const u = ((lt * 0.05 + i / s.pk.length) % 1); p.at(s.path.at(u)).show(1); p.g.position.y += 0.35; });
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const a = archipelago(K.root);
      const tN = ['Collect', 'transmit', 'store', 'alert', 'visualize'].map((p) => K.say(p, -0.2));
      return { ...a, tN };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(46, 40, p), lerp(13, 11, p), lerp(42, 46, p)], [lerp(-10, -6, p), lerp(9, 8, p), lerp(-6, -4, p)], 34);
      K.fx.dof(0.5, 0.26, 2.0);
      runArchipelago(s, lt);
      s.bt.lamp(PAL.cyan).swing(0); s.sl.fill(0.55 + 0.05 * Math.sin(lt));
      s.names.forEach((n, i) => n.show(eOut(P(lt, s.tN[i], s.tN[i] + 0.4)) * (1 - P(lt, d - 3.0, d - 2.6))));
    },
  },

  // ───────── 任务一：时间序列 ─────────
  model: {
    mood: 'calm', stage: 'Mission 1 · Time Series',
    build(K) {
      place(K.root, island({ r: 18, seed: 20, tiles: true }), 0, 0, 0);
      const srv = place(K.root, tower({ w: 2.6, d: 2.6, h: 5, color: 0x3b3f82, seed: 201 }), -13.6, Y, 0);
      const road = mesh(new RoundedBoxGeometry(26, 0.3, 2.2, 2, 0.1), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); road.position.set(1.5, Y + 0.15, 0); K.root.add(road);
      for (const sz of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(26, 0.05, 0.05), glowMat(PAL.indigo, 1.4)); e.position.set(1.5, Y + 0.32, sz * 1.1); K.root.add(e); }
      const N = 16, xs = (i) => -10 + i * 1.6, val = (i) => Math.round(clamp(58 + 16 * noise1(i * 0.6, 7) + 7 * Math.sin(i * 1.4), 30, 85));
      const H = (v) => v * 0.055;
      const main = place(K.root, bars(N));
      const line = beam(Array.from({ length: N }, (_, i) => [xs(i), Y + 0.32 + H(val(i)) + 0.06, 0]), { color: PAL.amber, r: 0.06, k: 1.5 }); K.root.add(line.g);
      const name = place(K.root, label('CPU.load{host=web01, region=us-west}', { size: 0.6, font: MONO, color: '#cff6ff', border: PAL.cyan }), 0, Y + 6.3, 0);
      const pt = place(K.root, label('', amb({ font: MONO, size: 0.55 })));
      const note = place(K.root, label('One point per 10 s (illustrative)', { size: 0.55, color: '#cfe9ff', bg: null }), 2, Y - 0.2, 2.2);
      // 远处：更多序列（行）
      const ROWS = 14, field = place(K.root, bars(ROWS * N)), cells = [];
      for (let r = 0; r < ROWS; r++) for (let i = 0; i < N; i++) { const x = xs(i) + 0.3, z = -2.6 * (r + 1); if (x * x + z * z < 16.5 * 16.5) cells.push({ r, i, x, z, v: 30 + rnd(r * 31 + i) * 55 }); }
      const pkt = place(K.root, packet(PAL.cyan, 0.8));
      const t0 = K.say('Every so often', -0.4), tName = K.say('A series is identified', 0), tMany = K.say('A thousand pools', -0.2);
      const at = (i) => (i < 9 ? -1 : t0 + (i - 9) * 0.75);
      return { srv, N, xs, val, H, main, line, name, pt, note, field, cells, pkt, t0, tName, tMany, at };
    },
    update(s, lt, d, K) {
      const camK = [[0, [-11, 6.5, 14], [-6, 3, 0]], [s.t0 + 1, [-2, 7.5, 14.5], [1.5, 3, 0]], [s.tMany - 0.2, [2, 8, 15], [3, 3, 0]], [s.tMany + 2.2, [4, 23, 27], [0, 1, -6]], [d, [6, 24, 28], [0, 1, -6]]];
      const pos = keys(lt, camK.map(([t, p]) => [t, p])), tgt = keys(lt, camK.map(([t, , q]) => [t, q]));
      K.cam.set(pos, tgt, 36);
      K.fx.dof(lt < s.tMany ? 0.52 : 0.5, lt < s.tMany ? 0.2 : 0.3, 2.0);
      s.srv.blink(lt); s.srv.load(0.8);
      s.main.clear();
      let last = -1;
      for (let i = 0; i < s.N; i++) {
        const t = s.at(i), k = t < 0 ? 1 : eBack(P(lt, t, t + 0.35)); if (k <= 0) continue; last = i;
        const fresh = t > 0 ? pulse(lt, t, t + 0.9, 0.1) : 0;
        s.main.set(i, s.xs(i), Y + 0.32, 0, 0.6, s.H(s.val(i)) * k, 0.6, fresh > 0.3 ? 0xfff2c4 : PAL.cyan);
      }
      s.main.done();
      s.line.flow(lt * 0.5).draw(last / (s.N - 1) + 0.004);
      // 新点从服务器飞来
      const ti = s.at(Math.min(s.N - 1, last + 1)); const kp = last + 1 < s.N ? P(lt, ti - 0.7, ti) : 1;
      if (kp > 0 && kp < 1) { const xi = s.xs(last + 1); s.pkt.set(lerp(-13.6, xi, eIO(kp)), Y + 4 + hop(kp) * 2 - kp * 2.5, 0).show(1); } else s.pkt.show(0);
      s.name.show(eOut(P(lt, s.tName, s.tName + 0.5)) * (1 - P(lt, s.tMany + 1, s.tMany + 1.6)));
      const tl = s.at(last); s.pt.g.position.set(s.xs(last), Y + 0.32 + s.H(s.val(last)) + 1.0, 0);
      s.pt.set(`+${(last - 8) * 10}s · ${s.val(last)}`).show(lt > s.t0 && last >= 9 ? 1 - P(lt, s.tMany, s.tMany + 0.6) : 0);
      s.note.show(eOut(P(lt, s.t0 + 0.6, s.t0 + 1.2)) * (1 - P(lt, s.tMany, s.tMany + 0.6)));
      // 千万条序列：一排排铺开
      s.field.clear();
      const cols = [PAL.cyan, PAL.indigo, PAL.pink, PAL.lime];
      s.cells.forEach((c, j) => { const t = s.tMany + c.r * 0.14 + c.i * 0.02; const k = eBack(P(lt, t, t + 0.4)); if (k <= 0) return; s.field.set(j, c.x, Y + 0.05, c.z, 0.5, c.v * 0.04 * k, 0.5, cols[c.r % 4]); });
      s.field.done();
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d);
      const a = eOut(P(lt, s.tMany + 0.3, s.tMany + 0.9)) * o;
      H.card(1330, 330, 530, { tag: 'SCALE', title: '10 million series', lines: [['1000 pools × 100 hosts × ~100 metrics', H.COL.mute]], color: H.COL.cyan, a, size: 24 });
      const b = eOut(P(lt, K.say("that's ten million series", 0.8), K.say("that's ten million series", 1.4))) * o;
      H.card(1330, 500, 530, { tag: 'NOTE', title: 'Series ≠ points per sec', lines: [['At 10 s per point: ~1M points/s', H.COL.mute]], color: H.COL.amber, a: b, size: 24 });
    },
  },

  // ───────── 首领：基数爆炸 ─────────
  card: {
    mood: 'boss', stage: 'Boss · Cardinality Explosion',
    build(K) {
      place(K.root, island({ r: 17, seed: 23, top: 0x4a2f4e }), 0, 0, 0);
      const db = place(K.root, silo({ r: 2.4, h: 5, color: PAL.indigo }), 0, Y, -10.5);
      const dbl = place(K.root, label('Time series DB', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), 0, Y + 6.6, -10.5);
      const MAX = 26 * 11, lanes = place(K.root, bars(MAX));
      const laneX = (j) => { const c = j % 26; return (c % 2 ? 1 : -1) * Math.ceil(c / 2) * 0.56; };
      const lab = ['CPU.load', 'GET', 'POST'].map((t, i) => place(K.root, label(t, { size: 0.6, font: MONO, color: '#cff6ff', border: i ? PAL.cyan : PAL.indigo }), 0, 0, 0));
      const reqs = Array.from({ length: 12 }, () => place(K.root, bit({ color: PAL.pink, scale: 0.8 })));
      const rtag = ['request_id=8f3a', 'request_id=91c2', 'request_id=a07e'].map((t) => place(K.root, label(t, { size: 0.5, font: MONO, color: '#ffd6f1', bg: 'rgba(70,14,60,0.88)', border: PAL.pink }), 0, 0, 0));
      const cnt = place(K.root, label('Series 1', { size: 0.95, font: MONO, color: '#e0e1ff', border: PAL.indigo }), -7, Y + 6.5, -3);
      const boom = place(K.root, burst({ color: PAL.red, n: 36, spread: 4, up: 4 }), 0, Y + 5, -10.5);
      const sweep = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 7), glowMat(PAL.amber, 1.6, { opacity: 0.8, additive: true, side: THREE.DoubleSide })); sweep.rotation.y = Math.PI / 2; K.root.add(sweep);
      const cap = new THREE.Group(); K.root.add(cap);
      { const cm = glowMat(PAL.amber, 2.2); const b = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 0.14), cm); b.position.y = 1.5; cap.add(b); for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.14), cm); e.position.set(sx * 2.3, 0.75, 0); cap.add(e); } }
      const capL = place(K.root, label('Cardinality cap', amb({ size: 0.6 })), 0, Y + 3.6, 5.2);
      const tM = K.say('A method label'), tR = K.say('But put the request ID', 0.3), tB = K.say('The database is soon overwhelmed'), tF = K.say('Take it out of the labels'), tC = K.say('cap the cardinality');
      return { db, dbl, lanes, laneX, lab, reqs, rtag, cnt, boom, sweep, cap, capL, MAX, tM, tR, tB, tF, tC };
    },
    update(s, lt, d, K) {
      const fixed = P(lt, s.tF + 0.2, s.tF + 1.6);
      K.fx.mood(0xff2244, 0.55 * (1 - fixed) + 0.1 * Math.sin(lt * 2) * (1 - fixed));
      const p = eIO(P(lt, 0, d));
      const wk = eIO(P(lt, s.tM - 1, s.tR + 1));
      K.cam.set([lerp(-5, 6, p), lerp(7, 13, wk) + eIO(P(lt, s.tR, s.tB)) * 2, lerp(15, 21, wk)], [0, lerp(2.4, 2.4, wk) + eIO(P(lt, s.tR, s.tB)) * 1.2, lerp(-3, -3, wk)], 40);
      K.fx.dof(0.5, 0.24, 2.0);
      // 爆炸计数：请求 ID 进入后，序列条数指数增长
      const grow = Math.pow(P(lt, s.tR + 0.4, s.tB + 0.3), 1.7), n = Math.round(grow * (s.MAX - 2));
      const sw = lerp(-9, 9, eIO(P(lt, s.tF, s.tF + 1.4)));
      const split = eIO(P(lt, s.tM, s.tM + 0.8));
      s.lanes.clear();
      const z0 = -1.5;
      // 基础序列：1 条 → GET / POST 两条
      for (let k = 0; k < 2; k++) { const x = lerp(0, k ? 1.2 : -1.2, split); s.lanes.set(k, x, Y + 0.05, z0, 0.36, 0.14, 12, PAL.cyan); }
      for (let j = 0; j < n; j++) {
        const x = s.laneX(j + 2), layer = Math.floor((j + 2) / 26), k = P(lt, s.tR + 0.4, s.tR + 0.6);
        let sc = 1; if (lt > s.tF) sc = x < sw ? 0 : 1;
        if (sc <= 0) continue;
        const hot = clamp(layer / 6);
        s.lanes.set(j + 2, x, Y + 0.25 + layer * 0.42, z0 + (rnd(j) - 0.5) * 0.6, 0.3, 0.12, 11 - layer * 0.4, new THREE.Color(PAL.pink).lerp(new THREE.Color(PAL.red), hot).getHex());
      }
      s.lanes.done();
      s.sweep.visible = lt > s.tF && lt < s.tF + 1.5; s.sweep.position.set(sw, Y + 3, z0);
      // 名牌
      s.lab[0].g.position.set(0, Y + 0.8, 5.2); s.lab[0].show(1 - split);
      s.lab[1].g.position.set(-1.6, Y + 0.8, 5.2); s.lab[2].g.position.set(1.6, Y + 0.8, 5.2);
      s.lab[1].show(split * (1 - P(lt, s.tR + 1, s.tR + 1.5) + P(lt, s.tF + 1.4, s.tF + 1.9))); s.lab[2].show(split * (1 - P(lt, s.tR + 1, s.tR + 1.5) + P(lt, s.tF + 1.4, s.tF + 1.9)));
      // 带着 request_id 的请求一个个落下
      s.reqs.forEach((b, i) => {
        const t0 = s.tR - 0.3 + i * 0.28, k = lt - t0; if (k < 0 || lt > s.tF) { b.show(0); return; }
        const x = s.laneX(i * 7 + 3), fall = P(k, 0, 0.55);
        b.at(x, Y + 0.3 + (1 - eIn(fall)) * 8 + (fall >= 1 ? hop(P(k, 0.55, 0.85)) * 0.5 : 0), 3.5 - i * 0.2).face(0).tint(PAL.pink).squash(fall >= 1 && k < 0.65 ? 0.7 : 1).show(1 - P(k, 1.4, 1.8));
      });
      s.rtag.forEach((l, i) => { const t0 = s.tR - 0.3 + i * 2 * 0.28; const k = lt - t0; const x = s.laneX(i * 14 + 3); l.g.position.set(x, Y + 2.4, 3.5 - i * 0.4); l.show(lt < s.tF ? pulse(k, 0.3, 1.8, 0.2) : 0); });
      // 计数
      const shown = lt < s.tM + 0.4 ? 1 : lt < s.tR + 0.4 ? 2 : lt < s.tF + 0.6 ? Math.round(2 + Math.pow(10, 0.3 + grow * 6.1)) : 2;
      s.cnt.set(`Series ${shown.toLocaleString('en-US')}${shown > 2 ? ' (illustrative)' : ''}`, shown > 1000 ? '#ffb3bd' : '#e0e1ff'); s.cnt.show(1);
      // 数据库被撑爆
      const over = clamp(grow * 1.1) * (1 - fixed);
      s.db.fill(0.25 + over * 0.75).color(new THREE.Color(PAL.indigo).lerp(new THREE.Color(PAL.red), clamp(over * 1.5)).getHex());
      s.db.g.rotation.z = lt > s.tB && lt < s.tF ? Math.sin(lt * 30) * 0.02 : 0;
      s.boom.play(P(lt, s.tB, s.tB + 1.2));
      K.cam.shake(0.3 * pulse(lt, s.tB, s.tB + 1.0, 0.15));
      K.fx.flash(1, 0.2, 0.3, 0.22 * pulse(lt, s.tB, s.tB + 0.5, 0.12));
      // 上限框
      const ck = eBack(P(lt, s.tC, s.tC + 0.6)); s.cap.visible = ck > 0.02; s.cap.position.set(0, Y, 4.3); s.cap.scale.set(Math.max(0.01, ck), 1, 1);
      s.capL.show(eOut(P(lt, s.tC + 0.3, s.tC + 0.8)));
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d);
      const a = eOut(P(lt, K.say('The number of series', -0.2), K.say('The number of series', 0.4))) * o;
      H.card(1330, 420, 530, { tag: 'CARDINALITY', title: 'Series = label combos seen', lines: [['method: GET / POST → just 2×', H.COL.ink], ['request_id: new series per request', H.COL.red]], color: H.COL.red, a, size: 23 });
    },
  },

  // ───────── 任务二：拉模型 ─────────
  pull: {
    mood: 'action', stage: 'Mission 2 · Pull Model',
    build(K) {
      place(K.root, island({ r: 13.5, seed: 31, tiles: true }), 0, 0, 0);
      place(K.root, island({ r: 4.2, seed: 32, top: 0x3b4f72, deco: false }), -19, -1.2, -8);
      // 服务发现：注册中心方尖碑
      const ob = new THREE.Group(); place(K.root, ob, -19, Y - 1.2, -8);
      const obM = new THREE.MeshPhysicalMaterial({ color: PAL.amber, emissive: PAL.amber, emissiveIntensity: 0.3, roughness: 0.15, clearcoat: 1, flatShading: true });
      { const m = mesh(new THREE.CylinderGeometry(0.4, 0.9, 4, 4), obM); m.position.y = 2; ob.add(m); const tp = mesh(new THREE.ConeGeometry(0.42, 0.8, 4), obM); tp.position.y = 4.4; ob.add(tp); }
      const obL = place(K.root, label('ZooKeeper / etcd', amb({ size: 0.6 })), -19, Y + 4.6, -8);
      const R = 9.5, pos = (deg) => { const a = deg * Math.PI / 180; return [R * Math.cos(a), Y, -R * Math.sin(a)]; };
      const TD = [15, 75, 130, 190, 245, 305], CD = [100, 220, 340], CC = [PAL.cyan, PAL.amber, PAL.pink];
      const tg = TD.map((deg, i) => { const [x, y, z] = pos(deg); return { deg, x, z, t: place(K.root, tower({ w: 1.7, d: 1.7, h: 3 + rnd(i) * 1.4, color: [0x3b3f82, 0x463a7e, 0x33437e][i % 3], seed: 400 + i }), x, Y, z), r: place(K.root, ring(1.5, { color: PAL.indigo, w: 0.14, k: 1.4 }), x, Y + 0.02, z), owner: CD.findIndex((c) => c >= deg) }; });
      const cols = CD.map((deg, i) => ({ deg, xz: pos(deg), r: place(K.root, radar(CC[i])) }));
      // 哈希环：三段弧，每段归终点的采集器
      const ringG = new THREE.Group(); K.root.add(ringG); ringG.position.y = Y + 0.12;
      const arcs = CD.map((deg, i) => { const prev = i ? CD[i - 1] : CD[2] - 360, span = (deg - prev) * Math.PI / 180; const holder = new THREE.Group(); holder.rotation.y = prev * Math.PI / 180; ringG.add(holder); const m = new THREE.Mesh(new THREE.TorusGeometry(R, 0.11, 8, 96, span - 0.04), glowMat(CC[i], 1.8)); m.rotation.x = -Math.PI / 2; holder.add(m); return m; });
      const cL = place(K.root, label('Collector', { size: 0.62, color: '#cff6ff', border: PAL.cyan }), 0, 0, 0);
      const mL = place(K.root, label('/metrics', { size: 0.55, font: MONO, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 0, 0, 0);
      const list = place(K.root, packet(PAL.amber, 1.2));
      const pool = Array.from({ length: 10 }, () => place(K.root, packet(PAL.cyan, 0.85)));
      const tSD = K.say('service discovery'), tList = K.say('get the target list'), tScr = K.say('scrape each service'), tRing = K.say('There are several collectors', -0.3), tHash = K.say('a consistent hash ring'), tOwn = K.say('Each target belongs');
      // 抓取事件：[时刻, 采集器(-1=中心), 目标]
      const ev = [];
      for (let t = tScr - 0.2, k = 0; t < tRing - 0.4; t += 0.42, k++) ev.push([t, -1, k % 6]);
      for (let t = tHash + 0.6, k = 0; t < 99; t += 0.3, k++) { const ti = [0, 2, 4, 1, 3, 5][k % 6]; ev.push([t, tg[ti].owner, ti]); }
      return { tg, cols, ringG, arcs, ob, obM, obL, cL, mL, list, pool, ev, tSD, tList, tScr, tRing, tHash, tOwn, R, pos };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      const split = eIO(P(lt, s.tRing, s.tRing + 1.3));
      K.cam.set([lerp(-16, 8, p), lerp(20, 24, p), lerp(24, 26, p)], [lerp(-6, 0, eIO(P(lt, s.tScr - 1, s.tRing))), 1, lerp(-3, 0, p)], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      s.obM.emissiveIntensity = 0.3 + 0.8 * pulse(lt, s.tSD - 0.2, s.tList + 1.0, 0.3);
      s.obL.show(eOut(P(lt, s.tSD - 0.3, s.tSD + 0.3)));
      // 名单飞向中心采集器
      const kl = P(lt, s.tList, s.tList + 1.0);
      if (kl > 0 && kl < 1) { s.list.set(lerp(-19, 0, eIO(kl)), Y + 3 + hop(kl) * 4, lerp(-8, 0, eIO(kl))).show(1); } else s.list.show(0);
      // 采集器：先 1 个在中心，再分成 3 个站上哈希环
      s.cols.forEach((c, i) => { const [x, , z] = c.xz; c.r.g.position.set(x * split, Y, z * split); c.r.show(i === 0 ? 1 : split > 0.01 ? eBack(split) : 0); c.r.aim(lt * 0.6 + i * 2); });
      s.cL.g.position.set(0, Y + 4.6, 0); s.cL.show(1 - split);
      s.ringG.visible = lt > s.tHash - 0.3; s.arcs.forEach((m) => { m.scale.setScalar(1); }); s.ringG.scale.setScalar(Math.max(0.01, eBack(P(lt, s.tHash - 0.3, s.tHash + 0.5))));
      const own = eOut(P(lt, s.tOwn - 0.2, s.tOwn + 0.6)), cc = [PAL.cyan, PAL.amber, PAL.pink];
      s.tg.forEach((t, i) => {
        t.t.blink(lt);
        const known = eOut(P(lt, s.tList + 0.9 + i * 0.12, s.tList + 1.3 + i * 0.12));
        t.r.show(known > 0 ? known : 0.0001); t.r.color(own > 0 ? new THREE.Color(PAL.indigo).lerp(new THREE.Color(cc[t.owner]), own).getHex() : PAL.indigo, 1.4 + known * 0.6);
      });
      // 抓取：出去一个空包，回来一个满包
      s.pool.forEach((q) => q.show(0));
      let slot = 0, lastT = null;
      for (const [t0, ci, ti] of s.ev) {
        const k = lt - t0; if (k < 0 || k > 1.0) continue; if (slot >= s.pool.length) break;
        const src = ci < 0 ? [0, 0] : [s.cols[ci].xz[0] * split, s.cols[ci].xz[2] * split], tg = s.tg[ti];
        const goK = P(k, 0, 0.45), backK = P(k, 0.5, 1.0), q = s.pool[slot++];
        if (k < 0.45) q.set(lerp(src[0], tg.x, eIO(goK)), Y + 2.6 + hop(goK) * 1.5, lerp(src[1], tg.z, eIO(goK))).color(ci < 0 ? PAL.cyan : cc[ci]).show(0.7);
        else if (k > 0.5) q.set(lerp(tg.x, src[0], eIO(backK)), Y + 2.6 + hop(backK) * 1.5, lerp(tg.z, src[1], eIO(backK))).color(PAL.lime).show(1);
        if (k < 0.7) lastT = tg;
        if (ci < 0 && k < 0.4) s.cols[0].r.look(tg.x, tg.z);
      }
      if (lastT && lt < s.tRing) { s.mL.g.position.set(lastT.x, Y + 5.2, lastT.z); s.mL.show(1); } else s.mL.show(0);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tOwn + 0.4, s.tOwn + 1.0)) * fadeOut(lt, d);
      H.card(1330, 560, 530, { tag: 'CONSISTENT HASH', title: 'One target, one collector', lines: [['First collector along the ring owns it', H.COL.mute]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 推模型 ─────────
  push: {
    mood: 'action', stage: 'Push Model · Who Went Quiet', portrait: { view: { w: 1250, cx: 590, cy: 660 } },
    build(K) {
      place(K.root, island({ r: 16, seed: 41, tiles: true }), 0, 0, 0);
      const Z = [-6, -2, 2, 6];
      const sv = Z.map((z, i) => place(K.root, tower({ w: 2, d: 2, h: 3.6 + rnd(i + 2), color: [0x3b3f82, 0x463a7e, 0x33437e, 0x3a3570][i], seed: 500 + i }), -12, Y, z));
      const ag = Z.map((z) => place(K.root, bit({ color: PAL.lime, scale: 0.7 })));
      const agL = place(K.root, label('Agent', { size: 0.55, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), -9.3, Y + 1.8, -6);
      const lb = place(K.root, gate({ w: 4.6, h: 3.8, color: PAL.indigo }), -1.5, Y, 0); lb.g.rotation.y = Math.PI / 2;
      const lbL = place(K.root, label('Load balancer', { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), -1.5, Y + 6, 0);
      const cs = [-3.5, 3.5].map((z) => place(K.root, radar(PAL.cyan), 8, Y, z));
      cs.forEach((c) => c.aim(-Math.PI / 2));
      const csL = place(K.root, label('Central collectors', { size: 0.6, color: '#cff6ff', border: PAL.cyan }), 8, Y + 5, 0);
      const paths = Z.map((z, i) => { const cz = i % 2 ? 3.5 : -3.5; return beam([[-9.3, Y + 0.8, z], [-5, Y + 1.2, z * 0.5], [-1.5, Y + 1.6, z * 0.12], [2.5, Y + 1.6, cz * 0.5], [6.8, Y + 2.2, cz]], { color: PAL.cyan, r: 0.05, k: 0.9 }); });
      paths.forEach((b) => K.root.add(b.g));
      const pk = Z.map(() => Array.from({ length: 3 }, () => place(K.root, packet(PAL.lime, 0.75))));
      const probe = place(K.root, packet(PAL.amber, 0.9));
      const probeC = curve(arcPts([8, Y + 2.6, 3.5], [-12, Y + 2.5, 2], 6, 20));
      const fail = place(K.root, burst({ color: PAL.red, n: 18, spread: 1.6, up: 1.6 }), -11, Y + 2.5, 2);
      const fL = place(K.root, label('✕ Failed scrape = signal', red({ size: 0.62 })), -12, Y + 6.6, 2);
      const q1 = place(K.root, label('Down?', red({ size: 0.62 })), -12, Y + 6.6, 2);
      const q2 = place(K.root, label('Cut off?', red({ size: 0.62 })), -5, Y + 3.4, 1);
      const qc = place(K.root, label('web03 · no data', amb({ size: 0.6 })), 8, Y + 4.2, 3.5);
      const tCol = K.say('collects locally'), tS = K.say('suddenly goes quiet', -0.4), tPull = K.say('With pull,'), tPush = K.say('With push,'), tX = K.say("You can't tell");
      return { Z, sv, ag, agL, lb, lbL, cs, csL, paths, pk, probe, probeC, fail, fL, q1, q2, qc, tCol, tS, tPull, tPush, tX };
    },
    update(s, lt, d, K) {
      const k1 = eIO(P(lt, s.tS - 0.5, s.tS + 1.5));
      K.cam.set([lerp(lerp(-1, 2, eIO(P(lt, 0, s.tS))), -1, k1), lerp(16, 14.5, k1), lerp(27, 25.5, k1)], [lerp(3, 1.5, k1), 1.5, lerp(0, 0.5, k1)], 40);
      K.fx.dof(0.5, 0.26, 2.0);
      let lbOpen = 0;
      s.sv.forEach((t, i) => { t.blink(lt); t.load(i === 2 && lt > s.tPush ? 0.25 + 0.75 * ((lt * 1.6) % 1 < 0.5 ? 1 : 0) : 0.85); });
      s.ag.forEach((b, i) => { const z = s.Z[i]; b.at(-9.3, Y + hop((lt * 1.3 + i * 0.27) % 1) * 0.25 * (i === 2 && lt > s.tS ? 0 : 1), z).face(Math.PI / 2).tint(i === 2 && lt > s.tS ? 0x667788 : PAL.lime, i === 2 && lt > s.tS ? 0.05 : 0.32).show(eBack(P(lt, 0.3 + i * 0.1, 0.8 + i * 0.1))); });
      s.agL.show(eOut(P(lt, K.say('An agent sits beside'), K.say('An agent sits beside', 0.5))) * (1 - P(lt, s.tS, s.tS + 0.5)));
      s.paths.forEach((b, i) => { b.flow(lt * 0.8).draw(eOut(P(lt, 0.6, 2.0))); b.color(i === 2 && lt > s.tS ? (lt > s.tPush && (lt * 2.2) % 1 < 0.5 ? PAL.red : 0x556070) : PAL.cyan, i === 2 && lt > s.tS ? 0.8 : 0.9); });
      s.pk.forEach((arr, i) => arr.forEach((q, j) => {
        // 每台每 1.2 秒推一次
        const per = 1.2, ph = lt - 1.0 - i * 0.31 - j * per; const n = Math.floor(ph / (per * 3)); const k = (ph - n * per * 3) / 1.6;
        const tStart = 1.0 + i * 0.31 + j * per + n * per * 3;
        if (ph < 0 || k > 1 || (i === 2 && tStart > s.tS)) { q.show(0); return; }
        q.at(s.paths[i].at(eIO(k))).show(1); if (k > 0.45 && k < 0.65) lbOpen = 1;
      }));
      s.lb.open(lbOpen * 0.7).lamp(PAL.lime);
      s.cs.forEach((c, i) => c.aim(-Math.PI / 2 + Math.sin(lt + i) * 0.2));
      // 拉模型对照：探测包飞去，失败
      const kp = P(lt, s.tPull - 0.2, s.tPull + 1.0);
      if (kp > 0 && kp < 1) s.probe.at(s.probeC.getPointAt(eIO(kp))).show(1); else s.probe.show(0);
      s.fail.play(P(lt, s.tPull + 1.0, s.tPull + 1.9));
      s.fL.show(pulse(lt, s.tPull + 1.0, s.tPush, 0.25));
      s.q1.show(lt > s.tPush ? eOut(P(lt, s.tPush, s.tPush + 0.4)) * fadeOut(lt, d) : 0);
      s.q2.show(lt > s.tPush ? eOut(P(lt, s.tPush + 0.8, s.tPush + 1.2)) * fadeOut(lt, d) : 0);
      s.qc.show(eOut(P(lt, s.tS + 0.8, s.tS + 1.3)) * fadeOut(lt, d));
      s.csL.show(1 - P(lt, s.tS + 0.4, s.tS + 0.9)); s.lbL.show(eOut(P(lt, K.say('behind a load balancer', -0.3), K.say('behind a load balancer', 0.2))) * (1 - P(lt, s.tS + 0.4, s.tS + 0.9)));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tPull + 0.2, s.tPull + 0.8)) * fadeOut(lt, d);
      if (a <= 0) return;
      H.card(1330, 600, 530, { tag: 'PULL', title: 'Failed scrape = signal', lines: [['Still check: network or service', H.COL.mute]], color: H.COL.cyan, a, size: 23 });
      const b = eOut(P(lt, s.tPush + 0.2, s.tPush + 0.8)) * fadeOut(lt, d);
      H.card(1330, 760, 530, { tag: 'PUSH', title: 'Silence: down or cut off?', lines: [['No report, no way to tell', H.COL.mute]], color: H.COL.red, a: b, size: 23 });
    },
  },

  // ───────── Kafka 缓冲 ─────────
  queue: {
    mood: 'action', stage: 'Transmit · Kafka Buffer', portrait: { view: { w: 1120, cx: 540, cy: 660 } },
    build(K) {
      place(K.root, island({ r: 16, seed: 51, tiles: true }), 0, 0, 0);
      const col = place(K.root, radar(PAL.cyan), -12.5, Y, 0); col.aim(Math.PI / 2);
      const db = place(K.root, silo({ r: 2, h: 4.4, color: PAL.indigo }), 11, Y, 0);
      const dbL = place(K.root, label('TSDB', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), 11, Y + 6, 0);
      const tb = place(K.root, tube(10, 1.05, PAL.amber, 1.6), -0.5, Y + 1.9, 0);
      const tbL = place(K.root, label('Kafka', amb({ size: 0.7 })), -0.5, Y + 4.4, 0);
      const direct = curve(arcPts([-11.6, Y + 2.4, 0], [9.2, Y + 3, 0], 3.5, 24));
      const dB = beam(arcPts([-11.6, Y + 2.4, 0], [9.2, Y + 3, 0], 3.5, 24), { color: PAL.cyan, r: 0.05, k: 1.0 }); K.root.add(dB.g);
      const iB = beam(arcPts([-11.6, Y + 2.4, 0], [-5.4, Y + 1.9, 0], 1.5, 12), { color: PAL.cyan, r: 0.05, k: 1.0 }); K.root.add(iB.g);
      const oB = beam(arcPts([4.6, Y + 1.9, 0], [9.2, Y + 3, 0], 1.6, 12), { color: PAL.lime, r: 0.05, k: 1.0 }); K.root.add(oB.g);
      const inC = curve(arcPts([-11.6, Y + 2.4, 0], [-5.4, Y + 1.9, 0], 1.5, 12));
      const outC = curve(arcPts([4.6, Y + 1.9, 0], [9.2, Y + 3, 0], 1.6, 12));
      const tD1 = K.say('a database outage'), tK = K.say('So put Kafka', -0.1), tD2 = K.say('When the database goes down'), tUp = K.say('writing resumes after recovery', 0.2), tCost = K.say('The cost');
      // 事件表：到达、离开（确定性）
      const A = [], gap = 0.5;
      for (let t = 0.6; t < 60; t += gap) A.push(t);
      const ev = []; let lastDep = -9;
      for (const a of A) {
        if (a < tK + 0.6) { ev.push({ a, mode: 'direct', lost: a + 1.1 > tD1 }); continue; }
        const enter = a + 0.7; let dep = Math.max(enter + 0.3, lastDep + 0.5);
        if (dep > tD2 && dep < tUp) dep = Math.max(tUp, lastDep + 0.18);
        else if (dep >= tUp && dep - enter > 0.9) dep = Math.max(enter + 0.3, lastDep + 0.18);
        lastDep = dep; ev.push({ a, mode: 'kafka', enter, dep });
      }
      const pool = Array.from({ length: 30 }, () => place(K.root, packet(PAL.cyan, 0.8)));
      const lost = Array.from({ length: 6 }, (_, i) => place(K.root, burst({ color: PAL.red, n: 10, size: 0.12, spread: 1.4, up: 1.6, seed: 10 + i })));
      const lostL = place(K.root, label('✕ Data lost', red()), 9, Y + 7.2, 0);
      const pileL = place(K.root, label('', amb({ font: MONO })), -0.5, Y + 6.2, 0);
      const cons = place(K.root, bit({ color: PAL.lime, scale: 0.8 }));
      return { dB, iB, oB, col, db, dbL, tb, tbL, direct, inC, outC, ev, pool, lost, lostL, pileL, cons, tD1, tK, tD2, tUp, tCost };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-4, 3, p), lerp(9.5, 8.5, p), lerp(21, 19, p)], [lerp(-1, 0.5, p), 2.6, 0], 42);
      K.fx.dof(0.5, 0.26, 2.0);
      const down = (lt > s.tD1 && lt < s.tK + 0.3) || (lt > s.tD2 && lt < s.tUp);
      s.db.color(down ? PAL.red : PAL.indigo); s.db.fill(down ? 0.08 : 0.45 + 0.1 * Math.sin(lt));
      s.db.g.rotation.z = down ? -0.08 + Math.sin(lt * 25) * 0.015 : 0;
      s.dbL.set(down ? 'TSDB · DOWN' : 'TSDB', down ? '#ffd1d6' : '#e0e1ff').show(1);
      const tk = eBack(P(lt, s.tK, s.tK + 0.9)); s.tb.g.visible = tk > 0.02; s.tb.g.scale.set(Math.max(0.01, tk), Math.max(0.01, tk), Math.max(0.01, tk));
      s.tbL.show(eOut(P(lt, s.tK + 0.5, s.tK + 1.0)));
      s.col.aim(Math.PI / 2 + Math.sin(lt * 1.5) * 0.15);
      s.dB.flow(lt).draw(1).alpha(1 - P(lt, s.tK, s.tK + 0.6)); s.iB.flow(lt).draw(eOut(P(lt, s.tK + 0.3, s.tK + 0.9))); s.oB.flow(lt).draw(eOut(P(lt, s.tK + 0.5, s.tK + 1.1)));
      s.pool.forEach((q) => q.show(0)); s.lost.forEach((b) => b.play(0));
      let slot = 0, lslot = 0, backlog = 0, carrying = null;
      for (const e of s.ev) {
        if (lt < e.a) continue;
        if (e.mode === 'direct') {
          const k = (lt - e.a) / 1.1;
          if (k < 1 && slot < s.pool.length) s.pool[slot++].at(s.direct.getPointAt(eIO(k))).color(PAL.cyan).show(1);
          else if (e.lost && k >= 1 && k < 1.8 && lslot < s.lost.length) s.lost[lslot++].at(9.2, Y + 3, 0).play((k - 1) / 0.8);
          continue;
        }
        if (lt < e.enter) { const k = (lt - e.a) / 0.7; if (slot < s.pool.length) s.pool[slot++].at(s.inC.getPointAt(eIO(k))).color(PAL.cyan).show(1); continue; }
        if (lt < e.dep) { backlog++; continue; }
        const k = (lt - e.dep) / 0.55; if (k < 1 && slot < s.pool.length) { const q = s.pool[slot++]; q.at(s.outC.getPointAt(eIO(k))).color(PAL.lime).show(1); carrying = q.g.position; }
      }
      // 管道里排队的数据（从出口往回排）
      let qi = 0;
      for (const e of s.ev) { if (e.mode !== 'kafka' || lt < e.enter || lt >= e.dep || slot >= s.pool.length) continue; const x = 4.1 - qi * 0.52; const k = P(lt, e.enter, e.enter + 0.25); s.pool[slot++].set(lerp(-5.2, x, eOut(k)), Y + 1.6 + (qi % 2) * 0.0, (qi % 2 ? 0.25 : -0.25)).color(PAL.amber).show(0.95); qi++; }
      s.lostL.show(lt > s.tD1 + 1.0 && lt < s.tK ? eOut(P(lt, s.tD1 + 1.0, s.tD1 + 1.4)) : 0);
      s.pileL.set(`${backlog} queued`).show(lt > s.tD2 + 0.5 && backlog > 2 ? 1 : 0);
      // 消费者
      s.cons.at(carrying ? carrying.x : 6.2, (carrying ? carrying.y - 0.9 : Y), carrying ? carrying.z : 1.6).face(Math.PI / 2).tint(down ? PAL.red : PAL.lime, 0.35).show(lt > s.tK + 0.8 ? 1 : 0);
      K.cam.shake(0.2 * pulse(lt, s.tD1, s.tD1 + 0.8, 0.15));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tCost - 0.2, s.tCost + 0.4)) * fadeOut(lt, d);
      H.card(1330, 330, 530, { tag: 'TRADE-OFF', title: 'One more system to run', lines: [['Gain: decoupling, rides out outages', H.COL.lime]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 存储：时序数据库 ─────────
  tsdb: {
    mood: 'calm', stage: 'Store · Time Series DB', portrait: { view: { w: 1250, cx: 720, cy: 660 } },
    build(K) {
      place(K.root, island({ r: 17, seed: 61, tiles: true }), 0, 0, 0);
      const db = place(K.root, silo({ r: 2.5, h: 5.4, color: PAL.indigo }), -7, Y, -6);
      const rain = Array.from({ length: 26 }, (_, i) => place(K.root, packet([PAL.cyan, PAL.lime, PAL.indigo][i % 3], 0.6)));
      const qs = Array.from({ length: 14 }, () => place(K.root, packet(PAL.amber, 0.7)));
      const beacon = place(K.root, lampRed(), -3.2, Y, -6.5);
      // 时间之路：左旧右新，最右一段是近 26 小时
      const road = mesh(new RoundedBoxGeometry(24, 0.3, 2.4, 2, 0.1), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); road.position.set(0, Y + 0.15, 4); K.root.add(road);
      const hot = new THREE.Mesh(new THREE.BoxGeometry(5, 0.08, 2.3), glowMat(PAL.amber, 1.2, { opacity: 0.7, additive: true })); hot.position.set(9.5, Y + 0.33, 4); K.root.add(hot);
      const hotL = place(K.root, label('Last 26 h · hot', amb({ size: 0.6 })), 9.5, Y - 0.3, 6.6);
      const coldL = place(K.root, label('Older · cold', { size: 0.55, color: '#c9c8ff', bg: null }), -4, Y - 0.3, 6.6);
      const qv = Array.from({ length: 20 }, (_, i) => ({ x: i % 7 === 3 || i % 7 === 6 && i > 10 ? -10 + rnd(i * 3) * 16 : 7.5 + rnd(i * 5) * 4, t: i * 0.32 }));
      const drops = qv.map(() => place(K.root, packet(PAL.lime, 0.55)));
      // 压缩：6 块时间戳砖
      const bricks = Array.from({ length: 6 }, (_, i) => { const m = new THREE.MeshPhysicalMaterial({ color: PAL.amber, emissive: PAL.amber, emissiveIntensity: 0.25, roughness: 0.3, clearcoat: 1 }); const b = mesh(new RoundedBoxGeometry(1.1, 1, 1.1, 2, 0.08), m); b.geometry.translate(0, 0.5, 0); const g = new THREE.Group(); g.add(b); place(K.root, g, -9 + i * 1.6, Y, 10); return { g, b, m }; });
      const tW = K.say('Writes pour in nonstop', -0.3), tInc = K.say('then an incident', -0.2), tHot = K.say('about eighty-five percent', -0.3), tCmp = K.say('Time series databases also compress', -0.5), tD = K.say('Store only the delta'), tDD = K.say('the delta of deltas');
      return { db, rain, qs, beacon, hot, hotL, coldL, qv, drops, bricks, tW, tInc, tHot, tCmp, tD, tDD };
    },
    update(s, lt, d, K) {
      const camK = [[0, [-15, 12, 16], [-6, 7, -6]], [s.tHot - 1.4, [-12, 11, 18], [-5, 5, -3]], [s.tHot + 0.6, [3, 13, 23], [1, 1.5, 2]], [s.tCmp, [4, 13, 23.5], [1.5, 1.5, 2]], [s.tCmp + 1.6, [-6.5, 7.5, 20], [-3, 1.5, 9]], [d, [-5.5, 7.5, 20], [-2.5, 1.5, 9]]];
      K.cam.set(keys(lt, camK.map(([t, p]) => [t, p])), keys(lt, camK.map(([t, , q]) => [t, q])), 40);
      K.fx.dof(0.5, 0.26, 2.0);
      // 持续写入：数据包像雨一样落进时序库
      const rate = 1 + P(lt, s.tW, s.tW + 1) * 0.6;
      s.rain.forEach((q, i) => { const u = (lt * 0.7 * rate + rnd(i)) % 1; const a = rnd(i * 7) * 6.28, r = 0.3 + rnd(i * 3) * 1.4; q.set(-7 + Math.cos(a) * r, Y + 5.8 + (1 - u) * 9, -6 + Math.sin(a) * r).show(u < 0.95 ? 1 : 0); });
      s.db.fill(0.5 + 0.08 * Math.sin(lt * 2));
      // 读：平时零星，出事时集中查
      s.qs.forEach((q, i) => {
        const t0 = i < 2 ? 1.2 + i * 2.6 : s.tInc + 0.2 + (i - 2) * 0.16, k = P(lt, t0, t0 + 1.1);
        if (k <= 0 || k >= 1) { q.show(0); return; }
        const a = (i * 0.9) % 6.28; q.set(-7 + Math.cos(a) * 3.5 * eOut(k) + 2 * eOut(k), Y + 3 + hop(k) * 2.5, -6 + Math.sin(a) * 2.5 * eOut(k) + 4 * eOut(k)).show(1 - P(k, 0.8, 1));
      });
      s.beacon.on(pulse(lt, s.tInc, s.tInc + 2.6, 0.2) * ((lt * 3) % 1 < 0.6 ? 1 : 0.3));
      // 查询落点：大多落在近 26 小时
      const hk = eOut(P(lt, s.tHot - 0.5, s.tHot + 0.3));
      s.hot.material.opacity = 0.12 + 0.3 * hk; const hl = 1 - P(lt, s.tCmp, s.tCmp + 0.5); s.hotL.show(hk * hl); s.coldL.show(hk * 0.9 * hl);
      s.drops.forEach((q, i) => { const v = s.qv[i], t0 = s.tHot + v.t, k = P(lt, t0, t0 + 0.7); if (k <= 0 || lt > s.tCmp + 1) { q.show(0); return; } q.set(v.x, Y + 0.5 + (1 - eIn(k)) * 6, 4 + (rnd(i) - 0.5) * 1.4).show(k < 1 ? 1 : 1 - P(lt, t0 + 0.7, t0 + 1.4)); });
      // 压缩：原值 → 差值 → 二阶差
      const k1 = eIO(P(lt, s.tD, s.tD + 0.8)), k2 = eIO(P(lt, s.tDD, s.tDD + 0.8)), show = eBack(P(lt, s.tCmp, s.tCmp + 0.6));
      s.bricks.forEach((b, i) => { const h = i === 0 ? 2.6 : i === 1 ? lerp(2.6, 0.8, k1) : lerp(lerp(2.6, 0.8, k1), 0.12, k2); b.g.visible = show > 0.02; b.g.scale.set(Math.max(0.01, show), Math.max(0.01, h * show), Math.max(0.01, show)); b.m.emissiveIntensity = i >= 2 && k2 > 0.5 ? 0.6 : 0.25; b.m.color.set(i >= 2 && k2 > 0.5 ? PAL.lime : PAL.amber); b.m.emissive.set(i >= 2 && k2 > 0.5 ? PAL.lime : PAL.amber); });
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d);
      const a = eOut(P(lt, s.tHot, s.tHot + 0.6)) * (1 - P(lt, s.tCmp + 0.2, s.tCmp + 0.6));
      if (a > 0) { H.card(1330, 330, 530, { tag: 'QUERIES', title: '~85% hit the last 26 h', lines: [], color: H.COL.amber, a, size: 23 }); H.statBar(1354, 460, 480, 'Last 26 h', 0.85 * eOut(P(lt, s.tHot + 0.3, s.tHot + 1.5)), { color: H.COL.amber, a }); }
      const b = eOut(P(lt, s.tCmp + 0.3, s.tCmp + 0.9)) * o;
      if (b <= 0) return;
      const k1 = eOut(P(lt, s.tD, s.tD + 0.6)), k2 = eOut(P(lt, s.tDD, s.tDD + 0.6));
      H.panel(1300, 300, 570, 300, { accent: H.COL.amber, a: b });
      H.txt('DELTA-OF-DELTA', 1326, 340, { size: 19, weight: 800, f: H.DISP, color: H.COL.amber, ls: 3, a: b });
      H.txt('Time', 1326, 394, { size: 22, color: H.COL.mute, a: b }); H.txt('1613707265 …275 …285 …295', 1440, 394, { size: 22, f: H.MONO, a: b });
      H.txt('Delta', 1326, 460, { size: 22, color: H.COL.mute, a: b * k1 }); H.txt('  —    10    10    10', 1440, 460, { size: 26, f: H.MONO, a: b * k1 });
      H.txt('Δ of Δ', 1326, 526, { size: 22, color: H.COL.mute, a: b * k2 }); H.txt('  —    —     0     0', 1440, 526, { size: 26, f: H.MONO, color: H.COL.lime, a: b * k2 });
      H.txt('Steady interval (illustrative: 10 s)', 1326, 578, { size: 20, color: H.COL.mute, a: b });
    },
  },

  // ───────── 降采样 ─────────
  down: {
    mood: 'calm', stage: 'Store · Downsampling',
    build(K) {
      place(K.root, island({ r: 17, seed: 71, tiles: true }), 0, 0, 0);
      // 三级台阶：越旧越粗
      const T = [[-8, 3.2, -8, '0–7 days · raw', 0.45, PAL.cyan], [0, 1.9, -6, '7–30 days · 1 min', 1.3, PAL.indigo], [8, 0.6, -4, '30 days–1 yr · 1 h', 3.2, PAL.pink]];
      const tiers = T.map(([x, h, z, name, gap, c], i) => {
        const b = mesh(new RoundedBoxGeometry(8, h, 3.2, 2, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); b.position.set(x, Y + h / 2, z); K.root.add(b);
        const e = new THREE.Mesh(new THREE.BoxGeometry(8, 0.06, 0.06), glowMat(c, 1.6)); e.position.set(x, Y + h + 0.02, z + 1.6); K.root.add(e);
        return { x, h, z, gap, c, l: place(K.root, label(name, { size: 0.58, color: '#ffffff', border: c }), x, Y + h + 3.6, z) };
      });
      const tb = place(K.root, bars(80));
      // 例子：六个 10 秒点
      const V6 = [10, 16, 20, 30, 20, 30], HS = 0.13, X6 = (i) => -2.2 + i * 1.25 + (i >= 3 ? 0.7 : 0), Z6 = 6;
      const plat = mesh(new RoundedBoxGeometry(9.6, 0.4, 3, 2, 0.12), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.8 })); plat.position.set(1.4, Y + 0.2, Z6); K.root.add(plat);
      const six = V6.map((v, i) => { const m = glowMat(PAL.cyan, 1.2, { opacity: 1 }); const b = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1, 0.75), m); b.geometry.translate(0, 0.5, 0); const g = new THREE.Group(); g.add(b); place(K.root, g, X6(i), Y + 0.4, Z6); return { g, m, v, l: place(K.root, label(String(v), { size: 0.5, font: MONO, color: '#cff6ff', bg: 'rgba(14,16,44,0.8)' }), X6(i), Y + 0.4 + v * HS + 0.6, Z6) }; });
      const AV = [46 / 3, 80 / 3];
      const avg = AV.map((v, i) => { const m = glowMat(PAL.amber, 0.95); const b = mesh(new RoundedBoxGeometry(2.6, 1, 1.0, 2, 0.1), m); b.geometry.translate(0, 0.5, 0); const g = new THREE.Group(); g.add(b); place(K.root, g, i ? X6(4) : X6(1), Y + 0.4, Z6); return { g, v, l: place(K.root, label(v.toFixed(2), { size: 0.7, font: MONO, color: '#ffe7b0', border: PAL.amber }), i ? X6(4) : X6(1), Y + 0.4 + v * HS + 1.0, Z6) }; });
      const maxes = [20, 30].map((v, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.07, 1.1), glowMat(PAL.lime, 1.25)); const g = new THREE.Group(); g.add(m); place(K.root, g, i ? X6(4) : X6(1), Y + 0.4 + v * HS, Z6); return { g, l: place(K.root, label(`max ${v}`, grn({ size: 0.5, font: MONO })), (i ? X6(4) : X6(1)) + 2.6, Y + 0.4 + v * HS + 0.2, Z6) }; });
      const tg = ['Keep raw data for seven days', 'one-minute resolution', 'one-hour resolution'].map((p) => K.say(p, -0.3));
      const tSix = K.say('Take six ten-second points', -0.6), tAvg = K.say('average every thirty seconds'), tRes = K.say('you get fifteen point three three'), tSpike = K.say('averaging flattens spikes', -0.2), tLost = K.say('dropped raw points'), tMax = K.say('Store the max separately', -0.3);
      return { tiers, tb, six, avg, maxes, HS, X6, tg, tSix, tAvg, tRes, tSpike, tLost, tMax };
    },
    update(s, lt, d, K) {
      const m = eIO(P(lt, s.tSix - 0.6, s.tSix + 1.2));
      K.cam.set([lerp(-6, 3.4, m) + Math.sin(lt * 0.2) * 1, lerp(13, 9.5, m), lerp(16, 21, m)], [lerp(0, 3.6, m), lerp(3, 2.4, m), lerp(-6, 4.5, m)], lerp(42, 38, m));
      K.fx.dof(0.5, 0.26, 2.0);
      // 台阶上的柱子随时间向右“变老”
      s.tb.clear(); let n = 0;
      s.tiers.forEach((t, i) => {
        const on = eOut(P(lt, s.tg[i], s.tg[i] + 0.6)); t.l.show(on * (1 - P(lt, s.tSix, s.tSix + 0.6))); if (on <= 0) return;
        const w = [0.22, 0.6, 1.3][i];
        for (let k = 0; ; k++) { const x0 = -3.8 + ((k * t.gap + lt * 0.5) % (8 - 0.4)); if (k * t.gap > 7.6 || n >= 80) break; const v = 0.5 + 1.3 * (0.5 + 0.5 * noise1(k * 0.7 + i * 9 - Math.floor((k * t.gap + lt * 0.5) / 7.6) * 3, i)); s.tb.set(n++, t.x + x0, Y + t.h, t.z, w, v * on, 0.6, t.c); }
      });
      s.tb.done();
      // 例子
      const mg = eIO(P(lt, s.tAvg, s.tAvg + 1.0)), ghost = 1 - P(lt, s.tLost, s.tLost + 0.8);
      s.six.forEach((b, i) => {
        const show = eBack(P(lt, s.tSix + i * 0.12, s.tSix + 0.4 + i * 0.12));
        const cx = i < 3 ? s.X6(1) : s.X6(4);
        b.g.position.x = lerp(s.X6(i), cx, mg * 0.35); b.g.visible = show > 0.02 && ghost > 0.01; b.g.scale.set(Math.max(0.01, show), Math.max(0.01, b.v * s.HS * show), Math.max(0.01, show));
        b.m.opacity = lerp(1, 0.22, mg) * ghost; b.m.transparent = true;
        setGlow(b.m, b.v === 30 && lt > s.tSpike && lt < s.tLost + 0.8 ? PAL.red : PAL.cyan, 1.2);
        b.l.g.position.set(b.g.position.x, Y + 0.4 + b.v * s.HS + 0.6, 6); b.l.show(show * (1 - mg));
      });
      s.avg.forEach((a, i) => { const k = eBack(P(lt, s.tAvg + 0.6 + i * 0.2, s.tAvg + 1.3 + i * 0.2)); a.g.visible = k > 0.02; a.g.scale.set(Math.max(0.01, k), Math.max(0.01, a.v * s.HS * k), Math.max(0.01, k)); a.l.show(eOut(P(lt, s.tRes + i * 0.9, s.tRes + 0.4 + i * 0.9))); });
      s.maxes.forEach((mx, i) => { const k = eBack(P(lt, s.tMax + i * 0.2, s.tMax + 0.5 + i * 0.2)); mx.g.visible = k > 0.02; mx.g.scale.set(Math.max(0.01, k), 1, Math.max(0.01, k)); mx.l.show(eOut(P(lt, s.tMax + 0.3, s.tMax + 0.8))); });
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tRes + 1.4, s.tRes + 2.0)) * fadeOut(lt, d);
      H.card(1330, 330, 530, { tag: 'ERRATUM', title: 'Should be 15.33 & 26.67', lines: [['Book table says 19 and 25: a math slip', H.COL.mute], ['(10+16+20)÷3 · (30+20+30)÷3', H.COL.mute]], color: H.COL.amber, a, size: 22 });
    },
  },

  // ───────── 首领：抖动误报 ─────────
  alert: {
    mood: 'boss', stage: 'Mission 3 · Page Only for Real',
    build(K) {
      place(K.root, island({ r: 17, seed: 81, top: 0x4a2f4e }), 0, 0, 0);
      const road = mesh(new RoundedBoxGeometry(20, 0.3, 2.4, 2, 0.1), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); road.position.set(-4, Y + 0.15, 0); K.root.add(road);
      const NB = 68, sig = place(K.root, bars(NB));
      const bell = place(K.root, bellTower(), 10, Y, -0.5);
      const segs = Array.from({ length: 5 }, (_, i) => { const m = glowMat(0x445066, 1.0); const holder = new THREE.Group(); holder.rotation.y = Math.PI / 2 - i * (Math.PI * 2 / 5); holder.position.set(10, Y + 0.1, -0.5); K.root.add(holder); const t = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.14, 8, 24, Math.PI * 2 / 5 - 0.12), m); t.rotation.x = -Math.PI / 2; holder.add(t); return m; });
      const st = place(K.root, label('INACTIVE', { size: 0.75, font: MONO, color: '#cff6ff', border: PAL.cyan }), 10, Y + 7.2, -0.5);
      const ding = place(K.root, label('Rings on every blip!', red()), 5, Y + 5.6, 0);
      const ok = place(K.root, label('✓ Just a blip · no alert', grn()), 0, Y + 3.6, 1);
      const scale = place(K.root, label('Illustrative: time compressed', { size: 0.5, color: '#c9c8ff', bg: null }), -4, Y - 0.3, 2.4);
      const ev = place(K.root, bit({ color: PAL.red, scale: 1.1 }));
      const evL = place(K.root, label('Alert event', red({ size: 0.6 })), 0, 0, 0);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }), 10, Y + 4, -0.5);
      const tRule = K.say('The rule says', -0.2), tD1 = K.say('When an instance drops'), tR1 = K.say('It recovers after one minute', 0.2), tD2 = K.say('Only when it stays down', -0.6), tF = K.say('does it actually fire', 0.1), tW = K.say('The duration is your weapon');
      // 模拟时钟（分钟）：平时 0.6 分/秒；两次掉线按 1 分钟、5 分钟压缩
      const r0 = 0.6, S1 = tD1 * r0, S1e = S1 + 1, S2 = S1e + (tD2 - tR1) * r0, S2e = S2 + 5;
      const sim = (t) => (t < tD1 ? t * r0 : t < tR1 ? lerp(S1, S1e, P(t, tD1, tR1)) : t < tD2 ? S1e + (t - tR1) * r0 : t < tF ? lerp(S2, S2e, P(t, tD2, tF)) : S2e + (t - tF) * r0);
      const naive = [2.6, 3.5, 4.3, 5.2].filter((t) => t < tRule - 0.4).map((t) => [t * r0, t * r0 + 0.2]);
      const up = (sm) => { if (sm >= S1 && sm < S1e) return 0; if (sm >= S2) return 0; for (const [a, b] of naive) if (sm >= a && sm < b) return 0; return 1; };
      return { sig, NB, bell, segs, st, ding, ok, scale, ev, evL, boom, tRule, tD1, tR1, tD2, tF, tW, sim, up, naive, r0, S1, S2 };
    },
    update(s, lt, d, K) {
      const win = P(lt, s.tW, s.tW + 1.5);
      K.fx.mood(0xff2244, 0.5 * (1 - win) + 0.08 * Math.sin(lt * 2) * (1 - win));
      const zk = eIO(P(lt, s.tD2 - 0.5, s.tF + 0.5));
      K.cam.set([lerp(-1, 3, eIO(P(lt, 0, s.tD2))) + zk * 3, lerp(11, 10, zk), lerp(25, 22, zk)], [lerp(3, 7.5, zk), 2.8, 0], 40);
      K.fx.dof(0.5, 0.26, 2.0);
      const WIN = 12, now = s.sim(lt) + WIN, dx = 20 / s.NB;
      s.sig.clear();
      for (let i = 0; i < s.NB; i++) { const sm = now - (s.NB - 1 - i) * (WIN / s.NB); const u = sm < WIN ? 1 : s.up(sm - WIN); s.sig.set(i, -14 + i * dx + dx / 2, Y + 0.3, 0, dx * 0.7, u ? 1.8 : 0.25, 0.8, u ? PAL.cyan : PAL.red); }
      s.sig.done();
      // 规则状态
      const naiveRing = lt < s.tRule ? Math.max(0, ...s.naive.map(([a]) => pulse(lt, a / s.r0, a / s.r0 + 0.6, 0.08))) : 0;
      let state = 'INACTIVE', fill = 0, col = PAL.cyan;
      if (lt >= s.tRule) {
        if (lt >= s.tD1 && lt < s.tR1) { state = 'PENDING'; fill = (now - WIN - s.S1); col = PAL.amber; }
        else if (lt >= s.tD2 && lt < s.tF) { state = 'PENDING'; fill = (now - WIN - s.S2); col = PAL.amber; }
        else if (lt >= s.tF) { state = 'FIRING'; fill = 5; col = PAL.red; }
      }
      const mm = Math.floor(fill), ss = Math.floor((fill - mm) * 60);
      s.st.set(state === 'PENDING' ? `PENDING ${mm}:${String(ss).padStart(2, '0')}` : state, state === 'FIRING' ? '#ffd1d6' : state === 'PENDING' ? '#ffe7b0' : '#cff6ff').show(lt > s.tRule - 0.3 ? 1 : naiveRing > 0 ? 1 : 0);
      if (lt < s.tRule && naiveRing > 0) s.st.set('DING!', '#ffd1d6');
      s.segs.forEach((m, i) => setGlow(m, fill > i + 0.02 ? col : 0x445066, fill > i ? 2.0 : 0.8));
      const firing = lt >= s.tF ? 1 : 0;
      s.bell.swing(naiveRing * Math.sin(lt * 18) * 0.35 + firing * Math.sin(lt * 14) * 0.3 * (1 - P(lt, s.tF + 3, s.tF + 4)));
      s.bell.lamp(naiveRing > 0 || firing ? PAL.red : state === 'PENDING' ? PAL.amber : PAL.cyan, 2.2).heat(PAL.red, (naiveRing + firing) * 0.5);
      s.ding.show(lt < s.tRule + 0.3 ? pulse(lt, 2.5, s.tRule + 0.3, 0.25) : 0);
      s.ok.show(pulse(lt, s.tR1, s.tD2, 0.25));
      s.scale.show(eOut(P(lt, s.tD1, s.tD1 + 0.5)));
      K.fx.flash(1, 0.2, 0.3, 0.12 * naiveRing + 0.2 * pulse(lt, s.tF, s.tF + 0.5, 0.1));
      K.cam.shake(0.12 * naiveRing + 0.25 * pulse(lt, s.tF, s.tF + 0.8, 0.12));
      s.boom.play(P(lt, s.tF, s.tF + 1.3));
      const ek = lt - s.tF;
      if (ek > 0.3) { const k = P(ek, 0.3, 2.3); s.ev.at(lerp(10, 15, eIO(k)), Y + hop(((ek * 2.4) % 1)) * 0.3, lerp(1.5, 5, eIO(k))).face(Math.PI / 4).tint(PAL.red, 0.5).show(eBack(P(ek, 0.3, 0.7))); s.evL.g.position.set(s.ev.g.position.x, Y + 2.2, s.ev.g.position.z); s.evL.show(eOut(P(ek, 0.5, 1))); }
      else { s.ev.show(0); s.evL.show(0); }
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tRule + 0.3, s.tRule + 0.8)) * fadeOut(lt, d);
      H.card(1330, 320, 530, { tag: 'ALERT RULE', title: 'instance_down', lines: [['expr: up == 0', H.COL.ink], ['for: 5m', H.COL.amber]], color: H.COL.amber, a, size: 26 });
    },
  },

  // ───────── 告警管理器 ─────────
  mgr: {
    mood: 'action', stage: 'Alert Manager · Delivery', portrait: { view: { w: 1060, cx: 520, cy: 660 } },
    build(K) {
      place(K.root, island({ r: 15, seed: 91, tiles: true }), -2, 0, 0);
      const fn = place(K.root, funnel(PAL.amber), -8, Y, 0);
      const fnL = place(K.root, label('Alert manager', amb({ size: 0.62 })), -8, Y + 5.6, 0);
      const tb = place(K.root, tube(5, 0.8, PAL.amber, 1.2), -1, Y + 1.6, 0);
      const tbL = place(K.root, label('Kafka', amb({ size: 0.55 })), -1, Y + 3.2, 0);
      const CP = [[7, -7.5], [11.5, -4.5], [15, -0.5], [16, 4.5]], CZ = CP.map((q) => q[1]), CN = ['Email', 'Phone', 'PagerDuty', 'Webhook'];
      const ch = CZ.map((z, i) => { const X = CP[i][0]; place(K.root, island({ r: 2.4, seed: 92 + i, deco: false, top: 0x3b4f72 }), X, -0.4, z); const g = chanIcon(i); place(K.root, g, X, Y - 0.4, z); g.rotation.y = -0.5; return { z, g, X, l: place(K.root, label(CN[i], { size: 0.55, color: '#ffffff', border: PAL.cyan }), X, Y - 1.2, z + 2.2), r: place(K.root, ring(1.25, { color: PAL.lime, w: 0.1 }), X, Y - 0.38, z) }; });
      const dup = Array.from({ length: 4 }, () => place(K.root, bit({ color: PAL.red, scale: 0.85 })));
      const dupL = place(K.root, label('web03 · instance down ×4', red({ size: 0.55 })), -14, Y + 2.4, 0);
      const mergeL = place(K.root, label('Merged → 1 event', grn({ size: 0.58 })), -8, Y + 7, 0);
      const pops = Array.from({ length: 3 }, (_, i) => place(K.root, burst({ color: PAL.amber, n: 12, size: 0.1, spread: 1, up: 1.2, seed: 20 + i }), -8, Y + 4, 0));
      const evp = place(K.root, packet(PAL.red, 1));
      const send = CZ.map(() => place(K.root, packet(PAL.amber, 0.8)));
      const retry = place(K.root, packet(PAL.amber, 0.8)), extra = place(K.root, packet(PAL.amber, 0.8));
      const failB = place(K.root, burst({ color: PAL.red, n: 16, spread: 1.4, up: 1.4 }), 0, 0, 0);
      const failL = place(K.root, label('✕ Failed → retry', red({ size: 0.55 })), 8, Y + 4.2, -1.5);
      const dedupL = place(K.root, label('Duplicate → dedup', grn({ size: 0.55 })), 16, Y + 3.6, 4.5);
      const ghost = place(K.root, tower({ w: 2, d: 2, h: 4, color: 0x30304a, seed: 900 }), -12, Y, -9);
      const noL = place(K.root, label('No data ≠ healthy', red({ size: 0.62 })), -12, Y + 6.5, -9);
      const fromX = 1.5, sendC = CP.map(([x, z]) => curve(arcPts([fromX, Y + 1.6, 0], [x, Y + 1.4, z], 3, 16)));
      const tIn = K.say('It filters', -0.6), tOne = K.say('counts as one event', -0.4), tK = K.say('The event goes into Kafka'), tS = K.say('consumers send email', 0.2), tR = K.say('Failures get retried'), tAL = K.say('at-least-once delivery'), tDd = K.say('receivers must deduplicate too'), tNo = K.say('no data does not mean healthy', -0.3);
      return { fn, fnL, tb, tbL, ch, dup, dupL, mergeL, pops, evp, send, retry, extra, failB, failL, dedupL, ghost, noL, sendC, tIn, tOne, tK, tS, tR, tAL, tDd, tNo };
    },
    update(s, lt, d, K) {
      const camK = [[0, [-14, 10, 17], [-8, 3, 0]], [s.tK - 0.5, [-10, 10, 18], [-5, 3, 0]], [s.tS + 0.5, [5, 14, 23], [8, 1, -0.5]], [s.tNo - 0.6, [5.5, 14.5, 24], [8, 1, -0.5]], [s.tNo + 1.2, [-2, 20, 31], [-1, 1.5, -3]], [d, [-1, 20.5, 32], [-1, 1.5, -3]]];
      K.cam.set(keys(lt, camK.map(([t, p]) => [t, p])), keys(lt, camK.map(([t, , q]) => [t, q])), 40);
      K.fx.dof(0.5, 0.26, 2.0);
      // 4 个重复告警涌入漏斗，只放出 1 个
      s.dup.forEach((b, i) => {
        const t0 = s.tIn + i * 0.45, k = lt - t0; if (k < 0) { b.show(0); return; }
        const x = lerp(-16, -8, eIO(P(k, 0, 1.4))), y = Y + hop(((k * 2.4) % 1)) * 0.3 + eIO(P(k, 1.2, 1.8)) * 3.4;
        b.at(x, y, (i - 1.5) * 0.5 * (1 - P(k, 1, 1.6))).face(Math.PI / 2).tint(PAL.red, 0.45).show(1 - P(k, 1.7, 2.0));
      });
      s.dupL.show(pulse(lt, s.tIn + 0.4, s.tOne + 0.4, 0.25));
      s.pops.forEach((p, i) => p.play(P(lt, s.tOne + i * 0.18, s.tOne + 0.9 + i * 0.18)));
      s.mergeL.show(pulse(lt, s.tOne, s.tS, 0.25));
      s.fn.glow(PAL.amber, 1.4 + 1.0 * pulse(lt, s.tIn + 1.6, s.tOne + 0.6, 0.2));
      // 唯一的事件：漏斗 → Kafka → 出口
      const ek = P(lt, s.tOne + 0.4, s.tK + 1.4);
      if (ek > 0 && ek < 1) s.evp.set(lerp(-8, 1.5, eIO(ek)), Y + lerp(2.2, 1.6, ek) + hop(P(ek, 0, 0.3)) * 1.2, 0).show(1); else s.evp.show(0);
      // 投递
      s.send.forEach((q, i) => {
        const t0 = s.tS + i * 0.3, k = P(lt, t0, t0 + 1.1);
        if (i === 1) { const kf = P(lt, t0, t0 + 0.7); if (kf > 0 && kf < 1) q.at(s.sendC[1].getPointAt(eIO(kf) * 0.6)).show(1); else q.show(0); return; }
        if (k > 0 && k < 1) q.at(s.sendC[i].getPointAt(eIO(k))).show(1); else q.show(0);
      });
      const fp = s.sendC[1].getPointAt(0.6); s.failB.at(fp.x, fp.y, fp.z).play(P(lt, s.tS + 1.0, s.tS + 1.8));
      s.failL.show(pulse(lt, s.tS + 1.0, s.tAL, 0.25));
      const kr = P(lt, s.tR + 0.2, s.tR + 1.2); if (kr > 0 && kr < 1) s.retry.at(s.sendC[1].getPointAt(eIO(kr))).show(1); else s.retry.show(0);
      const kx = P(lt, s.tAL, s.tAL + 1.1); if (kx > 0 && kx < 1) s.extra.at(s.sendC[3].getPointAt(eIO(kx))).show(1); else s.extra.show(0);
      s.ch.forEach((c, i) => {
        const arr = i === 1 ? s.tR + 1.2 : s.tS + i * 0.3 + 1.1;
        c.r.show(lt > arr ? 1 : 0.0001); c.r.color(PAL.lime, 2.2 * (1 + pulse(lt, arr, arr + 0.6, 0.1)));
        c.l.show(1); c.g.position.y = Y - 0.4 + hop(P(lt, arr, arr + 0.4)) * 0.5;
      });
      s.dedupL.show(pulse(lt, s.tDd - 0.2, s.tNo + 0.3, 0.25));
      // 没有数据 ≠ 健康
      const nk = eOut(P(lt, s.tNo, s.tNo + 0.6));
      s.ghost.load(lerp(0.8, 0.02, nk)); s.ghost.blink(lt);
      s.noL.show(nk * (0.75 + 0.25 * Math.sin(lt * 5)));
      s.tbL.show(eOut(P(lt, s.tK - 0.3, s.tK + 0.2)));
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const a = archipelago(K.root);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      K.meta.stars[0].at = K.say('Cardinality:', -0.3); K.meta.stars[1].at = K.say('Queue:', -0.3); K.meta.stars[2].at = K.say('Duration:', -0.3);
      return { ...a, fw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(30, 10, p), lerp(24, 32, p), lerp(46, 58, p)], [0, lerp(2, 4, p), 0], 36);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      runArchipelago(s, lt);
      s.bt.lamp(PAL.lime).swing(Math.sin(lt * 3) * 0.12); s.sl.fill(0.7);
      s.names.forEach((n) => n.show(0));
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 8 + rnd(i) * 14; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

/** 红色告警信标 */
function lampRed() {
  const g = new THREE.Group();
  const p = mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 8), mat(0x2b2846, { metal: 0.5 })); p.position.y = 1.1; g.add(p);
  const m = glowMat(PAL.red, 2.4); const b = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), m); b.position.y = 2.4; g.add(b);
  const h = halo(PAL.red, 2.4, 0.8); h.position.y = 2.4; g.add(h);
  return { g, on(k) { setGlow(m, k > 0.05 ? PAL.red : 0x442233, 0.6 + 2 * k); h.visible = k > 0.05; h.material.color.set(PAL.red).multiplyScalar(0.8 * k); } };
}

// ───────── 音效节拍 ─────────
scenes.title.cues = (K, s) => s.tN.map((t) => [t + 0.2, 'pop', 0.4]);
scenes.model.cues = (K, s) => [...Array.from({ length: 7 }, (_, i) => [s.at(i + 9), 'tick', 0.5]), [s.tMany, 'rise', 0.7]];
scenes.card.cues = (K, s) => [[s.tM, 'pop', 0.5], ...Array.from({ length: 12 }, (_, i) => [s.tR - 0.3 + i * 0.28 + 0.55, 'drop', 0.35]), [s.tB, 'impact'], [s.tF, 'whoosh', 0.7], [s.tC, 'lock', 0.7]];
scenes.pull.cues = (K, s) => [[s.tList, 'packet', 0.6], ...s.ev.filter(([t]) => t < s.tRing).map(([t]) => [t + 0.5, 'tick', 0.35]), [s.tRing, 'rise', 0.6], [s.tHash, 'chime', 0.5]];
scenes.push.cues = (K, s) => [[s.tPull + 1.0, 'deny', 0.7], [s.tPush, 'tick', 0.4], [s.tPush + 0.8, 'tick', 0.4]];
scenes.queue.cues = (K, s) => [[s.tD1, 'impact', 0.8], [s.tK, 'rise', 0.7], [s.tD2, 'impact', 0.6], [s.tUp, 'chime', 0.6], [s.tUp + 0.2, 'ff', 0.6]];
scenes.tsdb.cues = (K, s) => [[s.tInc, 'deny', 0.5], [s.tHot, 'select', 0.6], [s.tD, 'clink', 0.6], [s.tDD, 'clink', 0.6]];
scenes.down.cues = (K, s) => [...s.tg.map((t) => [t + 0.2, 'pop', 0.45]), [s.tAvg + 0.6, 'clink', 0.6], [s.tLost, 'drop', 0.5], [s.tMax, 'coin', 0.6]];
scenes.alert.cues = (K, s) => [...s.naive.map(([a]) => [a / s.r0, 'deny', 0.6]), [s.tD1, 'tick', 0.6], [s.tR1, 'pass', 0.6], [s.tD2, 'tick', 0.6], [s.tF, 'impact', 0.9]];
scenes.mgr.cues = (K, s) => [[s.tOne, 'pop', 0.6], [s.tK, 'packet', 0.5], ...[0, 1, 2, 3].map((i) => [s.tS + i * 0.3, 'packet', 0.4]), [s.tS + 1.0, 'deny', 0.6], [s.tR + 1.2, 'pass', 0.6], [s.tDd, 'pop', 0.5]];
