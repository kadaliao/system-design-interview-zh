// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 22 课 · 设计一个系统「从一句需求，到一张蓝图」（系列最后一课）
// 复用：闯关动画 ch03（rush / ask / assume / blueprint / flows / fanout 的布景与动作）、ch02 qps 的钟面。
// 统一改动：蓝图、走读写、工具、深挖、故障五个场景共用同一座「蓝图岛」site()，布局从头到尾不变；
// title / end 的 21 座小岛群、estimate 的等比柱子、tools、evolve 的岔路、fail 为新做。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, coin, tank, silo, ring, halo, mesh, mat, glowMat, setGlow, place, tree, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { worker, belt, phone, slab, packet, gauge, tag, restyle, camK, arc, inn, fadeOut } from '../lib/props.js';

export const meta = {
  no: 22, title: 'Designing a System', en: 'Designing a System', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'From one request to a blueprint',
  objectives: ['Ask, then write assumptions down', 'Draw the data flow, walk it through', 'Dig deep; plan change and failure'],
  stars: [{ word: 'Ask, then design', sub: 'Put assumptions in the design doc' }, { word: 'Dig where it jams', sub: 'Draw arrows, estimate the scale' }, { word: 'Say when to change', sub: 'Plan for failure and recovery' }],
  events: [
    { type: 'problem', text: 'Jumping to a solution', at: ['rush', 'This is the most common mistake', -0.1] },
    { type: 'point', text: 'Ask the right questions', at: ['ask', 'Then we don\'t need a recommender', 0.2] },
    { type: 'solved', text: 'Ask what would change the design', at: ['ask', 'Then we need object storage', 0.3] },
    { type: 'point', text: 'Design document', at: ['assume', 'in a design document', 0.3] },
    { type: 'objective', idx: 0, at: ['assume', 'vEnd', 0.2] },
    { type: 'point', text: 'Fan-out is heaviest', at: ['estimate', 'the heaviest work', 0.5] },
    { type: 'objective', idx: 1, at: ['flows', 'vEnd', 0.2] },
    { type: 'warn', text: 'Don\'t use every tool', at: ['tools', 'But don\'t use all twenty-one', 0.1] },
    { type: 'warn', text: 'Fan-out backlog', at: ['deep', 'The peak brings thirty thousand', 0.1] },
    { type: 'point', text: 'Decision: push for everyone', at: ['deep', 'push for everyone is enough', 0.3] },
    { type: 'point', text: 'When to upgrade', at: ['evolve', 'Until then', 0.2] },
    { type: 'point', text: 'Recovery plan', at: ['fail', 'rehearse recovery', 0.1] },
    { type: 'objective', idx: 2, at: ['fail', 'vEnd', 0.3] },
  ],
};

const Y = 1.2; // 岛面高度
const TAU = Math.PI * 2;
const bump = (o, k) => { o.g.visible = k > 0.02; o.g.scale.set(1, Math.max(0.01, k), 1); };
/** 标签左对齐用：量出文字像素宽，再按镜头距离换算成世界宽度 */
const mctx = document.createElement('canvas').getContext('2d');
const textPx = (s, size) => { mctx.font = `700 ${Math.round(size * 40)}px ${SANS}`; return mctx.measureText(s).width; };

// ───────── 角色与小道具 ─────────
/** 业务方 / 产品经理：戴圆帽的靛蓝小精灵 */
function biz(scale = 1.5) {
  const b = bit({ color: PAL.indigo, scale });
  const hat = new THREE.Group(); hat.position.y = 0.9; b.g.add(hat);
  hat.add(mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.06, 28), mat(0x2b2350, { rough: 0.5 })));
  const top = mesh(new THREE.CylinderGeometry(0.28, 0.33, 0.28, 24), mat(0x2b2350, { rough: 0.5 })); top.position.y = 0.16; hat.add(top);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.335, 0.34, 0.08, 24, 1, true), glowMat(PAL.amber, 1.8)); band.position.y = 0.07; hat.add(band);
  return b;
}
/** 大 V：头顶皇冠的琥珀精灵（ch03 celeb） */
function celeb(scale = 1.5) {
  const b = bit({ color: PAL.amber, scale });
  const cr = new THREE.Group(); cr.position.y = 1.02; b.g.add(cr); const cm = glowMat(PAL.amber, 2.4);
  cr.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.12, 20, 1, true), cm));
  for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 4), cm); const a = k / 5 * TAU; sp.position.set(Math.cos(a) * 0.3, 0.18, Math.sin(a) * 0.3); cr.add(sp); }
  return b;
}
/** 实心块（带发光棱），材质独立，便于染色（ch03 block） */
function block(w, h, d, col) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color: 0x2a2c5c, roughness: 0.35, clearcoat: 0.9, emissive: col, emissiveIntensity: 0.35 });
  g.add(mesh(new RoundedBoxGeometry(w, h, d, 3, 0.16), m));
  const em = glowMat(col, 1.8); const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.1, d + 0.04), em); band.position.y = h / 2 - 0.25; g.add(band);
  return { g, m, em, tint(c, k = 0.35) { m.emissive.set(c); m.emissiveIntensity = k; setGlow(em, c, 1.8); } };
}
/** 立着的钟面（ch02 clockFace） */
function clockFace(r = 2) {
  const g = new THREE.Group();
  const disc = mesh(new THREE.CylinderGeometry(r, r, 0.35, 48), mat(0x23244a, { rough: 0.4, clearcoat: 0.8 })); disc.rotation.x = Math.PI / 2; g.add(disc);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 8, 64), glowMat(PAL.cyan, 2.2)); rim.position.z = 0.18; g.add(rim);
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; const t = new THREE.Mesh(new THREE.BoxGeometry(0.06, i % 6 ? 0.18 : 0.36, 0.02), glowMat(0xffffff, 1.1)); t.position.set(Math.sin(a) * (r - 0.3), Math.cos(a) * (r - 0.3), 0.19); t.rotation.z = -a; g.add(t); }
  const hand = new THREE.Group(); const hb = new THREE.Mesh(new THREE.BoxGeometry(0.1, r - 0.4, 0.04), glowMat(PAL.amber, 2.4)); hb.position.y = (r - 0.4) / 2; hand.add(hb); hand.position.z = 0.22; g.add(hand);
  const post = mesh(new THREE.CylinderGeometry(0.15, 0.22, 2.4, 8), mat(0x2b2846, { metal: 0.5, rough: 0.4 })); post.position.y = -r - 0.9; g.add(post);
  return { g, rim, hand(a) { hand.rotation.z = -a; } };
}
/** 监控屏：立式屏幕 + 柱状曲线；set(fn, color)：第 i 根柱子的高度 0–1 */
function monitor() {
  const g = new THREE.Group();
  for (const sx of [-1, 1]) { const l = mesh(new THREE.CylinderGeometry(0.1, 0.14, 1.6, 8), mat(0x2b2846, { metal: 0.5, rough: 0.4 })); l.position.set(sx * 1.5, 0.8, 0); g.add(l); }
  const fr = mesh(new RoundedBoxGeometry(4.6, 2.9, 0.35, 3, 0.16), mat(0x2e2b5e, { rough: 0.4, clearcoat: 0.8 })); fr.position.y = 2.9; g.add(fr);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.5), new THREE.MeshBasicMaterial({ color: 0x0d1030 })); face.position.set(0, 2.9, 0.18); g.add(face);
  const bars = Array.from({ length: 10 }, (_, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 1), glowMat(PAL.cyan, 1.5)); m.position.set(-1.8 + i * 0.4, 2.9, 0.2); g.add(m); return m; });
  const line = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 0.05), glowMat(PAL.amber, 1.8)); line.position.set(0, 3.35, 0.21); g.add(line);
  return { g, set(fn, c = PAL.cyan) { bars.forEach((b, i) => { const v = clamp(fn(i), 0.04, 1) * 2.2; b.scale.y = v; b.position.y = 1.78 + v / 2; setGlow(b.material, v > 1.6 ? c : PAL.cyan, 1.5); }); } };
}

// ───────── 架构之城：21 座小岛围着一座主岛（片头 / 通关） ─────────
const KIND = ['tower', 'clock', 'silo', 'belt', 'gate', 'silo2', 'silo3', 'rings', 'crates', 'coins', 'gate', 'coin', 'silo2', 'belt', 'tank', 'tower', 'fan', 'phone', 'crates', 'trees', 'screen'];
const IC = [PAL.cyan, PAL.amber, PAL.indigo, PAL.lime, PAL.pink];
const isleAt = (i) => { const a = (i / 21) * TAU + 0.15, r = i % 2 ? 25 : 18.5; return [Math.cos(a) * r, -0.6 + (rnd(i + 40) - 0.5) * 2.4, Math.sin(a) * r]; };
function isle(root, i) {
  const g = new THREE.Group(), c = IC[i % 5], p = isleAt(i);
  const top = mesh(new THREE.CylinderGeometry(2.3, 2.2, 0.5, 36), mat(0x2c5e58, { rough: 0.85, clearcoat: 0.05 })); top.position.y = 0.25; g.add(top);
  const rk = mesh(new THREE.ConeGeometry(2.1, 3.2, 8), mat(0x332a55, { rough: 0.9, flat: true, clearcoat: 0 }), false); rk.rotation.x = Math.PI; rk.position.y = -1.6; g.add(rk);
  const rm = glowMat(c, 1.2); const rim = new THREE.Mesh(new THREE.TorusGeometry(2.28, 0.05, 6, 48), rm); rim.rotation.x = Math.PI / 2; rim.position.y = 0.4; g.add(rim);
  const k = KIND[i], put = (o, x = 0, z = 0, s = 1) => { place(g, o, x, 0.5, z); (o.g || o).scale.setScalar(s); return o; };
  if (k === 'tower') put(tower({ w: 1.5, d: 1.5, h: 2.6, seed: 200 + i, color: 0x3b3f82 }));
  if (k === 'clock') { const ck = put(clockFace(1), 0, 0, 1); ck.g.position.y = 2.2; ck.hand(1.2); }
  if (k === 'silo') put(silo({ r: 0.9, h: 2, color: PAL.amber, layers: 2 }));
  if (k === 'silo2') { put(silo({ r: 0.7, h: 1.8, color: PAL.indigo, layers: 2 }), -0.8); put(silo({ r: 0.7, h: 1.8, color: PAL.indigo, layers: 2 }), 0.9, 0.3); }
  if (k === 'silo3') [PAL.cyan, PAL.indigo, PAL.amber].forEach((cc, j) => put(silo({ r: 0.5, h: 1.4, color: cc, layers: 2 }), -1.2 + j * 1.2, (j % 2) * 0.5));
  if (k === 'belt') put(belt(3, c), -1.5).flow(i);
  if (k === 'gate') put(gate({ w: 2, h: 1.8, color: c, bars: 3 })).lamp(PAL.lime);
  if (k === 'rings') [0, 1, 2].forEach((j) => put(bit({ color: [PAL.cyan, PAL.lime, PAL.amber][j], scale: 0.9 }), Math.cos(j * 2.1) * 1.1, Math.sin(j * 2.1) * 1.1));
  if (k === 'crates') [[-0.6, 0], [0.6, 0], [0, 0.9]].forEach(([x, z], j) => { const b = block(1, 0.9, 1, IC[(i + j) % 5]); put(b, x, z); b.g.position.y = 0.95; });
  if (k === 'coins' || k === 'coin') (k === 'coin' ? [0] : [-0.9, 0, 0.9]).forEach((x) => { const cc = put(coin(), x, 0, 1.5); cc.g.position.y = 1.4; });
  if (k === 'tank') put(tank({ r: 1, h: 1.8, color: c }));
  if (k === 'fan') { put(bit({ color: PAL.amber, scale: 1 })); for (let j = 0; j < 6; j++) put(bit({ color: PAL.cyan, scale: 0.45 }), Math.cos(j * 1.05) * 1.5, Math.sin(j * 1.05) * 1.5); }
  if (k === 'phone') put(phone(), 0, 0, 0.7).set(3);
  if (k === 'trees') [[-0.8, 0, 1], [0.7, 0.4, 0.8], [0, -0.8, 1.2]].forEach(([x, z, s], j) => put(tree(s, j), x, z));
  if (k === 'screen') put(monitor(), 0, 0, 0.6).set((j) => 0.3 + 0.5 * rnd(j + 3));
  place(root, g, ...p);
  return { g, p, c, bob(lt) { g.position.y = p[1] + Math.sin(lt * 0.9 + i) * 0.18; }, glow(v) { setGlow(rm, c, 0.5 + 2 * v); } };
}
function realm(K) {
  place(K.root, island({ r: 9, seed: 22, tiles: true, top: 0x2a4a64, deco: false }), 0, 0, 0);
  const isles = KIND.map((_, i) => isle(K.root, i));
  const links = isles.map(({ p, c }) => {
    const d = Math.hypot(p[0], p[2]), u = [p[0] / d, p[2] / d];
    const b = beam([[p[0] - u[0] * 2.4, p[1] + 0.6, p[2] - u[1] * 2.4], [u[0] * (d + 8.6) / 2, 2.6, u[1] * (d + 8.6) / 2], [u[0] * 8.6, Y + 0.1, u[1] * 8.6]], { color: c, r: 0.07, k: 1.6, dash: 5, segs: 40 });
    K.root.add(b.g); return b;
  });
  return { isles, links };
}

// ───────── 共用布局：蓝图岛 ─────────
const N = { cli: [-12.6, 2.6], api: [-7, 2.6], db: [-2.4, -7.2], q: [-2.5, -0.5], wk: [8.6, -0.4], cache: [4.4, 7.4], cdn: [-7.6, 9.6] };
const WK = [[8.8, -2.4], [8.8, 0.8], [8.8, 4.0]];
const H0 = Y + 0.45, QL = 7.2; // 光路高度 / 队列长度
const PATH = {
  w1: [[-11.4, H0, 2.6], [-9.6, H0, 2.6], [-8, H0, 2.6]],
  w2: [[-6.4, H0, 1.6], [-5.2, H0, -2], [-3.9, H0, -5.6]],
  w3: [[-5.9, H0, 2.6], [-4.4, H0, 1.2], [-2.7, H0 + 0.1, -0.4]],
  w4: [[4.9, H0, -0.5], [6.2, H0, -0.6], [7.6, H0, -0.8]],
  w5: [[8.2, H0, 2.2], [7.2, H0, 4.6], [5.9, H0, 6.4]],
  r1: [[-6.2, H0, 4], [-3.4, H0, 6.8], [0, H0, 7.8], [2.9, H0, 7.6]],
  r2: [[-4.2, H0, -7.2], [-7.4, H0, -3.4], [-7.6, H0, 1]],
  r3: [[-8.8, H0, 9.4], [-11.2, H0, 7.8], [-12.5, H0, 4.6]],
};
const PC = { w1: PAL.lime, w2: PAL.lime, w3: PAL.amber, w4: PAL.amber, w5: PAL.amber, r1: PAL.cyan, r2: PAL.cyan, r3: PAL.cyan };
function site(K) {
  place(K.root, island({ r: 17, seed: 14, tiles: true, top: 0x2a4a64 }), 0, 0, 0);
  const ph = place(K.root, phone(), N.cli[0], Y, N.cli[1]); ph.g.rotation.y = 0.3; ph.set(3, [PAL.lime, PAL.cyan, PAL.cyan]);
  const api = place(K.root, gate({ w: 3.4, h: 3.4, color: PAL.cyan }), N.api[0], Y, N.api[1]); api.g.rotation.y = Math.PI / 2;
  const db = place(K.root, silo({ r: 1.6, h: 3.4, color: PAL.indigo }), N.db[0], Y, N.db[1]);
  const q = place(K.root, belt(QL, PAL.amber), N.q[0], Y, N.q[1]);
  const wk = WK.map(([x, z]) => { const w = place(K.root, worker(PAL.cyan), x, Y, z); w.inner.scale.setScalar(1.35); return w; });
  const cache = place(K.root, silo({ r: 1.4, h: 2.4, color: PAL.amber, layers: 2 }), N.cache[0], Y, N.cache[1]);
  const cdn = place(K.root, tank({ r: 1.1, h: 1.9, color: PAL.cyan }), N.cdn[0], Y, N.cdn[1]);
  const pics = [0, 1, 2].map((i) => { const b = block(0.7, 0.5, 0.7, [PAL.cyan, PAL.pink, PAL.lime][i]); cdn.g.add(b.g); b.g.position.set(Math.cos(i * 2.1) * 0.45, 0.7 + (i === 2 ? 0.5 : 0), Math.sin(i * 2.1) * 0.45); return b; });
  const T = (txt, st, p, y, s = 0.6, dx = 0, dz = 0) => tag(K.root, txt, st, s, p[0] + dx, Y + y, p[1] + dz);
  const L = { cli: T('Client', 'name', N.cli, 4.6), api: T('API', 'name', N.api, 5.3), db: T('Database', 'name', N.db, 4.8), q: T('Queue', 'name', N.q, 1.9, 0.6, QL / 2), wk: T('Workers', 'name', WK[0], 4.7), cache: T('Feed cache', 'name', N.cache, 3.7), cdn: T('CDN · media', 'name', N.cdn, 3.0) };
  const A = {}; for (const k in PATH) { A[k] = beam(PATH[k], { color: PC[k], r: 0.1, k: 1.7, dash: 8, segs: 80 }); K.root.add(A[k].g); }
  const S = { ph, api, db, q, wk, cache, cdn, pics, L, A };
  /** 每帧先把全部常驻物体设回默认，再由场景覆盖 */
  S.base = (lt, { labels = 1, nw = 2 } = {}) => {
    ph.g.visible = true; ph.set(3, [PAL.lime, PAL.cyan, PAL.cyan]);
    for (const o of [ph, api, db, q, cache, cdn]) { o.g.visible = true; o.g.scale.set(1, 1, 1); }
    api.open(0.15).lamp(PAL.cyan); db.fill(0.45).color(PAL.indigo); cache.fill(0.5).color(PAL.amber); q.flow(lt, 0.9).color(PAL.amber, 1.3);
    wk.forEach((w, i) => { w.show(i < nw ? 1 : 0); w.work(lt + i, 0.5); w.visor(PAL.cyan); w.inner.rotation.z = 0; w.inner.position.y = 0; });
    for (const k in L) L[k].show(labels);
    for (const k in A) A[k].draw(1).flow(lt * 0.8).color(PC[k], 1.5);
  };
  return S;
}
const along = (b, u, y = 0.35) => { const q = b.at(u); return [q.x, q.y + y, q.z]; };

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const R = realm(K);
      const ghosts = [[-4, 1], [0, -3], [3.6, 2], [0, 4]].map(([x, z], i) => place(K.root, ring(1.4, { color: [PAL.cyan, PAL.indigo, PAL.amber, PAL.lime][i], w: 0.1, k: 1.3 }), x, Y + 0.03, z));
      const pl = place(K.root, bit({ color: PAL.cyan, scale: 1.8 }));
      return { R, ghosts, pl };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(6, -4, p), lerp(34, 28, p), lerp(66, 60, p)], [lerp(-15, -13, p), 0, lerp(2, 1, p)], 32);
      K.fx.dof(0.5, 0.3, 1.8);
      s.R.isles.forEach((o, i) => { o.bob(lt); o.glow(0.35 + 0.65 * Math.max(0, Math.sin(lt * 1.5 - i * 0.6))); });
      s.R.links.forEach((b, i) => b.draw(0.35 * eOut(P(lt, 3.5 + i * 0.12, 5 + i * 0.12))).flow(lt));
      s.ghosts.forEach((g, i) => g.show(0.9 + 0.1 * Math.sin(lt * 3 + i)));
      s.pl.at(0, Y + hop((lt * 1.3) % 1) * 0.6, 0.6).face(Math.sin(lt * 0.7) * 1.2).show(1);
    },
  },

  // ───────── 首领：过早给方案（ch03 rush） ─────────
  rush: {
    mood: 'action', stage: 'Start · One vague request',
    build(K) {
      place(K.root, island({ r: 13, seed: 9, tiles: true, top: 0x2a4a64 }), 0, 0, 0);
      const pad = place(K.root, ring(2.6, { color: PAL.cyan, w: 0.12, k: 1.6 }), 0, Y + 0.02, 0);
      const names = [['Kafka', PAL.indigo], ['Redis', PAL.pink], ['Microservices ×10', PAL.cyan], ['Recommender', PAL.amber]];
      const tB = [K.say('Kafka', -0.4), K.say('Redis', -0.3), K.say('ten microservices', -0.2), K.say('plus a recommender', 0)];
      const B = names.map(([n, c], i) => ({ b: place(K.root, block(3.8 - i * 0.3, 1.35, 2.8 - i * 0.2, c)), l: place(K.root, label(n, { size: 0.64, color: '#ffffff', border: c, font: n.match(/^[A-Z]/) ? MONO : SANS })), col: c }));
      const ms = new THREE.Group(); B[2].b.g.add(ms);
      for (let k = 0; k < 10; k++) { const c = mesh(new RoundedBoxGeometry(0.4, 0.3, 0.4, 2, 0.08), mat(0x2f4f7a, { emissive: PAL.cyan, ei: 0.5 })); c.position.set(-1.2 + (k % 5) * 0.6, 0, k < 5 ? 1.25 : -1.25); ms.add(c); }
      const pl = place(K.root, bit({ color: PAL.cyan, scale: 1.3 })), pm = place(K.root, biz(1.6));
      const lq = tag(K.root, 'PM: we need a news feed', 'name', 0.64, 6.6, Y + 3.5, 1.6);
      const lreal = tag(K.root, 'Only wanted: friends\' posts by time', 'warn', 0.68, 6.6, Y + 3.5, 1.6);
      const lwhy = place(K.root, label('？！', { size: 0.8, bg: null }));
      const lx = tag(K.root, '✕ Need never clarified', 'bad', 0.8);
      const fx = B.map((_, i) => place(K.root, burst({ color: PAL.red, n: 18, size: 0.14, spread: 2.2, up: 2, seed: 20 + i })));
      const fall = B.map((_, i) => ({ dx: (i % 2 ? 1 : -1) * (2.6 + i * 1.1) + 0.6, dz: 1.5 + rnd(i * 5) * 3, vy: 2 + rnd(i) * 2, rot: (rnd(i + 3) - 0.5) * 5, dly: (3 - i) * 0.08 }));
      return { pad, B, pl, pm, lq, lreal, lwhy, lx, fx, tB, fall, tFind: K.say('they only wanted', -0.2), tFall: K.say('the higher the tower', 0.4), tBoss: K.say('This is the most common mistake') };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.4 * P(lt, s.tBoss - 0.5, s.tBoss + 0.8) + 0.15 * P(lt, s.tFind, s.tFall));
      const up = eIO(P(lt, 1, s.tB[3] + 1)), out = eIO(P(lt, s.tFall + 0.4, s.tFall + 2.0));
      K.cam.set([lerp(8, 10, up), lerp(7.5, 11, up) + out, lerp(19, 22, up) + out * 2], [1.8, lerp(Y + 2.2, Y + 3.4, up) - out * 1.4, 0.5], 36);
      K.fx.dof(0.5, 0.26, 2.0);
      K.cam.shake(0.35 * pulse(lt, s.tFall + 0.5, s.tFall + 1.6, 0.15));
      K.fx.flash(1, 0.15, 0.25, 0.22 * pulse(lt, s.tFall + 0.6, s.tFall + 1.0, 0.1));
      const sway = Math.sin(lt * 3.2) * 0.04 * P(lt, s.tB[2], s.tFall);
      s.B.forEach((o, i) => {
        const t0 = s.tB[i], k = P(lt, t0, t0 + 0.55);
        const ox = Math.sin(i * 1.9) * 0.35 + sway * i * 6, rest = Y + 0.7 + i * 1.4;
        if (lt < t0) { o.b.g.visible = false; o.l.show(0); s.fx[i].play(0); return; }
        o.b.g.visible = true;
        const fk = lt - s.tFall - s.fall[i].dly;
        if (fk < 0) {
          o.b.g.position.set(ox, lerp(rest + 7, rest, eIn(k)), 0); o.b.g.rotation.set(0, Math.sin(i * 2.3) * 0.16, sway * i * 1.5);
          o.b.tint(o.col, 0.35 + 0.6 * pulse(lt, t0 + 0.5, t0 + 0.9, 0.1));
          o.l.g.position.set(ox, rest + 0.05, 1.6 - i * 0.1); o.l.show(eOut(P(lt, t0 + 0.4, t0 + 0.8))); s.fx[i].play(0);
        } else {
          const f = s.fall[i], tt = Math.min(fk, 1.1), land = fk > 1.1, e = eOut(P(fk, 0, 1.1));
          const x = ox + f.dx * e, z = f.dz * e, y = land ? Y + 0.7 : Math.max(Y + 0.7, rest + f.vy * tt - 4.2 * tt * tt * (rest / 3 + 1));
          o.b.g.position.set(x, y, z); o.b.g.rotation.set(f.rot * P(fk, 0, 1.1) * 0.3, Math.sin(i * 2.3) * 0.16 + f.rot * P(fk, 0, 1.1), f.rot * e * 0.25);
          o.b.tint(PAL.red, 0.2 + 0.4 * (1 - P(fk, 1.1, 2.5)));
          o.l.g.position.set(x, y + 0.9, z); o.l.show(1 - P(fk, 0.2, 0.8)); s.fx[i].at(x, Y + 0.8, z).play(P(fk, 0.9, 1.9));
        }
      });
      s.pad.color(lt > s.tFall ? PAL.red : PAL.cyan, 1.6);
      const look = lt > s.tFind + 0.3, hit = lt > s.tFall + 0.6;
      s.pl.at(-4.4, Y + hop((lt * (look ? 0 : 2.4)) % 1) * 0.35 + (look ? hop(P(lt, s.tFind + 0.3, s.tFind + 0.8)) * 0.8 : 0), 3.4).look(look ? 6.6 : 0, look ? 1.6 : 0).tint(hit ? PAL.red : PAL.cyan).squash(hit && lt < s.tFall + 0.8 ? 0.7 : 1).show(1);
      s.lwhy.g.position.set(-4.4, Y + 2.6, 3.4); s.lwhy.show(pulse(lt, s.tFind + 0.4, s.tFall + 0.4, 0.2));
      s.pm.at(6.6, Y, 1.6).look(0, 3).squash(1 + 0.08 * pulse(lt, s.tFind, s.tFind + 0.6, 0.15)).show(1);
      s.lq.show(inn(lt, 0.8, 0.5) * (1 - P(lt, s.tFind - 0.3, s.tFind))); s.lreal.show(inn(lt, s.tFind));
      s.lx.g.position.set(0, Y + 2.9, 1.5); s.lx.show(inn(lt, s.tFall + 1.2));
    },
  },

  // ───────── 第一步：问清楚（ch03 ask） ─────────
  ask: {
    mood: 'action', stage: 'Step 1 · Ask', portrait: { view: { w: 1200 } },
    build(K) {
      place(K.root, island({ r: 15, seed: 5, tiles: true, top: 0x2a4a64 }), 0, 0, 0);
      const pl = place(K.root, bit({ color: PAL.cyan, scale: 1.3 })), pm = place(K.root, biz(1.6));
      const PL = [[-8, -1.5], [0, -3.5], [8, -1.5]], C = [PAL.pink, PAL.amber, PAL.cyan];
      PL.forEach(([x, z], i) => place(K.root, ring(3.1, { color: C[i], w: 0.12, k: 1.4 }), x, Y + 0.02, z));
      const pn = ['Sorting', 'Friends', 'Content'].map((n, i) => place(K.root, label(n, { size: 0.6, color: '#ffffff', border: C[i] }), PL[i][0], Y + 0.2, PL[i][1] + 3.6));
      const rec = place(K.root, tower({ w: 2.4, d: 2.4, h: 4.4, color: 0x5a3a7a, light: PAL.pink, seed: 33 }), PL[0][0], Y, PL[0][1]);
      const lrec = place(K.root, label('Recommender', { size: 0.6, color: '#ffd6f1', border: PAL.pink }));
      const tl = [0, 1, 2].map((k) => place(K.root, block(2.6 - k * 0.3, 0.42, 1.6, PAL.lime)));
      const ltl = tag(K.root, 'Newest first', 'ok', 0.58, PL[0][0], Y + 3.0, PL[0][1]);
      const post = place(K.root, packet(PAL.amber, 0.8), PL[1][0], Y + 1.2, PL[1][1]);
      const fr = Array.from({ length: 12 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.6 })));
      const rays = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 6), glowMat(PAL.amber, 1.8)); K.root.add(m); return m; });
      const lfan = tag(K.root, '', 'warn', 0.62, PL[1][0], Y + 3.4, PL[1][1]);
      const obj = place(K.root, silo({ r: 1.2, h: 2.8, color: PAL.cyan }), PL[2][0] - 1.3, Y, PL[2][1] - 0.4);
      const cdn = place(K.root, tank({ r: 1.1, h: 1.9, color: PAL.cyan }), PL[2][0] + 1.5, Y, PL[2][1] + 0.4);
      [0, 1, 2].forEach((i) => { const b = block(0.7, 0.5, 0.7, [PAL.cyan, PAL.pink, PAL.lime][i]); cdn.g.add(b.g); b.g.position.set(Math.cos(i * 2.1) * 0.45, 0.7 + (i === 2 ? 0.5 : 0), Math.sin(i * 2.1) * 0.45); });
      const fxR = place(K.root, burst({ color: PAL.lime, n: 24, spread: 2.5, up: 2.5 }), PL[2][0], Y, PL[2][1]);
      const orbs = [0, 1, 2].map(() => place(K.root, packet(PAL.cyan, 0.5)));
      const qs = ['How to sort?', 'Max friends?', 'Images or videos?'].map((t) => tag(K.root, t, 'name', 0.6, -3.4, Y + 3.0, 8));
      const ans = ['Newest first', 'Up to 5,000', 'Yes'].map((t) => place(K.root, label(t, { size: 0.6, color: '#e0e1ff', bg: 'rgba(20,20,60,0.9)', border: PAL.indigo }), 3.4, Y + 3.6, 8));
      const lw = tag(K.root, 'Business side', 'info', 0.54, 3.4, Y + 3.6, 8);
      const tq = [K.say('How is the feed sorted', -0.3), K.say('How many friends at most', -0.2), K.say('Images or videos', -0.2)];
      const te = [K.say('Then we don\'t need a recommender', -0.2), K.say('as many as five thousand people', -0.6), K.say('Then we need object storage', 0)];
      const ta = [K.say('Newest first', -0.1), K.say('Five thousand', -0.1), K.say('Yes', -0.1)];
      return { pl, pm, PL, rec, lrec, tl, ltl, post, fr, rays, lfan, obj, cdn, pn, fxR, orbs, qs, ans, lw, tq, te, ta };
    },
    update(s, lt, d, K) {
      const fx = keys(lt, [[0, 0], [s.tq[0] + 0.6, -4], [s.tq[1] + 0.6, 0], [s.tq[2] + 0.6, 4], [d - 1.0, 1]]);
      const zoom = keys(lt, [[0, 0], [s.tq[0] + 0.6, 1], [d - 1.6, 1], [d - 0.4, 0]]);
      K.cam.set([fx * 0.6, lerp(19, 17, zoom), lerp(28, 25, zoom)], [fx, 1.0, 0.8], 36); K.fx.dof(0.5, 0.28, 1.8);
      const asking = Math.max(...s.tq.map((t) => pulse(lt, t, t + 0.9, 0.15))), nod = Math.max(...s.ta.map((t) => pulse(lt, t - 0.1, t + 0.4, 0.1)));
      s.pl.at(-3.4, Y + hop(asking > 0 ? (((lt * 3) % 1) + 1) % 1 : 0) * 0.4, 8).look(3.4, 7).show(1);
      s.pm.at(3.4, Y, 8).look(-3.4, 9).squash(1 - 0.12 * nod).show(1);
      s.orbs.forEach((o, i) => { const k = P(lt, s.tq[i] + 0.1, s.tq[i] + 0.9); o.show(k > 0 && k < 1 ? 1 : 0); o.at([lerp(-3.4, 3.4, eIO(k)), Y + 1.6 + hop(k) * 2.0, 8]); });
      s.qs.forEach((q, i) => q.show(pulse(lt, s.tq[i], (s.tq[i + 1] ?? d) - 0.2, 0.25)));
      s.ans.forEach((a, i) => a.show(pulse(lt, s.ta[i], (s.tq[i + 1] ?? d) - 0.2, 0.25)));
      s.lw.show(pulse(lt, 2.2, s.ta[0] - 0.1, 0.25));
      const k1 = eIO(P(lt, s.te[0], s.te[0] + 1.1));
      s.rec.g.position.y = Y - k1 * 5.2; s.rec.g.visible = k1 < 0.99; s.rec.load(1 - k1);
      s.lrec.g.position.set(s.PL[0][0], Y + 5.4 - k1 * 2.2, s.PL[0][1]); s.lrec.set(k1 > 0.05 ? '✕ No recommender needed' : 'Recommender', k1 > 0.05 ? '#c9c6ea' : '#ffd6f1'); s.lrec.show(1 - P(lt, s.te[0] + 1.6, s.te[0] + 2.0));
      s.tl.forEach((b, k) => { const kk = eBack(P(lt, s.te[0] + 0.9 + k * 0.2, s.te[0] + 1.3 + k * 0.2)); b.g.visible = kk > 0.02; b.g.position.set(s.PL[0][0], Y + 0.25 + k * 0.5, s.PL[0][1]); b.g.scale.set(1, Math.max(0.01, kk), 1); });
      s.ltl.show(inn(lt, s.te[0] + 2.0));
      const n5 = P(lt, s.ta[1], s.te[1] + 1.0), shown = lt > s.tq[1] + 0.6 ? Math.round(lerp(3, 12, eIO(n5))) : 0;
      s.post.show(lt > s.tq[1] + 0.4 ? 1 : 0); s.post.g.rotation.y = lt;
      s.fr.forEach((b, i) => {
        const a = (i / 12) * TAU + 0.3, r = 2.4, x = s.PL[1][0] + Math.cos(a) * r, z = s.PL[1][1] + Math.sin(a) * r, on = i < shown;
        b.at(x, Y + hop(((lt + i * 0.17) * 1.8) % 1) * 0.15, z).look(s.PL[1][0], s.PL[1][1]).show(on ? 1 : 0);
        const ray = s.rays[i]; ray.visible = on; ray.position.set((s.PL[1][0] + x) / 2, Y + 1.0, (s.PL[1][1] + z) / 2); ray.scale.y = r; ray.lookAt(x, Y + 1.0, z); ray.rotateX(Math.PI / 2);
        setGlow(ray.material, PAL.amber, 1.0 + 1.5 * pulse(((lt * 1.2 + i * 0.05) % 1), 0, 0.5, 0.2));
      });
      s.lfan.set(lt > s.te[1] ? 'One post, up to 5,000 copies' : 'One post → how many?'); s.lfan.show(inn(lt, s.tq[1] + 0.7));
      const k3 = eBack(P(lt, s.te[2] + 0.1, s.te[2] + 0.7)), k4 = eBack(P(lt, s.te[2] + 0.9, s.te[2] + 1.5));
      bump(s.obj, k3); s.obj.fill(0.6); bump(s.cdn, k4);
      s.pn[0].set(lt > s.te[0] + 0.6 ? 'Sorting → no recommender' : 'Sorting'); s.pn[1].set(lt > s.te[1] ? 'Friends → ≤ 5,000 copies' : 'Friends'); s.pn[2].set(lt > s.te[2] + 0.3 ? 'Content → storage + CDN' : 'Content'); s.fxR.play(P(lt, s.te[2] + 0.2, s.te[2] + 1.3));
    },
  },

  // ───────── 第二步：写下假设（ch03 assume，改成设计文档） ─────────
  assume: {
    mood: 'calm', stage: 'Step 2 · Write down assumptions', portrait: { view: { w: 1640, cx: 500, cy: 660 } },
    build(K) {
      place(K.root, island({ r: 14, seed: 12, tiles: true, top: 0x2a4a64 }), 0, 0, 0);
      const bd = new THREE.Group(); place(K.root, bd, 0, Y, -1.5);
      const fr = mesh(new RoundedBoxGeometry(17, 7.2, 0.4, 3, 0.18), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.8 })); fr.position.y = 4.5; bd.add(fr);
      const face = mesh(new RoundedBoxGeometry(16.4, 6.6, 0.1, 2, 0.05), mat(0x151735, { rough: 0.9, clearcoat: 0.1 })); face.position.set(0, 4.5, 0.2); bd.add(face);
      const em = glowMat(PAL.cyan, 1.2); for (const yy of [0.9, 8.1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(17, 0.07, 0.1), em); e.position.set(0, yy, 0.22); bd.add(e); }
      const div = new THREE.Mesh(new THREE.BoxGeometry(0.05, 3.9, 0.05), glowMat(PAL.indigo, 0.9)); div.position.set(-0.4, 4.45, 0.27); bd.add(div);
      const sep = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.05, 0.05), glowMat(PAL.indigo, 0.9)); sep.position.set(0, 2.3, 0.27); bd.add(sep);
      const T = { doc: K.say('in a design document', -0.2), a: K.say('ten million daily users', -0.1), b: K.say('at most five thousand friends', -0.1), c: K.say('newest first', -0.1), g: K.say('write an assumption', -0.2), tbc: K.say('mark it to be confirmed', -0.1), h1: K.say('Each person posts once a day', -0.1), h2: K.say('opens the feed ten times', -0.1), h3: K.say('can wait a few seconds', -0.1), no: K.say('This version has no', -0.1) };
      const R = [ // [文字, 颜色, 字号, 左边 x, y, 开始, 写多久]
        ['Design doc · News feed v1', '#ffc04d', 0.74, -7.0, 7.4, T.doc, 0.8],
        ['✓ 10M daily users', '#f4f1ff', 0.68, -7.8, 5.9, T.a, 0.6],
        ['✓ Max 5,000 friends', '#f4f1ff', 0.68, -7.8, 4.7, T.b, 0.6],
        ['✓ Newest first', '#f4f1ff', 0.68, -7.8, 3.5, T.c, 0.6],
        ['To confirm (example)', '#ffc04d', 0.6, 0.9, 6.4, T.g, 1.6],
        ['? 1 post a day', '#cff6ff', 0.66, 0.9, 5.3, T.h1, 0.6],
        ['? 10 opens a day', '#cff6ff', 0.66, 0.9, 4.25, T.h2, 0.6],
        ['? Seconds late is OK', '#cff6ff', 0.66, 0.9, 3.2, T.h3, 0.6],
        ['✕ Not in v1: recommender', '#ffd1d6', 0.64, -7.8, 1.55, T.no, 0.7],
      ].map(([t, c, size, x, y, t0, f]) => ({ t, size, x, y, t0, f, l: place(K.root, label('', { size, color: c, bg: null })) }));
      const pl = place(K.root, bit({ color: PAL.cyan, scale: 1.3 })), pm = place(K.root, biz(1.6)), pen = place(K.root, packet(PAL.amber, 0.26));
      const lpm = tag(K.root, 'I\'ll confirm', 'ok', 0.6, 8.6, Y + 3.4, 3.2);
      return { R, T, pl, pm, pen, lpm };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), cz = lerp(27.5, 25, p), FOV = 38;
      K.cam.set([lerp(-2.5, 1.5, p), lerp(9.5, 8.8, p), cz], [lerp(0.2, 0.6, p), Y + 4.1, -1], FOV); K.fx.dof(0.5, 0.32, 1.6);
      const ppu = 540 / (Math.tan(FOV * Math.PI / 360) * (cz + 1.2)) * (K.U.PORTRAIT ? 1640 / 1920 / 1.2 : 1); // 竖屏：取景宽 1640、名牌放大 1.2 倍； 文档板处：每世界单位多少像素
      let penAt = null;
      for (const r of s.R) {
        const k = P(lt, r.t0, r.t0 + r.f), n = Math.ceil(r.t.length * k), t = r.t.slice(0, n), w = textPx(t, r.size) / ppu;
        r.l.set(t); r.l.show(n > 0 ? 1 : 0); r.l.g.position.set(r.x + w / 2, Y + r.y, -1.15);
        if (k > 0 && k < 1) penAt = [r.x + w + 0.3, Y + r.y - 0.15];
      }
      s.pen.show(penAt ? 1 : 0); if (penAt) s.pen.at([penAt[0], penAt[1] + Math.sin(lt * 30) * 0.06, -0.9]);
      const px = keys(lt, [[0, -6], [s.T.doc, -5], [s.T.c + 0.5, -4], [s.T.g, 1.5], [s.T.h3 + 0.4, 3], [s.T.no, -3]]);
      s.pl.at(px, Y + (penAt ? hop((((lt * 3) % 1) + 1) % 1) * 0.3 : 0), 2.4).look(px + 0.5, -1.5).show(1);
      const nod = pulse(lt, s.T.tbc, s.T.tbc + 0.6, 0.15);
      s.pm.at(8.6, Y, 3.2).look(3, 0).squash(1 - 0.14 * nod).show(1); s.lpm.show(pulse(lt, s.T.tbc, s.T.no, 0.25));
    },
  },

  // ───────── 第三步：估算（柱高严格按比例） ─────────
  estimate: {
    mood: 'action', stage: 'Step 3 · Estimate', portrait: { view: { w: 1080 } },
    build(K) {
      place(K.root, island({ r: 16.5, seed: 31, tiles: true, top: 0x2a4a64 }), 0, 0, 0);
      place(K.root, slab(6.6, 5.6, PAL.cyan, 0.3), -11, Y, 0.6);
      const bits = Array.from({ length: 30 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.6 })));
      const ck = place(K.root, clockFace(1.9), -4.2, Y + 3.3, 0);
      const X = [2.2, 7, 11.8], C = [PAL.lime, PAL.cyan, PAL.amber], VAL = [100, 1000, 20000];
      const pil = X.map((x, i) => {
        place(K.root, ring(1.9, { color: C[i], w: 0.1, k: 1.4 }), x, Y + 0.02, 0);
        const m = new THREE.MeshPhysicalMaterial({ color: C[i], emissive: C[i], emissiveIntensity: 0.28, roughness: 0.35, clearcoat: 0.8 });
        const b = mesh(new THREE.CylinderGeometry(1.25, 1.25, 1, 48), m); K.root.add(b);
        const t = new THREE.Mesh(new THREE.TorusGeometry(1.27, 0.06, 8, 64), glowMat(C[i], 2)); t.rotation.x = Math.PI / 2; K.root.add(t);
        return { x, b, m, t, h: 5.0 * VAL[i] / 20000 };
      });
      const lp = ['Posts 100/s', 'Opens 1,000/s', 'Fan-out 20,000/s'].map((t, i) => tag(K.root, t, ['ok', 'name', 'warn'][i], 0.6, X[i], Y + 2, 0));
      const lcr = tag(K.root, '10M daily users', 'name', 0.62, -11, Y + 2.6, 0), lf = tag(K.root, '', 'info', 0.66, -4.2, Y + 6.3, 0);
      const lpk = tag(K.root, 'Average; the peak is higher', 'warn', 0.56, 11.8, Y + 9.0, 0);
      const pk = Array.from({ length: 18 }, () => place(K.root, packet(PAL.cyan, 0.3)));
      const fan = Array.from({ length: 36 }, () => place(K.root, packet(PAL.amber, 0.26)));
      const peak = place(K.root, ring(1.6, { color: PAL.amber, w: 0.14, k: 1.8 }), 11.8, Y, 0);
      const hot = place(K.root, ring(2.6, { color: PAL.amber, w: 0.2, k: 2 }), 11.8, Y + 0.03, 0);
      const T = { post: K.say('Ten million people', -0.1), div: K.say('divided by a hundred thousand', -0.1), q1: K.say('a hundred posts per second', -0.1), open: K.say('Each opens the feed', -0.1), q2: K.say('a thousand reads per second', -0.1), fan: K.say('Now the fan-out', -0.1), x2: K.say('Each post goes to', 0), q3: K.say('twenty thousand writes', -0.2), avg: K.say('the peak is higher', -0.1), hot: K.say('This is the heaviest work', 0) };
      return { bits, ck, pil, lp, lcr, lf, lpk, pk, fan, peak, hot, T };
    },
    update(s, lt, d, K) {
      const T = s.T, tx = keys(lt, [[0, -4.5], [T.div, -3.2], [T.q1 + 0.4, -1.5], [T.fan, 1.0], [T.q3, 2.6], [d, 1.6]]);
      K.cam.set([tx - 0.5, 11.5, 30], [tx, Y + 4.3, 0], 38); K.fx.dof(0.5, 0.3, 1.6);
      s.bits.forEach((b, i) => { const x = -13.4 + (i % 6) * 0.96, z = -1.3 + Math.floor(i / 6) * 0.95; b.at(x, Y + 0.3 + hop((lt * 1.5 + rnd(i)) % 1) * 0.2, z).face(0.5).show(eBack(P(lt, 0.3 + i * 0.02, 0.7 + i * 0.02))); });
      s.lcr.show(inn(lt, 0.7));
      s.ck.hand(lt * 4); setGlow(s.ck.rim.material, lt > T.div && lt < T.q1 + 0.4 ? PAL.amber : PAL.cyan, 2.2); s.ck.g.scale.setScalar(Math.max(0.001, eBack(P(lt, T.post, T.post + 0.6))));
      const f = lt < T.open ? '10M × 1 post ÷ 100,000 s' : lt < T.fan ? '10M × 10 opens ÷ 100,000 s' : '100/s × 200 friends avg (example)';
      s.lf.set(f); s.lf.show(inn(lt, T.div - 0.1)); s.lf.g.position.set(lt < T.fan ? -4.2 : lerp(-4.2, 3.4, eIO(P(lt, T.fan, T.fan + 0.6))), Y + 6.3, 0);
      const t0 = [T.q1, T.q2, T.q3];
      s.pil.forEach((c, i) => { const k = eOut(P(lt, t0[i] - 0.1, t0[i] + (i === 2 ? 1.8 : 0.7))), h = Math.max(0.03, c.h * k); c.b.visible = c.t.visible = k > 0.01; c.b.scale.y = h; c.b.position.set(c.x, Y + h / 2, 0); c.t.position.set(c.x, Y + h + 0.02, 0); c.m.emissiveIntensity = 0.28 + (i === 2 ? 0.2 * (0.5 + 0.5 * Math.sin(lt * 5)) * P(lt, T.hot, T.hot + 0.4) : 0); s.lp[i].g.position.y = Y + h + 1.1; s.lp[i].show(inn(lt, t0[i] + 0.1)); });
      // 人群 → 钟 → 发帖柱 / 打开柱
      s.pk.forEach((p, i) => {
        const read = i >= 6, st = read ? T.open : T.post; if (lt < st) { p.show(0); return; }
        const u = (((lt - st) * 0.42 - (read ? (i - 6) / 12 : i / 6)) % 1 + 1) % 1, born = lt - st > (read ? (i - 6) / 12 : i / 6) / 0.42;
        const tgt = read ? 7 : 2.2, a = [-9, Y + 1.2, 1.4], b = [-4.2, Y + 1.0, 1.4], c = [tgt, Y + 0.6, read ? 1.6 : 0.4];
        p.at(u < 0.45 ? arc(a, b, u / 0.45, 0.8) : arc(b, c, (u - 0.45) / 0.55, 1.2)).tint(read ? PAL.cyan : PAL.lime).show(born && lt < T.fan + 0.2 ? Math.min(1, u * 8, (1 - u) * 8) : 0);
      });
      // 扇出：一条变两百份，越过中间落进第三根柱子
      s.fan.forEach((p, i) => { const st = T.x2 + (i % 12) * 0.05 + Math.floor(i / 12) * 0.7, u = P(lt, st, st + 1.1); p.at(arc([2.2, Y + 0.8, 0], [11.8 + (rnd(i) - 0.5) * 1.8, Y + s.pil[2].h * eOut(P(lt, T.q3 - 0.1, T.q3 + 1.8)) + 0.3, (rnd(i + 50) - 0.5) * 1.8], u, 3.4 + rnd(i + 9) * 1.6)).show(u > 0 && u < 1 ? 1 : 0); });
      const kp = inn(lt, T.avg, 0.6); s.peak.g.position.y = Y + s.pil[2].h + 0.25 + 1.3 * kp + Math.sin(lt * 4) * 0.12; s.peak.show(kp); s.lpk.g.position.y = Y + s.pil[2].h + 2.9; s.lpk.show(inn(lt, T.avg));
      s.hot.show(inn(lt, T.hot) * (1 + 0.06 * Math.sin(lt * 6)));
    },
  },

  // ───────── 第四步：先箭头，后方框 ─────────
  blueprint: {
    mood: 'calm', stage: 'Step 4 · Arrows first, then boxes',
    build(K) {
      const S = site(K);
      const gh = Object.entries(N).map(([k, [x, z]]) => ({ k, r: place(K.root, ring(k === 'q' ? 1.5 : 2.0, { color: PAL.cyan, w: 0.1, k: 1.3 }), k === 'q' ? x + QL / 2 : x, Y + 0.03, z) }));
      const lw = tag(K.root, 'Who writes', 'ok', 0.6, -4.2, Y + 1.5, -2.4), lr = tag(K.root, 'Who reads', 'name', 0.6, -1.6, Y + 1.4, 7.8), ls = tag(K.root, 'Where data rests', 'warn', 0.6, N.db[0] + 4.4, Y + 1.6, N.db[1]);
      const T = { w: K.say('who writes', -0.3), r: K.say('who reads', -0.3), s: K.say('where the data rests', -0.3), cli: K.say('client', -0.2), api: K.say('API', -0.2), db: K.say('database', -0.2), q: K.say('queue', -0.2), wk: K.say('workers', -0.2), cache: K.say('cache', -0.2), ask: K.say('For each box', 0), cut: K.say('remove it', 0), no: K.say('No answer', -0.1) };
      const x1 = tag(K.root, 'No queue? This arrow breaks', 'bad', 0.62, N.q[0] + QL / 2, Y + 4.3, N.q[1]);
      const ex = place(K.root, block(2.6, 1.3, 2.2, PAL.steel)), lex = tag(K.root, 'Recommender', 'info', 0.6);
      return { S, gh, lw, lr, ls, T, x1, ex, lex };
    },
    update(s, lt, d, K) {
      const { S, T } = s, p = eIO(P(lt, 0, d)); S.base(lt);
      K.cam.orbit([-0.6, 0.6, 0.8], lerp(-8, 5, p), lerp(46, 42, p), lerp(42, 39, p), 36); K.fx.dof(0.5, 0.32, 1.6);
      const t0 = { w1: T.w, w2: T.w + 0.4, w3: T.w + 0.6, w4: T.w + 0.9, w5: T.w + 1.1, r1: T.r, r2: T.r + 0.3, r3: T.r + 0.5 };
      const cut = pulse(lt, T.cut, T.no - 0.1, 0.35);
      for (const k in t0) { const red = cut > 0.1 && (k === 'w3' || k === 'w4'); S.A[k].draw(eOut(P(lt, t0[k], t0[k] + 0.8))).color(red ? PAL.red : PC[k], red ? 2.2 : 1.6); }
      s.lw.show(pulse(lt, T.w, T.cli, 0.25)); s.lr.show(pulse(lt, T.r, T.cli, 0.25)); s.ls.show(pulse(lt, T.s, T.cli, 0.25));
      const rise = { cli: T.cli, api: T.api, db: T.db, q: T.q, wk: T.wk, cache: T.cache, cdn: T.cache + 0.6 };
      for (const { k, r } of s.gh) { const store = k === 'db' || k === 'cache' || k === 'q' || k === 'cdn', on = P(lt, T.w - 0.4, T.w), hi = store ? pulse(lt, T.s, T.cli, 0.2) : 0; r.color(hi > 0.1 ? PAL.amber : PAL.cyan, 1.2 + hi); r.show(on * (1 - P(lt, rise[k], rise[k] + 0.5)) * (0.9 + 0.1 * Math.sin(lt * 4))); }
      const up = (t) => eBack(P(lt, t, t + 0.55));
      bump(S.ph, up(T.cli)); bump(S.api, up(T.api)); bump(S.db, up(T.db)); bump(S.cache, up(T.cache)); bump(S.cdn, up(T.cache + 0.6));
      bump(S.q, up(T.q) * (1 - 0.97 * cut)); S.wk.forEach((w, i) => w.show(i < 2 ? up(T.wk + i * 0.15) : 0));
      for (const k in S.L) S.L[k].show(inn(lt, rise[k] + 0.35) * (k === 'q' ? 1 - cut : 1));
      s.x1.show(cut);
      // 答不上来的组件：飘在岛外，被推走
      const ke = P(lt, T.no, T.no + 0.5), away = eIn(P(lt, T.no + 1.0, T.no + 2.2));
      s.ex.g.visible = ke > 0.01 && away < 0.99; s.ex.g.scale.setScalar(Math.max(0.01, eBack(ke))); s.ex.g.position.set(12 + away * 16, Y + 5.4 - away * 5 + Math.sin(lt * 2) * 0.15, -6 - away * 4); s.ex.g.rotation.set(away * 1.4, lt * 0.5, away); s.ex.tint(PAL.steel, 0.2);
      s.lex.g.position.set(s.ex.g.position.x, s.ex.g.position.y + 1.7, s.ex.g.position.z); s.lex.set(lt > T.no + 0.8 ? '✕ Recommender: no arrow needs it' : 'Recommender?'); s.lex.show(ke * (1 - P(away, 0.5, 0.9)));
    },
  },

  // ───────── 第五步：走一遍读写 ─────────
  flows: {
    mood: 'action', stage: 'Step 5 · Walk the paths',
    build(K) {
      const S = site(K);
      const bw = place(K.root, bit({ color: PAL.lime, scale: 1.1 })), br = place(K.root, bit({ color: PAL.cyan, scale: 1.1 }));
      const pd = place(K.root, packet(PAL.lime, 0.75)), pj = place(K.root, packet(PAL.amber, 0.8)), ids = [0, 1, 2, 3].map(() => place(K.root, packet(PAL.amber, 0.5)));
      const gi = [0, 1, 2].map(() => place(K.root, packet(PAL.white, 0.5))), body = [0, 1, 2].map(() => place(K.root, packet(PAL.indigo, 0.6))), img = [0, 1].map(() => place(K.root, packet(PAL.pink, 0.6)));
      const lok = tag(K.root, '✓ Saved = published', 'ok', 0.6, N.db[0], Y + 4.8, N.db[1]), lid = tag(K.root, 'Post IDs only', 'warn', 0.56, 9.6, Y + 1.4, 6.2);
      const lm = tag(K.root, 'Publish', 'ok', 0.56), l2 = tag(K.root, '① List of IDs', 'name', 0.56, -1.6, Y + 1.6, 7.8), l3 = tag(K.root, '② Content', 'name', 0.56, -10.2, Y + 1.2, -4.6), l4 = tag(K.root, '③ Images', 'name', 0.56, -11.6, Y + 1.5, 8.2);
      const mates = [[9.4, 9.4], [11.4, 7.9], [13, 5.9]].map(([x, z], i) => ({ b: place(K.root, bit({ color: [PAL.lime, PAL.cyan, PAL.indigo][i], scale: 1.1 })), x, z }));
      const say1 = tag(K.root, 'Where does it jam first?', 'info', 0.6, 12.6, Y + 3.0, 5.4), say2 = tag(K.root, 'What if the cache is lost?', 'info', 0.6, 9.6, Y + 0.3, 11.6);
      const T = { w: K.say('the write path', -0.2), db: K.say('the post is saved', -0.1), ok: K.say('that counts as published', -0.2), q: K.say('Then a task goes into', -0.1), wk: K.say('workers write', -0.2), ca: K.say('each friend\'s feed cache', -0.2), r: K.say('The read path', -0.2), id: K.say('fetch a list of IDs', -0.1), body: K.say('then look up the content', -0.2), img: K.say('Images come from', -0.1), rev: K.say('ask colleagues to find holes', -0.2) };
      return { S, bw, br, pd, pj, ids, gi, body, img, lok, lid, lm, l2, l3, l4, mates, say1, say2, T };
    },
    update(s, lt, d, K) {
      const { S, T } = s; S.base(lt);
      const cx = keys(lt, [[0, -1.5], [T.q, -1], [T.ca, 1.5], [T.r, -0.6], [T.rev, 0.6], [d, 0.8]]);
      K.cam.orbit([cx, 0.6, 1.0], lerp(6, -5, eIO(P(lt, 0, d))), 43, 39, 36); K.fx.dof(0.5, 0.32, 1.6);
      const wOn = lt < T.r, hi = (k, on) => S.A[k].color(PC[k], on ? 2.2 : 0.7);
      ['w1', 'w2'].forEach((k) => hi(k, wOn && lt < T.q)); ['w3', 'w4', 'w5'].forEach((k) => hi(k, wOn && lt > T.q)); ['r1', 'r2', 'r3'].forEach((k) => hi(k, !wOn && lt < T.rev)); if (!wOn && lt < T.rev) S.A.w1.color(PAL.cyan, 2); if (lt > T.rev) for (const k in S.A) S.A[k].color(PC[k], 1.5);
      // 写：客户端 → API → 数据库
      const k1 = P(lt, T.w, T.w + 1.1), q = along(S.A.w1, eIO(k1), -0.45), gone = P(lt, T.db + 0.2, T.db + 0.5);
      s.bw.at(q[0], q[1] + hop((lt * 2.6) % 1) * 0.3, q[2]).face(Math.PI / 2).show(k1 > 0 ? 1 - gone : 0); s.lm.g.position.set(q[0], q[1] + 2.2, q[2]); s.lm.show(k1 > 0 && gone < 0.5 ? 1 : 0);
      const k2 = P(lt, T.db + 0.2, T.ok - 0.1); s.pd.at(along(S.A.w2, eIO(k2))).show(k2 > 0 && k2 < 1 ? 1 : 0);
      const ok = P(lt, T.ok - 0.1, T.ok + 0.5); S.db.fill(0.4 + 0.12 * ok).color(lt > T.ok - 0.1 && lt < T.ok + 1.2 ? PAL.lime : PAL.indigo); s.lok.show(pulse(lt, T.ok, T.r, 0.25)); S.L.db.show(1 - pulse(lt, T.ok, T.r, 0.25));
      // 队列 → 工作进程 → 缓存
      const k3 = P(lt, T.q, T.q + 0.8), k4 = P(lt, T.q + 0.8, T.wk + 0.2), k5 = P(lt, T.wk + 0.2, T.wk + 0.8);
      s.pj.at(k3 < 1 ? along(S.A.w3, eIO(k3)) : k4 < 1 ? [lerp(-2.3, 4.6, k4), Y + 0.8, -0.5] : arc([4.6, Y + 0.8, -0.5], [WK[1][0] - 0.8, Y + 1.8, WK[1][1]], k5, 1)).show(k3 > 0 && k5 < 1 ? 1 : 0);
      const busy = pulse(lt, T.wk + 0.6, T.ca + 1.4, 0.2); S.wk[1].work(lt, 0.5 + busy).visor(busy > 0.3 ? PAL.lime : PAL.cyan);
      s.ids.forEach((p, i) => { const k = P(lt, T.ca + i * 0.25, T.ca + 0.9 + i * 0.25); p.at(arc([WK[1][0], Y + 2, WK[1][1]], [N.cache[0], Y + 2.6, N.cache[1]], k, 1.6)).show(k > 0 && k < 1 ? 1 : 0); });
      S.cache.fill(0.35 + 0.25 * P(lt, T.ca + 0.8, T.ca + 1.8)); s.lid.show(pulse(lt, T.wk + 0.6, T.r, 0.25));
      // 读：客户端 → API；ID 从缓存，正文从数据库，图片从 CDN
      const r1 = P(lt, T.r, T.r + 0.9), q2 = along(S.A.w1, eIO(r1), -0.45), done = P(lt, T.img + 1.0, T.img + 1.4);
      s.br.at(q2[0], q2[1] + hop((lt * 2.2) % 1) * 0.25, q2[2]).face(Math.PI / 2).show(r1 > 0 ? 1 - done : 0);
      s.gi.forEach((p, i) => { const k = P(lt, T.id + 0.2 + i * 0.15, T.id + 1.4 + i * 0.15); p.at(along(S.A.r1, 1 - eIO(k))).show(k > 0 && k < 1 ? 1 : 0); });
      s.body.forEach((p, i) => { const k = P(lt, T.body + 0.1 + i * 0.15, T.body + 1.1 + i * 0.15); p.at(along(S.A.r2, eIO(k))).show(k > 0 && k < 1 ? 1 : 0); });
      s.img.forEach((p, i) => { const k = P(lt, T.img + i * 0.2, T.img + 0.9 + i * 0.2); p.at(along(S.A.r3, eIO(k))).show(k > 0 && k < 1 ? 1 : 0); });
      s.l2.show(pulse(lt, T.id, T.rev, 0.25)); s.l3.show(pulse(lt, T.body, T.rev, 0.25)); s.l4.show(pulse(lt, T.img, T.rev, 0.25));
      const open = (k1 > 0.7 && gone < 1) || (r1 > 0.7 && done < 1); S.api.open(open ? 0.8 : 0.1).lamp(open ? PAL.lime : PAL.cyan);
      S.ph.ring(P(lt, T.img + 1.1, T.img + 1.7)); S.ph.set(lt > T.img + 1.1 ? 4 : lt > T.r ? 1 : 3, [PAL.lime, PAL.cyan, PAL.pink, PAL.cyan]);
      s.mates.forEach((m, i) => { const k = eBack(P(lt, T.rev + i * 0.15, T.rev + 0.5 + i * 0.15)); m.b.at(m.x, Y + hop((lt * 1.6 + i * 0.3) % 1) * 0.25, m.z).look(0, 0).show(k); });
      s.say1.show(inn(lt, T.rev + 0.9)); s.say2.show(inn(lt, T.rev + 0.5));
    },
  },

  // ───────── 盘点：工具各就各位 ─────────
  tools: {
    mood: 'calm', stage: 'Review · Every tool in place',
    build(K) {
      const S = site(K);
      const rep = place(K.root, silo({ r: 1.15, h: 2.5, color: PAL.indigo }), 1.6, Y, -8.4), rl = beam([[-0.7, Y + 1.6, -7.3], [0, Y + 1.9, -7.8], [0.5, Y + 1.6, -8.2]], { color: PAL.indigo, r: 0.08, k: 2, segs: 30 }); K.root.add(rl.g);
      const mon = place(K.root, monitor(), 8.4, Y, -9.2); mon.g.rotation.y = -0.25;
      const D = [ // [短语, 落点, 组件标签, 新文字]
        ['Rate limiting at the entrance', [N.api[0], Y + 4.6, N.api[1]], 'api', 'Rate limits · Lesson 5'], ['A queue in the middle', [N.q[0] + QL / 2, Y + 1.1, N.q[1]], 'q', 'Queue · Lesson 4'], ['The cache stores only', [N.cache[0], Y + 2.9, N.cache[1]], 'cache', 'Cache · Lesson 3'],
        ['Extra copies of the database', [N.db[0], Y + 3.9, N.db[1]], 'db', 'Replication · Lesson 6'], ['Redelivered tasks', [WK[0][0], Y + 3.7, WK[0][1]], 'wk', 'Idempotency · Lesson 12'], ['Monitoring everywhere', [8.4, Y + 4.8, -9.2], 'mon', 'Monitoring · Lesson 21'],
      ].map(([w, p, k, t], i) => ({ t0: K.say(w, -0.4), p, k, t, c: place(K.root, coin()), fx: place(K.root, burst({ color: PAL.amber, n: 18, size: 0.13, spread: 1.8, up: 1.6, seed: 60 + i }), ...p) }));
      S.L.mon = tag(K.root, 'Monitoring', 'name', 0.6, 8.4, Y + 5.9, -9.2);
      const names = { api: 'API', q: 'Queue', cache: 'Feed cache', db: 'Database', wk: 'Workers', mon: 'Monitoring' };
      const ex = [['Distributed tx', PAL.pink, -8], ['Event sourcing', PAL.cyan, -2.5], ['Streaming', PAL.lime, 3]].map(([n, c, x], i) => ({ x, z: [1, 3, 1][i], c, b: place(K.root, block(2.2, 1.2, 1.8, c)), l: tag(K.root, n, 'info', 0.6), n }));
      const dome = place(K.root, ring(10, { color: PAL.amber, w: 0.12, k: 1.6 }), 0.5, Y + 7, 1);
      const pain = place(K.root, ring(2.6, { color: PAL.red, w: 0.2, k: 2 }), N.wk[0] + 0.1, Y + 0.03, -0.8), lp = tag(K.root, 'Where does it hurt?', 'bad', 0.62, 12.6, Y + 2.6, 1.5);
      return { S, rep, rl, mon, D, names, ex, dome, pain, lp, tAll: K.say('But don\'t use all', 0), tHurt: K.say('where it hurts', -0.1), tRep: K.say('Extra copies of the database', 0) };
    },
    update(s, lt, d, K) {
      const { S } = s, p = eIO(P(lt, 0, d)); S.base(lt);
      K.cam.orbit([0.4, 0.8, -0.2], lerp(-7, 7, p), lerp(42, 38, p), lerp(41, 39, p), 36); K.fx.dof(0.5, 0.32, 1.6);
      bump(s.rep, eBack(P(lt, s.tRep, s.tRep + 0.6))); s.rep.fill(0.45); s.rl.draw(eOut(P(lt, s.tRep + 0.4, s.tRep + 1.0))).flow(lt);
      const tm = s.D[5].t0; bump(s.mon, eBack(P(lt, tm, tm + 0.6))); s.mon.set((i) => 0.35 + 0.3 * Math.sin(i * 0.9 + lt * 2) + 0.15 * rnd(i), PAL.amber);
      s.D.forEach((o, i) => {
        const k = P(lt, o.t0, o.t0 + 0.6), hit = k >= 1, L = S.L[o.k];
        o.c.g.position.set(o.p[0], lerp(o.p[1] + 8, o.p[1], eIn(k)), o.p[2]); o.c.g.rotation.y = lt * 3 + i; o.c.show(k > 0 ? (hit ? 1.2 * (1 - P(lt, o.t0 + 0.9, o.t0 + 1.3)) : 1.5) : 0);
        o.fx.play(P(lt, o.t0 + 0.55, o.t0 + 1.4));
        restyle(L, hit ? 'ok' : 'name'); L.set(hit ? o.t : s.names[o.k]); if (o.k === 'mon') L.show(hit ? 1 : 0);
      });
      // 用不上的组件从天而降，被挡回去
      s.ex.forEach((e, i) => {
        const t = lt - s.tAll - 0.3 - i * 0.45, hit = 0.8; let x = e.x, y, z = e.z, r = 0;
        if (t < 0 || t > 3.2) { e.b.g.visible = false; e.l.show(0); return; }
        if (t < hit) y = lerp(Y + 17, Y + 8, eIn(t / hit)); else { const u = t - hit; x += [-5, 0.5, 4][i] * u; z += 4 * u; y = Y + 8 + 5 * u - 5 * u * u; r = u * 3; }
        e.b.g.visible = true; e.b.g.position.set(x, y, z); e.b.g.rotation.set(r, r * 0.6, 0); e.b.tint(t > hit ? PAL.red : e.c, 0.45);
        e.l.g.position.set(x, y + 1.4, z); e.l.set(t > hit ? `✕ ${e.n}` : e.n, t > hit ? '#ffd1d6' : '#e6e4ff'); e.l.show(1 - P(t, 1.7, 2.1));
      });
      s.dome.show(pulse(lt, s.tAll, s.tAll + 3.4, 0.4));
      const kh = inn(lt, s.tHurt + 0.1); s.pain.show(kh * (1 + 0.08 * Math.sin(lt * 7))); s.lp.show(kh); if (kh > 0.3) S.wk.forEach((w) => w.visor(PAL.red));
    },
  },

  // ───────── 第六步：只挖最先卡住的（ch03 fanout / hybrid） ─────────
  deep: {
    mood: 'action', stage: 'Step 6 · Dig where it jams first',
    build(K) {
      const S = site(K);
      const crM = new THREE.MeshPhysicalMaterial({ color: 0x5a2a3a, emissive: PAL.red, emissiveIntensity: 0.3, roughness: 0.35, clearcoat: 1 }), crG = new RoundedBoxGeometry(0.98, 0.72, 0.98, 2, 0.1);
      const cr = Array.from({ length: 75 }, (_, i) => { const c = mesh(crG, crM), l = i % 15; c.position.set(0.8 + (l % 5) * 1.12, Y + 0.38 + Math.floor(i / 15) * 0.78, -2.6 - Math.floor(l / 5) * 1.12); c.rotation.y = (rnd(i) - 0.5) * 0.2; K.root.add(c); return c; });
      const lp = tag(K.root, '', 'bad', 0.72), lc = tag(K.root, '', 'warn', 0.56, -0.6, Y + 2.2, -0.5);
      const job = Array.from({ length: 22 }, () => place(K.root, packet(PAL.amber, 0.4)));
      const apis = [[-11, -2.2], [-8.8, -3.4], [-6.6, -4.4]].map(([x, z], i) => place(K.root, tower({ w: 1.5, d: 1.5, h: 2.6, color: 0x4a4a6a, light: 0x9aa3c7, seed: 90 + i, roof: false }), x, Y, z));
      const lapi = tag(K.root, '+ API machines: no help', 'bad', 0.58, -8.8, Y + 4.2, -3.4), lnew = tag(K.root, '+ Workers', 'ok', 0.6, WK[2][0] + 0.4, Y + 3.9, WK[2][1]);
      const ids = Array.from({ length: 10 }, () => place(K.root, packet(PAL.amber, 0.3)));
      const ldec = tag(K.root, 'Max 5,000 copies → push for all', 'ok', 0.64, N.cache[0] - 1, Y + 3.9, N.cache[1]);
      const T = { fan: K.say('the fan-out', -0.2), cap: K.say('Suppose the workers', -0.1), s0: K.say('The peak brings thirty thousand', -0.1), s1: K.say('In one minute', 1.2), api: K.say('More API machines won\'t help', -0.1), add: K.say('you need more workers', -0.1), pull: K.say('Push or pull', -0.1), max: K.say('at most five thousand friends', -0.1), dec: K.say('push for everyone is enough', -0.2) };
      return { S, crM, cr, lp, lc, job, apis, lapi, lnew, ids, ldec, T };
    },
    update(s, lt, d, K) {
      const { S, T } = s; S.base(lt);
      const red = P(lt, T.s0, T.s1) * (1 - P(lt, T.add + 0.5, T.max)); K.fx.mood(0xff2244, 0.35 * red);
      const [cp, ct] = camK(lt, [[0, [3, 25, 30], [1, 0.8, 0]], [T.fan + 1.2, [4.5, 14, 23], [5.2, 1.8, 0]], [T.api - 0.4, [4, 14.5, 24], [4.6, 2, -0.4]], [T.api + 0.7, [0, 18, 28], [1.6, 1.8, 0]], [T.add + 0.6, [4, 16, 27], [4.4, 1.8, 0.8]], [T.max + 0.4, [5, 15, 28], [5, 1.8, 2.2]]]);
      K.cam.set(cp, ct, 36); K.fx.dof(0.5, 0.3, 1.8);
      const sim = lt < T.s0 ? 0 : lt < T.api ? 60 * eIO(P(lt, T.s0, T.s1)) : 60 + 6 * P(lt, T.api, T.add), left = sim * (1 - eIO(P(lt, T.add + 0.6, T.max + 0.6))), n = Math.ceil(left - 0.01);
      s.cr.forEach((c, i) => { c.visible = i < n; }); s.crM.emissiveIntensity = 0.2 + 0.3 * red * (0.5 + 0.5 * Math.sin(lt * 6));
      s.lp.g.position.set(3, Y + 1.8 + Math.ceil(n / 15) * 0.78, -3.7); restyle(s.lp, left > 0.5 ? 'bad' : 'ok'); s.lp.set(left > 0.5 ? `Backlog ${Math.round(left) * 10}k` : '✓ Backlog cleared'); s.lp.show(pulse(lt, T.s0 + 0.2, T.dec, 0.3));
      s.lc.set(sim < 59.5 ? `Second ${Math.round(sim)} (sped up)` : '1 minute'); s.lc.show(pulse(lt, T.s0, T.api, 0.25));
      // 任务流：队列 → 工作进程；高峰时每 3 个有 1 个处理不过来，堆在旁边
      const M = s.job.length, dt = 0.2, sp = 4.6, x0 = -2.2, xe = 4.7, tb = (xe - x0) / sp, nw = lt > T.add + 0.3 ? 3 : 2;
      s.job.forEach((p, j) => {
        const c = Math.floor((lt / dt - j) / M), id = j + M * c, age = lt - id * dt; if (id < 0 || lt < 0) { p.show(0); return; }
        const ts = id * dt, over = id % 3 === 2, peak = ts > T.s0 - 0.6 && ts < T.add;
        if (over && !peak) { p.show(0); return; }
        if (over && age > 0.8) { const k = P(age, 0.8, 1.4); p.at(arc([x0 + 0.8 * sp, Y + 0.8, -0.5], [3, Y + 1 + Math.ceil(n / 15) * 0.78, -3.7], k, 2)).show(k < 1 ? 1 : 0); return; }
        if (age < tb) { p.at([x0 + age * sp, Y + 0.8, -0.5]).show(1); return; }
        const w = WK[id % (ts > T.add ? 3 : 2)], k = P(age, tb, tb + 0.4); p.at(arc([xe, Y + 0.8, -0.5], [w[0] - 0.7, Y + 1.6, w[1]], k, 0.8)).show(k < 1 ? 1 : 0);
      });
      S.q.flow(lt, 4.6).color(red > 0.4 ? PAL.red : PAL.amber, 1.4);
      S.wk.forEach((w, i) => { w.show(i < 2 ? 1 : eBack(P(lt, T.add, T.add + 0.5))); w.work(lt * 1.6 + i, 1).visor(red > 0.4 ? PAL.red : PAL.cyan); });
      s.apis.forEach((a, i) => { const k = eBack(P(lt, T.api + i * 0.12, T.api + 0.45 + i * 0.12)) * (1 - P(lt, T.pull, T.pull + 0.5)); bump(a, k); a.load(0.6); });
      s.lapi.show(pulse(lt, T.api + 0.2, T.pull, 0.25)); s.lnew.show(pulse(lt, T.add + 0.2, T.max + 0.4, 0.25));
      for (const k in S.L) S.L[k].show(1 - P(lt, T.fan, T.fan + 0.5)); S.L.cache.show(1 - inn(lt, T.dec)); S.L.wk.show(lt < T.add ? 1 : 0); S.L.q.show(lt < T.s0 ? 1 : 0);
      s.ids.forEach((p, i) => { const u = (((lt * 0.8 + i / 10) % 1) + 1) % 1, w = WK[i % nw]; p.at(arc([w[0], Y + 2, w[1]], [N.cache[0], Y + 2.6, N.cache[1]], u, 1.6)).show(Math.min(1, u * 6, (1 - u) * 6)); });
      S.cache.fill(0.4 + 0.3 * P(lt, T.add, d)).color(lt > T.dec ? PAL.lime : PAL.amber); s.ldec.show(inn(lt, T.dec));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, a = inn(lt, T.cap, 0.5) * (1 - P(lt, T.pull - 0.3, T.pull)); if (a > 0.003) {
        H.panel(1440, 400, 430, 262, { accent: H.COL.red, a });
        H.txt('FAN-OUT · example numbers', 1462, 438, { size: 20, weight: 800, color: H.COL.red, ls: 1, a });
        H.statBar(1462, 490, 384, 'Done 20k/s', 0.67, { color: H.COL.cyan, a, size: 24 });
        const b = inn(lt, T.s0) * a; H.statBar(1462, 538, 384, 'In 30k/s', 1, { color: H.COL.red, a: b, size: 24 });
        const c = inn(lt, T.s1 - 1.2) * a; H.txt('(30k − 20k) × 60 s', 1462, 594, { size: 26, weight: 700, a: c }); H.txt('= 600k tasks backlog', 1462, 636, { size: 29, weight: 800, color: H.COL.red, a: c });
      }
      const e = inn(lt, T.pull + 0.1) * fadeOut(lt, d);
      H.card(1420, 400, 450, { tag: 'LESSON 17 · FAN-OUT', title: 'Push or pull? Count first', lines: [['Push: many copies, fast open', H.COL.ink], ['Pull: one copy, build on open', H.COL.ink], ['Max 5,000 friends: push is fine', lt > T.max ? H.COL.lime : H.COL.mute]], a: e, size: 24 });
    },
  },

  // ───────── 第七步：取舍与升级条件 ─────────
  evolve: {
    mood: 'calm', stage: 'Step 7 · Price and upgrade triggers', portrait: { view: { w: 1130 } },
    build(K) {
      const M = [-8, 1], IA = [11.5, -7.5], IB = [11.5, 7];
      place(K.root, island({ r: 10, seed: 14, tiles: true, top: 0x2a4a64, deco: false }), M[0], 0, M[1]);
      const isA = place(K.root, island({ r: 5.4, seed: 6, top: 0x2a4a64, deco: false }), IA[0], 0, IA[1]), isB = place(K.root, island({ r: 5.4, seed: 8, top: 0x2a4a64, deco: false }), IB[0], 0, IB[1]);
      const db = place(K.root, silo({ r: 1.4, h: 3.2, color: PAL.indigo }), -12.4, Y, -3.4), rp = place(K.root, silo({ r: 1.0, h: 2.4, color: PAL.indigo }), -8.8, Y, -5);
      const rl = beam([[-11, Y + 1.8, -3.7], [-10.4, Y + 2, -4.2], [-9.8, Y + 1.8, -4.7]], { color: PAL.indigo, r: 0.08, k: 2, segs: 30 }); K.root.add(rl.g);
      const wk = place(K.root, worker(PAL.cyan), -8, Y, 0.6); wk.inner.scale.setScalar(1.3); const ca = place(K.root, silo({ r: 1.2, h: 2.1, color: PAL.amber, layers: 2 }), -9.4, Y, 6), ph = place(K.root, phone(), -14.6, Y, 4.6); ph.g.rotation.y = 0.4;
      const ids = Array.from({ length: 8 }, () => place(K.root, packet(PAL.amber, 0.3))), rd = Array.from({ length: 3 }, () => place(K.root, packet(PAL.cyan, 0.34)));
      const road = [[[-0.6, Y + 0.3, -2.4], [3, Y + 0.6, -4], [6.8, Y + 0.3, -5.6]], [[-0.4, Y + 0.3, 3.6], [3, Y + 0.6, 4.8], [6.6, Y + 0.3, 5.7]]].map((p) => { const b = beam(p, { color: PAL.steel, r: 0.1, k: 1.4, segs: 60 }); K.root.add(b.g); return b; });
      const gt = [[-0.9, -2.2, 1.17], [-0.7, 3.5, 1.9]].map(([x, z, r]) => { const g = place(K.root, gate({ w: 3, h: 2.8, color: PAL.amber, bars: 3 }), x, Y, z); g.g.rotation.y = r; return g; });
      const mt = [place(K.root, gauge({ h: 3.2, r: 0.5, scale: 100, cap: 85, color: PAL.cyan }), -3.6, Y, -5.4), place(K.root, gauge({ h: 3.2, r: 0.5, scale: 100, cap: 85, color: PAL.cyan }), -3.4, Y, 7.2)];
      const sh = [[-2.2, -0.6], [0.2, 1.4], [2.4, -0.8]].map(([x, z], i) => place(K.root, silo({ r: 0.95, h: 2.4, color: [PAL.cyan, PAL.indigo, PAL.amber][i] }), IA[0] + x, Y, IA[1] + z));
      const cb = place(K.root, celeb(1.5)), st = place(K.root, silo({ r: 0.9, h: 1.8, color: PAL.amber, layers: 2 }), IB[0] + 0.2, Y, IB[1] - 1.6), rdr = place(K.root, bit({ color: PAL.cyan, scale: 1.1 })), pl = beam([[IB[0] + 0.4, Y + 1.4, IB[1] - 0.6], [IB[0] + 1.4, Y + 1.8, IB[1] + 0.4], [IB[0] + 2.2, Y + 0.8, IB[1] + 1.4]], { color: PAL.amber, r: 0.08, k: 2, segs: 40 }); K.root.add(pl.g);
      const gh = [place(K.root, ring(3, { color: PAL.steel, w: 0.1, k: 1 }), IA[0], Y + 0.03, IA[1]), place(K.root, ring(3, { color: PAL.steel, w: 0.1, k: 1 }), IB[0], Y + 0.03, IB[1])];
      const L = {
        plus: tag(K.root, 'Gain: opens instantly', 'ok', 0.62, -13.4, Y + 5.4, 4.6), minus: tag(K.root, 'Price: more writes, seconds late', 'warn', 0.62, -7.4, Y + 3.8, 2.2),
        now: tag(K.root, 'Now: replicas · push on write', 'name', 0.66, -10.8, Y + 4.8, -4), cA: tag(K.root, 'If: writes near the limit', 'warn', 0.58, -0.6, Y + 5.4, -5.4), cB: tag(K.root, 'If: million-follower authors', 'warn', 0.58, -3.2, Y + 0.3, 9.4),
        a: tag(K.root, 'Partition · Lesson 7', 'ok', 0.64, IA[0], Y + 4.1, IA[1]), b: tag(K.root, 'Push-pull mix · Lesson 17', 'ok', 0.64, IB[0], Y + 4.1, IB[1] - 1), no: tag(K.root, 'Not yet: gates stay closed', 'info', 0.66, 5, Y + 3.4, 0.5),
      };
      const T = { push: K.say('With push', -0.1), cost: K.say('the price is more writes', -0.1), when: K.say('Also write down when', 0), now: K.say('Today, a primary', -0.1), a: K.say('When measurements show the primary', -0.2), a2: K.say('partition. If', -0.2), b: K.say('If million', -0.1), b1: K.say('million-follower authors', 0), b2: K.say('switch to a push-pull mix', -0.2), no: K.say('Until then', -0.1) };
      return { IA, IB, isA, isB, db, rp, rl, wk, ca, ph, ids, rd, road, gt, mt, sh, cb, st, rdr, pl, gh, L, T };
    },
    update(s, lt, d, K) {
      const { T, L, IA, IB } = s;
      const [cp, ct] = camK(lt, [[0, [-7, 15, 27], [-7, 1.6, 0.4]], [T.when, [-6, 15.5, 28], [-6, 1.6, 0.4]], [T.now + 1.8, [-5, 18, 31], [-4, 1.4, 0]], [T.a + 0.8, [0, 22, 35], [0.8, 0.8, -0.4]], [T.no, [0, 22, 35], [0.8, 0.8, 0.2]], [d, [-1, 22.5, 35.5], [0.2, 0.8, 0.4]]]);
      K.cam.set(cp, ct, 38); K.fx.dof(0.5, 0.32, 1.6);
      const shut = eIO(P(lt, T.no, T.no + 0.8)), oA = eIO(P(lt, T.a2 - 0.6, T.a2)) * (1 - shut), oB = eIO(P(lt, T.b2 - 0.6, T.b2)) * (1 - shut);
      s.db.fill(0.45); s.rp.fill(0.45); s.rl.flow(lt).draw(1); s.ca.fill(0.5); s.wk.work(lt, 1).visor(PAL.cyan); s.ph.set(lt > T.push + 0.8 ? 4 : 2, [PAL.lime, PAL.cyan, PAL.cyan, PAL.cyan]);
      s.ids.forEach((p, i) => { const u = (((lt * 0.7 + i / 8) % 1) + 1) % 1; p.at(arc([-8, Y + 2, 0.8], [-9.4, Y + 2.2, 6], u, 1.4)).show(Math.min(1, u * 6, (1 - u) * 6)); });
      s.rd.forEach((p, i) => { const k = P(lt, T.push + 0.2 + i * 0.2, T.push + 1.0 + i * 0.2); p.at(arc([-9.4, Y + 2, 6], [-14.4, Y + 2, 4.8], k, 0.8)).show(k > 0 && k < 1 ? 1 : 0); });
      const vis = P(lt, T.when, T.when + 0.8);
      [[oA, T.a, T.a2, 0], [oB, T.b1, T.b2, 1]].forEach(([o, t, t2, i]) => {
        s.gt[i].open(o).lamp(o > 0.5 ? PAL.lime : PAL.red); s.road[i].draw(vis).flow(lt * (o > 0.5 ? 1 : 0.15)).color(o > 0.5 ? PAL.lime : PAL.steel, o > 0.5 ? 2 : 1);
        const v = lerp(i ? 12 : 30, 88, eIO(P(lt, t, t2 - 0.2))) - (i ? 76 : 58) * shut; s.mt[i].set(v, v > 80 ? PAL.red : PAL.cyan).limit(PAL.amber, v > 80 ? 3 : 2);
        s.gh[i].color(o > 0.5 ? PAL.lime : PAL.steel, o > 0.5 ? 1.8 : 1); s.gh[i].show(1);
      });
      s.sh.forEach((o, i) => { bump(o, eBack(P(oA, 0.4 + i * 0.12, 0.72 + i * 0.12))); o.fill(0.35); });
      const kb = eBack(P(oB, 0.4, 0.9)); bump(s.st, kb); s.st.fill(0.6); s.rdr.at(IB[0] + 2.4, Y, IB[1] + 1.6).look(IB[0], IB[1]).show(kb); s.pl.draw(eOut(P(oB, 0.7, 1))).flow(lt);
      const kc = eBack(P(lt, T.b1, T.b1 + 0.5)) * (1 - shut), go = eIO(P(lt, T.b2 - 0.1, T.b2 + 0.9)), c = go > 0 ? s.road[1].at(go) : { x: -2.2, y: Y, z: 3.2 }; // 大 V 走过门，到对面的岛
      const cx = go >= 1 ? IB[0] - 2.4 : lerp(-2.2, IB[0] - 2.4, go), cz = lerp(3.2, IB[1] + 0.4, go);
      s.cb.at(cx, (go > 0 && go < 1 ? c.y - 0.2 : Y) + hop((lt * 2) % 1) * 0.3, cz).face(Math.PI / 2).show(kc);
      L.plus.show(pulse(lt, T.push, T.now, 0.25)); L.minus.show(pulse(lt, T.cost, T.now, 0.25)); L.now.show(inn(lt, T.now));
      L.cA.show(inn(lt, T.a)); L.cB.show(inn(lt, T.b + 0.2)); L.a.show(inn(lt, T.a2 + 0.1) * (1 - shut)); L.b.show(inn(lt, T.b2 + 0.1) * (1 - shut)); L.no.show(inn(lt, T.no + 0.4));
    },
  },

  // ───────── 第八步：怎么坏、怎么发现、怎么恢复 ─────────
  fail: {
    mood: 'action', stage: 'Step 8 · Plan for failure', portrait: { view: { w: 1200 } },
    build(K) {
      const S = site(K), mon = place(K.root, monitor(), 5.2, Y, -8.4);
      const pj = place(K.root, packet(PAL.amber, 0.6)), fx = place(K.root, burst({ color: PAL.red, n: 26, spread: 2.4, up: 2 }), WK[1][0], Y + 1, WK[1][1]), fc = place(K.root, burst({ color: PAL.red, n: 26, spread: 2.4, up: 2, seed: 8 }), N.cache[0], Y + 1.5, N.cache[1]);
      const re = beam([[N.db[0] + 1.6, Y + 2.2, N.db[1] + 0.6], [2.2, Y + 5.2, 0], [N.cache[0] - 0.6, Y + 2.8, N.cache[1] - 0.6]], { color: PAL.lime, r: 0.1, k: 2 }); K.root.add(re.g);
      const rp = Array.from({ length: 8 }, () => place(K.root, packet(PAL.lime, 0.36))), id1 = [0, 1].map(() => place(K.root, packet(PAL.amber, 0.45)));
      const wait = Array.from({ length: 5 }, (_, i) => place(K.root, packet(i === 4 ? PAL.red : PAL.amber, 0.45)));
      const L = { crash: tag(K.root, '✕ Crashed', 'bad', 0.62, WK[1][0] + 0.8, Y + 3.2, WK[1][1]), re: tag(K.root, 'Task redelivered', 'warn', 0.6, 1, Y + 2.4, -0.5), one: tag(K.root, 'Same ID counts once', 'ok', 0.62, N.cache[0], Y + 4.0, N.cache[1]), lost: tag(K.root, '✕ Cache lost', 'bad', 0.62, N.cache[0], Y + 4.0, N.cache[1]), redo: tag(K.root, 'Recompute from database', 'ok', 0.62, 1.4, Y + 6.2, 0), up: tag(K.root, 'Machine: up', 'info', 0.58, 5.2, Y + 6.4, -8.4), old: tag(K.root, 'Oldest task: 42 s (example)', 'bad', 0.62, 5.2, Y + 5.3, -8.4) };
      const T = { crash: K.say('A worker crashes', 0.1), re: K.say('its task is redelivered', -0.1), twice: K.say('the same ID', -0.1), lost: K.say('The cache is lost', -0.1), redo: K.say('recompute it from', 0), find: K.say('How do you find out', -0.1), up: K.say('Don\'t just check', -0.1), old: K.say('watch how long', 0), drill: K.say('rehearse recovery', -0.4), q: [K.say('how it breaks', -0.2), K.say('how you notice', -0.2), K.say('how you recover', -0.2)] };
      return { S, mon, pj, fx, fc, re, rp, id1, wait, L, T };
    },
    update(s, lt, d, K) {
      const { S, T, L } = s; S.base(lt);
      const [cp, ct] = camK(lt, [[0, [4, 27, 30], [2.6, 0.6, 0.4]], [T.crash, [5, 21, 28], [5.2, 1, 0.6]], [T.lost, [5, 21, 28], [4.8, 1, 1.0]], [T.find + 0.4, [5, 20, 27], [5.2, 1.4, -1.2]], [T.drill, [4, 25, 30], [3.4, 0.8, 0]], [d, [3.5, 26, 31], [3, 0.8, 0]]]);
      K.cam.set(cp, ct, 36); K.fx.dof(0.5, 0.32, 1.6);
      const down = P(lt, T.crash, T.crash + 0.4) * (1 - P(lt, T.drill, T.drill + 0.6)); K.fx.mood(0xff2244, 0.28 * Math.max(pulse(lt, T.crash, T.twice, 0.4), pulse(lt, T.lost, T.redo + 0.6, 0.4)));
      const w = S.wk[1]; w.inner.rotation.z = -1.2 * eIn(down); w.inner.position.y = 0.45 * down; if (down > 0.1) w.visor(0x40405a, 0.8).work(0, 0);
      s.fx.play(P(lt, T.crash, T.crash + 1.0)); L.crash.show(pulse(lt, T.crash + 0.1, T.find, 0.25));
      // 任务：队列 → 1 号工作进程（崩）→ 回到队列 → 0 号工作进程
      const a = P(lt, T.crash - 1.6, T.crash - 0.5), b = P(lt, T.crash - 0.5, T.crash - 0.1), c = P(lt, T.re, T.re + 0.7), e = P(lt, T.re + 0.7, T.re + 1.5), f = P(lt, T.re + 1.5, T.re + 1.9);
      const w1 = [WK[1][0] - 0.9, Y + 1.7, WK[1][1]], w0 = [WK[0][0] - 0.9, Y + 1.7, WK[0][1]], qi = [-0.5, Y + 0.8, -0.5], qo = [4.6, Y + 0.8, -0.5];
      s.pj.at(a < 1 ? [lerp(-2.2, 4.6, a), Y + 0.8, -0.5] : b < 1 ? arc(qo, w1, b, 0.8) : c <= 0 ? w1 : c < 1 ? arc(w1, qi, eIO(c), 2.6) : e < 1 ? [lerp(qi[0], qo[0], e), Y + 0.8, -0.5] : arc(qo, w0, f, 0.8)).tint(lt > T.crash && lt < T.re + 0.7 ? PAL.red : PAL.amber).show(a > 0 && f < 1 ? 1 : 0);
      L.re.show(pulse(lt, T.re + 0.2, T.lost, 0.25));
      s.id1.forEach((p, i) => { const k = P(lt, i ? T.twice + 0.4 : T.crash - 0.1, i ? T.twice + 1.2 : T.crash + 0.6); p.at(arc([WK[i ? 0 : 1][0], Y + 2, WK[i ? 0 : 1][1]], [N.cache[0], Y + 2.6, N.cache[1]], k, 1.8)).tint(i && k > 0.85 ? PAL.lime : PAL.amber).show(k > 0 && k < 1 ? 1 : 0); });
      L.one.show(pulse(lt, T.twice + 0.5, T.lost - 0.05, 0.25));
      // 缓存丢失 → 从数据库重建
      const lost = P(lt, T.lost, T.lost + 0.4), back = eIO(P(lt, T.redo + 0.8, T.find + 0.4)); S.cache.fill(0.55 * (1 - lost) + 0.55 * back).color(lost > 0.1 && back < 0.6 ? PAL.red : PAL.amber); s.fc.play(P(lt, T.lost, T.lost + 1));
      L.lost.show(pulse(lt, T.lost, T.redo + 1.0, 0.25)); S.L.cache.show(lt > T.twice + 0.4 && lt < T.redo + 1.0 ? 0 : 1);
      const rk = eOut(P(lt, T.redo, T.redo + 0.6)) * (1 - P(lt, T.find + 0.4, T.find + 0.9)); s.re.draw(rk > 0 ? Math.max(0.01, eOut(P(lt, T.redo, T.redo + 0.6))) : 0).alpha(rk).flow(lt * 1.4); L.redo.show(pulse(lt, T.redo, T.find + 0.6, 0.25));
      s.rp.forEach((p, i) => { const u = (((lt * 0.9 + i / 8) % 1) + 1) % 1, q = s.re.at(u); p.at([q.x, q.y + 0.2, q.z]).show(rk > 0.6 ? Math.min(1, u * 6, (1 - u) * 6) : 0); });
      // 监控：机器在线没用，盯最老的任务
      const kw = P(lt, T.find, T.drill), age = eIO(P(lt, T.old - 0.4, T.old + 1.6)); s.mon.set((i) => 0.22 + 0.06 * Math.sin(i * 2 + lt * 2) + (i / 9) ** 2 * 0.75 * age * (1 - P(lt, T.drill + 0.4, T.drill + 1.2)), PAL.red);
      L.up.show(pulse(lt, T.up, T.old + 0.1, 0.25)); L.old.set(`Oldest task: ${Math.round(lerp(1, 42, age))} s (example)`); L.old.show(pulse(lt, T.old, T.drill + 0.3, 0.25));
      s.wait.forEach((p, i) => { const k = kw > 0 ? inn(lt, T.find + i * 0.1) * (1 - P(lt, T.drill + 0.2 + (4 - i) * 0.15, T.drill + 0.6 + (4 - i) * 0.15)) : 0; p.at([-1.4 + i * 1.4, Y + 0.85 + (i === 4 && age > 0 ? Math.abs(Math.sin(lt * 5)) * 0.35 : 0), -0.5]).show(k * (i === 4 ? 1 + 0.4 * age : 1)); });
      S.L.q.show(lt > T.re && lt < T.lost ? 0 : 1); S.L.wk.show(1);
    },
    hud(s, lt, d, H, K) {
      const T = s.T, o = fadeOut(lt, d), a = inn(lt, T.q[0]) * o;
      H.panel(1400, 430, 470, 330, { accent: H.COL.cyan, a });
      const R = [['How it breaks', H.COL.red, [[T.crash, 'Worker crash'], [T.lost, 'Cache lost']], T.q[0]], ['How you notice', H.COL.amber, [[T.old, 'Age of the oldest task']], T.q[1]], ['How you recover', H.COL.lime, [[T.re, 'Idempotent retry'], [T.redo, 'Rebuild cache']], T.q[2]]];
      R.forEach(([h, c, ls, t], i) => {
        const y = 474 + i * 106; H.txt(h, 1426, y, { size: 26, weight: 800, color: c, a: inn(lt, t) * o });
        if (i === 2) H.txt('+ rehearse', 1648, y, { size: 26, weight: 700, a: inn(lt, T.drill + 0.3) * o });
        ls.forEach(([t1, l], j) => H.txt(l, 1426 + (j ? 222 : 0), y + 42, { size: 26, weight: 600, a: inn(lt, t1 + 0.2) * o }));
      });
    },
  },

  // ───────── 全部讲完 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const R = realm(K);
      const city = [place(K.root, tower({ w: 2.6, d: 2.6, h: 6.4, color: 0x3b3f82, seed: 221 }), 0, Y, -3), place(K.root, tower({ w: 2.2, d: 2.2, h: 4.4, color: 0x463a7e, seed: 222 }), -3.6, Y, -2), place(K.root, silo({ r: 1.2, h: 2.8, color: PAL.indigo }), 3.4, Y, -2.4), place(K.root, silo({ r: 1.0, h: 2, color: PAL.amber, layers: 2 }), 4.4, Y, 1.6), place(K.root, gate({ w: 3, h: 2.6, color: PAL.cyan }), 0, Y, 5.4)];
      const bits = Array.from({ length: 10 }, () => place(K.root, bit({ color: PAL.cyan, scale: 1.1 })));
      const all = K.say('That completes all', -0.3);
      K.meta.stars[0].at = K.say('ask first, then design', -0.3); K.meta.stars[1].at = K.say('dig only where it jams', -0.3); K.meta.stars[2].at = K.say('write down when to change', -0.3);
      return { R, city, bits, all };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-16, 18, p), lerp(26, 36, p), lerp(52, 66, p)], [0, lerp(2, 3, p), 0], 34);
      K.fx.dof(0.5, 0.32, 1.4); K.fx.bloom(0.55, 0.5, 0.9);
      s.city.forEach((o, i) => bump(o, eBack(P(lt, 0.3 + i * 0.2, 0.9 + i * 0.2)))); s.city[0].blink(lt); s.city[1].blink(lt); s.city[4].open(1).lamp(PAL.lime);
      const on = s.all; // 通关那一刻，21 座小岛的光全部连到主岛
      s.R.isles.forEach((o, i) => { o.bob(lt); o.glow(0.4 + 0.6 * P(lt, on + i * 0.06, on + 0.4 + i * 0.06)); });
      s.R.links.forEach((b, i) => b.draw(lerp(0.35, 1, eOut(P(lt, on - 0.4 + i * 0.06, on + 0.8 + i * 0.06)))).flow(lt));
      s.bits.forEach((b, i) => { const a = (i / 10) * TAU + lt * 0.4; b.at(Math.cos(a) * 7, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.6, Math.sin(a) * 7).face(-a).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(1); });
    },
  },
};

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.title.cues = () => [[4.0, 'rise', 0.4]];
scenes.rush.cues = (K, s) => [...s.tB.map((t) => [t + 0.5, 'drop', 0.6]), [s.tFind, 'select', 0.6], [s.tFall + 0.5, 'impact'], [s.tFall + 1.1, 'deny', 0.6]];
scenes.ask.cues = (K, s) => [...s.tq.map((t) => [t, 'packet', 0.6]), [s.te[0], 'reset', 0.5], [s.te[1] + 0.3, 'pop', 0.5], [s.te[2] + 0.2, 'rise', 0.6]];
scenes.assume.cues = (K, s) => [...s.R.map((r) => [r.t0, 'tick', 0.45]), [s.T.tbc, 'chime', 0.5]];
scenes.estimate.cues = (K, s) => [[s.T.post, 'packet', 0.5], [s.T.q1, 'pop', 0.5], [s.T.open, 'packet', 0.5], [s.T.q2, 'pop', 0.5], [s.T.x2, 'rain', 0.5], [s.T.q3, 'rise', 0.7], [s.T.hot, 'impact', 0.5]];
scenes.blueprint.cues = (K, s) => [[s.T.w, 'whoosh', 0.4], [s.T.r, 'whoosh', 0.4], [s.T.s, 'select', 0.4], ...['cli', 'api', 'db', 'q', 'wk', 'cache'].map((k) => [s.T[k] + 0.25, 'pop', 0.5]), [s.T.cut, 'deny', 0.6], [s.T.no + 1.0, 'whoosh', 0.5]];
scenes.flows.cues = (K, s) => [[s.T.w, 'packet', 0.5], [s.T.ok, 'chime', 0.6], [s.T.q, 'packet', 0.5], [s.T.ca + 0.8, 'coin', 0.4], [s.T.r, 'packet', 0.5], [s.T.body, 'packet', 0.4], [s.T.img + 1.1, 'pass', 0.6], [s.T.rev, 'pop', 0.5]];
scenes.tools.cues = (K, s) => [...s.D.map((o) => [o.t0 + 0.55, 'coin', 0.6]), ...[0, 1, 2].map((i) => [s.tAll + 1.1 + i * 0.45, 'shield', 0.6]), [s.tHurt + 0.1, 'deny', 0.4]];
scenes.deep.cues = (K, s) => [[s.T.s0, 'rain', 0.6], [s.T.s1 - 0.3, 'impact', 0.7], [s.T.api + 0.1, 'deny', 0.6], [s.T.add, 'rise', 0.6], [s.T.max + 0.5, 'chime', 0.5], [s.T.dec, 'achieve', 0.3]];
scenes.evolve.cues = (K, s) => [[s.T.push, 'pass', 0.5], [s.T.cost, 'select', 0.5], [s.T.a, 'rise', 0.5], [s.T.a2 - 0.3, 'lock', 0.6], [s.T.b1, 'pop', 0.5], [s.T.b2 - 0.3, 'lock', 0.6], [s.T.no + 0.5, 'drop', 0.6]];
scenes.fail.cues = (K, s) => [[s.T.crash, 'impact', 0.8], [s.T.re, 'rewind', 0.5], [s.T.twice + 1.1, 'shield', 0.5], [s.T.lost, 'impact', 0.7], [s.T.redo, 'rise', 0.6], [s.T.old, 'deny', 0.5], [s.T.drill, 'ff', 0.5]];
