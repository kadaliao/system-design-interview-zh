// Level 28 · Stock Exchange (English)
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 28, title: 'Stock Exchange', en: 'Stock Exchange', quest: 'Ring the Opening Bell',
  objectives: ['Read the order book', 'Sequence it, cut to µs', 'Fail over, never double-publish'],
  stars: [{ word: 'Price priority', sub: 'first come at each price' }, { word: 'Sequence', sub: 'same input, same result' }, { word: 'Hot standby', sub: 'takes over, never doubles' }],
  events: [
    { type: 'achieve', text: 'Gear: linked list + ID index', at: ['rest', 'all constant time', -0.2] },
    { type: 'objective', idx: 0, at: ['sweep', 'vEnd', 0.2] },
    { type: 'boss', text: 'Boss: Out-of-Order', at: ['chaos', 0.5] },
    { type: 'achieve', text: 'Gear: Sequencer', at: ['seq', 'goes into the event log', 0] },
    { type: 'defeat', text: 'Out-of-Order', at: ['seq', 'you get the same result', 0.3] },
    { type: 'achieve', text: 'Gear: mmap shared memory', at: ['fast', 'the others read it directly', 0] },
    { type: 'achieve', text: 'Gear: single-thread loop', at: ['fast', 'no lock contention', -0.6] },
    { type: 'objective', idx: 1, at: ['fast', 'vEnd', 0.5] },
    { type: 'achieve', text: 'Gear: Hot standby', at: ['ha', 'but publishes no fills', 0] },
    { type: 'warn', text: 'Primary lost', at: ['ha', 'When the heartbeat stops', 0.4] },
    { type: 'boss', text: 'Boss: Two Primaries', at: ['split', 0.5] },
    { type: 'defeat', text: 'Two Primaries', at: ['split', 'rejects every fill from an old one', 0.3] },
    { type: 'objective', idx: 2, at: ['split', 'vEnd', 0.3] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { buy: PAL.cyan, sell: PAL.amber, ok: PAL.lime, bad: PAL.red, seq: PAL.indigo, hb: PAL.pink };
const TXT = { buy: '#cff6ff', sell: '#ffe7b0', ok: '#e6ffd6', bad: '#ffd1d6', seq: '#e0e1ff' };
const BG = { buy: 'rgba(8,40,60,0.85)', sell: 'rgba(48,34,8,0.86)', ok: 'rgba(20,60,20,0.86)', bad: 'rgba(80,10,24,0.88)', seq: 'rgba(28,26,80,0.86)' };
const tag = (text, kind, size = 0.62, font = SANS) => label(text, { size, color: TXT[kind], bg: BG[kind], border: C[kind], font });

// ───────── 订单簿数据（书中示例图：APPLE 股票的买卖盘） ─────────
const PR = ['100.05', '100.06', '100.07', '100.08', '100.09', '100.10', '100.11', '100.12', '100.13'];
const BOOK = [[500, 100], [1100, 400, 300, 200], [100, 700], [500, 600, 900], [], [200, 400, 1100, 100], [900, 700, 400], [600, 900], [100, 200]];
const xOf = (i) => -11 + i * 2.75, hOf = (i) => 0.8 + i * 0.6, zQ = (k) => 3.4 - k * 1.45;
const colOf = (i) => (i < 4 ? C.buy : C.sell);
const topY = (i) => Y + hOf(i);

/** 价格阶梯：每个价位是一级台阶，越高价格越高；台面上按到达顺序排队（队首在前沿） */
function ladder(root, { labels = true } = {}) {
  const steps = PR.map((p, i) => {
    const sg = new THREE.Group(); sg.position.set(xOf(i), Y, 0.6); root.add(sg);
    const h = hOf(i);
    if (i === 4) { // 价差：空着的一级，只有虚线框
      const em = glowMat(0xb9b3ff, 0.9, { opacity: 0.6 });
      const E = [[2.3, 0.06, 0.06, 0, h, 3.55], [0.06, h, 0.06, -1.15, h / 2, 3.55], [0.06, h, 0.06, 1.15, h / 2, 3.55], [2.3, 0.06, 0.06, 0, h, -3.55]];
      for (const [a, b, c, x, y, z] of E) { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), em); m.position.set(x, y, z); sg.add(m); }
      const lb = label(p, { size: 0.5, color: '#9c98d8', bg: null, font: MONO }); lb.g.position.set(0, h - 0.35, 3.9); sg.add(lb.g);
      return { g: sg, h, em, lb, i, gap: true, set() {} };
    }
    const bm = mat(i < 4 ? 0x1d3058 : 0x3e2d52, { rough: 0.62, clearcoat: 0.25, shared: false });
    const body = mesh(new RoundedBoxGeometry(2.4, h, 7.2, 3, 0.14), bm); body.position.y = h / 2; sg.add(body);
    const em = glowMat(colOf(i), 1.5);
    for (const [a, b, c, x, z] of [[2.42, 0.08, 0.08, 0, 3.6], [2.42, 0.08, 0.08, 0, -3.6], [0.08, 0.08, 7.2, 1.21, 0], [0.08, 0.08, 7.2, -1.21, 0]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), em); m.position.set(x, h + 0.01, z); sg.add(m); }
    let lb = null;
    if (labels) { lb = label(p, { size: 0.5, color: i < 4 ? TXT.buy : TXT.sell, bg: 'rgba(10,12,36,0.7)', font: MONO }); lb.g.position.set(0, h - 0.32, 3.75); sg.add(lb.g); }
    const base = new THREE.Color(i < 4 ? 0x1d3058 : 0x3e2d52), dim = new THREE.Color(0x26243e);
    return { g: sg, h, em, lb, i, bm, set(glow = 1, dimK = 0) { setGlow(em, colOf(i), 0.35 + 1.15 * glow); bm.color.copy(base).lerp(dim, dimK); } };
  });
  return { steps, rise(i, k) { const s = steps[i]; s.g.scale.y = Math.max(0.001, k); s.g.visible = k > 0.002; } };
}
/** 台面上的订单精灵：买单青色、卖单琥珀色 */
function bookBits(root, { scale = 0.85, qty = null } = {}) {
  const out = [];
  BOOK.forEach((qs, i) => qs.forEach((q, k) => {
    const b = place(root, bit({ color: colOf(i), scale })); b.g.children[1].visible = false; // 台面上不要地面光斑，免得一排叠成白光
    const ql = qty && qty(i, k) ? place(root, label(String(q), { size: 0.5, color: i < 4 ? TXT.buy : TXT.sell, bg: 'rgba(10,12,36,0.78)', font: MONO })) : null;
    out.push({ i, k, q, b, ql });
  }));
  return out;
}
/** 价差标尺：最佳买价台面到最佳卖价台面之间的竖直光柱 */
function spreadRuler(root) {
  const g = new THREE.Group(); root.add(g);
  const m = glowMat(0xd9d4ff, 1.6);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 10), m); g.add(bar);
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.06), m), t2 = t1.clone(); g.add(t1, t2);
  const lb = place(root, label('Spread 0.02', { size: 0.62, color: '#ece9ff', bg: 'rgba(28,26,80,0.86)', border: 0xb9b3ff, font: SANS }));
  return {
    set(y0, y1, a, text) {
      g.visible = a > 0.01; const h = Math.max(0.01, (y1 - y0) * a);
      bar.scale.y = h; bar.position.set(0, y0 + h / 2, 4.6); t1.position.set(0, y0, 4.6); t2.position.set(0, y0 + h, 4.6);
      lb.g.position.set(0, y0 + h / 2, 5.2); lb.show(P(a, 0.6, 1)); if (text) lb.set(text);
    },
  };
}

// ───────── 交易所大楼与开盘钟 ─────────
function exchangeHall(root, x, z) {
  const g = new THREE.Group(); place(root, g, x, Y, z);
  const stone = mat(0x3a3a72, { rough: 0.5, clearcoat: 0.4 }), col = mat(0x6d6aa8, { rough: 0.4, clearcoat: 0.6 });
  const base = mesh(new RoundedBoxGeometry(17, 0.9, 5.4, 3, 0.15), stone); base.position.y = 0.45; g.add(base);
  const back = mesh(new RoundedBoxGeometry(15.6, 5.2, 1.2, 3, 0.1), mat(0x2a2a5a, { rough: 0.6, emissive: PAL.amber, ei: 0.05 })); back.position.set(0, 3.5, -1.8); g.add(back);
  for (let k = 0; k < 8; k++) { const c = mesh(new THREE.CylinderGeometry(0.36, 0.42, 4.8, 16), col); c.position.set(-7 + k * 2, 3.3, 1.2); g.add(c); }
  const ent = mesh(new RoundedBoxGeometry(17, 0.9, 5.4, 3, 0.15), stone); ent.position.y = 6.1; g.add(ent);
  const sh = new THREE.Shape(); sh.moveTo(-8.4, 0); sh.lineTo(8.4, 0); sh.lineTo(0, 2.6); sh.closePath();
  const ped = mesh(new THREE.ExtrudeGeometry(sh, { depth: 4.6, bevelEnabled: false }), mat(0x433f86, { rough: 0.5, flat: true })); ped.position.set(0, 6.55, -2.3); g.add(ped);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(17.05, 0.1, 0.1), glowMat(PAL.amber, 1.4)); strip.position.set(0, 5.68, 2.72); g.add(strip);
  // 楼前的行情屏（滚动的光点）
  const tick = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 0.12), glowMat(0x1d2a5a, 1)); tick.position.set(0, 1.5, 2.75); g.add(tick);
  const dots = []; for (let k = 0; k < 16; k++) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.05), glowMat(k % 3 ? PAL.lime : PAL.cyan, 1.6)); d.position.set(0, 1.5, 2.83); g.add(d); dots.push(d); }
  return { g, tick(lt) { dots.forEach((d, k) => { d.position.x = -5.6 + ((k * 0.72 + lt * 1.3) % 11.4); }); } };
}
function bellTower(root, x, z) {
  const g = new THREE.Group(); place(root, g, x, Y, z);
  const pm = mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 });
  for (const sx of [-1, 1]) { const p = mesh(new RoundedBoxGeometry(0.7, 6.2, 0.7, 3, 0.15), pm); p.position.set(sx * 1.9, 3.1, 0); g.add(p); }
  const top = mesh(new RoundedBoxGeometry(5.2, 0.7, 1.1, 3, 0.2), pm); top.position.y = 6.4; g.add(top);
  const roof = mesh(new THREE.ConeGeometry(3.3, 1.6, 4), mat(0x403b80, { rough: 0.4, flat: true })); roof.position.y = 7.55; roof.rotation.y = Math.PI / 4; g.add(roof);
  const piv = new THREE.Group(); piv.position.y = 6.05; g.add(piv);
  const prof = [[0.001, 0], [0.3, 0], [0.5, -0.18], [0.62, -0.6], [0.74, -1.15], [1.02, -1.6], [1.14, -1.78], [0.001, -1.78]].map(([a, b]) => new THREE.Vector2(a, b));
  const bm = new THREE.MeshPhysicalMaterial({ color: PAL.amber, metalness: 0.85, roughness: 0.25, emissive: PAL.amber, emissiveIntensity: 0.18, clearcoat: 1 });
  const bell = mesh(new THREE.LatheGeometry(prof, 40), bm); piv.add(bell);
  const clap = mesh(new THREE.SphereGeometry(0.22, 12, 8), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); clap.position.y = -1.72; piv.add(clap);
  const hl = halo(PAL.amber, 4, 0.5); hl.position.y = 5.0; g.add(hl);
  return { g, ring(a, k) { piv.rotation.z = a; bm.emissiveIntensity = 0.18 + 0.5 * k; hl.material.color.set(PAL.amber).multiplyScalar(0.3 + 0.9 * k); } };
}
/** 开场 / 结尾共用的交易所岛 */
function exchangeIsle(root) {
  place(root, island({ r: 18, seed: 28, tiles: true }), 0, 0, 0);
  const L = ladder(root);
  const hall = exchangeHall(root, 0, -10.5);
  const bell = bellTower(root, 13.5, -8);
  const bits = bookBits(root);
  const sr = spreadRuler(root);
  return { L, hall, bell, bits, sr };
}
function idleBits(bits, lt, show = 1) {
  bits.forEach((o) => o.b.at(xOf(o.i), topY(o.i) + hop((lt * 1.2 + o.i * 0.13 + o.k * 0.31) % 1) * 0.12, zQ(o.k)).face(0).tint(colOf(o.i), o.i < 4 ? 0.18 : 0.3).squash(1).show(show));
}

// ───────── 其他小道具 ─────────
/** 排序器：竖立的光环拱门 + 底座 */
function seqArch(r = 1.8) {
  const g = new THREE.Group();
  const ped = mesh(new RoundedBoxGeometry(r * 2 + 0.8, 0.5, 1.6, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); ped.position.y = 0.25; g.add(ped);
  const ringM = mesh(new THREE.TorusGeometry(r, 0.28, 16, 64), mat(0x34306e, { rough: 0.35, clearcoat: 0.9 })); ringM.position.y = r + 0.5; g.add(ringM);
  const em = glowMat(C.seq, 1.8); const inner = new THREE.Mesh(new THREE.TorusGeometry(r - 0.28, 0.06, 8, 64), em); inner.position.y = r + 0.5; g.add(inner);
  const tk = []; for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.12), em); m.position.set(Math.cos(a) * (r + 0.3), r + 0.5 + Math.sin(a) * (r + 0.3), 0.2); m.rotation.z = a + Math.PI / 2; g.add(m); tk.push(m); }
  return { g, glow(k) { setGlow(em, C.seq, 1.2 + 1.6 * k); }, spin(lt) { tk.forEach((m, k) => (m.visible = ((k + Math.floor(lt * 8)) % 12) < 9)); } };
}
/** 迷你撮合引擎：五级小台阶 */
function miniEngine() {
  const g = new THREE.Group();
  const base = mesh(new RoundedBoxGeometry(4.6, 0.4, 3.2, 3, 0.12), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); base.position.y = 0.2; g.add(base);
  [0, 1, 2, 3, 4].forEach((k) => {
    if (k === 2) return; const h = 0.5 + k * 0.45;
    const s = mesh(new RoundedBoxGeometry(0.8, h, 2.4, 2, 0.08), mat(k < 2 ? 0x223a66 : 0x45325a, { rough: 0.45, clearcoat: 0.7 })); s.position.set(-1.8 + k * 0.9, 0.4 + h / 2, 0); g.add(s);
    const e = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.07, 0.07), glowMat(k < 2 ? C.buy : C.sell, 1.6)); e.position.set(-1.8 + k * 0.9, 0.4 + h, 1.2); g.add(e);
  });
  return { g };
}
/** 服务器机箱（撮合引擎所在的机器） */
function server(color = 0x34386e, h = 3.4) {
  const g = new THREE.Group(), bm = new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, clearcoat: 0.6, emissive: PAL.amber, emissiveIntensity: 0 });
  const body = mesh(new RoundedBoxGeometry(4.4, h, 3.4, 4, 0.25), bm); body.position.y = h / 2; g.add(body);
  const lm = glowMat(PAL.cyan, 1.8), leds = [];
  for (let r = 0; r < 4; r++) { const sl = mesh(new RoundedBoxGeometry(3.6, 0.5, 0.1, 2, 0.04), mat(0x1b1d3a, { rough: 0.3 })); sl.position.set(0, 0.6 + r * 0.72, 1.72); g.add(sl); const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.05), lm); l.position.set(1.3, 0.6 + r * 0.72, 1.79); g.add(l); leds.push(l); }
  const stripM = glowMat(PAL.cyan, 1.8); const strip = new THREE.Mesh(new THREE.BoxGeometry(4.42, 0.1, 3.42), stripM); strip.position.y = h - 0.35; g.add(strip);
  return {
    g, top: h,
    state(alive = 1, hot = 0, lt = 0) {
      const c = new THREE.Color(PAL.cyan).lerp(new THREE.Color(PAL.red), hot);
      setGlow(stripM, c, 0.25 + 1.6 * alive); setGlow(lm, c, 0.2 + 1.8 * alive * (0.6 + 0.4 * Math.sin(lt * 9)));
      bm.emissive.set(PAL.red); bm.emissiveIntensity = 0.25 * hot;
    },
  };
}
/** 数据包（小发光方块，事件流里用） */
function pkt(color, s = 0.42) {
  const g = new THREE.Group(); const m = glowMat(color, 1.9); const c = new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, 0.08), m); g.add(c);
  return { g, m, at(p) { g.position.copy(p); return this; }, show(a) { g.visible = a > 0.01; g.scale.setScalar(Math.max(0.001, a)); return this; }, color(c2) { setGlow(m, c2, 1.9); return this; } };
}
/** 日志记录块（事件日志里的一格） */
function logTile(color) {
  const g = new THREE.Group(); const em = glowMat(color, 1.4);
  const b = mesh(new RoundedBoxGeometry(1.15, 0.36, 1.5, 2, 0.08), mat(0x23244a, { rough: 0.4, clearcoat: 0.8 })); b.position.y = 0.18; g.add(b);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 1.3), em); top.position.y = 0.38; g.add(top);
  return { g, glow(k, c = color) { setGlow(em, c, 0.4 + 1.6 * k); }, show(a) { g.visible = a > 0.01; g.scale.setScalar(Math.max(0.001, a)); } };
}
/** 两点之间的细光杆（链表指针、读取线） */
function rod(color, r = 0.05, k = 1.8) {
  const m = glowMat(color, k); const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 8), m); const g = new THREE.Group(); g.add(c);
  const up = V(0, 1, 0), d = V(), q = new THREE.Quaternion();
  return { g, m, set(a, b, s = 1) { d.subVectors(b, a); const L = d.length(); g.visible = s > 0.01 && L > 0.01; c.scale.set(s, L, s); g.position.copy(a).addScaledVector(d, 0.5); q.setFromUnitVectors(up, d.normalize()); g.quaternion.copy(q); } };
}
/** 曲线上按弧长参数找 x 最接近的 u */
function uAtX(curve, x) { let best = 0, bd = 1e9; for (let i = 0; i <= 400; i++) { const u = i / 400, p = curve.getPointAt(u), dd = Math.abs(p.x - x); if (dd < bd) { bd = dd; best = u; } } return best; }

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) { return { E: exchangeIsle(K.root) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-44, -30, p), lerp(30, 17, p), lerp(46, 36, p)], [lerp(-6, -4, p), 3, lerp(0, 1, p)], 32);
      K.fx.dof(0.5, 0.2, 2.4);
      const { E } = s;
      E.L.steps.forEach((st, i) => { E.L.rise(i, 1); st.set(1, 0); });
      idleBits(E.bits, lt); E.hall.tick(lt);
      const tr = d - 2.6, k = P(lt, tr, tr + 2.4);
      E.bell.ring(Math.sin((lt - tr) * 9) * 0.45 * (1 - k) * (lt > tr ? 1 : 0), lt > tr ? 1 - k : 0);
      E.sr.set(topY(3), topY(5), 0);
    },
    cues: (K, s) => [],
  },

  // ───────── 交易流：一张订单怎么走 ─────────
  flow: {
    mood: 'calm', stage: 'Trade Flow · Critical Path',
    build(K) {
      const NX = [-26, -13, 0, 13, 26];
      NX.forEach((x, i) => place(K.root, island({ r: 4.8, seed: 20 + i, deco: i === 0, h: 1.2 }), x, 0, 0));
      place(K.root, tower({ h: 4.6, w: 2.4, d: 2.4, color: 0x3b3f82, seed: 81 }), -27.2, Y, -1.4);
      const gw = place(K.root, gate({ w: 3.4, h: 3.2, bars: 3 }), -13, Y, 0.6); gw.g.rotation.y = Math.PI / 2;
      const om = place(K.root, tower({ h: 3.6, w: 2.4, d: 2.2, color: 0x463a7e, seed: 82 }), -1.3, Y, -1.6);
      const wal = place(K.root, silo({ r: 0.75, h: 1.8, color: PAL.amber, layers: 2 }), 1.7, Y, -1.5); wal.fill(0.7);
      const sq = place(K.root, seqArch(1.6), 13, Y, 0.8); sq.g.rotation.y = Math.PI / 2;
      const eng = place(K.root, miniEngine(), 26.5, Y, -1.0);
      // 旁路：行情、报告
      place(K.root, island({ r: 3.6, seed: 31, deco: false }), 17, -0.4, -16);
      place(K.root, island({ r: 3.6, seed: 32, deco: false }), 33, -0.4, -15);
      const candles = []; for (let k = 0; k < 5; k++) { const h = 0.8 + rnd(k * 3 + 1) * 1.6, c = mesh(new RoundedBoxGeometry(0.45, h, 0.45, 2, 0.06), mat(k % 2 ? PAL.cyan : PAL.lime, { emissive: k % 2 ? PAL.cyan : PAL.lime, ei: 0.35 })); c.position.set(15.4 + k * 0.8, Y - 0.4 + 0.6 + h / 2 + rnd(k) * 0.6, -16); K.root.add(c); const w = mesh(new THREE.CylinderGeometry(0.04, 0.04, h + 1.0, 6), mat(0x9aa3c7)); w.position.copy(c.position); K.root.add(w); candles.push(c); }
      const db = place(K.root, silo({ r: 1.2, h: 2.6, color: PAL.indigo }), 33, Y - 0.4, -15); db.fill(0.55);
      // 关键路径光路
      const pts = []; NX.forEach((x, i) => { const xa = i === 0 ? -24.6 : i === 4 ? 24.4 : x; pts.push([xa, Y + 0.25, 2.1]); if (i < 4) pts.push([x + 6.5, Y + 2.3, 2.6]); });
      const main = beam(pts, { color: PAL.cyan, r: 0.09, k: 1.5 }); K.root.add(main.g);
      const sideA = beam([[25.4, Y + 0.3, -2.6], [21.5, Y + 2.2, -9], [17.6, Y - 0.1, -13.4]], { color: PAL.indigo, r: 0.07, k: 1.2 }); K.root.add(sideA.g);
      const sideB = beam([[27.6, Y + 0.3, -2.6], [30.5, Y + 2.2, -9], [32.6, Y - 0.1, -12.6]], { color: PAL.indigo, r: 0.07, k: 1.2 }); K.root.add(sideB.g);
      const U = NX.map((x, i) => uAtX(main.curve, i === 0 ? -24.6 : i === 4 ? 24.4 : x));
      const names = ['Broker', 'Client gateway', 'Order manager', 'Sequencer', 'Matching engine'].map((t, i) => place(K.root, label(t, { size: 0.7, color: '#e6e4ff', bg: 'rgba(14,16,44,0.82)', border: i === 4 ? PAL.amber : null }), NX[i], Y + 5.6, -0.5));
      const sideN = [place(K.root, label('Market data', { size: 0.66, color: '#e0e1ff', border: PAL.indigo }), 17, Y + 3.6, -16), place(K.root, label('Reporting', { size: 0.66, color: '#e0e1ff', border: PAL.indigo }), 33, Y + 3.6, -15)];
      const chk = [tag('Validate · Rate-limit · Auth', 'buy', 0.58), tag('Risk ✓', 'ok', 0.58), tag('Wallet ✓', 'ok', 0.58), tag('#1024', 'seq', 0.6, MONO)].map((l) => place(K.root, l));
      chk[0].g.position.set(-13, Y + 3.9, 3.4); chk[1].g.position.set(-1.6, Y + 4.4, 2.6); chk[2].g.position.set(1.9, Y + 3.2, 2.6);
      const crit = place(K.root, label('Critical path: fastest wins', { size: 0.72, color: TXT.ok, bg: BG.ok, border: PAL.lime }), 0, Y + 7.2, 2);
      const sideL = place(K.root, label('Side roads: never slow it', { size: 0.62, color: '#e0e1ff', bg: BG.seq, border: PAL.indigo }), 25, Y + 4.2, -11);
      const ord = place(K.root, bit({ color: C.buy, scale: 1.1 }));
      const reps = [0, 1].map(() => place(K.root, bit({ color: C.ok, scale: 0.75 })));
      const pop = place(K.root, burst({ color: PAL.lime, n: 22, spread: 2.2, up: 2.2 }));
      const T = { t0: K.say('First, follow one order', 0.2), t1: K.say('The client gateway'), t2: K.say('The order manager'), tW: K.say('checks the wallet'), t3: K.say('Then the sequencer', 0.3), t4: K.say('to the matching engine'), tR: K.say('the execution report travels back'), tK: K.say('critical path', -0.3), tS: K.say('Market data and reporting', -0.2) };
      return { main, sideA, sideB, U, names, sideN, chk, crit, sideL, ord, reps, pop, gw, sq, T, candles };
    },
    update(s, lt, d, K) {
      const { T, U } = s;
      // 订单沿关键路径前进：到每一站停一下
      const uo = keys(lt, [[T.t0, U[0]], [T.t1 - 0.1, U[1]], [T.t1 + 0.7, U[1]], [T.t2 - 0.1, U[2]], [T.tW + 0.4, U[2]], [T.t3 - 0.1, U[3]], [T.t3 + 0.5, U[3]], [T.t4, U[4]]]);
      const po = s.main.at(uo), moving = lt > T.t0 && lt < T.t4;
      const arrived = lt >= T.t4;
      s.ord.at(po.x, po.y - 0.15 + (moving ? hop((lt * 2.4) % 1) * 0.25 : 0), po.z).face(Math.PI / 2).tint(lt > T.t3 ? C.buy : C.buy).show(eBack(P(lt, T.t0 - 0.4, T.t0)) * (1 - P(lt, T.t4, T.t4 + 0.35)));
      s.pop.at(24.4, Y + 0.8, 2.1).play(P(lt, T.t4, T.t4 + 1.0));
      // 成交回报原路返回
      s.reps.forEach((r, j) => {
        const u = keys(lt, [[T.tR - 0.2 + j * 0.25, U[4]], [T.tR + 3.2 + j * 0.25, U[0]]], (x) => x);
        const p = s.main.at(u);
        r.at(p.x, p.y - 0.1 + hop((lt * 2.6 + j * 0.5) % 1) * 0.2, p.z + (j ? 0.6 : -0.6)).face(-Math.PI / 2).tint(C.ok, 0.5).show(eBack(P(lt, T.tR - 0.2 + j * 0.25, T.tR + 0.2 + j * 0.25)) * (1 - P(u, U[0] + 0.02, U[0])));
      });
      s.gw.open(pulse(lt, T.t1 - 0.5, T.t1 + 1.0, 0.2) * 0.9).lamp(lt > T.t1 - 0.2 ? PAL.lime : PAL.cyan);
      s.sq.glow(pulse(lt, T.t3 - 0.3, T.t3 + 0.9, 0.2)); s.sq.spin(lt);
      s.chk[0].show(pulse(lt, T.t1, T.t2 + 0.4, 0.25)); s.chk[1].show(pulse(lt, T.t2 + 0.2, T.t3 + 0.3, 0.25)); s.chk[2].show(pulse(lt, T.tW, T.t3 + 0.3, 0.25));
      s.chk[3].g.position.set(po.x, po.y + 2.1, po.z); s.chk[3].show(lt > T.t3 && lt < T.t4 + 0.3 ? eOut(P(lt, T.t3, T.t3 + 0.3)) : 0);
      const kk = eOut(P(lt, T.tK, T.tK + 0.8));
      s.main.flow(lt * 0.9).draw(eOut(P(lt, 0.4, 2.4))).color(kk > 0 ? new THREE.Color(PAL.cyan).lerp(new THREE.Color(PAL.lime), kk) : PAL.cyan, 1.5 + kk * 0.8);
      s.sideA.flow(lt * 0.5).draw(eOut(P(lt, T.tS, T.tS + 1.2))); s.sideB.flow(lt * 0.5).draw(eOut(P(lt, T.tS + 0.2, T.tS + 1.4)));
      s.sideN.forEach((l) => l.show(eOut(P(lt, T.tS + 0.6, T.tS + 1.2))));
      s.sideL.show(K.U.PORTRAIT ? 0 : eOut(P(lt, T.tS + 1.2, T.tS + 1.8))); // 竖屏里拉远后名牌太挤，交给下方卡片
      s.crit.show(K.U.PORTRAIT ? 0 : eOut(P(lt, T.tK + 0.2, T.tK + 0.8)));
      s.names.forEach((l, i) => l.show(eOut(P(lt, 0.8 + i * 0.25, 1.3 + i * 0.25)) * (K.U.PORTRAIT ? 1 - eIO(P(lt, T.tK - 0.8, T.tK + 0.6)) : 1)));
      // 镜头：跟着订单走，最后拉远看到旁路
      const fx = keys(lt, [[0, -22], [T.t1, -13], [T.t2, -1], [T.t3, 11], [T.t4, 20], [T.tR + 1.2, 14]]);
      const w = eIO(P(lt, T.tK - 0.8, T.tK + 2.2));
      K.cam.set([lerp(fx + 3, 6, w), lerp(12, 40, w), lerp(25, 46, w)], [lerp(fx, 5, w), lerp(1.6, -1, w), lerp(-1, -5, w)], lerp(36, 38, w));
      K.fx.dof(lerp(0.52, 0.5, w), lerp(0.2, 0.3, w), 2.2);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.T.tS + 1.0, s.T.tS + 1.6)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 660, 530, { tag: 'TRADING FLOW', title: 'Trade flow: short path', lines: [['Gateway → Orders → Sequencer → Match', H.COL.ink], ['Market data, reports: side roads', H.COL.mute]], color: H.COL.lime, a, size: 23 });
    },
  },

  // ───────── 任务一：订单簿 ─────────
  book: {
    mood: 'calm', stage: 'Mission 1 · Order Book',
    build(K) {
      const E = exchangeIsle(K.root);
      const T = { tL: K.say('On this staircase'), tS: K.say('Sell orders sit up top'), tB: K.say('buy orders down below'), tBB: K.say('The highest bid'), tBA: K.say('The lowest ask'), tSp: K.say('The gap between them'), tQ: K.say('At the same price'), tPr: K.say('Price priority') };
      const bestB = place(K.root, tag('Best bid 100.08', 'buy', 0.62)), bestA = place(K.root, tag('Best ask 100.10', 'sell', 0.62));
      const nums = [0, 1, 2, 3].map((k) => place(K.root, label(`#${k + 1} to arrive`, { size: 0.5, color: '#ffffff', bg: 'rgba(14,16,44,0.85)', border: PAL.cyan })));
      const arrow = place(K.root, label('Higher price ↑', { size: 0.66, color: '#f4f1ff', bg: 'rgba(14,16,44,0.82)', border: 0xb9b3ff }), 12.6, Y + 7.4, 3.8);
      return { E, T, bestB, bestA, nums, arrow };
    },
    update(s, lt, d, K) {
      const { E, T } = s;
      E.L.steps.forEach((st, i) => { E.L.rise(i, eBack(P(lt, 0.3 + i * 0.16, 0.9 + i * 0.16))); const hl = i === 3 ? pulse(lt, T.tBB, d, 0.3) : i === 5 ? pulse(lt, T.tBA, d, 0.3) : 0; st.set(0.7 + hl * 0.8, 0); });
      // 订单按价位落位：卖单先、买单后，同档按到达顺序
      E.bits.forEach((o) => {
        const t0 = (o.i > 4 ? T.tS - 0.2 + (o.i - 5) * 0.35 : T.tB - 0.2 + (3 - o.i) * 0.35) + o.k * 0.12, k = P(lt, t0, t0 + 0.55);
        const y = topY(o.i) + (1 - eOut(k)) * 5;
        o.b.at(xOf(o.i), lt > t0 + 0.55 ? topY(o.i) + hop((lt * 1.2 + o.i * 0.13 + o.k * 0.31) % 1) * 0.1 : y, zQ(o.k)).face(0).tint(colOf(o.i), o.i < 4 ? 0.18 : 0.3).squash(k > 0.9 && k < 1 ? 0.8 : 1).show(k > 0 ? 1 : 0);
      });
      E.hall.tick(lt); E.bell.ring(0, 0);
      s.arrow.show(pulse(lt, T.tL, T.tBB, 0.3));
      s.bestB.g.position.set(xOf(3), topY(3) + 2.1, zQ(0)); s.bestB.show(eOut(P(lt, T.tBB, T.tBB + 0.4)) * (1 - P(lt, T.tQ - 0.2, T.tQ + 0.2)));
      s.bestA.g.position.set(xOf(5), topY(5) + 2.1, zQ(0)); s.bestA.show(eOut(P(lt, T.tBA, T.tBA + 0.4)) * (1 - P(lt, T.tQ - 0.2, T.tQ + 0.2)));
      E.sr.set(topY(3), topY(5), eOut(P(lt, T.tSp, T.tSp + 0.8)) * (1 - P(lt, T.tQ - 0.2, T.tQ + 0.2)), 'Spread 0.02');
      s.nums.forEach((l, k) => { l.g.position.set(xOf(1), topY(1) + 1.6, zQ(k)); l.show(eBack(P(lt, T.tQ + 0.4 + k * 0.35, T.tQ + 0.8 + k * 0.35))); });
      // 镜头：先全景看阶梯，再推到 100.06 这一档
      const q = eIO(P(lt, T.tQ - 0.6, T.tQ + 1.4)), p = eIO(P(lt, 0, T.tQ));
      K.cam.set([lerp(lerp(-14, -6, p), -15, q), lerp(lerp(20, 15, p), 10, q), lerp(lerp(32, 30, p), 17, q)], [lerp(0, -6.5, q), lerp(3.2, 3.2, q), lerp(0.5, 1.2, q)], lerp(36, 34, q));
      K.fx.dof(0.5, 0.24, 2.2);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.T.tPr - 0.2, s.T.tPr + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 320, 530, { tag: 'PRICE-TIME PRIORITY', title: 'Price, then time', lines: [['Bids: highest price first', H.COL.cyan], ['Asks: lowest price first', H.COL.amber], ['Same price: first come first', H.COL.ink]], color: H.COL.cyan, a, size: 23 });
      const b = eOut(P(lt, s.T.tS, s.T.tS + 0.5)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.txt('Order sizes: example from the book', 1334, 556, { size: 22, color: H.COL.mute, a: b * 0.9 });
    },
  },

  // ───────── 挂单：排到队尾；链表 + 索引 ─────────
  rest: {
    mood: 'calm', stage: 'Resting Order · Back of the Line',
    build(K) {
      const E = exchangeIsle(K.root);
      const T = { t0: K.say('place a limit buy'), tN: K.say('reach the best ask'), tQ: K.say('It joins the back'), tL: K.say('doubly linked list'), tI: K.say('an order ID index'), tE: K.say('Enqueue'), tH: K.say('take the head'), tC: K.say('cancel by ID'), tO: K.say('all constant time') };
      const nb = place(K.root, bit({ color: C.buy, scale: 1.0 }));
      const nl = place(K.root, tag('Limit buy 100.07 × 200', 'buy', 0.6));
      const lim = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.04, 7.6), glowMat(PAL.cyan, 0.8, { opacity: 0.16, additive: true })); lim.position.set(-1.4, topY(2) + 0.02, 0.6); K.root.add(lim);
      const limE = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.06, 0.06), glowMat(PAL.cyan, 2.0)); limE.position.set(-1.4, topY(2) + 0.02, 4.4); K.root.add(limE);
      const limL = place(K.root, tag('Limit 100.07', 'buy', 0.55), 4.6, topY(2) + 0.5, 4.6);
      const nope = place(K.root, label('Out of reach: 100.10', { size: 0.6, color: TXT.sell, bg: BG.sell, border: PAL.amber }), 2.2, topY(5) + 1.3, 4.0);
      // 链表指针：100.06 与 100.07 两档
      const links = Array.from({ length: 10 }, (_, j) => place(K.root, rod(j % 2 ? PAL.indigo : PAL.cyan, 0.06, 1.25)));
      // 订单号索引
      const idx = new THREE.Group(); place(K.root, idx, -9.5, Y, 8.6);
      const keyM = [];
      for (let k = 0; k < 6; k++) { const m = glowMat(0x6d6aa8, 1.0); const tl = mesh(new RoundedBoxGeometry(0.9, 0.3, 0.9, 2, 0.08), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.8 })); tl.position.set(-2.7 + k * 1.1, 0.15, 0); idx.add(tl); const tp = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 0.7), m); tp.position.set(-2.7 + k * 1.1, 0.32, 0); idx.add(tp); keyM.push(m); }
      const idxL = place(K.root, label('Order ID index (orderMap)', { size: 0.6, color: TXT.seq, bg: BG.seq, border: PAL.indigo }), -9.5, Y + 1.5, 8.6);
      const ptr = beam([[-8.4, Y + 0.5, 8.6], [-8.4, Y + 4.6, 6], [xOf(1), topY(1) + 1.4, zQ(1)]], { color: PAL.indigo, r: 0.06, k: 1.2 }); K.root.add(ptr.g);
      const cl = place(K.root, tag('Cancel: 400 shares', 'seq', 0.58));
      const poof = place(K.root, burst({ color: PAL.indigo, n: 18, spread: 1.4, up: 1.6, size: 0.12 }));
      return { E, T, nb, nl, lim, limE, limL, nope, links, keyM, idxL, ptr, cl, poof };
    },
    update(s, lt, d, K) {
      const { E, T } = s;
      E.L.steps.forEach((st, i) => { E.L.rise(i, 1); st.set(i === 2 ? 0.7 + 0.8 * pulse(lt, T.tQ, T.tL + 1, 0.3) : 0.7, 0); });
      E.hall.tick(lt); E.bell.ring(0, 0); E.sr.set(topY(3), topY(5), 1, 'Spread 0.02');
      // 撤单：100.06 第 2 个（400 股）被摘掉，后面的往前补
      const tCut = T.tC + 1.0, gone = P(lt, tCut, tCut + 0.4), shift = eIO(P(lt, tCut + 0.4, tCut + 1.1));
      const pos = {};
      E.bits.forEach((o) => {
        let k = o.k; if (o.i === 1 && o.k > 1) k = o.k - shift;
        let sh = 1, y = topY(o.i) + hop((lt * 1.2 + o.i * 0.13 + o.k * 0.31) % 1) * 0.1;
        if (o.i === 1 && o.k === 1) { sh = 1 - eIn(gone); y += eOut(gone) * 1.2; }
        o.b.at(xOf(o.i), y, zQ(k)).face(0).tint(o.i === 1 && o.k === 1 && lt > T.tC + 0.3 ? C.seq : colOf(o.i), o.i < 4 ? 0.18 : 0.3).squash(1).show(sh);
        pos[`${o.i}_${o.k}`] = V(xOf(o.i), y + 0.45, zQ(k));
      });
      s.poof.at(xOf(1), topY(1) + 0.8, zQ(1)).play(P(lt, tCut, tCut + 0.9));
      // 新的限价买单：出场 → 跳到限价线高度，够不着卖档 → 落到 100.07 队尾
      const tq = T.tQ - 0.2, land = V(xOf(2), topY(2), zQ(2));
      let nx = 0.2, ny = Y, nz = 7.2, sq = 1;
      if (lt > T.tN - 0.6) { const k = eOut(P(lt, T.tN - 0.6, T.tN + 0.1)); nx = lerp(0.2, 1.0, k); nz = lerp(7.2, 5.3, k); ny = lerp(Y, topY(2), k) + hop(P(lt, T.tN - 0.6, T.tN + 0.1)) * 1.2; }
      if (lt > T.tN + 0.2 && lt < tq) { const k = P(lt, T.tN + 0.2, T.tN + 1.0); nx = 1.0 + Math.sin(k * Math.PI) * 0.5; sq = k > 0.4 && k < 0.6 ? 0.75 : 1; }
      if (lt >= tq) { const k = P(lt, tq, tq + 0.9); nx = lerp(1.0, land.x, eIO(k)); nz = lerp(5.3, land.z, eIO(k)); ny = lerp(topY(2), land.y, k) + hop(k) * 2.4; }
      s.nb.at(nx, ny, nz).face(lt < tq ? Math.PI / 2 : -Math.PI / 2 + 0.5).tint(C.buy, 0.4).squash(sq).show(eBack(P(lt, T.t0 - 0.2, T.t0 + 0.3)));
      if (lt > tq + 0.9) s.nb.face(0);
      s.nl.g.position.set(nx, ny + 1.6, nz); s.nl.show(eOut(P(lt, T.t0, T.t0 + 0.4)) * (1 - P(lt, T.tL, T.tL + 0.4)));
      const la = pulse(lt, T.tN - 0.6, tq + 0.8, 0.3);
      s.lim.visible = s.limE.visible = la > 0.02; s.lim.material.opacity = 0.16 * la; s.limL.show(la); s.nope.show(pulse(lt, T.tN + 0.3, tq + 0.4, 0.25));
      // 链表：相邻订单之间一来一回两根指针
      pos['2_2'] = V(land.x, land.y + 0.45, land.z);
      const pairs = [['1_0', lt > tCut + 0.3 ? '1_2' : '1_1'], ['1_1', '1_2'], ['1_2', '1_3'], ['2_0', '2_1'], ['2_1', '2_2']];
      const la2 = eOut(P(lt, T.tL - 0.2, T.tL + 0.6));
      pairs.forEach(([a, b], j) => {
        let vis = la2; if (j === 1) vis *= 1 - P(lt, tCut, tCut + 0.2); if (j === 4) vis *= lt > tq + 0.9 ? 1 : 0;
        for (const [m, off] of [[s.links[j * 2], -0.2], [s.links[j * 2 + 1], 0.2]]) { const A = pos[a].clone(), B = pos[b].clone(); A.x += off; B.x += off; A.y += 0.75; B.y += 0.75; m.set(A, B, vis); }
      });
      s.keyM.forEach((m, k) => setGlow(m, k === 3 && lt > T.tC - 0.2 ? PAL.indigo : 0x6d6aa8, k === 3 ? 1.0 + 1.6 * pulse(lt, T.tC - 0.2, tCut + 0.6, 0.2) : 1.0));
      s.idxL.show(eOut(P(lt, T.tI - 0.2, T.tI + 0.4)));
      s.ptr.flow(lt).draw(eOut(P(lt, T.tC - 0.3, T.tC + 0.5))).alpha(1 - P(lt, tCut + 0.6, tCut + 1.0));
      s.cl.g.position.set(xOf(1), topY(1) + 2.4, zQ(1)); s.cl.show(pulse(lt, T.tC + 0.2, tCut + 0.6, 0.25));
      // 镜头：从新订单出场，到 100.06 / 100.07 两档
      const k = eIO(P(lt, T.tL - 1.2, T.tL + 0.8));
      K.cam.set([lerp(-3, -8, k), lerp(10, 11, k), lerp(23, 19, k)], [lerp(-1.5, -5.5, k), lerp(2.6, 2.6, k), lerp(3.6, 2.4, k)], 36);
      K.fx.dof(0.5, 0.24, 2.2);
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a0 = pulse(lt, s.T.t0, s.T.tL, 0.3);
      H.card(1330, 320, 530, { tag: 'LIMIT BUY · ILLUSTRATIVE', title: 'Buy 100.07 × 200', lines: [['Best ask 100.10: out of reach', H.COL.mute], ['No trade → rests in the book', H.COL.ink]], color: H.COL.cyan, a: a0, size: 23 });
      const rows = [['Enqueue', 'join the tail', s.T.tE], ['Match', 'take the head', s.T.tH], ['Cancel', 'find by ID, unlink', s.T.tC]];
      const a1 = eOut(P(lt, s.T.tE - 0.3, s.T.tE + 0.3)) * out;
      if (a1 > 0) {
        H.panel(1330, 330, 530, 268, { accent: H.COL.indigo, a: a1 });
        H.txt('Every op is O(1)', 1354, 384, { size: 32, weight: 800, a: a1 });
        rows.forEach(([k, v, t], i) => { const a = eOut(P(lt, t - 0.2, t + 0.3)) * a1; H.txt(k, 1354, 440 + i * 46, { size: 24, weight: 800, color: H.COL.cyan, a }); H.txt(v, 1500, 440 + i * 46, { size: 24, weight: 600, a }); });
        H.txt('once the level and node are found', 1354, 574, { size: 22, weight: 600, color: H.COL.mute, a: a1 });
      }
    },
  },

  // ───────── 大单扫档 ─────────
  sweep: {
    mood: 'action', stage: 'Sweeping the Book',
    build(K) {
      const E = (() => {
        place(K.root, island({ r: 18, seed: 28, tiles: true }), 0, 0, 0);
        return { L: ladder(K.root), hall: exchangeHall(K.root, 0, -10.5), bell: bellTower(K.root, 13.5, -8), bits: bookBits(K.root, { qty: (i, k) => i === 5 || (i === 6 && k === 0) }), sr: spreadRuler(K.root) };
      })();
      const T = { tA: K.say('Here comes a big one'), tU: K.say('The best ask, one hundred point ten'), tClr: K.say('the level is empty'), tUp: K.say('One step up'), tF5: K.say('Exactly enough', -0.5), tR: K.say('Every fill sends'), tNew: K.say('The best ask rises'), tW: K.say('the spread widens') };
      T.f = [K.say('two hundred,', 0.45), K.say('four hundred', 0.45), K.say('eleven hundred', 0.5), K.say('and one hundred', 0.45), T.tF5];
      const big = place(K.root, bit({ color: C.buy, scale: 1.55 }));
      const rem = place(K.root, label('Buy 2700', { size: 0.72, color: TXT.buy, bg: BG.buy, border: PAL.cyan, font: SANS }));
      const reps = Array.from({ length: 10 }, () => place(K.root, bit({ color: C.ok, scale: 0.5 })));
      const fx = T.f.map(() => place(K.root, burst({ color: PAL.lime, n: 16, spread: 1.6, up: 1.8, size: 0.12 })));
      const bestA = place(K.root, tag('Best ask 100.10', 'sell', 0.62));
      const cleared = place(K.root, label('Level empty', { size: 0.58, color: '#cfcbe8', bg: 'rgba(30,28,56,0.85)' }), xOf(5), topY(5) + 1.0, -1.6);
      const repL = [place(K.root, label('→ buyer', { size: 0.5, color: TXT.ok, bg: BG.ok })), place(K.root, label('→ seller', { size: 0.5, color: TXT.ok, bg: BG.ok }))];
      return { E, T, big, rem, reps, fx, bestA, cleared, repL };
    },
    update(s, lt, d, K) {
      const { E, T } = s, F = T.f;
      const cl5 = P(lt, T.tClr - 0.3, T.tClr + 0.5);
      E.L.steps.forEach((st, i) => { E.L.rise(i, 1); st.set(i === 5 ? 0.7 + 0.6 * (1 - cl5) - 0.5 * cl5 : i === 6 ? 0.7 + 0.8 * pulse(lt, T.tNew, d, 0.3) : 0.7, i === 5 ? cl5 * 0.8 : 0); });
      E.hall.tick(lt); E.bell.ring(0, 0);
      // 扫单：100.10 的四单依次成交，再吃 100.11 的队首
      const fillOf = (o) => (o.i === 5 ? F[o.k] : o.i === 6 && o.k === 0 ? F[4] : Infinity);
      const filledBefore = (i, k) => { let n = 0; for (let j = 0; j < k; j++) n += eIO(P(lt, (i === 5 ? F[j] : F[4]) + 0.15, (i === 5 ? F[j] : F[4]) + 0.5)); return n; };
      const bx = lt < T.tUp ? xOf(5) : lerp(xOf(5), xOf(6), eIO(P(lt, T.tUp, T.tUp + 0.7)));
      const by = lt < T.tUp ? topY(5) + 0.2 : lerp(topY(5), topY(6), eIO(P(lt, T.tUp, T.tUp + 0.7))) + 0.2 + hop(P(lt, T.tUp, T.tUp + 0.7)) * 1.6;
      const bz = 5.4;
      E.bits.forEach((o) => {
        const tf = fillOf(o);
        const qk = o.k - (o.i === 5 ? filledBefore(5, o.k) : 0);
        let x = xOf(o.i), y = topY(o.i) + hop((lt * 1.2 + o.i * 0.13 + o.k * 0.31) % 1) * 0.1, z = zQ(qk), sh = 1, col = colOf(o.i);
        if (lt > tf - 0.25) { const k = P(lt, tf - 0.25, tf); z = lerp(zQ(0), bz - 1.1, eIn(k)); col = k > 0.6 ? C.ok : col; sh = 1 - eIn(P(lt, tf, tf + 0.15)); }
        o.b.at(x, y, z).face(0).tint(col, o.i < 4 ? 0.18 : 0.35).squash(1).show(sh);
        if (o.ql) { o.ql.g.position.set(x, y + 1.35, z); o.ql.show(eOut(P(lt, T.tU - 0.6, T.tU)) * (lt < tf ? 1 : 0)); }
      });
      // 每笔成交：两份回报，一份给买方，一份给卖方
      s.reps.forEach((r, j) => {
        const f = Math.floor(j / 2), side = j % 2, t0 = F[f], k = P(lt, t0, t0 + 1.3);
        const x0 = f < 4 ? xOf(5) : xOf(6), y0 = f < 4 ? topY(5) : topY(6);
        const tx = side ? x0 + 7 : x0 - 7, tz = side ? -4 : 9;
        r.at(lerp(x0, tx, eOut(k)), y0 + 0.4 + hop(k) * 2.5, lerp(bz - 1, tz, eOut(k))).face(side ? 2.4 : -0.8).tint(C.ok, 0.6).show(k > 0 && k < 1 ? 1 - eIn(P(k, 0.7, 1)) : 0);
      });
      s.repL.forEach((l, j) => { l.g.position.set(xOf(5) + (j ? 4.2 : -4.2), topY(5) + 2.4 + (j ? 0 : -0.6), j ? 0 : 7.2); l.show(pulse(lt, F[0] + 0.3, F[1] + 1.4, 0.25) + pulse(lt, T.tR, T.tR + 2.4, 0.3)); });
      s.fx.forEach((f, j) => f.at(j < 4 ? xOf(5) : xOf(6), (j < 4 ? topY(5) : topY(6)) + 0.6, bz - 1.0).play(P(lt, F[j], F[j] + 0.8)));
      // 大单
      const done = lt > F[4] + 0.2;
      const QL = [2700, 2500, 2100, 1000, 900, 0];
      let rem = 2700; F.forEach((t, j) => { if (lt > t) rem = QL[j + 1]; });
      let px = 0.3, py = Y, pz = 7.0;
      if (lt > T.tU - 0.6) { const k = P(lt, T.tU - 0.6, T.tU + 0.2); px = lerp(0.3, bx, eIO(k)); py = lerp(Y, by, k) + hop(k) * 2.2; pz = lerp(7.0, bz, eIO(k)); }
      if (lt > T.tU + 0.2) { px = bx; py = by; pz = bz; }
      const hit = Math.max(...F.map((t) => pulse(lt, t - 0.1, t + 0.25, 0.08)));
      s.big.at(px, py + (lt < T.tU - 0.6 ? hop((lt * 2) % 1) * 0.3 : 0), pz).face(Math.PI).tint(done ? C.ok : C.buy, done ? 0.6 : 0.32).squash(1 - hit * 0.2).show(eBack(P(lt, T.tA - 0.3, T.tA + 0.3)) * (1 - eIn(P(lt, T.tR + 0.6, T.tR + 1.3))));
      s.rem.g.position.set(px, py + 2.5, pz); s.rem.set(done ? 'Fully filled ✓' : lt > F[0] ? `Left ${rem}` : 'Buy 2700', done ? TXT.ok : TXT.buy);
      s.rem.show(eOut(P(lt, T.tA, T.tA + 0.4)) * (1 - eIn(P(lt, T.tR + 0.6, T.tR + 1.3))));
      // 最佳卖价与价差
      const nk = eIO(P(lt, T.tNew, T.tNew + 0.8));
      s.bestA.set(nk > 0.5 ? 'Best ask 100.11' : 'Best ask 100.10');
      s.bestA.g.position.set(lerp(xOf(5), xOf(6), nk), lerp(topY(5), topY(6), nk) + 2.2, zQ(1)); s.bestA.show(eOut(P(lt, T.tNew - 0.2, T.tNew + 0.3)) + (lt < T.tA ? 1 : 0) * 0 );
      const wk = eIO(P(lt, T.tNew + 0.3, T.tW + 0.6));
      E.sr.set(topY(3), lerp(topY(5), topY(6), wk), 1, wk > 0.5 ? 'Spread 0.03' : 'Spread 0.02');
      s.cleared.show(pulse(lt, T.tClr, T.tUp + 0.6, 0.25));
      // 镜头：从正面盯住 100.10，跟到 100.11
      const p = eIO(P(lt, 0, d)), up = eIO(P(lt, T.tUp - 0.4, T.tUp + 1));
      K.cam.set([lerp(-11, -9, p) + up * 1.5, lerp(13, 13.5, p) + up * 0.8, lerp(17, 15, p)], [lerp(3.0, 4.6, up), 3.8 + up * 0.6, 2.0], 36);
      K.fx.dof(0.5, 0.24, 2.2);
    },
    hud(s, lt, d, H, K) {
      const F = s.T.f, out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a = eOut(P(lt, F[0] - 0.4, F[0] + 0.2)) * out;
      if (a <= 0) return;
      const rows = [['100.10', 200], ['100.10', 400], ['100.10', 1100], ['100.10', 100], ['100.11', 900]];
      H.panel(1330, 320, 530, 400, { accent: H.COL.lime, a });
      H.txt('FILLS · BOOK EXAMPLE', 1354, 356, { size: 19, weight: 800, f: H.DISP, color: H.COL.lime, a, ls: 3 });
      H.txt('Execution reports', 1354, 400, { size: 32, weight: 800, a });
      rows.forEach(([p, q], i) => { const ra = eOut(P(lt, F[i], F[i] + 0.3)) * a; H.txt(`${p}  ×  ${q}`, 1354, 456 + i * 44, { size: 26, weight: 700, f: H.MONO, color: i < 4 ? H.COL.amber : H.COL.amber, a: ra }); H.txt('buyer + seller', 1836, 456 + i * 44, { size: 22, weight: 600, align: 'right', color: H.COL.lime, a: ra * 0.9 }); });
      const ta = eOut(P(lt, F[4] + 0.3, F[4] + 0.8)) * a;
      H.x.save(); H.x.globalAlpha = ta; H.x.fillStyle = 'rgba(255,255,255,0.25)'; H.x.fillRect(1354, 676, 482, 2); H.x.restore();
      H.txt('2700 shares, 10 reports', 1354, 708, { size: 24, weight: 700, color: H.COL.ink, a: ta });
    },
  },

  // ───────── 首领：乱序 ─────────
  chaos: {
    mood: 'boss', stage: 'Boss · Out-of-Order',
    build(K) { return twoMachines(K, false); },
    update(s, lt, d, K) { twoMachinesUpdate(s, lt, d, K, false); },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.T.tX - 0.2, s.T.tX + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(680, 690, 560, { tag: 'NONDETERMINISM', title: 'Same input, different result', lines: [['A: buy → cancel  ⇒ trade', H.COL.ink], ['B: cancel → buy  ⇒ canceled', H.COL.ink], ['Replicas diverge; replay breaks', H.COL.red]], color: H.COL.red, a, size: 23 });
    },
  },
  // ───────── 排序器反击 ─────────
  seq: {
    mood: 'action', stage: 'Gear · Sequencer',
    build(K) { return twoMachines(K, true); },
    update(s, lt, d, K) { twoMachinesUpdate(s, lt, d, K, true); },
  },

  // ───────── 任务二：微秒级 ─────────
  fast: {
    mood: 'action', stage: 'Mission 2 · Microseconds',
    build(K) {
      const T = { t0: K.say('Cut latency'), tH: K.say('Every network hop'), tD: K.say('the sequencer writes to disk'), tM: K.say('move the key components onto one server'), tMm: K.say('With mmap'), tW: K.say('one process writes'), tR: K.say('the others read it directly'), tC: K.say('The matching loop is pinned'), tS: K.say('single thread'), tL: K.say('no lock contention') };
      // 分散的四座小岛（分布式部署）
      const A = [[-17, -5], [-6, 8], [6, -8], [17, 5]];
      const isl = A.map(([x, z], i) => place(K.root, island({ r: 3.8, seed: 40 + i, deco: false }), x, 0, z));
      const mods = [
        place(K.root, gate({ w: 2.6, h: 2.4, bars: 3 })),
        place(K.root, tower({ h: 3.2, w: 2.0, d: 2.0, color: 0x463a7e, seed: 91 })),
        place(K.root, seqArch(1.1)),
        place(K.root, miniEngine()),
      ];
      const disk = place(K.root, silo({ r: 0.9, h: 2.0, color: PAL.red, layers: 2 }));
      const names = ['Gateway', 'Order mgr', 'Sequencer', 'Matching'].map((t) => place(K.root, label(t, { size: 0.6, color: '#e6e4ff' })));
      const diskL = place(K.root, label('Disk write', { size: 0.58, color: TXT.bad, bg: BG.bad, border: PAL.red }));
      const hops = [0, 1, 2].map((i) => { const [x0, z0] = A[i], [x1, z1] = A[i + 1]; const b = beam([[x0, Y + 0.4, z0], [(x0 + x1) / 2, Y + 3.2, (z0 + z1) / 2], [x1, Y + 0.4, z1]], { color: PAL.cyan, r: 0.07, k: 1.3 }); K.root.add(b.g); return b; });
      const hopL = [0, 1, 2].map((i) => place(K.root, label('Network hop', { size: 0.52, color: '#cfe9ff', bg: 'rgba(14,16,44,0.8)' }), (A[i][0] + A[i + 1][0]) / 2, Y + 4.2, (A[i][1] + A[i + 1][1]) / 2));
      const pk = place(K.root, pkt(PAL.cyan, 0.55));
      // 一台服务器：机箱底板 + 中央共享内存
      const chassis = new THREE.Group(); K.root.add(chassis);
      { const b = mesh(new RoundedBoxGeometry(22, 1.2, 14, 4, 0.4), mat(0x262857, { rough: 0.45, clearcoat: 0.7 })); b.position.y = 0.6; chassis.add(b);
        const e = new THREE.Mesh(new THREE.BoxGeometry(22.05, 0.08, 14.05), glowMat(PAL.cyan, 1.2)); e.position.y = 1.0; chassis.add(e);
        for (let k = 0; k < 9; k++) { const v = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.06), glowMat(0x4a4f9a, 1)); v.position.set(-8 + k * 2, 0.6, 7.02); chassis.add(v); } }
      chassis.position.y = Y - 1.2;
      const shm = new THREE.Group(); place(K.root, shm, 0, Y + 0.05, 0);
      const shmB = mesh(new RoundedBoxGeometry(7.6, 0.3, 3.2, 3, 0.1), mat(0x2a2860, { rough: 0.3, clearcoat: 1 })); shmB.position.y = 0.15; shm.add(shmB);
      const shmE = glowMat(C.seq, 1.1); { const e = new THREE.Mesh(new THREE.BoxGeometry(7.62, 0.06, 3.22), shmE); e.position.y = 0.3; shm.add(e); }
      const recs = Array.from({ length: 8 }, (_, k) => { const r = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.22, 2.2, 2, 0.06), glowMat(k % 3 === 2 ? PAL.lime : PAL.cyan, 0.8)); r.position.set(-3.1 + k * 0.88, 0.42, 0); shm.add(r); return r; });
      const shmL = place(K.root, label('mmap shared memory · event store', { size: 0.62, color: TXT.seq, bg: BG.seq, border: PAL.indigo }), 0, Y + 2.2, 0);
      const M = [[-7.5, -3.6], [-7.5, 3.6], [7.5, -3.6], [7.5, 3.6]]; // 合并后的模块位置（排序器写，其他读）
      const order = [0, 1, 2, 3];
      const reads = [0, 1, 3].map(() => place(K.root, rod(C.seq, 0.05, 1.6)));
      const write = place(K.root, rod(PAL.lime, 0.07, 2.0));
      // CPU 核 + 撮合循环
      const cpu = new THREE.Group(); place(K.root, cpu, 7.5, Y + 0.05, 3.6);
      { const b = mesh(new RoundedBoxGeometry(3.6, 0.35, 3.6, 3, 0.1), mat(0x1d1f3e, { rough: 0.3, clearcoat: 1 })); b.position.y = 0.18; cpu.add(b);
        for (let s2 = 0; s2 < 4; s2++) for (let k = 0; k < 6; k++) { const pin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.4), glowMat(PAL.amber, 1.2)); const a = (s2 * Math.PI) / 2, o = -1.25 + k * 0.5; pin.position.set(Math.cos(a) * 2.0 - Math.sin(a) * o, 0.1, Math.sin(a) * 2.0 + Math.cos(a) * o); pin.rotation.y = -a; cpu.add(pin); } }
      const loop = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.07, 8, 96), glowMat(PAL.amber, 2.0)); loop.rotation.x = Math.PI / 2; loop.position.set(7.5, Y + 2.6, 3.6); K.root.add(loop);
      const runner = place(K.root, bit({ color: PAL.amber, scale: 0.6 }));
      const cpuL = place(K.root, label('One CPU core · single-thread loop', { size: 0.6, color: TXT.sell, bg: BG.sell, border: PAL.amber }), 7.5, Y + 3.9, 3.6);
      const noLock = place(K.root, label('No context switches · no locks', { size: 0.55, color: TXT.ok, bg: BG.ok, border: PAL.lime }), 7.5, Y - 0.3, 7.0);
      const evs = Array.from({ length: 6 }, (_, k) => place(K.root, pkt(k % 2 ? PAL.cyan : PAL.indigo, 0.32)));
      const srvL = place(K.root, label('One server', { size: 0.66, color: '#e6e4ff', bg: 'rgba(14,16,44,0.82)', border: PAL.cyan }), -10.5, Y + 0.4, 7.4);
      return { T, A, M, isl, mods, disk, names, diskL, hops, hopL, pk, chassis, shm, shmE, recs, shmL, reads, write, cpu, loop, runner, cpuL, noLock, evs, srvL, order };
    },
    update(s, lt, d, K) {
      const { T, A, M } = s;
      const mg = eIO(P(lt, T.tM - 0.2, T.tM + 1.6)); // 合并进度
      // 小岛缩小沉下，模块飞到机箱上
      s.isl.forEach((o, i) => { const sc = 1 - eIn(mg); o.g.scale.setScalar(Math.max(0.001, sc)); o.g.visible = sc > 0.01; o.g.position.set(lerp(A[i][0], M[i][0], mg), -mg * 3, lerp(A[i][1], M[i][1], mg)); });
      const ch = eBack(P(lt, T.tM + 0.2, T.tM + 1.2)); s.chassis.visible = ch > 0.01; s.chassis.scale.set(Math.max(0.001, ch), 1, Math.max(0.001, ch));
      s.mods.forEach((m, i) => { const x = lerp(A[i][0], M[i][0], mg), z = lerp(A[i][1], M[i][1], mg); m.g.position.set(x, Y + hop(mg) * 3, z); m.g.rotation.y = i === 0 ? Math.PI / 2 : i === 2 ? Math.PI / 2 : 0; });
      s.mods[1].blink?.(lt); s.mods[2].glow(0.4 + 0.6 * pulse(lt, T.tW - 0.2, T.tW + 1.2, 0.2)); s.mods[2].spin(lt);
      s.names.forEach((l, i) => { const x = lerp(A[i][0], M[i][0], mg), z = lerp(A[i][1], M[i][1], mg); l.g.position.set(x, Y + (i === 1 ? 4.6 : 3.8) + hop(mg) * 3, z); l.show(eOut(P(lt, 0.6 + i * 0.2, 1.1 + i * 0.2)) * (1 - P(lt, T.tC - 0.4, T.tC))); });
      // 磁盘：只在分布式阶段出现
      const dk = (1 - mg) * eOut(P(lt, T.tD - 0.4, T.tD + 0.2));
      s.disk.g.position.set(A[2][0] + 2.4, Y, A[2][1] + 0.6); s.disk.g.scale.setScalar(Math.max(0.001, dk)); s.disk.g.visible = dk > 0.01; s.disk.fill(0.2 + 0.6 * ((lt * 0.8) % 1));
      s.diskL.g.position.set(A[2][0] + 2.4, Y + 3.2, A[2][1] + 0.6); s.diskL.show(dk * (1 - P(lt, T.tM - 0.4, T.tM)));
      s.hops.forEach((b, i) => b.flow(lt * 0.8).draw(eOut(P(lt, 0.6 + i * 0.3, 1.6 + i * 0.3))).alpha(1 - P(lt, T.tM - 0.4, T.tM + 0.2)));
      s.hopL.forEach((l, i) => l.show(pulse(lt, T.tH + i * 0.3, T.tM - 0.2, 0.3)));
      // 分布式阶段：一个包一跳一跳地走（每跳都慢）
      { const cyc = 3.6, u = ((Math.max(0, lt - 0.8)) % cyc) / cyc, seg = Math.min(2, Math.floor(u * 3)), f = u * 3 - seg, b = s.hops[seg];
        const pa = lt > 0.8 && lt < T.tM - 0.3 ? 1 : 0; const q = b.at(eIO(clamp((f - 0.15) / 0.7))); s.pk.at(q).show(pa); }
      // 共享内存：写一条，大家读
      const sa = eOut(P(lt, T.tMm - 0.3, T.tMm + 0.5));
      s.shm.visible = sa > 0.01; s.shm.scale.setScalar(Math.max(0.001, sa)); s.shmL.show(sa * (1 - P(lt, T.tC - 0.4, T.tC)));
      s.recs.forEach((r, k) => { const tk = T.tW + k * 0.32; r.visible = lt > tk || k < 3; r.scale.y = k < 3 ? 1 : eBack(P(lt, tk, tk + 0.3)); });
      const src = V(M[2][0], Y + 1.4, M[2][1]), mid = V(0, Y + 0.6, 0);
      s.write.set(src, mid, pulse(lt, T.tW - 0.2, T.tC + 0.6, 0.3));
      [0, 1, 3].forEach((mi, j) => s.reads[j].set(mid, V(M[mi][0], Y + 1.2, M[mi][1]), pulse(lt, T.tR - 0.2 + j * 0.15, T.tC + 0.6, 0.3) * (0.7 + 0.3 * Math.sin(lt * 8 + j))));
      // CPU 核 + 单线程循环
      const ca = eBack(P(lt, T.tC - 0.3, T.tC + 0.5));
      s.cpu.visible = ca > 0.01; s.cpu.scale.setScalar(Math.max(0.001, ca)); s.loop.visible = ca > 0.01; s.loop.scale.setScalar(Math.max(0.001, ca));
      s.mods[3].g.visible = ca < 0.5;
      const ang = lt * 3.2;
      s.runner.at(7.5 + Math.cos(ang) * 1.7, Y + 2.25, 3.6 - Math.sin(ang) * 1.7).face(ang + Math.PI).tint(PAL.amber, 0.5).show(ca);
      s.evs.forEach((e, k) => { const t0 = T.tS + k * 0.55, kk = P(lt, t0, t0 + 0.9); e.at(V(lerp(0.6, 7.5 + Math.cos(ang) * 1.7, eIO(kk)), Y + 0.8 + hop(kk) * 2, lerp(0, 3.6 - Math.sin(ang) * 1.7, eIO(kk)))).show(kk > 0 && kk < 1 ? 1 - P(kk, 0.85, 1) : 0); });
      s.cpuL.show(eOut(P(lt, T.tC + 0.2, T.tC + 0.7))); s.noLock.show(eOut(P(lt, T.tL - 0.6, T.tL)));
      s.srvL.show(eOut(P(lt, T.tM + 0.8, T.tM + 1.3)) * (1 - P(lt, T.tC - 0.4, T.tC)));
      // 镜头：全景 → 机箱 → 推到 CPU 核
      const k1 = eIO(P(lt, T.tM - 0.3, T.tM + 1.6)), k2 = eIO(P(lt, T.tC - 0.6, T.tC + 1.2));
      const pos = [lerp(lerp(-3, -2, k1), 4, k2), lerp(lerp(34, 22, k1), 11, k2), lerp(lerp(40, 28, k1), 15, k2)], tgt = [lerp(2, 2, k1) + k2 * 4.5, lerp(0, 1.8, k2), lerp(0, 2.8, k2)];
      K.cam.set(pos, tgt, 36);
      K.fx.dof(0.5, lerp(0.3, 0.24, k2), 2.0);
    },
    hud(s, lt, d, H, K) {
      const { T } = s, out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a = eOut(P(lt, T.t0 - 0.2, T.t0 + 0.4)) * out * (1 - eIn(P(lt, T.tW - 0.6, T.tW - 0.2)));
      const sw = eOut(P(lt, T.tM + 0.4, T.tM + 1.2));
      if (a > 0) {
        H.panel(1330, 690, 530, 200, { accent: sw > 0.5 ? H.COL.lime : H.COL.amber, a });
        H.txt('LATENCY · ROUND TRIP', 1354, 728, { size: 19, weight: 800, f: H.DISP, color: H.COL.amber, a, ls: 3 });
        H.txt('tens of ms', 1354, 800, { size: 44, weight: 800, color: sw > 0 ? H.COL.mute : H.COL.ink, a: a * (1 - sw * 0.5) });
        if (sw > 0) { H.x.save(); H.x.globalAlpha = a; H.x.fillStyle = H.COL.red; H.x.fillRect(1350, 784, H.measure('tens of ms', 44, 800) * sw + 8, 4); H.x.restore(); }
        H.txt('→ tens of µs', 1590, 800, { size: 44, weight: 800, color: H.COL.lime, a: a * sw, glow: 14 });
        H.txt(sw > 0.5 ? 'No network hops, no ordinary disk' : 'Network hops + sequencer disk writes', 1354, 858, { size: 23, weight: 600, color: H.COL.mute, a });
      }
    },
  },

  // ───────── 任务三：热备 ─────────
  ha: {
    mood: 'action', stage: 'Mission 3 · Never Stop Trading',
    build(K) { return haWorld(K, false); },
    update(s, lt, d, K) { haUpdate(s, lt, d, K, false); },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.T.tA - 0.2, s.T.tA + 0.4)) * (1 - eIn(P(lt, s.T.tHB - 0.8, s.T.tHB - 0.3)));
      if (a > 0) {
        H.panel(1330, 330, 530, 190, { accent: H.COL.cyan, a });
        H.txt('AVAILABILITY', 1354, 368, { size: 19, weight: 800, f: H.DISP, color: H.COL.cyan, a, ls: 3 });
        H.txt('99.99%', 1354, 438, { size: 54, weight: 800, f: H.MONO, a, glow: 12, glowC: H.COL.cyan });
        H.txt(`Downtime budget ≈ ${(eOut(P(lt, s.T.tD, s.T.tD + 1.2)) * 8.64).toFixed(2)} s/day`, 1354, 492, { size: 25, weight: 700, color: H.COL.amber, a: a * eOut(P(lt, s.T.tD - 0.2, s.T.tD + 0.3)) });
      }
    },
  },
  // ───────── 首领：双主 ─────────
  split: {
    mood: 'boss', stage: 'Boss · Two Primaries',
    build(K) { return haWorld(K, true); },
    update(s, lt, d, K) { haUpdate(s, lt, d, K, true); },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.T.tFix - 0.2, s.T.tFix + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 420, 530, { tag: 'FENCING · TERMS', title: 'Only the latest term', lines: [['Each failover: term + 1', H.COL.ink], ['Old-term fills: rejected', H.COL.red], ['Missed heartbeat ≠ dead', H.COL.mute]], color: H.COL.lime, a, size: 23 });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const E = exchangeIsle(K.root);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 60 + i })));
      // 28 盏关卡灯：在天上排成一道弧，逐一点亮
      const lamps = Array.from({ length: 28 }, (_, i) => { const a = Math.PI * (0.12 + 0.76 * (i / 27)); const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), glowMat(PAL.amber, 1.6)); m.position.set(Math.cos(a) * -30, 12 + Math.sin(a) * 12, -26); K.root.add(m); return m; });
      K.meta.stars[0].at = K.say('Price priority', -0.3); K.meta.stars[1].at = K.say('Sequence numbers:', -0.3); K.meta.stars[2].at = K.say('Hot standby:', -0.3);
      return { E, fw, lamps };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-30, -38, p), lerp(16, 24, p), lerp(38, 48, p)], [0, lerp(4, 6, p), -2], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      const { E } = s;
      E.L.steps.forEach((st, i) => { E.L.rise(i, 1); st.set(1, 0); });
      idleBits(E.bits, lt * 2); E.hall.tick(lt); E.sr.set(topY(3), topY(5), 0);
      E.bits.forEach((o) => o.b.tint(colOf(o.i), 0.32).squash(1 + 0.08 * Math.sin(lt * 8 + o.i)));
      E.bell.ring(Math.sin(lt * 7) * 0.4 * (1 - P(lt, 0, 6)), 1 - P(lt, 0, 6));
      s.lamps.forEach((m, i) => { const k = P(lt, 0.4 + i * 0.07, 0.6 + i * 0.07); m.visible = true; setGlow(m.material, k > 0 ? PAL.amber : 0x3a3870, k > 0 ? 1.2 + 1.2 * pulse(lt, 0.4 + i * 0.07, 1.4 + i * 0.07, 0.2) : 0.6); m.rotation.y = lt + i; m.scale.setScalar(i === 27 ? 1.6 : 1); });
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.1; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 8).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.1, 'firework']),
  },
};

// ───────── 乱序 / 排序器：两台机器 ─────────
function machine(root, x, z, name) {
  place(root, island({ r: 5.2, seed: x > 0 ? 51 : 52, deco: false, tiles: true }), x, 0, z);
  const ped = mesh(new THREE.CylinderGeometry(2.0, 2.3, 0.6, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); ped.position.set(x, Y + 0.3, z); root.add(ped);
  const rg = ring(2.4, { color: PAL.indigo, w: 0.1, k: 1.6 }); place(root, rg, x, Y + 0.62, z);
  const step = mesh(new RoundedBoxGeometry(1.6, 1.0, 1.6, 3, 0.1), mat(0x45325a, { rough: 0.45, clearcoat: 0.7 })); step.position.set(x + 0.6, Y + 1.1, z - 0.4); root.add(step);
  const sell = place(root, bit({ color: C.sell, scale: 0.9 }), x + 0.6, Y + 1.6, z - 0.4);
  const nm = place(root, label(name, { size: 0.72, color: '#f4f1ff', bg: 'rgba(14,16,44,0.85)', border: PAL.indigo }), x, Y - 0.9, z + 5.6);
  const sl = place(root, label('Sell 100 @ 100.10', { size: 0.5, color: TXT.sell, bg: 'rgba(10,12,36,0.78)', font: MONO }), x + 0.6, Y + 3.1, z - 0.4);
  return { x, z, sell, nm, sl, rg, spot: V(x + 0.6, Y + 1.6, z - 0.4) };
}
function twoMachines(K, fixed) {
  const MA = machine(K.root, -10, -2, 'Machine A'), MB = machine(K.root, 10, -2, 'Machine B');
  place(K.root, island({ r: 4.6, seed: 57, deco: false }), 0, 0, 12);
  const srcT = null;
  const T = fixed
    ? { t0: K.say('Every inbound order', -0.4), tOut: K.say('every outbound fill'), tNum: K.say('increasing sequence number'), tLog: K.say('goes into the event log'), tA: K.say('strictly in that order'), tSame: K.say('Same starting state'), tRp: K.say('replay it as many times'), tEq: K.say('you get the same result') }
    : { t0: K.say('Two messages'), tA: K.say('Machine A handles the buy first'), tB: K.say('Machine B handles the cancel first'), tX: K.say('different result') };
  // 路径：源 → 机器（无排序器时各走各的；有排序器时先过排序器和日志）
  const LOGZ = 5.2, LX = (k) => -4.5 + k * 1.8;
  const pathTo = (M, via) => beam(via ? [[M.x * 0.12, Y + 0.5, LOGZ - 0.9], [M.x * 0.45, Y + 2.4, 3.0], [M.x * 0.85, Y + 1.2, 1.2], [M.spot.x - Math.sign(M.x) * 0.2, Y + 1.4, M.spot.z + 1.6]] : [[0, Y + 0.3, 10.4], [M.x * 0.45, Y + 2.6, 6.4], [M.x * 0.85, Y + 1.2, 2.2], [M.spot.x - Math.sign(M.x) * 0.2, Y + 1.4, M.spot.z + 1.6]], { color: fixed ? PAL.indigo : PAL.cyan, r: 0.07, k: 1.2 });
  const pA = pathTo(MA, fixed), pB = pathTo(MB, fixed); K.root.add(pA.g, pB.g);
  // 消息：每台机器各收到一份买单、一份撤单
  const mk = (col, s = 1.1) => place(K.root, bit({ color: col, scale: s }));
  const msg = { aBuy: mk(C.buy), aCan: mk(C.seq), bBuy: mk(C.buy), bCan: mk(C.seq) };
  const ml = { buy: place(K.root, tag('Buy 100', 'buy', 0.55)), can: place(K.root, tag('Cancel (seller)', 'seq', 0.55)) };
  // 时刻表：到达顺序
  const A = fixed ? { buy: T.tA + 0.2, can: T.tA + 1.6 } : { buy: T.tA - 0.1, can: T.tA + 1.6 };
  const B = fixed ? { buy: T.tA + 0.2, can: T.tA + 1.6 } : { buy: T.tB + 1.5, can: T.tB - 0.1 };
  const res = {
    aFill: place(K.root, tag('Filled ✓', 'ok', 0.66)), aCanX: place(K.root, tag(fixed ? 'Cancel: already filled' : 'Cancel failed', fixed ? 'seq' : 'bad', 0.58)),
    bFill: place(K.root, tag(fixed ? 'Filled ✓' : 'Canceled', fixed ? 'ok' : 'seq', 0.66)), bCanX: place(K.root, tag(fixed ? 'Cancel: already filled' : 'Buy finds nothing', fixed ? 'seq' : 'sell', 0.58)),
  };
  const neq = place(K.root, label(fixed ? '=' : '≠', { size: 2.2, color: fixed ? '#c9ff9e' : '#ff8090', bg: null, weight: 900 }), 0, Y + 3.6, -2);
  const neqL = place(K.root, label(fixed ? 'Same result' : 'Different result', { size: 0.66, color: fixed ? TXT.ok : TXT.bad, bg: fixed ? BG.ok : BG.bad, border: fixed ? PAL.lime : PAL.red }), 0, Y + 1.6, -2);
  const fxA = place(K.root, burst({ color: PAL.lime, n: 20, spread: 1.6, up: 2 })), fxB = place(K.root, burst({ color: fixed ? PAL.lime : PAL.indigo, n: 20, spread: 1.6, up: 2 }));
  const o = { MA, MB, T, pA, pB, msg, ml, A, B, res, neq, neqL, fxA, fxB, srcT, fixed };
  if (fixed) {
    o.arch = place(K.root, seqArch(1.6), 0, Y, 8.4);
    o.tiles = Array.from({ length: 6 }, (_, k) => place(K.root, logTile([PAL.cyan, PAL.amber, PAL.lime, C.buy, C.seq, PAL.lime][k]), LX(k), Y, LOGZ));
    { const rail = mesh(new RoundedBoxGeometry(11.2, 0.16, 2.0, 2, 0.06), mat(0x1d1f3e, { rough: 0.4 })); rail.position.set(0, Y + 0.08, LOGZ); K.root.add(rail); }
    o.tl = ['#98', '#99', '#100', '#101', '#102', '#103'].map((t, k) => place(K.root, label(t, { size: 0.5, color: k === 2 || k === 5 ? TXT.ok : '#e0e1ff', bg: 'rgba(10,12,36,0.8)', font: MONO }), LX(k), Y + 0.9, LOGZ + 0.9));
    o.logL = place(K.root, label('Event log', { size: 0.6, color: TXT.seq, bg: BG.seq, border: PAL.indigo }), -6.6, Y + 0.6, LOGZ + 0.6);
    o.seqL = place(K.root, label('Sequencer', { size: 0.62, color: TXT.seq, bg: BG.seq, border: PAL.indigo }), 3.0, Y + 3.2, 8.4);
    o.out = place(K.root, bit({ color: C.ok, scale: 0.6 }));
    o.rp = place(K.root, label('Replay ×1', { size: 0.6, color: TXT.ok, bg: BG.ok, border: PAL.lime, font: SANS }), 0, Y + 5.6, -2);
    o.inB = mk(C.buy); o.inC = mk(C.seq);
  }
  return o;
}
function twoMachinesUpdate(s, lt, d, K, fixed) {
  const { T, MA, MB, A, B, res } = s;
  if (!fixed) K.fx.mood(0xff2244, 0.5 + 0.12 * Math.sin(lt * 2));
  else K.fx.mood(0xff2244, 0.5 * (1 - P(lt, T.tA, T.tA + 2)));
  const travel = 1.8;
  // 一条消息沿路径到某台机器；到达后按结果处理
  const moveOn = (b, path, tArr, col, kind, M, other) => {
    const t0 = tArr - travel, u = eIO(P(lt, t0, tArr));
    if (lt < t0 - 0.05) { b.show(0); return null; }
    const p = path.at(Math.min(u, 1));
    if (lt < tArr) { b.at(p.x, p.y - 0.4 + hop((lt * 2.4) % 1) * 0.2, p.z).look(M.spot.x, M.spot.z).tint(col).squash(1).show(1); return p; }
    const k = lt - tArr;
    if (kind === 'fill') { const kk = P(k, 0, 0.35); b.at(lerp(p.x, M.spot.x - Math.sign(M.x) * 0.5, kk), p.y - 0.4, lerp(p.z, M.spot.z + 0.6, kk)).tint(C.ok, 0.5).show(1 - P(k, 0.3, 0.5)); }
    else if (kind === 'reject') { b.at(p.x, p.y - 0.4 + hop(P(k, 0, 0.5)) * 0.8, p.z + eOut(P(k, 0, 0.6)) * 1.5).tint(fixed ? C.seq : C.bad, 0.45).squash(k < 0.12 ? 0.7 : 1).show(1 - P(k, 1.4, 1.9)); }
    else if (kind === 'cancel') { const kk = P(k, 0, 0.35); b.at(lerp(p.x, M.spot.x, kk), p.y - 0.4, lerp(p.z, M.spot.z + 0.6, kk)).tint(C.seq, 0.5).show(1 - P(k, 0.3, 0.5)); }
    else if (kind === 'rest') { b.at(M.spot.x, M.spot.y - 0.5 + 0.0, M.spot.z + 0.0).look(M.spot.x, M.spot.z + 4).tint(C.buy).squash(1).show(1); }
    return p;
  };
  // 甲：先买后撤（两版一样）
  moveOn(s.msg.aBuy, s.pA, A.buy, C.buy, 'fill', MA);
  moveOn(s.msg.aCan, s.pA, A.can, C.seq, 'reject', MA);
  // 乙：无排序器时先撤后买；有排序器时与甲相同
  if (fixed) { moveOn(s.msg.bBuy, s.pB, B.buy, C.buy, 'fill', MB); moveOn(s.msg.bCan, s.pB, B.can, C.seq, 'reject', MB); }
  else { moveOn(s.msg.bCan, s.pB, B.can, C.seq, 'cancel', MB); const r = moveOn(s.msg.bBuy, s.pB, B.buy, C.buy, lt > B.buy ? 'rest' : 'x', MB); }
  // 卖单的命运
  const aGone = P(lt, A.buy + 0.25, A.buy + 0.5), bGone = P(lt, (fixed ? B.buy : B.can) + 0.25, (fixed ? B.buy : B.can) + 0.5);
  MA.sell.at(MA.spot.x, MA.spot.y - 0.5, MA.spot.z).face(0).tint(aGone > 0 ? C.ok : C.sell, 0.4).show(1 - aGone);
  MB.sell.at(MB.spot.x, MB.spot.y - 0.5, MB.spot.z).face(0).tint(bGone > 0 ? (fixed ? C.ok : C.seq) : C.sell, 0.4).show(fixed ? 1 - bGone : 1 - bGone);
  MA.sl.show(1 - aGone); MB.sl.show(1 - bGone);
  s.fxA.at(MA.spot.x, MA.spot.y + 0.2, MA.spot.z).play(P(lt, A.buy + 0.3, A.buy + 1.1));
  s.fxB.at(MB.spot.x, MB.spot.y + 0.2, MB.spot.z).play(P(lt, (fixed ? B.buy : B.can) + 0.3, (fixed ? B.buy : B.can) + 1.1));
  const endA = 1 - eIn(P(lt, d - 0.6, d - 0.2));
  res.aFill.g.position.set(MA.x, Y + 4.2, MA.z + 1.2); res.aFill.show(eBack(P(lt, A.buy + 0.4, A.buy + 0.8)) * endA);
  res.aCanX.g.position.set(MA.x, Y + 3.1, MA.z + 2.6); res.aCanX.show(eBack(P(lt, A.can + 0.3, A.can + 0.7)) * endA);
  res.bFill.g.position.set(MB.x, Y + 4.2, MB.z + 1.2); res.bFill.show(eBack(P(lt, (fixed ? B.buy : B.can) + 0.4, (fixed ? B.buy : B.can) + 0.8)) * endA);
  res.bCanX.g.position.set(MB.x, Y + 3.1, MB.z + 2.6); res.bCanX.show(eBack(P(lt, (fixed ? B.can : B.buy) + 0.3, (fixed ? B.can : B.buy) + 0.7)) * endA);
  const tCmp = fixed ? T.tSame : T.tX - 0.3;
  s.neq.show(eBack(P(lt, tCmp, tCmp + 0.5)) * endA); s.neqL.show(eOut(P(lt, tCmp + 0.3, tCmp + 0.7)) * endA);
  // 消息名牌（只标在去甲的那一对上，出发前在源头）
  const tagAt = (l, b, t0, t1) => { l.g.position.set(b.g.position.x, b.g.position.y + 1.5, b.g.position.z); l.show(b.g.visible ? pulse(lt, t0, t1, 0.25) : 0); };
  s.pA.flow(lt * 0.8).draw(eOut(P(lt, 0.6, 2.0))); s.pB.flow(lt * 0.8).draw(eOut(P(lt, 0.8, 2.2)));
  if (!fixed) {
    tagAt(s.ml.buy, s.msg.aBuy, T.t0, A.buy); tagAt(s.ml.can, s.msg.bCan, T.t0 + 0.6, B.can);
    K.cam.shake(0.22 * pulse(lt, T.tX - 0.2, T.tX + 0.8, 0.2));
  } else {
    // 排序器：入站消息先过拱门拿到序号，写进日志，再分发
    const LX = (k) => -4.5 + k * 1.8, LOGZ = 5.2;
    const inMove = (b, t0, k, col) => { const u = P(lt, t0, t0 + 1.2), u2 = P(lt, t0 + 1.2, t0 + 1.8); const x = lerp(0, LX(k), eIO(u2)), z = u < 1 ? lerp(11.5, 8.4, eIO(u)) : lerp(8.4, LOGZ, eIO(u2)); b.at(x, Y + 0.2 + hop(u2) * 1.6, z).face(Math.PI).tint(col).squash(1).show(lt > t0 ? 1 - P(u2, 0.8, 1) : 0); };
    inMove(s.inB, T.t0, 3, C.buy); inMove(s.inC, T.t0 + 0.7, 4, C.seq);
    s.tiles.forEach((tl, k) => { const tk = k < 3 ? -1 : k === 3 ? T.t0 + 1.8 : k === 4 ? T.t0 + 2.5 : A.buy + 1.2; tl.show(k < 3 ? 1 : eBack(P(lt, tk, tk + 0.35))); const scan = Math.max(0, ...[0, 1, 2].map((r) => pulse(lt, T.tRp + r * 0.7 + k * 0.1, T.tRp + r * 0.7 + k * 0.1 + 0.25, 0.08))); tl.glow(0.5 + 0.5 * (k === 2 ? pulse(lt, T.tOut - 0.1, T.tOut + 1.2, 0.2) : 0) + scan); });
    s.tl.forEach((l, k) => { const tk = k < 3 ? 0.5 : k === 3 ? T.t0 + 1.8 : k === 4 ? T.t0 + 2.5 : A.buy + 1.2; l.show(eOut(P(lt, tk, tk + 0.4)) * (k === 2 ? 0.6 + 0.4 * pulse(lt, T.tOut - 0.1, T.tOut + 1.2, 0.2) : 1)); });
    s.arch.glow(pulse(lt, T.t0 + 0.8, T.t0 + 2.2, 0.2)); s.arch.spin(lt);
    s.logL.show(K.U.PORTRAIT ? 0 : eOut(P(lt, T.tLog - 0.3, T.tLog + 0.3))); s.seqL.show(eOut(P(lt, 0.8, 1.4)));
    tagAt(s.ml.buy, s.inB, T.t0 + 0.2, T.t0 + 1.4); tagAt(s.ml.can, s.inC, T.t0 + 0.9, T.t0 + 2.1);
    if (lt > T.t0 + 1.0 && lt < T.t0 + 1.8) s.ml.buy.set('#101 buy'); else s.ml.buy.set('Buy 100');
    if (lt > T.t0 + 1.7 && lt < T.t0 + 2.6) s.ml.can.set('#102 cancel'); else s.ml.can.set('Cancel (seller)');
    // 出站成交也编号：从甲飞回日志
    { const t0 = A.buy + 0.4, u = P(lt, t0, t0 + 0.8); s.out.at(lerp(MA.spot.x, LX(5), eIO(u)), Y + 0.4 + hop(u) * 2.6, lerp(MA.spot.z, LOGZ, eIO(u))).tint(C.ok, 0.5).show(u > 0 && u < 1 ? 1 : 0); }
    const rpN = Math.min(3, 1 + Math.floor(Math.max(0, lt - T.tRp) / 0.7));
    s.rp.set(`Replay ×${rpN} · same result`); s.rp.show(eOut(P(lt, T.tRp, T.tRp + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2))));
    if (lt > T.tRp) { const fl = Math.max(...[0, 1, 2].map((r) => pulse(lt, T.tRp + r * 0.7 + 0.5, T.tRp + r * 0.7 + 0.8, 0.08))); MA.rg.color(PAL.lime, 1.6 + fl * 1.6); MB.rg.color(PAL.lime, 1.6 + fl * 1.6); }
    else { MA.rg.color(PAL.indigo, 1.6); MB.rg.color(PAL.indigo, 1.6); }
  }
  // 镜头
  const p = eIO(P(lt, 0, d));
  if (!fixed) K.cam.set([lerp(-3, 3, p), lerp(15, 13.5, p), lerp(26, 24, p)], [0, 1.6, 1.0], 42);
  else K.cam.set([lerp(3, -3, p), lerp(16, 14.5, p), lerp(27, 25, p)], [0, 1.6, 1.8], 42);
  K.fx.dof(0.5, 0.26, 2.0);
}

// ───────── 热备 / 双主 ─────────
function haWorld(K, boss) {
  const SA = V(-9, 0, -1), SB = V(9, 0, -1);
  place(K.root, island({ r: 6, seed: 61, deco: false, tiles: true }), SA.x, 0, SA.z);
  place(K.root, island({ r: 6, seed: 62, deco: false, tiles: true }), SB.x, 0, SB.z);
  place(K.root, island({ r: 4.2, seed: 63, deco: false }), 0, -0.3, -15);
  place(K.root, island({ r: 4.6, seed: 64, deco: false, tiles: true }), 0, 0, 14);
  const sa = place(K.root, server(0x34386e), SA.x, Y, SA.z - 0.6), sb = place(K.root, server(0x34386e), SB.x, Y, SB.z - 0.6);
  const gA = place(K.root, gate({ w: 2.8, h: 2.4, bars: 3 }), SA.x + 0.4, Y, SA.z + 3.6), gB = place(K.root, gate({ w: 2.8, h: 2.4, bars: 3 }), SB.x - 0.4, Y, SB.z + 3.6);
  const sq = place(K.root, seqArch(1.3), 0, Y - 0.3, -15);
  const dn = place(K.root, silo({ r: 1.2, h: 2.4, color: PAL.lime }), 0, Y, 15.5); dn.fill(0.5);
  const nA = place(K.root, label('Primary', { size: 0.66, color: '#f4f1ff', bg: 'rgba(14,16,44,0.85)', border: PAL.cyan }), SA.x, Y + 5.4, SA.z - 0.6);
  const nB = place(K.root, label('Standby', { size: 0.66, color: '#f4f1ff', bg: 'rgba(14,16,44,0.85)', border: PAL.indigo }), SB.x, Y + 5.4, SB.z - 0.6);
  const dnL = place(K.root, label('Downstream: reports / market data', { size: 0.58, color: TXT.ok, bg: BG.ok }), 0, Y + 3.6, 16.2);
  const sqL = place(K.root, label('Sequencer · event stream', { size: 0.58, color: TXT.seq, bg: BG.seq }), 0, Y + 4.0, -15);
  // 事件流：排序器 → 主；主 → 热备（可靠 UDP 复制）；心跳
  const evA = beam([[0, Y + 0.6, -13], [-5, Y + 3, -9], [SA.x + 0.8, Y + 1.8, SA.z - 2.4]], { color: PAL.indigo, r: 0.07, k: 1.3 }); K.root.add(evA.g);
  const evB = beam([[0, Y + 0.6, -13], [5, Y + 3, -9], [SB.x - 0.8, Y + 1.8, SB.z - 2.4]], { color: PAL.indigo, r: 0.07, k: 1.3 }); K.root.add(evB.g);
  const rep = beam([[SA.x + 2.4, Y + 1.0, SA.z + 0.4], [0, Y + 1.6, SA.z + 1.2], [SB.x - 2.4, Y + 1.0, SB.z + 0.4]], { color: PAL.cyan, r: 0.06, k: 1.2 }); K.root.add(rep.g);
  const hb = beam([[SA.x + 1.4, Y + 3.6, SA.z - 0.6], [0, Y + 6.4, SA.z - 0.6], [SB.x - 1.4, Y + 3.6, SB.z - 0.6]], { color: C.hb, r: 0.05, k: 1.3 }); K.root.add(hb.g);
  const outA = beam([[SA.x + 0.4, Y + 0.5, SA.z + 4.4], [-4, Y + 1.2, 10], [-0.6, Y + 0.6, 13.4]], { color: PAL.lime, r: 0.06, k: 1.2 }); K.root.add(outA.g);
  const outB = beam([[SB.x - 0.4, Y + 0.5, SB.z + 4.4], [4, Y + 1.2, 10], [0.6, Y + 0.6, 13.4]], { color: PAL.lime, r: 0.06, k: 1.2 }); K.root.add(outB.g);
  const repL = place(K.root, label('Reliable UDP replication', { size: 0.55, color: '#cff6ff', bg: 'rgba(8,40,60,0.85)' }), 0, Y + 0.6, SA.z + 2.6);
  const hbL = place(K.root, label('Heartbeat', { size: 0.55, color: '#ffd6f1', bg: 'rgba(70,14,60,0.85)', border: C.hb }), 0, Y + 7.4, SA.z - 0.6);
  const hbX = place(K.root, label('✕ Heartbeat lost', { size: 0.62, color: TXT.bad, bg: BG.bad, border: PAL.red }), 0, Y + 7.4, SA.z - 0.6);
  const noPub = place(K.root, label('Not publishing', { size: 0.55, color: '#cfcbe8', bg: 'rgba(30,28,56,0.85)' }), SB.x - 0.4, Y + 3.6, SB.z + 3.6);
  const evPk = Array.from({ length: 8 }, (_, k) => place(K.root, pkt([PAL.cyan, PAL.indigo, PAL.amber][k % 3], 0.34)));
  const evPkB = Array.from({ length: 8 }, (_, k) => place(K.root, pkt([PAL.cyan, PAL.indigo, PAL.amber][k % 3], 0.34)));
  const hbP = Array.from({ length: 3 }, () => place(K.root, pkt(C.hb, 0.3)));
  const fills = Array.from({ length: 10 }, () => place(K.root, bit({ color: C.ok, scale: 0.55 })));
  const crash = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }));
  const T = boss
    ? { tHB: -9, tWake: K.say('If it only froze'), tSend: K.say('wakes up and keeps sending fills'), tDup: K.say('goes out twice'), tFix: K.say('The fix'), tTerm: K.say('bumps the term by one'), tFence: K.say('Downstream accepts only the latest term'), tRej: K.say('rejects every fill from an old one') }
    : { tA: K.say('The target is ninety-nine'), tD: K.say('about eight point six four'), tSb: K.say('Give the matching engine a hot standby'), tSame: K.say('receives the same events'), tNP: K.say('but publishes no fills'), tUdp: K.say('reliable UDP'), tHB: K.say('When the heartbeat stops', 0.2), tTake: K.say('the standby takes over') };
  const o = { SA, SB, sa, sb, gA, gB, sq, dn, nA, nB, dnL, sqL, evA, evB, rep, hb, outA, outB, repL, hbL, hbX, noPub, evPk, evPkB, hbP, fills, crash, T, boss };
  if (boss) {
    o.fence = place(K.root, gate({ w: 3.6, h: 3.0, bars: 4, color: PAL.lime }), 0, Y, 11.2);
    o.fenceL = place(K.root, label('Term 2 only', { size: 0.62, color: TXT.ok, bg: BG.ok, border: PAL.lime }), 0, Y + 5.0, 11.2);
    o.termA = place(K.root, label('Term 1', { size: 0.6, color: TXT.bad, bg: BG.bad, border: PAL.red, font: SANS }), SA.x, Y + 6.6, SA.z - 0.6);
    o.termB = place(K.root, label('Term 2', { size: 0.6, color: TXT.ok, bg: BG.ok, border: PAL.lime, font: SANS }), SB.x, Y + 6.6, SB.z - 0.6);
    o.dup = place(K.root, label('Same fill ×2', { size: 0.66, color: TXT.bad, bg: BG.bad, border: PAL.red }), 0, Y + 5.4, 15.5);
    o.rejL = place(K.root, label('Old term: rejected', { size: 0.58, color: TXT.bad, bg: BG.bad, border: PAL.red }), -3.2, Y + 3.2, 10.4);
    o.rejFx = Array.from({ length: 3 }, () => place(K.root, burst({ color: PAL.red, n: 12, spread: 1.2, up: 1.4, size: 0.1 })));
  }
  return o;
}
function haUpdate(s, lt, d, K, boss) {
  const { T, SA, SB } = s;
  // 主节点状态：ha 里在 tHB 宕机；split 里一开始是“已宕机”，tWake 后假死醒来
  const dead = boss ? (lt < T.tWake ? 1 : 0) : P(lt, T.tHB - 0.2, T.tHB + 0.2);
  const zombie = boss ? eOut(P(lt, T.tWake, T.tWake + 0.6)) : 0;
  const took = boss ? 1 : eOut(P(lt, T.tTake - 0.2, T.tTake + 0.6)); // 热备接任
  s.sa.state(boss ? 0.15 + 0.55 * zombie * (0.6 + 0.4 * Math.sin(lt * 13)) : 1 - dead * 0.85, boss ? 0.4 + 0.4 * zombie : dead, lt);
  s.sb.state(1, 0, lt);
  if (boss) K.fx.mood(0xff2244, 0.5 * (1 - P(lt, T.tRej, T.tRej + 1.5)) + 0.1);
  s.crash.at(SA.x, Y + 3.6, SA.z - 0.6).play(boss ? 0 : P(lt, T.tHB - 0.1, T.tHB + 1.1));
  K.cam.shake(boss ? 0.15 * pulse(lt, T.tDup - 0.2, T.tDup + 0.6, 0.2) : 0.25 * pulse(lt, T.tHB - 0.1, T.tHB + 0.6, 0.15));
  // 事件流：同样的事件同时到主和热备
  const evOn = (b, j) => b.flow(lt * 0.8).draw(1).alpha(1);
  s.evA.flow(lt * 0.8).draw(eOut(P(lt, 0.5, 1.6))).alpha(boss ? 0.35 : 1 - 0.7 * dead);
  s.evB.flow(lt * 0.8).draw(boss ? 1 : eOut(P(lt, T.tSame - 0.6, T.tSame + 0.6)));
  s.rep.flow(lt * 0.8).draw(boss ? 0 : eOut(P(lt, T.tUdp - 0.4, T.tUdp + 0.4)) * (1 - dead));
  s.repL.show(boss ? 0 : eOut(P(lt, T.tUdp - 0.2, T.tUdp + 0.3)) * (1 - dead));
  const cyc = 1.3;
  s.evPk.forEach((p, k) => { const t0 = k * cyc / 2 + 0.6; const u = ((lt - t0) / 2.4) % 1; const ok = lt > t0 && (boss ? false : lt < T.tHB - 0.1 || u > 5); p.at(s.evA.at(u)).show(ok && u >= 0 ? pulse(u, 0, 1, 0.1) : 0); });
  s.evPkB.forEach((p, k) => { const t0 = k * cyc / 2 + 0.6; const u = ((lt - t0) / 2.4) % 1; const on = boss || lt > T.tSame - 0.2; p.at(s.evB.at(u)).show(on && lt > t0 ? pulse(u, 0, 1, 0.1) : 0); });
  // 心跳
  const hbAlive = boss ? 0 : 1 - dead;
  s.hb.flow(lt).draw(eOut(P(lt, 0.8, 1.8))).color(hbAlive > 0.5 ? C.hb : PAL.red, 1.3).alpha(boss ? 0.4 : 1);
  s.hbP.forEach((p, k) => { const u = ((lt * 0.8 + k / 3) % 1); p.at(s.hb.at(u)).show(hbAlive * (lt > 1.2 ? 1 : 0)); });
  s.hbL.show(eOut(P(lt, 1.2, 1.8)) * hbAlive); s.hbX.show(boss ? (1 - P(lt, T.tWake, T.tWake + 0.4)) : eBack(P(lt, T.tHB + 0.1, T.tHB + 0.5)) * (1 - P(lt, T.tTake + 1.2, T.tTake + 1.6)));
  // 名牌
  s.nA.set(boss ? 'Old primary (frozen)' : dead > 0.5 ? 'Primary ✕' : 'Primary', dead > 0.5 || boss ? TXT.bad : '#f4f1ff');
  s.nB.set(took > 0.5 ? 'New primary' : 'Hot standby', took > 0.5 ? TXT.ok : '#f4f1ff');
  s.nA.show(1); s.nB.show(eOut(P(lt, boss ? 0 : T.tSb - 0.2, boss ? 0.3 : T.tSb + 0.3)));
  s.dnL.show(eOut(P(lt, 0.8, 1.4))); s.sqL.show(eOut(P(lt, 0.6, 1.2)));
  s.noPub.show(boss ? 0 : pulse(lt, T.tNP - 0.2, T.tTake, 0.3));
  // 出站：谁发布成交
  const pubA = boss ? zombie * (lt > T.tSend - 0.3 ? 1 : 0) : 1 - dead;
  const pubB = took;
  s.gA.open(pubA * 0.9).lamp(pubA > 0.5 ? (boss ? PAL.red : PAL.lime) : PAL.red);
  s.gB.open(pubB * 0.9).lamp(pubB > 0.5 ? PAL.lime : PAL.indigo).color(pubB > 0.5 ? PAL.lime : PAL.indigo);
  s.outA.flow(lt).draw(pubA).color(boss ? PAL.red : PAL.lime, 1.2); s.outB.flow(lt).draw(pubB);
  const fenced = boss ? eOut(P(lt, T.tFence - 0.2, T.tFence + 0.4)) : 0;
  s.fills.forEach((f, j) => {
    const fromA = j % 2 === 0, t0 = (boss ? (fromA ? T.tSend : T.tSend - 0.15) : fromA ? 0.9 : T.tTake + 0.3) + Math.floor(j / 2) * 1.35;
    const path = fromA ? s.outA : s.outB, u = P(lt, t0, t0 + 1.4);
    let on = (fromA ? pubA : pubB) > 0.5 && u > 0 && u < 1;
    if (!boss && fromA && t0 > T.tHB - 1.2) on = false;
    const rej = boss && fromA && t0 + 1.0 > T.tFence;
    let pp = path.at(u), col = boss && fromA ? (rej ? C.bad : C.ok) : C.ok, sh = 1;
    if (rej && u > 0.62) { const k = P(u, 0.62, 1); pp = path.at(0.62); pp.z -= eOut(k) * 2; pp.y += hop(k) * 1.2; col = C.bad; sh = 1 - P(k, 0.6, 1); }
    f.at(pp.x, pp.y - 0.3, pp.z).look(0, 15).tint(col, 0.5).show(on ? sh : 0);
  });
  if (boss) {
    s.fence.g.visible = fenced > 0.01; s.fence.g.scale.set(1, Math.max(0.01, eBack(fenced)), 1); s.fence.open(0).lamp(PAL.lime);
    s.fenceL.show(eOut(P(lt, T.tFence, T.tFence + 0.4)));
    s.termA.show(eOut(P(lt, T.tTerm - 0.2, T.tTerm + 0.3))); s.termB.show(eOut(P(lt, T.tTerm, T.tTerm + 0.5)));
    s.dup.show(pulse(lt, T.tDup - 0.3, T.tFence, 0.3));
    s.rejL.show(eOut(P(lt, T.tRej - 0.3, T.tRej + 0.2)));
    s.rejFx.forEach((f, k) => { const t0 = T.tSend + (k + 2) * 1.35 + 1.4 * 0.62; f.at(-1.6, Y + 1.0, 10.6).play(t0 + 1.0 > T.tFence + 0.5 ? P(lt, t0, t0 + 0.7) : 0); });
  }
  // 镜头
  const p = eIO(P(lt, 0, d));
  if (!boss) { const k = eIO(P(lt, T.tHB - 1.0, T.tHB + 0.6)); K.cam.set([lerp(-13, -7, p) + k * 4, lerp(24, 20, p), lerp(30, 28, p)], [lerp(3, 4, p), 1.5, lerp(-3, -1, p)], 38); }
  else K.cam.set([lerp(17, 11, p), lerp(20, 18, p), lerp(32, 30, p)], [3.5, 1.6, lerp(2, 4, p)], 40);
  K.fx.dof(0.5, 0.28, 2.0);
}

// ───────── 音效节拍 ─────────
scenes.title.cues = (K, s) => [[K.sc.dur - 2.6, 'chime', 0.8]];
scenes.flow.cues = (K, s) => [[s.T.t1, 'pass', 0.5], [s.T.t2 + 0.2, 'tick', 0.5], [s.T.tW, 'tick', 0.5], [s.T.t3, 'clink', 0.6], [s.T.t4, 'coin', 0.6], [s.T.tR, 'packet', 0.5], [s.T.tS, 'whoosh', 0.4]];
scenes.book.cues = (K, s) => [...PR.map((_, i) => [0.3 + i * 0.16 + 0.3, 'pop', 0.25]), [s.T.tS, 'drop', 0.4], [s.T.tB, 'drop', 0.4], [s.T.tSp, 'chime', 0.5], ...[0, 1, 2, 3].map((k) => [s.T.tQ + 0.4 + k * 0.35, 'tick', 0.5])];
scenes.rest.cues = (K, s) => [[s.T.t0, 'pop', 0.5], [s.T.tN + 0.5, 'deny', 0.4], [s.T.tQ + 0.6, 'drop', 0.5], [s.T.tL, 'select', 0.5], [s.T.tC + 1.0, 'pop', 0.6]];
scenes.sweep.cues = (K, s) => [[s.T.tA, 'jump', 0.5], ...s.T.f.flatMap((t) => [[t, 'coin', 0.6], [t + 0.2, 'packet', 0.35]]), [s.T.tClr, 'reset', 0.5], [s.T.tUp, 'jump', 0.5], [s.T.tNew, 'rise', 0.5]];
scenes.chaos.cues = (K, s) => [[s.A.buy + 0.3, 'pass', 0.6], [s.A.can + 0.1, 'deny', 0.6], [s.B.can + 0.3, 'pop', 0.6], [s.B.buy + 0.1, 'drop', 0.5], [s.T.tX, 'impact', 0.8]];
scenes.seq.cues = (K, s) => [[s.T.t0 + 1.0, 'clink', 0.6], [s.T.t0 + 1.7, 'clink', 0.6], [s.A.buy + 0.3, 'pass', 0.5], [s.A.can + 0.1, 'tick', 0.5], [s.T.tRp, 'rewind', 0.6], [s.T.tSame, 'chime', 0.5]];
scenes.fast.cues = (K, s) => [[s.T.tD, 'tick', 0.5], [s.T.tM, 'rise', 0.7], [s.T.tM + 1.3, 'impact', 0.5], [s.T.tW, 'packet', 0.5], [s.T.tC, 'select', 0.6], [s.T.tL, 'lock', 0.5]];
scenes.ha.cues = (K, s) => [[s.T.tSb, 'pop', 0.5], [s.T.tHB, 'impact', 0.8], [s.T.tTake, 'rise', 0.6], [s.T.tTake + 0.5, 'pass', 0.5]];
scenes.split.cues = (K, s) => [[s.T.tWake, 'rise', 0.5], [s.T.tDup, 'deny', 0.7], [s.T.tFence, 'shield', 0.7], [s.T.tRej, 'deny', 0.6]];
