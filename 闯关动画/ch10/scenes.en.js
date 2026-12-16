// 第 10 关 · 通知系统「使命必达」（英文版）
import { THREE, PAL, V, island, tower, bit, label, beam, burst, coin, silo, ring, halo, mesh, mat, glowMat, setGlow, place, gate, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 10, title: 'Notification System', en: 'Notification System', quest: 'Deliver Every Message',
  objectives: ['Kill the single point, add queues', 'Lose none: log and retry', 'No duplicates: claim and key'],
  stars: [{ word: 'Queues', sub: 'decouple, smooth, isolate' }, { word: 'Idempotency', sub: 'retries without repeats' }, { word: 'States', sub: 'accepted is not read' }],
  events: [
    { type: 'boss', text: 'Boss: Single Point of Failure', at: ['naive', 'Careful', 0] },
    { type: 'defeat', text: 'Single Point of Failure', at: ['split', 'call the third party', 0.6] },
    { type: 'objective', idx: 0, at: ['split', 'vEnd', 0.4] },
    { type: 'warn', text: 'SMS provider down', at: ['isolate', 'the SMS provider is down', -0.2] },
    { type: 'achieve', text: 'Isolation: failure stays put', at: ['isolate', 'push and email keep flowing', 0.6] },
    { type: 'achieve', text: 'Item: Notification Log', at: ['retry', 'with its status', 0] },
    { type: 'achieve', text: 'Item: Backoff Retry', at: ['retry', 'waiting a little longer', 0.3] },
    { type: 'objective', idx: 1, at: ['retry', 'vEnd', 0.3] },
    { type: 'boss', text: 'Boss: Duplicate Notifications', at: ['dup', 'Careful', 0] },
    { type: 'achieve', text: 'Item: Atomic Claim', at: ['idem', 'the other simply gives up', 0.2] },
    { type: 'defeat', text: 'Duplicate Notifications', at: ['idem', "won't send again", 0.3] },
    { type: 'objective', idx: 2, at: ['idem', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Gates: settings · limits · templates', at: ['gates', 'and faster rendering', 0] },
    { type: 'achieve', text: 'Item: Status Tracking', at: ['track', 'four different states', 0] },
  ],
};

const Y = 1.2, CY = 0.6; // 主岛面、渠道岛面
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, key: PAL.amber };
// ───────── 地图布局（流向沿 +x：触发服务 → 通知服务器 → 渠道队列 → worker → 第三方） ─────────
const SV = [[-8, -6], [-8, 0], [-8, 6]];                  // 通知服务器
const QZ = [-6.6, -2.2, 2.2, 6.6], QX0 = -3, QLEN = 10.5;   // 四条渠道队列
const WX = 9.6;                                             // worker
const CX = 25, CZ = [-12, -4, 4, 12];               // 第三方渠道岛
const SM = [0, 1, 1, 2];                                    // 渠道 → 经过哪台服务器
const CC = [PAL.indigo, PAL.amber, PAL.cyan, 0xf4f1ff];
const CN = ['APNS · iOS push', 'FCM · Android push', 'SMS provider', 'Email provider'];
const QN = ['iOS queue', 'Android queue', 'SMS queue', 'Email queue'];
const DB0 = [[-11.4, -3.6], [-6.2, -4.4]], DB1 = [[-3.5, -12], [2.5, -12]]; // 数据库/缓存：贴着服务器 → 搬出去
const curve = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), false, 'centripetal');

// ───────── 本章道具 ─────────
/** worker 机器人：visor 朝 +z（放置时转 π/2 朝 +x） */
function worker(color = PAL.cyan) {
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
    dead(k) { inner.rotation.z = k * 0.55; inner.position.y = -k * 0.25; bm.color.set(0x4a4f9a).lerp(new THREE.Color(0x1a1a30), k); return o; },
  };
  return o;
}
/** 手机（用户）：屏幕上最多 4 条通知横幅 */
function phone() {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  inner.add(mesh(new RoundedBoxGeometry(2.0, 3.6, 0.28, 4, 0.3), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })));
  const sc = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.2), glowMat(0x1d2560, 1.0)); sc.position.z = 0.15; inner.add(sc);
  const bars = Array.from({ length: 4 }, (_, k) => { const m = new THREE.Mesh(new RoundedBoxGeometry(1.45, 0.52, 0.04, 2, 0.08), glowMat(PAL.cyan, 1.6)); m.position.set(0, 1.05 - k * 0.66, 0.18); inner.add(m); return m; });
  inner.position.y = 1.8;
  const o = {
    g, inner, screen: sc,
    set(n, cols = []) { bars.forEach((b, k) => { b.visible = k < n; if (k < n) setGlow(b.material, cols[k] ?? PAL.cyan, 1.6); }); return o; },
    ring(k) { inner.rotation.z = k > 0 && k < 1 ? Math.sin(k * 44) * 0.1 * (1 - k) : 0; return o; },
  };
  o.set(0); return o;
}
/** 队列传送带：沿 +x，起点在局部原点 */
function belt(len, color) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const base = mesh(new RoundedBoxGeometry(len, 0.4, 2.0, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); base.position.set(len / 2, 0.2, 0); inner.add(base);
  const rm = glowMat(color, 1.5);
  for (const sz of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.07), rm); r.position.set(len / 2, 0.42, sz * 0.98); inner.add(r); }
  const N = Math.round(len / 0.75), sm = glowMat(color, 0.8), st = [];
  for (let k = 0; k < N; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 1.7), sm); m.position.y = 0.41; inner.add(m); st.push(m); }
  const o = {
    g,
    flow(t, v = 0.9) { st.forEach((m, k) => { m.position.x = 0.2 + ((k * 0.75 + t * v) % (len - 0.4)); }); return o; },
    grow(k) { inner.scale.x = Math.max(0.001, k); g.visible = k > 0.01; return o; },
    color(c, kk = 1.5) { setGlow(rm, c, kk); setGlow(sm, c, kk * 0.55); return o; },
  };
  return o;
}
/** 两点之间的发光连杆 */
function link(color, r = 0.08) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 8), glowMat(color, 2)), up = V(0, 1, 0), d = V();
  const o = { g: m, set(a, b, vis = 1) { d.subVectors(b, a); m.position.copy(a).addScaledVector(d, 0.5); m.scale.set(1, Math.max(0.001, d.length()), 1); m.quaternion.setFromUnitVectors(up, d.clone().normalize()); m.visible = vis > 0.01; return o; }, color(c, k = 2) { setGlow(m.material, c, k); return o; } };
  return o;
}
/** 数据包：小立方体 + 光晕 */
function packet(color) {
  const g = new THREE.Group(); const m = glowMat(color, 2.4); g.add(new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.5, 0.5, 2, 0.1), m)); g.add(halo(color, 2, 0.8));
  const o = { g, at(p, s = 1) { g.position.copy(p); g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; }, color(c) { setGlow(m, c, 2.4); return o; } };
  return o;
}
/** 信封（模板套好后的通知） */
function envelope(color = PAL.amber) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.6, 0.08, 2, 0.06), mat(0xfff2d6, { rough: 0.4, emissive: 0xffe2a0, ei: 0.35 })));
  const fm = glowMat(color, 2.2);
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.05, 0.02), fm); l.position.set(s * 0.21, 0.12, 0.05); l.rotation.z = -s * 0.55; g.add(l); }
  return { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); } };
}
const pool = (K, n, scale = 1) => Array.from({ length: n }, () => place(K.root, bit({ color: C.req, scale })));
/** 沿曲线匀速发送的一串消息（纯函数）：spawn 间隔 1/rate */
function stream(pl, cv, t, { t0 = -30, t1 = 1e9, rate = 1, speed = 7, color = C.req, phase = 0, uMax = 1, scale = 1 } = {}) {
  pl.forEach((b) => b.show(0));
  const L = cv.getLength(), T = (L * uMax) / speed;
  const j0 = Math.max(0, Math.ceil((t - T - t0) * rate - phase)), j1 = Math.floor((t - t0) * rate - phase);
  for (let j = j0; j <= j1; j++) {
    const s = t0 + (j + phase) / rate; if (s > t1) break;
    const u = ((t - s) * speed) / L; if (u < 0 || u > uMax) continue;
    const b = pl[j % pl.length], p = cv.getPointAt(u), q = cv.getPointAt(Math.min(1, u + 0.01));
    const c = typeof color === 'function' ? color(u, j) : color;
    b.at(p.x, p.y + hop((t * 2.4 + j * 0.37) % 1) * 0.18, p.z).look(q.x, q.z).tint(c).squash(1).show(scale * Math.min(eOut(u * 20), 1 - P(u, uMax - 0.03, uMax)));
  }
}

// ───────── 共用：整张地图 ─────────
function mapWorld(K, { seed = 10 } = {}) {
  const R = K.root;
  place(R, island({ r: 15, seed, tiles: true }), 0, 0, 0);
  const trig = new THREE.Group(); place(R, trig, -26.5, -0.4, 0);
  trig.add(island({ r: 5.6, seed: seed + 1, top: 0x3b4f72 }).g);
  const TT = [[-1.6, -1.8, 3.2], [1.2, 2.1, 2.6], [1.8, -1.6, 3.8]].map(([x, z, h], i) => { const t = tower({ w: 2, d: 2, h, color: 0x463a7e, seed: seed * 7 + i }); t.g.position.set(x, 1.2, z); trig.add(t.g); return t; });
  const tl = place(R, label('Trigger services', { size: 0.68, color: '#e0e1ff', border: PAL.indigo }), -26.5, 7.4, 0);
  const sv = SV.map(([x, z], i) => place(R, tower({ w: 3, d: 3, h: 6.5, color: 0x3b3f82, seed: seed * 3 + i }), x, Y, z));
  const svl = place(R, label('Notification servers', { size: 0.62, color: '#cff6ff', border: PAL.cyan }), -8, Y + 9.4, 0);
  const silos = [place(R, silo({ r: 1.25, h: 2.8, color: PAL.indigo })), place(R, silo({ r: 1.25, h: 2.8, color: PAL.amber }))];
  const sl = [place(R, label('Database', { size: 0.58, color: '#e0e1ff', bg: 'rgba(14,16,44,0.8)' })), place(R, label('Cache', { size: 0.58, color: '#ffe7b0', bg: 'rgba(14,16,44,0.8)' }))];
  const links = [place(R, link(PAL.amber)), place(R, link(PAL.amber))];
  const belts = QZ.map((z, i) => place(R, belt(QLEN, CC[i]), QX0, Y, z));
  const ql = QZ.map((z, i) => place(R, label(QN[i], { size: 0.55, color: '#ffffff', bg: 'rgba(14,16,44,0.78)' }), QX0 + 1.6, Y + 1.0, z + 1.4));
  const wk = QZ.map((z, i) => { const w = place(R, worker(CC[i]), WX, Y, z); w.g.rotation.y = Math.PI / 2; return w; });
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
  const cv = QZ.map((z, i) => { const s = SV[SM[i]][1], mid = (z + CZ[i]) / 2; return curve([[-22.5, 1.0, 0], [-17, 3.4, 0], [-11.6, Y, s * 0.5], [-8, Y, s], [-5, Y + 0.3, (s + z) / 2], [QX0, Y + 0.42, z], [QX0 + QLEN, Y + 0.42, z], [WX, Y + 0.6, z], [WX + 1.2, Y + 1.0, z], [17.5, Y + 5.2, mid], [CX - 2.2, CY + 1.0, CZ[i]]]); });
  const cvD = CZ.map((z) => curve([[-22.5, 1.0, 0], [-17, 3.4, 0], [-11.6, Y, 0], [-8, Y + 1.5, 0], [-6.5, Y + 4.1, 0], [6, Y + 10.6, z * 0.45], [CX - 2.2, CY + 1.8, z]]));
  return { trig, TT, tl, sv, svl, silos, sl, links, belts, ql, wk, chans, wB, dB, tB, cv, cvD };
}
/** 设置地图状态（每帧调用）。srv：两台新服务器；sk：数据库/缓存搬出去的进度；q：队列；w：worker；wb/db：worker 光路 / 直连光路 */
function setMap(m, lt, o = {}) {
  const { srv = 1, sk = 1, silo = 1, q = 1, w = 1, wb = 1, db = 0, dbCol = PAL.cyan, ch = 1, trig = 1, dead = 0, hot = 0, svl = 0, ql = 0, chl = 1, tl = 1, tb = 1 } = o;
  m.sv.forEach((t, i) => {
    const k = i === 1 ? 1 : srv; t.g.visible = k > 0.01; t.g.scale.set(1, Math.max(0.01, k), 1); t.blink(lt);
    t.load(i === 1 ? 1 - dead * 0.92 : 1); t.hot(i === 1 ? hot : 0);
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
  title: {
    mood: 'title',
    build(K) { const m = mapWorld(K); return { m, pools: [0, 1, 2, 3].map(() => pool(K, 14)) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(-12, -9, p), 0, 2], lerp(-30, -18, p), lerp(36, 30, p), lerp(84, 76, p), 31);
      K.fx.dof(0.5, 0.24, 2.2);
      setMap(s.m, lt, { chl: 0, tl: 0 });
      s.pools.forEach((pl, i) => stream(pl, s.m.cv[i], lt, { rate: [0.7, 0.7, 0.3, 0.5][i], phase: i * 0.27 }));
    },
  },

  // ───────── 地图：四个渠道与日规模 ─────────
  map: {
    mood: 'calm', stage: 'Map · Four Channel Islands',
    build(K) {
      const m = mapWorld(K, { seed: 12 });
      const tc = [K.say("Apple's push service", -0.3), K.say("Android's FCM", -0.3), K.say('An SMS provider', -0.3), K.say('And an email provider', -0.1)];
      const tv = [K.say('ten million push', 0.3), K.say('five million emails', 0), K.say('one million text messages', 0)];
      const core = place(K.root, label('Notification system ?', { size: 0.7, color: '#cff6ff', border: PAL.cyan }), -8, Y + 9.4, 0);
      return { m, tc, tv, core, pools: [0, 1, 2, 3].map(() => pool(K, 16)), tSR: K.say('soft real-time'), tOpt: K.say('users can turn off') };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(1, 3, p), 0, 1], lerp(-28, -20, p), 40, lerp(80, 76, p), 31);
      K.fx.dof(0.5, 0.28, 1.8);
      const ch = s.tc.map((t) => eBack(P(lt, t, t + 0.7)));
      setMap(s.m, lt, { srv: 0, silo: 0, q: 0, w: 0, wb: 0, db: 0, ch });
      s.m.dB.forEach((b, i) => { b.draw(eOut(P(lt, s.tc[i] + 0.2, s.tc[i] + 1.2))).alpha(0.9); b.g.visible = lt > s.tc[i] + 0.2; });
      s.core.show(1);
      // 流量比例（示意）：推送两条渠道合计 : 邮件 : 短信 = 10 : 5 : 1
      const rate = [1.0, 1.0, 0.2, 1.0];
      s.pools.forEach((pl, i) => stream(pl, s.m.cvD[i], lt, { t0: s.tc[i] + 1.0, rate: lt > s.tv[0] - 0.5 ? rate[i] : 0.5, speed: 9, phase: i * 0.21 }));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const va = eOut(P(lt, s.tv[0] - 0.2, s.tv[0] + 0.3)) * (1 - eIn(P(lt, s.tSR - 0.6, s.tSR - 0.2)));
      if (va > 0) {
        H.panel(1380, 610, 480, 250, { accent: H.COL.cyan, a: va });
        H.txt('DAILY VOLUME', 1404, 652, { size: 20, weight: 800, color: H.COL.cyan, ls: 4, a: va });
        [['Push   10M', 1, H.COL.amber], ['Email   5M', 0.5, '#f4f1ff'], ['SMS     1M', 0.1, H.COL.cyan]].forEach(([t, v, c], i) => {
          const k = eOut(P(lt, s.tv[i], s.tv[i] + 0.6)); H.statBar(1404, 706 + i * 56, 432, t, v * k, { color: c, a: va * lerp(0.3, 1, k), size: 24 });
        });
      }
      H.card(1380, 640, 480, { tag: 'SOFT REAL-TIME', title: 'Fast; small delays OK', lines: [], color: H.COL.cyan, a: eOut(P(lt, s.tSR - 0.2, s.tSR + 0.4)) * out });
      H.card(1380, 760, 480, { tag: 'OPT-OUT', title: 'Users can mute a type', lines: [], color: H.COL.amber, a: eOut(P(lt, s.tOpt - 0.2, s.tOpt + 0.4)) * out });
    },
  },

  // ───────── 首领：单点故障 ─────────
  naive: {
    mood: 'boss', stage: 'First Draft · One Server Does It All',
    build(K) {
      const m = mapWorld(K, { seed: 14 });
      const tB = K.say('Careful'), tX = K.say('server dies', -0.1);
      const pile = pool(K, 12);
      const boom = place(K.root, burst({ color: PAL.red, n: 34, spread: 4, up: 4 }), -8, Y + 6.5, 0);
      const dead = place(K.root, label('✕ Everything stops', { size: 0.9, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), -8, Y + 9.6, 0);
      const cpl = place(K.root, label("Coupled: can't scale apart", { size: 0.66, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), -8.8, Y + 5.2, -4.2);
      return { m, tB, tX, pile, boom, dead, cpl, pools: [0, 1, 2, 3].map(() => pool(K, 12)), tCall: K.say('a trigger service calls', -0.4), tQ: K.say('It reads the database'), tD: K.say('then calls every third party', -0.3), tC: K.say('The database, cache, and sending logic'), tCap: K.say("you can't scale them separately"), tR: K.say('And sending eats resources'), tBn: K.say('becomes the bottleneck') };
    },
    update(s, lt, d, K) {
      const crashed = lt > s.tX, ck = P(lt, s.tX, s.tX + 0.8);
      K.fx.mood(0xff2244, 0.15 + 0.45 * P(lt, s.tB - 0.5, s.tB + 1));
      const pin = eIO(P(lt, s.tB - 0.4, s.tX + 0.6)), p2 = eIO(P(lt, s.tC - 0.6, s.tC + 1.2));
      K.cam.set([lerp(lerp(-6, -2, P(lt, 0, s.tB)), -14, pin) + p2 * -2, lerp(46, 22, pin), lerp(58, 30, pin)], [lerp(lerp(-2, 1, P(lt, 0, s.tB)), -9, pin), lerp(0, 3, pin), 0], lerp(31, 36, pin));
      K.fx.dof(0.5, 0.26, 2.0);
      K.cam.shake(0.35 * pulse(lt, s.tX, s.tX + 1.0, 0.15));
      K.fx.flash(1, 0.15, 0.25, 0.3 * pulse(lt, s.tX, s.tX + 0.5, 0.1));
      const heat = Math.max(P(lt, s.tQ, s.tB + 1.2) * 0.75, crashed ? 1 : 0);
      setMap(s.m, lt, { srv: 0, sk: 0, sll: eOut(P(lt, s.tQ - 0.3, s.tQ + 0.3)) * (1 - P(lt, s.tCap - 0.6, s.tCap - 0.3)), q: 0, w: 0, wb: 0, db: crashed ? lerp(0.9, 0.25, ck) : eOut(P(lt, s.tD, s.tD + 0.8)) * 0.9, dbCol: crashed ? PAL.red : PAL.cyan, dead: eOut(ck), hot: heat, svl: 1 - P(lt, s.tX - 0.3, s.tX) });
      s.m.dB.forEach((b) => b.draw(eOut(P(lt, s.tD, s.tD + 0.9))));
      // 连杆：耦合时发橙光，讲到时闪烁
      const lk = pulse(lt, s.tC - 0.2, d - 0.3, 0.3);
      s.m.links.forEach((l) => l.color(lk > 0 ? PAL.amber : PAL.indigo, 1.6 + 1.6 * lk * (0.5 + 0.5 * Math.sin(lt * 9))));
      s.cpl.show(eOut(P(lt, s.tCap - 0.3, s.tCap + 0.3)));
      s.dead.show(eOut(P(lt, s.tX + 0.5, s.tX + 1.0)) * (1 - P(lt, s.tC + 0.5, s.tC + 1.0)));
      s.boom.play(P(lt, s.tX, s.tX + 1.4));
      // 崩溃前：消息经服务器直连第三方；崩溃后：消息堆在门口变红
      s.pools.forEach((pl, i) => { if (crashed) { pl.forEach((b) => b.show(0)); return; } stream(pl, s.m.cvD[i], lt, { t0: s.tCall + i * 0.15, rate: 0.75, speed: 8, phase: i * 0.25, uMax: lt < s.tD + 0.6 ? 0.24 : 1 }); });
      s.pile.forEach((b, j) => {
        const ta = s.tX + 0.2 + j * 0.42, k = lt - ta; if (k < 0) { b.show(0); return; }
        const u = eIO(P(k, 0, 1.4)), pt = s.m.tB.at(Math.min(u, 1));
        const px = -11.6 - (j % 4) * 1.0, pz = (Math.floor(j / 4) - 1) * 1.1;
        const arr = P(k, 1.4, 1.8);
        b.at(lerp(pt.x, px, arr), lerp(pt.y, Y, arr) + hop(arr) * 0.6, lerp(pt.z, pz, arr)).look(-8, 0).tint(arr > 0.5 ? C.bad : C.req, 0.45).squash(1).show(eBack(P(k, 0, 0.3)));
      });
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const items = [['Single Point of Failure', 'One server down, all stop', s.tX + 0.3], ['Hard to scale', 'DB, cache and sending tied up', s.tCap - 0.2], ['Bottleneck', 'Sending eats resources', s.tR - 0.2]];
      items.forEach(([t, sub, t0], i) => H.card(1340, 420 + i * 134, 520, { tag: `PROBLEM 0${i + 1}`, title: t, lines: [[sub, H.COL.mute]], color: H.COL.red, a: eOut(P(lt, t0, t0 + 0.5)) * out, size: 22 }));
    },
  },

  // ───────── 任务一：拆 ─────────
  split: {
    mood: 'action', stage: 'Mission 1 · Break It Apart',
    build(K) {
      const m = mapWorld(K, { seed: 14 });
      const rise = [0, 2].map((i) => place(K.root, burst({ color: PAL.cyan, n: 24, spread: 3, up: 3, seed: 7 + i }), SV[i][0], Y, SV[i][1]));
      return { m, rise, pools: [0, 1, 2, 3].map(() => pool(K, 14)), t1: K.say('Move the database and cache', -0.2), t2: K.say('Scale the notification servers out', -0.3), t3: K.say('Put message queues in the middle', -0.2), t4: K.say('one per channel'), t5: K.say("Then let each channel's workers", -0.2), t6: K.say('call the third party') };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.4 * (1 - P(lt, 0.2, s.t2 + 0.6)));
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(0, 2, p), 0, 1], lerp(-26, -16, p), 40, lerp(80, 76, p), 31);
      K.fx.dof(0.5, 0.28, 1.8);
      const srv = eBack(P(lt, s.t2, s.t2 + 0.9)), rev = P(lt, s.t2, s.t2 + 0.8);
      const qk = [0, 1, 2, 3].map((i) => eOut(P(lt, s.t3 + i * 0.25, s.t3 + 0.9 + i * 0.25)));
      const wk = [0, 1, 2, 3].map((i) => eBack(P(lt, s.t5 + i * 0.15, s.t5 + 0.7 + i * 0.15)));
      setMap(s.m, lt, { srv, sk: P(lt, s.t1, s.t1 + 1.5), sll: 1, q: qk, w: wk, wb: eOut(P(lt, s.t5 + 0.6, s.t5 + 1.8)), db: 0.6 * (1 - P(lt, s.t3, s.t3 + 1)), dbCol: PAL.red, dead: 1 - rev, hot: 1 - rev, svl: eOut(P(lt, s.t2 + 0.6, s.t2 + 1.2)), ql: eOut(P(lt, s.t4, s.t4 + 0.5)) * (1 - P(lt, d - 2.5, d - 2)) });
      s.m.dB.forEach((b) => b.draw(1));
      s.rise.forEach((r) => r.play(P(lt, s.t2, s.t2 + 1.2)));
      s.pools.forEach((pl, i) => stream(pl, s.m.cv[i], lt, { t0: s.t5 + 0.4 - i * 0.4, rate: 0.8, speed: 8, phase: i * 0.3, color: (u) => (u > 0.86 ? C.ok : C.req) }));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const steps = [['Move DB and cache out', s.t1], ['Scale servers out', s.t2], ['One queue per channel', s.t3], ['Workers call third parties', s.t5]];
      const a = eOut(P(lt, s.t1 - 0.2, s.t1 + 0.3)) * out;
      if (a <= 0) return;
      H.panel(1380, 640, 480, 250, { accent: H.COL.cyan, a });
      H.txt('FOUR STEPS', 1404, 682, { size: 20, weight: 800, color: H.COL.cyan, ls: 4, a });
      steps.forEach(([t, t0], i) => { const k = eOut(P(lt, t0, t0 + 0.4)); H.txt(`${i + 1}  ${t}`, 1404, 732 + i * 46, { size: 26, weight: 600, color: k > 0.5 ? H.COL.ink : H.COL.dim, a: a * lerp(0.35, 1, k) }); });
    },
  },

  // ───────── 跟着一条消息走 ─────────
  flow: {
    mood: 'calm', stage: 'Follow One Message',
    build(K) {
      const m = mapWorld(K, { seed: 16 });
      const hero = place(K.root, bit({ color: C.req, scale: 1.7 }));
      const hh = place(K.root, halo(PAL.cyan, 5, 0.9));
      const ph = place(K.root, phone(), CX + 2.2, CY, CZ[0] + 1.8); ph.g.rotation.y = -0.2; ph.g.scale.setScalar(0.9);
      const a = [K.say('The trigger service calls the notification API', -0.3), K.say('The server validates the request', -0.2), K.say('It puts the event on a queue', -0.3), K.say('A worker picks it up', -0.3), K.say('The third party delivers', -0.3), K.say('Once the queue has it', -0.2)];
      const tMeta = K.say('fetches metadata from the cache');
      const L = [
        label('① Call the API', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), label('② Validate · metadata', { size: 0.62, color: '#cff6ff', border: PAL.cyan }),
        label('③ Enqueue', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), label('④ Worker calls 3rd party', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), label('⑤ Delivered to the user', { size: 0.62, color: '#e6ffd6', border: PAL.lime }),
      ];
      const LP = [[-21.5, 5.4, 0], [-8, Y + 9.2, 0], [QX0 + 4, Y + 2.6, QZ[0]], [WX, Y + 3.6, QZ[0]], [CX + 2.2, CY + 5.4, CZ[0] + 1.8]];
      L.forEach((l, i) => place(K.root, l, ...LP[i]));
      const back = place(K.root, label('✓ Queued, caller returns', { size: 0.66, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), -24.5, 10.2, 0);
      const pk = [place(K.root, packet(PAL.indigo)), place(K.root, packet(PAL.amber))];
      // 主角路径
      const c1 = curve([[-23.2, 0.8, 0.4], [-19, 3.0, 0.3], [-14, 3.2, 0], [-10.6, Y, 0]]);
      const c2 = curve([[-10.6, Y, 0], [-8, Y, 0], [-5.6, Y + 0.2, -3.4], [QX0 + 0.4, Y + 0.42, QZ[0]]]);
      const c3 = s3c(m.wB[0].curve);
      const W = [a[0], a[1] - 0.2, a[2] - 0.6, a[2] + 0.4, a[3] - 0.2, a[3] + 0.4, a[4] - 0.1, a[4] + 1.0];
      return { m, hero, hh, ph, a, L, back, pk, c1, c2, c3, W, tMeta, pools: [1, 2, 3].map(() => pool(K, 12)) };
    },
    update(s, lt, d, K) {
      const [w0, w1, w2, w3, w4, w5, w6, w7] = s.W;
      // 主角位置
      let p, look;
      if (lt < w1) { const u = eIO(P(lt, w0, w1)); p = s.c1.getPointAt(u); look = s.c1.getPointAt(Math.min(1, u + 0.02)); }
      else if (lt < w2) { p = s.c1.getPointAt(1); look = V(-8, 0, 0); }
      else if (lt < w3) { const u = eIO(P(lt, w2, w3)); p = s.c2.getPointAt(u); look = s.c2.getPointAt(Math.min(1, u + 0.02)); }
      else if (lt < w4) { p = V(lerp(QX0 + 0.4, QX0 + QLEN - 0.2, eIO(P(lt, w3, w4))), Y + 0.42, QZ[0]); look = V(20, 0, QZ[0]); }
      else if (lt < w5) { p = V(lerp(QX0 + QLEN - 0.2, WX + 1.2, eIO(P(lt, w4, w5))), Y + 0.42 + hop(P(lt, w4, w5)) * 1.0, QZ[0]); look = V(20, 0, QZ[0]); }
      else if (lt < w6) { const u = eIO(P(lt, w5, w6)); p = s.c3.getPointAt(u); look = s.c3.getPointAt(Math.min(1, u + 0.02)); }
      else { const u = eIO(P(lt, w6, w7)); p = V(lerp(CX - 1.6, CX + 2.0, u), CY + 1.5 + hop(u) * 2.2, lerp(CZ[0], CZ[0] + 1.6, u)); look = V(CX + 4, 0, CZ[0] + 2); }
      const inside = lt > w2 + 0.25 && lt < w2 + 0.55; // 穿过服务器时被塔身遮住
      const vis = (lt > w0 - 0.4 ? eBack(P(lt, w0 - 0.4, w0)) : 0) * (1 - P(lt, w7 - 0.3, w7));
      s.hero.at(p.x, p.y + (lt > w3 && lt < w4 ? 0 : hop((lt * 2.4) % 1) * 0.2), p.z).look(look.x, look.z).tint(lt > w6 ? C.ok : C.req, 0.45).squash(1).show(vis);
      s.hh.position.set(p.x, p.y + 0.8, p.z); s.hh.visible = vis > 0.05 && !inside; s.hh.material.opacity = 0.7 + 0.3 * Math.sin(lt * 6);
      // 镜头跟随：目标沿关键点移动，最后拉远看全图
      const T = keys(lt, [[0, [-22, 1, 0]], [s.a[0] + 0.3, [-20, 1, 0]], [s.a[1], [-9, 2, 0]], [s.a[2] + 0.3, [1, 1, -5]], [s.a[3] + 0.2, [10, 1, -7]], [s.a[4] + 0.3, [24, 2, -11]], [s.a[5] - 0.2, [24, 2, -11]], [s.a[5] + 1.6, [0, 0, 1]]]);
      const zoom = P(lt, s.a[5] - 0.2, s.a[5] + 1.6);
      const z = eIO(zoom);
      if (z <= 0) K.cam.set([T[0] - 5, T[1] + 17, T[2] + 27], T, 36); else K.cam.orbit([lerp(T[0], 1, z), 0, lerp(T[2], 1, z)], lerp(-10.6, -20, z), lerp(31, 40, z), lerp(32.6, 76, z), lerp(36, 31, z));
      K.fx.dof(0.5, lerp(0.2, 0.28, zoom), lerp(2.4, 1.8, zoom));
      setMap(s.m, lt, { chl: 0.0001, tl: 0, svl: 0, sll: 1 - P(lt, s.a[2], s.a[2] + 0.5) });
      s.L.forEach((l, i) => l.show(eOut(P(lt, s.a[i], s.a[i] + 0.4)) * (1 - 0.0 * i)));
      s.back.show(eOut(P(lt, s.a[5] + 0.2, s.a[5] + 0.8)));
      // 取元数据：缓存、数据库各送一个数据包到服务器
      s.pk.forEach((pk, i) => { const t0 = s.tMeta - 0.2 + i * 0.3, k = P(lt, t0, t0 + 0.8); const from = V(DB1[1 - i][0], Y + 3.2, DB1[1 - i][1]), to = V(-8, Y + 3.5, -1.2); pk.at(from.clone().lerp(to, eIO(k)).add(V(0, hop(k) * 2.2, 0)), k > 0 && k < 1 ? 0.8 : 0); });
      // 手机响
      const ring = P(lt, w7 - 0.2, w7 + 1.0); s.ph.set(lt > w7 - 0.2 ? 1 : 0, [PAL.lime]).ring(ring);
      s.pools.forEach((pl, j) => stream(pl, s.m.cv[j + 1], lt, { rate: 0.14, speed: 7, phase: j * 0.4, scale: 0.8 }));
    },
  },

  // ───────── 队列：削峰与隔离 ─────────
  isolate: {
    mood: 'action', stage: 'Queues · Spikes and Isolation',
    build(K) {
      const m = mapWorld(K, { seed: 18 });
      const tB = K.say('a wave rushes in', -0.6), tF = K.say('the SMS provider is down', -0.4), tExp = K.say('and your expiry policy', 0.1);
      const Tsvc = 0.8, FRONT = QX0 + QLEN - 0.7;
      // 每条队列的确定性模拟：到达 → 排队 → worker 取走（短信渠道在故障后停摆；两条过期的验证码被作废）
      const sims = [0, 1, 2, 3].map((c) => {
        const arr = [];
        for (let k = 0; k < 40; k++) { const a = 0.3 + c * 0.21 + k * 1.15; if (a < 60) arr.push(a); }
        for (let j = 0; j < 6; j++) arr.push(tB + j * 0.16 + c * 0.05);
        arr.sort((x, y) => x - y);
        let prev = -9; const r = [];
        for (const a of arr) { let ex = Math.max(a + 0.9, prev + Tsvc); if (c === 2 && ex > tF) ex = Infinity; else prev = ex; r.push({ a, ex, exp: false }); }
        if (c === 2) { let n = 0; for (const x of r) if (x.ex === Infinity && x.a < tF + 1 && n < 2) { x.exp = true; x.ex = tExp + n * 0.35; n++; } }
        return r;
      });
      const bits = sims.map((r) => r.map(() => place(K.root, bit({ color: C.req, scale: 0.85 }))));
      const fail = place(K.root, label('✕ Provider down', { size: 0.72, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), CX + 0.5, CY - 1.2, CZ[2] + 3.6);
      const back = place(K.root, label('Backlog 0', { size: 0.72, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red, font: SANS }), QX0 - 1.9, Y + 0.5, QZ[2]);
      const okL = [0, 1, 3].map((i) => place(K.root, label('✓ Flowing', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), CX - 0.6, CY + 6.6, CZ[i]));
      const expL = place(K.root, label('Expired codes → dropped', { size: 0.6, color: '#e8e6ff', bg: 'rgba(30,30,50,0.88)', border: 0x9aa3c7 }), QX0 + 2, Y + 2.6, QZ[2] + 2.2);
      const peak = place(K.root, label('A wave → wait in line', { size: 0.66, color: '#cff6ff', border: PAL.cyan }), QX0 + 3.5, Y + 3.0, QZ[0] - 2.2);
      return { m, sims, bits, fail, back, okL, expL, peak, tB, tF, tExp, FRONT, tOk: K.say('push and email keep flowing'), tCap: K.say('a queue adds no third-party capacity'), tLim: K.say('check channel limits'), tThr: K.say('worker throughput') };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 4, p), lerp(30, 28, p), lerp(38, 34, p)], [lerp(9, 11, p), 0, lerp(1.5, 0.5, p)], 36);
      K.fx.dof(0.52, 0.26, 2.0);
      const down = lt > s.tF;
      setMap(s.m, lt, { chl: 1, tl: 0 });
      s.m.chans[2].tw.hot(down ? eOut(P(lt, s.tF, s.tF + 0.6)) : 0);
      s.m.wk[2].visor(down ? PAL.red : CC[2]).work(lt, down ? 0 : 1);
      s.m.wB[2].color(down ? PAL.red : CC[2], down ? 0.8 : 1.4).flow(down ? 0 : lt * 0.8);
      s.fail.show(eOut(P(lt, s.tF, s.tF + 0.4)) * (1 - eOut(P(lt, s.tCap - 0.4, s.tCap + 0.2))));
      s.okL.forEach((l) => l.show(pulse(lt, s.tOk - 0.2, s.tCap + 0.2, 0.3)));
      s.peak.show(pulse(lt, s.tB + 0.4, K.say('they isolate channels'), 0.3));
      let backlog = 0;
      s.sims.forEach((r, c) => {
        r.forEach((x, i) => {
          const b = s.bits[c][i];
          if (lt < x.a - 0.8) { b.show(0); return; }
          // 前面还在队里的人数（连续值，前面的人离开时平滑前移）
          let q = 0; for (let j = 0; j < i; j++) { if (r[j].a > x.a) continue; q += 1 - eIO(P(lt, r[j].ex, r[j].ex + 0.4)); }
          const slotX = Math.max(QX0 + 0.3, s.FRONT - q * 0.95);
          if (lt < x.a) { // 从服务器走到队尾
            const k = eIO(P(lt, x.a - 0.8, x.a)); const sx = -6.4, sz = SV[SM[c]][1];
            b.at(lerp(sx, slotX, k), lerp(Y, Y + 0.42, k) + hop(k) * 0.8, lerp(sz, QZ[c], k)).look(slotX, QZ[c]).tint(C.req).squash(1).show(eBack(P(lt, x.a - 0.8, x.a - 0.5)));
            return;
          }
          if (lt < x.ex) {
            if (c === 2 && down) backlog++;
            const stale = c === 2 && x.exp && lt > s.tExp - 1.2;
            b.at(slotX, Y + 0.42, QZ[c]).face(Math.PI / 2).tint(stale ? 0x8a8aa8 : down && c === 2 ? 0xff9aa6 : C.req, stale ? 0.1 : 0.32).squash(1).show(1);
            return;
          }
          const k = lt - x.ex;
          if (x.exp) { // 过期：灰掉、掉下传送带
            b.at(slotX, Y + 0.42 + hop(P(k, 0, 0.5)) * 0.8 - eIn(P(k, 0.5, 1.4)) * 4, QZ[c] + eOut(P(k, 0, 1)) * 1.6).face(0).tint(0x8a8aa8, 0.1).squash(1).show(1 - P(k, 1.0, 1.4));
            return;
          }
          if (k < 0.4) { b.at(lerp(slotX, WX + 1.2, eIO(P(k, 0, 0.4))), Y + 0.42 + hop(P(k, 0, 0.4)) * 0.6, QZ[c]).face(Math.PI / 2).tint(C.req).squash(1).show(1); return; }
          const u = P(k, 0.4, 1.6), cv = s.m.wB[c].curve, pp = cv.getPointAt(u), qq = cv.getPointAt(Math.min(1, u + 0.02));
          b.at(pp.x, pp.y - 0.4, pp.z).look(qq.x, qq.z).tint(C.ok, 0.45).squash(1).show(1 - P(u, 0.9, 1));
        });
      });
      s.back.set(`Backlog ${backlog}`); s.back.show(down ? eOut(P(lt, s.tF + 0.8, s.tF + 1.2)) : 0);
      s.expL.show(pulse(lt, s.tExp - 0.8, d - 0.3, 0.3));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a = eOut(P(lt, s.tCap - 0.2, s.tCap + 0.4)) * out;
      if (a <= 0) return;
      H.panel(1380, 560, 480, 300, { accent: H.COL.amber, a });
      H.txt('QUEUE ≠ CAPACITY', 1404, 604, { size: 20, weight: 800, color: H.COL.amber, ls: 3, a });
      H.txt('Backlog growing? Check:', 1404, 650, { size: 28, weight: 800, a });
      [['Channel limits', s.tLim], ['Worker throughput', s.tThr], ['Expiry policy', s.tExp - 0.4]].forEach(([t, t0], i) => H.txt(`·  ${t}`, 1404, 706 + i * 48, { size: 26, weight: 600, color: H.COL.ink, a: a * eOut(P(lt, t0 - 0.2, t0 + 0.3)) }));
    },
  },

  // ───────── 任务二：一条不丢 ─────────
  retry: {
    mood: 'action', stage: 'Mission 2 · Lose Nothing',
    build(K) {
      const R = K.root;
      place(R, island({ r: 10, seed: 22, tiles: true }), -1, 0, 0);
      const sms = new THREE.Group(); place(R, sms, 16, -0.6, -1);
      sms.add(island({ r: 4.6, seed: 23, top: 0x2f5a5e, deco: false }).g);
      const stw = tower({ w: 2.6, d: 2.6, h: 4.6, color: 0x2f3368, light: PAL.cyan, seed: 24 }); stw.g.position.set(0, 1.2, 0); sms.add(stw.g);
      const sl = place(R, label('SMS provider', { size: 0.62, color: '#ffffff', border: PAL.cyan }), 16, CY + 7.8, -1);
      const wk = place(R, worker(PAL.cyan), 0, Y, 0); wk.g.rotation.y = Math.PI / 2;
      const db = place(R, silo({ r: 1.5, h: 3.4, color: PAL.indigo }), -6, Y, -4.2);
      const dbl = place(R, label('Notification log', { size: 0.64, color: '#e0e1ff', border: PAL.indigo }), -6, Y + 5.0, -4.2);
      const bm = place(R, beam([[0.9, Y + 1.4, 0], [8, Y + 5.6, -0.5], [14.4, CY + 2, -1]], { color: PAL.cyan, r: 0.07, k: 1.3 }));
      const rec = place(R, link(PAL.indigo, 0.07));
      const hero = place(R, bit({ color: C.req, scale: 1.2 }));
      const code = place(R, bit({ color: PAL.amber, scale: 1.05 }));
      const codeL = place(R, label('Code · valid 5 min (illustrative)', { size: 0.56, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), 0, 0, 0);
      const pk = place(R, packet(PAL.indigo));
      const crash = place(R, burst({ color: PAL.red, n: 26, spread: 2.5, up: 3 }), 0, Y + 1.6, 0);
      const hit = [0, 1].map((i) => place(R, burst({ color: PAL.red, n: 18, spread: 1.6, up: 2, seed: 30 + i }), 14.6, CY + 2, -1));
      const okB = place(R, burst({ color: PAL.lime, n: 22, spread: 2, up: 2.5, seed: 40 }), 14.6, CY + 2, -1);
      const wl = place(R, label('', { size: 0.62, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber, font: SANS }), 0, Y + 4.0, 0);
      const fl = place(R, label('✕ Failed', { size: 0.66, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 14.6, CY + 5.6, 1.5);
      const rl = place(R, label('Resume from the log', { size: 0.6, color: '#e0e1ff', bg: 'rgba(14,16,44,0.85)', border: PAL.indigo }), -1.6, Y + 3.2, 1.4);
      const tW = K.say('write each notification', -0.6), tSt = K.say('with its status'), tC = K.say('If a worker crashes'), tRe = K.say('it restarts'), tF = K.say('When the third party fails', -1.0), tExp = K.say('But an expired verification code');
      // 三次发送：失败 → 等 1 秒 → 失败 → 等 2 秒 → 成功（示意）
      const S = [tF, tF + 2.3, tF + 2.3 + 2.9];
      return { sms, stw, sl, wk, db, dbl, bm, rec, hero, code, codeL, pk, crash, hit, okB, wl, fl, rl, tW, tSt, tC, tRe, tF, tExp, S };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(4, 5.5, p), 2, -0.5], lerp(-10, 4, p), 24, lerp(25, 23.5, p), 36);
      K.fx.dof(0.5, 0.24, 2.0);
      const [s1, s2, s3] = s.S, FLY = 0.9;
      // 写日志：消息先进日志库
      const front = V(-1.4, Y, 0);
      let hp, col = C.req, vis = 1;
      if (lt < s.tW + 1.2) { const k = eIO(P(lt, s.tW - 0.6, s.tW + 1.2)); hp = V(lerp(-13, -3.8, k), Y + hop((lt * 2.4) % 1) * 0.2, lerp(2.5, -2.0, k)); vis = eBack(P(lt, s.tW - 0.6, s.tW - 0.2)); }
      else if (lt < s1) { const k = eIO(P(lt, s.tSt + 0.4, s.tSt + 1.4)); hp = V(lerp(-3.8, front.x, k), Y, lerp(-2.0, front.z, k)); }
      else {
        // 发送循环
        const trip = (t0) => P(lt, t0, t0 + FLY);
        hp = front.clone();
        for (const [i, t0] of [s1, s2, s3].entries()) {
          if (lt < t0) break;
          const k = trip(t0), cv = s.bm.curve;
          if (i < 2) {
            const kb = P(lt, t0 + FLY + 0.15, t0 + FLY * 2);
            if (k < 1) { const q = cv.getPointAt(eIO(k)); hp = V(q.x, q.y - 0.5, q.z); col = C.req; }
            else if (kb < 1) { const q = cv.getPointAt(1 - eIO(kb)); hp = V(q.x, q.y - 0.5, q.z); col = C.bad; }
            else { hp = front.clone(); col = lt < (i === 0 ? s2 : s3) - 0.6 ? 0xffb0b8 : C.req; }
          } else { const q = cv.getPointAt(eIO(k)); hp = V(q.x, q.y - 0.5, q.z); col = k > 0.95 ? C.ok : C.req; vis = 1 - P(lt, t0 + FLY + 0.3, t0 + FLY + 0.7); }
        }
      }
      s.hero.at(hp.x, hp.y, hp.z).face(Math.PI / 2).tint(col, 0.45).squash(1).show(vis);
      // 写入数据包 + 日志库水位
      const pk = P(lt, s.tSt - 0.6, s.tSt); s.pk.at(V(lerp(-3.8, -6, eIO(pk)), Y + 1.2 + hop(pk) * 3, lerp(-2.0, -4.2, eIO(pk))), pk > 0 && pk < 1 ? 0.8 : 0);
      s.db.fill(0.25 + 0.3 * eOut(P(lt, s.tSt, s.tSt + 0.6)));
      // worker 崩溃 → 重启 → 读日志
      const dk = P(lt, s.tC + 0.2, s.tC + 0.7) * (1 - P(lt, s.tRe, s.tRe + 0.6));
      s.wk.dead(eOut(dk)).visor(dk > 0.3 ? 0x333344 : PAL.cyan, dk > 0.3 ? 0.4 : 2.2).work(lt, lt > s.tRe + 0.5 ? 1 : 0);
      s.crash.play(P(lt, s.tC + 0.2, s.tC + 1.2));
      const rk = eOut(P(lt, s.tRe + 0.3, s.tRe + 0.9)) * (1 - P(lt, s1 - 0.2, s1 + 0.3));
      s.rec.set(V(-5.2, Y + 2.6, -3.4), V(-0.4, Y + 1.6, -0.2), rk).color(PAL.indigo, 1.4 + Math.sin(lt * 10) * 0.6);
      s.rl.show(rk);
      s.bm.flow(lt * 0.8).draw(eOut(P(lt, s1 - 0.8, s1)));
      // 失败 / 成功
      s.hit.forEach((h, i) => h.play(P(lt, s.S[i] + FLY, s.S[i] + FLY + 1)));
      s.okB.play(P(lt, s3 + FLY, s3 + FLY + 1.2));
      const failing = lt > s1 + FLY - 0.1 && lt < s3 + FLY;
      s.stw.hot(failing ? 0.8 : 0); s.stw.blink(lt);
      s.fl.show(Math.max(pulse(lt, s1 + FLY, s2 - 0.2, 0.2), pulse(lt, s2 + FLY, s3 - 0.2, 0.2)));
      s.sl.show(1); s.dbl.show(1);
      const wt = lt > s1 + FLY * 2 && lt < s2 ? `Retry 1 · wait 1 s (illustrative)` : lt > s2 + FLY * 2 && lt < s3 ? `Retry 2 · wait 2 s (illustrative)` : null;
      s.wl.set(wt || '').show(wt ? 1 : 0);
      // 验证码：在门口排队，过期后灰掉沉下去
      const ek = P(lt, s.tExp + 0.2, s.tExp + 1.4), ca = eBack(P(lt, s.tC - 1.2, s.tC - 0.8));
      s.code.at(-2.2, Y - eIn(P(lt, s.tExp + 0.9, s.tExp + 1.9)) * 1.5, 2.8).face(Math.PI / 2).tint(ek > 0.2 ? 0x8a8aa8 : PAL.amber, ek > 0.2 ? 0.08 : 0.4).squash(1).show(ca * (1 - P(lt, s.tExp + 1.4, s.tExp + 1.9)));
      s.codeL.g.position.set(-2.2, Y + 2.2, 2.8); s.codeL.set(ek > 0.2 ? 'Expired → not sent' : 'Code · valid 5 min (illustrative)', ek > 0.2 ? '#e8e6ff' : '#ffe7b0'); s.codeL.show(ca * (1 - P(lt, d - 0.8, d - 0.4)));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2)), a = eOut(P(lt, s.tSt - 0.2, s.tSt + 0.4)) * out;
      if (a <= 0) return;
      const [s1, s2, s3] = s.S, FLY = 0.9;
      const st1 = lt > s3 + FLY ? ['Sent ✓', H.COL.lime] : lt > s2 + FLY ? ['Failed · retry 2', H.COL.red] : lt > s1 + FLY ? ['Failed · retry 1', H.COL.red] : ['Pending', H.COL.amber];
      const st2 = lt > s.tExp + 0.4 ? ['Expired · dropped', H.COL.mute] : ['Pending', H.COL.amber];
      H.panel(700, 112, 520, 186, { accent: H.COL.indigo, a });
      H.txt('NOTIFICATION LOG (ILLUSTRATIVE)', 724, 154, { size: 20, weight: 800, color: H.COL.indigo, ls: 3, a });
      const rows = [['#7 Shipping update', st1, 0], ['#8 Login code', st2, eOut(P(lt, s.tC - 1.2, s.tC - 0.6))]];
      rows.forEach(([n, [t, c], extra], i) => { const ra = a * (i ? extra : 1); H.txt(n, 724, 206 + i * 52, { size: 25, weight: 600, a: ra }); H.txt(t, 1196, 206 + i * 52, { size: 25, weight: 700, align: 'right', color: c, a: ra }); });
    },
  },
  // ───────── 首领：重复通知 ─────────
  dup: {
    mood: 'boss', stage: 'Boss · Duplicate Notifications',
    build(K) {
      const w = dupWorld(K, 26);
      const tRule = K.say('seen it, drop it'), tRace = K.say('two workers can check'), tBoth = K.say('both send', -0.2), tAck = K.say('the third party accepted'), tLost = K.say('the response got lost'), tFail = K.say('thinks it failed'), tAgain = K.say('sends again', -0.5), tTwo = K.say('rings twice');
      const bits = pool(K, 5, 1.35); // 0:#41 重投  1,2:#42 两份  3:#43 首发  4:#43 重发
      const pk = [packet(PAL.indigo), packet(PAL.indigo), packet(PAL.amber)].map((x) => place(K.root, x));
      const lost = place(K.root, burst({ color: PAL.red, n: 20, spread: 1.8, up: 2, seed: 9 }));
      const lostL = place(K.root, label('✕ Response lost', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }));
      const okL = place(K.root, label('✓ Accepted', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 11, CY + 4.6, 3.2);
      const twice = place(K.root, label('✕ Same one, twice', { size: 0.72, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 17.2, CY + 7.6, 0.5);
      // 到达（从队列到 worker 背后）与发送时刻
      const plan = [
        { w: 0, arr: tRule - 0.7, col: PAL.cyan }, { w: 0, arr: tRace - 0.1, send: tBoth, col: PAL.cyan, n: 1 }, { w: 1, arr: tRace - 0.1, send: tBoth + 0.12, col: PAL.cyan, n: 2 },
        { w: 0, arr: tBoth + 0.5, send: Math.max(tAck - 0.5, tBoth + 0.8), col: PAL.amber, n: 3 }, { w: 0, arr: tFail + 0.3, send: tAgain, col: PAL.amber, n: 4, pop: true },
      ];
      return { w, bits, pk, lost, lostL, okL, twice, plan, tRule, tRace, tBoth, tAck, tLost, tFail, tAgain, tTwo };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.45 + 0.12 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(3.5, 5, p), 1, 0], lerp(-8, 6, p), 34, lerp(37, 35, p), 34);
      K.fx.dof(0.5, 0.26, 2.0);
      dupBase(s.w, lt);
      s.plan.forEach((pl, i) => {
        const b = s.bits[i], side = pl.w;
        let pos, c = pl.col, vis = 1;
        if (pl.pop) { if (lt < pl.arr) { b.show(0); return; } pos = workerBack(side); vis = eBack(P(lt, pl.arr, pl.arr + 0.4)); }
        else { pos = approach(lt, pl.arr, side); if (!pos) { b.show(0); return; } }
        if (i === 0) { const k = P(lt, s.tRule + 0.4, s.tRule + 1.4); if (k > 0) c = 0x8a8aa8; pos.y -= eIn(k) * 1.6; vis = 1 - k; }
        if (pl.send != null && lt > pl.send) { const r = sendPath(s.w, side, lt, pl.send); pos = r.p; vis = r.vis; }
        b.at(pos.x, pos.y, pos.z).face(Math.PI / 2).tint(c, 0.4).squash(1).show(vis);
      });
      const t43 = s.plan[3].send;
      s.w.dlv.forEach((x) => x.show(0));
      // 手机上的通知横幅（按送达时刻累加）
      const arrivals = [s.tBoth + 1.9, s.tBoth + 2.02, t43 + 1.9, s.tAgain + 1.9];
      const cols = [PAL.cyan, PAL.cyan, PAL.amber, PAL.amber];
      arrivals.forEach((ta, j) => { // 第三方 → 手机的那段路
        const k = P(lt, ta - 0.8, ta); const dv = s.w.dlv[j];
        if (k > 0 && k < 1) { const q = s.w.b3.curve.getPointAt(eIO(k)); dv.at(q.x, q.y - 0.4, q.z).look(30, 0).tint(cols[j], 0.45).show(0.9); }
      });
      const n = arrivals.filter((t) => lt >= t).length;
      s.w.ph.set(n, cols).ring(Math.max(...arrivals.map((t) => P(lt, t, t + 0.8)).filter((k) => k < 1), 0));
      // 查重：两个 worker 同时问“见过吗？”
      const chk = (pk, side, t0) => { const k = P(lt, t0, t0 + 0.5), back = P(lt, t0 + 0.6, t0 + 1.0); const a = V(-3, Y + 2.9, side ? 4.4 : -4.4), bb = V(-7.6, Y + 3.2, -5.2); pk.at(k < 1 ? a.clone().lerp(bb, eIO(k)) : bb.clone().lerp(a, eIO(back)), (k > 0 && back < 1) ? 0.7 : 0); };
      if (lt < s.tRace) chk(s.pk[0], 0, s.tRule - 0.7); else chk(s.pk[0], 0, s.tRace + 0.1);
      chk(s.pk[1], 1, s.tRace + 0.1);
      // 响应包：第三方 → worker A，半路丢失
      const rk = P(lt, s.tLost - 0.7, s.tLost + 0.1), cv = s.w.bA.curve, lp = cv.getPointAt(lerp(1, 0.5, eIO(rk)));
      s.pk[2].at(lp, rk > 0 && rk < 1 ? 0.75 : 0);
      const pl = cv.getPointAt(0.5); s.lost.at(pl.x, pl.y, pl.z).play(P(lt, s.tLost + 0.1, s.tLost + 1.1));
      s.lostL.g.position.set(pl.x, pl.y + 1.6, pl.z); s.lostL.show(pulse(lt, s.tLost + 0.2, d - 0.3, 0.25));
      s.okL.show(pulse(lt, t43 + 1.0, s.tLost + 1.0, 0.25));
      // worker 头顶的判断
      const wa = lt < s.tRace + 0.6 ? (lt > s.tRule ? ['Seen → drop', '#e8e6ff', pulse(lt, s.tRule, s.tRace - 0.3, 0.2)] : ['', '#fff', 0])
        : lt < s.tFail ? ['New → send', '#ffe7b0', pulse(lt, s.tRace + 0.7, s.tBoth + 1.4, 0.2)] : ['Timeout → "failed"', '#ffd1d6', pulse(lt, s.tFail, d - 0.3, 0.2)];
      s.w.wl[0].set(wa[0], wa[1]).show(wa[2]);
      s.w.wl[1].set('New → send', '#ffe7b0').show(pulse(lt, s.tRace + 0.7, s.tBoth + 1.4, 0.2));
      s.twice.show(eOut(P(lt, s.tTwo - 0.2, s.tTwo + 0.3)));
      K.cam.shake(0.18 * pulse(lt, s.tTwo, s.tTwo + 1.0, 0.2));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, K.say('deduplicates by event ID', -0.2), K.say('deduplicates by event ID', 0.4))) * (1 - eIn(P(lt, s.tRace + 1.2, s.tRace + 1.7)));
      if (a <= 0) return;
      H.panel(620, 116, 600, 104, { accent: H.COL.indigo, a });
      H.txt('THE BOOK: CHECK, THEN SEND', 646, 156, { size: 20, weight: 800, color: H.COL.indigo, ls: 3, a });
      H.txt('Seen event ID → drop    New → send', 646, 200, { size: 28, weight: 700, a });
    },
  },

  // ───────── 反击：原子占用 + 幂等键 ─────────
  idem: {
    mood: 'action', stage: 'Strike Back · Claim + Key',
    build(K) {
      const w = dupWorld(K, 28);
      const tClaim = K.say('an atomic claim'), tOne = K.say('Only one worker can grab each event'), tGive = K.say('the other simply gives up'), tKey = K.say('a stable idempotency key'), tRetry = K.say('Every retry carries the same key'), tKnow = K.say('it recognizes the key', -0.2), tNo = K.say("won't send again"), tMem = K.say('Remember');
      const bits = pool(K, 3, 1.35); // 0: A 手里的 #42   1: B 手里的 #42   2: A 重发
      const keysC = [coin(PAL.amber), coin(PAL.amber)].map((c) => place(K.root, c));
      const pk = [packet(PAL.amber), packet(PAL.amber), packet(PAL.amber)].map((x) => place(K.root, x));
      const lock = new THREE.Group(); place(K.root, lock, -7.6, Y, -5.2);
      const lr = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.1, 10, 64), glowMat(PAL.amber, 2.4)); lr.rotation.x = Math.PI / 2; lr.position.y = 1.4; lock.add(lr);
      const lr2 = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.06, 8, 64), glowMat(PAL.amber, 2)); lr2.rotation.x = Math.PI / 2; lr2.position.y = 2.6; lock.add(lr2);
      const shield = new THREE.Mesh(new THREE.SphereGeometry(4.2, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(PAL.lime, 0.7, { opacity: 0.2, additive: true, side: THREE.DoubleSide })); place(K.root, shield, 11, CY, 0);
      const lost = place(K.root, burst({ color: PAL.red, n: 20, spread: 1.8, up: 2, seed: 11 }));
      const keyL = place(K.root, label('Idempotency key #42', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber, font: SANS }));
      const okL = place(K.root, label('Same key → no resend', { size: 0.66, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 11, CY + 4.6, 3.6);
      const one = place(K.root, label('✓ Rings once', { size: 0.72, color: '#e6ffd6', bg: 'rgba(20,60,20,0.9)', border: PAL.lime }), 17.2, CY + 7.6, 0.5);
      const lockL = place(K.root, label('Claim #42', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), -7.6, Y + 4.4, -5.2);
      return { w, bits, keysC, pk, lock, lr, lr2, shield, lost, keyL, okL, one, lockL, tClaim, tOne, tGive, tKey, tRetry, tKnow, tNo, tMem, s1: tKey - 0.2, s2: Math.max(tRetry + 0.4, tKey + 1.9) };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.4 * (1 - P(lt, 0.3, s.tOne + 1)));
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(5, 4, p), 1, 0], lerp(6, -6, p), 34, lerp(36, 34, p), 34);
      K.fx.dof(0.5, 0.26, 2.0);
      dupBase(s.w, lt);
      s.w.dl.show(1 - eOut(P(lt, s.tClaim - 0.2, s.tClaim + 0.2)) + eOut(P(lt, s.tKey - 0.4, s.tKey)));
      // 锁环
      const lk = eBack(P(lt, s.tClaim - 0.2, s.tClaim + 0.5)); s.lock.visible = lk > 0.02; s.lock.scale.setScalar(Math.max(0.01, lk)); s.lr.rotation.z = lt * 1.5; s.lr2.rotation.z = -lt * 1.1;
      s.lockL.show(eOut(P(lt, s.tClaim + 0.2, s.tClaim + 0.6)) * (1 - P(lt, s.tKey - 0.4, s.tKey)));
      // 两份 #42 同时抢占
      const tArr = s.tClaim - 0.6, c0 = s.tClaim + 0.2;
      [0, 1].forEach((side) => {
        const pk = s.pk[side], a = V(-3, Y + 2.9, side ? 4.4 : -4.4), bb = V(-7.6, Y + 2.0, -5.2);
        const k = P(lt, c0, c0 + 0.5), back = P(lt, s.tOne + 0.2, s.tOne + 0.7);
        pk.color(side === 1 && back > 0 ? PAL.red : PAL.amber).at(k < 1 ? a.clone().lerp(bb, eIO(k)) : bb.clone().lerp(a, eIO(back)), k > 0 && back < 1 ? 0.7 : 0);
      });
      // A：拿到钥匙 → 带幂等键发送；B：放弃
      const bA = s.bits[0], bB = s.bits[1], bR = s.bits[2];
      let pa = approach(lt, tArr, 0), va = 1;
      if (pa && lt > s.s1) { const r = sendPath(s.w, 0, lt, s.s1); pa = r.p; va = r.at3P ? 0 : r.vis; }
      if (pa) bA.at(pa.x, pa.y, pa.z).face(Math.PI / 2).tint(PAL.cyan, 0.4).squash(1).show(va); else bA.show(0);
      let pb = approach(lt, tArr, 1); const gk = P(lt, s.tGive + 0.2, s.tGive + 1.2);
      if (pb) { pb.y -= eIn(gk) * 1.6; bB.at(pb.x, pb.y, pb.z).face(Math.PI / 2).tint(gk > 0 ? 0x8a8aa8 : PAL.cyan, 0.3).squash(1).show(1 - gk); } else bB.show(0);
      let pr = null, vr = 0;
      if (lt > s.s2 - 0.4) { pr = workerBack(0); vr = eBack(P(lt, s.s2 - 0.4, s.s2)); if (lt > s.s2) { const r = sendPath(s.w, 0, lt, s.s2, { stopAt3P: true }); pr = r.p; vr = r.vis * (1 - P(lt, s.tKnow + 0.4, s.tKnow + 1.0)); } }
      if (pr) bR.at(pr.x, pr.y, pr.z).face(Math.PI / 2).tint(PAL.cyan, 0.4).squash(1).show(vr); else bR.show(0);
      // 钥匙（幂等键）跟着 A 的消息
      const kf = P(lt, s.tOne + 0.2, s.tOne + 0.9);
      const keyOn = (c, pos, vis) => { c.g.position.set(pos.x, pos.y + 1.7 + Math.sin(lt * 3) * 0.08, pos.z); c.g.rotation.set(Math.PI / 2, 0, lt * 2); c.show(vis); };
      if (pa && kf > 0) { const from = V(-7.6, Y + 3.2, -5.2), to = V(pa.x, pa.y + 1.7, pa.z); const kp = kf < 1 ? from.clone().lerp(to, eIO(kf)).add(V(0, hop(kf) * 1.5, 0)) : V(pa.x, pa.y, pa.z); if (kf < 1) { s.keysC[0].g.position.copy(kp); s.keysC[0].g.rotation.set(Math.PI / 2, 0, lt * 4); s.keysC[0].show(0.9); } else keyOn(s.keysC[0], pa, va * 0.9); } else s.keysC[0].show(0);
      if (pr) keyOn(s.keysC[1], pr, vr * 0.9); else s.keysC[1].show(0);
      const kpos = pr && lt > s.s2 - 0.4 && vr > 0.05 ? pr : pa;
      if (kpos && lt > s.tKey - 0.2) { s.keyL.g.position.set(kpos.x, kpos.y + 2.9, kpos.z); s.keyL.show(eOut(P(lt, s.tKey - 0.2, s.tKey + 0.3)) * (kpos === pr ? vr : va)); } else s.keyL.show(0);
      // 第一次：已接受并送到手机，但响应丢了
      const ta = s.s1 + 1.9; const k = P(lt, ta - 0.8, ta);
      s.w.dlv.forEach((x) => x.show(0));
      if (k > 0 && k < 1) { const q = s.w.b3.curve.getPointAt(eIO(k)); s.w.dlv[0].at(q.x, q.y - 0.4, q.z).look(30, 0).tint(PAL.cyan, 0.45).show(0.9); }
      s.w.ph.set(lt >= ta ? 1 : 0, [PAL.cyan]).ring(P(lt, ta, ta + 0.8));
      const rk = P(lt, s.s1 + 1.2, s.s1 + 1.7), cv = s.w.bA.curve; s.pk[2].color(PAL.indigo).at(cv.getPointAt(lerp(1, 0.5, eIO(rk))), rk > 0 && rk < 1 ? 0.7 : 0);
      const pl = cv.getPointAt(0.5); s.lost.at(pl.x, pl.y, pl.z).play(P(lt, s.s1 + 1.7, s.s1 + 2.7));
      // 第三方认出同一把键：护盾
      const sh = pulse(lt, s.tKnow - 0.1, d - 0.3, 0.3); s.shield.visible = sh > 0.02; s.shield.scale.set(Math.max(0.01, sh), Math.max(0.01, sh * 0.9), Math.max(0.01, sh));
      s.okL.show(eOut(P(lt, s.tKnow, s.tKnow + 0.4)));
      s.one.show(eOut(P(lt, s.tNo, s.tNo + 0.4)));
      // worker 头顶
      s.w.wl[0].set('✓ Claimed', '#e6ffd6').show(pulse(lt, s.tOne + 0.3, s.tKey - 0.3, 0.2));
      s.w.wl[1].set('Taken → give up', '#e8e6ff').show(pulse(lt, s.tOne + 0.6, s.tKey + 1.0, 0.2));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tMem - 0.2, s.tMem + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      if (a <= 0) return;
      H.panel(560, 112, 800, 150, { accent: H.COL.lime, a });
      H.txt('✓ At-least-once + dedup', 592, 160, { size: 30, weight: 800, color: H.COL.lime, a });
      H.txt('✕ A casual "exactly once"', 592, 204, { size: 26, weight: 600, color: H.COL.red, a: a * eOut(P(lt, s.tMem + 1.4, s.tMem + 1.9)) });
      H.txt('External SMS/email needs provider support', 592, 244, { size: 20, weight: 600, color: H.COL.mute, a: a * eOut(P(lt, s.tMem + 2.2, s.tMem + 2.7)) });
    },
  },

  // ───────── 发送前的三道关 ─────────
  gates: {
    mood: 'calm', stage: 'Before Sending · Three Gates',
    build(K) {
      const R = K.root;
      place(R, island({ r: 14, seed: 31, tiles: true }), 0, 0, 0);
      const road = mesh(new RoundedBoxGeometry(28, 0.24, 4.2, 3, 0.1), mat(0x24264d, { rough: 0.5, clearcoat: 0.5 })); road.position.set(-0.5, Y + 0.12, 0); R.add(road);
      for (const sz of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(28, 0.06, 0.06), glowMat(PAL.indigo, 1.4)); e.position.set(-0.5, Y + 0.26, sz * 2.1); R.add(e); }
      const GX = [-6, 0, 6], GC = [PAL.indigo, PAL.amber, PAL.cyan];
      const gates = GX.map((x, i) => { const g = place(R, gate({ w: 4.6, h: 3.6, color: GC[i], bars: 3 }), x, Y, 0); g.g.rotation.y = Math.PI / 2; return g; });
      const gl = ['① Settings', '② Rate limit', '③ Template'].map((t, i) => place(R, label(t, { size: 0.72, color: '#ffffff', border: GC[i] }), GX[i], Y + 5.6, 0));
      const info = [
        place(R, label('Promo ✕ opted out · Shipping ✓', { size: 0.56, color: '#e0e1ff', bg: 'rgba(14,16,44,0.85)' }), -6, Y + 0.2, 3.6),
        place(R, label('Per-user cap (illustrative)', { size: 0.56, color: '#ffe7b0', bg: 'rgba(14,16,44,0.85)' }), 0, Y + 0.2, 3.6),
        place(R, label('One format, faster render', { size: 0.56, color: '#cff6ff', bg: 'rgba(14,16,44,0.85)' }), 6, Y + 0.2, 3.6),
      ];
      const portal = place(R, ring(1.5, { color: PAL.lime, w: 0.14 }), 12.4, Y + 0.3, 0);
      const pl = place(R, label('→ Message queue', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 12.4, Y + 2.6, 0);
      const g1 = K.say('Gate one, user settings'), g1b = K.say("don't send"), g2 = K.say('Gate two'), g2b = K.say("so you don't annoy them"), g3 = K.say('Gate three, templates');
      const v = 4.2, X0 = -15, INF = Infinity;
      const spec = [
        { s: g1 - 1.7, stops: [[-7.6, INF]], lane: 0, tag: 'Promo', rej: g1b - 0.4 },
        { s: g1b - 1.3, stops: [[-7.6, g1b + 0.5], [-1.6, g2 + 0.3], [4.4, g3 + 0.3]], lane: 0, tag: 'Shipping' },
        ...[0, 1, 2, 3].map((k) => ({ s: g2 - 2.6 + k * 0.32, stops: [[-7.6, 0], k < 2 ? [-1.6, g2b - 0.9 + k * 0.35] : [-2.9, INF], [4.4, g3 + 0.6 + k * 0.35]], lane: k % 2 ? 0.95 : -0.95, burst: true, wait: k >= 2 })),
      ].map((b) => ({ ...b, ...sched(b.s, X0, b.stops, v) }));
      const bits = spec.map(() => place(R, bit({ color: C.req, scale: 1.05 })));
      const env = spec.map(() => place(R, envelope()));
      const tags = spec.slice(0, 2).map((b) => place(R, label(b.tag, { size: 0.56, color: '#ffffff', bg: 'rgba(14,16,44,0.85)' })));
      const rejL = place(R, label('Opted out → not sent', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), -8.4, Y + 3.2, 0);
      const same = place(R, label('Same user × 4', { size: 0.6, color: '#cff6ff', bg: 'rgba(14,16,44,0.85)', border: PAL.cyan }));
      const waitL = place(R, label('Over cap → later (illustrative)', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), -3.2, Y + 2.8, 0);
      return { gates, gl, info, portal, pl, spec, bits, env, tags, rejL, same, waitL, g1, g1b, g2, g2b, g3, GX, GC };
    },
    update(s, lt, d, K) {
      const fx = keys(lt, [[0, -3], [s.g1, -4.5], [s.g2, -1], [s.g3, 2.5], [d, 3.5]]);
      K.cam.set([fx - 1, 10, 21], [fx, 1.8, 0], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      const open = [0, 0, 0]; let rejK = 0;
      s.spec.forEach((b, i) => {
        const bt = s.bits[i], ev = s.env[i];
        if (lt < b.s) { bt.show(0); ev.show(0); if (s.tags[i]) s.tags[i].show(0); return; }
        let x = b.xAt(lt), y = Y + 0.24, z = b.lane, col = C.req, vis = eBack(P(lt, b.s, b.s + 0.4));
        const moving = b.dep.every(([ar, de]) => lt < ar || lt > de);
        b.dep.forEach(([ar, de], g) => { if (isFinite(de)) open[g] = Math.max(open[g], pulse(lt, de - 0.25, de + 0.9, 0.2)); });
        if (b.rej != null && lt > b.rej) { const k = lt - b.rej; rejK = Math.max(rejK, pulse(k, 0, 1.6, 0.2)); x = -7.6 - eOut(P(k, 0, 0.8)) * 3; y += hop(P(k, 0, 0.6)) * 1.1; col = C.bad; vis *= 1 - P(k, 1.2, 1.7); }
        if (b.wait && lt > b.dep[1][0]) col = PAL.amber;
        if (x > 11.6) vis *= 1 - P(x, 11.6, 12.6);
        bt.at(x, y + (moving ? hop((lt * 2.6 + i * 0.3) % 1) * 0.22 : 0), z).face(b.rej != null && lt > b.rej + 0.4 ? -Math.PI / 2 : Math.PI / 2).tint(col, 0.4).squash(1).show(vis);
        const ek = eBack(P(x, 6.0, 7.0)); ev.g.position.set(x, y + 1.55, z); ev.g.rotation.set(0, 0, Math.sin(lt * 3 + i) * 0.1); ev.show(ek * vis);
        if (s.tags[i]) { s.tags[i].g.position.set(x, y + 2.3 + (ek > 0.1 ? 0.7 : 0), z); s.tags[i].show(vis * (b.rej != null ? 1 - P(lt, b.rej, b.rej + 0.3) : 1)); }
      });
      s.gates.forEach((g, i) => { const rj = i === 0 ? rejK : 0; g.open(open[i] * 0.9).lamp(rj > 0.1 ? PAL.red : open[i] > 0.3 ? PAL.lime : s.GC[i]).color(rj > 0.1 ? PAL.red : s.GC[i]); });
      s.gl.forEach((l, i) => l.show(eOut(P(lt, [s.g1, s.g2, s.g3][i] - 0.6, [s.g1, s.g2, s.g3][i]))));
      s.info.forEach((l, i) => l.show(eOut(P(lt, [s.g1, s.g2, s.g3][i] + 0.2, [s.g1, s.g2, s.g3][i] + 0.7))));
      s.rejL.show(pulse(lt, s.spec[0].rej, s.spec[0].rej + 2.4, 0.25));
      const b0 = s.spec[2]; const sx = b0.xAt(lt) - 0.5; s.same.g.position.set(sx, Y + 2.9, 0); s.same.show(pulse(lt, b0.dep[0][1] + 0.6, b0.dep[1][1] - 0.2, 0.25));
      s.waitL.show(eOut(P(lt, s.g2b - 0.6, s.g2b - 0.1)) * (1 - P(lt, d - 0.8, d - 0.4)));
      s.portal.color(PAL.lime, 1.6 + Math.sin(lt * 4) * 0.6); s.pl.show(1);
    },
  },

  // ───────── 状态：接受 ≠ 已读 ─────────
  track: {
    mood: 'calm', stage: 'Status · Accepted Is Not Read',
    build(K) {
      const R = K.root;
      place(R, island({ r: 14, seed: 35, tiles: true }), 0, 0, 0);
      const SC = [PAL.cyan, PAL.indigo, PAL.amber, PAL.lime], NAME = ['Accepted', 'Delivered', 'Displayed', 'Opened'], N = [12, 10, 7, 3];
      const steps = SC.map((c, k) => {
        const h = 0.6 + k * 1.3, x = -7.5 + k * 5, g = new THREE.Group(); place(R, g, x, Y, 0);
        const m = mesh(new RoundedBoxGeometry(4.4, h, 4.0, 3, 0.15), mat(0x2a2b58, { rough: 0.45, clearcoat: 0.6 })); m.position.y = h / 2; g.add(m);
        const em = glowMat(c, 1.6);
        for (const [sx, sz, lw, ld] of [[0, 2, 4.4, 0.08], [0, -2, 4.4, 0.08], [2.2, 0, 0.08, 4], [-2.2, 0, 0.08, 4]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, h + 0.02, sz); g.add(e); }
        const nl = place(R, label(NAME[k], { size: 0.72, color: '#ffffff', border: c }), x, Y + h * 0.45, 2.6);
        const cl = place(R, label(`${N[k]} msgs`, { size: 0.66, color: '#ffffff', bg: 'rgba(14,16,44,0.85)', font: SANS }), x, Y + h + 2.6, -0.4);
        return { g, h, x, em, c, nl, cl };
      });
      const T = [K.say('Accepted,', -0.1), K.say('delivered,', -0.1), K.say('displayed,', -0.1), K.say('opened:', -0.1)];
      const tIn = K.say('The third party accepting', -0.2);
      const bits = Array.from({ length: 12 }, () => place(R, bit({ color: C.req, scale: 0.72 })));
      const eye = place(R, label('Did the user see it?', { size: 0.7, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), 7.5, Y + 8.4, 0);
      return { steps, T, N, tIn, bits, eye, tSee: K.say("doesn't mean the user has seen it"), tTr: K.say('Use event tracking'), tMon: K.say('And watch queue backlog'), tAdj: K.say('adding or removing workers') };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(1, 6, p), lerp(12, 11, p), lerp(26, 24, p)], [lerp(3.5, 4.5, p), 3.2, 0], 40);
      K.fx.dof(0.5, 0.26, 2.0);
      const top = (k) => Y + s.steps[k].h;
      const gp = (k, j) => V(s.steps[k].x + ((j % 4) - 1.5) * 0.95, top(k), (Math.floor(j / 4) - 1) * 1.15);
      s.bits.forEach((b, j) => {
        const t0 = s.tIn + j * 0.07, kd = P(lt, t0, t0 + 0.7);
        if (lt < t0) { b.show(0); return; }
        let pos = gp(0, j).add(V(0, (1 - eIn(kd)) * 8, 0)), lvl = 0;
        for (let k = 1; k < 4; k++) {
          if (j >= s.N[k]) break;
          const tk = s.T[k] + j * 0.05, hk = P(lt, tk, tk + 0.55);
          if (hk <= 0) break;
          const a = gp(k - 1, j), bb = gp(k, j); pos = a.clone().lerp(bb, eIO(hk)).add(V(0, hop(hk) * 2.0, 0)); lvl = hk >= 1 ? k : k - 1;
        }
        const max = s.N.filter((n) => j < n).length - 1, stuck = lvl === max && max < 3 && lt > s.T[Math.min(3, max + 1)] + 0.4;
        b.at(pos.x, pos.y, pos.z).face(0.25).tint(lvl === 3 ? C.ok : stuck ? 0x7a7a9c : C.req, stuck ? 0.12 : 0.4).squash(1).show(1);
      });
      s.steps.forEach((st, k) => { const on = lt > s.T[k]; setGlow(st.em, st.c, on ? 1.8 + 0.8 * pulse(lt, s.T[k], s.T[k] + 0.9, 0.2) : 0.5); st.nl.show(eOut(P(lt, s.T[k] - 0.3, s.T[k] + 0.2))); st.cl.show(eOut(P(lt, s.T[k] + 0.4, s.T[k] + 0.9))); });
      s.eye.show(pulse(lt, s.tSee - 0.2, s.T[3] + 0.6, 0.3));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a0 = eOut(P(lt, s.T[1], s.T[1] + 0.5)) * out;
      H.txt('Counts are illustrative', 1840, 318, { size: 20, weight: 600, align: 'right', color: H.COL.dim, a: a0 });
      H.card(1380, 340, 480, { tag: 'EVENT TRACKING', title: 'Open & click rates', lines: [['Measures engagement', H.COL.mute]], color: H.COL.lime, a: eOut(P(lt, s.tTr - 0.2, s.tTr + 0.4)) * out, size: 23 });
      const a = eOut(P(lt, s.tMon - 0.2, s.tMon + 0.4)) * out;
      if (a > 0) {
        H.panel(1380, 520, 480, 150, { accent: H.COL.amber, a });
        H.txt('MONITOR QUEUES', 1404, 560, { size: 19, weight: 800, color: H.COL.amber, ls: 3, a });
        const bk = Math.max(0.15, 0.85 * eOut(P(lt, s.tMon, s.tMon + 1)) - 0.6 * eIO(P(lt, s.tAdj + 0.4, s.tAdj + 1.8)));
        H.statBar(1404, 612, 432, 'Backlog', bk, { color: bk > 0.6 ? H.COL.red : H.COL.amber, a });
        H.txt(lt > s.tAdj + 0.3 ? 'Workers  2 → 4 (illustrative)' : 'Workers  2', 1404, 650, { size: 22, weight: 600, color: lt > s.tAdj + 0.3 ? H.COL.lime : H.COL.mute, a });
      }
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const m = mapWorld(K, { seed: 10 });
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.24, spread: 7, up: 6, seed: 40 + i })));
      K.meta.stars[0].at = K.say('Queues:', -0.3); K.meta.stars[1].at = K.say('Idempotency:', -0.3); K.meta.stars[2].at = K.say('States:', -0.3);
      return { m, fw, pools: [0, 1, 2, 3].map(() => pool(K, 14)) };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(30, 44, p), lerp(40, 50, p), lerp(54, 60, p)], [0, lerp(2, 5, p), 0], 32);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      setMap(s.m, lt, { chl: 0, tl: 0 });
      s.pools.forEach((pl, i) => stream(pl, s.m.cv[i], lt, { rate: 0.7, phase: i * 0.27, color: (u) => (u > 0.86 ? C.ok : C.req) }));
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15, a = rnd(i * 3) * 6.28, r = 8 + rnd(i) * 12; f.at(Math.cos(a) * r, 20 + rnd(i + 2) * 10, Math.sin(a) * r - 4).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },

};

/** flow 场景：worker → 渠道岛的光路曲线，末端压低到岛面 */
function s3c(cv) { const pts = cv.points.map((p) => p.clone()); pts[0].y -= 0.6; pts[pts.length - 1].y -= 0.4; return new THREE.CatmullRomCurve3(pts, false, 'centripetal'); }

// ───────── 重复通知关卡的布景（dup / idem 共用） ─────────
function dupWorld(K, seed) {
  const R = K.root;
  place(R, island({ r: 13, seed, tiles: true }), 0, 0, 0);
  const bl = place(R, belt(5, PAL.cyan), -13, Y, 0);
  const qlb = place(R, label('Queue (may redeliver)', { size: 0.56, color: '#cff6ff', bg: 'rgba(14,16,44,0.8)' }), -10.5, Y + 0.3, 2.4);
  const wk = [-4.4, 4.4].map((z) => { const w = place(R, worker(PAL.cyan), -3, Y, z); w.g.rotation.y = Math.PI / 2; w.g.scale.setScalar(1.35); return w; });
  const wl = [-4.4, 4.4].map((z) => place(R, label('', { size: 0.62, color: '#ffffff', bg: 'rgba(14,16,44,0.88)', border: PAL.cyan }), -3, z > 0 ? Y + 3.0 : Y + 4.4, z));
  const wn = ['worker A', 'worker B'].map((t, i) => place(R, label(t, { size: 0.56, color: '#cff6ff', bg: null }), -3, Y + 0.1, (i ? 4.4 : -4.4) + 1.6));
  const db = place(R, silo({ r: 1.2, h: 2.6, color: PAL.indigo }), -7.6, Y, -5.2);
  const dl = place(R, label('Processed event IDs', { size: 0.58, color: '#e0e1ff', border: PAL.indigo }), -7.6, Y + 4.4, -5.2);
  const tp = new THREE.Group(); place(R, tp, 11, -0.6, 0);
  tp.add(island({ r: 4.4, seed: seed + 1, top: 0x4a4060, deco: false }).g);
  const tw = tower({ w: 2.8, d: 2.8, h: 4.8, color: 0x2f3368, light: PAL.amber, seed: seed + 2 }); tw.g.position.set(0, 1.2, 0); tp.add(tw.g);
  const tl = place(R, label('Third-party service', { size: 0.62, color: '#ffffff', border: PAL.amber }), 11, CY + 9.0, 0);
  const pi = new THREE.Group(); place(R, pi, 20.5, -0.6, 0.5); pi.add(island({ r: 3.2, seed: seed + 3, top: 0x3b4f72, deco: false }).g);
  const ph = place(R, phone(), 20.5, CY, 0.5); ph.g.rotation.y = -0.08;
  const phl = place(R, label("User's phone", { size: 0.56, color: '#ffffff', bg: 'rgba(14,16,44,0.8)' }), 20.5, CY + 0.1, 3.4);
  const bA = place(R, beam([[-2.1, Y + 1.4, -4.4], [3.8, Y + 5.5, -2.6], [9.2, CY + 2, -0.8]], { color: PAL.cyan, r: 0.07, k: 1.3 }));
  const bB = place(R, beam([[-2.1, Y + 1.4, 4.4], [3.8, Y + 5.5, 2.6], [9.2, CY + 2, 0.8]], { color: PAL.cyan, r: 0.07, k: 1.3 }));
  const b3 = place(R, beam([[12.8, CY + 2.4, 0], [16.2, CY + 5, 0.2], [19.4, CY + 2.8, 0.5]], { color: PAL.amber, r: 0.07, k: 1.3 }));
  const dlv = pool(K, 4, 0.9);
  return { bl, qlb, wk, wl, wn, db, dl, tp, tw, tl, ph, phl, bA, bB, b3, dlv };
}
function dupBase(w, lt) {
  w.bl.flow(lt); w.wk.forEach((x, i) => x.visor(PAL.cyan).work(lt + i * 0.4, 0.5)); w.tw.blink(lt);
  w.bA.flow(lt * 0.8).draw(1); w.bB.flow(lt * 0.8).draw(1); w.b3.flow(lt * 0.8).draw(1);
  w.db.fill(0.45); w.qlb.show(1); w.wn.forEach((l) => l.show(1)); w.dl.show(1); w.tl.show(1); w.phl.show(1);
}
const workerBack = (side) => V(-5.4, Y, side ? 4.4 : -4.4);
/** 从队列开到 worker 身后：tArr 时刻到达；还没出发返回 null */
function approach(lt, tArr, side) {
  if (lt < tArr - 2.0) return null;
  const k1 = P(lt, tArr - 2.0, tArr - 0.8), k2 = P(lt, tArr - 0.8, tArr), zb = side ? 0.45 : -0.45;
  if (k2 <= 0) return V(lerp(-12.6, -8.4, k1), Y + 0.42, zb);
  const b = workerBack(side); return V(lerp(-8.4, b.x, eIO(k2)), lerp(Y + 0.42, Y, k2) + hop(k2) * 1.2, lerp(zb, b.z, eIO(k2)));
}
/** worker 把消息发往第三方：越过 worker → 沿光路飞到第三方门口 */
function sendPath(w, side, lt, t0) {
  const cv = (side ? w.bB : w.bA).curve, b = workerBack(side), st = cv.getPointAt(0);
  const k1 = P(lt, t0, t0 + 0.3), k2 = P(lt, t0 + 0.3, t0 + 1.2);
  let p;
  if (k2 <= 0) p = V(lerp(b.x, st.x, k1), lerp(Y, st.y - 0.5, k1) + hop(k1) * 1.8, b.z);
  else { const q = cv.getPointAt(eIO(k2)); p = V(q.x, q.y - 0.5, q.z); }
  return { p, vis: 1 - P(lt, t0 + 1.1, t0 + 1.25), at3P: lt > t0 + 1.25 };
}
/** 按「站点」行进：遇到站点停下，到 release 时刻再走（纯函数） */
function sched(s, x0, stops, v) {
  const seg = [], dep = []; let x = x0, t = s;
  for (const [xs, rel] of stops) {
    const ar = t + (xs - x) / v; seg.push([t, x, ar, xs]);
    const de = Math.max(ar, rel); seg.push([ar, xs, de, xs]); dep.push([ar, de]); x = xs; t = de; if (!isFinite(de)) break;
  }
  if (isFinite(t)) seg.push([t, x, t + 100, x + 100 * v]);
  return { dep, xAt(tt) { if (tt <= s) return x0; for (const [a, xa, b, xb] of seg) if (tt <= b) return isFinite(b) && b > a ? lerp(xa, xb, (tt - a) / (b - a)) : xa; return x; } };
}

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.map.cues = (K, s) => s.tc.map((t) => [t + 0.1, 'pop', 0.6]).concat(s.tv.map((t) => [t, 'tick', 0.6]));
scenes.naive.cues = (K, s) => [[s.tD, 'whoosh', 0.5], [s.tX, 'impact', 1], [s.tX + 0.2, 'deny', 0.6], [s.tCap, 'clink', 0.5]];
scenes.split.cues = (K, s) => [[s.t1, 'whoosh', 0.6], [s.t2, 'rise', 0.8], [s.t3, 'pop', 0.5], [s.t3 + 0.25, 'pop', 0.5], [s.t3 + 0.5, 'pop', 0.5], [s.t3 + 0.75, 'pop', 0.5], [s.t5, 'chime', 0.6]];
scenes.flow.cues = (K, s) => [[s.W[0], 'packet', 0.5], [s.tMeta, 'packet', 0.5], [s.W[2], 'jump', 0.5], [s.W[5], 'whoosh', 0.5], [s.W[7] - 0.2, 'chime', 0.7], [s.a[5] + 0.2, 'pass', 0.5]];
scenes.isolate.cues = (K, s) => [[s.tB, 'rain', 0.6], [s.tF, 'impact', 0.8], [s.tExp, 'drop', 0.6], [s.tExp + 0.35, 'drop', 0.6]];
scenes.retry.cues = (K, s) => [[s.tSt - 0.6, 'packet', 0.5], [s.tC + 0.2, 'impact', 0.7], [s.tRe, 'rise', 0.6], [s.S[0] + 0.9, 'deny', 0.7], [s.S[1] + 0.9, 'deny', 0.7], [s.S[2] + 0.9, 'pass', 0.7], [s.tExp + 0.4, 'drop', 0.6]];
scenes.dup.cues = (K, s) => [[s.tRule, 'deny', 0.5], [s.tRace + 0.1, 'packet', 0.5], [s.tBoth, 'whoosh', 0.5], [s.tBoth + 1.9, 'pop', 0.7], [s.tBoth + 2.02, 'pop', 0.7], [s.tLost + 0.1, 'impact', 0.7], [s.tAgain + 1.9, 'pop', 0.7], [s.tTwo, 'deny', 0.7]];
scenes.idem.cues = (K, s) => [[s.tClaim, 'lock', 0.8], [s.tOne + 0.3, 'coin', 0.7], [s.tGive + 0.2, 'deny', 0.5], [s.s1 + 1.9, 'pop', 0.7], [s.s1 + 1.7, 'impact', 0.5], [s.tKnow, 'shield', 0.8]];
scenes.gates.cues = (K, s) => [[s.spec[0].rej, 'deny', 0.7], [s.spec[1].dep[0][1], 'pass', 0.5], [s.spec[2].dep[1][1], 'pass', 0.5], [s.spec[3].dep[1][1], 'pass', 0.5], [s.g2b - 0.6, 'tick', 0.5], [s.spec[1].dep[2][1] + 0.3, 'select', 0.6]];
scenes.track.cues = (K, s) => s.T.map((t) => [t, 'pop', 0.6]);
