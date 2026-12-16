// 第 3 关 · 系统设计面试框架「四步走完四十五分钟」（英文版）
// 主舞台是一座「表盘岛」：四段弧形跑道 = 四步（示意分配 8/12/20/5 分钟），指针 = 面试时钟，旗子 = 检查点。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, lamp, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 3, title: 'Interview Framework', en: 'System Design Interview', quest: 'Four Steps, Forty-Five Minutes',
  objectives: ['Clarify needs, lock the scope', 'Draw the blueprint, get buy-in', 'Dig deep, close in five minutes'],
  stars: [{ word: 'Scope', sub: 'ask first, then design' }, { word: 'Buy-in', sub: 'agree on the map first' }, { word: 'Trade-offs', sub: 'cost and upgrade trigger' }],
  events: [
    { type: 'boss', text: 'Boss: Jumping to a Solution', at: ['rush', 'jumping to a solution', -0.4] },
    { type: 'achieve', text: 'Skill: Clarifying Questions', at: ['ask', "Then you don't need a recommender", 0.2] },
    { type: 'defeat', text: 'Jumping to a Solution', at: ['ask', 'That decides whether you need object storage', 0.8] },
    { type: 'achieve', text: 'Item: Assumption Board', at: ['assume', 'No numbers', -0.6] },
    { type: 'objective', idx: 0, at: ['assume', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Item: Napkin Estimate', at: ['blueprint', 'back-of-the-envelope', 0.3] },
    { type: 'objective', idx: 1, at: ['flows', 'vEnd', 0.2] },
    { type: 'boss', text: 'Boss: Celebrity Fan-out', at: ['fanout', 'Boss incoming', 0] },
    { type: 'defeat', text: 'Celebrity Fan-out', at: ['hybrid', 'The backlog clears', 0.2] },
    { type: 'achieve', text: 'Skill: Four Questions', at: ['hybrid', 'when to upgrade', 0.4] },
    { type: 'warn', text: 'Minute 40: No New Parts', at: ['wrap', 'add no new components', 0] },
    { type: 'objective', idx: 2, at: ['wrap', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Skill: 90-Second Pitch', at: ['ninety', 'what evidence triggers an upgrade', 0.6] },
  ],
};

const Y = 1.2; // 岛面高度
const STEP = [ // 四步：[名称, 原文建议时长, 示意分配起止分钟, 颜色]
  ['Understand', '3–10 min', 0, 8, PAL.cyan],
  ['High-level', '10–15 min', 8, 20, PAL.indigo],
  ['Deep dive', '10–25 min', 20, 40, PAL.amber],
  ['Wrap-up', '3–5 min', 40, 45, PAL.lime],
];
const CHECK = [[10, '10 min · needs + core API'], [20, '20 min · diagram + capacity'], [40, '40 min · stop adding parts']];
const mA = (m) => (m / 45) * Math.PI * 2; // 分钟 → 表盘角（自 12 点顺时针）
const clk = (m, R) => [Math.sin(mA(m)) * R, -Math.cos(mA(m)) * R];
const TR = 12, TR0 = 10.6, TR1 = 13.4, TH = 0.4; // 跑道半径 / 内外沿 / 厚度

// ───────── 表盘岛 ─────────
function arcGeo(r0, r1, m0, m1, h) {
  const a0 = Math.PI / 2 - mA(m1), a1 = Math.PI / 2 - mA(m0);
  const s = new THREE.Shape(); s.absarc(0, 0, r1, a0, a1, false); s.absarc(0, 0, r0, a1, a0, true);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2, curveSegments: 40 });
  g.rotateX(-Math.PI / 2); return g;
}
function flag(color = PAL.amber) {
  const g = new THREE.Group();
  const pole = mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.4, 8), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); pole.position.y = 1.7; g.add(pole);
  const fm = glowMat(color, 1.6, { side: THREE.DoubleSide });
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.8, 6, 1), fm); cloth.position.set(0.68, 2.95, 0); g.add(cloth);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), glowMat(color, 2.6)); ball.position.y = 3.45; g.add(ball);
  const base = mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.2, 16), mat(0x2b2a5a)); base.position.y = 0.1; g.add(base);
  return { g, cloth, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); }, wave(t) { cloth.rotation.y = Math.sin(t * 3) * 0.25; } };
}
function dial(root, { seed = 3, labels = true } = {}) {
  place(root, island({ r: 16.5, seed, deco: false, top: 0x2a4f5e }), 0, 0, 0);
  const arcs = STEP.map(([n, rng, m0, m1, col], i) => {
    const g = new THREE.Group(); place(root, g, 0, Y, 0);
    const bm = new THREE.MeshPhysicalMaterial({ color: 0x2a2c5c, roughness: 0.4, clearcoat: 0.8, emissive: col, emissiveIntensity: 0.15 });
    g.add(mesh(arcGeo(TR0, TR1, m0 + 0.18, m1 - 0.18, TH), bm));
    const em = glowMat(col, 1.6); const edge = new THREE.Mesh(arcGeo(TR1 - 0.16, TR1, m0 + 0.18, m1 - 0.18, 0.08), em); edge.position.y = TH + 0.02; g.add(edge);
    const e2 = new THREE.Mesh(arcGeo(TR0, TR0 + 0.12, m0 + 0.18, m1 - 0.18, 0.08), em); e2.position.y = TH + 0.02; g.add(e2);
    const [lx, lz] = clk((m0 + m1) / 2, TR);
    const lb = labels ? place(root, label(`${n} · ${rng}`, { size: 0.62, color: '#ffffff', border: col }), lx, Y + 1.5, lz) : null;
    return { g, bm, em, col, lb, glow(k) { bm.emissiveIntensity = 0.06 + 0.5 * k; setGlow(em, col, 0.5 + 1.8 * k); }, show(s) { g.visible = s > 0.01; g.scale.set(1, Math.max(0.01, s), 1); } };
  });
  // 刻度：每 5 分钟一根
  for (let m = 0; m < 45; m += 5) { const [x, z] = clk(m, 14.7); const t = new THREE.Mesh(new RoundedBoxGeometry(0.35, m % 15 ? 0.5 : 0.9, 0.35, 2, 0.08), glowMat(PAL.white, m % 15 ? 0.8 : 1.6)); t.position.set(x, Y + 0.3, z); root.add(t); }
  for (let i = 0; i < 6; i++) { const [x, z] = clk(2.5 + i * 7.5, 15.6); const l = lamp(); l.position.set(x, Y, z); root.add(l); }
  // 中心台 + 指针
  const ped = mesh(new THREE.CylinderGeometry(2.4, 2.8, 0.7, 40), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); ped.position.set(0, Y + 0.35, 0); root.add(ped);
  const cr = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.07, 8, 64), glowMat(PAL.cyan, 2)); cr.rotation.x = Math.PI / 2; cr.position.y = Y + 0.72; root.add(cr);
  const hand = new THREE.Group(); hand.position.set(0, Y + 0.85, 0); root.add(hand);
  const hb = mesh(new RoundedBoxGeometry(0.55, 0.3, 11.2, 3, 0.12), mat(0xb9b2e6, { rough: 0.6, clearcoat: 0.3, emissive: PAL.amber, ei: 0.08 })); hb.position.z = -5.2; hand.add(hb);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.1, 4), glowMat(PAL.amber, 2.6)); tip.rotation.x = -Math.PI / 2; tip.position.z = -11.2; hand.add(tip);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), glowMat(PAL.amber, 2.4)); hand.add(hub);
  const flags = CHECK.map(([m, txt]) => { const f = place(root, flag(PAL.amber), ...(() => { const [x, z] = clk(m, 14.2); return [x, Y, z]; })()); const [x, z] = clk(m, 14.2); const l = place(root, label(txt, { size: 0.56, color: '#ffe7b0', bg: 'rgba(40,30,8,0.86)', border: PAL.amber }), x, Y + 4.6, z); return { f, l, m }; });
  return {
    arcs, hand, flags,
    handAt(m) { hand.rotation.y = -mA(m); },
  };
}
/** 面试官：戴方帽的靛蓝小精灵 */
function examiner(scale = 1.5) {
  const b = bit({ color: PAL.indigo, scale });
  const cap = new THREE.Group(); cap.position.y = 0.95; b.g.add(cap);
  cap.add(mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.2, 16), mat(0x1b1d3a, { rough: 0.5 })));
  const brd = mesh(new THREE.BoxGeometry(0.95, 0.07, 0.95), mat(0x1b1d3a, { rough: 0.5 })); brd.position.y = 0.12; brd.rotation.y = Math.PI / 4; cap.add(brd);
  const tas = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), glowMat(PAL.amber, 2.4)); tas.position.set(0.42, 0.05, 0.1); cap.add(tas);
  return b;
}
/** 名人：头顶皇冠的大号琥珀精灵 */
function celeb() {
  const b = bit({ color: PAL.amber, scale: 1.8 });
  const cr = new THREE.Group(); cr.position.y = 1.02; b.g.add(cr);
  const cm = glowMat(PAL.amber, 2.6);
  cr.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.12, 20, 1, true), cm));
  for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 4), cm); const a = k / 5 * 6.28; sp.position.set(Math.cos(a) * 0.3, 0.18, Math.sin(a) * 0.3); cr.add(sp); }
  return b;
}
function packet(color, s = 0.5) {
  const g = new THREE.Group(); const m = glowMat(color, 2.4); const c = new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.2), m); g.add(c); g.add(halo(color, s * 4, 0.7));
  return { g, m, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); } };
}
function phone() {
  const ph = new THREE.Group();
  ph.add(mesh(new RoundedBoxGeometry(1.8, 3.2, 0.34, 4, 0.25), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.75), glowMat(0x2a3a8a, 1.0)); scr.position.z = 0.18; ph.add(scr);
  for (let k = 0; k < 3; k++) { const r = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.5), glowMat(PAL.cyan, 0.9 + k * 0.2)); r.position.set(0, 0.8 - k * 0.7, 0.19); ph.add(r); }
  ph.children.forEach((m) => (m.position.y += 1.7));
  return ph;
}
/** 实心块（带发光棱），per-instance 材质便于染色 */
function block(w, h, d, col) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color: 0x2a2c5c, roughness: 0.35, clearcoat: 0.9, emissive: col, emissiveIntensity: 0.35 });
  g.add(mesh(new RoundedBoxGeometry(w, h, d, 3, 0.16), m));
  const em = glowMat(col, 1.8); const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.1, d + 0.04), em); band.position.y = h / 2 - 0.25; g.add(band);
  return { g, m, em, tint(c, k = 0.35) { m.emissive.set(c); m.emissiveIntensity = k; setGlow(em, c, 1.8); } };
}
/** 漂浮踏板（九十秒冲刺） */
function slab(w, d, color) {
  const g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(w, 0.6, d, 3, 0.18), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 }))).position.y = 0.3;
  const rk = mesh(new THREE.ConeGeometry(Math.min(w, d) * 0.45, 2.6, 7), mat(0x332a55, { rough: 0.9, flat: true, clearcoat: 0 }), false); rk.rotation.x = Math.PI; rk.position.y = -1.3; rk.scale.x = w / Math.min(w, d); g.add(rk);
  const em = glowMat(color, 1.6);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.1], [0, -d / 2, w, 0.1], [w / 2, 0, 0.1, d], [-w / 2, 0, 0.1, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.1, ld), em); e.position.set(sx, 0.62, sz); g.add(e); }
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, d - 0.3), glowMat(color, 0.4, { opacity: 0.25, additive: true })); top.rotation.x = -Math.PI / 2; top.position.y = 0.61; g.add(top);
  return { g, glow(k) { setGlow(em, color, 0.4 + 1.8 * k); top.material.opacity = 0.06 + 0.3 * k; } };
}
const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));

// ───────── 共用布局：蓝图岛（客户端 / API / Feed 缓存 / 数据库） ─────────
const N = { cli: [-10.5, 1.5], api: [-4.5, 1.5], db: [5, -4], cache: [5, 6] };
function blueprintIsland(K) {
  place(K.root, island({ r: 16, seed: 14, tiles: true, top: 0x2a4a64 }), 0, 0, 0);
  const ph = phone(); place(K.root, ph, N.cli[0], Y, N.cli[1]); ph.rotation.y = 0.35;
  const api = place(K.root, gate({ w: 3.4, h: 3.6, color: PAL.cyan }), N.api[0], Y, N.api[1]); api.g.rotation.y = Math.PI / 2;
  const db = place(K.root, silo({ r: 1.7, h: 3.6, color: PAL.indigo }), N.db[0], Y, N.db[1]);
  const cache = place(K.root, silo({ r: 1.3, h: 2.4, color: PAL.amber, layers: 2 }), N.cache[0], Y, N.cache[1]);
  const L = {
    cli: place(K.root, label('Client', { size: 0.62, border: PAL.cyan }), N.cli[0], Y + 4.6, N.cli[1]),
    api: place(K.root, label('API', { size: 0.62, border: PAL.cyan }), N.api[0], Y + 5.6, N.api[1]),
    db: place(K.root, label('Database · posts', { size: 0.62, border: PAL.indigo }), N.db[0], Y + 5.0, N.db[1]),
    cache: place(K.root, label('Feed cache', { size: 0.62, border: PAL.amber }), N.cache[0], Y + 3.7, N.cache[1]),
  };
  const ghosts = Object.values(N).map(([x, z]) => place(K.root, ring(2.1, { color: PAL.cyan, w: 0.1, k: 1.3 }), x, Y + 0.02, z));
  const h = Y + 0.45;
  const path = {
    w1: [[-9.2, h, 1.6], [-7, h, 1.5], [-5.8, h, 1.5]],
    w2: [[-3.2, h, 1.5], [-0.5, h, 0.2], [2.4, h, -2.8], [3.4, h, -3.6]],
    r1: [[-3.2, h, 1.5], [-0.5, h, 3.2], [2.6, h, 5.6], [3.7, h, 6]],
    f: [[5.9, h, -2.4], [6.6, h, 0.6], [6.1, h, 4.6]],
  };
  const arrows = {
    w1: beam(path.w1, { color: PAL.cyan, r: 0.1, k: 1.8 }), w2: beam(path.w2, { color: PAL.lime, r: 0.1, k: 1.8 }),
    r1: beam(path.r1, { color: PAL.cyan, r: 0.1, k: 1.8 }), f: beam(path.f, { color: PAL.amber, r: 0.1, k: 1.8 }),
  };
  for (const a of Object.values(arrows)) K.root.add(a.g);
  const AL = {
    w2: place(K.root, label('Write', { size: 0.55, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)' }), -0.4, Y + 1.4, -0.6),
    r1: place(K.root, label('Read', { size: 0.55, color: '#d9f8ff', bg: 'rgba(10,40,60,0.85)' }), -0.4, Y + 1.4, 4.0),
    f: place(K.root, label('Fan-out · fill', { size: 0.55, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)' }), 8.6, Y + 1.0, 1.0),
  };
  const ex = place(K.root, examiner(1.5), -3, Y, -7.5);
  return { ph, api, db, cache, L, ghosts, arrows, AL, ex, path };
}

// ───────── 共用布局：扇出岛（名人 → 收件箱更新队列 → Worker，积压堆在队列旁） ─────────
const PILE = { x0: -4.4, z0: -4.3, nx: 5, nz: 3, step: 1.45, hy: 0.95 };
function fanIsland(K) {
  place(K.root, island({ r: 16, seed: 17, tiles: true, top: 0x34405e }), 0, 0, 0);
  const ped = mesh(new THREE.CylinderGeometry(1.6, 1.9, 1.0, 32), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); ped.position.set(-11, Y + 0.5, -1); K.root.add(ped);
  const cr = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.07, 8, 48), glowMat(PAL.amber, 2.2)); cr.rotation.x = Math.PI / 2; cr.position.set(-11, Y + 1.02, -1); K.root.add(cr);
  const cel = place(K.root, celeb(), -11, Y + 1.0, -1);
  const lcel = place(K.root, label('Celebrity · huge audience', { size: 0.62, color: '#ffe7b0', border: PAL.amber }), -11, Y + 5.2, -1);
  // 队列传送带
  const belt = mesh(new RoundedBoxGeometry(14, 0.45, 2.2, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); belt.position.set(-1, Y + 0.6, -1); K.root.add(belt);
  for (const sz of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(14, 0.08, 0.08), glowMat(PAL.cyan, 1.4)); r.position.set(-1, Y + 0.86, -1 + sz * 1.08); K.root.add(r); }
  for (let k = 0; k < 4; k++) { const lg = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.4, 8), mat(0x2b2846)); lg.position.set(-7 + k * 4, Y + 0.2, -1); K.root.add(lg); }
  const lq = place(K.root, label('Inbox update queue', { size: 0.58, color: '#d9f8ff' }), -1, Y - 0.2, 1.1);
  const workers = [[9.6, -3.4], [9.6, 1.4], [9.6, 6.2]].map(([x, z], i) => place(K.root, tower({ w: 2.8, d: 2.8, h: 4.6, color: 0x33437e, seed: 70 + i }), x, Y, z));
  const lw = place(K.root, label('Workers · 20k per second (example)', { size: 0.58, color: '#d9f8ff', border: PAL.cyan }), 9.6, Y + 7.6, -1);
  // 积压箱
  const crateM = new THREE.MeshPhysicalMaterial({ color: 0x5a2a3a, emissive: PAL.red, emissiveIntensity: 0.3, roughness: 0.35, clearcoat: 1 });
  const crateG = new RoundedBoxGeometry(1.25, 0.85, 1.25, 2, 0.12);
  const crates = Array.from({ length: 90 }, (_, i) => { const c = mesh(crateG, crateM); const l = i % (PILE.nx * PILE.nz), lay = Math.floor(i / (PILE.nx * PILE.nz)); c.position.set(PILE.x0 + (l % PILE.nx) * PILE.step, Y + 0.45 + lay * PILE.hy, PILE.z0 - Math.floor(l / PILE.nx) * PILE.step); c.rotation.y = (rnd(i) - 0.5) * 0.2; K.root.add(c); return c; });
  const pileTop = (n) => [PILE.x0 + 2 * PILE.step, Y + 0.45 + Math.ceil(n / 15) * PILE.hy + 0.4, PILE.z0 - PILE.step];
  const lpile = place(K.root, label('Backlog 0', { size: 0.72, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red, font: SANS }), 0, 0, 0);
  const pk = Array.from({ length: 16 }, () => place(K.root, packet(PAL.amber, 0.42)));
  return { cel, lcel, lq, workers, lw, crates, crateM, pileTop, lpile, pk };
}
/** 积压显示：n 箱（1 箱 = 1 万条） */
function showPile(s, n, lt, hot = 1) {
  s.crates.forEach((c, i) => { c.visible = i < n; });
  s.crateM.emissiveIntensity = 0.2 + 0.3 * hot * (0.5 + 0.5 * Math.sin(lt * 6));
  const [x, y, z] = s.pileTop(n); s.lpile.g.position.set(x, y + 0.9, z);
}
const wan = (n) => (n >= 10000 ? `${Math.round(n / 10000) * 10}k` : 'under 10k');
/** 传送带上的数据包流：从 x0 出发，每 dt 一个；divert(n) 的包跳进积压堆，其余进 Worker */
function flowPackets(s, lt, { t0, t1 = 1e9, dt = 0.22, x0 = -8, divert = () => false, toPile = null, color = PAL.amber, z = -1 }) {
  const M = s.pk.length, spd = 5.2, life = M * dt;
  s.pk.forEach((p, j) => {
    const q = (lt - t0) / dt - j; const n = j + M * Math.floor(q / M); const ts = t0 + n * dt, age = lt - ts;
    if (n < 0 || ts > t1 || age < 0 || age > life) { p.show(0); return; }
    setGlow(p.m, color, 2.4);
    const x = x0 + age * spd;
    if (divert(n) && toPile) {
      const xd = -2.6; const ad = (xd - x0) / spd;
      if (age < ad) { p.g.position.set(x, Y + 1.2, z); p.show(1); return; }
      const k = P(age, ad, ad + 0.7); const [px, py, pz] = toPile;
      p.g.position.set(lerp(xd, px, k), lerp(Y + 1.2, py, k) + hop(k) * 2.2, lerp(z, pz, k)); p.show(1 - P(k, 0.85, 1)); return;
    }
    if (x > 8.4) { p.show(0); return; }
    p.g.position.set(x, Y + 1.2, z); p.show(1);
  });
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    portrait: { view: { w: 1700, cx: 60, cy: 600 } },
    mood: 'title',
    build(K) {
      const D = dial(K.root, { labels: false });
      const pl = place(K.root, bit({ color: PAL.cyan, scale: 1.4 }));
      const ex = place(K.root, examiner(1.6), 0, Y + 0.7, 0);
      return { D, pl, ex };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(34, 26, p), lerp(46, 38, p), lerp(62, 54, p)], [lerp(-27, -25, p), 0, lerp(7, 6, p)], 32);
      K.fx.dof(0.5, 0.28, 2.2);
      s.D.arcs.forEach((a, i) => { a.show(1); a.glow(0.35 + 0.35 * Math.max(0, Math.sin(lt * 1.6 - i * 0.9))); });
      s.D.flags.forEach((f) => { f.f.show(0); f.l.show(0); });
      s.D.handAt((lt * 1.1) % 45);
      const [x, z] = clk(0.6, TR);
      s.pl.at(x, Y + TH + hop((lt * 1.4) % 1) * 0.35, z).face(Math.PI / 2).show(1);
      s.ex.at(0, Y + 0.7, 0).face(Math.PI * 0.75).show(1);
    },
  },

  // ───────── 地图：四步 + 三个检查点 ─────────
  map: {
    mood: 'calm', stage: 'Map · Forty-Five Minutes',
    build(K) {
      const D = dial(K.root);
      const pl = place(K.root, bit({ color: PAL.cyan, scale: 1.3 }));
      const tA = ['Understand the problem', 'High-level design', 'Deep dive', 'Wrap-up'].map((w) => K.say(w, -0.3));
      const tF = ['minute ten', 'minute twenty', 'minute forty'].map((w) => K.say(w, -0.2));
      const tm = place(K.root, label('0 min', { size: 0.7, color: '#ffe7b0', bg: 'rgba(40,30,8,0.86)', border: PAL.amber, font: MONO }), 0, Y + 3.2, 0);
      return { D, pl, tA, tF, tm };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      const az = lerp(-14, 10, p) * Math.PI / 180, sh = 5.5, fw = 1.5;
      K.cam.orbit([Math.cos(az) * sh + Math.sin(az) * fw, 0, -Math.sin(az) * sh + Math.cos(az) * fw], lerp(-14, 10, p), 54, 58, 34);
      K.fx.dof(0.5, 0.3, 1.8);
      const m = keys(lt, [[s.tA[0], 0], [s.tA[1], 8], [s.tA[2], 20], [s.tA[3], 40], [s.tA[3] + 2.2, 45]]);
      s.D.handAt(m);
      s.tm.set(`${Math.round(m)} min`); s.tm.show(eOut(P(lt, s.tA[0] - 0.4, s.tA[0])));
      s.D.arcs.forEach((a, i) => {
        const k = eBack(P(lt, s.tA[i], s.tA[i] + 0.6)); a.show(Math.max(0.05, k));
        const cur = m >= STEP[i][2] && m < STEP[i][3] + (i === 3 ? 1 : 0);
        a.glow(k < 0.1 ? 0 : cur ? 1 : 0.45);
        a.lb.show(eOut(P(lt, s.tA[i] + 0.2, s.tA[i] + 0.7)));
      });
      s.D.flags.forEach((f, i) => { const k = eBack(P(lt, s.tF[i], s.tF[i] + 0.5)); f.f.show(k); f.f.wave(lt + i); f.l.show(eOut(P(lt, s.tF[i] + 0.15, s.tF[i] + 0.6))); });
      const [x, z] = clk(Math.max(0.4, m - 0.6), TR);
      s.pl.at(x, Y + TH + hop((lt * 2.4) % 1) * 0.3, z).face(Math.PI / 2 - mA(m)).show(1);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tA[3] + 0.8, s.tA[3] + 1.4)) * fadeOut(lt, d);
      H.card(1380, 560, 470, { tag: 'SAMPLE · ILLUSTRATIVE', title: 'One 45-minute split', lines: [['8 + 12 + 20 + 5 minutes', H.COL.ink], ['The book gives ranges; adapt', H.COL.mute]], color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 首领一：过早给方案 ─────────
  rush: {
    mood: 'boss', stage: 'Boss · Jumping to a Solution',
    build(K) {
      place(K.root, island({ r: 13, seed: 9, tiles: true }), 0, 0, 0);
      const pad = place(K.root, ring(2.6, { color: PAL.cyan, w: 0.12, k: 1.6 }), 0, Y + 0.02, 0);
      const names = [['Kafka', PAL.indigo], ['Redis', PAL.pink], ['Microservices ×10', PAL.cyan], ['Recommender', PAL.amber], ['Sharding', PAL.indigo]];
      const tB = [K.say('Kafka', -0.4), K.say('Redis', -0.3), K.say('ten microservices', -0.2), K.say('ten microservices', 1.0), K.say('Halfway up', -0.2)];
      const B = names.map(([n, c], i) => {
        const b = place(K.root, block(3.6 - i * 0.25, 1.2, 2.6 - i * 0.15, c));
        const l = place(K.root, label(n, { size: 0.6, color: '#ffffff', border: c, font: n === 'Kafka' || n === 'Redis' ? MONO : SANS }));
        return { b, l, col: c, w: 3.6 - i * 0.25 };
      });
      // 微服务块顶上一排小方块
      const ms = new THREE.Group(); B[2].b.g.add(ms);
      for (let k = 0; k < 10; k++) { const c = mesh(new RoundedBoxGeometry(0.42, 0.3, 0.42, 2, 0.08), mat(0x2f4f7a, { emissive: PAL.cyan, ei: 0.5 })); c.position.set(-1.25 + (k % 5) * 0.62, 0.75, k < 5 ? -0.45 : 0.45); ms.add(c); }
      const pl = place(K.root, bit({ color: PAL.cyan, scale: 1.3 }));
      const ex = place(K.root, examiner(1.6));
      const lq = place(K.root, label('Prompt: design a news feed', { size: 0.62, color: '#ffffff', border: PAL.indigo }), 7.2, Y + 3.6, 1);
      const lreal = place(K.root, label("Only needs: friends' posts by time", { size: 0.66, color: '#ffe7b0', bg: 'rgba(40,30,8,0.9)', border: PAL.amber }), 7.2, Y + 5.0, 1);
      const lwhy = place(K.root, label('？！', { size: 0.8, color: '#ffffff', bg: null }), 0, 0, 0);
      const lx = place(K.root, label('✕ Scope not locked', { size: 0.8, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 0, Y + 3.2, 0);
      const fx = B.map((_, i) => place(K.root, burst({ color: PAL.red, n: 18, size: 0.14, spread: 2.2, up: 2, seed: 20 + i })));
      const tFind = K.say('the task only needs', -0.2), tFall = K.say('The taller the tower', 0.2);
      // 每块倒下的去向（确定性）
      const fall = B.map((_, i) => ({ dx: (i % 2 ? 1 : -1) * (2.6 + i * 1.1) + 1.5, dz: 1.5 + rnd(i * 5) * 3, vy: 2 + rnd(i) * 2, rot: (rnd(i + 3) - 0.5) * 5, dly: (4 - i) * 0.08 }));
      return { pad, B, pl, ex, lq, lreal, lwhy, lx, fx, tB, tFind, tFall, fall };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.25 + 0.3 * P(lt, s.tFind, s.tFall));
      const built = s.tB.reduce((c, t) => c + (lt > t ? 1 : 0), 0);
      const hTop = Y + 0.6 + Math.max(1, built) * 1.25;
      const out = P(lt, s.tFall + 0.6, s.tFall + 2.0);
      K.cam.set([lerp(10, 13, eIO(P(lt, 0, s.tFall))), lerp(7.5, 12, P(lt, 0, s.tFall)) + out * 2, lerp(18, 22, out)], [1.2, lerp(Y + 1.8, hTop - 2.6, eIO(P(lt, 0, s.tFall))) * (1 - out) + (Y + 1.6) * out, 0.5], 36);
      K.fx.dof(0.5, 0.24, 2.2);
      K.cam.shake(0.35 * pulse(lt, s.tFall + 0.5, s.tFall + 1.6, 0.15));
      K.fx.flash(1, 0.15, 0.25, 0.25 * pulse(lt, s.tFall + 0.6, s.tFall + 1.0, 0.1));
      const sway = Math.sin(lt * 3.2) * 0.04 * P(lt, s.tB[2], s.tFall);
      s.B.forEach((o, i) => {
        const t0 = s.tB[i], k = P(lt, t0, t0 + 0.55);
        const ox = Math.sin(i * 1.9) * 0.35 + sway * i * 6, rest = Y + 0.6 + i * 1.25;
        if (lt < t0) { o.b.g.visible = false; o.l.show(0); s.fx[i].play(0); return; }
        o.b.g.visible = true;
        const fk = lt - s.tFall - s.fall[i].dly;
        if (fk < 0) {
          o.b.g.position.set(ox, lerp(rest + 7, rest, eIn(k)) + (k >= 1 ? 0 : 0), 0); o.b.g.rotation.set(0, Math.sin(i * 2.3) * 0.18, sway * i * 1.5);
          o.b.tint(o.col, 0.35 + 0.6 * pulse(lt, t0 + 0.5, t0 + 0.9, 0.1));
          o.l.g.position.set(ox, rest + 0.05, 1.45 - i * 0.07); o.l.show(eOut(P(lt, t0 + 0.4, t0 + 0.8)));
          s.fx[i].play(0);
        } else {
          const f = s.fall[i], tt = Math.min(fk, 1.1), land = fk > 1.1;
          const x = ox + f.dx * eOut(P(fk, 0, 1.1)), z = f.dz * eOut(P(fk, 0, 1.1));
          const y = land ? Y + 0.6 : Math.max(Y + 0.6, rest + f.vy * tt - 4.2 * tt * tt * (rest / 3 + 1));
          o.b.g.position.set(x, y, z); o.b.g.rotation.set(f.rot * P(fk, 0, 1.1) * 0.3, Math.sin(i * 2.3) * 0.18 + f.rot * P(fk, 0, 1.1), f.rot * eOut(P(fk, 0, 1.1)) * 0.25);
          o.b.tint(PAL.red, 0.2 + 0.4 * (1 - P(fk, 1.1, 2.5)));
          o.l.g.position.set(x, y + 0.9, z); o.l.show(1 - P(fk, 0.2, 0.8));
          s.fx[i].at(x, Y + 0.8, z).play(P(fk, 0.9, 1.9));
        }
      });
      s.pad.color(lt > s.tFall ? PAL.red : PAL.cyan, 1.6);
      // 玩家：在塔边忙着搭；发现真相后回头
      const look = lt > s.tFind + 0.3;
      s.pl.at(-4.2, Y + hop((lt * (look ? 0 : 2.4)) % 1) * 0.35 + (look ? hop(P(lt, s.tFind + 0.3, s.tFind + 0.8)) * 0.8 : 0), 3.6).look(look ? 7.2 : 0, look ? 1 : 0).tint(lt > s.tFall + 0.6 ? PAL.red : PAL.cyan).squash(lt > s.tFall + 0.6 && lt < s.tFall + 0.8 ? 0.7 : 1).show(1);
      s.lwhy.g.position.set(-4.2, Y + 2.6, 3.6); s.lwhy.show(pulse(lt, s.tFind + 0.4, s.tFall + 0.4, 0.2));
      s.ex.at(7.2, Y, 1).look(0, 2).squash(1 + 0.08 * pulse(lt, s.tFind, s.tFind + 0.6, 0.15)).show(1);
      s.lq.show(eOut(P(lt, 0.4, 1.0)) * (1 - P(lt, s.tFind - 0.3, s.tFind)));
      s.lreal.show(eOut(P(lt, s.tFind, s.tFind + 0.5)));
      s.lx.g.position.set(0.5, Y + 3.0, 1.5); s.lx.show(eOut(P(lt, s.tFall + 1.3, s.tFall + 1.8)));
    },
  },

  // ───────── 第一步：提问（击败首领一） ─────────
  ask: {
    portrait: { view: { w: 1500, cx: 540, cy: 700 } },
    mood: 'action', stage: 'Step 1 · Ask',
    build(K) {
      place(K.root, island({ r: 15, seed: 5, tiles: true }), 0, 0, 0);
      const pl = place(K.root, bit({ color: PAL.cyan, scale: 1.3 })), ex = place(K.root, examiner(1.6));
      const PL = [[-8, -1.5], [0, -3.5], [8, -1.5]];
      const pn = ['Ordering', 'Fan-out', 'Media'].map((n, i) => { place(K.root, ring(3.1, { color: [PAL.pink, PAL.amber, PAL.cyan][i], w: 0.12, k: 1.4 }), PL[i][0], Y + 0.02, PL[i][1]); return place(K.root, label(n, { size: 0.62, color: '#ffffff', bg: 'rgba(14,16,44,0.82)', border: [PAL.pink, PAL.amber, PAL.cyan][i] }), PL[i][0], Y + 0.2, PL[i][1] + 3.6); });
      // ① 排序：推荐系统塔被撤掉，时间线台阶升起
      const rec = place(K.root, tower({ w: 2.4, d: 2.4, h: 4.6, color: 0x5a3a7a, light: PAL.pink, seed: 33 }), PL[0][0], Y, PL[0][1]);
      const lrec = place(K.root, label('Recommender', { size: 0.58, color: '#ffd6f1', border: PAL.pink }), 0, 0, 0);
      const tl = [0, 1, 2].map((k) => place(K.root, block(2.6 - k * 0.3, 0.42, 1.6, PAL.lime)));
      const ltl = place(K.root, label('Newest first', { size: 0.56, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), PL[0][0], Y + 3.0, PL[0][1]);
      // ② 扇出：一条帖子 → N 位好友
      const post = place(K.root, packet(PAL.amber, 0.8), PL[1][0], Y + 1.2, PL[1][1]);
      const fr = Array.from({ length: 12 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.6 })));
      const rays = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 6), glowMat(PAL.amber, 1.8)); K.root.add(m); return m; });
      const lfan = place(K.root, label('Fan-out × 3', { size: 0.62, color: '#ffe7b0', bg: 'rgba(40,30,8,0.86)', border: PAL.amber, font: SANS }), PL[1][0], Y + 3.4, PL[1][1]);
      // ③ 媒体：对象存储 + CDN
      const obj = place(K.root, silo({ r: 1.2, h: 2.8, color: PAL.cyan }), PL[2][0] - 1.3, Y, PL[2][1] - 0.4);
      const cdn = place(K.root, gate({ w: 2.2, h: 2.4, color: PAL.cyan, bars: 3 }), PL[2][0] + 1.5, Y, PL[2][1] + 0.4);
      const lobj = place(K.root, label('Object storage', { size: 0.56, border: PAL.cyan }), PL[2][0] - 1.3, Y + 4.0, PL[2][1] - 0.4);
      const lcdn = place(K.root, label('CDN', { size: 0.56, border: PAL.cyan, font: MONO }), PL[2][0] + 1.5, Y + 4.3, PL[2][1] + 0.4);
      const fxR = place(K.root, burst({ color: PAL.lime, n: 24, spread: 2.5, up: 2.5 }), PL[2][0], Y, PL[2][1]);
      // 问题球 + 回答
      const orbs = [0, 1, 2].map(() => place(K.root, packet(PAL.cyan, 0.55)));
      const lqs = [0, 1, 2].map(() => place(K.root, label('？', { size: 0.6, color: '#ffffff', bg: null })));
      const ans = ['✓ Newest first only', 'Friends → fan-out size', '✓ Images and video'].map((t) => place(K.root, label(t, { size: 0.58, color: '#e0e1ff', bg: 'rgba(20,20,60,0.9)', border: PAL.indigo }), 3.4, Y + 3.6, 8));
      const tq = [K.say('Only newest first', -0.4), K.say('How many friends', -0.4), K.say('Any images or video', -0.4)];
      const te = [K.say("Then you don't need a recommender", -0.2), K.say('That decides how many inboxes', 0), K.say('That decides whether you need object storage', 0)];
      return { pl, ex, PL, pn, rec, lrec, tl, ltl, post, fr, rays, lfan, obj, cdn, lobj, lcdn, fxR, orbs, lqs, ans, tq, te };
    },
    update(s, lt, d, K) {
      const fx = keys(lt, [[0, 0], [s.tq[0] + 0.6, -5], [s.tq[1] + 0.6, 0], [s.tq[2] + 0.6, 5], [d - 1.2, 0]]);
      const zoom = keys(lt, [[0, 0], [s.tq[0] + 0.6, 1], [d - 1.6, 1], [d - 0.4, 0]]);
      K.cam.set([fx * 0.6, lerp(19, 16, zoom), lerp(27, 23, zoom)], [fx, 1.2, 0.6], 36);
      K.fx.dof(0.5, 0.26, 2.0);
      const ask = s.tq.map((t, i) => pulse(lt, t, t + 0.9, 0.15)).reduce((a, b) => Math.max(a, b), 0);
      s.pl.at(-3.4, Y + hop(ask > 0 ? (lt * 3) % 1 : 0) * 0.4, 8).look(0, 0).show(1);
      const nod = s.te.map((t) => pulse(lt, t - 0.6, t - 0.2, 0.1)).reduce((a, b) => Math.max(a, b), 0);
      s.ex.at(3.4, Y, 8).look(0, 0).squash(1 - 0.12 * nod).show(1);
      // 问题球：玩家 → 面试官
      s.orbs.forEach((o, i) => { const k = P(lt, s.tq[i], s.tq[i] + 0.8); const v = k > 0 && k < 1; o.show(v ? 1 : 0); o.g.position.set(lerp(-3.4, 3.4, eIO(k)), Y + 1.6 + hop(k) * 2.4, 8); s.lqs[i].g.position.copy(o.g.position).add(V(0, 0.9, 0)); s.lqs[i].show(v ? 1 : 0); });
      s.ans.forEach((a, i) => a.show(pulse(lt, s.tq[i] + 0.8, (s.tq[i + 1] ?? d) - 0.1, 0.25)));
      // ① 推荐系统下沉
      const k1 = eIO(P(lt, s.te[0], s.te[0] + 1.1));
      s.rec.g.position.y = Y - k1 * 5.2; s.rec.g.visible = k1 < 0.99; s.rec.load(1 - k1);
      s.lrec.g.position.set(s.PL[0][0], Y + 5.8 - k1 * 2.4, s.PL[0][1]); s.lrec.set(k1 > 0.05 ? '✕ No recommender needed' : 'Recommender', k1 > 0.05 ? '#c9c6ea' : '#ffd6f1'); s.lrec.show(1 - P(lt, s.te[0] + 2.2, s.te[0] + 2.6));
      s.tl.forEach((b, k) => { const kk = eBack(P(lt, s.te[0] + 0.9 + k * 0.2, s.te[0] + 1.3 + k * 0.2)); b.g.visible = kk > 0.02; b.g.position.set(s.PL[0][0], Y + 0.25 + k * 0.5, s.PL[0][1]); b.g.scale.set(1, Math.max(0.01, kk), 1); });
      s.ltl.show(eOut(P(lt, s.te[0] + 1.6, s.te[0] + 2.0)));
      // ② 扇出：好友数从 3 增到 12
      const nF = Math.round(lerp(3, 12, eIO(P(lt, s.te[1] + 0.2, s.te[1] + 2.0))));
      const shown = lt > s.tq[1] + 0.8 ? nF : 0;
      s.post.show(lt > s.tq[1] + 0.6 ? 1 : 0); s.post.g.rotation.y = lt;
      s.fr.forEach((b, i) => {
        const a = (i / 12) * 6.28 + 0.3, r = 2.4, x = s.PL[1][0] + Math.cos(a) * r, z = s.PL[1][1] + Math.sin(a) * r;
        const on = i < shown; b.at(x, Y + hop(((lt + i * 0.17) * 1.8) % 1) * 0.15, z).look(s.PL[1][0], s.PL[1][1]).show(on ? 1 : 0);
        const ray = s.rays[i]; ray.visible = on; ray.position.set((s.PL[1][0] + x) / 2, Y + 1.0, (s.PL[1][1] + z) / 2); ray.scale.y = r; ray.lookAt(x, Y + 1.0, z); ray.rotateX(Math.PI / 2);
        setGlow(ray.material, PAL.amber, 1.0 + 1.5 * pulse(((lt * 1.2 + i * 0.05) % 1), 0, 0.5, 0.2));
      });
      s.lfan.set(`Fan-out × ${shown}`); s.lfan.show(eOut(P(lt, s.tq[1] + 0.9, s.tq[1] + 1.3)));
      // ③ 对象存储 + CDN 升起
      const k3 = eBack(P(lt, s.te[2] + 0.3, s.te[2] + 1.0)), k4 = eBack(P(lt, s.te[2] + 0.6, s.te[2] + 1.3));
      s.obj.g.visible = k3 > 0.02; s.obj.g.scale.set(1, Math.max(0.01, k3), 1); s.obj.fill(0.6);
      s.cdn.g.visible = k4 > 0.02; s.cdn.g.scale.set(1, Math.max(0.01, k4), 1); s.cdn.open(0.3).lamp(PAL.lime);
      s.lobj.show(eOut(P(lt, s.te[2] + 0.8, s.te[2] + 1.2))); s.lcdn.show(eOut(P(lt, s.te[2] + 1.0, s.te[2] + 1.4)));
      s.fxR.play(P(lt, s.te[2] + 0.3, s.te[2] + 1.4));
    },
  },

  // ───────── 第一步：写下假设 ─────────
  assume: {
    portrait: { view: { w: 1450, cx: 540, cy: 720 } },
    mood: 'calm', stage: 'Step 1 · Write Assumptions',
    build(K) {
      place(K.root, island({ r: 13, seed: 12, tiles: true }), 0, 0, 0);
      const bd = new THREE.Group(); place(K.root, bd, 0, Y, -1.5);
      const fr = mesh(new RoundedBoxGeometry(12.4, 6.6, 0.4, 3, 0.18), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.8 })); fr.position.y = 5.0; bd.add(fr);
      const face = mesh(new RoundedBoxGeometry(11.6, 5.8, 0.1, 2, 0.05), mat(0x151735, { rough: 0.9, clearcoat: 0.1 })); face.position.set(0, 5.0, 0.2); bd.add(face);
      const em = glowMat(PAL.cyan, 1.4); for (const yy of [1.7, 8.3]) { const e = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.08, 0.1), em); e.position.set(0, yy, 0.22); bd.add(e); }
      for (const sx of [-1, 1]) { const lg = mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.8, 8), mat(0x2b2846)); lg.position.set(sx * 5, 0.9, 0); bd.add(lg); }
      const bz = -1.5 + 0.35, X0 = -5.0;
      const lines = [
        place(K.root, label('Assumptions (open to fixes)', { size: 0.72, color: '#ffc04d', bg: null }), -2.3, Y + 7.5, bz),
        place(K.root, label('', { size: 0.66, color: '#f4f1ff', bg: null }), 0, Y + 6.2, bz),
        place(K.root, label('', { size: 0.66, color: '#f4f1ff', bg: null }), 0, Y + 5.0, bz),
        place(K.root, label('', { size: 0.66, color: '#f4f1ff', bg: null }), 0, Y + 3.8, bz),
        place(K.root, label('', { size: 0.6, color: '#9dff6a', bg: null }), 0, Y + 2.6, bz),
      ];
      const pl = place(K.root, bit({ color: PAL.cyan, scale: 1.3 })), ex = place(K.root, examiner(1.6));
      const pen = place(K.root, packet(PAL.amber, 0.28));
      const ok = place(K.root, label('✓ Scope looks good', { size: 0.66, color: '#e6ffd6', bg: 'rgba(20,60,20,0.9)', border: PAL.lime }), 7.8, Y + 3.6, 0.8);
      const fix = place(K.root, label('✎ Correct me', { size: 0.56, color: '#e0e1ff', bg: 'rgba(20,20,60,0.9)', border: PAL.indigo }), 7.8, Y + 3.6, 0.8);
      const fl = place(K.root, flag(PAL.amber), 9.0, Y, -3.2);
      const lfl = place(K.root, label('10 min · needs + core API', { size: 0.56, color: '#ffe7b0', bg: 'rgba(40,30,8,0.86)', border: PAL.amber }), 9.0, Y + 4.4, -3.2);
      const T = {
        n0: K.say('No numbers', -0.2), fix: K.say('ask the interviewer to correct it', -0.3), n1: K.say('ten million users', 0), n2: K.say('far more reads than writes', -0.2), n3: K.say('sorted by time', -0.2),
        ok: K.say('Is that scope okay', 1.0), api: K.say('By minute ten', -0.2),
      };
      const W = [ // [行号, 文本, 开始写的时刻, 写完时刻]
        [1, 'Users: ?', T.n0, T.n0 + 0.6], [2, 'Reads vs writes: far more reads', T.n2, T.n2 + 0.9], [3, 'Order: newest first', T.n3, T.n3 + 0.9], [4, 'Core API: post · read feed (illustrative)', T.api + 0.4, T.api + 1.6],
      ];
      return { lines, pl, ex, pen, ok, fix, fl, lfl, T, W, X0 };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 2, p), lerp(9.5, 9.0, p), lerp(28, 25.5, p)], [lerp(0.5, 1.5, p), Y + 3.0, -1], 38);
      K.fx.dof(0.5, 0.3, 1.8);
      let penAt = null; const CW = 0.175; const tw = (t) => [...t].reduce((a, c) => a + (/[ilftrj.,:;·'()!| ]/.test(c) ? 0.55 : /[A-Z0-9mw]/.test(c) ? 1.2 : 1), 0); // 英文字宽估算
      s.lines[0].show(eOut(P(lt, 0.6, 1.1)));
      for (const [ln, txt, a, b] of s.W) {
        const k = P(lt, a, b), n = Math.ceil(txt.length * k);
        let t = txt.slice(0, n);
        if (ln === 1 && lt > s.T.n1) { const k2 = P(lt, s.T.n1, s.T.n1 + 0.8); const v = '10 million (start value)'; t = 'Users: ' + v.slice(0, Math.ceil(v.length * k2)); }
        s.lines[ln].set(t, ln === 1 && lt > s.T.n1 ? '#ffc04d' : undefined); s.lines[ln].show(n > 0 ? 1 : 0);
        s.lines[ln].g.position.x = -4.9 + tw(t) * CW / 2; // 左对齐近似：标签居中，按文字长度平移
        if (lt > a && lt < b + 0.1) penAt = [-4.9 + tw(t) * CW + 0.3, s.lines[ln].g.position.y - 0.2];
        if (ln === 1 && lt > s.T.n1 && lt < s.T.n1 + 0.9) penAt = [-4.9 + tw(t) * CW + 0.3, s.lines[1].g.position.y - 0.2];
      }
      s.pen.show(penAt ? 1 : 0); if (penAt) s.pen.g.position.set(penAt[0], penAt[1] + Math.sin(lt * 30) * 0.06, -1.0);
      // 玩家站在白板左下，写字时跟着笔走
      const px = penAt ? clamp(penAt[0], -5, 4) : -5.5;
      s.pl.at(lerp(-5.5, px, 0.5), Y + (penAt ? hop((lt * 3) % 1) * 0.3 : 0), 1.4).look(px, -1.5).show(1);
      const nod = pulse(lt, s.T.ok - 0.4, s.T.ok + 0.2, 0.1);
      s.ex.at(7.8, Y, 0.8).look(0, 3).squash(1 - 0.15 * nod).show(1);
      s.fix.show(pulse(lt, s.T.fix, s.T.ok - 0.5, 0.2));
      s.ok.show(pulse(lt, s.T.ok, d, 0.25) * (lt < s.T.api + 0.2 ? 1 : 1 - P(lt, s.T.api, s.T.api + 0.4)));
      const kf = eBack(P(lt, s.T.api, s.T.api + 0.5)); s.fl.show(kf); s.fl.wave(lt); s.lfl.show(eOut(P(lt, s.T.api + 0.3, s.T.api + 0.7)));
    },
  },

  // ───────── 第二步：高层蓝图 + 估算 ─────────
  blueprint: {
    mood: 'calm', stage: 'Step 2 · High-Level Blueprint',
    build(K) {
      const B = blueprintIsland(K);
      const T = {
        a1: K.say('who writes', -0.3), a2: K.say('who reads', -0.3), a3: K.say('where the data lives', -0.3),
        cli: K.say('client', -0.2), api: K.say('API', -0.2), cache: K.say('cache', -0.2), db: K.say('database', -0.2), est: K.say('back-of-the-envelope', 0), hold: K.say('Can this diagram hold up', -0.2),
      };
      const lest = place(K.root, label('≈ 20k writes per second (illustrative)', { size: 0.58, color: '#ffe7b0', bg: 'rgba(40,30,8,0.9)', border: PAL.amber }), 9.2, Y + 2.6, 0.8);
      const ok = place(K.root, label('✓ The scale holds up', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.9)', border: PAL.lime }), 5, Y + 6.4, -4);
      return { ...B, T, lest, ok };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([1.5, 1.5, 1.6], lerp(-8, 6, p), lerp(44, 38, p), lerp(33, 30, p), 36);
      K.fx.dof(0.5, 0.3, 1.8);
      const T = s.T;
      const ar = { w1: T.a1, w2: T.a1 + 0.5, r1: T.a2, f: T.a3 };
      for (const [k, t] of Object.entries(ar)) s.arrows[k].flow(lt * 0.8).draw(eOut(P(lt, t, t + 0.9)));
      s.AL.w2.show(eOut(P(lt, T.a1 + 0.8, T.a1 + 1.2))); s.AL.r1.show(eOut(P(lt, T.a2 + 0.6, T.a2 + 1.0))); s.AL.f.show(eOut(P(lt, T.a3 + 0.6, T.a3 + 1.0)) * (1 - P(lt, T.est + 0.6, T.est + 1.0)));
      const ghostOn = P(lt, T.a1 - 0.4, T.a1);
      s.ghosts.forEach((g, i) => { const tb = [T.cli, T.api, T.db, T.cache][i]; g.show(ghostOn * (1 - P(lt, tb, tb + 0.6)) * (0.8 + 0.2 * Math.sin(lt * 4 + i))); });
      const rise = (t) => eBack(P(lt, t, t + 0.6));
      const up = (o, k) => { o.g.visible = k > 0.02; o.g.scale.set(1, Math.max(0.01, k), 1); };
      up({ g: s.ph }, rise(T.cli)); up(s.api, rise(T.api)); up(s.cache, rise(T.cache)); up(s.db, rise(T.db));
      s.api.open(0.2).lamp(PAL.cyan);
      for (const [k, t] of [['cli', T.cli], ['api', T.api], ['cache', T.cache], ['db', T.db]]) s.L[k].show(eOut(P(lt, t + 0.4, t + 0.8)));
      // 估算：负载流过扇出箭头，储罐液位上涨
      const ek = P(lt, T.est, T.hold);
      s.db.fill(0.15 + 0.45 * eOut(ek)); s.cache.fill(0.1 + 0.55 * eOut(ek));
      s.arrows.f.color(PAL.amber, 1.8 + 1.4 * ek);
      s.lest.show(0);
      s.ok.show(eBack(P(lt, T.hold + 0.6, T.hold + 1.1)));
      s.ex.at(-3, Y, -7.5).look(-2, 2).show(1);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.T.est + 3.4, s.T.est + 4.0)) * fadeOut(lt, d);
      if (a <= 0) return;
      H.panel(1360, 470, 500, 206, { accent: H.COL.amber, a });
      H.txt('BACK-OF-ENVELOPE · ILLUSTRATIVE', 1386, 510, { size: 20, weight: 800, color: H.COL.amber, ls: 2, a });
      H.txt('100 posts per second', 1386, 556, { size: 28, weight: 700, a });
      H.txt('× 200 recipients on average', 1386, 598, { size: 28, weight: 700, a });
      H.txt('≈ 20k inbox writes per second', 1386, 646, { size: 28, weight: 800, color: H.COL.amber, a });
    },
  },

  // ───────── 第二步：走通用例，取得共识 ─────────
  flows: {
    mood: 'action', stage: 'Step 2 · Walk the Use Cases',
    build(K) {
      const B = blueprintIsland(K);
      const pub = beam([...B.path.w1, [-4.5, Y + 0.45, 1.5], ...B.path.w2], { color: PAL.lime, r: 0.01 });
      const get = beam([...B.path.w1, [-4.5, Y + 0.45, 1.5], ...B.path.r1], { color: PAL.cyan, r: 0.01 });
      const bp = place(K.root, bit({ color: PAL.lime, scale: 1.1 })), bg = place(K.root, bit({ color: PAL.cyan, scale: 1.1 }));
      const fp = [0, 1, 2].map(() => place(K.root, packet(PAL.amber, 0.4)));
      const feed = [0, 1, 2].map((k) => place(K.root, label(['10:05 new post', '10:02', '09:58'][k], { size: 0.5, color: '#ffffff', border: PAL.cyan, font: SANS })));
      const lfeed = place(K.root, label('Newest first', { size: 0.55, color: '#d9f8ff', bg: null }), N.cli[0] - 0.4, Y + 8.0, N.cli[1]);
      const ok = place(K.root, label('✓ Right direction', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.9)', border: PAL.lime }), -3, Y + 3.6, -7.5);
      const fl = place(K.root, flag(PAL.amber), 12, Y, -2.5);
      const lfl = place(K.root, label('20 min · diagram + capacity', { size: 0.56, color: '#ffe7b0', bg: 'rgba(40,30,8,0.86)', border: PAL.amber }), 12, Y + 4.4, -2.5);
      const lp = place(K.root, label('Publish', { size: 0.55, color: '#e6ffd6', bg: 'rgba(20,60,20,0.9)', border: PAL.lime }), 0, 0, 0);
      const lg = place(K.root, label('Retrieve', { size: 0.55, color: '#d9f8ff', bg: 'rgba(10,40,60,0.9)', border: PAL.cyan }), 0, 0, 0);
      const T = { pub: K.say('Publishing', -0.3), fill: K.say('then fill friends', -0.3), get: K.say('Retrieval', -0.3), agg: K.say('gather friends', 0), show: K.say('show them newest first', -0.2), ok: K.say('confirm direction as you draw', 0), m20: K.say('By minute twenty', -0.2) };
      return { ...B, pub, get, bp, bg, fp, feed, lfeed, ok, fl, lfl, lp, lg, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cx = keys(lt, [[0, -1], [T.get + 0.5, -1], [T.show + 0.2, 2.5], [T.ok + 1.0, 2.5], [d, 0]]);
      K.cam.orbit([cx, 1.5, 1.6], lerp(6, -6, eIO(P(lt, 0, d))), 40, 31, 36);
      K.fx.dof(0.5, 0.3, 1.8);
      for (const k of ['w1', 'w2', 'r1', 'f']) s.arrows[k].flow(lt * 0.8).draw(1);
      s.ghosts.forEach((g) => g.show(0));
      s.api.open(0).lamp(PAL.cyan);
      for (const k of ['cli', 'api', 'cache', 'db']) s.L[k].show(1);
      for (const k of ['w2', 'r1', 'f']) s.AL[k].show(1);
      // 发布：绿精灵走 客户端 → API → 数据库
      const kp = P(lt, T.pub, T.pub + 2.4), atApi = (u) => u > 0.4 && u < 0.55;
      let gOpen = 0;
      if (kp > 0 && kp < 1) { const q = s.pub.at(eIO(kp)), q2 = s.pub.at(Math.min(1, eIO(kp) + 0.02)); s.bp.at(q.x, q.y - 0.45 + hop((lt * 2.6) % 1) * 0.3, q.z).look(q2.x, q2.z).show(1 - P(kp, 0.9, 1)); if (atApi(eIO(kp))) gOpen = 1; } else s.bp.show(0);
      s.lp.g.position.copy(s.bp.g.position).add(V(0, 2.0, 0)); s.lp.show(kp > 0 && kp < 0.92 ? 1 : 0);
      const dbHit = P(lt, T.pub + 2.2, T.pub + 2.6);
      s.db.fill(0.35 + 0.15 * eOut(dbHit)); s.db.color(dbHit > 0 && dbHit < 1 ? PAL.lime : PAL.indigo);
      // 填充：三个包沿扇出箭头进 Feed 缓存
      s.fp.forEach((pk, i) => { const k = P(lt, T.fill + 0.2 + i * 0.35, T.fill + 1.4 + i * 0.35); pk.show(k > 0 && k < 1 ? 1 : 0); const q = s.arrows.f.at(k); pk.g.position.set(q.x, q.y + 0.5, q.z); });
      s.cache.fill(0.3 + 0.3 * eOut(P(lt, T.fill + 0.5, T.fill + 2.2)));
      // 获取：青精灵 客户端 → API → 缓存，再带着 Feed 回来
      const kg = P(lt, T.get, T.get + 2.2), kb = P(lt, T.agg + 0.6, T.agg + 2.4);
      if (kg > 0 && kb < 1) {
        const u = kb > 0 ? 1 - eIO(kb) : eIO(kg); const q = s.get.at(u), q2 = s.get.at(clamp(u + (kb > 0 ? -0.02 : 0.02)));
        s.bg.at(q.x, q.y - 0.45 + hop((lt * 2.6) % 1) * 0.3, q.z).look(q2.x, q2.z).tint(kb > 0 ? PAL.lime : PAL.cyan).show(1 - P(kb, 0.9, 1));
        if (atApi(u)) gOpen = 1;
      } else s.bg.show(0);
      s.lg.g.position.copy(s.bg.g.position).add(V(0, 2.0, 0)); s.lg.show(kg > 0 && kb < 0.92 ? 1 : 0);
      s.api.open(gOpen * 0.8).lamp(gOpen ? PAL.lime : PAL.cyan);
      // 客户端上方的 Feed 列表（倒序）
      s.feed.forEach((l) => l.show(0)); s.lfeed.show(0);
      const nod = pulse(lt, T.ok, T.ok + 0.6, 0.1);
      s.ex.at(-3, Y, -7.5).look(-4, 2).squash(1 - 0.15 * nod).show(1);
      s.ok.show(pulse(lt, T.ok + 0.2, d, 0.25));
      const kf = eBack(P(lt, T.m20, T.m20 + 0.5)); s.fl.show(kf); s.fl.wave(lt); s.lfl.show(eOut(P(lt, T.m20 + 0.3, T.m20 + 0.7)));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, a = pulse(lt, T.show - 0.1, T.ok + 1.0, 0.3) * fadeOut(lt, d);
      if (a <= 0) return;
      H.panel(1440, 420, 420, 250, { accent: H.COL.cyan, a });
      H.txt('FEED · NEWEST FIRST', 1466, 460, { size: 20, weight: 800, color: H.COL.cyan, ls: 2, a });
      ['10:05  Friend A, new post', '10:02  Friend B', '09:58  Friend C'].forEach((l, k) => { const b = eOut(P(lt, T.show + k * 0.25, T.show + 0.4 + k * 0.25)) * a; H.txt(l, 1466, 515 + k * 48, { size: 26, weight: k ? 600 : 800, color: k ? H.COL.mute : H.COL.ink, a: b }); });
      H.txt('(illustrative)', 1466, 652, { size: 20, color: H.COL.dim, a });
    },
  },

  // ───────── 首领二：名人扇出 ─────────
  fanout: {
    portrait: { view: { w: 1400, cx: 640, cy: 700 } },
    mood: 'boss', stage: 'Step 3 · Deep Dive',
    build(K) {
      const F = fanIsland(K);
      const apis = [0, 1, 2].map((i) => place(K.root, tower({ w: 1.9, d: 1.9, h: 2.8, color: 0x4a4a6a, light: 0x9aa3c7, seed: 90 + i, roof: false }), -9.5 + i * 2.6, Y, 8.8));
      const lapi = place(K.root, label('+ 3 stateless API servers', { size: 0.6, color: '#e0e1ff', bg: 'rgba(30,30,60,0.9)', border: PAL.indigo }), -6.9, Y + 4.4, 8.8);
      const lclk = place(K.root, label('', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.86)', border: PAL.amber, font: SANS }), -8, Y + 3.2, -1);
      const T = { post: K.say('A celebrity post', -0.2), s0: K.say('but thirty thousand arrive', -0.2), s1: K.say('In one minute', 1.6), api: K.say('Adding stateless API servers', 0), rise: K.say('The backlog keeps growing', -0.4), hs: K.say('Say the workers', -0.2) };
      return { ...F, apis, lapi, lclk, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      K.fx.mood(0xff2244, 0.25 + 0.3 * P(lt, T.s0, T.s1));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 4, p), lerp(17, 15.5, p), lerp(31, 32, p)], [lerp(1.5, 2.8, p), 2.2, 1.2], 38);
      K.fx.dof(0.5, 0.28, 1.8);
      const sim = lt < T.s0 ? 0 : lt < T.api ? 60 * eIO(P(lt, T.s0, T.s1)) : 60 + 20 * P(lt, T.api + 0.5, d - 0.5);
      const n = Math.floor(sim); // 1 箱 = 1 万条
      showPile(s, Math.min(90, n), lt, P(lt, T.s0, T.s1));
      s.lpile.set(`Backlog ${wan(sim * 10000)}`); s.lpile.show(eOut(P(lt, T.s0, T.s0 + 0.4)));
      s.lclk.set(sim < 60.5 ? `Second ${Math.round(sim)} (sped up)` : 'After 1 min · still rising'); s.lclk.show(eOut(P(lt, T.s0, T.s0 + 0.4)) * (1 - P(lt, d - 0.6, d - 0.3)));
      flowPackets(s, lt, { t0: T.post, dt: 0.2, divert: (k) => k % 3 === 2 && lt > T.s0 - 0.5, toPile: s.pileTop(Math.min(90, n)) });
      s.cel.at(-11, Y + 1.0, -1).face(Math.PI / 2).squash(1 + 0.06 * Math.sin(lt * 8) * P(lt, T.post, T.post + 0.4)).show(1);
      s.workers.forEach((w, i) => { w.g.visible = i < 2; w.load(0.6 + 0.4 * Math.abs(Math.sin(lt * 5 + i))); w.hot(0.6 * P(lt, T.s0, T.s1)); w.blink(lt); });
      s.lw.show(1);
      s.apis.forEach((a, i) => { const k = eBack(P(lt, T.api + i * 0.2, T.api + 0.6 + i * 0.2)); a.g.visible = k > 0.02; a.g.scale.set(1, Math.max(0.01, k), 1); });
      s.lapi.show(eOut(P(lt, T.api + 0.6, T.api + 1.0)));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, out = fadeOut(lt, d);
      const a = eOut(P(lt, T.hs, T.hs + 0.5)) * out;
      if (a <= 0) return;
      H.panel(1420, 400, 460, 300, { accent: H.COL.red, a });
      H.txt('EXAMPLE NUMBERS (QUIZ Q03-03)', 1440, 440, { size: 20, weight: 800, color: H.COL.red, ls: 1, a });
      H.statBar(1440, 494, 410, 'In 30k/s', 1.0, { color: H.COL.red, a, size: 24 });
      H.statBar(1440, 544, 410, 'Out 20k/s', 0.67, { color: H.COL.cyan, a, size: 24 });
      const b = eOut(P(lt, T.s1 - 0.8, T.s1 - 0.2)) * out;
      H.txt('(30k − 20k) × 60 s', 1440, 602, { size: 28, weight: 700, f: H.MONO, a: b });
      H.txt('= 600k backlog', 1440, 642, { size: 30, weight: 800, color: H.COL.red, a: b });
      const c = eOut(P(lt, T.api + 0.8, T.api + 1.3)) * out;
      H.txt('More API ≠ more worker capacity', 1440, 684, { size: 22, weight: 700, color: H.COL.amber, a: c });
    },
  },

  // ───────── 反击：混合扇出 + 深挖四问 ─────────
  hybrid: {
    portrait: { view: { w: 1500, cx: 540, cy: 700 } },
    mood: 'action', stage: 'Strike Back · Hybrid Fan-out',
    build(K) {
      const F = fanIsland(K);
      const lw3 = place(K.root, label('+ Worker', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.9)', border: PAL.lime }), 9.6, Y + 6.2, 6.2);
      const users = [0, 1, 2].map(() => place(K.root, bit({ color: PAL.cyan, scale: 0.85 })));
      const lusr = place(K.root, label('Regular users · push on write', { size: 0.58, color: '#d9f8ff', bg: 'rgba(10,40,60,0.9)', border: PAL.cyan }), -11.5, Y + 2.4, 5.2);
      const cs = place(K.root, silo({ r: 1.2, h: 2.6, color: PAL.amber, layers: 2 }), -11, Y, -6.2);
      const lcs = place(K.root, label('Celebrity posts · no push', { size: 0.58, color: '#ffe7b0', bg: 'rgba(40,30,8,0.9)', border: PAL.amber }), -11, Y + 3.9, -6.2);
      const rd = place(K.root, bit({ color: PAL.lime, scale: 1.3 }));
      const pull = beam([[-11, Y + 2.8, -6.2], [-6, Y + 8.5, -3], [2, Y + 8.5, 3], [5.4, Y + 1.8, 9]], { color: PAL.amber, r: 0.09, k: 2.2 });
      const inbox = beam([[9.6, Y + 2.2, 4], [8, Y + 1.6, 7.2], [6.4, Y + 1.4, 9]], { color: PAL.lime, r: 0.09, k: 2.2 });
      K.root.add(pull.g, inbox.g);
      const lrd = place(K.root, label('Merge on read · extra reads', { size: 0.58, color: '#e6ffd6', bg: 'rgba(20,60,20,0.9)', border: PAL.lime }), 5.8, Y + 3.0, 9.6);
      const cut = place(K.root, label('✕', { size: 0.9, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), -8.2, Y + 2.4, -1);
      const T = { cap: K.say('raise real processing capacity', -0.2), sw: K.say('or change the fan-out strategy', -0.2), push: K.say('Regular users keep', -0.2), pull: K.say('Celebrities switch to merge on read', -0.2), done: K.say('The backlog clears', 0), q: K.say('Remember four questions', 0) };
      T.q4 = [K.say('the access pattern', -0.3), K.say('capacity and failure modes', -0.3), K.say('what if data is lost', -0.3), K.say('when to upgrade', -0.3)];
      return { ...F, lw3, users, lusr, cs, lcs, rd, pull, inbox, lrd, cut, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      K.fx.mood(0xff2244, 0.3 * (1 - P(lt, T.cap, T.done)));
      const zo = eIO(P(lt, T.pull - 0.6, T.pull + 1.0)), back = K.U.PORTRAIT ? 0 : eIO(P(lt, T.q - 0.5, T.q + 1.0)); // 竖屏信息卡在下方，不用横移让位
      K.cam.set([lerp(2, 0, zo) - 6 * back, lerp(15, 21, zo), lerp(31, 37, zo)], [lerp(0, -1, zo) + 6 * back, 2.0, lerp(0.8, 1.6, zo)], 38);
      K.fx.dof(0.5, 0.3, 1.8);
      // 积压：80 箱 → 0
      const left = 80 * (1 - eIO(P(lt, T.cap + 0.6, T.done + 0.2)));
      showPile(s, Math.ceil(left), lt, left / 80); s.lpile.set(left > 0.5 ? `Backlog ${wan(left * 10000)}` : 'Backlog cleared'); s.lpile.show(1);
      if (left < 0.5) s.lpile.set('✓ Backlog cleared', '#e6ffd6'); else s.lpile.set(`Backlog ${wan(left * 10000)}`, '#ffd1d6');
      // 第三台 Worker
      s.workers.forEach((w, i) => { const k = i < 2 ? 1 : eBack(P(lt, T.cap, T.cap + 0.6)); w.g.visible = k > 0.02; w.g.scale.set(1, Math.max(0.01, k), 1); w.load(0.6 + 0.4 * Math.abs(Math.sin(lt * 5 + i))); w.hot(0.6 * (1 - P(lt, T.cap, T.done))); w.blink(lt); });
      s.lw3.show(pulse(lt, T.cap + 0.4, T.pull, 0.25));
      s.lw.show(1); s.lw.set('Workers · more capacity');
      // 数据包：名人推送（换策略前）→ 普通用户推送（换策略后）
      const celebOn = lt < T.sw + 0.4;
      flowPackets(s, lt, { t0: celebOn ? -5 : T.push, t1: celebOn ? T.sw + 0.4 : 1e9, dt: celebOn ? 0.2 : 0.55, x0: -8, color: celebOn ? PAL.amber : PAL.cyan });
      s.cut.show(pulse(lt, T.sw + 0.3, T.pull + 0.6, 0.2));
      s.cel.at(-11, Y + 1.0, -1).face(lt > T.pull ? -Math.PI / 2 + 0.6 : Math.PI / 2).show(1);
      s.users.forEach((u, i) => { u.at(-11.8 + i * 1.3, Y + hop((lt * 2 + i * 0.3) % 1) * 0.3 * P(lt, T.push, T.push + 0.3), 3.6 + (i % 2) * 0.6).look(-8, -1).show(eBack(P(lt, T.push - 0.4 + i * 0.1, T.push + i * 0.1))); });
      s.lusr.show(eOut(P(lt, T.push + 0.2, T.push + 0.6)));
      const kc = eBack(P(lt, T.pull, T.pull + 0.6)); s.cs.g.visible = kc > 0.02; s.cs.g.scale.set(1, Math.max(0.01, kc), 1); s.cs.fill(0.55);
      s.lcs.show(eOut(P(lt, T.pull + 0.4, T.pull + 0.8))); s.lcel.show(1 - P(lt, T.pull, T.pull + 0.4));
      s.pull.flow(lt * 1.2).draw(eOut(P(lt, T.pull + 0.4, T.pull + 1.4))); s.inbox.flow(lt * 1.2).draw(eOut(P(lt, T.pull + 0.4, T.pull + 1.2)));
      s.rd.at(6.0, Y, 9.6).look(0, 0).squash(1 + 0.08 * Math.sin(lt * 6)).show(eBack(P(lt, T.pull + 0.2, T.pull + 0.6)));
      s.lrd.g.position.set(6.0, Y + 2.6, 9.6); s.lrd.show(eOut(P(lt, T.pull + 1.2, T.pull + 1.6)) * (1 - P(lt, T.q - 0.4, T.q)));
    },
    hud(s, lt, d, H, K) {
      const T = s.T, out = fadeOut(lt, d);
      const a = eOut(P(lt, T.q - 0.2, T.q + 0.4)) * out;
      if (a <= 0) return;
      const L = ['Keys and access patterns', 'Capacity limits, failure modes', 'Lost, duplicated, delayed?', 'When to upgrade, how to migrate'];
      H.panel(1330, 330, 540, 262, { accent: H.COL.cyan, a });
      H.txt('DEEP DIVE · FOUR QUESTIONS', 1356, 370, { size: 20, weight: 800, f: H.DISP, color: H.COL.cyan, ls: 3, a });
      L.forEach((l, i) => { const b = eOut(P(lt, T.q4[i], T.q4[i] + 0.4)) * out; H.txt(`${i + 1}  ${l}`, 1356, 420 + i * 46, { size: 26, weight: 700, a: b }); });
    },
  },

  // ───────── 第四步：收尾 ─────────
  wrap: {
    mood: 'calm', stage: 'Step 4 · Wrap-Up',
    build(K) {
      const D = dial(K.root);
      const stones = [0, 1, 2, 3, 4].map((i) => { const [x, z] = clk(40.5 + i, TR); const r = place(K.root, ring(0.62, { color: PAL.lime, w: 0.14, k: 1.4 }), x, Y + TH + 0.06, z); const l = place(K.root, label(String(i + 1), { size: 0.55, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', font: MONO }), x, Y + 1.5, z); return { r, l, x, z }; });
      const shield = new THREE.Mesh(arcGeo(TR0 - 0.4, TR1 + 0.4, 40.1, 44.9, 0.05), glowMat(PAL.amber, 0.5, { opacity: 0.2, additive: true })); shield.position.y = Y + 3.4; K.root.add(shield);
      const sEdge = new THREE.Mesh(arcGeo(TR1 + 0.2, TR1 + 0.4, 40.1, 44.9, 0.1), glowMat(PAL.amber, 2.2)); sEdge.position.y = Y + 3.4; K.root.add(sEdge);
      const crate = place(K.root, block(1.8, 1.2, 1.8, PAL.pink));
      const lcr = place(K.root, label('New component', { size: 0.58, color: '#ffd6f1', border: PAL.pink }), 0, 0, 0);
      const fx = place(K.root, burst({ color: PAL.amber, n: 24, spread: 2.5, up: 1.5 }), 0, 0, 0);
      const pl = place(K.root, bit({ color: PAL.cyan, scale: 1.2 }));
      const T = { m40: K.say('After minute forty', -0.2), no: K.say('add no new components', -0.6) };
      T.it = [K.say('Restate the goals', -0.4), K.say('Walk the write and read', -0.4), K.say('Explain the trade-offs', -0.3), K.say('Cover bottlenecks', -0.3), K.say('Finally, give the upgrade triggers', -0.3)];
      return { D, stones, shield, sEdge, crate, lcr, fx, pl, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const [ax, az] = clk(42.5, TR);
      const p = eIO(P(lt, 0, d));
      const [cx0, cz0] = clk(lerp(19, 23, p), 3.5); // 镜头在表盘另一侧的上空，向外看最后一段：从左到右读
      K.cam.set([cx0, lerp(23, 21, p), cz0], [ax * 0.92 + 1.2, Y + 1.0, az * 0.92], 38);
      K.fx.dof(0.5, 0.28, 1.8);
      s.D.arcs.forEach((a, i) => { a.show(1); a.glow(i === 3 ? 0.6 + 0.4 * Math.sin(lt * 3) ** 2 : 0.2); a.lb.show(0); });
      s.D.flags.forEach((f, i) => { f.f.show(i === 2 ? 1 : 0); f.f.wave(lt); f.l.show(i === 2 ? eOut(P(lt, T.m40, T.m40 + 0.4)) : 0); });
      const m = keys(lt, [[0, 39.2], [T.m40, 40], ...T.it.map((t, i) => [t + 0.2, 40.5 + i]), [d, 45]]);
      s.D.handAt(m);
      const shK = eBack(P(lt, T.no - 0.2, T.no + 0.3)); s.shield.visible = s.sEdge.visible = shK > 0.02; s.shield.scale.set(Math.max(0.01, shK), 1, Math.max(0.01, shK)); s.sEdge.scale.copy(s.shield.scale);
      s.shield.material.opacity = 0.2 * (1 - P(lt, T.it[1], T.it[1] + 0.6)); s.sEdge.visible = s.sEdge.visible && lt < T.it[1] + 0.6;
      if (lt > T.it[1] + 0.6) s.shield.visible = false;
      // 新组件从天而降，被挡回去
      const kc = lt - T.no; const hitT = 0.7;
      if (kc < -0.6 || kc > 2.6) { s.crate.g.visible = false; s.lcr.show(0); }
      else {
        const [cx, cz] = clk(43, TR);
        let x = cx, y, z = cz, rot = 0;
        if (kc < hitT) { y = lerp(Y + 11, Y + 4.2, eIn(P(kc, -0.6, hitT))); }
        else { const k = kc - hitT; x = cx * (1 + k * 0.6); z = cz * (1 + k * 0.6); y = Y + 4.2 + 3.5 * k - 4 * k * k; rot = k * 4; }
        s.crate.g.visible = true; s.crate.g.position.set(x, y, z); s.crate.g.rotation.set(rot, rot * 0.5, 0); s.crate.tint(kc > hitT ? PAL.red : PAL.pink, 0.45);
        s.lcr.g.position.set(x, y + 1.4, z); s.lcr.set(kc > hitT ? '✕ Not now' : 'New component', kc > hitT ? '#ffd1d6' : '#ffd6f1'); s.lcr.show(1 - P(kc, 1.8, 2.4));
      }
      { const [cx, cz] = clk(43, TR); s.fx.at(cx, Y + 4.0, cz).play(P(lt, T.no + hitT, T.no + hitT + 1.0)); }
      // 五块踏石：一分钟一件事
      let cur = -1; T.it.forEach((t, i) => { if (lt >= t) cur = i; });
      s.stones.forEach((st, i) => { st.r.color(i <= cur ? PAL.lime : PAL.steel, i === cur ? 2.6 : i < cur ? 1.6 : 0.6); st.l.show(eOut(P(lt, T.m40, T.m40 + 0.5))); });
      const from = cur < 0 ? [clk(39.6, TR)] : [], tgt = cur < 0 ? clk(39.6, TR) : clk(40.5 + cur, TR);
      const prev = cur <= 0 ? clk(39.6, TR) : clk(40.5 + cur - 1, TR), hk = cur < 0 ? 1 : P(lt, T.it[cur] - 0.1, T.it[cur] + 0.4);
      s.pl.at(lerp(prev[0], tgt[0], eIO(hk)), Y + TH + hop(hk) * 1.4, lerp(prev[1], tgt[1], eIO(hk))).face(Math.PI / 2 - mA(40 + cur)).show(1);
    },
    hud(s, lt, d, H, K) {
      const T = s.T, out = fadeOut(lt, d);
      const a = eOut(P(lt, T.it[0] - 0.2, T.it[0] + 0.3)) * out;
      if (a <= 0) return;
      const L = ['Restate goals, assumptions', 'Walk write and read paths', 'Explain trade-offs', 'Bottlenecks and failures', 'Upgrade triggers'];
      H.panel(1350, 330, 510, 300, { accent: H.COL.lime, a });
      H.txt('LAST 5 MINUTES · ONE PER MINUTE', 1376, 370, { size: 21, weight: 800, color: H.COL.lime, ls: 1, a });
      L.forEach((l, i) => { const b = eOut(P(lt, T.it[i], T.it[i] + 0.4)) * out; const on = lt >= T.it[i] && (i === 4 || lt < T.it[i + 1]); H.txt(`Min ${i + 1}  ${l}`, 1376, 422 + i * 46, { size: 26, weight: on ? 800 : 600, color: on ? H.COL.ink : H.COL.mute, a: b }); });
    },
  },

  // ───────── 加练：九十秒 ─────────
  ninety: {
    portrait: { view: { w: 1100, cx: 540, cy: 900 } }, // 竖屏：踏板和名牌下移，避开右上角的成就提示
    mood: 'action', stage: 'Bonus · Ninety Seconds',
    build(K) {
      const SEG = [['Requirements', 15, PAL.cyan, 'Who needs what'], ['Paths', 25, PAL.indigo, 'How requests flow'], ['Bottleneck', 15, PAL.amber, 'Where it jams'], ['Trade-offs', 20, PAL.pink, 'Why accept the cost'], ['Evolution', 15, PAL.lime, 'What triggers an upgrade']];
      const U = 0.38, GAP = 0.7; let x = -((90 * U + GAP * 4) / 2);
      const segs = SEG.map(([n, sec, col, q]) => {
        const w = sec * U, cx = x + w / 2; x += w + GAP;
        const sl = place(K.root, slab(w, 4.2, col), cx, 0, 0);
        const si = SEG.findIndex((g) => g[0] === n), st = K.U.PORTRAIT && si % 2 === 1; // 竖屏：错开高度，免得英文名牌挤成一排
        const ln = place(K.root, label(`${n} ${sec}s`, { size: 0.58, color: '#ffffff', border: col }), cx, st ? -1.5 : -0.2, 2.9);
        const lq = place(K.root, label(q, { size: 0.6, color: '#ffffff', bg: 'rgba(14,16,44,0.88)', border: col }), cx, K.U.PORTRAIT ? [3.0, 4.9, 6.8, 4.9, 3.0][si] : 3.2, -0.4);
        return { sl, ln, lq, x0: cx - w / 2, x1: cx + w / 2, cx, sec };
      });
      const pl = place(K.root, bit({ color: PAL.cyan, scale: 1.2 }));
      const tm = place(K.root, label('90s', { size: 0.62, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber, font: MONO }), 0, 0, 0);
      const tS = ['Requirements, fifteen seconds', 'Paths, twenty-five', 'Bottleneck, fifteen', 'Trade-offs, twenty', 'Evolution, fifteen'].map((p) => K.say(p, -0.2));
      const tQ = ['who needs what', 'how the request flows', 'where it jams first', 'why accept the cost', 'what evidence triggers an upgrade'].map((p) => K.say(p, -0.2));
      return { segs, pl, tm, tS, tQ, U, GAP, tOne: K.say('Chain it into one line', -0.3) };
    },
    update(s, lt, d, K) {
      const S = s.segs;
      // 玩家跑过的位置 → 用掉的秒数
      const run = keys(lt, [[0, 0], ...s.tS.map((t, i) => [t, i === 0 ? 0 : S.slice(0, i).reduce((a, g) => a + g.sec, 0)]), [s.tS[4] + 1.3, 90]], (u) => u);
      let px = S[0].x0 + 0.3, acc = 0;
      for (const g of S) { if (run >= acc) px = g.x0 + 0.3 + Math.min(run - acc, g.sec) / g.sec * (g.x1 - g.x0 - 0.6); acc += g.sec; }
      const jumpIdx = S.findIndex((g, i) => i > 0 && Math.abs(px - S[i].x0) < 0.9);
      const pull = eIO(P(lt, s.tOne - 0.6, s.tOne + 0.8));
      K.cam.set([lerp(px * 0.85 + 2, 0, pull), lerp(7, 13, pull), lerp(17, 34, pull)], [lerp(px + 1.2, 0, pull), lerp(1.4, 1.0, pull), 0], lerp(36, 38, pull));
      K.fx.dof(0.5, lerp(0.22, 0.32, pull), lerp(2.4, 1.6, pull));
      s.pl.at(px, 0.62 + hop((lt * 3.2) % 1) * 0.3 * (run > 0 && run < 90 ? 1 : 0.4) + (jumpIdx > 0 ? 0.3 : 0), 0.6).face(Math.PI / 2).show(1);
      s.tm.g.position.set(px, 2.9, 0.6); s.tm.set(`${Math.max(0, Math.round(90 - run))}s`, run >= 90 ? '#9dff6a' : '#ffe7b0'); s.tm.show(eOut(P(lt, 0.4, 0.9)) * (1 - P(lt, s.tOne - 0.3, s.tOne)));
      let cur = -1; s.tQ.forEach((t, i) => { if (lt >= t) cur = i; });
      S.forEach((g, i) => {
        let acc2 = S.slice(0, i).reduce((a, q) => a + q.sec, 0);
        const on = (run >= acc2 && run < acc2 + g.sec && lt < s.tOne) || i === cur;
        g.sl.glow(on ? 1 : (lt > s.tOne && i < cur) || run >= acc2 + g.sec ? 0.45 : 0.15);
        // 跟拍时镜头只看得到一段：名牌夹在踏板的可见部分里，看不到就淡出（拉远后回到中心）
        const tx = lerp(px + 1.2, 0, pull), lo = Math.max(g.x0 + 1.6, tx - 6), hi = Math.min(g.x1 - 1.6, tx + 7);
        const lx = hi >= lo ? clamp(g.cx, lo, hi) : g.cx, va = Math.max(pull, clamp((hi - lo) / 1.2 + 1));
        g.ln.g.position.x = lerp(lx, g.cx, pull);
        g.ln.show(eOut(P(lt, 0.3 + i * 0.1, 0.8 + i * 0.1)) * va);
        g.lq.show(eOut(P(lt, s.tQ[i], s.tQ[i] + 0.4)));
      });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const D = dial(K.root, { labels: false });
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      const bits = Array.from({ length: 14 }, () => place(K.root, bit({ color: PAL.cyan })));
      const ex = place(K.root, examiner(1.6));
      K.meta.stars[0].at = K.say('Scope:', -0.3); K.meta.stars[1].at = K.say('Buy-in:', -0.3); K.meta.stars[2].at = K.say('Trade-offs:', -0.3);
      return { D, fw, bits, ex };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(32, 40, p), lerp(24, 32, p), lerp(40, 48, p)], [0, lerp(3, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.D.arcs.forEach((a, i) => { a.show(1); a.glow(0.6 + 0.4 * Math.sin(lt * 3 - i) ** 2); });
      s.D.flags.forEach((f) => { f.f.show(1); f.f.wave(lt); f.l.show(0); });
      s.D.handAt(45 * eOut(P(lt, 0, 2)));
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.2; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 4).play(P(lt, t0, t0 + 1.8)); });
      s.bits.forEach((b, i) => { const m = (i / 14) * 45 + lt * 2.2; const [x, z] = clk(m, TR); b.at(x, Y + TH + hop((lt * 1.8 + i * 0.13) % 1) * 0.6, z).face(Math.PI / 2 - mA(m)).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(1); });
      s.ex.at(0, Y + 0.7, 0).face(lt).squash(1 + 0.06 * Math.sin(lt * 6)).show(1);
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.2, 'firework']),
  },
};

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.title.cues = () => [];
scenes.map.cues = (K, s) => [...s.tA.map((t) => [t, 'rise', 0.5]), ...s.tF.map((t) => [t, 'tick', 0.7])];
scenes.rush.cues = (K, s) => [...s.tB.map((t) => [t + 0.5, 'drop', 0.6]), [s.tFind, 'select', 0.6], [s.tFall + 0.5, 'impact'], [s.tFall + 1.1, 'deny', 0.6]];
scenes.ask.cues = (K, s) => [...s.tq.map((t) => [t, 'packet', 0.6]), [s.te[0], 'reset', 0.5], [s.te[1] + 0.3, 'pop', 0.5], [s.te[2] + 0.3, 'rise', 0.6]];
scenes.assume.cues = (K, s) => [[s.T.n0, 'tick', 0.5], [s.T.n1, 'coin', 0.5], [s.T.n2, 'tick', 0.5], [s.T.n3, 'tick', 0.5], [s.T.ok, 'chime', 0.6], [s.T.api, 'pop', 0.6]];
scenes.blueprint.cues = (K, s) => [[s.T.a1, 'whoosh', 0.4], [s.T.cli + 0.3, 'pop', 0.5], [s.T.api + 0.3, 'pop', 0.5], [s.T.cache + 0.3, 'pop', 0.5], [s.T.db + 0.3, 'pop', 0.5], [s.T.hold + 0.6, 'chime', 0.6]];
scenes.flows.cues = (K, s) => [[s.T.pub, 'packet', 0.5], [s.T.pub + 2.3, 'pass', 0.5], [s.T.fill + 0.3, 'coin', 0.4], [s.T.get, 'packet', 0.5], [s.T.show, 'pop', 0.5], [s.T.ok, 'chime', 0.6], [s.T.m20, 'tick', 0.6]];
scenes.fanout.cues = (K, s) => [[s.T.post, 'rain', 0.6], [s.T.s0 + 0.5, 'drop', 0.5], [s.T.s1 - 0.4, 'impact', 0.7], [s.T.api + 0.2, 'pop', 0.5], [s.T.rise, 'deny', 0.6]];
scenes.hybrid.cues = (K, s) => [[s.T.cap, 'rise', 0.6], [s.T.sw + 0.3, 'deny', 0.5], [s.T.push, 'packet', 0.5], [s.T.pull + 0.4, 'shield', 0.6], [s.T.done, 'chime', 0.6], ...s.T.q4.map((t) => [t, 'select', 0.5])];
scenes.wrap.cues = (K, s) => [[s.T.m40, 'tick', 0.7], [s.T.no - 0.2, 'shield', 0.6], [s.T.no + 0.7, 'impact', 0.6], ...s.T.it.map((t) => [t + 0.2, 'jump', 0.5])];
scenes.ninety.cues = (K, s) => [...s.tS.map((t) => [t, 'jump', 0.5]), ...s.tQ.map((t) => [t, 'select', 0.5])];
