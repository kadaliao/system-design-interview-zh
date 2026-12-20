// 第 4 关 · 限流器「守住城门」
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, coin, tank, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, lamp, holo, MONO, SANS, DISPLAY } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, noise1, countUp } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 4, title: 'Rate Limiter', en: 'Rate Limiter', quest: 'Hold the Gate',
  objectives: ['Build the gate in the right place', 'Collect all five limiter items', 'No overspending across gateways'],
  stars: [{ word: 'Bucket', sub: 'bursts and rate' }, { word: 'Window', sub: 'boundaries' }, { word: 'Atomic', sub: 'no overspending' }],
  events: [
    { type: 'objective', idx: 0, at: ['where', 'That is the real gate', 1.6] },
    { type: 'achieve', text: 'Item: Token Bucket', at: ['token', 'Capacity sets how big', -0.6] },
    { type: 'achieve', text: 'Item: Leaky Bucket', at: ['leaky', 'The cost', -0.8] },
    { type: 'achieve', text: 'Item: Fixed Window', at: ['fixed', 'Simple and cheap', 0] },
    { type: 'boss', text: 'Boss: Window Boundary', at: ['boundary', 0.5] },
    { type: 'defeat', text: 'Window Boundary', at: ['log', 'That boundary wave', 1.3] },
    { type: 'achieve', text: 'Item: Sliding Log', at: ['log', 'memory use is high', -0.2] },
    { type: 'achieve', text: 'Item: Sliding Counter', at: ['counter', 'It saves memory', 0] },
    { type: 'objective', idx: 1, at: ['compare', 'vEnd', 0.3] },
    { type: 'boss', text: 'Boss: Many Gateways', at: ['race', 0.5] },
    { type: 'defeat', text: 'Many Gateways', at: ['race', 'One slot, one referee', 0.2] },
    { type: 'objective', idx: 2, at: ['race', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, tok: PAL.amber, gw: PAL.indigo, redis: PAL.pink };

// ───────── 共用：城市岛（塔楼 + 城门 + 桥 + 对岸的小岛） ─────────
function city(root, { gateOn = true, bridge = true, far = true, seed = 4 } = {}) {
  const isl = place(root, island({ r: 15, seed, tiles: true }), 0, 0, 0);
  const T = [
    [0, -4, 10, 4.2, 0x3b3f82], [-6.5, -2.5, 6.5, 3.2, 0x463a7e], [6.5, -1.5, 7.5, 3.4, 0x33437e], [-3.2, -9, 8, 3.2, 0x3a3570], [4.2, -8.6, 5.5, 3.6, 0x2f3c74], [-9.5, -6.5, 4.4, 2.8, 0x403a78], [9.6, -6.4, 5, 2.8, 0x3a3f7a],
  ].map(([x, z, h, w, c], i) => place(root, tower({ w, d: w, h, color: c, seed: seed * 10 + i }), x, Y, z));
  let gt = null;
  if (gateOn) {
    gt = place(root, gate({ w: 6.4, h: 4.8 }), 0, Y, 10);
  }
  if (bridge) {
    const bm = mat(0x6b4a52, { rough: 0.8 });
    for (let k = 0; k < 13; k++) { const pl = mesh(new RoundedBoxGeometry(4.6, 0.35, 1.0, 2, 0.1), bm); pl.position.set(0, Y - 0.2, 15.6 + k * 1.15); root.add(pl); }
    for (const sx of [-1, 1]) { const rl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 15), glowMat(PAL.cyan, 1.8)); rl.position.set(sx * 2.4, Y + 0.6, 22.5); root.add(rl); for (let k = 0; k < 6; k++) { const p = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.8, 6), mat(0x2b2846)); p.position.set(sx * 2.4, Y + 0.25, 15.8 + k * 2.7); root.add(p); } }
  }
  if (far) place(root, island({ r: 7.5, seed: seed + 3, top: 0x3b5a6e }), 0, 0, 37);
  return { isl, towers: T, gate: gt, main: T[0] };
}
/** 一群请求精灵 */
function crowd(root, n, color = C.req, scale = 1) { return Array.from({ length: n }, () => place(root, bit({ color, scale }))); }
const lane = (i, w = 1.7) => (rnd(i * 7 + 1) - 0.5) * 2 * w;
/** 沿 z 轴从 z0 跑到 z1，返回 [z, 跳动高度] */
function run(t, t0, z0, z1, speed) { const z = z0 + Math.sign(z1 - z0) * Math.min(Math.abs(z1 - z0), Math.max(0, t - t0) * speed); return z; }

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const c = city(K.root);
      const bits = crowd(K.root, 18);
      return { c, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-46, -34, p), lerp(34, 22, p), lerp(52, 44, p)], [lerp(-9, -8, p), 1, lerp(10, 8, p)], 30);
      K.fx.dof(0.48, 0.2, 2.6);
      s.c.gate.open(0.0).lamp(PAL.lime);
      for (const tw of s.c.towers) tw.blink(lt);
      s.bits.forEach((b, i) => {
        const a = rnd(i) * 6.28 + lt * (0.2 + rnd(i + 3) * 0.3) * (i % 2 ? 1 : -1), r = 2 + rnd(i + 9) * 4;
        b.at(Math.cos(a) * r, Y + hop((lt * 1.6 + rnd(i)) % 1) * 0.25, 37 + Math.sin(a) * r).face(a + (i % 2 ? Math.PI / 2 : -Math.PI / 2)).tint(C.req).show(1);
      });
    },
  },

  why: {
    mood: 'action', stage: 'The Gate Is Under Siege',
    build(K) {
      const c = city(K.root);
      const N = 26, bits = crowd(K.root, N);
      const t0 = K.say('a huge wave of requests', -0.6);
      // 每个请求：出发时刻、车道；能否放行（每 1.1 秒放一个）
      const spec = []; let lastPass = -9;
      for (let i = 0; i < N; i++) {
        const s0 = t0 + i * 0.46 + rnd(i * 3) * 0.2, arrive = s0 + (37 - 11.2) / 6.5;
        const pass = arrive - lastPass >= 1.15; if (pass) lastPass = arrive;
        spec.push({ s0, arrive, pass, x: lane(i, 1.6) });
      }
      const tags = spec.map((sp) => place(K.root, label('429', { size: 0.75, color: '#ffd1d6', bg: 'rgba(80,10,24,0.85)', border: PAL.red, font: MONO })));
      const fx = spec.map(() => place(K.root, burst({ color: PAL.red, n: 10, size: 0.1, spread: 1.2, up: 1.2 })));
      return { c, bits, spec, tags, fx, t0, t429: K.say('four twenty-nine') };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(26, 22, p), lerp(15, 12, p), lerp(36, 30, p)], [lerp(-2, -1, p), 3, lerp(8, 9, p)], 34);
      K.fx.dof(0.5, 0.2, 2.6);
      let gateOpen = 0;
      s.bits.forEach((b, i) => {
        const sp = s.spec[i], t = lt - sp.s0, tag = s.tags[i], f = s.fx[i];
        tag.show(0); f.play(0);
        if (t < 0) { b.show(0); return; }
        const z = run(lt, sp.s0, 37, 11.2, 6.5), runH = hop((t * 2.6) % 1) * 0.35;
        if (lt < sp.arrive) { b.at(sp.x * (z < 14 ? lerp(0.6, 1, P(z, 11, 14)) : 1), Y + runH - (z > 30 ? 0 : 0), z).face(Math.PI).tint(C.req).squash(1).show(eBack(P(t, 0, 0.3))); return; }
        const k = lt - sp.arrive;
        if (sp.pass) {
          gateOpen = Math.max(gateOpen, pulse(k, -0.25, 1.2, 0.2));
          const zz = 11.2 - k * 5.5, x = lerp(sp.x * 0.6, 0, P(k, 0, 1));
          const into = P(zz, 2, -1.5);
          b.at(x, Y + hop((k * 2.6) % 1) * 0.3, Math.max(zz, -1.5)).face(Math.PI).tint(C.ok, 0.5).show(1 - into);
        } else {
          // 撞上栅栏：变红、弹回、淡出
          const bz = 11.2 + eOut(P(k, 0, 0.5)) * 2.2 + Math.max(0, k - 0.5) * 3.5;
          b.at(sp.x * 0.6, Y + hop(P(k, 0, 0.5)) * 0.9, bz).face(Math.PI + (k > 0.5 ? Math.PI : 0)).tint(C.bad, 0.5).squash(k < 0.12 ? 0.7 : 1).show(1 - P(k, 1.6, 2.2));
          tag.g.position.set(sp.x * 0.6, Y + 1.9 + eOut(P(k, 0, 0.6)) * 0.5, bz); tag.show(i % 2 ? 0 : pulse(k, 0, 1.5, 0.2));
          f.at(sp.x * 0.6, Y + 0.6, 11.4).play(P(k, 0, 0.7));
        }
      });
      s.c.gate.open(gateOpen * 0.85).lamp(gateOpen > 0.5 ? PAL.lime : PAL.red).color(gateOpen > 0.5 ? PAL.lime : PAL.cyan);
      for (const tw of s.c.towers) tw.blink(lt);
      s.c.main.load(0.7 + 0.3 * Math.sin(lt * 3) ** 2);
    },
    hud(s, lt, d, H, K) {
      const items = [['Blocks attacks', 'STOPS DoS', K.say('blocks malicious attacks', -0.3)], ['Saves money', 'FEWER PAID CALLS', K.say('saves wasted money', -0.3)], ['Prevents overload', 'PROTECTS RESOURCES', K.say('keeps servers from being crushed', -0.3)]];
      items.forEach(([t, sub, t0], i) => H.card(1386, 258 + i * 124, 470, { title: t, tag: sub.toUpperCase ? sub : sub, color: H.COL.cyan, a: eOut(P(lt, t0, t0 + 0.5)) * (1 - eIn(P(lt, d - 0.6, d - 0.2))) }));
      const a = eOut(P(lt, s.t429 - 0.2, s.t429 + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1386, 640, 470, { title: 'HTTP 429', tag: 'TOO MANY REQUESTS', lines: [['Too many requests, try later', H.COL.mute]], color: H.COL.red, a });
    },
  },

  // ───────── 任务一：闸门修在哪 ─────────
  where: {
    mood: 'calm', stage: 'Mission 1 · Where Is the Gate',
    build(K) {
      const c = city(K.root, { gateOn: false, far: false });
      const cl = place(K.root, island({ r: 5.5, seed: 11, top: 0x3b4f72, deco: false }), -17, -0.6, 21);
      const sv = place(K.root, island({ r: 5, seed: 12, top: 0x4a3f6e, deco: false }), 17, -0.6, 23);
      // 手机：客户端
      const ph = new THREE.Group(); place(K.root, ph, -18.5, Y - 0.6, 19.5);
      ph.add(mesh(new RoundedBoxGeometry(2.4, 4.2, 0.4, 4, 0.3), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })));
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 3.7), glowMat(0x2a3a8a, 1.0)); scr.position.z = 0.21; ph.add(scr);
      const btn = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.5), glowMat(PAL.cyan, 1.6)); btn.position.set(0, -1, 0.22); ph.add(btn);
      ph.children.forEach((m) => (m.position.y += 2.1)); ph.rotation.y = 0.5;
      const mini = place(K.root, gate({ w: 2.6, h: 2.0, bars: 3 }), -15, Y - 0.6, 21.5); mini.g.rotation.y = 0.9;
      const lapt = place(K.root, label('Client-side limit', { size: 0.7, color: '#cfe9ff' }), -15.5, Y - 0.4, 24.5);
      const lscr = place(K.root, label('</> script', { size: 0.62, color: '#ffd6f1', bg: 'rgba(70,14,60,0.85)', border: PAL.pink }), 0, 0, 0);
      const lbad = place(K.root, label('✕ Can be bypassed', { size: 0.85, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), -15, Y + 3.8, 21.5);
      // 路线：两座小岛 → 桥头 → 城门 → 塔楼
      const pA = beam([[-15, Y, 21.5], [-11, Y + 3.2, 26], [-4, Y + 1.6, 30], [0, Y, 29.5], [0, Y, 20], [0, Y, 11], [0, Y, 3]], { color: PAL.cyan, r: 0.07, k: 1.3 });
      const pB = beam([[15, Y, 22.5], [11, Y + 3.2, 26.5], [4, Y + 1.6, 30], [0, Y, 29.5], [0, Y, 20], [0, Y, 11], [0, Y, 3]], { color: PAL.indigo, r: 0.07, k: 1.3 });
      K.root.add(pA.g, pB.g);
      const gw = place(K.root, gate({ w: 6.4, h: 4.8, color: PAL.indigo }), 0, Y, 11);
      const gwl = place(K.root, label('API Gateway', { size: 0.85, color: '#e0e1ff', border: PAL.indigo }), 0, Y + 6.8, 11);
      const gok = place(K.root, label('✓ Every request passes here', { size: 0.75, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)', border: PAL.lime }), 0, Y - 0.6, 13.5);
      const rise = burst({ color: PAL.indigo, n: 30, spread: 4, up: 3 }); place(K.root, rise, 0, Y, 11);
      const tS = K.say('A script can skip the page'), tB = K.say('On the server side'), tAll = K.say('every request has to pass through');
      const A = [ // [路线, 出发时刻, 颜色, 是脚本吗]
        [pA, K.say('On the client', -0.3), PAL.cyan, false], [pA, tS - 0.2, PAL.pink, true],
        [pA, tB + 1.2, PAL.cyan, false], [pB, tB + 1.7, PAL.indigo, false], [pA, tB + 2.3, PAL.pink, true], [pB, tB + 2.9, PAL.cyan, false], [pA, tB + 3.4, PAL.cyan, false], [pB, tB + 4.0, PAL.pink, true], [pB, tB + 4.6, PAL.indigo, false],
      ];
      const bits = A.map(([, , col]) => place(K.root, bit({ color: col, scale: 1.15 })));
      return { c, ph, mini, lapt, lscr, lbad, pA, pB, gw, gwl, gok, rise, A, bits, tS, tB, tAll, btn };
    },
    update(s, lt, d, K) {
      const camA = [[-8, 14, 46], [-9, 2, 21]], camB = [[14, 17, 40], [0, 3, 12]];
      const k = eIO(P(lt, s.tB - 0.6, s.tB + 1.6));
      K.cam.set(camA[0].map((v, i) => lerp(v, camB[0][i], k)), camA[1].map((v, i) => lerp(v, camB[1][i], k)), 34);
      K.fx.dof(0.52, 0.2, 2.4);
      const gr = eBack(P(lt, s.tB, s.tB + 1.0));
      s.gw.g.visible = gr > 0.02; s.gw.g.scale.set(1, Math.max(0.01, gr), 1); s.rise.play(P(lt, s.tB, s.tB + 1.1));
      s.gwl.show(eOut(P(lt, s.tB + 0.6, s.tB + 1.2))); s.gok.show(eOut(P(lt, s.tAll, s.tAll + 0.5)));
      s.lapt.show(1 - P(lt, s.tB, s.tB + 0.6)); s.lbad.show(pulse(lt, s.tS + 1.6, s.tB + 0.6, 0.3));
      s.pA.flow(lt * 0.8).draw(eOut(P(lt, 1.0, 2.6))); s.pB.flow(lt * 0.8).draw(eOut(P(lt, s.tB + 0.4, s.tB + 1.6)));
      setGlow(s.btn.material, PAL.cyan, 1.2 + 0.6 * Math.sin(lt * 4) ** 2);
      let miniOpen = 0, gwOpen = 0, lsPos = null;
      s.A.forEach(([path, t0, col, scr], i) => {
        const b = s.bits[i], t = lt - t0;
        if (t < 0) { b.show(0); return; }
        const L = path.curve.getLength(), sp = 5.2, uAt = (z) => z; // 弧长参数
        let dist = t * sp;
        // 客户端阶段（第 0、1 个）：正常请求穿过小闸门；脚本跳过它
        if (i < 2) {
          if (!scr) miniOpen = Math.max(miniOpen, pulse(t, 0, 1.4, 0.25));
        }
        // 网关阶段：在网关前停顿 0.35 秒接受检查
        const gwU = 0.845; let u = dist / L;
        if (lt > s.tB && i >= 2) { const tu = gwU * L / sp; if (t > tu) { const hold = 0.4; u = t < tu + hold ? gwU : (dist - hold * sp) / L; if (t > tu - 0.3 && t < tu + hold + 0.6) gwOpen = Math.max(gwOpen, pulse(t - tu, -0.1, hold + 0.6, 0.15)); } }
        if (u >= 1) { b.show(0); return; }
        const p = path.at(u), q = path.at(Math.min(1, u + 0.01));
        const jump = scr && i === 1 ? hop(P(t, 0.2, 1.0)) * 2.6 : 0;
        b.at(p.x, p.y + hop((t * 2.4) % 1) * 0.25 + jump, p.z).look(q.x, q.z).tint(col).show(eBack(P(t, 0, 0.3)) * (1 - P(u, 0.94, 1)));
        if (scr && i === 1) lsPos = p;
      });
      if (lsPos) { s.lscr.g.position.set(lsPos.x, lsPos.y + 2.0, lsPos.z); s.lscr.show(1); } else s.lscr.show(0);
      s.mini.open(miniOpen * 0.9).lamp(miniOpen > 0.4 ? PAL.lime : PAL.amber);
      s.gw.open(gwOpen * 0.9).lamp(gwOpen > 0.4 ? PAL.lime : PAL.indigo);
      for (const tw of s.c.towers) tw.blink(lt);
    },
    cues: (K) => [[K.say('On the server side'), 'rise']],
  },

  // ───────── 装备一：令牌桶 ─────────
  token: {
    mood: 'action', stage: 'Item 1 · Token Bucket',
    build(K) {
      const isl = place(K.root, island({ r: 13, seed: 6, tiles: true }), 0, 0, 0);
      const tk = place(K.root, tank({ r: 1.3, h: 3.4, color: PAL.amber }), -3.5, Y, 0);
      const disp = new THREE.Group(); place(K.root, disp, -3.5, Y + 6.2, 0);
      disp.add(mesh(new THREE.CylinderGeometry(0.9, 0.6, 0.9, 32), mat(0x2b2a5a, { rough: 0.3, clearcoat: 1 })));
      const dr = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 8, 48), glowMat(PAL.amber, 2.4)); dr.rotation.x = Math.PI / 2; dr.position.y = -0.46; disp.add(dr);
      const gt = place(K.root, gate({ w: 3.6, h: 3.6 }), 4, Y, 0.6); gt.g.rotation.y = Math.PI / 2;
      const tw = place(K.root, tower({ h: 7.5, w: 3.4, d: 3.4, color: 0x3b3f82, seed: 41 }), 10, Y, -3);
      const cnt = place(K.root, label('Tokens 0 / 5', { size: 0.8, color: '#ffe7b0', border: PAL.amber, font: SANS }), -3.5, Y - 0.2, 2.2);
      const lr = place(K.root, label('Refills at a fixed rate', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.8)' }), 0.4, Y + 6.2, 0);
      const full = place(K.root, label('Full! Extras are lost', { size: 0.7, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), -0.4, Y + 4.6, 0);
      // 令牌事件表（+1 落入 / -1 取走 / 0 溢出）
      const tR = K.say('Tokens refill at a fixed rate'), tD = K.say('Each request takes one token'), tBu = K.say('seven requests rush in'), tCap = K.say('Capacity sets how big');
      const ev = [];
      for (let k = 0; k < 6; k++) ev.push({ t: tR + 0.3 + k * 0.62, d: k < 5 ? 1 : 0 });
      const takes = []; // [时刻, bitIndex, ok]
      takes.push([tD + 1.0, 0, true]); ev.push({ t: tD + 1.0, d: -1 });
      ev.push({ t: tD + 2.4, d: 1 });
      for (let k = 0; k < 7; k++) { const tt = tBu + 1.1 + k * 0.42; takes.push([tt, k + 1, k < 5]); if (k < 5) ev.push({ t: tt, d: -1 }); }
      for (let k = 0; k < 6; k++) ev.push({ t: tCap + 0.4 + k * 0.62, d: 1 });
      ev.sort((a, b) => a.t - b.t);
      const coins = Array.from({ length: 5 }, () => place(K.root, coin()));
      const fly = Array.from({ length: 4 }, () => place(K.root, coin()));
      const carry = Array.from({ length: 8 }, () => place(K.root, coin()));
      const bits = Array.from({ length: 8 }, () => place(K.root, bit({ color: C.req, scale: 1.2 })));
      const tags = Array.from({ length: 8 }, () => place(K.root, label('429', { size: 0.7, color: '#ffd1d6', bg: 'rgba(80,10,24,0.85)', border: PAL.red, font: MONO })));
      return { tk, disp, gt, tw, cnt, lr, full, ev, takes, coins, fly, carry, bits, tags, tR, tD, tBu, tCap };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-1.5, 1.5, p), lerp(9, 8.4, p), lerp(23, 21, p)], [lerp(0, 1, p), 3.1, 0.5], 40);
      K.fx.dof(0.5, 0.22, 2.2);
      const count = (t) => { let c = 0; for (const e of s.ev) if (e.t <= t) c = Math.max(0, Math.min(5, c + e.d)); return c; };
      const n = count(lt);
      const stackY = (i) => Y + 0.75 + i * 0.5;
      s.coins.forEach((c, i) => { c.show(i < n ? 1 : 0); c.g.position.set(-3.5, stackY(i), 0); c.g.rotation.set(0, Math.sin(lt * 1.5 + i) * 0.4, 0); });
      s.cnt.set(`Tokens ${n} / 5`, n === 0 ? '#ffb3bd' : '#ffe7b0');
      // 下落中的令牌
      let fi = 0; s.fly.forEach((c) => c.show(0));
      let overflowK = -1;
      for (const e of s.ev) {
        if (e.d === -1) continue; const k = P(lt, e.t - 0.55, e.t);
        if (lt >= e.t - 0.55 && lt < e.t + (e.d === 0 ? 0.9 : 0) && fi < s.fly.length) {
          const c = s.fly[fi++]; c.show(1);
          if (e.d === 1) { const top = stackY(count(e.t - 0.001)); c.g.position.set(-3.5, lerp(Y + 5.7, top, eIn(k)), 0); c.g.rotation.set(0, (1 - k) * 6, 0); }
          else { const k2 = P(lt, e.t, e.t + 0.9); c.g.position.set(-3.5 + eOut(k2) * 3.2, lerp(Y + 5.7, Y + 3.4, eIn(k)) + hop(k2) * 1.6 - k2 * k2 * 3, eOut(k2) * 1.2); c.g.rotation.set(k2 * 8, 0, k2 * 5); c.show(1 - P(k2, 0.7, 1)); overflowK = k2; }
        }
      }
      s.full.show(overflowK >= 0 ? 1 : pulse(lt, s.ev.find((e) => e.d === 0).t, s.ev.find((e) => e.d === 0).t + 1.6, 0.25));
      s.lr.show(eOut(P(lt, s.tR - 0.2, s.tR + 0.4)));
      setGlow(s.disp.children[1].material, PAL.amber, 1.6 + 1.2 * Math.max(0, ...s.ev.filter((e) => e.d >= 0).map((e) => pulse(lt, e.t - 0.6, e.t - 0.3, 0.1))));
      // 请求
      const take = V(-0.9, Y, 2.6), qDir = V(-1, 0, 0.55).normalize(), spd = 6;
      let gOpen = 0;
      s.bits.forEach((b, i) => {
        const [tt, , ok] = s.takes[i], carry = s.carry[i], tag = s.tags[i];
        carry.show(0); tag.show(0);
        const back = (tt - lt) * spd;
        if (back > 16) { b.show(0); return; }
        if (lt < tt) { // 走向取令牌点
          const pp = take.clone().addScaledVector(qDir, back); b.at(pp.x, Y + hop((lt * 2.6 + i * 0.3) % 1) * 0.3, pp.z).look(take.x, take.z).tint(C.req).squash(1).show(eBack(P(16 - back, 0, 1.2)));
          return;
        }
        const k = lt - tt;
        if (ok) {
          // 拿到令牌：头顶一枚金币，穿过闸门进塔
          const path = [[0, take.x, take.z], [0.45, take.x, take.z], [1.3, 4, 0.6], [2.4, 9.2, -1.6]];
          const pp = keys(k, path.map(([t, x, z]) => [t, [x, z]]), (u) => u);
          if (k > 0.3 && k < 1.8) gOpen = Math.max(gOpen, pulse(k, 0.3, 1.8, 0.2));
          b.at(pp[0], Y + (k > 0.45 ? hop((k * 2.6) % 1) * 0.3 : 0), pp[1]).look(pp[0] + 1, pp[1] - 0.3).tint(k > 0.35 ? C.ok : C.req).squash(1).show(1 - P(k, 2.0, 2.4));
          // 金币从桶里飞到头顶
          const top = stackY(Math.max(0, count(tt - 0.001) - 1)), fk = eOut(P(k, 0, 0.35));
          carry.show(1 - P(k, 2.0, 2.4)); carry.g.position.set(lerp(-3.5, pp[0], fk), lerp(top, Y + 1.7, fk) + hop(fk) * 1.2, lerp(0, pp[1], fk)); carry.g.rotation.set(0, k * 6, 0);
        } else {
          const bx = take.x + qDir.x * eOut(P(k, 0, 0.5)) * 2.5 + qDir.x * Math.max(0, k - 0.5) * 3, bz = take.z + qDir.z * eOut(P(k, 0, 0.5)) * 2.5 + qDir.z * Math.max(0, k - 0.5) * 3;
          b.at(bx, Y + hop(P(k, 0, 0.5)) * 0.9, bz).look(take.x, take.z).tint(C.bad, 0.45).squash(k < 0.12 ? 0.7 : 1).show(1 - P(k, 1.8, 2.3));
          tag.g.position.set(bx, Y + 2.0 + eOut(P(k, 0, 0.5)) * 0.4, bz); tag.show(pulse(k, 0, 1.8, 0.2));
        }
      });
      s.gt.open(gOpen * 0.9).lamp(gOpen > 0.4 ? PAL.lime : PAL.amber);
      s.tw.blink(lt); s.tk.color(n === 0 ? PAL.red : PAL.amber);
    },
    hud(s, lt, d, H, K) {
      const a1 = eOut(P(lt, s.tCap - 0.2, s.tCap + 0.4)), a2 = eOut(P(lt, K.say('The refill rate sets', -0.2), K.say('The refill rate sets', 0.4)));
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      H.card(1330, 300, 530, { tag: 'CAPACITY', title: 'How big a burst', lines: [['Up to 5 at once after idle (illustrative)', H.COL.mute]], color: H.COL.amber, a: a1 * out, size: 23 });
      H.card(1330, 470, 530, { tag: 'REFILL RATE', title: 'Long-run speed', lines: [['Refill per second = long-run rate', H.COL.mute]], color: H.COL.amber, a: a2 * out, size: 23 });
      const ab = pulse(lt, s.tBu, s.tCap - 0.3, 0.3);
      if (ab > 0) { H.panel(1500, 300, 360, 112, { accent: H.COL.cyan, a: ab }); H.txt('A burst of', 1530, 346, { size: 24, color: H.COL.mute, a: ab }); H.txt('7 requests', 1530, 392, { size: 38, weight: 800, a: ab }); }
    },
    cues: (K) => [],
  },

  // ───────── 装备二：漏桶 ─────────
  leaky: {
    mood: 'action', stage: 'Item 2 · Leaky Bucket',
    build(K) {
      place(K.root, island({ r: 13, seed: 8, tiles: true }), 0, 0, 0);
      for (let k = 0; k < 11; k++) { const pl = mesh(new RoundedBoxGeometry(1.0, 0.35, 3.6, 2, 0.1), mat(0x6b4a52, { rough: 0.8 })); pl.position.set(-13.4 - k * 1.15, Y - 0.2, 2); K.root.add(pl); }
      // 传送带（队列）
      const belt = mesh(new RoundedBoxGeometry(10.5, 0.4, 2.2, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); belt.position.set(-0.6, Y + 0.2, 2); K.root.add(belt);
      const stripes = new THREE.Group(); K.root.add(stripes);
      for (let k = 0; k < 14; k++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 2.0), glowMat(PAL.cyan, 0.9)); st.position.set(0, Y + 0.42, 2); stripes.add(st); }
      const slots = Array.from({ length: 5 }, (_, k) => { const r = ring(0.65, { color: PAL.cyan, w: 0.06, k: 1.2 }); place(K.root, r, 3.2 - k * 1.6, Y + 0.42, 2); return r; });
      const gt = place(K.root, gate({ w: 3.0, h: 3.4 }), 5.6, Y, 2); gt.g.rotation.y = Math.PI / 2;
      const tw = place(K.root, tower({ h: 8, w: 3.4, d: 3.4, color: 0x33437e, seed: 51 }), 10, Y, -4);
      const drop = place(K.root, ring(1.1, { color: PAL.red, w: 0.16, k: 2.2 }), -6.8, Y, 5.6);
      const dropIn = floorGlow(PAL.red, 3.2, 0.8); place(K.root, dropIn, -6.8, Y, 5.6);
      const dl = place(K.root, label('Dropped', { size: 0.7, color: '#ffd1d6', bg: 'rgba(80,10,24,0.85)', border: PAL.red }), -6.8, Y + 2.3, 5.6);
      const ql = place(K.root, label('FIFO queue · size 5 (illustrative)', { size: 0.6, color: '#cfe9ff' }), -0.6, Y - 0.2, 4.4);
      const metro = place(K.root, label('Steady outflow', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.8)', border: PAL.lime }), 5.6, Y + 5.4, 2);
      const wait = place(K.root, label('', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber, font: MONO }), 0, 0, 0);
      // 排队模拟（确定性）
      const tA = K.say('Requests line up'), tBu = K.say('However hard they rush in', -1.2), T = 1.25, Cn = 5;
      const arr = []; for (let i = 0; i < 2; i++) arr.push(tA + 0.6 + i * 1.3); for (let i = 0; i < 9; i++) arr.push(tBu + i * 0.26);
      const sim = []; let nextOut = tA + 1.6;
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i], inQ = sim.filter((x) => x.ok && x.exit > a).length;
        if (inQ >= Cn) { sim.push({ a, ok: false, L: Cn }); continue; }
        const exit = Math.max(nextOut, a + 0.5); nextOut = exit + T; sim.push({ a, ok: true, L: inQ, exit });
      }
      const bits = sim.map(() => place(K.root, bit({ color: C.req, scale: 1.1 })));
      const fx = sim.map(() => place(K.root, burst({ color: PAL.red, n: 12, size: 0.1, spread: 1, up: 2 })));
      return { gt, tw, stripes, slots, drop, dl, ql, metro, wait, sim, bits, fx, T, tA, tBu };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 0, p), lerp(10, 9, p), lerp(21, 19, p)], [lerp(-1.5, 0.5, p), 1.8, 1.5], 38);
      K.fx.dof(0.52, 0.22, 2.2);
      s.stripes.children.forEach((st, k) => { st.position.x = -5.6 + ((k * 0.75 + lt * 0.9) % 10.4); });
      const slotX = (q) => 3.2 - q * 1.6, spd = 5.5;
      let gOpen = 0, lastWait = null;
      s.sim.forEach((r, i) => {
        const b = s.bits[i], f = s.fx[i]; f.play(0);
        const tailX = r.ok ? slotX(r.L) : slotX(Cn()) ;
        function Cn() { return 5; }
        if (lt < r.a) { const x = tailX - (r.a - lt) * spd; if (x < -26) { b.show(0); return; } b.at(x, Y + hop((lt * 2.6 + i * 0.37) % 1) * 0.3, 2).face(Math.PI / 2).tint(C.req).squash(1).show(1); return; }
        if (!r.ok) {
          const k = lt - r.a, x0 = slotX(5);
          const px = lerp(x0, -6.8, eIO(P(k, 0.15, 0.8))), pz = lerp(2, 5.6, eIO(P(k, 0.15, 0.8)));
          const sink = P(k, 0.8, 1.4);
          b.at(px, Y + hop(P(k, 0.15, 0.8)) * 1.6 - sink * 1.6, pz).face(Math.PI / 2).tint(C.bad, 0.45).squash(1).show(1 - sink);
          f.at(-6.8, Y + 0.3, 5.6).play(P(k, 0.8, 1.6));
          return;
        }
        // 队列里：位置随前面的人离开而前移
        let q = 0; for (let j = 0; j < i; j++) { const o = s.sim[j]; if (o.ok && o.a < r.a + 1e-6) q += 1 - eIO(P(lt, o.exit, o.exit + 0.45)); }
        if (lt < r.exit) {
          const moving = s.sim.some((o, j) => j < i && o.ok && lt > o.exit && lt < o.exit + 0.45);
          b.at(slotX(q), Y + 0.42 + (moving ? hop(((lt) * 2.2) % 1) * 0.2 : 0), 2).face(Math.PI / 2).tint(C.req).squash(1).show(1);
          if (lt - r.a > 0.8) lastWait = { x: slotX(q), w: lt - r.a };
          return;
        }
        const k = lt - r.exit; gOpen = Math.max(gOpen, pulse(k, -0.1, 0.9, 0.15));
        const pp = keys(k, [[0, [slotX(0), 2]], [0.6, [5.6, 2]], [1.6, [9.5, -2.2]]], (u) => u);
        b.at(pp[0], Y + 0.42 * (1 - P(k, 0, 0.5)) + hop((k * 2.6) % 1) * 0.3, pp[1]).look(pp[0] + 1, pp[1] - 0.5).tint(C.ok, 0.4).show(1 - P(k, 1.4, 1.8));
      });
      if (lastWait && lt > s.tBu + 2) { s.wait.g.position.set(lastWait.x, Y + 2.2, 2); s.wait.set(`Waiting ${lastWait.w.toFixed(1)}s`).show(1); } else s.wait.show(0);
      s.gt.open(gOpen * 0.9).lamp(gOpen > 0.4 ? PAL.lime : PAL.cyan);
      s.slots.forEach((r) => r.show(1)); s.ql.show(eOut(P(lt, s.tA - 0.3, s.tA + 0.3)));
      s.metro.show(eOut(P(lt, K.say('leave at a fixed rate'), K.say('leave at a fixed rate', 0.5))));
      s.dl.show(eOut(P(lt, K.say('when the queue is full', -0.6), K.say('when the queue is full', 0))));
      s.tw.blink(lt);
    },
    hud(s, lt, d, H, K) {
      // 入口 / 出口节奏对比
      const a = eOut(P(lt, s.tBu + 0.8, s.tBu + 1.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      if (a <= 0) return;
      const x0 = 1330, y0 = 330, w = 530, span = 8;
      H.panel(x0, y0, w, 230, { accent: H.COL.cyan, a });
      H.txt('In', x0 + 24, y0 + 72, { size: 24, color: H.COL.mute, a }); H.txt('Out', x0 + 24, y0 + 170, { size: 24, color: H.COL.mute, a });
      H.x.save(); H.x.globalAlpha = a;
      const X = (t) => x0 + 100 + ((t - (lt - span)) / span) * (w - 130);
      H.x.fillStyle = 'rgba(255,255,255,0.12)'; H.x.fillRect(x0 + 100, y0 + 80, w - 130, 2); H.x.fillRect(x0 + 100, y0 + 178, w - 130, 2);
      for (const r of s.sim) {
        if (r.a <= lt && r.a > lt - span) { H.x.fillStyle = r.ok ? H.COL.cyan : H.COL.red; H.x.fillRect(X(r.a) - 3, y0 + 40, 6, 40); }
        if (r.ok && r.exit <= lt && r.exit > lt - span) { H.x.fillStyle = H.COL.lime; H.x.shadowColor = H.COL.lime; H.x.shadowBlur = 8; H.x.fillRect(X(r.exit) - 3, y0 + 138, 6, 40); H.x.shadowBlur = 0; }
      }
      H.x.restore();
      H.txt('bursty', x0 + w - 24, y0 + 40, { size: 20, align: 'right', color: H.COL.cyan, a }); H.txt('steady', x0 + w - 24, y0 + 214, { size: 20, align: 'right', color: H.COL.lime, a });
    },
  },

  // ───────── 装备三：固定窗口 ─────────
  fixed: {
    mood: 'calm', stage: 'Item 3 · Fixed Window Counter',
    build(K) {
      place(K.root, island({ r: 14, seed: 9 }), 0, 0, 0);
      const tw = place(K.root, tower({ h: 7, w: 4, d: 3, color: 0x3a3f7a, seed: 61 }), 0, Y, -8);
      const slabs = [-7.2, 0, 7.2].map((x, i) => { const g = slab(6.6, 5, PAL.indigo); place(K.root, g, x, Y, 0.5); return g; });
      const counters = [-7.2, 0, 7.2].map((x, i) => place(K.root, label('0 / 5', { size: 1.0, color: '#e0e1ff', border: PAL.indigo, font: MONO }), x, Y + 4.4, 0.5));
      const names = ['Slot 1', 'Slot 2', 'Slot 3'].map((t, i) => place(K.root, label(t, { size: 0.6, color: '#dcdaff', bg: null }), -7.2 + i * 7.2, Y + 0.9, 3.6));
      const cur = new THREE.Group(); K.root.add(cur);
      const curtain = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5), glowMat(PAL.cyan, 0.9, { opacity: 0.22, additive: true, side: THREE.DoubleSide })); curtain.rotation.y = Math.PI / 2; curtain.position.y = 2.5; cur.add(curtain);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 5.6), glowMat(PAL.cyan, 2.6)); bar.position.y = 0.55; cur.add(bar);
      const reset = [0, 1].map((i) => place(K.root, label('Reset!', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), -3.6 + i * 7.2, Y + 5.8, 0.5));
      const tS = K.say('Time is cut into slots'), tE = K.say('Simple and cheap', 0.3);
      const xAt = (t) => -10.6 + 21.2 * P(t, tS, tE), tAt = (x) => tS + ((x + 10.6) / 21.2) * (tE - tS);
      const pat = [[0, [0.25, 0.5, 0.75]], [1, [0.08, 0.2, 0.32, 0.44, 0.56, 0.7, 0.84]], [2, [0.35, 0.7]]];
      const arr = []; for (const [w, fs] of pat) { let c = 0; for (const f of fs) { const x = -7.2 + w * 7.2 - 3.0 + f * 6.0; arr.push({ w, x, t: tAt(x), ok: c < 5, z: (rnd(arr.length * 3) - 0.5) * 3 }); if (c < 5) c++; } }
      const bits = arr.map(() => place(K.root, bit({ color: C.req, scale: 1.1 })));
      const tags = arr.map(() => place(K.root, label('429', { size: 0.6, color: '#ffd1d6', bg: 'rgba(80,10,24,0.85)', border: PAL.red, font: MONO })));
      return { tw, slabs, counters, names, cur, reset, arr, bits, tags, xAt, tAt, tS, tE };
    },
    update(s, lt, d, K) {
      const cx = s.xAt(lt);
      K.cam.set([lerp(-3, 3, eIO(P(lt, 0, d))), 10.5, 20.5], [lerp(-2, 2, eIO(P(lt, 0, d))), 2.6, -1], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      s.cur.position.set(cx, Y, 0.5); s.cur.visible = lt > s.tS - 0.5 && lt < s.tE + 0.6;
      const wNow = cx < -3.6 ? 0 : cx < 3.6 ? 1 : 2;
      s.slabs.forEach((g, i) => g.userData.glow(i === wNow && s.cur.visible ? 1 : 0.25));
      s.counters.forEach((c, i) => {
        const n = s.arr.filter((r) => r.w === i && r.ok && r.t + 0.9 <= lt).length;
        const full = n >= 5; c.set(`${n} / 5`, full ? '#ffb3bd' : i === wNow ? '#ffffff' : '#a9a6d6');
        c.show(lt > s.tS - 0.3 ? (i <= wNow || lt > s.tE ? 1 : 0.0001) : 0);
      });
      s.reset.forEach((r, i) => { const tr = s.tAt(-3.6 + i * 7.2); r.show(pulse(lt, tr, tr + 1.4, 0.25)); });
      s.arr.forEach((r, i) => {
        const b = s.bits[i], tag = s.tags[i], k = lt - r.t + 0.9; tag.show(0);
        if (k < 0) { b.show(0); return; }
        const fall = P(k, 0, 0.9);
        if (fall < 1) { b.at(r.x, Y + 0.5 + (1 - eIn(fall)) * 9, r.z).face(0).tint(C.req).squash(1).show(1); return; }
        const k2 = k - 0.9;
        if (r.ok) { b.at(r.x, Y + 0.5 + hop(P(k2, 0, 0.4)) * 0.6, r.z - eIO(P(k2, 0.4, 1.6)) * 7).face(Math.PI).tint(C.ok, 0.4).squash(k2 < 0.1 ? 0.75 : 1).show(1 - P(k2, 1.3, 1.6)); }
        else { b.at(r.x, Y + 0.5 + hop(P(k2, 0, 0.6)) * 1.2, r.z + eOut(P(k2, 0, 1.2)) * 3).face(0).tint(C.bad, 0.45).squash(k2 < 0.1 ? 0.7 : 1).show(1 - P(k2, 1.2, 1.6)); tag.g.position.set(r.x, Y + 2.6, r.z + eOut(P(k2, 0, 1.2)) * 3); tag.show(pulse(k2, 0, 1.5, 0.2)); }
      });
      s.tw.blink(lt);
    },
  },

  // ───────── 首领：窗口边界 ─────────
  boundary: {
    mood: 'boss', stage: 'Boss · Window Boundary',
    build(K) {
      place(K.root, island({ r: 15, seed: 13, top: 0x4a2f4e }), 0, 0, 0);
      const tw = place(K.root, tower({ h: 9.5, w: 4.4, d: 4, color: 0x3b3f82, seed: 71 }), 0, Y, -9);
      const tw2 = [place(K.root, tower({ h: 6, w: 3, d: 3, color: 0x463a7e, seed: 72 }), -6, Y, -8), place(K.root, tower({ h: 7, w: 3, d: 3, color: 0x2f3c74, seed: 73 }), 6, Y, -8)];
      const sl = [slab(10, 6, PAL.indigo), slab(10, 6, PAL.indigo)]; place(K.root, sl[0], -5.2, Y, 1); place(K.root, sl[1], 5.2, Y, 1);
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 6.6), glowMat(PAL.amber, 2.6)); line.position.set(0, Y + 0.6, 1); K.root.add(line);
      const lw = [place(K.root, label('Minute 12:00', { size: 0.65, color: '#dcdaff', bg: null }), -5.2, Y + 0.9, 4.6), place(K.root, label('Minute 12:01', { size: 0.65, color: '#dcdaff', bg: null }), 5.2, Y + 0.9, 4.6)];
      const cn = [place(K.root, label('0 / 100', { size: 1.05, color: '#e0e1ff', border: PAL.indigo, font: MONO }), -5.2, Y + 5.6, 1), place(K.root, label('0 / 100', { size: 1.05, color: '#e0e1ff', border: PAL.indigo, font: MONO }), 5.2, Y + 5.6, 1)];
      const clock = place(K.root, label('12:00:58', { size: 1.15, color: '#ffe7b0', border: PAL.amber, font: MONO }), 0, Y + 8.4, 1);
      const brk = new THREE.Group(); K.root.add(brk);
      const bm = glowMat(PAL.red, 2.8);
      const bb = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.16, 0.16), bm); bb.position.set(0, 3.2, 4.2); brk.add(bb);
      for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.2, 0.16), bm); e.position.set(sx * 2.7, 2.6, 4.2); brk.add(e); }
      brk.position.y = Y;
      const bl = place(K.root, label('≈ 1 second · 200 let in', { size: 0.95, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 0, Y + 4.6, 4.6);
      const waves = [K.say('one hundred rush in', 0.0), K.say('another hundred', 0.0)];
      const N = 22, bits = [];
      for (const [w, t0] of waves.entries()) for (let i = 0; i < N; i++) { const b = place(K.root, bit({ color: C.req, scale: 0.95 })); bits.push({ b, w, t0: t0 + i * 0.045 + rnd(i * 9 + w) * 0.25, x: (w ? 0.5 : -2.6) + rnd(i * 3 + w * 50) * 2.1, z: -1 + rnd(i * 5 + w * 70) * 4.2 }); }
      const x100 = waves.map((t, w) => place(K.root, label('× 100', { size: 0.85, color: '#fff', bg: 'rgba(14,16,44,0.85)', border: PAL.cyan, font: MONO }), w ? 1.6 : -1.6, Y + 6.8, 1.5));
      return { tw, tw2, sl, line, lw, cn, clock, brk, bl, bits, waves, x100, tHit: K.say('in about one second'), tMsg: K.say('A fixed window guards each slot') };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.55 + 0.15 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-6, 4, p), lerp(12, 10.5, p), lerp(25, 22, p)], [0, 3.2, 0], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const [w1, w2] = s.waves;
      const sec = lt < w1 - 1.2 ? 58 : lt < w2 - 0.2 ? 59 : 0;
      s.clock.set(sec ? `12:00:${sec}` : '12:01:00', sec ? '#ffe7b0' : '#ffffff');
      s.clock.show(1);
      s.sl.forEach((g, i) => g.userData.glow(i === (lt < w2 - 0.2 ? 0 : 1) ? 1 : 0.3));
      s.cn.forEach((c, i) => { const n = countUp(lt, s.waves[i] + 0.4, s.waves[i] + 1.6, 0, 100); c.set(`${n} / 100`, n >= 100 ? '#e6ffd6' : '#e0e1ff'); c.show(1); });
      s.x100.forEach((l, i) => l.show(pulse(lt, s.waves[i] + 0.2, s.waves[i] + 2.6, 0.3)));
      const hit = P(lt, s.tHit, s.tHit + 0.6);
      s.brk.visible = lt > s.tHit; s.brk.scale.set(eBack(hit), 1, 1); s.bl.show(eOut(P(lt, s.tHit + 0.3, s.tHit + 0.8)));
      const over = pulse(lt, s.tHit + 0.2, d - 0.5, 0.4);
      s.tw.hot(over).load(0.6 + over * 0.6); s.tw.blink(lt * 3);
      K.cam.shake(0.25 * pulse(lt, s.tHit + 0.2, s.tHit + 1.4, 0.2));
      K.fx.flash(1, 0.2, 0.3, 0.22 * pulse(lt, s.tHit + 0.2, s.tHit + 0.7, 0.15));
      for (const r of s.bits) {
        const k = lt - r.t0; if (k < 0) { r.b.show(0); continue; }
        const fall = P(k, 0, 0.6);
        if (fall < 1) { r.b.at(r.x, Y + 0.5 + (1 - eIn(fall)) * 6, r.z).face(0).tint(C.req).squash(1).show(1); continue; }
        const k2 = k - 0.6, go = Math.max(0, k2 - 1.6); const tz = -6.5, z = lerp(r.z, tz, eIO(P(go, 0, 1.4)));
        r.b.at(lerp(r.x, r.x * 0.3, eIO(P(go, 0, 1.4))), Y + 0.5 + hop(P(k2, 0, 0.3)) * 0.4 + (go > 0 ? hop((go * 2.6) % 1) * 0.3 : 0), z).face(go > 0 ? Math.PI : 0).tint(k2 > 0.3 ? C.ok : C.req, 0.4).squash(k2 < 0.08 ? 0.7 : 1).show(1 - P(go, 1.2, 1.5));
      }
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tMsg - 0.2, s.tMsg + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      H.card(1340, 560, 520, { tag: 'FIXED WINDOW', title: 'Guards each slot only', lines: [['✓ Each fixed minute ≤ 100', H.COL.lime], ['✕ Any rolling 60 s ≤ 100', H.COL.red]], color: H.COL.red, a, size: 25 });
    },
  },

  // ───────── 反击：滑动窗口日志 ─────────
  log: {
    mood: 'boss', stage: 'Item 4 · Sliding Window Log',
    build(K) {
      // 时间之路：x = 秒 / 5（以 12:00:00 为 0）
      const road = new THREE.Group(); K.root.add(road);
      const rd = mesh(new RoundedBoxGeometry(48, 0.6, 5, 3, 0.2), mat(0x2a2850, { rough: 0.6, clearcoat: 0.5 })); rd.position.set(-4, Y - 0.3, 0); road.add(rd);
      for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(48, 0.06, 0.06), glowMat(PAL.indigo, 1.6)); e.position.set(-4, Y + 0.02, sx * 2.5); road.add(e); }
      const marks = [[-24, '11:58'], [-12, '11:59'], [0, '12:00'], [12, '12:01'], [24, '12:02']].map(([x, t]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 5), glowMat(PAL.amber, 1.4)); m.position.set(x, Y + 0.02, 0); road.add(m); return place(K.root, label(t, { size: 0.6, color: '#ffe7b0', bg: null, font: MONO }), x, Y + 0.5, 3.4); });
      for (let i = 0; i < 6; i++) { const isl = island({ r: 4 + rnd(i) * 2, seed: 30 + i, deco: true }); place(K.root, isl, -26 + i * 9, -1.5 - rnd(i + 3) * 2, -9 - rnd(i + 7) * 4); }
      const tw = place(K.root, tower({ h: 9, w: 4, d: 4, color: 0x3b3f82, seed: 81 }), 15, Y, -6);
      const frame = winFrame(12, 3.6, 5.4, PAL.cyan); K.root.add(frame);
      const cnt = place(K.root, label('In window: 0', { size: 0.85, color: '#cff6ff', border: PAL.cyan }), 0, Y + 5.2, 0);
      // 请求时间（秒）
      const tRec = K.say('It records the timestamp'), tClr = K.say('first clear the old entries'), tCnt = K.say('then count what is left'), tWave = K.say('That boundary wave', -1.2), tMem = K.say('The cost');
      const small = [[-110, -9], [-100, -9], [-88, tRec + 1.0], [-75, tRec + 2.6], [-30, tCnt + 0.4]];
      const sec = (lt) => keys(lt, [[0, -98], [tRec + 0.2, -96], [tClr, -66], [tCnt + 0.4, -30], [tWave - 0.8, -24], [tWave, 59], [tWave + 1.4, 59.6], [tWave + 2.2, 60.2], [tMem, 60.6], [99, 62]], eIO);
      const pillars = [];
      for (const [ts, tp] of small) pillars.push({ ts, tp, p: place(K.root, crystal(PAL.cyan, 1.4)) });
      for (let i = 0; i < 24; i++) pillars.push({ ts: 59 + rnd(i) * 0.6, tp: tWave + 0.25 + i * 0.03, p: place(K.root, crystal(PAL.cyan, 1.0 + rnd(i + 4) * 0.6)), wave: true, z: -2 + rnd(i * 7) * 4 });
      const w1 = Array.from({ length: 14 }, (_, i) => place(K.root, bit({ color: C.req, scale: 0.9 })));
      const w2 = Array.from({ length: 14 }, (_, i) => place(K.root, bit({ color: C.req, scale: 0.9 })));
      const shield = new THREE.Mesh(new THREE.SphereGeometry(3.4, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(PAL.lime, 0.7, { opacity: 0.2, additive: true, side: THREE.DoubleSide }));
      shield.scale.set(1.0, 0.9, 1); K.root.add(shield);
      const stop = place(K.root, label('✓ Blocked: window already has 100', { size: 0.8, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 0, 0, 0);
      const ff = place(K.root, label('▸▸ Fast-forward to 12:00:59', { size: 0.7, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), 0, 0, 0);
      return { road, frame, cnt, pillars, w1, w2, shield, stop, ff, tw, sec, tRec, tClr, tCnt, tWave, tMem, tStop: K.say('is stopped cold') };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.5 * (1 - P(lt, s.tStop, s.tStop + 1.5)));
      const sec = s.sec(lt), cx = sec / 5;
      K.cam.set([cx - 2, 9.5, 21], [cx - 2.5, 2.0, 0], 40);
      K.fx.dof(0.5, 0.24, 2.0);
      s.frame.position.set(cx - 6, Y, 0);
      let inside = 0;
      for (const r of s.pillars) {
        const x = r.ts / 5, outAt = r.ts + 60, planted = lt >= r.tp, gone = sec > outAt;
        const pop = planted ? eBack(P(lt, r.tp, r.tp + 0.4)) : 0, fade = gone ? 1 - P(sec, outAt, outAt + 3) : 1;
        r.p.g.position.set(x, Y, r.z ?? 0.6); r.p.show(pop * fade); r.p.glow(gone ? PAL.red : PAL.cyan);
        if (planted && !gone && sec >= r.ts) inside += r.wave ? 100 / 24 : 1;
      }
      inside = Math.round(inside);
      s.cnt.g.position.set(cx - 6, Y + 5.1, 0); s.cnt.set(`In window: ${inside} / limit 100`, inside >= 100 ? '#ffb3bd' : '#cff6ff'); s.cnt.show(eOut(P(lt, s.tCnt - 0.5, s.tCnt)));
      // 第一波（12:00:59）放行；第二波（12:01:00）被拦
      const t1 = s.tWave + 0.2, t2 = s.tWave + 1.6;
      s.w1.forEach((b, i) => { const k = lt - (t1 + i * 0.03); if (k < 0) { b.show(0); return; } const fall = P(k, 0, 0.6); const x = 11.8 + (rnd(i) - 0.5) * 0.8, z = -2 + rnd(i * 5) * 4; if (fall < 1) b.at(x, Y + 0.5 + (1 - eIn(fall)) * 9, z).face(0).tint(C.req).show(1); else { const k2 = k - 0.6; b.at(lerp(x, 15, eIO(P(k2, 0.2, 1.4))), Y + hop((k2 * 2.6) % 1) * 0.3, lerp(z, -5, eIO(P(k2, 0.2, 1.4)))).look(15, -5).tint(C.ok, 0.4).show(1 - P(k2, 1.2, 1.5)); } });
      s.w2.forEach((b, i) => { const k = lt - (t2 + i * 0.03); if (k < 0) { b.show(0); return; } const fall = P(k, 0, 0.6); const x = 12.2 + (rnd(i + 30) - 0.5) * 0.8, z = -2 + rnd(i * 5 + 30) * 4; if (fall < 1) b.at(x, Y + 0.5 + (1 - eIn(fall)) * 9, z).face(0).tint(C.req).show(1); else { const k2 = k - 0.6; b.at(x + eOut(P(k2, 0, 1)) * 2.5, Y + 0.5 + hop(P(k2, 0, 0.6)) * 1.4, z + eOut(P(k2, 0, 1)) * 2.5).face(0).tint(C.bad, 0.45).squash(k2 < 0.1 ? 0.7 : 1).show(1 - P(k2, 1.3, 1.7)); } });
      const sh = pulse(lt, t2 + 0.4, d - 0.3, 0.3); s.shield.position.set(12.4, Y, 0); s.shield.visible = sh > 0.02; s.shield.scale.set(sh, sh * 0.9, sh);
      s.stop.g.position.set(12.4, Y + 4.4, 0.5); s.stop.show(eOut(P(lt, s.tStop, s.tStop + 0.5)));
      s.ff.g.position.set(cx - 3, Y + 7.3, 0); s.ff.show(pulse(lt, s.tWave - 1.0, s.tWave + 0.6, 0.2));
      s.tw.blink(lt);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tMem - 0.2, s.tMem + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      if (a <= 0) return;
      H.card(1340, 560, 520, { tag: 'MEMORY', title: 'One timestamp per request', lines: [], color: H.COL.amber, a, size: 24 });
      H.statBar(1364, 690, 470, 'Used', 0.2 + 0.75 * eOut(P(lt, s.tMem, s.tMem + 2.5)), { color: H.COL.amber, a });
    },
  },

  // ───────── 装备五：滑动窗口计数 ─────────
  counter: {
    mood: 'calm', stage: 'Item 5 · Sliding Window Counter',
    build(K) {
      place(K.root, island({ r: 15, seed: 17, tiles: true }), 0, 0, 0);
      const sl = [slab(11.4, 5, PAL.indigo), slab(11.4, 5, PAL.cyan)]; place(K.root, sl[0], -6, Y, 0); place(K.root, sl[1], 6, Y, 0);
      const ln = [place(K.root, label('Previous window', { size: 0.6, color: '#c9c8ff', bg: null }), -6, Y + 0.9, 3.6), place(K.root, label('Current window', { size: 0.6, color: '#cff6ff', bg: null }), 6, Y + 0.9, 3.6)];
      // 计数柱：上一窗口 5 个，当前 3 个（示意）
      const prev = Array.from({ length: 5 }, () => place(K.root, crate(PAL.indigo)));
      const curr = Array.from({ length: 3 }, () => place(K.root, crate(PAL.cyan)));
      const frame = winFrame(12, 3.4, 5.6, PAL.amber); K.root.add(frame);
      const cov = new THREE.Mesh(new THREE.BoxGeometry(1, 0.06, 4.8), glowMat(PAL.amber, 1.2, { opacity: 0.35, additive: true })); cov.position.y = Y + 0.6; K.root.add(cov);
      const pct = place(K.root, label('Covers 70%', { size: 0.75, color: '#ffe7b0', border: PAL.amber }), 0, 0, 0);
      const now = place(K.root, label('Now', { size: 0.6, color: '#fff', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), 0, 0, 0);
      const t2 = K.say('It keeps just two numbers'), tR = K.say('Whatever share of the previous window'), tAsm = K.say('But it assumes');
      return { sl, prev, curr, frame, cov, pct, now, t2, tR, tAsm, tSave: K.say('It saves memory') };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 2, p), 12.5, 25], [0, 2.4, 0], 37);
      K.fx.dof(0.5, 0.24, 2.0);
      // 当前时刻：当前窗口的 30% 处 → 滑动窗口 = [now-12, now]
      const nowX = lerp(-0.6, 3.6, eIO(P(lt, s.tR - 1.2, s.tR + 0.4)));
      s.frame.position.set(nowX - 6, Y, 0); s.frame.visible = lt > s.tR - 1.6;
      const ovl = clamp((nowX - 0) / 12); const covW = (12 - nowX - 0.0);
      s.cov.visible = lt > s.tR - 0.6; s.cov.scale.x = Math.max(0.01, (nowX - 12 + 12 > 0 ? 12 - nowX : 0) * eOut(P(lt, s.tR - 0.6, s.tR + 0.2))); s.cov.position.x = nowX - 12 + (12 - nowX) / 2 - 0;
      s.cov.position.x = (nowX - 12) + (0 - (nowX - 12)) / 2; s.cov.scale.x = Math.max(0.01, -(nowX - 12)) * eOut(P(lt, s.tR - 0.6, s.tR + 0.2));
      s.pct.g.position.set((nowX - 12) / 2, Y + 4.4, 0); s.pct.set(`Covers ${Math.round((12 - nowX) / 12 * 100)}%`); s.pct.show(eOut(P(lt, s.tR, s.tR + 0.5)));
      s.now.g.position.set(nowX, Y + 4.2, 2.8); s.now.show(s.frame.visible ? 1 : 0);
      // 计数柱；“假设均匀”阶段：上一窗口的 5 个散开到整格，再扎堆到左端
      const spread = eIO(P(lt, s.tAsm, s.tAsm + 1.2)), clump = eIO(P(lt, s.tAsm + 2.6, s.tAsm + 3.8));
      s.prev.forEach((c, i) => {
        const sx = -6, sy = Y + 0.55 + i * 0.95, ux = -11 + (i + 0.5) * (11.4 / 5) - 0.3, cxp = -11.2 + i * 0.75;
        const x = lerp(lerp(sx, ux, spread), cxp, clump), y = lerp(sy, Y + 0.55, spread);
        const inFrame = x > nowX - 12; c.g.position.set(x, y, 0); c.show(eBack(P(lt, s.t2 - 0.4 + i * 0.08, s.t2 + 0.1 + i * 0.08)));
        c.glow(lt > s.tR && (spread > 0 ? inFrame : i < 4) ? 1 : 0.35);
      });
      s.curr.forEach((c, i) => { c.g.position.set(1.7, Y + 0.55 + i * 0.95, 0); c.show(eBack(P(lt, s.t2 + 0.5 + i * 0.08, s.t2 + 1.0 + i * 0.08))); c.glow(1); });
      s.sl.forEach((g) => g.userData.glow(0.6));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a0 = eOut(P(lt, s.t2, s.t2 + 0.5)) * out;
      if (a0 > 0) { H.panel(1380, 230, 480, 100, { accent: H.COL.cyan, a: a0 }); H.txt('Stores just 2 numbers', 1406, 274, { size: 30, weight: 800, a: a0 }); H.txt('Previous 5 · current 3 (illustrative)', 1406, 312, { size: 22, color: H.COL.mute, a: a0 }); }
      const a = eOut(P(lt, s.tR + 0.6, s.tR + 1.2)) * out;
      if (a > 0) {
        H.panel(1380, 350, 480, 200, { accent: H.COL.amber, a });
        H.txt('ESTIMATE', 1406, 392, { size: 20, weight: 800, f: H.DISP, color: H.COL.amber, ls: 4, a });
        H.txt('3 + 5 × 70%', 1406, 448, { size: 40, weight: 700, f: H.MONO, a });
        const b = eOut(P(lt, s.tR + 1.6, s.tR + 2.2)) * out;
        H.txt('= 3.5 + 3 = 6.5', 1406, 500, { size: 30, weight: 700, f: H.MONO, color: H.COL.amber, a: b });
        H.txt('< limit 7 → allow (illustrative)', 1406, 536, { size: 22, color: H.COL.lime, a: b });
      }
      const c = eOut(P(lt, s.tAsm + 2.8, s.tAsm + 3.4)) * out;
      H.card(1380, 570, 480, { tag: 'APPROXIMATE', title: 'Assumes even traffic', lines: [['Real traffic may cluster outside', H.COL.mute]], color: H.COL.red, a: c, size: 23 });
    },
  },

  // ───────── 装备库：五件装备怎么选 ─────────
  compare: {
    mood: 'calm', stage: 'The Armory',
    build(K) {
      place(K.root, island({ r: 16, seed: 21, tiles: true }), 0, 0, 0);
      const names = ['Token Bucket', 'Leaky Bucket', 'Fixed Window', 'Sliding Log', 'Sliding Counter'];
      const cols = [PAL.amber, PAL.cyan, PAL.indigo, PAL.pink, PAL.lime];
      const peds = names.map((n, i) => {
        const a = (-0.95 + i * 0.475), x = Math.sin(a) * 9, z = -Math.cos(a) * 9 + 4;
        const g = new THREE.Group(); place(K.root, g, x, Y, z); g.rotation.y = -a;
        { const m = mesh(new THREE.CylinderGeometry(1.7, 1.95, 1.1, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); m.position.y = 0.55; g.add(m); }
        const rg = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.06, 8, 6), glowMat(cols[i], 2)); rg.rotation.x = Math.PI / 2; rg.position.y = 1.12; g.add(rg);
        const beamM = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 7, 32, 1, true), glowMat(cols[i], 0.5, { opacity: 0.16, additive: true, side: THREE.DoubleSide })); beamM.position.y = 4.6; g.add(beamM);
        const icon = new THREE.Group(); icon.position.y = 1.3; g.add(icon); buildIcon(icon, i, cols[i]);
        const lb = place(K.root, label(n, { size: 0.7, color: '#ffffff', border: cols[i] }), x, Y - 0.3, z + 2.4);
        return { g, rg, beamM, icon, lb, col: cols[i] };
      });
      const keysT = ['take the token bucket', 'the leaky bucket', 'the fixed window', 'the sliding log', 'the sliding window counter'].map((p) => K.say(p, -1.2));
      return { peds, keysT };
    },
    update(s, lt, d, K) {
      const cur = s.keysT.reduce((c, t, i) => (lt >= t ? i : c), -1);
      const fin = P(lt, K.vEnd - 0.4, K.vEnd + 0.6);
      const focus = (i) => { const a = (-0.95 + i * 0.475); return [Math.sin(a) * 9, Math.cos(a)]; };
      const ci = keys(lt, [[0, -0.6], ...s.keysT.map((t, i) => [t + 0.3, i]), [K.vEnd, 4]], eIO);
      const a = (-0.95 + clamp(ci, 0, 4) * 0.475);
      const tx = Math.sin(a) * 9 * (1 - fin), tz = (-Math.cos(a) * 9 + 4) * (1 - fin);
      K.cam.set([tx * 0.8, lerp(9.5, 15, fin), lerp(tz + 17, 27, fin)], [tx, lerp(2.4, 2.0, fin), tz], lerp(38, 42, fin));
      K.fx.dof(0.5, 0.22, 2.2);
      s.peds.forEach((p, i) => {
        const on = i === cur || fin > 0 ? 1 : i < cur ? 0.6 : 0.15;
        setGlow(p.rg.material, p.col, 0.6 + 1.8 * on); p.beamM.visible = i === cur && fin === 0; p.icon.rotation.y = lt * 0.6 + i; p.icon.position.y = 1.3 + Math.sin(lt * 2 + i) * 0.12;
        p.lb.show(i <= cur || fin > 0 ? 1 : 0.0001);
      });
    },
    hud(s, lt, d, H, K) {
      const info = [
        ['Token Bucket', 'Long-run limit, short bursts OK', 'Size the bucket for downstream', H.COL.amber],
        ['Leaky Bucket', 'Smooth output rate', 'Queue delay and queue limit', H.COL.cyan],
        ['Fixed Window', 'Simple rules, cheap to build', 'Bursts at window edges', H.COL.indigo],
        ['Sliding Log', 'Exact limit on any rolling window', 'Timestamps cost memory', H.COL.pink],
        ['Sliding Counter', 'Fairly smooth, low memory', 'Accept approximation error', H.COL.lime],
      ];
      s.keysT.forEach((t, i) => {
        const nt = s.keysT[i + 1] ?? K.vEnd + 0.3; const a = pulse(lt, t + 0.4, nt + 0.4, 0.3);
        const [n, use, cost, col] = info[i];
        H.card(1330, 300, 530, { tag: `ITEM 0${i + 1}`, title: n, lines: [['Use: ' + use, H.COL.ink], ['Cost: ' + cost, H.COL.mute]], color: col, a, size: 24 });
      });
    },
  },

  // ───────── 首领：多台网关 ─────────
  race: {
    mood: 'boss', stage: 'Boss · Many Gateways',
    build(K) {
      const c = city(K.root, { gateOn: false, far: false, seed: 5 });
      const g1 = place(K.root, gate({ w: 4.2, h: 4.2, color: PAL.indigo }), -5.5, Y, 8.5), g2 = place(K.root, gate({ w: 4.2, h: 4.2, color: PAL.indigo }), 5.5, Y, 8.5);
      const gl = [place(K.root, label('Gateway A', { size: 0.7, color: '#e0e1ff', border: PAL.indigo }), -5.5, Y - 0.2, 11.2), place(K.root, label('Gateway B', { size: 0.7, color: '#e0e1ff', border: PAL.indigo }), 5.5, Y - 0.2, 11.2)];
      const rd = place(K.root, silo({ r: 1.5, h: 3.2, color: PAL.pink }), 0, Y, 2.5);
      const rl = place(K.root, label('Redis · 1 slot left', { size: 0.75, color: '#ffe0f4', border: PAL.pink }), 0, Y + 4.8, 2.5);
      const b1 = place(K.root, bit({ color: C.req, scale: 1.2 })), b2 = place(K.root, bit({ color: C.req, scale: 1.2 }));
      const pk = [0, 1].map(() => place(K.root, packet(PAL.cyan))), rp = [0, 1].map(() => place(K.root, packet(PAL.pink)));
      const read = [0, 1].map((i) => place(K.root, label('Read: 1 left', { size: 0.6, color: '#ffe0f4', bg: 'rgba(60,10,48,0.85)', border: PAL.pink }), i ? 5.5 : -5.5, Y + 7.6, 8.5));
      const lua = new THREE.Group(); K.root.add(lua);
      const sh = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.12, 12, 64), glowMat(PAL.amber, 2.4)); sh.rotation.x = Math.PI / 2; lua.add(sh);
      const sh2 = new THREE.Mesh(new THREE.SphereGeometry(2.7, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(PAL.amber, 0.6, { opacity: 0.14, additive: true, side: THREE.DoubleSide })); lua.add(sh2);
      lua.position.set(0, Y + 0.1, 2.5);
      const ll = place(K.root, label('Lua script: read · check · decrement (atomic)', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), 0, Y + 6.0, 2.5);
      const ref = place(K.root, bit({ color: PAL.amber, scale: 0.9 }));
      const crown = mesh(new THREE.ConeGeometry(0.28, 0.4, 5), glowMat(PAL.amber, 2.4)); ref.g.add(crown); crown.position.y = 1.05;
      const t429 = place(K.root, label('429', { size: 0.7, color: '#ffd1d6', bg: 'rgba(80,10,24,0.85)', border: PAL.red, font: MONO }), 5.5, Y + 2.8, 10);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }), 0, Y + 3, 2.5);
      const tR = K.say('read at the same moment'), tG = K.say('Each lets a request through'), tX = K.say('one slot is spent twice'), tL = K.say('The fix'), tA = K.say('done in one atomic step'), tOne = K.say('One slot, one referee');
      return { c, g1, g2, gl, rd, rl, b1, b2, pk, rp, read, lua, ll, ref, t429, boom, tR, tG, tX, tL, tA, tOne };
    },
    update(s, lt, d, K) {
      const bad = lt < s.tL;
      K.fx.mood(0xff2244, bad ? 0.55 : 0.55 * (1 - P(lt, s.tOne, s.tOne + 1.5)));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-4, 4, p), lerp(15, 13, p), lerp(30, 27, p)], [0, 2.6, 4.5], 36);
      K.fx.dof(0.52, 0.24, 2.0);
      for (const tw of s.c.towers) tw.blink(lt);
      // 回放切换：时间倒流闪一下
      const rw = pulse(lt, s.tL - 0.1, s.tL + 0.7, 0.2); K.fx.flash(0.6, 0.8, 1, rw * 0.35); K.cam.shake(bad ? 0.3 * pulse(lt, s.tX - 0.3, s.tX + 0.9, 0.2) : 0);
      const ph = bad ? 0 : 1, T0 = bad ? s.tR - 2.2 : s.tA - 2.0;
      const B = [s.b1, s.b2], G = [s.g1, s.g2], gx = [-5.5, 5.5];
      // 两个请求同时走到各自网关
      B.forEach((b, i) => {
        const k = lt - T0; const z = lerp(20, 10.6, eOut(P(k, 0, 1.6)));
        let pass = false, rej = false, tp = 0;
        if (bad) { tp = s.tG; pass = lt > s.tG; }
        else { tp = i === 0 ? s.tA + 0.2 : s.tA + 1.3; pass = i === 0 && lt > tp; rej = i === 1 && lt > tp; }
        if (k < 0) { b.show(0); return; }
        if (pass) { const k2 = lt - tp; b.at(gx[i] * (1 - eIO(P(k2, 0.3, 1.4)) * 0.6), Y + hop((k2 * 2.6) % 1) * 0.3, lerp(10.6, 4.5, eIO(P(k2, 0, 1.4)))).face(Math.PI).tint(C.ok, 0.4).show(1 - P(k2, 1.2, 1.6)); }
        else if (rej) { const k2 = lt - tp; b.at(gx[i], Y + hop(P(k2, 0, 0.6)) * 1.0, 10.6 + eOut(P(k2, 0, 1)) * 3).face(0).tint(C.bad, 0.45).squash(k2 < 0.1 ? 0.7 : 1).show(1 - P(k2, 1.6, 2.0)); }
        else b.at(gx[i], Y + (k < 1.6 ? hop((k * 2.6) % 1) * 0.3 : 0), z).face(Math.PI).tint(C.req).show(eBack(P(k, 0, 0.3)));
        G[i].open(pass ? eOut(P(lt - tp, 0, 0.3)) * (1 - P(lt - tp, 1.2, 1.6)) : 0).lamp(pass ? PAL.lime : rej ? PAL.red : PAL.indigo);
      });
      // 读请求包：网关 → Redis → 网关
      s.pk.forEach((pk, i) => {
        const t0 = bad ? s.tR - 0.4 : s.tA - 0.4 + i * 0.25, k = P(lt, t0, t0 + 0.6);
        const to = bad ? [0, 2.5] : [0, 2.5]; const hold = !bad && i === 1 ? P(lt, t0 + 0.6, s.tA + 0.9) : 0;
        pk.g.visible = k > 0 && (bad ? k < 1 : lt < (i === 0 ? s.tA + 0.1 : s.tA + 1.0));
        const qx = !bad && i === 1 ? 2.6 : 0, qz = !bad && i === 1 ? 4.4 : 2.5;
        pk.g.position.set(lerp(gx[i], bad ? 0 : qx, eIO(k)), Y + 1.6 + hop(k) * 2.2, lerp(8.5, bad ? 2.5 : qz, eIO(k)));
      });
      s.rp.forEach((rp, i) => {
        const t0 = bad ? s.tR + 0.3 : (i === 0 ? s.tA - 0.1 : s.tA + 1.0), k = P(lt, t0, t0 + 0.6);
        rp.g.visible = k > 0 && k < 1; rp.g.position.set(lerp(0, gx[i], eIO(k)), Y + 1.6 + hop(k) * 2.2, lerp(2.5, 8.5, eIO(k)));
      });
      s.read.forEach((r, i) => { r.set(bad ? 'Read: 1 left' : i === 0 ? '✓ Allowed, 0 left' : '✕ 0 left → rejected', bad ? '#ffe0f4' : i === 0 ? '#e6ffd6' : '#ffd1d6'); r.show(bad ? pulse(lt, s.tR + 0.9, s.tL - 0.2, 0.25) : pulse(lt, i === 0 ? s.tA + 0.2 : s.tA + 1.3, d - 0.4, 0.25)); });
      const left = bad ? (lt > s.tG + 1.0 ? -1 : 1) : (lt > s.tA + 0.1 ? 0 : 1);
      s.rl.set(left < 0 ? 'Redis · -1 left  OVERSPENT!' : `Redis · ${left} slot${left === 1 ? '' : 's'} left`, left < 0 ? '#ffb3bd' : '#ffe0f4'); s.rl.show(1);
      s.rd.color(left < 0 ? PAL.red : PAL.pink); s.rd.fill(left > 0 ? 0.35 : left === 0 ? 0.02 : 0.0);
      s.boom.play(P(lt, s.tG + 1.0, s.tG + 2.0));
      K.fx.flash(1, 0.15, 0.25, bad ? 0.25 * pulse(lt, s.tG + 1.0, s.tG + 1.5, 0.12) : rw * 0.35);
      const lk = eBack(P(lt, s.tL + 0.6, s.tL + 1.5));
      s.lua.visible = !bad && lk > 0.02; s.lua.scale.setScalar(Math.max(0.01, lk)); s.lua.children[0].rotation.z = lt * 1.2;
      setGlow(s.lua.children[0].material, PAL.amber, 2.4 + 2 * (pulse(lt, s.tA - 0.1, s.tA + 0.3, 0.1) + pulse(lt, s.tA + 1.0, s.tA + 1.4, 0.1)));
      s.ll.show(bad ? 0 : eOut(P(lt, s.tL + 1.0, s.tL + 1.6)));
      s.ref.at(0, Y + 3.3 + Math.sin(lt * 2) * 0.1, 2.5).face(0).show(bad ? 0 : lk);
      s.t429.g.position.set(5.5, Y + 2.9, 10.6 + eOut(P(lt, s.tA + 1.3, s.tA + 2.3)) * 3); s.t429.show(bad ? 0 : pulse(lt, s.tA + 1.3, s.tA + 3.2, 0.2));
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tL - 0.1, s.tL + 1.1, 0.2);
      if (a > 0) { H.x.save(); H.x.globalAlpha = a; for (let i = 0; i < 18; i++) { H.x.fillStyle = `rgba(160,220,255,${0.05 + rnd(i + Math.floor(lt * 20)) * 0.08})`; H.x.fillRect(0, rnd(i * 3 + Math.floor(lt * 30)) * 1080, 1920, 2 + rnd(i) * 6); } H.x.restore(); H.txt('↺ Reload save', 960, 560, { size: 64, weight: 800, align: 'center', color: '#bfe8ff', a, glow: 24 }); }
      const w = pulse(lt, s.tX - 0.2, s.tL - 0.3, 0.25);
      if (w > 0) H.card(1340, 236, 520, { tag: 'RACE CONDITION', title: 'One slot spent twice', lines: [['Read, then write: someone cut in', H.COL.mute]], color: H.COL.red, a: w, size: 23 });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const c = city(K.root, { seed: 4 });
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      const bits = crowd(K.root, 16);
      K.meta.stars[0].at = K.say('Bucket,', -0.3); K.meta.stars[1].at = K.say('Window,', -0.3); K.meta.stars[2].at = K.say('Atomic,', -0.3);
      return { c, fw, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(30, 40, p), lerp(16, 26, p), lerp(36, 46, p)], [0, lerp(4, 6, p), 2], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.c.gate.open(0.9).lamp(PAL.lime).color(PAL.lime);
      for (const tw of s.c.towers) tw.blink(lt);
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
      s.bits.forEach((b, i) => { const a = (i / 16) * 6.28 + lt * 0.4; b.at(Math.cos(a) * 6.5, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.6, Math.sin(a) * 6.5 + 3).face(a + Math.PI).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(1); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 本章专用小道具 ─────────
/** 时间窗口平台：带发光边框的厚板，userData.glow(k) 控制亮度 */
function slab(w, d, color) {
  const g = new THREE.Group();
  { const m = mesh(new RoundedBoxGeometry(w, 0.5, d, 3, 0.15), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); m.position.y = 0.25; g.add(m); }
  const em = glowMat(color, 1.6);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, 0.52, sz); g.add(e); }
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, d - 0.3), glowMat(color, 0.35, { opacity: 0.25, additive: true })); top.rotation.x = -Math.PI / 2; top.position.y = 0.51; g.add(top);
  g.userData.glow = (k) => { setGlow(em, color, 0.5 + 1.6 * k); top.material.opacity = 0.08 + 0.25 * k; };
  return g;
}
/** 滑动窗口框：玻璃盒 + 发光棱 */
function winFrame(w, h, d, color) {
  const g = new THREE.Group(), em = glowMat(color, 2.2);
  const E = [[w, 0.1, 0.1, 0, 0, d / 2], [w, 0.1, 0.1, 0, 0, -d / 2], [w, 0.1, 0.1, 0, h, d / 2], [w, 0.1, 0.1, 0, h, -d / 2], [0.1, h, 0.1, w / 2, h / 2, d / 2], [0.1, h, 0.1, -w / 2, h / 2, d / 2], [0.1, h, 0.1, w / 2, h / 2, -d / 2], [0.1, h, 0.1, -w / 2, h / 2, -d / 2], [0.1, 0.1, d, w / 2, h, 0], [0.1, 0.1, d, -w / 2, h, 0], [0.1, 0.1, d, w / 2, 0, 0], [0.1, 0.1, d, -w / 2, 0, 0]];
  for (const [a, b, c, x, y, z] of E) { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), em); m.position.set(x, y, z); g.add(m); }
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.07, roughness: 0.1, depthWrite: false })); glass.position.y = h / 2; g.add(glass);
  return g;
}
/** 时间戳水晶柱 */
function crystal(color, h = 1.4) {
  const g = new THREE.Group(); const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.8, roughness: 0.15, clearcoat: 1, flatShading: true });
  const c = mesh(new THREE.CylinderGeometry(0.16, 0.22, h, 6), m); c.position.y = h / 2 + 0.3; g.add(c);
  const tip = mesh(new THREE.ConeGeometry(0.16, 0.35, 6), m); tip.position.y = h + 0.47; g.add(tip);
  return { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); }, glow(c2) { m.color.set(c2); m.emissive.set(c2); } };
}
/** 计数箱 */
function crate(color) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(1.6, 0.85, 1.6, 3, 0.12), m); const g = new THREE.Group(); g.add(b); b.position.y = 0;
  return { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); }, glow(k) { m.emissiveIntensity = 0.04 + 0.26 * k; } };
}
/** 数据包：小立方体 + 光晕 */
function packet(color) {
  const g = new THREE.Group(); const c = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.5, 0.5, 2, 0.1), glowMat(color, 2.4)); g.add(c); g.add(halo(color, 2, 0.8));
  return { g };
}
/** 装备库的小图标 */
function buildIcon(g, i, col) {
  if (i === 0) { const t = tank({ r: 0.7, h: 1.4, color: col }); g.add(t.g); for (let k = 0; k < 3; k++) { const c = coin(); c.g.rotation.x = -Math.PI / 2; c.g.scale.setScalar(0.8); c.g.position.y = 0.45 + k * 0.13; g.add(c.g); } const c2 = coin(); c2.g.position.y = 2.1; g.add(c2.g); }
  if (i === 1) { const b = mesh(new RoundedBoxGeometry(2.4, 0.25, 0.9, 2, 0.08), mat(0x24264d)); b.position.y = 0.3; g.add(b); for (let k = 0; k < 3; k++) { const bb = bit({ color: col, scale: 0.55 }); bb.at(-0.8 + k * 0.8, 0.42, 0); g.add(bb.g); } }
  if (i === 2) { const s = slab(2.6, 1.6, col); g.add(s); s.userData.glow(1); const l = label('5/5', { size: 0.45, color: '#e0e1ff', font: MONO }); l.g.position.y = 1.5; g.add(l.g); }
  if (i === 3) { for (let k = 0; k < 5; k++) { const c = crystal(col, 0.6 + k * 0.18); c.g.position.set(-0.8 + k * 0.4, 0, 0); g.add(c.g); } const f = winFrame(2.6, 1.6, 1.0, col); g.add(f); }
  if (i === 4) { for (let k = 0; k < 3; k++) { const c = crate(PAL.indigo); c.g.scale.setScalar(0.45); c.g.position.set(-0.55, 0.25 + k * 0.4, 0); g.add(c.g); } for (let k = 0; k < 2; k++) { const c = crate(col); c.g.scale.setScalar(0.45); c.g.position.set(0.55, 0.25 + k * 0.4, 0); g.add(c.g); } const f = winFrame(1.8, 1.4, 1.0, PAL.amber); f.position.x = 0.2; g.add(f); }
}

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.why.cues = (K, s) => s.spec.flatMap((sp, i) => (sp.pass ? [[sp.arrive, 'pass', 0.5]] : i % 2 ? [] : [[sp.arrive, 'deny', 0.45]]));
scenes.where.cues = (K, s) => [[s.tB, 'rise'], [s.tS + 0.3, 'jump', 0.7], [s.tAll, 'chime', 0.6]];
scenes.token.cues = (K, s) => [
  ...s.ev.map((e) => [e.t, e.d === 1 ? 'coin' : e.d === 0 ? 'clink' : null, 0.55]).filter((c) => c[1]),
  ...s.takes.map(([t, , ok]) => [t, ok ? 'pass' : 'deny', ok ? 0.5 : 0.7]),
];
scenes.leaky.cues = (K, s) => s.sim.flatMap((r) => (r.ok ? [[r.exit, 'tick', 0.6]] : [[r.a + 0.8, 'drop', 0.6]]));
scenes.fixed.cues = (K, s) => [...s.arr.map((r) => [r.t, r.ok ? 'pop' : 'deny', r.ok ? 0.45 : 0.6]), [s.tAt(-3.6), 'reset', 0.7], [s.tAt(3.6), 'reset', 0.7]];
scenes.boundary.cues = (K, s) => [[s.waves[0] + 0.3, 'rain'], [s.waves[1] + 0.3, 'rain'], [s.tHit + 0.2, 'impact']];
scenes.log.cues = (K, s) => [...s.pillars.filter((r) => !r.wave && r.tp > 0).map((r) => [r.tp, 'pop', 0.5]), [s.tWave + 0.25, 'rain', 0.7], [s.tWave + 1.6 + 0.6, 'shield'], [s.tWave - 1.0, 'ff', 0.7]];
scenes.counter.cues = (K, s) => [[s.t2, 'pop', 0.5], [s.t2 + 0.5, 'pop', 0.5], [s.tR + 0.6, 'chime', 0.5], [s.tR + 1.6, 'pass', 0.5], [s.tAsm + 2.6, 'clink', 0.5]];
scenes.compare.cues = (K, s) => s.keysT.map((t) => [t + 0.3, 'select', 0.7]);
scenes.race.cues = (K, s) => [[s.tR - 0.4, 'packet', 0.5], [s.tR + 0.3, 'packet', 0.5], [s.tG, 'pass', 0.5], [s.tG + 1.0, 'impact'], [s.tL, 'rewind'], [s.tL + 0.7, 'lock'], [s.tA + 0.2, 'pass', 0.6], [s.tA + 1.3, 'deny', 0.7]];
