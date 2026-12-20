// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 13 课 · 分布式事务「两边同成同败」
// 复用：闯关动画 ch27（atomic / twopc / tcc / saga 的布景与道具）；local / gap / saga（订酒店版）/ visible / retry / choose 为新做。
import { THREE, PAL, V, island, tower, bit, label, beam, burst, coin, silo, ring, mesh, mat, glowMat, setGlow, place, MONO } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, tag, restyle, arc, camK, vault, keyProp, packet, slab, chip, kiosk, txBox } from '../lib/props.js';

export const meta = {
  no: 13, title: 'Distributed Transactions', en: 'Distributed Transactions', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Both succeed or both fail',
  objectives: ['See it: one transfer, two writes', 'Make both sides all or nothing', 'Survive retries, choose well'],
  stars: [{ word: 'Avoid crossing', sub: 'One shard, one local transaction' }, { word: 'Track in-between', sub: 'Record it, push to the end' }, { word: 'Idempotent steps', sub: 'Carry the ID: retries are safe' }],
  events: [
    { type: 'warn', text: 'A local transaction stops at its DB', at: ['local', 'A local transaction only covers', 0] },
    { type: 'objective', idx: 0, at: ['local', 'vEnd', 0.2] },
    { type: 'problem', text: 'The missing dollar', at: ['atomic', 'This is the missing dollar', -0.1] },
    { type: 'point', text: 'Two-phase commit', at: ['twopc', 'they commit together', 0.6] },
    { type: 'warn', text: 'Coordinator: a single point', at: ['block', 'the coordinator goes down', 0.3] },
    { type: 'point', text: 'TCC', at: ['tcc', 'then confirm', 0.3] },
    { type: 'point', text: 'Status table', at: ['gap', 'in a status table', -0.2] },
    { type: 'solved', text: 'In-transit money is on record', at: ['gap', 'The missing dollar', -0.1], dur: 2.2 },
    { type: 'objective', idx: 1, at: ['gap', 'vEnd', 0.2] },
    { type: 'point', text: 'Saga', at: ['saga', 'Compensate backwards', 0] },
    { type: 'point', text: 'Transfer ID as idempotency key', at: ['retry', 'return the earlier result', 0] },
    { type: 'objective', idx: 2, at: ['choose', 'vEnd', 0.2] },
  ],
};

const DIMC = 'rgba(169,166,214,0.42)'; // 还没讲到的行：先压暗
const Y = 1.2;                    // 岛面高度
const AX = -11, CX = 11, KZ = -13, KY = Y - 0.4; // 账户 A / 账户 C / 协调者岛
const setP = (o, p) => { (o.g || o).position.set(p[0], p[1], p[2]); return o; };
const follow = (l, p, dy, a = 1) => { l.g.position.set(p[0], p[1] + dy, p[2]); l.show(a); };
/** 一次飞行：k∈(0,1) 时可见，标签跟在上方 */
function fly(o, l, a, b, lt, t0, dur = 0.9, h = 2.2) {
  const k = P(lt, t0, t0 + dur), on = k > 0 && k < 1 ? 1 : 0, p = arc(a, b, eIO(k), h);
  o.at(p).show(on); if (l) follow(l, p, 1.15, on); return k;
}

// ───────── 道具（来自 ch27，改为本课版本） ─────────
function padlock(s = 1) {
  const g = new THREE.Group(), m = mat(PAL.amber, { metal: 0.7, rough: 0.3, emissive: PAL.amber, ei: 0.3 });
  g.add(mesh(new RoundedBoxGeometry(1.2, 1.0, 0.5, 3, 0.12), m));
  const sh = mesh(new THREE.TorusGeometry(0.38, 0.1, 10, 24, Math.PI), m); sh.position.y = 0.5; g.add(sh);
  const kh = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), glowMat(0x1a1206, 1)); kh.position.set(0, 0, 0.26); g.add(kh);
  return { g, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k * s)); } };
}
/** 转账封套：玻璃胶囊，里面装着一枚币 */
function capsule(s = 1) {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new RoundedBoxGeometry(1.9, 1.2, 1.3, 3, 0.3), new THREE.MeshPhysicalMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.22, roughness: 0.08, clearcoat: 1, depthWrite: false }));
  glass.position.y = 0.75; glass.renderOrder = 5; g.add(glass);
  const rimM = glowMat(PAL.amber, 1.6);
  for (const sx of [-1, 1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 40), rimM); r.rotation.y = Math.PI / 2; r.position.set(sx * 0.95, 0.75, 0); g.add(r); }
  const base = mesh(new RoundedBoxGeometry(2.1, 0.22, 1.5, 2, 0.08), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.7 })); base.position.y = 0.11; g.add(base);
  const c = coin(); c.g.position.y = 0.78; g.add(c.g);
  const o = { g, c, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k * s)); return o; }, spin(a) { c.g.rotation.y = a; return o; } }; return o;
}
const balLabel = (root, x, y, z, size = 0.9) => place(root, label('$10', { size, color: '#ffe7b0', bg: 'rgba(14,16,44,0.86)', border: PAL.amber, font: MONO }), x, y, z);
/** 余额牌：10 为常态，少了偏橙，多了偏绿（bad=true 时偏红） */
const setBal = (l, v, bad = false) => l.set(`$${v}`, bad ? '#ffb3ba' : v < 10 ? '#ffd29a' : v > 10 ? '#e6ffd6' : '#ffe7b0').show(1);
/** 一座分片金库岛 */
function vaultIsle(root, x, z, name, { r = 6.2, color = PAL.indigo, seed = 3 } = {}) {
  const isl = place(root, island({ r, seed }), x, 0, z);
  const s = place(root, silo({ r: 1.5, h: 3.0, color }), x, Y, z); s.fill(0.55);
  const nm = tag(root, name, 'name', 0.6, x, Y + 0.2, z + 3.0);
  return { isl, silo: s, nm, bl: balLabel(root, x, Y + 4.6, z), x, z };
}
function bridge(root, x0, x1, z = 0, y = Y) {
  const bm = mat(0x6b4a52, { rough: 0.8 }), n = Math.round((x1 - x0) / 1.1), rails = [];
  for (let k = 0; k <= n; k++) { const pl = mesh(new RoundedBoxGeometry(1.0, 0.32, 3.2, 2, 0.1), bm); pl.position.set(x0 + k * (x1 - x0) / n, y - 0.22, z); root.add(pl); }
  for (const sz of [-1, 1]) { const rl = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.08, 0.08), glowMat(PAL.cyan, 1.4)); rl.position.set((x0 + x1) / 2, y + 0.45, z + sz * 1.5); root.add(rl); rails.push(rl); }
  return rails;
}
/** 本课主布景：A 岛、C 岛、木桥；coord=true 时后方有协调者岛和两条指挥光路 */
function wallet(root, { coord = true } = {}) {
  const A = vaultIsle(root, AX, 0, 'Shard 1 · account A', { seed: 4 }), C = vaultIsle(root, CX, 0, 'Shard 2 · account C', { seed: 9, color: PAL.cyan });
  const rails = bridge(root, -5.4, 5.4);
  if (!coord) return { A, C, rails };
  const kg = new THREE.Group(); root.add(kg);
  place(kg, island({ r: 5.2, seed: 14, top: 0x3b4f72, deco: false }), 0, -0.4, KZ);
  const co = place(kg, tower({ w: 2.8, d: 2.8, h: 5.4, color: 0x463a7e, seed: 31 }), 0, KY, KZ);
  const coL = tag(root, 'Coordinator', 'name', 0.66, 0, KY + 8.2, KZ);
  const pA = place(kg, beam([[0, KY + 3.4, KZ + 1.6], [-5.5, Y + 5, -7], [AX, Y + 3.5, -0.6]], { color: PAL.indigo, r: 0.06, k: 1.2 }));
  const pC = place(kg, beam([[0, KY + 3.4, KZ + 1.6], [5.5, Y + 5, -7], [CX, Y + 3.5, -0.6]], { color: PAL.indigo, r: 0.06, k: 1.2 }));
  return { A, C, rails, kg, co, coL, pA, pC };
}
const KT = [0, KY + 4.2, KZ + 1.8], AT = [AX, Y + 3.9, 0], CT = [CX, Y + 3.9, 0]; // 消息端点：协调者、A、C
const KS = [[-1.9, KT[1], KT[2]], [1.9, KT[1], KT[2]]]; // 同时发往两边时错开起点
function walletBase(w, lt, down = 0) {
  w.A.nm.show(1); w.C.nm.show(1);
  if (!w.co) return;
  w.co.blink(lt); w.co.hot(down).load(1 - down * 0.95); w.coL.show(1);
  for (const b of [w.pA, w.pC]) b.draw(1).flow(down > 0.1 ? 0 : lt * 0.8).color(down > 0.5 ? PAL.red : PAL.indigo, 1.2);
}
/** 状态表立牌：若干行发光条 */
function board(rows = 3) {
  const g = new THREE.Group();
  const bd = mesh(new RoundedBoxGeometry(3.4, 2.6, 0.25, 2, 0.1), mat(0x24264d, { rough: 0.5 })); bd.position.y = 2.2; g.add(bd);
  const slots = Array.from({ length: rows }, (_, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.5, 0.1), glowMat(PAL.indigo, 0.8)); m.position.set(0, 3.0 - i * 0.75, 0.16); g.add(m); return m; });
  for (const sx of [-1.2, 1.2]) { const p = mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.0, 8), mat(0x9aa3c7)); p.position.set(sx, 0.5, 0); g.add(p); }
  return { g, slots, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); }, set(i, c, k = 1.2) { setGlow(slots[i].material, c, k); } };
}
/** 信封 */
function envelope() {
  const g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(1.5, 1.0, 0.14, 2, 0.06), mat(0xb9b0e0, { rough: 0.7 })));
  const m = mat(0x7a3f86, { rough: 0.6 });
  for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.06), m); b.position.set(s * 0.36, 0.2, 0.1); b.rotation.z = s * 0.62; g.add(b); }
  return { g, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); } };
}
/** 订酒店的三个服务：一条线上的三座岛 */
const SX = [-10.5, 0, 10.5], SZ = 2.4;
function hotelLine(root) {
  SX.forEach((x, i) => place(root, island({ r: 4.7, seed: 50 + i * 3, deco: false, tiles: true }), x, 0, 0));
  bridge(root, -6.6, -3.9, SZ - 1.6); bridge(root, 3.9, 6.6, SZ - 1.6);
  const hotel = place(root, tower({ w: 3, d: 2.4, h: 3.8, color: 0x3b3f82, seed: 61 }), SX[0], Y, -2);
  const bank = place(root, vault({ s: 0.52 }), SX[1], Y, -2);
  const desk = place(root, kiosk(), SX[2], Y, -2); desk.g.scale.setScalar(1.35);
  const db = SX.map((x, i) => place(root, silo({ r: 0.75, h: 1.6, color: [PAL.indigo, PAL.pink, PAL.cyan][i], layers: 2 }), x + 3.1, Y, -1.2));
  const pads = SX.map((x) => place(root, ring(1.5, { color: PAL.indigo, w: 0.16, k: 1.6 }), x, Y + 0.05, SZ));
  const nm = ['① Hold room', '② Payment', '③ Confirm'].map((t, i) => tag(root, t, 'name', 0.64, SX[i], Y + 0.1, SZ + 2.4));
  const st = SX.map((x) => tag(root, '', 'ok', 0.6, x, Y + 6.4, -2));
  return { hotel, bank, desk, db, pads, nm, st };
}
const run = (lt, b, on) => (on ? hop((lt * 2.6) % 1) * 0.35 : 0);

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const w = wallet(K.root);
      const cs = Array.from({ length: 4 }, () => place(K.root, coin()));
      return { w, cs };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-12, -2, p), lerp(21, 17, p), lerp(44, 38, p)], [lerp(-5, -1, p), 2, -2], 36);
      K.fx.dof(0.5, 0.22, 2.4);
      walletBase(s.w, lt); [s.w.A.nm, s.w.C.nm, s.w.coL, s.w.A.bl, s.w.C.bl].forEach((l) => l.show(0));
      s.cs.forEach((c, i) => { const ph = (((lt * 0.28 + i / 4) % 1) + 1) % 1, k = i % 2 ? 1 - ph : ph; setP(c, arc([AX, Y + 4, 0], [CX, Y + 4, 0], eIO(k), 3.5)); c.g.rotation.set(0, lt * 3 + i, 0); c.show(1.5 * Math.min(1, hop(ph) * 4)); });
    },
  },

  // ───────── 新做：一个库里一个本地事务就够；分片之后管不到隔壁 ─────────
  local: {
    mood: 'calm', stage: 'Problem · One transfer, two writes', portrait: { view: { w: 1200, cx: 580 } },
    build(K) {
      const R = K.root, gA = new THREE.Group(), gC = new THREE.Group(); R.add(gA, gC);
      const A = vaultIsle(gA, 0, 0, 'Account A', { seed: 4 }), C = vaultIsle(gC, 0, 0, 'Account C', { seed: 9, color: PAL.cyan });
      const big = place(R, slab(17, 5.4, PAL.indigo, 0.3), 0, Y, 0);
      const hA = place(gA, slab(8.4, 5.4, PAL.indigo, 0.3), 1.7, Y, 0), hC = place(gC, slab(8.4, 5.4, PAL.cyan, 0.3), -1.7, Y, 0);
      const box = place(R, txBox(16.4, 4.0, 4.6, PAL.cyan), 0, Y + 0.3, 0), bA = place(gA, txBox(5, 4.0, 4.6, PAL.cyan), 0, Y + 0.3, 0);
      const cn = place(R, coin());
      const dbL = tag(R, 'One database', 'name', 0.6, 0, Y + 0.3, 3.0), txL = tag(R, '', 'info', 0.66, 0, Y + 5.6, 0);
      const own = tag(gA, 'Local transaction ends here', 'info', 0.58, 0, Y + 6.4, 0), no = tag(gC, '✕ Out of reach', 'bad', 0.66, 0, Y + 6.4, 0);
      const gap = beam([[-4.5, Y + 1.2, 0], [0, Y + 2.6, 0], [4.5, Y + 1.2, 0]], { color: PAL.red, r: 0.08, k: 1.5, dash: 12 }); R.add(gap.g);
      const T = { deb: K.say('A minus one', -0.1), add: K.say('C plus one', -0.1), db: K.say('both accounts live in one', -0.2), tx: K.say('a local transaction', -0.2), ok: K.say('commit together', -0.1), rb: K.say('or roll back together', 0), sp: K.say('But growing data', 0.1), a: K.say('A lives on one shard', -0.1), only: K.say('A local transaction only covers', -0.1) };
      return { gA, gC, A, C, big, hA, hC, box, bA, cn, dbL, txL, own, no, gap, T };
    },
    update(s, lt, d, K) {
      const T = s.T, sp = eIO(P(lt, T.sp, T.sp + 1.8));
      const cam = camK(lt, [[0, [1, 13, 26], [0, 2.4, 0]], [T.sp, [1, 12, 25], [0, 2.4, 0]], [T.sp + 2.0, [4.4, 16, 37], [5, 2.0, 0]], [d, [5, 16, 38], [5.2, 2.0, 0]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.26, 2.0);
      const gx = lerp(6.1, 11, sp); s.gA.position.x = -gx; s.gC.position.x = gx;
      s.big.show(lt < T.sp ? 1 : 0); s.hA.show(lt < T.sp ? 0 : 1); s.hC.show(lt < T.sp ? 0 : 1);
      const back = lt > T.rb + 0.2;
      setBal(s.A.bl, lt > T.deb + 0.3 && !back ? 9 : 10); setBal(s.C.bl, lt > T.add + 0.7 && !back ? 11 : 10);
      const ck = P(lt, T.deb + 0.2, T.add + 0.7); setP(s.cn, arc([-gx, Y + 3.8, 0], [gx, Y + 3.8, 0], eIO(ck), 3)); s.cn.g.rotation.set(0, lt * 4, 0); s.cn.show(ck > 0 && ck < 1 ? 1.6 : 0);
      // 大事务框：提交闪青柠，回滚变琥珀，分片时碎掉
      const okf = pulse(lt, T.ok, T.rb, 0.15), rbf = pulse(lt, T.rb, T.sp, 0.15);
      s.box.show(eBack(P(lt, T.tx, T.tx + 0.5)) * (1 - eIn(P(lt, T.sp - 0.1, T.sp + 0.5)))); s.box.color(rbf > 0.1 ? PAL.amber : okf > 0.1 ? PAL.lime : PAL.cyan, 1.4 + okf * 0.6, 0.04);
      s.dbL.show(inn(lt, T.db) * (1 - P(lt, T.sp - 0.2, T.sp)));
      s.txL.set(lt > T.rb ? '↺ Roll back together' : lt > T.ok ? '✓ Commit together' : 'One local transaction'); restyle(s.txL, lt > T.rb ? 'warn' : lt > T.ok ? 'ok' : 'info'); s.txL.show(inn(lt, T.tx + 0.1) * (1 - P(lt, T.sp - 0.1, T.sp + 0.2)));
      s.A.nm.set(sp > 0.5 ? 'Shard 1 · account A' : 'Account A').show(1); s.C.nm.set(sp > 0.5 ? 'Shard 2 · account C' : 'Account C').show(1);
      s.bA.show(eBack(P(lt, T.only, T.only + 0.5))); s.bA.color(PAL.cyan, 1.5, 0.05);
      s.own.show(inn(lt, T.only + 0.1)); s.no.show(inn(lt, T.only + 0.7));
      s.gap.draw(eOut(P(lt, T.a + 0.2, T.a + 1.2))).flow(lt * 0.6);
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.a + 0.3), fadeOut(lt, d));
      H.card(1330, 620, 530, { tag: 'TWO WRITES', title: 'One transfer, two DBs', lines: [['Shard 1: A −1', H.COL.ink], ['Shard 2: C +1', H.COL.ink], ['One DB\'s transaction can\'t wrap both', H.COL.red]], color: H.COL.red, a, size: 24 });
    },
  },

  // ───────── 朴素做法 → 首领：消失的一美元（ch27 atomic，加「先加后扣」） ─────────
  atomic: {
    mood: 'action', stage: 'Naive way · Deduct, then add', portrait: { view: { w: 1200, cx: 630 } },
    build(K) {
      const w = wallet(K.root, { coord: false });
      const cn = place(K.root, coin()), cn2 = place(K.root, coin());
      const bolt = beam([[0.6, Y + 13, -1], [-0.8, Y + 9.5, 0.4], [0.9, Y + 7, -0.3], [-0.5, Y + 4.6, 0.3], [0.2, Y + 2.2, 0]], { color: PAL.red, r: 0.14, k: 2.4, dash: 4 }); K.root.add(bolt.g);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }), 0, Y + 2.2, 0);
      const shard = place(K.root, burst({ color: PAL.amber, n: 16, size: 0.12, spread: 2, up: 2, seed: 7 }), 0, Y + 2.2, 0);
      const L = { m: tag(K.root, '−1', 'warn', 0.8, AX, Y + 6.2, 0), lost: tag(K.root, '✕ Crash: the dollar is gone', 'bad', 0.7, 0, Y + 4.4, 0), wait: tag(K.root, 'Still waiting for +1…', 'name', 0.6, CX, Y + 6.2, 0), plus: tag(K.root, '+1', 'ok', 0.8, CX, Y + 6.2, 0), noDeb: tag(K.root, 'Crashed before deducting', 'bad', 0.62, AX, Y + 6.2, 0), spent: tag(K.root, 'C already spent it', 'bad', 0.62, CX + 1, Y + 2.8, 4.6), seam: tag(K.root, 'The gap between two writes', 'bad', 0.7, 0, Y + 4.4, 0) };
      const buyer = place(K.root, bit({ color: PAL.pink, scale: 1.2 }));
      const seam = place(K.root, ring(2.2, { color: PAL.red, w: 0.16, k: 2 }), 0, Y + 0.12, 0);
      const T = { a: K.say('take a dollar from A', 0), f: K.say('the program crashes', 0), gone: K.say('the money is gone', -0.2), rev: K.say('Add first', -0.1), f2: K.say('Crash midway', 0.1), more: K.say('an extra dollar', -0.1), sp: K.say('C may have already', 0), seam: K.say('Changing the order', 0) };
      return { w, cn, cn2, bolt, boom, shard, L, buyer, seam, T };
    },
    update(s, lt, d, K) {
      const T = s.T, rw = T.rev - 0.3, two = lt > rw, h1 = T.f + 0.2, h2 = T.f2 + 0.2;
      const red = Math.max(eOut(P(lt, h1, h1 + 1.2)) * (1 - 0.35 * P(lt, rw, rw + 0.5)), 0);
      K.fx.mood(0xff2244, 0.08 + 0.45 * red);
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(2, 5, p), lerp(15, 17, p), lerp(34, 37, p)], [lerp(3.8, 4.8, p), 1.9, 0], 38); K.fx.dof(0.5, 0.26, 2.0);
      K.fx.flash(0.6, 0.8, 1, 0.35 * pulse(lt, rw - 0.15, rw + 0.45, 0.15));
      walletBase(s.w, lt);
      // 第一遍：先扣后加
      const deb = !two && lt > T.a + 0.3, tFly = T.a + 1.3;
      setBal(s.w.A.bl, deb ? 9 : 10); s.w.A.silo.fill(deb ? 0.45 : 0.55);
      const up = eOut(P(lt, T.a + 0.3, T.a + 0.9)), go = P(lt, tFly, h1);
      setP(s.cn, go > 0 ? arc([AX, Y + 5.2, 0], [0, Y + 2.4, 0], eIO(go), 1.5) : [AX, lerp(Y + 3.6, Y + 5.2, up), 0]); s.cn.g.rotation.set(0, lt * 4, 0); s.cn.show(!two && lt > T.a + 0.3 && lt < h1 ? 2 : 0);
      s.L.m.show(0); s.L.lost.show(!two ? pulse(lt, h1 + 0.3, rw, 0.25) : 0); s.L.wait.show(!two ? pulse(lt, h1 + 0.8, rw, 0.25) : 0);
      // 第二遍：先加后扣
      const add = lt > T.rev + 0.8, used = lt > T.sp + 0.5;
      setBal(s.w.C.bl, add ? (used ? 10 : 11) : 10); s.w.C.silo.fill(add && !used ? 0.65 : 0.55);
      s.L.plus.show(pulse(lt, T.rev + 0.8, T.f2 + 0.6, 0.25)); s.L.noDeb.show(pulse(lt, h2 + 0.3, T.seam + 0.2, 0.3));
      const bk = P(lt, T.f2, T.f2 + 1.4), bz = lerp(13, 5, eOut(bk));
      s.buyer.at(CX - 3.6, Y + (bk < 1 ? hop((lt * 2.4) % 1) * 0.3 : hop(P(lt, T.sp + 0.5, T.sp + 0.9)) * 0.6), Math.max(bz - 2, 3)).face(bk < 1 ? Math.PI : 0.3).tint(PAL.pink).show(bk > 0.35 ? eBack(P(bk, 0.35, 0.6)) : 0);
      const ck = P(lt, T.sp, T.sp + 0.8); setP(s.cn2, arc([CX, Y + 3.6, 0], [CX - 3.6, Y + 2.0, 3], eIO(ck), 1.8)); s.cn2.g.rotation.set(0, lt * 4, 0); s.cn2.show(ck > 0 ? 1.2 : 0);
      s.L.spent.g.position.set(CX - 4.2, Y + 3.5, 3); s.L.spent.show(inn(lt, T.sp + 0.7));
      // 两次崩溃
      const h = two ? h2 : h1;
      s.bolt.draw(eOut(P(lt, h - 0.25, h))).flow(lt * 2).alpha(lt > h - 0.25 ? 1 - P(lt, h + 0.5, h + 1.0) : 0);
      s.boom.play(P(lt, h, h + 1.1)); s.shard.play(two ? 0 : P(lt, h, h + 1.4));
      K.cam.shake(0.3 * pulse(lt, h, h + 0.9, 0.12));
      for (const r of s.w.rails) setGlow(r.material, (lt > h1 && !two) || lt > h2 ? PAL.red : PAL.cyan, 1.4);
      s.seam.show(eBack(P(lt, T.seam, T.seam + 0.5))); s.seam.color(PAL.red, 1.8 + 0.6 * Math.sin(lt * 6)); s.L.seam.show(inn(lt, T.seam + 0.1));
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d), two = lt > T.rev - 0.3;
      const a = (two ? inn(lt, T.more) : inn(lt, T.gone) * (1 - P(lt, T.rev - 0.7, T.rev - 0.35))) * o;
      if (a <= 0) return;
      const x0 = 1330, y0 = 640, w = 530; H.panel(x0, y0, w, 168, { accent: H.COL.red, a });
      H.txt('Balance check (example)', x0 + 26, y0 + 40, { size: 21, weight: 800, color: H.COL.red, a });
      const used = lt > T.sp + 0.5;
      H.txt(two ? (used ? '$10 + $10 + $1 spent' : '$10 + $11 = $21') : '$9 + $10 = $19', x0 + 26, y0 + 96, { size: used ? 36 : 40, weight: 700, f: H.MONO, a });
      H.txt(two ? 'Should be $20: $1 extra' : 'Should be $20: $1 short', x0 + 26, y0 + 142, { size: 24, color: H.COL.mute, a });
    },
  },

  // ───────── 武器一：两阶段提交（ch27 twopc 第一轮，加「中止」） ─────────
  twopc: {
    mood: 'action', stage: 'Solution 1 · Two-phase commit', portrait: { view: { w: 1200, cx: 630 } },
    build(K) {
      const R = K.root, w = wallet(R);
      const locks = [AX, CX].map((x) => place(R, padlock(1.0), x, Y + 2.2, 2.2));
      const mk = (t, c, st) => ({ p: place(R, packet(c, 0.6)), l: tag(R, t, st, 0.56) });
      const ask = [0, 1].map(() => mk('Prepare?', PAL.cyan, 'info')), yes = [0, 1].map(() => mk('Yes', PAL.lime, 'ok')), cmt = [0, 1].map(() => mk('Commit', PAL.lime, 'ok'));
      const bad = mk('No', PAL.red, 'bad'), ab = [0, 1].map(() => mk('Abort', PAL.amber, 'warn'));
      const pend = [tag(R, 'Change ready: −1', 'warn', 0.56, AX, Y + 6.3, 0), tag(R, 'Change ready: +1', 'warn', 0.56, CX, Y + 6.3, 0)];
      const boom = place(R, burst({ color: PAL.lime, n: 24, spread: 2.4, up: 2.4 }), AX, Y + 4, 0), boom2 = place(R, burst({ color: PAL.lime, n: 24, spread: 2.4, up: 2.4, seed: 8 }), CX, Y + 4, 0);
      const T = { co: K.say('Bring in a coordinator', -0.2), p: K.say('the coordinator asks both', 0), do: K.say('Each database gets its change', -0.1), lk: K.say('locks it', -0.1), y: K.say('After yes', -0.1), c: K.say('if all say yes', -0.3), ab: K.say('If one says no', -0.1), why: K.say('It works because', 0), pr: K.say('collect every promise', -0.2) };
      return { w, locks, ask, yes, cmt, bad, ab, pend, boom, boom2, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(4, 5.6, p), lerp(19, 18, p), lerp(36.5, 37.5, p)], [5.3, 2.2, -3], 38); K.fx.dof(0.5, 0.28, 1.8);
      walletBase(w, lt);
      const kr = eBack(P(lt, T.co, T.co + 0.7)); w.kg.position.y = (1 - eOut(P(lt, T.co, T.co + 0.8))) * -14; w.kg.visible = kr > 0.01; w.coL.show(inn(lt, T.co + 0.6));
      const rw = T.ab - 0.1, two = lt > rw; K.fx.flash(0.6, 0.8, 1, 0.3 * pulse(lt, rw - 0.15, rw + 0.35, 0.12));
      [AT, CT].forEach((e, i) => {
        const KT = KS[i];
        fly(s.ask[i].p, s.ask[i].l, KT, e, lt, T.p + 0.1, 1.1); fly(s.yes[i].p, s.yes[i].l, e, KT, lt, T.y, 1.0);
        fly(s.cmt[i].p, s.cmt[i].l, KT, e, two ? -1 : lt, T.c, 0.8); fly(s.ab[i].p, s.ab[i].l, KT, e, lt, T.ab + 1.0, 0.8);
      });
      fly(s.bad.p, s.bad.l, CT, KS[1], lt, T.ab + 0.1, 0.8);
      const tOk = T.c + 0.8, tNo = T.ab + 1.8;
      const on = two ? 1 - P(lt, tNo, tNo + 0.3) : P(lt, T.lk, T.lk + 0.3) * (1 - P(lt, tOk, tOk + 0.3));
      s.locks.forEach((l, i) => { l.show(eBack(on)); l.g.position.y = Y + 2.2 + (1 - on) * 1.2; l.g.rotation.y = Math.sin(lt * 2 + i) * 0.2; });
      const pd = two ? 1 - P(lt, tNo, tNo + 0.3) : inn(lt, T.do + 0.2) * (1 - P(lt, tOk, tOk + 0.2)); s.pend.forEach((l) => l.show(pd));
      const done = !two && lt > tOk; setBal(w.A.bl, done ? 9 : 10); setBal(w.C.bl, done ? 11 : 10);
      s.boom.play(two ? 0 : P(lt, tOk, tOk + 0.9)); s.boom2.play(two ? 0 : P(lt, tOk, tOk + 0.9));
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d), a0 = inn(lt, T.p - 0.2) * o;
      if (a0 <= 0) return;
      const rows = [['① Prepare', 'Change ready, locked, no backing out', T.p - 0.2, H.COL.ink], ['② Commit', 'All say yes → commit together', T.c - 0.2, H.COL.lime], ['✕ Abort', 'One says no → everyone aborts', T.ab, H.COL.amber]];
      H.panel(1330, 320, 530, 268, { accent: H.COL.cyan, a: a0 });
      rows.forEach(([t, sub, t0, c], i) => { const a = (0.3 + 0.7 * inn(lt, t0)) * a0; H.txt(t, 1356, 370 + i * 80, { size: 29, weight: 800, a, color: c }); H.txt(sub, 1356, 404 + i * 80, { size: 23, a, color: H.COL.mute }); });
      H.card(1330, 640, 530, { tag: 'WHY IT WORKS', title: 'Promises first, then act', lines: [['No commit until all promise', H.COL.mute]], color: H.COL.lime, a: inn(lt, T.why) * o, size: 23 });
    },
  },

  // ───────── 2PC 的代价：持锁、阻塞、协调者单点（ch27 twopc 第二轮，加恢复） ─────────
  block: {
    mood: 'action', stage: 'Cost · Waiting with locks held', portrait: { view: { w: 1200, cx: 630 } },
    build(K) {
      const R = K.root, w = wallet(R);
      const locks = [AX, CX].map((x) => place(R, padlock(1.1), x, Y + 2.2, 2.2));
      const q = Array.from({ length: 8 }, () => place(R, bit({ color: PAL.cyan, scale: 0.9 })));
      const wl = [AX, CX].map((x) => tag(R, 'Waiting for the lock', 'warn', 0.56, x, Y + 0.1, 6.2));
      const ask = [AX, CX].map((x) => tag(R, 'Commit? Roll back?', 'bad', 0.62, x, Y + 6.4, 0));
      const down = tag(R, '✕ Coordinator down', 'bad', 0.66, 0, KY + 8.2, KZ);
      const boom = place(R, burst({ color: PAL.red, n: 26, spread: 3, up: 3 }), 0, KY + 5.4, KZ);
      const log = place(R, chip('Commit', PAL.lime, 4.0, 1.2), 4.4, KY + 1.0, KZ + 3.0); log.g.rotation.x = 0.7;
      const logL = tag(R, 'Decision saved before the crash', 'ok', 0.56, 5.4, KY + 3.4, KZ + 2.4);
      const cm = [0, 1].map(() => ({ p: place(R, packet(PAL.lime, 0.6)), l: tag(R, 'Commit', 'ok', 0.56) }));
      const T = { hold: K.say('you must hold the locks', -0.1), q: K.say('other requests queue up', -0.6), dn: K.say('the coordinator goes down', 0.6), wait: K.say('Neither side dares', -0.1), log: K.say('Saving the decision', -0.1), rec: K.say('resuming after recovery', -0.1), cost: K.say('But the locks and the cross-node', -0.1) };
      return { w, locks, q, wl, ask, down, boom, log, logL, cm, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(5.6, 4.4, p), lerp(18, 17, p), lerp(36.5, 37.5, p)], [5.3, 2.0, -2], 38); K.fx.dof(0.5, 0.28, 1.8);
      const dn = P(lt, T.dn, T.dn + 0.5) * (1 - P(lt, T.rec, T.rec + 0.6));
      K.fx.mood(0xff2244, 0.28 * dn); K.cam.shake(0.2 * pulse(lt, T.dn, T.dn + 0.8, 0.12));
      walletBase(w, lt, dn); for (const v of [w.A, w.C]) v.nm.show(1 - pulse(lt, T.q, T.rec + 2.6, 0.3)); s.down.show(dn > 0.4 ? inn(dn, 0.4, 0.4) : 0); w.coL.show(dn > 0.4 ? 0 : 1);
      s.boom.play(P(lt, T.dn, T.dn + 1.2));
      const tc = T.rec + 0.5, tr = tc + 0.9, on = eBack(P(lt, 0.3, 0.8)) * (1 - P(lt, tr, tr + 0.3));
      s.locks.forEach((l, i) => { l.show(on * (1 + 0.15 * pulse(lt, T.hold, T.hold + 0.8, 0.2))); l.g.position.y = Y + 2.2; l.g.rotation.y = Math.sin(lt * 2 + i) * 0.2; });
      [AT, CT].forEach((e, i) => fly(s.cm[i].p, s.cm[i].l, KS[i], e, lt, tc, 0.9));
      setBal(w.A.bl, lt > tr ? 9 : 10); setBal(w.C.bl, lt > tr ? 11 : 10);
      s.ask.forEach((l) => l.show(pulse(lt, T.wait, tr, 0.3)));
      s.q.forEach((b, i) => {
        const side = i % 2 ? CX : AX, j = Math.floor(i / 2), t0 = T.q + i * 0.3, in1 = eOut(P(lt, t0, t0 + 1.3)), out = P(lt, tr + 0.2 + j * 0.35, tr + 0.8 + j * 0.35);
        b.at(lerp(lerp(side + 3.6, side - (i % 2 ? 3.4 : 2.4) + j * 1.6, in1), side, out), Y + (in1 < 1 ? hop((Math.max(0, lt - t0) * 2.4) % 1) * 0.3 : hop(out) * 0.8), lerp(4.6, 2.6, out)).face(out > 0 ? Math.PI : -0.9).tint(out > 0 ? PAL.lime : PAL.cyan, 0.15).blink((lt + i) % 2.4 < 0.15).show(lt > t0 ? eBack(P(lt, t0, t0 + 0.3)) * (1 - P(out, 0.7, 1)) : 0);
      });
      s.wl.forEach((l) => l.show(pulse(lt, T.q + 0.9, tr, 0.3)));
      s.log.show(eBack(P(lt, T.log, T.log + 0.5))); s.logL.show(inn(lt, T.log + 0.3)); s.log.color(PAL.lime, 1.6);
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d), c1 = lt > T.log ? H.COL.lime : DIMC;
      H.card(1330, 600, 530, { tag: 'COST', title: 'Say yes, then wait', lines: [['Locks held, others queue', H.COL.ink], ['Coordinator down: both stuck', lt > T.dn ? H.COL.red : DIMC], ['Save decision, resume: helps', c1], ['Locks + round trips: remain', lt > T.cost ? H.COL.amber : DIMC]], color: H.COL.red, a: inn(lt, T.hold) * o, size: 24 });
    },
  },

  // ───────── 武器二：TCC（ch27 tcc） ─────────
  tcc: {
    mood: 'action', stage: 'Solution 2 · TCC', portrait: { view: { w: 1200, cx: 630 } },
    build(K) {
      const R = K.root, w = wallet(R);
      const cp = place(R, capsule(1.5)), cpl = tag(R, 'Transfer ID T-01', 'warn', 0.58);
      const locks = [AX, CX].map((x) => place(R, padlock(1.0), x, Y + 2.2, 2.2));
      const cn = place(R, coin());
      const L = { nop: tag(R, 'Does nothing', 'name', 0.6, CX, Y + 6.3, 0), okA: tag(R, '✓ Success', 'ok', 0.62, AX, Y + 6.3, 0), okC: tag(R, '✓ Success', 'ok', 0.62, CX, Y + 6.3, 0), bad: tag(R, '✕ Failed', 'bad', 0.66, CX, Y + 6.3, 0), plus: tag(R, '+1 arrives', 'ok', 0.66, CX, Y + 6.3, 0), back: tag(R, '+1 returned', 'warn', 0.66, AX, Y + 6.3, 0) };
      const T = { lk: K.say('Don\'t want to hold locks'), rel: K.say('releases its locks', -0.1), t: K.say('First, try', 0), deb: K.say('A pays one dollar', 0), n: K.say('C does nothing', -0.1), ok: K.say('If both succeed', 0), cf: K.say('then confirm', 0), f: K.say('If either fails', 0), ca: K.say('then cancel', 0) };
      return { w, cp, cpl, locks, cn, L, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, L = s.L, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(4, 5.6, p), lerp(18, 17, p), lerp(36.5, 37.5, p)], [5.3, 2.0, -2], 38); K.fx.dof(0.5, 0.28, 1.8);
      walletBase(w, lt);
      const rw = T.f - 0.4, two = lt > rw; K.fx.flash(0.6, 0.8, 1, 0.35 * pulse(lt, rw - 0.15, rw + 0.45, 0.15));
      const lk = 1 - eIn(P(lt, T.rel, T.rel + 0.6)); s.locks.forEach((l, i) => { l.show(lk * inn(lt, 0.2)); l.g.position.y = Y + 2.2 + (1 - lk) * 2.5; l.g.rotation.y = Math.sin(lt * 2 + i) * 0.2; });
      const t0 = T.deb + 0.2, tIn = t0 + 1.1, te = 1.5;
      const capX = two ? lerp(0, AX + 1.8, eIO(P(lt, T.ca + 0.1, T.ca + te))) : lerp(0, CX - 1.8, eIO(P(lt, T.cf + 0.1, T.cf + te)));
      const capOn = two ? 1 - P(lt, T.ca + te, T.ca + te + 0.3) : eBack(P(lt, t0 - 0.7, t0 - 0.1)) * (1 - P(lt, T.cf + te, T.cf + te + 0.3)), has = two || lt > tIn;
      setP(s.cp, [capX, Y, 0]); s.cp.show(capOn).spin(lt * 2); s.cp.c.show(has ? 1 : 0); follow(s.cpl, [capX, Y, 0], 3.2, capOn > 0.5 && has ? 1 : 0);
      const fk = P(lt, t0, tIn); setP(s.cn, arc([AX, Y + 3.6, 0], [0, Y + 1.2, 0], eIO(fk), 2.5)); s.cn.g.rotation.set(0, lt * 4, 0); s.cn.show(!two && fk > 0 && fk < 1 ? 1.8 : 0);
      const a = two ? (lt > T.ca + te ? 10 : 9) : lt > t0 ? 9 : 10, c = !two && lt > T.cf + te ? 11 : 10;
      setBal(w.A.bl, a); setBal(w.C.bl, c); w.A.silo.fill(a === 9 ? 0.45 : 0.55); w.C.silo.fill(c === 11 ? 0.65 : 0.55).color(two && lt < T.ca + te ? PAL.red : PAL.cyan);
      L.nop.show(two ? 0 : pulse(lt, T.n, T.ok - 0.05, 0.25)); L.okA.show(two ? 0 : pulse(lt, T.ok, T.cf + 0.6, 0.25)); L.okC.show(two ? 0 : pulse(lt, T.ok + 0.1, T.cf + 0.6, 0.25));
      L.plus.show(two ? 0 : pulse(lt, T.cf + te, Math.max(rw, T.cf + te + 0.3), 0.2)); L.bad.show(two ? pulse(lt, rw + 0.3, d, 0.25) : 0); L.back.show(two ? pulse(lt, T.ca + te, d + 0.5, 0.25) : 0);
    },
    hud(s, lt, d, H) {
      const T = s.T, a = inn(lt, 2.8) * fadeOut(lt, d); if (a <= 0) return;
      const x0 = 1330, y0 = 560, w = 530, rows = [['Try', '−$1', 'No-op'], ['Confirm', 'No-op', '+$1'], ['Cancel', '+$1', 'No-op']];
      const cur = lt < T.t ? -1 : lt < T.cf ? 0 : lt < T.f - 0.4 ? 1 : lt < T.ca ? 0 : 2;
      H.panel(x0, y0, w, 268, { accent: H.COL.amber, a });
      H.txt('Each step: a local transaction', x0 + 24, y0 + 40, { size: 23, weight: 800, color: H.COL.amber, a });
      H.txt('A', x0 + 310, y0 + 82, { size: 23, color: H.COL.mute, a, align: 'center' }); H.txt('C', x0 + 440, y0 + 82, { size: 23, color: H.COL.mute, a, align: 'center' });
      rows.forEach(([n, ca, cc], i) => {
        const y = y0 + 132 + i * 48, on = i === cur, al = a * (on ? 1 : 0.62);
        if (on) { H.x.save(); H.x.globalAlpha = a * 0.22; H.x.fillStyle = i === 2 ? H.COL.amber : H.COL.lime; H.x.fillRect(x0 + 12, y - 33, w - 24, 46); H.x.restore(); }
        H.txt(n, x0 + 24, y, { size: 25, weight: on ? 800 : 600, a: al }); H.txt(ca, x0 + 310, y, { size: 24, align: 'center', a: al }); H.txt(cc, x0 + 440, y, { size: 24, align: 'center', a: al });
      });
    },
  },

  // ───────── 新做：中间状态 + 状态表 → 击败首领；乱序 ─────────
  gap: {
    mood: 'action', stage: 'Solution · Track money in transit', portrait: { view: { w: 1200, cx: 630 } },
    build(K) {
      const R = K.root, w = wallet(R);
      const cp = place(R, capsule(1.5)), cpl = tag(R, 'In transit $1 · T-01', 'warn', 0.62);
      const bd = place(R, board(3), 4.0, KY, KZ + 1.4); bd.g.rotation.y = 0.12;
      const bdL = tag(R, 'Status table', 'ok', 0.58, 4.6, KY + 4.6, KZ + 1.4);
      const cant = tag(R, 'Not arrived, can\'t spend', 'info', 0.6, CX, Y + 6.3, 0), got = tag(R, '+1 arrives', 'ok', 0.66, CX, Y + 6.3, 0);
      const boom = place(R, burst({ color: PAL.red, n: 26, spread: 3, up: 3 }), 0, KY + 5.4, KZ), fin = place(R, burst({ color: PAL.lime, n: 30, spread: 3, up: 3 }), CX, Y + 4, 0);
      const down = tag(R, '', 'bad', 0.62, 0, KY + 8.2, KZ);
      const cxl = { p: place(R, packet(PAL.amber, 0.65)), l: tag(R, 'Cancel T-02', 'warn', 0.58) }, late = { p: place(R, packet(PAL.cyan, 0.65)), l: tag(R, 'Try T-02 (late)', 'info', 0.58) };
      const sh = place(R, ring(2.6, { color: PAL.lime, w: 0.16, k: 2 }), AX, Y + 0.1, 0), rej = tag(R, '✕ T-02 cancelled, rejected', 'bad', 0.62, AX + 0.6, Y + 6.4, 0);
      const T = { sum: K.say('the two balances add up', -0.2), mid: K.say('This is an intermediate state', 0), ord: K.say('Deduct first, add later', 0), tab: K.say('The coordinator records each', 0), cr: K.say('After a crash', -0.1), go: K.say('it follows the table', -0.1), found: K.say('accounted for', 0), oo: K.say('If a cancel arrives first', -0.1), late: K.say('the late try', -0.2), blk: K.say('is blocked by the table', -0.1) };
      return { w, cp, cpl, bd, bdL, cant, got, boom, fin, down, cxl, late, sh, rej, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [5, 15, 34], [5.6, 2.2, -1]], [T.ord, [5, 16, 35], [5.5, 2.2, -2]], [T.tab + 0.8, [5, 18, 36.5], [5.3, 2.4, -3]], [d, [4, 18, 37], [5.2, 2.4, -3]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.3, 1.6);
      const tr = T.go, dn = P(lt, T.cr, T.cr + 0.3) * (1 - P(lt, tr - 0.1, tr + 0.3)), won = P(lt, T.found, T.found + 0.8);
      K.fx.mood(0xff2244, (0.3 + 0.1 * Math.sin(lt * 2)) * (1 - won)); K.cam.shake(0.2 * pulse(lt, T.cr, T.cr + 0.7, 0.12));
      walletBase(w, lt, dn); s.boom.play(P(lt, T.cr, T.cr + 1.0)); w.coL.show(dn > 0.3 ? 0 : 1); s.down.set('✕ Crashed, restarting').show(dn > 0.3 ? 1 : 0);
      // 封套停在半路；恢复后接着推到 C
      const mv = eIO(P(lt, tr + 0.2, tr + 1.4)), x = lerp(0, CX - 1.8, mv), on = 1 - P(lt, tr + 1.4, tr + 1.7), done = lt > tr + 1.4;
      setP(s.cp, [x, Y, 0]); s.cp.show(on).spin(lt * 2); s.cp.c.show(1); follow(s.cpl, [x, Y, 0], 3.2, on);
      setBal(w.A.bl, 9); setBal(w.C.bl, done ? 11 : 10); w.A.silo.fill(0.45); w.C.silo.fill(done ? 0.65 : 0.55); s.fin.play(P(lt, tr + 1.4, tr + 2.4));
      s.cant.show(pulse(lt, T.ord + 0.3, T.cr, 0.3)); s.got.show(pulse(lt, tr + 1.4, T.oo + 0.6, 0.25));
      for (const r of w.rails) setGlow(r.material, done ? PAL.lime : PAL.amber, 1.4);
      const tb = eBack(P(lt, T.tab + 0.1, T.tab + 0.7)); s.bd.show(tb); s.bdL.show(inn(lt, T.tab + 0.4));
      s.bd.set(0, lt > T.tab + 0.8 ? PAL.lime : PAL.indigo, 1.2 + pulse(lt, tr - 0.2, tr + 0.8, 0.2)); s.bd.set(1, done ? PAL.lime : PAL.amber, lt > T.tab + 1.2 ? 1.2 : 0.4); s.bd.set(2, lt > T.oo + 1.0 ? PAL.red : PAL.indigo, lt > T.oo + 1.0 ? 1.2 : 0.4);
      // 乱序：取消先到 A，迟到的尝试被挡下
      fly(s.cxl.p, s.cxl.l, KT, AT, lt, T.oo, 1.0);
      const b0 = T.late, b1 = Math.max(b0 + 1.0, T.blk), kk = P(lt, b0, b1), bk = P(lt, b1, b1 + 0.9), sp = [AX + 1.6, Y + 5, -1.6];
      const lp = bk > 0 ? arc(sp, [AX + 5, Y + 2.5, 1], bk, 2) : arc(KT, sp, eIO(kk), 2); s.late.p.at(lp).tint(bk > 0 ? PAL.red : PAL.cyan).show(kk > 0 && bk < 1 ? 1 - P(bk, 0.7, 1) : 0); follow(s.late.l, lp, 1.15, kk > 0 && bk < 0.1 ? 1 : 0);
      s.sh.show(eBack(P(lt, T.oo + 1.0, T.oo + 1.5))); s.sh.color(bk > 0 && bk < 1 ? PAL.red : PAL.lime, 1.8 + 0.5 * Math.sin(lt * 6)); s.rej.show(inn(lt, b1));
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d), x0 = 1330, y0 = 600, w = 530;
      const a = pulse(lt, T.sum, T.tab + 0.1, 0.3);
      if (a > 0) {
        H.panel(x0, y0, w, 172, { accent: H.COL.amber, a }); H.txt('Intermediate state (example)', x0 + 26, y0 + 40, { size: 22, weight: 800, color: H.COL.amber, a });
        H.txt('$9 + $10 = $19', x0 + 26, y0 + 96, { size: 38, weight: 700, f: H.MONO, a });
        H.txt('The other $1 is in the envelope', x0 + 26, y0 + 144, { size: 24, color: H.COL.mute, a });
      }
      const b = inn(lt, T.tab + 0.4) * o; if (b <= 0) return;
      const done = lt > T.go + 1.4, oo = lt > T.oo + 1.0, rej = lt > Math.max(T.late + 1.0, T.blk);
      H.panel(x0, y0, w, 230, { accent: H.COL.lime, a: b }); H.txt('Status table (example)', x0 + 26, y0 + 40, { size: 22, weight: 800, color: H.COL.lime, a: b });
      ['ID', 'Phase 1', 'Phase 2'].forEach((t, i) => H.txt(t, x0 + [26, 160, 340][i], y0 + 84, { size: 22, color: H.COL.mute, a: b }));
      H.txt('T-01', x0 + 26, y0 + 134, { size: 26, f: H.MONO, a: b }); H.txt('Try ✓', x0 + 160, y0 + 134, { size: 26, a: b, color: H.COL.lime }); H.txt(done ? 'Confirm ✓' : 'Confirm due', x0 + 340, y0 + 134, { size: 26, a: b, color: done ? H.COL.lime : H.COL.amber });
      const c = b * inn(lt, T.oo + 0.9); H.txt('T-02', x0 + 26, y0 + 188, { size: 26, f: H.MONO, a: c }); H.txt(rej ? 'Blocked ✕' : 'Try: none', x0 + 160, y0 + 188, { size: 26, a: c, color: rej ? H.COL.red : H.COL.mute }); H.txt('Cancelled', x0 + 340, y0 + 188, { size: 26, a: c * (oo ? 1 : 0), color: H.COL.amber });
    },
  },

  // ───────── 武器三：Saga（换成订酒店的三步） ─────────
  saga: {
    mood: 'action', stage: 'Solution 3 · Saga', portrait: { view: { w: 1200, cx: 630 } },
    build(K) {
      const R = K.root, h = hotelLine(R);
      const rn = place(R, bit({ color: PAL.cyan, scale: 1.3 }));
      const boom = place(R, burst({ color: PAL.red, n: 24, spread: 2.4, up: 2.4 }), SX[2], Y + 1, SZ);
      const rec = [tag(R, 'Entry ①: payment +$80 (example)', 'ok', 0.56, 0, Y - 1.3, SZ + 3.4), tag(R, 'Entry ②: refund −$80 (example)', 'warn', 0.56, 0, Y - 2.9, SZ + 3.4)];
      const env = place(R, envelope()), envL = tag(R, 'A sent email can\'t be recalled', 'ext', 0.58);
      const comp = tag(R, '', 'warn', 0.6), newL = tag(R, 'Refund is new; the old entry stays', 'warn', 0.6, 0, Y + 8.2, -2);
      const T = { s: [K.say('hold the room', -0.1), K.say('take the payment', -0.1), K.say('confirm the booking', -0.1)], line: K.say('puts them in a line', -0.2), f: K.say('Confirmation failed', 0), cp: K.say('Compensate backwards', -0.1), ref: K.say('refund first', -0.1), rel: K.say('release the room', 0), not: K.say('Compensation does not', 0), nw: K.say('The refund is a new', -0.1), ml: K.say('a sent email', -0.1) };
      const a1 = T.line + 0.2, a2 = Math.min(a1 + 1.8, T.f - 1.7), a3 = T.f - 0.1; // 到达各站的时刻
      return { h, rn, boom, rec, env, envL, comp, newL, T, A: [a1, a2, a3], b2: Math.max(T.ref + 0.3, T.cp + 1.2), b1: 0 };
    },
    update(s, lt, d, K) {
      const T = s.T, h = s.h, [a1, a2, a3] = s.A, b2 = s.b2, b1 = Math.max(T.rel + 0.4, b2 + 1.1);
      const cam = camK(lt, [[0, [3, 13, 28], [2.4, 2.0, 0]], [T.f - 0.4, [4, 13, 29], [3.4, 2.0, 0]], [T.cp + 0.4, [6, 14, 32], [6.2, 1.8, 0]], [d, [5.5, 13, 31], [6.2, 1.8, 0]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.28, 1.8);
      h.hotel.blink(lt); h.bank.open(pulse(lt, a2 - 0.2, a2 + 0.8, 0.3) + pulse(lt, b2 - 0.2, b2 + 0.8, 0.3)).inner(PAL.amber, 1.1);
      const fail = lt > a3 + 0.1, ref = lt > b2, rel = lt > b1;
      h.nm.forEach((l, i) => l.show(inn(lt, T.s[i]))); h.db.forEach((x, i) => x.fill(0.35 + 0.25 * (i === 0 ? lt > a1 && !rel : i === 1 ? lt > a2 && !ref : 0)));
      // 跑者：① → ② → ③ 失败 → 回 ② → 回 ①
      const xr = keys(lt, [[a1 - 1.0, SX[0] - 4.2], [a1, SX[0]], [a2 - 1.1, SX[0]], [a2, SX[1]], [a3 - 1.1, SX[1]], [a3, SX[2]], [b2 - 1.1, SX[2]], [b2, SX[1]], [b1 - 1.0, SX[1]], [b1, SX[0]]], eIO);
      const mov = [[a1 - 1, a1], [a2 - 1.1, a2], [a3 - 1.1, a3], [b2 - 1.1, b2], [b1 - 1, b1]].some(([p, q]) => lt > p && lt < q), back = lt > b2 - 1.1;
      s.rn.at(xr, Y + run(lt, 0, mov), SZ).face(back && !rel ? -Math.PI / 2 : mov ? Math.PI / 2 : 0.15).tint(back ? PAL.amber : fail ? PAL.red : PAL.cyan, 0.4).show(eBack(P(lt, a1 - 1.2, a1 - 0.8)));
      s.boom.play(P(lt, a3, a3 + 1.0)); K.cam.shake(0.15 * pulse(lt, a3, a3 + 0.6, 0.1));
      h.pads[0].color(rel ? PAL.amber : lt > a1 ? PAL.lime : PAL.indigo, 1.6); h.pads[1].color(ref ? PAL.amber : lt > a2 ? PAL.lime : PAL.indigo, 1.6); h.pads[2].color(fail ? PAL.red : PAL.indigo, 1.6); h.pads.forEach((r) => r.show(1));
      h.st[0].set(rel ? '↺ Room released' : '✓ Committed'); restyle(h.st[0], rel ? 'warn' : 'ok'); h.st[0].show(inn(lt, a1 + 0.1));
      h.st[1].set(ref ? '↺ Refunded' : '✓ Committed'); restyle(h.st[1], ref ? 'warn' : 'ok'); h.st[1].show(inn(lt, a2 + 0.1));
      h.st[2].set('✕ Failed'); restyle(h.st[2], 'bad'); h.st[2].show(inn(lt, a3 + 0.1));
      s.comp.set(lt < b2 + 0.2 ? 'Compensate: refund' : 'Compensate: release'); follow(s.comp, [xr, Y, SZ], 2.2, pulse(lt, b2 - 1.2, b1 + 0.3, 0.2));
      // 两条流水：收款、退款都留着
      s.rec.forEach((l, i) => l.show(inn(lt, (i ? b2 : a2) + 0.2)));
      s.newL.show(pulse(lt, T.nw, T.ml, 0.25));
      const ek = eOut(P(lt, a2 + 0.3, a2 + 1.9)), ep = arc([0, Y + 3, 0], [5.6, Y + 6.6, -3], ek, 1.5); setP(s.env, [ep[0], ep[1] + Math.sin(lt * 1.6) * 0.2, ep[2]]); s.env.g.rotation.set(0, Math.sin(lt) * 0.3 - 0.1, 0.06); s.env.show(ek > 0 ? 1.1 : 0);
      follow(s.envL, ep, 1.3, inn(lt, T.ml));
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d);
      H.card(1330, 640, 530, { tag: 'COMPENSATION', title: 'Go forward, undo backward', lines: [['Each step has a reverse action', H.COL.ink], ['Not time travel: a new action', lt > T.not ? H.COL.amber : DIMC]], color: H.COL.amber, a: inn(lt, T.cp + 0.2) * o, size: 24 });
    },
  },

  // ───────── 新做：中间状态看得见；协同式与编排式 ─────────
  visible: {
    mood: 'calm', stage: 'Cost · Intermediate states show', portrait: { view: { w: 1200, cx: 630 } },
    build(K) {
      const R = K.root, h = hotelLine(R);
      const kg = new THREE.Group(); R.add(kg); place(kg, island({ r: 4.4, seed: 21, top: 0x3b4f72, deco: false }), 0, 0.4, -13);
      const orch = place(kg, tower({ w: 2.4, d: 2.4, h: 4.6, color: 0x463a7e, seed: 44 }), 0, Y + 0.4, -13), oL = tag(R, 'Coordinator', 'name', 0.62, 0, Y + 8.0, -13);
      const top = [0, Y + 3.4, -11.6];
      const bm = SX.map((x) => place(kg, beam([top, [x * 0.5, Y + 6.5, -7], [x, Y + 5.2, -2]], { color: PAL.indigo, r: 0.06, k: 1.2 })));
      const ev = [0, 1].map((i) => place(R, beam([[SX[i] + 1, Y + 2.4, SZ], [(SX[i] + SX[i + 1]) / 2, Y + 4.6, SZ], [SX[i + 1] - 1, Y + 2.4, SZ]], { color: PAL.pink, r: 0.07, k: 1.4 })));
      const evL = [0, 1].map((i) => tag(R, 'Event', 'ext', 0.56, (SX[i] + SX[i + 1]) / 2, Y + 5.6, SZ));
      const ep = [0, 1].map(() => place(R, packet(PAL.pink, 0.6))), op = [0, 1, 2].map(() => place(R, packet(PAL.indigo, 0.6)));
      const guest = place(R, bit({ color: PAL.amber, scale: 1.4 }));
      const say = tag(R, 'Is my booking done?', 'warn', 0.6), ans = tag(R, '', 'ok', 0.7, SX[2], Y + 8.0, -2);
      const T = { pd: K.say('The payment is in', -0.1), un: K.say('the booking is not confirmed', -0.1), q: K.say('the guest checks', -0.4), s: K.say('Say honestly', 0.2), no: K.say('Don\'t rush to report', 0), ch: K.say('Choreography', -0.1), ev: K.say('services listen for events', 0), mess: K.say('the flow is scattered', 0), or: K.say('Orchestration', -0.2), co: K.say('one coordinator directs', 0), w: K.say('Wallets usually choose it', 0) };
      return { h, kg, orch, oL, bm, ev, evL, ep, op, guest, say, ans, top, T };
    },
    update(s, lt, d, K) {
      const T = s.T, h = s.h;
      const cam = camK(lt, [[0, [4, 13, 31], [5.4, 2.0, 0]], [T.ch - 0.5, [6, 14, 32], [6.2, 2.0, 0]], [T.or + 0.8, [6, 18, 35], [6.6, 2.4, -3]], [d, [5, 18, 35], [6.6, 2.4, -3]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.3, 1.6);
      h.hotel.blink(lt); h.bank.open(0).inner(PAL.amber, 1.1); h.nm.forEach((l) => l.show(1)); h.db.forEach((x) => x.fill(0.5));
      const p1 = lt < T.ch - 0.3; // 前半段：中间状态
      [0, 1].forEach((i) => { h.st[i].set('✓ Committed'); restyle(h.st[i], 'ok'); h.st[i].show(p1 ? inn(lt, i ? T.pd : 0.5) : 1 - P(lt, T.ch - 0.3, T.ch)); });
      h.st[2].set('Not confirmed…'); restyle(h.st[2], 'warn'); h.st[2].show(pulse(lt, T.un, T.s, 0.25));
      const gk = P(lt, T.q - 0.6, T.q + 0.6), ge = P(lt, T.ch - 0.3, T.ch + 0.4), gx = lerp(SX[2] - 6, SX[2] - 2.5, eOut(gk));
      s.guest.at(gx, Y + (gk < 1 && gk > 0 ? hop((lt * 2.4) % 1) * 0.3 : 0), 2.8).face(gk < 1 ? 1.3 : 2.4).show(gk > 0 ? eBack(P(gk, 0, 0.3)) * (1 - ge) : 0);
      follow(s.say, [gx, Y, 2.8], 2.6, pulse(lt, T.q, T.no + 1.2, 0.3));
      const np = lt > T.no + 0.1 && lt < T.no + 1.6; s.ans.set('Status: processing').show(pulse(lt, T.s, T.ch - 0.1, 0.25)); restyle(s.ans, 'ok');
      // 协同式：事件接力
      const chOn = pulse(lt, T.ch, T.or + 0.2, 0.3), orOn = inn(lt, T.co - 0.2, 0.8);
      const chStep = lt > T.ev && lt < T.or ? ((lt - T.ev) % 2.4) : -1;
      s.ev.forEach((b, i) => { b.draw(eOut(P(lt, T.ch + i * 0.4, T.ch + 0.7 + i * 0.4))).flow(lt * 0.8).alpha(chOn); s.evL[i].show(chOn * inn(lt, T.ev + i * 0.5));
        const k = chStep < 0 ? 0 : P(chStep, i * 1.1, i * 1.1 + 1.0), q = b.at(eIO(k)); s.ep[i].at([q.x, q.y, q.z]).show(k > 0 && k < 1 ? chOn : 0); });
      // 编排式：协调者岛升起，按顺序下令
      const up = eOut(P(lt, T.or, T.or + 0.9)); s.kg.position.y = (1 - up) * -16; s.kg.visible = up > 0.01; s.orch.blink(lt); s.oL.show(inn(lt, T.or + 0.7));
      s.bm.forEach((b) => b.draw(orOn).flow(lt * 0.8).color(PAL.indigo, 1.2));
      const os = lt > T.co + 0.4 ? (lt - T.co - 0.4) % 3.3 : -1, lit = SX.map((_, i) => (os < 0 ? 0 : pulse(os, i * 1.0 + 0.8, i * 1.0 + 1.6, 0.2)));
      s.op.forEach((p, i) => { const k = os < 0 ? 0 : P(os, i * 1.0, i * 1.0 + 0.9), q = s.bm[i].at(eIO(k)); p.at([q.x, q.y, q.z]).show(k > 0 && k < 1 ? 1 : 0); });
      h.pads.forEach((r, i) => { r.show(1); const c = p1 ? (i < 2 ? PAL.lime : PAL.amber) : lit[i] > 0.1 ? PAL.lime : PAL.indigo; r.color(c, 1.5 + lit[i] + (p1 && i === 2 ? 0.6 * Math.sin(lt * 5) : 0)); });
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d);
      H.card(1330, 620, 530, { tag: 'VISIBLE: NO ISOLATION', title: 'Half-done is visible', lines: [['✓ Honest: processing', lt > T.s ? H.COL.lime : DIMC], ['✕ Too early: booking confirmed', lt > T.no ? H.COL.red : DIMC]], color: H.COL.amber, a: pulse(lt, T.un, T.ch - 0.1, 0.3), size: 25 });
      H.card(1330, 440, 530, { tag: 'CHOREOGRAPHY', title: 'Choreography: by events', lines: [['Flow scattered over services', lt > T.mess ? H.COL.red : DIMC]], color: H.COL.pink, a: inn(lt, T.ch + 0.2) * o, size: 24 });
      H.card(1330, 640, 530, { tag: 'ORCHESTRATION', title: 'Orchestration: one lead', lines: [['Flow in one place, easier to follow', H.COL.lime], ['Wallets usually choose it', lt > T.w ? H.COL.amber : DIMC]], color: H.COL.lime, a: inn(lt, T.or + 0.3) * o, size: 24 });
    },
  },

  // ───────── 新做：每一步都会重试 → 幂等；补偿失败 → 告警、人工 ─────────
  retry: {
    mood: 'action', stage: 'How · Make every step idempotent', portrait: { view: { w: 1200, cx: 630 } },
    build(K) {
      const R = K.root, w = wallet(R), mk = (t, c, st) => ({ p: place(R, packet(c, 0.65)), l: tag(R, t, st, 0.56) });
      const s1 = mk('C +1', PAL.cyan, 'info'), r1 = { p: place(R, packet(PAL.lime, 0.6)) }, s2 = mk('Again: C +1', PAL.cyan, 'info'), s3 = mk('T-01: C +1', PAL.cyan, 'warn'), r3 = mk('Earlier result: added', PAL.lime, 'ok');
      const key = place(R, keyProp());
      const lost = place(R, burst({ color: PAL.red, n: 18, spread: 1.8, up: 1.8 })), lostL = tag(R, '✕ Reply lost', 'bad', 0.58), dup = tag(R, '✕ One dollar too many', 'bad', 0.66, CX, Y + 6.4, 0), done = tag(R, 'T-01 already done', 'ok', 0.62, CX, Y + 6.4, 0);
      const sh = place(R, ring(2.6, { color: PAL.lime, w: 0.16, k: 2 }), CX, Y + 0.1, 0);
      const cp = [0, 1, 2].map(() => mk('Compensate T-02', PAL.amber, 'warn')), bm = [0, 1, 2].map((i) => place(R, burst({ color: PAL.red, n: 16, spread: 1.8, up: 1.8, seed: 5 + i }), AX, Y + 4, 0));
      const cl = tag(R, '', 'bad', 0.62, AX, Y + 6.4, 0);
      const man = place(R, bit({ color: PAL.lime, scale: 1.5 })), manL = tag(R, 'A person handles it', 'ok', 0.62);
      const T = { s: K.say('The coordinator tells C', 0), no: K.say('No reply', -0.2), ag: K.say('it must send again', 0), dup: K.say('If C obeys', 0.2), id: K.say('So confirm, cancel', -0.1), key: K.say('carry the transfer ID', -0.2), did: K.say('If already done', 0), ret: K.say('return the earlier result', 0), f: K.say('Compensation can fail', -0.1), r: K.say('Retry, raise', -0.1), al: K.say('raise an alert', 0), man: K.say('hand it to a person', -0.4) };
      return { w, s1, r1, s2, s3, r3, key, lost, lostL, dup, done, sh, cp, bm, cl, man, manL, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [6.5, 18, 36], [5.4, 2.2, -3]], [T.f - 0.6, [6.5, 17.5, 36], [5.4, 2.2, -3]], [T.f + 0.9, [4.5, 17.5, 36], [5.4, 2.2, -3]], [d, [4.5, 17.5, 36], [5.4, 2.2, -3]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.3, 1.6);
      walletBase(w, lt);
      const rw = T.id, two = lt > rw; K.fx.flash(0.6, 0.8, 1, 0.3 * pulse(lt, rw - 0.15, rw + 0.45, 0.15));
      const t1 = T.s + 0.2, e1 = t1 + 1.0, t2 = T.ag + 0.2, e2 = Math.max(t2 + 1.0, T.dup);
      fly(s.s1.p, s.s1.l, KT, CT, lt, t1, 1.0); fly(s.s2.p, s.s2.l, KT, CT, lt, t2, e2 - t2);
      const mid = arc(CT, KT, 0.5, 2.2), rk = P(lt, e1 + 0.1, e1 + 0.9), rp = arc(CT, KT, eIO(rk) * 0.5, 2.2); s.r1.p.at(rp).show(rk > 0 && rk < 1 ? 1 : 0);
      s.lost.at(...mid).play(P(lt, e1 + 0.9, e1 + 1.8)); follow(s.lostL, mid, 1.4, pulse(lt, e1 + 0.9, t2 + 0.5, 0.2));
      K.fx.mood(0xff2244, 0.35 * pulse(lt, e2, rw, 0.4)); K.cam.shake(0.2 * pulse(lt, e2, e2 + 0.7, 0.12));
      setBal(w.A.bl, 9); setBal(w.C.bl, two ? 11 : lt > e2 ? 12 : lt > e1 ? 11 : 10, !two && lt > e2); s.dup.show(pulse(lt, e2 + 0.1, rw, 0.2));
      // 带着转账号重发
      const t3 = T.key + 0.1, e3 = Math.max(t3 + 1.0, T.did); fly(s.s3.p, s.s3.l, KT, CT, lt, t3, e3 - t3); const kk = P(lt, t3, e3), kp = arc(KT, CT, eIO(kk), 2.2);
      s.key.g.position.set(kp[0] - 1.0, kp[1] + 0.1, kp[2] + 0.3); s.key.g.rotation.y = lt * 2; s.key.show(kk > 0 && kk < 1 ? 1.1 : 0);
      s.sh.show(pulse(lt, e3 - 0.2, T.f, 0.3)); s.sh.color(PAL.lime, 1.8 + 0.5 * Math.sin(lt * 6)); s.done.show(pulse(lt, e3, T.f, 0.25)); fly(s.r3.p, s.r3.l, CT, KT, lt, Math.max(T.ret, e3 + 0.2), 1.2);
      // 补偿连续失败 → 告警 → 人工
      const c0 = T.f + 0.2, gap = Math.max(0.75, (T.man - c0 - 0.3) / 3);
      s.cp.forEach((c, i) => { const t = c0 + i * gap; fly(c.p, c.l, KT, AT, lt, t, 0.65, 1.6); s.bm[i].play(P(lt, t + 0.65, t + 1.4)); });
      const n = [0, 1, 2].filter((i) => lt > c0 + i * gap + 0.65).length, mk = P(lt, T.man, T.man + 1.0), fixed = lt > T.man + 1.5;
      s.cl.set(fixed ? '✓ T-02 refunded' : lt > T.al ? 'Alert: compensation keeps failing' : `✕ Failure ${Math.max(1, n)}`); restyle(s.cl, fixed ? 'ok' : lt > T.al ? 'warn' : 'bad'); s.cl.show(n > 0 ? 1 : 0);
      w.A.silo.color(n > 0 && !fixed ? PAL.red : PAL.indigo, 2.4 + (n > 0 && !fixed ? Math.sin(lt * 9) : 0)); w.A.bl.show(1 - inn(lt, T.f - 0.2));
      const mx = AX - 3.0, mz = lerp(5.0, 2.8, eOut(mk)); s.man.at(mx, Y + (mk > 0 && mk < 1 ? hop((lt * 2.4) % 1) * 0.4 : 0), mz).face(mk < 1 ? Math.PI : 0.9).show(eBack(P(mk, 0, 0.3))); follow(s.manL, [mx, Y, mz], 2.6, inn(mk, 0.2, 0.3));
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d);
      H.card(1330, 620, 530, { tag: 'IDEMPOTENT · LESSON 12', title: 'One ID takes effect once', lines: [['New → run it, record the ID', H.COL.ink], ['Done → return earlier result', lt > T.did ? H.COL.lime : DIMC]], color: H.COL.lime, a: pulse(lt, T.key, T.f, 0.3), size: 24 });
      H.card(1330, 600, 530, { tag: 'WHEN COMPENSATION FAILS', title: 'If compensation fails', lines: [['① Retry (safe if idempotent)', lt > T.r ? H.COL.ink : DIMC], ['② Alert', lt > T.al ? H.COL.amber : DIMC], ['③ Hand it to a person', lt > T.man ? H.COL.lime : DIMC]], color: H.COL.amber, a: inn(lt, T.f + 0.2) * o, size: 25 });
    },
  },

  // ───────── 新做：怎么选；最好是别跨分片 ─────────
  choose: {
    mood: 'calm', stage: 'Trade-off · How to choose', portrait: { view: { w: 1200, cx: 630 } },
    build(K) {
      const R = K.root; place(R, island({ r: 15.5, seed: 91, tiles: true }), 0, 0, 0);
      const X = [-7.4, 0, 7.4], Z = -4, cols = [PAL.amber, PAL.cyan, PAL.pink];
      const ped = X.map((x, i) => place(R, slab(5.8, 4.4, cols[i], 0.5), x, Y, Z));
      const nm = ['Two-phase commit', 'TCC', 'Saga'].map((t, i) => tag(R, t, 'name', 0.72, X[i], Y + 0.4, Z + 3.0));
      // 2PC：两座小库 + 锁
      const dA = [-1.5, 1.5].map((x) => place(R, silo({ r: 0.7, h: 1.6, color: PAL.amber, layers: 2 }), X[0] + x, Y + 0.5, Z)), lk = place(R, padlock(1.1), X[0], Y + 3.3, Z + 0.6);
      const cap = place(R, capsule(1.5), X[1], Y + 0.5, Z);
      const links = [-2, 0, 2].map((x) => place(R, ring(0.75, { color: PAL.pink, w: 0.12, k: 1.8 }), X[2] + x, Y + 0.6, Z)), rn = place(R, bit({ color: PAL.pink, scale: 0.95 }));
      const pr = [tag(R, 'States hidden', 'ok', 0.56, X[0], Y + 5.6, Z), tag(R, 'Parallel, low latency', 'ok', 0.56, X[1], Y + 5.6, Z), tag(R, 'Long, many steps', 'ok', 0.56, X[2], Y + 5.6, Z)];
      // 最好的办法：一个分片，一个本地事务
      const FX = -1, FZ = 1.5, base = place(R, slab(10.4, 4.6, PAL.lime, 0.3), FX, Y, FZ), sA = place(R, silo({ r: 0.95, h: 2.0, color: PAL.indigo, layers: 2 }), FX - 3.4, Y + 0.3, FZ), sC = place(R, silo({ r: 0.95, h: 2.0, color: PAL.cyan, layers: 2 }), FX + 3.4, Y + 0.3, FZ);
      const box = place(R, txBox(9.6, 3.0, 4.0, PAL.lime), FX, Y + 0.3, FZ), cn = place(R, coin());
      const bA = balLabel(R, FX - 3.4, Y + 4.2, FZ, 0.72), bC = balLabel(R, FX + 3.4, Y + 4.2, FZ, 0.72), one = tag(R, 'One shard · one local transaction', 'ok', 0.66, FX, Y + 0.3, FZ + 2.8);
      const T = { a: K.say('Two-phase commit', -0.2), b: K.say('TCC runs in parallel', -0.2), c: K.say('Saga suits', -0.2), best: K.say('Best of all', -0.1), one: K.say('If it fits in one shard', -0.1), tx: K.say('one local transaction', -0.2), l1: K.say('but holds locks', -0.1), l2: K.say('but each operation needs', -0.1), l3: K.say('but intermediate states show', -0.1) };
      return { ped, nm, dA, lk, cap, links, rn, pr, base, sA, sC, box, cn, bA, bC, one, X, Z, FX, FZ, cols, T };
    },
    update(s, lt, d, K) {
      const T = s.T, { X, Z, FX, FZ } = s;
      const cam = camK(lt, [[0, [4, 13, 22], [4.3, 2.0, -3]], [T.best - 0.4, [5, 13, 22], [4.7, 2.0, -3]], [T.best + 1.0, [3, 12, 22], [3.8, 1.8, 0.6]], [d, [3, 11, 21], [3.8, 1.8, 0.6]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.28, 1.8);
      const w = [pulse(lt, T.a, T.b, 0.3), pulse(lt, T.b, T.c, 0.3), pulse(lt, T.c, T.best, 0.3)], bst = inn(lt, T.best);
      const g1 = 1 - eIn(P(lt, T.best - 0.3, T.best + 0.3));
      s.ped.forEach((p, i) => { p.show(g1); p.color(s.cols[i], 0.5 + 1.4 * w[i]); }); s.nm.forEach((l, i) => l.show(g1)); s.pr.forEach((l, i) => l.show(inn(lt, [T.a + 0.8, T.b + 0.3, T.c + 0.3][i]) * (1 - bst)));
      s.dA.forEach((o) => { o.g.visible = g1 > 0.01; o.g.scale.setScalar(Math.max(0.001, g1)); }); s.lk.show(g1 * (1 + 0.2 * w[0] * Math.sin(lt * 5))); s.lk.g.position.y = Y + 3.5; s.lk.g.rotation.y = Math.sin(lt * 1.6) * 0.4;
      s.cap.show(g1 * (1 + 0.1 * w[1])).spin(lt * 2); s.cap.c.show(1);
      const ph = (((lt * 0.5) % 3) + 3) % 3, i0 = Math.floor(ph), fr = eIO(P(ph - i0, 0.4, 1)), nx = i0 === 2 ? 2 : i0 + 1; s.rn.at(X[2] - 2 + lerp(i0, nx, fr) * 2, Y + 0.55 + (i0 === 2 ? 0 : hop(fr) * 0.7), Z).face(1.2).show(g1 * (i0 === 2 ? 1 - P(ph - i0, 0.6, 1) : i0 === 0 ? eOut(P(ph, 0, 0.3)) : 1));
      s.links.forEach((r, i) => { r.show(g1); r.color(i <= i0 ? PAL.lime : PAL.pink, 1.6); });
      // 前台：两个账户在同一分片
      const k = eBack(P(lt, T.best, T.best + 0.7)); s.base.show(k).color(PAL.lime, 0.8); for (const o of [s.sA, s.sC]) { o.g.visible = k > 0.01; o.g.scale.setScalar(Math.max(0.001, k)); o.fill(0.55); }
      s.box.show(eBack(P(lt, T.one, T.one + 0.5))); s.box.color(PAL.lime, 0.9 + 0.5 * pulse(lt, T.tx, T.tx + 1.4, 0.2), 0.02);
      const ck = P(lt, T.one + 0.5, T.one + 1.5), dn = ck >= 1; setP(s.cn, arc([FX - 3.4, Y + 2.8, FZ], [FX + 3.4, Y + 2.8, FZ], eIO(ck), 2)); s.cn.g.rotation.set(0, lt * 4, 0); s.cn.show(ck > 0 && ck < 1 ? 1.4 : 0);
      setBal(s.bA, ck > 0 ? 9 : 10); setBal(s.bC, dn ? 11 : 10); s.bA.show(bst); s.bC.show(bst); s.one.show(inn(lt, T.one + 0.1));
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d), out = 1 - P(lt, T.best - 0.1, T.best + 0.3), hid = DIMC;
      H.card(1330, 320, 530, { title: 'Two-phase commit', lines: [['✓ Intermediate states hidden', H.COL.lime], ['✕ Holds locks, may block', lt > T.l1 ? H.COL.red : hid]], color: H.COL.amber, a: inn(lt, T.a + 0.1) * out, size: 24 });
      H.card(1330, 506, 530, { title: 'TCC', lines: [['✓ Parallel steps, low latency', H.COL.lime], ['✕ Write try, confirm and cancel', lt > T.l2 ? H.COL.red : hid]], color: H.COL.cyan, a: inn(lt, T.b + 0.1) * out, size: 24 });
      H.card(1330, 692, 530, { title: 'Saga', lines: [['✓ Long flows, many steps', H.COL.lime], ['✕ States show; write compensation', lt > T.l3 ? H.COL.red : hid]], color: H.COL.pink, a: inn(lt, T.c + 0.1) * out, size: 24 });
      H.card(1330, 560, 530, { tag: 'BEST', title: 'Don\'t cross if you can', lines: [['Data changed together, one shard', H.COL.ink], ['No coordinator, no compensation', lt > T.tx ? H.COL.lime : hid]], color: H.COL.lime, a: inn(lt, T.best + 0.3) * o, size: 24 });
    },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const w = wallet(K.root);
      const cs = Array.from({ length: 10 }, () => place(K.root, coin()));
      K.meta.stars[0].at = K.say('avoid crossing shards', -0.3); K.meta.stars[1].at = K.say('someone must own', -0.3); K.meta.stars[2].at = K.say('make every step idempotent', -0.3);
      return { w, cs };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(12, 20, p), lerp(20, 28, p), lerp(42, 48, p)], [0, lerp(2, 5, p), -3], 34); K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      walletBase(s.w, lt); [s.w.A.nm, s.w.C.nm, s.w.coL, s.w.A.bl, s.w.C.bl].forEach((l) => l.show(0)); for (const r of s.w.rails) setGlow(r.material, PAL.lime, 1.4);
      s.cs.forEach((c, i) => { const side = i % 2 ? CX : AX, a = (i / 10) * 6.28 + lt * 0.6; setP(c, [side + Math.cos(a) * 3.6, Y + 4.4 + Math.sin(lt * 2 + i) * 0.4, Math.sin(a) * 3.6]); c.g.rotation.set(0, lt * 3 + i, 0); c.show(1.2); });
    },
  },
};

// ───────── 音效节拍 ─────────
scenes.title.cues = () => [[3.6, 'coin', 0.4], [7.2, 'coin', 0.4]];
scenes.local.cues = (K, s) => [[s.T.deb + 0.2, 'coin', 0.6], [s.T.add + 0.7, 'clink', 0.6], [s.T.tx, 'lock', 0.6], [s.T.ok, 'chime', 0.6], [s.T.rb + 0.2, 'rewind', 0.5], [s.T.sp + 0.2, 'whoosh', 0.6], [s.T.only + 0.7, 'deny', 0.6]];
scenes.atomic.cues = (K, s) => [[s.T.a + 0.3, 'coin', 0.6], [s.T.a + 1.3, 'whoosh', 0.4], [s.T.f + 0.2, 'impact'], [s.T.rev - 0.3, 'rewind', 0.6], [s.T.rev + 0.8, 'clink', 0.6], [s.T.f2 + 0.2, 'impact', 0.8], [s.T.sp + 0.5, 'coin', 0.5], [s.T.seam, 'deny', 0.6]];
scenes.twopc.cues = (K, s) => [[s.T.co, 'rise', 0.6], [s.T.p + 0.1, 'packet', 0.5], [s.T.lk, 'lock', 0.7], [s.T.y, 'packet', 0.5], [s.T.c, 'packet', 0.5], [s.T.c + 0.8, 'pass', 0.7], [s.T.ab, 'deny', 0.6], [s.T.ab + 1.8, 'reset', 0.5], [s.T.pr, 'chime', 0.5]];
scenes.block.cues = (K, s) => [[0.5, 'lock', 0.6], ...[0, 1, 2, 3].map((i) => [s.T.q + i * 0.6, 'pop', 0.35]), [s.T.dn, 'impact'], [s.T.log, 'drop', 0.6], [s.T.rec, 'rise', 0.6], [s.T.rec + 1.4, 'pass', 0.6]];
scenes.tcc.cues = (K, s) => [[s.T.rel, 'reset', 0.5], [s.T.deb + 0.2, 'coin', 0.6], [s.T.deb + 1.3, 'drop', 0.5], [s.T.ok, 'pass', 0.5], [s.T.cf + 1.5, 'clink', 0.6], [s.T.f - 0.4, 'rewind', 0.6], [s.T.f, 'deny', 0.6], [s.T.ca + 1.5, 'clink', 0.6]];
scenes.gap.cues = (K, s) => [[s.T.tab + 0.1, 'drop', 0.6], [s.T.cr, 'impact', 0.8], [s.T.go, 'rise', 0.6], [s.T.go + 1.4, 'clink', 0.7], [s.T.oo, 'packet', 0.5], [s.T.late, 'packet', 0.5], [Math.max(s.T.late + 1.0, s.T.blk), 'shield', 0.8]];
scenes.saga.cues = (K, s) => [...s.T.s.map((t) => [t, 'pop', 0.4]), [s.A[0], 'pass', 0.5], [s.A[1], 'coin', 0.6], [s.A[1] + 0.3, 'whoosh', 0.3], [s.A[2], 'deny', 0.8], [s.b2, 'clink', 0.6], [Math.max(s.T.rel + 0.4, s.b2 + 1.1), 'reset', 0.5], [s.T.nw, 'select', 0.5]];
scenes.visible.cues = (K, s) => [[s.T.pd, 'coin', 0.5], [s.T.q - 0.4, 'jump', 0.5], [s.T.s, 'select', 0.6], [s.T.no, 'deny', 0.5], [s.T.ev, 'packet', 0.5], [s.T.ev + 1.1, 'packet', 0.5], [s.T.or, 'rise', 0.6], [s.T.co + 0.4, 'packet', 0.5], [s.T.co + 1.4, 'packet', 0.5], [s.T.co + 2.4, 'packet', 0.5]];
scenes.retry.cues = (K, s) => [[s.T.s + 0.2, 'packet', 0.5], [s.T.s + 1.2, 'clink', 0.6], [s.T.s + 2.1, 'pop', 0.5], [s.T.ag + 0.2, 'packet', 0.5], [Math.max(s.T.ag + 1.2, s.T.dup), 'impact', 0.8], [s.T.id, 'rewind', 0.5], [s.T.key + 0.1, 'packet', 0.5], [Math.max(s.T.key + 1.1, s.T.did), 'shield', 0.8], [s.T.f + 0.85, 'deny', 0.6], [s.T.r + 0.6, 'deny', 0.6], [s.T.man, 'jump', 0.5], [s.T.man + 1.5, 'pass', 0.7]];
scenes.choose.cues = (K, s) => [[s.T.a, 'lock', 0.5], [s.T.b, 'select', 0.5], [s.T.c, 'select', 0.5], [s.T.best, 'rise', 0.6], [s.T.one + 0.5, 'coin', 0.5], [s.T.tx, 'chime', 0.7]];
