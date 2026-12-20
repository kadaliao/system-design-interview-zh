// 架构课 第 8 课 · 一致性与法定人数「副本对不上，信哪份」
// 复用：闯关动画 ch06（cap / quorum / regress / vclock / merge / merkle 及其私有道具）；why / tune / repair / choose / title / end 为新做或重编排。
import { THREE, PAL, island, gate, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, MONO } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIO, eBack, pulse, rnd, hop } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, tag, restyle, camK, slab, chip, vault, phone, arc, mix } from '../lib/props.js';

export const meta = {
  no: 8, title: '一致性与法定人数', en: 'Consistency & Quorums', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: '副本对不上，信哪份',
  objectives: ['等够几台，碰到新值', '堵住读回退', '发现冲突，补齐差异'],
  stars: [{ word: '读写要有交集', sub: 'W + R > N 才碰得到新值' }, { word: '有交集还不够', sub: '先写回再返回，读不倒退' }, { word: '逐个操作选', sub: '怕读错就多等，能晚就求快' }],
  events: [
    { type: 'warn', text: '网络分区', at: ['cap', '网络断了', 0.3] },
    { type: 'point', text: '法定人数', at: ['quorum', '这就是 W 加 R', 0] },
    { type: 'objective', idx: 0, at: ['tune', 'vEnd', 0.2] },
    { type: 'problem', text: '读回退', at: ['regress', '可还有一个问题', -0.1] },
    { type: 'point', text: '读修复', at: ['repair', '先写回 B', 0.2] },
    { type: 'solved', text: '先写回，再返回', at: ['repair', '读不再倒退', -0.1] },
    { type: 'objective', idx: 1, at: ['repair', 'vEnd', 0.2] },
    { type: 'point', text: '向量时钟', at: ['vclock', '给每个版本带上向量时钟', 0.2] },
    { type: 'point', text: '默克尔树', at: ['merkle', '用默克尔树', 0.2] },
    { type: 'objective', idx: 2, at: ['merkle', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, wr: PAL.amber };
const COLS = [PAL.cyan, PAL.indigo, PAL.pink], ABC = ['A', 'B', 'C']; // 三个副本的颜色，全课一致
const GONE = 0x4a3550;
const bob = (t, k = 1) => hop(((t * 2.4) % 1 + 1) % 1) * 0.3 * k;

// ───────── 道具（来自 ch06，改名避免与公共库冲突） ─────────
/** 飞行的消息方块 */
function cube(root, color, s = 0.5) {
  const m = glowMat(color, 2.4), g = new THREE.Group(); g.add(new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, 0.1), m)); const h = halo(color, 2, 0.8); g.add(h); root.add(g); g.visible = false;
  const o = { g, tint(c) { setGlow(m, c, 2.4); h.material.color.set(c).multiplyScalar(0.8); return o; } };
  return o;
}
const cubes = (root, n, color, s) => Array.from({ length: n }, () => cube(root, color, s));
/** 抛物线飞行：k∈(0,1) 时可见 */
function fly(o, a, b, k, h = 2) {
  o.g.visible = k > 0 && k < 1; if (!o.g.visible) return o;
  const e = eIO(k); o.g.position.set(lerp(a[0], b[0], e), lerp(a[1], b[1], e) + hop(k) * h, lerp(a[2], b[2], e)); o.g.rotation.set(k * 4, k * 6, 0);
  return o;
}
function gem(color, s = 0.55) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.15, clearcoat: 1, flatShading: true });
  const g = new THREE.Group(); g.add(mesh(new THREE.OctahedronGeometry(s, 0), m));
  return { g, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); return this; }, color(c, ei = 0.9) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; return this; } };
}
function block(color, s = 0.7) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.3, clearcoat: 1 });
  const g = new THREE.Group(); g.add(mesh(new RoundedBoxGeometry(s, s * 0.7, s, 2, 0.08), m));
  return { g, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); return this; }, color(c, ei = 0.35) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; return this; } };
}
/** 向量时钟版本：底座 + A/B 两根柱（高度 = 计数）+ 名字牌；vk = 向量部分显现程度 */
function version(root, name) {
  const g = new THREE.Group(); root.add(g);
  const base = mesh(new RoundedBoxGeometry(3.4, 0.45, 2.2, 3, 0.15), mat(0x26285a, { rough: 0.4, clearcoat: 0.8 })); base.position.y = 0.22; g.add(base);
  const rimM = glowMat(PAL.cyan, 1.6); const rim = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.07, 2.22), rimM); rim.position.y = 0.46; g.add(rim);
  const mk = (col, x) => { const m = new THREE.MeshPhysicalMaterial({ color: col, emissive: col, emissiveIntensity: 0.22, roughness: 0.35, clearcoat: 1 }); const b = mesh(new RoundedBoxGeometry(0.9, 1, 0.9, 2, 0.1), m); b.position.x = x; g.add(b); return b; };
  const bA = mk(COLS[0], -0.75), bB = mk(COLS[1], 0.75);
  const nm = label(name, { size: 0.85, color: '#ffffff', border: PAL.cyan }); g.add(nm.g);
  const la = label('A1', { size: 0.7, color: '#cff6ff', bg: null, font: MONO }), lb = label('B1', { size: 0.7, color: '#dcdcff', bg: null, font: MONO }); g.add(la.g, lb.g);
  const HH = 0.75; let vis = 1;
  const o = {
    g, nm,
    set(a, b, n, col = '#ffffff', vk = 1) {
      vis = vk; bA.visible = bB.visible = vk > 0.02;
      const ha = a * HH * vk, hb = b * HH * vk;
      bA.scale.y = Math.max(0.01, ha); bA.position.y = 0.47 + ha / 2; bB.scale.y = Math.max(0.01, hb); bB.position.y = 0.47 + hb / 2;
      la.g.position.set(-0.75, 0.47 + ha + 0.45, 0.6); lb.g.position.set(0.75, 0.47 + hb + 0.45, 0.6);
      la.set(`A${Math.round(a)}`); lb.set(`B${Math.round(b)}`);
      nm.g.position.set(0, 0.47 + Math.max(ha, hb) + lerp(0.75, 1.35, vk), 0); nm.set(n, col); return o;
    },
    show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); const on = k > 0.5 ? 1 : 0; nm.show(on); la.show(vis > 0.5 ? on : 0); lb.show(vis > 0.5 ? on : 0); return o; },
    rim(c, k = 1.6) { setGlow(rimM, c, k * 0.5); return o; },
    glowBar(i, k) { (i ? bB : bA).material.emissiveIntensity = 0.22 + k * 0.45; return o; },
  };
  return o;
}

// ───────── 副本舞台：协调节点 + A/B/C（why / quorum / regress / repair / title / end 共用） ─────────
const REP = [[-6.5, -3.2], [0, -5.6], [6.5, -3.2]], COORD = [0, 5.8];
const cPos = (y = 2.2) => [COORD[0], Y + y, COORD[1] - 0.4];
const rPos = (i, y = 2.2) => [REP[i][0], Y + y, REP[i][1] + 1.2];
function replicaStage(K) {
  const R0 = K.root;
  place(R0, island({ r: 14, seed: 11, tiles: true }), 0, 0, 0);
  const R = REP.map(([x, z], i) => {
    const s = place(R0, silo({ r: 1.3, h: 3.0, color: COLS[i] }), x, Y, z);
    const nl = tag(R0, '副本 ' + ABC[i], 'info', 0.62, x, Y + 0.3, z + 2.5);
    const vl = place(R0, label('x = 0', { size: 0.8, color: '#e0e1ff', border: COLS[i], font: MONO }), x, Y + 4.6, z);
    const fl = floorGlow(PAL.lime, 6, 0.9); place(R0, fl, x, Y, z);
    const wr = place(R0, ring(2.3, { color: C.wr, w: 0.14, k: 2.2 }), x, Y + 0.02, z);
    const rr = place(R0, ring(2.75, { color: PAL.cyan, w: 0.14, k: 2.2 }), x, Y + 0.02, z);
    return { s, nl, vl, fl, wr, rr, x, z };
  });
  const gw = place(R0, gate({ w: 3.8, h: 2.4, color: PAL.indigo, bars: 3 }), COORD[0], Y, COORD[1]);
  const gl = tag(R0, '协调节点', 'name', 0.62, COORD[0], Y + 0.2, COORD[1] + 1.9);
  return {
    R, gw, gl,
    /** 每帧重设一个副本：v 值，opt = { on 标签可见度, w / r 写读圈, glow 地面光, dead } */
    rep(i, v, { on = 1, w = 0, r = 0, glow = 0, dead = 0, txt = null, st = null } = {}) {
      const a = R[i]; a.vl.set(txt ?? `x = ${v}`, st ?? (v ? '#e6ffd6' : '#e0e1ff')); a.vl.show(on); a.nl.show(1);
      a.s.fill(dead ? 0.02 : v ? 0.3 + 0.3 * Math.min(v, 2) : 0.3).color(dead ? GONE : COLS[i], dead ? 0.7 : 2.4);
      a.wr.show(w); a.rr.show(r); a.fl.visible = glow > 0.02; a.fl.scale.setScalar(Math.max(0.01, glow));
    },
  };
}
const stageCam = (K, p) => { K.cam.set([lerp(0, 3, p), lerp(14.5, 13.5, p), lerp(25, 23, p)], [lerp(3.7, 4.2, p), 1.3, -1.6], 40); K.fx.dof(0.5, 0.3, 1.8); };
/** 走到协调节点前的客户端：x 为横向位置；t0 出发，1 秒到，t1 离开 */
function client(b, lt, x, t0, t1, col) {
  const k = lt - t0; if (k < 0 || lt > t1) { b.show(0); return; }
  b.at(x, Y + bob(k, k < 1 ? 1 : 0), lerp(12, 7.0, eOut(P(k, 0, 1)))).face(Math.PI).tint(col).show(1 - P(lt, t1 - 0.4, t1));
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title', portrait: { view: { w: 1150, cx: 300 } },
    build(K) { const st = replicaStage(K); return { st, ps: cubes(K.root, 9, PAL.cyan), bits: Array.from({ length: 6 }, () => place(K.root, bit({ color: C.req }))) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-22, -14, p), lerp(21, 17, p), lerp(36, 32, p)], [lerp(-14, -12.5, p), 1.6, 0], 36);
      K.fx.dof(0.5, 0.22, 2.4);
      // 三个副本的值此起彼伏：总有一个落后
      const n = Math.floor(lt / 2.6), u = lt / 2.6 - n;
      for (let i = 0; i < 3; i++) { s.st.rep(i, 0, { on: 0 }); s.st.R[i].s.fill(0.3 + 0.35 * (u > 0.35 + ((i + n) % 3) * 0.22 ? 1 : 0)); s.st.R[i].nl.show(0); }
      s.ps.forEach((q, j) => { const i = j % 3, per = 2.6, t = ((lt - ((i + n) % 3) * 0.22 * per) % per + per) % per; fly(q.tint(j < 3 ? C.wr : PAL.lime), j < 3 ? cPos() : rPos(i), j < 3 ? rPos(i) : cPos(), j < 3 ? P(t, 0.1, 1.0) : j < 6 ? P(t, 1.2, 2.0) : 0, 2.2); });
      s.bits.forEach((b, i) => { const t = ((lt * 0.35 + i / 6) % 1); b.at(lerp(-9, -0.6, eIO(P(t, 0, 0.8))), Y + bob(lt + i * 0.2), lerp(10.5, 8, t)).face(Math.PI / 2).tint(i % 2 ? C.wr : C.req).show(Math.min(eBack(P(t, 0, 0.1)), 1 - P(t, 0.85, 0.98))); });
      s.st.gw.open(0.6).lamp(PAL.lime); s.st.gl.show(0);
    },
  },

  // ───────── 问题：等一台，还是等全部 ─────────
  why: {
    mood: 'calm', stage: '问题 · 写完要等几台',
    build(K) {
      const st = replicaStage(K), R = K.root;
      const T = { three: K.say('一个键存三份', -0.2), co: K.say('协调节点', -0.2), w: K.say('写 x 等于一', -0.2), ok: K.say('就算成功', -0.1), rd: K.say('可下一次读', -0.2), C: K.say('问到还没跟上的 C', -0.2), old: K.say('拿到的还是零', -0.1), all: K.say('那就等三台全确认', -0.1), dead: K.say('只要坏一台', -0.1), stuck: K.say('写入就卡住', -0.1) };
      const wr = place(R, bit({ color: C.wr, scale: 1.15 })), rd = place(R, bit({ color: C.req, scale: 1.15 })), w2 = place(R, bit({ color: C.wr, scale: 1.15 }));
      const boom = place(R, burst({ color: PAL.red, n: 28, spread: 2.6, up: 2.6 }), REP[2][0], Y + 3, REP[2][1]);
      return { st, T, wr, rd, w2, p1: cubes(R, 3, C.wr), a1: cube(R, PAL.lime), q: cube(R, PAL.cyan), qa: cube(R, PAL.amber), p2: cubes(R, 3, C.wr), a2: cubes(R, 2, PAL.lime), boom,
        cnt: tag(R, '', 'ok', 0.68, -4.6, Y + 2.3, 7.0), ret: tag(R, '读到 x = 0：旧值', 'warn', 0.7, 4.6, Y + 2.3, 7.0), dl: tag(R, '✕ 宕机', 'bad', 0.7, REP[2][0], Y + 4.6, REP[2][1]) };
    },
    update(s, lt, d, K) {
      const T = s.T, { st } = s; stageCam(K, eIO(P(lt, 0, d)));
      const t0 = T.w + 0.1, arr = [t0 + 0.8, t0 + 2.2, T.all - 0.5]; // C 的第一次写一直在路上
      client(s.wr, lt, -4.2, T.w - 1.0, T.ok + 1.6, lt > t0 + 1.8 ? C.ok : C.wr);
      s.p1.forEach((q, i) => fly(q, cPos(), rPos(i), i < 2 ? P(lt, t0, arr[i]) : lt < t0 + 0.9 ? P(lt, t0, t0 + 0.9) * 0.5 : lerp(0.5, 1, Math.pow(P(lt, t0 + 0.9, arr[2]), 3)), 2.2));
      fly(s.a1, rPos(0), cPos(), P(lt, arr[0] + 0.1, arr[0] + 0.9), 2.2);
      // 读只问 C
      const tq = T.C; client(s.rd, lt, 4.2, T.rd - 0.5, T.all + 0.3, lt > T.old ? PAL.amber : C.req);
      fly(s.q, cPos(), rPos(2), P(lt, tq, tq + 0.8), 2.6); fly(s.qa, rPos(2), cPos(), P(lt, tq + 0.95, tq + 1.75), 2.6);
      s.ret.show(pulse(lt, Math.max(T.old, tq + 1.75), T.all + 0.2, 0.25));
      // 等三台：C 坏了，永远差一个确认
      const t2 = T.all + 0.5, dead = lt > T.dead;
      client(s.w2, lt, -4.2, T.all - 0.5, d + 1, lt > T.stuck ? C.bad : C.wr);
      s.p2.forEach((q, i) => fly(q.tint(i === 2 && dead ? PAL.red : C.wr), cPos(), rPos(i), i < 2 ? P(lt, t2, t2 + 0.8 + i * 0.1) : P(lt, t2 + 0.2, Math.max(T.dead + 0.4, t2 + 1.2)), 2.2));
      s.a2.forEach((q, i) => fly(q, rPos(i), cPos(), P(lt, t2 + 1.0 + i * 0.15, t2 + 1.8 + i * 0.15), 2.2));
      s.boom.play(P(lt, T.dead, T.dead + 1.1)); K.cam.shake(0.2 * pulse(lt, T.dead, T.dead + 0.7, 0.15));
      const ack = lt > arr[0] + 0.9, n2 = (lt > t2 + 1.8 ? 1 : 0) + (lt > t2 + 1.95 ? 1 : 0);
      if (lt < T.all) { s.cnt.set(ack ? '确认 1/1 ✓ 写入成功' : '确认 0/1'); restyle(s.cnt, ack ? 'ok' : 'name'); s.cnt.show(pulse(lt, t0, T.rd, 0.25)); }
      else { s.cnt.set(lt > T.stuck ? `确认 ${n2}/3 ✕ 一直在等` : `确认 ${n2}/3`); restyle(s.cnt, lt > T.stuck ? 'bad' : 'name'); s.cnt.show(inn(lt, t2)); }
      for (let i = 0; i < 3; i++) {
        const v = lt > t2 + 0.8 + i * 0.1 && i < 2 ? 2 : lt > arr[i] ? 1 : 0;
        st.rep(i, v, { on: inn(lt, T.three + i * 0.2) * (i === 2 && dead ? 0 : 1), dead: i === 2 && dead, r: i === 2 ? pulse(lt, tq, T.all, 0.3) : 0 });
      }
      s.dl.show(inn(lt, T.dead));
      st.gw.open(pulse(lt, t0 - 0.3, t0 + 0.5, 0.15) * 0.8).lamp(lt > T.stuck ? PAL.red : PAL.lime); st.gl.show(inn(lt, T.co));
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d);
      H.card(1340, 400, 520, { tag: 'WAIT FOR ONE · 只等一台', title: '快，但可能读到旧值', lines: [['其余副本还在路上', H.COL.mute]], color: H.COL.amber, a: inn(lt, T.old + 0.3) * o, size: 23 });
      H.card(1340, 570, 520, { tag: 'WAIT FOR ALL · 等全部', title: '坏一台，就写不成', lines: [['一台拖住所有人', H.COL.mute]], color: H.COL.red, a: inn(lt, T.stuck + 0.2) * o, size: 23 });
    },
    cues: (K, s) => [[s.T.w + 0.1, 'packet', 0.5], [s.T.w + 1.8, 'clink', 0.6], [s.T.C, 'packet', 0.5], [s.T.old, 'deny', 0.5], [s.T.all + 0.5, 'packet', 0.5], [s.T.dead, 'impact', 0.8], [s.T.stuck, 'deny', 0.6]],
  },

  // ───────── 网络分区：CAP ─────────
  cap: {
    mood: 'action', stage: '极端情况 · 网络分区',
    build(K) {
      const R = K.root, pos = [[-7.5, -3], [-7.5, 6.5], [6.5, 2]];
      const N = pos.map(([x, z], i) => {
        place(R, island({ r: 5, seed: 40 + i, deco: true }), x, -0.4, z);
        const s = place(R, silo({ r: 1.4, h: 3.2, color: COLS[i] }), x, Y - 0.4, z - 0.5);
        const nl = tag(R, '副本 ' + ABC[i], 'info', 0.62, x, Y - 0.1, z + 2.4); nl.L.bg = null;
        const vl = place(R, label('v1', { size: 0.8, color: '#e0e1ff', border: COLS[i], font: MONO }), x, Y + 4.2, z - 0.5);
        return { s, nl, vl, x, z };
      });
      const br = (a, b, bend) => { const A = N[a], B = N[b], g = beam([[A.x, Y + 1.4, A.z], [(A.x + B.x) / 2, Y + 2.4 + bend, (A.z + B.z) / 2], [B.x, Y + 1.4, B.z]], { color: PAL.cyan, r: 0.09, k: 2.2, dash: 16 }); R.add(g.g); return g; };
      const cut = [place(R, burst({ color: PAL.red, n: 22, spread: 2, up: 2 }), -0.5, Y + 2.7, -0.5), place(R, burst({ color: PAL.red, n: 22, spread: 2, up: 2, seed: 7 }), -0.5, Y + 2.7, 4.2)];
      const sh = new THREE.Mesh(new THREE.SphereGeometry(3.6, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(PAL.red, 0.8, { opacity: 0.2, additive: true, side: THREE.DoubleSide })); sh.position.set(6.5, Y - 0.4, 1.5); R.add(sh);
      const T = { cut: K.say('网络断了', -0.2), two: K.say('只能二选一', -0.2), cp: K.say('选一致性', -0.2), rej: K.say('拒绝服务', -0.2), ap: K.say('选可用性', -0.2), rw: K.say('照常读写', -0.4), old: K.say('可能读到旧值', -0.1), heal: K.say('等网络恢复', -0.1), thm: K.say('这就是 CAP', -0.2) };
      const B = () => place(R, bit({ color: C.req, scale: 1.1 }));
      return { N, T, b12: br(0, 1, 0), b13: br(0, 2, 0.6), b23: br(1, 2, 0.6), cut, sh, r1: B(), w: B(), r2: B(), w0: B(), pk: cubes(R, 2, PAL.lime),
        cutL: tag(R, '✕ 失去联系', 'bad', 0.72, -0.4, Y + 1.2, 6.2), rejL: tag(R, '✕ 拒绝服务：报错', 'bad', 0.68, 6.5, Y + 5.7, 1.5), majL: tag(R, '多数派：继续服务', 'ok', 0.62, -7.5, Y + 5.8, -3.5), oldL: tag(R, '读到旧值 v1', 'warn', 0.66, 6.5, Y + 5.7, 1.5) };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d)), bad = lt > T.cut + 0.3 && lt < T.heal + 0.8;
      K.fx.mood(0xff2244, bad ? 0.4 : 0.1);
      K.cam.set([lerp(4, 6, p), lerp(18, 16, p), lerp(32, 30, p)], [lerp(3.6, 4.2, p), 3.0, 0.2], 40);
      K.fx.dof(0.5, 0.3, 1.8); K.cam.shake(0.25 * pulse(lt, T.cut + 0.1, T.cut + 0.9, 0.15));
      const brk = P(lt, T.cut, T.cut + 0.5), heal = eOut(P(lt, T.heal, T.heal + 1.0));
      s.b12.flow(lt).draw(1);
      for (const b of [s.b13, s.b23]) { b.flow(lt).color(lt > T.cut && heal <= 0 ? PAL.red : PAL.cyan, 2.2).alpha(lt < T.cut ? 1 : heal > 0 ? heal : (1 - brk) * (0.6 + 0.4 * Math.sin(lt * 40))); }
      s.cut.forEach((c) => c.play(P(lt, T.cut, T.cut + 1.0)));
      s.cutL.show(pulse(lt, T.cut + 0.3, T.heal + 0.3, 0.3));
      // CP：落单的 C 把请求挡在外面；A、B 是多数派，继续收写
      const kc = lt - (T.rej - 1.0), hit = [8.6, Y - 0.4, 4.6];
      if (kc < 0 || lt > T.ap) s.r1.show(0);
      else { const q = kc < 1 ? mix([11, Y - 0.4, 7.4], hit, eIO(P(kc, 0, 1))) : arc(hit, [10.0, Y - 0.4, 5.6], eOut(P(kc, 1, 1.7)), 1.3); s.r1.at(q[0], q[1] + bob(kc, kc < 1 ? 1 : 0), q[2]).look(6.5, 1.5).tint(kc > 1 ? C.bad : C.req, 0.45).show(Math.min(eBack(P(kc, 0, 0.3)), 1 - P(lt, T.ap - 0.4, T.ap))); }
      const shk = pulse(lt, T.cp + 0.4, T.ap, 0.35); s.sh.visible = shk > 0.02; s.sh.scale.set(Math.max(0.01, shk), Math.max(0.01, shk * 0.9), Math.max(0.01, shk));
      s.rejL.show(pulse(lt, T.rej, T.ap, 0.25)); s.majL.show(pulse(lt, T.rej + 0.5, T.ap, 0.25));
      const kw0 = lt - (T.cp + 0.4); if (kw0 < 0 || lt > T.ap) s.w0.show(0); else s.w0.at(-4.6, Y - 0.4 + bob(kw0, kw0 < 1 ? 1 : 0), lerp(2, -0.8, eOut(P(kw0, 0, 1)))).look(-7.5, -3.5).tint(kw0 > 1 ? C.ok : C.wr, 0.4).show(Math.min(eBack(P(kw0, 0, 0.3)), 1 - P(lt, T.ap - 0.4, T.ap)));
      // AP：A 收写并同步给 B；C 照常应答，但还是旧值；网络恢复后补上
      const ka = lt - T.rw; if (ka < 0 || ka > 2.2) s.w.show(0); else s.w.at(lerp(-3.5, -5.4, eIO(P(ka, 0, 1))), Y - 0.4 + bob(ka, ka < 1 ? 1 : 0), lerp(1, -1.6, eIO(P(ka, 0, 1)))).look(-7.5, -3.5).tint(C.wr, 0.4).show(Math.min(eBack(P(ka, 0, 0.3)), 1 - P(ka, 1.6, 2.2)));
      const v = [lt > T.rw + 1.0, lt > T.rw + 1.9, lt > T.heal + 1.5];
      fly(s.pk[0], [-7.5, Y + 2, -3.5], [-7.5, Y + 2, 6], P(lt, T.rw + 1.0, T.rw + 1.9), 1.5);
      fly(s.pk[1], [-7.5, Y + 2, -3.5], [6.5, Y + 2, 1.5], P(lt, T.heal + 0.5, T.heal + 1.5), 3);
      const kr = lt - (T.old - 0.9); if (kr < 0 || lt > T.heal + 0.9) s.r2.show(0); else { const q = mix([11, Y - 0.4, 7.4], hit, eIO(P(kr, 0, 1))); s.r2.at(q[0], q[1] + bob(kr, kr < 1 ? 1 : 0), q[2]).look(6.5, 1.5).tint(kr > 1 ? PAL.amber : C.req, 0.45).show(Math.min(eBack(P(kr, 0, 0.3)), 1 - P(lt, T.heal + 0.5, T.heal + 0.9))); }
      s.oldL.show(pulse(lt, T.old + 0.1, T.heal + 0.7, 0.25));
      s.N.forEach((n, i) => { n.vl.set(v[i] ? 'v2' : 'v1', v[i] ? '#e6ffd6' : '#e0e1ff'); n.vl.show(1); n.s.fill(v[i] ? 0.7 : 0.4); n.s.color(i === 2 && lt > T.cp && lt < T.ap ? PAL.red : COLS[i]); n.nl.show(1); });
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d);
      H.card(1340, 350, 520, { tag: 'CP · 选一致性', title: '少数派拒绝服务', lines: [['以多数派协调为例，不是全停', H.COL.mute]], color: H.COL.red, a: inn(lt, T.rej) * o, size: 23 });
      H.card(1340, 512, 520, { tag: 'AP · 选可用性', title: '都照常读写，事后同步', lines: [['可能读到旧值，也可能改出冲突', H.COL.mute]], color: H.COL.amber, a: inn(lt, T.rw) * o, size: 23 });
      H.card(1340, 674, 520, { tag: 'CAP', title: '断网期间，二者只能保一个', lines: [['断网是前提，不是可选项', H.COL.mute]], color: H.COL.cyan, a: inn(lt, T.thm) * o, size: 23 });
    },
    cues: (K, s) => [[s.T.cut + 0.1, 'impact'], [s.T.rej, 'deny', 0.7], [s.T.rw + 1.0, 'pass', 0.6], [s.T.old + 0.1, 'tick', 0.6], [s.T.heal, 'rise', 0.7], [s.T.heal + 1.5, 'chime', 0.6]],
  },

  // ───────── 法定人数 ─────────
  quorum: {
    mood: 'action', stage: '做法 · 法定人数',
    build(K) {
      const st = replicaStage(K), R = K.root;
      const T = { N: K.say('N 是副本数', -0.2), W: K.say('W 是写要', -0.2), R: K.say('R 是读要', -0.2), n3: K.say('N 等于三', -0.2), w: K.say('写拿到 A 和 B', -0.3), r: K.say('读去问 B 和 C', -0.2), x: K.say('至少撞上一台', -0.2), cmp: K.say('比较版本', -0.2), f: K.say('这就是 W 加 R', -0.2) };
      return { st, T, wr: place(R, bit({ color: C.wr, scale: 1.15 })), rd: place(R, bit({ color: C.req, scale: 1.15 })), wp: cubes(R, 3, C.wr), ack: cubes(R, 2, PAL.lime), rq: cubes(R, 2, PAL.cyan), ra: cubes(R, 2, PAL.lime),
        cnt: tag(R, '', 'name', 0.68, -4.6, Y + 2.3, 7.0), ov: tag(R, '重合：手里有新值', 'ok', 0.66, REP[1][0], Y + 6.0, REP[1][1]), ret: tag(R, '', 'name', 0.68, 4.6, Y + 2.3, 7.0) };
    },
    update(s, lt, d, K) {
      const T = s.T, { st } = s; stageCam(K, eIO(P(lt, 0, d)));
      // 写：A、B 先确认，C 还在路上
      const t0 = T.w - 1.0, arr = [t0 + 0.8, t0 + 0.95, d + 5], slow = t0 + 0.9;
      client(s.wr, lt, -4.2, t0 - 1.1, T.r - 0.2, lt > t0 + 2.0 ? C.ok : C.wr);
      s.wp.forEach((q, i) => fly(q, cPos(), rPos(i), i < 2 ? P(lt, t0, arr[i]) : lt < slow ? P(lt, t0, slow) * 0.5 : 0.5 + 0.35 * P(lt, slow, d), 2.2));
      s.ack.forEach((q, i) => fly(q, rPos(i), cPos(), P(lt, arr[i] + 0.15, arr[i] + 0.95), 2.2));
      const n = (lt > arr[0] + 0.95 ? 1 : 0) + (lt > arr[1] + 0.95 ? 1 : 0);
      s.cnt.set(n >= 2 ? '写确认 2/2 ✓' : `写确认 ${n}/2`); restyle(s.cnt, n >= 2 ? 'ok' : 'name'); s.cnt.show(pulse(lt, t0, T.r - 0.1, 0.25));
      // 读：问 B、C，比较版本，挑新的
      const tq = T.r; client(s.rd, lt, 4.2, tq - 1.1, d + 1, lt > T.cmp + 1.2 ? C.ok : C.req);
      s.rq.forEach((q, j) => fly(q, cPos(), rPos(j + 1), P(lt, tq, tq + 0.8), 2.2));
      s.ra.forEach((q, j) => fly(q.tint(j ? PAL.amber : PAL.lime), rPos(j + 1), cPos(), P(lt, tq + 1.0, tq + 1.8), 2.2));
      const done = lt > T.cmp + 1.2; s.ret.set(done ? '返回 x = 1 ✓' : 'v2 比 v1 新'); restyle(s.ret, done ? 'ok' : 'name'); s.ret.show(inn(lt, T.cmp + 0.1));
      const wS = eOut(P(lt, arr[1] + 0.2, arr[1] + 0.6)), rS = eOut(P(lt, tq + 0.4, tq + 0.8)), xS = eOut(P(lt, T.x, T.x + 0.4));
      for (let i = 0; i < 3; i++) { const has = lt > arr[i]; st.rep(i, has ? 1 : 0, { on: inn(lt, T.N + i * 0.3), w: i < 2 ? wS : 0, r: i > 0 ? rS : 0, glow: i === 1 ? xS * (1 + 0.1 * Math.sin(lt * 6)) : 0, txt: has ? 'x = 1 · v2' : 'x = 0 · v1' }); }
      s.ov.show(xS);
      st.gw.open(Math.max(pulse(lt, t0 - 0.3, t0 + 0.5, 0.15), pulse(lt, tq - 0.3, tq + 0.5, 0.15)) * 0.8).lamp(n >= 2 ? PAL.lime : PAL.indigo); st.gl.show(1);
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d), a = inn(lt, T.N) * o;
      if (a <= 0) return;
      H.panel(1380, 330, 480, 260, { accent: H.COL.cyan, a });
      [['N', '= 3', '副本数', T.N, H.COL.ink], ['W', '= 2', '写要等的确认', T.W, H.COL.amber], ['R', '= 2', '读要等的回复', T.R, H.COL.cyan]].forEach(([k, v, t, at, c], i) => { const b = inn(lt, at) * a, y = 382 + i * 54; H.txt(k, 1406, y, { size: 34, weight: 800, f: H.MONO, color: c, a: b }); H.txt(v, 1436, y, { size: 34, weight: 800, f: H.MONO, color: c, a: inn(lt, T.n3 + i * 0.35) * o }); H.txt(t, 1560, y - 2, { size: 25, weight: 600, color: H.COL.mute, a: b }); });
      H.txt('橙圈 = 写到的  青圈 = 读到的', 1406, 560, { size: 22, weight: 600, color: H.COL.mute, a: inn(lt, T.w + 0.5) * o });
      const b = inn(lt, T.f) * o;
      if (b > 0) { H.panel(1380, 612, 480, 160, { accent: H.COL.amber, a: b }); H.txt('W + R > N', 1406, 678, { size: 46, weight: 800, f: H.MONO, color: H.COL.amber, a: b }); H.txt('2 + 2 − 3 = 1：至少重合一台', 1406, 736, { size: 24, weight: 600, a: b }); }
    },
    cues: (K, s) => [[s.T.w - 1.0, 'packet', 0.5], [s.T.w + 0.75, 'clink', 0.5], [s.T.w + 0.95, 'clink', 0.5], [s.T.r, 'packet', 0.5], [s.T.x, 'chime', 0.6], [s.T.cmp + 1.2, 'pass', 0.6]],
  },

  // ───────── 新做：四种 W / R 并排试 ─────────
  tune: {
    mood: 'action', stage: '调参 · W 和 R 取几', portrait: { view: { w: 1100 } },
    build(K) {
      const R = K.root; place(R, island({ r: 21, seed: 15, tiles: true }), 0, 0, -1);
      const CFG = [[3, 1, '读快，写怕坏', 'warn'], [1, 3, '写快，读怕坏', 'warn'], [2, 2, '坏一台，读写都能走', 'ok'], [1, 1, '最快，可能碰不上', 'bad']];
      const T = { slow: K.say('W 取三', 0), c: [K.say('W 取三', -0.2), K.say('W 取一、', -0.2), K.say('都取二', -0.2), K.say('都取一', -0.2)], d0: K.say('坏一台就写不成', -0.1), d1: K.say('换成读怕坏', -0.1), d2: K.say('坏一台，读写', -0.1), miss: K.say('可两边可能碰不上', -0.1), no: K.say('不保证读到最新', -0.1) };
      T.r0 = K.say('读得快', -0.5); T.w1 = K.say('写得快', -0.4);
      // 每个台子：ops = [时刻, 读/写, 目标副本, 需要几台]；dead = C 坏掉的时刻
      const OPS = [
        { dead: T.d0, ops: [[T.slow, 'w', [0, 1, 2], 3, 1.3], [T.r0, 'r', [0], 1], [T.d0 + 0.1, 'w', [0, 1, 2], 3]] },
        { dead: T.d1, ops: [[T.w1, 'w', [0], 1], [T.d1 + 0.1, 'r', [0, 1, 2], 3]] },
        { dead: T.d2, ops: [[T.d2 + 0.1, 'w', [0, 1], 2], [T.d2 + 0.9, 'r', [0, 1], 2]] },
        { dead: Infinity, ops: [[T.c[3] + 0.5, 'w', [0], 1], [T.miss - 0.2, 'r', [2], 1]] },
      ];
      const PX = [-13.2, -4.4, 4.4, 13.2];
      const S = CFG.map(([w, r, v, st], i) => {
        const x = PX[i], pad = place(R, slab(7.6, 8.0, PAL.indigo, 0.4), x, Y, 0);
        const si = [-2.3, 0, 2.3].map((dx, j) => { const s = place(R, silo({ r: 0.75, h: 1.9, color: COLS[j], layers: 2 }), x + dx, Y + 0.4, -1.8); return { s, x: x + dx, l: tag(R, ABC[j], 'info', 0.58, x + dx, Y + 3.2, -1.8, MONO), wr: place(R, ring(1.02, { color: C.wr, w: 0.1 }), x + dx, Y + 0.42, -1.8), rr: place(R, ring(1.2, { color: PAL.cyan, w: 0.1 }), x + dx, Y + 0.42, -1.8) }; });
        return { x, w, r, pad, si, st, ops: OPS[i].ops, dead: OPS[i].dead, at: i ? T.c[i] : 0.4,
          bw: place(R, bit({ color: C.wr, scale: 1.0 }), x - 1.9, Y + 0.4, 2.0), br: place(R, bit({ color: C.req, scale: 1.0 }), x + 1.9, Y + 0.4, 2.0),
          q: cubes(R, 8, PAL.cyan, 0.36), a: cubes(R, 8, PAL.lime, 0.36), boom: place(R, burst({ color: PAL.red, n: 18, size: 0.12, spread: 1.6, up: 1.8, seed: 5 + i }), x + 2.3, Y + 2, -1.8),
          nm: tag(R, `W = ${w}  R = ${r}`, 'name', 0.72, x, Y + 5.2, -1.8, MONO), vd: tag(R, v, st, 0.6, x, Y + 6.7, -1.8),
          lw: tag(R, '', 'name', 0.6, x - 1.9, Y + 0.3, 3.5), lr: tag(R, '', 'name', 0.6, x + 1.9, Y + 0.3, 3.5) };
      });
      return { T, S, PX, CFG, tall: K.U.PORTRAIT };
    },
    update(s, lt, d, K) {
      const T = s.T, X = s.PX, all = K.U.PORTRAIT ? inn(lt, T.no - 0.1, 0.4) : 0; // 竖屏：四台并排时只留短标签，结论放进信息卡
      const cam = camK(lt, [[0, [X[0] + 3, 11, 19], [X[0] + 4, 3.6, -0.5]], [T.c[1] - 0.4, [X[0] + 4, 11, 19], [X[0] + 4.5, 3.6, -0.5]], [T.c[1] + 0.8, [X[1], 11, 19], [X[1], 3.6, -0.5]], [T.c[2] - 0.3, [X[1] + 0.5, 11, 19], [X[1] + 0.3, 3.6, -0.5]], [T.c[2] + 0.8, [X[2], 11, 19], [X[2], 3.6, -0.5]], [T.c[3] - 0.3, [X[2] + 0.4, 11, 19], [X[2] + 0.4, 3.6, -0.5]], [T.c[3] + 0.8, [X[3] - 3, 11, 19], [X[3] - 4, 3.6, -0.5]], [T.no - 0.2, [X[3] - 3, 11, 19], [X[3] - 4, 3.6, -0.5]], [T.no + 1.4, [0, 16, 28], [0, 4.2, -0.5]], [d + 1, [0, 16, 27.5], [0, 4.2, -0.5]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.34, 1.6);
      s.S.forEach((o, i) => {
        const on = eOut(P(lt, o.at, o.at + 0.5)), dead = lt > o.dead, next = i < 3 ? T.c[i + 1] : Infinity, act = lt >= o.at && lt < next;
        o.pad.color(act || lt > T.no ? (o.st === 'ok' ? PAL.lime : o.st === 'bad' ? PAL.red : PAL.amber) : PAL.indigo, act ? 2.0 : lt > T.no ? 1.5 : 0.8);
        const cnt = { w: [0, o.w, 0], r: [0, o.r, 0] }, hitW = [0, 0, 0], hitR = [0, 0, 0]; let qi = 0;
        for (const [t0, kind, who, need, slow = 0] of o.ops) {
          const bx = o.x + (kind === 'w' ? -1.9 : 1.9), from = [bx, Y + 1.6, 1.4]; let got = 0, bad = 0;
          who.forEach((j) => {
            const to = [o.si[j].x, Y + 1.8, -0.9], ext = j === 2 ? slow : 0, isDead = j === 2 && t0 >= o.dead, t1 = t0 + 0.6 + ext, q = o.q[qi], a = o.a[qi]; qi++;
            fly(q.tint(isDead && lt > t0 + 0.45 ? PAL.red : kind === 'w' ? C.wr : PAL.cyan), from, to, P(lt, t0, t1), 1.4);
            if (isDead) { fly(a, to, from, 0); if (lt > t1) bad = 1; } else { fly(a, to, from, P(lt, t1 + 0.1, t1 + 0.7), 1.4); if (lt > t1 + 0.7) got++; if (lt > t1) (kind === 'w' ? hitW : hitR)[j] = 1; }
          });
          if (lt >= t0) cnt[kind] = [got, need, bad, 1];
        }
        for (; qi < 8; qi++) { o.q[qi].g.visible = false; o.a[qi].g.visible = false; }
        const put = (l, b, kind, zh, col) => { const [g, n, bad, started] = cnt[kind], ok = started && g >= n; l.set(started ? `${zh} ${g}/${n}${ok ? ' ✓' : bad ? ' ✕' : ''}` : `${zh}：等 ${n} 台`); restyle(l, ok ? 'ok' : bad ? 'bad' : 'name'); if (i === 3 && kind === 'r' && ok) { l.set('读到旧值'); restyle(l, 'warn'); } l.show(on * (1 - all)); b.at(b.g.position.x, Y + 0.4 + (ok ? Math.abs(Math.sin(lt * 4)) * 0.25 * (act ? 1 : 0) : 0), 2.0).face(Math.PI).tint(ok ? C.ok : bad ? C.bad : col, act ? 0.4 : 0.25).show(1); };
        put(o.lw, o.bw, 'w', '写', C.wr); put(o.lr, o.br, 'r', '读', C.req);
        const val = i === 3;
        o.si.forEach((e, j) => {
          const dd = j === 2 && dead; e.s.fill(dd ? 0.02 : hitW[j] ? 0.8 : 0.35).color(dd ? GONE : COLS[j], dd ? 0.7 : 1.4);
          e.l.set(dd ? '✕' : val ? (hitW[j] ? '新' : '旧') : ABC[j]); restyle(e.l, dd ? 'bad' : val && lt > T.c[3] + 0.9 ? (hitW[j] ? 'ok' : j === 2 && lt > T.miss ? 'bad' : 'info') : 'info'); e.l.show(on);
          e.wr.show(hitW[j] && !dd ? 1 : 0); e.rr.show(hitR[j] && !dd ? 1 : 0);
        });
        o.boom.play(P(lt, o.dead, o.dead + 0.9));
        const vis = lt < next + 0.2 || lt > T.no + 0.3 ? 1 : 0; o.nm.set(all > 0.5 ? `W${o.w} R${o.r}` : `W = ${o.w}  R = ${o.r}`); o.nm.show(on * vis); o.vd.show(vis * (1 - all) * inn(lt, [T.d0 + 0.8, T.d1 + 0.8, T.d2 + 1.6, T.miss + 0.8][i]));
      });
    },
    hud(s, lt, d, H) {
      if (!s.tall) return;
      const C4 = { ok: H.COL.lime, bad: H.COL.red, warn: H.COL.amber };
      H.card(1340, 400, 520, { title: '四种搭配', lines: s.CFG.map(([w, r, v, st]) => [`W${w} R${r}  ${v}`, C4[st]]), color: H.COL.cyan, a: inn(lt, s.T.no + 0.3) * fadeOut(lt, d), size: 23 });
    },
    cues: (K, s) => [...s.S.flatMap((o) => o.ops.map(([t]) => [t, 'packet', 0.4])), [s.T.d0, 'impact', 0.6], [s.T.d1, 'impact', 0.6], [s.T.d2, 'impact', 0.5], [s.T.d2 + 1.6, 'pass', 0.6], [s.T.miss + 0.8, 'deny', 0.6]],
  },

  // ───────── 首领：读回退 ─────────
  regress: {
    mood: 'action', stage: '问题 · 读回退',
    build(K) {
      const st = replicaStage(K), R = K.root;
      const T = { w: K.say('写 x 等于一', -0.3), half: K.say('还没凑够两个确认', -0.2), r1: K.say('读一问', -0.2), r2: K.say('接着读二', -0.1), zero: K.say('却只看到零', 0), both: K.say('两次读都等够了', -0.2), bad: K.say('数据却倒退了', -0.2), why: K.say('有交集', -0.2), un: K.say('已经写完的值', -0.2) };
      return { st, T, wp: cubes(R, 3, C.wr), q: cubes(R, 4, PAL.cyan), a: cubes(R, 4, PAL.lime), r1: place(R, bit({ scale: 1.1 })), r2: place(R, bit({ scale: 1.1 })),
        l1: tag(R, '读一 → 1', 'ok', 0.72, -4.4, Y + 2.3, 7.0, MONO), l2: tag(R, '读二 → 0 ✕', 'bad', 0.72, 4.4, Y + 2.3, 7.0, MONO), wl: tag(R, '写确认 1/2 · 未完成', 'warn', 0.62, 0, Y + 1.5, 6.6), un: tag(R, '没写完的值', 'warn', 0.62, REP[0][0] + 3.3, Y + 2.4, REP[0][1]),
        boom: place(R, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }), 4.2, Y + 2.4, 7.0) };
    },
    update(s, lt, d, K) {
      const T = s.T, { st } = s;
      K.fx.mood(0xff2244, 0.5 + 0.1 * Math.sin(lt * 2)); stageCam(K, eIO(P(lt, 0, d)));
      K.cam.shake(0.25 * pulse(lt, T.bad, T.bad + 1.0, 0.2)); K.fx.flash(1, 0.3, 0.35, 0.16 * pulse(lt, T.bad, T.bad + 0.5, 0.12));
      // 写只到 A；去 B、C 的两个包停在半空
      const tw = T.w + 0.2;
      s.wp.forEach((q, i) => { const k = i === 0 ? P(lt, tw, tw + 0.8) : lt < tw + 0.8 ? P(lt, tw, tw + 0.8) * 0.5 : 0.5; fly(q.tint(i === 0 || lt < tw + 1 ? C.wr : PAL.red), cPos(), rPos(i), k, 2.2); if (i > 0 && lt > tw + 1) q.g.visible = lt < T.r1 && Math.sin(lt * 14) > -0.4; });
      s.wl.show(pulse(lt, T.half, T.r2 - 0.1, 0.3));
      const R1 = T.r1 + 0.2, R2 = Math.min(T.r2 + 0.3, T.zero - 1.3);
      [[R1, [0, 1], s.r1, -4.2], [R2, [1, 2], s.r2, 4.2]].forEach(([t0, who, b, bx], j) => {
        const k = lt - (t0 - 1.0), done = lt > t0 + 1.6;
        if (k > 0) b.at(bx, Y + bob(k, k < 1 ? 1 : 0), lerp(12, 7.0, eOut(P(k, 0, 1)))).face(Math.PI).tint(done ? (j ? C.bad : C.ok) : C.req).show(1); else b.show(0);
        const near = [bx * 0.23, Y + 2.2, COORD[1] - 0.4];
        who.forEach((ri, m) => { fly(s.q[j * 2 + m], near, rPos(ri), P(lt, t0, t0 + 0.7), 2.2); fly(s.a[j * 2 + m].tint(ri === 0 ? PAL.lime : PAL.amber), rPos(ri), near, P(lt, t0 + 0.85, t0 + 1.55), 2.2); });
      });
      const w1 = pulse(lt, R1 + 0.3, R2 - 0.1, 0.3), w2 = eOut(P(lt, R2 + 0.3, R2 + 0.7)), un = inn(lt, T.why);
      const fl = lt > T.un ? 0.75 + 0.25 * Math.sin(lt * 9) : 1;
      for (let i = 0; i < 3; i++) st.rep(i, i === 0 && lt > tw + 0.8 ? 1 : 0, { on: i === 0 ? fl : 1, r: i === 0 ? w1 : i === 1 ? Math.max(w1, w2) : w2, w: i === 0 ? un : 0 });
      s.un.show(un);
      s.l1.show(inn(lt, R1 + 1.6, 0.3)); s.l2.show(inn(lt, R2 + 1.6, 0.3)); s.boom.play(P(lt, T.bad, T.bad + 1.1));
      st.gw.open(0).lamp(PAL.red); st.gl.show(1);
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d);
      H.card(1340, 400, 520, { tag: 'REGRESSION · 读回退', title: '先读到 1，又读到 0', lines: [['两次读都等够了 R = 2', H.COL.mute]], color: H.COL.red, a: inn(lt, T.bad) * o, size: 23 });
      H.card(1340, 570, 520, { tag: 'ROOT CAUSE · 为什么', title: '这次写还没写完', lines: [['交集只保证：碰到已写完的值', H.COL.ink], ['x = 1 只有 1 个确认，不算数', H.COL.amber]], color: H.COL.amber, a: inn(lt, T.why) * o, size: 23 });
    },
    cues: (K, s) => [[s.T.w + 0.2, 'packet', 0.5], [s.T.half, 'tick', 0.6], [s.T.r1 + 0.2, 'packet', 0.5], [s.T.r1 + 1.8, 'pass', 0.5], [s.T.r2 + 0.3, 'packet', 0.5], [s.T.bad, 'impact']],
  },

  // ───────── 反击：先写回，再返回 ─────────
  repair: {
    mood: 'action', stage: '解法 · 读修复',
    build(K) {
      const st = replicaStage(K), R = K.root;
      const T = { hit: K.say('解决办法是读修复', -0.2), see: K.say('读一看到新值', -0.1), wb: K.say('先写回 B', -0.1), two: K.say('凑够两台', -0.1), ret: K.say('再返回', 0), r2: K.say('接着读二', -0.2), any: K.say('不管问哪两台', -0.2), van: K.say('读不再倒退', -0.2), hole: K.say('但并发写', -0.2), o1: K.say('并发写谁先谁后', -0.1), o3: K.say('成员怎么变', -0.2), o2: K.say('还得靠完整的协议', -0.3), ne: K.say('W 加 R 大于 N', -0.2) };
      T.q1 = Math.max(1.5, T.see - 1.5);
      const step = (T.van - 0.4 - T.r2) / 3, PAIRS = [[1, 2], [0, 2], [0, 1]].map((w, i) => ({ w, t: T.r2 + i * step }));
      const PL = [[-8.0, 2.6, '并发写的顺序', T.o1], [-4.2, 7.3, '成员变化', T.o3], [4.4, 7.2, '没写完的写', T.o2]].map(([x, z, t, at]) => { const g = new THREE.Group(); place(R, g, x, Y, z); const c = mesh(new RoundedBoxGeometry(1.5, 1.5, 1.5, 3, 0.2), mat(0x3a3368, { rough: 0.4, clearcoat: 0.8 })); c.position.y = 0.75; g.add(c); const j = gem(PAL.amber, 0.5); j.g.position.y = 2.2; g.add(j.g); return { g, j, at, l: tag(R, t, 'warn', 0.6, x, Y + 2.9, z) }; });
      return { st, T, PAIRS, step, PL, r1: place(R, bit({ scale: 1.1 })), r2: place(R, bit({ scale: 1.1 })), q: cubes(R, 2, PAL.cyan), a: cubes(R, 2, PAL.lime), fix: cube(R, PAL.amber, 0.66), fa: cube(R, PAL.lime), q2: cubes(R, 6, PAL.cyan), a2: cubes(R, 6, PAL.lime),
        l1: tag(R, '', 'ok', 0.72, -4.4, Y + 2.3, 7.0, MONO), l2: tag(R, '', 'ok', 0.72, 4.4, Y + 2.3, 7.0, MONO), fl: tag(R, '写回 B', 'warn', 0.66, REP[1][0], Y + 6.0, REP[1][1]), two: tag(R, '两台都有新值 ✓', 'ok', 0.64, REP[1][0], Y + 6.0, REP[1][1]), boom: place(R, burst({ color: PAL.lime, n: 34, spread: 4, up: 3.5 }), 0, Y + 3, 1) };
    },
    update(s, lt, d, K) {
      const T = s.T, { st } = s, won = P(lt, T.van, T.van + 1.5);
      K.fx.mood(0xff2244, 0.45 * (1 - won)); stageCam(K, eIO(P(lt, 0, d)));
      K.fx.flash(0.6, 0.8, 1, 0.3 * pulse(lt, T.hit - 0.1, T.hit + 0.7, 0.2));
      // 读一：看到 A 新 B 旧 → 先写回 B → 再返回
      const near = [-0.96, Y + 2.2, COORD[1] - 0.4], t0 = T.q1;
      const k1 = lt - (t0 - 1.0); if (k1 > 0 && lt < T.hole) s.r1.at(-4.2, Y + bob(k1, k1 < 1 ? 1 : 0), lerp(12, 7.0, eOut(P(k1, 0, 1)))).face(Math.PI).tint(lt > T.ret ? C.ok : C.req).show(1 - P(lt, T.hole - 0.4, T.hole)); else s.r1.show(0);
      [0, 1].forEach((i) => { fly(s.q[i], near, rPos(i), P(lt, t0, t0 + 0.65), 2.2); fly(s.a[i].tint(i ? PAL.amber : PAL.lime), rPos(i), near, P(lt, t0 + 0.75, t0 + 1.4), 2.2); });
      const tb = T.wb, has = lt > tb + 0.7;
      fly(s.fix, cPos(), rPos(1, 2.8), P(lt, tb, tb + 0.7), 2.4); fly(s.fa, rPos(1), cPos(), P(lt, tb + 0.8, tb + 1.4), 2.2);
      s.fl.show(pulse(lt, tb - 0.1, tb + 0.8, 0.2)); s.two.show(pulse(lt, tb + 0.9, T.r2 + 0.2, 0.25));
      const back = lt > T.ret; s.l1.set(back ? '读一 → 1 ✓' : '先别返回'); restyle(s.l1, back ? 'ok' : 'warn'); s.l1.show(pulse(lt, t0 + 1.4, T.hole, 0.25));
      // 读二：三种组合挨个试，都碰得到新值
      const rr = [0, 0, 0]; let hit = null;
      s.PAIRS.forEach(({ w, t }, j) => { const n2 = [0.96, Y + 2.2, COORD[1] - 0.4], u = Math.min(0.6, s.step * 0.42); w.forEach((ri, m) => { fly(s.q2[j * 2 + m], n2, rPos(ri), P(lt, t, t + u), 2.2); fly(s.a2[j * 2 + m].tint(ri === 2 ? PAL.amber : PAL.lime), rPos(ri), n2, P(lt, t + u, t + 2 * u), 2.2); rr[ri] = Math.max(rr[ri], pulse(lt, t + 0.1, t + s.step, 0.15)); }); if (lt > t + 2 * u) hit = w; });
      const k2 = lt - (T.r2 - 0.9); if (k2 > 0 && lt < T.hole) s.r2.at(4.2, Y + bob(k2, k2 < 1 ? 1 : 0), lerp(12, 7.0, eOut(P(k2, 0, 0.9)))).face(Math.PI).tint(hit ? C.ok : C.req).show(1 - P(lt, T.hole - 0.4, T.hole)); else s.r2.show(0);
      s.l2.set(hit ? `${ABC[hit[0]]}+${ABC[hit[1]]} → 1 ✓` : ''); s.l2.show(hit ? 1 - P(lt, T.hole - 0.3, T.hole) : 0);
      for (let i = 0; i < 3; i++) st.rep(i, i === 0 || (i === 1 && has) ? 1 : 0, { r: lt < T.r2 ? (i < 2 ? pulse(lt, t0 + 0.2, T.r2, 0.25) : 0) : rr[i], glow: i < 2 ? 0.9 * pulse(lt, T.van, T.hole + 0.5, 0.3) : 0 });
      s.boom.play(P(lt, T.van, T.van + 1.2));
      // 一个洞补上了，还有别的
      s.PL.forEach((o) => { const k = eBack(P(lt, o.at, o.at + 0.5)); o.g.visible = k > 0.01; o.g.scale.setScalar(Math.max(0.01, k * 0.75)); o.j.show(1); o.j.g.rotation.y = lt; o.l.show(inn(lt, o.at + 0.2)); });
      st.gw.open(0).lamp(back ? PAL.lime : PAL.amber); st.gl.show(1);
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d), a = pulse(lt, T.hit - 0.1, T.hit + 1.0, 0.2);
      if (a > 0) { H.x.save(); H.x.globalAlpha = a; for (let i = 0; i < 18; i++) { H.x.fillStyle = `rgba(160,220,255,${0.05 + rnd(i + Math.floor(lt * 20)) * 0.08})`; H.x.fillRect(0, rnd(i * 3 + Math.floor(lt * 30)) * 1080, 1920, 2 + rnd(i) * 6); } H.x.restore(); H.txt('↺ 换个做法，再来一遍', 960, 560, { size: 64, weight: 800, align: 'center', color: '#bfe8ff', a, glow: 24 }); }
      H.card(1340, 400, 520, { tag: 'READ REPAIR · 读修复', title: '先写回，再返回', lines: [['新值至少落到两台，才告诉读者', H.COL.ink], ['代价：这次读多等一轮写', H.COL.mute]], color: H.COL.lime, a: inn(lt, T.wb + 0.4) * o, size: 23 });
      H.card(1340, 612, 520, { tag: 'NOT ENOUGH · 光有不等式不够', title: 'W + R > N ≠ 线性一致', lines: [['它只是协议的一部分', H.COL.mute]], color: H.COL.amber, a: inn(lt, T.ne) * o, size: 23 });
    },
    cues: (K, s) => [[s.T.hit, 'rewind'], [s.T.q1, 'packet', 0.5], [s.T.wb, 'shield', 0.7], [s.T.ret, 'pass', 0.6], ...s.PAIRS.map((p) => [p.t + 0.9, 'tick', 0.5]), [s.T.o1, 'pop', 0.5], [s.T.o2, 'pop', 0.5], [s.T.o3, 'pop', 0.5]],
  },

  // ───────── 向量时钟：版本分叉 ─────────
  vclock: {
    mood: 'action', stage: '版本分叉 · 向量时钟',
    build(K) {
      const R = K.root; place(R, island({ r: 15, seed: 17, tiles: true }), 0, 0, 0);
      const SX = 8.6, sv = [-SX, SX].map((x, i) => place(R, silo({ r: 1.7, h: 4.0, color: COLS[i] }), x, Y, -5));
      const sl = [-SX, SX].map((x, i) => tag(R, '副本 ' + ABC[i], 'name', 0.68, x, Y + 5.6, -5));
      const link = beam([[-SX, Y + 4, -5], [0, Y + 5.4, -5.5], [SX, Y + 4, -5]], { color: PAL.cyan, r: 0.08, k: 2.2, dash: 16 }); R.add(link.g);
      const zap = beam([[-2.6, Y + 1.4, 1], [-1, Y + 2.4, 1.4], [0, Y + 1.2, 0.8], [1, Y + 2.4, 1.4], [2.6, Y + 1.4, 1]], { color: PAL.red, r: 0.08, k: 3, dash: 10 }); R.add(zap.g);
      const plus = [0, 1].map(() => place(R, label('+1', { size: 0.8, color: '#1a1206', bg: 'rgba(255,192,77,0.95)', border: PAL.amber, font: MONO })));
      const T = { cut: K.say('断网时', -0.2), t0: K.say('姓名原来是', -0.2), a: K.say('A 改成张明', -0.2), b: K.say('B 同时改成李敏', -0.2), heal: K.say('网络恢复', -0.2), who: K.say('该信谁', -0.2), vc: K.say('给每个版本带上', -0.1), rule: K.say('哪台改', -0.1), fa: K.say('一份是 A 二', -0.2), fb: K.say('另一份是', -0.2) };
      return { sv, sl, link, zap, plus, T, cutFx: place(R, burst({ color: PAL.red, n: 26, spread: 2.5, up: 2 }), 0, Y + 5.4, -5.5), v0: version(R, '张敏'), v: [version(R, '张敏'), version(R, '张敏')], w: [0, 1].map(() => place(R, bit({ color: C.wr }))), qm: tag(R, '信哪一份？', 'bad', 0.8, 0, Y + 4.4, 0.6) };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d)), push = eIO(P(lt, T.heal, T.who + 0.8));
      K.fx.mood(0xff2244, lt > T.cut && lt < T.heal ? 0.25 : 0);
      K.cam.set([lerp(1, 2.4, p), lerp(13, 10.5, push), lerp(27, 20, push)], [lerp(1.0, 2.4, push), lerp(3.4, 3.0, push), lerp(-1, -0.4, push)], 40); K.fx.dof(0.5, 0.3, 1.8);
      const cutK = P(lt, T.cut, T.cut + 0.5), heal = eOut(P(lt, T.heal, T.heal + 0.8));
      s.link.flow(lt).color(lt > T.cut && heal <= 0 ? PAL.red : PAL.cyan, 2.2).alpha(lt < T.cut ? 1 : heal > 0 ? heal : (1 - cutK) * (0.5 + 0.5 * Math.sin(lt * 40)));
      s.cutFx.play(P(lt, T.cut, T.cut + 1.0));
      const split = eIO(P(lt, T.cut + 0.2, T.cut + 1.4)), vk = eOut(P(lt, T.vc + 0.2, T.vc + 1.0));
      s.v0.g.position.set(0, Y, -1); s.v0.set(1, 1, '张敏', '#ffffff', 0).show(lt < T.cut + 0.2 ? eBack(P(lt, 0.2, 0.7)) : 0); s.v0.rim(PAL.cyan);
      [0, 1].forEach((i) => {
        const sg = i ? 1 : -1, v = s.v[i], te = i ? T.b : T.a, ed = lt > te + 0.7, ti = T.rule + 0.5 + i * 0.5, inc = eOut(P(lt, ti, ti + 0.5));
        v.g.position.set(sg * lerp(lerp(0, 6.4, split), 3.4, push), Y, lerp(lerp(-1, 0.5, split), 0.6, push));
        v.set(1 + (i ? 0 : inc), 1 + (i ? inc : 0), ed ? (i ? '李敏' : '张明') : '张敏', ed ? (i ? '#dcdcff' : '#cff6ff') : '#ffffff', vk).show(lt > T.cut + 0.2 ? 1 : 0);
        v.rim(lt > T.who && lt < T.vc ? PAL.red : COLS[i]); v.glowBar(i, 1.2 * pulse(lt, ti, ti + 1.2, 0.3) + 0.9 * pulse(lt, i ? T.fb : T.fa, (i ? T.fb : T.fa) + 1.6, 0.3)).glowBar(1 - i, 0);
        const k = lt - te; if (k < 0 || k > 2.2) s.w[i].show(0); else s.w[i].at(sg * 6.4, Y + bob(k, k < 0.8 ? 1 : 0), lerp(8, 2.6, eOut(P(k, 0, 0.8)))).face(Math.PI).tint(C.wr).show(1 - P(k, 1.6, 2.2));
        s.plus[i].g.position.set(v.g.position.x + sg * 0.75, Y + 3.4 + inc * 0.5, 1.6); s.plus[i].show(pulse(lt, ti - 0.1, ti + 1.1, 0.2));
        s.sv[i].fill(0.5); s.sl[i].show(1 - P(push, 0.2, 0.5));
      });
      s.zap.flow(lt * 6).draw(eOut(P(lt, T.who, T.who + 0.4))).alpha(pulse(lt, T.who, T.vc + 0.4, 0.2) * (0.6 + 0.4 * Math.sin(lt * 30)));
      s.qm.show(pulse(lt, T.who, T.vc + 0.2, 0.2));
    },
    hud(s, lt, d, H) {
      H.card(1340, 620, 520, { tag: 'VECTOR CLOCK · 向量时钟', title: '哪台改，就给自己那项加一', lines: [['D([A, 计数], [B, 计数])', H.COL.mute]], color: H.COL.amber, a: inn(lt, s.T.rule) * fadeOut(lt, d), size: 23 });
    },
    cues: (K, s) => [[s.T.cut, 'impact', 0.7], [s.T.a + 0.7, 'select', 0.6], [s.T.b + 0.7, 'select', 0.6], [s.T.heal, 'chime', 0.5], [s.T.who, 'deny', 0.6], [s.T.rule + 0.5, 'coin', 0.6], [s.T.rule + 1.0, 'coin', 0.6]],
  },

  // ───────── 比较与合并 ─────────
  merge: {
    mood: 'action', stage: '比较版本 · 发现冲突', portrait: { view: { w: 1180, cx: 565 } },
    build(K) {
      const R = K.root; place(R, island({ r: 15, seed: 17, tiles: true }), 0, 0, 0);
      const bm = (x0, c) => { const b = beam([[x0, Y + 1.5, 0.6], [x0 * 0.45 + 0.2, Y + 3.5, 2.4], [0.4, Y + 1.5, 3.4]], { color: c, r: 0.07, k: 2, dash: 12 }); R.add(b.g); return b; };
      const T = { anc: K.say('一个版本每一项', -0.1), cov: K.say('放心覆盖', -0.1), sib: K.say('这两份互有大小', -0.1), keep: K.say('都先留着', -0.1), no: K.say('向量时钟只发现冲突', -0.1), user: K.say('让用户来定', -0.1), pick: K.say('选定张明', -0.1), max: K.say('先取每项最大值', -0.1), inc: K.say('再由 A 加一', -0.1), win: K.say('得到 A 三', 0.2) };
      return { T, anc: version(R, '张敏'), vA: version(R, '张明'), vB: version(R, '李敏'), vM: version(R, '张明'), beams: [bm(-3.4, COLS[0]), bm(3.4, COLS[1])], user: place(R, bit({ color: C.ok, scale: 1.25 })), fx: place(R, burst({ color: PAL.lime, n: 34, spread: 3, up: 3 }), 0.4, Y + 2, 3.4),
        ancL: tag(R, '每项都 ≤ → 祖先，可覆盖', 'ok', 0.62, -5.8, Y + 0.2, 3.4), cmpA: tag(R, 'A：2 > 1', 'name', 0.62, -3.4, Y + 4.7, 3.0, MONO), cmpB: tag(R, 'B：1 < 2', 'name', 0.62, 3.4, Y + 4.7, 3.0, MONO), conf: tag(R, '并发冲突：都留着', 'bad', 0.74, 0, Y + 6.4, 0.6), pick: tag(R, '选定：张明', 'ok', 0.65, -3.4, Y + 0.2, 5.6) };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 1, p), lerp(10, 11, p), lerp(17, 18.5, p)], [lerp(1.0, 1.8, p), 2.6, -1.4], 41); K.fx.dof(0.5, 0.3, 1.8);
      const ancK = 1 - P(lt, T.cov + 0.3, T.cov + 1.0);
      s.anc.g.position.set(-8.2, Y, 0.6); s.anc.set(1, 1, '张敏').rim(PAL.lime).show(lt > 0.3 ? eBack(P(lt, 0.3, 0.8)) * ancK : 0);
      s.ancL.show(pulse(lt, T.anc + 0.5, T.sib - 0.1, 0.3));
      const pk = P(lt, T.pick, T.pick + 0.6), sib = lt > T.sib, gl = pulse(lt, T.sib, T.no, 0.3), done = eOut(P(lt, T.win, T.win + 0.6));
      s.vA.g.position.set(-3.4, Y, 0.6); s.vA.set(2, 1, '张明', '#cff6ff').rim(pk > 0 ? PAL.lime : sib ? PAL.red : COLS[0]).show(1 - 0.35 * P(lt, T.max, T.max + 0.6) - 0.1 * done).glowBar(0, 1.2 * gl).glowBar(1, 0);
      s.vB.g.position.set(3.4, Y, 0.6); s.vB.set(1, 2, '李敏', '#dcdcff').rim(sib && pk === 0 ? PAL.red : COLS[1]).show(1 - 0.45 * pk).glowBar(1, 1.2 * gl).glowBar(0, 0);
      s.cmpA.show(pulse(lt, T.sib, T.user, 0.3)); s.cmpB.show(pulse(lt, T.sib + 0.3, T.user, 0.3)); s.conf.show(pulse(lt, T.keep - 0.7, T.user + 0.3, 0.3));
      const ku = lt - T.user; if (ku < 0) s.user.show(0); else s.user.at(-3.4, Y + bob(ku, ku < 1 ? 1 : 0), lerp(9, 3.4, eOut(P(ku, 0, 1)))).face(Math.PI).tint(C.ok, 0.4).show(1 - P(lt, T.max, T.max + 0.4));
      s.pick.show(pulse(lt, T.pick, T.max + 0.3, 0.2));
      const inc = eOut(P(lt, T.inc + 0.3, T.inc + 0.9));
      s.beams.forEach((b) => b.flow(lt * 2).draw(pulse(lt, T.max - 0.2, T.inc + 0.6, 0.3)));
      s.vM.g.position.set(0.8, Y, 4.0); s.vM.set(2 + inc, 2, '张明', '#e6ffd6').rim(lt > T.win ? PAL.lime : PAL.amber, 2).show(eBack(P(lt, T.max, T.max + 0.6))).glowBar(0, 1.3 * pulse(lt, T.inc + 0.3, T.inc + 1.8, 0.3)).glowBar(1, 0);
      s.fx.play(P(lt, T.win, T.win + 1.2));
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d);
      H.card(1340, 330, 520, { tag: 'DETECT, NOT DECIDE · 只发现，不裁决', title: '向量时钟能做什么', lines: [['✓ 发现并发冲突', H.COL.lime], ['✕ 替你选出正确姓名', H.COL.red]], color: H.COL.amber, a: inn(lt, T.no) * (1 - inn(lt, T.max - 0.4, 0.3)), size: 24 });
      const b = inn(lt, T.max - 0.1) * o;
      if (b > 0) {
        H.panel(1340, 330, 520, 200, { accent: H.COL.lime, a: b });
        H.txt('合并', 1366, 372, { size: 20, weight: 800, f: H.DISP, color: H.COL.lime, ls: 4, a: b });
        H.txt('每项取最大：A2 B2', 1366, 430, { size: 31, weight: 700, a: b });
        H.txt('A 再加一：A3 B2', 1366, 490, { size: 31, weight: 700, color: H.COL.lime, a: inn(lt, T.inc) * o });
      }
    },
    cues: (K, s) => [[s.T.cov + 0.3, 'pop', 0.5], [s.T.sib, 'clink', 0.6], [s.T.keep, 'deny', 0.5], [s.T.pick, 'select', 0.7], [s.T.max, 'rise', 0.6], [s.T.inc + 0.3, 'coin', 0.7], [s.T.win, 'pass', 0.7]],
  },

  // ───────── 默克尔树：反熵 ─────────
  merkle: {
    mood: 'calm', stage: '后台对账 · 默克尔树',
    build(K) {
      const R = K.root; place(R, island({ r: 16, seed: 29, tiles: true }), 0, 0, 0);
      const H1 = { leaf: ['7a1', 'c42', '9e0', '51b'], mid: ['d3f', '08a'], root: 'e6c' }, H2 = { leaf: ['7a1', 'c42', '9e0', '2f7'], mid: ['d3f', 'b19'], root: '4d2' };
      const mk = (xc, hs, name, col) => {
        const lx = [-3.9, -1.3, 1.3, 3.9].map((x) => xc + x), mx = [xc - 2.6, xc + 2.6];
        const L = (s, x, y) => place(R, label(s, { size: 0.52, color: '#ffffff', font: MONO }), x, y, 1.2);
        const e = (a, b) => { const g = beam([a, b], { color: col, r: 0.04, k: 1.6, dash: 6 }); R.add(g.g); return g; };
        return {
          hs, col,
          buckets: lx.map((x) => ({ g: place(R, slab(2.1, 2.1, col, 0.4), x, Y, 1.2), cs: [0, 1, 2].map((k) => place(R, block(col, 0.42), x - 0.5 + k * 0.5, Y + 0.6, 1.2 + (k % 2 ? 0.3 : -0.3))) })),
          bl: lx.map((x, i) => { const l = tag(R, `桶 ${i + 1}`, 'info', 0.52, x, Y + 0.3, 3.0); l.L.bg = null; return l; }),
          leaf: lx.map((x) => place(R, gem(col, 0.45), x, Y + 2.6, 1.2)), mid: mx.map((x) => place(R, gem(col, 0.55), x, Y + 4.8, 1.2)), root: place(R, gem(col, 0.7), xc, Y + 7.0, 1.2),
          leafL: lx.map((x, i) => L(hs.leaf[i], x, Y + 3.5)), midL: mx.map((x, i) => L(hs.mid[i], x + 1.1, Y + 4.8)), rootL: L(hs.root, xc + 1.3, Y + 7.0),
          edges: [...lx.map((x) => e([x, Y + 0.8, 1.2], [x, Y + 2.3, 1.2])), ...lx.map((x, i) => e([x, Y + 2.9, 1.2], [mx[i >> 1], Y + 4.5, 1.2])), ...mx.map((x) => e([x, Y + 5.1, 1.2], [xc, Y + 6.7, 1.2]))],
          nl: tag(R, name, 'name', 0.68, xc, Y + 0.1, 5.0),
        };
      };
      const rootLink = beam([[-5.6, Y + 7.0, 1.2], [0, Y + 8.4, 1.2], [5.6, Y + 7.0, 1.2]], { color: PAL.amber, r: 0.07, k: 2.2, dash: 14 }); R.add(rootLink.g);
      const T = { old: K.say('很久没人读', -0.2), full: K.say('全量比对太贵', -0.1), bk: K.say('把键分成桶', -0.2), h: K.say('每个桶算一个哈希', -0.2), m: K.say('逐层合并', -0.2), r: K.say('直到根', -0.2), c: K.say('先比根', -0.1), d: K.say('就逐层往下比', -0.1), f: K.say('找到不一样的桶', -0.1), s: K.say('只同步它', -0.1) };
      return { t: [mk(-6.4, H1, '副本 A', COLS[0]), mk(6.4, H2, '副本 C', COLS[2])], rootLink, T, sync: cube(R, PAL.lime, 0.6), all: cubes(R, 12, PAL.amber, 0.36), allL: tag(R, '全量比对：一样的也要传', 'bad', 0.66, 0, Y + 4.6, 1.2), verdict: tag(R, '', 'bad', 0.7, 0, Y + 9.0, 1.2), stale: tag(R, '旧值：很久没人读', 'warn', 0.62, 6.4 + 3.4, Y + 2.6, 1.2) };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d)), synced = lt > T.s + 1.0;
      const up = eIO(P(lt, T.h - 1.2, T.m)), cs = [[lerp(1, 0, p), 10, lerp(23, 22, P(lt, 0, T.h))], [0.3, 1.8, 1.2]];
      K.cam.set(mix(cs[0], [lerp(0, 4.0, p), 11, 30.5], up), mix(cs[1], [lerp(1.6, 3.8, p), 3.8, 1], up), 40); K.fx.dof(0.5, 0.32, 1.6);
      const cR = lt > T.c + 0.3, cM = lt > T.d + 0.2, cL = lt > T.d + 1.2, bkG = pulse(lt, T.bk, T.h, 0.3);
      s.t.forEach((t, ti) => {
        const c2 = (on, df) => (on ? (df && !synced ? PAL.red : PAL.lime) : t.col), cs2 = (on, df) => (on ? (df && !synced ? '#ffb3bd' : '#e6ffd6') : '#ffffff');
        t.buckets.forEach((b, i) => {
          b.g.show(eBack(P(lt, 0.4 + i * 0.1, 0.9 + i * 0.1))); b.g.color(c2(cL && i === 3, true), cL && i === 3 ? 2.2 : 1.0 + bkG);
          b.cs.forEach((c, k) => { const st = ti === 1 && i === 3 && k === 1; c.show(eBack(P(lt, 0.6 + i * 0.1 + k * 0.08, 1.0 + i * 0.1 + k * 0.08))).color(st && !synced ? (cL ? PAL.red : PAL.amber) : t.col, st && !synced ? 0.8 : 0.35); });
        });
        t.bl.forEach((l) => l.show(inn(lt, T.bk)));
        t.leaf.forEach((g, i) => g.show(eBack(P(lt, T.h + i * 0.12, T.h + 0.4 + i * 0.12))).color(c2(cL && i >= 2, i === 3)));
        t.leafL.forEach((l, i) => { l.set(ti && i === 3 && synced ? '51b' : t.hs.leaf[i], cs2(cL && i >= 2, i === 3)); l.show(inn(lt, T.h + 0.3 + i * 0.12, 0.3)); });
        t.mid.forEach((g, i) => g.show(eBack(P(lt, T.m + i * 0.15, T.m + 0.4 + i * 0.15))).color(c2(cM, i === 1)));
        t.midL.forEach((l, i) => { l.set(ti && i === 1 && synced ? '08a' : t.hs.mid[i], cs2(cM, i === 1)); l.show(inn(lt, T.m + 0.3 + i * 0.15, 0.3)); });
        t.root.show(eBack(P(lt, T.r, T.r + 0.5))).color(c2(cR, true)); t.root.g.rotation.y = lt * 0.8;
        t.rootL.set(ti && synced ? 'e6c' : t.hs.root, cs2(cR, true)); t.rootL.show(inn(lt, T.r + 0.3, 0.3));
        t.edges.forEach((e, k) => { const a = k < 4 ? T.h : k < 8 ? T.m : T.r; e.flow(lt).draw(eOut(P(lt, a - 0.2, a + 0.4))); });
        t.nl.show(inn(lt, 0.8));
      });
      s.all.forEach((q, k) => { const i = k >> 2, j = k % 4, t = T.full + j * 0.12 + i * 0.22; fly(q, [-6.4 - 3.9 + j * 2.6, Y + 1.0, 1.2], [6.4 - 3.9 + j * 2.6, Y + 1.0, 1.2], P(lt, t, t + 1.1), 3); });
      s.allL.show(pulse(lt, T.full, T.bk - 0.2, 0.25));
      s.stale.show(pulse(lt, T.old, T.full + 0.1, 0.3));
      s.rootLink.flow(lt * 2).draw(pulse(lt, T.c - 0.2, T.d + 0.4, 0.3));
      s.verdict.set(synced ? '根相同 ✓ 收工' : '根不同 → 往下比'); restyle(s.verdict, synced ? 'ok' : 'bad'); s.verdict.show(synced ? inn(lt, T.s + 1.0, 0.3) : pulse(lt, T.c + 0.3, T.f, 0.25));
      fly(s.sync, [-6.4 + 3.9, Y + 1.2, 1.2], [6.4 + 3.9, Y + 1.2, 1.2], P(lt, T.s - 0.1, T.s + 1.0), 4);
    },
    hud(s, lt, d, H) {
      H.card(1340, 330, 520, { tag: 'ANTI-ENTROPY · 反熵', title: '只传有差异的桶', lines: [['值也要算进哈希（哈希值为示意）', H.COL.mute], ['哪份算新，仍由版本决定', H.COL.mute]], color: H.COL.lime, a: inn(lt, s.T.f) * fadeOut(lt, d), size: 23 });
    },
    cues: (K, s) => [[0.5, 'pop', 0.5], [s.T.old, 'tick', 0.5], [s.T.h, 'tick', 0.5], [s.T.m, 'tick', 0.5], [s.T.r, 'chime', 0.5], [s.T.c + 0.3, 'deny', 0.6], [s.T.d + 1.2, 'select', 0.6], [s.T.s, 'packet', 0.7], [s.T.s + 1.0, 'pass', 0.6]],
  },

  // ───────── 新做：按操作选一致性 ─────────
  choose: {
    mood: 'calm', stage: '取舍 · 按操作选', portrait: { view: { w: 1080, cx: 510 } },
    build(K) {
      const R = K.root; place(R, island({ r: 18, seed: 33, tiles: true }), 0, 0, -1);
      const XC = [-8.2, 8.2], side = XC.map((x, i) => ({ x, pad: place(R, slab(12.4, 9.0, i ? PAL.cyan : PAL.amber, 0.4), x, Y, -2), rs: [-1.0, 1.9, 4.8].map((dx, j) => ({ x: x + dx, s: place(R, silo({ r: 0.85, h: 2.2, color: COLS[j], layers: 2 }), x + dx, Y + 0.4, -1.2), l: place(R, label('', { size: 0.6, color: '#e0e1ff', border: COLS[j], font: MONO }), x + dx, Y + 3.8, -1.2) })) }));
      const vl = place(R, vault({ s: 0.5 }), XC[0] - 4.0, Y + 0.4, -2.4), ph = place(R, phone(), XC[1] - 4.2, Y + 0.4, -2.0);
      const T = { bal: K.say('扣余额', -0.4), over: K.say('读到旧值', 0), str: K.say('选强一致', 0.1), wait: K.say('代价是多等几台', -0.2), err: K.say('断网时宁可报错', -0.2), like: K.say('点赞数', -0.3), late: K.say('晚几秒没关系', -0.2), ev: K.say('选最终一致', -0.2), conv: K.say('副本早晚会对齐', -0.6), fast: K.say('又快又不断线', -0.2), lab: K.say('别给整个系统', -0.2), each: K.say('要逐个操作来选', -0.5) };
      const CH = [['扣余额', 0, -2.2], ['订单状态', 0, 2.2], ['点赞数', 1, -2.2], ['好友位置', 1, 2.2]].map(([t, sd, dx], i) => ({ c: place(R, chip(t, sd ? PAL.cyan : PAL.amber, 4.4, 1.6)), from: [-7.2 + i * 4.8, Y + 0.2, 7.6], to: [XC[sd] + dx * 1.2, Y + 0.45, 1.3], i }));
      return { side, vl, ph, T, CH, pay: place(R, bit({ color: C.wr, scale: 1.1 })), fan: Array.from({ length: 3 }, () => place(R, bit({ scale: 1.0 }))), q: cubes(R, 4, PAL.cyan, 0.4), lq: cubes(R, 6, PAL.cyan, 0.36), cut: place(R, burst({ color: PAL.red, n: 18, spread: 1.8, up: 1.8 }), XC[0] + 3.4, Y + 2, -1.2),
        res: tag(R, '', 'bad', 0.64, XC[0], Y + 6.4, -1.2), sum: tag(R, '', 'ok', 0.64, XC[1], Y + 6.4, -1.2), hd: [tag(R, '强一致', 'warn', 0.76, XC[0], Y + 0.4, 4.0), tag(R, '最终一致', 'name', 0.76, XC[1], Y + 0.4, 4.0)] };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-3, 15, 28], [0, 2, -1]], [T.bal - 0.2, [-4, 14, 26], [-2, 2, -1]], [T.bal + 1.0, [-6.4, 11.5, 19], [-5.2, 2.2, -1.2]], [T.like - 0.4, [-6, 11.5, 19], [-5, 2.2, -1.2]], [T.like + 0.8, [8.4, 11.5, 19.5], [9.6, 2.2, -1.2]], [T.lab - 0.2, [8.2, 11.5, 19.5], [9.5, 2.2, -1.2]], [T.lab + 1.0, [0, 18.5, 21], [0, 3.2, 0.2]], [d + 1, [0, 18.5, 20.6], [0, 3.2, 0.2]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.32, 1.7);
      // 左：余额 100，扣 80 后只剩 20；C 还是旧的 100
      const L = s.side[0], cutOff = lt > T.err && lt < T.lab, t1 = T.bal - 0.4, t2 = T.str + 0.1;
      const strong = lt > T.str;
      L.rs.forEach((r, j) => { const stale = j === 2 && lt < T.lab, dd = j > 0 && cutOff; r.s.fill(stale ? 0.85 : 0.25).color(dd ? PAL.red : COLS[j], 2.0); r.l.set(dd ? '失联' : stale ? '100' : '20', dd ? '#ffd1d6' : stale ? '#ffe9c2' : '#e0e1ff'); r.l.show(inn(lt, 0.6)); });
      const bp = [L.x + 4.8, Y + 0.4, 2.0], bl = [L.x + 0.45, Y + 0.4, 2.0]; const pos = mix(bp, bl, eIO(P(lt, T.str - 0.1, T.str + 0.5)));
      const over = lt > T.over + 0.2 && !strong, refuse = lt > t2 + 1.8;
      s.pay.at(pos[0], pos[1] + bob(lt - t1, lt < t1 + 0.4 ? 1 : 0), lerp(6, pos[2], eOut(P(lt, t1 - 0.6, t1 + 0.3)))).face(Math.PI).tint(over ? C.bad : C.wr, 0.4).show(Math.min(eBack(P(lt, t1 - 0.6, t1 - 0.2)), 1 - P(lt, T.lab - 0.3, T.lab)));
      const near = (p) => [p[0], Y + 1.8, 1.6], to = (r) => [r.x, Y + 2.2, -0.2];
      fly(s.q[0].tint(PAL.amber), to(L.rs[2]), near(bp), P(lt, t1 + 0.3, t1 + 0.9), 1.4);
      [0, 1].forEach((j) => fly(s.q[1 + j].tint(PAL.lime), to(L.rs[j]), near(bl), P(lt, t2 + 0.7 + j * 0.35, t2 + 1.4 + j * 0.35), 1.4)); s.q[3].g.visible = false;
      s.cut.play(P(lt, T.err, T.err + 0.9));
      s.res.set(lt > T.err ? '断网，凑不够两台 → 报错' : strong ? (refuse ? '等两台 → 20，余额不足，拒绝 ✓' : '再等一台……') : '读到旧的 100 → 又扣 80 ✕'); restyle(s.res, lt > T.err ? 'warn' : strong ? (refuse ? 'ok' : 'name') : 'bad');
      s.res.show(lt < T.over ? 0 : pulse(lt, T.over, T.like - 0.2, 0.25));
      s.vl.open(over ? 0.8 : 0).inner(over ? PAL.red : PAL.amber, 1.2).sign(over ? PAL.red : strong ? PAL.lime : PAL.amber, 1.5);
      // 右：点赞数，副本各说各的，最后对齐
      const Rr = s.side[1], base = [1024, 1021, 1016], cv = eIO(P(lt, T.conv, T.conv + 1.2));
      Rr.rs.forEach((r, j) => { r.s.fill(lerp([0.8, 0.65, 0.45][j], 0.8, cv)).color(COLS[j], 2.0); const v = Math.round(lerp(base[j], 1024, cv)); r.l.set(`♥ ${v}`, v === 1024 ? '#e6ffd6' : '#e0e1ff'); r.l.show(inn(lt, 0.8) * Math.max(1 - P(lt, T.bal, T.bal + 0.5), P(lt, T.like - 0.2, T.like + 0.4))); });
      s.fan.forEach((b, j) => { const t = T.late + j * 0.25, r = Rr.rs[j]; b.at(r.x, Y + 0.4 + bob(lt + j * 0.2, lt > t + 0.6 ? 0.6 : 0), lerp(6, 2.2, eOut(P(lt, t - 0.8, t)))).face(Math.PI).tint(lt > t + 0.5 ? C.ok : C.req).show(Math.min(eBack(P(lt, t - 0.8, t - 0.4)), 1 - P(lt, T.lab - 0.3, T.lab))); fly(s.lq[j], to(r), [r.x, Y + 1.6, 1.8], P(lt, t, t + 0.5), 0.8); });
      [0, 1, 2].forEach((j) => fly(s.lq[3 + j].tint(PAL.lime), to(Rr.rs[j ? 1 : 0]).map((v, i) => (i === 1 ? v + 0.6 : v)), to(Rr.rs[j === 0 ? 1 : 2]).map((v, i) => (i === 1 ? v + 0.6 : v)), j < 2 ? P(lt, T.conv + j * 0.3, T.conv + 0.8 + j * 0.3) : 0, 1.4));
      s.sum.set(cv > 0.95 ? '对齐了 ✓' : '晚几秒，不要紧'); restyle(s.sum, cv > 0.95 ? 'ok' : 'name'); s.sum.show(pulse(lt, T.late, T.lab, 0.25));
      s.ph.set(3, [PAL.pink, PAL.pink, PAL.pink]).ring(0);
      // 收尾：操作逐个归类
      s.CH.forEach((o) => { const t = T.each + o.i * 0.35, k = eIO(P(lt, t, t + 0.8)), a = arc(o.from, o.to, k, 3); o.c.show(eBack(P(lt, T.lab + 0.3 + o.i * 0.12, T.lab + 0.8 + o.i * 0.12))); o.c.g.position.set(...a); });
      s.side[0].pad.color(PAL.amber, strong ? 1.3 : 0.9); s.side[1].pad.color(PAL.cyan, lt > T.ev ? 1.1 : 0.7);
      s.hd[0].show(inn(lt, T.str) * (lt > T.like && lt < T.lab + 0.4 ? 0 : 1)); s.hd[1].show(inn(lt, T.ev));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      H.card(1340, 400, 520, { tag: 'STRONG · 强一致', title: '怕读错，就多等', lines: [['多等几台，延迟更高', H.COL.ink], ['断网时宁可报错', H.COL.ink], ['金额为示意', H.COL.mute]], color: H.COL.amber, a: pulse(lt, T.wait, T.like, 0.3), size: 23 });
      H.card(1340, 400, 520, { tag: 'EVENTUAL · 最终一致', title: '能晚一点，就求快', lines: [['问一台就返回，断网也能用', H.COL.ink], ['没有新写入、同步还在继续', H.COL.mute], ['→ 副本最终对齐（数字为示意）', H.COL.mute]], color: H.COL.cyan, a: pulse(lt, T.ev, T.lab, 0.3), size: 23 });
    },
    cues: (K, s) => [[s.T.over, 'deny', 0.7], [s.T.str + 1.9, 'pass', 0.6], [s.T.err, 'impact', 0.5], [s.T.late, 'pop', 0.5], [s.T.late + 0.5, 'pass', 0.4], [s.T.conv + 1.2, 'chime', 0.6], ...s.CH.map((o) => [s.T.each + o.i * 0.35 + 0.8, 'drop', 0.5])],
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const st = replicaStage(K), R = K.root;
      K.meta.stars[0].at = K.say('读写要有交集', -0.3); K.meta.stars[1].at = K.say('有交集还不够', -0.3); K.meta.stars[2].at = K.say('一致性逐个操作选', -0.3);
      return { st, ps: cubes(R, 6, PAL.lime), cs: Array.from({ length: 8 }, () => place(R, bit({ color: C.ok }))) };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-20, -30, p), lerp(20, 28, p), lerp(42, 50, p)], [0, lerp(2, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      for (let i = 0; i < 3; i++) { s.st.rep(i, 1, { on: 0 }); s.st.R[i].nl.show(0); }
      s.st.gw.open(0.9).lamp(PAL.lime); s.st.gl.show(0);
      s.ps.forEach((q, j) => { const t = ((lt * 0.5 + j / 6) % 1); fly(q, j < 3 ? cPos() : rPos(j - 3), j < 3 ? rPos(j) : cPos(), t, 2.4); });
      s.cs.forEach((b, i) => { const a = (i / 8) * 6.28 + lt * 0.4; b.at(Math.cos(a) * 10.5, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.5, Math.sin(a) * 10).face(-a).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(1); });
    },
  },
};
