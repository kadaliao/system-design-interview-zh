// 第 19 关 · 分布式消息队列「不丢也不乱」
import { THREE, PAL, V, island, tower, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, canvasTex, MONO } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 19, title: 'Distributed Message Queue', en: 'Distributed Message Queue', quest: 'No Loss, No Mess',
  objectives: ['Partition by key, keep order', 'Split work, hand off cleanly', 'Survive crashes, lose nothing'],
  stars: [{ word: 'Partitions', sub: 'throughput + in-partition order' }, { word: 'Offsets', sub: 'remember progress, replay' }, { word: 'ISR', sub: 'latency vs durability' }],
  events: [
    { type: 'objective', idx: 0, at: ['topic', 'So ordering holds', 1.8] },
    { type: 'achieve', text: 'Gear: Append-only Log', at: ['log', 'never one by one', -0.4] },
    { type: 'achieve', text: 'Gear: Offset Bookmark', at: ['offsets', 'Want a replay?', -0.4] },
    { type: 'objective', idx: 1, at: ['rebalance', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Gear: ISR', at: ['replicate', 'once every ISR replica', 0.6] },
    { type: 'boss', text: 'Boss: Leader Crash', at: ['acks', 0.5] },
    { type: 'defeat', text: 'Leader Crash', at: ['acks', 'the new leader still has', 0.2] },
    { type: 'boss', text: 'Boss: Consumer Crash', at: ['semantics', 0.5] },
    { type: 'defeat', text: 'Consumer Crash', at: ['exact', 'skip repeats', 0.5] },
    { type: 'objective', idx: 2, at: ['exact', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { msg: PAL.cyan, ok: PAL.lime, bad: PAL.red, lead: PAL.amber, grp: PAL.indigo, hb: PAL.pink };
const RED_BG = 'rgba(80,10,24,0.88)', GREEN_BG = 'rgba(20,60,20,0.86)', AMBER_BG = 'rgba(40,30,8,0.88)';
const lbl = (root, t, o, x = 0, y = 0, z = 0) => place(root, label(t, o), x, y, z);
const tagBad = (root, t, x, y, z, size = 0.7) => lbl(root, t, { size, color: '#ffd1d6', bg: RED_BG, border: PAL.red }, x, y, z);
const tagOk = (root, t, x, y, z, size = 0.7) => lbl(root, t, { size, color: '#e6ffd6', bg: GREEN_BG, border: PAL.lime }, x, y, z);
const tagAmb = (root, t, x, y, z, size = 0.7) => lbl(root, t, { size, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber }, x, y, z);
const camLerp = (K, A, B, k, fov = 34) => K.cam.set(A[0].map((v, i) => lerp(v, B[0][i], k)), A[1].map((v, i) => lerp(v, B[1][i], k)), fov);
const arcPos = (a, b, k, h) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + hop(k) * h, lerp(a[2], b[2], k)];

// ───────── 本章专用小道具 ─────────
/** 分区日志轨道：n 个格子沿 +x，偏移量 = start + i；pad(i,color,k) 点亮格子 */
function rail(n, { cell = 1.5, w = 1.9, start = 0, color = PAL.cyan, nums = true } = {}) {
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
  if (nums) {
    const tex = canvasTex(n * 128, 64, (x, W, H) => {
      x.clearRect(0, 0, W, H); x.font = '700 40px "SF Mono",Menlo,monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(225,232,255,0.95)';
      for (let i = 0; i < n; i++) x.fillText(String(start + i), i * 128 + 64, 34);
    });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(n * cell, cell / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    pl.rotation.x = -Math.PI / 2; pl.position.set(L / 2, 0.375, w / 2 - 0.34); g.add(pl);
  }
  const o = {
    g, n, cell, start, em,
    x: (off) => (off - start) * cell,
    pad(i, c = color, k = 0.12) { pads[i].emissive.set(c); pads[i].emissiveIntensity = k; return o; },
    padAll(c = color, k = 0.12) { for (let i = 0; i < n; i++) o.pad(i, c, k); return o; },
    color(c, k = 1.5) { setGlow(em, c, k); return o; },
  };
  return o;
}
/** 数据包：小立方体 + 光晕 */
function packet(color, s = 0.5) {
  const g = new THREE.Group(); const m = glowMat(color, 2.4); const c = new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.2), m); g.add(c); const h = halo(color, s * 4, 0.8); g.add(h);
  return { g, at(x, y, z) { g.position.set(x, y, z); return this; }, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return this; }, color(cc) { setGlow(m, cc, 2.4); h.material.color.set(cc).multiplyScalar(0.8); return this; } };
}
/** 书签旗：偏移量的位置标记 */
function flag(color, h = 2.6) {
  const g = new THREE.Group();
  const pole = mesh(new THREE.CylinderGeometry(0.06, 0.08, h, 8), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); pole.position.y = h / 2; g.add(pole);
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(1.25, -0.38); sh.lineTo(0, -0.76); sh.closePath();
  const fm = glowMat(color, 1.6, { side: THREE.DoubleSide }); const f = new THREE.Mesh(new THREE.ShapeGeometry(sh), fm); f.position.set(0.04, h - 0.05, 0); g.add(f);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), glowMat(color, 2.6)); knob.position.y = h + 0.08; g.add(knob);
  const base = mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.16, 16), mat(0x2b2846)); base.position.y = 0.08; g.add(base);
  return { g, color(c) { setGlow(fm, c, 1.6); setGlow(knob.material, c, 2.6); } };
}
/** 王冠：Leader / 组长 */
function crown(color = PAL.amber, s = 1) {
  const g = new THREE.Group(), m = glowMat(color, 2.4);
  const rg = new THREE.Mesh(new THREE.TorusGeometry(0.42 * s, 0.08 * s, 8, 32), m); rg.rotation.x = Math.PI / 2; g.add(rg);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const c = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.42 * s, 6), m); c.position.set(Math.cos(a) * 0.42 * s, 0.22 * s, Math.sin(a) * 0.42 * s); g.add(c); }
  const h = halo(color, 2.2 * s, 0.7); h.position.y = 0.1; g.add(h);
  return { g, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return this; } };
}
/** 护盾穹顶（幂等） */
function dome(color = PAL.amber, r = 2.6) {
  const g = new THREE.Group();
  const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.1, 12, 64), glowMat(color, 2.4)); t.rotation.x = Math.PI / 2; g.add(t);
  const sp = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(color, 0.6, { opacity: 0.14, additive: true, side: THREE.DoubleSide })); g.add(sp);
  return { g, ring: t, sp, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return this; } };
}

// ───────── 共用：消息站全景（片头、通关） ─────────
function station(root, { seed = 19 } = {}) {
  place(root, island({ r: 14, seed, tiles: true }), 0, 0, 0);
  const RZ = [-4, 0, 4], N = 9, X0 = -6;
  const rails = RZ.map((z) => place(root, rail(N, { cell: 1.5, nums: false }), X0, Y, z));
  const cells = RZ.map(() => Array.from({ length: N }, () => place(root, bit({ color: C.msg, scale: 0.72 }))));
  place(root, island({ r: 6, seed: seed + 2, top: 0x3b4f72 }), -22, -1.5, -12);
  const prod = place(root, tower({ h: 6, w: 3, d: 3, color: 0x463a7e, seed: 3 }), -22, Y - 1.5, -12);
  place(root, island({ r: 6.5, seed: seed + 5, top: 0x3b5a6e }), 23, -1.5, 7);
  const cons = [0, 1].map((i) => place(root, tower({ h: 4.4, w: 2.6, d: 2.6, color: 0x33437e, seed: 7 + i }), 23 + (i ? 1.8 : -1.8), Y - 1.5, 7 + (i ? 1.6 : -1.6)));
  const fly = RZ.map(() => place(root, bit({ color: C.msg, scale: 0.72 })));
  const reads = RZ.map(() => place(root, packet(PAL.lime, 0.42)));
  const fill0 = [3, 2, 3], per = 2.6, ph = [0.4, 1.3, 2.0];
  const tick = (lt) => {
    const src = [-22 + 1.6, Y - 1.5 + 4.5, -12 + 1.6];
    RZ.forEach((z, k) => {
      const done = Math.max(0, Math.floor((lt - ph[k]) / per) + 1), n = Math.min(N, fill0[k] + done);
      cells[k].forEach((b, i) => b.at(X0 + i * 1.5, Y + 0.45, z - 0.3).face(0.25).tint(C.msg).show(i < n ? 1 : 0));
      // 正在飞来的一条
      const j = Math.floor((lt - ph[k] + 1.2) / per), tl = ph[k] + j * per - 1.2, kk = P(lt, tl, tl + 1.2), slot = Math.min(N - 1, fill0[k] + j);
      if (j >= 0 && kk > 0 && kk < 1 && fill0[k] + j < N) { const p = arcPos(src, [X0 + slot * 1.5, Y + 0.45, z - 0.3], eIO(kk), 7); fly[k].at(...p).face(0.4).tint(C.msg).show(1); } else fly[k].show(0);
      // 消费者读走（复制一份，日志里还在）
      const rk = ((lt + k * 0.6) % 1.8) / 1.8, ci = Math.floor((lt + k * 0.6) / 1.8) % Math.max(1, n), dst = cons[k % 2].g.position;
      const p2 = arcPos([X0 + ci * 1.5, Y + 0.9, z - 0.3], [dst.x, dst.y + 2, dst.z], eIO(rk), 4);
      reads[k].at(...p2).show(rk > 0.05 && rk < 0.95 ? 1 : 0);
    });
    prod.blink(lt); cons.forEach((c) => c.blink(lt));
  };
  return { rails, prod, cons, tick };
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) { return { st: station(K.root) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-16, -8, p), lerp(30, 24, p), lerp(50, 44, p)], [lerp(-11, -9, p), 0, lerp(-1, 0, p)], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      s.st.tick(lt + 4);
    },
  },

  // ───────── 序章：消息站开张 ─────────
  why: {
    mood: 'action', stage: 'The Station Opens',
    build(K) {
      place(K.root, island({ r: 15, seed: 21, tiles: true }), 0, 0, 0);
      const P1 = place(K.root, tower({ h: 6, w: 3, d: 3, color: 0x463a7e, seed: 1 }), -9.5, Y, 0);
      const P2 = place(K.root, tower({ h: 5, w: 3, d: 3, color: 0x463a7e, seed: 2 }), -9.5, Y, -5.5);
      const C1 = place(K.root, tower({ h: 5, w: 3, d: 3, color: 0x33437e, seed: 3 }), 8.8, Y, 0);
      const C2 = place(K.root, tower({ h: 4.5, w: 3, d: 3, color: 0x33437e, seed: 4 }), 8.8, Y, -5.5);
      const QX0 = -5.4, QC = 1.35, QZ = 1.5;
      const q = place(K.root, rail(9, { cell: QC, nums: false }), QX0, Y, QZ);
      const lP = lbl(K.root, 'Producer', { size: 0.75, color: '#e6dcff', border: PAL.indigo }, -9.5, Y - 0.2, 3.4);
      const lQ = lbl(K.root, 'Message queue', { size: 0.75, color: '#cfefff', border: PAL.cyan }, 0, Y - 0.2, 4.0);
      const lC = lbl(K.root, 'Consumer', { size: 0.75, color: '#dfe6ff', border: PAL.indigo }, 6.4, Y - 0.2, 3.6);
      const lSent = tagOk(K.root, '✓ Sent, moving on', -9.5, Y + 8.4, 0, 0.65);
      const lDown = tagBad(K.root, '✕ Consumers down', 8.8, Y + 8.2, -2.5, 0.7);
      const lStill = tagAmb(K.root, 'Queue still accepts', 0, Y + 3.6, QZ, 0.65);
      const t1 = K.say('drops messages into the queue'), tGo = K.say('walks away'), tScale = K.say('Each side scales'), tFail = K.say('one side failing'), tReq = K.say('This level is harder');
      const downA = tFail + 0.2, downB = tReq - 0.4;
      // 到达（落进队尾）时刻与来源
      const arr = [];
      for (let k = 0; k < 5; k++) arr.push({ t: t1 + 0.9 + k * 0.38, src: 0 });
      for (let k = 0; k < 4; k++) arr.push({ t: tScale + 1.1 + k * 0.42, src: k % 2 });
      for (let k = 0; k < 6; k++) arr.push({ t: tFail + 0.5 + k * 0.5, src: k % 2 });
      arr.sort((a, b) => a.t - b.t);
      // 消费节拍：故障期间停摆；扩容后两台轮流
      const two = tScale + 0.8, slots = [];
      for (let t = t1 + 1.9; t < 60;) { if (t >= downA && t < downB) { t = downB + 0.2; continue; } slots.push({ t, c: t > two ? slots.length % 2 : 0 }); t += t > two ? 0.55 : 1.05; }
      let si = 0; for (const m of arr) { while (slots[si].t < m.t + 0.5) si++; m.dep = slots[si].t; m.c = slots[si].c; si++; }
      const bits = arr.map(() => place(K.root, bit({ color: C.msg, scale: 0.85 })));
      return { P1, P2, C1, C2, q, lP, lQ, lC, lSent, lDown, lStill, arr, bits, t1, tGo, tScale, tFail, tReq, downA, downB, QX0, QC, QZ };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-1, 3, p), lerp(16, 15, p), lerp(29, 28, p)], [lerp(1.6, 2.4, p), 2.6, -1.5], 36);
      K.fx.dof(0.52, 0.22, 2.2);
      const up2 = eBack(P(lt, s.tScale, s.tScale + 0.8));
      for (const [tw, k] of [[s.P2, up2], [s.C2, up2]]) { tw.g.visible = k > 0.02; tw.g.scale.set(1, Math.max(0.02, k), 1); }
      const down = lt > s.downA && lt < s.downB, dk = pulse(lt, s.downA, s.downB + 0.3, 0.3);
      for (const c of [s.C1, s.C2]) c.hot(dk).load(1 - dk * 0.7).blink(lt);
      s.P1.blink(lt); s.P2.blink(lt);
      s.lSent.show(pulse(lt, s.tGo - 0.2, s.tGo + 2.4, 0.25));
      s.lDown.show(pulse(lt, s.downA + 0.2, s.downB, 0.25)); s.lStill.show(pulse(lt, s.downA + 1.2, s.downB, 0.25));
      s.lP.show(1); s.lQ.show(1); s.lC.show(1);
      const slotX = (q) => s.QX0 + 8 * s.QC - q * s.QC;
      const prodPos = (src) => [-9.5 + 1.7, Y + 3.2, src ? -5.5 : 0], consPos = (c) => [8.8 - 1.7, Y + 0.3, c ? -5.5 : 0];
      s.arr.forEach((m, i) => {
        const b = s.bits[i];
        let q = 0; for (let j = 0; j < i; j++) q += 1 - eIO(P(lt, s.arr[j].dep, s.arr[j].dep + 0.4));
        const tail = [slotX(q), Y + 0.5, s.QZ - 0.3];
        if (lt < m.t - 0.8) { b.show(0); return; }
        if (lt < m.t) { const k = P(lt, m.t - 0.8, m.t); b.at(...arcPos(prodPos(m.src), tail, eIO(k), 3.2)).face(Math.PI / 2).tint(C.msg).squash(1).show(eBack(P(k, 0, 0.3))); return; }
        if (lt < m.dep) { const moving = q % 1 > 0.02; b.at(tail[0], tail[1] + (moving ? hop((q % 1)) * 0.25 : 0), tail[2]).face(Math.PI / 2).tint(C.msg).squash(lt - m.t < 0.12 ? 0.75 : 1).show(1); return; }
        const k = P(lt, m.dep, m.dep + 0.75), dst = consPos(m.c);
        b.at(...arcPos([slotX(0), Y + 0.5, s.QZ - 0.3], dst, eIO(k), 2)).face(Math.PI / 2).tint(k > 0.3 ? C.ok : C.msg, 0.4).show(1 - P(k, 0.8, 1));
      });
      // 队列格子：有消息就亮
      const inQ = s.arr.filter((m) => lt >= m.t && lt < m.dep).length;
      for (let i = 0; i < 9; i++) s.q.pad(8 - i, i < inQ ? (down ? PAL.amber : PAL.cyan) : PAL.cyan, i < inQ ? 0.6 : 0.1);
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, s.tReq - 0.6, s.tReq - 0.1));
      const C3 = [
        ['DECOUPLING', 'Drop and go', 'Producers never wait on consumers', s.tGo - 0.3],
        ['SCALABILITY', 'Scale each side', 'Add machines per side', s.tScale - 0.2],
        ['AVAILABILITY', 'Failures stay local', 'Consumers down, queue still takes', s.tFail - 0.2],
      ];
      C3.forEach(([tag, title, line, t0], i) => { const nx = i < 2 ? C3[i + 1][3] : s.tReq - 0.3; H.card(1330, 700, 530, { tag, title, lines: [[line, H.COL.mute]], color: H.COL.cyan, a: pulse(lt, t0, nx, 0.3) * out, size: 23 }); });
      const a = eOut(P(lt, s.tReq, s.tReq + 0.5)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 640, 530, { tag: 'THIS LEVEL', title: 'A harder queue', lines: [['✓ Keep order', H.COL.ink], ['✓ Keep for two weeks', H.COL.ink], ['✓ Re-readable', H.COL.ink]], color: H.COL.amber, a });
    },
  },

  // ───────── 任务一：分区 ─────────
  topic: {
    mood: 'calm', stage: 'Mission 1 · Partitions',
    build(K) {
      place(K.root, island({ r: 9.5, seed: 31, tiles: true }), -9, 0, 0);
      const prod = place(K.root, tower({ h: 5.5, w: 3, d: 3, color: 0x463a7e, seed: 5 }), -14.5, Y, -1.5);
      // 哈希环：消息从中穿过，决定去哪条轨道
      const hr = new THREE.Group(); place(K.root, hr, -6, Y, 0);
      for (const sz of [-1, 1]) { const pp = mesh(new RoundedBoxGeometry(0.5, 2.6, 0.5, 2, 0.12), mat(0x2e2b5e)); pp.position.set(0, 1.3, sz * 2.3); hr.add(pp); }
      const tor = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.2, 16, 72), glowMat(PAL.indigo, 2.2)); tor.rotation.y = Math.PI / 2; tor.position.y = 2.7; hr.add(tor);
      const tor2 = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.05, 8, 72), glowMat(PAL.cyan, 1.6)); tor2.rotation.y = Math.PI / 2; tor2.position.y = 2.7; hr.add(tor2);
      const lHash = lbl(K.root, 'hash(key) % 3', { size: 0.7, color: '#e0e1ff', border: PAL.indigo, font: MONO }, -6, Y + 5.6, 0);
      const lCalc = lbl(K.root, '', { size: 0.62, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO }, -6, Y + 0.2, 3.4);
      const lSame = tagOk(K.root, 'Key A → always partition 1 (illustrative)', 1.5, Y + 5.2, 0, 0.62);
      const lTopic = lbl(K.root, 'Topic: orders (e.g.)', { size: 0.62, color: '#e6dcff', border: PAL.indigo }, -14.5, Y + 8.4, -1.5);
      // 三座 Broker 岛，各放一个分区
      const BR = [[10, -9], [12.5, 0], [10, 9]], NC = 6;
      const isl = BR.map(([bx, bz], k) => place(K.root, island({ r: 5.6, seed: 33 + k, top: 0x3b4f72, deco: false }), bx, 0, bz));
      const rails = BR.map(([bx, bz]) => place(K.root, rail(NC, { cell: 1.5 }), bx - 3.75, Y, bz));
      const bl = BR.map(([bx, bz], k) => lbl(K.root, `Partition ${k} · Broker ${k + 1}`, { size: 0.6, color: '#cfefff', border: PAL.cyan }, bx, Y + 2.3, bz - 2.4));
      const paths = BR.map(([bx, bz]) => beam([[-4.4, Y + 2.7, 0], [-1, Y + 2.9, bz * 0.35], [3, Y + 2.0, bz * 0.8], [bx - 5.0, Y + 0.7, bz - 0.3]], { color: PAL.cyan, r: 0.07, k: 1.3 }));
      for (const pth of paths) K.root.add(pth.g);
      // 消息：键 → 分区（示意映射：A→1, B→0, C→2, D→1）
      const KEYC = { A: '#7ef0ff', B: '#c9c9ff', C: '#ffd98a', D: '#ff9fdc' }, MAP = { A: 1, B: 0, C: 2, D: 1 };
      const seq = ['A1', 'B1', 'C1', 'D1', 'A2', 'C2', 'B2', 'A3', 'D2'];
      const tK = K.say('Every message carries a key'), cnt = [0, 0, 0];
      const M = seq.map((nm, i) => { const key = nm[0], part = MAP[key], slot = cnt[part]++; const t0 = tK - 0.6 + i * 0.6; return { nm, key, part, slot, t0, tRing: t0 + 1.0, tOut: t0 + 1.35, tIn: t0 + 3.0, tSet: t0 + 3.5 }; });
      const bits = M.map((m) => { const b = place(K.root, bit({ color: C.msg, scale: 0.85 })); const l = label(m.nm, { size: 0.55, color: KEYC[m.key], bg: 'rgba(14,16,44,0.85)', font: MONO }); l.g.position.y = 1.55; b.g.add(l.g); b.l = l; return b; });
      return { lSame, prod, hr, tor, tor2, lHash, lCalc, lTopic, isl, rails, bl, paths, M, bits, BR, MAP, tK, tTopic: K.say('grouped by topic'), tSplit: K.say('split into partitions'), tSpread: K.say('spread across'), tHash: K.say('Hash the key'), tSame: K.say('The same key'), tOrd: K.say('So ordering holds') };
    },
    update(s, lt, d, K) {
      const k1 = eIO(P(lt, 0, s.tK)), k2 = eIO(P(lt, s.tOrd - 1.5, s.tOrd + 1));
      const A = [[-6, 22, 33], [-1, 1, 0]], B = [[1, 21, 31], [3, 1, 0]], Cc = [[12, 18, 25], [14.5, 1, 1]];
      const k3 = (lt < s.tOrd - 1.5) ? 0 : 1;
      if (!k3) camLerp(K, A, B, k1, 38); else camLerp(K, B, Cc, k2, 38);
      K.fx.dof(0.5, 0.24, 2.0);
      s.prod.blink(lt);
      s.lTopic.show(eOut(P(lt, s.tTopic - 0.2, s.tTopic + 0.4)));
      // 分区岛升起、轨道接通
      s.BR.forEach(([bx, bz], k) => {
        const r = eOut(P(lt, s.tSplit - 0.3 + k * 0.25, s.tSplit + 0.9 + k * 0.25)), dy = (1 - r) * -14;
        s.isl[k].g.position.y = dy; s.rails[k].g.position.y = Y + dy; s.isl[k].g.visible = s.rails[k].g.visible = r > 0.01;
        s.bl[k].g.position.y = Y + 2.3 + dy; s.bl[k].show(eOut(P(lt, s.tSpread + k * 0.2, s.tSpread + 0.5 + k * 0.2)));
        s.paths[k].flow(lt * 0.8).draw(eOut(P(lt, s.tSpread + 0.2 + k * 0.2, s.tSpread + 1.2 + k * 0.2)));
      });
      s.lHash.show(eOut(P(lt, s.tHash - 0.4, s.tHash + 0.2)));
      s.lSame.show(pulse(lt, s.tSame - 0.1, s.tOrd - 0.2, 0.25));
      // 同一个键：高亮 A 的轨道
      const same = pulse(lt, s.tSame - 0.2, s.tOrd - 0.4, 0.3);
      s.paths.forEach((pth, k) => pth.color(k === 1 && same > 0.5 ? PAL.lime : PAL.cyan, k === 1 && same > 0.5 ? 2.2 : 1.3));
      let ringK = 0, calc = null;
      s.M.forEach((m, i) => {
        const b = s.bits[i], lt0 = lt - m.t0;
        b.l.show(0);
        if (lt0 < 0) { b.show(0); return; }
        const isl = s.BR[m.part], railX = (sl) => isl[0] - 3.75 + sl * 1.5, ry = s.rails[m.part].g.position.y;
        let pos, face = Math.PI / 2;
        if (lt < m.tRing) { const k = eIO(P(lt, m.t0, m.tRing)); pos = [lerp(-12.6, -6, k), Y + hop((lt * 2.4) % 1) * 0.25, lerp(-0.4, 0, k)]; }
        else if (lt < m.tOut) { pos = [-6, Y + hop(P(lt, m.tRing, m.tOut)) * 1.2, 0]; ringK = Math.max(ringK, pulse(lt, m.tRing - 0.1, m.tOut + 0.3, 0.1)); calc = m; }
        else if (lt < m.tIn) { const u = eIO(P(lt, m.tOut, m.tIn)), pp = s.paths[m.part].at(u), q = s.paths[m.part].at(Math.min(1, u + 0.02)); pos = [pp.x, pp.y + 0.1, pp.z]; face = Math.atan2(q.x - pp.x, q.z - pp.z); }
        else { const k = eIO(P(lt, m.tIn, m.tSet)); pos = [lerp(isl[0] - 5.0, railX(m.slot), k), ry + 0.45 + hop(k) * 0.4, isl[1] - 0.3]; }
        if (lt > m.tSet) pos = [railX(m.slot), ry + 0.45, isl[1] - 0.3];
        b.at(...pos).face(lt > m.tSet ? 0.3 : face).tint(C.msg).squash(1).show(eBack(P(lt0, 0, 0.3)));
        b.l.show(1);
      });
      if (calc) { s.lCalc.set(`hash(${calc.key}) % 3 = ${calc.part}`).show(1); } else s.lCalc.show(0);
      setGlow(s.tor.material, ringK > 0.3 ? PAL.amber : PAL.indigo, 2.2 + ringK * 1.6); s.tor.rotation.x = lt * 0.6; s.tor2.rotation.x = -lt * 1.1;
      s.rails.forEach((r, k) => { const n = s.M.filter((m) => m.part === k && lt > m.tSet).length; for (let i = 0; i < 6; i++) r.pad(i, PAL.cyan, i < n ? 0.55 : 0.1); });
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tOrd, s.tOrd + 0.5)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 330, 530, { tag: 'ORDERING', title: 'Ordered per partition', lines: [['P1: A1 → D1 → A2 → A3 → D2', H.COL.lime], ['Across partitions: no order', H.COL.red]], color: H.COL.cyan, a, size: 24 });
    },
  },

  // ───────── 分区 = 只追加的日志 ─────────
  log: {
    mood: 'calm', stage: 'Partition = Append-only Log',
    build(K) {
      place(K.root, island({ r: 13, seed: 41, tiles: true }), 0, 0, 0);
      const CELL = 1.5, SEG = 4;
      const segs = [0, 1, 2].map((k) => place(K.root, rail(SEG, { cell: CELL, start: k * SEG }), 0, Y, 0));
      const segX = (k) => -9 + k * (SEG * CELL + 0.6);
      const bits = Array.from({ length: 12 }, () => place(K.root, bit({ color: C.msg, scale: 0.78 })));
      const segL = [0, 1, 2].map((k) => lbl(K.root, '', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }, 0, 0, 0));
      const offL = lbl(K.root, '', { size: 0.65, color: '#e6ffd6', bg: GREEN_BG, border: PAL.lime, font: MONO }, 0, 0, 0);
      const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.1, 9, 32, 1, true), glowMat(PAL.amber, 0.9, { opacity: 0.18, additive: true, side: THREE.DoubleSide })); K.root.add(spot);
      const spotG = floorGlow(PAL.amber, 3, 1.1); K.root.add(spotG);
      const locL = tagAmb(K.root, 'orders · P1 · offset 5', 0, 0, 0, 0.62);
      const oldL = tagBad(K.root, 'Two weeks old', 0, 0, 0, 0.65);
      const keepL = tagOk(K.root, 'Dropped whole · offsets unchanged', 0, Y + 3.8, -0.6, 0.62);
      const tApp = K.say('New messages always go'), tLoc = K.say('Topic, partition, and offset'), tSeg = K.say('cut into segments'), tRO = K.say('Old segments are read-only'), tW = K.say('only the newest one'), tRet = K.say('Retention is two weeks'), tDrop = K.say('expired segments are dropped');
      const appendT = { 8: tApp + 0.2, 9: tApp + 1.1, 10: tW + 0.2, 11: tW + 1.0 };
      return { keepL, segs, segX, bits, segL, offL, spot, spotG, locL, oldL, CELL, SEG, appendT, tApp, tLoc, tSeg, tRO, tW, tRet, tDrop };
    },
    update(s, lt, d, K) {
      const kA = eIO(P(lt, s.tLoc - 1.2, s.tLoc + 0.6)), kB = eIO(P(lt, s.tRet - 0.6, s.tRet + 1.0));
      const A = [[14, 9, 15], [5, 1.5, 0]], B = [[1.5, 13, 23], [0, 1.5, 0]], Cc = [[-1, 13, 24], [-2.5, 0.5, 0]];
      if (lt < s.tRet - 0.6) camLerp(K, A, B, kA, 36); else camLerp(K, B, Cc, kB, 36);
      K.fx.dof(0.5, 0.24, 2.0);
      const gap = eOut(P(lt, s.tSeg, s.tSeg + 0.8)) * 0.8;
      const slide = eIO(P(lt, s.tDrop, s.tDrop + 1.0)) * 5.2, fall = eIn(P(lt, s.tDrop + 0.9, s.tDrop + 2.4));
      const segPos = (k) => [s.segX(k) + (k === 0 ? -gap - slide : k === 2 ? gap : 0), Y - fall * (k === 0 ? 16 : 0), 0];
      s.segs.forEach((sg, k) => {
        const [x, y, z] = segPos(k); sg.g.position.set(x, y, z); sg.g.rotation.z = k === 0 ? fall * 0.6 : 0; sg.g.visible = !(k === 0 && fall > 0.98);
        const old = k < 2 && lt > s.tRO, act = k === 2 && lt > s.tW - 0.3, exp = k === 0 && lt > s.tRet;
        sg.padAll(exp ? PAL.red : old ? 0x6c6a9e : act ? PAL.lime : PAL.cyan, exp ? 0.5 : old ? 0.15 : act ? 0.45 : 0.15);
        sg.color(exp ? PAL.red : old ? 0x8b8dfc : act ? PAL.lime : PAL.cyan, old && !exp ? 0.7 : 1.5);
        const L = s.segL[k]; L.g.position.set(x + 2.25, y + 2.6, -0.6);
        L.set(k === 2 ? 'Seg 2 · writable' : `Seg ${k} · read-only`, k === 2 ? '#e6ffd6' : '#e0e1ff'); L.show(k < 2 ? eOut(P(lt, s.tRO - 0.2, s.tRO + 0.3)) * (k === 0 ? 1 - fall : 1) : eOut(P(lt, s.tW - 0.3, s.tW + 0.2)));
        if (k === 0) { s.oldL.g.position.set(x + 2.25, y + 3.8, -0.6); s.oldL.show(pulse(lt, s.tRet, s.tDrop + 1.6, 0.25)); }
      });
      s.segL[0].show(s.segL[0].L.a * (1 - P(lt, s.tRet - 0.2, s.tRet)));
      s.keepL.g.position.x = segPos(1)[0] + 2.25; s.keepL.show(eOut(P(lt, s.tDrop + 1.6, s.tDrop + 2.1)));
      // 消息：按偏移量坐在格子里，第 0 段的随它一起掉下去
      let lastApp = null;
      s.bits.forEach((b, o) => {
        const k = Math.floor(o / s.SEG), i = o % s.SEG, [sx, sy] = segPos(k), ta = s.appendT[o];
        const x = sx + i * s.CELL, base = sy + 0.45;
        if (ta !== undefined && lt < ta - 0.7) { b.show(0); return; }
        let y = base, sq = 1;
        if (ta !== undefined && lt < ta) { const kk = P(lt, ta - 0.7, ta); y = lerp(base + 6, base, eIn(kk)); }
        if (ta !== undefined && lt >= ta) { sq = lt - ta < 0.15 ? 0.7 : 1; if (lt - ta < 2.0) lastApp = [o, x]; }
        const hopLoc = o === 5 ? hop(P(lt, s.tLoc + 0.2, s.tLoc + 0.8)) * 1.0 : 0;
        b.at(x, y + hopLoc, -0.3 + (k === 0 ? 0 : 0)).face(0.15).tint(o === 5 && lt > s.tLoc && lt < s.tSeg ? PAL.amber : C.msg, 0.35).squash(sq).show(1);
        if (k === 0) { b.g.rotation.z = 0; }
      });
      if (lastApp) { s.offL.g.position.set(lastApp[1], Y + 2.2, -0.3); s.offL.set(`+ offset ${lastApp[0]}`).show(1); } else s.offL.show(0);
      // 定位聚光灯
      const la = pulse(lt, s.tLoc - 0.2, s.tSeg - 0.1, 0.3), x5 = segPos(1)[0] + 1 * s.CELL;
      s.spot.position.set(x5, Y + 4.5, -0.3); s.spot.visible = la > 0.01; s.spot.material.opacity = 0.18 * la;
      s.spotG.position.set(x5, Y + 0.45, -0.3); s.spotG.visible = la > 0.01; s.spotG.scale.setScalar(Math.max(0.01, la));
      s.locL.g.position.set(x5, Y + 3.0, -0.3); s.locL.show(la);
    },
    hud(s, lt, d, H, K) {
    },
  },

  // ───────── 偏移量：各组的书签 ─────────
  offsets: {
    mood: 'calm', stage: 'Gear · Offset Bookmarks',
    build(K) {
      place(K.root, island({ r: 13.5, seed: 51, tiles: true }), 0, 0, 0);
      const X0 = -8.25, CELL = 1.5;
      const r = place(K.root, rail(12, { cell: CELL }), X0, Y, 0);
      const bits = Array.from({ length: 12 }, (_, o) => place(K.root, bit({ color: C.msg, scale: 0.78 })));
      const G = [
        { name: 'Orders', col: PAL.cyan, css: '#cfefff', tw: place(K.root, tower({ h: 4.2, w: 2.8, d: 2.8, color: 0x33437e, seed: 11 }), -5, Y, -7), fl: place(K.root, flag(PAL.cyan, 2.4)) },
        { name: 'Analytics', col: PAL.amber, css: '#ffe7b0', tw: place(K.root, tower({ h: 4.2, w: 2.8, d: 2.8, color: 0x3a3570, seed: 12 }), 6, Y, -7), fl: place(K.root, flag(PAL.amber, 3.3)) },
      ];
      G.forEach((g) => { g.l = lbl(K.root, g.name, { size: 0.7, color: g.css, border: g.col }, g.tw.g.position.x, Y + 7.0, -7); g.fl.l = lbl(K.root, '', { size: 0.6, color: g.css, border: g.col, font: MONO }, 0, 0, 0); g.pk = place(K.root, packet(g.col, 0.42)); });
      const tSave = K.say('keeps its own offset'), tSix = K.say('The orders group is at six'), tNine = K.say('analytics group at nine'), tRe = K.say('move the offset back'), tOne = K.say('There\'s one log'), tDel = K.say('doesn\'t delete it');
      // 读取事件：[组, 偏移量, 时刻]；读完一条，书签前移一格
      const reads = [];
      [3, 4, 5].forEach((o, i) => reads.push([0, o, tSix - 2.7 + i * 0.9]));
      [6, 7, 8].forEach((o, i) => reads.push([1, o, tNine - 2.7 + i * 0.9]));
      reads.push([0, 2, tRe + 1.3], [0, 3, tRe + 2.2], [0, 4, tRe + 3.1]);
      const keep = tagOk(K.root, 'Read ≠ deleted', 0, Y + 3.4, 0, 0.65);
      return { r, bits, G, reads, X0, CELL, keep, tSave, tSix, tNine, tRe, tOne, tDel };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(0, 4, p), lerp(15, 14, p), lerp(22, 21, p)], [lerp(3.5, 4.5, p), 1.6, -1.8], 38);
      K.fx.dof(0.52, 0.26, 2.0);
      const cx = (o) => s.X0 + o * s.CELL;
      const one = pulse(lt, s.tOne - 0.2, d - 0.3, 0.4);
      s.r.padAll(PAL.cyan, 0.15 + 0.4 * one).color(PAL.cyan, 1.5 + one);
      // 书签位置（偏移量 = 下一条要读的位置）
      const pos = (gi) => {
        let o = gi === 0 ? 3 : 6;
        for (const [g, oo, t] of s.reads) if (g === gi && lt > t + 0.6) o = lerp(o, oo + 1, eIO(P(lt, t + 0.6, t + 0.9)));
        if (gi === 0 && lt > s.tRe) { const k = eIO(P(lt, s.tRe, s.tRe + 1.0)); o = lerp(6, 2, k); for (const [g, oo, t] of s.reads) if (g === 0 && t > s.tRe && lt > t + 0.6) o = lerp(o, oo + 1, eIO(P(lt, t + 0.6, t + 0.9))); }
        return o;
      };
      const readNow = {};
      s.G.forEach((g, gi) => {
        const o = pos(gi), x = cx(o) - s.CELL / 2;
        g.fl.g.position.set(x, Y + 0.36, 1.25 + gi * 0.25); g.fl.g.visible = true;
        g.fl.l.g.position.set(x + 0.6, Y + (gi ? 4.4 : 3.5), 1.25 + gi * 0.25); g.fl.l.set(`${g.name} → ${Math.round(o)}`).show(eOut(P(lt, s.tSave - 0.3, s.tSave + 0.3)));
        g.l.show(1); g.tw.blink(lt);
        // 当前在读的一条：数据包飞向该组（日志里的那条留下）
        let pk = 0;
        for (const [gg, oo, t] of s.reads) if (gg === gi && lt > t - 0.1 && lt < t + 0.75) {
          const k = P(lt, t, t + 0.7), tp = g.tw.g.position; g.pk.at(...arcPos([cx(oo), Y + 1.0, -0.3], [tp.x, Y + 3.0, tp.z + 1.5], eIO(k), 2.4)); pk = pulse(lt, t - 0.1, t + 0.75, 0.1); readNow[oo] = g.col;
        }
        g.pk.show(pk);
      });
      s.bits.forEach((b, o) => b.at(cx(o), Y + 0.45 + (readNow[o] ? 0.25 : 0), -0.3).face(0.1).tint(readNow[o] ? PAL.lime : C.msg, readNow[o] ? 0.6 : 0.32).show(1));
      s.keep.show(pulse(lt, s.tDel - 0.2, s.tSave + 1.2, 0.3));
      const rw = pulse(lt, s.tRe - 0.1, s.tRe + 1.0, 0.2); K.fx.flash(0.6, 0.85, 1, rw * 0.18);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tOne, s.tOne + 0.5)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 330, 530, { tag: 'ONE LOG', title: 'Groups keep positions', lines: [['Offset = next to read', H.COL.mute], ['Move it back to replay', H.COL.mute]], color: H.COL.cyan, a, size: 23 });
      const r = pulse(lt, K.say('move the offset back', -0.1), K.say('move the offset back', 1.3), 0.2);
      if (r > 0) H.txt('↺ REPLAY', 960, 560, { size: 60, weight: 800, align: 'center', color: '#bfe8ff', a: r, glow: 24 });
    },
  },

  // ───────── 任务二：消费组分工 ─────────
  group: {
    mood: 'action', stage: 'Mission 2 · Consumer Groups',
    build(K) {
      place(K.root, island({ r: 15, seed: 61, tiles: true }), 0, 0, 0);
      const ZS = [-5.4, -1.8, 1.8, 5.4], X0 = -10, NC = 5;
      const rails = ZS.map((z, k) => place(K.root, rail(NC, { cell: 1.5, nums: false }), X0, Y, z));
      const rl = ZS.map((z, k) => lbl(K.root, `Partition ${k}`, { size: 0.6, color: '#cfefff', border: PAL.cyan }, X0 - 2.0, Y + 0.6, z));
      const cells = ZS.map(() => Array.from({ length: NC }, () => place(K.root, bit({ color: C.msg, scale: 0.7 }))));
      const cons = ZS.map((z, k) => place(K.root, tower({ h: 3.4, w: 2.3, d: 2.3, color: 0x33437e, seed: 21 + k, roof: false }), 6.5, Y, z));
      const cl = ZS.map((z, k) => lbl(K.root, `Consumer ${k + 1}`, { size: 0.58, color: '#dfe6ff', border: PAL.indigo }, 6.5, Y + 0.3, z + 1.7));
      const grpRing = place(K.root, ring(6.2, { color: PAL.indigo, w: 0.12, k: 1.4 }), 6.5, Y + 0.02, 0);
      const gl = lbl(K.root, 'Group · orders', { size: 0.65, color: '#e0e1ff', border: PAL.indigo }, 6.5, Y + 5.6, -6.3);
      const links = ZS.map((z) => beam([[X0 + 4 * 1.5 + 1.0, Y + 0.6, z], [-1, Y + 1.8, z], [5.2, Y + 1.4, z]], { color: PAL.cyan, r: 0.08, k: 1.6 }));
      const bad = beam([[X0 + 4 * 1.5 + 1.0, Y + 0.6, -5.4], [-1, Y + 2.8, -3.6], [5.2, Y + 1.4, -1.8]], { color: PAL.red, r: 0.08, k: 2 });
      for (const b of [...links, bad]) K.root.add(b.g);
      const pk = ZS.map(() => [0, 1, 2].map(() => place(K.root, packet(PAL.lime, 0.36))));
      const lock = tagBad(K.root, '✕ One owner each', -0.5, Y + 3.6, -3.6, 0.65);
      const idle = lbl(K.root, 'Idle zZ', { size: 0.65, color: '#c4c2e6', bg: 'rgba(30,30,60,0.88)', border: 0x6c6a9e }, 9.8, Y + 0.8, 5.4);
      const plus = tagOk(K.root, '+ Partition 3', X0 + 3, Y + 2.2, 5.4, 0.65);
      const tIn = K.say('In one group'), tOne = K.say('each partition goes'), tThree = K.say('Three partitions'), t4 = K.say('A fourth one'), tIdle = K.say('sits idle'), tMax = K.say('never exceed partitions'), tAdd = K.say('Add partitions');
      return { ZS, X0, rails, rl, cells, cons, cl, grpRing, gl, links, bad, pk, lock, idle, plus, tIn, tOne, tThree, t4, tIdle, tMax, tAdd };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(1, 4, p), lerp(29, 28, p), lerp(22, 21, p)], [lerp(3.5, 4.5, p), 0, lerp(0, 1, p)], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      const up3 = eOut(P(lt, s.tAdd - 0.2, s.tAdd + 0.8)), up4 = eBack(P(lt, s.t4 - 0.2, s.t4 + 0.6));
      s.ZS.forEach((z, k) => {
        const isNew = k === 3, ry = isNew ? Y - (1 - up3) * 6 : Y;
        s.rails[k].g.position.y = ry; s.rails[k].g.visible = !isNew || up3 > 0.01; s.rl[k].show(isNew ? up3 : 1);
        s.cells[k].forEach((b, i) => b.at(s.X0 + i * 1.5, ry + 0.45, z - 0.3).face(Math.PI / 2 * 0.3).tint(C.msg).show(isNew ? up3 : 1));
        const c = s.cons[k]; c.blink(lt);
        if (isNew) { c.g.visible = up4 > 0.02; c.g.scale.set(1, Math.max(0.02, up4), 1); c.load(up3 > 0.5 ? 1 : 0.15); s.cl[k].show(up4); } else { c.load(1); s.cl[k].show(eOut(P(lt, 0.3, 0.9))); }
        // 分配连线：一人一条
        const draw = isNew ? eOut(P(lt, s.tAdd + 0.6, s.tAdd + 1.4)) : eOut(P(lt, s.tIn - 0.3 + k * 0.3, s.tIn + 0.5 + k * 0.3));
        const hl = !isNew && pulse(lt, s.tThree - 0.1 + k * 0.45, s.tThree + 0.9 + k * 0.45, 0.15) > 0.5;
        s.links[k].flow(lt).draw(draw).color(hl ? PAL.lime : PAL.cyan, hl ? 2.4 : 1.6);
        s.pk[k].forEach((pk, j) => { const u = ((lt * 0.45 + j / 3 + k * 0.1) % 1); const pp = s.links[k].at(u); pk.at(pp.x, pp.y + 0.15, pp.z).show(draw > 0.98 ? pulse(u, 0, 1, 0.12) : 0); });
      });
      // 想插队的连线：被锁拦下
      const bd = eOut(P(lt, s.tOne - 0.1, s.tOne + 0.6)) * (1 - eIO(P(lt, s.tOne + 1.8, s.tOne + 2.4)));
      s.bad.flow(lt).draw(Math.min(bd, 0.62));
      s.lock.show(pulse(lt, s.tOne + 0.5, s.tOne + 2.6, 0.25));
      s.idle.show(pulse(lt, s.tIdle - 0.3, s.tAdd + 0.6, 0.25));
      s.plus.show(pulse(lt, s.tAdd + 0.2, d - 0.3, 0.3));
      s.gl.show(eOut(P(lt, 0.4, 1.0)));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tMax, s.tMax + 0.5)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 330, 530, { tag: 'RULE', title: 'Active ≤ partitions', lines: [['Extra members sit idle', H.COL.mute], ['More parallel: add partitions', H.COL.lime]], color: H.COL.cyan, a, size: 23 });
    },
  },

  // ───────── 重平衡 ─────────
  rebalance: {
    mood: 'action', stage: 'Rebalance · Shift Change',
    build(K) {
      place(K.root, island({ r: 14.5, seed: 71, tiles: true }), 0, 0, 0);
      const coord = place(K.root, tower({ h: 7.5, w: 3.2, d: 3.2, color: 0x463a7e, seed: 31 }), 0, Y, -9);
      const beacon = place(K.root, ring(2.6, { color: PAL.pink, w: 0.14, k: 2 }), 0, Y + 0.05, -9);
      const lCo = lbl(K.root, 'Group coordinator', { size: 0.7, color: '#ffe0f4', border: PAL.pink }, 3.2, Y + 7.6, -9);
      const PX = [-6, -2, 2, 6], PZ = -1.5;
      const plin = PX.map((x, i) => { const g = new THREE.Group(); place(K.root, g, x, Y, PZ); const pm = mesh(new THREE.CylinderGeometry(1.05, 1.25, 0.7, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); pm.position.y = 0.35; g.add(pm); const top = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.06, 6), glowMat(PAL.cyan, 1.2)); top.position.y = 0.73; g.add(top); const b = bit({ color: C.msg, scale: 0.7 }); b.at(0, 0.76, 0); g.add(b.g); return { g, top }; });
      const pl = PX.map((x, i) => lbl(K.root, `P${i}`, { size: 0.6, color: '#cfefff', bg: null, font: MONO }, x, Y + 2.4, PZ));
      const MA = [-7.5, Y, 6.5], MB = [7.5, Y, 6.5];
      const A = place(K.root, tower({ h: 3.6, w: 2.6, d: 2.6, color: 0x33437e, seed: 32, roof: false }), ...MA);
      const B = place(K.root, tower({ h: 3.6, w: 2.6, d: 2.6, color: 0x3a3570, seed: 33, roof: false }), ...MB);
      const lA = lbl(K.root, 'A', { size: 0.8, color: '#dfe6ff', border: PAL.indigo }, MA[0], Y + 5.3, MA[2]);
      const lB = lbl(K.root, 'B', { size: 0.8, color: '#dfe6ff', border: PAL.indigo }, MB[0], Y + 5.3, MB[2]);
      const toA = PX.map((x) => beam([[x, Y + 0.9, PZ + 0.6], [lerp(x, MA[0], 0.5), Y + 2.6, 3], [MA[0] + 0.8, Y + 2.2, MA[2] - 1.2]], { color: PAL.cyan, r: 0.07, k: 1.6 }));
      const toB = PX.map((x) => beam([[x, Y + 0.9, PZ + 0.6], [lerp(x, MB[0], 0.5), Y + 2.6, 3], [MB[0] - 0.8, Y + 2.2, MB[2] - 1.2]], { color: PAL.indigo, r: 0.07, k: 1.8 }));
      for (const b of [...toA, ...toB]) K.root.add(b.g);
      const hbA = beam([[MA[0], Y + 4.0, MA[2]], [-4, Y + 6.5, -2], [-1.2, Y + 6.5, -8]], { color: PAL.pink, r: 0.035, k: 0.8 });
      const hbB = beam([[MB[0], Y + 4.0, MB[2]], [4, Y + 6.5, -2], [1.2, Y + 6.5, -8]], { color: PAL.pink, r: 0.035, k: 0.8 });
      K.root.add(hbA.g, hbB.g);
      const pulses = [0, 1, 2, 3].map(() => place(K.root, packet(PAL.pink, 0.34)));
      const cr = place(K.root, crown(PAL.amber, 1.1));
      const lJoin = [tagAmb(K.root, 'Rejoin', MA[0], Y + 6.6, MA[2], 0.62), tagAmb(K.root, 'Rejoin', MB[0], Y + 6.6, MB[2], 0.62)];
      const lPlan = tagAmb(K.root, 'Leader\'s plan: P0 P1 → A · P2 P3 → B', 0, Y + 4.6, 2, 0.62);
      const lDead = tagBad(K.root, '✕ Heartbeat timeout', MB[0] - 3.0, Y + 5.4, MB[2] + 1, 0.62);
      const boom = place(K.root, burst({ color: PAL.red, n: 24, spread: 2.5, up: 2.5 }), MB[0], Y + 3, MB[2]);
      const tHb = K.say('send heartbeats'), tJoin = K.say('When B joins'), tN = K.say('heartbeat reply tells'), tL = K.say('A leader is chosen'), tPlan = K.say('computes the assignment'), tDead = K.say('When B\'s heartbeat stops'), tBack = K.say('go back to A'), tStop = K.say('the old owner must stop');
      return { coord, beacon, lCo, plin, pl, A, B, lA, lB, toA, toB, hbA, hbB, pulses, cr, lJoin, lPlan, lDead, boom, MA, MB, tHb, tJoin, tN, tL, tPlan, tDead, tBack, tStop };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-1, 5, p), lerp(19, 18, p), lerp(27, 26, p)], [lerp(3.5, 4.5, p), 2.2, lerp(-0.5, 0.5, p)], 38);
      K.fx.dof(0.5, 0.28, 1.8);
      s.coord.blink(lt);
      const bUp = eBack(P(lt, s.tJoin - 0.3, s.tJoin + 0.5)), dead = P(lt, s.tDead + 0.5, s.tDead + 0.9);
      s.B.g.visible = bUp > 0.02; s.B.g.scale.set(1, Math.max(0.02, bUp), 1); s.lB.show(bUp);
      s.B.hot(dead).load(1 - dead * 0.8); s.A.load(1); s.A.blink(lt); s.B.blink(lt); s.lA.show(1);
      s.boom.play(P(lt, s.tDead + 0.5, s.tDead + 1.5));
      s.lDead.show(pulse(lt, s.tDead + 0.6, d - 0.3, 0.25));
      // 心跳：成员 → 协调器，再回复
      const hb = (beamO, t0, from, to, pk, col) => {
        const per = 1.7, k = ((lt - t0) % per + per) % per / per, n = Math.floor((lt - t0) / per);
        if (lt < t0 || lt > to) { pk.show(0); return; }
        const u = k < 0.5 ? eIO(k * 2) : 1 - eIO((k - 0.5) * 2); const pp = beamO.at(u); pk.at(pp.x, pp.y, pp.z).show(pulse(k, 0, 1, 0.08)).color(col(n, k));
      };
      const reply = (n, k) => PAL.pink;
      hb(s.hbA, s.tHb - 1.0, 0, d, s.pulses[0], reply);
      hb(s.hbB, s.tJoin + 0.4, 0, s.tDead, s.pulses[1], reply);
      // 重新加入的通知（心跳回复里捎带）
      const nk = P(lt, s.tN, s.tN + 0.8);
      [s.hbA, s.hbB].forEach((bm, i) => { const pk = s.pulses[2 + i]; if (nk > 0 && nk < 1) { const pp = bm.at(1 - eIO(nk)); pk.at(pp.x, pp.y, pp.z).color(PAL.amber).show(1.4); } else pk.show(0); });
      s.lJoin.forEach((l) => l.show(pulse(lt, s.tN + 0.7, s.tL + 0.2, 0.25)));
      s.hbA.flow(lt * 0.6).draw(eOut(P(lt, s.tHb - 1.2, s.tHb - 0.4))); s.hbB.flow(lt * 0.6).draw(eOut(P(lt, s.tJoin + 0.2, s.tJoin + 0.8)) * (1 - P(lt, s.tDead + 0.4, s.tDead + 1.0)));
      setGlow(s.beacon.mat, PAL.pink, 1.4 + Math.max(0, Math.sin(lt * 4)) * 1.2);
      // 分配连线
      const off = 1 - eIO(P(lt, s.tN + 0.5, s.tN + 1.0)), planOn = s.tPlan + 1.0;
      s.toA.forEach((b, i) => {
        let v = lt < s.tN + 0.5 ? 1 : off;
        if (i < 2) v = Math.max(v, eOut(P(lt, planOn, planOn + 0.6)));
        else v = Math.max(v, eOut(P(lt, s.tBack, s.tBack + 0.7)));
        b.flow(lt).draw(v);
      });
      s.toB.forEach((b, i) => { const v = i < 2 ? 0 : eOut(P(lt, planOn + 0.2, planOn + 0.8)) * (1 - eIO(P(lt, s.tDead + 0.7, s.tDead + 1.2))); b.flow(lt).draw(v).color(PAL.indigo, 1.8); });
      const ck = eBack(P(lt, s.tL, s.tL + 0.6)); s.cr.g.position.set(s.MA[0], Y + 4.5 + Math.sin(lt * 2) * 0.1, s.MA[2]); s.cr.g.rotation.y = lt; s.cr.show(ck);
      s.lPlan.show(pulse(lt, s.tPlan, s.tDead - 0.2, 0.25));
      // 分区底座：无人负责时变暗
      const own = lt > s.tN + 0.8 && lt < planOn + 0.4;
      s.plin.forEach((pp, i) => { const orphan = own || (i >= 2 && lt > s.tDead + 1.0 && lt < s.tBack + 0.5); setGlow(pp.top.material, orphan ? PAL.amber : PAL.cyan, orphan ? 0.9 + 0.6 * Math.abs(Math.sin(lt * 6)) : 1.2); });
      s.pl.forEach((l) => l.show(1)); s.lCo.show(1);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tStop - 0.2, s.tStop + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 330, 530, { tag: 'HANDOFF', title: 'Old owner stops first', lines: [['Then the new one takes over', H.COL.mute], ['Or both may process at once', H.COL.red]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 任务三：副本与 ISR ─────────
  replicate: {
    mood: 'calm', stage: 'Mission 3 · Replicas & ISR',
    build(K) {
      place(K.root, island({ r: 14.5, seed: 81, tiles: true }), 0, 0, 0);
      const ZR = [-6, -2, 2, 6], X0 = -2.5, CELL = 1.4, ST = 9, N = 7;
      const rails = ZR.map((z) => place(K.root, rail(N, { cell: CELL, start: ST, w: 1.8 }), X0, Y, z));
      const brk = ZR.map((z, i) => place(K.root, tower({ h: 2.6, w: 2.2, d: 2.2, color: i ? 0x33437e : 0x463a7e, seed: 41 + i, roof: false }), X0 - 3.4, Y, z));
      const bl = ZR.map((z, i) => lbl(K.root, i ? `Replica ${i + 1}` : 'Replica 1 · Leader', { size: 0.6, color: i ? '#dfe6ff' : '#ffe7b0', border: i ? PAL.indigo : PAL.amber }, X0 - 3.4, Y + 4.0, z));
      const cr = place(K.root, crown(PAL.amber, 0.9), X0 - 3.4, Y + 3.0, ZR[0]);
      const prod = place(K.root, tower({ h: 4.4, w: 2.6, d: 2.6, color: 0x463a7e, seed: 45 }), -12, Y, -6);
      const lProd = lbl(K.root, 'Producer', { size: 0.62, color: '#e6dcff', border: PAL.indigo }, -12, Y + 6.2, -6);
      // 每个副本持有的偏移量 → 出现时刻
      const tW = K.say('Producers write to the leader'), tPull = K.say('followers pull from it'), tC13 = K.say('The committed offset is thirteen'), tTwo = K.say('just wrote two more'), tUp = K.say('Replicas two and three'), tIsr = K.say('stay in the ISR'), tLag = K.say('Replica four lags'), tOut = K.say('removed for now'), tCommit = K.say('once every ISR replica');
      const has = [{}, {}, {}, {}];
      for (let o = 9; o <= 12; o++) { has[0][o] = -1; has[1][o] = -1; has[2][o] = -1; }
      has[3][9] = -1; has[3][10] = -1;
      has[0][13] = tW + 0.3; has[1][13] = tPull + 0.3; has[2][13] = tPull + 0.7; has[3][11] = tPull + 1.6;
      has[0][14] = tTwo + 0.1; has[0][15] = tTwo + 0.8; has[1][14] = tUp - 0.6; has[2][14] = tUp - 0.3; has[1][15] = tUp + 0.1; has[2][15] = tUp + 0.4;
      const bits = ZR.map(() => Array.from({ length: N }, () => place(K.root, bit({ color: C.msg, scale: 0.68 }))));
      const flyP = [0, 1, 2].map(() => place(K.root, bit({ color: C.msg, scale: 0.68 })));
      // 提交线
      const wall = new THREE.Group(); K.root.add(wall);
      const wm = glowMat(PAL.lime, 0.8, { opacity: 0.22, additive: true, side: THREE.DoubleSide });
      const wp = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 2.2), wm); wp.rotation.y = Math.PI / 2; wp.position.y = 1.1; wall.add(wp);
      const wb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 15.6), glowMat(PAL.lime, 2.4)); wb.position.y = 2.2; wall.add(wb);
      const wb2 = wb.clone(); wb2.position.y = 0.4; wall.add(wb2);
      const lWall = tagOk(K.root, 'Committed · 13', 0, 0, 0, 0.62);
      const lUnc = tagAmb(K.root, 'Uncommitted', 0, 0, 0, 0.58);
      // ISR 框
      const isr = new THREE.Group(); K.root.add(isr); const im = glowMat(PAL.amber, 2.0);
      const iE = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), im); isr.add(m); return m; });
      const lIsr = lbl(K.root, 'ISR', { size: 0.8, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO }, 0, 0, 0);
      const lLag = tagBad(K.root, 'Lagging · out of ISR', 0, 0, 0, 0.6);
      const pulls = ZR.slice(1).map(() => place(K.root, packet(PAL.indigo, 0.3)));
      return { ZR, X0, CELL, ST, N, rails, brk, bl, cr, prod, lProd, has, bits, flyP, wall, wm, lWall, lUnc, isr, iE, lIsr, lLag, pulls, tW, tPull, tC13, tTwo, tUp, tIsr, tLag, tOut, tCommit };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(12, 9, p), lerp(20, 19, p), lerp(21, 22, p)], [lerp(-0.5, 0.5, p), 0.6, 0.3], 40);
      K.fx.dof(0.5, 0.3, 1.8);
      const cx = (o) => s.X0 + (o - s.ST) * s.CELL;
      s.prod.blink(lt); s.brk.forEach((b) => b.blink(lt)); s.bl.forEach((l) => l.show(1)); s.lProd.show(1);
      s.cr.g.rotation.y = lt; s.cr.g.position.y = Y + 3.2 + Math.sin(lt * 2) * 0.08; s.cr.show(1);
      const committed = lt > s.tCommit + 0.3 ? lerp(13, 15, eIO(P(lt, s.tCommit + 0.3, s.tCommit + 1.1))) : 13;
      const lag = P(lt, s.tOut - 0.1, s.tOut + 0.6);
      // 复制：Leader 格子 → Follower 格子（Follower 主动来拉）
      let fi = 0; s.flyP.forEach((f) => f.show(0));
      s.ZR.forEach((z, r) => {
        const z2 = z + (r === 3 ? eOut(lag) * 1.6 : 0);
        s.rails[r].g.position.z = z2; s.brk[r].g.position.z = z2; s.bl[r].g.position.z = z2;
        s.bits[r].forEach((b, i) => {
          const o = s.ST + i, ta = s.has[r][o];
          if (ta === undefined || lt < ta) { b.show(0); return; }
          const fresh = lt - ta < 0.15, unc = o > committed + 0.01 && lt > s.tC13;
          b.at(cx(o), Y + 0.45, z2 - 0.3).face(0.4).tint(r === 3 && lag > 0.5 ? 0x8a6a8a : unc ? PAL.amber : C.msg, unc ? 0.4 : 0.32).squash(fresh ? 0.7 : 1).show(1);
        });
        for (let i = 0; i < s.N; i++) s.rails[r].pad(i, PAL.cyan, s.ST + i <= committed && lt > s.tC13 && (r < 3 || s.ST + i <= 10) ? 0.45 : 0.1);
        s.rails[r].color(r === 3 && lag > 0.5 ? PAL.red : PAL.cyan, r === 3 && lag > 0.5 ? 1.0 : 1.5);
        if (r > 0) {
          let pk = 0;
          for (const [os, ta] of Object.entries(s.has[r])) {
            if (ta < 0) continue; const o = +os, k = P(lt, ta - 0.6, ta);
            if (k > 0 && k < 1 && fi < s.flyP.length) { s.flyP[fi++].at(...arcPos([cx(o), Y + 0.45, s.ZR[0] - 0.3], [cx(o), Y + 0.45, z2 - 0.3], eIO(k), 2.6)).face(0).tint(C.msg).show(1); }
            const kq = P(lt, ta - 1.0, ta - 0.6); if (kq > 0 && kq < 1) { pk = 1; s.pulls[r - 1].at(lerp(s.X0 - 2.2, s.X0 - 2.2, kq), Y + 2.6 + hop(kq) * 0.8, lerp(z2, s.ZR[0], eIO(kq))); }
          }
          s.pulls[r - 1].show(pk);
        }
      });
      // 生产者写 Leader
      for (const o of [13, 14, 15]) { const ta = s.has[0][o], k = P(lt, ta - 0.8, ta); if (k > 0 && k < 1 && fi < s.flyP.length) s.flyP[fi++].at(...arcPos([-10.6, Y + 3.5, -6], [cx(o), Y + 0.45, s.ZR[0] - 0.3], eIO(k), 3.5)).face(Math.PI / 2).tint(C.msg).show(1); }
      // 提交线
      const wa = eOut(P(lt, s.tC13 - 0.2, s.tC13 + 0.4)), wx = cx(committed) + s.CELL / 2;
      s.wall.position.set(wx, Y + 0.2, 0.8); s.wall.visible = wa > 0.01; s.wall.scale.set(1, Math.max(0.01, wa), 1);
      s.lWall.g.position.set(wx, Y + 3.3, -8.6); s.lWall.set(`Committed · ${Math.round(committed)}`).show(wa);
      s.lUnc.g.position.set(cx(14.5), Y + 2.0, s.ZR[0] - 0.3); s.lUnc.show(pulse(lt, s.tTwo + 0.9, s.tCommit + 0.4, 0.25));
      // ISR 框：先框住全部，副本四落后后收缩
      const ia = eOut(P(lt, s.tUp - 0.4, s.tUp + 0.3)), zf = lerp(8.4, 3.6, eIO(lag)), zb = -7.6, xl = s.X0 - 5.2, xr = cx(15) + 1.3;
      const E = [[(xl + xr) / 2, zb, xr - xl, 0.12], [(xl + xr) / 2, zf, xr - xl, 0.12], [xl, (zb + zf) / 2, 0.12, zf - zb], [xr, (zb + zf) / 2, 0.12, zf - zb]];
      s.iE.forEach((m, i) => { const [x, z, w, dd] = E[i]; m.position.set(x, Y + 0.08, z); m.scale.set(w, 1, dd); });
      s.isr.visible = ia > 0.01; setGlow(s.iE[0].material, PAL.amber, 2.0 * ia + 0.3 * pulse(lt, s.tIsr - 0.2, s.tIsr + 0.8, 0.2));
      s.lIsr.g.position.set(xr + 0.2, Y + 0.6, zb - 0.4); s.lIsr.show(ia);
      s.lLag.g.position.set(cx(10), Y + 2.2, s.ZR[3] + 1.6 * eOut(lag) - 0.3); s.lLag.show(pulse(lt, s.tLag + 0.2, d - 0.3, 0.25));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tCommit - 0.2, s.tCommit + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 330, 530, { tag: 'COMMIT', title: 'Committed when ISR syncs', lines: [['Slow replicas leave the ISR', H.COL.mute]], color: H.COL.lime, a, size: 23 });
    },
  },

  // ───────── 首领：Leader 宕机（ACK 设置） ─────────
  acks: {
    mood: 'boss', stage: 'Boss · Leader Crash',
    build(K) {
      place(K.root, island({ r: 15, seed: 91, tiles: true }), 0, 0, 0);
      const prod = place(K.root, tower({ h: 5, w: 3, d: 3, color: 0x463a7e, seed: 51 }), -10, Y, 1);
      const lProd = lbl(K.root, 'Producer', { size: 0.62, color: '#e6dcff', border: PAL.indigo }, -10, Y - 0.2, 4.0);
      const SP = [[-1.5, 0], [5.5, -4.5], [5.5, 4.5]];
      const si = SP.map(([x, z], i) => place(K.root, silo({ r: 1.5, h: 3.2, color: i ? PAL.indigo : PAL.amber }), x, Y, z));
      const sl = SP.map(([x, z], i) => lbl(K.root, i ? `Follower ${i}` : 'Leader', { size: 0.6, color: i ? '#dfe6ff' : '#ffe7b0', border: i ? PAL.indigo : PAL.amber }, x, Y - 0.2, z + 2.4));
      const pullB = [1, 2].map((i) => beam([[SP[0][0] + 1.2, Y + 2.2, SP[0][1]], [lerp(SP[0][0], SP[i][0], 0.5), Y + 3.2, SP[i][1] * 0.6], [SP[i][0] - 1.2, Y + 2.2, SP[i][1]]], { color: PAL.indigo, r: 0.04, k: 1.0 }));
      for (const b of pullB) K.root.add(b.g);
      const cr = place(K.root, crown(PAL.amber, 1));
      const msg = [0, 1, 2].map(() => place(K.root, bit({ color: C.msg, scale: 0.9 })));
      const copies = [1, 2].map(() => place(K.root, bit({ color: C.msg, scale: 0.8 })));
      const ack = place(K.root, packet(PAL.lime, 0.45));
      const mode = lbl(K.root, '', { size: 0.85, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO }, -10, Y + 9.4, 1);
      const lProdS = lbl(K.root, '', { size: 0.6, color: '#e6ffd6', bg: GREEN_BG, border: PAL.lime }, -6.5, Y + 6.0, 1);
      const lLost0 = tagBad(K.root, 'Lost? Nobody knows', -5.5, Y + 3.8, 2.2, 0.62);
      const lDown = tagBad(K.root, '✕ Crashed', SP[0][0], Y + 6.0, SP[0][1], 0.7);
      const lGone = tagBad(K.root, 'Acked, yet lost!', -5.5, Y + 3.6, 2, 0.66);
      const lNew = tagOk(K.root, 'New leader ✓ has it', SP[1][0], Y + 6.4, SP[1][1], 0.62);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }), SP[0][0], Y + 3, SP[0][1]);
      const poof = place(K.root, burst({ color: PAL.red, n: 12, size: 0.1, spread: 1, up: 1 }));
      const t0 = K.say('With ACK zero'), tL0 = K.say('goes unnoticed'), t1 = K.say('With ACK one'), tRecv = K.say('the leader confirms right away'), tX = K.say('crashes before replicating'), tGone = K.say('that message is gone'), tR = K.say('Strike back'), tAll = K.say('with ACK all'), tConf = K.say('then confirms'), tNew = K.say('the new leader still has');
      const tAck2 = Math.max(tConf + 0.1, tAll + 2.9), tX2 = tNew - 1.4;
      return { prod, lProd, SP, si, sl, pullB, cr, msg, copies, ack, mode, lProdS, lLost0, lDown, lGone, lNew, boom, poof, t0, tL0, t1, tRecv, tX, tGone, tR, tAll, tConf, tNew, tAck2, tX2 };
    },
    update(s, lt, d, K) {
      const bad = lt < s.tR;
      K.fx.mood(0xff2244, bad ? 0.5 + 0.15 * pulse(lt, s.tX, s.tR, 0.3) : 0.5 * (1 - P(lt, s.tR, s.tR + 1.5)) + 0.3 * pulse(lt, s.tX2, s.tNew, 0.2) * (1 - P(lt, s.tNew, s.tNew + 1)));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-1, 4, p), lerp(16, 15, p), lerp(27, 25, p)], [lerp(2.2, 3, p), 2.4, 0.5], 38);
      K.fx.dof(0.5, 0.28, 1.8);
      const rw = pulse(lt, s.tR - 0.1, s.tR + 0.7, 0.2); K.fx.flash(0.6, 0.8, 1, rw * 0.35);
      const crash1 = lt > s.tX && lt < s.tR, crash2 = lt > s.tX2;
      K.cam.shake(0.3 * (pulse(lt, s.tX - 0.1, s.tX + 0.8, 0.15) + pulse(lt, s.tX2 - 0.1, s.tX2 + 0.8, 0.15)));
      s.prod.blink(lt); s.lProd.show(1);
      const LP = s.SP[0], top = (i) => [s.SP[i][0], Y + 3.45, s.SP[i][1]], pOut = [-8.4, Y + 3, 1];
      // Leader 宕机：变红、下沉、倾斜
      const ck = crash1 ? eOut(P(lt, s.tX, s.tX + 0.7)) : crash2 ? eOut(P(lt, s.tX2, s.tX2 + 0.7)) : 0;
      s.si[0].g.position.y = Y - ck * 1.0; s.si[0].g.rotation.z = ck * 0.35; s.si[0].color(ck > 0.1 ? PAL.red : PAL.amber).fill(ck > 0.1 ? 0.05 : 0.5);
      s.boom.play(crash1 ? P(lt, s.tX, s.tX + 1.1) : crash2 ? P(lt, s.tX2, s.tX2 + 1.1) : 0);
      s.lDown.show(crash1 ? pulse(lt, s.tX + 0.3, s.tR - 0.1, 0.2) : crash2 ? pulse(lt, s.tX2 + 0.3, d, 0.2) : 0);
      s.sl[0].show(1 - ck); s.sl[1].show(1); s.sl[2].show(1);
      s.si[1].color(PAL.indigo).fill(0.5); s.si[2].color(PAL.indigo).fill(0.5);
      // 王冠：Leader → Follower 1
      const cm = eIO(P(lt, s.tNew - 0.6, s.tNew + 0.2));
      const ca = top(0), cb = top(1); s.cr.g.position.set(...arcPos([ca[0], ca[1] + 1.6, ca[2]], [cb[0], cb[1] + 1.6, cb[2]], cm, 3)); s.cr.g.rotation.y = lt; s.cr.show(ck > 0.5 && cm < 0.02 ? 0 : 1);
      // 模式标牌
      const md = lt < s.t1 - 0.2 ? 'ACK = 0' : lt < s.tR + 0.3 ? 'ACK = 1' : 'ACK = all';
      s.mode.set(md).show(eOut(P(lt, s.t0 - 0.4, s.t0)));
      // 第 0 条：发出就不管，半路丢了
      { const b = s.msg[0], ts = s.t0 + 0.4, k = P(lt, ts, ts + 1.0); if (k > 0 && k < 1) { b.at(...arcPos(pOut, [-5, Y + 2.2, 2.0], k, 2.5)).face(Math.PI / 2).tint(k > 0.85 ? PAL.red : C.msg, 0.45).show(1 - P(k, 0.85, 1)); } else b.show(0); s.poof.at(-5, Y + 2.2, 2.0).play(P(lt, ts + 0.85, ts + 1.6)); }
      s.lLost0.show(pulse(lt, s.tL0 - 0.3, s.t1 - 0.2, 0.25));
      // 第 1 条：Leader 收下就回执，随后宕机，消息没了
      { const b = s.msg[1], ts = s.t1 + 0.3, k = P(lt, ts, ts + 0.9);
        if (lt < ts || lt > s.tR) b.show(0);
        else if (k < 1) b.at(...arcPos(pOut, top(0), eIO(k), 3)).face(Math.PI / 2).tint(C.msg).show(1);
        else { const f = crash1 ? P(lt, s.tX, s.tX + 0.9) : 0, tp = top(0); b.at(tp[0] + f * 1.5, tp[1] - ck * 1.0 + hop(f) * 1.5 - f * f * 3, tp[2]).face(Math.PI / 2).tint(crash1 ? PAL.red : C.msg, 0.45).show(1 - P(f, 0.6, 1)); } }
      // 第 2 条：ACK=all，等 Follower 拉齐再确认
      { const b = s.msg[2], ts = s.tAll + 0.2, k = P(lt, ts, ts + 0.9);
        if (lt < ts) b.show(0);
        else if (k < 1) b.at(...arcPos(pOut, top(0), eIO(k), 3)).face(Math.PI / 2).tint(C.msg).show(1);
        else { const tp = top(0); b.at(tp[0], tp[1] - ck * 1.0, tp[2]).face(Math.PI / 2).tint(crash2 ? PAL.red : C.msg, 0.4).show(1 - P(lt, s.tX2 + 0.3, s.tX2 + 0.9)); } }
      s.copies.forEach((b, i) => {
        const tc = s.tAll + 1.5 + i * 0.5, k = P(lt, tc, tc + 0.7);
        if (lt < tc) { b.show(0); return; }
        const tp = top(i + 1); b.at(...arcPos(top(0), tp, eIO(k), 2.6)).face(0.3).tint(i === 0 && lt > s.tNew ? PAL.lime : C.msg, i === 0 && lt > s.tNew ? 0.6 : 0.32).show(1);
      });
      s.pullB.forEach((b, i) => b.flow(lt).draw(eOut(P(lt, s.tAll + 1.0, s.tAll + 1.5))).alpha(lt > s.tR ? 1 : 0.0001));
      // 回执
      const ackT = lt < s.tR ? s.tRecv + 0.6 : s.tAck2, ak = P(lt, ackT, ackT + 0.7);
      if (ak > 0 && ak < 1 && (lt < s.tX || lt > s.tR)) s.ack.at(...arcPos(top(0), pOut, eIO(ak), 2.5)).show(1); else s.ack.show(0);
      const ps = lt < s.t1 ? (lt > s.t0 + 0.6 ? '✓ Sent (no ack)' : '') : lt < s.tR ? (lt > s.tRecv + 1.3 ? '✓ Acked' : '') : (lt > s.tAck2 + 0.7 ? '✓ Acked (ISR has it)' : lt > s.tAll + 0.3 ? '… waiting for ISR' : '');
      s.lProdS.set(ps, ps.startsWith('…') ? '#ffe7b0' : '#e6ffd6').show(ps ? 1 : 0);
      s.lGone.show(pulse(lt, s.tGone - 0.2, s.tR - 0.1, 0.25));
      s.lNew.show(pulse(lt, s.tNew + 0.1, d, 0.25));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.t0 - 0.3, s.t0 + 0.3)) * (1 - eIn(P(lt, s.tNew - 0.1, s.tNew + 0.2)));
      if (a > 0.003) {
        const x0 = 1330, y0 = 400, w = 530;
        H.panel(x0, y0, w, 340, { accent: H.COL.amber, a });
        H.txt('ACK SETTING', x0 + 24, y0 + 42, { size: 22, weight: 800, color: H.COL.amber, a });
        const rows = [['ACK = 0', 1.0, 0.1, s.t0], ['ACK = 1', 0.7, 0.5, s.t1], ['ACK = all', 0.3, 0.9, s.tAll]];
        const cur = lt < s.t1 - 0.2 ? 0 : lt < s.tR + 0.3 ? 1 : 2;
        rows.forEach(([nm, sp, du, t0], i) => {
          const ra = a * eOut(P(lt, t0 - 0.3, t0 + 0.2)) * (i === cur ? 1 : 0.4), y = y0 + 92 + i * 84;
          H.txt(nm, x0 + 24, y, { size: 28, weight: 800, f: H.MONO, color: i === cur ? H.COL.ink : H.COL.mute, a: ra });
          H.statBar(x0 + 220, y - 14, 290, 'Speed', sp, { color: H.COL.cyan, a: ra, size: 20 });
          H.statBar(x0 + 220, y + 20, 290, 'Durable', du, { color: H.COL.lime, a: ra, size: 20 });
        });
        H.txt('Needs more than the leader in ISR', x0 + 24, y0 + 320, { size: 21, weight: 600, color: H.COL.mute, a: a * eOut(P(lt, s.tAll + 0.5, s.tAll + 1.0)) });
      }
      const r = pulse(lt, s.tR - 0.1, s.tR + 1.1, 0.2);
      if (r > 0) { H.x.save(); H.x.globalAlpha = r; for (let i = 0; i < 18; i++) { H.x.fillStyle = `rgba(160,220,255,${0.05 + rnd(i + Math.floor(lt * 20)) * 0.08})`; H.x.fillRect(0, rnd(i * 3 + Math.floor(lt * 30)) * 1080, 1920, 2 + rnd(i) * 6); } H.x.restore(); H.txt('↺ RELOAD', 960, 560, { size: 64, weight: 800, align: 'center', color: '#bfe8ff', a: r, glow: 24 }); }
    },
  },

  // ───────── 首领：消费者崩溃（投递语义） ─────────
  semantics: {
    mood: 'boss', stage: 'Boss · Consumer Crash',
    build(K) {
      place(K.root, island({ r: 15, seed: 95, tiles: true }), 0, 0, 0);
      const LZ = [-5, 5], X0 = -12, CELL = 1.5, ST = 5;
      const tA = K.say('Commit first'), tCrA = K.say('crash before processing'), tNoA = K.say('nobody ever processes'), tMostA = K.say('That\'s at-most-once');
      const tB = K.say('Process first'), tCrB = K.say('crash before committing'), tRe = K.say('read again after restart'), tLeastB = K.say('That\'s at-least-once');
      const L = LZ.map((z, li) => {
        const r = place(K.root, rail(5, { cell: CELL, start: ST }), X0, Y, z);
        const bits = Array.from({ length: 5 }, () => place(K.root, bit({ color: C.msg, scale: 0.72 })));
        const fl = place(K.root, flag(PAL.cyan, 2.4));
        const fll = lbl(K.root, '', { size: 0.58, color: '#cfefff', border: PAL.cyan, font: MONO }, 0, 0, 0);
        const cw = place(K.root, tower({ h: 3.4, w: 2.4, d: 2.4, color: 0x33437e, seed: 61 + li, roof: false }), 0, Y, z);
        const db = place(K.root, silo({ r: 1.4, h: 3.0, color: PAL.indigo }), 8, Y, z);
        const dbl = lbl(K.root, '', { size: 0.58, color: '#dfe6ff', border: PAL.indigo, font: MONO }, 8, Y + 4.6, z);
        const name = lbl(K.root, li ? 'Process, then commit' : 'Commit, then process', { size: 0.66, color: '#ffffff', border: li ? PAL.lime : PAL.red }, X0 + 3, Y + 2.8, z - 1.6);
        const pk = [0, 1, 2, 3].map(() => place(K.root, packet(PAL.cyan, 0.4)));
        const boom = place(K.root, burst({ color: PAL.red, n: 24, spread: 2.2, up: 2.4 }), 0, Y + 2.5, z);
        const crashL = tagBad(K.root, '✕ Crash', 0, Y + 5.2, z, 0.65);
        const res = lbl(K.root, li ? 'At-least-once · dupes' : 'At-most-once · may lose', { size: 0.72, color: li ? '#ffe0f4' : '#ffd1d6', bg: li ? 'rgba(60,10,48,0.88)' : RED_BG, border: li ? PAL.pink : PAL.red }, 4, Y + 6.6, z);
        return { z, r, bits, fl, fll, cw, db, dbl, name, pk, boom, crashL, res };
      });
      // 时间表：fetch=[偏移量, 时刻]、toDB=[偏移量, 时刻]、commit=[新偏移量, 时刻]、crash=[开始, 重启]
      L[0].fetch = [[7, tA + 0.1], [8, tNoA - 0.1]]; L[0].toDB = [[8, tNoA + 0.8]]; L[0].commit = [[8, tA + 0.9], [9, tNoA + 1.4]]; L[0].crash = [tCrA + 0.3, tNoA - 0.5]; L[0].held = [7, tA + 0.7, tCrA + 0.3];
      L[1].fetch = [[7, tB + 0.1], [7, tRe + 0.1]]; L[1].toDB = [[7, tB + 1.0], [7, tRe + 0.9]]; L[1].commit = [[8, tRe + 1.6]]; L[1].crash = [tCrB + 0.3, tRe - 0.4]; L[1].held = null;
      L[0].lost = tagBad(K.root, '7 · never processed', X0 + 2 * CELL, Y + 0.9, LZ[0] + 2.3, 0.58);
      L[1].dup = lbl(K.root, '7 processed twice', { size: 0.62, color: '#ffe0f4', bg: 'rgba(60,10,48,0.88)', border: PAL.pink }, 8, Y + 6.0, LZ[1]);
      return { L, X0, CELL, ST, tA, tCrA, tNoA, tMostA, tB, tCrB, tRe, tLeastB };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.45 + 0.1 * Math.sin(lt * 2));
      const k = eIO(P(lt, s.tB - 1.0, s.tB + 0.6));
      camLerp(K, [[-2, 17, 16], [-1.5, 0.5, -4.5]], [[-2, 17, 26], [-1.5, 0.5, 5.5]], k, 40);
      K.fx.dof(0.5, 0.3, 1.8);
      const cx = (o) => s.X0 + (o - s.ST) * s.CELL;
      let fl = 0, shake = 0;
      s.L.forEach((ln, li) => {
        const crashing = lt > ln.crash[0] && lt < ln.crash[1];
        const ck = pulse(lt, ln.crash[0], ln.crash[1], 0.15);
        ln.cw.hot(ck).load(1 - ck * 0.8).blink(lt); ln.boom.play(P(lt, ln.crash[0], ln.crash[0] + 1.0));
        ln.crashL.show(pulse(lt, ln.crash[0] + 0.2, ln.crash[1], 0.2));
        fl = Math.max(fl, pulse(lt, ln.crash[0], ln.crash[0] + 0.5, 0.1)); shake = Math.max(shake, pulse(lt, ln.crash[0] - 0.1, ln.crash[0] + 0.7, 0.15));
        // 书签
        let o = 7; for (const [no, t] of ln.commit) if (lt > t) o = lerp(o, no, eIO(P(lt, t, t + 0.35)));
        const fx = cx(o) - s.CELL / 2; ln.fl.g.position.set(fx, Y + 0.36, ln.z + 1.25);
        ln.fll.g.position.set(fx + 0.7, Y + 3.4, ln.z + 1.25); ln.fll.set(`commit → ${Math.round(o)}`).show(1);
        // 消息格子
        ln.bits.forEach((b, i) => { const oo = s.ST + i, lost = li === 0 && oo === 7 && lt > s.tNoA; b.at(cx(oo), Y + 0.45, ln.z - 0.3).face(0.3).tint(lost ? PAL.red : C.msg, lost ? 0.5 : 0.32).show(1); });
        // 数据包：日志 → 消费者 → 业务库
        let pi = 0; ln.pk.forEach((pk) => pk.show(0));
        const cwp = [0, Y + 2.6, ln.z], dbp = [8, Y + 3.6, ln.z];
        for (const [oo, t] of ln.fetch) { const kk = P(lt, t, t + 0.6); if (kk > 0 && kk < 1) ln.pk[pi++].at(...arcPos([cx(oo), Y + 1.0, ln.z - 0.3], cwp, eIO(kk), 2.4)).color(PAL.cyan).show(1); }
        for (const [oo, t] of ln.toDB) { const kk = P(lt, t, t + 0.6); if (kk > 0 && kk < 1) ln.pk[pi++].at(...arcPos(cwp, dbp, eIO(kk), 2)).color(PAL.lime).show(1); }
        if (ln.held) { const [, t0, t1] = ln.held; if (lt > t0 && lt < t1 + 0.4) ln.pk[pi++].at(cwp[0], cwp[1] + 1.4 + Math.sin(lt * 4) * 0.1, cwp[2]).color(PAL.cyan).show(1 - P(lt, t1, t1 + 0.4)); }
        // 业务库记录
        const got = ln.toDB.filter(([, t]) => lt > t + 0.6).map(([oo]) => oo);
        ln.dbl.set(got.length ? `done: ${got.join(', ')}` : 'done: —', got.length > 1 && got[0] === got[1] ? '#ffe0f4' : '#dfe6ff').show(1);
        ln.db.color(got.length > 1 && got[0] === got[1] ? PAL.pink : PAL.indigo).fill(0.2 + got.length * 0.25);
        ln.name.show(1);
      });
      K.fx.flash(1, 0.15, 0.25, 0.22 * fl); K.cam.shake(0.3 * shake);
      s.L[0].lost.show(pulse(lt, s.tNoA + 0.2, d, 0.25));
      s.L[0].res.show(pulse(lt, s.tMostA - 0.2, d, 0.25));
      s.L[1].dup.show(pulse(lt, s.tRe + 1.6, d, 0.25));
      s.L[1].res.show(pulse(lt, s.tLeastB - 0.2, d, 0.25));
    },
  },

  // ───────── 击败：至少一次 + 幂等 ─────────
  exact: {
    mood: 'action', stage: 'Counter · At-least-once + Idempotency',
    build(K) {
      place(K.root, island({ r: 15, seed: 97, tiles: true }), 0, 0, 0);
      const X0 = -12, CELL = 1.5, ST = 5, Z = 0;
      const r = place(K.root, rail(6, { cell: CELL, start: ST }), X0, Y, Z);
      const bits = Array.from({ length: 6 }, () => place(K.root, bit({ color: C.msg, scale: 0.72 })));
      const fl = place(K.root, flag(PAL.cyan, 2.4)), fll = lbl(K.root, '', { size: 0.58, color: '#cfefff', border: PAL.cyan, font: MONO }, 0, 0, 0);
      const cw = place(K.root, tower({ h: 3.4, w: 2.4, d: 2.4, color: 0x33437e, seed: 71, roof: false }), 0, Y, Z);
      const db = place(K.root, silo({ r: 1.4, h: 3.0, color: PAL.indigo }), 8, Y, Z);
      const dbl = lbl(K.root, '', { size: 0.58, color: '#dfe6ff', border: PAL.indigo, font: MONO }, 8, Y + 5.0, Z);
      const lDb = lbl(K.root, 'Business DB', { size: 0.6, color: '#dfe6ff', border: PAL.indigo }, 8, Y - 0.2, Z + 2.4);
      const sh = place(K.root, dome(PAL.amber, 2.6), 8, Y + 0.05, Z);
      const lId = tagAmb(K.root, 'Idempotent: dedupe by ID', 8, Y + 6.4, Z, 0.6);
      const lSkip = lbl(K.root, '7 done → skip', { size: 0.62, color: '#ffe0f4', bg: 'rgba(60,10,48,0.88)', border: PAL.pink }, 4.2, Y + 4.4, Z);
      const lExt = tagAmb(K.root, 'External DB: txn or idempotency', 4, Y + 3.2, Z + 2.6, 0.6);
      const link = beam([[1.3, Y + 2.0, Z], [4, Y + 2.6, Z], [6.6, Y + 2.0, Z]], { color: PAL.amber, r: 0.1, k: 2.2 }); K.root.add(link.g);
      const pk = [0, 1, 2, 3, 4].map(() => place(K.root, packet(PAL.cyan, 0.4)));
      const spark = place(K.root, burst({ color: PAL.amber, n: 20, size: 0.12, spread: 1.6, up: 1.6 }), 6.0, Y + 2.4, Z);
      const tS = K.say('choose at-least-once'), tI = K.say('make the business logic idempotent'), tId = K.say('Deduplicate by event ID'), tSkip = K.say('skip repeats'), tEx = K.say('Exactly-once'), tCost = K.say('the most expensive'), tNo = K.say('Reordering commits alone'), tExt = K.say('Writing to an external database'), tTx = K.say('also needs transactions');
      // 处理流水：7 已处理，崩溃重启后 7 又来一次（被挡下），然后 8、9 正常
      // 7 处理完、还没提交就崩溃了（上一场景）→ 重启后 7 又来一次，被幂等挡下，再提交；之后 8、9 照常
      const flow = [{ o: 7, f: tS - 0.4, dup: false, to: null }, { o: 7, f: tSkip - 1.4, dup: true, to: 8 }, { o: 8, f: tSkip + 0.5, dup: false, to: 9 }, { o: 9, f: tSkip + 1.6, dup: false, to: 10 }];
      const lRe = lbl(K.root, 'Restarted: 7 again', { size: 0.58, color: '#ffe0f4', bg: 'rgba(60,10,48,0.88)', border: PAL.pink }, 0, Y + 5.2, Z);
      return { lRe, r, bits, fl, fll, cw, db, dbl, lDb, sh, lId, lSkip, lExt, link, pk, spark, flow, X0, CELL, ST, Z, tS, tI, tId, tSkip, tEx, tCost, tNo, tExt, tTx };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.4 * (1 - P(lt, s.tSkip, s.tSkip + 1.2)));
      const k = eIO(P(lt, s.tEx - 0.6, s.tEx + 1.4));
      camLerp(K, [[0, 13, 21], [0, 1.2, 0]], [[3, 15, 25], [4.5, 1.5, 0.5]], k, 40);
      K.fx.dof(0.5, 0.3, 1.8);
      const cx = (o) => s.X0 + (o - s.ST) * s.CELL;
      s.cw.blink(lt);
      s.bits.forEach((b, i) => b.at(cx(s.ST + i), Y + 0.45, s.Z - 0.3).face(0.3).tint(C.msg).show(1));
      const cwp = [0, Y + 2.6, s.Z], dbp = [8, Y + 3.6, s.Z];
      let pi = 0; s.pk.forEach((p) => p.show(0));
      const done = [];
      let commit = 7;
      for (const m of s.flow) {
        const k1 = P(lt, m.f, m.f + 0.6), k2 = P(lt, m.f + 0.7, m.f + 1.3);
        if (k1 > 0 && k1 < 1) s.pk[pi++].at(...arcPos([cx(m.o), Y + 1.0, s.Z - 0.3], cwp, eIO(k1), 2.4)).color(m.dup ? PAL.pink : PAL.cyan).show(1);
        if (k2 > 0 && k2 < 1) {
          if (m.dup) { const kb = Math.min(k2, 0.62), back = P(k2, 0.62, 1); const pp = arcPos(cwp, dbp, eIO(kb), 2); s.pk[pi++].at(pp[0] - back * 2, pp[1] + hop(back) * 1.2 - back * 1.5, pp[2] + back * 1.4).color(PAL.pink).show(1 - P(back, 0.6, 1)); }
          else s.pk[pi++].at(...arcPos(cwp, dbp, eIO(k2), 2)).color(PAL.lime).show(1);
        }
        if (!m.dup && lt > m.f + 1.3) done.push(m.o);
        if (m.to && lt > m.f + 1.5) commit = lerp(commit, m.to, eIO(P(lt, m.f + 1.5, m.f + 1.8)));
      }
      const fx = cx(commit) - s.CELL / 2; s.fl.g.position.set(fx, Y + 0.36, s.Z + 1.25); s.fll.g.position.set(fx + 0.7, Y + 3.4, s.Z + 1.25); s.fll.set(`commit → ${Math.round(commit)}`).show(1);
      s.dbl.set(`done: ${done.join(', ') || '—'}`).show(1); s.db.fill(0.2 + done.length * 0.2); s.lDb.show(1);
      const sa = eBack(P(lt, s.tI - 0.1, s.tI + 0.6)); s.sh.show(sa); s.sh.ring.rotation.z = lt * 1.2;
      const dupHit = s.flow[1].f + 0.7 + 0.62 * 0.6;
      s.lRe.show(pulse(lt, s.flow[1].f - 0.2, s.flow[1].f + 1.6, 0.2));
      setGlow(s.sh.ring.material, PAL.amber, 2.4 + 2.5 * pulse(lt, dupHit - 0.1, dupHit + 0.4, 0.1));
      s.spark.play(P(lt, dupHit, dupHit + 0.9));
      s.lId.show(eOut(P(lt, s.tId - 0.2, s.tId + 0.3)) * (1 - P(lt, s.tEx - 0.5, s.tEx)));
      s.lSkip.show(pulse(lt, dupHit, s.tEx, 0.25));
      s.link.flow(lt).draw(eOut(P(lt, s.tTx - 0.4, s.tTx + 0.4)));
      s.lExt.show(eOut(P(lt, s.tTx - 0.2, s.tTx + 0.3)));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tEx - 0.2, s.tEx + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 300, 530, { tag: 'DELIVERY', title: 'Pick your semantics', lines: [['At-most-once: may lose', H.COL.red], ['At-least-once: dupes → idempotency', H.COL.lime], ['Exactly-once: nicest, costliest', H.COL.amber]], color: H.COL.cyan, a, size: 23 });
      const b = eOut(P(lt, s.tNo - 0.2, s.tNo + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1330, 545, 530, { tag: 'EXACTLY-ONCE', title: 'Commit order isn\'t enough', lines: [['External DB: txn or idempotency', H.COL.mute]], color: H.COL.amber, a: b, size: 23 });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const st = station(K.root, { seed: 19 });
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      K.meta.stars[0].at = K.say('Partitions,', -0.3); K.meta.stars[1].at = K.say('Offsets,', -0.3); K.meta.stars[2].at = K.say('The ISR,', -0.3);
      return { st, fw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(26, 36, p), lerp(18, 26, p), lerp(36, 46, p)], [0, lerp(3, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.st.tick(lt + 10);
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.why.cues = (K, s) => [...s.arr.map((m) => [m.t, 'drop', 0.35]), ...s.arr.map((m) => [m.dep + 0.6, 'pass', 0.4]), [s.tScale, 'rise', 0.7], [s.downA, 'deny', 0.7]];
scenes.topic.cues = (K, s) => [[s.tSplit - 0.2, 'rise', 0.7], ...s.M.map((m) => [m.tRing, 'tick', 0.5]), ...s.M.map((m) => [m.tSet, 'pop', 0.4]), [s.tOrd, 'chime', 0.6]];
scenes.log.cues = (K, s) => [...Object.values(s.appendT).map((t) => [t, 'drop', 0.55]), [s.tLoc, 'select', 0.6], [s.tSeg, 'clink', 0.6], [s.tRO + 0.2, 'lock', 0.6], [s.tDrop + 0.9, 'whoosh', 0.7]];
scenes.offsets.cues = (K, s) => [...s.reads.map(([, , t]) => [t, 'packet', 0.45]), [s.tRe, 'rewind', 0.8]];
scenes.group.cues = (K, s) => [[s.tOne + 0.5, 'deny', 0.7], [s.t4, 'jump', 0.6], [s.tAdd, 'rise', 0.7], [s.tAdd + 1.3, 'chime', 0.6]];
scenes.rebalance.cues = (K, s) => [[s.tJoin, 'jump', 0.6], [s.tN, 'packet', 0.6], [s.tL, 'achieve', 0.5], [s.tPlan + 1.0, 'select', 0.6], [s.tDead + 0.5, 'impact', 0.8], [s.tBack, 'pass', 0.6]];
scenes.replicate.cues = (K, s) => [...[13, 14, 15].map((o) => [s.has[0][o], 'drop', 0.5]), ...[1, 2].flatMap((r) => [13, 14, 15].map((o) => [s.has[r][o], 'packet', 0.35])), [s.tC13, 'chime', 0.5], [s.tOut, 'deny', 0.6], [s.tCommit + 0.3, 'lock', 0.7]];
scenes.acks.cues = (K, s) => [[s.t0 + 0.4, 'whoosh', 0.6], [s.t0 + 1.25, 'drop', 0.6], [s.t1 + 1.2, 'pass', 0.5], [s.tRecv + 0.6, 'packet', 0.6], [s.tX, 'impact'], [s.tR, 'rewind'], [s.tAll + 1.1, 'pass', 0.5], [s.tAll + 2.2, 'packet', 0.5], [s.tAll + 2.7, 'packet', 0.5], [s.tAck2, 'chime', 0.6], [s.tX2, 'impact', 0.8], [s.tNew - 0.6, 'shield', 0.7]];
scenes.semantics.cues = (K, s) => s.L.flatMap((ln) => [...ln.fetch.map(([, t]) => [t, 'packet', 0.45]), ...ln.commit.map(([, t]) => [t, 'lock', 0.5]), [ln.crash[0], 'impact', 0.8], [ln.crash[1], 'reset', 0.6]]);
scenes.exact.cues = (K, s) => [[s.tI, 'shield', 0.7], ...s.flow.map((m) => [m.f, 'packet', 0.45]), [s.flow[1].f + 0.7 + 0.37, 'deny', 0.8], [s.tTx, 'lock', 0.6]];
