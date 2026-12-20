// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 1 课 · 从一台服务器到一座城「坏一台也不停」
// 复用：闯关动画 ch01（title / single / scale / stateless / end）、ch10（naive / split 与地图布景）；
// vertical / horizontal / failover 由 ch01 scale 拆开重做；sticky / layers / limits 为新做。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, coin, silo, ring, halo, mesh, mat, glowMat, setGlow, place, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, camK, orb, chip } from '../lib/props.js';

export const meta = {
  no: 1, title: 'From One Server to a City', en: 'From One Server to a City', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'One machine fails, the city runs on',
  objectives: ['Tiers: move the database out', 'Scale out with a stateless web tier', 'Redundant layers, known limits'],
  stars: [{ word: 'Scale the bottleneck', sub: 'Measure first, then scale that layer' }, { word: 'Stateless web tier', sub: 'Sessions go to shared storage' }, { word: 'Redundant layers', sub: 'Single points move: cover each layer' }],
  events: [
    { type: 'objective', idx: 0, at: ['single', 'each can scale on its own', 0.4] },
    { type: 'problem', text: 'Single point of failure', at: ['vertical', 'That is called a single point of failure', -0.1] },
    { type: 'point', text: 'Server pool + load balancer', at: ['horizontal', 'it hands each request', 0.4] },
    { type: 'point', text: 'Health checks', at: ['failover', 'keeps running health checks', 0.2] },
    { type: 'solved', text: 'One fails, traffic goes to the other two', at: ['failover', 'sends the traffic to servers two and three', 0.4] },
    { type: 'point', text: 'Shared session storage', at: ['stateless', 'into shared storage', 0.6] },
    { type: 'objective', idx: 1, at: ['stateless', 'vEnd', 0.2] },
    { type: 'warn', text: 'Single points move', at: ['layers', 'single points move', -0.2] },
    { type: 'point', text: 'Redundancy in every layer', at: ['layers', 'replicas for the database', 0.4] },
    { type: 'warn', text: 'Another single point', at: ['naive', 'If it dies', 0.4] },
    { type: 'point', text: 'Single point removed', at: ['split', 'the others keep sending', 0.2] },
    { type: 'objective', idx: 2, at: ['limits', 'vEnd', 0.2] },
  ],
};

const Y = 1.2, CY = 0.6; // 主岛面、小岛面
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, wr: PAL.amber, db: PAL.indigo, cache: PAL.pink };
const TWC = [0x3b3f82, 0x463a7e, 0x33437e, 0x3a3570, 0x2f3c74];
const lin = (u) => u;
const TAG = { red: { color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }, ok: { color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }, amb: { color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }, pink: { color: '#ffe0f4', bg: 'rgba(60,10,48,0.85)', border: PAL.pink }, ind: { color: '#e0e1ff', border: PAL.indigo }, cy: { color: '#cff6ff', border: PAL.cyan }, plain: { color: '#dfe6ff', bg: null } };
/** ch01 的标签写法（改名，避免与 lib/props 的 tag 混淆） */
const tg = (root, text, style, size = 0.65, font = SANS) => place(root, label(text, { size, font, ...style }));
const at = (l, x, y, z, a = 1) => { l.g.position.set(x, y, z); l.show(a); return l; };

// ───────── 移动工具（来自 ch01） ─────────
/** 按关键帧移动一个精灵：ks = [[t, [x,y,z]], ...]（线性插值）；时间段外隐藏。返回当前位置。 */
function go(b, lt, ks, { col = C.req, hopH = 0.28, ei = 0.32, fin = 0.3, fout = 0.3, sq = 1, faceTo = null } = {}) {
  const t0 = ks[0][0], t1 = ks[ks.length - 1][0];
  if (lt < t0 || lt > t1) { b.show(0); return null; }
  const p = keys(lt, ks, lin);
  let i = 0; while (i < ks.length - 2 && lt >= ks[i + 1][0]) i++;
  let dir = 0, moving = false;
  for (let j = i; j >= 0; j--) { const a = ks[j][1], c = ks[j + 1][1], dx = c[0] - a[0], dz = c[2] - a[2]; if (Math.hypot(dx, dz) > 0.05) { dir = Math.atan2(dx, dz); moving = j === i; break; } }
  b.at(p[0], p[1] + (moving ? hop(((((lt - t0) * 2.6) % 1) + 1) % 1) * hopH : 0), p[2]).face(faceTo ?? dir);
  b.tint(typeof col === 'function' ? col(lt) : col, ei).squash(sq).show(Math.min(eBack(P(lt, t0, t0 + fin)), 1 - P(lt, t1 - fout, t1)));
  return p;
}
function arcK(t0, t1, a, b, h = 3, n = 10) { return Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [lerp(t0, t1, u), [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + hop(u) * h, lerp(a[2], b[2], u)]]; }); }
function follow(l, p, dy, a = 1) { if (!p) { l.show(0); return; } l.g.position.set(p[0], p[1] + dy, p[2]); l.show(a); }
const crowd = (root, n, color = C.req, scale = 1) => Array.from({ length: n }, () => place(root, bit({ color, scale })));
/** 塔楼升起：k∈[0,1] 纵向缩放 */
const rise = (tw, k) => { tw.g.visible = k > 0.02; tw.g.scale.set(1, Math.max(0.01, k), 1); };

// ───────── HUD：在线用户计数（示意，来自 ch01） ─────────
function users(H, lt, d, v0, v1, t0, t1) {
  const a = eOut(P(lt, 0.3, 0.9)) * fadeOut(lt, d);
  if (a <= 0) return;
  const v = Math.round(lerp(v0, v1, eIO(P(lt, t0, t1))));
  H.panel(56, 792, 320, 90, { accent: H.COL.lime, a, c: 12, glow: 10 });
  H.txt('Users online (example)', 78, 824, { size: 20, weight: 700, color: H.COL.lime, a });
  H.txt(v.toLocaleString('en-US'), 78, 866, { size: 36, weight: 700, f: H.MONO, a, glow: pulse(lt, t0, t1, 0.3) * 10, glowC: H.COL.lime });
}

// ───────── 共用：负载均衡 + 服务器池（horizontal / failover / stateless / sticky 统一布局） ─────────
const XS = [-6.5, 0, 6.5], TZ = -3.5, LBZ = 9.2;
function poolWorld(K, { seed = 9, r = 14, n = 3, xs = XS } = {}) {
  const R = K.root;
  place(R, island({ r, seed, tiles: true }), 0, 0, 0);
  const tws = xs.map((x, i) => place(R, tower({ w: 3, d: 3, h: 5.8, color: TWC[(i + 1) % 5], seed: 30 + i }), x, Y, TZ));
  const names = xs.map((x, i) => tg(R, `Server ${i + 1}`, TAG.cy, 0.58));
  const lb = place(R, gate({ w: 4.6, h: 3.2, color: PAL.indigo }), 0, Y, LBZ);
  const lbl = tg(R, 'Load balancer', TAG.ind, 0.68);
  const routes = xs.map((x) => place(R, beam([[0, Y + 0.3, LBZ], [x * 0.6, Y + 0.3, 3.2], [x, Y + 0.3, TZ + 1.6]], { color: PAL.indigo, r: 0.07, k: 1.6 })));
  return { tws, names, lb, lbl, routes, xs };
}
/** 一条请求：用户 → 负载均衡器 → 某台服务器（res: ok / bad 弹回） */
function reqPath(b, lt, t0, x, { res = 'ok', from = [0.6, Y, 15.5], hold = 0.4 } = {}) {
  const atLB = t0 + 1.0, atW = atLB + 1.4, P1 = [0, Y, LBZ + 0.4], P2 = [x * 0.7, Y, 3.2], P3 = [x, Y, TZ + 2.9];
  const ks = [[t0, from], [atLB, P1], [atLB + 0.6, P2], [atW, P3]];
  if (res === 'bad') ks.push([atW + 0.25, P3], [atW + 0.9, [x, Y, 3.4]], [atW + 1.8, [x * 0.5, Y, 6]]);
  else ks.push([atW + hold, P3]);
  const col = (t) => (t < atW ? C.req : res === 'bad' ? C.bad : C.ok);
  return { p: go(b, lt, ks, { col, ei: 0.4, sq: res === 'bad' && lt > atW && lt < atW + 0.15 ? 0.7 : 1 }), atLB, atW };
}

// ───────── 共用：通知系统地图（来自 ch10 mapWorld / setMap） ─────────
const SV = [[-8, -6], [-8, 0], [-8, 6]];
const QZ = [-6.6, -2.2, 2.2, 6.6], QX0 = -3, QLEN = 10.5;
const WX = 9.6;
const CX = 25, CZ = [-12, -4, 4, 12];
const SM = [0, 1, 1, 2];
const CC = [PAL.indigo, PAL.amber, PAL.cyan, 0xf4f1ff];
const CN = ['APNS · iOS push', 'FCM · Android push', 'SMS provider', 'Email provider'];
const QN = ['iOS queue', 'Android queue', 'SMS queue', 'Email queue'];
const DB0 = [[-11.4, -3.6], [-6.2, -4.4]], DB1 = [[-3.5, -12], [2.5, -12]];
const curve = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), false, 'centripetal');
function worker10(color = PAL.cyan) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const base = mesh(new RoundedBoxGeometry(1.7, 0.35, 1.5, 3, 0.12), mat(0x24264d, { rough: 0.5 })); base.position.y = 0.18; inner.add(base);
  const bm = mat(0x4a4f9a, { rough: 0.35, clearcoat: 0.9, shared: false });
  const body = mesh(new RoundedBoxGeometry(1.3, 1.4, 1.1, 4, 0.32), bm); body.position.y = 1.05; inner.add(body);
  const vm = glowMat(color, 2.2); const vis = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.32, 0.1, 2, 0.05), vm); vis.position.set(0, 1.25, 0.55); inner.add(vis);
  const ant = mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.6, 6), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); ant.position.y = 2.0; inner.add(ant);
  const bm2 = glowMat(color, 2.6); const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), bm2); bulb.position.y = 2.36; inner.add(bulb);
  const arms = [-1, 1].map((sx) => { const a = mesh(new RoundedBoxGeometry(0.22, 0.7, 0.22, 2, 0.08), bm); a.position.set(sx * 0.78, 1.0, 0.1); inner.add(a); return a; });
  const o = {
    g, inner,
    visor(c, k = 2.2) { setGlow(vm, c, k); setGlow(bm2, c, k + 0.4); return o; },
    show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
    work(t, on = 1) { arms[0].rotation.x = Math.sin(t * 9) * 0.6 * on; arms[1].rotation.x = -Math.sin(t * 9) * 0.6 * on; return o; },
  };
  return o;
}
function belt10(len, color) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const base = mesh(new RoundedBoxGeometry(len, 0.4, 2.0, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); base.position.set(len / 2, 0.2, 0); inner.add(base);
  const rm = glowMat(color, 1.5);
  for (const sz of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.07), rm); r.position.set(len / 2, 0.42, sz * 0.98); inner.add(r); }
  const N = Math.round(len / 0.75), sm = glowMat(color, 0.8), st = [];
  for (let k = 0; k < N; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 1.7), sm); m.position.y = 0.41; inner.add(m); st.push(m); }
  const o = {
    g,
    flow(t, v = 0.9) { st.forEach((m, k) => { m.position.x = 0.2 + ((((k * 0.75 + t * v) % (len - 0.4)) + (len - 0.4)) % (len - 0.4)); }); return o; },
    grow(k) { inner.scale.x = Math.max(0.001, k); g.visible = k > 0.01; return o; },
  };
  return o;
}
function link(color, r = 0.08) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 8), glowMat(color, 2)), up = V(0, 1, 0), d = V();
  const o = { g: m, set(a, b, vis = 1) { d.subVectors(b, a); m.position.copy(a).addScaledVector(d, 0.5); m.scale.set(1, Math.max(0.001, d.length()), 1); m.quaternion.setFromUnitVectors(up, d.clone().normalize()); m.visible = vis > 0.01; return o; }, color(c, k = 2) { setGlow(m.material, c, k); return o; } };
  return o;
}
const pool = (K, n, scale = 1) => Array.from({ length: n }, () => place(K.root, bit({ color: C.req, scale })));
/** 沿曲线匀速发送的一串消息（纯函数）：spawn 间隔 1/rate */
function stream(pl, cv, t, { t0 = -30, t1 = 1e9, rate = 1, speed = 7, color = C.req, phase = 0, uMax = 1, scale = 1, clear = true } = {}) {
  if (clear) pl.forEach((b) => b.show(0));
  const L = cv.getLength(), T = (L * uMax) / speed;
  const j0 = Math.max(0, Math.ceil((t - T - t0) * rate - phase)), j1 = Math.floor((t - t0) * rate - phase);
  for (let j = j0; j <= j1; j++) {
    const s = t0 + (j + phase) / rate; if (s > t1) break;
    const u = ((t - s) * speed) / L; if (u < 0 || u > uMax) continue;
    const b = pl[j % pl.length], p = cv.getPointAt(u), q = cv.getPointAt(Math.min(1, u + 0.01));
    const c = typeof color === 'function' ? color(u, j) : color;
    b.at(p.x, p.y + hop((((t * 2.4 + j * 0.37) % 1) + 1) % 1) * 0.18, p.z).look(q.x, q.z).tint(c).squash(1).show(scale * Math.min(eOut(u * 20), 1 - P(u, uMax - 0.03, uMax)));
  }
}
function mapWorld(K, { seed = 10 } = {}) {
  const R = K.root;
  place(R, island({ r: 15, seed, tiles: true }), 0, 0, 0);
  const trig = new THREE.Group(); place(R, trig, -26.5, -0.4, 0);
  trig.add(island({ r: 5.6, seed: seed + 1, top: 0x3b4f72 }).g);
  const TT = [[-1.6, -1.8, 3.2], [1.2, 2.1, 2.6], [1.8, -1.6, 3.8]].map(([x, z, h], i) => { const t = tower({ w: 2, d: 2, h, color: 0x463a7e, seed: seed * 7 + i }); t.g.position.set(x, 1.2, z); trig.add(t.g); return t; });
  const tl = place(R, label('Trigger services', { size: 0.68, color: '#e0e1ff', border: PAL.indigo }), -26.5, 7.4, 0);
  const sv = SV.map(([x, z], i) => place(R, tower({ w: 3, d: 3, h: 6.5, color: 0x3b3f82, seed: seed * 3 + i }), x, Y, z));
  const svl = place(R, label('Notification server', { size: 0.62, color: '#cff6ff', border: PAL.cyan }), -8, Y + 9.4, 0);
  const silos = [place(R, silo({ r: 1.25, h: 2.8, color: PAL.indigo })), place(R, silo({ r: 1.25, h: 2.8, color: PAL.amber }))];
  const sl = [place(R, label('Database', { size: 0.58, color: '#e0e1ff', bg: 'rgba(14,16,44,0.8)' })), place(R, label('Cache', { size: 0.58, color: '#ffe7b0', bg: 'rgba(14,16,44,0.8)' }))];
  const links = [place(R, link(PAL.amber)), place(R, link(PAL.amber))];
  const belts = QZ.map((z, i) => place(R, belt10(QLEN, CC[i]), QX0, Y, z));
  const ql = QZ.map((z, i) => place(R, label(QN[i], { size: 0.55, color: '#ffffff', bg: 'rgba(14,16,44,0.78)' }), QX0 + 1.6, Y + 1.0, z + 1.4));
  const wk = QZ.map((z, i) => { const w = place(R, worker10(CC[i]), WX, Y, z); w.g.rotation.y = Math.PI / 2; return w; });
  const chans = CZ.map((z, i) => {
    const g = new THREE.Group(); place(R, g, CX, -0.6, z);
    g.add(island({ r: 3.8, seed: seed + 10 + i, top: [0x3b4a72, 0x4a4060, 0x2f5a5e, 0x4a3f6e][i], deco: false }).g);
    const tw = tower({ w: 2.2, d: 2.2, h: 4.0, color: 0x2f3368, light: CC[i], seed: seed + 20 + i }); tw.g.position.set(-0.4, 1.2, 0); g.add(tw.g);
    const lb = label(CN[i], { size: 0.6, color: '#ffffff', border: CC[i] }); lb.g.position.set(-0.4, 8.0, 0); g.add(lb.g);
    return { g, tw, lb };
  });
  const wB = QZ.map((z, i) => place(R, beam([[WX + 0.9, Y + 1.3, z], [17.5, Y + 5.5, (z + CZ[i]) / 2], [CX - 2.2, CY + 1.4, CZ[i]]], { color: CC[i], r: 0.07, k: 1.4 })));
  const dB = CZ.map((z, i) => place(R, beam([[-6.5, Y + 4.5, 0], [6, Y + 11, z * 0.45], [CX - 2.2, CY + 2.2, z]], { color: PAL.cyan, r: 0.07, k: 1.3 })));
  const tB = place(R, beam([[-22.5, 1.6, 0], [-17, 4.0, 0], [-10.2, Y + 1.0, 0]], { color: PAL.indigo, r: 0.07, k: 1.3 }));
  const cvOf = (srv, i) => { const s = SV[srv][1], z = QZ[i], mid = (z + CZ[i]) / 2; return curve([[-22.5, 1.0, 0], [-17, 3.4, 0], [-11.6, Y, s * 0.5], [-8, Y, s], [-5, Y + 0.3, (s + z) / 2], [QX0, Y + 0.42, z], [QX0 + QLEN, Y + 0.42, z], [WX, Y + 0.6, z], [WX + 1.2, Y + 1.0, z], [17.5, Y + 5.2, mid], [CX - 2.2, CY + 1.0, CZ[i]]]); };
  const cv = QZ.map((z, i) => cvOf(SM[i], i));
  const cvAlt = cvOf(1, 3); // 本课新增：最前面那台倒下后，邮件渠道改走中间那台
  const cvD = CZ.map((z) => curve([[-22.5, 1.0, 0], [-17, 3.4, 0], [-11.6, Y, 0], [-8, Y + 1.5, 0], [-6.5, Y + 4.1, 0], [6, Y + 10.6, z * 0.45], [CX - 2.2, CY + 1.8, z]]));
  return { trig, TT, tl, sv, svl, silos, sl, links, belts, ql, wk, chans, wB, dB, tB, cv, cvAlt, cvD };
}
/** 设置地图状态（每帧调用）。本课改动：dead2 让最前面的服务器倒下（split 的结尾） */
function setMap(m, lt, o = {}) {
  const { srv = 1, sk = 1, silo = 1, q = 1, w = 1, wb = 1, db = 0, dbCol = PAL.cyan, ch = 1, trig = 1, dead = 0, hot = 0, svl = 0, ql = 0, chl = 1, tl = 1, tb = 1, dead2 = 0 } = o;
  m.sv.forEach((t, i) => {
    const k = i === 1 ? 1 : srv; t.g.visible = k > 0.01; t.g.scale.set(1, Math.max(0.01, k), 1); t.blink(i === 2 && dead2 > 0.5 ? -1 : lt);
    t.load(i === 1 ? 1 - dead * 0.92 : i === 2 ? 1 - dead2 * 0.92 : 1); t.hot(i === 1 ? hot : i === 2 ? dead2 : 0);
    t.g.rotation.z = i === 2 ? dead2 * 0.12 : 0;
  });
  m.svl.show(svl);
  m.silos.forEach((s, i) => {
    const x = lerp(DB0[i][0], DB1[i][0], eIO(sk)), z = lerp(DB0[i][1], DB1[i][1], eIO(sk)), hp = hop(eIO(sk)) * 2.5;
    s.g.position.set(x, Y + hp, z); s.g.visible = silo > 0.01; s.g.scale.setScalar(Math.max(0.01, silo));
    m.sl[i].g.position.set(x, Y + hp + 4.1, z); m.sl[i].show(silo * (o.sll ?? 0));
    m.links[i].set(V(-8, Y + 1.6, -0.5), V(x, Y + 1.6, z), silo * (1 - P(sk, 0, 0.15)));
  });
  m.belts.forEach((b, i) => b.grow(typeof q === 'number' ? q : q[i]).flow(lt));
  m.ql.forEach((l) => l.show(ql));
  m.wk.forEach((x, i) => x.show(typeof w === 'number' ? w : w[i]).work(lt + i * 0.3).visor(CC[i]));
  m.wB.forEach((b) => { b.flow(lt * 0.8).draw(wb); });
  m.dB.forEach((b) => { b.color(dbCol, 1.3).flow(lt * 0.8).alpha(db); b.g.visible = db > 0.01; });
  m.tB.flow(lt * 0.8).draw(tb); m.tB.g.visible = tb > 0.01 && trig > 0.01;
  m.chans.forEach((c, i) => { const k = typeof ch === 'number' ? ch : ch[i]; c.g.visible = k > 0.01; c.g.scale.setScalar(Math.max(0.01, k)); c.tw.blink(lt + i); c.tw.hot(0); c.lb.show(k > 0.5 ? (typeof chl === 'number' ? chl : chl[i]) : 0); });
  m.trig.visible = trig > 0.01; m.trig.scale.setScalar(Math.max(0.01, trig)); m.TT.forEach((t) => t.blink(lt)); m.tl.show(trig * tl);
}

// ───────── 场景 ─────────
export const scenes = {
  // ───────── 片头：一座小岛、一台服务器，远处是未来城市的蓝图（ch01 title） ─────────
  title: {
    mood: 'title',
    build(K) {
      place(K.root, island({ r: 8, seed: 2, tiles: true }), 0, 0, 0);
      const tw = place(K.root, tower({ w: 2.8, d: 2.8, h: 4.2, color: TWC[0], seed: 3 }), 0, Y, -0.5);
      const plots = [[-18, -3, -10, 6], [16, -4, -16, 6.5], [-2, -6, -26, 7], [24, -2, 2, 5], [-26, -4, 6, 5.5], [8, -7, -34, 6]];
      const ghosts = [];
      plots.forEach(([x, y, z, r], i) => {
        place(K.root, island({ r, seed: 20 + i, deco: i % 2 === 0 }), x, y, z);
        for (let k = 0; k < 3; k++) { const h = 3 + rnd(i * 5 + k) * 5, w = 1.8 + rnd(i * 3 + k) * 1.4; const gq = blueprint(w, h, w, PAL.cyan); gq.position.set(x + (k - 1) * (w + 0.8), y + Y, z + (rnd(i + k * 7) - 0.5) * 2); K.root.add(gq); ghosts.push(gq); }
      });
      const bits = crowd(K.root, 4);
      return { tw, ghosts, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(26, 20, p), lerp(17, 13, p), lerp(30, 25, p)], [lerp(-14, -12, p), lerp(3, 2.4, p), lerp(-1, 0, p)], 34);
      K.fx.dof(0.5, 0.22, 2.4);
      s.tw.blink(lt); s.tw.load(0.8);
      s.ghosts.forEach((g, i) => { g.children[0].material.opacity = (0.18 + 0.22 * (0.5 + 0.5 * Math.sin(lt * 1.6 + i))) * eOut(P(lt, 0.6 + i * 0.12, 1.6 + i * 0.12)); });
      s.bits.forEach((b, i) => { const a = i * 1.57 + lt * 0.5, r = 4.2; b.at(Math.cos(a) * r, Y + hop((((lt * 1.8 + i * 0.3) % 1) + 1) % 1) * 0.3, Math.sin(a) * r - 0.5).face(a + Math.PI).tint(C.req).show(1); });
    },
  },

  // ───────── 问题：一台服务器包办 → 分层（ch01 single） ─────────
  single: {
    mood: 'calm', stage: 'Problem · One server does it all', portrait: { view: { w: 1120 }, hud: [1326, 646, 1874, 850] },
    build(K) {
      place(K.root, island({ r: 9, seed: 5, tiles: true }), 0, 0, 0);
      place(K.root, island({ r: 4.6, seed: 6, top: 0x3b4f72, deco: false }), -15, -0.8, 9);
      const dbI = place(K.root, island({ r: 5, seed: 7, top: 0x3a3f6e, deco: true }), 15, -1.2, -4);
      const base = place(K.root, plinth(8.4, 5.2, PAL.cyan), 0, Y, -0.6);
      const web = place(K.root, tower({ w: 2.8, d: 2.8, h: 5.2, color: TWC[0], seed: 11 }), -2.1, Y + 0.5, -1.2);
      const db = place(K.root, silo({ r: 1.0, h: 2.4, color: C.db }), 1.6, Y + 0.5, -1.6);
      const ca = place(K.root, crate(C.cache, 1.3, 0.8), 1.7, Y + 0.5 + 0.4, 1.0);
      const lw = tg(K.root, 'Web', TAG.cy, 0.6), ld = tg(K.root, 'Database', TAG.ind, 0.6), lc = tg(K.root, 'Cache', TAG.pink, 0.6);
      const ls = tg(K.root, 'One server', TAG.plain, 0.62);
      const dns = place(K.root, signpost(PAL.amber), -13.5, Y - 0.8, 7.6);
      const ldns = tg(K.root, 'DNS', TAG.amb, 0.75);
      const route = beam([[-13, Y - 0.6, 8.6], [-8, Y + 2.2, 7], [-3, Y + 0.6, 4.6], [-0.5, Y, 3.4]], { color: PAL.cyan, r: 0.06, k: 1.2 });
      K.root.add(route.g);
      const dbBeam = beam([[1.5, Y + 1.5, -1.4], [8, Y + 4.2, -3], [14.5, Y + 1.2, -4]], { color: PAL.indigo, r: 0.08, k: 1.6 });
      K.root.add(dbBeam.g);
      const ldb2 = tg(K.root, 'Data tier · own server', TAG.ind, 0.66);
      const lweb2 = tg(K.root, 'Web tier', TAG.cy, 0.66);
      const hot = tg(K.root, 'Fighting for CPU and memory', TAG.red, 0.7);
      const u = place(K.root, bit({ color: C.req, scale: 1.25 }));
      const lu = tg(K.root, 'api.mysite.com', { ...TAG.cy, font: MONO }, 0.6, MONO);
      const pk = place(K.root, pkt1(PAL.lime));
      const lpk = tg(K.root, 'HTML / JSON', TAG.ok, 0.58);
      const many = crowd(K.root, 16);
      const tDNS = K.say('DNS turns it'), tReq = K.say('the request goes straight'), tResp = tReq + 1.7, tMany = K.say('As more users arrive', -0.6), tMove = K.say('move the database', -0.2), tTwo = K.say('The two tiers');
      return { base, web, db, ca, lw, ld, lc, ls, dns, ldns, route, dbBeam, ldb2, lweb2, hot, u, lu, pk, lpk, many, dbI, tDNS, tReq, tResp, tMany, tMove, tTwo };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tMove - 1.0, s.tMove + 1.4));
      K.cam.set([lerp(-5, 4, k), lerp(17, 19, k), lerp(34, 35, k)], [lerp(-6.5, 5, k), lerp(1.2, 1.6, k), lerp(3, -1, k)], 38);
      K.fx.dof(0.52, 0.22, 2.2);
      const tA = s.tDNS - 1.6, ip = s.tDNS + 0.4, tGo = s.tReq - 0.3, tArr = tGo + 1.6, tBack = Math.max(s.tResp + 0.3, tArr + 0.5);
      const P0 = [-16.5, Y - 0.8, 10.5], P1 = [-13.3, Y - 0.8, 8.8], P2 = [-0.6, Y, 3.4];
      const up = go(s.u, lt, [[tA, P0], [tA + 1.2, P1], [tGo, P1], ...arcK(tGo, tArr, P1, P2, 2.6).slice(1), [tBack, P2], ...arcK(tBack, tBack + 2.3, P2, P1, 2.6).slice(1), [tBack + 3.0, P1]], { col: (t) => (t > tBack ? C.ok : C.req) });
      follow(s.lu, up, 1.9, up && lt < tArr - 0.2 ? 1 : 0);
      s.lu.set(lt < ip ? 'api.mysite.com' : '15.125.23.214', lt < ip ? '#cff6ff' : '#ffe7b0');
      const pkp = lt > tArr - 0.1 && lt < tBack + 2.3 ? (lt < tBack ? [P2[0] + 0.4, Y + 1.8 + hop(P(lt, tArr - 0.1, tArr + 0.4)) * 1.2, P2[2] - 1.4 * (1 - P(lt, tArr - 0.1, tArr + 0.4))] : (() => { const q = keys(lt, arcK(tBack, tBack + 2.3, P2, P1, 2.6), lin); return [q[0], q[1] + 1.6, q[2]]; })()) : null;
      s.pk.g.visible = !!pkp; if (pkp) s.pk.g.position.set(...pkp);
      follow(s.lpk, pkp, 0.9, pkp ? pulse(lt, tArr, tBack + 2.2, 0.25) : 0);
      setGlow(s.dns.board.material, PAL.amber, 0.8 + 1.2 * pulse(lt, s.tDNS - 0.3, s.tDNS + 0.9, 0.2));
      s.route.flow(lt * 0.8).draw(eOut(P(lt, tGo - 0.8, tGo + 0.4)));
      s.many.forEach((b, i) => {
        const t0 = s.tMany + i * 0.32, a = [-13 + (rnd(i) - 0.5) * 1.4, Y - 0.8, 8.6 + (rnd(i + 5) - 0.5) * 1.4], z = [-0.6 + (rnd(i * 3) - 0.5) * 2.6, Y, 3.4 + rnd(i * 7) * 0.8];
        go(b, lt, arcK(t0, t0 + 2.2, a, z, 2.4), { col: C.req, fout: 0.25 });
      });
      const heat = pulse(lt, s.tMany + 1.6, s.tMove + 0.6, 0.6);
      s.web.hot(heat).load(0.7 + 0.3 * heat); s.web.blink(lt * (1 + heat * 2));
      s.db.color(heat > 0.4 && Math.sin(lt * 14) > 0 ? C.bad : C.db);
      s.ca.glow(0.4 + heat * 0.6); s.ca.tint(heat > 0.4 && Math.sin(lt * 14 + 1) > 0 ? C.bad : C.cache);
      s.web.g.position.x = -2.1 + (heat > 0.3 ? Math.sin(lt * 40) * 0.05 * heat : 0);
      at(s.hot, 0, Y + 7.2, -0.6, pulse(lt, s.tMany + 2.0, s.tMove + 0.2, 0.3));
      // 数据库搬家：从底座飞到专用岛上，并放大
      const mv = eIO(P(lt, s.tMove, s.tMove + 1.6)), dst = [15, Y - 1.2, -4];
      s.db.g.position.set(lerp(1.6, dst[0], mv), lerp(Y + 0.5, dst[1], mv) + hop(mv) * 6, lerp(-1.6, dst[2], mv));
      s.db.g.scale.setScalar(lerp(1, 1.7, eOut(P(lt, s.tMove + 0.6, s.tMove + 1.8))));
      s.db.fill(0.55);
      s.dbBeam.flow(lt).draw(eOut(P(lt, s.tMove + 1.4, s.tTwo + 0.4)));
      at(s.ldb2, 15, Y + 4.4, -4, eOut(P(lt, s.tMove + 1.6, s.tMove + 2.2)));
      at(s.lweb2, -2.1, Y + 7.6, -1.2, eOut(P(lt, s.tMove + 1.6, s.tMove + 2.2)));
      const la = 1 - P(lt, s.tMove - 0.4, s.tMove);
      at(s.lw, -2.1, Y + 7.6, -1.2, eOut(P(lt, 0.6, 1.2)) * (s.hot.L.a > 0.05 ? 0 : 1) * (1 - P(lt, s.tMove + 1.2, s.tMove + 1.6)));
      at(s.ld, 1.6, Y + 3.6, -1.6, eOut(P(lt, 0.9, 1.5)) * la);
      at(s.lc, 1.7, Y + 2.4, 1.0, eOut(P(lt, 1.2, 1.8)) * (1 - P(lt, s.tMany + 1.8, s.tMany + 2.2)));
      at(s.ls, 0, Y + 0.3, 2.6, eOut(P(lt, 0.6, 1.2)) * (1 - P(lt, s.tMany + 1.8, s.tMany + 2.2)));
      at(s.ldns, -13.5, Y + 3.0, 7.6, eOut(P(lt, s.tDNS - 0.8, s.tDNS - 0.2)) * (1 - P(lt, s.tMove - 0.6, s.tMove)));
    },
    hud(s, lt, d, H) {
      users(H, lt, d, 1, 1000, s.tMany - 0.4, s.tMany + 3);
      const a = Math.min(inn(lt, s.tTwo - 0.2), fadeOut(lt, d));
      H.card(1340, 660, 520, { tag: 'TIERS', title: 'Web tier | Data tier', lines: [['Different bottlenecks', H.COL.ink], ['Split them, scale each alone', H.COL.lime]], color: H.COL.indigo, a, size: 24 });
    },
  },

  // ───────── 朴素做法：纵向扩展 → 首领：单点故障（ch01 scale 前半） ─────────
  vertical: {
    mood: 'action', stage: 'Naive way · Vertical scaling',
    build(K) {
      place(K.root, island({ r: 13, seed: 8, tiles: true }), 0, 0, 0);
      const big = place(K.root, tower({ w: 3.8, d: 3.8, h: 6, color: TWC[0], seed: 21 }), 0, Y, -1.5);
      const ceil = new THREE.Group(); K.root.add(ceil);
      const cm = new THREE.Mesh(new THREE.BoxGeometry(9, 0.08, 7), glowMat(PAL.red, 0.8, { opacity: 0.25, additive: true })); ceil.add(cm);
      for (const [w, dd, x, z] of [[9, 0.1, 0, 3.5], [9, 0.1, 0, -3.5], [0.1, 7, 4.5, 0], [0.1, 7, -4.5, 0]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, dd), glowMat(PAL.red, 2.4)); e.position.set(x, 0, z); ceil.add(e); }
      ceil.position.set(0, Y + 10.2, -1.5);
      const lceil = tg(K.root, 'Hardware ceiling', TAG.red, 0.75);
      const chips = ['CPU +', 'RAM +', 'CPU +'].map((t) => tg(K.root, t, TAG.amb, 0.6, MONO));
      const code = tg(K.root, '✓ No code changes', TAG.ok, 0.6);
      const cost = tg(K.root, 'Costs climb as you go up', TAG.amb, 0.62);
      const one = tg(K.root, 'Still only one machine', TAG.red, 0.7);
      const oneR = place(K.root, ring(3.6, { color: PAL.red, w: 0.16, k: 2.2 }), 0, Y + 0.05, -1.5);
      const spark = place(K.root, burst({ color: PAL.red, n: 34, spread: 4, up: 4, seed: 9 }), 0, Y + 5, -1.5);
      const down = tg(K.root, '✕ The whole city stops', TAG.red, 0.85);
      const T = { v: K.say('vertical scaling'), code: K.say('you don\'t change a line of code', -0.3), cap: K.say('But hardware has a ceiling', -0.3), cost: K.say('the higher you go', -0.3), one: K.say('there is still only one machine', -0.3), boss: K.say('That is called a single point of failure', -0.2), fall: K.say('When this machine goes down', 0.1) };
      const early = crowd(K.root, 28);
      const eSpec = early.map((_, i) => ({ t0: 0.2 + i * 0.85, x: (rnd(i * 3) - 0.5) * 2.4 }));
      return { big, ceil, lceil, chips, code, cost, one, oneR, spark, down, early, eSpec, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [12, 9, 27], [0, 4.2, -1.5]], [T.cap - 0.2, [11, 11, 27], [0, 6.2, -1.5]], [T.one, [9, 10, 25], [0, 4.6, -1.5]], [T.fall + 0.6, [8, 12, 28], [0, 4, -0.5]], [d, [7, 13, 30], [0, 4, 0]]]);
      K.cam.set(cam[0], cam[1], 42);
      K.fx.dof(0.5, 0.22, 2.2);
      const crash = lt > T.fall - 0.3;
      K.fx.mood(0xff2244, 0.12 + 0.43 * eOut(P(lt, T.boss - 0.3, T.boss + 0.8)));
      const grow = eOut(P(lt, T.v + 0.4, T.cap + 0.4)), bump = pulse(lt, T.cap + 0.3, T.cap + 0.9, 0.15);
      s.big.g.scale.set(1 + grow * 0.15, 1 + grow * 0.45 - bump * 0.03, 1 + grow * 0.15);
      const fall = eIO(P(lt, T.fall - 0.3, T.fall + 0.6));
      s.big.g.rotation.z = fall * 0.16; s.big.hot(crash ? 1 : 0.3 * pulse(lt, T.one, T.boss + 0.4, 0.3)).load(crash ? 0.05 : 0.85); s.big.blink(crash ? -1 : lt);
      s.spark.play(P(lt, T.fall - 0.3, T.fall + 1.2));
      K.cam.shake(0.3 * pulse(lt, T.fall - 0.3, T.fall + 0.8, 0.15) + 0.12 * bump);
      s.ceil.visible = lt > T.cap - 0.8; s.ceil.children.forEach((m, i) => { if (i) setGlow(m.material, PAL.red, 2.4 + 2 * bump); });
      at(s.lceil, -5.2, Y + 10.4, -1.5, eOut(P(lt, T.cap - 0.4, T.cap + 0.2)) * (1 - P(lt, T.boss - 0.4, T.boss)));
      at(s.cost, 5.6, Y + 10.6, -1.5, pulse(lt, T.cost, T.boss - 0.2, 0.3));
      s.chips.forEach((c, i) => { const t0 = T.v + 0.6 + i * 0.6; at(c, 2.8 + (i % 2) * 0.6, Y + 3 + i * 1.8 + eOut(P(lt, t0, t0 + 0.5)) * 0.4, 0.6, pulse(lt, t0, T.code - 0.2, 0.3)); });
      at(s.code, 3.4, Y + 4.4, 0.6, pulse(lt, T.code, T.cap + 0.2, 0.3));
      at(s.one, 0, Y + 1.0, 3.2, pulse(lt, T.one + 0.2, T.fall, 0.3));
      s.oneR.show(eBack(P(lt, T.one, T.one + 0.5)) * (1 - P(lt, T.fall, T.fall + 0.4))); s.oneR.color(PAL.red, 2 + Math.sin(lt * 8) * 0.6);
      at(s.down, 0, Y + 8.5, 1.5, eOut(P(lt, T.fall + 0.4, T.fall + 0.9)));
      // 请求：倒下前被接住（青柠），倒下后被弹回（红）
      s.early.forEach((b, i) => {
        const sp = s.eSpec[i], arr = sp.t0 + 2.0, z1 = 1.4;
        if (arr < T.fall) { go(b, lt, [[sp.t0, [sp.x, Y, 15]], [arr, [sp.x * 0.4, Y, z1]], [arr + 0.35, [sp.x * 0.2, Y, z1 - 1]]], { col: (t) => (t > arr - 0.1 ? C.ok : C.req) }); return; }
        const k = lt - arr; if (k < 0) { go(b, lt, [[sp.t0, [sp.x, Y, 15]], [arr, [sp.x * 0.4, Y, z1]]]); return; }
        b.at(sp.x * 0.4, Y + hop(P(k, 0, 0.5)) * 0.9, z1 + eOut(P(k, 0, 1.2)) * 3.5).face(Math.PI).tint(C.bad, 0.45).squash(k < 0.12 ? 0.7 : 1).show(1 - P(k, 1.3, 1.7));
      });
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.v + 0.2), 1 - eIn(P(lt, s.T.boss - 0.6, s.T.boss - 0.2)));
      H.card(1340, 560, 520, { tag: 'VERTICAL SCALING', title: 'One bigger machine', lines: [['More CPU and memory: simple', H.COL.ink], ['Has a ceiling, and costs climb', s.T.cost < lt ? H.COL.amber : H.COL.dim], ['Still only one machine', lt > s.T.one ? H.COL.red : H.COL.dim]], color: H.COL.amber, a, size: 24 });
      const b = Math.min(inn(lt, s.T.fall + 1.0), fadeOut(lt, d));
      H.card(1340, 600, 520, { tag: 'SPOF', title: 'One copy: it falls, all stops', lines: [['User requests have nowhere to go', H.COL.red]], color: H.COL.red, a: b, size: 24 });
    },
  },

  // ───────── 横向扩展：服务器池 + 负载均衡器（ch01 scale 后半） ─────────
  horizontal: {
    mood: 'action', stage: 'Another road · Horizontal scaling', portrait: { hud: [1326, 316, 1874, 560] },
    build(K) {
      const w = poolWorld(K, { seed: 9 });
      const T = { h: K.say('horizontal scaling'), pool: K.say('Run several servers', -0.2), lb: K.say('put a load balancer in front', -0.2), addr: K.say('Users only know', -0.2), dist: K.say('it hands each request', -0.6), grow: K.say('add machines to the pool', -0.3), cap: K.say('Capacity is no longer') };
      const addr = tg(K.root, 'The only public address', TAG.ind, 0.6);
      const plus = tg(K.root, '+ Add one', TAG.ok, 0.66);
      const flow = crowd(K.root, 24);
      const fSpec = []; let rr = 0;
      for (let i = 0; i < 24; i++) {
        const t0 = T.dist - 1.0 + i * 0.42, atLB = t0 + 1.0;
        const n = atLB < T.grow + 0.9 ? 2 : 3; fSpec.push({ t0, to: rr % n }); rr++;
      }
      return { w, T, addr, plus, flow, fSpec };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [6, 17, 30], [0, 2.4, 0]], [T.lb, [4, 19, 30], [0.5, 2.4, 1]], [T.grow, [6, 20, 31], [1, 2.4, 0]], [d, [7, 21, 32], [1, 2.4, 0]]]);
      K.cam.set(cam[0], cam[1], 40);
      K.fx.dof(0.52, 0.22, 2.2);
      K.fx.mood(0xff2244, 0.4 * (1 - P(lt, 0.2, T.pool + 0.5)));
      const pop = [1, eBack(P(lt, T.pool + 0.3, T.pool + 0.9)), eBack(P(lt, T.grow, T.grow + 0.6))];
      w.tws.forEach((tw, i) => { rise(tw, pop[i]); tw.blink(lt + i * 0.3); tw.load(0.85); tw.hot(0); tw.g.rotation.z = 0; });
      w.names.forEach((l, i) => at(l, s.w.xs[i], Y + 8.6, TZ, eOut(P(lt, [T.pool - 0.3, T.pool + 0.3, T.grow + 1.0][i] + 0.5, [T.pool - 0.3, T.pool + 0.3, T.grow + 1.0][i] + 1.0))));
      const lbk = eBack(P(lt, T.lb - 0.2, T.lb + 0.5)); w.lb.g.visible = lbk > 0.02; w.lb.g.scale.set(1, Math.max(0.01, lbk), 1);
      at(w.lbl, 0, Y + 5.4, LBZ, eOut(P(lt, T.lb + 0.2, T.lb + 0.7)));
      at(s.addr, 0, Y + 0.3, LBZ + 2.6, pulse(lt, T.addr, T.grow, 0.3));
      w.routes.forEach((r, i) => { r.flow(lt).draw(eOut(P(lt, (i < 2 ? T.dist - 0.4 : T.grow + 0.5), (i < 2 ? T.dist + 0.4 : T.grow + 1.2)))); r.color(PAL.indigo, 1.6); });
      at(s.plus, s.w.xs[2], Y + 8.6, TZ + 0.1, pulse(lt, T.grow + 0.2, T.grow + 1.4, 0.25));
      let open = 0;
      s.flow.forEach((b, i) => { const sp = s.fSpec[i], r = reqPath(b, lt, sp.t0, s.w.xs[sp.to]); open = Math.max(open, pulse(lt, r.atLB - 0.2, r.atLB + 0.5, 0.15)); });
      w.lb.open(open * 0.9).lamp(open > 0.4 ? PAL.lime : PAL.indigo);
    },
    hud(s, lt, d, H) {
      users(H, lt, d, 1000, 10000, s.T.grow - 0.4, s.T.grow + 2);
      const a = Math.min(inn(lt, s.T.lb + 0.4), fadeOut(lt, d));
      H.card(1340, 330, 520, { tag: 'HORIZONTAL SCALING', title: 'Many machines, one job', lines: [['Several servers form a pool', H.COL.ink], ['The load balancer spreads requests', H.COL.mute], ['More machines, more capacity', lt > s.T.grow ? H.COL.lime : H.COL.dim]], color: H.COL.cyan, a, size: 24 });
    },
  },

  // ───────── 冗余：健康检查 + 故障转移（ch01 scale 的下线片段，扩写） ─────────
  failover: {
    mood: 'action', stage: 'Redundancy · One fails, service goes on',
    build(K) {
      const w = poolWorld(K, { seed: 9 });
      const T = { red: K.say('redundancy'), hc: K.say('keeps running health checks', -0.3), down: K.say('Server one goes down', -0.1), pull: K.say('takes server one out', -0.1), re: K.say('sends the traffic to servers two and three', -0.2), feel: K.say('Users barely notice', -0.2), mar: K.say('leave headroom', -0.2), share: K.say('carry the extra share', -0.4) };
      const probes = [0, 1, 2].map(() => place(K.root, orb(PAL.lime)));
      const x1 = tg(K.root, '✕ Down', TAG.red, 0.7);
      const rm = tg(K.root, 'Out of the pool', TAG.amb, 0.6);
      const ok = tg(K.root, '✓ Still responding', TAG.ok, 0.66);
      const smoke = place(K.root, burst({ color: PAL.red, n: 24, spread: 2.6, up: 3, seed: 12 }), XS[0], Y + 4, TZ);
      const flow = crowd(K.root, 34);
      const fSpec = []; let rr = 0;
      for (let i = 0; i < 34; i++) {
        const t0 = -0.6 + i * 0.5, atLB = t0 + 1.0;
        let to; if (atLB < T.pull + 0.3) { to = rr % 3; rr++; } else { to = 1 + (i % 2); }
        const atW = atLB + 1.4; fSpec.push({ t0, to, res: to === 0 && atW > T.down + 0.2 ? 'bad' : 'ok' });
      }
      return { w, T, probes, x1, rm, ok, smoke, flow, fSpec, PER: 1.8 };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [5, 20, 31], [0.5, 2.4, 0]], [T.down - 0.3, [2, 18, 29], [0.8, 2.6, 0]], [T.re + 0.6, [4, 20, 31], [1, 2.4, 0]], [T.mar, [6, 21, 32], [1.5, 2.4, 0]], [d, [6, 21, 32], [1.5, 2.4, 0]]]);
      K.cam.set(cam[0], cam[1], 40);
      K.fx.dof(0.52, 0.22, 2.2);
      const dead = eOut(P(lt, T.down, T.down + 0.5)), pulled = P(lt, T.pull, T.pull + 0.8);
      const strain = eOut(P(lt, T.mar, T.mar + 1.2));
      w.tws.forEach((tw, i) => { rise(tw, 1); const dd = i === 0 ? dead : 0; tw.hot(i === 0 ? dd : 0.35 * strain).load(i === 0 ? 1 - dd * 0.92 : 0.85 + 0.15 * strain); tw.blink(i === 0 && dd > 0.5 ? -1 : lt + i * 0.3); tw.g.rotation.z = i === 0 ? dd * 0.1 : 0; });
      s.smoke.play(P(lt, T.down, T.down + 1.2));
      K.cam.shake(0.2 * pulse(lt, T.down, T.down + 0.6, 0.12));
      w.names.forEach((l, i) => at(l, w.xs[i], Y + 8.6, TZ, 1 - (i === 0 ? P(lt, T.down, T.down + 0.3) : 0)));
      at(s.x1, w.xs[0], Y + 8.0, TZ, eOut(P(lt, T.down + 0.1, T.down + 0.5)));
      at(s.rm, w.xs[0] * 0.55, Y + 2.6, 2.6, pulse(lt, T.pull + 0.3, T.feel + 0.6, 0.3));
      at(w.lbl, 0, Y + 5.4, LBZ, 1);
      w.routes.forEach((r, i) => { r.flow(lt); if (i === 0) { r.draw(1 - eIn(pulled) * 0.999).color(dead > 0.3 ? PAL.red : PAL.indigo, dead > 0.3 ? 1.0 : 1.6); } else r.draw(1).color(PAL.indigo, 1.6 + 0.6 * strain); });
      // 健康检查探针：负载均衡器 → 各台 → 回来（下线那台不回，变红）
      const hcOn = inn(lt, T.hc - 0.4);
      s.probes.forEach((pb, i) => {
        const ph = ((((lt - T.hc) / s.PER - i * 0.12) % 1) + 1) % 1, x = w.xs[i];
        const A = V(0, Y + 2.6, LBZ - 0.4), B = V(x, Y + 2.6, TZ + 1.8);
        const out = ph < 0.5, k = out ? ph * 2 : (ph - 0.5) * 2;
        const deadNow = i === 0 && lt > T.down;
        const p = out ? A.clone().lerp(B, eIO(k)) : B.clone().lerp(A, eIO(k));
        pb.color(deadNow ? PAL.red : PAL.lime).at(p, hcOn * (deadNow && !out ? 0 : 0.75) * Math.min(1, Math.sin(k * Math.PI) * 4 + 0.2));
      });
      let open = 0, anyOk = 0;
      s.flow.forEach((b, i) => { const sp = s.fSpec[i], r = reqPath(b, lt, sp.t0, w.xs[sp.to], { res: sp.res }); open = Math.max(open, pulse(lt, r.atLB - 0.2, r.atLB + 0.5, 0.15)); });
      w.lb.open(open * 0.9).lamp(open > 0.4 ? PAL.lime : PAL.indigo);
      at(s.ok, 3.5, Y + 0.4, 6.4, pulse(lt, T.feel, T.mar, 0.3));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      const a = Math.min(inn(lt, T.hc), 1 - eIn(P(lt, T.mar - 0.5, T.mar - 0.1)));
      H.card(1340, 400, 520, { tag: 'HEALTH CHECK', title: 'No reply? Out of the pool', lines: [['Probe every machine regularly', H.COL.ink], ['Traffic goes to healthy ones only', H.COL.lime]], color: H.COL.lime, a, size: 24 });
      const b = Math.min(inn(lt, T.mar), fadeOut(lt, d));
      if (b <= 0) return;
      H.panel(1340, 400, 520, 250, { accent: H.COL.amber, a: b });
      H.txt('HEADROOM (EXAMPLE)', 1364, 442, { size: 19, weight: 800, color: H.COL.amber, ls: 3, a: b });
      H.txt('Three machines at 60% each', 1364, 498, { size: 24, weight: 700, a: b });
      H.statBar(1364, 540, 470, 'Normal', 0.6, { color: H.COL.cyan, a: b, size: 22 });
      const k = eOut(P(lt, T.share, T.share + 0.8));
      H.txt('One down: two at 90% each', 1364, 592, { size: 24, weight: 700, a: b * lerp(0.3, 1, k) });
      H.statBar(1364, 628, 470, 'Failure', lerp(0.6, 0.9, k), { color: H.COL.amber, a: b * lerp(0.3, 1, k), size: 22 });
    },
  },

  // ───────── 无状态 Web 层（ch01 stateless） ─────────
  stateless: {
    mood: 'calm', stage: 'Pitfall · Sessions', portrait: { hud: [1326, 626, 1874, 830] },
    build(K) {
      place(K.root, island({ r: 14, seed: 12, tiles: true }), 0, 0, 0);
      const xs = [-6.5, 0, 6.5, 12];
      const ws = xs.map((x, i) => place(K.root, tower({ w: 3, d: 3, h: 5.6, color: TWC[(i + 1) % 5], seed: 50 + i }), x, Y, TZ));
      const lws = xs.slice(0, 3).map((x, i) => tg(K.root, `Server ${i + 1}`, TAG.cy, 0.6));
      const lb = place(K.root, gate({ w: 4.6, h: 3.2, color: PAL.indigo }), 0, Y, 8.8);
      const me = place(K.root, bit({ color: C.req, scale: 1.5 }));
      const lme = tg(K.root, 'You', TAG.cy, 0.62);
      const ses = place(K.root, coin(PAL.amber)); ses.g.scale.setScalar(1.3);
      const lses = tg(K.root, 'Session · in server 1\'s memory', TAG.amb, 0.6);
      const SP = [-12, 5]; const store = place(K.root, silo({ r: 1.7, h: 3.2, color: PAL.amber }), SP[0], Y, SP[1]);
      const lstore = tg(K.root, 'Shared storage · sessions', TAG.amb, 0.7);
      const links = xs.map((x) => { const bm = beam([[x, Y + 3, TZ], [(x + SP[0]) / 2, Y + 6 + Math.abs(x - SP[0]) * 0.15, (SP[1] + TZ) / 2], [SP[0], Y + 3.2, SP[1]]], { color: PAL.amber, r: 0.06, k: 1.5 }); K.root.add(bm.g); return bm; });
      const relog = tg(K.root, '✕ Who are you? Log in again', TAG.red, 0.68);
      const okl = tg(K.root, '✓ Knows you', TAG.ok, 0.7);
      const auto = tg(K.root, '+ Auto scale out', TAG.ok, 0.66);
      const reqs = crowd(K.root, 5, C.req, 1.0);
      const tLog = K.say('your login state', -0.4), tNext = K.say('The next request', -0.2), tMv = K.say('Move sessions into', -0.2), tSL = K.say('any server can handle'), tAny = K.say('When traffic rises', -2.4), tUp = K.say('When traffic rises', -0.2), tDn = K.say('When it falls', -0.2);
      const R = [[tLog, 0, 'login'], [tNext, 1, 'fail'], [tSL - 0.6, 1, 'ok'], [tAny, 2, 'ok'], [tAny + 0.8, 0, 'ok']];
      return { SP, xs, ws, lws, lb, me, lme, ses, lses, store, lstore, links, relog, okl, auto, reqs, R, tLog, tNext, tMv, tSL, tAny, tUp, tDn };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), back = eIO(P(lt, s.tMv - 0.6, s.tMv + 1.2));
      K.cam.set([lerp(2, 5, p), lerp(21, 23, back), lerp(31, 33, back)], [lerp(-1, 0.5, p), 1.6, lerp(2.5, 1.5, back)], 43.5);
      K.fx.dof(0.52, 0.22, 2.2);
      s.ws.forEach((tw, i) => { tw.blink(lt + i * 0.3); tw.load(0.85); if (i === 3) { const k = eBack(P(lt, s.tUp, s.tUp + 0.6)) * (1 - eIO(P(lt, s.tDn, s.tDn + 0.9))); rise(tw, k); } });
      s.lws.forEach((l, i) => at(l, s.xs[i], Y + 8.4, TZ, eOut(P(lt, 0.6, 1.1))));
      s.me.at(0, Y, 13.5).face(Math.PI).tint(C.req).show(1).squash(1 + 0.04 * Math.sin(lt * 3));
      at(s.lme, 0, Y + 2.2, 13.5, eOut(P(lt, 0.4, 0.9)));
      const sk = eBack(P(lt, s.tMv, s.tMv + 0.7)); s.store.g.visible = sk > 0.02; s.store.g.scale.set(1, Math.max(0.01, sk), 1); s.store.fill(0.4);
      at(s.lstore, s.SP[0], Y + 5, s.SP[1], eOut(P(lt, s.tMv + 0.4, s.tMv + 0.9)));
      s.links.forEach((l, i) => { const vis = i < 3 ? 1 : s.ws[3].g.visible ? s.ws[3].g.scale.y : 0; l.flow(lt).draw(eOut(P(lt, s.tMv + 0.8, s.tMv + 1.6)) * (vis > 0.6 ? 1 : 0)); });
      const tIn = s.R[0][0] + 2.3, mv = eIO(P(lt, s.tMv + 0.6, s.tMv + 1.6));
      const sp = [lerp(s.xs[0], s.SP[0], mv), lerp(Y + 3.2, Y + 4.4, mv) + hop(mv) * 4, lerp(TZ + 2.5, s.SP[1], mv)];
      s.ses.g.position.set(...sp); s.ses.g.rotation.set(0, lt * 2, 0); s.ses.show(1.7 * eBack(P(lt, tIn, tIn + 0.4)));
      s.lses.g.position.set(sp[0], sp[1] + 1.4, sp[2]); s.lses.show(pulse(lt, tIn + 0.2, s.tMv + 0.4, 0.3));
      let open = 0;
      s.reqs.forEach((b, i) => {
        const [t0, to, res] = s.R[i], x = s.xs[to], atLB = t0 + 0.9, atW = atLB + 1.3;
        open = Math.max(open, pulse(lt, atLB - 0.2, atLB + 0.6, 0.15));
        const P0 = [0.6, Y, 12.5], P1 = [0, Y, 9.1], P2 = [x * 0.7, Y, 3.4], P3 = [x, Y, TZ + 2.9];
        const ks = [[t0, P0], [atLB, P1], [atLB + 0.6, P2], [atW, P3]];
        if (res === 'fail') ks.push([atW + 0.3, P3], [atW + 0.9, [x, Y, 3.6]], [atW + 2.0, [x * 0.5, Y, 6]]);
        else ks.push([atW + 0.4, P3]);
        const col = (t) => (t < atW ? C.req : res === 'fail' ? C.bad : C.ok);
        go(b, lt, ks, { col, ei: 0.4, sq: res === 'fail' && lt > atW && lt < atW + 0.15 ? 0.7 : 1 });
      });
      s.lb.open(open * 0.9).lamp(open > 0.4 ? PAL.lime : PAL.indigo);
      const tf = s.R[1][0] + 2.2;
      at(s.relog, s.xs[1], Y + 3.2, 3.6, pulse(lt, tf, s.tMv + 0.2, 0.3));
      const to2 = s.R[2][0] + 2.2;
      at(s.okl, s.xs[1], Y + 3.2, 3.2, pulse(lt, to2, to2 + 2.2, 0.3));
      s.auto.set(lt < s.tDn ? '+ Auto scale out' : '− Auto scale in', lt < s.tDn ? '#e6ffd6' : '#ffe7b0');
      at(s.auto, s.xs[3], Y + 8.2, TZ, pulse(lt, s.tUp + 0.3, s.tDn + 0.9, 0.25));
    },
    hud(s, lt, d, H) {
      users(H, lt, d, 10000, 50000, s.tUp - 0.4, s.tUp + 1.6);
      const a = Math.min(inn(lt, s.tSL - 0.2, 0.6), fadeOut(lt, d));
      H.card(1340, 640, 520, { tag: 'STATELESS', title: 'Sessions in shared storage', lines: [['Any server handles any request', H.COL.ink], ['So the tier scales with traffic', H.COL.mute]], color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 新做 · 取舍：粘性会话 vs 共享存储 ─────────
  sticky: {
    mood: 'calm', stage: 'Trade-off · Sticky sessions',
    build(K) {
      const w = poolWorld(K, { seed: 14 });
      const U = [[-6, Y, 11.6], [6, Y, 11.6]];
      const us = U.map((p) => place(K.root, bit({ color: C.req, scale: 1.4 }), ...p));
      const uL = ['User A', 'User B'].map((t) => tg(K.root, t, TAG.cy, 0.56));
      const UC = [PAL.amber, PAL.indigo], DEST = [0, 1];
      const sb = DEST.map((to, i) => place(K.root, beam([[U[i][0], Y + 0.25, U[i][2] - 0.6], [U[i][0] * 0.4, Y + 0.25, LBZ + 1.6], [0, Y + 0.25, LBZ], [XS[to] * 0.6, Y + 0.6, 3.2], [XS[to], Y + 0.6, TZ + 1.6]], { color: UC[i], r: 0.08, k: 1.6, dash: 18 })));
      // 每台身上挂着各自用户的会话（小硬币）
      const sesA = [0, 1, 2].map(() => place(K.root, coin(PAL.amber)));   // 一号：甲等 3 人
      const sesB = [0, 1, 2].map(() => place(K.root, coin(PAL.indigo)));    // 二号：乙等 3 人
      const boom = place(K.root, burst({ color: PAL.amber, n: 26, spread: 2.6, up: 2.6, seed: 15 }), XS[0], Y + 6.6, TZ);
      const smoke = place(K.root, burst({ color: PAL.red, n: 20, spread: 2.2, up: 2.6, seed: 16 }), XS[0], Y + 4, TZ);
      const reqs = crowd(K.root, 10);
      const T = { st: K.say('sticky sessions', -0.2), same: K.say('the same user always goes', -0.4), small: K.say('A small change', -0.2), down: K.say('But when that server goes down', -0.1), lost: K.say('every session on it is lost', -0.3), drain: K.say('to take a machine out', -0.3), wait: K.say('you must wait for its users', -0.3), temp: K.say('treat it as a stopgap', -0.3), mem: K.say('stateless does not mean there is no state', -0.3) };
      const SP = [-11.2, 3.4], store = place(K.root, silo({ r: 1.6, h: 3, color: PAL.amber }), SP[0], Y, SP[1]);
      const links = XS.map((x) => place(K.root, beam([[x, Y + 3, TZ], [(x + SP[0]) / 2, Y + 6 + Math.abs(x - SP[0]) * 0.15, (SP[1] + TZ) / 2], [SP[0], Y + 3.0, SP[1]]], { color: PAL.amber, r: 0.06, k: 1.5 })));
      const L = { store: tg(K.root, 'Shared storage · state lives here', TAG.amb, 0.64), lost: tg(K.root, '✕ Sessions lost · log in again', TAG.red, 0.66), drain: tg(K.root, '', TAG.amb, 0.62), stick: tg(K.root, 'Sticky: A → 1, B → 2', TAG.ind, 0.6) };
      // 请求：甲 → 一号，乙 → 二号（交替）
      const R = Array.from({ length: 10 }, (_, i) => ({ who: i % 2, t0: T.same - 1.0 + Math.floor(i / 2) * 1.5 + (i % 2) * 0.5 }));
      return { w, U, SP, store, links, us, uL, UC, sb, sesA, sesB, boom, smoke, reqs, R, T, L };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [4, 21, 33], [1, 2.6, 1]], [T.down - 0.4, [2, 20, 32], [1, 2.8, 0.8]], [T.drain, [4, 20, 32], [1.5, 2.8, 0.8]], [T.mem, [4, 22, 34], [0.5, 2.6, 1]], [d, [4, 22, 34], [0.5, 2.6, 1]]]);
      K.cam.set(cam[0], cam[1], 40);
      K.fx.dof(0.52, 0.22, 2.2);
      const heal = eIO(P(lt, T.mem + 0.2, T.mem + 1.2)), dead = eOut(P(lt, T.down, T.down + 0.5)) * (1 - heal);
      const sk = eBack(P(lt, T.mem + 1.0, T.mem + 1.7)); rise(s.store, sk); s.store.fill(0.5);
      at(s.L.store, s.SP[0] + 1, Y + 4.8, s.SP[1], inn(lt, T.mem + 1.4));
      s.links.forEach((l) => l.flow(lt).draw(eOut(P(lt, T.mem + 1.6, T.mem + 2.5))));
      w.tws.forEach((tw, i) => { rise(tw, 1); const dd = i === 0 ? dead : 0; tw.hot(dd).load(1 - dd * 0.92); tw.blink(i === 0 && dd > 0.5 ? -1 : lt + i * 0.3); tw.g.rotation.z = i === 0 ? dd * 0.1 : 0; });
      s.smoke.play(P(lt, T.down, T.down + 1.2)); s.boom.play(P(lt, T.down + 0.3, T.down + 1.4));
      w.names.forEach((l, i) => at(l, w.xs[i], Y + 8.9, TZ, i === 1 ? 1 - pulse(lt, T.drain, T.mem, 0.3) : 1));
      at(w.lbl, 0, Y + 5.4, LBZ, 1);
      w.routes.forEach((r) => r.flow(lt).color(PAL.indigo, 1.6).draw(heal));
      s.sb.forEach((b, i) => b.flow(lt).draw(eOut(P(lt, T.st + 0.3 + i * 0.3, T.st + 1.2 + i * 0.3)) * (1 - heal)).color(i === 0 && dead > 0.3 ? PAL.red : s.UC[i], i === 0 && dead > 0.3 ? 1.0 : 1.6));
      at(s.L.stick, 0, Y + 0.3, LBZ + 2.2, pulse(lt, T.same, T.down, 0.3));
      // 会话硬币：一号 3 枚（倒下时炸掉）、二号 3 枚（下线时一枚枚消失）
      const ring3 = (arr, x, vis) => arr.forEach((c, j) => { const a = lt * 1.2 + j * 2.09; c.g.position.set(x + Math.cos(a) * 1.6, Y + 6.8 + Math.sin(lt * 2 + j) * 0.1, TZ + Math.sin(a) * 1.6); c.g.rotation.set(0, lt * 2 + j, 0); c.show(vis[j]); });
      ring3(s.sesA, XS[0], [0, 1, 2].map(() => inn(lt, T.st + 0.4) * (1 - P(lt, T.down + 0.3, T.down + 0.5))));
      const gone = [0, 1, 2].map((j) => P(lt, T.wait + 0.4 + j * 0.7, T.wait + 0.8 + j * 0.7));
      ring3(s.sesB, XS[1], gone.map((g) => inn(lt, T.st + 0.4) * (1 - g)));
      const left = 3 - gone.filter((g) => g >= 1).length;
      s.L.drain.set(left > 0 ? `Draining server 2 · users left: ${left}` : '✓ Users gone, safe to remove', left > 0 ? '#ffe7b0' : '#e6ffd6');
      at(s.L.drain, XS[1], Y + 8.9, TZ, pulse(lt, T.drain, T.mem, 0.3));
      w.tws[1].hot(0.35 * pulse(lt, T.drain, T.mem, 0.3));
      // 用户
      s.us.forEach((u, i) => { const bad = i === 0 && lt > T.lost && lt < T.drain + 0.6; u.tint(bad ? C.bad : C.req).face(Math.PI).squash(bad ? 0.85 : 1).show(1); u.at(s.U[i][0], Y + (bad ? hop((((lt * 1.5) % 1) + 1) % 1) * 0.2 : 0), s.U[i][2]); });
      s.uL.forEach((l, i) => at(l, s.U[i][0], Y + 2.4, s.U[i][2], 1));
      at(s.L.lost, -6, Y + 3.8, 11.6, pulse(lt, T.lost, T.drain + 0.6, 0.3));
      let open = 0;
      s.reqs.forEach((b, i) => {
        const r0 = s.R[i], to = r0.who === 0 ? 0 : 1, arrW = r0.t0 + 2.4;
        const res = to === 0 && arrW > T.down ? 'bad' : 'ok';
        if (r0.t0 > T.drain - 1.5 || (to === 0 && r0.t0 > T.down + 1.2)) { b.show(0); return; }
        const r = reqPath(b, lt, r0.t0, XS[to], { res, from: [s.U[r0.who][0], Y, s.U[r0.who][2] - 1.2] });
        open = Math.max(open, pulse(lt, r.atLB - 0.2, r.atLB + 0.5, 0.15));
      });
      w.lb.open(open * 0.9).lamp(open > 0.4 ? PAL.lime : PAL.indigo);
    },
    hud(s, lt, d, H) {
      const T = s.T;
      const a = Math.min(inn(lt, T.small), 1 - eIn(P(lt, T.mem - 0.5, T.mem - 0.1)));
      H.card(1340, 620, 520, { tag: 'STICKY SESSION', title: 'Easy now, costly later', lines: [['✓ Sessions stay where they are', H.COL.lime], ['✕ Server dies, sessions are lost', lt > T.lost ? H.COL.red : H.COL.dim], ['✕ Removal waits for users to go', lt > T.drain ? H.COL.red : H.COL.dim], ['A stopgap only', lt > T.temp ? H.COL.amber : H.COL.dim]], color: H.COL.amber, a, size: 24 });
      const b = Math.min(inn(lt, T.mem), fadeOut(lt, d));
      H.card(1340, 660, 520, { tag: 'STATELESS', title: 'Not "no state"', lines: [['State moved out of web servers', H.COL.ink], ['In shared storage, any can serve', H.COL.lime]], color: H.COL.cyan, a: b, size: 24 });
    },
  },

  // ───────── 新做 · 单点会转移：每一层都要冗余 ─────────
  layers: {
    mood: 'action', stage: 'Redundancy · Every layer',
    build(K) {
      const R = K.root;
      place(R, island({ r: 16, seed: 41, tiles: true }), 0, 0, 0);
      const WXS = [-4.4, 0, 4.4], WZ = 0, LZ = 9.5, SP = [[-8.8, -6], [-12, -4.6], [-9.8, -1.6]], DP = [[8.8, -6], [12.2, -4.2]];
      const tws = WXS.map((x, i) => place(R, tower({ w: 2.8, d: 2.8, h: 5.4, color: TWC[(i + 1) % 5], seed: 60 + i }), x, Y, WZ));
      const lb = place(R, gate({ w: 4.2, h: 3.0, color: PAL.indigo }), -3, Y, LZ);
      const lb2 = place(R, gate({ w: 4.2, h: 3.0, color: PAL.indigo }), 3.4, Y, LZ);
      const ses = SP.map(([x, z]) => place(R, silo({ r: 1.1, h: 2.6, color: PAL.amber, layers: 2 }), x, Y, z));
      const dbs = DP.map(([x, z]) => place(R, silo({ r: 1.4, h: 3.2, color: PAL.indigo }), x, Y, z));
      const rep = place(R, beam([[8.8, Y + 3.4, -6], [10.5, Y + 4.8, -5.1], [12.2, Y + 3.4, -4.2]], { color: PAL.indigo, r: 0.08, k: 1.8, dash: 10 }));
      const sesL = place(R, beam([[-8.8, Y + 2.8, -6], [-10.4, Y + 4, -5.3], [-12, Y + 2.8, -4.6]], { color: PAL.amber, r: 0.06, k: 1.5, dash: 10 }));
      const sesL2 = place(R, beam([[-8.8, Y + 2.8, -6], [-9.3, Y + 4, -3.8], [-9.8, Y + 2.8, -1.6]], { color: PAL.amber, r: 0.06, k: 1.5, dash: 10 }));
      // 风险光环：只剩一份的组件脚下的红圈，补上备份后变青柠
      const rLB = place(R, ring(3.0, { color: PAL.red, w: 0.16 }), -3, Y + 0.05, LZ);
      const rSes = place(R, ring(2.0, { color: PAL.red, w: 0.14 }), -8.8, Y + 0.05, -6);
      const rDb = place(R, ring(2.3, { color: PAL.red, w: 0.14 }), 8.8, Y + 0.05, -6);
      const L = {
        lb: tg(R, 'Load balancer', TAG.ind, 0.6), lb2: tg(R, 'Standby', TAG.ok, 0.58), web: tg(R, 'Web server pool ✓', TAG.cy, 0.6),
        ses: tg(R, 'Shared storage · sessions', TAG.amb, 0.58), db: tg(R, 'Database', TAG.ind, 0.58), rep: tg(R, 'Replication · Lesson 6', TAG.ind, 0.56),
        spof: tg(R, 'New single point', TAG.red, 0.7), down: tg(R, '✕ Entry down, all stops', TAG.red, 0.66),
      };
      const boom = place(R, burst({ color: PAL.red, n: 26, spread: 2.6, up: 2.6, seed: 21 }), -3, Y + 2, LZ);
      const reqs = crowd(R, 30);
      const T = { mv: K.say('single points move', -0.2), lb: K.say('With only one load balancer', -0.3), spof: K.say('the new single point', -0.3), sto: K.say('Shared storage and the database', -0.3), all: K.say('every layer needs redundancy', -0.3), lb2: K.say('a standby for the load balancer', -0.3), ses: K.say('several copies of the session store', -0.3), db: K.say('replicas for the database', -0.3), six: K.say('which lesson six covers', -0.2), next: K.say('Whichever layer is down to one copy', -0.3) };
      return { WXS, WZ, LZ, tws, lb, lb2, ses, dbs, rep, sesL, sesL2, rLB, rSes, rDb, L, boom, reqs, T };
    },
    update(s, lt, d, K) {
      const T = s.T, LZ = s.LZ;
      const cam = camK(lt, [[0, [0, 24, 34], [1, 1.6, 1]], [T.lb, [-1, 21, 32], [0.5, 2, 2]], [T.sto + 0.3, [0, 25, 33], [1, 1.6, 0.6]], [T.all + 0.4, [1, 25, 34], [2, 1.6, 1]], [d, [2, 26, 35], [2, 1.6, 1]]]);
      K.cam.set(cam[0], cam[1], 40);
      K.fx.dof(0.5, 0.24, 2.0);
      const lbDown = pulse(lt, T.spof + 0.2, T.lb2 + 0.4, 0.2);
      K.fx.mood(0xff2244, 0.3 * lbDown);
      s.tws.forEach((tw, i) => { tw.blink(lt + i * 0.3); tw.load(0.85 - 0.6 * lbDown); });
      // 备份出现
      const k2 = eBack(P(lt, T.lb2, T.lb2 + 0.6)); rise(s.lb2, k2);
      const sesK = [1, eBack(P(lt, T.ses, T.ses + 0.6)), eBack(P(lt, T.ses + 0.35, T.ses + 0.95))];
      s.ses.forEach((x, i) => { x.g.visible = sesK[i] > 0.02; x.g.scale.set(1, Math.max(0.01, sesK[i]), 1); x.fill(0.45); });
      const dbK = [1, eBack(P(lt, T.db, T.db + 0.6))];
      s.dbs.forEach((x, i) => { x.g.visible = dbK[i] > 0.02; x.g.scale.set(1, Math.max(0.01, dbK[i]), 1); x.fill(0.55); });
      s.rep.flow(lt * 1.2).draw(eOut(P(lt, T.db + 0.4, T.db + 1.2)));
      s.sesL.flow(lt * 1.2).draw(eOut(P(lt, T.ses + 0.5, T.ses + 1.2))); s.sesL2.flow(lt * 1.2).draw(eOut(P(lt, T.ses + 0.8, T.ses + 1.5)));
      // 红圈 → 青柠
      const rr = (r, t0, t1, tok) => { const on = inn(lt, t0); r.show(on); const ok = lt > tok; r.color(ok ? PAL.lime : PAL.red, ok ? 1.8 : 2 + Math.sin(lt * 8) * 0.6); };
      rr(s.rLB, T.lb, 0, T.lb2 + 0.3); rr(s.rSes, T.sto, 0, T.ses + 0.6); rr(s.rDb, T.sto + 0.5, 0, T.db + 0.6);
      // 负载均衡器倒下：入口闪红，请求弹回
      s.lb.color(lbDown > 0.3 ? PAL.red : PAL.indigo); s.lb.g.rotation.z = 0.08 * lbDown;
      s.boom.play(P(lt, T.spof + 0.2, T.spof + 1.2));
      K.cam.shake(0.2 * pulse(lt, T.spof + 0.2, T.spof + 0.8, 0.12));
      let open = 0, open2 = 0;
      s.reqs.forEach((b, i) => {
        const t0 = 0.2 + i * 0.75, atG = t0 + 1.0, useB = atG > T.lb2 + 0.4, gx = useB ? 3.4 : -3;
        const down = !useB && atG > T.spof + 0.2;
        const x = s.WXS[i % 3], from = [gx + (rnd(i) - 0.5) * 2, Y, 16];
        const ks = [[t0, from], [atG, [gx, Y, LZ + 0.4]]];
        if (down) ks.push([atG + 0.25, [gx, Y, LZ + 0.6]], [atG + 1.2, [gx + (rnd(i + 3) - 0.5) * 3, Y, LZ + 4]]);
        else ks.push([atG + 0.8, [x * 0.6 + gx * 0.4, Y, 5]], [atG + 1.5, [x, Y, s.WZ + 2.4]], [atG + 1.8, [x, Y, s.WZ + 2.4]]);
        go(b, lt, ks, { col: (t) => (down && t > atG ? C.bad : t > atG + 1.5 ? C.ok : C.req), ei: 0.4 });
        if (useB) open2 = Math.max(open2, pulse(lt, atG - 0.2, atG + 0.5, 0.15)); else if (!down) open = Math.max(open, pulse(lt, atG - 0.2, atG + 0.5, 0.15));
      });
      s.lb.open(open * 0.9).lamp(lbDown > 0.3 ? PAL.red : open > 0.4 ? PAL.lime : PAL.indigo);
      s.lb2.open(open2 * 0.9).lamp(open2 > 0.4 ? PAL.lime : PAL.indigo);
      // 标签
      at(s.L.lb, -3, Y + 5.2, LZ, 1); at(s.L.lb2, 3.4, Y + 5.2, LZ, inn(lt, T.lb2 + 0.4));
      at(s.L.web, 0, Y + 8.4, s.WZ, 1);
      at(s.L.ses, -10, Y + 5.4, -5, 1); at(s.L.db, 10.2, Y + 6.2, -5, 1);
      at(s.L.rep, 11, Y + 0.3, -1.4, inn(lt, T.six));
      at(s.L.spof, -3, Y + 7.0, LZ, pulse(lt, T.spof, T.sto + 0.4, 0.25));
      at(s.L.down, -3, Y + 0.4, LZ + 3.2, pulse(lt, T.spof + 0.6, T.lb2 + 0.4, 0.25));
    },
    hud(s, lt, d, H) {
      const T = s.T, a = Math.min(inn(lt, T.all), fadeOut(lt, d));
      const ln = (t, s1, s2) => [lt > t ? s2 : s1, lt > t ? H.COL.lime : H.COL.red];
      H.card(1340, 610, 520, { tag: 'EVERY LAYER', title: lt > T.next ? 'One copy = next single point' : 'At least two in every layer', lines: [ln(T.lb2 + 0.3, 'Entry: load balancer ×1', 'Entry: load balancer ×2'), ['Web: server pool ✓', H.COL.lime], ln(T.ses + 0.6, 'Session store ×1', 'Session store ×3'), ln(T.db + 0.6, 'Database ×1', 'Database: primary + replicas')], color: H.COL.lime, a, size: 24 });
    },
  },

  // ───────── 换个场景：通知系统的初版（ch10 naive） ─────────
  naive: {
    mood: 'action', stage: 'Another scene · Notifications', portrait: { view: { w: 1120 } },
    build(K) {
      const m = mapWorld(K, { seed: 14 });
      const tB = K.say('If it dies', -1.2), tX = K.say('If it dies', 0.2);
      const pile = pool(K, 12);
      const boom = place(K.root, burst({ color: PAL.red, n: 34, spread: 4, up: 4 }), -8, Y + 6.5, 0);
      const dead = place(K.root, label('✕ All stopped', { size: 0.9, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), -8, Y + 9.6, 0);
      const cpl = place(K.root, label('Coupled: can\'t scale alone', { size: 0.66, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), -8.8, Y + 5.2, -4.2);
      return { m, tB, tX, pile, boom, dead, cpl, pools: [0, 1, 2, 3].map(() => pool(K, 12)), tCall: K.say('One notification server does everything', -0.4), tQ: K.say('queries the database'), tD: K.say('then calls each third party', -0.3), tC: K.say('The database, the cache'), tCap: K.say('none can scale alone'), tR: K.say('sending is resource-hungry'), tBn: K.say('this server is the bottleneck') };
    },
    update(s, lt, d, K) {
      const crashed = lt > s.tX, ck = P(lt, s.tX, s.tX + 0.8);
      K.fx.mood(0xff2244, 0.1 + 0.4 * P(lt, s.tB - 0.5, s.tB + 1));
      const pin = eIO(P(lt, s.tB - 0.4, s.tX + 0.6)), p2 = eIO(P(lt, s.tC - 0.6, s.tC + 1.2));
      K.cam.set([lerp(lerp(-6, -2, P(lt, 0, s.tB)), -14, pin) + p2 * -2, lerp(46, 22, pin), lerp(58, 30, pin)], [lerp(lerp(-2, 1, P(lt, 0, s.tB)), -9, pin), lerp(0, 3, pin), 0], lerp(31, 36, pin));
      K.fx.dof(0.5, 0.26, 2.0);
      K.cam.shake(0.35 * pulse(lt, s.tX, s.tX + 1.0, 0.15));
      K.fx.flash(1, 0.15, 0.25, 0.3 * pulse(lt, s.tX, s.tX + 0.5, 0.1));
      const heat = Math.max(P(lt, s.tQ, s.tB + 1.2) * 0.75, crashed ? 1 : 0);
      setMap(s.m, lt, { srv: 0, sk: 0, sll: eOut(P(lt, s.tQ - 0.3, s.tQ + 0.3)) * (1 - P(lt, s.tCap - 0.6, s.tCap - 0.3)), q: 0, w: 0, wb: 0, db: crashed ? lerp(0.9, 0.25, ck) : eOut(P(lt, s.tD, s.tD + 0.8)) * 0.9, dbCol: crashed ? PAL.red : PAL.cyan, dead: eOut(ck), hot: heat, svl: 1 - P(lt, s.tX - 0.3, s.tX), chl: 1 - P(lt, s.tB - 0.3, s.tB + 0.1), tl: 1 - P(lt, s.tB - 0.3, s.tB + 0.1) });
      s.m.dB.forEach((b) => b.draw(eOut(P(lt, s.tD, s.tD + 0.9))));
      const lk = pulse(lt, s.tC - 0.2, d - 0.3, 0.3);
      s.m.links.forEach((l) => l.color(lk > 0 ? PAL.amber : PAL.indigo, 1.6 + 1.6 * lk * (0.5 + 0.5 * Math.sin(lt * 9))));
      s.cpl.show(eOut(P(lt, s.tCap - 0.3, s.tCap + 0.3)));
      s.dead.show(eOut(P(lt, s.tX + 0.5, s.tX + 1.0)) * (1 - P(lt, s.tC + 0.5, s.tC + 1.0)));
      s.boom.play(P(lt, s.tX, s.tX + 1.4));
      s.pools.forEach((pl, i) => { if (crashed) { pl.forEach((b) => b.show(0)); return; } stream(pl, s.m.cvD[i], lt, { t0: s.tCall + i * 0.15, rate: 0.75, speed: 8, phase: i * 0.25, uMax: lt < s.tD + 0.6 ? 0.24 : 1 }); });
      s.pile.forEach((b, j) => {
        const ta = s.tX + 0.2 + j * 0.42, k = lt - ta; if (k < 0) { b.show(0); return; }
        const u = eIO(P(k, 0, 1.4)), pt = s.m.tB.at(Math.min(u, 1));
        const px = -11.6 - (j % 4) * 1.0, pz = (Math.floor(j / 4) - 1) * 1.1;
        const arr = P(k, 1.4, 1.8);
        b.at(lerp(pt.x, px, arr), lerp(pt.y, Y, arr) + hop(arr) * 0.6, lerp(pt.z, pz, arr)).look(-8, 0).tint(arr > 0.5 ? C.bad : C.req, 0.45).squash(1).show(eBack(P(k, 0, 0.3)));
      });
    },
    hud(s, lt, d, H) {
      const out = fadeOut(lt, d);
      const items = [['Single point of failure', 'One server dies, all stops', s.tX + 0.3], ['Hard to scale', 'DB, cache, sending tied together', s.tCap - 0.2], ['Bottleneck', 'Sending eats resources', s.tR - 0.2]];
      items.forEach(([t, sub, t0], i) => H.card(1340, 420 + i * 134, 520, { tag: `PROBLEM 0${i + 1}`, title: t, lines: [[sub, H.COL.mute]], color: H.COL.red, a: eOut(P(lt, t0, t0 + 0.5)) * out, size: 22 }));
    },
  },

  // ───────── 同一套办法拆开（ch10 split，结尾加一台服务器倒下） ─────────
  split: {
    mood: 'action', stage: 'The same fix · Take it apart', portrait: { view: { w: 1180 } },
    build(K) {
      const m = mapWorld(K, { seed: 14 });
      const rs = [0, 2].map((i) => place(K.root, burst({ color: PAL.cyan, n: 24, spread: 3, up: 3, seed: 7 + i }), SV[i][0], Y, SV[i][1]));
      const boom = place(K.root, burst({ color: PAL.red, n: 26, spread: 3, up: 3, seed: 31 }), SV[2][0], Y + 5, SV[2][1]);
      const x0 = place(K.root, label('✕ One down', { size: 0.66, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), SV[2][0], Y + 8.6, SV[2][1]);
      const okL = place(K.root, label('✓ Others keep sending', { size: 0.7, color: '#e6ffd6', bg: 'rgba(20,60,20,0.9)', border: PAL.lime }), -8, Y + 9.4, -5);
      const t3 = K.say('Then put message queues', -0.2), t5 = K.say('let workers for each channel', -0.2);
      return { m, rs, boom, x0, okL, pools: [0, 1, 2, 3].map(() => pool(K, 14)), poolAlt: pool(K, 14), t1: K.say('The database and cache move out', -0.2), t2: K.say('scales out to several machines', -0.3), t3, t4: t3 + 0.9, t5, t6: K.say('call the third parties'), tQ4: K.say('Queues are covered', -0.2), tDie: K.say('If one server goes down', 0.1), tOk: K.say('the others keep sending', -0.2) };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.3 * (1 - P(lt, 0.2, s.t2 + 0.6)));
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(0, 2, p), 0, 1], lerp(-26, -16, p), 40, lerp(80, 76, p), 31);
      K.fx.dof(0.5, 0.28, 1.8);
      const srv = eBack(P(lt, s.t2, s.t2 + 0.9)), rev = P(lt, s.t2, s.t2 + 0.8);
      const qk = [0, 1, 2, 3].map((i) => eOut(P(lt, s.t3 + i * 0.25, s.t3 + 0.9 + i * 0.25)));
      const wk = [0, 1, 2, 3].map((i) => eBack(P(lt, s.t5 + i * 0.15, s.t5 + 0.7 + i * 0.15)));
      const dead2 = eOut(P(lt, s.tDie, s.tDie + 0.5));
      setMap(s.m, lt, { srv, sk: P(lt, s.t1, s.t1 + 1.5), sll: 1 - P(lt, s.t2, s.t2 + 0.4), chl: 1 - P(lt, s.tOk - 0.4, s.tOk), q: qk, w: wk, wb: eOut(P(lt, s.t5 + 0.6, s.t5 + 1.8)), db: 0.6 * (1 - P(lt, s.t3, s.t3 + 1)), dbCol: PAL.red, dead: 1 - rev, hot: 1 - rev, svl: eOut(P(lt, s.t2 + 0.6, s.t2 + 1.2)) * (1 - P(lt, s.tDie - 0.5, s.tDie - 0.1)), ql: eOut(P(lt, s.t4, s.t4 + 0.5)) * (1 - P(lt, s.tDie - 0.6, s.tDie - 0.2)), dead2 });
      s.m.dB.forEach((b) => b.draw(1));
      s.rs.forEach((r) => r.play(P(lt, s.t2, s.t2 + 1.2)));
      s.boom.play(P(lt, s.tDie, s.tDie + 1.2));
      K.cam.shake(0.2 * pulse(lt, s.tDie, s.tDie + 0.6, 0.12));
      s.x0.show(pulse(lt, s.tDie + 0.3, d, 0.3));
      s.okL.show(inn(lt, s.tOk + 0.2));
      // 消息流：最前面那台倒下后，邮件渠道改走中间那台
      s.pools.forEach((pl, i) => stream(pl, s.m.cv[i], lt, { t0: s.t5 + 0.4 - i * 0.4, t1: i === 3 ? s.tDie - 1.5 : 1e9, rate: 0.8, speed: 8, phase: i * 0.3, color: (u) => (u > 0.86 ? C.ok : C.req) }));
      stream(s.poolAlt, s.m.cvAlt, lt, { t0: s.tDie - 1.5, rate: 0.8, speed: 8, color: (u) => (u > 0.86 ? C.ok : C.req) });
    },
    hud(s, lt, d, H) {
      const out = fadeOut(lt, d);
      const steps = [['Move out DB and cache', s.t1], ['Scale the servers out', s.t2], ['Add message queues (Lesson 4)', s.t3], ['Workers call third parties', s.t5]];
      const a = eOut(P(lt, s.t1 - 0.2, s.t1 + 0.3)) * out;
      if (a <= 0) return;
      H.panel(1380, 640, 480, 250, { accent: H.COL.cyan, a });
      H.txt('THE SAME FIX', 1404, 682, { size: 20, weight: 800, color: H.COL.cyan, ls: 4, a });
      steps.forEach(([t, t0], i) => { const k = eOut(P(lt, t0, t0 + 0.4)); H.txt(`${i + 1}  ${t}`, 1404, 732 + i * 46, { size: 26, weight: 600, color: k > 0.5 ? H.COL.ink : H.COL.dim, a: a * lerp(0.35, 1, k) }); });
    },
  },

  // ───────── 新做 · 边界：加机器不是万能的（自测题 Q01-01 + 原文批注） ─────────
  limits: {
    mood: 'calm', stage: 'Cost · The limits of scaling',
    build(K) {
      const R = K.root;
      place(R, island({ r: 13, seed: 51, tiles: true }), -2, 0, 0);
      // Web 塔楼：先 2 台，再长到 6 台（代表“二十台”）
      const WP = [[-12, -4], [-12, 1.5], [-8, -6], [-8, -0.5], [-8, 5], [-12, 7]];
      const tws = WP.map(([x, z], i) => place(R, tower({ w: 2.2, d: 2.2, h: 4.2, color: TWC[i % 5], seed: 70 + i }), x, Y, z));
      const db = place(R, silo({ r: 1.6, h: 3.4, color: PAL.indigo }), 6.5, Y, -1);
      const row = place(R, chip('Stock', PAL.amber, 3.2, 1.8), 6.5, Y, 2.8);
      const lk = place(R, lockIcon(), 6.5, Y + 5.2, -1);
      const qBits = crowd(R, 14);
      const cnt = tg(R, '', TAG.cy, 0.7, MONO);
      const dbL = tg(R, 'Database: the lock wait is here', TAG.ind, 0.6);
      const qL = tg(R, 'Waiting for the lock', TAG.red, 0.6);
      const rowL = tg(R, 'Same row, one copy', TAG.amb, 0.58);
      const no = tg(R, '✕ More machines don\'t help', TAG.red, 0.72);
      // 右侧：小岛上一台服务器就够
      place(R, island({ r: 5.5, seed: 53, top: 0x3b4f72 }), 24, -1.5, -2);
      const small = place(R, tower({ w: 2.6, d: 2.6, h: 4.4, color: TWC[0], seed: 77 }), 24, Y - 1.5, -2.5);
      const sBits = crowd(R, 3);
      const sL = tg(R, 'Internal tool · new product', TAG.cy, 0.6);
      const sOk = tg(R, '✓ One is enough', TAG.ok, 0.66);
      const ghosts = [[20.5, -5], [27.5, -5], [20.5, 1.5], [27.5, 1.5]].map(([x, z], i) => { const g = blueprint(2, 3 + i * 0.6, 2, PAL.red); g.position.set(x, Y - 1.5, z); R.add(g); return g; });
      const gL = tg(R, 'Split too early = early complexity', TAG.red, 0.6);
      const T = { row: K.say('every order updates the same inventory row', -0.3), lock: K.say('The lock wait sits in the database', -0.3), web: K.say('Grow the web tier to twenty', -0.3), one: K.say('there is still only one copy', -0.3), no: K.say('More machines don\'t help', -0.3), small: K.say('an internal tool', -0.4), enough: K.say('runs fine on one server', -0.3), early: K.say('Split too early', -0.3), obs: K.say('measure first', -0.3), find: K.say('find which layer', -0.3), add: K.say('then scale that layer', -0.3) };
      return { tws, WP, db, row, lk, qBits, cnt, dbL, qL, rowL, no, small, sBits, sL, sOk, ghosts, gL, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-4, 18, 28], [-2, 1.5, 0]], [T.web + 0.3, [-6, 20, 30], [-2.5, 1.5, 0]], [T.small - 0.2, [-4, 20, 30], [-1.5, 1.5, 0]], [T.small + 1.0, [18, 15, 24], [22, 1, -2]], [T.obs - 0.2, [18, 15, 24], [22, 1, -2]], [T.obs + 1.2, [6, 30, 44], [6, 0, -1]], [d, [6, 31, 45], [6, 0, -1]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const many = eOut(P(lt, T.web, T.web + 1.2));
      s.tws.forEach((tw, i) => { const k = i < 2 ? 1 : eBack(P(lt, T.web + (i - 2) * 0.2, T.web + 0.5 + (i - 2) * 0.2)); rise(tw, k); tw.blink(lt + i * 0.3); tw.load(0.8); });
      const n = Math.round(lerp(2, 20, many));
      at(s.cnt, -10, Y + 7.6, 0.5, 1).set(`Web × ${n} (example)`);
      s.db.fill(0.55); s.db.color(PAL.indigo);
      at(s.rowL, 6.5, Y + 0.2, 4.9, inn(lt, T.row));
      s.row.color(PAL.amber, 1.0 + 0.8 * pulse(lt, T.one, T.no + 0.6, 0.2) * Math.abs(Math.sin(lt * 6)));
      s.lk.rotation.y = lt * 0.8; s.lk.visible = lt > T.lock - 0.3; s.lk.scale.setScalar(Math.max(0.01, eBack(P(lt, T.lock - 0.3, T.lock + 0.3))));
      // 排队：一次只放行一个（每 1.2 秒）；Web 越多，队越长
      const PER = 1.2, len = Math.round(lerp(4, 12, many));
      s.qBits.forEach((b, i) => {
        if (i >= len) { b.show(0); return; }
        const ph = ((((lt / PER) % 1) + 1) % 1), slot = i - ph; // slot 0 = 正在进锁
        if (slot < 0) { const k = -slot; b.at(6.5 + k * 0, Y + 2.2 + k * 2.5, -1 + 2.0 * (1 - k)).tint(C.ok, 0.45).face(Math.PI).squash(1).show(1 - k); return; }
        const x = 4.0 - slot * 1.25;
        b.at(x, Y + hop((((lt * 1.6 + i * 0.3) % 1) + 1) % 1) * 0.12, 1.0).look(6.5, -1).tint(slot > 3 && lt > T.lock ? C.bad : C.req, 0.4).squash(1).show(inn(lt, 0.3 + i * 0.1));
      });
      at(s.dbL, 6.5, Y + 7.2, -1, inn(lt, T.lock) * (1 - pulse(lt, T.small - 0.2, T.obs + 1.0, 0.3)));
      at(s.qL, -1.5, Y + 2.4, 2.4, inn(lt, T.lock + 0.6) * (1 - P(lt, T.small, T.small + 0.4)));
      at(s.no, 0, Y + 9.0, -1, pulse(lt, T.no, T.small + 0.6, 0.3));
      // 小岛
      s.small.blink(lt); s.small.load(0.6);
      s.sBits.forEach((b, i) => { const a = i * 2.09 + lt * 0.6; b.at(24 + Math.cos(a) * 3, Y - 1.5, -2 + Math.sin(a) * 3).face(a + Math.PI).tint(C.req).show(1); });
      at(s.sL, 24, Y + 6.0, -2.5, pulse(lt, T.small, T.early, 0.3));
      at(s.sOk, 24, Y - 1.2, 2.2, inn(lt, T.enough));
      const gk = pulse(lt, T.early, T.obs + 0.4, 0.3);
      s.ghosts.forEach((g, i) => { g.visible = gk > 0.02; g.children[0].material.opacity = 0.5 * gk * (0.6 + 0.4 * Math.sin(lt * 3 + i)); });
      at(s.gL, 24, Y + 6.0, -2.5, pulse(lt, T.early + 0.1, T.obs + 0.4, 0.3));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      const a = pulse(lt, T.lock, T.small - 0.2, 0.35);
      H.card(1340, 680, 520, { tag: 'LOCK WAIT', title: 'More web servers won\'t fix it', lines: [['The lock wait is in the database', H.COL.ink], ['One copy of the row: requests queue', H.COL.amber]], color: H.COL.red, a, size: 24 });
      const b = Math.min(inn(lt, T.obs), fadeOut(lt, d));
      H.card(1340, 660, 520, { tag: 'HOW TO SCALE', title: 'Find it, then scale it', lines: [['① Measure', H.COL.ink], ['② Find the bottleneck layer', lt > T.find ? H.COL.ink : H.COL.dim], ['③ Scale only that layer', lt > T.add ? H.COL.lime : H.COL.dim]], color: H.COL.lime, a: b, size: 24 });
    },
  },

  // ───────── 通关：一座城（ch01 end） ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      place(K.root, island({ r: 16, seed: 30, tiles: true }), 0, 0, 0);
      const xs = [-7, -2.5, 2, 6.5];
      const tws = xs.map((x, i) => place(K.root, tower({ w: 3, d: 3, h: 5.5 + rnd(i) * 3, color: TWC[i], seed: 100 + i }), x, Y, -4));
      place(K.root, gate({ w: 5, h: 3.8, color: PAL.lime }), -3, Y, 7).open(0.9);
      place(K.root, gate({ w: 5, h: 3.8, color: PAL.lime }), 3.5, Y, 7).open(0.9);
      place(K.root, silo({ r: 1.6, h: 3.6, color: PAL.amber }), -10, Y, 4); place(K.root, silo({ r: 1.3, h: 3, color: PAL.amber }), -12, Y, -2);
      place(K.root, silo({ r: 1.4, h: 3.2, color: PAL.indigo }), 10, Y, 4); place(K.root, silo({ r: 1.4, h: 3.2, color: PAL.indigo }), 12, Y, 0);
      [[-24, -2, -14], [22, -3, -16], [0, -4, -28], [26, -1, 6]].forEach(([x, y, z], i) => { place(K.root, island({ r: 6, seed: 60 + i }), x, y, z); for (let k = 0; k < 2; k++) place(K.root, tower({ w: 2.4, d: 2.4, h: 4 + rnd(i * 3 + k) * 3, color: TWC[(i + k) % 5], seed: 120 + i * 2 + k }), x + (k - 0.5) * 3.4, y + Y, z); });
      const links = [[[0, Y + 4, -4], [-24, Y + 2, -14]], [[0, Y + 4, -4], [22, Y + 1, -16]], [[0, Y + 4, -4], [0, Y, -28]], [[0, Y + 4, -4], [26, Y + 3, 6]]].map(([a, b]) => { const bm = beam([a, [(a[0] + b[0]) / 2, Y + 9, (a[2] + b[2]) / 2], b], { color: PAL.cyan, r: 0.07, k: 1.4 }); K.root.add(bm.g); return bm; });
      const bits = crowd(K.root, 16);
      K.meta.stars[0].at = K.say('scale the layer that is the bottleneck', -0.3); K.meta.stars[1].at = K.say('keep the web tier stateless', -0.3); K.meta.stars[2].at = K.say('make every layer redundant', -0.3);
      return { tws, links, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(32, 40, p), lerp(18, 28, p), lerp(38, 46, p)], [0, lerp(3, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.tws.forEach((t, i) => { t.blink(lt + i); t.load(1); });
      s.links.forEach((l) => l.flow(lt).draw(1));
      s.bits.forEach((b, i) => { const a = (i / 16) * 6.28 + lt * 0.4; b.at(Math.cos(a) * 11, Y + hop((((lt * 1.8 + i * 0.13) % 1) + 1) % 1) * 0.6, Math.sin(a) * 11 + 1).face(a + Math.PI).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(1); });
    },
  },
};

// ───────── 本课私有小道具（来自 ch01） ─────────
/** 底座平台：带发光边框的厚板 */
function plinth(w, d, color) {
  const g = new THREE.Group();
  const b = mesh(new RoundedBoxGeometry(w, 0.5, d, 3, 0.15), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); b.position.y = 0.25; g.add(b);
  const em = glowMat(color, 1.6);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, 0.52, sz); g.add(e); }
  return g;
}
/** 蓝图线框（未来的建筑 / 过早的拆分） */
function blueprint(w, h, d, color) {
  const g = new THREE.Group();
  const ls = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), new THREE.LineBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, opacity: 0.3, depthWrite: false }));
  ls.position.y = h / 2; g.add(ls); return g;
}
/** 指路牌（DNS）：返回 { g, board } */
function signpost(color) {
  const g = new THREE.Group();
  const pole = mesh(new THREE.CylinderGeometry(0.1, 0.13, 2.6, 8), mat(0x2b2846, { metal: 0.5, rough: 0.4 })); pole.position.y = 1.3; g.add(pole);
  const bd = mesh(new RoundedBoxGeometry(2.4, 1.0, 0.25, 2, 0.1), mat(0x2e2b5e, { rough: 0.4, clearcoat: 0.8 })); bd.position.y = 2.4; g.add(bd);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.75), glowMat(color, 0.9)); board.position.set(0, 2.4, 0.14); g.add(board);
  const b2 = board.clone(); b2.material = board.material; b2.position.z = -0.14; b2.rotation.y = Math.PI; g.add(b2);
  const h = halo(color, 3, 0.5); h.position.y = 2.4; g.add(h);
  return { g, board };
}
/** 挂锁 */
function lockIcon() {
  const g = new THREE.Group(), m = mat(PAL.amber, { metal: 0.7, rough: 0.3, emissive: PAL.amber, ei: 0.35 });
  g.add(mesh(new RoundedBoxGeometry(1.2, 1.0, 0.5, 3, 0.12), m));
  const sh = mesh(new THREE.TorusGeometry(0.38, 0.1, 10, 24, Math.PI), m); sh.position.y = 0.5; g.add(sh);
  const kh = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), glowMat(0x1a1206, 1)); kh.position.set(0, 0, 0.26); g.add(kh);
  return g;
}
/** 数据块（缓存）：tint 换色，glow 调亮度 */
function crate(color, w = 1.4, h = 0.8) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(w, h, w, 3, 0.12), m); const g = new THREE.Group(); g.add(b);
  const o = { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; }, glow(k) { m.emissiveIntensity = 0.04 + 0.3 * k; return o; }, tint(c) { m.color.set(c); m.emissive.set(c); return o; } };
  return o;
}
/** ch01 的数据包（只有 g） */
function pkt1(color) {
  const g = new THREE.Group(); const c = new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.55, 0.55, 2, 0.1), glowMat(color, 2.4)); g.add(c); g.add(halo(color, 2, 0.8));
  return { g };
}

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.title.cues = () => [[2.0, 'pop', 0.4]];
scenes.single.cues = (K, s) => [[s.tDNS, 'select', 0.6], [s.tReq + 1.3, 'pass', 0.5], [s.tResp + 0.3, 'packet', 0.5], [s.tMany + 1.6, 'rain', 0.6], [s.tMove, 'rise'], [s.tMove + 1.6, 'impact', 0.6]];
scenes.vertical.cues = (K, s) => [[s.T.v + 0.6, 'rise', 0.6], [s.T.code, 'chime', 0.5], [s.T.cap + 0.3, 'impact', 0.7], [s.T.one, 'tick', 0.6], [s.T.fall - 0.2, 'impact'], [s.T.fall + 0.6, 'deny', 0.6]];
scenes.horizontal.cues = (K, s) => [[s.T.pool + 0.3, 'pop', 0.6], [s.T.lb, 'lock', 0.6], [s.T.grow, 'pop', 0.6], ...s.fSpec.filter((f, i) => i % 2 === 0).map((f) => [f.t0 + 1.0, 'pass', 0.3])];
scenes.failover.cues = (K, s) => [[s.T.hc, 'tick', 0.5], [s.T.hc + 1.8, 'tick', 0.4], [s.T.down, 'impact', 0.8], [s.T.down + 0.6, 'deny', 0.6], [s.T.pull + 0.3, 'select', 0.6], [s.T.re, 'whoosh', 0.5], [s.T.feel, 'pass', 0.5], [s.T.share, 'rise', 0.5]];
scenes.stateless.cues = (K, s) => [[s.R[0][0] + 2.3, 'coin', 0.6], [s.R[1][0] + 2.2, 'deny', 0.7], [s.tMv, 'rise', 0.6], [s.tMv + 1.6, 'clink', 0.5], [s.R[2][0] + 2.2, 'pass', 0.6], [s.R[3][0] + 2.2, 'pass', 0.5], [s.tUp, 'pop', 0.6], [s.tDn, 'drop', 0.5]];
scenes.sticky.cues = (K, s) => [[s.T.st + 0.3, 'whoosh', 0.5], [s.T.down, 'impact', 0.8], [s.T.down + 0.3, 'pop', 0.6], [s.T.lost, 'deny', 0.6], ...[0, 1, 2].map((j) => [s.T.wait + 0.6 + j * 0.7, 'tick', 0.5]), [s.T.mem, 'chime', 0.5]];
scenes.layers.cues = (K, s) => [[s.T.lb, 'tick', 0.5], [s.T.spof + 0.2, 'impact', 0.8], [s.T.spof + 0.6, 'deny', 0.6], [s.T.lb2, 'pop', 0.6], [s.T.ses, 'pop', 0.5], [s.T.ses + 0.35, 'pop', 0.5], [s.T.db, 'pop', 0.6], [s.T.db + 0.6, 'chime', 0.5]];
scenes.naive.cues = (K, s) => [[s.tD, 'whoosh', 0.5], [s.tX, 'impact', 1], [s.tX + 0.2, 'deny', 0.6], [s.tCap, 'clink', 0.5]];
scenes.split.cues = (K, s) => [[s.t1, 'whoosh', 0.6], [s.t2, 'rise', 0.8], [s.t3, 'pop', 0.5], [s.t3 + 0.25, 'pop', 0.5], [s.t3 + 0.5, 'pop', 0.5], [s.t3 + 0.75, 'pop', 0.5], [s.t5, 'chime', 0.6], [s.tDie, 'impact', 0.7], [s.tOk + 0.2, 'pass', 0.6]];
scenes.limits.cues = (K, s) => [[s.T.lock - 0.3, 'lock', 0.6], [s.T.web, 'pop', 0.5], [s.T.web + 0.4, 'pop', 0.5], [s.T.web + 0.8, 'pop', 0.5], [s.T.no, 'deny', 0.7], [s.T.enough, 'chime', 0.5], [s.T.early, 'tick', 0.5], [s.T.obs, 'select', 0.5]];
