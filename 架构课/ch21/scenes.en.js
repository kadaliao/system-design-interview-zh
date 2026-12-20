// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 21 课 · 可观测性「让系统自己说出来」
// 复用：闯关动画 ch20（title / model / card / push / queue / down / alert / end 及其道具）、ch10（track → levels）；blind / pull / tune 为新做。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, mesh, mat, glowMat, setGlow, place, holo, MONO } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, noise1 } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, tag, route, camK, fogBank, phone } from '../lib/props.js';

export const meta = {
  no: 21, title: 'Observability', en: 'Observability', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Let the system speak for itself',
  objectives: ['Measure the system regularly', 'Collect it all, keep it safe', 'Alert on real failures only'],
  stars: [{ word: 'Limit label values', sub: 'Count combinations, then add labels' }, { word: 'Queue, then store', sub: 'Survive outages, coarsen old data' }, { word: 'Alert if it lasts', sub: 'Filter jitter, check every layer' }],
  events: [
    { type: 'problem', text: 'Cardinality explosion', at: ['card', 'A common trap', -0.1] },
    { type: 'solved', text: 'Labels hold limited values only', at: ['card', 'labels only hold values', 1.2] },
    { type: 'objective', idx: 0, at: ['card', 'vEnd', 0.3] },
    { type: 'warn', text: 'Short job: never seen', at: ['pull', 'the collector never saw it', 0.2] },
    { type: 'warn', text: 'No data ≠ healthy', at: ['push', 'no data', 0] },
    { type: 'point', text: 'Queue as a buffer', at: ['queue', 'writing picks up again', 0.4] },
    { type: 'point', text: 'Downsampling', at: ['down', 'after that, one point an hour', 0.4] },
    { type: 'objective', idx: 1, at: ['down', 'vEnd', 0.3] },
    { type: 'problem', text: 'False alarms from jitter', at: ['alert', 'First, false alarms from jitter', -0.1] },
    { type: 'solved', text: 'Alert only after five minutes', at: ['alert', 'No alert', 0] },
    { type: 'point', text: 'Merge alerts', at: ['tune', 'is just one incident', 0.3] },
    { type: 'objective', idx: 2, at: ['levels', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, amber: PAL.amber, db: PAL.indigo, pink: PAL.pink };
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
  const names = ['Collect', 'Transport', 'Store', 'Alert', 'Display'].map((t, i) => place(root, label(t, { size: 0.8, color: '#ffffff', border: [PAL.cyan, PAL.amber, PAL.indigo, PAL.red, PAL.lime][i] }), ISL[i][0], Y - 0.6, ISL[i][2] + 6.6));
  const pk = Array.from({ length: 12 }, (_, i) => place(root, packet([PAL.cyan, PAL.amber, PAL.lime][i % 3], 0.9)));
  return { tw, rd, tb, sl, bt, sc, path, names, pk };
}
function runArchipelago(s, lt) {
  for (const t of s.tw) t.blink(lt);
  s.path.flow(lt * 0.6).draw(1);
  s.rd.aim(Math.sin(lt * 0.8) * 1.2);
  s.pk.forEach((p, i) => { const u = ((lt * 0.05 + i / s.pk.length) % 1); p.at(s.path.at(u)).show(1); p.g.position.y += 0.35; });
}
/** 时间路：深色底座 + 两条发光边 */
function road(root0, x, z, len, w = 2.4, color = PAL.indigo) {
  const root = new THREE.Group(); root0.add(root);
  const r = mesh(new RoundedBoxGeometry(len, 0.3, w, 2, 0.1), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); r.position.set(x, Y + 0.15, z); root.add(r);
  for (const sz of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.05), glowMat(color, 1.4)); e.position.set(x, Y + 0.32, z + sz * w / 2); root.add(e); }
  return root;
}
/** 防火墙：砖墙 + 红色发光顶边 */
function firewall(w = 4.6, h = 2.8) {
  const g = new THREE.Group(), bm = mat(0x6a3346, { rough: 0.7 }), gm = glowMat(PAL.red, 1.3);
  const rows = 4, cols = 4, bw = w / cols, bh = h / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols + (r % 2); c++) {
    const half = r % 2 && (c === 0 || c === cols), x = r % 2 ? (c === 0 ? -w / 2 + bw / 4 : c === cols ? w / 2 - bw / 4 : -w / 2 + c * bw) : -w / 2 + (c + 0.5) * bw;
    const b = mesh(new RoundedBoxGeometry((half ? bw / 2 : bw) - 0.08, bh - 0.08, 0.6, 2, 0.06), bm); b.position.set(x, (r + 0.5) * bh, 0); g.add(b);
  }
  const t = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.66), gm); t.position.y = h + 0.03; g.add(t);
  return { g, glow(k) { setGlow(gm, PAL.red, 1.0 + 1.6 * k); } };
}

/** 红色告警信标 */
function lampRed() {
  const g = new THREE.Group();
  const p = mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 8), mat(0x2b2846, { metal: 0.5 })); p.position.y = 1.1; g.add(p);
  const m = glowMat(PAL.red, 2.4); const b = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 10), m); b.position.y = 2.4; g.add(b);
  const h = halo(PAL.red, 3.4, 0.8); h.position.y = 2.4; g.add(h);
  return { g, on(k) { setGlow(m, k > 0.05 ? PAL.red : 0x442233, 0.6 + 2 * k); h.visible = k > 0.05; h.material.color.set(PAL.red).multiplyScalar(0.8 * k); } };
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) { const a = archipelago(K.root); const t = K.say('Is it healthy right now', -0.2); return { ...a, tN: [0, 1, 2, 3, 4].map((i) => t + i * 0.35) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(46, 40, p), lerp(13, 11, p), lerp(42, 46, p)], [lerp(-10, -6, p), lerp(9, 8, p), lerp(-6, -4, p)], 34);
      K.fx.dof(0.5, 0.26, 2.0);
      runArchipelago(s, lt);
      s.bt.lamp(PAL.cyan).swing(0); s.sl.fill(0.55 + 0.05 * Math.sin(lt));
      s.names.forEach((n, i) => n.show(eOut(P(lt, s.tN[i], s.tN[i] + 0.4)) * (1 - P(lt, d - 3.0, d - 2.6))));
    },
  },

  // ───────── 问题：一台台登录去看 ─────────
  blind: {
    mood: 'calm', stage: 'Problem · Looking only after a failure', portrait: { view: { w: 1080 } },
    build(K) {
      const R = K.root;
      place(R, island({ r: 17, seed: 21, tiles: true }), 0, 0, 0);
      const GP = []; for (const z of [-9, -4.8, -0.6]) for (const x of [-9, -4.5, 0, 4.5, 9]) GP.push([x, z]);
      const tw = GP.map(([x, z], i) => place(R, tower({ w: 1.9, d: 1.9, h: 2.8 + rnd(i * 7) * 1.6, color: [0x3b3f82, 0x463a7e, 0x33437e][i % 3], seed: 600 + i }), x, Y, z));
      const BAD = 8;                                   // 出事的那台：第二排第四台
      const rings = GP.map(([x, z]) => place(R, ring(1.6, { color: PAL.cyan, w: 0.14, k: 1.8 }), x, Y + 0.02, z));
      const user = place(R, bit({ color: PAL.red, scale: 1.0 }), -13, Y, 4.5), userL = tag(R, 'Page won\'t open!', 'bad', 0.62, -13, Y + 2.2, 4.5);
      const you = place(R, bit({ color: PAL.cyan, scale: 1.1 })), youL = tag(R, 'You', 'name', 0.55);
      const oks = [10, 11].map((i) => tag(R, 'Fine', 'ok', 0.6, GP[i][0], Y + 5.8, GP[i][1]));
      const badL = tag(R, 'Evidence is gone', 'bad', 0.68, GP[BAD][0], Y + 7.2, GP[BAD][1]);
      const fog = fogBank(R, 0, -4, 18, 9, Y);
      const NB = 44, bx = (i) => -10.5 + i * 21 / (NB - 1), SP = [33, 34, 35, 36];
      const rd = road(R, 0, 7.6, 22.4, 2.2), alarm = place(R, lampRed(), GP[BAD][0] + 0.2, Y + 3.0, GP[BAD][1]);
      const val = (i) => SP.includes(i) ? [2.0, 3.2, 2.9, 1.7][i - 33] : 0.85 + 0.22 * noise1(i * 0.5, 4) + 0.2 * Math.sin(i * 0.45);
      const bar = place(R, bars(NB));
      const base = mesh(new RoundedBoxGeometry(22, 0.05, 1.7, 2, 0.02), glowMat(PAL.lime, 0.8, { opacity: 0.28 }), false); base.position.set(0, Y + 0.34 + 1.45, 7.6); R.add(base);
      const baseL = tag(R, 'Normal', 'ok', 0.6, -6.5, Y + 3.2, 7.6), spL = tag(R, 'Wrong here', 'bad', 0.66, bx(34.5), Y + 5.0, 7.6);
      const T = { user: K.say('a user says', -0.2), a: K.say('You log in to one machine'), a2: K.say('it looks fine', -0.1), b: K.say('Log in to another'), b2: K.say('also fine', -0.1), f: K.say('By the time you reach', -0.2), lost: K.say('the evidence is gone', -0.2), m: K.say('measure regularly', -0.5), st: K.say('store it over time', -0.2), n: K.say('what normal looks like', -0.2), w: K.say('you can see what is wrong', 0.1) };
      const link = beam([[GP[BAD][0], Y + 3.5, GP[BAD][1] + 1], [6.5, Y + 7, 3], [bx(34.5), Y + 3.9, 7.6]], { color: PAL.red, r: 0.06, k: 1.5 }); R.add(link.g);
      return { rd, alarm, tw, GP, BAD, rings, user, userL, you, youL, oks, badL, fog, NB, bx, SP, val, bar, base, baseL, spL, T, link };
    },
    update(s, lt, d, K) {
      const T = s.T, GP = s.GP;
      const [p, q] = camK(lt, [[0, [-9, 12, 24], [-5, 1, -1]], [T.f, [-3, 14, 24], [-1, 1, -3]], [T.lost + 0.8, [2, 14, 23], [2, 1.5, -3]], [T.st + 0.6, [1, 13.5, 27], [0.5, 2, 1]], [d, [3, 13, 26], [1.5, 2, 1.5]]]);
      K.cam.set(p, q, 38); K.fx.dof(0.5, 0.26, 2.0);
      const dark = eOut(P(lt, 0, 1)) * (1 - P(lt, T.m, T.m + 1)), cured = P(lt, T.f - 0.1, T.f + 0.7);
      s.fog.set(lt, 0.55 * dark);
      const seen = eOut(P(lt, T.m, T.m + 0.4));
      s.tw.forEach((t, i) => { t.blink(lt); t.load(i === s.BAD ? 0.8 : 0.45 + 0.4 * seen); t.hot(i === s.BAD ? (1 - cured) * (0.75 + 0.25 * Math.sin(lt * 9)) : 0); });
      s.rings.forEach((r, i) => { const k = eBack(P(lt, T.m + (i % 5) * 0.08 + Math.floor(i / 5) * 0.1, T.m + 0.5 + (i % 5) * 0.08 + Math.floor(i / 5) * 0.1)); const beat = 0.5 + 0.5 * Math.sin(lt * 5 - (i % 5)); r.show(k > 0 ? k : 0.0001); r.color(PAL.cyan, 1.2 + beat); });
      s.user.at(-13, Y + hop((lt * 1.8) % 1) * 0.5 * (lt < T.a ? 1 : 0.3), 4.5).face(0.6).tint(PAL.red, 0.4).show(eBack(P(lt, T.user - 0.3, T.user + 0.2)) * (1 - P(lt, T.m, T.m + 0.5)));
      s.userL.show(pulse(lt, T.user, T.b2, 0.3));
      const f = (i) => [GP[i][0], Y, GP[i][1] + 2.0];
      const [pp] = route(lt, [-11.5, Y, 6.5], [{ t0: T.a - 0.5, t1: T.a + 0.3, b: f(10) }, { t0: T.b - 0.4, t1: T.b + 0.3, b: f(11) }, { t0: T.f - 0.5, t1: T.f - 0.1, b: f(12) }, { t0: T.f, t1: T.f + 0.4, b: f(7) }, { t0: T.f + 0.5, t1: T.f + 1.0, b: f(8) }]);
      const gone = 1 - P(lt, T.m, T.m + 0.5);
      s.you.at(...pp).face(lt < T.f ? Math.PI * 0.85 : Math.PI).tint(PAL.cyan).show(gone); s.youL.g.position.set(pp[0], pp[1] + 1.9, pp[2]); s.youL.show(inn(lt, 0.4) * gone);
      s.oks[0].show(pulse(lt, T.a2, T.f + 0.4, 0.25)); s.oks[1].show(pulse(lt, T.b2, T.f + 0.6, 0.25));
      s.badL.show(pulse(lt, T.lost, T.m + 0.3, 0.25));
      // 时间线：定期测量存下来，从左往右长
      const gr = P(lt, T.st - 0.5, T.w - 0.1) * 33 + P(lt, T.w - 0.1, T.w + 0.5) * 4 + P(lt, T.w + 0.5, T.w + 1.6) * (s.NB - 37); s.bar.clear();
      for (let i = 0; i < s.NB; i++) { const k = clamp(gr - i); if (k <= 0) continue; s.bar.set(i, s.bx(i), Y + 0.32, 7.6, 0.32, s.val(i) * eOut(k), 0.7, s.SP.includes(i) ? PAL.red : PAL.cyan); }
      s.bar.done();
      s.rd.visible = lt > T.m; s.rd.scale.x = Math.max(0.01, eOut(P(lt, T.m, T.m + 0.7))); const al = (1 - cured) * ((lt * 2.4) % 1 < 0.6 ? 1 : 0.35); s.alarm.on(al); s.alarm.g.visible = cured < 1;
      const bk = eOut(P(lt, T.n, T.n + 0.5)); s.base.visible = bk > 0.01; s.base.scale.x = Math.max(0.01, bk); s.baseL.show(bk);
      s.spL.show(eBack(P(lt, T.w + 0.4, T.w + 0.9))); s.link.flow(-lt).draw(eOut(P(lt, T.w + 0.3, T.w + 1.0)));
    },
    cues: (K, s) => [[s.T.user, 'deny', 0.5], [s.T.a + 0.3, 'tick', 0.5], [s.T.b + 0.3, 'tick', 0.5], [s.T.lost, 'drop', 0.6], [s.T.m, 'rise', 0.6], [s.T.w + 0.4, 'select', 0.7]],
  },

  // ───────── 时间序列 = 指标名 + 标签 ─────────
  model: {
    mood: 'calm', stage: 'Basics · What is a time series',
    build(K) {
      const R = K.root;
      place(R, island({ r: 18, seed: 20, tiles: true }), 0, 0, 0);
      const srv = place(R, tower({ w: 2.6, d: 2.6, h: 5, color: 0x3b3f82, seed: 201 }), -13.6, Y, 0);
      road(R, 1.5, 0, 26, 2.2);
      const N = 16, xs = (i) => -10 + i * 1.6, val = (i) => Math.round(clamp(58 + 16 * noise1(i * 0.6, 7) + 7 * Math.sin(i * 1.4), 30, 85)), H = (v) => v * 0.055;
      const main = place(R, bars(N));
      const line = beam(Array.from({ length: N }, (_, i) => [xs(i), Y + 0.32 + H(val(i)) + 0.06, 0]), { color: PAL.amber, r: 0.06, k: 1.5 }); R.add(line.g);
      const parts = [['CPU.load', PAL.amber, -5.6, 'Metric name'], ['host=web01', PAL.cyan, 0.2, 'Labels'], ['region=us-west', PAL.cyan, 6.6, 'Labels']].map(([t, c, x, sub]) => ({ l: place(R, label(t, { size: 0.7, font: MONO, color: '#ffffff', border: c }), x, Y + 6.6, 0), s: place(R, label(sub, { size: 0.52, color: c === PAL.amber ? '#ffe7b0' : '#cff6ff', bg: null }), x, Y + 7.6, 0) }));
      const pt = place(R, label('', amb({ font: MONO, size: 0.55 })));
      const note = place(R, label('One point every 10 s (example)', { size: 0.55, color: '#cfe9ff', bg: null }), 2, Y - 0.2, 2.2);
      const ROWS = 14, field = place(R, bars(ROWS * N)), cells = [];
      for (let r = 0; r < ROWS; r++) for (let i = 0; i < N; i++) { const x = xs(i) + 0.3, z = -2.6 * (r + 1); if (x * x + z * z < 16.5 * 16.5) cells.push({ r, i, x, z, v: 30 + 14 * noise1(i * 0.5, r + 3) + rnd(r * 31 + i) * 22 + (r % 2 ? 0 : 8) }); }
      const rowT = [['web01 · US West', 1], ['web02 · US East', 0], ['web03 · US West', 1], ['web04 · US East', 0]].map(([t, w], i) => ({ w, l: place(R, label(t, { size: 0.5, color: '#ffffff', border: w ? PAL.cyan : 0x778099 }), 15.6, Y + 1.3, -2.6 * i) }));
      const avgV = (i) => { const c = cells.find((q) => q.r === 1 && q.i === i); return (val(i) + (c ? c.v : 50)) / 2; };
      const avg = beam(Array.from({ length: N }, (_, i) => [xs(i), Y + 0.5 + H(avgV(i)), 2.6]), { color: PAL.lime, r: 0.1, k: 1.7 }); R.add(avg.g);
      const avgL = tag(R, 'US West average', 'ok', 0.6, -11.6, Y + 3.2, 2.8);
      const pkt = place(R, packet(PAL.cyan, 0.8));
      const t0 = K.say('Record a number', -0.4), tP = [K.say('a metric name', -0.1), K.say('host web', -0.1), K.say('region US West', -0.1)], tCut = K.say('Labels let you slice', -0.3), tWest = K.say('look only at US West', -0.1), tAvg = K.say('average them all', -0.2), tMany = K.say('A thousand pools', -0.3);
      const at = (i) => (i < 9 ? -1 : t0 + (i - 9) * 0.75);
      return { srv, N, xs, val, H, main, line, parts, pt, note, field, cells, rowT, avg, avgL, pkt, t0, tP, tCut, tWest, tAvg, tMany, at };
    },
    update(s, lt, d, K) {
      const [pos, tgt] = camK(lt, [[0, [-9, 9, 21], [-4, 3, 0]], [s.t0 + 2.2, [-2, 10, 28], [0.6, 3.4, 0]], [s.tCut - 0.5, [1, 10.5, 28.5], [0.8, 3.4, 0]], [s.tCut + 0.8, [5, 18, 26], [1.6, 1.4, -2]], [s.tMany - 0.2, [4, 18.5, 27], [1.6, 1.4, -2]], [s.tMany + 2.2, [6, 23, 28], [4, -0.4, -5]], [d, [8, 24, 29], [4, -0.4, -5]]]);
      K.cam.set(pos, tgt, 38);
      K.fx.dof(0.5, lerp(0.22, 0.3, P(lt, s.tCut, s.tCut + 1)), 2.0);
      s.srv.blink(lt); s.srv.load(0.8);
      s.main.clear(); let last = -1;
      for (let i = 0; i < s.N; i++) {
        const t = s.at(i), k = t < 0 ? 1 : eBack(P(lt, t, t + 0.35)); if (k < 0.001) continue; last = i;
        s.main.set(i, s.xs(i), Y + 0.32, 0, 0.6, s.H(s.val(i)) * k, 0.6, t > 0 && pulse(lt, t, t + 0.9, 0.1) > 0.3 ? 0xfff2c4 : PAL.cyan);
      }
      s.main.done(); s.line.flow(lt * 0.5).draw(last / (s.N - 1) + 0.004).alpha(1 - P(lt, s.tCut, s.tCut + 0.5));
      const ti = s.at(Math.min(s.N - 1, last + 1)), kp = last + 1 < s.N ? P(lt, ti - 0.7, ti) : 1;
      if (kp > 0 && kp < 1) { const xi = s.xs(last + 1); s.pkt.set(lerp(-13.6, xi, eIO(kp)), Y + 4 + hop(kp) * 2 - kp * 2.5, 0).show(1); } else s.pkt.show(0);
      s.parts.forEach((p, i) => { const a = eBack(P(lt, s.tP[i], s.tP[i] + 0.45)) * (1 - P(lt, s.tCut - 0.2, s.tCut + 0.3)); p.l.show(a); p.s.show(a); });
      s.pt.g.position.set(s.xs(last), Y + 0.32 + s.H(s.val(last)) + 1.0, 0);
      s.pt.set(`+${(last - 8) * 10}s · ${s.val(last)}`).show(lt > s.t0 && last >= 9 ? 1 - P(lt, s.tP[1], s.tP[1] + 0.5) : 0);
      s.note.show(inn(lt, s.t0 + 0.6) * (1 - P(lt, s.tCut - 0.3, s.tCut + 0.2)));
      // 标签：先看四台，筛出美西，再合成平均；最后铺满
      const west = eOut(P(lt, s.tWest, s.tWest + 0.5)) * (1 - P(lt, s.tMany, s.tMany + 0.5)), cols = [PAL.indigo, PAL.cyan, PAL.pink, PAL.lime];
      s.field.clear();
      s.cells.forEach((c, j) => {
        const t = c.r < 3 ? s.tCut + c.r * 0.2 + c.i * 0.02 : s.tMany + c.r * 0.12 + c.i * 0.02, k = eBack(P(lt, t, t + 0.4)); if (k < 0.001) return;
        const isW = c.r % 2 === 1, dim = isW ? 0 : west, many = P(lt, s.tMany, s.tMany + 0.5);
        const base = new THREE.Color(c.r < 3 ? PAL.cyan : cols[c.r % 4]); if (c.r < 3) base.lerp(new THREE.Color(cols[c.r % 4]), many); base.lerp(new THREE.Color(0x3a3d66), dim);
        s.field.set(j, c.x, Y + 0.05, c.z, 0.55, c.v * 0.045 * k * (1 - 0.55 * dim), 0.55, base.getHex());
      });
      s.field.done();
      const rl = 1 - P(lt, s.tMany - 0.1, s.tMany + 0.4);
      s.rowT.forEach((r, i) => r.l.show(inn(lt, s.tCut + i * 0.2) * rl * (r.w ? 1 : 1 - 0.7 * west)));
      s.avg.flow(lt * 0.6).draw(eIO(P(lt, s.tAvg, s.tAvg + 1.2))).alpha(Math.max(0.011, rl)); if (rl < 0.02) s.avg.g.visible = false; s.avgL.show(inn(lt, s.tAvg + 0.3) * rl);
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d), t2 = K.say('ten million series');
      H.card(1330, 625, 530, { tag: 'SCALE', title: '10 million series', lines: [['1,000 pools × 100 × ~100 metrics', H.COL.mute]], color: H.COL.cyan, a: inn(lt, s.tMany + 0.8, 0.6) * o, size: 24 });
      H.card(1330, 765, 530, { tag: 'NOTE', title: '~1 million points/s', lines: [['At one point every 10 s', H.COL.mute]], color: H.COL.amber, a: inn(lt, t2 + 0.3, 0.6) * o, size: 24 });
    },
    cues: (K, s) => [...Array.from({ length: 7 }, (_, i) => [s.at(i + 9), 'tick', 0.5]), ...s.tP.map((t) => [t, 'pop', 0.45]), [s.tWest, 'select', 0.6], [s.tAvg, 'chime', 0.5], [s.tMany, 'rise', 0.7]],
  },

  // ───────── 首领：基数爆炸 ─────────
  card: {
    mood: 'action', stage: 'Problem · Cardinality explosion',
    build(K) {
      const R = K.root;
      place(R, island({ r: 17, seed: 23, top: 0x4a2f4e }), 0, 0, 0);
      const db = place(R, silo({ r: 2.4, h: 5, color: PAL.indigo }), 0, Y, -10.5);
      const dbl = tag(R, 'Time-series DB', 'name', 0.62, 0, Y + 6.6, -10.5);
      const MAX = 26 * 11, lanes = place(R, bars(MAX)), laneX = (j) => { const c = j % 26; return (c % 2 ? 1 : -1) * Math.ceil(c / 2) * 0.56; };
      const lab = ['http_requests', 'method=GET', 'method=POST'].map((t, i) => place(R, label(t, { size: 0.6, font: MONO, color: '#cff6ff', border: i ? PAL.cyan : PAL.indigo })));
      const reqs = Array.from({ length: 12 }, () => place(R, bit({ color: PAL.pink, scale: 0.8 })));
      const rtag = ['request_id=8f3a', 'request_id=91c2', 'request_id=a07e'].map((t) => place(R, label(t, { size: 0.5, font: MONO, color: '#ffd6f1', bg: 'rgba(70,14,60,0.88)', border: PAL.pink })));
      const cnt = place(R, label('Series 1', { size: 0.95, font: MONO, color: '#e0e1ff', border: PAL.indigo }), -7, Y + 6.5, -3);
      const boom = place(R, burst({ color: PAL.red, n: 36, spread: 4, up: 4 }), 0, Y + 5, -10.5);
      const sweep = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 7), glowMat(PAL.amber, 1.6, { opacity: 0.8, additive: true, side: THREE.DoubleSide })); sweep.rotation.y = Math.PI / 2; R.add(sweep);
      const cap = new THREE.Group(); R.add(cap);
      { const cm = glowMat(PAL.amber, 2.2); const b = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 0.14), cm); b.position.y = 1.5; cap.add(b); for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.14), cm); e.position.set(sx * 2.3, 0.75, 0); cap.add(e); } }
      const capL = place(R, label('Limited values ✓', grn({ size: 0.62 })), 0, Y + 3.4, 5.2);
      // 日志与链路追踪：单个请求的归宿
      const log = place(R, silo({ r: 1.9, h: 3.8, color: PAL.pink }), -10.5, Y, -2), logL = tag(R, 'Logs · traces', 'ext', 0.62, -10.5, Y + 5.4, -2);
      const mv = Array.from({ length: 8 }, () => place(R, packet(PAL.pink, 0.8)));
      const tM = K.say('Method is only'), tR = K.say('make the request ID a label', 0.3), tB = K.say('The database soon blows up'), tF = K.say('labels only hold values'), tL = K.say('Single requests belong');
      return { db, dbl, lanes, laneX, lab, reqs, rtag, cnt, boom, sweep, cap, capL, MAX, log, logL, mv, tM, tR, tB, tF, tL };
    },
    update(s, lt, d, K) {
      const fixed = P(lt, s.tF + 0.2, s.tF + 1.6);
      K.fx.mood(0xff2244, 0.55 * (1 - fixed) + 0.1 * Math.sin(lt * 2) * (1 - fixed));
      const p = eIO(P(lt, 0, d)), wk = eIO(P(lt, s.tM - 1, s.tR + 1)), up = eIO(P(lt, s.tR, s.tB)), dn = eIO(P(lt, s.tF + 0.4, s.tF + 2.2));
      K.cam.set([lerp(-5, 4, p) - dn * 4, lerp(7, 13, wk) + up * 2 - dn * 1.5, lerp(15, 21, wk) + dn * 0.5], [-2.2 * dn, 2.4 + up * 1.2 - dn * 0.8, -3 + dn * 0.8], 40);
      K.fx.dof(0.5, 0.24, 2.0);
      const grow = Math.pow(P(lt, s.tR + 0.4, s.tB + 0.3), 1.7), n = Math.round(grow * (s.MAX - 2));
      const sw = lerp(-9, 9, eIO(P(lt, s.tF, s.tF + 1.4))), split = eIO(P(lt, s.tM, s.tM + 0.8)), z0 = -1.5;
      s.lanes.clear();
      for (let k = 0; k < 2; k++) s.lanes.set(k, lerp(0, k ? 1.2 : -1.2, split), Y + 0.05, z0, 0.36, 0.14, 12, PAL.cyan);
      for (let j = 0; j < n; j++) {
        const x = s.laneX(j + 2), layer = Math.floor((j + 2) / 26);
        if (lt > s.tF && x < sw) continue;
        s.lanes.set(j + 2, x, Y + 0.25 + layer * 0.42, z0 + (rnd(j) - 0.5) * 0.6, 0.3, 0.12, 11 - layer * 0.4, new THREE.Color(PAL.pink).lerp(new THREE.Color(PAL.red), clamp(layer / 6)).getHex());
      }
      s.lanes.done();
      s.sweep.visible = lt > s.tF && lt < s.tF + 1.5; s.sweep.position.set(sw, Y + 3, z0);
      s.lab[0].g.position.set(0, Y + 0.8, 5.2); s.lab[0].show(1 - split);
      const back = 1 - P(lt, s.tR + 1, s.tR + 1.5) + P(lt, s.tF + 1.4, s.tF + 1.9);
      s.lab[1].g.position.set(-2.6, Y + 0.8, 5.2); s.lab[2].g.position.set(2.6, Y + 0.8, 5.2); s.lab[1].show(split * back); s.lab[2].show(split * back);
      s.reqs.forEach((b, i) => {
        const k = lt - (s.tR - 0.3 + i * 0.28); if (k < 0 || lt > s.tF) { b.show(0); return; }
        const fall = P(k, 0, 0.55);
        b.at(s.laneX(i * 7 + 3), Y + 0.3 + (1 - eIn(fall)) * 8 + (fall >= 1 ? hop(P(k, 0.55, 0.85)) * 0.5 : 0), 3.5 - i * 0.2).face(0).tint(PAL.pink).squash(fall >= 1 && k < 0.65 ? 0.7 : 1).show(1 - P(k, 1.4, 1.8));
      });
      s.rtag.forEach((l, i) => { const k = lt - (s.tR - 0.3 + i * 0.56); l.g.position.set(s.laneX(i * 14 + 3), Y + 2.4, 3.5 - i * 0.4); l.show(lt < s.tF ? pulse(k, 0.3, 1.8, 0.2) : 0); });
      const shown = lt < s.tM + 0.4 ? 1 : lt < s.tR + 0.4 ? 2 : lt < s.tF + 0.6 ? Math.round(2 + Math.pow(10, 0.3 + grow * 6.1)) : 2;
      s.cnt.set(`Series ${shown.toLocaleString('en-US')}${shown > 2 ? ' (example)' : ''}`, shown > 1000 ? '#ffb3bd' : '#e0e1ff'); s.cnt.show(inn(lt, 4.2) * (1 - P(lt, s.tL - 0.6, s.tL - 0.2)));
      const over = clamp(grow * 1.1) * (1 - fixed);
      s.db.fill(0.25 + over * 0.75).color(new THREE.Color(PAL.indigo).lerp(new THREE.Color(PAL.red), clamp(over * 1.5)).getHex());
      s.db.g.rotation.z = lt > s.tB && lt < s.tF ? Math.sin(lt * 30) * 0.02 : 0;
      s.boom.play(P(lt, s.tB, s.tB + 1.2));
      K.cam.shake(0.3 * pulse(lt, s.tB, s.tB + 1.0, 0.15));
      K.fx.flash(1, 0.2, 0.3, 0.22 * pulse(lt, s.tB, s.tB + 0.5, 0.12));
      const ck = eBack(P(lt, s.tF + 1.4, s.tF + 2.0)); s.cap.visible = ck > 0.02; s.cap.position.set(0, Y, 4.3); s.cap.scale.set(Math.max(0.01, ck), 1, 1);
      s.capL.show(inn(lt, s.tF + 1.8));
      // 请求的细节搬去日志和链路追踪
      const lk = eBack(P(lt, s.tL - 0.5, s.tL + 0.1)); s.log.g.visible = lk > 0.02; s.log.g.scale.setScalar(Math.max(0.01, lk)); s.log.fill(0.25 + 0.5 * P(lt, s.tL + 0.6, s.tL + 2.4)); s.logL.show(inn(lt, s.tL));
      s.mv.forEach((q, i) => { const t = s.tL + 0.1 + i * 0.22, k = P(lt, t, t + 0.9); if (k <= 0 || k >= 1) { q.show(0); return; } q.set(lerp(6 - i, -10.5, eIO(k)), Y + lerp(1, 4, k) + hop(k) * 3, lerp(4, -2, eIO(k))).show(1); });
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d), t = K.say('Method is only', 0.6);
      H.card(1330, 440, 530, { tag: 'CARDINALITY', title: 'Series = label combinations', lines: [['method: GET / POST → only doubles', H.COL.ink], ['request_id: one series per request', H.COL.red]], color: H.COL.red, a: inn(lt, t, 0.6) * (1 - P(lt, s.tF - 0.2, s.tF + 0.3)), size: 23 });
      H.card(1330, 440, 530, { tag: 'RULE · BEFORE ADDING A LABEL', title: 'Estimate combinations first', lines: [['Yes: region, endpoint, method', H.COL.lime], ['No: user ID, request ID, raw URL', H.COL.red]], color: H.COL.lime, a: inn(lt, s.tF + 1.6, 0.6) * o, size: 23 });
    },
    cues: (K, s) => [[s.tM, 'pop', 0.5], ...Array.from({ length: 12 }, (_, i) => [s.tR - 0.3 + i * 0.28 + 0.55, 'drop', 0.35]), [s.tB, 'impact'], [s.tF, 'whoosh', 0.7], [s.tF + 1.4, 'lock', 0.7], [s.tL + 0.2, 'packet', 0.5]],
  },

  // ───────── 任务二：拉 ─────────
  pull: {
    mood: 'action', stage: 'Collect · Pull: go and fetch',
    build(K) {
      const R = K.root;
      place(R, island({ r: 15.5, seed: 31, tiles: true }), 0, 0, 0);
      place(R, island({ r: 4, seed: 32, top: 0x3b4f72, deco: false }), 20, -0.8, 2);
      const obM = new THREE.MeshPhysicalMaterial({ color: PAL.amber, emissive: PAL.amber, emissiveIntensity: 0.3, roughness: 0.15, clearcoat: 1, flatShading: true });
      { const ob = new THREE.Group(); place(R, ob, 20, Y - 0.8, 2); const m = mesh(new THREE.CylinderGeometry(0.4, 0.9, 4, 4), obM); m.position.y = 2; ob.add(m); const tp = mesh(new THREE.ConeGeometry(0.42, 0.8, 4), obM); tp.position.y = 4.4; ob.add(tp); }
      const obL = tag(R, 'Service discovery', 'warn', 0.6, 20, Y + 5, 2);
      const col = place(R, radar(PAL.cyan), 0, Y, 0), colL = tag(R, 'Collector', 'name', 0.62, 0, Y + 4.8, 0);
      const TP = [[-9.5, -4.5], [-3.4, -9.6], [4.2, -9.2], [9.8, -3.8]];
      const tg = TP.map(([x, z], i) => ({ x, z, t: place(R, tower({ w: 1.9, d: 1.9, h: 3.2 + rnd(i) * 1.2, color: [0x3b3f82, 0x463a7e, 0x33437e][i % 3], seed: 400 + i }), x, Y, z), r: place(R, ring(1.6, { color: PAL.indigo, w: 0.14, k: 1.4 }), x, Y + 0.02, z) }));
      const FW = [-10.2, 4.6], fwT = place(R, tower({ w: 1.9, d: 1.9, h: 3.4, color: 0x3a3570, seed: 444 }), FW[0], Y, FW[1]);
      const wall = place(R, firewall(4.8, 2.6), -6.9, Y, 3.1); wall.g.rotation.y = Math.atan2(6.9, -3.1) + Math.PI;
      const wallL = tag(R, 'Firewall · out of reach', 'bad', 0.6, -7.6, Y + 5.4, 3.6);
      const list = place(R, packet(PAL.amber, 1.2)), pool = Array.from({ length: 10 }, () => place(R, packet(PAL.cyan, 0.85))), wave = place(R, ring(1, { color: PAL.cyan, w: 0.03, k: 1.4 }), 0, Y + 0.05, 0);
      const JP = [3.6, 8.2], job = place(R, bit({ color: PAL.pink, scale: 1.4 })), jobL = tag(R, 'Short job', 'ext', 0.62, JP[0], Y + 3.0, JP[1]), puff = place(R, burst({ color: PAL.pink, n: 18, spread: 1.6, up: 1.8 }), JP[0], Y + 0.8, JP[1]);
      const ghostL = tag(R, 'Finished · left no data', 'bad', 0.6, JP[0], Y + 2.4, JP[1]);
      const failB = place(R, burst({ color: PAL.red, n: 18, spread: 1.6, up: 1.6 })), failL = tag(R, '✕ Failed pull = signal', 'bad', 0.66, TP[2][0], Y + 6.6, TP[2][1]), fwB = place(R, burst({ color: PAL.red, n: 16, spread: 1.4, up: 1.4 }), -6.4, Y + 2, 2.9);
      const T = { sd: K.say('From service discovery'), list: K.say('gets a list'), scr: K.say('at a fixed interval', 0.1), fail: K.say('A failed pull', -0.2), job: K.say('a short job', -0.3), end: K.say('finish between two pulls', 0.2), never: K.say('the collector never saw it'), fw: K.say('Nor can it reach', -0.1) };
      // 抓取轮次：短任务恰好落在两轮之间
      const rounds = []; for (let t = T.scr; t < T.fail - 1.2; t += 1.9) rounds.push(t); rounds.push(T.fail - 0.5, T.job - 1.2, T.end + 0.7);
      return { obM, obL, col, colL, TP, tg, FW, fwT, wall, wallL, list, pool, wave, JP, job, jobL, puff, ghostL, failB, failL, fwB, T, rounds };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const [p, q] = camK(lt, [[0, [11, 16, 29], [5, 1, -1]], [T.list + 0.2, [10, 16, 28.5], [4.6, 1, -1]], [T.scr + 0.6, [2, 17, 25], [0.5, 1, -2]], [T.fail, [1, 16, 22], [1, 1.2, -3]], [T.job, [3, 15.5, 23.5], [1.5, 1, 0]], [T.fw - 0.4, [2, 15.5, 24], [1, 1, 0]], [T.fw + 1, [-4, 15.5, 24], [-1.5, 1, 0]], [d, [-4.6, 15.8, 24.6], [-1.5, 1, 0]]]);
      K.cam.set(p, q, 40); K.fx.dof(0.5, 0.26, 2.0);
      s.obM.emissiveIntensity = 0.3 + 0.8 * pulse(lt, T.sd - 0.2, T.list + 1.0, 0.3); s.obL.show(inn(lt, T.sd - 0.3) * (1 - P(lt, T.fail, T.fail + 0.5)));
      const kl = P(lt, T.list - 0.2, T.list + 0.7); if (kl > 0 && kl < 1) s.list.set(lerp(20, 0, eIO(kl)), Y + 3 + hop(kl) * 4, lerp(2, 0, eIO(kl))).show(1); else s.list.show(0);
      const dead = P(lt, T.fail - 0.6, T.fail - 0.2) * (1 - P(lt, T.job - 1.6, T.job - 1.2));
      s.tg.forEach((t, i) => { t.t.blink(lt); const known = inn(lt, T.list + 0.6 + i * 0.1); t.r.show(Math.max(0.0001, known)); const bad = i === 2 ? dead : 0; t.r.color(bad > 0.5 ? PAL.red : PAL.cyan, 1.8); t.t.load(bad > 0.5 ? 0.02 : 0.8); });
      s.fwT.blink(lt); s.fwT.load(0.6);
      s.col.aim(lt * 0.7); s.colL.show(1 - 0.0 * lt);
      s.pool.forEach((o) => o.show(0)); let slot = 0, wv = 0;
      for (const t0 of s.rounds) {
        const k = lt - t0; if (k < 0 || k > 1.3) continue; wv = k;
        s.tg.forEach((t, i) => {
          if (slot >= s.pool.length) return; const o = s.pool[slot++], isFail = i === 2 && dead > 0.5;
          const a = P(k, 0, 0.5), b = P(k, 0.6, 1.15);
          if (a < 1) o.set(lerp(0, t.x, eIO(a)), Y + 2.6 + hop(a) * 1.6, lerp(0, t.z, eIO(a))).color(PAL.cyan).show(0.7);
          else if (b > 0 && b < 1 && !isFail) o.set(lerp(t.x, 0, eIO(b)), Y + 2.6 + hop(b) * 1.6, lerp(t.z, 0, eIO(b))).color(PAL.lime).show(1);
        });
      }
      s.wave.show(wv > 0 ? 1 + eOut(P(wv, 0, 1.1)) * 9 : 0.0001); s.wave.mat.transparent = true; s.wave.mat.opacity = 0.5 * (1 - P(wv, 0.2, 1.0)); if (wv > 1.0) s.wave.show(0);
      const tf = T.fail - 0.5 + 0.5; s.failB.at(s.TP[2][0], Y + 3, s.TP[2][1]).play(P(lt, tf, tf + 0.9)); s.failL.show(pulse(lt, tf, T.job - 0.9, 0.25));
      // 短任务：两轮抓取之间冒出来又消失
      const jk = eBack(P(lt, T.job, T.job + 0.4)) * (1 - P(lt, T.end - 0.1, T.end + 0.15));
      s.job.at(s.JP[0], Y + hop((lt * 2.2) % 1) * 0.5, s.JP[1]).face(0.1).tint(PAL.pink, 0.45).show(jk); s.jobL.show(jk); s.puff.play(P(lt, T.end, T.end + 0.9));
      s.ghostL.show(pulse(lt, T.end + 0.5, T.fw + 0.2, 0.25));
      // 防火墙
      const f1 = P(lt, T.fw + 0.2, T.fw + 0.8); if (f1 > 0 && f1 < 1 && slot < s.pool.length) s.pool[slot++].set(lerp(0, -6.2, eIO(f1)), Y + 1.8 + hop(f1) * 0.8, lerp(0, 2.8, eIO(f1))).color(PAL.cyan).show(1);
      s.fwB.play(P(lt, T.fw + 0.8, T.fw + 1.6)); s.wall.glow(pulse(lt, T.fw, d, 0.3)); s.wallL.show(inn(lt, T.fw + 0.2) * fadeOut(lt, d));
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d), T = s.T;
      H.card(1330, 600, 530, { tag: 'PULL', title: 'A failed pull tells you', lines: [['Still ask: service or network?', H.COL.mute]], color: H.COL.cyan, a: inn(lt, T.fail + 0.4, 0.6) * (1 - P(lt, T.never - 0.2, T.never + 0.2)), size: 23 });
      H.card(1330, 600, 530, { tag: 'BLIND SPOT', title: 'Shorter than the interval', lines: [['Remedy: use a Push Gateway', H.COL.mute]], color: H.COL.red, a: inn(lt, T.fw - 0.2, 0.6) * o, size: 23 });
    },
    cues: (K, s) => [[s.T.list, 'packet', 0.6], ...s.rounds.map((t) => [t + 0.5, 'tick', 0.45]), [s.T.fail, 'deny', 0.7], [s.T.job, 'pop', 0.6], [s.T.end, 'drop', 0.6], [s.T.fw + 0.8, 'deny', 0.6]],
  },

  // ───────── 推 ─────────
  push: {
    mood: 'action', stage: 'Collect · Push: send it in',
    build(K) {
      const R = K.root;
      place(R, island({ r: 16, seed: 41, tiles: true }), 0, 0, 0);
      const Z = [-6, -2, 2, 6];
      const sv = Z.map((z, i) => place(R, tower({ w: 2, d: 2, h: 3.6 + rnd(i + 2), color: [0x3b3f82, 0x463a7e, 0x33437e, 0x3a3570][i], seed: 500 + i }), -12, Y, z));
      const ag = Z.map(() => place(R, bit({ color: PAL.lime, scale: 0.7 }))), agL = place(R, label('Agent', grn({ size: 0.55 })), -9.3, Y + 1.8, -6);
      const lb = place(R, gate({ w: 4.6, h: 3.8, color: PAL.indigo }), -1.5, Y, 0); lb.g.rotation.y = Math.PI / 2;
      const lbL = tag(R, 'Load balancer', 'name', 0.6, -1.5, Y + 6, 0);
      const cs = [-3.5, 3.5].map((z) => place(R, radar(PAL.cyan), 8, Y, z)), csL = tag(R, 'Collector', 'name', 0.6, 8, Y + 5, 0);
      const paths = Z.map((z, i) => { const cz = i % 2 ? 3.5 : -3.5; return beam([[-9.3, Y + 0.8, z], [-5, Y + 1.2, z * 0.5], [-1.5, Y + 1.6, z * 0.12], [2.5, Y + 1.6, cz * 0.5], [6.8, Y + 2.2, cz]], { color: PAL.cyan, r: 0.05, k: 0.9 }); }); paths.forEach((b) => R.add(b.g));
      const pk = Z.map(() => Array.from({ length: 3 }, () => place(R, packet(PAL.lime, 0.75))));
      const JP = [-6.2, 8.6], job = place(R, bit({ color: PAL.pink, scale: 1.2 })), jobL = tag(R, 'Short job', 'ext', 0.58, JP[0], Y + 2.5, JP[1]), jobP = place(R, packet(PAL.pink, 1)), jobC = curve([[JP[0], Y + 1, JP[1]], [-4, Y + 2.4, 4], [-1.5, Y + 1.8, 0.4], [3, Y + 1.8, 2], [6.8, Y + 2.2, 3.5]]), puff = place(R, burst({ color: PAL.pink, n: 14, spread: 1.4, up: 1.5 }), JP[0], Y + 0.8, JP[1]), jobOk = tag(R, 'Short job\'s data ✓', 'ok', 0.55, 8.4, Y + 5.2, 5);
      const q1 = tag(R, 'Down?', 'bad', 0.64, -12, Y + 6.4, 2), q2 = tag(R, 'Network cut?', 'bad', 0.64, -5, Y + 3.4, 1), qc = tag(R, 'web03 · no data', 'warn', 0.6, 8, Y + 4.4, 3.5);
      const probe = [1, 3, 2].map(() => place(R, packet(PAL.cyan, 0.9))), prC = [1, 3, 2].map((i) => curve(arcPts([8, Y + 2.6, 3.5], [-12, Y + 3.6, Z[i]], 6, 20))), prB = place(R, burst({ color: PAL.red, n: 18, spread: 1.6, up: 1.6 }), -11.6, Y + 3.4, 2);
      const T = { ag: K.say('Beside each machine'), job: K.say('A short job', -0.2), jp: K.say('pushes once', 0.1), s: K.say('suddenly goes quiet', -0.4), q1: K.say('Is the service down', -0.1), q2: K.say('is the network cut', -0.1), both: K.say('Big companies often', -0.1), no: K.say('no data') };
      return { Z, sv, ag, agL, lb, lbL, cs, csL, paths, pk, JP, job, jobL, jobP, jobC, puff, jobOk, q1, q2, qc, probe, prC, prB, T };
    },
    update(s, lt, d, K) {
      const T = s.T, k1 = eIO(P(lt, T.s - 0.5, T.s + 1.5));
      K.cam.set([lerp(lerp(-3, -1, eIO(P(lt, 0, T.s))), -2.5, k1), lerp(17, 16, k1), lerp(28.5, 27.5, k1)], [lerp(0.2, -0.6, k1), 1.5, lerp(0.8, 0.8, k1)], 40);
      K.fx.dof(0.5, 0.26, 2.0);
      let lbOpen = 0; const mute = lt > T.s;
      s.sv.forEach((t, i) => { t.blink(lt); t.load(i === 2 && mute ? 0.25 + 0.75 * ((lt * 1.6) % 1 < 0.5 ? 1 : 0) : 0.85); });
      s.ag.forEach((b, i) => { const q = i === 2 && mute; b.at(-9.3, Y + hop((lt * 1.3 + i * 0.27) % 1) * (q ? 0 : 0.25), s.Z[i]).face(Math.PI / 2).tint(q ? 0x667788 : PAL.lime, q ? 0.05 : 0.32).show(eBack(P(lt, T.ag - 0.2 + i * 0.1, T.ag + 0.3 + i * 0.1))); });
      s.agL.show(inn(lt, T.ag + 0.2) * (1 - P(lt, T.s, T.s + 0.5)));
      s.paths.forEach((b, i) => { const q = i === 2 && mute; b.flow(lt * 0.8).draw(eOut(P(lt, T.ag + 0.4, T.ag + 1.6))); b.color(q ? (lt > T.q2 && (lt * 2.2) % 1 < 0.5 ? PAL.red : 0x556070) : PAL.cyan, q ? 0.8 : 0.9); });
      const P0 = T.ag + 1.2;
      s.pk.forEach((arr, i) => arr.forEach((q, j) => {
        const per = 1.2, ph = lt - P0 - i * 0.31 - j * per, n = Math.floor(ph / (per * 3)), k = (ph - n * per * 3) / 1.6, st = P0 + i * 0.31 + j * per + n * per * 3;
        if (ph < 0 || k > 1 || (i === 2 && st > T.s)) { q.show(0); return; }
        q.at(s.paths[i].at(eIO(k))).show(1); if (k > 0.45 && k < 0.65) lbOpen = 1;
      }));
      // 短任务：结束前自己推一把
      const jk = eBack(P(lt, T.job, T.job + 0.4)) * (1 - P(lt, T.jp + 0.7, T.jp + 1.0)); s.job.at(s.JP[0], Y + hop((lt * 2.2) % 1) * 0.4, s.JP[1]).face(0.8).tint(PAL.pink, 0.45).show(jk); s.jobL.show(jk); s.puff.play(P(lt, T.jp + 0.8, T.jp + 1.6));
      const kj = P(lt, T.jp + 0.1, T.jp + 1.5); if (kj > 0 && kj < 1) { s.jobP.at(s.jobC.getPointAt(eIO(kj))).show(1); if (kj > 0.4 && kj < 0.7) lbOpen = 1; } else s.jobP.show(0);
      s.jobOk.show(pulse(lt, T.jp + 1.4, T.s + 0.5, 0.25));
      s.lb.open(lbOpen * 0.7).lamp(PAL.lime);
      s.cs.forEach((c, i) => c.aim(-Math.PI / 2 + Math.sin(lt + i) * 0.2));
      const o = fadeOut(lt, d);
      s.q1.show(inn(lt, T.q1) * o); s.q2.show(inn(lt, T.q2) * o); s.qc.show(inn(lt, T.s + 0.6) * o);
      s.csL.show(1 - P(lt, T.job, T.job + 0.5)); s.lbL.show(inn(lt, 1.2) * (1 - P(lt, T.s + 0.4, T.s + 0.9)));
      // 两种都用：推的同时再主动拉一下
      s.probe.forEach((q, i) => { const t = T.both + i * 0.2, a = P(lt, t, t + 0.8), b = P(lt, t + 0.9, t + 1.7); if (a > 0 && a < 1) q.at(s.prC[i].getPointAt(eIO(a))).color(PAL.cyan).show(1); else if (b > 0 && b < 1 && i < 2) q.at(s.prC[i].getPointAt(1 - eIO(b))).color(PAL.lime).show(1); else q.show(0); });
      s.prB.play(P(lt, T.both + 1.2, T.both + 2.0));
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d), T = s.T;
      H.card(1330, 600, 530, { tag: 'PUSH', title: 'Silence: down or cut off?', lines: [['No way to tell which side failed', H.COL.mute]], color: H.COL.red, a: inn(lt, T.q1, 0.6) * (1 - P(lt, T.both - 0.2, T.both + 0.2)), size: 23 });
      H.card(1330, 560, 530, { tag: 'PULL + PUSH', title: 'Each covers a blind spot', lines: [['Pull: health check, easy debug', H.COL.cyan], ['Push: short jobs, cross-site', H.COL.lime], ['Alert on missing data too', H.COL.amber]], color: H.COL.cyan, a: inn(lt, T.both + 0.2, 0.6) * o, size: 23 });
    },
    cues: (K, s) => [[s.T.ag, 'pop', 0.4], [s.T.jp + 0.1, 'packet', 0.6], [s.T.jp + 1.5, 'pass', 0.5], [s.T.s + 0.4, 'deny', 0.6], [s.T.q1, 'tick', 0.4], [s.T.q2, 'tick', 0.4], [s.T.both, 'packet', 0.5]],
  },

  // ───────── 队列缓冲 ─────────
  queue: {
    mood: 'action', stage: 'Keep it safe · Queue as a buffer', portrait: { view: { w: 1150 } },
    build(K) {
      place(K.root, island({ r: 16, seed: 51, tiles: true }), 0, 0, 0);
      const col = place(K.root, radar(PAL.cyan), -12.5, Y, 0); col.aim(Math.PI / 2);
      const db = place(K.root, silo({ r: 2, h: 4.4, color: PAL.indigo }), 11, Y, 0);
      const dbL = place(K.root, label('Time-series DB', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), 11, Y - 0.1, 3.2);
      const tb = place(K.root, tube(10, 1.05, PAL.amber, 1.6), -0.5, Y + 1.9, 0);
      const tbL = place(K.root, label('Message queue · Kafka', amb({ size: 0.66 })), -0.5, Y + 4.4, 0);
      const direct = curve(arcPts([-11.6, Y + 2.4, 0], [9.2, Y + 3, 0], 3.5, 24));
      const dB = beam(arcPts([-11.6, Y + 2.4, 0], [9.2, Y + 3, 0], 3.5, 24), { color: PAL.cyan, r: 0.05, k: 1.0 }); K.root.add(dB.g);
      const iB = beam(arcPts([-11.6, Y + 2.4, 0], [-5.4, Y + 1.9, 0], 1.5, 12), { color: PAL.cyan, r: 0.05, k: 1.0 }); K.root.add(iB.g);
      const oB = beam(arcPts([4.6, Y + 1.9, 0], [9.2, Y + 3, 0], 1.6, 12), { color: PAL.lime, r: 0.05, k: 1.0 }); K.root.add(oB.g);
      const inC = curve(arcPts([-11.6, Y + 2.4, 0], [-5.4, Y + 1.9, 0], 1.5, 12));
      const outC = curve(arcPts([4.6, Y + 1.9, 0], [9.2, Y + 3, 0], 1.6, 12));
      const tD1 = K.say('when the database goes down'), tK = K.say('message queue', -0.4), tD2 = K.say('While the database is down'), tUp = K.say('writing picks up again', 0.2), tCost = K.say('The cost is');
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
      K.cam.set([lerp(-3, 3, p), lerp(11, 10.5, p), lerp(24, 23, p)], [lerp(-0.4, 1.0, p), 2.0, 0], 42);
      K.fx.dof(0.5, 0.26, 2.0);
      const down = (lt > s.tD1 && lt < s.tK + 0.3) || (lt > s.tD2 && lt < s.tUp);
      s.db.color(down ? PAL.red : PAL.indigo); s.db.fill(down ? 0.08 : 0.45 + 0.1 * Math.sin(lt));
      s.db.g.rotation.z = down ? -0.08 + Math.sin(lt * 25) * 0.015 : 0;
      s.dbL.set(down ? 'Time-series DB · down' : 'Time-series DB', down ? '#ffd1d6' : '#e0e1ff').show(1 - P(lt, s.tCost - 0.5, s.tCost - 0.2));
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
      s.pileL.set(`Backlog ${backlog}`).show(lt > s.tD2 + 0.5 && backlog > 2 ? 1 : 0);
      // 消费者
      s.cons.at(carrying ? carrying.x : 6.2, (carrying ? carrying.y - 0.9 : Y), carrying ? carrying.z : 1.6).face(Math.PI / 2).tint(down ? PAL.red : PAL.lime, 0.35).show(lt > s.tK + 0.8 ? 1 : 0);
      K.cam.shake(0.2 * pulse(lt, s.tD1, s.tD1 + 0.8, 0.15));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tCost - 0.2, s.tCost + 0.4)) * fadeOut(lt, d);
      H.card(1330, 680, 530, { tag: 'TRADE-OFF', title: 'One more system to run', lines: [['Gain: decoupled, rides out faults', H.COL.lime], ['Short outage: data late, not lost', H.COL.mute]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 分层保留与降采样 ─────────
  down: {
    mood: 'calm', stage: 'Keep it cheap · Downsample old data',
    build(K) {
      const R = K.root;
      place(R, island({ r: 17, seed: 71, tiles: true }), 0, 0, 0);
      const TR = [[-8, 3.2, -6, '0–7 days · raw', 0.45, PAL.cyan], [0, 1.9, -5, '7–30 days · 1 min', 1.3, PAL.indigo], [8, 0.6, -4, 'After 30 days · 1 hour', 3.2, PAL.pink]];
      const tierG = new THREE.Group(); R.add(tierG);
      const tiers = TR.map(([x, h, z, name, gap, c], i) => {
        const b = mesh(new RoundedBoxGeometry(8, h, 3.2, 2, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); b.position.set(x, h / 2, z); tierG.add(b);
        const e = new THREE.Mesh(new THREE.BoxGeometry(8, 0.06, 0.06), glowMat(c, 1.6)); e.position.set(x, h + 0.02, z + 1.6); tierG.add(e);
        return { x, h, z, gap, c, l: place(R, label(name, { size: 0.58, color: '#ffffff', border: c }), x, Y + h + 2.6 + (i === 1 ? 0.6 : 0), z) };
      });
      const tb = place(R, bars(80));
      // 近 26 小时：最左边一小段，查询几乎都落在这里
      const hot = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 3.1), glowMat(PAL.amber, 1.2, { opacity: 0.7, additive: true })); hot.position.set(-10.9, Y + 3.26, -6); R.add(hot);
      const hotL = tag(R, 'Last 26 h', 'warn', 0.6, -10.9, Y + 6.4, -6);
      const qs = Array.from({ length: 20 }, (_, i) => { const far = i % 7 === 5, u = rnd(i * 5); return { far, x: far ? [-6, 1, 8.5][Math.floor(i / 7)] : -11.6 + u * 1.5, y: far ? [3.2, 1.9, 0.6][Math.floor(i / 7)] : 3.2, z: far ? [-6, -5, -4][Math.floor(i / 7)] : -6 + (rnd(i * 3) - 0.5) * 2, p: place(R, packet(PAL.amber, 0.6)) }; });
      // 例子：六个点，一个尖峰（示意）
      const V6 = [12, 18, 15, 10, 95, 12], HS = 0.05, X6 = (i) => -2.2 + i * 1.25 + (i >= 3 ? 0.7 : 0), Z6 = 6, AV = [15, 39];
      const plat = mesh(new RoundedBoxGeometry(9.6, 0.4, 3, 2, 0.12), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.8 })); plat.position.set(1.4, Y + 0.2, Z6); const platG = new THREE.Group(); platG.add(plat); R.add(platG);
      const six = V6.map((v, i) => { const m = glowMat(PAL.cyan, 1.2, { opacity: 1 }); const b = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1, 0.75), m); b.geometry.translate(0, 0.5, 0); const g = new THREE.Group(); g.add(b); place(R, g, X6(i), Y + 0.4, Z6); return { g, m, v, l: place(R, label(String(v), { size: 0.5, font: MONO, color: '#cff6ff', bg: 'rgba(14,16,44,0.8)' }), X6(i), Y + 0.4 + v * HS + 0.6, Z6) }; });
      const avg = AV.map((v, i) => { const m = glowMat(PAL.amber, 0.95), b = mesh(new RoundedBoxGeometry(2.6, 1, 1.0, 2, 0.1), m); b.geometry.translate(0, 0.5, 0); const g = new THREE.Group(); g.add(b); place(R, g, i ? X6(4) : X6(1), Y + 0.4, Z6); return { g, v, l: place(R, label(`Average ${v}`, { size: 0.64, color: '#ffe7b0', border: PAL.amber }), i ? X6(4) : X6(1), Y + 0.4 + v * HS + 0.9, Z6) }; });
      const mx = new THREE.Group(); { const m = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.1, 1.1), glowMat(PAL.lime, 1.4)); mx.add(m); } place(R, mx, X6(4), Y + 0.4 + 95 * HS, Z6);
      const mxL = tag(R, 'Max 95 ✓', 'ok', 0.64, X6(4), Y + 0.4 + 95 * HS + 0.9, Z6), smL = place(R, label('CPU · every 10 s (example)', { size: 0.5, color: '#cfe9ff', bg: null }), 1.4, Y - 0.3, 8.4);
      const tg = [K.say('within seven days', -0.2), K.say('up to thirty days', -0.2), K.say('after that', -0.2)];
      const T = { q: K.say('About eighty-five percent', -0.3), hot: K.say('somewhere fast', -0.4), six: K.say('It saves money', -0.1), sp: K.say('peak of ninety-five', -0.1), av: K.say('averages out', -0.1), res: K.say('only thirty-nine', -0.1), mx: K.say('store the maximum', -0.4) };
      return { tierG, tiers, tb, hot, hotL, qs, plat: platG, six, avg, mx, mxL, smL, HS, X6, tg, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const [p, q] = camK(lt, [[0, [-9, 14, 17], [-3, 2, -5]], [T.q, [-13, 12, 13], [-6.5, 3, -5]], [s.tg[0] - 0.3, [-9, 13, 17], [-2, 2.5, -5]], [s.tg[2], [0, 14, 19], [1, 2, -4.5]], [T.six - 0.3, [0.5, 14, 19.5], [1, 2, -4]], [T.six + 1.2, [3, 9.5, 21], [3.4, 3, 4.5]], [d, [4, 9.5, 20.6], [3.6, 3, 4.5]]]);
      K.cam.set(p, q, 40); K.fx.dof(0.5, 0.26, 2.0);
      const off = 1 - P(lt, T.six - 0.2, T.six + 0.4);
      const sink = 1 - eIO(P(lt, T.six - 0.3, T.six + 0.7)); s.tierG.position.y = Y; s.tierG.scale.y = Math.max(0.001, sink); s.tierG.visible = sink > 0.01;
      s.tb.clear(); let n = 0;
      s.tiers.forEach((t, i) => {
        const on = i === 0 ? 1 : eOut(P(lt, s.tg[i], s.tg[i] + 0.6)); t.l.show(inn(lt, s.tg[i]) * off);
        // 还没降采样时，每一层都存着原始精度（又密又贵）；轮到它才变粗
        const gap = i === 0 ? t.gap : on > 0 ? t.gap : 0.45, w = on > 0 ? [0.22, 0.6, 1.3][i] : 0.22, kH = i === 0 || on <= 0 ? 1 : on;
        for (let k = 0; sink > 0.02 && k * gap <= 7.6 && n < 80; k++) { const x0 = -3.8 + ((k * gap + lt * 0.4) % 7.6); s.tb.set(n++, t.x + x0, Y + t.h * sink, t.z, w, sink * (0.5 + 1.2 * (0.5 + 0.5 * noise1((k * gap - Math.floor((k * gap + lt * 0.4) / 7.6) * 7.6) * 0.9 + i * 9, i))) * kH, 0.6, on > 0 ? t.c : 0x5c76a8); }
      });
      s.tb.done();
      const hk = eOut(P(lt, T.q, T.q + 0.5)); s.hot.material.opacity = (0.1 + 0.3 * hk + 0.25 * pulse(lt, T.hot, T.hot + 1.4, 0.3)); s.hot.visible = hk > 0.01 && sink > 0.99; s.hotL.show(hk * (1 - P(lt, s.tg[0] - 0.3, s.tg[0])));
      s.qs.forEach((v, i) => { const t0 = T.q + 0.2 + i * 0.17, k = P(lt, t0, t0 + 0.7); if (k <= 0) { v.p.show(0); return; } v.p.set(v.x, Y + v.y + 0.6 + (1 - eIn(k)) * 7, v.z).show(k < 1 ? 1 : 1 - P(lt, t0 + 1.2, t0 + 1.8)); });
      // 六个点 → 两个平均 → 另存最大值
      const pk = eBack(P(lt, T.six - 0.3, T.six + 0.3)); s.plat.visible = pk > 0.02; s.plat.scale.set(1, Math.max(0.01, pk), 1); s.smL.show(inn(lt, T.six + 0.5));
      const mg = eIO(P(lt, T.av, T.av + 0.8)), hi = pulse(lt, T.sp, T.av + 0.9, 0.2);
      s.six.forEach((b, i) => {
        const show = eBack(P(lt, T.six + 0.2 + i * 0.1, T.six + 0.6 + i * 0.1)), cx = i < 3 ? s.X6(1) : s.X6(4), top = b.v * s.HS;
        b.g.position.x = lerp(s.X6(i), cx, mg * 0.35); b.g.visible = show > 0.02; b.g.scale.set(Math.max(0.01, show), Math.max(0.01, top * show), Math.max(0.01, show));
        b.m.opacity = lerp(1, 0.2, mg); b.m.transparent = true; setGlow(b.m, b.v === 95 && lt > T.sp ? PAL.red : PAL.cyan, 1.2 + (b.v === 95 ? 0.8 * hi : 0));
        b.l.g.position.set(b.g.position.x, Y + 0.4 + top + 0.6, 6); b.l.show(show * (1 - mg));
      });
      s.avg.forEach((a, i) => { const k = eBack(P(lt, T.av + 0.4 + i * 0.15, T.av + 1.0 + i * 0.15)); a.g.visible = k > 0.02; a.g.scale.set(Math.max(0.01, k), Math.max(0.01, a.v * s.HS * k), Math.max(0.01, k)); a.l.show(inn(lt, i ? T.res : T.res - 0.3)); });
      const k = eBack(P(lt, T.mx, T.mx + 0.5)); s.mx.visible = k > 0.02; s.mx.scale.set(Math.max(0.01, k), 1, Math.max(0.01, k)); s.mxL.show(inn(lt, T.mx + 0.3));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, o = fadeOut(lt, d), a = inn(lt, T.q + 0.2, 0.6) * (1 - P(lt, s.tg[0] - 0.3, s.tg[0] + 0.1));
      if (a > 0) { H.card(1330, 620, 530, { tag: 'QUERY', title: '~85% read the last 26 h', lines: [['Facebook study of ops queries', H.COL.mute], ''], color: H.COL.amber, a, size: 23 }); H.statBar(1354, 772, 480, 'Last 26 h', 0.85 * eOut(P(lt, T.q + 0.5, T.q + 2.5)), { color: H.COL.amber, a }); }
      H.card(1330, 620, 530, { tag: 'COST', title: '1/360 of the points', lines: [['Every 10 s → every hour', H.COL.mute]], color: H.COL.lime, a: inn(lt, s.tg[2] + 0.6, 0.5) * (1 - P(lt, T.six + 0.2, T.six + 0.6)), size: 23 });
      H.card(1330, 560, 530, { tag: 'DETAIL vs COST', title: 'Averages flatten peaks', lines: [['Peaks matter: store max too', H.COL.lime], ['To re-aggregate: sum and count', H.COL.lime], ['Deleted raw points are gone', H.COL.mute]], color: H.COL.amber, a: inn(lt, T.res + 0.6, 0.6) * o, size: 23 });
    },
    cues: (K, s) => [[s.T.q + 0.8, 'rain', 0.4], ...s.tg.map((t) => [t + 0.2, 'pop', 0.45]), [s.T.sp, 'deny', 0.4], [s.T.av + 0.5, 'clink', 0.6], [s.T.mx, 'coin', 0.6]],
  },

  // ───────── 首领：抖动误报 ─────────
  alert: {
    mood: 'action', stage: 'Alerting · Should we wake someone?',
    build(K) {
      place(K.root, island({ r: 17, seed: 81, top: 0x4a2f4e }), 0, 0, 0);
      const road = mesh(new RoundedBoxGeometry(20, 0.3, 2.4, 2, 0.1), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); road.position.set(-4, Y + 0.15, 0); K.root.add(road);
      const NB = 68, sig = place(K.root, bars(NB));
      const bell = place(K.root, bellTower(), 10, Y, -0.5);
      const segs = Array.from({ length: 5 }, (_, i) => { const m = glowMat(0x445066, 1.0); const holder = new THREE.Group(); holder.rotation.y = Math.PI / 2 - i * (Math.PI * 2 / 5); holder.position.set(10, Y + 0.1, -0.5); K.root.add(holder); const t = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.14, 8, 24, Math.PI * 2 / 5 - 0.12), m); t.rotation.x = -Math.PI / 2; holder.add(t); return m; });
      const st = place(K.root, label('INACTIVE', { size: 0.75, font: MONO, color: '#cff6ff', border: PAL.cyan }), 10, Y + 7.2, -0.5);
      const ding = place(K.root, label('Rings at every blip!', red()), 4.4, Y + 4.4, 0);
      const ok = place(K.root, label('✓ Just a blip · no alert', grn()), 0, Y + 3.6, 1);
      const scale = place(K.root, label('Example: time compressed', { size: 0.5, color: '#c9c8ff', bg: null }), -4, Y - 0.3, 2.4);
      const ev = place(K.root, bit({ color: PAL.red, scale: 1.1 }));
      const evL = place(K.root, label('Alert event', red({ size: 0.6 })), 0, 0, 0);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }), 10, Y + 4, -0.5);
      const tRule = K.say('give the rule a duration', -0.3), tD1 = K.say('Instance one stops'), tR1 = K.say('Back within a minute', 0.2), tD2 = K.say('Still down after five', -0.5), tF = K.say('does it fire', 0.1), tW = K.say('a duration', 0.2), tNz = K.say('every network blip', -0.1);
      // 模拟时钟（分钟）：平时 0.6 分/秒；两次掉线按 1 分钟、5 分钟压缩
      const r0 = 0.6, S1 = tD1 * r0, S1e = S1 + 1, S2 = S1e + (tD2 - tR1) * r0, S2e = S2 + 5;
      const sim = (t) => (t < tD1 ? t * r0 : t < tR1 ? lerp(S1, S1e, P(t, tD1, tR1)) : t < tD2 ? S1e + (t - tR1) * r0 : t < tF ? lerp(S2, S2e, P(t, tD2, tF)) : S2e + (t - tF) * r0);
      const naive = [tNz, tNz + 0.85, tNz + 1.7, tNz + 2.5, tNz + 3.2].filter((t) => t < tRule - 0.4).map((t) => [t * r0, t * r0 + 0.2]);
      const up = (sm) => { if (sm >= S1 && sm < S1e) return 0; if (sm >= S2) return 0; for (const [a, b] of naive) if (sm >= a && sm < b) return 0; return 1; };
      return { sig, NB, bell, segs, st, ding, ok, scale, ev, evL, boom, tRule, tD1, tR1, tD2, tF, tW, tNz, sim, up, naive, r0, S1, S2 };
    },
    update(s, lt, d, K) {
      const win = P(lt, s.tW, s.tW + 1.5);
      K.fx.mood(0xff2244, 0.5 * (1 - win) + 0.08 * Math.sin(lt * 2) * (1 - win));
      const zk = eIO(P(lt, s.tD2 - 0.5, s.tF + 0.5));
      K.cam.set([lerp(2, 5, eIO(P(lt, 0, s.tD2))) + zk * 2.5, lerp(11, 10, zk), lerp(25, 22.5, zk)], [lerp(6, 8.8, zk), 2.8, 0], 40);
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
      if (lt < s.tRule && naiveRing > 0) s.st.set('Ding!', '#ffd1d6');
      s.segs.forEach((m, i) => setGlow(m, fill > i + 0.02 ? col : 0x445066, fill > i ? 2.0 : 0.8));
      const firing = lt >= s.tF ? 1 : 0;
      s.bell.swing(naiveRing * Math.sin(lt * 18) * 0.35 + firing * Math.sin(lt * 14) * 0.3 * (1 - P(lt, s.tF + 3, s.tF + 4)));
      s.bell.lamp(naiveRing > 0 || firing ? PAL.red : state === 'PENDING' ? PAL.amber : PAL.cyan, 2.2).heat(PAL.red, (naiveRing + firing) * 0.5);
      s.ding.show(lt < s.tRule + 0.3 ? pulse(lt, s.tNz + 0.1, s.tRule + 0.3, 0.25) : 0);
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
      H.card(1330, 400, 530, { tag: 'ALERT RULE', title: 'instance_down', lines: [['expr: up == 0', H.COL.ink], ['for: 5m', H.COL.amber]], color: H.COL.amber, a, size: 26 });
    },
  },

  // ───────── 取舍：持续时长设多少 + 合并去重 ─────────
  tune: {
    mood: 'action', stage: 'Trade-off · Sensitive or quiet',
    build(K) {
      const R = K.root;
      place(R, island({ r: 16, seed: 91, tiles: true }), 0, 0, 0);
      place(R, island({ r: 7.5, seed: 93, top: 0x3b4f72, deco: false }), 26, -0.4, 1);
      // 30 分钟的时间线：三次抖动（1、2、1 分钟）+ 一次真故障（示意）
      const X0 = -11, PX = 22 / 30, OUT = [[3, 1], [9, 2], [14.5, 1], [19, 11]], x = (m) => X0 + m * PX;
      road(R, 0, 1, 23, 2.4);
      const NB = 90, sig = place(R, bars(NB));
      const bells = OUT.map(([a, l], i) => { const b = bellTower(); const g = new THREE.Group(); g.add(b.g); g.scale.setScalar(i === 3 ? 0.62 : 0.5); place(R, g, x(a + l / 2) + (i === 3 ? 0.5 : 0), Y, -4); return { b, g }; });
      const bl = OUT.map(([a, l], i) => place(R, label(i === 3 ? 'Real failure' : 'False alarm', i === 3 ? grn({ size: 0.56 }) : red({ size: 0.52 })), x(a + l / 2) + (i === 3 ? 0.5 : 0), Y + (i === 3 ? 5.4 : 4.6), -4));
      const rul = OUT.map(() => { const g = new THREE.Group(), m = glowMat(PAL.amber, 1.7); const b = new THREE.Mesh(new THREE.BoxGeometry(1, 0.16, 0.3), m); b.position.x = 0.5; g.add(b); R.add(g); return { g, m }; });
      const forL = place(R, label('', amb({ size: 0.66, font: MONO })), 0, 0, 0), ax = place(R, label('30 minutes (example)', { size: 0.5, color: '#c9c8ff', bg: null }), 0, Y - 0.3, 3.4);
      // 合并：红色告警 → 漏斗 → 一个电话
      const FX = 22.6, PHX = 29.4, YB = Y - 0.4;
      const fn = place(R, funnel(PAL.amber), FX, YB, 1), fnL = tag(R, 'Alert manager', 'warn', 0.6, FX, YB + 5.8, 1);
      const dup = Array.from({ length: 4 }, () => place(R, bit({ color: PAL.red, scale: 0.9 }))), dupL = tag(R, 'web03 down ×4', 'bad', 0.58, 15.5, Y + 3.6, 1), oneL = tag(R, 'Merged → 1 incident', 'ok', 0.6, FX, YB + 7.0, 1);
      const ph = place(R, phone(), PHX, YB, 2), phL = tag(R, 'On-call phone', 'info', 0.55, PHX, YB - 0.5, 4.2); ph.g.rotation.y = -0.25;
      const ev = place(R, packet(PAL.red, 1.1)), sC = curve(arcPts([FX + 0.4, YB + 2, 1.2], [PHX, YB + 2.2, 2.2], 2.2, 14)), fb = place(R, burst({ color: PAL.red, n: 16, spread: 1.3, up: 1.3 })), fL = tag(R, '✕ Not delivered', 'bad', 0.58, 26, YB + 6.4, 1.6), okL = tag(R, '✓ Delivered on retry', 'ok', 0.6, PHX, YB + 5.2, 2);
      const T = { sh: K.say('Set it short', -0.2), sh2: K.say('small blips wake', -0.2), lg: K.say('Set it long', -0.2), lg2: K.say('you learn of real failures', -0.1), wh: K.say('Ask which hurts more', -0.1), mg: K.say('After it fires', 0), dup: K.say('The same instance', -0.4), one: K.say('is just one incident'), fail: K.say('isn\'t delivered', -0.9), re: K.say('retry', -0.4) };
      const forOf = (t) => keys(t, [[0, 0.5], [T.lg - 0.2, 0.5], [T.lg + 1.6, 10], [T.wh, 10], [T.wh + 1.2, 5]]);   // 规则里的持续时长（分钟）
      return { forOf, x, PX, OUT, sig, NB, bells, bl, rul, forL, ax, fn, fnL, dup, dupL, oneL, ph, phL, ev, sC, fb, fL, okL, FX, YB, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const [p, q] = camK(lt, [[0, [-5, 13, 22], [-1, 1.5, -1]], [T.lg, [0, 13, 22.5], [2, 1.5, -1]], [T.mg - 0.2, [2, 13, 22.5], [3, 1.5, -1]], [T.mg + 1.4, [19, 12, 22], [22, 2, 0.5]], [d, [21, 11.5, 21], [23.5, 2, 0.5]]]);
      K.cam.set(p, q, 40); K.fx.dof(0.5, 0.26, 2.0);
      s.sig.clear();
      for (let i = 0; i < s.NB; i++) { const m = (i + 0.5) * 30 / s.NB, dn = s.OUT.some(([a, l]) => m >= a && m < a + l); s.sig.set(i, s.x(m), Y + 0.3, 1, 0.17, dn ? 0.25 : 1.5, 0.8, dn ? PAL.red : PAL.cyan); }
      s.sig.done();
      const F = s.forOf(lt);
      s.OUT.forEach(([a, l], i) => {
        const on = inn(lt, T.sh - 0.3), full = F <= l, r = s.rul[i]; r.g.visible = on > 0.01; r.g.position.set(s.x(a), Y + 2.2, 1); r.g.scale.set(Math.max(0.02, Math.min(F, l) * s.PX * on), 1, 1); setGlow(r.m, full ? (i === 3 ? PAL.lime : PAL.red) : PAL.amber, 1.7);
        const ring = full && on > 0.9 ? 1 : 0, stop = 1 - P(lt, T.mg - 0.5, T.mg);
        s.bells[i].b.swing(ring * stop * Math.sin(lt * 15 + i) * 0.35).lamp(ring ? (i === 3 ? PAL.lime : PAL.red) : PAL.cyan, ring ? 2.2 : 1.0).heat(i === 3 ? PAL.lime : PAL.red, ring * 0.35);
        s.bl[i].show(ring * stop);
      });
      s.forL.g.position.set(s.x(19) + F * s.PX / 2, Y + 3.2, 1.4); s.forL.set(`Lasts ${F < 1 ? Math.round(F * 60) + ' s' : F.toFixed(F % 1 > 0.05 && F % 1 < 0.95 ? 1 : 0) + ' min'}`).show(inn(lt, T.sh) * (1 - P(lt, T.mg, T.mg + 0.4)));
      s.ax.show(1 - P(lt, T.mg, T.mg + 0.4));
      // 合并去重
      const on2 = inn(lt, T.mg + 0.5); s.fnL.show(on2 * (1 - P(lt, T.one, T.one + 0.3))); s.phL.show(on2); s.ph.set(lt > T.re + 0.9 ? 1 : 0, [PAL.red]).ring(P(lt, T.re + 0.9, T.re + 1.9));
      s.dup.forEach((b, i) => {
        const k = lt - (T.dup + i * 0.32); if (k < 0) { b.show(0); return; }
        const u = eIO(P(k, 0, 1.2)); b.at(lerp(11.5, s.FX, u), lerp(Y, s.YB, u) + hop((k * 2.4) % 1) * 0.35 + eIO(P(k, 0.8, 1.4)) * 4.2, 1 + (i - 1.5) * 0.5 * (1 - u)).face(Math.PI / 2).tint(PAL.red, 0.45).show(1 - P(k, 1.4, 1.7));
      });
      s.dupL.show(pulse(lt, T.dup + 0.2, T.one + 0.4, 0.25)); s.fn.glow(PAL.amber, 1.4 + pulse(lt, T.dup + 1, T.one + 1, 0.2)); s.oneL.show(pulse(lt, T.one, T.fail + 0.4, 0.25));
      const k1 = P(lt, T.fail - 0.4, T.fail + 0.3), k2 = P(lt, T.re + 0.1, T.re + 0.9), idle = lt > T.one + 0.2 && lt < T.fail - 0.4;
      if (idle) s.ev.set(s.FX + 0.4, s.YB + 2 + Math.sin(lt * 5) * 0.1, 1.2).show(eBack(P(lt, T.one + 0.2, T.one + 0.6))); else if (k1 > 0 && k1 < 1) s.ev.at(s.sC.getPointAt(eIO(k1) * 0.55)).show(1); else if (k2 > 0 && k2 < 1) s.ev.at(s.sC.getPointAt(eIO(k2))).show(1); else s.ev.show(0);
      const fp = s.sC.getPointAt(0.55); s.fb.at(fp.x, fp.y, fp.z).play(P(lt, T.fail + 0.3, T.fail + 1.1)); s.fL.show(pulse(lt, T.fail + 0.3, T.re + 0.7, 0.25)); s.okL.show(inn(lt, T.re + 0.95, 0.3));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, a = inn(lt, T.sh + 0.2, 0.5) * (1 - P(lt, T.mg - 0.1, T.mg + 0.3)); if (a <= 0) return;
      const F = s.forOf(lt), bad = s.OUT.slice(0, 3).filter(([, l]) => F <= l).length;
      H.panel(1330, 645, 530, 215, { accent: H.COL.amber, a });
      H.txt('SENSITIVITY', 1354, 681, { size: 19, weight: 800, f: H.DISP, color: H.COL.amber, ls: 3, a });
      H.statBar(1354, 737, 400, 'False alarm', bad / 3, { color: H.COL.red, a }); H.txt(`${bad}`, 1836, 737, { size: 24, align: 'right', color: bad ? H.COL.red : H.COL.lime, a });
      H.statBar(1354, 789, 360, 'Delay', F / 10, { color: H.COL.amber, a }); H.txt(F < 1 ? `${Math.round(F * 60)} s` : `${Math.round(F)} min`, 1836, 789, { size: 24, align: 'right', color: H.COL.amber, a });
      H.txt('Same 30 minutes, example data', 1354, 839, { size: 22, weight: 600, color: H.COL.mute, a });
    },
    cues: (K, s) => [[s.T.sh + 0.2, 'deny', 0.5], [s.T.sh + 0.7, 'deny', 0.4], [s.T.lg, 'ff', 0.5], [s.T.wh, 'select', 0.5], ...[0, 1, 2, 3].map((i) => [s.T.dup + i * 0.32, 'tick', 0.4]), [s.T.one, 'pop', 0.6], [s.T.fail + 0.3, 'deny', 0.6], [s.T.re + 0.9, 'pass', 0.6]],
  },

  // ───────── 成功要分层看 ─────────
  levels: {
    mood: 'calm', stage: 'One last trap · Which success?',
    build(K) {
      const R = K.root;
      place(R, island({ r: 16, seed: 35, tiles: true }), 0, 0, 0);
      const SC = [PAL.cyan, PAL.indigo, PAL.amber, PAL.lime], NAME = ['Accepted', 'Delivered', 'Shown', 'Opened'], N = [12, 10, 7, 3], N2 = [12, 2, 1, 0];
      const steps = SC.map((c, k) => {
        const h = 0.6 + k * 1.1, x = -9.5 + k * 4.8, g = new THREE.Group(); place(R, g, x, Y, 0);
        const m = mesh(new RoundedBoxGeometry(4.3, h, 4.0, 3, 0.15), mat(0x2a2b58, { rough: 0.95, clearcoat: 0 })); m.position.y = h / 2; g.add(m);
        const em = glowMat(c, 1.6);
        for (const [sx, sz, lw, ld] of [[0, 2, 4.3, 0.08], [0, -2, 4.3, 0.08], [2.15, 0, 0.08, 4], [-2.15, 0, 0.08, 4]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, h + 0.02, sz); g.add(e); }
        return { g, h, x, em, c, nl: place(R, label(NAME[k], { size: 0.7, color: '#ffffff', border: c }), x, Y + h * 0.45, 2.6), cl: place(R, label('', { size: 0.64, color: '#ffffff', bg: 'rgba(14,16,44,0.85)' }), x, Y + h + 2.4, -0.4) };
      });
      const T = [K.say('Accepted, delivered', -0.1), K.say('delivered, shown', -0.1), K.say('shown, and', -0.1), K.say('opened are four', -0.1)];
      const bits = Array.from({ length: 12 }, () => place(R, bit({ color: PAL.cyan, scale: 0.72 })));
      const scr = holo(6.4, 3.0, { px: 110, color: PAL.lime }); place(R, scr, -8.4, Y + 5.0, -5.5);
      scr.draw(1, (x, w, h) => { x.fillStyle = 'rgba(8,20,30,0.92)'; x.fillRect(0, 0, w, h); x.textAlign = 'center'; x.fillStyle = '#b9b7e6'; x.font = '700 54px "PingFang SC",sans-serif'; x.fillText('Sent OK', w / 2, 100); x.fillStyle = '#9dff6a'; x.font = '800 150px "SF Mono",Menlo,monospace'; x.fillText('100%', w / 2, 262); });
      for (const sx of [-2.4, 2.4]) { const p = mesh(new THREE.CylinderGeometry(0.1, 0.12, 4.2, 8), mat(0x2b2846, { metal: 0.5 })); p.position.set(-8.4 + sx, Y + 2, -5.6); R.add(p); }
      const ph = place(R, phone(), 8.6, Y, 6.6), phL = tag(R, 'User\'s phone · silent', 'bad', 0.6, 8.6, Y + 4.6, 6.6); ph.g.rotation.y = -0.2;
      const only = tag(R, 'Only the third party took it', 'warn', 0.62, -9.5, Y + 4.1, 1.2), dropL = tag(R, 'Dropped at this layer', 'bad', 0.68, steps[1].x, Y + steps[1].h + 2.3, 0.6);
      return { steps, T, N, N2, bits, scr, ph, phL, only, dropL, tScr: K.say('The dashboard says', -0.3), tIn: K.say('sent successfully', -0.3), t3: K.say('But that only means'), tOnly: K.say('Watch only the first', -0.1), tPh: K.say('stays silent', -0.7), tSplit: K.say('So count each layer', -0.1), tDrop: K.say('look where it drops', -0.1) };
    },
    update(s, lt, d, K) {
      const [p, q] = camK(lt, [[0, [-10, 10, 21], [-8, 3.8, -1]], [s.t3 + 0.6, [-7, 10.5, 22], [-6.4, 3.6, -1]], [s.T[2], [-1, 11.5, 25.5], [-1.2, 3.0, 0]], [s.tSplit, [0, 11.5, 26.5], [-0.8, 2.8, 0]], [d, [1, 11.5, 26.5], [-0.6, 2.8, 0]]]);
      K.cam.set(p, q, 40); K.fx.dof(0.5, 0.26, 2.0);
      const gp = (k, j) => V(s.steps[k].x + ((j % 4) - 1.5) * 0.92, Y + s.steps[k].h, (Math.floor(j / 4) - 1) * 1.15);
      const dk = P(lt, s.tDrop, s.tDrop + 0.7), dropped = lt > s.tDrop;
      s.bits.forEach((b, j) => {
        const t0 = s.tIn + j * 0.07, kd = P(lt, t0, t0 + 0.7); if (lt < t0) { b.show(0); return; }
        let pos = gp(0, j).add(V(0, (1 - eIn(kd)) * 8, 0)), lvl = 0;
        for (let k = 1; k < 4; k++) {
          if (j >= s.N[k]) break;
          const tk = s.T[k] + j * 0.04, hk = P(lt, tk, tk + 0.5); if (hk <= 0) break;
          pos = gp(k - 1, j).lerp(gp(k, j), eIO(hk)).add(V(0, hop(hk) * 2.0, 0)); lvl = hk >= 1 ? k : k - 1;
        }
        // 某一层突然掉下去：原本能走到后面的，都退回第一层，变灰
        const keep = s.N2.filter((n) => j < n).length - 1, fall = dropped && lvl > keep;
        if (fall) pos = pos.clone().lerp(gp(keep, j), eIO(dk)).add(V(0, hop(dk) * 1.5, 0));
        const max = s.N.filter((n) => j < n).length - 1, stuck = fall || (lvl === max && max < 3 && lt > s.T[Math.min(3, max + 1)] + 0.4);
        b.at(pos.x, pos.y, pos.z).face(0.25).tint(stuck ? 0x7a7a9c : lvl === 3 ? PAL.lime : PAL.cyan, stuck ? 0.12 : 0.4).show(1);
      });
      s.steps.forEach((st, k) => {
        const red1 = k === 1 && dropped; setGlow(st.em, red1 ? PAL.red : st.c, (lt > s.T[k] ? 1.8 + 0.8 * pulse(lt, s.T[k], s.T[k] + 0.9, 0.2) : 0.5) + (red1 ? 0.6 * Math.sin(lt * 8) : 0));
        st.nl.show(inn(lt, k ? s.T[k] - 0.3 : s.t3)); st.cl.set(`${dk > 0.5 ? s.N2[k] : s.N[k]}`, dropped && k ? '#ffb3bd' : '#ffffff').show(inn(lt, s.T[k] + 0.4) * (k === 1 ? 1 - P(lt, s.tDrop - 0.1, s.tDrop + 0.1) : 1));
      });
      const sk = eBack(P(lt, s.tScr - 0.4, s.tScr + 0.2)); s.scr.g.visible = sk > 0.02; s.scr.g.scale.setScalar(Math.max(0.01, sk * (1 + 0.08 * pulse(lt, s.tOnly, s.tPh, 0.3)))); 
      s.only.show(pulse(lt, s.t3 + 0.3, s.T[0] + 0.1, 0.25));
      s.ph.set(0).ring(0); s.phL.show(pulse(lt, s.tPh, s.tDrop + 0.4, 0.25)); s.dropL.show(eBack(P(lt, s.tDrop + 0.3, s.tDrop + 0.8)) * fadeOut(lt, d));
    },
    hud(s, lt, d, H, K) {
      const a = inn(lt, s.tSplit, 0.5) * fadeOut(lt, d); if (a <= 0) return;
      const dk = eIO(P(lt, s.tDrop, s.tDrop + 0.7)), n = ['Accepted', 'Delivered', 'Shown', 'Opened'], cs = [H.COL.cyan, H.COL.indigo, H.COL.amber, H.COL.lime];
      H.panel(1380, 200, 480, 270, { accent: dk > 0.5 ? H.COL.red : H.COL.cyan, a });
      H.txt('FUNNEL · PER LAYER (example)', 1404, 238, { size: 19, weight: 800, f: H.DISP, color: H.COL.cyan, ls: 2, a });
      n.forEach((t, i) => { const v = lerp(s.N[i], s.N2[i], dk); H.statBar(1404, 288 + i * 48, 360, t, v / 12, { color: i && dk > 0.5 ? H.COL.red : cs[i], a }); H.txt(`${Math.round(v)}`, 1836, 288 + i * 48, { size: 24, f: H.MONO, align: 'right', color: i && dk > 0.5 ? H.COL.red : H.COL.ink, a }); });
    },
    cues: (K, s) => [[s.tScr, 'chime', 0.5], [s.t3, 'tick', 0.5], ...s.T.slice(1).map((t) => [t + 0.3, 'jump', 0.45]), [s.tPh, 'deny', 0.5], [s.tDrop + 0.2, 'drop', 0.7]],
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const a = archipelago(K.root);
      K.meta.stars[0].at = K.say('keep label values limited', -0.3); K.meta.stars[1].at = K.say('queue first, then store', -0.3); K.meta.stars[2].at = K.say('wake people only when it lasts', -0.3);
      return { ...a };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(30, 10, p), lerp(24, 32, p), lerp(46, 58, p)], [0, lerp(2, 4, p), 0], 36);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      runArchipelago(s, lt);
      s.bt.lamp(PAL.lime).swing(Math.sin(lt * 3) * 0.12); s.sl.fill(0.7);
      s.names.forEach((n) => n.show(0));
    },
  },
};

// ───────── 沿用旧场景的音效节拍 ─────────
scenes.title.cues = (K, s) => s.tN.map((t) => [t + 0.2, 'pop', 0.4]);
scenes.queue.cues = (K, s) => [[s.tD1, 'impact', 0.8], [s.tK, 'rise', 0.7], [s.tD2, 'impact', 0.6], [s.tUp, 'chime', 0.6], [s.tUp + 0.2, 'ff', 0.6]];
scenes.alert.cues = (K, s) => [...s.naive.map(([a]) => [a / s.r0, 'deny', 0.6]), [s.tD1, 'tick', 0.6], [s.tR1, 'pass', 0.6], [s.tD2, 'tick', 0.6], [s.tF, 'impact', 0.9]];
