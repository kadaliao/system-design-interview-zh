// Level 25 · Real-time Gaming Leaderboard (English)
import { THREE, PAL, V, island, tower, bit, label, beam, burst, coin, tank, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, lamp, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 25, title: 'Real-time Gaming Leaderboard', en: 'Real-time Gaming Leaderboard', quest: 'Light Up the Ladder',
  objectives: ['Trust only server scores', 'Live top 10 and my place', 'Survive 100x the players'],
  stars: [{ word: 'Sorted Set', sub: 'Ranks move with scores' }, { word: 'Trusted Scoring', sub: 'Only the server decides' }, { word: 'Sharding', sub: 'Top-10 merge vs. own rank' }],
  events: [
    { type: 'boss', text: 'Boss: Fake High Score', at: ['cheat', 0.5] },
    { type: 'defeat', text: 'Fake High Score', at: ['cheat', 'still counts once', 0.6] },
    { type: 'objective', idx: 0, at: ['cheat', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Gear: Sorted Set', at: ['zset', 'Take big leaps first', -0.4] },
    { type: 'achieve', text: 'Skill: ZINCRBY', at: ['move', 'No re-sorting needed', -0.2] },
    { type: 'objective', idx: 1, at: ['query', 'both ends included', 0.8] },
    { type: 'warn', text: 'Position is not rank', at: ['query', 'Careful: a position is not a rank', 0] },
    { type: 'achieve', text: 'Season: one key a month', at: ['season', 'the old board is archived', 0.4] },
    { type: 'boss', text: 'Boss: 100x Players', at: ['scale', 0.5] },
    { type: 'achieve', text: 'Shard: score range', at: ['range', 'The top ten comes straight from the highest shard', 0.6] },
    { type: 'defeat', text: '100x Players', at: ['hash', 'they can\'t make the global top ten either', 0.4] },
    { type: 'objective', idx: 2, at: ['hash', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, gold: PAL.amber, me: PAL.cyan, redis: PAL.pink, srv: PAL.indigo, fake: PAL.pink };
const TIER = [PAL.amber, 0xdfe6ff, 0xd88a5a];
const NAMES = ['ace', 'bolt', 'cleo', 'dash', 'echo', 'fox', 'gwen', 'hex', 'ivy', 'jet', 'kai', 'luna', 'max', 'nova', 'orb', 'pip', 'quin', 'rex', 'sky', 'tao'];

// ───────── 本章道具 ─────────
/** 天梯的一级台阶：圆角柱 + 前沿发光条 + 顶面光 */
function column(w, h, d, { color = 0x2d2e66, edge = PAL.cyan, k = 1.2 } = {}) {
  const g = new THREE.Group(); h = Math.max(0.5, h);
  const body = mesh(new RoundedBoxGeometry(w, h, d, 3, 0.12), mat(color, { rough: 0.5, clearcoat: 0.6 })); body.position.y = h / 2; g.add(body);
  const em = glowMat(edge, k);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.08, 0.08), em); strip.position.set(0, h - 0.07, d / 2 + 0.02); g.add(strip);
  const cm = glowMat(edge, 0.35, { opacity: 0.22, additive: true });
  const cap = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.2, d - 0.2), cm); cap.rotation.x = -Math.PI / 2; cap.position.y = h + 0.012; g.add(cap);
  const o = { g, top: h, edge(c, kk = k) { setGlow(em, c, kk); setGlow(cm, c, 0.35 + kk * 0.15); return o; } };
  return o;
}
/** 一条直线天梯：list 为位置号（0 = 榜首），'gap' 表示省略号 */
function ladder(root, list, { x0 = 0, z0 = 0, dx = 1.5, h0 = 8, dy = 0.35, w = 1.35, d = 2.2, gapW = 3, gapDrop = 1.2, tiers = true } = {}) {
  const steps = [], dots = []; let x = x0, h = h0;
  for (const p of list) {
    if (p === 'gap') {
      for (let k = 0; k < 3; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), glowMat(PAL.cyan, 1.6)); s.position.set(x - dx / 2 + (k + 1) * gapW / 4, Y + h - gapDrop * (k + 1) / 4 + 0.4, z0); root.add(s); dots.push(s); }
      x += gapW; h -= gapDrop; continue;
    }
    const tier = tiers && p < 3 ? TIER[p] : null;
    const c = place(root, column(w, h, d, { edge: tier || PAL.cyan, k: tier ? 2.0 : 1.0 }), x, Y, z0);
    steps.push({ p, x, z: z0, top: Y + c.top, c, tier });
    x += dx; h -= dy;
  }
  return { steps, dots, at: (p) => steps.find((s) => s.p === p) };
}
function packet(color, s = 0.5) {
  const g = new THREE.Group(); const m = glowMat(color, 2.2); const c = new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.2), m); g.add(c); const h = halo(color, s * 3.4, 0.6); g.add(h);
  const o = { g, at(x, y, z) { g.position.set(x, y, z); return o; }, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return o; }, color(cc) { setGlow(m, cc, 2.2); h.material.color.set(cc).multiplyScalar(0.6); return o; } };
  return o;
}
function crown(color = PAL.amber, s = 1) {
  const g = new THREE.Group(), m = glowMat(color, 2.0);
  const rg = new THREE.Mesh(new THREE.TorusGeometry(0.42 * s, 0.08 * s, 8, 32), m); rg.rotation.x = Math.PI / 2; g.add(rg);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const c = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.42 * s, 6), m); c.position.set(Math.cos(a) * 0.42 * s, 0.22 * s, Math.sin(a) * 0.42 * s); g.add(c); }
  const o = { g, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return o; } };
  return o;
}
/** 玻璃框（括住一段台阶） */
function frameBox(w, h, d, color) {
  const g = new THREE.Group(), em = glowMat(color, 1.8);
  const E = [[w, 0.08, 0.08, 0, 0, d / 2], [w, 0.08, 0.08, 0, 0, -d / 2], [w, 0.08, 0.08, 0, h, d / 2], [w, 0.08, 0.08, 0, h, -d / 2], [0.08, h, 0.08, w / 2, h / 2, d / 2], [0.08, h, 0.08, -w / 2, h / 2, d / 2], [0.08, h, 0.08, w / 2, h / 2, -d / 2], [0.08, h, 0.08, -w / 2, h / 2, -d / 2], [0.08, 0.08, d, w / 2, h, 0], [0.08, 0.08, d, -w / 2, h, 0], [0.08, 0.08, d, w / 2, 0, 0], [0.08, 0.08, d, -w / 2, 0, 0]];
  for (const [a, b, c, x, y, z] of E) { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), em); m.position.set(x, y, z); g.add(m); }
  const gm = new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.035, roughness: 0.1, depthWrite: false });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gm); glass.position.y = h / 2; g.add(glass);
  // 横向生长：grow(k) 从左端展开
  const o = { g, grow(k, x0) { k = clamp(k); g.visible = k > 0.01; g.scale.set(Math.max(0.01, k), 1, 1); g.position.x = x0 + (w * k) / 2; return o; } };
  return o;
}
/** 小服务器：游戏服务器（权威计分） */
function gameServer() {
  const t = tower({ w: 3, d: 3, h: 5.2, color: 0x3a3a7e, light: PAL.indigo, seed: 25 });
  const scan = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.07, 8, 64), glowMat(PAL.lime, 2.0)); scan.rotation.x = Math.PI / 2; t.g.add(scan);
  return { ...t, scan };
}
/** 手机（客户端） */
function phone() {
  const g = new THREE.Group();
  const b = mesh(new RoundedBoxGeometry(2.2, 3.8, 0.36, 4, 0.28), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })); b.position.y = 1.9; g.add(b);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 3.3), glowMat(0x2a3a8a, 1.0)); scr.position.set(0, 1.9, 0.19); g.add(scr);
  const btn = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.42), glowMat(PAL.lime, 1.3)); btn.position.set(0, 1.1, 0.2); g.add(btn);
  return { g, scr, btn };
}
/** 储罐上的小标签牌位置 */
function sizeLbl(text, color, bg, border) { return label(text, { size: 0.62, color, bg, border }); }
/** 带名字/分数的玩家（精灵 + 头顶名牌） */
function player(root, name, color = C.req, { scale = 1, size = 0.5 } = {}) {
  const b = place(root, bit({ color, scale }));
  const l = place(root, label(name, { size, color: '#e8f4ff', bg: 'rgba(14,16,44,0.78)', font: MONO }));
  return { b, l, put(x, y, z, { a = 1, col = color, ei = 0.32, tag = null, tagCol = null, ly = 1.5, face = 0 } = {}) {
    b.at(x, y, z).face(face).tint(col, ei).squash(1).show(a); if (tag != null) l.set(tag, tagCol || '#e8f4ff'); l.g.position.set(x, y + ly * scale, z); l.show(a); return this; } };
}
/** 天梯塔（片头 / 通关）：螺旋台阶绕着中央方尖碑 */
function spire(root, { n = 14, R = 8.2, seed = 25 } = {}) {
  place(root, island({ r: 15, seed, tiles: true }), 0, 0, 0);
  const core = new THREE.Group(); root.add(core);
  const ob = mesh(new THREE.CylinderGeometry(0.9, 2.2, 9.5, 6), mat(0x2f2b66, { rough: 0.45, clearcoat: 0.6, flat: true })); ob.position.y = Y + 4.75; core.add(ob);
  const rings = [2.5, 5, 7.5].map((h, i) => { const r = new THREE.Mesh(new THREE.TorusGeometry(2.2 - h * 0.13 + 0.06, 0.06, 8, 48), glowMat(PAL.cyan, 1.4)); r.rotation.x = Math.PI / 2; r.position.y = Y + h; core.add(r); return r; });
  const steps = [];
  for (let i = 0; i < n; i++) {
    const a = 0.3 + i * 0.44, h = 9.4 - i * 0.66, tier = i < 3 ? TIER[i] : null;
    const c = place(root, column(2.6, 0.7, 2.0, { edge: tier || PAL.cyan, k: tier ? 2.2 : 1.2 }), Math.cos(a) * R, Y + h, Math.sin(a) * R);
    c.g.rotation.y = -a;
    const pole = mesh(new THREE.CylinderGeometry(0.12, 0.16, h, 8), mat(0x24264d, { rough: 0.5 })); pole.position.set(Math.cos(a) * R, Y + h / 2, Math.sin(a) * R); root.add(pole);
    steps.push({ x: Math.cos(a) * R, z: Math.sin(a) * R, top: Y + h + 0.7, a });
  }
  const bits = steps.map((st, i) => place(root, bit({ color: i === 0 ? PAL.amber : [PAL.cyan, PAL.lime, PAL.pink, PAL.indigo][i % 4], scale: 1.05 })));
  const cr = place(root, crown(PAL.amber, 1.1));
  return { steps, bits, cr, rings };
}
function spireTick(s, lt) {
  s.steps.forEach((st, i) => {
    const hp = hop(((lt * 0.9 + rnd(i * 3)) % 1.6) / 1.6 > 0.75 ? (((lt * 0.9 + rnd(i * 3)) % 1.6) / 1.6 - 0.75) * 4 : 0) * 0.5;
    s.bits[i].at(st.x, st.top + hp, st.z).face(-st.a - Math.PI / 2 + Math.PI).show(1);
  });
  const t0 = s.steps[0]; s.cr.g.position.set(t0.x, t0.top + 1.45 + Math.sin(lt * 2) * 0.08, t0.z); s.cr.g.rotation.y = lt * 0.8; s.cr.show(1);
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) { return { sp: spire(K.root) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), a = lerp(-0.1, 0.45, p), r = lerp(54, 46, p);
      const right = [Math.cos(a), 0, -Math.sin(a)];
      K.cam.set([Math.sin(a) * r, lerp(26, 20, p), Math.cos(a) * r], [-right[0] * 15, lerp(3.5, 4, p), -right[2] * 15], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      spireTick(s.sp, lt);
    },
  },

  // ───────── 需求：三种查询 ─────────
  need: {
    mood: 'calm', stage: 'Briefing · Three Queries',
    build(K) {
      place(K.root, island({ r: 19, seed: 31, tiles: true }), 0, -0.01, 0);
      const list = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 'gap', 357, 358, 359, 360, 361, 362, 363, 364, 365];
      const L = ladder(K.root, list, { x0: -14.5, z0: 0, dx: 1.45, h0: 8.2, dy: 0.28, w: 1.3, d: 2.2, gapW: 2.6, gapDrop: 0.9 });
      const ps = L.steps.map((st, i) => place(K.root, bit({ color: st.p === 361 ? C.me : st.p < 3 ? TIER[st.p] : [PAL.indigo, PAL.pink, PAL.lime][i % 3], scale: st.p === 361 ? 1.15 : 0.95 })));
      const A = L.steps.filter((s) => s.p <= 9), B = L.steps.filter((s) => s.p >= 357);
      const fTop = place(K.root, frameBox(A[9].x - A[0].x + 1.6, A[0].top - A[9].top + 2.8, 2.8, PAL.amber));
      const fNb = place(K.root, frameBox(B[8].x - B[0].x + 1.6, B[0].top - B[8].top + 2.8, 2.8, PAL.cyan));
      const lTop = place(K.root, label('Top 10', { size: 0.8, color: '#ffe7b0', border: PAL.amber }));
      const lMe = place(K.root, label('Me · rank?', { size: 0.72, color: '#d8fbff', bg: 'rgba(10,40,60,0.88)', border: PAL.cyan }));
      const lNb = place(K.root, label('4 above, 4 below', { size: 0.72, color: '#d8fbff', border: PAL.cyan }));
      const flag = new THREE.Group(); K.root.add(flag);
      flag.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), mat(0x9aa3c7, { metal: 0.6 }))); flag.children[0].position.y = 1.5;
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), glowMat(PAL.amber, 1.1, { side: THREE.DoubleSide })); cloth.position.set(0.82, 2.4, 0); flag.add(cloth);
      flag.position.set(A[0].x - 0.3, A[0].top, -0.6);
      const lFlag = place(K.root, label('Feb season', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), A[0].x + 0.6, A[0].top + 4.0, -0.6);
      const plus = Array.from({ length: 8 }, () => place(K.root, label('+1', { size: 0.55, color: '#e6ffd6', bg: null, font: MONO })));
      return { L, ps, A, B, fTop, fNb, lTop, lMe, lNb, flag, lFlag, plus, cloth,
        tTop: K.say('who is in the top ten'), tMe: K.say('what is one player\'s rank'), tNb: K.say('who sits four places above and below them'), tM: K.say('Every month brings a new contest'), tS: K.say('The scale: five million daily active users') };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 1, p), lerp(14, 12.5, p), lerp(39, 36, p)], [lerp(0, 1.5, p), lerp(8.6, 8.2, p), 0], 36);
      K.fx.dof(0.5, 0.22, 2.2);
      // 实时加分：随机小跳 +1
      s.L.steps.forEach((st, i) => {
        const ph = (lt * 0.55 + rnd(i * 7)) % 2.2, j = ph < 0.45 ? hop(ph / 0.45) * 0.5 : 0;
        const me = st.p === 361, lit = (st.p <= 9 && lt > s.tTop) || (st.p >= 357 && lt > s.tNb) || (me && lt > s.tMe);
        s.ps[i].at(st.x, st.top + j, st.z + 0.1).face(0).show(1);
        if (me) s.ps[i].tint(C.me, 0.35 + 0.4 * pulse(lt, s.tMe, s.tMe + 2.5, 0.3));
        st.c.edge(st.tier || (st.p <= 9 && lt > s.tTop ? PAL.amber : me && lt > s.tMe ? PAL.cyan : PAL.cyan), lit ? (st.tier ? 2.4 : 1.8) : (st.tier ? 2.0 : 0.9));
      });
      s.plus.forEach((pl, k) => {
        const i = Math.floor(rnd(k * 5 + Math.floor((lt + k * 0.37) / 1.3)) * s.L.steps.length), st = s.L.steps[i], ph = ((lt + k * 0.37) % 1.3) / 1.3;
        pl.g.position.set(st.x, st.top + 1.3 + ph * 1.0, st.z); pl.show(pulse(ph, 0, 1, 0.25) * 0.9);
      });
      s.fTop.grow(eOut(P(lt, s.tTop - 0.3, s.tTop + 0.6)), s.A[0].x - 0.8); s.fTop.g.position.y = s.A[9].top - 1.0; s.fTop.g.position.z = 0;
      s.fNb.grow(eOut(P(lt, s.tNb - 0.3, s.tNb + 0.6)), s.B[0].x - 0.8); s.fNb.g.position.y = s.B[8].top - 1.0; s.fNb.g.position.z = 0;
      s.lTop.g.position.set((s.A[0].x + s.A[9].x) / 2, s.A[0].top + 2.4, 0); s.lTop.show(eOut(P(lt, s.tTop, s.tTop + 0.5)));
      const me = s.B[4]; s.lMe.g.position.set(me.x, me.top - 1.6, me.z + 1.6); s.lMe.show(eOut(P(lt, s.tMe, s.tMe + 0.5)));
      s.lNb.g.position.set((s.B[0].x + s.B[8].x) / 2, s.B[0].top + 2.2, 0); s.lNb.show(eOut(P(lt, s.tNb + 0.2, s.tNb + 0.7)));
      const fk = eBack(P(lt, s.tM - 0.2, s.tM + 0.6)); s.flag.visible = fk > 0.01; s.flag.scale.setScalar(Math.max(0.01, fk)); s.cloth.rotation.y = Math.sin(lt * 2.4) * 0.25;
      s.lFlag.show(eOut(P(lt, s.tM + 0.2, s.tM + 0.7)));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a = eOut(P(lt, s.tS - 0.2, s.tS + 0.4)) * out;
      H.card(1330, 190, 530, { tag: 'SCALE', title: '5M daily users', lines: [['25M monthly · ~10 games/day', H.COL.mute], ['Scores show up in real time', H.COL.mute]], color: H.COL.cyan, a, size: 23 });
    },
    cues: (K, s) => [[s.tTop, 'select', 0.6], [s.tMe, 'pop', 0.6], [s.tNb, 'select', 0.6], [s.tM, 'chime', 0.5]],
  },

  // ───────── 首领一：伪造高分 ─────────
  cheat: {
    mood: 'boss', stage: 'Boss Fight · Fake Score',
    build(K) {
      place(K.root, island({ r: 6, seed: 41, top: 0x3b4f72, deco: false }), -13, 0, 7);
      place(K.root, island({ r: 6.5, seed: 42, top: 0x3d3b6e }), 0, 0, -6);
      place(K.root, island({ r: 9, seed: 43, tiles: true }), 14, 0, 3);
      const ph = place(K.root, phone(), -13.5, Y, 7.5); ph.g.rotation.y = 0.45;
      const sv = place(K.root, gameServer(), 0, Y, -6.5);
      const lSv = place(K.root, label('Game server', { size: 0.66, color: '#e0e1ff', border: PAL.indigo }), 0, Y - 0.3, -2.4);
      const lPh = place(K.root, label('Client', { size: 0.62, color: '#cfe9ff' }), -13.5, Y - 0.2, 10.6);
      const L = ladder(K.root, [0, 1, 2, 3, 4], { x0: 10, z0: 3, dx: 1.9, h0: 5.6, dy: 0.7, w: 1.8, d: 2.4 });
      const names = ['ace 52', 'bolt 47', 'cleo 44', 'mary1934 41', 'dash 39'];
      const ps = L.steps.map((st, i) => player(K.root, names[i], i === 3 ? C.me : i < 3 ? TIER[i] : PAL.indigo, { size: 0.5 }));
      const lb = place(K.root, label('Leaderboard service', { size: 0.66, color: '#ffe0f4', border: PAL.pink }), 13.8, Y - 0.3, 7.6);
      // 直连路线（坏）：手机 → 榜首；HTTPS 管道包着它
      const top = L.steps[0];
      const pBad = beam([[-13, Y + 4.6, 7.5], [-8, Y + 9, 6], [2, Y + 10, 5], [top.x, top.top + 1.8, 3]], { color: PAL.pink, r: 0.07, k: 1.3 });
      K.root.add(pBad.g);
      const tube = new THREE.Group(); K.root.add(tube);
      const mid = pBad.at(0.42), mid2 = pBad.at(0.62);
      const tubeLen = mid.distanceTo(mid2);
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, tubeLen, 32, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xbfd8ff, transparent: true, opacity: 0.16, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
      tube.add(glass); const tr1 = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.06, 8, 40), glowMat(PAL.amber, 1.8)); tr1.position.y = tubeLen / 2; tr1.rotation.x = Math.PI / 2; tube.add(tr1);
      const tr2 = tr1.clone(); tr2.position.y = -tubeLen / 2; tube.add(tr2);
      tube.position.copy(mid.clone().add(mid2).multiplyScalar(0.5)); tube.quaternion.setFromUnitVectors(V(0, 1, 0), mid2.clone().sub(mid).normalize());
      const lTube = place(K.root, label('HTTPS encrypted', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), tube.position.x, tube.position.y + 1.6, tube.position.z);
      const fake = place(K.root, bit({ color: C.fake, scale: 1.15 }));
      const lFake = place(K.root, label('score: 990000 (illustrative)', { size: 0.58, color: '#ffd6f1', bg: 'rgba(70,14,60,0.88)', border: PAL.pink, font: MONO }));
      const boom = place(K.root, burst({ color: PAL.pink, n: 30, spread: 3, up: 3 }));
      const shield = place(K.root, ring(5.2, { color: PAL.lime, w: 0.14, k: 1.8 }), 13.8, Y + 0.05, 3);
      const lShield = place(K.root, label('Server scores only', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 18.5, Y + 1.0, 6.5);
      // 正确路线：手机 → 游戏服务器 → 排行榜
      const pA = beam([[-13, Y + 2.2, 8], [-8, Y + 4, 2], [-2.6, Y + 3, -5.6]], { color: PAL.cyan, r: 0.07, k: 1.2 });
      const pB = beam([[2.6, Y + 3, -5.6], [8, Y + 6, -2], [L.steps[3].x, L.steps[3].top + 1.6, 3]], { color: PAL.lime, r: 0.07, k: 1.2 });
      K.root.add(pA.g, pB.g);
      const pkA = place(K.root, packet(PAL.cyan, 0.55)), lpkA = place(K.root, label('Match over', { size: 0.55, color: '#d8fbff', bg: 'rgba(10,30,50,0.85)' }));
      const pkB = [0, 1, 2].map(() => place(K.root, packet(PAL.lime, 0.55)));
      const lpkB = [0, 1, 2].map((i) => place(K.root, label(i ? 'm7 · retry' : 'm7 · +1', { size: 0.55, color: i ? '#ffe7b0' : '#e6ffd6', bg: 'rgba(14,16,44,0.85)', font: MONO })));
      const ok = place(K.root, label('✓ Win verified', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 0, Y + 6.6, -4.2);
      const dup = place(K.root, label('Duplicate · ignored', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }));
      const t = {
        tD: K.say('If clients report their own scores'), tF: K.say('a player just edits the request'), tH: K.say('HTTPS won\'t save you'), tX: K.say('Fight back'), tS: K.say('scores come only from the game server'),
        tV: K.say('It verifies the win first'), tAdd: K.say('then updates the board'), tId: K.say('Each result carries a unique event ID'), tR: K.say('so a retry'), tOne: K.say('still counts once'),
      };
      t.fArr = t.tH + 1.6; // 假分数到达榜首
      return { ph, sv, lSv, lPh, L, ps, lb, pBad, tube, lTube, fake, lFake, boom, shield, lShield, pA, pB, pkA, lpkA, pkB, lpkB, ok, dup, ...t };
    },
    update(s, lt, d, K) {
      const bad = lt < s.tX + 0.6;
      K.fx.mood(0xff2244, 0.5 * (1 - P(lt, s.tX, s.tX + 1.6)));
      const k1 = eIO(P(lt, s.tX - 0.4, s.tX + 1.4));
      K.cam.set([lerp(1, 4, k1), lerp(18, 16, k1), lerp(37, 34, k1)], [lerp(1, 3, k1), lerp(5, 4.4, k1), lerp(2, 0.5, k1)], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      K.cam.shake(0.25 * pulse(lt, s.fArr, s.fArr + 0.8, 0.15));
      s.sv.blink(lt); s.sv.load(0.8);
      setGlow(s.ph.btn.material, PAL.lime, 1.0 + 0.5 * Math.sin(lt * 4) ** 2);
      // ── 假分数：沿直连路线飞向榜首 ──
      s.pBad.flow(lt * 0.9).draw(eOut(P(lt, s.tD - 0.2, s.tD + 0.9))).color(lt > s.tX ? PAL.red : PAL.pink, 1.3).alpha(1 - P(lt, s.tX + 0.2, s.tX + 0.7));
      const tubeA = eOut(P(lt, s.tH - 0.6, s.tH)) * (1 - P(lt, s.tX + 0.2, s.tX + 0.7));
      s.tube.visible = tubeA > 0.02; s.tube.scale.setScalar(Math.max(0.01, tubeA)); s.lTube.show(tubeA);
      const top = s.L.steps[0];
      let knocked = 0;
      if (lt > s.tF && lt < s.tX + 0.3) {
        const u = P(lt, s.tF + 0.3, s.fArr);
        if (u < 1) { const pp = s.pBad.at(u), q = s.pBad.at(Math.min(1, u + 0.01)); s.fake.at(pp.x, pp.y - 0.4, pp.z).look(q.x, q.z).tint(C.fake, 0.5).show(eBack(P(lt, s.tF, s.tF + 0.3))); }
        else { const k = lt - s.fArr; s.fake.at(top.x, top.top + hop(P(k, 0, 0.4)) * 0.6, top.z).face(0).tint(C.fake, 0.6).squash(k < 0.1 ? 0.75 : 1).show(1); knocked = eOut(P(k, 0, 0.8)); }
        s.lFake.g.position.copy(s.fake.g.position).y += 1.8; s.lFake.set(u < 1 ? 'score: 990000 (illustrative)' : '990000 · #1?!'); s.lFake.show(1);
      } else { s.fake.show(0); s.lFake.show(0); }
      s.boom.at(top.x, top.top + 0.6, top.z).play(P(lt, s.tX + 0.2, s.tX + 1.2));
      // ── 正确路线 ──
      s.pA.flow(lt * 0.9).draw(eOut(P(lt, s.tS - 0.3, s.tS + 0.7)));
      s.pB.flow(lt * 0.9).draw(eOut(P(lt, s.tAdd - 0.5, s.tAdd + 0.3)));
      const ka = P(lt, s.tS + 0.2, s.tV); s.pkA.show(ka > 0 && ka < 1 ? 1 : 0); if (ka > 0 && ka < 1) { const pp = s.pA.at(ka); s.pkA.at(pp.x, pp.y + 0.3, pp.z); s.lpkA.g.position.set(pp.x, pp.y + 1.5, pp.z); }
      s.lpkA.show(ka > 0 && ka < 1 ? 1 : 0);
      const ver = pulse(lt, s.tV - 0.1, s.tAdd + 0.2, 0.2);
      s.sv.scan.position.y = 0.4 + ((lt * 2.2) % 1) * 5; s.sv.scan.visible = ver > 0.02; s.sv.scan.scale.setScalar(0.6 + 0.4 * ver);
      s.ok.show(pulse(lt, s.tV + 0.5, s.tAdd + 1.2, 0.25));
      const arrive = [s.tAdd + 0.9, s.tR + 0.5, s.tR + 1.2], go = [s.tAdd - 0.2, s.tR - 0.4, s.tR + 0.3];
      let dupA = 0, dupP = null;
      s.pkB.forEach((pk, i) => {
        const k = P(lt, go[i], arrive[i]), l = s.lpkB[i];
        if (lt < go[i]) { pk.show(0); l.show(0); return; }
        if (k < 1) { const pp = s.pB.at(k); pk.at(pp.x, pp.y + 0.3, pp.z).show(1); l.g.position.set(pp.x, pp.y + 1.5, pp.z); l.set(i ? 'm7 · retry' : (lt > s.tId ? 'm7 · +1' : '+1')); l.show(1); return; }
        const kk = lt - arrive[i]; const end = s.pB.at(1);
        if (i === 0) { pk.at(end.x, end.y + 0.3 - kk * 2, end.z).show(1 - P(kk, 0, 0.3)); l.show(0); return; }
        // 重发：被去重弹开
        const bx = end.x - eOut(P(kk, 0, 0.7)) * 2.4, by = end.y + 0.3 + hop(P(kk, 0, 0.7)) * 1.4 - Math.max(0, kk - 0.7) * 3;
        pk.at(bx, by, end.z + eOut(P(kk, 0, 0.7)) * 1.2).color(PAL.amber).show(1 - P(kk, 0.6, 1.0)); l.show(0);
        if (kk < 1.6) { dupA = Math.max(dupA, pulse(kk, 0, 1.6, 0.2)); dupP = end; }
      });
      if (dupP) s.dup.g.position.set(dupP.x + 2.2, dupP.y + 2.6, dupP.z); s.dup.show(dupA);
      const sh = eBack(P(lt, s.tX + 0.4, s.tX + 1.2)); s.shield.show(sh); s.lShield.show(pulse(lt, s.tX + 0.8, s.tS + 1.5, 0.3));
      // ── 榜上的玩家 ──
      const mary = lt > s.tAdd + 0.9 ? 42 : 41;
      s.L.steps.forEach((st, i) => {
        const P1 = s.ps[i];
        if (i === 0 && knocked > 0 && lt < s.tX + 0.6) { // 榜首被挤下去
          P1.put(st.x + knocked * 3, st.top + hop(knocked) * 2 - knocked * knocked * 2.5, st.z + knocked * 2.5, { a: 1 - P(knocked, 0.6, 1), col: C.bad, ei: 0.5, tag: 'ace 52', ly: 1.5 }); return;
        }
        if (i === 0 && lt >= s.tX + 0.6) { const k = eOut(P(lt, s.tX + 0.6, s.tX + 1.4)); P1.put(st.x, st.top + (1 - k) * 2, st.z, { a: k, col: TIER[0], tag: 'ace 52' }); return; }
        const tag = i === 3 ? `mary1934 ${mary}` : null;
        const pop = i === 3 ? pulse(lt, s.tAdd + 0.9, s.tAdd + 2.4, 0.2) : 0;
        P1.put(st.x, st.top + hop(P(lt, s.tAdd + 0.9, s.tAdd + 1.3)) * (i === 3 ? 0.6 : 0), st.z, { col: i === 3 ? (pop > 0.1 ? C.ok : C.me) : i < 3 ? TIER[i] : PAL.indigo, ei: 0.32 + pop * 0.3, tag, tagCol: pop > 0.1 ? '#e6ffd6' : null });
      });
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a1 = pulse(lt, s.tH + 0.2, s.tX + 0.4, 0.3);
      H.card(1330, 200, 530, { tag: 'HTTPS ≠ TRUST', title: 'It encrypts a fake', lines: [['Protects the trip,', H.COL.mute], ['not the truth of the content', H.COL.mute]], color: H.COL.red, a: a1, size: 23 });
      const a2 = pulse(lt, s.tId - 0.2, s.tOne + 0.7, 0.3) * out;
      H.card(1330, 200, 530, { tag: 'IDEMPOTENT', title: 'One match counts once', lines: [['Event ID m7 (illustrative)', H.COL.mute], ['Any retries: still only +1', H.COL.mute]], color: H.COL.lime, a: a2, size: 23 });
    },
  },

  // ───────── 第一次尝试：关系数据库 ─────────
  sql: {
    mood: 'calm', stage: 'First Try · SQL Database',
    build(K) {
      place(K.root, island({ r: 14, seed: 51, tiles: true }), 0, 0, 4);
      // 一张很长的表：栈桥延伸进雾里
      const N = 64, sp = 1.0, z0 = 9;
      const pier = mesh(new RoundedBoxGeometry(8, 0.5, N * sp + 2, 2, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.5 })); pier.position.set(0, Y + 0.05, z0 - (N * sp) / 2 + 0.5); K.root.add(pier);
      const rows = [], scores = [];
      for (let i = 0; i < N; i++) {
        const sc = Math.round(8 + rnd(i * 11 + 3) * 90); scores.push(sc);
        const g = new THREE.Group(); place(K.root, g, 0, Y + 0.32, z0 - i * sp);
        const r = mesh(new RoundedBoxGeometry(7.2, 0.24, 0.72, 2, 0.08), mat(0x34366e, { rough: 0.5 })); g.add(r);
        const bm = glowMat(PAL.cyan, 1.0); const bar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.14, 0.4), bm); bar.scale.x = (sc / 100) * 4.2; bar.position.set(-0.9 + bar.scale.x / 2, 0.18, 0); g.add(bar);
        const id = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.36), glowMat(0x9aa3c7, 0.6)); id.position.set(-2.6, 0.16, 0); g.add(id);
        rows.push({ g, bm, sc });
      }
      const me = 5; scores[me] = 41; rows[me].sc = 41; rows[me].g.children[1].scale.x = 0.41 * 4.2; rows[me].g.children[1].position.x = -0.9 + 0.41 * 4.2 / 2;
      const top10 = rows.map((r, i) => [r.sc, i]).sort((a, b) => b[0] - a[0]).slice(0, 10).map((x) => x[1]);
      const hdr = place(K.root, label('leaderboard table · user_id | score', { size: 0.6, color: '#cfe9ff', font: MONO }), 0, Y + 1.3, z0 + 1.6);
      const lMe = place(K.root, label('mary1934 · 41 → rank?', { size: 0.6, color: '#d8fbff', bg: 'rgba(10,40,60,0.88)', border: PAL.cyan }), 0, Y + 1.8, z0 - me * sp);
      const scan = new THREE.Group(); K.root.add(scan);
      const sb = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.1, 0.1), glowMat(PAL.amber, 2.2)); sb.position.y = 0.6; scan.add(sb);
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 1.4), glowMat(PAL.amber, 0.5, { opacity: 0.18, additive: true, side: THREE.DoubleSide })); sw.position.y = 0.9; scan.add(sw);
      const lCnt = place(K.root, label('Higher than her: 0', { size: 0.66, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }));
      const lIdx = place(K.root, label('Indexed · top 10 is fast', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 6.5, Y + 2.2, 4);
      const t = { tIdx: K.say('Index the score column'), tTop: K.say('the top ten is still fast'), tAsk: K.say('But to find one player\'s rank'), tCnt: K.say('you have to count everyone'), tMany: K.say('With more players'), tExp: K.say('every lookup gets expensive') };
      return { rows, scores, top10, me, z0, sp, N, hdr, lMe, scan, lCnt, lIdx, ...t };
    },
    update(s, lt, d, K) {
      const pull = eIO(P(lt, s.tCnt + 0.5, s.tMany + 1.2));
      K.cam.set([lerp(9, 12, pull), lerp(9, 17, pull), lerp(19, 22, pull)], [lerp(0, 0, pull), Y, lerp(3, -14, pull)], lerp(36, 40, pull));
      K.fx.dof(0.5, lerp(0.2, 0.12, pull), 2.0);
      const vs = 2.6; // 扫描速度（行/秒，玩家一多后加速）
      const sStart = s.tCnt - 0.2;
      const scanned = lt < sStart ? -1 : Math.min(s.N - 1, (lt - sStart) * vs + Math.max(0, lt - s.tMany) * vs * 3 * 0.5 * Math.max(0, lt - s.tMany));
      let cnt = 0;
      s.rows.forEach((r, i) => {
        const isTop = s.top10.indexOf(i), tp = s.tTop - 0.3 + isTop * 0.12;
        const up = isTop >= 0 ? pulse(lt, tp, s.tAsk + 0.2, 0.25) : 0;
        r.g.position.y = Y + 0.32 + up * 0.5;
        const passed = i <= scanned, higher = r.sc > 41;
        if (passed && higher) cnt++;
        const flash = passed && higher ? 1 : 0;
        if (i === s.me) setGlow(r.bm, PAL.cyan, 1.6 + 1.2 * pulse(lt, s.tAsk, d, 0.3));
        else setGlow(r.bm, up > 0.1 ? PAL.amber : flash ? PAL.amber : PAL.cyan, up > 0.1 ? 2.2 : flash ? 1.4 : 0.9);
      });
      const sz = s.z0 - Math.max(0, scanned) * s.sp;
      s.scan.position.set(0, Y + 0.2, sz); s.scan.visible = lt > sStart && lt < d - 0.2;
      s.lCnt.g.position.set(-5.2, Y + 1.8, sz); s.lCnt.set(`Higher than her: ${cnt}${scanned >= s.N - 1 ? ' …' : ''}`); s.lCnt.show(lt > sStart ? 1 : 0);
      s.lMe.show(eOut(P(lt, s.tAsk - 0.2, s.tAsk + 0.4)));
      s.hdr.show(1 - P(lt, s.tAsk - 0.4, s.tAsk));
      s.lIdx.show(pulse(lt, s.tTop - 0.2, s.tAsk, 0.3));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tExp - 0.3, s.tExp + 0.3)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 330, 530, { tag: 'COST', title: 'Rank = count them all', lines: [['Count every higher score', H.COL.mute], ['More players, costlier', H.COL.red]], color: H.COL.red, a, size: 23 });
    },
  },

  // ───────── 装备：有序集合（哈希表 + 跳表） ─────────
  zset: {
    mood: 'action', stage: 'Gear · Redis Sorted Set',
    build(K) {
      place(K.root, island({ r: 16, seed: 61, tiles: true }), 0, 0, 0);
      const N = 16, x0 = -11.6, dx = 1.55, z = 1.5;
      const lvl = (i) => (i % 8 === 0 ? 4 : i % 4 === 0 ? 3 : i % 2 === 0 ? 2 : 1);
      const yL = (l) => Y + 0.45 + l * 1.25;
      const cubes = [], links = [];
      for (let i = 0; i < N; i++) for (let l = 0; l < lvl(i); l++) {
        const m = new THREE.MeshPhysicalMaterial({ color: l ? 0x4a3f8e : 0x2f5d8a, emissive: l ? PAL.indigo : PAL.cyan, emissiveIntensity: 0.25, roughness: 0.3, clearcoat: 1 });
        const c = mesh(new RoundedBoxGeometry(0.9, 0.7, 0.9, 2, 0.12), m); c.position.set(x0 + i * dx, yL(l), z); K.root.add(c); cubes.push({ c, m, i, l });
      }
      for (let l = 0; l < 4; l++) {
        const idx = Array.from({ length: N }, (_, i) => i).filter((i) => lvl(i) > l);
        for (let k = 0; k < idx.length - 1; k++) {
          const a = idx[k], b = idx[k + 1], len = (b - a) * dx - 0.9;
          const bar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.07), glowMat(l ? PAL.indigo : PAL.cyan, 1.3)); bar.position.set(x0 + (a + b) / 2 * dx, yL(l), z); K.root.add(bar); links.push({ bar, l });
        }
      }
      const lv = [0, 1, 2, 3].map((l) => place(K.root, label(l ? `Index ${l}` : 'Sorted list', { size: 0.52, color: l ? '#dcdaff' : '#cfe9ff', bg: null }), x0 - 1.9, yL(l), z));
      const T = 11; const tgt = place(K.root, ring(0.9, { color: PAL.amber, w: 0.1, k: 2 }), x0 + T * dx, Y + 0.05, z);
      const lT = place(K.root, label('Target', { size: 0.55, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), x0 + T * dx, Y - 0.2, z + 1.4);
      const slow = place(K.root, bit({ color: PAL.cyan, scale: 0.8 })), fast = place(K.root, bit({ color: PAL.lime, scale: 0.8 }));
      const lSlow = place(K.root, label('Step by step', { size: 0.5, color: '#cfe9ff', bg: 'rgba(10,30,50,0.8)' })), lFast = place(K.root, label('Big leaps first', { size: 0.5, color: '#e6ffd6', bg: 'rgba(20,60,20,0.8)' }));
      // 哈希表：前方的抽屉柜
      const cab = new THREE.Group(); place(K.root, cab, 8.5, Y, 9.5); cab.rotation.y = -0.35;
      cab.add(mesh(new RoundedBoxGeometry(4.2, 2.6, 1.4, 3, 0.15), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.7 }))); cab.children[0].position.y = 1.3;
      const drawers = [];
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) { const dm = glowMat(PAL.pink, 0.9); const dr = mesh(new RoundedBoxGeometry(1.15, 0.95, 0.3, 2, 0.08), dm); dr.position.set(-1.3 + c * 1.3, 0.75 + r * 1.1, 0.62); cab.add(dr); drawers.push({ dr, dm }); }
      const lCab = place(K.root, label('Hash table · player → score', { size: 0.58, color: '#ffe0f4', border: PAL.pink }), 8.5, Y + 3.6, 9.5);
      const lVal = place(K.root, label('mary1934 → 41', { size: 0.6, color: '#ffe0f4', bg: 'rgba(70,14,60,0.9)', border: PAL.pink, font: MONO }), 8.6, Y + 2.0, 11.6);
      const lZ = place(K.root, label('Sorted set = hash + skip list', { size: 0.66, color: '#ffe0f4', border: PAL.pink }), 4.5, Y + 2.6, 5);
      const t = { tH: K.say('A hash table maps each player'), tS: K.say('A skip list adds'), tL: K.say('sparse index layers'), tJ: K.say('Take big leaps first'), tW: K.say('then small steps'), tB: K.say('In the book\'s example') };
      t.race = t.tJ - 0.6;
      // 快的路线：[时刻, 节点, 层]
      const r0 = t.race; t.fastK = [[r0, 0, 3], [r0 + 1.1, 8, 3], [r0 + 1.5, 8, 1], [r0 + 2.1, 10, 1], [r0 + 2.5, 10, 0], [r0 + 3.0, 11, 0]];
      return { cubes, links, lv, tgt, lT, slow, fast, lSlow, lFast, cab, drawers, lCab, lVal, lZ, x0, dx, z, yL, T, lvl, ...t };
    },
    update(s, lt, d, K) {
      const kc = eIO(P(lt, s.tH + 2.0, s.tS + 0.5));
      K.cam.set([lerp(12, 2, kc), lerp(9, 11, kc), lerp(26, 25, kc)], [lerp(6, -1, kc), lerp(2.5, 3.6, kc), lerp(8, 1.5, kc)], 38);
      K.fx.dof(0.5, 0.2, 2.2);
      // 层级依次升起
      s.cubes.forEach(({ c, m, i, l }) => {
        const k = l === 0 ? 1 : eBack(P(lt, s.tL - 0.3 + l * 0.35, s.tL + 0.2 + l * 0.35));
        c.visible = k > 0.02; c.scale.setScalar(Math.max(0.01, k));
        m.emissiveIntensity = 0.22 + (i === s.T && l === 0 ? 0.5 * pulse(lt, s.race + 3.0, d, 0.3) : 0);
      });
      s.links.forEach(({ bar, l }) => { const k = l === 0 ? 1 : P(lt, s.tL + l * 0.35, s.tL + 0.4 + l * 0.35); bar.visible = k > 0.02; bar.scale.x = Math.max(0.01, k); });
      s.lv.forEach((L, l) => L.show(l === 0 ? eOut(P(lt, s.tS - 0.2, s.tS + 0.4)) : eOut(P(lt, s.tL + l * 0.35, s.tL + 0.4 + l * 0.35))));
      s.tgt.show(eOut(P(lt, s.race - 0.6, s.race))); s.lT.show(eOut(P(lt, s.race - 0.6, s.race)) * (1 - P(lt, s.race + 3.2, s.race + 3.6)));
      const X = (i) => s.x0 + i * s.dx;
      // 慢：底层逐个走（每步 0.55 秒）
      if (lt > s.race - 0.3) {
        const k = Math.max(0, lt - s.race), f = Math.min(s.T, k / 0.55), i0 = Math.floor(f), u = f - i0;
        const x = lerp(X(i0), X(Math.min(s.T, i0 + 1)), eIO(u));
        s.slow.at(x, s.yL(0) + 0.35 + hop(u) * 0.6 * (f < s.T ? 1 : 0), s.z + 0.3).face(Math.PI / 2).show(eBack(P(lt, s.race - 0.3, s.race))).tint(f >= s.T ? C.ok : PAL.cyan);
        s.lSlow.g.position.set(x, s.yL(0) - 0.9, s.z + 1.2); s.lSlow.set(f >= s.T ? `List · ${s.T} steps` : `List · ${Math.floor(f)} steps`); s.lSlow.show(1);
      } else { s.slow.show(0); s.lSlow.show(0); }
      if (lt > s.race - 0.3) {
        const K2 = s.fastK; let x = X(0), y = s.yL(3), hp = 0, steps = 0;
        for (let j = 0; j < K2.length - 1; j++) {
          const [t0, n0, l0] = K2[j], [t1, n1, l1] = K2[j + 1];
          if (lt >= t0) { const u = eIO(P(lt, t0, t1)); x = lerp(X(n0), X(n1), u); y = lerp(s.yL(l0), s.yL(l1), u); hp = n1 !== n0 ? hop(P(lt, t0, t1)) * 1.2 : 0; if (n1 !== n0 && lt >= t1) steps++; }
        }
        const done = lt >= K2[K2.length - 1][0];
        s.fast.at(x, y + 0.35 + hp, s.z - 0.3).face(Math.PI / 2).show(eBack(P(lt, s.race - 0.3, s.race))).tint(C.ok, done ? 0.6 : 0.35);
        s.lFast.g.position.set(x, y + 1.7 + hp, s.z); s.lFast.set(done ? `Skip list · ${steps} jumps` : lt > s.tW ? 'Then small steps' : 'Big leaps first'); s.lFast.show(1);
      } else { s.fast.show(0); s.lFast.show(0); }
      // 哈希表
      const kd = pulse(lt, s.tH - 0.2, s.tS + 0.6, 0.3);
      s.drawers.forEach(({ dr, dm }, i) => { const on = i === 4; dr.position.z = 0.62 + (on ? kd * 0.7 : 0); setGlow(dm, PAL.pink, on ? 0.9 + kd * 1.4 : 0.8); });
      s.lCab.show(eOut(P(lt, 0.6, 1.2)) * (1 - P(lt, s.tS + 1.5, s.tS + 2.2))); s.lVal.show(kd);
      s.lZ.show(pulse(lt, 2.7, s.tH - 0.1, 0.3));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tB - 0.2, s.tB + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 330, 530, { tag: 'BOOK EXAMPLE', title: 'Find 1 in 64 nodes', lines: [['Linked list: 62 steps', H.COL.cyan], ['Skip list: about 11 steps', H.COL.lime], ['Scene shows a 16-node model', H.COL.mute]], color: H.COL.pink, a, size: 23 });
    },
  },

  // ───────── 一条 ZINCRBY：名次自己移动 ─────────
  move: {
    portrait: { hud: [1320, 320, 1870, 495] },
    mood: 'action', stage: 'Skill · ZINCRBY +1',
    build(K) {
      place(K.root, island({ r: 13, seed: 71, tiles: true }), 0, 0, 0);
      const L = ladder(K.root, [0, 1, 2, 3, 4, 5], { x0: -6.2, z0: 0, dx: 2.5, h0: 6.0, dy: 0.75, w: 2.3, d: 2.8, tiers: false });
      const ppl = [['jo', 44], ['kate', 43], ['nick', 41], ['mary1934', 41], ['dan', 40], ['eve', 39]];
      const ps = ppl.map(([n], i) => player(K.root, n, n === 'mary1934' ? C.me : [PAL.indigo, PAL.pink, PAL.amber, 0, PAL.lime, PAL.indigo][i], { scale: 1.2, size: 0.58 }));
      const cmd = place(K.root, packet(PAL.lime, 0.6)), lCmd = place(K.root, label('ZINCRBY +1', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime, font: MONO }));
      const fx = place(K.root, burst({ color: PAL.lime, n: 22, spread: 1.6, up: 2 }));
      const lUp = place(K.root, label('↑ Up one place', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }));
      const lDn = place(K.root, label('↓ Shifts down', { size: 0.58, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }));
      const trail = beam([[0, 0, 0], [0, 1, 0]], { color: PAL.lime, r: 0.05 }); // 占位，不显示
      trail.draw(0);
      const t = { t0: K.say('ZINCRBY'), tAdd: K.say('one point for mary1934'), tMv: K.say('She follows the index'), tPass: K.say('passes the player ahead'), tUp: K.say('moves up one place'), tRest: K.say('Everyone else shifts automatically'), tNo: K.say('No re-sorting needed') };
      return { L, ppl, ps, cmd, lCmd, fx, lUp, lDn, ...t };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(5, 8, p), lerp(9.5, 8.5, p), lerp(19.5, 17.5, p)], [lerp(2.6, 3.2, p), 4.2, 0], 40);
      K.fx.dof(0.52, 0.22, 2.2);
      const st = s.L.steps;
      const hit = s.tAdd + 0.6, jump0 = s.tPass - 0.2, jump1 = s.tUp + 0.3;
      // 指令包飞向 mary
      const kc = P(lt, s.t0 - 0.2, hit);
      const m3 = st[3];
      if (kc > 0 && kc < 1) { const x = lerp(-12, m3.x, eIO(kc)), y = lerp(9, m3.top + 1.0, eIO(kc)) + hop(kc) * 2; s.cmd.at(x, y, 1.5 * (1 - kc)).show(1); s.lCmd.g.position.set(x, y + 1.1, 1.5 * (1 - kc)); s.lCmd.show(1); }
      else { s.cmd.show(0); s.lCmd.show(0); }
      s.fx.at(m3.x, m3.top + 0.8, 0).play(P(lt, hit, hit + 0.9));
      const score = lt > hit ? 42 : 41;
      // mary：从第 3 级跳到第 2 级；nick：第 2 级退到第 3 级
      const km = eIO(P(lt, jump0, jump1)), kn = eIO(P(lt, s.tRest - 0.5, s.tRest + 0.3));
      const mx = lerp(st[3].x, st[2].x, km), my = lerp(st[3].top, st[2].top, km) + hop(P(lt, jump0, jump1)) * 2.4;
      const nx = lerp(st[2].x, st[3].x, kn), ny = lerp(st[2].top, st[3].top, kn) + hop(P(lt, s.tRest - 0.5, s.tRest + 0.3)) * 0.8;
      // nick 先往后让（z 方向）
      const nz = -1.0 * pulse(lt, jump0 - 0.1, s.tRest + 0.3, 0.3);
      s.ppl.forEach(([n, sc0], i) => {
        const P1 = s.ps[i];
        if (n === 'mary1934') { const glow = pulse(lt, hit, d, 0.3); P1.put(mx, my, 0.2, { col: glow > 0.1 ? C.ok : C.me, ei: 0.32 + 0.3 * glow, tag: `mary1934 ${score}`, tagCol: glow > 0.1 ? '#e6ffd6' : null, ly: 1.6 }); return; }
        if (n === 'nick') { P1.put(nx, ny, nz + 0.2, { col: PAL.amber, tag: 'nick 41', ly: 1.6 }); return; }
        P1.put(st[i].x, st[i].top, 0.2, { tag: `${n} ${sc0}`, ly: 1.6 });
      });
      s.lUp.g.position.set(st[2].x, st[2].top - 1.3, 1.9); s.lUp.show(eOut(P(lt, jump1, jump1 + 0.4)) * (1 - P(lt, d - 0.8, d - 0.4)));
      s.lDn.g.position.set(st[3].x, st[3].top - 1.3, 1.9); s.lDn.show(eOut(P(lt, s.tRest + 0.2, s.tRest + 0.6)) * (1 - P(lt, d - 0.8, d - 0.4)));
      st.forEach((x, i) => x.c.edge(i === 2 && lt > jump1 ? PAL.lime : PAL.cyan, i === 2 && lt > jump1 ? 1.8 : 1.0));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.t0 - 0.2, s.t0 + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 330, 530, { tag: 'COMMAND', title: 'ZINCRBY', lines: [['leaderboard_feb_2021 1 mary1934', H.COL.lime], ['No re-sort · O(log N)', H.COL.mute]], color: H.COL.lime, a, size: 22 });
      H.txt('Scores are illustrative', 1840, 880, { size: 20, align: 'right', color: H.COL.dim, a: a * 0.9 });
    },
    cues: (K, s) => [[s.tAdd + 0.6, 'coin', 0.7], [s.tUp + 0.3, 'jump', 0.6], [s.tRest + 0.3, 'pop', 0.5]],
  },

  // ───────── 查询：前十、附近、位置 ≠ 名次 ─────────
  query: {
    mood: 'calm', stage: 'Mission 2 · Top 10 & Nearby',
    build(K) {
      place(K.root, island({ r: 21, seed: 81, tiles: true }), 0, -0.01, 0);
      const list = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 'gap', 355, 356, 357, 358, 359, 360, 361, 362, 363, 364, 365, 366, 367];
      const L = ladder(K.root, list, { x0: -17, z0: 0, dx: 1.45, h0: 8.6, dy: 0.24, w: 1.3, d: 2.2, gapW: 3.2, gapDrop: 1.2 });
      const ps = L.steps.map((st, i) => place(K.root, bit({ color: st.p === 361 ? C.me : st.p < 3 ? TIER[st.p] : [PAL.indigo, PAL.pink, PAL.lime][i % 3], scale: st.p === 361 ? 1.1 : 0.9 })));
      const A = L.steps.filter((s) => s.p <= 9), B = L.steps.filter((s) => s.p >= 357 && s.p <= 365), me = L.at(361);
      const fTop = place(K.root, frameBox(A[9].x - A[0].x + 1.6, A[0].top - A[9].top + 2.8, 2.8, PAL.amber));
      const fNb = place(K.root, frameBox(B[8].x - B[0].x + 1.6, B[0].top - B[8].top + 2.8, 2.8, PAL.cyan));
      const num = (p, col = '#cfe9ff') => place(K.root, label(`#${p}`, { size: 0.52, color: col, bg: 'rgba(10,12,36,0.8)', font: MONO }), L.at(p).x, Y - 0.25, 1.7);
      const nums = [num(0, '#ffe7b0'), num(9, '#ffe7b0'), num(357), num(361), num(365)];
      const lMe = place(K.root, label('mary1934', { size: 0.58, color: '#d8fbff', bg: 'rgba(10,40,60,0.88)', border: PAL.cyan, font: MONO }), me.x, me.top + 2.0, 0);
      const ping = place(K.root, packet(PAL.cyan, 0.45));
      const cmd = place(K.root, packet(PAL.amber, 0.5));
      const tie = [363, 364].map((p) => place(K.root, label('38 pts', { size: 0.52, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), L.at(p).x, L.at(p).top + 1.7, 0));
      const t = { t1: K.say('For the top ten'), tRd: K.say('read the positions directly'), t2: K.say('For nearby players'), tRk: K.say('ZREVRANK'), t361: K.say('Say it\'s three hundred sixty-one'), t3: K.say('Then fetch three fifty-seven'), tBoth: K.say('both ends included'), tTie: K.say('Careful: a position is not a rank'), tSame: K.say('Players with the same score') };
      return { L, ps, A, B, me, fTop, fNb, nums, lMe, ping, cmd, tie, ...t };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.t2 - 0.8, s.t2 + 1.0));
      K.cam.set([lerp(-8, 12, k), lerp(15, 11, k), lerp(32, 25, k)], [lerp(-7.5, 13, k), lerp(7.2, 3.4, k), 0], 36);
      K.fx.dof(0.5, 0.22, 2.2);
      // 读前十：琥珀色指令包从天而降，十个人依次亮起
      const kc = P(lt, s.t1 - 0.4, s.t1 + 0.5);
      s.cmd.at(lerp(-20, s.A[0].x, eOut(kc)), lerp(14, s.A[0].top + 1.6, eOut(kc)), 0).show(kc > 0 && kc < 1 ? 1 : 0);
      const readAt = (i) => s.t1 + 0.5 + i * 0.18;
      s.L.steps.forEach((st, i) => {
        const inA = st.p <= 9, inB = st.p >= 357 && st.p <= 365, me = st.p === 361;
        const rd = inA ? pulse(lt, readAt(st.p), readAt(st.p) + 0.5, 0.15) : 0;
        const nb = inB ? pulse(lt, s.t3 + (st.p - 357) * 0.1, s.t3 + (st.p - 357) * 0.1 + 0.5, 0.15) : 0;
        const tieJ = (st.p === 363 || st.p === 364) ? hop(((lt - s.tTie) * 1.6) % 1) * 0.3 * (lt > s.tTie ? 1 : 0) : 0;
        const b = s.ps[i]; b.at(st.x, st.top + hop(rd) * 0.6 + hop(nb) * 0.5 + tieJ, 0.1).face(0).show(1);
        if (inA && lt > readAt(st.p)) b.tint(st.tier || PAL.amber, 0.5); else if (me) b.tint(C.me, 0.35 + 0.4 * pulse(lt, s.t361, d, 0.3)); else if (!st.tier) b.tint([PAL.indigo, PAL.pink, PAL.lime][i % 3], 0.32); else b.tint(st.tier, 0.32);
        const lit = (inA && lt > readAt(st.p)) || (inB && lt > s.t3);
        st.c.edge(st.tier || (inA && lit ? PAL.amber : PAL.cyan), lit ? (st.tier ? 2.4 : 1.8) : (st.tier ? 2.0 : 0.9));
      });
      s.fTop.grow(eOut(P(lt, s.t1 + 0.4, s.tRd)), s.A[0].x - 0.8); s.fTop.g.position.y = s.A[9].top - 1.0; s.fTop.g.position.z = 0;
      s.fNb.grow(eOut(P(lt, s.t3, s.t3 + 1.0)), s.B[0].x - 0.8); s.fNb.g.position.y = s.B[8].top - 1.0; s.fNb.g.position.z = 0;
      // ZREVRANK：青色探针从榜首一路数下来
      const kp = P(lt, s.tRk, s.t361);
      if (kp > 0 && kp < 1) { const x = lerp(s.A[0].x, s.me.x, eIO(kp)), y = lerp(s.A[0].top, s.me.top, eIO(kp)) + 1.6 + hop(kp) * 2; s.ping.at(x, y, 0).show(1); } else s.ping.show(0);
      const [n0, n9, n357, n361, n365] = s.nums;
      n0.show(eOut(P(lt, s.t1, s.t1 + 0.5))); n9.show(eOut(P(lt, s.t1 + 0.3, s.t1 + 0.8)));
      n361.show(eOut(P(lt, s.t361, s.t361 + 0.5))); n361.set(lt > s.t361 + 0.8 ? '#361 (from 0)' : '#361');
      const bothK = pulse(lt, s.tBoth - 0.1, s.tBoth + 1.6, 0.2);
      n357.show(eOut(P(lt, s.t3, s.t3 + 0.5))).set('#357', bothK > 0.5 ? '#9dff6a' : '#cfe9ff'); n365.show(eOut(P(lt, s.t3 + 0.6, s.t3 + 1.1))).set('#365', bothK > 0.5 ? '#9dff6a' : '#cfe9ff');
      s.lMe.show(eOut(P(lt, s.t2, s.t2 + 0.5)));
      s.tie.forEach((l) => l.show(eOut(P(lt, s.tTie + 0.3, s.tTie + 0.8))));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a1 = pulse(lt, s.t1 - 0.2, s.t2 - 0.2, 0.3);
      H.card(1330, 330, 530, { tag: 'TOP 10', title: 'Top 10', lines: [['ZREVRANGE … 0 9 WITHSCORES', H.COL.amber], ['Sorted: read by position', H.COL.mute]], color: H.COL.amber, a: a1, size: 22 });
      const a2 = pulse(lt, s.tRk - 0.2, s.tTie - 0.1, 0.3);
      H.card(1330, 330, 530, { tag: 'AROUND ME', title: 'Me ± 4 neighbors', lines: [['ZREVRANK … mary1934 → 361', H.COL.cyan], ['ZREVRANGE … 357 365', H.COL.cyan], ['From 0 · both ends inclusive', H.COL.mute]], color: H.COL.cyan, a: a2, size: 22 });
      const a3 = eOut(P(lt, s.tTie + 0.3, s.tTie + 0.9)) * out;
      H.card(1330, 330, 530, { tag: 'POSITION ≠ RANK', title: 'Ties still get an order', lines: [['Scores 100, 100, 90', H.COL.mute], ['Positions: 0, 1, 2', H.COL.cyan], ['Tied ranks: 1, 1, 3', H.COL.amber]], color: H.COL.amber, a: a3, size: 22 });
    },
    cues: (K, s) => [[s.t1 + 0.4, 'packet', 0.6], ...Array.from({ length: 10 }, (_, i) => [s.t1 + 0.5 + i * 0.18, 'tick', 0.35]), [s.t361, 'select', 0.7], [s.t3, 'chime', 0.5]],
  },

  // ───────── 赛季：每月一个 key ─────────
  season: {
    mood: 'calm', stage: 'Season · New Board Monthly',
    build(K) {
      place(K.root, island({ r: 7, seed: 91, top: 0x3b4f72 }), -15, 0, 1);
      place(K.root, island({ r: 7.5, seed: 92, tiles: true }), 0, 0, 0);
      place(K.root, island({ r: 6.5, seed: 93, top: 0x4a3f6e }), 15, 0, 1);
      place(K.root, island({ r: 4.2, seed: 94, top: 0x3d3b6e, deco: false }), -9, -1.5, -12);
      const jan = new THREE.Group(); place(K.root, jan, -15, 0, 1);
      const LJ = ladder(jan, [0, 1, 2, 3, 4], { x0: -3.6, dx: 1.8, h0: 4.4, dy: 0.7, w: 1.6, d: 2.2 });
      const jb = LJ.steps.map((st, i) => { const b = bit({ color: i < 3 ? TIER[i] : PAL.indigo, scale: 0.9 }); b.at(st.x, st.top, 0.1); jan.add(b.g); return b; });
      const crate = mesh(new RoundedBoxGeometry(2.4, 1.8, 2.4, 3, 0.2), mat(0x6b4a52, { rough: 0.6 })); K.root.add(crate);
      const crBand = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.14, 2.46), glowMat(PAL.amber, 1.6)); crate.add(crBand);
      const vault = place(K.root, silo({ r: 1.9, h: 3.8, color: PAL.amber }), -9, Y - 1.5, -12);
      const lVault = place(K.root, label('History store', { size: 0.6, color: '#ffe7b0', border: PAL.amber }), -9, Y + 3.6, -12);
      const feb = new THREE.Group(); place(K.root, feb, 0, 0, 0);
      const LF = ladder(feb, [0, 1, 2, 3, 4], { x0: -3.6, dx: 1.8, h0: 4.4, dy: 0.7, w: 1.6, d: 2.2 });
      const fb = LF.steps.map((st, i) => { const b = bit({ color: [PAL.cyan, PAL.lime, PAL.pink, PAL.indigo, PAL.cyan][i], scale: 0.9 }); feb.add(b.g); return { b, st }; });
      const kJan = place(K.root, label('leaderboard_jan_2021', { size: 0.55, color: '#cfe9ff', bg: 'rgba(14,16,44,0.85)', font: MONO }), -15, Y - 0.3, 5.2);
      const kFeb = place(K.root, label('leaderboard_feb_2021', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,50,20,0.88)', border: PAL.lime, font: MONO }), 0, Y - 0.3, 4.6);
      const rd = place(K.root, silo({ r: 2.0, h: 4.6, color: PAL.pink }), 15, Y, 0.5);
      const lRd = place(K.root, label('One Redis', { size: 0.62, color: '#ffe0f4', border: PAL.pink }), 15, Y + 6.1, 0.5);
      const lMb = place(K.root, label('≈ 650 MB', { size: 0.62, color: '#ffe0f4', bg: 'rgba(70,14,60,0.88)', font: MONO }), 15, Y + 2.2, 3.2);
      const lOk = place(K.root, label('✓ Enough', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 15, Y - 0.4, 4.4);
      const pB = beam([[2.5, Y + 3.6, 0], [8, Y + 5.5, 0.6], [13.2, Y + 4.2, 0.6]], { color: PAL.pink, r: 0.06, k: 1.2 }); K.root.add(pB.g);
      const pk = Array.from({ length: 10 }, () => place(K.root, packet(PAL.pink, 0.32)));
      const t = { tK: K.say('Every month gets a new key'), tEx: K.say('like leaderboard'), tAr: K.say('the old board is archived'), tM: K.say('twenty-five million monthly users'), tMb: K.say('about six hundred fifty megabytes'), tQ: K.say('a peak of twenty-five hundred updates'), tOk: K.say('One Redis is enough') };
      return { jan, jb, LJ, crate, vault, lVault, feb, fb, kJan, kFeb, rd, lRd, lMb, lOk, pB, pk, ...t };
    },
    update(s, lt, d, K) {
      const kc = eIO(P(lt, s.tM - 0.8, s.tM + 1.2));
      K.cam.set([lerp(-8, 9, kc), lerp(15, 13, kc), lerp(30, 28, kc)], [lerp(-7, 11.5, kc), lerp(2.2, 3.0, kc), lerp(-2, 0, kc)], 38);
      K.fx.dof(0.5, 0.2, 2.2);
      // 一月榜：打包成箱 → 飞进历史存储
      const pack = eIO(P(lt, s.tAr - 0.6, s.tAr + 0.2));
      s.jan.scale.set(Math.max(0.01, 1 - pack), Math.max(0.01, 1 - pack), Math.max(0.01, 1 - pack)); s.jan.visible = pack < 0.99;
      s.jb.forEach((b, i) => b.face(0).show(1));
      const fly = P(lt, s.tAr + 0.2, s.tAr + 1.4);
      const cx = lerp(-15, -9, eIO(fly)), cy = lerp(Y + 1, Y + 2.6, eIO(fly)) + hop(fly) * 4, cz = lerp(1, -12, eIO(fly));
      s.crate.position.set(cx, cy, cz); const cs = eBack(P(lt, s.tAr - 0.2, s.tAr + 0.2)) * (1 - P(fly, 0.85, 1)); s.crate.visible = cs > 0.02; s.crate.scale.setScalar(Math.max(0.01, cs));
      s.crate.rotation.y = fly * 3;
      s.vault.fill(0.3 + 0.3 * P(lt, s.tAr + 1.2, s.tAr + 1.8)); s.lVault.show(eOut(P(lt, s.tAr - 0.6, s.tAr)));
      s.kJan.show(1 - P(lt, s.tAr - 0.6, s.tAr - 0.2));
      // 二月榜：从云下升起，玩家陆续登上
      const rise = eOut(P(lt, s.tK - 0.2, s.tK + 1.0));
      s.feb.position.y = (1 - rise) * -6; s.feb.visible = rise > 0.01;
      s.kFeb.show(eOut(P(lt, s.tEx - 0.3, s.tEx + 0.3)));
      s.fb.forEach(({ b, st }, i) => { const t0 = s.tAr + 0.6 + i * 0.35, k = P(lt, t0, t0 + 0.6); b.at(st.x, st.top + hop(k) * 1.4 + (1 - eOut(k)) * 3, 0.1).face(0).show(eBack(k)); });
      // 单个 Redis：更新流涌入
      s.rd.fill(0.12 + 0.06 * P(lt, s.tMb, s.tMb + 1)); s.rd.color(PAL.pink);
      s.lRd.show(eOut(P(lt, s.tM - 0.3, s.tM + 0.3))); s.lMb.show(eOut(P(lt, s.tMb - 0.2, s.tMb + 0.4)));
      s.lOk.show(eOut(P(lt, s.tOk, s.tOk + 0.4)));
      s.pB.flow(lt).draw(eOut(P(lt, s.tQ - 0.6, s.tQ + 0.2)));
      s.pk.forEach((p, i) => { const ph = ((lt - s.tQ) * 1.4 + i / 10) % 1; const on = lt > s.tQ; if (!on) { p.show(0); return; } const q = s.pB.at(ph); p.at(q.x, q.y, q.z).show(pulse(ph, 0, 1, 0.1)); });
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tMb - 0.2, s.tMb + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 330, 530, { tag: 'ESTIMATE', title: 'Fits in one Redis', lines: [['25M × 26 bytes ≈ 650 MB', H.COL.mute], ['Peak 2,500 updates/s', H.COL.mute], ['Payload only; measure for real', H.COL.dim]], color: H.COL.pink, a, size: 22 });
    },
    cues: (K, s) => [[s.tK, 'rise', 0.6], [s.tAr - 0.4, 'lock', 0.6], [s.tAr + 1.4, 'drop', 0.6], [s.tOk, 'chime', 0.5]],
  },

  // ───────── 首领二：百倍玩家 ─────────
  scale: {
    mood: 'boss',
    build(K) {
      place(K.root, island({ r: 9, seed: 101, tiles: true }), 0, 0, 0);
      place(K.root, island({ r: 5.5, seed: 102, top: 0x3d3b6e, deco: false }), -15, -0.5, -3);
      place(K.root, island({ r: 5.5, seed: 103, top: 0x3d3b6e, deco: false }), 15, -0.5, -3);
      const B = place(K.root, silo({ r: 2.4, h: 5.2, color: PAL.pink }), 0, Y, -1);
      const side = [-15, 15].map((x) => place(K.root, silo({ r: 2.0, h: 4.4, color: PAL.indigo }), x, Y - 0.5, -3));
      for (const n of side) n.g.traverse((m) => { if (m.isMesh && m.material.clearcoat !== undefined && m.material.isMeshPhysicalMaterial) { m.material = m.material.clone(); m.material.clearcoat = 0.1; m.material.roughness = 0.7; } });
      const key = mesh(new RoundedBoxGeometry(2.6, 1.4, 2.6, 3, 0.2), mat(0x6b4a52, { rough: 0.5 })); K.root.add(key);
      const kb = new THREE.Mesh(new THREE.BoxGeometry(2.66, 0.14, 2.66), glowMat(PAL.amber, 1.6)); key.add(kb);
      const parts = [0, 1, 2].map(() => { const m = mesh(new RoundedBoxGeometry(1.3, 0.9, 1.3, 2, 0.15), mat(0x6b4a52, { rough: 0.5 })); const b2 = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.1, 1.34), glowMat(PAL.lime, 1.6)); m.add(b2); K.root.add(m); return m; });
      const lKey = place(K.root, label('leaderboard_feb_2021 (one key)', { size: 0.55, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', font: MONO }));
      const N = 60, swarm = Array.from({ length: N }, (_, i) => place(K.root, bit({ color: [PAL.cyan, PAL.lime, PAL.indigo][i % 3], scale: 0.6 })));
      const lNode = ['Node A · slots 0–5460', 'Node B · slots 5461–10922', 'Node C · slots 10923–16383'].map((t, i) => place(K.root, label(t, { size: 0.55, color: '#e0e1ff', bg: 'rgba(14,16,44,0.85)', font: MONO }), [-15, 0, 15][i], Y - 0.9, [-3, -1, -3][i] + 3.4));
      const lIdle = [-15, 15].map((x) => place(K.root, label('Idle', { size: 0.58, color: '#a9a6d6', bg: 'rgba(14,16,44,0.8)' }), x, Y + 5.2, -3));
      const lShard = ['s0', 's1', 's2'].map((t) => place(K.root, label(t, { size: 0.55, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', font: MONO })));
      const t = { t5: K.say('At five hundred million daily users'), tGB: K.say('sixty-five gigabytes'), tQ: K.say('two hundred fifty thousand updates per second'), t10: K.say('The book says ten times'), tCl: K.say('And Redis Cluster places data by key'), tOne: K.say('one big leaderboard lands on a single node'), tNo: K.say('It never splits on its own'), tSh: K.say('You have to shard it yourself') };
      return { B, side, key, parts, lKey, swarm, lNode, lIdle, lShard, N, ...t };
    },
    update(s, lt, d, K) {
      const fixed = P(lt, s.tSh + 0.3, s.tSh + 1.6);
      K.fx.mood(0xff2244, 0.5 * (1 - fixed));
      const kc = eIO(P(lt, s.tCl - 0.6, s.tCl + 1.4));
      K.cam.set([lerp(2, 0, kc), lerp(12, 15, kc), lerp(24, 34, kc)], [0, lerp(4, 3, kc), lerp(-1, -2, kc)], lerp(38, 40, kc));
      K.fx.dof(0.5, 0.22, 2.0);
      const over = P(lt, s.t5, s.tQ + 1.0);
      K.cam.shake(0.2 * over * (1 - P(lt, s.tCl - 0.5, s.tCl)));
      // 涌来的玩家：数量随增长上升
      const nOn = Math.round(lerp(6, s.N, eOut(over)));
      s.swarm.forEach((b, i) => {
        if (i >= nOn || fixed > 0.5) { b.show(0); return; }
        const a = rnd(i * 3) * 6.28 + lt * 0.5 * (i % 2 ? 1 : -1), r = 4 + rnd(i * 7) * 4.5;
        b.at(Math.cos(a) * r, Y + hop(((lt * 1.8 + rnd(i)) % 1)) * 0.4, Math.sin(a) * r - 1 + 1.5).face(a + Math.PI / 2).tint(over > 0.6 ? (i % 2 ? PAL.red : PAL.pink) : [PAL.cyan, PAL.lime, PAL.indigo][i % 3]).show(eBack(P(lt, s.t5 - 0.4 + (i / s.N) * 2, s.t5 + (i / s.N) * 2)) * (1 - P(lt, s.tCl - 0.4, s.tCl)));
      });
      s.B.fill(lerp(0.15, 1, eOut(over)) * (1 - 0.6 * fixed)); s.B.color(over > 0.6 && fixed < 0.5 ? PAL.red : PAL.pink);
      // 集群：两个侧节点升起
      const up = eOut(P(lt, s.tCl - 0.2, s.tCl + 0.8));
      s.side.forEach((n) => { n.g.position.y = Y - 0.5 - (1 - up) * 6; n.g.visible = up > 0.01; n.fill(fixed > 0 ? 0.08 + 0.3 * fixed : 0.04); n.color(fixed > 0.3 ? PAL.lime : PAL.indigo, 1.4); });
      s.lNode.forEach((l) => l.show(eOut(P(lt, s.tCl + 0.4, s.tCl + 1.0))));
      s.lIdle.forEach((l) => l.show(pulse(lt, s.tOne + 0.4, s.tSh + 0.3, 0.3)));
      // 那一个 key：压在节点 B 顶上；分片后拆成三个，分别飞向三个节点
      const shake = (over > 0.5 && fixed < 0.1) ? Math.sin(lt * 40) * 0.05 : 0;
      const split = eIO(P(lt, s.tSh, s.tSh + 1.2));
      s.key.position.set(shake, Y + 5.2 + 0.9, -1); s.key.visible = split < 0.05; s.key.rotation.y = Math.sin(lt * 0.6) * 0.15;
      const tg = [[-15, Y - 0.5 + 4.4 + 0.6, -3], [0, Y + 5.2 + 0.6, -1], [15, Y - 0.5 + 4.4 + 0.6, -3]];
      s.parts.forEach((m, i) => { m.visible = split >= 0.05; m.position.set(lerp(0, tg[i][0], split), lerp(Y + 6.1, tg[i][1], split) + hop(split) * 3, lerp(-1, tg[i][2], split)); });
      s.lKey.g.position.set(0, Y + 8.0, -1); s.lKey.show((1 - P(lt, s.tSh, s.tSh + 0.3)) * eOut(P(lt, 0.8, 1.4)));
      s.lShard.forEach((l, i) => { l.g.position.set(tg[i][0], tg[i][1] + 1.3, tg[i][2]); l.show(eOut(P(lt, s.tSh + 1.2, s.tSh + 1.6))); });
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.t5 - 0.2, s.tCl - 0.2, 0.3);
      if (a > 0) {
        const x0 = 1330, y0 = 400, w = 530;
        H.panel(x0, y0, w, 250, { accent: H.COL.red, a });
        H.txt('GROWTH', x0 + 24, y0 + 34, { size: 19, weight: 800, f: H.DISP, color: H.COL.red, a, ls: 3 });
        const rows = [['DAU', '5M', '500M', s.t5], ['Storage', '650 MB', '65 GB', s.tGB], ['Updates/s', '2500', '250K', s.tQ]];
        rows.forEach(([k, v0, v1, t], i) => { const y = y0 + 84 + i * 50, b = eOut(P(lt, t - 0.2, t + 0.4));
          H.txt(k, x0 + 24, y, { size: 24, color: H.COL.mute, a }); H.txt(v0, x0 + 170, y, { size: 26, weight: 700, f: H.MONO, color: H.COL.ink, a }); H.txt('→', x0 + 310, y, { size: 26, color: H.COL.dim, a: a * b }); H.txt(v1, x0 + 360, y, { size: 26, weight: 800, f: H.MONO, color: H.COL.red, a: a * b }); });
        const b10 = eOut(P(lt, s.t10, s.t10 + 0.4));
        H.txt('Book says 10x; it is 100x', x0 + 24, y0 + 228, { size: 22, color: H.COL.amber, a: a * b10 });
      }
      const a2 = eOut(P(lt, s.tOne, s.tOne + 0.5)) * (1 - eIn(P(lt, s.tSh + 0.6, s.tSh + 1.0)));
      H.card(1330, 200, 530, { tag: 'REDIS CLUSTER', title: 'Slots by key', lines: [['One key lives on one node', H.COL.mute], ['A big board never auto-splits', H.COL.red]], color: H.COL.pink, a: a2, size: 22 });
      const a3 = eOut(P(lt, s.tSh + 0.8, s.tSh + 1.3)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 200, 530, { tag: 'SHARDING', title: 'App splits the key', lines: [['One logical board → many keys', H.COL.lime]], color: H.COL.lime, a: a3, size: 22 });
    },
    cues: (K, s) => [[s.t5, 'rain', 0.7], [s.tQ + 0.6, 'impact', 0.7], [s.tCl, 'rise', 0.6], [s.tSh + 0.2, 'whoosh', 0.6], [s.tSh + 1.2, 'clink', 0.6]],
  },

  // ───────── 分片一：按分数范围 ─────────
  range: {
    mood: 'action', stage: 'Shard 1 · By Score Range',
    build(K) {
      const isl = [[-3, 9.5, -6, '900–1000 pts', PAL.amber], [3, 3.5, -1, '500–899 pts (illustrative)', PAL.cyan], [-2, -2.5, 4, '0–499 pts (illustrative)', PAL.indigo]];
      const sh = isl.map(([x, y, z, name, col], i) => {
        const g = new THREE.Group(); place(K.root, g, x, y, z);
        const I = island({ r: 5.2, seed: 111 + i, deco: false, top: [0x3d3b6e, 0x2c5e58, 0x3b4f72][i] }); g.add(I.g);
        const L = ladder(g, [0, 1, 2, 3], { x0: -2.7, dx: 1.8, h0: 3.2, dy: 0.55, w: 1.6, d: 2.0, tiers: i === 0 });
        const bits = L.steps.map((st, k) => { const b = bit({ color: i === 0 && k < 3 ? TIER[k] : [PAL.indigo, PAL.pink, PAL.lime, PAL.cyan][(k + i) % 4], scale: 0.85 }); b.at(st.x, st.top, 0.1); g.add(b.g); return b; });
        const nm = place(K.root, label(name, { size: 0.58, color: '#e8f4ff', bg: 'rgba(14,16,44,0.85)', border: col }), x + (i === 0 ? -5.4 : 5.2), y + Y + 0.4, z + 3.2);
        return { g, L, bits, nm, x, y, z, col };
      });
      // 路由表
      place(K.root, island({ r: 3.4, seed: 118, deco: false, top: 0x4a3f6e }), 14, 2, -1);
      const rt = place(K.root, silo({ r: 1.3, h: 2.6, color: PAL.indigo }), 14, 2 + Y, -1);
      const lRt = place(K.root, label('Route: mary1934 → mid', { size: 0.55, color: '#e0e1ff', bg: 'rgba(14,16,44,0.88)', border: PAL.indigo, font: MONO }), 14, 2 + Y + 4.2, -1);
      const q = place(K.root, packet(PAL.amber, 0.5));
      const mary = place(K.root, bit({ color: C.me, scale: 1.0 }));
      const lMary = place(K.root, label('mary1934', { size: 0.52, color: '#d8fbff', bg: 'rgba(10,40,60,0.88)', font: MONO }));
      const lIn = place(K.root, label('In-shard position 12', { size: 0.58, color: '#d8fbff', bg: 'rgba(10,40,60,0.88)', border: PAL.cyan }));
      const lHi = place(K.root, label('349 in higher shards', { size: 0.58, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }));
      const mig = place(K.root, burst({ color: PAL.lime, n: 20, spread: 1.6, up: 2 }));
      const t = { tR: K.say('shard by score range'), tTop: K.say('The top ten comes straight from the highest shard'), tG: K.say('A player\'s global rank'), tIn: K.say('their position inside the shard'), tHi: K.say('plus the head count'), tC: K.say('The cost: when a score crosses a range'), tMg: K.say('you move the entry'), tRt: K.say('update the routing') };
      return { sh, rt, lRt, q, mary, lMary, lIn, lHi, mig, ...t };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-16, -12, p), lerp(12, 13, p), lerp(30, 29, p)], [lerp(3, 4, p), lerp(5.5, 6, p), 0], 40);
      K.fx.dof(0.5, 0.2, 2.0);
      const [hi, md] = s.sh;
      s.sh.forEach((S, i) => {
        S.g.position.y = S.y + Math.sin(lt * 0.7 + i * 2) * 0.15;
        const topQ = i === 0 ? pulse(lt, s.tTop + 0.6, s.tG, 0.3) : 0;
        S.L.steps.forEach((st) => st.c.edge(st.tier || (topQ > 0.1 ? PAL.amber : S.col), (st.tier ? 2.0 : 1.0) + topQ * 1.0));
        S.bits.forEach((b, k) => { b.at(S.L.steps[k].x, S.L.steps[k].top + hop(((lt * 0.8 + k * 0.3 + i) % 2.4) / 2.4 > 0.8 ? ((((lt * 0.8 + k * 0.3 + i) % 2.4) / 2.4) - 0.8) * 5 : 0) * 0.4 + hop(P(lt, s.tTop + 0.6 + k * 0.12, s.tTop + 1.0 + k * 0.12)) * (i === 0 ? 0.8 : 0), 0.1).face(0).show(1); });
        S.nm.g.position.set(S.x + (i === 0 ? -5.4 : 5.2), S.g.position.y + Y + 0.4, S.z + 3.2);
        S.nm.show(eOut(P(lt, s.tR + i * 0.3, s.tR + 0.5 + i * 0.3)) * (i === 0 ? 1 : 1));
        const dim = (lt > s.tTop && lt < s.tG && i > 0) ? 0.55 : 1; S.bits.forEach((b) => b.g.scale.multiplyScalar(dim));
      });
      // 查前十：只去最高分那片
      const kq = P(lt, s.tTop - 0.2, s.tTop + 0.7);
      if (kq > 0 && kq < 1) { const x = lerp(-14, hi.x, eIO(kq)), y = lerp(14, hi.g.position.y + Y + 4, eIO(kq)) + hop(kq) * 2, z = lerp(6, hi.z, eIO(kq)); s.q.at(x, y, z).show(1); } else s.q.show(0);
      // mary：中段片的第 2 级（片内位置示意 12）；跨段后迁到最高分片
      const mst = md.L.steps[1], hst = hi.L.steps[3];
      const mk = P(lt, s.tMg - 0.3, s.tMg + 1.0);
      const from = [md.x + mst.x, md.g.position.y + mst.top, md.z + 1.1], to = [hi.x + hst.x, hi.g.position.y + hst.top, hi.z + 1.1];
      const mx = lerp(from[0], to[0], eIO(mk)), my = lerp(from[1], to[1], eIO(mk)) + hop(mk) * 3, mz = lerp(from[2], to[2], eIO(mk));
      const glow = pulse(lt, s.tG - 0.2, d, 0.3);
      s.mary.at(mx, my, mz).face(0).tint(mk > 0.5 ? C.ok : C.me, 0.32 + 0.35 * glow).show(eBack(P(lt, s.tG - 0.4, s.tG)));
      s.lMary.g.position.set(mx, my + 1.4, mz); s.lMary.set(mk > 0.5 ? 'mary1934 · 900' : 'mary1934 · 899'); s.lMary.show(eOut(P(lt, s.tG - 0.2, s.tG + 0.3)));
      s.mig.at(to[0], to[1] + 0.5, to[2]).play(P(lt, s.tMg + 1.0, s.tMg + 1.9));
      s.lIn.g.position.set(from[0] + 3.6, from[1] + 0.6, from[2] + 1.2); s.lIn.show(pulse(lt, s.tIn - 0.1, s.tC, 0.3));
      s.lHi.g.position.set(hi.x + 5.4, hi.g.position.y + Y + 1.2, hi.z + 2.0); s.lHi.show(pulse(lt, s.tHi - 0.1, s.tC, 0.3));
      s.lRt.set(lt > s.tRt + 0.2 ? 'Route: mary1934 → top' : 'Route: mary1934 → mid', lt > s.tRt + 0.2 ? '#e6ffd6' : '#e0e1ff');
      s.lRt.show(eOut(P(lt, s.tR + 0.6, s.tR + 1.2))); s.rt.color(pulse(lt, s.tRt, s.tRt + 1.2, 0.2) > 0.3 ? PAL.lime : PAL.indigo); s.rt.fill(0.5);
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tIn - 0.1, s.tC + 0.2, 0.3);
      H.card(1330, 200, 530, { tag: 'GLOBAL POSITION', title: '12 + 349 = 361', lines: [['In-shard + higher shards', H.COL.mute], ['Numbers are illustrative', H.COL.dim]], color: H.COL.cyan, a, size: 22 });
      const a2 = eOut(P(lt, s.tC, s.tC + 0.5)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 200, 530, { tag: 'COST', title: 'Crossing means moving', lines: [['899 → 900: move the entry', H.COL.amber], ['and update the routing', H.COL.amber]], color: H.COL.amber, a: a2, size: 22 });
    },
    cues: (K, s) => [[s.tTop, 'packet', 0.6], [s.tTop + 0.7, 'chime', 0.5], [s.tHi, 'select', 0.6], [s.tMg - 0.2, 'jump', 0.6], [s.tMg + 1.0, 'pop', 0.6], [s.tRt + 0.2, 'tick', 0.6]],
  },

  // ───────── 分片二：按玩家哈希 ─────────
  hash: {
    mood: 'victory', stage: 'Shard 2 · By Player Hash',
    build(K) {
      place(K.root, island({ r: 7.5, seed: 121, tiles: true }), 0, 0, 3);
      const R = 14, cols = [PAL.cyan, PAL.pink, PAL.lime, PAL.indigo];
      const sh = [0, 1, 2, 3].map((i) => {
        const x = (i - 1.5) * 10.5, z = -11 + Math.abs(i - 1.5) * 1.2;
        const g = new THREE.Group(); place(K.root, g, x, -0.6, z);
        g.add(island({ r: 4.4, seed: 122 + i, deco: false, top: [0x2c5e58, 0x4a3f6e, 0x3b4f72, 0x3d3b6e][i] }).g);
        const L = ladder(g, [0, 1, 2], { x0: -1.8, dx: 1.8, h0: 3.0, dy: 0.6, w: 1.6, d: 1.9, tiers: false });
        L.steps.forEach((st) => st.c.edge(cols[i], 1.2));
        const bits = L.steps.map((st) => { const b = bit({ color: cols[i], scale: 0.8 }); b.at(st.x, st.top, 0.1); g.add(b.g); return b; });
        const nm = place(K.root, label(`Shard ${i}`, { size: 0.6, color: '#e8f4ff', bg: 'rgba(14,16,44,0.85)', border: cols[i] }), x, -0.6 + Y - 0.4, z + 4.6);
        return { g, L, bits, nm, x, z, col: cols[i] };
      });
      // 中央合并台：全局前十
      const podium = ladder(K.root, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], { x0: -4.5, z0: 3, dx: 1.0, h0: 4.2, dy: 0.3, w: 0.9, d: 1.6 });
      const winners = podium.steps.map((st, k) => place(K.root, bit({ color: cols[[0, 2, 1, 3, 0, 1, 2, 2, 3, 0][k]], scale: 0.65 })));
      const lG = place(K.root, label('Global top 10', { size: 0.66, color: '#ffe7b0', border: PAL.amber }), 0, Y + 6.4, 3);
      const pk = []; sh.forEach((S, i) => { for (let k = 0; k < 10; k++) pk.push({ p: place(K.root, packet(S.col, 0.32)), i, k }); });
      const fan = sh.map((S) => { const b = beam([[0, Y + 5, 3], [S.x * 0.5, Y + 7, (S.z + 3) * 0.5], [S.x, Y + 3.4, S.z]], { color: PAL.cyan, r: 0.06, k: 1.3 }); K.root.add(b.g); return b; });
      const loser = place(K.root, bit({ color: PAL.red, scale: 0.8 }));
      const lLos = place(K.root, label('Local #11 · 10 ahead', { size: 0.55, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }));
      const lFan = place(K.root, label('Ask every shard', { size: 0.6, color: '#d8fbff', bg: 'rgba(10,40,60,0.88)', border: PAL.cyan }), 0, Y + 8.6, -3);
      const t = { tH: K.say('shard by player hash'), tG: K.say('For the global top ten'), tM: K.say('each shard hands over its own top ten'), tN: K.say('Anyone outside their shard\'s top ten'), tF: K.say('already has ten players ahead'), tX: K.say('they can\'t make the global top ten either'), tC: K.say('The cost: every query fans out'), tP: K.say('a personal rank means asking all of them'), tB: K.say('That\'s why the book prefers range sharding') };
      return { sh, podium, winners, lG, pk, fan, loser, lLos, lFan, ...t };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-5, 5, p), lerp(19, 17, p), lerp(30, 28, p)], [lerp(-1.5, 1.5, p), 2.4, -3.5], 42);
      K.fx.dof(0.5, 0.2, 1.8);
      s.sh.forEach((S, i) => { S.bits.forEach((b, k) => b.at(S.L.steps[k].x, S.L.steps[k].top + (hop(((lt * 0.7 + k * 0.4 + i * 0.6) % 2) / 2 > 0.8 ? ((((lt * 0.7 + k * 0.4 + i * 0.6) % 2) / 2) - 0.8) * 5 : 0)) * 0.4, 0.1).face(0).show(1)); S.nm.show(eOut(P(lt, s.tH - 0.3 + i * 0.2, s.tH + 0.2 + i * 0.2))); });
      // 每片交出前十：40 个包飞向中央
      const m0 = s.tM - 0.3;
      s.pk.forEach(({ p: pp, i, k }) => {
        const S = s.sh[i], t0 = m0 + k * 0.16 + i * 0.05, kk = P(lt, t0, t0 + 1.1);
        if (kk <= 0 || kk >= 1) { pp.show(0); return; }
        const x = lerp(S.x, (k % 5 - 2) * 0.5, eIO(kk)), y = lerp(Y + 2.8, Y + 1.5, eIO(kk)) + hop(kk) * 5, z = lerp(S.z, 3, eIO(kk));
        pp.at(x, y, z).show(1 - P(kk, 0.85, 1));
      });
      // 合并：前十逐个登上中央台阶
      s.podium.steps.forEach((st, k) => {
        const t0 = s.tM + 1.6 + k * 0.14, kk = P(lt, t0, t0 + 0.5);
        s.winners[k].at(st.x, st.top + (1 - eOut(kk)) * 2.5, st.z + 0.1).face(0).show(eBack(kk));
        st.c.edge(st.tier || PAL.amber, kk > 0.5 ? (st.tier ? 2.2 : 1.6) : 0.6);
      });
      s.lG.show(eOut(P(lt, s.tM + 2.6, s.tM + 3.1)));
      // 反证：片 1 的本地第 11 名
      const S1 = s.sh[1], lp = pulse(lt, s.tN - 0.2, s.tC, 0.3);
      const lx = S1.x - 3.4, lz = S1.z + 2.2;
      s.loser.at(lx, -0.6 + Y + hop(((lt * 1.5) % 1)) * 0.2 * lp, lz).face(-0.6).tint(PAL.red, 0.45).show(lp);
      s.lLos.g.position.set(lx, -0.6 + Y + 1.6, lz); s.lLos.show(eOut(P(lt, s.tF - 0.3, s.tF + 0.2)) * lp);
      // 代价：扇出
      const fk = pulse(lt, s.tC - 0.2, d - 0.3, 0.3);
      s.fan.forEach((b, i) => b.flow(lt * 1.2).draw(eOut(P(lt, s.tC - 0.2 + i * 0.12, s.tC + 0.6 + i * 0.12))).alpha(fk));
      s.lFan.show(eOut(P(lt, s.tP - 0.2, s.tP + 0.3)) * fk);
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tN - 0.3, s.tX + 0.35, 0.3);
      H.card(1330, 200, 530, { tag: 'WHY IT WORKS', title: '11th in its shard', lines: [['10 players already ahead', H.COL.mute], ['Globally 11th or worse', H.COL.red]], color: H.COL.amber, a, size: 22 });
      const a2 = eOut(P(lt, s.tC, s.tC + 0.5)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 200, 530, { tag: 'COST', title: 'Fan out to every shard', lines: [['More shards, heavier queries', H.COL.mute], ['Own rank asks every shard', H.COL.mute], ['Book prefers: range shards', H.COL.amber]], color: H.COL.cyan, a: a2, size: 22 });
    },
    cues: (K, s) => [[s.tM - 0.2, 'packet', 0.6], [s.tM + 0.6, 'packet', 0.5], ...Array.from({ length: 10 }, (_, k) => [s.tM + 1.8 + k * 0.14, 'tick', 0.35]), [s.tF, 'deny', 0.6], [s.tC, 'whoosh', 0.5]],
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const sp = spire(K.root);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      K.meta.stars[0].at = K.say('Sorted set:', -0.3); K.meta.stars[1].at = K.say('Trusted scoring:', -0.3); K.meta.stars[2].at = K.say('Sharding:', -0.3);
      return { sp, fw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), a = lerp(0.6, 1.2, p), r = lerp(40, 50, p);
      K.cam.set([Math.sin(a) * r, lerp(18, 26, p), Math.cos(a) * r], [0, lerp(6, 8, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      spireTick(s.sp, lt);
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const an = rnd(i * 3) * 6.28, rr = 6 + rnd(i) * 8; f.at(Math.cos(an) * rr, 18 + rnd(i + 2) * 8, Math.sin(an) * rr - 4).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍 ─────────
scenes.cheat.cues = (K, s) => [[s.tF + 0.3, 'whoosh', 0.6], [s.fArr, 'impact', 0.8], [s.tX + 0.2, 'shield', 0.8], [s.tS + 0.2, 'packet', 0.5], [s.tV, 'select', 0.6], [s.tAdd + 0.9, 'coin', 0.7], [s.tR + 0.5, 'clink', 0.6], [s.tR + 1.2, 'clink', 0.6]];
scenes.sql.cues = (K, s) => [...s.top10.map((i, k) => [s.tTop - 0.3 + k * 0.12, 'tick', 0.3]), [s.tAsk, 'select', 0.6], [s.tExp, 'deny', 0.5]];
scenes.zset.cues = (K, s) => [[s.tH, 'select', 0.5], ...[0, 1, 2, 3].map((l) => [s.tL + l * 0.35, 'pop', 0.45]), ...s.fastK.slice(1).map(([t]) => [t, 'jump', 0.4]), [s.race + s.T * 0.55, 'chime', 0.5]];
