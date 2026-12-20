// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 4 课 · 异步与消息队列「慢的下游，拖不住主流程」
// 复用：闯关动画 ch19 why（decouple）、ch01 queue（peak / dup）、ch10 isolate / naive（isolate / chain）、ch23 backlog（backlog）；
// 共用世界 asyncWorld 由 ch10 mapWorld 改写；sync / shared / cost / title / end 为新做。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, mesh, mat, glowMat, setGlow, place, canvasTex, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, tag, restyle, arc, mix, camK, belt, phone, packet } from '../lib/props.js';

export const meta = {
  no: 4, title: 'Async & Message Queues', en: 'Async & Message Queues', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Slow downstreams can\'t hold up the main flow',
  objectives: ['Move slow work off the main flow', 'Absorb peaks, isolate failures', 'Understand backlogs and costs'],
  stars: [{ word: 'If it can wait, queue', sub: 'Absorb peaks, scale separately' }, { word: 'Queue per downstream', sub: 'One failure won\'t hurt the rest' }, { word: 'Find the cause first', sub: 'Back off; consume idempotently' }],
  events: [
    { type: 'problem', text: 'One downstream takes all down', at: ['chain', 'Here comes the trouble', -0.1] },
    { type: 'point', text: 'Message queue', at: ['decouple', 'walks away', 0.2] },
    { type: 'solved', text: 'Put a message queue in between', at: ['decouple', 'the queue keeps accepting', 0.3] },
    { type: 'objective', idx: 0, at: ['decouple', 'vEnd', 0.2] },
    { type: 'point', text: 'Absorbing peaks', at: ['peak', 'they wait in line', 0.2] },
    { type: 'problem', text: 'Everyone shares one queue', at: ['shared', 'But we\'re not done yet', -0.1] },
    { type: 'point', text: 'Queue per downstream', at: ['isolate', 'each gets a separate queue', 0.2] },
    { type: 'solved', text: 'A queue for each downstream', at: ['isolate', 'email and indexing carry on as usual', 0.3] },
    { type: 'objective', idx: 1, at: ['isolate', 'vEnd', 0.2] },
    { type: 'warn', text: 'Rate limited? More workers make it worse', at: ['backlog', 'it only gets worse', 0] },
    { type: 'point', text: 'Exponential backoff', at: ['backlog', 'use exponential backoff', 0.3] },
    { type: 'point', text: 'Idempotent consumption', at: ['dup', 'if it\'s been processed, skip it', 0.2] },
    { type: 'objective', idx: 2, at: ['cost', 'vEnd', 0.2] },
  ],
};

const Y = 1.2, CY = 0.6;                       // 主岛面、下游岛面
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red };
const USR = 0x3b4f72;                          // 用户岛顶面
// ───────── 共用世界的布局（流向沿 +x：用户 → 订单服务 → 队列 → worker → 下游） ─────────
const UX = -24, OX = -9;                     // 用户岛、订单服务
const QZ = [-5, 0, 5], QX0 = -3.5, QLEN = 10.5, WX = 9.2; // 三条队列、worker
const CX = 22, CZ = [-9, 0, 9];              // 三座下游岛
const WHT = 0xc2c5dd;                           // 邮件用的白色（压暗一点，避免泛光糊成一团）
const CC = [PAL.amber, WHT, PAL.indigo];  // 短信、邮件、索引的颜色（全课统一）
const CN = ['SMS provider', 'Email service', 'Search index'];
const QN = ['SMS queue', 'Email queue', 'Index queue'];
const curve = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), false, 'centripetal');
const pool = (K, n, scale = 1) => Array.from({ length: n }, () => place(K.root, bit({ color: C.req, scale })));
const pick = (v, i) => (typeof v === 'number' ? v : v[i]);

// ───────── 本课道具 ─────────
/** worker 机器人（lib/props 的 worker 加上 hot / dead，来自 ch23 / ch10）：visor 朝 +z */
function bot(color = PAL.cyan) {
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
    /** 过载：机身发红、轻微抖动 */
    hot(k) { k = clamp(k); bm.color.set(0x4a4f9a).lerp(new THREE.Color(0x8a2a3a), k); inner.rotation.z = Math.sin(k * 30) * 0.04 * k; inner.position.y = 0; return o; },
    /** 停摆：歪倒、变暗 */
    dead(k) { k = clamp(k); inner.rotation.z = k * 0.55; inner.position.y = -k * 0.25; bm.color.set(0x4a4f9a).lerp(new THREE.Color(0x1a1a30), k); return o; },
  };
  return o;
}
/** 分区日志轨道（ch19 rail）：n 个格子沿 +x；pad(i,color,k) 点亮格子 */
function rail(n, { cell = 1.5, w = 1.9, color = PAL.cyan } = {}) {
  const g = new THREE.Group(), L = (n - 1) * cell;
  const base = mesh(new RoundedBoxGeometry(L + cell + 0.3, 0.36, w, 3, 0.12), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 }));
  base.position.set(L / 2, 0.18, 0); g.add(base);
  const em = glowMat(color, 1.5);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(L + cell + 0.3, 0.06, 0.06), em); edge.position.set(L / 2, 0.37, w / 2); g.add(edge);
  const edge2 = edge.clone(); edge2.position.z = -w / 2; g.add(edge2);
  const pads = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.MeshPhysicalMaterial({ color: 0x2f3270, roughness: 0.4, clearcoat: 0.8, emissive: color, emissiveIntensity: 0.12 });
    const p = mesh(new RoundedBoxGeometry(cell - 0.18, 0.14, w - 0.9, 2, 0.05), m); p.position.set(i * cell, 0.42, -0.3); g.add(p); pads.push(m);
  }
  const o = { g, pad(i, c = color, k = 0.12) { pads[i].emissive.set(c); pads[i].emissiveIntensity = k; return o; } };
  return o;
}
/** 沿曲线匀速发送的一串消息（ch10 stream，纯函数）：发送间隔 1/rate */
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

// ───────── 共用世界：订单服务和它的三个下游（由 ch10 mapWorld 改写） ─────────
function asyncWorld(K, { seed = 40 } = {}) {
  const R = K.root, UY = -0.4 + Y;
  place(R, island({ r: 15, seed, tiles: true }), 0, 0, 0);
  const ui = new THREE.Group(); place(R, ui, UX, -0.4, 0); ui.add(island({ r: 5, seed: seed + 1, top: USR, deco: false }).g);
  const UP = [[-1.6, -1.2], [0.4, 1.9], [-2.4, 1.6]];
  const users = UP.map(([x, z]) => place(R, bit({ color: C.req, scale: 1.1 }), UX + x, UY, z));
  const ph = place(R, phone(), UX + 1.0, UY, -2.6); ph.g.rotation.y = 0.5;
  const ord = place(R, tower({ w: 3.4, d: 3.4, h: 6.6, color: 0x3b3f82, seed: seed * 3 + 1 }), OX, Y, 0);
  const db = place(R, silo({ r: 1.15, h: 2.6, color: PAL.indigo, layers: 2 }), OX - 3.4, Y, -4.6);
  const belts = QZ.map((z, i) => place(R, belt(QLEN, CC[i]), QX0, Y, z));
  const sbelt = place(R, belt(QLEN, PAL.cyan), QX0, Y, 0);
  const wk = QZ.map((z, i) => { const w = place(R, bot(CC[i]), WX, Y, z); w.g.rotation.y = Math.PI / 2; w.g.scale.setScalar(1.15); return w; });
  const sw = place(R, bot(PAL.cyan), WX, Y, 0); sw.g.rotation.y = Math.PI / 2;
  const chans = CZ.map((z, i) => {
    const g = new THREE.Group(); place(R, g, CX, -0.6, z);
    g.add(island({ r: 3.8, seed: seed + 10 + i, top: [0x4a4060, 0x3b4a72, 0x2f5a5e][i], deco: false }).g);
    const tw = tower({ w: 2.4, d: 2.4, h: 4.2, color: 0x2f3368, light: CC[i], seed: seed + 20 + i }); tw.g.position.set(-0.3, 1.2, 0); g.add(tw.g);
    return { g, tw };
  });
  const uB = place(R, beam([[UX + 3.4, UY + 0.9, 0], [-16, 4.6, 0], [OX - 2.0, Y + 1.2, 0]], { color: PAL.cyan, r: 0.07, k: 1.3 }));
  const dB = CZ.map((z) => place(R, beam([[OX + 1.4, Y + 5.8, 0], [6, Y + 11, z * 0.5], [CX - 2.2, CY + 2.4, z]], { color: PAL.cyan, r: 0.07, k: 1.3 })));
  const wB = QZ.map((z, i) => place(R, beam([[WX + 0.9, Y + 1.3, z], [15, Y + 5.2, (z + CZ[i]) / 2], [CX - 2.2, CY + 1.4, CZ[i]]], { color: CC[i], r: 0.07, k: 1.4 })));
  const sB = CZ.map((z, i) => place(R, beam([[WX + 0.9, Y + 1.3, 0], [15, Y + 5.2, z / 2], [CX - 2.2, CY + 1.4, z]], { color: CC[i], r: 0.07, k: 1.4 })));
  // 主路径：用户 → 订单服务 → 第 i 条队列 → worker → 下游；cvO 从订单服务出发
  const tail = (z, i) => [[OX + 2.4, Y + 0.2, z * 0.5], [QX0, Y + 0.42, z], [QX0 + QLEN, Y + 0.42, z], [WX, Y + 0.6, z], [WX + 1.2, Y + 1.0, z], [15, Y + 4.8, (z + CZ[i]) / 2], [CX - 2.2, CY + 1.0, CZ[i]]];
  const cv = QZ.map((z, i) => curve([[UX + 3.4, UY + 0.2, 0], [-16, 3.6, 0], [OX - 2.2, Y, 0], ...tail(z, i)]));
  const cvO = QZ.map((z, i) => curve([[OX + 1.0, Y, 0], ...tail(z, i)]));
  const L = {
    user: tag(R, 'User', 'name', 0.6, UX - 0.6, UY + 3.2, 0.4),
    ord: tag(R, 'Order service', 'name', 0.64, OX, Y + 9.4, 0),
    db: tag(R, 'Order DB', 'name', 0.54, OX - 3.4, Y + 3.6, -4.6),
    q: QZ.map((z, i) => place(R, label(QN[i], { size: 0.55, color: '#ffffff', bg: 'rgba(14,16,44,0.78)' }), QX0 + 1.8, Y + 0.1, z + 1.9)),
    sq: place(R, label('One shared queue', { size: 0.58, color: '#ffffff', bg: 'rgba(14,16,44,0.78)' }), QX0 + 2.6, Y + 0.1, 2.2),
    ch: CZ.map((z, i) => place(R, label(CN[i], { size: 0.6, color: '#ffffff', border: CC[i] }), CX - 0.3, CY + 7.4, z)),
  };
  return { UY, UP, users, ph, ord, db, belts, sbelt, wk, sw, chans, uB, dB, wB, sB, cv, cvO, L };
}
/** 每帧重设共用世界（纯函数）。q/wk/wb/db 可为数字或按下游的数组 */
function setWorld(w, lt, o = {}) {
  const { q = 1, wk = 1, wb = 1, db = 0, ub = 1, shared = 0, ph = 0, ql = 1, chl = 1, names = 1, dbl = names } = o;
  w.users.forEach((u, i) => { const [x, z] = w.UP[i]; u.at(UX + x, w.UY + hop((lt * 0.9 + i * 0.37) % 1) * 0.12, z).look(OX, 0).tint(C.req).show(1); });
  w.ph.g.visible = ph > 0.01;
  w.ord.blink(lt).load(1).hot(0); w.db.fill(0.55);
  w.belts.forEach((b, i) => { const k = pick(q, i); b.flow(lt); b.g.visible = k > 0.01; b.g.scale.x = Math.max(0.001, k); });
  w.sbelt.flow(lt); w.sbelt.g.visible = shared > 0.01; w.sbelt.g.scale.x = Math.max(0.001, shared);
  w.wk.forEach((x, i) => x.show(pick(wk, i) * 1.15).work(lt + i * 0.3).visor(CC[i]).hot(0).dead(0));
  w.sw.show(shared).work(lt).visor(PAL.cyan).hot(0).dead(0);
  w.wB.forEach((b, i) => b.color(CC[i], 1.4).flow(lt * 0.8).draw(pick(wb, i)));
  w.sB.forEach((b, i) => b.color(CC[i], 1.4).flow(lt * 0.8).draw(shared));
  w.dB.forEach((b, i) => b.color(PAL.cyan, 1.3).alpha(1).flow(lt * 0.8).draw(pick(db, i)));
  w.uB.color(PAL.cyan, 1.3).flow(lt * 0.8).draw(ub);
  w.chans.forEach((c, i) => c.tw.blink(lt + i).load(1).hot(0));
  w.L.user.show(names); w.L.ord.show(names); w.L.db.show(dbl);
  w.L.q.forEach((l, i) => l.show(pick(q, i) > 0.5 ? ql : 0)); w.L.sq.show(shared > 0.5 ? ql : 0);
  w.L.ch.forEach((l, i) => l.show(pick(chl, i)));
}
/** 一条队列的确定性模拟：到达 → 排队 → 取走；down = [停摆开始, 恢复]，恢复后按处理速度把积压发完 */
function simQueue(arr, { svc = 0.6, lead = 0.9, down = null } = {}) {
  let prev = -9;
  return arr.map((a) => { let ex = Math.max(a + lead, prev + svc); if (down && ex > down[0] && ex < down[1]) ex = down[1]; prev = ex; return { a, ex }; });
}
const mixCol = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(k));
/** 队列里第 i 条的连续排位（前面的人离开时平滑前移） */
function qPos(r, i, lt) { let q = 0; for (let j = 0; j < i; j++) { if (r[j].a > r[i].a) continue; q += 1 - eIO(P(lt, r[j].ex, r[j].ex + 0.4)); } return q; }

// ───────── 场景 ─────────
const RC = (H, i) => [H.COL.ink, H.COL.amber, H.COL.ink, H.COL.indigo, H.COL.red][i];
const MS = [30, 200, 150, 120];   // 同步调用各段耗时（示意，毫秒）：写订单、短信、邮件、索引
export const scenes = {
  title: {
    mood: 'title',
    build(K) { const w = asyncWorld(K, { seed: 40 }); return { w, pools: [0, 1, 2].map(() => pool(K, 14)) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(-6, 0, p), 0, 1], lerp(-28, -16, p), lerp(36, 31, p), lerp(82, 74, p), 31);
      K.fx.dof(0.5, 0.24, 2.2);
      setWorld(s.w, lt, { names: 0, ql: 0, chl: 0 });
      s.pools.forEach((pl, i) => stream(pl, s.w.cv[i], lt, { rate: [0.55, 0.7, 0.5][i], phase: i * 0.27, speed: 8, color: (u) => (u > 0.9 ? C.ok : C.req) }));
    },
  },

  // ───────── 问题：同步调用（新做） ─────────
  sync: {
    mood: 'calm', stage: 'Problem · Synchronous calls', portrait: { view: { w: 1080 } },
    build(K) {
      const w = asyncWorld(K, { seed: 42 });
      const T = { ord: K.say('the order service writes it down', -0.3), seq: K.say('then calls SMS', -0.2), reply: K.say('does it reply to the user', -0.2), sum: K.say('the user waits for the total', -0.2), not: K.say('don\'t decide whether the order is valid', -0.8), bind: K.say('upstream and downstream are tied together', -0.5) };
      const req = place(K.root, bit({ color: C.req, scale: 1.1 })), resp = place(K.root, bit({ color: C.ok, scale: 1.1 }));
      const dbp = place(K.root, packet(PAL.indigo, 0.55)), cp = place(K.root, packet(PAL.cyan, 0.6));
      const c0 = Math.max(T.ord + 1.0, T.seq), cd = clamp((T.reply - 0.1 - c0) / 3, 1.1, 1.9), r0 = Math.max(c0 + 3 * cd, T.reply);
      const timer = tag(K.root, '', 'info', 0.66, UX - 0.6, w.UY + 4.8, 0.4, MONO);
      const notL = tag(K.root, 'These three don\'t decide the order', 'warn', 0.62, 8, Y + 14, 0);
      const bindL = tag(K.root, 'Sync: tied together', 'bad', 0.64, OX, Y + 11.4, 0);
      return { w, T, req, resp, dbp, cp, c0, cd, r0, timer, notL, bindL };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [-15, 16, 32], [-13, 3, 0]], [T.ord, [-14, 17, 33], [-12, 3, 0]], [s.c0 + 0.6, [-3, 25, 49], [-1, 3, 0]], [T.not, [-3, 26, 50], [-1, 3, 0]], [d, [0, 26, 48], [1.5, 3, 0]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.fx.dof(0.5, 0.26, 2.0);
      const db = [0, 1, 2].map((i) => eOut(P(lt, s.c0 + i * s.cd, s.c0 + i * s.cd + s.cd * 0.5)));
      setWorld(w, lt, { q: 0, wk: 0, wb: 0, db });
      // 请求：用户 → 订单服务
      const rk = P(lt, T.ord - 1.4, T.ord - 0.2), rp = w.uB.at(eIO(rk));
      s.req.at(rp.x, rp.y - 0.5, rp.z).look(OX, 0).tint(C.req).show(rk > 0 && rk < 1 ? 1 : 0);
      // 写订单库
      const dk = P(lt, T.ord, T.ord + 0.8);
      s.dbp.at(arc([OX - 1.2, Y + 3, -1.4], [OX - 3.4, Y + 3.0, -4.6], eIO(dk), 1.5)).show(dk > 0 && dk < 1 ? 1 : 0);
      // 依次调用三个下游：去程青色，回程青柠
      let cv = 0;
      for (let i = 0; i < 3; i++) {
        const t0 = s.c0 + i * s.cd, k = P(lt, t0, t0 + s.cd);
        w.chans[i].tw.load(0.6 + 0.4 * pulse(lt, t0 + s.cd * 0.45, t0 + s.cd * 0.75, 0.1));
        if (k > 0 && k < 1) { const u = k < 0.55 ? eIO(k / 0.55) : 1 - eIO((k - 0.55) / 0.45), q = w.dB[i].at(u); s.cp.at([q.x, q.y, q.z]).tint(k < 0.55 ? PAL.cyan : PAL.lime); cv = 1; }
      }
      s.cp.show(cv);
      // 订单服务在等：窗户随等待闪烁
      const waiting = lt > T.ord && lt < s.r0;
      w.ord.load(waiting ? 0.7 + 0.3 * Math.sin(lt * 5) : 1);
      // 回复：订单服务 → 用户
      const sk = P(lt, s.r0, s.r0 + 1.2), sp = w.uB.at(1 - eIO(sk));
      s.resp.at(sp.x, sp.y - 0.5, sp.z).look(UX, 0).show(sk > 0 && sk < 1 ? 1 : 0);
      // 用户等待计时（示意）
      let ms = MS[0] * P(lt, T.ord, T.ord + 0.8);
      for (let i = 0; i < 3; i++) ms += MS[i + 1] * P(lt, s.c0 + i * s.cd, s.c0 + (i + 1) * s.cd);
      const done = lt > s.r0 + 1.2;
      s.timer.set(done ? `Total ${Math.round(ms)}ms (e.g.)` : `Waiting ${Math.round(ms)}ms`, done ? '#ffe9c2' : '#e6e4ff').show(inn(lt, T.ord - 1.4) * (1 - P(lt, T.not, T.not + 0.3)));
      s.timer.L.border = done ? '#ffc04d' : null;
      // 不决定订单成立 → 却绑在一起
      s.notL.show(pulse(lt, T.not, d, 0.3));
      if (lt > T.bind) w.dB.forEach((b) => b.color(PAL.amber, 1.3 + 0.7 * (0.5 + 0.5 * Math.sin(lt * 7))));
      s.bindL.show(inn(lt, T.bind));
      w.L.ord.show(1 - inn(lt, T.bind, 0.3));
    },
    hud(s, lt, d, H) {
      const T = s.T, a = pulse(lt, T.sum, T.not + 0.2, 0.3);
      H.card(60, 600, 480, { tag: 'SYNC CALLS (example)', title: 'The user waits for all', lines: ['Write order', '+ SMS', '+ Email', '+ Search index', '= User waits'].map((t, i) => [t, RC(H, i)]), color: H.COL.cyan, a, size: 24 });
      [...MS, 500].forEach((v, i) => H.txt(`${v} ms`, 510, 600 + 62 + 18 + (i + 1) * 38 - 10, { size: 24, weight: 700, f: H.MONO, align: 'right', color: RC(H, i), a }));
      const b = Math.min(inn(lt, T.not + 0.2), fadeOut(lt, d));
      H.card(60, 640, 500, { tag: 'COUPLED', title: 'Not decisive, yet in the way', lines: [['None of them decides the order', H.COL.mute], ['Any slow one makes the user wait', H.COL.amber]], color: H.COL.amber, a: b, size: 24 });
    },
  },

  // ───────── 首领：一个下游拖垮全部（ch10 naive 改写） ─────────
  chain: {
    mood: 'action', stage: 'Problem · One downstream takes all down', portrait: { view: { w: 1120 } },
    build(K) {
      const w = asyncWorld(K, { seed: 44 });
      const T = { boss: K.say('Here comes the trouble'), fail: K.say('The SMS provider has an outage', -0.3), stuck: K.say('Every order request is stuck waiting', -0.4), pile: K.say('They keep piling up', -0.3), down: K.say('the order service is dragged down', -0.1), fail2: K.say('placing an order fails too', -0.3), only: K.say('Only the text messages broke', -0.3) };
      const inc = pool(K, 8, 0.9), pile = pool(K, 16, 0.95);
      const cps = [0, 1, 2].map(() => place(K.root, packet(PAL.cyan, 0.5)));
      const stuck = Array.from({ length: 6 }, () => place(K.root, packet(PAL.amber, 0.5)));
      const boom = place(K.root, burst({ color: PAL.red, n: 34, spread: 4, up: 4 }), OX, Y + 6, 0);
      const L = { fail: tag(K.root, '✕ Down, no reply', 'bad', 0.66, CX - 0.3, CY + 9.4, CZ[0]), wait: tag(K.root, 'All stuck on SMS', 'warn', 0.62, OX - 5.2, Y + 3.6, 3.6), dead: tag(K.root, '✕ Orders fail', 'bad', 0.9, OX, Y + 11.4, 0) };
      const arrive = Array.from({ length: 16 }, (_, j) => T.stuck - 0.4 + j * 0.42);
      return { w, T, inc, pile, cps, stuck, boom, L, arrive };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, failed = lt > T.fail;
      K.fx.mood(0xff2244, 0.15 + 0.45 * P(lt, T.boss - 0.5, T.boss + 1));
      const cam = camK(lt, [[0, [-3, 27, 50], [-1, 2, 0]], [T.fail - 0.2, [8, 20, 34], [12, 3, -2]], [T.stuck - 0.5, [8, 20, 34], [12, 3, -2]], [T.stuck + 0.9, [-14, 18, 30], [-9, 2, 0]], [T.down + 0.4, [-14, 16, 27], [-10, 3, 0]], [T.only, [-6, 26, 46], [0, 1, 0]], [d, [-5, 27, 48], [0, 1, 0]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.fx.dof(0.5, 0.26, 2.0);
      K.cam.shake(0.35 * pulse(lt, T.down, T.down + 1.0, 0.15));
      K.fx.flash(1, 0.15, 0.25, 0.3 * pulse(lt, T.down, T.down + 0.5, 0.1));
      setWorld(w, lt, { q: 0, wk: 0, wb: 0, db: 1 });
      // 故障前：请求正常进来，三个下游各自往返
      stream(s.inc, w.uB.curve, lt, { t1: T.stuck - 1.6, rate: 1.1, speed: 8, scale: 0.9 });
      s.cps.forEach((p, i) => {
        const per = 2.2, ph = (lt + i * 0.7) / per, j = Math.floor(ph), t0 = j * per - i * 0.7, k = ph - j;
        const ok = t0 + per < T.fail + 0.2; const u = k < 0.55 ? eIO(k / 0.55) : 1 - eIO((k - 0.55) / 0.45), q = w.dB[i].at(u);
        p.at([q.x, q.y, q.z]).tint(k < 0.55 ? PAL.cyan : PAL.lime).show(ok ? 1 : 0);
      });
      // 故障后：发往短信的调用卡在对岸；邮件、索引根本轮不到
      w.chans[0].tw.hot(eOut(P(lt, T.fail, T.fail + 0.6))).load(failed ? 0.3 : 1);
      if (failed) { w.dB[0].color(PAL.red, 1.0).flow(0); w.dB.slice(1).forEach((b) => b.alpha(1 - 0.75 * P(lt, T.fail, T.fail + 1))); }
      s.stuck.forEach((p, j) => {
        const t0 = T.fail + 0.2 + j * 0.75, k = P(lt, t0, t0 + 1.0), u = lerp(0, 0.93 - j * 0.012, eOut(k)), q = w.dB[0].at(u);
        p.at([q.x + Math.sin(lt * 5 + j) * 0.15, q.y + j * 0.35 * eOut(k), q.z]).tint(lt > t0 + 2 ? PAL.red : PAL.amber).show(lt > t0 ? 1 : 0);
      });
      const near = pulse(lt, T.stuck - 0.3, T.only + 0.6, 0.3); // 推近订单服务时，画面边缘的下游标签先收起
      s.L.fail.show(eOut(P(lt, T.fail + 0.3, T.fail + 0.7)) * (1 - near)); w.L.ch[1].show(1 - near); w.L.ch[2].show(1 - near);
      w.L.ch[0].show(1 - eOut(P(lt, T.fail + 0.1, T.fail + 0.4)));
      // 下单请求堆在订单服务门口，等得越久颜色越深
      s.pile.forEach((b, j) => {
        const ta = s.arrive[j]; if (lt < ta - 1.2) { b.show(0); return; }
        const col = j % 4, row = Math.floor(j / 4), slot = [OX - 3.0 - row * 1.05, Y, -1.6 + col * 1.05];
        if (lt < ta) { const k = P(lt, ta - 1.2, ta), p = w.uB.at(eIO(k)); b.at(p.x, p.y - 0.5, p.z).look(OX, 0).tint(C.req, 0.45).squash(1).show(1); return; }
        const k = P(lt, ta, ta + 0.4), p = w.uB.at(1), wait = lt - ta;
        const c = lt > T.fail2 ? C.bad : wait > 2.2 ? PAL.amber : C.req;
        b.at(lerp(p.x, slot[0], eIO(k)), lerp(p.y - 0.5, slot[1], k) + hop(k) * 0.6, lerp(p.z, slot[2], eIO(k))).look(OX, 0).tint(c, 0.45).squash(lt > T.fail2 ? 0.85 + 0.15 * Math.abs(Math.sin(lt * 6 + j)) : 1).show(1);
      });
      s.L.wait.show(pulse(lt, T.pile, T.fail2 + 0.2, 0.3));
      // 订单服务被拖垮
      w.ord.hot(lt > T.down ? 1 : 0.85 * P(lt, T.stuck, T.down)).load(1 - 0.85 * eOut(P(lt, T.down, T.down + 0.8)));
      s.boom.play(P(lt, T.down, T.down + 1.4));
      s.L.dead.show(eOut(P(lt, T.fail2, T.fail2 + 0.4)));
      w.L.ord.show(1 - eOut(P(lt, T.fail2 - 0.3, T.fail2)));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.only), fadeOut(lt, d));
      H.card(60, 640, 480, { tag: 'PROBLEM', title: 'SMS down, orders down', lines: [['SMS doesn\'t decide the order', H.COL.mute], ['Yet it stopped all ordering', H.COL.red]], color: H.COL.red, a, size: 24 });
    },
  },

  // ───────── 反击：消息队列解耦（ch19 why） ─────────
  decouple: {
    mood: 'action', stage: 'Solution · Message queue',
    build(K) {
      const R = K.root;
      place(R, island({ r: 15, seed: 21, tiles: true }), 0, 0, 0);
      const P1 = place(R, tower({ h: 6, w: 3, d: 3, color: 0x3b3f82, seed: 41 }), -9.5, Y, 0);
      const P2 = place(R, tower({ h: 5, w: 3, d: 3, color: 0x3b3f82, seed: 42 }), -9.5, Y, -5.5);
      const CW = [[8.8, 0], [8.8, -5.5]];
      const cons = CW.map(([x, z]) => { const b = place(R, bot(PAL.cyan), x, Y, z); b.g.rotation.y = -Math.PI / 2; return b; });
      const user = place(R, bit({ color: C.req, scale: 1.2 }), -13.4, Y, 5.2);
      const reply = place(R, bit({ color: C.ok, scale: 0.8 }));
      const QX0 = -5.4, QC = 1.35, QZ = 1.5;
      const q = place(R, rail(9, { cell: QC }), QX0, Y, QZ);
      const L = {
        P: tag(R, 'Order service', 'name', 0.7, -9.5, Y - 0.2, 3.4), Q: place(R, label('Message queue', { size: 0.75, color: '#cfefff', border: PAL.cyan }), 0, Y - 0.2, 4.0),
        C: tag(R, 'Downstream workers', 'name', 0.7, 8.8, Y - 0.2, 2.6), U: tag(R, 'User', 'name', 0.56, -13.4, Y + 2.0, 5.2),
        sent: tag(R, '✓ Drop and go', 'ok', 0.66, -9.5, Y + 8.4, 0), rep: tag(R, '✓ Instant reply', 'ok', 0.6, -13.4, Y + 3.4, 5.2),
        down: tag(R, '✕ Workers down', 'bad', 0.7, 8.8, Y + 4.6, -2.8), still: tag(R, 'Still accepting', 'warn', 0.66, 0, Y + 3.6, QZ),
      };
      const t1 = K.say('puts a message in the queue'), tGo = K.say('walks away'), tRep = K.say('replies to the user right away', -0.3), tWk = K.say('Downstream workers'), tScale = K.say('Each side scales on its own'), tFail = K.say('If the consumers stop'), tRec = K.say('Once they recover');
      const downA = tFail + 0.1, downB = tRec + 0.3;
      const arr = [];
      for (let k = 0; k < 7; k++) arr.push({ t: t1 + 0.6 + k * 0.5, src: 0 });
      for (let k = 0; k < 4; k++) arr.push({ t: tScale + 0.9 + k * 0.42, src: k % 2 });
      for (let k = 0; k < 7; k++) arr.push({ t: tFail + 0.2 + k * 0.32, src: k % 2 });
      arr.sort((a, b) => a.t - b.t);
      // 消费节拍：故障期间停摆；扩容后两台轮流
      const two = tScale + 0.8, slots = [];
      for (let t = tWk; t < 80;) { if (t >= downA && t < downB) { t = downB + 0.2; continue; } slots.push({ t, c: t > two ? slots.length % 2 : 0 }); t += t > two ? 0.55 : 1.05; }
      let si = 0; for (const m of arr) { while (slots[si].t < m.t + 0.5) si++; m.dep = slots[si].t; m.c = slots[si].c; si++; }
      const bits = arr.map(() => place(R, bit({ color: C.req, scale: 0.85 })));
      return { P1, P2, cons, user, reply, q, L, arr, bits, t1, tGo, tRep, tWk, tScale, tFail, tRec, downA, downB, QX0, QC, QZ };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 0, p), lerp(18, 17, p), lerp(32, 31, p)], [lerp(-1.2, -0.4, p), 2.4, 0], 36);
      K.fx.dof(0.52, 0.22, 2.2);
      const up2 = eBack(P(lt, s.tScale, s.tScale + 0.8));
      s.P2.g.visible = up2 > 0.02; s.P2.g.scale.set(1, Math.max(0.02, up2), 1);
      const dk = pulse(lt, s.downA, s.downB + 0.3, 0.3);
      s.cons.forEach((c, i) => { const k = i ? up2 : 1; c.show(k * 1.6).work(lt + i, 1 - dk).visor(dk > 0.3 ? PAL.red : PAL.cyan).dead(dk * 0.7); });
      s.P1.blink(lt); s.P2.blink(lt);
      s.user.at(-13.4, Y + hop(pulse(lt, s.tRep + 0.9, s.tRep + 1.4, 0.1)) * 0.5, 5.2).look(-9.5, 0).show(1);
      const rk = P(lt, s.tRep, s.tRep + 1.0); s.reply.at(...arc([-8.2, Y + 1.2, 1.6], [-13, Y + 1.2, 4.8], eIO(rk), 2)).tint(C.ok, 0.5).show(rk > 0 && rk < 1 ? 1 : 0);
      const L = s.L;
      L.sent.show(pulse(lt, s.tGo - 0.2, s.tGo + 2.6, 0.25)); L.rep.show(pulse(lt, s.tRep + 0.8, s.tRep + 3.4, 0.25));
      L.down.show(pulse(lt, s.downA + 0.1, s.downB, 0.25)); L.still.show(pulse(lt, s.downA + 0.6, s.downB + 0.4, 0.25));
      L.P.show(1); L.Q.show(1); L.C.show(1); L.U.show(1 - L.rep.L.a);
      const slotX = (q) => s.QX0 + 8 * s.QC - q * s.QC;
      const prodPos = (src) => [-9.5 + 1.7, Y + 3.2, src ? -5.5 : 0], consPos = (c) => [8.8 - 1.7, Y + 0.3, c ? -5.5 : 0];
      s.arr.forEach((m, i) => {
        const b = s.bits[i];
        let q = 0; for (let j = 0; j < i; j++) q += 1 - eIO(P(lt, s.arr[j].dep, s.arr[j].dep + 0.4));
        const tail = [slotX(q), Y + 0.5, s.QZ - 0.3];
        if (lt < m.t - 0.8) { b.show(0); return; }
        if (lt < m.t) { const k = P(lt, m.t - 0.8, m.t); b.at(...arc(prodPos(m.src), tail, eIO(k), 3.2)).face(Math.PI / 2).tint(C.req).squash(1).show(eBack(P(k, 0, 0.3))); return; }
        if (lt < m.dep) { const moving = q % 1 > 0.02; b.at(tail[0], tail[1] + (moving ? hop(q % 1) * 0.25 : 0), tail[2]).face(Math.PI / 2).tint(C.req).squash(lt - m.t < 0.12 ? 0.75 : 1).show(1); return; }
        const k = P(lt, m.dep, m.dep + 0.75);
        b.at(...arc([slotX(0), Y + 0.5, s.QZ - 0.3], consPos(m.c), eIO(k), 2)).face(Math.PI / 2).tint(k > 0.3 ? C.ok : C.req, 0.4).show(1 - P(k, 0.8, 1));
      });
      const inQ = s.arr.filter((m) => lt >= m.t && lt < m.dep).length, down = dk > 0.3;
      for (let i = 0; i < 9; i++) s.q.pad(8 - i, i < inQ ? (down ? PAL.amber : PAL.cyan) : PAL.cyan, i < inQ ? 0.6 : 0.1);
    },
    hud(s, lt, d, H) {
      const C3 = [
        ['DECOUPLING', 'Drop it and go, no wait', 'Order service doesn\'t wait for them', s.tGo - 0.3],
        ['SCALING', 'Each side scales alone', 'Add machines for its own traffic', s.tScale - 0.2],
        ['AVAILABILITY', 'Failures stay on one side', 'Consumers stop, queue still accepts', s.tFail - 0.2],
      ];
      C3.forEach(([tg, title, line, t0], i) => { const nx = i < 2 ? C3[i + 1][3] : d - 0.2; H.card(1330, 740, 530, { tag: tg, title, lines: [[line, H.COL.mute]], color: H.COL.cyan, a: pulse(lt, t0, nx, 0.3), size: 23 }); });
    },
  },

  // ───────── 削峰（ch01 queue 改写：消息换成小精灵，去掉重复投递） ─────────
  peak: {
    mood: 'action', stage: 'Method · Absorbing peaks',
    build(K) {
      const w = pqWorld(K, 18, 2);
      const tPeak = K.say('When a rush of messages pours in', 0.2), tOwn = K.say('at their own pace', -0.3), tNo = K.say('But the backlog doesn\'t vanish', -0.2), tAfter = K.say('When the peak is over', -0.2);
      const arr = [];
      for (let t = 0.6; t < tPeak - 0.6; t += 1.5) arr.push(t);
      for (let i = 0; i < 11; i++) arr.push(tPeak + i * 0.26);
      for (let t = tPeak + 11 * 0.26 + 1.4; t < K.vEnd + 3; t += 1.6) arr.push(t);
      const Tc = 0.95; const sim = []; let next = 1.6;
      for (const a of arr) { const exit = Math.max(next, a + 1.4); next = exit + Tc; sim.push({ a, exit, cw: sim.length % 2 }); }
      const msgs = sim.map(() => place(K.root, bit({ color: C.req, scale: 0.85 })));
      const backlog = tag(K.root, '', 'warn', 0.64, 0.6, Y + 3.4, 1, MONO);
      return { w, sim, msgs, backlog, tPeak, tOwn, tNo, tAfter };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), w = s.w;
      K.cam.set([lerp(-4, 0, p), lerp(15, 16, p), lerp(29, 30, p)], [lerp(-1.5, 0.5, p), 1.6, 0.5], 40);
      K.fx.dof(0.5, 0.24, 2.0);
      pqBase(w, lt);
      // 生产者在高峰时也不被拖住（窗户常亮）
      w.Pt.load(0.85 + 0.15 * pulse(lt, s.tPeak, s.tPeak + 3, 0.3));
      const slotX = (q) => 4.4 - q * 1.05;
      let inQ = 0; const busy = [0, 0];
      s.sim.forEach((m, i) => {
        const c = s.msgs[i];
        if (lt < m.a - 0.5) { c.show(0); return; }
        if (lt < m.a) { let q0 = 0; for (let j = 0; j < i; j++) if (s.sim[j].exit > m.a) q0++; const k = P(lt, m.a - 0.5, m.a); c.at(lerp(-9.4, slotX(Math.min(q0, 11)), k), Y + 3.4 + hop(k) * 1.4 - k * 2.98, 1).face(Math.PI / 2).tint(C.req).squash(1).show(1); return; }
        if (lt < m.exit) {
          let q = 0; for (let j = 0; j < i; j++) { const o = s.sim[j]; q += 1 - eIO(P(lt, o.exit, o.exit + 0.4)); }
          c.at(slotX(q), Y + 0.42 + (q % 1 > 0.02 ? hop(q % 1) * 0.25 : 0), 1).face(Math.PI / 2).tint(C.req).squash(1).show(1); inQ++; return;
        }
        const k = P(lt, m.exit, m.exit + 1.1), [cx, cz] = w.CW[m.cw];
        busy[m.cw] = Math.max(busy[m.cw], pulse(lt, m.exit + 0.8, m.exit + 1.8, 0.2));
        c.at(lerp(slotX(0), cx - 1.6, eIO(k)), Y + 0.42 + hop(k) * 1.2, lerp(1, cz, eIO(k))).face(Math.PI / 2).tint(k > 0.5 ? C.ok : C.req, 0.4).squash(1).show(1 - P(k, 0.85, 1));
      });
      w.cons.forEach((c, i) => c.work(lt + i, 0.3 + 0.7 * busy[i]));
      s.backlog.set(`Backlog ${inQ} (example)`, inQ >= 6 ? '#ffe7b0' : '#cff6ff'); restyle(s.backlog, inQ >= 6 ? 'warn' : 'info'); s.backlog.show(inn(lt, s.tPeak));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.tNo), fadeOut(lt, d));
      H.card(1330, 600, 530, { tag: 'PEAK', title: 'Backlogs don\'t vanish', lines: [['In 5,000/s, processed 3,000/s', H.COL.ink], ['60 seconds → 120,000 extra', H.COL.amber], ['After the peak: time to clear', lt > s.tAfter ? H.COL.ink : H.COL.dim]], color: H.COL.cyan, a, size: 24 });
    },
  },
  // ───────── 首领卷土重来：共用一条队列（新做） ─────────
  shared: {
    mood: 'action', stage: 'Not done yet · One shared queue', portrait: { view: { w: 1120 } },
    build(K) {
      const w = asyncWorld(K, { seed: 45 });
      const T = { fail: K.say('When the SMS provider goes down', 0.1), head: K.say('the texts at the front can\'t be sent', -0.2), wait: K.say('just sit and wait', -0.4), all: K.say('One stuck downstream', -0.2) };
      const PAT = [1, 2, 0, 1, 2, 0, 2, 1], svc = 0.95, FAR = 1e6, sim = [];
      let prev = -9, stuck = -1;
      for (let i = 0; i < 40; i++) {
        const a = -4 + i * 0.95, to = PAT[i % 8];
        if (stuck >= 0) { sim.push({ a, to, ex: FAR }); continue; }
        const ex = Math.max(a + 2.9, prev + svc); prev = ex;
        if (ex > T.fail) { stuck = i; sim.push({ a, to: 0, ex: FAR, head: ex }); } else sim.push({ a, to, ex });
      }
      const bits = sim.map(() => place(K.root, bit({ color: C.req, scale: 0.82 })));
      const L = {
        fail: tag(K.root, '✕ SMS provider down', 'bad', 0.66, CX - 0.3, CY + 7.4, CZ[0]), head: tag(K.root, 'SMS stuck in front', 'bad', 0.62, QX0 + QLEN - 1.2, Y + 4.2, 0),
        wait: tag(K.root, 'Email, index: waiting', 'warn', 0.62, QX0 + 2.6, Y + 2.9, 0), idle: [1, 2].map((i) => tag(K.root, 'Nothing arrives', 'warn', 0.54, CX - 0.3, CY + 5.6, CZ[i] + 1.6)),
      };
      const hit = place(K.root, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.4, up: 1.4 }));
      return { w, T, sim, stuck, bits, L, hit, tries: Array.from({ length: 8 }, (_, j) => sim[stuck].head + 0.2 + j * 2.0) };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, down = lt > T.fail, red = eOut(P(lt, T.fail, T.fail + 0.8));
      K.fx.mood(0xff2244, 0.15 + 0.35 * red);
      const cam = camK(lt, [[0, [2, 25, 38], [6, 1, 0]], [T.fail, [5, 23, 36], [9, 1, 0]], [T.wait, [4, 22, 35], [8, 1.5, 0]], [T.all + 0.6, [1, 25, 40], [6, 1, 0]], [d, [0, 26, 42], [6, 1, 0]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.fx.dof(0.52, 0.28, 1.8);
      setWorld(w, lt, { q: 0, wk: 0, wb: 0, shared: 1, dbl: 0, chl: [1 - red, 1, 1] });
      w.chans[0].tw.hot(red).load(1 - 0.6 * red);
      if (down) w.sB[0].color(PAL.red, 1.1).flow(0);
      const stuckT = s.sim[s.stuck].head, blocked = eOut(P(lt, stuckT, stuckT + 0.5));
      if (blocked > 0) { w.sbelt.color(mixCol(PAL.cyan, PAL.red, blocked), 1.5); w.sbelt.flow(stuckT); w.sw.visor(PAL.red).work(lt, 0.3).hot(blocked); w.sB[1].alpha(1 - 0.75 * blocked); w.sB[2].alpha(1 - 0.75 * blocked); w.chans[1].tw.load(1 - 0.6 * blocked); w.chans[2].tw.load(1 - 0.6 * blocked); } else w.sbelt.color(PAL.cyan, 1.5);
      let n = 0; const FR = QX0 + QLEN - 0.6;
      s.hit.play(0);
      s.sim.forEach((m, i) => {
        const b = s.bits[i], c = CC[m.to];
        if (lt < m.a - 0.8) { b.show(0); return; }
        const x = Math.max(QX0 + 0.1, FR - qPos(s.sim, i, lt) * 0.82);
        if (lt < m.a) { const k = P(lt, m.a - 0.8, m.a); b.at(lerp(OX + 1.4, x, eIO(k)), lerp(Y, Y + 0.42, k) + hop(k) * 1.1, 0).face(Math.PI / 2).tint(c, 0.4).squash(1).show(eBack(P(k, 0, 0.4))); return; }
        if (i === s.stuck && lt > m.head) { // 队头的短信：一次次冲出去，又被弹回来
          const j = s.tries.filter((t) => lt >= t).length - 1, k = j < 0 ? 0 : P(lt, s.tries[j], s.tries[j] + 1.5), u = k < 0.5 ? eOut(k / 0.5) * 0.72 : (1 - eIO((k - 0.5) / 0.5)) * 0.72;
          const q = w.sB[0].at(u), z = P(u, 0, 0.12);
          b.at(lerp(FR, q.x, z), lerp(Y + 0.42, q.y - 0.4, z), lerp(0, q.z, z)).face(Math.PI / 2).tint(k > 0.5 || j < 0 ? PAL.red : PAL.amber, 0.5).squash(1).show(1);
          if (j >= 0) { const h = w.sB[0].at(0.72); s.hit.at(h.x, h.y, h.z).play(P(lt, s.tries[j] + 0.72, s.tries[j] + 1.4)); }
          n++; return;
        }
        if (lt < m.ex) { n++; b.at(x, Y + 0.42, 0).face(Math.PI / 2).tint(c, blocked > 0.5 ? 0.18 : 0.4).squash(1).show(1); return; }
        const k = lt - m.ex, u = P(k, 0.35, 1.5);
        if (k < 0.35) { b.at(lerp(FR, WX + 1.0, P(k, 0, 0.35)), Y + 0.42 + hop(P(k, 0, 0.35)) * 2.4, 0).face(Math.PI / 2).tint(c, 0.4).squash(1).show(1); return; }
        const q = w.sB[m.to].at(u); b.at(q.x, q.y - 0.4, q.z).face(Math.PI / 2).tint(u > 0.85 ? C.ok : c, 0.4).squash(1).show(1 - P(u, 0.9, 1));
      });
      s.L.fail.show(inn(lt, T.fail + 0.1)); s.L.head.show(inn(lt, Math.max(T.head, stuckT)));
      s.L.wait.show(inn(lt, T.wait)); s.L.idle.forEach((l) => l.show(inn(lt, T.all)));
      w.L.sq.set(`One shared queue · ${n} waiting`);
      K.cam.shake(0.2 * pulse(lt, T.fail, T.fail + 0.8, 0.2));
    },
    hud(s, lt, d, H) {
      H.card(60, 640, 500, { tag: 'SHARED QUEUE', title: 'One stuck, all slow', lines: [['The texts in front can\'t leave', H.COL.red], ['Unrelated messages wait behind', H.COL.ink]], color: H.COL.red, a: Math.min(inn(lt, s.T.all), fadeOut(lt, d)), size: 24 });
    },
  },

  // ───────── 击败：按下游分队列（ch10 isolate） ─────────
  isolate: {
    mood: 'action', stage: 'Solution · One queue per downstream', portrait: { view: { w: 1080 } },
    build(K) {
      const w = asyncWorld(K, { seed: 45 });
      const T = { split: K.say('SMS, email, indexing', -0.6), own: K.say('each has its own workers', -0.2), fail: K.say('the SMS outage again', 0), ok: K.say('email and indexing carry on as usual', -0.2), jail: K.say('The failure is contained', -0.2), rec: K.say('When the provider recovers', 0.3) };
      const sims = [0, 1, 2].map((c) => simQueue(Array.from({ length: 24 }, (_, k) => T.own + 0.6 + c * 0.25 + k * 1.0), c === 0 ? { down: [T.fail, T.rec + 0.3] } : {}));
      const bits = sims.map((r) => r.map(() => place(K.root, bit({ color: C.req, scale: 0.82 }))));
      const L = {
        fail: tag(K.root, '✕ SMS provider down', 'bad', 0.66, CX - 0.3, CY + 7.4, CZ[0]), rec: tag(K.root, '✓ SMS provider back', 'ok', 0.62, CX - 0.3, CY + 7.4, CZ[0]),
        back: tag(K.root, '', 'bad', 0.66, QX0 + 3.6, Y + 2.8, QZ[0]), ok: [1, 2].map((i) => tag(K.root, '✓ As usual', 'ok', 0.56, CX - 0.3, CY + 5.6, CZ[i] + 1.6)),
      };
      return { w, T, sims, bits, L };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, bad = pulse(lt, T.fail, T.rec + 0.3, 0.4);
      K.fx.mood(0xff2244, 0.3 * (1 - P(lt, 0.2, T.own)));
      const cam = camK(lt, [[0, [0, 26, 42], [6, 1, 0]], [T.own, [4, 25, 37], [7, 1, 0]], [T.ok, [4, 24, 36], [7, 1, 0]], [d, [2, 26, 41], [6, 1, 0]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.fx.dof(0.52, 0.3, 1.6);
      const qk = [0, 1, 2].map((i) => eOut(P(lt, T.split + i * 0.4, T.split + i * 0.4 + 0.7))), wk = [0, 1, 2].map((i) => eBack(P(lt, T.own + i * 0.15, T.own + i * 0.15 + 0.6)));
      setWorld(w, lt, { dbl: 0, q: qk, wk, wb: wk.map((v) => clamp(v)), shared: 1 - eIO(P(lt, 0.3, T.split + 0.2)), chl: [1 - pulse(lt, T.fail, d + 9, 0.3), 1, 1] });
      w.sbelt.color(PAL.cyan, 1.5);
      w.chans[0].tw.hot(bad).load(1 - 0.6 * bad);
      if (bad > 0.3) { w.wk[0].visor(PAL.red).work(0, 0); w.wB[0].color(PAL.red, 1.0).flow(0); }
      let n = 0; const FR = QX0 + QLEN - 0.6;
      s.sims.forEach((r, c) => r.forEach((m, i) => {
        const b = s.bits[c][i], col = CC[c];
        if (lt < m.a - 0.8) { b.show(0); return; }
        const x = Math.max(QX0 + 0.1, FR - qPos(r, i, lt) * 0.86);
        if (lt < m.a) { const k = P(lt, m.a - 0.8, m.a); b.at(lerp(OX + 1.4, x, eIO(k)), lerp(Y, Y + 0.42, k) + hop(k) * 1.1, lerp(0, QZ[c], eIO(k))).look(x, QZ[c]).tint(col, 0.4).squash(1).show(eBack(P(k, 0, 0.4))); return; }
        if (lt < m.ex) { if (c === 0) n++; b.at(x, Y + 0.42, QZ[c]).face(Math.PI / 2).tint(col, c === 0 && bad > 0.3 ? 0.18 : 0.4).squash(1).show(1); return; }
        const k = lt - m.ex, u = P(k, 0.35, 1.5);
        if (k < 0.35) { b.at(lerp(FR, WX + 1.0, P(k, 0, 0.35)), Y + 0.42 + hop(P(k, 0, 0.35)) * 2.4, QZ[c]).face(Math.PI / 2).tint(col, 0.4).squash(1).show(1); return; }
        const q = w.wB[c].at(u); b.at(q.x, q.y - 0.4, q.z).face(Math.PI / 2).tint(u > 0.85 ? C.ok : col, 0.4).squash(1).show(1 - P(u, 0.9, 1));
      }));
      const rec = lt > T.rec + 0.3;
      s.L.fail.show(bad); s.L.rec.show(inn(lt, T.rec + 0.5));
      s.L.back.set(`${rec ? 'Draining' : 'Only this builds up'}: ${n}`); restyle(s.L.back, rec ? 'warn' : 'bad'); s.L.back.show(inn(lt, T.fail + 1.0));
      s.L.ok.forEach((l) => l.show(inn(lt, T.ok)));
    },
    hud(s, lt, d, H) {
      H.card(60, 640, 500, { tag: 'FAULT ISOLATION', title: 'One fails, others go on', lines: [['Each has its own queue and workers', H.COL.ink], ['After recovery, clear the backlog', H.COL.lime]], color: H.COL.lime, a: Math.min(inn(lt, s.T.jail), fadeOut(lt, d)), size: 24 });
    },
  },

  // ───────── 积压先看原因（ch23 backlog） ─────────
  backlog: {
    mood: 'action', stage: 'Diagnosis · Find the cause first', portrait: { view: { w: 1060 } },
    build(K) {
      const R = K.root;
      place(R, island({ r: 12, seed: 41, tiles: true }), -8, 0, 0);
      place(R, island({ r: 7, seed: 43, top: 0x3b4a72, deco: false }), 17, -1, -6);
      const tw = place(R, tower({ h: 4.4, w: 3.2, d: 3.2, color: 0x2f3368, light: WHT, seed: 431 }), 19, Y - 1, -7);
      const gts = [PAL.red, PAL.lime].map((c) => { const g = place(R, gate({ w: 4.6, h: 4.2, color: c }), 12.6, Y - 1, -5.2); g.g.rotation.y = Math.PI / 2; return g; }); // 限流 / 恢复各一座，切换显示
      const q = place(R, belt(14.5, WHT), -18.5, Y, 0);
      const LN = [-1, 1, -3, 3];
      const wks = LN.map((z) => { const w = place(R, bot(PAL.cyan), -1.6, Y, z * 1.15); w.g.rotation.y = Math.PI / 2; return w; });
      const slots = Array.from({ length: 16 }, () => place(R, bit({ color: WHT, scale: 0.8 })));
      const shots = Array.from({ length: 14 }, () => place(R, bit({ color: WHT, scale: 0.8 })));
      const fx = Array.from({ length: 10 }, (_, i) => place(R, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.4, up: 1.6, seed: 50 + i })));
      const retry = place(R, bit({ color: WHT, scale: 1.25 })), timer = place(R, ring(1.4, { color: PAL.amber, w: 0.14, k: 2.2 }), 1.6, Y + 0.05, 4.2);
      const T = { lim: K.say('is rate limiting us', -0.4), wk: K.say('Add more workers now', -0.1), worse: K.say('it only gets worse', -0.2), why: K.say('Find the cause first', -0.1), bk: K.say('use exponential backoff', -0.2), sc: K.say('Only if you\'re short of consumers', -0.2) };
      // 退避日程（示意）：试一次 0.9s，等 w，再试，等 2w，第三次在“消费者不够”之前成功
      const a1 = T.bk - 0.4, w1 = Math.max(0.3, (T.sc - a1 - 2.35) / 3), a2 = a1 + 0.9 + w1, a3 = a2 + 0.9 + 2 * w1, tOK = a3 + 0.5;
      const nW = (t) => (t < T.wk ? 1 : t < T.why ? Math.min(4, 2 + Math.floor((t - T.wk) / 0.35)) : t < T.sc ? 1 : Math.min(4, 2 + Math.floor((t - T.sc) / 0.35)));
      const fires = [];
      for (let t = 0.6; t < T.why - 0.2; t += t < T.wk ? 1.2 : 0.35) fires.push({ t, ok: false });
      for (let t = tOK + 0.5; t < K.vEnd + 3; t += t < T.sc + 0.6 ? 0.8 : 0.4) fires.push({ t, ok: true });
      const L = {
        q: tag(R, 'Email queue', 'name', 0.62, -16, Y + 0.2, 2.6), n: tag(R, '', 'warn', 0.7, -11, Y + 3.0, 0), svr: tag(R, 'Their mail server', 'ext', 0.6, 19, Y + 6.4, -7),
        lim: tag(R, 'Rate limiting', 'bad', 0.64, 12.6, Y + 4.7, -5.2), worse: tag(R, 'More rejected, faster backlog', 'bad', 0.66, -1.6, Y + 5.2, 0), wait: tag(R, '', 'warn', 0.62, 1.6, Y + 3.6, 4.2), more: tag(R, 'They can keep up: scale out', 'ok', 0.62, -1.6, Y + 5.2, 0),
      };
      return { tw, gts, q, LN, wks, slots, shots, fx, retry, timer, T, a1, a2, a3, w1, tOK, nW, fires, L };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L, Z = (i) => s.LN[i] * 1.15;
      const bad = P(lt, T.wk, T.worse + 0.5) * (1 - P(lt, T.why, T.why + 1));
      K.fx.mood(0xff2244, 0.45 * bad);
      const cam = camK(lt, [[0, [-4, 20, 34], [-1, 2.4, -1]], [T.lim, [-1, 20, 34], [1, 2.4, -1]], [T.worse, [-2, 20, 34], [0, 2.4, -1]], [T.bk, [0, 19, 33], [0.6, 2.4, -0.5]], [d, [-1, 20, 34], [0.3, 2.4, -1]]]);
      K.cam.set(cam[0], cam[1], 37);
      K.fx.dof(0.48, 0.42, 1.0); K.cam.shake(0.22 * pulse(lt, T.worse - 0.1, T.worse + 1.0, 0.2));
      s.tw.blink(lt).load(0.6); setGlow(s.tw.band.material, PAL.cyan, 1.0); s.q.flow(lt, 0.4).color(bad > 0.5 ? PAL.red : WHT, 1.3);
      const open = lt > s.tOK;
      s.wks.forEach((w, i) => {
        const a = eBack(P(lt, T.wk + (i - 1) * 0.35, T.wk + (i - 1) * 0.35 + 0.4)) * (1 - eIn(P(lt, T.why, T.why + 0.5))), b = eBack(P(lt, T.sc + (i - 1) * 0.35, T.sc + (i - 1) * 0.35 + 0.4));
        w.show(i === 0 ? 1 : Math.max(a, b)).work(lt + i, lt > T.why && !open ? 0 : 1).visor(bad > 0.5 ? PAL.red : open ? PAL.lime : PAL.cyan).hot(bad);
      });
      // 积压数（示意）：加 worker 后涨得更快；对方恢复之后才回落
      const nf = lt < T.wk ? lerp(5, 9, P(lt, 0, T.wk)) : lt < s.tOK ? lerp(9, 16, P(lt, T.wk, T.why)) : lerp(16, 6, P(lt, s.tOK + 0.5, d)), n = Math.round(nf);
      s.slots.forEach((e, i) => e.at(-4.8 - i * 0.84, Y + 0.42, 0).face(Math.PI / 2).tint(bad > 0.5 ? 0xff9aa6 : WHT, 0.3).squash(1).show(i < n ? 1 : 0));
      L.n.set(`Backlog ${n} (example)`).show(1); restyle(L.n, n >= 13 ? 'bad' : 'warn'); L.q.show(1); L.svr.show(1 - pulse(lt, T.worse, T.bk + 3.7, 0.3)); // 右上角出提示时让开
      // 冲向对方的邮件：限流时被弹回，恢复后通过
      const GT = [11.8, Y + 0.4, -5.2];
      s.shots.forEach((e) => e.show(0)); s.fx.forEach((f) => f.play(0));
      s.fires.forEach((f, i) => {
        const k = lt - f.t; if (k < 0 || k > 2.0) return;
        const e = s.shots[i % 14], z = Z(i % s.nW(f.t)), from = [-0.4, Y + 1.2, z];
        if (f.ok) { e.at(...(k < 0.9 ? arc(from, GT, k / 0.9, 3) : [lerp(11.8, 17.4, P(k, 0.9, 1.7)), Y + 0.1, lerp(-5.2, -6.4, P(k, 0.9, 1.7))])).face(Math.PI / 2).tint(k > 0.9 ? C.ok : WHT, 0.4).show(1 - P(k, 1.5, 1.8)); return; }
        e.at(...(k < 0.9 ? arc(from, GT, k / 0.9, 3) : arc(GT, [4.5, Y - 1.5, z - 1], P(k, 0.9, 1.8), 2.5))).face(Math.PI / 2).tint(k > 0.9 ? C.bad : WHT, 0.4).show(1 - P(k, 1.5, 1.9));
        s.fx[i % 10].at(11.8, Y + 1, -5.2).play(P(k, 0.9, 1.5));
      });
      L.worse.show(pulse(lt, T.worse, T.why + 0.3, 0.3)); L.more.show(inn(lt, T.sc + 0.4));
      s.gts[0].g.visible = !open; s.gts[0].open(0).lamp(PAL.red); s.gts[1].g.visible = open; s.gts[1].open(eOut(P(lt, s.tOK, s.tOK + 0.4))).lamp(PAL.lime);
      L.lim.set(open ? '✓ Recovered' : 'Rate limiting'); restyle(L.lim, open ? 'ok' : 'bad'); L.lim.show(inn(lt, T.lim));
      // 指数退避的那一封
      const R0 = [1.6, Y, 4.2], tries = [s.a1, s.a2, s.a3], j = tries.filter((t) => lt >= t).length - 1;
      let rp = R0, rc = WHT, wk = -1, wt = '';
      if (j >= 0) {
        const k = lt - tries[j];
        if (j === 2) { rp = k < 0.5 ? arc(R0, GT, k / 0.5, 3) : [lerp(11.8, 17.4, P(k, 0.5, 1.3)), Y + 0.1, lerp(-5.2, -6.4, P(k, 0.5, 1.3))]; rc = k > 0.5 ? C.ok : rc; }
        else if (k < 0.5) rp = arc(R0, GT, k / 0.5, 3); else if (k < 0.9) { rp = arc(GT, R0, (k - 0.5) / 0.4, 2); rc = C.bad; }
        else { wk = P(lt, tries[j] + 0.9, tries[j + 1]); wt = `Wait ${j + 1}x (example)`; rc = PAL.amber; }
      }
      s.retry.at(...rp).face(0.4).tint(rc, 0.45).squash(1).show(eBack(P(lt, T.why + 0.2, T.why + 0.6)) * (1 - P(lt, s.a3 + 1.1, s.a3 + 1.4)));
      s.timer.show(wk >= 0 ? 1 - wk * 0.6 : 0); L.wait.set(wt).show(wk >= 0 ? 1 : 0);
    },
    hud(s, lt, d, H) {
      const T = s.T, a = Math.min(inn(lt, T.why), fadeOut(lt, d));
      H.card(1330, 640, 530, { tag: 'DIAGNOSE THE BACKLOG', title: 'Find the cause, then act', lines: [['Down or rate limiting → back off', lt > T.bk - 0.3 ? H.COL.amber : H.COL.dim], ['Too few consumers → scale out', lt > T.sc ? H.COL.lime : H.COL.dim]], color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 消息可能重复（ch01 queue 的 E7，改成“确认丢失 → 重投”） ─────────
  dup: {
    mood: 'calm', stage: 'Reminder · Messages can repeat',
    build(K) {
      const R = K.root, w = pqWorld(K, 18, 1);
      const led = place(R, silo({ r: 1.3, h: 2.8, color: PAL.indigo, layers: 2 }), 10, Y, -6);
      const T = { done: K.say('A consumer finishes the work', 0.2), ack: K.say('before its acknowledgment', 0), crash: K.say('it crashes', -0.1), re: K.say('the queue has to deliver it again', -0.2), idem: K.say('consumption must be idempotent', -0.2), id: K.say('check the event ID', -0.2), skip: K.say('if it\'s been processed, skip it', -0.1), ref: K.say('Lesson twelve covers that', -0.8) };
      const ev = [0, 1].map(() => place(R, bit({ color: C.req, scale: 1.25 })));
      const ack = [0, 1].map(() => place(R, packet(PAL.lime, 0.6))), ask = place(R, packet(PAL.indigo, 0.6));
      const lost = place(R, burst({ color: PAL.red, n: 24, spread: 2, up: 2 })), puff = place(R, burst({ color: PAL.indigo, n: 18, spread: 1.6, up: 1.6, size: 0.12 }), 6.2, Y + 1, 1);
      const L = {
        e: [0, 1].map((i) => tag(R, i ? 'E7 (redelivered)' : 'Event E7', 'warn', 0.6)), led: tag(R, '', 'name', 0.6, 10, Y + 4.4, -6), lost: tag(R, '✕ Ack lost', 'bad', 0.64), crash: tag(R, '✕ Crashed', 'bad', 0.64, 12.4, Y + 2.2, 2),
        skip: tag(R, 'E7 already done → skip', 'ok', 0.66, 2.6, Y + 3.4, 1.6),
      };
      return { w, led, T, ev, ack, ask, lost, puff, L };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, L = s.L, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 0, p), lerp(16, 15.5, p), lerp(30, 29, p)], [lerp(-0.5, 0.6, p), 2.8, -0.5], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      pqBase(w, lt);
      const HEAD = [4.4, Y + 0.42, 1], AT = [6.4, Y, 1], MOUTH = [7.6, Y + 2.4, 1], QT = [1.2, Y + 1.2, 1];
      const crash = pulse(lt, T.crash, T.re + 0.9, 0.3);
      w.cons[0].dead(crash).visor(crash > 0.3 ? PAL.red : PAL.cyan).work(lt, Math.max(pulse(lt, T.done - 0.9, T.done + 0.2, 0.2), pulse(lt, T.id, T.skip, 0.2)));
      w.L.C[0].show(1 - crash); L.crash.show(crash);
      // 第一次投递
      const x0 = lerp(-6.8, HEAD[0], P(lt, 0.2, T.done - 1.7)), g1 = P(lt, T.done - 1.6, T.done - 0.9), p1 = g1 > 0 ? arc(HEAD, AT, eIO(g1), 1.2) : [x0, HEAD[1], 1];
      const v1 = 1 - P(lt, T.done - 0.1, T.done + 0.2);
      s.ev[0].at(...p1).face(Math.PI / 2).tint(lt > T.done - 0.3 ? C.ok : C.req, 0.4).show(v1);
      L.e[0].g.position.set(p1[0], p1[1] + 2.1, 1); L.e[0].show(v1);
      // 登记；确认在半路丢失
      const rec = lt > T.done + 0.2; s.led.fill(rec ? 0.6 : 0.35); s.led.color(pulse(lt, T.id + 0.4, T.skip + 0.8, 0.2) > 0.2 ? PAL.lime : PAL.indigo, 2.2);
      L.led.set(rec ? 'Processed: E7 ✓' : 'Processed events').show(1); restyle(L.led, rec ? 'ok' : 'name');
      const k1 = P(lt, T.ack, T.crash + 0.1), mid = arc(MOUTH, QT, 0.5, 3), a1 = arc(MOUTH, QT, k1 * 0.5, 3);
      s.ack[0].at(a1).show(k1 > 0 && k1 < 1 ? 1 : 0); s.lost.at(...mid).play(P(lt, T.crash + 0.1, T.crash + 1.1));
      L.lost.g.position.set(mid[0] - 2.6, mid[1] + 0.4, mid[2]); L.lost.show(pulse(lt, T.crash + 0.1, T.idem, 0.25));
      // 重投：同一条 E7 又回到队头
      const r0 = T.re + 0.2, g2 = P(lt, Math.max(r0 + 1.0, T.re + 1.2), Math.max(r0 + 1.0, T.re + 1.2) + 0.8), p2 = g2 > 0 ? arc(HEAD, AT, eIO(g2), 1.2) : [HEAD[0], HEAD[1] + hop(P(lt, r0, r0 + 0.5)) * 1.2, 1];
      const v2 = eBack(P(lt, r0, r0 + 0.4)) * (1 - P(lt, T.skip + 0.4, T.skip + 0.8));
      s.ev[1].at(...p2).face(Math.PI / 2).tint(lt > T.skip ? 0x8a8aa8 : PAL.amber, 0.35).show(v2);
      L.e[1].g.position.set(p2[0], p2[1] + 2.1, 1); L.e[1].show(clamp(v2) * (1 - P(lt, T.skip - 0.1, T.skip + 0.1)));
      // 按事件 ID 查一次 → 跳过，再把确认补上
      const q = P(lt, T.id, T.id + 0.9); s.ask.at(q < 0.5 ? arc([8.6, Y + 3, 0.6], [9.8, Y + 3.2, -5], eIO(q * 2), 1) : arc([9.8, Y + 3.2, -5], [8.6, Y + 3, 0.6], eIO(q * 2 - 1), 1)).tint(q < 0.5 ? PAL.indigo : PAL.lime).show(q > 0 && q < 1 ? 1 : 0);
      s.puff.play(P(lt, T.skip + 0.4, T.skip + 1.3)); L.skip.show(inn(lt, T.skip));
      const k2 = P(lt, T.skip + 0.9, T.skip + 1.9); s.ack[1].at(arc(MOUTH, QT, eIO(k2), 3)).show(k2 > 0 && k2 < 1 ? 1 : 0);
    },
    hud(s, lt, d, H) {
      const T = s.T;
      H.card(1330, 640, 530, { tag: 'IDEMPOTENT', title: 'Many deliveries, one effect', lines: [['Check event ID: done → skip', H.COL.lime], ['Details → Lesson 12', lt > T.ref ? H.COL.amber : H.COL.dim]], color: H.COL.lime, a: Math.min(inn(lt, T.idem), fadeOut(lt, d)), size: 24 });
    },
  },

  // ───────── 取舍：异步的代价与边界（新做） ─────────
  cost: {
    mood: 'calm', stage: 'Trade-off · The price of async', portrait: { view: { w: 1080 } },
    build(K) {
      const w = asyncWorld(K, { seed: 47 }), R = K.root;
      const T = { acc: K.say('is an accepted status', -0.2), sms: K.say('The text arrives a few seconds late', -0.2), srch: K.say('it takes a while before search', -0.2), lag: K.say('That\'s latency and eventual consistency', -0.2), hops: K.say('One message crosses several hops', -0.2), hard: K.say('problems are harder to trace', -0.2), pay: K.say('payment and stock deduction', -0.4), only: K.say('only what can finish later', -0.2) };
      const req = place(R, bit({ color: C.req, scale: 1.1 })), resp = place(R, bit({ color: C.ok, scale: 1.1 }));
      const sm = place(R, bit({ color: CC[0], scale: 1.1 })), ix = place(R, bit({ color: CC[2], scale: 1.1 })), home = place(R, bit({ color: CC[0], scale: 1.1 })), tr = place(R, bit({ color: CC[0], scale: 1.3 }));
      const back = place(R, beam([[CX - 1, CY + 5, CZ[0]], [8, Y + 12, -13], [-12, Y + 11, -11], [UX + 1, w.UY + 3.6, -2.6]], { color: PAL.amber, r: 0.07, k: 1.3, dash: 24 }));
      const HP = [[OX, Y + 9.4, 0], [QX0 + 5, Y + 2.4, QZ[0]], [WX, Y + 4.2, QZ[0]], [CX - 0.3, CY + 7.4, CZ[0]]];
      const L = {
        acc: tag(R, 'Accepted', 'ok', 0.64, UX + 1, w.UY + 4.8, -2.6), sms: tag(R, 'Text: seconds late', 'warn', 0.62, UX + 1, w.UY + 4.8, -2.6), srch: tag(R, '', 'warn', 0.6, CX - 0.3, CY + 7.4, CZ[2]),
        hop: ['① Order service', '② SMS queue', '③ worker', '④ SMS provider'].map((t, i) => tag(R, t, 'info', 0.6, ...HP[i])), q: tag(R, 'Stuck at which hop?', 'bad', 0.66),
      };
      const payB = place(R, bit({ color: C.bad, scale: 1.4 }), 4, Y, 9.5), payL = tag(R, 'Payment: queued ≠ paid', 'bad', 0.62, 4, Y + 2.2, 9.5), okL = [0, 2].map((i) => tag(R, ['✓ Send SMS', '', '✓ Update index'][i], 'ok', 0.58, WX, Y + 3.8, QZ[i]));
      const rg = place(R, ring(2.6, { color: PAL.red, w: 0.16, k: 2.2 }));
      return { w, T, payB, payL, okL, pools: [0, 1, 2].map(() => pool(K, 8)), req, resp, sm, ix, home, tr, back, HP, L, rg, GP: [[OX, Y, 0], [QX0 + 5, Y + 0.5, QZ[0]], [WX, Y, QZ[0]], [CX, CY, CZ[0]]] };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, L = s.L, hopOn = inn(lt, T.hops) * (1 - P(lt, T.pay, T.pay + 0.4));
      const cam = camK(lt, [[0, [-14, 20, 36], [-9, 2, 0]], [T.sms, [-3, 26, 50], [0, 2, 0]], [T.lag, [-3, 26, 50], [0, 1.5, 0]], [T.hops + 0.5, [4, 23, 37], [6, 1, -2]], [T.pay, [2, 24, 41], [4, 1, 0]], [d, [0, 26, 46], [2, 1, 0]]]);
      K.cam.set(cam[0], cam[1], 37); K.fx.dof(0.5, 0.3, 1.8);
      setWorld(w, lt, { ph: 1, names: 1, ql: 1 - hopOn, chl: [1 - hopOn, 1, 0] });
      w.L.ord.show(1 - hopOn); w.L.user.show(0); w.L.db.show(0);
      // 下单 → 已受理
      const onU = (b, k, rev) => { const q = w.uB.at(rev ? 1 - eIO(k) : eIO(k)); b.at(q.x, q.y - 0.5, q.z).look(rev ? UX : OX, 0).show(k > 0 && k < 1 ? 1 : 0); };
      onU(s.req, P(lt, 0.5, T.acc - 0.7), false); onU(s.resp, P(lt, T.acc - 0.6, T.acc + 0.3), true);
      // 短信：排队 → worker → 服务商 → 手机
      const run = (b, cv, k) => { const q = cv.getPointAt(eIO(k)), z = cv.getPointAt(Math.min(1, eIO(k) + 0.01)); b.at(q.x, q.y, q.z).look(z.x, z.z).show(k > 0 && k < 1 ? 1 : 0); };
      run(s.sm, w.cvO[0], P(lt, T.acc - 0.4, T.sms + 0.1)); run(s.ix, w.cvO[2], P(lt, T.acc, T.srch + 1.5));
      const hk = P(lt, T.sms + 0.1, T.sms + 1.4), hp = s.back.at(eIO(hk)); s.home.at(hp.x, hp.y - 0.4, hp.z).look(UX, 0).show(hk > 0 && hk < 1 ? 1 : 0);
      s.back.flow(lt).draw(eOut(P(lt, T.sms - 0.3, T.sms + 0.6))); s.back.alpha(1 - P(lt, T.hops - 0.2, T.hops + 0.3)); s.back.g.visible = lt > T.sms - 0.3 && lt < T.hops + 0.3;
      const got = lt > T.sms + 1.4; w.ph.set(got ? 2 : lt > T.acc + 0.3 ? 1 : 0, [PAL.lime, PAL.amber]).ring(got ? P(lt, T.sms + 1.4, T.sms + 2.2) : P(lt, T.acc + 0.3, T.acc + 1.0));
      L.acc.show(pulse(lt, T.acc + 0.3, T.sms + 1.3, 0.25)); L.sms.show(pulse(lt, T.sms + 1.4, T.hops + 0.4, 0.25));
      // 搜索：先查不到，索引更新后才查得到
      const found = lt > T.srch + 1.5; L.srch.set(found ? '✓ Searchable now' : 'Not searchable yet'); restyle(L.srch, found ? 'ok' : 'warn'); L.srch.show(inn(lt, T.srch - 1.2));
      w.chans[2].tw.load(found ? 1 : 0.5);
      // 跨好几跳：逐跳亮起，再找是哪一跳出了问题
      const hj = clamp((lt - T.hops) / Math.max(0.3, (T.hard - T.hops) / 4), 0, 3.99);
      L.hop.forEach((l, i) => l.show(hopOn * (hj >= i ? 1 : 0)));
      const tk = clamp(hj / 3); run(s.tr, w.cvO[0], lt > T.hops && lt < T.hard ? Math.max(0.01, tk * 0.98) : 0);
      const at = Math.floor(Math.max(0, lt - T.hard) / 0.55) % 4, gp = s.GP[at], on = pulse(lt, T.hard, T.pay + 0.3, 0.2);
      s.rg.g.position.set(gp[0], gp[1] + 0.1, gp[2]); s.rg.show(on); L.hop.forEach((l, i) => restyle(l, on > 0.2 && i === at ? 'bad' : 'info'));
      // 什么时候用：付款停在队列外面；能稍后完成的放心入队
      const pv = inn(lt, T.pay + 0.2) ; s.payB.at(4, Y, 9.5).face(0.2 + Math.sin(lt * 9) * 0.25 * pulse(lt, T.pay + 0.4, T.pay + 1.4, 0.2)).tint(C.bad, 0.45).show(eBack(P(lt, T.pay, T.pay + 0.4))); s.payL.show(pv);
      s.pools.forEach((pl, i) => stream(pl, w.cvO[i], lt, { t0: T.only - 0.6 + i * 0.15, rate: 1.4, speed: 11, color: C.ok })); s.okL.forEach((l) => l.show(inn(lt, T.only + 0.3)));
      L.q.g.position.set(s.HP[at][0], s.HP[at][1] + 1.7, s.HP[at][2]); L.q.show(on);
    },
    hud(s, lt, d, H) {
      const T = s.T;
      H.card(60, 620, 500, { tag: 'COST', title: 'Trade waiting for freedom', lines: [['Latency: results come later', H.COL.ink], ['Eventual consistency: a short lag', H.COL.ink], ['Several hops: harder to trace', lt > T.hops ? H.COL.amber : H.COL.dim]], color: H.COL.amber, a: pulse(lt, T.lag, T.pay, 0.35), size: 24 });
      H.card(60, 620, 500, { tag: 'WHEN TO USE IT', title: 'Accepted ≠ done', lines: [['Payment, stock: queued ≠ done', H.COL.red], ['Notices, indexing: queue them', lt > T.only ? H.COL.lime : H.COL.dim]], color: H.COL.cyan, a: Math.min(inn(lt, T.pay + 0.3), fadeOut(lt, d)), size: 24 });
    },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const w = asyncWorld(K, { seed: 40 });
      K.meta.stars[0].at = K.say('if it can wait', -0.3); K.meta.stars[1].at = K.say('one queue per downstream', -0.3); K.meta.stars[2].at = K.say('find the cause first', -0.3);
      return { w, pools: [0, 1, 2].map(() => pool(K, 14)) };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([0, lerp(1, 4, p), 0], lerp(-14, -24, p), lerp(30, 34, p), lerp(66, 76, p), 32);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      setWorld(s.w, lt, { names: 0, ql: 0, chl: 0 });
      s.pools.forEach((pl, i) => stream(pl, s.w.cv[i], lt, { rate: 0.7, phase: i * 0.27, speed: 8, color: (u) => (u > 0.75 ? C.ok : C.req) }));
    },
  },
};

// ───────── 削峰 / 重复投递共用的布景（ch01 queue 的岛） ─────────
function pqWorld(K, seed, nCons = 2) {
  const R = K.root;
  place(R, island({ r: 14, seed, tiles: true }), 0, 0, 0);
  const Pt = place(R, tower({ w: 3, d: 3, h: 5.6, color: 0x3b3f82, seed: 90 }), -11, Y, -1);
  const bl = place(R, belt(12.4, PAL.cyan), -7.4, Y, 1);
  const CW = nCons === 2 ? [[9, -3.4], [9, 3.6]] : [[9, 1]];
  const cons = CW.map(([x, z]) => { const b = place(R, bot(PAL.cyan), x, Y, z); b.g.rotation.y = -Math.PI / 2; b.g.scale.setScalar(1.6); return b; });
  const L = { P: tag(R, 'Order service', 'name', 0.62, -11, Y + 7.8, -1), Q: tag(R, 'Message queue', 'warn', 0.66, -1.2, Y - 0.1, 3.4), C: CW.map(([x, z]) => tag(R, 'Consumer', 'name', 0.6, x, Y + 4.4, z)) };
  return { Pt, bl, CW, cons, L };
}
function pqBase(w, lt) {
  w.bl.flow(lt); w.Pt.blink(lt).load(0.85);
  w.cons.forEach((c, i) => c.show(1.6).visor(PAL.cyan).hot(0).dead(0).work(lt + i, 0.4));
  w.L.P.show(1); w.L.Q.show(1); w.L.C.forEach((l) => l.show(1));
}

// ───────── 音效节拍 ─────────
scenes.title.cues = () => [[3.4, 'packet', 0.4], [8.4, 'packet', 0.4]];
scenes.sync.cues = (K, s) => [[s.T.ord - 1.4, 'packet', 0.5], [s.T.ord + 0.7, 'drop', 0.5], ...[0, 1, 2].flatMap((i) => [[s.c0 + i * s.cd, 'packet', 0.5], [s.c0 + (i + 0.5) * s.cd, 'tick', 0.5]]), [s.r0 + 1.1, 'pass', 0.6], [s.T.bind, 'lock', 0.7]];
scenes.chain.cues = (K, s) => [[s.T.fail, 'impact', 0.8], ...s.arrive.slice(0, 10).map((t) => [t, 'tick', 0.35]), [s.T.down, 'impact', 1], [s.T.fail2, 'deny', 0.8]];
scenes.decouple.cues = (K, s) => [...s.arr.map((m) => [m.t, 'drop', 0.35]), [s.tRep + 0.9, 'pass', 0.6], [s.tScale, 'rise', 0.6], [s.downA, 'deny', 0.7], [s.downB, 'chime', 0.6]];
scenes.peak.cues = (K, s) => [[s.tPeak, 'rain', 0.6], ...s.sim.filter((m) => m.a < K.vEnd).map((m) => [m.a, 'drop', 0.3]), ...s.sim.filter((m) => m.exit < K.vEnd - 1).map((m) => [m.exit + 1.0, 'tick', 0.35])];
scenes.shared.cues = (K, s) => [[s.T.fail, 'impact', 0.8], ...s.tries.filter((t) => t < K.vEnd).map((t) => [t + 0.75, 'deny', 0.55])];
scenes.isolate.cues = (K, s) => [...[0, 1, 2].map((i) => [s.T.split + i * 0.4, 'pop', 0.5]), [s.T.own, 'chime', 0.5], [s.T.fail, 'impact', 0.7], [s.T.ok, 'shield', 0.7], [s.T.rec + 0.3, 'rise', 0.6]];
scenes.backlog.cues = (K, s) => [...[0, 1, 2].flatMap((i) => [[s.T.wk + i * 0.35, 'pop', 0.5], [s.T.sc + i * 0.35, 'pop', 0.5]]), [s.T.worse, 'impact', 0.8], [s.a1 + 0.5, 'deny', 0.6], [s.a2 + 0.5, 'deny', 0.6], [s.tOK, 'pass', 0.7]];
scenes.dup.cues = (K, s) => [[s.T.done, 'pass', 0.5], [s.T.ack, 'packet', 0.5], [s.T.crash + 0.1, 'impact', 0.8], [s.T.re + 0.2, 'pop', 0.6], [s.T.id, 'packet', 0.5], [s.T.skip, 'shield', 0.7]];
scenes.cost.cues = (K, s) => [[0.5, 'packet', 0.5], [s.T.acc + 0.3, 'pop', 0.6], [s.T.sms + 1.4, 'pop', 0.7], [s.T.srch + 1.5, 'chime', 0.6], ...[0, 1, 2, 3].map((i) => [s.T.hops + i * (s.T.hard - s.T.hops) / 4, 'tick', 0.5]), [s.T.hard, 'deny', 0.6], [s.T.pay, 'lock', 0.6]];
