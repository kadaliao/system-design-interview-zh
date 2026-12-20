// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 18 课 · 实时连接「让服务器先开口」
// 复用：闯关动画 ch12（poll / ws / sync / 群岛 / 手机 / 电脑 / 信标塔）、ch17（channel 的频道信标、scale 的洪流、shard / move 的哈希环）；ask / state / drain / cross / lost / choose 为新做。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, mesh, mat, glowMat, setGlow, place, tree, lamp, MONO } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, tag, restyle, arc, mix, camK, packet } from '../lib/props.js';

export const meta = {
  no: 18, title: 'Real-time Connections', en: 'Real-time Connections', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Let the server speak first',
  objectives: ['Let the server push', 'Manage stateful connections', 'Lose nothing on a disconnect'],
  stars: [{ word: 'Poll if it\'s enough', sub: 'WebSocket: frequent and fast' }, { word: 'A connection is state', sub: 'Register it, drain before shutdown' }, { word: 'Store, then push', sub: 'Catch up by cursor' }],
  events: [
    { type: 'warn', text: 'No question, no answer', at: ['ask', 'so it can\'t be delivered', 0.2] },
    { type: 'point', text: 'WebSocket', at: ['ws', 'the server pushes it straight over', 0.3] },
    { type: 'objective', idx: 0, at: ['ws', 'vEnd', 0.2] },
    { type: 'point', text: 'Service discovery', at: ['state', 'recommends a server', 0.2] },
    { type: 'point', text: 'Connection draining', at: ['drain', 'The right way is to drain it first', 0.1] },
    { type: 'point', text: 'Publish-subscribe', at: ['cross', 'every server receives it', 0.6] },
    { type: 'objective', idx: 1, at: ['cross', 'vEnd', 0.2] },
    { type: 'problem', text: 'Dropped connection', at: ['lost', 'dropped connections', -0.2] },
    { type: 'point', text: 'Sync cursor', at: ['sync', 'Each device keeps a cursor', 0.4] },
    { type: 'solved', text: 'Catch up by cursor', at: ['sync', 'seven, eight, and nine', 0.9] },
    { type: 'objective', idx: 2, at: ['sync', 'vEnd', 0.2] },
    { type: 'point', text: 'Channel sharding', at: ['shard', 'decides where each channel lives', 0.9] },
  ],
};

const Y = 1.2, USR = 0x3b4f72, TAU = Math.PI * 2;   // 岛面高度；设备岛的顶面颜色（全课统一）
const C = { msg: PAL.cyan, ok: PAL.lime, bad: PAL.red, wait: PAL.amber };
const wrap = (a) => ((a % TAU) + TAU) % TAU;
const faceTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
const arr = (v) => [v.x, v.y, v.z];
const on = (bm, u) => arr(bm.at(clamp(u)));

// ───────── 道具（来自 ch12） ─────────
/** 手机：立着的圆角机身 + 发光屏 + 3 个聊天气泡 */
function chatPhone({ s = 1 } = {}) {
  const g = new THREE.Group();
  const body = mesh(new RoundedBoxGeometry(1.7 * s, 3.0 * s, 0.32 * s, 4, 0.24 * s), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })); body.position.y = 1.85 * s; g.add(body);
  const sm = glowMat(0x2a3a8a, 1.0), sc = new THREE.Mesh(new THREE.PlaneGeometry(1.42 * s, 2.6 * s), sm); sc.position.set(0, 1.85 * s, 0.17 * s); g.add(sc);
  const stand = mesh(new RoundedBoxGeometry(1.2 * s, 0.34 * s, 1.0 * s, 2, 0.1), mat(0x2b2a5a, { rough: 0.4 })); stand.position.y = 0.17 * s; g.add(stand);
  return screenApi(g, g, sm, s, 0.9, [2.7, 0.52, 0.2, 0.18], 3.4 * s);
}
/** 笔记本电脑 */
function laptop({ s = 1 } = {}) {
  const g = new THREE.Group(), dm = mat(0x22234a, { rough: 0.35, clearcoat: 0.8 });
  const base = mesh(new RoundedBoxGeometry(3.0 * s, 0.22 * s, 2.0 * s, 2, 0.08), dm); base.position.y = 0.11 * s; g.add(base);
  const kb = new THREE.Mesh(new THREE.PlaneGeometry(2.5 * s, 1.1 * s), glowMat(0x3a3f7a, 0.6)); kb.rotation.x = -Math.PI / 2; kb.position.set(0, 0.23 * s, 0.25 * s); g.add(kb);
  const lid = new THREE.Group(); lid.position.set(0, 0.2 * s, -0.95 * s); lid.rotation.x = -0.22; g.add(lid);
  const lb = mesh(new RoundedBoxGeometry(3.0 * s, 2.0 * s, 0.14 * s, 2, 0.08), dm); lb.position.y = 1.0 * s; lid.add(lb);
  const sm = glowMat(0x2a3a8a, 1.0), sc = new THREE.Mesh(new THREE.PlaneGeometry(2.7 * s, 1.7 * s), sm); sc.position.set(0, 1.0 * s, 0.08 * s); lid.add(sc);
  return screenApi(g, lid, sm, s, 1.2, [1.55, 0.47, 0.55, 0.09], 2.3 * s);
}
function screenApi(g, parent, sm, s, bw, [y0, dy, dx, z], top) {
  const bub = [0, 1, 2].map((i) => { const b = new THREE.Mesh(new THREE.PlaneGeometry(bw * s, 0.33 * s), glowMat(PAL.cyan, 1.4)); b.position.set((i % 2 ? dx : -dx) * s, (y0 - i * dy) * s, z * s); parent.add(b); return b; });
  const o = {
    g, top,
    screen(c, k = 1.0) { setGlow(sm, c, k); return o; },
    /** n 个气泡；flash 让最新一条闪亮 */
    bubbles(n, flash = 0) { bub.forEach((b, i) => { b.visible = i < n; setGlow(b.material, i % 2 ? PAL.lime : PAL.cyan, 1.3 + (i === n - 1 ? flash * 2.2 : 0)); }); return o; },
    /** 离线时黑屏，收到消息时闪亮 */
    state(down, n, flash = 0) { o.screen(down ? 0x14162e : 0x2a3a8a, down ? 0.5 : 1 + flash * 0.8); return o.bubbles(down ? 0 : n, flash); },
  };
  return o.screen(0x2a3a8a).bubbles(2);
}
/** 信标塔：服务发现 */
function lighthouse(color, h = 2.6) {
  const g = new THREE.Group();
  const base = mesh(new RoundedBoxGeometry(2.2, 0.5, 2.2, 3, 0.15), mat(0x24264d, { rough: 0.5 })); base.position.y = 0.25; g.add(base);
  const col = mesh(new THREE.CylinderGeometry(0.4, 0.65, h, 8), mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 })); col.position.y = h / 2 + 0.5; g.add(col);
  const top = h + 1.05, om = glowMat(color, 2.2), orb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), om); orb.position.y = top; g.add(orb);
  const hl = halo(color, 3.2, 0.7); hl.position.y = top; g.add(hl);
  const rg = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.06, 8, 48), glowMat(color, 1.8)); rg.position.y = top; g.add(rg);
  return { g, top, spin(lt) { rg.rotation.x = Math.PI / 2 + Math.sin(lt * 1.3) * 0.35; rg.rotation.z = lt * 1.5; }, glow(k) { setGlow(om, color, 1 + 1.6 * k); }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); } };
}
/** 频道信标（ch17）：发布订阅里的一个频道。wave(k) = 发布时的扩散波 */
function channelPost(color = PAL.pink, h = 2.4) {
  const g = new THREE.Group(), add = (m, y) => { m.position.y = y; g.add(m); return m; };
  add(mesh(new THREE.CylinderGeometry(0.85, 1.0, 0.4, 24), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })), 0.2);
  add(mesh(new THREE.CylinderGeometry(0.2, 0.3, h, 12), mat(0x3a3d78, { rough: 0.35, clearcoat: 0.8 })), h / 2 + 0.3);
  const em = glowMat(color, 2.2), top = h + 0.4;
  const rg = add(new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.08, 8, 40), em), top); rg.rotation.x = Math.PI / 2;
  add(new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), em), top); const hl = add(halo(color, 2.6, 0.7), top);
  const wm = glowMat(color, 1.6, { opacity: 0.8, additive: true, side: THREE.DoubleSide });
  const wv = add(new THREE.Mesh(new THREE.RingGeometry(0.9, 1.05, 48), wm), top); wv.rotation.x = -Math.PI / 2;
  const o = {
    g, top,
    glow(k, c = color) { setGlow(em, c, 0.6 + 1.8 * k); hl.material.color.set(c).multiplyScalar(0.25 + 0.5 * k); return o; },
    wave(k) { wv.visible = k > 0 && k < 1; wv.scale.setScalar(1 + eOut(k) * 3.5); wm.opacity = 0.8 * (1 - k); return o; },
    show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
  };
  o.wave(0); return o;
}
/** 粒子群（推送洪流，ch17）：InstancedMesh，set(i,x,y,z,s) 后 done() */
function swarm(n, color = PAL.amber, size = 0.13, k = 2.4) {
  const im = new THREE.InstancedMesh(new THREE.OctahedronGeometry(size, 0), glowMat(color, k), n); im.frustumCulled = false;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(), Pp = V();
  return {
    g: im,
    set(i, x, y, z, s = 1) { Pp.set(x, y, z); S.setScalar(Math.max(0.0001, s)); M.compose(Pp, Q, S); im.setMatrixAt(i, M); },
    done() { im.instanceMatrix.needsUpdate = true; }, color(c, kk = k) { setGlow(im.material, c, kk); },
  };
}
/** 消息块（存储里的一条记录） */
function block(color = PAL.cyan) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.3, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(2.2, 1.1, 1.5, 3, 0.16), m); b.position.y = 0.55; const g = new THREE.Group(); g.add(b);
  const o = { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; }, tint(c, ei = 0.3) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; return o; } };
  return o;
}
/** 木板桥（沿 x 轴） */
function bridge(root, x0, x1, z, w = 3) {
  const bm = mat(0x6b4a52, { rough: 0.8 }), n = Math.round((x1 - x0) / 1.15);
  for (let k = 0; k <= n; k++) { const pl = mesh(new RoundedBoxGeometry(1.0, 0.35, w, 2, 0.1), bm); pl.position.set(x0 + k * 1.15, Y - 0.2, z); root.add(pl); }
  for (const sz of [-1, 1]) { const rl = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 1, 0.08, 0.08), glowMat(PAL.cyan, 1.4)); rl.position.set((x0 + x1) / 2, Y + 0.55, z + sz * (w / 2 - 0.1)); root.add(rl); }
}
/** 哑光底座 + 发光边（lib 的 slab 有清漆，大面积会反射月光成眩光） */
function pad(w, d, color, h = 0.4) {
  const g = new THREE.Group(), b = mesh(new RoundedBoxGeometry(w, h, d, 3, 0.12), mat(0x23244a, { rough: 0.98, clearcoat: 0 })); b.position.y = h / 2; g.add(b);
  const em = glowMat(color, 1.4);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, h + 0.02, sz); g.add(e); }
  return { g, color(c, k = 1.4) { setGlow(em, c, k); } };
}
/** 新道具：电梯。两扇门，close(k)=1 关严 */
function elevator() {
  const g = new THREE.Group(), fm = mat(0x2c2f58, { rough: 0.95, clearcoat: 0 }), dm = mat(0x8a90b8, { metal: 0.6, rough: 0.35 });
  const add = (w, h, d, x, y, z, m) => { const b = mesh(new RoundedBoxGeometry(w, h, d, 2, 0.08), m); b.position.set(x, y, z); g.add(b); return b; };
  add(3.6, 4.6, 0.25, 0, 2.3, -1.0, fm); add(0.35, 4.6, 2.2, -1.75, 2.3, 0, fm); add(0.35, 4.6, 2.2, 1.75, 2.3, 0, fm); add(3.85, 0.5, 2.3, 0, 4.75, 0, fm);
  const D = [-1, 1].map(() => add(1.6, 4.4, 0.16, 0, 2.2, 1.0, dm));
  const lm = glowMat(PAL.lime, 2), lamp = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.06), lm); lamp.position.set(0, 4.75, 1.18); g.add(lamp);
  return { g, close(k) { D.forEach((b, i) => { const s = i ? 1 : -1; b.scale.x = lerp(0.12, 1, k); b.position.x = s * lerp(1.5, 0.8, k); }); setGlow(lm, k > 0.6 ? PAL.red : PAL.lime, 2); } };
}
/** 带编号的数据包 */
function numPkt(root, text, color, s = 0.55) {
  const p = place(root, packet(color, s)), l = tag(root, text, 'info', 0.56, 0, 0, 0, MONO);
  return { p, l, at(pos, k = 1, c = color) { p.at(pos).show(k).tint(c); l.g.position.set(pos[0], pos[1] + 0.95, pos[2]); l.show(k > 0.3 ? 1 : 0); }, hide() { p.show(0); l.show(0); } };
}
/** 让精灵沿光缆走：u∈[0,1]，off 让两个方向错开 */
function ride(b, cb, u, col, s = 1, lift = 0.45, off = 0) {
  const p = cb.at(u), q = cb.at(Math.min(1, u + 0.02)), q0 = cb.at(Math.max(0, u - 0.02));
  b.at(p.x, p.y - lift, p.z + off).look(u < 0.98 ? q.x : 2 * p.x - q0.x, (u < 0.98 ? q.z : 2 * p.z - q0.z) + off).tint(col, 0.45).show(s);
}
const setTower = (t, lt, load = 0.8, hot = 0) => { t.blink(lt).load(load).hot(hot); };

// ───────── 共用世界一：信使群岛（片头 / 通关，来自 ch12） ─────────
function archipelago(root, seed = 12) {
  place(root, island({ r: 11, seed, tiles: true }), 0, 0, 0);
  const towers = [[-4.6, -3, 7.5, 0x3b3f82], [0.6, -5, 9, 0x33437e], [5.2, -0.6, 7, 0x463a7e]].map(([x, z, h, c], i) => place(root, tower({ w: 3, d: 3, h, color: c, seed: seed * 10 + i }), x, Y, z));
  const sats = [[-24, -2, 8], [21, -1, 13], [-17, -3, -19], [23, -2.5, -9], [-3, -2, 23]], cables = [], phones = [], riders = [];
  sats.forEach(([x, y, z], i) => {
    place(root, island({ r: 3.4, seed: seed + 5 + i, deco: false, top: USR }), x, y, z);
    const ph = place(root, chatPhone(), x, y + Y, z); ph.g.rotation.y = faceTo(x, z, 0, 14); phones.push(ph);
    const T = towers[i % 3].g.position;
    const cb = beam([[x, y + Y + 2.4, z], [(x + T.x) / 2, 8 + rnd(i) * 3, (z + T.z) / 2], [T.x, Y + 5, T.z]], { color: i % 2 ? PAL.cyan : PAL.indigo, r: 0.06, k: 1.6 });
    root.add(cb.g); cables.push(cb);
    for (let k = 0; k < 2; k++) riders.push({ b: place(root, bit({ color: k ? PAL.lime : PAL.cyan, scale: 0.6 })), cb, dir: k ? -1 : 1, ph: rnd(i * 5 + k * 3 + 1), col: k ? PAL.lime : PAL.cyan });
  });
  return {
    tick(lt) {
      towers.forEach((t) => setTower(t, lt)); cables.forEach((c) => c.flow(lt * 0.8).draw(1));
      riders.forEach((o) => { let u = (lt * 0.2 + o.ph) % 1; if (o.dir < 0) u = 1 - u; ride(o.b, o.cb, u, o.col, 0.6 * Math.min(P(u, 0, 0.06), 1 - P(u, 0.94, 1)), 0.3); });
      phones.forEach((ph, i) => ph.bubbles(2 + (Math.floor(lt * 0.5 + i) % 2)));
    },
  };
}

// ───────── 共用世界二：设备岛 ↔ 服务器岛（ask / poll / ws） ─────────
function twoIsles(root, { withBridge = true } = {}) {
  place(root, island({ r: 6, seed: 21, top: USR }), -13, 0, 0);
  place(root, island({ r: 7, seed: 22, tiles: true }), 12.5, 0, -1);
  const ph = place(root, chatPhone({ s: 1.15 }), -14.6, Y, -0.6); ph.g.rotation.y = 0.3;
  const tw = place(root, tower({ w: 3.4, d: 3.4, h: 5.4, color: 0x3b3f82, seed: 121 }), 13.5, Y, -2.8);
  if (withBridge) bridge(root, -7.2, 6.4, 0.6, 3.2);
  const names = [tag(root, 'Your phone', 'name', 0.58, -14.6, Y + 4.4, -0.6), tag(root, 'Server', 'name', 0.58, 15.6, Y - 0.2, 1.2)];
  return { ph, tw, names };
}

// ───────── 共用世界三：连接机房（state / drain / cross / lost） ─────────
// 三台连接服务器在主岛，五台设备在外圈小岛；默认归属 OWN：设备 i 连在第几台
const TX = [-8, 0, 8], TZ = -6, DEV = [[-17, -2], [-14.5, 7], [-5.5, 12], [6, 12], [15.5, 5.5]], OWN = [0, 1, 1, 1, 2];
const devTop = (i) => [DEV[i][0], Y + 1.9, DEV[i][1]];
const plug = (t, i) => [TX[t] + (i - 2) * 0.4, Y + 4.2, TZ + 1.6];
function cable(root, i, t, color = PAL.cyan, rev = false) {
  const a = devTop(i), b = plug(t, i), m = [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + 2.2, (a[2] + b[2]) / 2], pts = rev ? [b, m, a] : [a, m, b];
  const bm = beam(pts, { color, r: 0.08, k: 1.8, dash: 12 }); root.add(bm.g); return bm;
}
function fleet(root, seed = 61) {
  place(root, island({ r: 12.5, seed, tiles: true, deco: false }), 0, 0, -3);
  // 树和灯只放后缘和两侧，前方留给频道信标、灯塔和光缆
  [[-100, 1], [-128, 0], [-52, 1], [-28, 0], [-155, 1], [8, 1], [172, 0], [28, 0], [152, 1]].forEach(([deg, l], i) => { const a = deg * Math.PI / 180; place(root, l ? lamp() : tree(1, seed + i), Math.cos(a) * 11.5, Y, -3 + Math.sin(a) * 11.5); });
  const tw = TX.map((x, i) => place(root, tower({ w: 3, d: 3, h: 6, color: [0x3b3f82, 0x33437e, 0x463a7e][i], seed: 150 + i }), x, Y, TZ));
  const tl = ['Server 1', 'Server 2', 'Server 3'].map((t, i) => tag(root, t, 'name', 0.62, TX[i], Y - 0.1, TZ + 2.4));
  const dv = DEV.map(([x, z], i) => { place(root, island({ r: 2.7, seed: seed + 5 + i, deco: false, top: USR }), x, -0.6, z); const p = place(root, chatPhone({ s: 0.95 }), x, Y - 0.6, z); p.g.rotation.y = faceTo(x, z, x * 0.4, 30); return p; });
  const dl = DEV.map(([x, z]) => tag(root, '', 'info', 0.6, x, Y + 3.6, z));
  return { tw, tl, dv, dl, tick(lt) { tw.forEach((t) => setTower(t, lt)); tl.forEach((l) => l.show(1)); dv.forEach((p) => p.state(false, 2)); } };
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title', portrait: { view: { cx: 420 } },
    build(K) { return { a: archipelago(K.root) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-50, -40, p), lerp(30, 24, p), lerp(48, 52, p)], [lerp(-15, -12, p), 0, lerp(4, 6, p)], 32);
      K.fx.dof(0.5, 0.22, 2.4); s.a.tick(lt);
    },
  },

  // ───────── 问题：HTTP 只能客户端先开口（新做，布景来自 ch12） ─────────
  ask: {
    mood: 'calm', stage: 'Problem · The server can\'t speak first', portrait: { view: { w: 940 } },
    build(K) {
      const w = twoIsles(K.root);
      const gt = place(K.root, gate({ w: 4.4, h: 3.4, color: PAL.cyan }), 7.2, Y, 0.6); gt.g.rotation.y = 1.15;
      const m = place(K.root, bit({ color: C.msg, scale: 1.4 })), ml = tag(K.root, 'Request', 'info', 0.6);
      const nm = place(K.root, bit({ color: C.wait, scale: 1.3 })), nl = tag(K.root, 'New message', 'warn', 0.6);
      const bump = place(K.root, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.4, up: 1.2 }), 7.8, Y + 1, 0.6);
      const stuck = tag(K.root, '✕ No request, no response', 'bad', 0.62, 6.5, Y + 6.2, 0.6);
      const wire = beam([[-13.6, Y + 2.4, 0], [-3, Y + 5.6, -2.2], [12, Y + 4.4, -1.8]], { color: PAL.indigo, r: 0.08, k: 1.6 }); K.root.add(wire.g);
      const wl = tag(K.root, 'Still open (keep-alive)', 'name', 0.58, -3, Y + 6.7, -2.2);
      const T = { q: K.say('the client asks', -0.5), a: K.say('the server answers', -0.1), snd: K.say('Sending is easy', -0.1), nw: K.say('A new message reaches the server', -0.3), no: K.say('but you haven\'t asked', -0.2), st: K.say('so it can\'t be delivered', -0.2), ka: K.say('Reusing the connection', -0.3) };
      return { w, gt, m, ml, nm, nl, bump, stuck, wire, wl, T };
    },
    update(s, lt, d, K) {
      const T = s.T, XC = -11, XS = 9.6, Z = 0.6;
      const cam = camK(lt, [[0, [-3, 9, 27], [-1, 2.6, -0.5]], [T.nw, [0, 8.6, 26], [0.5, 2.6, -0.5]], [T.no + 0.6, [5, 7.4, 20], [6, 2.8, -0.5]], [T.ka + 0.8, [1, 9, 27], [0.5, 3.2, -0.5]], [d, [1.5, 9, 27], [0.5, 3.2, -0.5]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.52, 0.22, 2.2);
      setTower(s.w.tw, lt); s.w.names.forEach((n) => n.show(1));
      // 一问一答，再发一条消息：[出发, 去程文字, 回程文字]
      let open = 0; s.m.show(0); s.ml.show(0);
      for (const [t0, t1, up, dn] of [[T.q, T.a, 'Request', 'Response'], [T.snd, T.snd + 1.2, 'My message', 'Got it']]) {
        const k = P(lt, t0, t0 + 1.0), r = P(lt, t1, t1 + 1.0); open = Math.max(open, pulse(lt, t0 + 0.4, t1 + 0.7, 0.25));
        if (lt < t0 || r >= 1) continue;
        const x = r > 0 ? lerp(XS, XC, eIO(r)) : lerp(XC, XS, eIO(k));
        s.m.at(x, Y + hop(((lt - t0) * 2.6) % 1) * 0.3, Z).face(r > 0 ? -Math.PI / 2 : Math.PI / 2).tint(r > 0 ? C.ok : C.msg, 0.45).show(Math.min(eBack(P(lt, t0, t0 + 0.2)), 1 - P(r, 0.9, 1)));
        s.ml.set(r > 0 ? dn : up); restyle(s.ml, r > 0 ? 'ok' : 'info'); s.ml.g.position.set(x, Y + 2.5, Z); s.ml.show(1 - P(r, 0.85, 1));
      }
      // 新消息落到服务器，走到闸门口，出不去
      const f = P(lt, T.nw, T.nw + 0.7), tries = [T.st, T.st + 1.1];
      const b = Math.max(...tries.map((t) => hop(P(lt, t, t + 0.5))));
      s.nm.at(lerp(11.2, 9.6, eIO(P(lt, T.nw + 0.8, T.nw + 1.4))) - b * 1.5, Y + lerp(9, 0, eIn(f)) + (f >= 1 ? hop((lt * 1.4) % 1) * 0.15 : 0), Z).face(-Math.PI / 2).tint(C.wait, 0.45).show(f > 0 ? 1 : 0);
      s.nl.g.position.set(s.nm.g.position.x + 0.6, s.nm.g.position.y + 2.4, Z); s.nl.show(inn(lt, T.nw + 0.2));
      const hit = tries.map((t) => P(lt, t + 0.22, t + 0.9)).find((k) => k > 0 && k < 1) ?? 0; s.bump.play(hit);
      const shut = lt > T.no - 0.2; s.gt.open(shut ? 0 : open).color(shut ? PAL.red : PAL.cyan).lamp(shut ? PAL.red : open > 0.3 ? PAL.lime : PAL.cyan);
      s.stuck.show(inn(lt, T.st + 0.2));
      s.w.ph.state(false, lt > T.snd ? 3 : 2, pulse(lt, T.snd - 0.1, T.snd + 0.6, 0.1));
      s.wire.draw(eOut(P(lt, T.ka, T.ka + 0.9))).flow(lt * 0.5); s.wl.show(inn(lt, T.ka + 0.6));
    },
    hud(s, lt, d, H) {
      H.card(690, 660, 530, { tag: 'REQUEST / RESPONSE', title: 'Request first, then response', lines: [['Saves handshakes; client still asks', H.COL.mute]], color: H.COL.amber, a: Math.min(inn(lt, s.T.ka + 0.8), fadeOut(lt, d)), size: 24 });
    },
    cues: (K, s) => [[s.T.q, 'packet', 0.5], [s.T.a + 0.9, 'pass', 0.5], [s.T.snd, 'packet', 0.5], [s.T.nw + 0.6, 'drop', 0.6], [s.T.st + 0.25, 'deny', 0.6], [s.T.st + 1.35, 'deny', 0.5], [s.T.ka, 'whoosh', 0.4]],
  },

  // ───────── 朴素做法：轮询与长轮询（ch12 poll） ─────────
  poll: {
    mood: 'calm', stage: 'Naive way · Keep asking', portrait: { view: { w: 940 } },
    build(K) {
      const w = twoIsles(K.root);
      const m = place(K.root, bit({ color: C.msg, scale: 1.5 })), ask = tag(K.root, 'Any new messages?', 'info', 0.6), empty = tag(K.root, 'No', 'info', 0.62);
      const cnt = tag(K.root, 'Wasted × 0', 'info', 0.62, -11, Y + 3.2, 3.4);
      const hang = tag(K.root, 'Held open…', 'warn', 0.6), hr = place(K.root, ring(1.1, { color: PAL.amber, w: 0.1, k: 2.2 }));
      const nm = place(K.root, bit({ color: C.wait, scale: 1.1 })), wait = tag(K.root, 'Waiting for the next ask…', 'warn', 0.6);
      const T = { p: K.say('ask every so often', -0.5), late: K.say('Ask less often', -0.1), imp: K.say('Better: long polling'), lg: K.say('The request is held open', -1.0), msg: K.say('until a message arrives', -0.1), few: K.say('Fewer wasted trips'), cost: K.say('but held requests still use', -0.2), re: K.say('after each reply', -0.1) };
      const trips = []; for (let t = T.p; t + 2.3 < T.late; t += 2.5) trips.push(t);
      const ghosts = Array.from({ length: 6 }, (_, i) => ({ b: place(K.root, bit({ color: C.msg, scale: 0.8 })), r: place(K.root, ring(0.75, { color: PAL.amber, w: 0.08, k: 2 })), x: 9.6 + (i % 3) * 1.2 - (i > 2 ? 0.5 : 0), z: 2.2 + Math.floor(i / 3) * 1.4, t: T.cost + 0.1 + i * 0.16 }));
      const hot = tag(K.root, 'Held requests use resources', 'warn', 0.62, 11.2, Y + 2.9, 3.4);
      return { w, m, ask, empty, cnt, hang, hr, nm, wait, trips, T, ghosts, hot };
    },
    update(s, lt, d, K) {
      const T = s.T, XC = -11.2, XS = 9.2, Z = 0.6;
      const cam = camK(lt, [[0, [-2, 8.6, 26], [-0.5, 2.6, -0.5]], [T.late, [-1, 8.4, 26], [0, 2.6, -0.5]], [T.few, [-1, 8.4, 26], [0, 2.6, -0.5]], [T.cost + 1.0, [5, 8.4, 22], [4, 2.4, 0]], [d, [4, 8.4, 23.5], [2.5, 2.4, 0]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.52, 0.22, 2.2);
      s.w.names.forEach((n) => n.show(1));
      for (const o of [s.m, s.ask, s.empty, s.hang, s.hr, s.nm, s.wait]) o.show(0);
      const walk = (x, dir, col, k = 1, ei = 0.32) => s.m.at(x, Y + hop((lt * 2.6) % 1) * 0.3, Z).face(dir * Math.PI / 2).tint(col, ei).squash(1).show(k);
      let empties = 0, bubbles = 2, flash = 0;
      // ① 轮询：一趟趟白跑
      for (const t0 of s.trips) {
        const k = lt - t0; if (k >= 2.3) { empties++; continue; } if (k < 0) continue;
        if (k < 1.3) { const x = lerp(XC, XS, eIO(k)); walk(x, 1, C.msg, eBack(P(k, 0, 0.25))); s.ask.g.position.set(x, Y + 2.7, Z); s.ask.show(1); }
        else { const x = lerp(XS, XC, eIO(k - 1.3)); walk(x, -1, 0x8886b8, 1 - P(k, 2.2, 2.3), 0.2); s.empty.g.position.set(x, Y + 2.6, Z); s.empty.show(1 - P(k, 2.2, 2.3)); }
      }
      s.cnt.set(`Wasted × ${empties}`).show(inn(lt, s.trips[0] + 2.1) * (1 - P(lt, T.lg, T.lg + 0.4)));
      // 间隔拉长：消息先到了，等下一次来问
      const g0 = T.late + 1.1, got = g0 + 0.85, nk = P(lt, T.late - 0.4, T.late + 0.3);
      if (nk > 0 && lt < got) { s.nm.at(XS + 1.2, Y + lerp(11, 0, eIn(nk)), Z).face(-Math.PI / 2).tint(C.wait, 0.5).show(1); s.wait.g.position.set(XS + 1.2, Y + 2.4, Z); s.wait.show(inn(lt, T.late + 0.2)); }
      if (lt >= g0 && lt < got + 0.85) { if (lt < got) walk(lerp(XC, XS, eIO((lt - g0) / 0.85)), 1, C.msg, eBack(P(lt, g0, g0 + 0.2))); else walk(lerp(XS, XC, eIO((lt - got) / 0.85)), -1, C.ok, 1 - P(lt, got + 0.75, got + 0.85), 0.5); }
      if (lt > got + 0.8) { bubbles = 3; flash = pulse(lt, got + 0.7, got + 1.6, 0.15); }
      // ② 长轮询：去了就挂着，有消息才回；回来马上再去
      const ret = T.msg + 0.8, l0 = Math.max(T.lg, got + 1.0);
      for (const [a, r, back] of [[l0, ret, true], [T.re, 1e6, false]]) {
        const k = lt - a; if (k < 0 || (back && lt > ret + 1.1)) continue;
        if (k < 1.0) walk(lerp(XC, XS, eIO(k)), 1, C.msg, eBack(P(k, 0, 0.25)));
        else if (lt < r) {
          s.m.at(XS, Y, Z).face(Math.PI / 2).tint(C.msg).squash(1 + Math.sin(lt * 5) * 0.04).show(1);
          s.hr.g.position.set(XS, Y + 0.05, Z); s.hr.show(1 + Math.sin(lt * 4) * 0.08); s.hr.color(PAL.amber, 1.6 + Math.sin(lt * 4) * 0.8);
          s.hang.g.position.set(XS, Y + 2.8, Z); s.hang.show(inn(lt, a + 1.0) * (1 - P(lt, T.cost, T.cost + 0.3)));
        } else walk(lerp(XS, XC, eIO((lt - ret) / 1.1)), -1, C.ok, 1 - P(lt, ret + 1.0, ret + 1.1), 0.5);
      }
      const n2 = P(lt, ret - 0.8, ret - 0.05); if (n2 > 0 && n2 < 1) s.nm.at(XS + 0.3, Y + lerp(11, 1.6, eIn(n2)), Z - 0.6).face(-Math.PI / 2).tint(C.wait, 0.6).show(1);
      flash = Math.max(flash, pulse(lt, ret + 1.0, ret + 2.0, 0.15));
      s.w.ph.state(false, bubbles, flash);
      // ③ 占资源
      let busy = 0;
      for (const g of s.ghosts) { const a = eBack(P(lt, g.t, g.t + 0.4)); g.b.at(g.x, Y, g.z).face(Math.PI / 2 + 0.3).tint(C.msg).show(a); g.r.g.position.set(g.x, Y + 0.05, g.z); g.r.show(a * (1 + Math.sin(lt * 4 + g.x) * 0.08)); busy += a; }
      s.hot.show(inn(lt, T.cost + 0.7)); setTower(s.w.tw, lt, 0.6 + busy * 0.06, clamp(busy / 6) * 0.35);
      s.ret = ret; s.l0 = l0; s.got = got;
    },
    hud(s, lt, d, H) {
      const T = s.T, a1 = pulse(lt, s.trips[0] + 2.4, T.imp + 0.2, 0.3), a2 = Math.min(inn(lt, T.few), fadeOut(lt, d));
      H.card(690, 660, 530, { tag: 'POLLING', title: 'Often: waste. Rarely: late.', lines: [['Most replies are empty', H.COL.mute]], color: H.COL.indigo, a: a1, size: 24 });
      H.card(690, 660, 530, { tag: 'LONG POLLING', title: 'Hold and wait', lines: [['Fewer empty replies', H.COL.lime], ['Holding costs; then ask again', H.COL.amber]], color: H.COL.amber, a: a2, size: 24 });
    },
    cues: (K, s) => [...s.trips.flatMap((t) => [[t + 1.0, 'tick', 0.5], [t + 1.4, 'deny', 0.3]]), [s.T.late + 0.2, 'drop', 0.5], [s.T.late + 2.7, 'pass', 0.5], [s.T.lg + 1.2, 'lock', 0.5], [s.T.msg + 0.75, 'drop', 0.6], [s.T.msg + 1.9, 'pass', 0.6], ...s.ghosts.map((g) => [g.t, 'pop', 0.35]), [s.T.re, 'packet', 0.5]],
  },

  // ───────── 装备：WebSocket（ch12 ws，改成一条线双向走） ─────────
  ws: {
    mood: 'action', stage: 'How · WebSocket', portrait: { view: { w: 940 } },
    build(K) {
      const w = twoIsles(K.root, { withBridge: false });
      const cb = beam([[-14.2, Y + 2.6, -0.1], [-1.5, Y + 5.4, 0.8], [11.6, Y + 4.0, -1.4]], { color: PAL.cyan, r: 0.1, k: 0.8 }); K.root.add(cb.g);
      const lw = tag(K.root, 'WebSocket · two-way, persistent', 'name', 0.72, -1.5, Y + 7.6, 0.4);
      const T = { up: K.say('open one persistent connection', -0.4), any: K.say('either side can speak', -0.2), nw: K.say('When a new message arrives', -0.4), push: K.say('the server pushes it straight over', -0.3), snd: K.say('When you send one', -0.2), cost: K.say('The cost'), hold: K.say('keep holding that line', -0.4) };
      const R = [[0, T.any + 0.1], [1, T.any + 0.5], [1, T.push], [1, T.push + 0.6], [0, T.snd], [0, T.snd + 0.6], ...Array.from({ length: 10 }, (_, i) => [i % 2, T.cost + i * 0.6])]; // [1=服务器推, 出发时刻]
      const riders = R.map(() => place(K.root, bit({ color: C.msg, scale: 1.25 })));
      const hs = place(K.root, burst({ color: PAL.cyan, n: 24, spread: 2.2, up: 2 }), 11.6, Y + 4.0, -1.4);
      const nm = place(K.root, bit({ color: C.ok, scale: 1.1 })), lp = tag(K.root, 'Push, no need to ask', 'ok', 0.6, 4, Y + 2.6, 1.4), lu = tag(K.root, 'Your message, same line', 'info', 0.6, -6, Y + 2.2, 1.4);
      const hr = place(K.root, ring(0.9, { color: PAL.amber, w: 0.14, k: 2 }), 11.7, Y + 4.0, -0.85); hr.g.rotation.x = Math.PI / 2;
      const hl = tag(K.root, 'This server holds the line', 'warn', 0.62, 12.6, Y + 2.2, 2.4);
      return { w, cb, lw, T, R, riders, hs, nm, lp, lu, hr, hl };
    },
    update(s, lt, d, K) {
      const T = s.T, cam = camK(lt, [[0, [-5, 9, 28], [-1, 3.4, -0.5]], [T.snd, [0, 10, 27], [0, 3.4, -0.5]], [T.hold + 0.4, [8, 9, 19], [7.5, 4, -0.8]], [d, [8.6, 9, 18.4], [7.8, 4, -0.8]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.52, 0.24, 2.0);
      s.w.names.forEach((n) => n.show(1));
      s.cb.draw(eIO(P(lt, T.up, T.up + 1.3))).flow(lt * 0.9); s.hs.play(P(lt, T.up + 1.2, T.up + 2.1));
      s.lw.show(inn(lt, T.up + 1.2) * (1 - P(lt, T.hold - 0.2, T.hold + 0.2)));
      let got = 0, fl = 0, sent = 0;
      s.R.forEach(([dn, t0], i) => {
        const b = s.riders[i], u = (lt - t0) / 1.3;
        if (u < 0 || u > 1) { b.show(0); if (u > 1 && dn) { got++; fl = Math.max(fl, pulse(lt - t0 - 1.3, 0, 0.8, 0.1)); } return; }
        if (!dn) sent++;
        ride(b, s.cb, dn ? 1 - u : u, dn ? C.ok : C.msg, 0.9 * Math.min(eBack(P(u, 0, 0.12)), 1 - P(u, 0.92, 1)), 0.45, dn ? -0.5 : 0.6);
        if (dn) b.look(-30, 0);
      });
      const nk = P(lt, T.nw, T.push); s.nm.at(12.2, Y + lerp(13, 6.2, eIn(nk)), -1.4).face(-Math.PI / 2).tint(C.ok, 0.6).show(nk > 0 && nk < 1 ? 1 : 0);
      s.lp.show(pulse(lt, T.push + 0.2, T.snd - 0.1, 0.25)); s.lu.show(pulse(lt, T.snd + 0.1, T.cost + 0.2, 0.25));
      s.w.ph.state(false, Math.min(3, 1 + got), fl);
      setTower(s.w.tw, lt);
      const h = inn(lt, T.hold); s.hr.show(h * (1 + 0.12 * Math.sin(lt * 5))); s.hr.color(PAL.amber, 2 + Math.sin(lt * 5)); s.hl.show(inn(lt, T.hold + 0.3));
    },
    hud(s, lt, d, H) {
      H.card(690, 660, 530, { tag: 'WEBSOCKET', title: 'Either side can speak first', lines: [['Use encrypted wss in production', H.COL.mute]], color: H.COL.cyan, a: pulse(lt, s.T.snd + 0.6, s.T.hold + 0.1, 0.3), size: 24 });
    },
    cues: (K, s) => [[s.T.up, 'rise', 0.7], [s.T.nw + 0.4, 'drop', 0.5], ...s.R.map(([dn, t]) => [t + 1.3, dn ? 'pass' : 'packet', 0.35]), [s.T.hold, 'lock', 0.7]],
  },

  // ───────── 代价：连接层有了状态（新做） ─────────
  state: {
    mood: 'calm', stage: 'Cost · The connection layer has state', portrait: { view: { w: 1180 } },
    build(K) {
      const R = K.root, w = fleet(R);
      const cb = DEV.map((_, i) => cable(R, i, OWN[i]));
      const any = TX.map((x, t) => beam([devTop(2), [(DEV[2][0] + x) / 2, Y + 6.5, 3], [x, Y + 4.2, TZ + 1.6]], { color: PAL.lime, r: 0.05, k: 1.3 })); any.forEach((b) => R.add(b.g));
      const pk = TX.map(() => place(R, packet(C.msg, 0.6)));
      const la = tag(R, 'Stateless: any server works', 'ok', 0.66, 0, Y + 9.2, TZ);
      const hold = place(R, ring(2.6, { color: PAL.amber, w: 0.16, k: 2 }), 0, Y + 0.05, TZ);
      const msg = place(R, packet(C.wait, 0.7)), lm = tag(R, 'Message for you', 'warn', 0.58), boom = place(R, burst({ color: PAL.red, n: 16, size: 0.12, spread: 1.5, up: 1.3 })), no = tag(R, '✕ Server 1 lacks your line', 'bad', 0.62, -8, Y + 9.2, TZ);
      const lh = place(R, lighthouse(PAL.amber), 0, Y, 5.2), lhl = tag(R, 'Service discovery', 'warn', 0.6, 0, Y - 0.1, 7.2);
      const hint = [1, 3, 4].map((i) => { const b = beam([[0, Y + 3.6, 5.2], [DEV[i][0] / 2, Y + 5.6, (DEV[i][1] + 5.2) / 2 + 1], devTop(i)], { color: PAL.amber, r: 0.05, k: 1.6, dash: 20 }); R.add(b.g); return b; });
      const tb = place(R, silo({ r: 1.3, h: 2.6, color: PAL.pink }), 9.3, Y, 0.6), tbl = tag(R, 'Connection map', 'ext', 0.6, 9.3, Y - 0.1, 2.8);
      const rec = TX.map(() => place(R, packet(PAL.pink, 0.45)));
      const T = { any: K.say('any server could take the request', -0.9), mine: K.say('But your long-lived connection', -0.1), only: K.say('held only by server two', -0.1), no: K.say('No other machine can touch it', -0.4), disc: K.say('Service discovery', -0.2), rec: K.say('recommends a server', -0.3), tab: K.say('A connection map', -0.1), who: K.say('connection map records', -0.2) };
      return { w, cb, any, pk, la, hold, msg, lm, boom, no, lh, lhl, hint, tb, tbl, rec, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [-4, 16, 36], [0, 2.2, 1]], [T.mine, [-3, 16, 35], [-0.5, 2.4, 1]], [T.no + 0.4, [-6, 14, 30], [-3, 2.8, 0]], [T.disc + 0.4, [-3, 17, 37], [0.5, 2, 1.5]], [d, [2, 17, 37], [1.5, 2, 1.5]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.26, 1.8);
      w.tick(lt);
      // 无状态：三台随便给
      const off = 1 - P(lt, T.mine - 0.3, T.mine + 0.1);
      s.any.forEach((b, t) => { const t0 = T.any + t * 0.4; b.draw(eOut(P(lt, t0, t0 + 0.7))).flow(lt).alpha(0.7 * off); const u = P(lt, t0, t0 + 0.9); s.pk[t].at(on(b, eIO(u))).show(u > 0 && u < 1 ? off : 0); w.tw[t].load(0.8 + 0.9 * pulse(lt, t0 + 0.8, t0 + 1.8, 0.2)); });
      s.la.show(inn(lt, T.any + 0.4) * off);
      // 长连接只在二号：其他设备的线等服务发现推荐后才接上
      s.cb.forEach((b, i) => { const t0 = i === 2 ? -9 : T.rec + i * 0.25; b.draw(eOut(P(lt, t0, t0 + 0.9))).flow(lt * 0.8).alpha(i === 2 ? lerp(1, 0.25, pulse(lt, T.any - 0.6, T.mine, 0.4)) : 1).color(PAL.cyan, i === 2 ? 1.8 + pulse(lt, T.mine, T.no, 0.3) : 1.6); });
      s.hold.show(pulse(lt, T.mine + 0.3, T.disc, 0.3) * (1 + 0.04 * Math.sin(lt * 5)));
      // 给你的消息落到一号：没有线，掉下去
      const m0 = T.no - 0.6, f = P(lt, m0, m0 + 0.7), j = P(lt, m0 + 0.9, m0 + 1.7);
      const mp = j > 0 ? arc([-8, Y + 4.2, TZ + 1.8], [-7, Y + 0.4, 3], j, 2) : [-8, Y + lerp(13, 4.2, eIn(f)), TZ + 1.8];
      s.msg.at(mp).tint(j > 0.2 ? C.bad : C.wait).show(f > 0 && j < 1 ? 1 : 0); s.lm.g.position.set(mp[0], mp[1] + 1.2, mp[2]); s.lm.show(f > 0 && j < 0.4 ? 1 : 0);
      s.boom.at(-7, Y + 0.4, 3).play(P(lt, m0 + 1.65, m0 + 2.4)); s.no.show(pulse(lt, m0 + 1.0, T.disc + 0.6, 0.3)); w.tw[0].hot(pulse(lt, m0 + 0.9, T.disc, 0.3) * 0.6);
      // 服务发现 + 连接表
      const lk = eBack(P(lt, T.disc, T.disc + 0.6)); s.lh.show(lk); s.lh.spin(lt); s.lh.glow(pulse(lt, T.rec, T.tab, 0.3)); s.lhl.show(inn(lt, T.disc + 0.3));
      s.hint.forEach((b, i) => b.draw(eOut(P(lt, T.rec - 0.5 + i * 0.2, T.rec + 0.3 + i * 0.2))).flow(lt * 1.2).alpha(1 - P(lt, T.tab - 0.2, T.tab + 0.3)));
      const tk = eBack(P(lt, T.tab, T.tab + 0.6)); s.tb.g.visible = tk > 0.01; s.tb.g.scale.setScalar(Math.max(0.001, tk)); s.tbl.show(inn(lt, T.tab + 0.3));
      s.rec.forEach((p, t) => { const t0 = T.who + t * 0.3, u = P(lt, t0, t0 + 0.8); p.at(arc([TX[t], Y + 4.2, TZ + 1.8], [9.3, Y + 2.8, 0.6], eIO(u), 2)).show(u > 0 && u < 1 ? 1 : 0); });
      s.tb.fill(0.15 + 0.5 * P(lt, T.who + 0.8, T.who + 1.6)).color(PAL.pink, 2.4);
      [['Alice', 0, T.rec + 0.9], ['Bob', 3, T.rec + 1.2], ['Carol', 4, T.rec + 1.5], ['You', 2, 0.3]].forEach(([n, i, t]) => { w.dl[i].set(n).show(inn(lt, t)); }); w.dl[1].show(0);
    },
    hud(s, lt, d, H) {
      H.card(1420, 205, 440, { tag: 'CONNECTION MAP', title: 'Who is connected where', lines: [['You → Server 2', H.COL.cyan], ['Alice → Server 1', H.COL.ink], ['Bob → Server 2', H.COL.ink], ['Carol → Server 3', H.COL.ink]], color: H.COL.pink, a: Math.min(inn(lt, s.T.who + 0.4), fadeOut(lt, d)), size: 25 });
    },
    cues: (K, s) => [...[0, 1, 2].map((t) => [s.T.any + t * 0.4 + 0.8, 'pass', 0.4]), [s.T.mine + 0.3, 'lock', 0.6], [s.T.no + 0.1, 'drop', 0.5], [s.T.no + 1.0, 'deny', 0.6], [s.T.disc, 'rise', 0.5], [s.T.rec + 0.9, 'chime', 0.5], [s.T.tab, 'rise', 0.4], [s.T.who + 0.8, 'clink', 0.5]],
  },

  // ───────── 下线：先排空连接（新做） ─────────
  drain: {
    mood: 'action', stage: 'Shutdown · Drain first, then power off', portrait: { view: { w: 1060 } },
    build(K) {
      const R = K.root, w = fleet(R);
      const cb = DEV.map((_, i) => cable(R, i, OWN[i])), NEW = { 1: 0, 2: 0, 3: 2 };
      const nu = Object.entries(NEW).map(([i, t]) => ({ i: +i, t, b: cable(R, +i, t, PAL.lime) }));
      const boom = [1, 2, 3].map((i) => place(R, burst({ color: PAL.red, n: 20, spread: 1.8, up: 1.6, seed: i }), ...on(cb[i], 0.5)));
      const what = tag(R, 'If you just shut it down…', 'bad', 0.7, 0, Y + 9.4, TZ), st = tag(R, '', 'warn', 0.66, 0, Y + 9.4, TZ);
      const rg = place(R, ring(2.6, { color: PAL.amber, w: 0.16, k: 2 }), 0, Y + 0.05, TZ);
      const nb = place(R, bit({ color: C.msg, scale: 1.2 })), nl = tag(R, 'New connection', 'info', 0.58);
      const T = { kill: K.say('Shut it down directly', -0.1), all: K.say('everyone drops at once', -0.2), dr: K.say('The right way is to drain it first', -0.4), mark: K.say('Mark it', -0.2), nonew: K.say('takes no new connections', -0.5), mv: K.say('Move the existing ones', -0.4), emp: K.say('Once it\'s empty', -0.1), off: K.say('shut it down', -0.1) };
      const tm = [0, 1, 2].map((k) => T.mv + k * 0.6);
      return { w, cb, nu, boom, what, st, rg, nb, nl, T, tm };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [3, 17, 37], [0.5, 2.2, 1]], [T.kill, [1, 15, 33], [0, 2.6, 0.5]], [T.dr + 0.5, [0, 15, 34], [0, 2.6, 0.5]], [d, [-4, 16, 35], [0, 2.4, 0.8]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.26, 1.8);
      w.tick(lt); w.dl.forEach((l) => l.show(0));
      // 反面演示：直接关机，三条线同时断；然后倒带
      const dead = lt > T.kill && lt < T.dr, bad = pulse(lt, T.kill, T.dr + 0.2, 0.2);
      K.fx.mood(0xff2244, 0.35 * bad); K.cam.shake(0.25 * pulse(lt, T.all, T.all + 0.8, 0.12)); K.fx.flash(0.6, 0.8, 1, 0.22 * pulse(lt, T.dr - 0.05, T.dr + 0.4, 0.12));
      s.what.show(bad); s.boom.forEach((b) => b.play(lt < T.dr ? P(lt, T.all, T.all + 1.0) : 0));
      // 分批重连
      const left = 3 - s.tm.filter((t) => lt > t + 0.5).length, gone = P(lt, T.off + 0.1, T.off + 0.9);
      s.cb.forEach((b, i) => { const k = [1, 2, 3].indexOf(i), cut = dead && k >= 0 ? 1 - P(lt, T.all, T.all + 0.25) : 1, mv = k < 0 ? 1 : 1 - P(lt, s.tm[k], s.tm[k] + 0.4); b.draw(1).flow(lt * 0.8).alpha(cut * mv).color(dead && k >= 0 ? PAL.red : PAL.cyan, 1.7); });
      s.nu.forEach(({ i, b }, k) => { b.draw(eOut(P(lt, s.tm[k] + 0.3, s.tm[k] + 1.0))).flow(lt * 0.8); if (lt > s.tm[k]) w.dv[i].state(lt < s.tm[k] + 0.8, 2, pulse(lt, s.tm[k] + 0.8, s.tm[k] + 1.6, 0.15)); });
      if (dead && lt > T.all) [1, 2, 3].forEach((i) => { w.dv[i].state(true, 0); w.dl[i].set('Offline'); restyle(w.dl[i], 'bad').show(inn(lt, T.all + 0.1, 0.2)); });
      // 标记 + 新连接绕走
      const mk = inn(lt, T.mark);
      s.st.set(gone > 0.3 ? 'Offline' : left > 0 ? `Draining · ${left} left` : '0 connections · safe to stop'); restyle(s.st, gone > 0.3 ? 'info' : left > 0 ? 'warn' : 'ok'); s.st.show(mk);
      s.rg.show(mk * (1 - gone)); s.rg.color(left > 0 ? PAL.amber : PAL.lime, 2 + Math.sin(lt * 5) * 0.6);
      const n0 = T.nonew - 0.5, k1 = P(lt, n0, n0 + 0.8), k2 = P(lt, n0 + 0.9, n0 + 1.9);
      const np = k2 > 0 ? arc([0, Y, -0.5], [7.5, Y, -2], eIO(k2), 2) : mix([0, Y, 7], [0, Y, -0.5], eIO(k1)); s.nb.at(np[0], np[1] + (k2 > 0 ? 0 : hop((k1 * 3) % 1) * 0.4), np[2]).face(k2 > 0 ? 2.2 : Math.PI).tint(k2 >= 1 ? C.ok : C.msg, 0.4).show(inn(lt, n0 - 0.2) * (1 - P(lt, n0 + 2.5, n0 + 2.9)));
      s.nl.set(k2 > 0 ? 'To Server 3' : 'New connection'); s.nl.g.position.set(np[0], np[1] + 2.3, np[2]); s.nl.show(inn(lt, n0 - 0.2) * (1 - P(lt, n0 + 2.2, n0 + 2.5)));
      const dk = Math.max(dead ? 1 : 0, gone); w.tw[1].load(0.8 * (1 - dk) - 0.14 * dk).hot(dead ? 1 : 0); if (gone > 0.3) setGlow(w.tw[1].band.material, 0x55587a, 0.6);
    },
    hud(s, lt, d, H) {
      const c = (t, h) => (lt > t ? h : H.COL.dim), T = s.T;
      H.card(1390, 205, 470, { tag: 'DRAINING', title: 'Three steps to shut down', lines: [['1  Mark it: no new connections', c(T.mark, H.COL.amber)], ['2  Reconnect others in batches', c(T.mv, H.COL.cyan)], ['3  Once empty, shut down', c(T.off, H.COL.lime)]], color: H.COL.amber, a: Math.min(inn(lt, T.nonew + 1.4), fadeOut(lt, d)), size: 25 });
    },
    cues: (K, s) => [[s.T.all, 'impact', 0.8], [s.T.dr, 'rewind', 0.7], [s.T.mark, 'lock', 0.6], [s.T.nonew + 0.4, 'deny', 0.4], [s.T.nonew + 1.4, 'pass', 0.5], ...s.tm.map((t) => [t + 0.8, 'packet', 0.5]), [s.T.off + 0.2, 'reset', 0.6]],
  },

  // ───────── 跨机器投递：查表转发 / 发布订阅（新做，频道信标来自 ch17） ─────────
  cross: {
    mood: 'action', stage: 'Across servers · Publish-subscribe', portrait: { view: { w: 1020 } },
    build(K) {
      const R = K.root, w = fleet(R), cb = DEV.map((_, i) => cable(R, i, OWN[i]));
      const tb = place(R, silo({ r: 1.2, h: 2.4, color: PAL.pink }), -3.8, Y, 3.4), tbl = tag(R, 'Map: Bob → Server 2', 'ext', 0.58, -3.8, Y + 3.7, 3.4);
      const m = numPkt(R, 'To Bob', C.msg, 0.65), q = place(R, packet(PAL.pink, 0.45));
      const none = tag(R, '✕ Server 1 lacks Bob\'s line', 'bad', 0.62, -8, Y + 9.2, TZ);
      const CP = [0, Y, 6.2], top = [CP[0], Y + 2.8, CP[2]];
      const ch = place(R, channelPost(), ...CP), chl = tag(R, 'Channel: Alice', 'ext', 0.64, CP[0], Y - 0.1, CP[2] + 2);
      const pub = beam([[-7.4, Y + 3, TZ + 1.8], [-4.5, Y + 4.6, 1.5], top], { color: PAL.amber, r: 0.07, k: 1.8 });
      const subs = [1, 2].map((t) => beam([top, [(CP[0] + TX[t]) / 2 + 1.2, Y + 4.6, 1.5], [TX[t] + 0.6, Y + 3, TZ + 1.8]], { color: PAL.pink, r: 0.07, k: 1.8 })); R.add(pub.g, ...subs.map((b) => b.g));
      const subl = [1, 2].map((t) => tag(R, 'Subscribe', 'ext', 0.52, (CP[0] + TX[t]) / 2 + 1.2, Y + 5.2, 1.5));
      const pA = place(R, packet(PAL.amber, 0.65)), pS = [0, 1].map(() => place(R, packet(PAL.amber, 0.55))), pD = [1, 3, 4].map(() => place(R, packet(PAL.amber, 0.5)));
      const halos = [1, 3, 4].map((i) => place(R, ring(1.7, { color: PAL.amber, w: 0.12, k: 2 }), DEV[i][0], Y - 0.55, DEV[i][1]));
      const T = { a: K.say('Alice is on server one', -0.2), b: K.say('Bob on server two', -0.2), none: K.say('Server one doesn\'t hold', -0.2), look: K.say('check the connection map', -0.3), fwd: K.say('forward to server two', -0.1), many: K.say('What about one to many', -0.1), mv: K.say('Alice\'s location changes', -0.2), sp: K.say('her friends are spread', -0.2), ps: K.say('Use publish-subscribe', -0.2), ch: K.say('Everyone gets a channel', -0.2), sub: K.say('Friends\' servers subscribe', 0.3), pub: K.say('Alice publishes once', -0.4), all: K.say('every server receives it', -0.3) };
      const tR = Math.max(T.pub + 1.7, T.all);
      return { w, cb, tb, tbl, m, q, none, ch, chl, pub, subs, subl, pA, pS, pD, halos, T, tR };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [-6, 16, 35], [-1, 2.2, 1]], [T.look + 0.4, [-4, 13.5, 29], [-1.5, 2.6, 0.5]], [T.many + 0.8, [2, 18, 38], [0.5, 1.8, 1.5]], [T.ps + 0.6, [2, 15, 33], [0.5, 2.2, 1.5]], [d, [3, 16, 35], [1, 2, 1.5]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.26, 1.8);
      w.tick(lt); s.cb.forEach((b) => b.draw(1).flow(lt * 0.8).alpha(1).color(PAL.cyan, 1.6));
      const two = lt > T.many;
      w.dl[0].set('Alice').show(inn(lt, 0.3)); w.dl[3].set(two ? 'Bob · friend' : 'Bob').show(inn(lt, 0.3)); [1, 4].forEach((i) => w.dl[i].set('Friend').show(inn(lt, T.sp))); w.dl[2].show(0);
      // ① 一对一：甲 → 一号 → 查表 → 二号 → 乙
      const u1 = P(lt, T.a, T.a + 1.4), at1 = on(s.cb[0], 1), tF = Math.max(T.fwd, T.look + 1.3), f = P(lt, tF, tF + 0.8), dn = P(lt, tF + 0.8, tF + 1.7);
      if (lt < T.a || dn >= 1) s.m.hide();
      else s.m.at(u1 < 1 ? on(s.cb[0], eIO(u1)) : f <= 0 ? at1 : f < 1 ? arc(at1, on(s.cb[3], 1), eIO(f), 1.6) : on(s.cb[3], 1 - eIO(dn)), 1, f > 0 ? C.ok : C.msg);
      s.none.show(pulse(lt, T.none, T.look + 0.4, 0.3)); w.tw[0].hot(0.5 * pulse(lt, T.none, T.look + 0.3, 0.3));
      const tk = inn(lt, 0.2) * (1 - P(lt, T.many, T.many + 0.5)), a = [-7.4, Y + 3, TZ + 1.8], b = [-3.8, Y + 2.8, 3.4]; s.tb.g.visible = tk > 0.01; s.tb.g.scale.setScalar(Math.max(0.001, tk)); s.tb.fill(0.6).color(PAL.pink, 2.2 + 2 * pulse(lt, T.look + 0.5, T.look + 1.2, 0.2));
      const lq = P(lt, T.look, T.look + 1.2); s.q.at(lq < 0.5 ? arc(a, b, eIO(lq * 2), 1.5) : arc(b, a, eIO(lq * 2 - 1), 1.5)).show(lq > 0 && lq < 1 ? 1 : 0); s.tbl.show(pulse(lt, T.look + 0.5, T.many, 0.3));
      // ② 一对多：甲的频道
      s.halos.forEach((h, k) => h.show(pulse(lt, T.sp + k * 0.2, T.ps + 0.6, 0.3) * (1 + 0.05 * Math.sin(lt * 5))));
      const hopA = hop(P(lt, T.mv, T.mv + 0.6)); w.dv[0].g.position.x = DEV[0][0] + Math.sin(P(lt, T.mv, T.mv + 1.2) * Math.PI) * 0.8; w.dv[0].g.position.y = Y - 0.6 + hopA * 0.5;
      s.ch.show(eBack(P(lt, T.ps, T.ps + 0.6))).glow(0.5 + 0.5 * pulse(lt, T.pub + 1.5, T.pub + 2.6, 0.2)).wave(P(lt, s.tR - 0.2, s.tR + 0.8)); s.chl.show(inn(lt, T.ch));
      s.subs.forEach((bm, k) => bm.draw(eOut(P(lt, T.sub + k * 0.3, T.sub + 0.9 + k * 0.3))).flow(lt)); s.subl.forEach((l, k) => l.show(pulse(lt, T.sub + 0.7 + k * 0.3, T.pub + 0.6, 0.3)));
      s.pub.draw(eOut(P(lt, T.pub, T.pub + 0.9))).flow(lt);
      const p1 = P(lt, T.pub, T.pub + 0.8), p2 = P(lt, T.pub + 0.8, T.pub + 1.6);
      s.pA.at(p1 < 1 ? on(s.cb[0], eIO(p1)) : on(s.pub, eIO(p2))).show(p1 > 0 && p2 < 1 ? 1 : 0);
      s.pS.forEach((p, k) => { const u = P(lt, s.tR, s.tR + 0.8); p.at(on(s.subs[k], eIO(u))).show(u > 0 && u < 1 ? 1 : 0); });
      s.pD.forEach((p, k) => { const i = [1, 3, 4][k], u = P(lt, s.tR + 0.8, s.tR + 1.7); p.at(on(s.cb[i], 1 - eIO(u))).show(u > 0 && u < 1 ? 1 : 0); w.dv[i].state(false, lt > s.tR + 1.7 ? 3 : 2, pulse(lt, s.tR + 1.6, s.tR + 2.8, 0.15)); });
      if (lt > tF + 1.6 && lt < T.many + 1) w.dv[3].state(false, 3, pulse(lt, tF + 1.6, tF + 2.6, 0.15));
      s.tF = tF;
    },
    hud(s, lt, d, H) {
      const T = s.T;
      H.card(1400, 205, 460, { tag: 'ONE TO ONE', title: 'Look up, then forward', lines: [['One message, one destination', H.COL.mute]], color: H.COL.cyan, a: pulse(lt, T.look + 0.4, T.many + 0.2, 0.3), size: 24 });
      H.card(1400, 205, 460, { tag: 'PUB / SUB', title: 'Listeners can be anyone', lines: [['Alice publishes to her channel', H.COL.amber], ['Friends\' servers subscribe', H.COL.pink]], color: H.COL.pink, a: pulse(lt, T.ch + 0.3, T.all + 0.4, 0.3), size: 24 });
    },
    cues: (K, s) => [[s.T.a, 'packet', 0.5], [s.T.none, 'deny', 0.6], [s.T.look + 0.6, 'select', 0.6], [s.T.look + 1.4, 'whoosh', 0.4], [s.T.look + 3.0, 'pass', 0.6], [s.T.mv, 'jump', 0.4], [s.T.ps, 'rise', 0.6], [s.T.sub + 0.8, 'clink', 0.5], [s.T.pub, 'packet', 0.5], [s.tR, 'chime', 0.6], [s.tR + 1.7, 'pass', 0.6]],
  },

  // ───────── 首领：断线（新做） ─────────
  lost: {
    mood: 'action', stage: 'Problem · Dropped connection', portrait: { view: { w: 1080 } },
    build(K) {
      const R = K.root, w = fleet(R), cb = DEV.map((_, i) => (i === 3 ? cable(R, 3, 1, PAL.cyan, true) : cable(R, i, OWN[i])));
      const CUT = 0.56, el = place(R, elevator(), DEV[3][0], Y - 0.6, DEV[3][1] - 0.1), sig = tag(R, 'In an elevator · no signal', 'bad', 0.62, DEV[3][0], Y + 5.4, DEV[3][1]);
      const CP = [-2, Y, 5.4], top = [CP[0], Y + 2.8, CP[2]], ch = place(R, channelPost(), ...CP), chl = tag(R, 'Channel: forwards, no storage', 'ext', 0.6, CP[0], Y - 0.1, CP[2] + 2);
      const sub = beam([top, [-1.2, Y + 4.6, 1], [-0.4, Y + 3, TZ + 1.8]], { color: PAL.pink, r: 0.07, k: 1.8 }); R.add(sub.g);
      const brk = place(R, burst({ color: PAL.red, n: 30, spread: 2.2, up: 2 }), ...on(cb[3], CUT));
      el.g.scale.setScalar(0.86);
      const ms = [7, 8, 9].map((n) => numPkt(R, String(n), PAL.amber, 0.6)), gaps = tag(R, '', 'bad', 0.62, DEV[3][0], Y + 5.4, DEV[3][1]);
      const T = { el: K.say('Bob\'s phone enters an elevator', -0.2), cut: K.say('the line goes dead', -0.2), nos: K.say('Pub/sub only forwards', -0.2), three: K.say('Three messages are pushed', -0.6), none: K.say('no one to catch them', -0.2), drop: K.say('they\'re gone', -0.2), back: K.say('When Bob reconnects', -0.2), gone: K.say('they never show up', -0.4), nm: K.say('Phones drop all the time', -0.1), mem: K.say('An open channel', -0.3) };
      const tm = [0, 1, 2].map((i) => T.three - 0.5 + i * 0.4); // 从频道出发的时刻
      return { w, cb, CUT, el, sig, ch, chl, sub, brk, ms, gaps, T, tm };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, down = lt > T.cut && lt < T.back + 0.7;
      const cam = camK(lt, [[0, [2, 15, 34], [2, 2.2, 2]], [T.el + 0.6, [-1, 12, 31], [2.8, 2.2, 3]], [T.nos + 0.5, [-3, 12, 30], [2.2, 2.4, 2.5]], [T.drop + 0.6, [-3, 11.5, 28], [2.6, 2.2, 3]], [T.gone + 0.6, [-2, 12, 29], [3.4, 2.4, 3.5]], [T.mem + 0.6, [0, 14, 33], [3, 2.4, 2]], [d, [1, 14.5, 34], [3, 2.4, 2]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.26, 1.8); K.fx.mood(0xff2244, 0.3 + 0.2 * pulse(lt, T.cut, T.back, 0.5));
      K.cam.shake(0.3 * pulse(lt, T.cut, T.cut + 0.8, 0.12));
      w.tick(lt); w.dl.forEach((l) => l.show(0)); w.dl[3].set('Bob').show((1 - P(lt, T.cut, T.cut + 0.2)) * inn(lt, 0.3)); w.dl[3].g.position.y = Y + 5.4;
      s.cb.forEach((b) => b.draw(1).flow(lt * 0.8).alpha(1).color(PAL.cyan, 1.5));
      s.cb[3].draw(lt < T.cut ? 1 : lt < T.back ? lerp(1, s.CUT, eOut(P(lt, T.cut, T.cut + 0.3))) : lerp(s.CUT, 1, eIO(P(lt, T.back, T.back + 0.8)))).color(down ? PAL.red : lt > T.back ? PAL.lime : PAL.cyan, 1.9);
      s.brk.play(P(lt, T.cut, T.cut + 1.0));
      s.el.close(eIO(P(lt, T.el + 0.4, T.cut + 0.1)) * (1 - eIO(P(lt, T.back - 0.5, T.back + 0.2))));
      s.sig.show(pulse(lt, T.cut + 0.2, T.back, 0.25));
      s.ch.show(1).glow(0.4 + 0.6 * pulse(lt, T.nos, T.drop, 0.3)).wave(P(lt, s.tm[0] - 0.1, s.tm[0] + 0.9)); s.chl.show(inn(lt, T.nos)); s.sub.draw(1).flow(lt);
      // 7、8、9：频道 → 二号 → 断口 → 掉进云海
      s.ms.forEach((m, i) => {
        const t0 = s.tm[i], a = P(lt, t0, t0 + 0.6), b = P(lt, t0 + 0.6, t0 + 1.3), f = P(lt, t0 + 1.3, t0 + 2.1), e = on(s.cb[3], s.CUT), gone = P(lt, T.gone, T.gone + 0.6);
        if (a <= 0 || gone >= 1) return m.hide();
        m.at(a < 1 ? on(s.sub, eIO(a)) : b < 1 ? on(s.cb[3], s.CUT * eIO(b)) : [lerp(e[0], 0.9 + i * 1.5, f), lerp(e[1], Y + 0.35, f * f), lerp(e[2], 5.2 + i * 0.3, f)], 1 - gone, f > 0 ? PAL.red : PAL.amber);
      });
      const bk = lt > T.back + 0.7; w.dv[3].state(down, 2); s.gaps.set('Stuck at 6, missing 7, 8, 9').show(inn(lt, T.back + 0.9));
      if (bk) w.dv[3].screen(0x4a2440, 1);
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d);
      H.card(1330, 205, 530, { tag: 'FIRE AND FORGET', title: 'Pushed once, then gone', lines: [['The bus stores nothing', H.COL.ink], ['Missed ones never come back', H.COL.red]], color: H.COL.red, a: pulse(lt, T.gone, T.mem + 0.1, 0.3), size: 24 });
      H.card(1330, 205, 530, { tag: 'REMEMBER', title: 'Open channel ≠ reliable', lines: [['Design for dropped connections', H.COL.amber]], color: H.COL.amber, a: Math.min(inn(lt, T.mem + 0.2), o), size: 24 });
    },
    cues: (K, s) => [[s.T.el + 0.5, 'lock', 0.5], [s.T.cut, 'impact', 0.8], ...s.tm.map((t) => [t, 'packet', 0.45]), ...s.tm.map((t) => [t + 1.4, 'deny', 0.4]), [s.T.back, 'rise', 0.6], [s.T.gone + 0.3, 'reset', 0.5]],
  },

  // ───────── 反击：先存再推，按游标补拉（ch12 sync） ─────────
  sync: {
    mood: 'action', stage: 'Solution · Store first, then push',
    build(K) {
      const R = K.root;
      place(R, island({ r: 8.5, seed: 61, top: USR }), 0, 0, 8); place(R, island({ r: 13, seed: 62, tiles: true }), 0, -0.6, -9);
      const ph = place(R, chatPhone({ s: 1.1 }), 4.2, Y, 8.8), lp = place(R, laptop({ s: 1.15 }), -4.2, Y, 8.8); ph.g.rotation.y = -0.2; lp.g.rotation.y = 0.2;
      const tw = place(R, tower({ w: 3.2, d: 3.2, h: 6.4, color: 0x33437e, seed: 151 }), -11, Y - 0.6, -9);
      const XS = (i) => -6.2 + i * 2.9;
      const plat = mesh(new RoundedBoxGeometry(18.6, 0.5, 3, 3, 0.15), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); plat.position.set(1.05, Y - 0.35, -9); R.add(plat);
      const blocks = [4, 5, 6, 7, 8, 9].map((id, i) => ({ id, x: XS(i), b: place(R, block(PAL.cyan), XS(i), Y - 0.1, -9), l: tag(R, String(id), 'info', 0.6, XS(i), Y + 1.6, -9, MONO) })); blocks.forEach((o) => { o.l.L.bg = null; });
      const stL = tag(R, 'Storage · every message', 'ext', 0.6, -2.6, Y + 0.1, -6.2);
      const arrow = (col) => { const g = new THREE.Group(), c = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.2, 4), glowMat(col, 1.5)); c.rotation.x = Math.PI; g.add(c); g.add(halo(col, 2.2, 0.6)); R.add(g); return g; };
      const cur = [arrow(PAL.indigo), arrow(PAL.cyan)], cl = [tag(R, '', 'info', 0.6, -4.2, Y + 4.0, 8.8), tag(R, '', 'info', 0.6, 4.2, Y + 5.0, 8.8)];
      const wsL = beam([[-10.2, Y + 4, -7.4], [-8.4, Y + 5.4, 1], [-4.4, Y + 2.4, 8.2]], { color: PAL.cyan, r: 0.08, k: 1.8 });
      const wsP = beam([[-9.6, Y + 3.6, -7.4], [-0.5, Y + 5.2, 1.4], [4.0, Y + 2.8, 8.4]], { color: PAL.cyan, r: 0.08, k: 1.8 }); R.add(wsL.g, wsP.g);
      const off = tag(R, 'Offline', 'bad', 0.62, 4.2, Y - 0.2, 11.2);
      const fall = [0, 1, 2].map(() => place(R, bit({ color: C.msg, scale: 0.8 }))), wr = [0, 1, 2].map(() => place(R, packet(PAL.pink, 0.5))), toL = [0, 1, 2].map(() => place(R, packet(PAL.cyan, 0.45))), toP = [0, 1, 2].map(() => place(R, packet(PAL.cyan, 0.45)));
      const fill = [7, 8, 9].map((n) => numPkt(R, String(n), PAL.lime, 0.5)), q = numPkt(R, 'Cursor = 6', PAL.cyan, 0.5), dup = numPkt(R, '9', PAL.amber, 0.5), dl = tag(R, 'Already have 9, drop it', 'warn', 0.6, 8.6, Y + 2.6, 8.8);
      const T = { st: K.say('Write the message to storage', -0.4), ps: K.say('only then push it', -0.1), still: K.say('If the push fails', 0), cur: K.say('Each device keeps a cursor', -0.2), back: K.say('On reconnect', -0.2), rep: K.say('the phone reports its cursor', -0.2), fill: K.say('The server sends it', -0.1), dup: K.say('Push and catch-up may', 0), dd: K.say('deduplicate by message ID', -0.5), adv: K.say('The cursor only moves', -0.2) };
      const tA = [0, 1, 2].map((i) => T.st + i * 0.35), tP = [0, 1, 2].map((i) => T.ps + 0.2 + i * 0.3), tG = [0, 1, 2].map((i) => Math.max(T.fill, T.rep + 1.3) + 0.9 + i * 0.4);
      return { ph, lp, tw, blocks, stL, cur, cl, wsL, wsP, off, fall, wr, toL, toP, fill, q, dup, dl, T, tA, tP, tG, XS };
    },
    update(s, lt, d, K) {
      const T = s.T, XS = s.XS, p = eIO(P(lt, 0, d)), down = lt < T.back + 0.5;
      K.fx.mood(0xff2244, 0.35 * (1 - P(lt, s.tG[0], s.tG[2])));
      K.cam.set([lerp(-3, 3, p), lerp(15.5, 15, p), lerp(30, 29, p)], [lerp(0.6, 1.8, p), 2.4, -1], 42); K.fx.dof(0.5, 0.28, 1.6);
      setTower(s.tw, lt); s.stL.show(1);
      // ① 先写存储，② 再推送：电脑收到，手机的线断着，推到断口就掉
      let lpN = 6, phN = 6, fL = 0, fP = 0;
      s.fall.forEach((b, i) => { const k = P(lt, s.tA[i] - 0.5, s.tA[i]); b.at(-11, Y + 6.4 + lerp(8, 0, eIn(k)), -9).face(0).tint(C.msg, 0.5).show(k > 0 && k < 1 ? 1 : 0); });
      s.wr.forEach((x, i) => { const u = P(lt, s.tA[i], s.tA[i] + 0.6); x.at(arc([-9.4, Y + 3.4, -8.2], [XS(3 + i), Y + 1.0, -9], eIO(u), 2)).show(u > 0 && u < 1 ? 1 : 0); });
      s.toL.forEach((x, i) => { const u = P(lt, s.tP[i], s.tP[i] + 0.9); x.at(on(s.wsL, eIO(u))).show(u > 0 && u < 1 ? 1 : 0); if (u >= 1) lpN = 7 + i; fL = Math.max(fL, pulse(lt, s.tP[i] + 0.85, s.tP[i] + 1.6, 0.1)); });
      s.toP.forEach((x, i) => { const u = P(lt, s.tP[i], s.tP[i] + 0.6), f = P(lt, s.tP[i] + 0.6, s.tP[i] + 1.4), e = on(s.wsP, 0.45); x.at(f > 0 ? [e[0] + f, e[1] - f * f * 9, e[2]] : on(s.wsP, 0.45 * eIO(u))).tint(f > 0 ? PAL.red : PAL.cyan).show(u > 0 && f < 1 ? 1 : 0); });
      const gl = pulse(lt, T.still, T.still + 1.6, 0.2);
      s.blocks.forEach((o) => { const nw = o.id > 6, t = nw ? s.tA[o.id - 7] + 0.55 : -9; o.b.tint(nw ? PAL.lime : PAL.cyan, 0.22 + 0.45 * gl * (nw ? 1 : 0.3)).show(nw ? eBack(P(lt, t, t + 0.4)) : 1); o.l.show(nw ? inn(lt, t) : 1); });
      // ③ 重连 → 报游标 → 补 7、8、9
      s.wsL.flow(lt).draw(1); s.wsP.flow(lt).draw(lt < T.back ? 0.45 : lerp(0.45, 1, eIO(P(lt, T.back, T.back + 0.7)))).color(lt < T.back ? PAL.red : PAL.lime, 1.8);
      const uq = P(lt, T.rep, T.rep + 1.1); if (uq > 0 && uq < 1) s.q.at(on(s.wsP, 1 - eIO(uq)), 1, PAL.cyan); else s.q.hide();
      s.fill.forEach((m, i) => { const t = s.tG[i], u = P(lt, t - 0.9, t); if (u > 0 && u < 1) m.at(arc([XS(3 + i), Y + 1.2, -9], [4.2, Y + 1.8, 8.8], eIO(u), 4.5), 1, PAL.lime); else m.hide(); if (u >= 1) phN = 7 + i; fP = Math.max(fP, pulse(lt, t - 0.05, t + 0.6, 0.1)); });
      // ④ 重复的 9：丢弃
      const u2 = P(lt, T.dup + 0.2, T.dup + 1.3), b2 = P(lt, T.dup + 1.3, T.dup + 2.1); if (u2 > 0 && b2 < 1) s.dup.at(b2 > 0 ? arc([4.0, Y + 2.8, 8.6], [9, Y - 1, 10], b2, 1.5) : on(s.wsP, eIO(u2)), 1, b2 > 0 ? PAL.steel : PAL.amber); else s.dup.hide();
      s.dl.show(pulse(lt, T.dup + 1.3, T.adv + 1.2, 0.25));
      // 游标
      const cA = inn(lt, T.cur), em = pulse(lt, T.cur, T.back, 0.3) + pulse(lt, T.adv, d, 0.3);
      s.cur[0].position.set(XS(lpN - 4) - 0.5, Y + 3.0 + Math.sin(lt * 3) * 0.12, -9); s.cur[1].position.set(XS(phN - 4) + 0.5, Y + 3.0 + Math.sin(lt * 3 + 1) * 0.12, -9); s.cur.forEach((c) => { c.visible = cA > 0.02; c.scale.setScalar(Math.max(0.01, cA)); });
      [[lpN, 'Laptop'], [phN, 'Phone']].forEach(([n, t], i) => { s.cl[i].set(`${t} · cursor ${n}`); restyle(s.cl[i], n === 9 ? 'ok' : 'warn').show(cA); s.cl[i].L.px = Math.round((0.6 + 0.08 * em) * 40); });
      s.lp.state(false, lpN > 6 ? 3 : 2, fL); s.ph.state(down, phN > 6 ? 3 : 2, fP); s.off.show(down ? 1 : 0);
    },
    hud(s, lt, d, H) {
      const T = s.T;
      H.card(1330, 420, 530, { tag: 'CATCH-UP', title: 'Send everything past the cursor', lines: [['IDs: per-chat sequence (Lesson 10)', H.COL.mute]], color: H.COL.cyan, a: pulse(lt, T.rep + 0.2, T.dup - 0.1, 0.3), size: 24 });
      H.card(1330, 420, 530, { tag: 'CURSOR', title: 'Moves only with no gaps', lines: [['7, 8, 9 all in → cursor 9', H.COL.lime], ['9 in, 8 missing → stays at 7', H.COL.amber]], color: H.COL.lime, a: Math.min(inn(lt, T.adv), fadeOut(lt, d)), size: 24 });
    },
    cues: (K, s) => [...s.tA.map((t) => [t + 0.55, 'clink', 0.5]), ...s.tP.map((t) => [t + 0.7, 'deny', 0.35]), [s.T.back, 'rise', 0.6], [s.T.rep, 'packet', 0.6], ...s.tG.map((t) => [t, 'pop', 0.6]), [s.T.dup + 1.3, 'deny', 0.5], [s.T.adv, 'lock', 0.6]],
  },

  // ───────── 规模：频道分片（ch17 scale / shard / move） ─────────
  shard: {
    mood: 'action', stage: 'Scale · Channel sharding', portrait: { view: { w: 1120 } },
    build(K) {
      const R = K.root, RR = 8.4, N = 10;
      place(R, island({ r: 15.5, seed: 81, tiles: true }), 0, 0, 0);
      const one = place(R, silo({ r: 2.2, h: 4.6, color: PAL.pink }), 0, Y, 0), lo = tag(R, 'One channel server', 'ext', 0.64, 0, Y - 0.1, 3.4), lx = tag(R, '✕ One can\'t cope', 'bad', 0.72, 0, Y + 6.8, 0);
      const em = glowMat(PAL.cyan, 1.4), tor = new THREE.Mesh(new THREE.TorusGeometry(RR, 0.11, 10, 160), em); tor.rotation.x = Math.PI / 2; tor.position.y = Y + 0.25; R.add(tor);
      const nodes = Array.from({ length: N }, (_, i) => { const a = -Math.PI / 2 + (i / N) * TAU + (rnd(i * 7 + 3) - 0.5) * 0.12; return { a, x: Math.cos(a) * RR, z: Math.sin(a) * RR, s: place(R, silo({ r: 0.8, h: 2, color: PAL.pink, layers: 2 }), Math.cos(a) * RR, Y, Math.sin(a) * RR) }; });
      const ws = place(R, tower({ h: 5.4, w: 2.6, d: 2.6, color: 0x33437e, seed: 151 }), -13, Y, 3.5), wl = tag(R, 'Connection servers', 'name', 0.58, -13, Y - 0.1, 6);
      // 频道“甲”：环上的位置 aA，归顺时针第一台 tg；扩容时新节点插在两者之间
      const aA = 1.78, tg = nodes.reduce((b, n) => { const da = wrap(n.a - aA); return da < b.da ? { n, da } : b; }, { n: null, da: 9 }).n, aN = aA + wrap(tg.a - aA) * 0.5, pN = [Math.cos(aN) * RR, Math.sin(aN) * RR];
      const nn = place(R, silo({ r: 0.8, h: 2, color: PAL.lime, layers: 2 }), pN[0], Y, pN[1]), nl = tag(R, 'New node', 'ok', 0.58, pN[0], Y + 3.4, pN[1]), rise = place(R, burst({ color: PAL.lime, n: 26, spread: 2.2, up: 2.6 }), pN[0], Y, pN[1]);
      const c = place(R, packet(PAL.amber, 0.55)), cl = tag(R, 'Channel: Alice', 'warn', 0.6);
      const S = [-12, Y + 4, 4.4], toR = beam([S, [-7, Y + 6, 8], [Math.cos(aA) * RR, Y + 1, Math.sin(aA) * RR]], { color: PAL.amber, r: 0.06, k: 1.8 });
      const lk = [[tg.x, tg.z], pN].map(([x, z], i) => beam([S, [(S[0] + x) / 2, Y + 6.4, (S[2] + z) / 2 + 1], [x, Y + 2.2, z]], { color: i ? PAL.lime : PAL.pink, r: 0.07, k: 1.9 })); R.add(toR.g, ...lk.map((b) => b.g));
      const lt2 = tag(R, 'Resubscribe', 'ok', 0.56, (S[0] + pN[0]) / 2, Y + 7.2, (S[2] + pN[1]) / 2 + 1), nt = tag(R, 'Node count is illustrative', 'info', 0.5, 0, Y + 0.3, 1.5);
      const M = 420, fl = swarm(M); R.add(fl.g);
      const T = { ov: K.say('channels hit a limit too', -0.3), ten: K.say('ten million people online', -0.1), th: K.say('every thirty seconds', -0.1), fo: K.say('each update pushed to forty', -0.1), rt: K.say('That\'s about fourteen million', -0.1), one: K.say('At a hundred thousand', -0.1), n: K.say('you need one hundred forty', -0.1), sh: K.say('shard the channels', -0.4), ha: K.say('consistent hashing', -0.1), who: K.say('decides where each channel lives', -0.4), mv: K.say('When a channel moves', -0.4), re: K.say('must resubscribe', -0.2), low: K.say('scale off-peak', -0.2) };
      return { RR, one, lo, lx, em, tor, nodes, ws, wl, aA, tg, aN, pN, nn, nl, rise, c, cl, toR, lk, lt2, nt, M, fl, T };
    },
    update(s, lt, d, K) {
      const T = s.T, over = P(lt, T.rt, T.rt + 1.2) * (1 - P(lt, T.sh, T.sh + 0.6)), sp = P(lt, T.sh + 0.3, T.sh + 1.0);
      K.fx.mood(0xff2244, 0.45 * over);
      const cam = camK(lt, [[0, [-4, 13, 30], [0, 3.4, 0]], [T.sh, [-2, 12, 28], [0.5, 3.4, 0]], [T.sh + 1.4, [-5, 20, 32], [-1, 1.4, 1.5]], [T.mv + 0.8, [-5, 17, 28], [-2, 1.6, 2.5]], [d, [-3, 17, 28.5], [-1.4, 1.6, 2.5]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.28, 1.6); K.cam.shake(0.15 * over);
      const k1 = 1 - eIO(P(lt, T.sh, T.sh + 0.6)); s.one.g.visible = k1 > 0.01; s.one.g.scale.setScalar(Math.max(0.001, k1)); s.one.g.position.x = over * Math.sin(lt * 40) * 0.06; s.one.fill(0.3 + 0.6 * P(lt, T.ov, T.rt)).color(over > 0.2 ? PAL.red : PAL.pink, 2.4 + over * (1 + 0.6 * Math.sin(lt * 18)));
      s.lo.show(1 - P(lt, T.sh - 0.2, T.sh + 0.1)); s.lx.show(pulse(lt, T.one + 0.2, T.sh + 0.3, 0.3));
      setTower(s.ws, lt); s.wl.show(1);
      // 分片环
      s.tor.visible = sp > 0.01; s.tor.scale.setScalar(Math.max(0.01, eOut(sp))); setGlow(s.em, PAL.cyan, 1.4);
      s.nodes.forEach((n, i) => { const k = eBack(P(lt, T.sh + 0.4 + i * 0.06, T.sh + 0.9 + i * 0.06)); n.s.g.visible = k > 0.02; n.s.g.scale.setScalar(Math.max(0.01, k)); n.s.fill(0.4 + 0.1 * Math.sin(lt * 2 + i)).color(n === s.tg && lt > T.who + 1.3 && lt < T.mv + 1.2 ? PAL.lime : PAL.pink, 2.2); });
      s.nt.show(inn(lt, T.sh + 1.2));
      // 洪流：先砸一台，分片后均匀落到每台
      for (let i = 0; i < s.M; i++) {
        const per = 1.3, t0 = T.ov + rnd(i) * per * 1.2 + (i / s.M) * Math.max(0.1, T.rt - T.ov), ph = (lt - t0) / per;
        if (ph < 0) { s.fl.set(i, 0, -50, 0, 0); continue; }
        const k = ph % 1, cyc = Math.floor(ph), jx = (rnd(i * 3 + cyc) - 0.5), jz = (rnd(i * 5 + cyc) - 0.5), n = s.nodes[i % s.nodes.length], e = eIO(sp);
        if (over > 0.5 && rnd(i * 7) < 0.4) { const a = rnd(i * 11) * TAU, r = 2.8 + rnd(i * 13) * 4; s.fl.set(i, Math.cos(a) * r, Y + 0.15, Math.sin(a) * r * 0.8, 0.9); continue; }
        s.fl.set(i, lerp(0, n.x, e) + jx * lerp(5, 2, e) * (1 - k * 0.8), lerp(Y + 18, Y + lerp(4.8, 2.2, e), eIn(k)), lerp(0, n.z, e) + jz * lerp(4, 2, e) * (1 - k * 0.8), k > 0.96 || (sp > 0.5 && i % 2) ? 0 : 1 - 0.3 * e);
      }
      s.fl.color(over > 0.4 ? PAL.red : PAL.amber, 2.2); s.fl.done();
      // 频道“甲”：哈希到环上 → 顺时针找到负责的节点 → 扩容后搬到新节点
      const u1 = P(lt, T.who, T.who + 0.8), u2 = P(lt, T.who + 0.8, T.who + 1.4), nk = eBack(P(lt, T.mv, T.mv + 0.5)), u3 = P(lt, T.mv + 0.5, T.mv + 1.2);
      const a = lerp(lerp(s.aA, s.tg.a, eIO(u2)), s.aN, eIO(u3)), rr = s.RR + 1.5 * eIO(u2), cp = u1 < 1 ? on(s.toR, eIO(u1)) : [Math.cos(a) * rr, Y + 0.9 + hop(u3) * 1.2, Math.sin(a) * rr];
      s.c.at(cp).tint(u3 >= 1 ? PAL.lime : PAL.amber).show(u1 > 0 ? 1 : 0); s.cl.g.position.set(cp[0], cp[1] + 1.1, cp[2]); s.cl.show(u1 > 0 ? 1 : 0);
      s.toR.draw(eOut(P(lt, T.who - 0.2, T.who + 0.6))).flow(lt).alpha(1 - P(lt, T.who + 1.2, T.who + 1.6));
      s.nn.g.visible = nk > 0.02; s.nn.g.scale.setScalar(Math.max(0.01, nk)); s.nn.fill(0.4).color(PAL.lime, 2.4); s.nl.show(inn(lt, T.mv + 0.3)); s.rise.play(P(lt, T.mv, T.mv + 1.0));
      s.lk[0].draw(eOut(P(lt, T.who + 1.3, T.who + 2.0))).flow(lt).color(lt > T.mv + 0.5 ? PAL.red : PAL.pink, 1.9).alpha(1 - P(lt, T.re, T.re + 0.4));
      s.lk[1].draw(eOut(P(lt, T.re + 0.3, T.re + 1.1))).flow(lt); s.lt2.show(inn(lt, T.re + 0.7));
    },
    hud(s, lt, d, H) {
      const T = s.T, L = [[T.ten, '10M people ÷ 30 s', H.COL.ink], [T.fo, '× 40 online friends', H.COL.ink], [T.rt, '≈ 14M pushes/s', H.COL.amber], [T.one, '÷ 100K per machine (est.)', H.COL.ink], [T.n, '≈ 140 machines', H.COL.red]].map(([t, x, c]) => [lt > t ? x : '', c]);
      H.card(1330, 400, 530, { tag: 'BACK OF THE ENVELOPE', title: 'Do the push math', lines: L, color: H.COL.amber, a: pulse(lt, T.ten - 0.1, T.sh + 0.3, 0.3), size: 26 });
      H.card(1330, 670, 530, { tag: 'RESHARDING', title: 'Channels carry subscriptions', lines: [['Only a nearby slice moves', H.COL.lime], ['Moved: resubscribe, off-peak', H.COL.amber]], color: H.COL.lime, a: Math.min(inn(lt, T.re), fadeOut(lt, d)), size: 24 });
    },
    cues: (K, s) => [[s.T.ov, 'rain', 0.4], [s.T.rt + 0.6, 'impact', 0.7], [s.T.n, 'deny', 0.5], [s.T.sh + 0.3, 'rise', 0.7], [s.T.who + 0.8, 'select', 0.5], [s.T.who + 1.4, 'lock', 0.6], [s.T.mv, 'rise', 0.5], [s.T.re + 1.1, 'pass', 0.6]],
  },

  // ───────── 取舍：什么时候轮询就够了（新做） ─────────
  choose: {
    mood: 'calm', stage: 'Trade-off · Is polling enough?',
    build(K) {
      const R = K.root, X = [-11, 0, 11];
      place(R, island({ r: 17, seed: 91, tiles: true }), 0, 0, 0);
      const COL = [PAL.lime, PAL.amber, PAL.cyan];
      const st = X.map((x, i) => ({
        sl: place(R, pad(8.6, 6.4, COL[i]), x, Y, 0), ph: place(R, chatPhone({ s: 0.85 }), x - 2.9, Y + 0.4, -0.8), tw: place(R, tower({ w: 2, d: 2, h: 4, color: 0x33437e, seed: 151 + i }), x + 2.8, Y + 0.4, -1),
        l: tag(R, ['Polling', 'Long polling', 'WebSocket'][i], ['ok', 'warn', 'name'][i], 0.78, x, Y + 7.2, -1), w: tag(R, ['A delay is fine', 'Few, but wanted at once', 'Constant traffic + low latency'][i], 'info', 0.6, x, Y + 0.2, 4.6),
      }));
      const b0 = place(R, bit({ color: C.msg, scale: 0.9 })), b1 = place(R, bit({ color: C.msg, scale: 0.9 })), r1 = place(R, ring(0.8, { color: PAL.amber, w: 0.09, k: 2 }));
      const cb = beam([[X[2] - 2.6, Y + 2.2, -0.6], [X[2], Y + 3.6, 0.2], [X[2] + 1.8, Y + 2.8, -0.4]], { color: PAL.cyan, r: 0.09, k: 1.9 }); R.add(cb.g);
      const pk = [0, 1, 2, 3].map((i) => place(R, packet(i % 2 ? PAL.lime : PAL.cyan, 0.4)));
      const bag = ['Register', 'Drain', 'Catch up'].map((t, i) => ({ b: place(R, block(PAL.amber), X[2] + (i - 1) * 2.6, Y + 0.4, 2.1), l: tag(R, t, 'warn', 0.56, X[2] + (i - 1) * 2.6, Y + 1.9, 2.1) }));
      const free = tag(R, 'Stateless servers · simplest', 'ok', 0.56, X[0], Y + 5.6, -1);
      const T = { no: K.say('Not necessarily', -0.1), slow: K.say('If data changes slowly', -0.2), poll: K.say('polling is enough', -0.2), free: K.say('The servers stay stateless', -0.2), few: K.say('If messages are few', -0.2), lg: K.say('try long polling', -0.2), duo: K.say('Only when both sides talk', -0.2), ws: K.say('is WebSocket worth it', -0.2), bag: K.say('you take on registration', 0) };
      return { X, COL, st, b0, b1, r1, cb, pk, bag, free, T };
    },
    update(s, lt, d, K) {
      const T = s.T, X = s.X, t0 = [T.slow, T.few, T.duo], t1 = [T.few, T.duo, T.bag + 1.6], focus = t0.map((t, i) => inn(lt, t) * (1 - P(lt, t1[i], t1[i] + 0.4))), wide = Math.max(1 - P(lt, T.slow, T.slow + 0.4), inn(lt, T.bag + 2.0));
      const cam = camK(lt, [[0, [0, 16, 35], [0, 2.4, 0]], [T.slow + 0.6, [-9, 11, 25], [-8, 2.8, 0]], [T.few, [-8.5, 11, 25], [-7.5, 2.8, 0]], [T.few + 0.9, [0.5, 11, 25], [0.5, 2.8, 0]], [T.duo, [1, 11, 25], [0.8, 2.8, 0]], [T.duo + 0.9, [9, 11, 25], [9, 2.8, 0]], [T.bag + 1.6, [8, 11.5, 26], [8, 2.8, 0]], [d, [2, 16, 35], [1, 2.4, 0]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.28, 1.6);
      s.st.forEach((o, i) => { const a = inn(lt, t0[i]); o.sl.color(s.COL[i], 0.5 + 1.2 * a); setTower(o.tw, lt, 0.35 + 0.45 * a + (i === 2 ? 0.3 * P(lt, T.bag, T.bag + 1) : 0)); const f = Math.max(wide, focus[i]); o.l.show(f * (0.5 + 0.5 * a)); o.w.show(focus[i] * a); o.ph.bubbles(2); });
      const yy = Y + 0.4;
      // 轮询：隔一会儿跑一趟
      const c = ((lt + 0.4) % 3.4), go = P(c, 0, 0.9), bk = P(c, 1.1, 2.0), x0 = X[0] + lerp(-1.6, 1.2, eIO(go) - eIO(bk)); s.b0.at(x0, yy + hop((c * 2.4) % 1) * (c < 2 ? 0.3 : 0), 0.6).face(bk > 0 ? -Math.PI / 2 : Math.PI / 2).tint(bk > 0 ? 0x8886b8 : C.msg).show(1);
      // 长轮询：挂着等
      const c1 = (lt % 5), g1 = P(c1, 0, 0.8), r1 = P(c1, 3.8, 4.6); s.b1.at(X[1] + lerp(-1.6, 1.2, eIO(g1) - eIO(r1)), yy + (g1 < 1 || r1 > 0 ? hop((c1 * 2.4) % 1) * 0.3 : 0), 0.6).face(r1 > 0 ? -Math.PI / 2 : Math.PI / 2).tint(r1 > 0 ? C.ok : C.msg).show(1);
      s.r1.g.position.set(X[1] + 1.2, yy + 0.05, 0.6); s.r1.show(g1 >= 1 && r1 <= 0 ? 1 + 0.08 * Math.sin(lt * 5) : 0); s.r1.color(PAL.amber, 2);
      // WebSocket：一条线双向不停
      s.cb.draw(1).flow(lt); s.pk.forEach((p, i) => { const u = (lt * 0.7 + i * 0.25) % 1; p.at(on(s.cb, i % 2 ? 1 - u : u)).show(Math.min(1, Math.sin(u * Math.PI) * 4)); });
      s.bag.forEach((b, i) => { const t = T.bag + i * 0.4; b.b.show(0.75 * eBack(P(lt, t, t + 0.4))); b.l.show(inn(lt, t + 0.2)); b.b.g.position.y = yy + 0.05 + (1 - eOut(P(lt, t, t + 0.4))) * 2; });
      s.free.show(inn(lt, T.free) * focus[0]);
    },
    hud(s, lt, d, H) {
      H.card(695, 690, 530, { tag: 'TRADE-OFF', title: 'First ask: is a delay OK?', lines: [['Yes → polling', H.COL.lime], ['No, few messages → long polling', H.COL.amber], ['No, constant → WebSocket', H.COL.cyan]], color: H.COL.cyan, a: Math.min(inn(lt, s.T.bag + 1.8), fadeOut(lt, d)), size: 24 });
    },
    cues: (K, s) => [[s.T.poll, 'select', 0.6], [s.T.free, 'pass', 0.5], [s.T.lg, 'select', 0.6], [s.T.ws, 'select', 0.6], ...[0, 1, 2].map((i) => [s.T.bag + i * 0.4 + 0.3, 'drop', 0.5])],
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const a = archipelago(K.root, 12);
      K.meta.stars[0].at = K.say('if polling is enough', -0.3); K.meta.stars[1].at = K.say('a connection is state', -0.3); K.meta.stars[2].at = K.say('store first, then push', -0.3);
      return { a };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(34, 44, p), lerp(20, 28, p), lerp(40, 48, p)], [0, lerp(3, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9); s.a.tick(lt);
    },
  },
};
