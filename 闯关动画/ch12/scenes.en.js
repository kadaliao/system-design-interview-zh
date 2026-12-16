// 第 12 关 · 聊天系统「消息必达」（英文版）
// 主线：一条消息从发出到落进对方每台设备。舞台是「信使群岛」：设备在小岛上，聊天服务器在主岛，WebSocket 是岛间常亮的光缆。
import { THREE, PAL, V, island, tower, bit, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, countUp } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 12, title: 'Chat System', en: 'Chat System', quest: 'Always Delivered',
  objectives: ['Open a real-time channel', 'Reach every device', 'Handle groups and presence'],
  stars: [{ word: 'Channel', sub: 'real-time push' }, { word: 'Cursor', sub: 'catch up after a drop' }, { word: 'Sequence', sub: 'order within a chat' }],
  events: [
    { type: 'achieve', text: 'Item: WebSocket', at: ['ws', 'two-way connection', 0.4] },
    { type: 'objective', idx: 0, at: ['ws', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Map Unlocked: Architecture', at: ['arch', 'the key-value store for', 0.8] },
    { type: 'achieve', text: 'Skill: 1-on-1 Delivery', at: ['flow', 'a push notification goes out', 0.8] },
    { type: 'boss', text: 'Boss: Clock Drift', at: ['order', 'clock drift', -0.3] },
    { type: 'defeat', text: 'Clock Drift', at: ['seq', 'who came first is crystal clear', 0.2] },
    { type: 'achieve', text: 'Item: Sequence Numbers', at: ['seq', 'vEnd', -0.6] },
    { type: 'boss', text: 'Boss: Disconnect', at: ['sync', 'the disconnect', -0.2] },
    { type: 'achieve', text: 'Item: Sync Cursor', at: ['sync', 'the newest message it has', 0] },
    { type: 'defeat', text: 'Disconnect', at: ['sync', 'everything it missed is filled in', 0.3] },
    { type: 'objective', idx: 1, at: ['sync', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Skill: Inbox Fan-out', at: ['group', 'That keeps syncing simple', 0.2] },
    { type: 'warn', text: 'Online is approximate', at: ['beat', 'this is only approximate', 0] },
    { type: 'objective', idx: 2, at: ['presence', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { msg: PAL.cyan, ok: PAL.lime, bad: PAL.red, srv: PAL.indigo, kv: PAL.pink, warm: PAL.amber };
const ST = { // 名牌样式
  plain: (border = PAL.indigo, size = 0.62) => ({ size, color: '#e8e6ff', border }),
  ok: (size = 0.65) => ({ size, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }),
  bad: (size = 0.7) => ({ size, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }),
  warm: (size = 0.62) => ({ size, color: '#ffe7b0', bg: 'rgba(40,30,8,0.86)', border: PAL.amber }),
  pink: (size = 0.62) => ({ size, color: '#ffe0f4', bg: 'rgba(60,10,48,0.86)', border: PAL.pink }),
  cyan: (size = 0.62) => ({ size, color: '#cff6ff', bg: 'rgba(8,36,52,0.86)', border: PAL.cyan }),
};
const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));

// ───────── 本章道具 ─────────
/** 手机：立着的圆角机身 + 发光屏 + 3 个聊天气泡 */
function phone({ s = 1 } = {}) {
  const g = new THREE.Group();
  const body = mesh(new RoundedBoxGeometry(1.7 * s, 3.0 * s, 0.32 * s, 4, 0.24 * s), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })); body.position.y = 1.85 * s; g.add(body);
  const sm = glowMat(0x2a3a8a, 1.0), sc = new THREE.Mesh(new THREE.PlaneGeometry(1.42 * s, 2.6 * s), sm); sc.position.set(0, 1.85 * s, 0.17 * s); g.add(sc);
  const bub = [];
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.PlaneGeometry(0.9 * s, 0.34 * s), glowMat(PAL.cyan, 1.4)); b.position.set((i % 2 ? 0.2 : -0.2) * s, (2.7 - i * 0.52) * s, 0.18 * s); g.add(b); bub.push(b); }
  const stand = mesh(new RoundedBoxGeometry(1.2 * s, 0.34 * s, 1.0 * s, 2, 0.1), mat(0x2b2a5a, { rough: 0.4 })); stand.position.y = 0.17 * s; g.add(stand);
  const o = {
    g, top: 3.4 * s,
    screen(c, k = 1.0) { setGlow(sm, c, k); return o; },
    /** n 个气泡；flash 让最新一条闪亮 */
    bubbles(n, flash = 0) { bub.forEach((b, i) => { b.visible = i < n; setGlow(b.material, i % 2 ? PAL.lime : PAL.cyan, 1.3 + (i === n - 1 ? flash * 2.2 : 0)); }); return o; },
  };
  return o.screen(0x2a3a8a).bubbles(2);
}
/** 笔记本电脑 */
function laptop({ s = 1 } = {}) {
  const g = new THREE.Group(), dm = mat(0x22234a, { rough: 0.35, clearcoat: 0.8 });
  const base = mesh(new RoundedBoxGeometry(3.0 * s, 0.22 * s, 2.0 * s, 2, 0.08), dm); base.position.y = 0.11 * s; g.add(base);
  const kb = new THREE.Mesh(new THREE.PlaneGeometry(2.5 * s, 1.1 * s), glowMat(0x3a3f7a, 0.6)); kb.rotation.x = -Math.PI / 2; kb.position.set(0, 0.23 * s, 0.25 * s); g.add(kb);
  const lid = new THREE.Group(); lid.position.set(0, 0.2 * s, -0.95 * s); lid.rotation.x = -0.22; g.add(lid);
  const lb = mesh(new RoundedBoxGeometry(3.0 * s, 2.0 * s, 0.14 * s, 2, 0.08), dm); lb.position.y = 1.0 * s; lid.add(lb);
  const sm = glowMat(0x2a3a8a, 1.0), sc = new THREE.Mesh(new THREE.PlaneGeometry(2.7 * s, 1.7 * s), sm); sc.position.set(0, 1.0 * s, 0.08 * s); lid.add(sc);
  const bub = [];
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.PlaneGeometry(1.2 * s, 0.32 * s), glowMat(PAL.cyan, 1.4)); b.position.set((i % 2 ? 0.55 : -0.55) * s, (1.55 - i * 0.47) * s, 0.09 * s); lid.add(b); bub.push(b); }
  const o = {
    g, top: 2.3 * s,
    screen(c, k = 1.0) { setGlow(sm, c, k); return o; },
    bubbles(n, flash = 0) { bub.forEach((b, i) => { b.visible = i < n; setGlow(b.material, i % 2 ? PAL.lime : PAL.cyan, 1.3 + (i === n - 1 ? flash * 2.2 : 0)); }); return o; },
  };
  return o.screen(0x2a3a8a).bubbles(2);
}
/** 收件箱：立柱信箱 + 发光投递口 + 小旗 */
function inbox(color = PAL.cyan) {
  const g = new THREE.Group();
  const post = mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.0, 6), mat(0x2b2846)); post.position.y = 0.5; g.add(post);
  const bx = mesh(new RoundedBoxGeometry(1.2, 0.85, 0.85, 3, 0.18), mat(0x34386e, { rough: 0.4, clearcoat: 0.8 })); bx.position.y = 1.4; g.add(bx);
  const sm = glowMat(color, 1.0), slot = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.09, 0.02), sm); slot.position.set(0, 1.55, 0.44); g.add(slot);
  const flag = new THREE.Group(); flag.position.set(0.64, 1.3, 0); g.add(flag);
  const fp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.05), mat(0x9aa3c7)); fp.position.y = 0.3; flag.add(fp);
  const ff = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.34), glowMat(PAL.amber, 2.0)); ff.position.set(0, 0.5, 0.17); flag.add(ff);
  const o = {
    g,
    glow(k, c = color) { setGlow(sm, c, 0.5 + 2.2 * k); return o; },
    flag(k) { flag.rotation.x = -(Math.PI / 2) * (1 - clamp(k)); return o; },
    show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
  };
  return o.glow(0).flag(0);
}
/** 信标塔：服务发现 / 在线状态 / 推送通知（bell=true 时顶上是铃铛） */
function beacon(color, { h = 4, bell = false } = {}) {
  const g = new THREE.Group();
  const base = mesh(new RoundedBoxGeometry(2.4, 0.5, 2.4, 3, 0.15), mat(0x24264d, { rough: 0.5 })); base.position.y = 0.25; g.add(base);
  const col = mesh(new THREE.CylinderGeometry(0.42, 0.7, h, 8), mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 })); col.position.y = h / 2 + 0.5; g.add(col);
  const top = h + 1.15, om = glowMat(color, 2.6);
  const head = new THREE.Group(); head.position.y = top; g.add(head);
  if (bell) {
    const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.18 + 0.62 * Math.pow(t, 1.8) + (t > 0.9 ? (t - 0.9) * 1.5 : 0), 0.55 - t * 1.0)); }
    const b = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), om); head.add(b);
    const cl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), glowMat(0xfff2c4, 2.4)); cl.position.y = -0.55; head.add(cl);
  } else head.add(new THREE.Mesh(new THREE.SphereGeometry(0.6, 24, 16), om));
  const hl = halo(color, 4, 0.9); hl.position.y = top; g.add(hl);
  const rg = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.06, 8, 48), glowMat(color, 2.0)); rg.position.y = top; g.add(rg);
  const o = {
    g, top, head,
    spin(lt, k = 1) { rg.rotation.x = Math.PI / 2 + Math.sin(lt * 1.3) * 0.35; rg.rotation.z = lt * 1.5 * k; return o; },
    color(c, k = 2.6) { setGlow(om, c, k); hl.material.color.set(c).multiplyScalar(0.9 * k / 2.6); setGlow(rg.material, c, 2.0 * k / 2.6); return o; },
    ring(k) { head.rotation.z = Math.sin(k * 30) * 0.35 * (1 - k); return o; },
  };
  return o;
}
/** 数据包：发光小方块 + 光晕 */
function packet(color, s = 0.5) {
  const g = new THREE.Group(), m = glowMat(color, 2.4);
  g.add(new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.2), m)); const h = halo(color, s * 4, 0.8); g.add(h);
  const o = { g, at(x, y, z) { g.position.set(x, y, z); return o; }, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); return o; }, color(c) { setGlow(m, c, 2.4); h.material.color.set(c).multiplyScalar(0.8); return o; } };
  return o;
}
/** 消息块（存储里的一条记录） */
function block(color = PAL.cyan) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.3, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(2.2, 1.1, 1.5, 3, 0.16), m); b.position.y = 0.55; const g = new THREE.Group(); g.add(b);
  const o = { g, at(x, y, z) { g.position.set(x, y, z); return o; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; }, tint(c, ei = 0.3) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; return o; } };
  return o;
}
/** 木板桥（沿 x 轴） */
function bridge(root, x0, x1, z, w = 3) {
  const bm = mat(0x6b4a52, { rough: 0.8 }), n = Math.round((x1 - x0) / 1.15);
  for (let k = 0; k <= n; k++) { const pl = mesh(new RoundedBoxGeometry(1.0, 0.35, w, 2, 0.1), bm); pl.position.set(x0 + k * 1.15, Y - 0.2, z); root.add(pl); }
  for (const sz of [-1, 1]) { const rl = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 1, 0.08, 0.08), glowMat(PAL.cyan, 1.6)); rl.position.set((x0 + x1) / 2, Y + 0.55, z + sz * (w / 2 - 0.1)); root.add(rl); }
}
/** 让精灵沿光缆走：u∈[0,1] */
function ride(b, cb, u, col, s = 1, lift = 0.45) {
  const p = cb.at(u), q = cb.at(Math.min(1, u + 0.02)), q0 = cb.at(Math.max(0, u - 0.02));
  b.at(p.x, p.y - lift, p.z).look(u < 0.98 ? q.x : 2 * p.x - q0.x, u < 0.98 ? q.z : 2 * p.z - q0.z).tint(col, 0.45).show(s);
}
const at = (cb, u) => cb.at(clamp(u));
/** 面向某点的 y 旋转（默认朝 +z） */
const faceTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

// ───────── 共用：信使群岛（片头 / 通关） ─────────
function archipelago(root, seed = 12) {
  place(root, island({ r: 11, seed, tiles: true }), 0, 0, 0);
  const towers = [[-3.5, -3.5, 8.5, 0x3b3f82], [2.5, -5, 10.5, 0x33437e], [5.2, 0.8, 6.5, 0x463a7e]].map(([x, z, h, c], i) => place(root, tower({ w: 3, d: 3, h, color: c, seed: seed * 10 + i }), x, Y, z));
  const kv = place(root, silo({ r: 1.4, h: 3.2, color: PAL.pink }), -4.4, Y, 3.4); kv.fill(0.7);
  const kv2 = place(root, silo({ r: 1.0, h: 2.4, color: PAL.pink }), -1.4, Y, 5.4); kv2.fill(0.5);
  const sats = [[-24, -2, 8], [21, -1, 13], [-17, -3, -19], [23, -2.5, -9], [-3, -2, 23]];
  const cables = [], phones = [], riders = [];
  sats.forEach(([x, y, z], i) => {
    place(root, island({ r: 3.4, seed: seed + 5 + i, deco: false, top: 0x3b4f72 }), x, y, z);
    const ph = place(root, phone(), x, y + Y, z); ph.g.rotation.y = faceTo(x, z, 0, 0); phones.push(ph);
    const T = towers[i % 3].g.position;
    const cb = beam([[x, y + Y + 2.4, z], [(x + T.x) / 2, 8 + rnd(i) * 3, (z + T.z) / 2], [T.x, Y + 5, T.z]], { color: i % 2 ? PAL.cyan : PAL.indigo, r: 0.06, k: 1.6 });
    root.add(cb.g); cables.push(cb);
    for (let k = 0; k < 2; k++) riders.push({ b: place(root, bit({ color: k ? PAL.lime : PAL.cyan, scale: 0.6 })), cb, dir: k ? -1 : 1, ph: rnd(i * 5 + k * 3 + 1), col: k ? PAL.lime : PAL.cyan });
  });
  return {
    towers, phones,
    tick(lt) {
      for (const t of towers) t.blink(lt);
      cables.forEach((c) => c.flow(lt * 0.8).draw(1));
      riders.forEach((o) => { let u = (lt * 0.2 + o.ph) % 1; if (o.dir < 0) u = 1 - u; ride(o.b, o.cb, u, o.col, 0.6 * Math.min(P(u, 0, 0.06), 1 - P(u, 0.94, 1)), 0.3); });
      phones.forEach((ph, i) => ph.bubbles(2 + ((Math.floor(lt * 0.5 + i) % 2)), 0));
    },
  };
}

// ───────── 共用：客户端岛 + 服务器岛 ─────────
function twoIsles(root, { withBridge = true } = {}) {
  place(root, island({ r: 6, seed: 21, top: 0x3b4f72 }), -13, 0, 0);
  place(root, island({ r: 7, seed: 22, tiles: true }), 12.5, 0, -1);
  const ph = place(root, phone({ s: 1.15 }), -14.6, Y, -0.6); ph.g.rotation.y = 0.3;
  const tw = place(root, tower({ w: 3.6, d: 3.6, h: 9, color: 0x3b3f82, seed: 121 }), 13.5, Y, -2.5);
  if (withBridge) bridge(root, -7.2, 6.4, 0.6, 3.2);
  return { ph, tw };
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) { return { a: archipelago(K.root) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-50, -40, p), lerp(30, 24, p), lerp(48, 52, p)], [lerp(-15, -12, p), 0, lerp(4, 6, p)], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      s.a.tick(lt);
    },
  },

  // ───────── 难题：轮询与长轮询 ─────────
  poll: {
    mood: 'calm', stage: 'Problem · Delivering New Messages',
    build(K) {
      const { ph, tw } = twoIsles(K.root);
      const m = place(K.root, bit({ color: C.msg, scale: 1.5 }));
      const ask = place(K.root, label('Anything new?', ST.cyan(0.6)));
      const empty = place(K.root, label('Empty', { size: 0.62, color: '#c9c8e8', bg: 'rgba(40,40,70,0.85)', border: 0x8886b8 }));
      const cnt = place(K.root, label('Empty replies × 0', { size: 0.62, color: '#d8d6ff', border: 0x8886b8 }), -13.2, Y + 5.2, -0.6);
      const hang = place(K.root, label('Holding…', ST.warm(0.6)));
      const hr = place(K.root, ring(1.1, { color: PAL.amber, w: 0.1, k: 2.2 }));
      const nm = place(K.root, bit({ color: C.ok, scale: 0.9 }));
      const tL = K.say('Long polling is better'), tP = K.say('The simplest way is polling', -0.3);
      const trips = []; for (let t = tP; t + 2.5 < tL - 0.1; t += 2.65) trips.push(t);
      const tLg = tL + 0.2, tMsg = K.say('and only then returns', -0.4), tRe = K.say('the client has to ask again', -0.8), tCost = K.say('But open requests cost');
      // 别的客户端挂着的请求（占资源）
      const ghosts = Array.from({ length: 6 }, (_, i) => ({ b: place(K.root, bit({ color: C.msg, scale: 0.8 })), r: place(K.root, ring(0.75, { color: PAL.amber, w: 0.08, k: 2 })), x: 9.8 + (i % 3) * 1.0 - (i > 2 ? 0.5 : 0), z: 1.4 + Math.floor(i / 3) * 1.4 + (i % 3) * 0.3, t: tCost + 0.2 + i * 0.22 }));
      const hot = place(K.root, label('Held requests use resources', ST.warm(0.62)), 11.2, Y + 3.4, 2.6);
      return { ph, tw, m, ask, empty, cnt, hang, hr, nm, trips, tL, tLg, tMsg, tRe, tCost, ghosts, hot };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), k2 = eIO(P(lt, s.tCost - 0.5, s.tCost + 1.5));
      K.cam.set([lerp(-3, -1, p) + k2 * 4, lerp(8.5, 8, p), lerp(25, 24, p) - k2 * 4], [lerp(-2.5, -1, p) + k2 * 4.5, 2.6, -0.5], 40);
      K.fx.dof(0.52, 0.22, 2.2);
      const XC = -11.2, XS = 9.4, Z = 0.6, yb = Y;
      const walk = (x, t) => s.m.at(x, yb + hop((t * 2.6) % 1) * 0.3, Z).face(Math.PI / 2 * Math.sign(XS - x || 1));
      s.m.show(0); s.ask.show(0); s.empty.show(0); s.hang.show(0); s.hr.show(0); s.nm.show(0);
      let empties = 0, shown = false, bubbles = 2, flash = 0;
      // ① 轮询：来回跑，几乎都是空的
      for (const t0 of s.trips) {
        const k = lt - t0; if (k >= 2.4) { empties++; continue; } if (k < 0) continue;
        shown = true;
        if (k < 1.0) { const x = lerp(XC, XS, eIO(k / 1.0)); walk(x, k).face(Math.PI / 2).tint(C.msg).show(eBack(P(k, 0, 0.25))); s.ask.g.position.set(x, Y + 2.7, Z); s.ask.show(pulse(k, 0, 1.35, 0.2)); }
        else if (k < 1.4) { s.m.at(XS, yb, Z).face(Math.PI / 2).tint(C.msg).show(1); s.ask.g.position.set(XS, Y + 2.7, Z); s.ask.show(1); }
        else { const x = lerp(XS, XC, eIO((k - 1.4) / 1.0)); walk(x, k).face(-Math.PI / 2).tint(0x8886b8, 0.2).show(1 - P(k, 2.2, 2.4)); s.empty.g.position.set(x, Y + 2.6, Z); s.empty.show(pulse(k, 1.35, 2.4, 0.15)); }
      }
      s.cnt.set(`Empty replies × ${empties}`).show(eOut(P(lt, s.trips[0] + 2.3, s.trips[0] + 2.7)) * (1 - P(lt, s.tL + 2, s.tL + 2.5)));
      // ② 长轮询：去了就挂着，等到新消息才回；回来后马上再去
      const legs = [[s.tLg, s.tMsg, true], [s.tRe, d + 9, false]];
      for (const [g0, ret, carry] of legs) {
        const k = lt - g0; if (k < 0 || shown) continue;
        if (carry && lt > ret + 1.1) continue;
        shown = true;
        if (k < 1.0) { const x = lerp(XC, XS, eIO(k)); walk(x, k).face(Math.PI / 2).tint(C.msg).show(eBack(P(k, 0, 0.25))); }
        else if (lt < ret) {
          s.m.at(XS, yb, Z).face(Math.PI / 2).tint(C.msg).squash(1 + Math.sin(lt * 5) * 0.04).show(1);
          s.hr.g.position.set(XS, Y + 0.05, Z); s.hr.show(1 + Math.sin(lt * 4) * 0.08); s.hr.color(PAL.amber, 1.6 + Math.sin(lt * 4) * 0.8);
          s.hang.g.position.set(XS, Y + 2.8, Z); s.hang.show(eOut(P(k, 1.0, 1.4)));
        } else {
          const kk = lt - ret, x = lerp(XS, XC, eIO(kk / 1.1)); walk(x, kk).face(-Math.PI / 2).tint(C.ok, 0.5).show(1 - P(kk, 1.0, 1.1));
          if (kk > 1.0) { bubbles = 3; }
        }
      }
      if (lt > s.tMsg + 1.1) { bubbles = 3; flash = pulse(lt, s.tMsg + 1.0, s.tMsg + 2.2, 0.15); }
      // 新消息从天而降，落进服务器
      const nk = P(lt, s.tMsg - 0.9, s.tMsg - 0.1);
      if (nk > 0 && nk < 1) s.nm.at(XS + 0.2, Y + lerp(12, 1.6, eIn(nk)), Z - 0.6).face(0).tint(C.ok, 0.6).show(1);
      s.ph.bubbles(bubbles, flash).screen(0x2a3a8a, 1 + flash);
      // ③ 占资源：一堆挂起请求
      let busy = 0;
      for (const gh of s.ghosts) { const k = lt - gh.t; const a = eBack(P(k, 0, 0.4)); gh.b.at(gh.x, Y, gh.z).face(Math.PI / 2 + 0.3).tint(C.msg).show(a); gh.r.g.position.set(gh.x, Y + 0.05, gh.z); gh.r.show(a * (1 + Math.sin(lt * 4 + gh.x) * 0.08)); busy += a; }
      s.hot.show(eOut(P(lt, s.tCost + 0.8, s.tCost + 1.3)));
      s.tw.blink(lt); s.tw.load(0.55 + busy * 0.07); s.tw.hot(clamp(busy / 6) * 0.35);
    },
    hud(s, lt, d, H, K) {
      const out = fadeOut(lt, d);
      const a1 = eOut(P(lt, s.trips[0] + 2.4, s.trips[0] + 2.9)) * out, a2 = eOut(P(lt, s.tCost, s.tCost + 0.5)) * out;
      H.card(700, 236, 520, { tag: 'POLLING', title: 'Ask on a timer', lines: [['Mostly empty replies', H.COL.mute]], color: H.COL.indigo, a: a1 * (1 - P(lt, s.tCost - 0.3, s.tCost)) , size: 24 });
      H.card(700, 236, 520, { tag: 'LONG POLLING', title: 'Hold until ready', lines: [['Held requests cost resources', H.COL.amber], ['Must ask again after each reply', H.COL.mute]], color: H.COL.amber, a: a2, size: 24 });
    },
  },

  // ───────── 装备：WebSocket ─────────
  ws: {
    mood: 'action', stage: 'Item 1 · WebSocket',
    build(K) {
      const { ph, tw } = twoIsles(K.root, { withBridge: false });
      const up = beam([[-14.2, Y + 2.6, -0.1], [-2, Y + 4.2, 1.6], [11.6, Y + 2.8, -0.6]], { color: PAL.cyan, r: 0.11, k: 2.2 });
      const dn = beam([[11.6, Y + 5.6, -1.2], [-1, Y + 8.2, -1.2], [-14.6, Y + 3.6, -0.8]], { color: PAL.lime, r: 0.11, k: 2.2 });
      K.root.add(up.g, dn.g);
      const lw = place(K.root, label('ws · persistent two-way link', { size: 0.8, color: '#ffffff', border: PAL.cyan }), -1.5, Y + 9.6, -1);
      const lu = place(K.root, label('client → server', ST.cyan(0.56)), -2.5, Y + 2.6, 2.6);
      const ld = place(K.root, label('server → client (push)', ST.ok(0.56)), 2.5, Y + 8.4, -1.2);
      const tUp = K.say('It builds one persistent'), tAny = K.say('either side can send'), tPush = K.say('the server simply pushes', -0.3), tBoth = K.say('sending and receiving both');
      const R = [ // [光缆, 出发, 颜色]
        [up, tAny + 0.1, C.msg], [dn, tAny + 0.9, C.ok],
        [dn, tPush, C.ok], [dn, tPush + 0.7, C.ok], [dn, tPush + 1.4, C.ok],
        ...Array.from({ length: 8 }, (_, i) => [i % 2 ? dn : up, tBoth - 0.4 + i * 0.45, i % 2 ? C.ok : C.msg]),
      ];
      const riders = R.map(() => place(K.root, bit({ color: C.msg, scale: 0.85 })));
      const hs = place(K.root, burst({ color: PAL.cyan, n: 24, spread: 2.2, up: 2 }), -14.4, Y + 2.6, -0.4);
      return { ph, tw, up, dn, lw, lu, ld, tUp, tAny, tPush, tBoth, R, riders, hs };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-6, 4, p), lerp(9, 14, p), lerp(30, 28, p)], [lerp(-2, 0, p), 3.4, -0.5], 40);
      K.fx.dof(0.52, 0.24, 2.0);
      const dr = eIO(P(lt, s.tUp - 0.2, s.tUp + 1.4));
      s.up.draw(dr).flow(lt * 1.2); s.dn.draw(eIO(P(lt, s.tUp + 0.3, s.tUp + 1.9))).flow(lt * 1.2);
      s.hs.play(P(lt, s.tUp - 0.2, s.tUp + 0.9));
      s.lw.show(eOut(P(lt, s.tUp + 1.2, s.tUp + 1.7)));
      s.lu.show(pulse(lt, s.tAny, s.tPush - 0.2, 0.3)); s.ld.show(eOut(P(lt, s.tPush - 0.2, s.tPush + 0.3)) * (1 - P(lt, s.tBoth - 0.5, s.tBoth)));
      let got = 0, fl = 0;
      s.R.forEach(([cb, t0, col], i) => {
        const b = s.riders[i], u = (lt - t0) / 1.25;
        if (u < 0 || u > 1) { b.show(0); if (u > 1 && cb === s.dn) { got++; fl = Math.max(fl, pulse(lt - t0 - 1.25, 0, 0.8, 0.1)); } return; }
        ride(b, cb, u, col, 0.85 * Math.min(eBack(P(u, 0, 0.12)), 1 - P(u, 0.92, 1)));
      });
      s.ph.bubbles(Math.min(3, 1 + Math.min(2, got)), fl).screen(0x2a3a8a, 1 + fl * 0.8);
      s.tw.blink(lt); s.tw.load(0.8);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tBoth - 0.2, s.tBoth + 0.4)) * fadeOut(lt, d);
      H.card(1330, 560, 530, { tag: 'THIS DESIGN', title: 'WebSocket both ways', lines: [['Production uses encrypted wss (note)', H.COL.mute]], color: H.COL.cyan, a, size: 23 });
    },
  },

  // ───────── 地图：架构全景 ─────────
  arch: {
    mood: 'calm', stage: 'Map · The Big Picture',
    build(K) {
      place(K.root, island({ r: 8, seed: 31, tiles: true, top: 0x34506a }), -17, 0, -1);
      place(K.root, island({ r: 10.5, seed: 32, tiles: true }), 11.5, 0, -1.5);
      place(K.root, island({ r: 3.6, seed: 33, deco: false, top: 0x3b4f72 }), -2, -1.2, 13);
      const api = [[-20.5, -3.5, 5.2, 0x3a4f7e], [-17, -5.2, 6.2, 0x3b3f82], [-13.5, -3.5, 5.2, 0x34507a]].map(([x, z, h, c], i) => place(K.root, tower({ w: 2.6, d: 2.6, h, color: c, seed: 130 + i }), x, Y, z));
      const apiL = ['Login', 'Sign up', 'Profile'].map((t, i) => place(K.root, label(t, ST.plain(PAL.cyan, 0.58)), [-20.5, -17, -13.5][i], Y + [6.6, 7.6, 6.6][i], [-3.5, -5.2, -3.5][i]));
      const disc = place(K.root, beacon(PAL.amber, { h: 3.4 }), -16.5, Y, 3);
      const discL = place(K.root, label('Service discovery', ST.warm(0.62)), -16.5, Y - 0.2, 5.4);
      const hdrL = place(K.root, label('Stateless', { size: 0.8, color: '#cfe9ff', bg: null }), -17, Y + 11.4, -5);
      const chat = [[7.5, -4, 8], [13, -6, 9.5]].map(([x, z, h], i) => place(K.root, tower({ w: 3.2, d: 3.2, h, color: [0x3b3f82, 0x33437e][i], seed: 140 + i }), x, Y, z));
      const chatL = place(K.root, label('Chat servers', ST.plain(PAL.cyan, 0.66)), 10.2, Y + 11.6, -5);
      const hdrR = place(K.root, label('Stateful', { size: 0.8, color: '#cfe9ff', bg: null }), 10.2, Y + 13.4, -5);
      const pres = place(K.root, beacon(PAL.lime, { h: 3 }), 5.5, Y, 4.2);
      const presL = place(K.root, label('Presence', ST.ok(0.6)), 5.5, Y - 0.2, 6.6);
      const note = place(K.root, beacon(PAL.amber, { h: 3, bell: true }), 11.5, Y, 5);
      const noteL = place(K.root, label('Push notifications', ST.warm(0.6)), 11.5, Y - 0.2, 7.4);
      const kv = [place(K.root, silo({ r: 1.5, h: 3.6, color: PAL.pink }), 17.4, Y, 1.2), place(K.root, silo({ r: 1.2, h: 2.8, color: PAL.pink }), 18.2, Y, -3.2)];
      const kvL = place(K.root, label('KV store · chat history', ST.pink(0.6)), 17.6, Y - 0.2, 4.4);
      const ph = place(K.root, phone({ s: 1.0 }), -2, -1.2 + Y, 13); ph.g.rotation.y = 0.15;
      const pLog = beam([[-2.4, Y + 2.2, 12.4], [-11, Y + 7, 6], [-17, Y + 4.5, -2.6]], { color: PAL.cyan, r: 0.07, k: 1.8 });
      const pDisc = beam([[-16.5, Y + 5, 3], [-5, Y + 13, 0], [7.5, Y + 7, -2.6]], { color: PAL.amber, r: 0.07, k: 1.8 });
      const pWs = beam([[-1.6, Y + 2.4, 12.4], [3, Y + 5, 6], [7.5, Y + 4, -2.4]], { color: PAL.cyan, r: 0.1, k: 2.2 });
      K.root.add(pLog.g, pDisc.g, pWs.g);
      const pk = [place(K.root, packet(PAL.cyan)), place(K.root, packet(PAL.amber))];
      const T = { L: K.say('On the left are the stateless'), log: K.say('login,'), reg: K.say('signup'), pro: K.say('profile changes'), disc: K.say('Service discovery lives'), rec: K.say('it recommends a chat server'), R: K.say('On the right, the chat servers'), hold: K.say('They hold the users'), pres: K.say('the presence service'), note: K.say('push notifications'), kv: K.say('the key-value store for') };
      return { api, apiL, disc, discL, hdrL, chat, chatL, hdrR, pres, presL, note, noteL, kv, kvL, ph, pLog, pDisc, pWs, pk, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = keys(lt, [[0, [-14, 15, 30, -14, 2.5, 0]], [T.disc + 0.5, [-12, 15, 30, -12, 2.5, 1]], [T.rec + 1.0, [-4, 20, 36, -4, 3, -1]], [T.hold + 0.3, [4, 16, 32, 5, 3, 0]], [T.note + 0.5, [10, 15, 30, 11, 2.5, 0]], [T.kv + 1.2, [-2, 29, 47, -2.5, 1.5, 0]]], eIO);
      K.cam.set(cam.slice(0, 3), cam.slice(3), 38);
      K.fx.dof(0.5, 0.26, 1.8);
      const lit = (t) => eOut(P(lt, t - 0.2, t + 0.4));
      s.hdrL.show(lit(T.L)); s.hdrR.show(lit(T.R));
      s.apiL.forEach((l, i) => l.show(lit([T.log, T.reg, T.pro][i])));
      s.api.forEach((tw, i) => { tw.blink(lt); tw.load(0.4 + 0.8 * lit([T.log, T.reg, T.pro][i])); });
      s.discL.show(lit(T.disc)); s.disc.spin(lt).color(PAL.amber, 1.2 + 1.6 * lit(T.disc) + 1.4 * pulse(lt, T.rec - 0.3, T.rec + 0.6, 0.2));
      s.chatL.show(lit(T.R)); s.chat.forEach((tw, i) => { tw.blink(lt); tw.load(0.4 + 0.8 * lit(T.R)); tw.hot(0); });
      s.presL.show(lit(T.pres)); s.pres.spin(lt).color(PAL.lime, 0.8 + 1.8 * lit(T.pres));
      s.noteL.show(lit(T.note)); s.note.spin(lt).color(PAL.amber, 0.8 + 1.8 * lit(T.note)).ring(P(lt, T.note, T.note + 1.4));
      s.kvL.show(lit(T.kv)); s.kv.forEach((k) => k.color(PAL.pink, 1.0 + 1.6 * lit(T.kv)).fill(0.3 + 0.4 * lit(T.kv)));
      // 登录请求 → 无状态岛；服务发现 → 指向一台聊天服务器；建立 WebSocket
      s.pLog.draw(eIO(P(lt, T.log - 0.6, T.log + 0.4))).flow(lt).alpha(1 - 0.6 * P(lt, T.R, T.R + 1));
      const u0 = P(lt, T.log - 0.4, T.log + 0.8); s.pk[0].g.position.copy(at(s.pLog, u0)); s.pk[0].show(u0 > 0 && u0 < 1 ? 1 : 0);
      s.pDisc.draw(eIO(P(lt, T.rec - 0.3, T.rec + 1.0))).flow(lt).alpha(1 - 0.6 * P(lt, T.hold + 1, T.hold + 2));
      const u1 = P(lt, T.rec, T.rec + 1.2); s.pk[1].g.position.copy(at(s.pDisc, u1)); s.pk[1].show(u1 > 0 && u1 < 1 ? 1.2 : 0);
      s.pWs.draw(eIO(P(lt, T.hold - 0.3, T.hold + 0.9))).flow(lt * 1.4);
      const hk = pulse(lt, T.rec + 1.1, T.hold + 1.5, 0.25);
      setGlow(s.chat[0].band.material, new THREE.Color(PAL.cyan).lerp(new THREE.Color(PAL.lime), hk), 2.2 + hk * 2);
      s.ph.bubbles(2, pulse(lt, T.hold + 0.8, T.hold + 1.8, 0.2));
    },
  },

  // ───────── 任务二：一对一投递 ─────────
  flow: {
    mood: 'action', stage: 'Mission 2 · One-on-One',
    build(K) {
      place(K.root, island({ r: 13, seed: 41, tiles: true }), 0, 0, -1);
      place(K.root, island({ r: 4, seed: 42, deco: false, top: 0x3b4f72 }), -20.5, -0.6, 3);
      place(K.root, island({ r: 4, seed: 43, deco: false, top: 0x3b4f72 }), 20.5, -0.6, 3);
      const pa = place(K.root, phone(), -20.8, Y - 0.6, 2.6); pa.g.rotation.y = 0.75;
      const pb = place(K.root, phone(), 20.8, Y - 0.6, 2.6); pb.g.rotation.y = -0.75;
      const la = place(K.root, label('A', { size: 0.9, color: '#ffffff', border: PAL.cyan }), -20.8, Y + 3.6, 2.6);
      const lb = place(K.root, label('B · online', ST.ok(0.7)), 20.8, Y + 3.6, 2.6);
      const s1 = place(K.root, tower({ w: 3.2, d: 3.2, h: 8, color: 0x3b3f82, seed: 151 }), -7, Y, -2.5);
      const s2 = place(K.root, tower({ w: 3.2, d: 3.2, h: 8, color: 0x33437e, seed: 152 }), 7, Y, -2.5);
      const l1 = place(K.root, label('Chat server 1', ST.plain(PAL.cyan, 0.6)), -7, Y - 0.3, 0.8), l2 = place(K.root, label('Chat server 2', ST.plain(PAL.cyan, 0.6)), 7, Y - 0.3, 0.8);
      const kv = place(K.root, silo({ r: 1.6, h: 3.6, color: PAL.pink }), 0, Y, -8);
      const lkv = place(K.root, label('KV store', ST.pink(0.6)), 0, Y + 5.0, -8);
      const nt = place(K.root, beacon(PAL.amber, { h: 2.6, bell: true }), -0.5, Y, 6.5);
      const lnt = place(K.root, label('Push notifications', ST.warm(0.6)), -0.5, Y - 0.3, 9);
      const pA = beam([[-20.4, Y + 2.2, 2.7], [-14, Y + 4.4, 1.6], [-8.8, Y + 3.2, -0.8]], { color: PAL.cyan, r: 0.08, k: 1.8 });
      const pKV = beam([[-6, Y + 4.4, -1.2], [-3, Y + 6.8, -5], [-0.4, Y + 4.4, -7.2]], { color: PAL.pink, r: 0.06, k: 1.6 });
      const pS = beam([[-5.4, Y + 6, -2.4], [0, Y + 9.4, -2.8], [5.4, Y + 6, -2.4]], { color: PAL.indigo, r: 0.07, k: 1.6 });
      const pB = beam([[8.8, Y + 3.2, -0.8], [14, Y + 4.4, 1.6], [20.4, Y + 2.2, 2.7]], { color: PAL.cyan, r: 0.08, k: 1.8 });
      const pN = beam([[-6, Y + 1.8, -0.6], [-4, Y + 2.6, 4.5], [-1.2, Y + 4.2, 6.5]], { color: PAL.amber, r: 0.06, k: 1.6 });
      const pN2 = beam([[0.2, Y + 4.4, 6.5], [11, Y + 7, 6], [20.2, Y + 3.0, 3.0]], { color: PAL.amber, r: 0.06, k: 1.6 });
      K.root.add(pA.g, pKV.g, pS.g, pB.g, pN.g, pN2.g);
      const m1 = place(K.root, bit({ color: C.msg, scale: 1.0 })), m2 = place(K.root, bit({ color: C.msg, scale: 1.0 }));
      const idl = place(K.root, label('ID 1001 (illustrative)', { size: 0.58, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber, font: MONO }));
      const stamp = place(K.root, burst({ color: PAL.amber, n: 22, spread: 1.6, up: 1.6 }), -8.6, Y + 2.6, -0.6);
      const cp = [place(K.root, packet(PAL.pink, 0.45)), place(K.root, packet(PAL.pink, 0.45))];
      const np = place(K.root, packet(PAL.amber, 0.5));
      const ban = place(K.root, label('Push: you have a new message', ST.warm(0.62)), 20.8, Y + 5.2, 2.6);
      const T = { t1: K.say('A sends it'), id: K.say('gives it a unique message ID'), kv: K.say('writes it to the key-value'), on: K.say('If B is online'), off: K.say('If B is offline'), push: K.say('a push notification goes out') };
      return { pa, pb, la, lb, s1, s2, l1, l2, kv, lkv, nt, lnt, pA, pKV, pS, pB, pN, pN2, m1, m2, idl, stamp, cp, np, ban, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = keys(lt, [[0, [-10, 13, 28, -10, 2.6, -0.5]], [T.id, [-7, 13, 28, -6, 2.8, -1]], [T.kv + 0.6, [-2, 14, 29, -2, 3, -2]], [T.on + 1.6, [7, 13, 28, 8, 2.8, -0.5]], [T.off - 0.6, [1.5, 22, 42, 1.5, 2, 0]]], eIO);
      K.cam.set(cam.slice(0, 3), cam.slice(3), 38);
      K.fx.dof(0.5, 0.26, 1.8);
      for (const c of [s.pA, s.pKV, s.pS, s.pN, s.pN2]) c.flow(lt * 0.9).draw(1);
      s.pKV.alpha(0.5); s.pS.alpha(0.5); s.pN.alpha(0.35 + 0.65 * P(lt, T.off, T.off + 0.5)); s.pN2.alpha(0.35 + 0.65 * P(lt, T.off, T.off + 0.5));
      const off = lt > T.off - 0.3;
      s.pB.flow(lt * 0.9).draw(1).color(off ? 0x6a6890 : PAL.cyan, off ? 0.8 : 1.8);
      s.lb.set(off ? 'B · offline' : 'B · online', off ? '#c9c8e8' : '#e6ffd6'); s.lb.L.bg = off ? 'rgba(40,40,70,0.88)' : 'rgba(20,60,20,0.88)'; s.lb.L.border = off ? '#8886b8' : '#9dff6a'; s.lb.show(1);
      s.pb.screen(off ? 0x14162e : 0x2a3a8a, off ? 0.6 : 1);
      // 消息 1：A → 服务器 1（盖 ID、写存储）→ 服务器 2 → B
      const m = s.m1; let mp = null;
      const u1 = P(lt, T.t1, T.t1 + 1.3);
      if (lt < T.t1) m.show(0);
      else if (u1 < 1) { ride(m, s.pA, eIO(u1), C.msg, eBack(P(u1, 0, 0.15))); mp = m.g.position; }
      else if (lt < T.on + 0.3) { const e = s.pA.at(1); m.at(e.x, e.y - 0.45 + Math.sin(lt * 3) * 0.1, e.z).face(Math.PI / 2).tint(lt > T.id ? C.ok : C.msg, 0.45).show(1); mp = m.g.position; }
      else { const u2 = P(lt, T.on + 0.3, T.on + 1.5), u3 = P(lt, T.on + 1.6, T.on + 2.7);
        if (u2 < 1) { ride(m, s.pS, eIO(u2), C.ok); mp = m.g.position; }
        else if (u3 < 1) { ride(m, s.pB, eIO(u3), C.ok, 1 - P(u3, 0.9, 1)); mp = m.g.position; }
        else m.show(0); }
      if (mp) { s.idl.g.position.set(mp.x, mp.y + 2.0, mp.z); s.idl.show(eBack(P(lt, T.id + 0.2, T.id + 0.6))); } else s.idl.show(0);
      s.stamp.play(P(lt, T.id + 0.2, T.id + 1.0));
      const uk = P(lt, T.kv - 0.2, T.kv + 0.8); s.cp[0].g.position.copy(at(s.pKV, eIO(uk))); s.cp[0].show(uk > 0 && uk < 1 ? 1 : 0);
      // 消息 2：B 离线 → 写存储 + 推送通知
      const t2 = T.off - 1.5, ua = P(lt, t2, t2 + 1.0), m2 = s.m2;
      if (lt < t2) m2.show(0); else if (ua < 1) ride(m2, s.pA, eIO(ua), C.msg, eBack(P(ua, 0, 0.15)));
      else { const e = s.pA.at(1); m2.at(e.x, e.y - 0.45, e.z).face(Math.PI / 2).tint(C.msg).show(1 - P(lt, T.off + 1.4, T.off + 1.8)); }
      const uk2 = P(lt, t2 + 1.1, t2 + 1.9); s.cp[1].g.position.copy(at(s.pKV, eIO(uk2))); s.cp[1].show(uk2 > 0 && uk2 < 1 ? 1 : 0);
      const un = P(lt, T.off + 0.2, T.off + 1.1), un2 = P(lt, T.off + 1.4, T.off + 2.3);
      if (un > 0 && un < 1) { s.np.g.position.copy(at(s.pN, eIO(un))); s.np.show(1); } else if (un2 > 0 && un2 < 1) { s.np.g.position.copy(at(s.pN2, eIO(un2))); s.np.show(1); } else s.np.show(0);
      s.nt.spin(lt).color(PAL.amber, 1.0 + 2.0 * pulse(lt, T.off + 1.0, T.off + 2.2, 0.15)).ring(P(lt, T.off + 1.0, T.off + 2.4));
      s.ban.show(eBack(P(lt, T.off + 2.2, T.off + 2.6)));
      const recv = lt > T.on + 2.7; const fl = pulse(lt, T.on + 2.6, T.on + 3.6, 0.15);
      s.pb.bubbles(recv ? 3 : 2, fl);
      s.pa.bubbles(lt > T.t1 ? 3 : 2, pulse(lt, T.t1 - 0.3, T.t1 + 0.4, 0.1));
      s.kv.fill(0.35 + 0.12 * P(lt, T.kv + 0.6, T.kv + 1) + 0.12 * P(lt, t2 + 1.8, t2 + 2.1)).color(PAL.pink, 2.4 + 1.6 * (pulse(lt, T.kv + 0.6, T.kv + 1.4, 0.1) + pulse(lt, t2 + 1.8, t2 + 2.5, 0.1)));
      s.s1.blink(lt); s.s2.blink(lt); s.s1.load(0.8); s.s2.load(0.8);
    },
  },

  // ───────── 首领：时钟漂移 ─────────
  order: {
    mood: 'boss', stage: 'Boss · Clock Drift',
    build(K) {
      place(K.root, island({ r: 14, seed: 51, top: 0x4a2f4e }), 0, 0, 0);
      const s1 = place(K.root, tower({ w: 3.4, d: 3.4, h: 8, color: 0x3b3f82, seed: 161 }), -8.5, Y, -4.5);
      const s2 = place(K.root, tower({ w: 3.4, d: 3.4, h: 8, color: 0x33437e, seed: 162 }), 8.5, Y, -4.5);
      const ck = [place(K.root, label('12:00:05.000', { size: 0.85, color: '#ffe7b0', border: PAL.amber, font: MONO }), -8.5, Y + 9.6, -4.5), place(K.root, label('12:00:04.200', { size: 0.85, color: '#ffe7b0', border: PAL.amber, font: MONO }), 8.5, Y + 9.6, -4.5)];
      const sl = [place(K.root, label('Server 1', ST.plain(PAL.indigo, 0.58)), -8.5, Y - 0.3, -1.6), place(K.root, label('Server 2 · clock 0.8 s slow (illustrative)', ST.bad(0.58)), 8.5, Y - 0.3, -1.6)];
      // 按 ID 排序的货架（两格）
      const shelf = new THREE.Group(); place(K.root, shelf, 0, Y, 5);
      shelf.add(mesh(new RoundedBoxGeometry(9, 0.5, 2.6, 3, 0.15), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 }))).position.y = 0.25;
      const sm = glowMat(PAL.indigo, 1.6);
      for (const sx of [-2.2, 2.2]) { const r = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.1, 48), sm); r.rotation.x = -Math.PI / 2; r.position.set(sx, 0.52, 0); shelf.add(r); }
      const arr = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 4), glowMat(PAL.indigo, 2)); arr.rotation.z = -Math.PI / 2; arr.position.set(4.0, 0.7, 0); shelf.add(arr);
      const shL = place(K.root, label('Sorted by ID, low to high', { size: 0.6, color: '#dcdaff', bg: null }), 0, Y + 0.6, 7.6);
      const A = place(K.root, bit({ color: C.msg, scale: 1.2 })), B = place(K.root, bit({ color: PAL.indigo, scale: 1.2 }));
      const lA = place(K.root, label('A', { size: 0.75, color: '#fff', border: PAL.cyan }), -14, Y + 2.2, 5), lB = place(K.root, label('B', { size: 0.75, color: '#fff', border: PAL.indigo }), 14, Y + 2.2, 5);
      const q = place(K.root, bit({ color: C.msg, scale: 1.0 })), r = place(K.root, bit({ color: C.msg, scale: 1.0 }));
      const ql = place(K.root, label('Lunch?', ST.cyan(0.62))), rl = place(K.root, label('Sure!', ST.cyan(0.62)));
      const big = place(K.root, label('Unique ≠ ordered', { size: 1.2, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 0, Y + 5.8, 5);
      const zap = place(K.root, burst({ color: PAL.red, n: 26, spread: 2.4, up: 2.4 }), -2.2, Y + 1.2, 5);
      const T = { sn: K.say('A global sixty-four-bit ID'), sort: K.say('sorts by time'), clk: K.say('clocks never match'), r: K.say('The later reply'), cut: K.say('jumps ahead of the question'), u: K.say('Unique is not the same') };
      return { s1, s2, ck, sl, shelf, shL, A, B, lA, lB, q, r, ql, rl, big, zap, sm, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      K.fx.mood(0xff2244, 0.5 + 0.12 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-4, 3, p), lerp(14, 12.5, p), lerp(29, 26, p)], [0, 3.4, 0.5], 40);
      K.fx.dof(0.5, 0.26, 1.8);
      // 时钟：真实时间从 12:00:04.6 起走；服务器 2 慢 0.8 秒
      const sQ = T.sort + 0.6, sR = T.r + 0.4, real = keys(lt, [[sQ - 3, 4.4], [sQ, 5.0], [sR, 5.5], [sR + 5, 6.0]], (u) => u);
      const fmt = (v) => `12:00:${v.toFixed(3).padStart(6, '0')}`;
      s.ck[0].set(fmt(real)).show(eOut(P(lt, T.sn - 0.2, T.sn + 0.3)));
      const bad = eOut(P(lt, T.clk, T.clk + 0.4));
      s.ck[1].set(fmt(real - 0.8), bad > 0.5 ? '#ffb3bd' : '#ffe7b0').show(eOut(P(lt, T.sn - 0.2, T.sn + 0.3)));
      s.ck[1].L.border = bad > 0.5 ? '#ff4d5e' : '#ffc04d';
      s.sl[0].show(1); s.sl[1].show(bad);
      s.s2.hot(bad * 0.6); s.s1.blink(lt); s.s2.blink(lt * (1 + bad));
      s.A.at(-14, Y, 5).face(0.6).tint(C.msg).show(1); s.B.at(14, Y, 5).face(-0.6).tint(PAL.indigo).show(1);
      s.lA.show(1); s.lB.show(1);
      // 路线：发送者 → 服务器门口（盖时间戳 ID）→ 货架
      const SX = 2.2;
      const go = (b, l, t0, x0, sx, slotX, txt, idTxt, col) => {
        const k = lt - t0; if (k < 0) { b.show(0); l.show(0); return; }
        const doorX = sx * 0.88, doorZ = -1.6;
        let x, z, y = Y;
        if (k < 1.0) { const e = eIO(k); x = lerp(x0, doorX, e); z = lerp(5, doorZ, e); y += hop((k * 2.6) % 1) * 0.3; }
        else if (k < 1.5) { x = doorX; z = doorZ; }
        else { const e = eIO(P(k, 1.5, 2.5)); x = lerp(doorX, slotX(), e); z = lerp(doorZ, 5, e); y += hop(P(k, 1.5, 2.5)) * 1.6 + 0.5 * e; }
        if (k > 2.5) { x = slotX(); z = 5; y = Y + 0.5; }
        b.at(x, y, z).face(0).tint(col, 0.45).show(eBack(P(k, 0, 0.3)));
        l.g.position.set(x, y + 1.9, z); l.set(k > 1.2 ? `${txt} · ID ${idTxt}` : txt).show(1);
      };
      const tQ = T.sort - 0.6, tR = T.r - 0.8;
      const cut = P(lt, tR + 2.2, tR + 2.8);
      go(s.q, s.ql, tQ, -14, -8.5, () => lerp(-SX, SX, eIO(cut)), 'Lunch?', '05.000', C.msg);
      const wrong = eOut(P(lt, T.cut - 0.2, T.cut + 0.3));
      go(s.r, s.rl, tR, 14, 8.5, () => -SX, 'Sure!', '04.700', wrong > 0.5 ? C.bad : C.msg);
      s.ql.L.border = '#3ee8ff'; s.rl.L.border = wrong > 0.5 ? '#ff4d5e' : '#3ee8ff'; s.rl.L.bg = wrong > 0.5 ? 'rgba(80,10,24,0.88)' : 'rgba(8,36,52,0.86)';
      if (cut > 0 && cut < 1) s.q.g.position.y += hop(cut) * 1.2;
      s.zap.play(P(lt, tR + 2.3, tR + 3.1));
      K.cam.shake(0.25 * pulse(lt, tR + 2.3, tR + 3.2, 0.15));
      setGlow(s.sm, wrong > 0.5 ? PAL.red : PAL.indigo, 1.6 + wrong);
      s.shL.show(eOut(P(lt, T.sort, T.sort + 0.5)));
      s.big.show(eBack(P(lt, T.u - 0.2, T.u + 0.3)));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.T.cut + 0.2, s.T.cut + 0.7)) * fadeOut(lt, d);
      H.card(1330, 690, 470, { tag: 'SNOWFLAKE ID', title: 'Timestamp in the high bits', lines: [['Real order: ask, then reply', H.COL.ink], ['By ID: reply 04.700 < ask 05.000', H.COL.red]], color: H.COL.red, a, size: 23 });
    },
  },

  // ───────── 反击：会话内序号 ─────────
  seq: {
    mood: 'action', stage: 'Item 2 · Sequence Numbers',
    build(K) {
      place(K.root, island({ r: 14, seed: 52, tiles: true }), 0, 0, 0);
      const disp = (x, z, sc, col) => {
        const g = new THREE.Group(); place(K.root, g, x, Y, z); g.scale.setScalar(sc);
        g.add(mesh(new RoundedBoxGeometry(2.6, 3.2, 2.0, 3, 0.3), mat(0x2e2b5e, { rough: 0.4, clearcoat: 0.8 }))).position.y = 1.6;
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), glowMat(col, 1.6)); scr.position.set(0, 2.4, 1.01); g.add(scr);
        const sl = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.05), glowMat(col, 2.2)); sl.position.set(0, 1.2, 1.02); g.add(sl);
        const rg = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.06, 8, 48), glowMat(col, 2)); rg.rotation.x = Math.PI / 2; rg.position.y = 0.06; g.add(rg);
        return { g, scr, col };
      };
      const dAB = disp(-1.5, -3.5, 1, PAL.lime), dAC = disp(10, -5, 0.75, PAL.amber);
      const nAB = place(K.root, label('Chat A·B · next #1', ST.ok(0.62)), -1.5, Y + 4.6, -3.5);
      const nAC = place(K.root, label('Chat A·C · next #1', ST.warm(0.58)), 10, Y + 3.8, -5);
      // 货架：A·B 三格，A·C 两格
      const shelf = (x, z, n, w) => { const g = new THREE.Group(); place(K.root, g, x, Y, z); g.add(mesh(new RoundedBoxGeometry(n * w, 0.45, 2.4, 3, 0.15), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 }))).position.y = 0.22; const m = glowMat(PAL.indigo, 1.4); for (let i = 0; i < n; i++) { const r = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.0, 40), m); r.rotation.x = -Math.PI / 2; r.position.set((i - (n - 1) / 2) * w, 0.47, 0); g.add(r); } return { g, m }; };
      const shAB = shelf(-1.5, 5, 3, 3.6), shAC = shelf(10, 3, 2, 2.8);
      const M = [ // [会话, 来源 x, 文本, 序号, 颜色]
        ['AB', -14, 'Lunch?', 1, C.msg], ['AB', 14, 'Sure!', 2, PAL.indigo], ['AB', -14, 'What time?', 3, C.msg],
        ['AC', 15, 'You there?', 1, C.msg], ['AC', 15, 'Yes', 2, PAL.pink],
      ];
      const tN = K.say('one, two, three', -0.2), tInc = K.say('They only need to increase');
      const tm = [tN, tN + 0.75, tN + 1.5, tInc + 0.8, tInc + 1.6]; // 取号时刻
      const items = M.map(([cv, x0, txt, n, col], i) => ({ cv, x0, txt, n, col, t: tm[i], b: place(K.root, bit({ color: col, scale: 0.95 })), l: place(K.root, label(txt, ST.cyan(0.58))) }));
      const no = place(K.root, label('No global order needed', { size: 0.62, color: '#dcdaff', bg: 'rgba(30,30,60,0.85)', border: 0x8886b8 }), 5, Y + 7.6, -4);
      const win = place(K.root, burst({ color: PAL.lime, n: 34, spread: 4, up: 3 }), -1.5, Y + 1, 5);
      const T = { t0: K.say('Each conversation hands out'), tN, tInc, no: K.say('with no global order'), clr: K.say('who came first is crystal clear'), gid: K.say('You can still keep the global ID') };
      return { dAB, dAC, nAB, nAC, shAB, shAC, items, no, win, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      K.fx.mood(0xff2244, 0.4 * (1 - P(lt, T.clr - 0.5, T.clr + 1.2)));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-5, 4, p), lerp(15, 14, p), lerp(29, 27, p)], [lerp(0, 4, p), 2.6, 0], 40);
      K.fx.dof(0.5, 0.26, 1.8);
      const rise = (t) => eBack(P(lt, t - 0.2, t + 0.5));
      const rAB = rise(T.t0), rAC = rise(T.tInc);
      s.dAB.g.scale.set(1, Math.max(0.01, rAB), 1); s.dAB.g.visible = rAB > 0.02; s.dAC.g.scale.set(0.75, 0.75 * Math.max(0.01, rAC), 0.75); s.dAC.g.visible = rAC > 0.02;
      let nAB = 1, nAC = 1;
      for (const it of s.items) {
        const k = lt - it.t, AB = it.cv === 'AB';
        const dx = AB ? -1.5 : 10, dz = AB ? -1.2 : -3.3, slotX = AB ? -1.5 + (it.n - 2) * 3.6 : 10 + (it.n - 1.5) * 2.8, slotZ = AB ? 5 : 3;
        if (k >= 0) { if (AB) nAB = Math.max(nAB, it.n + 1); else nAC = Math.max(nAC, it.n + 1); }
        let x, z, y = Y;
        if (k < -1.2) { it.b.show(0); it.l.show(0); continue; }
        if (k < 0) { const e = eIO(P(k, -1.2, 0)); x = lerp(it.x0, dx, e); z = lerp(it.x0 < 0 ? 3 : 1, dz, e); y += hop(((k + 1.2) * 2.6) % 1) * 0.3; }
        else if (k < 0.35) { x = dx; z = dz; }
        else { const e = eIO(P(k, 0.35, 1.25)); x = lerp(dx, slotX, e); z = lerp(dz, slotZ, e); y += hop(P(k, 0.35, 1.25)) * 1.4 + 0.45 * e; }
        const won = lt > T.clr && AB;
        it.b.at(x, y, z).face(0).tint(k > 0 ? (AB ? C.ok : PAL.amber) : it.col, 0.45).squash(k > 0 && k < 0.12 ? 0.7 : 1).show(eBack(P(k, -1.2, -0.9)));
        it.l.g.position.set(x, y + 1.8, z); it.l.set(k > 0 ? `#${it.n} ${it.txt}` : it.txt, k > 0 ? (AB ? '#e6ffd6' : '#ffe7b0') : '#cff6ff');
        it.l.L.border = k > 0 ? (AB ? '#9dff6a' : '#ffc04d') : '#3ee8ff'; it.l.show(1);
        if (won) it.b.g.position.y += hop(((lt - T.clr) * 1.6 + it.n * 0.2) % 1) * 0.25;
      }
      s.nAB.set(`Chat A·B · next #${nAB}`).show(eOut(P(lt, T.t0 + 0.2, T.t0 + 0.6)));
      s.nAC.set(`Chat A·C · next #${nAC}`).show(eOut(P(lt, T.tInc + 0.2, T.tInc + 0.6)));
      setGlow(s.dAB.scr.material, PAL.lime, 1.4 + 2 * Math.max(...s.items.filter((i) => i.cv === 'AB').map((i) => pulse(lt, i.t - 0.05, i.t + 0.35, 0.08))));
      setGlow(s.dAC.scr.material, PAL.amber, 1.4 + 2 * Math.max(...s.items.filter((i) => i.cv === 'AC').map((i) => pulse(lt, i.t - 0.05, i.t + 0.35, 0.08))));
      s.no.show(eOut(P(lt, T.no, T.no + 0.5)) * (1 - P(lt, T.gid, T.gid + 0.5)));
      setGlow(s.shAB.m, lt > T.clr ? PAL.lime : PAL.indigo, 1.4 + (lt > T.clr ? 1.2 : 0));
      s.win.play(P(lt, T.clr, T.clr + 1.4));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.T.gid - 0.1, s.T.gid + 0.4)) * fadeOut(lt, d);
      H.card(1400, 320, 470, { tag: 'TWO NUMBERS', title: 'Each has one job', lines: [['Sequence #: sets the order', H.COL.lime], ['Global ID: identity, dedup', H.COL.ink]], color: H.COL.lime, a, size: 24 });
    },
  },

  // ───────── 首领：断线 ─────────
  sync: {
    mood: 'boss', stage: 'Boss · Disconnect',
    build(K) {
      place(K.root, island({ r: 9, seed: 61, top: 0x3b4f72 }), 0, 0, 8);
      place(K.root, island({ r: 13, seed: 62, tiles: true, top: 0x4a2f4e }), 0, -0.6, -9);
      const ph = place(K.root, phone({ s: 1.1 }), -4.2, Y, 8.6); ph.g.rotation.y = 0.2;
      const lp = place(K.root, laptop({ s: 1.15 }), 4.2, Y, 9.0); lp.g.rotation.y = -0.2;
      const tw = place(K.root, tower({ w: 3.2, d: 3.2, h: 8, color: 0x3b3f82, seed: 171 }), -11, Y - 0.6, -9);
      const twl = null;
      // 存储：一排消息块（ID 4–9）
      const XS = (i) => -6.2 + i * 2.9;
      const plat = mesh(new RoundedBoxGeometry(18.6, 0.5, 3, 3, 0.15), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); plat.position.set(1.05, Y - 0.35, -9); K.root.add(plat);
      const blocks = [4, 5, 6, 7, 8, 9].map((id, i) => ({ id, x: XS(i), b: place(K.root, block(PAL.cyan)), l: place(K.root, label(String(id), { size: 0.62, color: '#fff', bg: null, font: MONO })) }));
      const stL = place(K.root, label('KV store · every message is here', ST.pink(0.6)), 1, Y + 0.1, -5.8);
      // 游标箭头（手机青、电脑靛）
      const arrow = (col) => { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 4), glowMat(col, 2.4)); c.rotation.x = Math.PI; g.add(c); g.add(halo(col, 2.4, 0.8)); K.root.add(g); return g; };
      const cur = [arrow(PAL.cyan), arrow(PAL.indigo)];
      const cl = [place(K.root, label('cur_max = 6', { size: 0.62, color: '#cff6ff', border: PAL.cyan, font: MONO }), -4.2, Y + 5.0, 8.6), place(K.root, label('cur_max = 6', { size: 0.62, color: '#e0e1ff', border: PAL.indigo, font: MONO }), 4.2, Y + 4.4, 9.0)];
      const wsP = beam([[-10, Y + 5, -7.6], [-8, Y + 6.5, 1], [-4.2, Y + 3.6, 8.4]], { color: PAL.cyan, r: 0.08, k: 1.8 });
      const wsL = beam([[-9.6, Y + 4, -7.6], [-1, Y + 5.6, 2], [4.0, Y + 2.6, 8.4]], { color: PAL.cyan, r: 0.08, k: 1.8 });
      const pull = beam([[4.2, Y + 2.8, 8.4], [6.5, Y + 6.5, 0], [12, Y + 2.4, -8.6]], { color: PAL.indigo, r: 0.06, k: 1.6 });
      K.root.add(wsP.g, wsL.g, pull.g);
      const brk = place(K.root, burst({ color: PAL.red, n: 30, spread: 2.4, up: 2 }), 1.4, Y + 4.2, 3.6);
      const off = place(K.root, label('Offline', ST.bad(0.66)), 4.2, Y - 0.2, 11.4);
      const q = place(K.root, packet(PAL.indigo, 0.5)), ql = place(K.root, label('pull ID > 6', { size: 0.58, color: '#e0e1ff', border: PAL.indigo, font: MONO }));
      const fall = [7, 8, 9].map(() => place(K.root, bit({ color: C.msg, scale: 0.8 })));
      const toPh = [7, 8, 9].map(() => place(K.root, packet(PAL.cyan, 0.45)));
      const toLp = [7, 8, 9].map(() => place(K.root, packet(PAL.lime, 0.45)));
      const T = { dev: K.say('B has a phone'), drop: K.say('the laptop drops offline'), nw: K.say('three new messages arrive'), st: K.say('already safe in the store'), cur: K.say('Each device keeps'), back: K.say('When the laptop comes back'), pull: K.say('it pulls every message'), fill: K.say('everything it missed is filled in'), end: K.say('A disconnect doesn') };
      const tArr = [0, 1, 2].map((i) => T.nw + 0.5 + i * 0.75); // 新消息落到服务器的时刻
      const tGot = [0, 1, 2].map((i) => T.pull + 1.3 + i * 0.45); // 电脑补拉到的时刻
      return { ph, lp, tw, twl, blocks, stL, cur, cl, wsP, wsL, pull, brk, off, q, ql, fall, toPh, toLp, T, tArr, tGot, XS };
    },
    update(s, lt, d, K) {
      const T = s.T;
      K.fx.mood(0xff2244, 0.5 * (1 - P(lt, T.fill, T.fill + 1.5)));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 3, p), lerp(17, 16, p), lerp(36, 34, p)], [lerp(0, 1, p), 3.4, -1.5], 42);
      K.fx.dof(0.5, 0.28, 1.6);
      s.tw.blink(lt); s.tw.load(0.8);
      const down = lt > T.drop && lt < T.back + 0.6, redraw = eIO(P(lt, T.back, T.back + 0.8));
      s.wsP.flow(lt).draw(1);
      s.wsL.flow(lt).draw(lt < T.drop ? 1 : lt < T.back ? 0 : redraw).color(lt > T.back ? PAL.lime : PAL.cyan);
      s.brk.play(P(lt, T.drop, T.drop + 1.0));
      K.cam.shake(0.3 * pulse(lt, T.drop, T.drop + 0.8, 0.12)); K.fx.flash(1, 0.2, 0.3, 0.2 * pulse(lt, T.drop, T.drop + 0.4, 0.1));
      s.off.show(down ? eBack(P(lt, T.drop + 0.2, T.drop + 0.6)) : 0);
      s.lp.screen(down ? 0x14162e : lt > T.back ? 0x2a4a5a : 0x2a3a8a, down ? 0.5 : 1);
      // 新消息：天上落到服务器，同时写进存储、推给手机
      let phN = 6;
      s.fall.forEach((b, i) => { const k = lt - s.tArr[i] + 0.7; if (k < 0 || k > 0.8) { b.show(0); return; } b.at(-11 + 1.2, Y - 0.6 + 8.6 + lerp(8, 0, eIn(k / 0.7)), -7.0).face(0).tint(C.msg, 0.5).show(1 - P(k, 0.7, 0.8)); });
      s.toPh.forEach((pk, i) => { const u = P(lt, s.tArr[i], s.tArr[i] + 0.9); pk.g.position.copy(at(s.wsP, eIO(u))); pk.show(u > 0 && u < 1 ? 1 : 0); if (u >= 1) phN = 7 + i; });
      s.blocks.forEach((o, i) => {
        const isNew = o.id > 6, t = isNew ? s.tArr[o.id - 7] : -9, a = isNew ? eBack(P(lt, t + 0.1, t + 0.5)) : 1;
        const glowSt = pulse(lt, T.st - 0.1, T.st + 1.4, 0.2);
        o.b.at(o.x, Y - 0.1, -9).tint(isNew ? PAL.lime : PAL.cyan, 0.25 + 0.5 * glowSt + (isNew ? 0.3 * pulse(lt, t + 0.1, t + 0.9, 0.1) : 0)).show(a);
        o.l.g.position.set(o.x, Y + 1.6, -9); o.l.show(a);
      });
      s.stL.show(eOut(P(lt, T.st - 0.2, T.st + 0.3)));
      // 电脑补拉：查询包 → 存储；7、8、9 飞回电脑
      const uq = P(lt, T.pull - 0.3, T.pull + 0.8);
      s.q.g.position.copy(at(s.pull, eIO(uq))); s.q.show(uq > 0 && uq < 1 ? 1.1 : 0);
      s.ql.g.position.copy(at(s.pull, eIO(uq))); s.ql.g.position.y += 1.2; s.ql.show(uq > 0 && uq < 1 ? 1 : 0);
      s.pull.draw(eIO(P(lt, T.pull - 0.6, T.pull - 0.1))).flow(lt).alpha(lt > T.pull - 0.6 ? 0.9 * (1 - P(lt, s.tGot[2] + 0.3, s.tGot[2] + 1)) : 0);
      let lpN = 6;
      s.toLp.forEach((pk, i) => {
        const t1 = s.tGot[i], u = P(lt, t1 - 0.9, t1), x0 = s.XS(3 + i);
        const pos = V(lerp(x0, 4.2, eIO(u)), lerp(Y + 1.2, Y + 1.6, u) + hop(u) * 5, lerp(-9, 8.6, eIO(u)));
        pk.g.position.copy(pos); pk.show(u > 0 && u < 1 ? 1 : 0); if (u >= 1) lpN = 7 + i;
      });
      const curX = (n) => s.XS(n - 4);
      s.cur[0].position.set(curX(phN), Y + 3.0 + Math.sin(lt * 3) * 0.12, -9); s.cur[1].position.set(curX(lpN), Y + 4.2 + Math.sin(lt * 3 + 1) * 0.12, -9);
      const cA = eOut(P(lt, T.dev, T.dev + 0.5)); s.cur.forEach((c) => { c.visible = cA > 0.02; c.scale.setScalar(Math.max(0.01, cA)); });
      const em = pulse(lt, T.cur - 0.1, T.back, 0.3);
      s.cl[0].set(`cur_max = ${phN}`).show(cA); s.cl[1].set(`cur_max = ${lpN}`, lpN === 9 ? '#e6ffd6' : '#e0e1ff').show(cA);
      s.cl[0].L.px = Math.round((0.62 + 0.12 * em) * 40); s.cl[1].L.px = Math.round((0.62 + 0.12 * em) * 40);
      const fP = Math.max(0, ...s.tArr.map((t) => pulse(lt, t + 0.85, t + 1.6, 0.1))), fL = Math.max(0, ...s.tGot.map((t) => pulse(lt, t - 0.05, t + 0.6, 0.1)));
      s.ph.bubbles(phN > 6 ? 3 : 2, fP);
      s.lp.bubbles(down ? 0 : lpN > 6 ? 3 : 2, fL);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.T.pull + 0.4, s.T.pull + 0.9)) * fadeOut(lt, d);
      H.card(1330, 330, 530, { tag: 'SYNC RULE', title: 'What counts as new', lines: [['recipient_id = current user', H.COL.ink], ['message_id > cur_max_message_id', H.COL.lime], ['Keep one cursor per chat (note)', H.COL.mute]], color: H.COL.indigo, a, size: 22 });
    },
  },

  // ───────── 任务三：群聊写扩散 ─────────
  group: {
    mood: 'calm', stage: 'Mission 3 · Group Chat',
    build(K) {
      place(K.root, island({ r: 13, seed: 71, tiles: true }), 0, 0, 0);
      const hub = new THREE.Group(); place(K.root, hub, 0, Y, -0.5);
      hub.add(mesh(new THREE.CylinderGeometry(1.4, 1.7, 1.2, 8), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 }))).position.y = 0.6;
      const hr = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.07, 8, 8), glowMat(PAL.cyan, 2.2)); hr.rotation.x = Math.PI / 2; hr.position.y = 1.22; hub.add(hr);
      const sender = place(K.root, bit({ color: PAL.amber, scale: 1.2 }));
      const msg = place(K.root, packet(PAL.cyan, 0.6));
      const mk = (n, r, a0, sc) => Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r - 0.5; const ib = place(K.root, inbox(PAL.cyan), x, Y, z); ib.g.rotation.y = faceTo(x, z, 0, -0.5); ib.g.scale.setScalar(sc); const mb = place(K.root, bit({ color: PAL.indigo, scale: 0.65 * sc })); return { ib, mb, x, z, a, r, sc }; });
      const inner = mk(10, 6.2, Math.PI / 10, 1.3), outer = mk(18, 10, Math.PI / 18, 1.0);
      const cnt = place(K.root, label('0 copies written', { size: 0.8, color: '#ffffff', border: PAL.cyan, font: SANS }), 0, Y + 4.4, -0.5);
      const cap = place(K.root, label('Members: 10 shown (max 100)', { size: 0.58, color: '#dcdaff', bg: null }), 0, Y + 0.2, 8.6);
      const T = { send: K.say('When a message goes out'), copy: K.say('the system copies the message'), idx: K.say('or an index entry'), simple: K.say('That keeps syncing simple'), amp: K.say('The cost is write amplification'), big: K.say('the bigger the group') };
      const cps = [...inner.map((o, i) => ({ o, t: T.copy - 0.1 + i * 0.14 })), ...outer.map((o, i) => ({ o, t: T.big + 0.6 + i * 0.09 }))];
      cps.forEach((c) => (c.p = place(K.root, packet(PAL.cyan, 0.38))));
      return { hub, hr, sender, msg, inner, outer, cnt, cap, cps, T };
    },
    update(s, lt, d, K) {
      const T = s.T, grow = eIO(P(lt, T.big - 0.2, T.big + 1.2));
      const az = lerp(18, -14, eIO(P(lt, 0, d)));
      const a = az * Math.PI / 180, el = lerp(36, 46, grow) * Math.PI / 180, dist = lerp(27, 46, grow);
      K.cam.set([Math.sin(a) * Math.cos(el) * dist, Math.sin(el) * dist + 1, Math.cos(a) * Math.cos(el) * dist + 2], [0, lerp(1.4, 0.4, grow), lerp(-2, -1.5, grow)], 38);
      K.fx.dof(0.5, 0.3, 1.5);
      // 发送者把消息投进群
      const ks = P(lt, T.send - 0.3, T.send + 0.7);
      s.sender.at(0, Y + hop(P(lt, T.send - 0.5, T.send)) * 0.8, 3.2).face(Math.PI).tint(PAL.amber, 0.45).show(1);
      s.msg.g.position.set(0, lerp(Y + 1.6, Y + 2.4, eIO(ks)) + hop(ks) * 1.5, lerp(3.2, -0.5, eIO(ks)));
      s.msg.show(lt < T.send - 0.3 ? 0 : 1 + 0.15 * Math.sin(lt * 5)); s.msg.g.rotation.y = lt;
      setGlow(s.hr.material, PAL.cyan, 2.0 + 1.5 * pulse(lt, T.copy - 0.3, T.copy + 1.6, 0.2) + 1.5 * pulse(lt, T.big + 0.4, T.big + 2.4, 0.2));
      let n = 0;
      for (const c of s.cps) {
        const u = P(lt, c.t, c.t + 0.75), x1 = c.o.x * 0.9, z1 = c.o.z * 0.9 - 0.05;
        c.p.g.position.set(lerp(0, x1, eIO(u)), lerp(Y + 2.4, Y + 1.6, u) + hop(u) * 2.2, lerp(-0.5, z1, eIO(u))); c.p.show(u > 0 && u < 1 ? 1 : 0);
        if (u >= 1) n++;
        const got = P(lt, c.t + 0.75, c.t + 1.0), fl = pulse(lt, c.t + 0.7, c.t + 1.5, 0.1);
        c.o.ib.glow(got * 0.5 + fl * 0.6, lt > T.amp && got > 0 ? PAL.amber : PAL.cyan).flag(eBack(got));
        const isOuter = s.outer.includes(c.o), app = isOuter ? eBack(P(lt, T.big - 0.2 + c.o.a * 0.08, T.big + 0.3 + c.o.a * 0.08)) : 1;
        c.o.ib.show(app * c.o.sc);
        const mx = Math.sin(c.o.a) * (c.o.r + 1.3), mz = Math.cos(c.o.a) * (c.o.r + 1.3) - 0.5;
        c.o.mb.at(mx, Y + hop(P(lt, c.t + 1.0, c.t + 1.5)) * 0.7 + (lt > T.simple && !isOuter ? hop(((lt - T.simple) * 1.3 + c.o.a) % 1) * 0.2 : 0), mz).look(0, -0.5).tint(got > 0 ? C.ok : PAL.indigo, 0.4).show(app);
      }
      const amp = lt > T.amp;
      s.cnt.set(`${n} copies written`, amp ? '#ffe7b0' : '#ffffff'); s.cnt.L.border = amp ? '#ffc04d' : '#3ee8ff'; s.cnt.show(eOut(P(lt, T.copy - 0.4, T.copy)));
      s.cap.set(lt > T.big ? `Members: ${10 + Math.round(18 * P(lt, T.big - 0.2, T.big + 1.0))} shown (max 100)` : 'Members: 10 shown (max 100)').show(eOut(P(lt, T.send - 0.5, T.send)));
    },
    hud(s, lt, d, H, K) {
      const out = fadeOut(lt, d);
      const a0 = pulse(lt, s.T.idx - 0.2, s.T.simple - 0.2, 0.3);
      H.card(1330, 330, 530, { tag: 'INBOX', title: 'One sync queue each', lines: [['Holds a copy, or just an index', H.COL.mute]], color: H.COL.cyan, a: a0, size: 24 });
      const a = eOut(P(lt, s.T.amp, s.T.amp + 0.5)) * out;
      H.card(1330, 330, 530, { tag: 'WRITE AMPLIFICATION', title: 'Copies grow with group size', lines: [['100 members ≈ 100 index entries', H.COL.amber], ['Not for 10,000-member groups (note)', H.COL.mute]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 在线状态：心跳 ─────────
  beat: {
    mood: 'calm', stage: 'Presence · Heartbeat',
    build(K) {
      place(K.root, island({ r: 5.5, seed: 81, top: 0x3b4f72 }), -11, 0, 1);
      place(K.root, island({ r: 7.5, seed: 82, tiles: true }), 10, 0, -1);
      const ph = place(K.root, phone({ s: 1.15 }), -11.5, Y, 0.6); ph.g.rotation.y = 0.55;
      const st = place(K.root, label('Online', ST.ok(0.75)), -11.5, Y + 5.4, 0.6);
      const bc = place(K.root, beacon(PAL.lime, { h: 4.4 }), 10, Y, -1.5);
      const bl = place(K.root, label('Presence service', ST.ok(0.6)), 10, Y - 0.2, 5.8);
      // 30 格计时环：每格 1 秒，攒满 30 秒判离线
      const ticks = Array.from({ length: 30 }, (_, i) => { const a = (i / 30) * Math.PI * 2, m = glowMat(PAL.amber, 0.3); const t = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.75), m); t.position.set(10 + Math.sin(a) * 3.6, Y + 0.12, -1.5 + Math.cos(a) * 3.6); t.rotation.y = a; K.root.add(t); return m; });
      const el = place(K.root, label('Last heartbeat: 0 s ago', { size: 0.62, color: '#ffe7b0', border: PAL.amber }), 10, Y + 8.2, -1.5);
      const thr = place(K.root, label('Threshold 30 s', ST.warm(0.56)), 14.6, Y + 0.6, 1.8);
      const path = beam([[-10.6, Y + 3.2, 0.6], [-1, Y + 6.5, 0.5], [9.2, Y + 5.2, -1.2]], { color: PAL.pink, r: 0.05, k: 1.2 }); K.root.add(path.g);
      const tS = K.say('The client sends one', -0.3), tJ = K.say('a brief network hiccup', -0.6), tSl = K.say('this is only approximate', -0.2), tTO = K.say('can trigger the timeout', 0.3);
      const PER = 1.25, FLY = 0.8, beats = [];
      for (let t = tS; t < tSl - 0.2; t += PER) beats.push({ t, lost: false });
      let li = 0, best = 99; beats.forEach((b, i) => { if (Math.abs(b.t - tJ) < best) { best = Math.abs(b.t - tJ); li = i; } }); beats[li].lost = true;
      const hearts = beats.map(() => place(K.root, packet(PAL.pink, 0.45)));
      const lost = place(K.root, burst({ color: PAL.red, n: 18, spread: 1.4, up: 1.4 }));
      const jl = place(K.root, label('One lost: under 30 s, still online', ST.ok(0.58)), 3, Y + 8.6, -1.5);
      const zz = place(K.root, label('Asleep zZ', { size: 0.62, color: '#c9c8e8', bg: 'rgba(40,40,70,0.85)', border: 0x8886b8 }), -11.5, Y + 6.8, 0.6);
      const ff = place(K.root, label('▸▸ Fast-forward', ST.warm(0.56)), 4, Y + 8.6, -1.5);
      const arr = beats.filter((b) => !b.lost).map((b) => b.t + FLY);
      return { ph, st, bc, bl, ticks, el, thr, path, beats, hearts, lost, jl, zz, ff, arr, tS, tJ, tSl, tTO, PER, FLY, T30: K.say('Only after thirty seconds') };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 2, p), lerp(11, 12, p), lerp(30, 28, p)], [lerp(-0.5, 0.5, p), 3.2, -0.5], 40);
      K.fx.dof(0.52, 0.24, 2.0);
      s.path.flow(-lt * 0.5).draw(1).alpha(0.5);
      // 心跳包
      s.lost.play(0);
      s.beats.forEach((b, i) => {
        const u = (lt - b.t) / s.FLY, h = s.hearts[i];
        if (u < 0 || u > 1 || (b.lost && u > 0.5)) { h.show(0); if (b.lost) s.lost.at(...at(s.path, 0.5).toArray()).play(P(lt, b.t + s.FLY * 0.5, b.t + s.FLY * 0.5 + 0.8)); return; }
        h.g.position.copy(at(s.path, u)); h.show((1 + 0.25 * Math.sin(lt * 18)) * (b.lost && u > 0.4 ? 1 - P(u, 0.4, 0.5) : 1)); h.color(b.lost && u > 0.35 ? PAL.red : PAL.pink);
      });
      // 距上次心跳（模拟秒）：平时 4 倍速；休眠后快进到 30
      const lastA = s.arr.filter((t) => t <= lt).pop() ?? -9, lastAll = s.arr[s.arr.length - 1];
      let e = lastA < 0 ? 0 : (lt - lastA) * 4;
      if (lastA === lastAll && lt > lastAll) e = keys(lt, [[lastAll, 0], [lastAll + 0.6, 2.4], [s.tTO, 30]], (u) => u);
      e = Math.min(30, e); const sec = Math.floor(e);
      const offline = lt >= s.tTO;
      s.ticks.forEach((m, i) => setGlow(m, offline ? PAL.red : i < sec ? (sec > 24 ? PAL.red : PAL.amber) : 0x6c6a9e, i < sec || offline ? 2.0 : 0.5));
      s.el.set(offline ? '30 s of silence → offline' : `Last heartbeat: ${sec} s ago`, offline ? '#ffd1d6' : '#ffe7b0'); s.el.L.border = offline ? '#ff4d5e' : '#ffc04d'; s.el.show(eOut(P(lt, s.tS, s.tS + 0.4)));
      s.thr.show(eOut(P(lt, s.T30, s.T30 + 0.4)));
      const arrivePulse = Math.max(0, ...s.arr.map((t) => pulse(lt, t - 0.05, t + 0.4, 0.08)));
      s.bc.spin(lt).color(offline ? 0x8886b8 : PAL.lime, offline ? 1.2 : 2.2 + 1.6 * arrivePulse);
      s.st.set(offline ? 'Offline' : 'Online', offline ? '#d8d6ff' : '#e6ffd6'); s.st.L.bg = offline ? 'rgba(40,40,70,0.88)' : 'rgba(20,60,20,0.88)'; s.st.L.border = offline ? '#8886b8' : '#9dff6a';
      s.st.show(offline ? eBack(P(lt, s.tTO, s.tTO + 0.4)) : 1);
      const jb = s.beats.find((b) => b.lost); s.jl.show(pulse(lt, jb.t + s.FLY + 0.4, jb.t + s.FLY + s.PER * 2 + 0.6, 0.25));
      const sleep = lt > s.tSl; s.zz.show(sleep ? eOut(P(lt, s.tSl, s.tSl + 0.4)) : 0); s.ph.screen(sleep ? 0x14162e : 0x2a3a8a, sleep ? 0.5 : 1 + arrivePulse * 0.2).bubbles(sleep ? 0 : 2);
      s.ff.show(lt > lastAll + 0.6 && !offline ? eOut(P(lt, lastAll + 0.6, lastAll + 1.0)) * (1 - s.jl.L.a) : 0);
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.T30, s.T30 + 0.5)) * fadeOut(lt, d) * (1 - eIn(P(lt, s.tSl - 0.3, s.tSl + 0.1))) ;
      H.card(590, 650, 450, { tag: 'HEARTBEAT · book example', title: '5 s beat, 30 s timeout', lines: [['Time sped up (illustrative)', H.COL.mute]], color: H.COL.lime, a, size: 23 });
      const b = eOut(P(lt, s.tSl + 0.4, s.tSl + 0.9)) * fadeOut(lt, d);
      H.card(590, 650, 450, { tag: 'APPROXIMATE', title: '"Reachable lately"', lines: [['Weak signal or sleep times out', H.COL.amber], ['Multi-device: any live link counts', H.COL.mute]], color: H.COL.amber, a: b, size: 23 });
    },
  },

  // ───────── 在线状态：发布订阅 ─────────
  presence: {
    mood: 'action', stage: 'Presence · Pub/Sub',
    build(K) {
      place(K.root, island({ r: 6, seed: 91, tiles: true }), 0, 0, 2);
      const A = place(K.root, bit({ color: 0x8886b8, scale: 1.6 }));
      const la = place(K.root, label('A', { size: 0.9, color: '#fff', border: PAL.cyan }), 0, Y + 3.0, 2);
      const ar = place(K.root, ring(1.6, { color: PAL.lime, w: 0.12, k: 2.4 }), 0, Y, 2);
      const F = [['B', -15, -1, -5], ['C', 0, -1.6, -14], ['D', 15, -1, -5]].map(([n, x, y, z], i) => {
        place(K.root, island({ r: 3.8, seed: 92 + i, deco: false, top: 0x3b4f72 }), x, y, z);
        const b = place(K.root, bit({ color: PAL.indigo, scale: 1.2 }));
        const nm = place(K.root, label(n, { size: 0.75, color: '#fff', border: PAL.indigo }), x, y + Y + 2.6, z);
        const sg = place(K.root, label('A: offline', { size: 0.6, color: '#c9c8e8', bg: 'rgba(40,40,70,0.86)', border: 0x8886b8 }), x, y + Y + 4.0, z);
        const ch = beam([[0, Y + 1.4, 2], [x * 0.5, Y + 4.5 + (i === 1 ? 1.5 : 0), (z + 2) * 0.5], [x, y + Y + 1.4, z]], { color: PAL.cyan, r: 0.09, k: 1.8 }); K.root.add(ch.g);
        const cl = place(K.root, label(`Channel A-${n}`, ST.cyan(0.56)), x * 0.5, Y + 5.6 + (i === 1 ? 1.5 : 0), (z + 2) * 0.5);
        const pk = place(K.root, packet(PAL.lime, 0.5));
        return { n, x, y, z, b, nm, sg, ch, cl, pk };
      });
      const tCh = K.say('A has one channel with each'), tOn = K.say('The moment A comes online');
      const tP = [K.say('A B,', -0.1), K.say('A C,', -0.1), K.say('A D.', -0.1)];
      return { A, la, ar, F, tCh, tOn, tP, tSub: K.say('Each friend subscribes'), tFew: K.say('This suits a small') };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-6, 6, p), lerp(25, 23, p), lerp(33, 31, p)], [0, 0.5, -4], 40);
      K.fx.dof(0.5, 0.3, 1.5);
      const on = eOut(P(lt, s.tOn, s.tOn + 0.5));
      s.A.at(0, Y + hop(P(lt, s.tOn, s.tOn + 0.6)) * 1.2, 2).face(0).tint(new THREE.Color(0x8886b8).lerp(new THREE.Color(PAL.lime), on).getHex(), 0.3 + 0.3 * on).show(1);
      s.la.show(1); s.ar.show(on * (1 + 0.1 * Math.sin(lt * 4))); s.ar.color(PAL.lime, 2.4 * on);
      s.F.forEach((f, i) => {
        const dr = eIO(P(lt, s.tCh - 0.3 + i * 0.35, s.tCh + 0.6 + i * 0.35));
        f.ch.draw(dr).flow(lt).color(lt > s.tP[i] ? PAL.lime : PAL.cyan); f.cl.show(eOut(P(lt, s.tCh + 0.3 + i * 0.35, s.tCh + 0.8 + i * 0.35)));
        const u = P(lt, s.tP[i], s.tP[i] + 1.1), got = lt > s.tP[i] + 1.1;
        f.pk.g.position.copy(at(f.ch, eIO(u))); f.pk.show(u > 0 && u < 1 ? 1.1 : 0);
        f.b.at(f.x, f.y + Y + hop(P(lt, s.tP[i] + 1.1, s.tP[i] + 1.7)) * 1.0, f.z).look(0, 2).tint(got ? C.ok : PAL.indigo, 0.4).show(1);
        f.nm.show(1);
        f.sg.set(got ? 'A: online' : 'A: offline', got ? '#e6ffd6' : '#c9c8e8'); f.sg.L.bg = got ? 'rgba(20,60,20,0.88)' : 'rgba(40,40,70,0.86)'; f.sg.L.border = got ? '#9dff6a' : '#8886b8';
        f.sg.show(got ? eBack(P(lt, s.tP[i] + 1.1, s.tP[i] + 1.5)) : eOut(P(lt, s.tCh, s.tCh + 0.4)));
      });
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tFew - 0.1, s.tFew + 0.4)) * fadeOut(lt, d);
      H.card(1330, 700, 530, { tag: 'FANOUT', title: 'Best for few friends', lines: [['Many friends: subscribe to open chats (note)', H.COL.mute]], color: H.COL.lime, a, size: 22 });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const a = archipelago(K.root, 14);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      K.meta.stars[0].at = K.say('Channel:', -0.3); K.meta.stars[1].at = K.say('Cursor:', -0.3); K.meta.stars[2].at = K.say('Sequence:', -0.3);
      return { a, fw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(34, 44, p), lerp(20, 28, p), lerp(40, 48, p)], [0, lerp(3, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.a.tick(lt);
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15, a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.poll.cues = (K, s) => [...s.trips.flatMap((t) => [[t + 1.0, 'tick', 0.5], [t + 1.5, 'deny', 0.35]]), [s.tLg + 1.0, 'lock', 0.5], [s.tMsg - 0.1, 'drop', 0.6], [s.tMsg + 1.1, 'pass', 0.6], ...s.ghosts.map((g) => [g.t, 'pop', 0.4])];
scenes.ws.cues = (K, s) => [[s.tUp, 'rise', 0.8], ...s.R.map(([cb, t]) => [t + 1.25, cb === s.dn ? 'pass' : 'packet', 0.4])];
scenes.arch.cues = (K, s) => [[s.T.log - 0.4, 'packet', 0.5], [s.T.rec, 'whoosh', 0.5], [s.T.hold, 'chime', 0.6], [s.T.pres, 'select', 0.5], [s.T.note, 'select', 0.5], [s.T.kv, 'select', 0.5]];
scenes.flow.cues = (K, s) => [[s.T.t1, 'packet', 0.6], [s.T.id + 0.2, 'coin', 0.7], [s.T.kv + 0.6, 'clink', 0.5], [s.T.on + 2.7, 'pass', 0.6], [s.T.off - 0.3, 'reset', 0.5], [s.T.off + 1.0, 'chime', 0.7]];
scenes.order.cues = (K, s) => [[s.T.sort + 0.6, 'coin', 0.5], [s.T.clk, 'tick', 0.6], [s.T.r + 0.6, 'coin', 0.5], [s.T.r + 1.5, 'impact', 0.8]];
scenes.seq.cues = (K, s) => [[s.T.t0, 'rise', 0.6], ...s.items.map((it) => [it.t, 'coin', 0.55]), [s.T.clr, 'shield', 0.6]];
scenes.sync.cues = (K, s) => [[s.T.drop, 'impact', 0.8], ...s.tArr.map((t) => [t, 'drop', 0.5]), [s.T.back, 'rise', 0.6], [s.T.pull - 0.3, 'packet', 0.6], ...s.tGot.map((t) => [t, 'pop', 0.6])];
scenes.group.cues = (K, s) => [[s.T.send - 0.3, 'jump', 0.6], ...s.cps.filter((c, i) => i % 2 === 0).map((c) => [c.t + 0.75, 'pop', 0.35])];
scenes.beat.cues = (K, s) => [...s.beats.map((b) => [b.t + (b.lost ? s.FLY * 0.5 : s.FLY), b.lost ? 'deny' : 'tick', b.lost ? 0.6 : 0.45]), [s.tSl, 'reset', 0.5], [s.tTO, 'deny', 0.8]];
scenes.presence.cues = (K, s) => [[s.tCh, 'rise', 0.5], [s.tOn, 'chime', 0.6], ...s.tP.map((t) => [t + 1.1, 'pass', 0.55])];
