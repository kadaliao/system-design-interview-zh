// 架构课 第 12 课 · 幂等与重试「来多少次，都只算一次」
// 复用：闯关动画 ch26（timeout / dup / idem / retry）、ch10（dup / idem）、ch22（idem 的道具）；tx / scope / cost / title / end 为新做。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, coin, tank, silo, ring, halo, mesh, mat, glowMat, setGlow, place, canvasTex, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 12, title: '幂等与重试', en: 'Idempotency & Retries', series: 'SYSTEM ARCHITECTURE', quest: '来多少次，都只算一次',
  objectives: ['看清超时：结果未知', '重复也只生效一次', '给重试定节奏、划边界'],
  stars: [{ word: '超时即未知', sub: '查清再重试，别换新键' }, { word: '同一件事一把键', sub: '原子占用，与业务同事务' }, { word: '重试有节奏', sub: '退避、上限、死信兜底' }],
  events: [
    { type: 'warn', text: '超时 ≠ 失败', at: ['timeout', '超时不等于失败', -0.2] },
    { type: 'objective', idx: 0, at: ['timeout', 'vEnd', 0.2] },
    { type: 'boss', text: '首领：重复扣款', at: ['dup', '首领来了', -0.1] },
    { type: 'defeat', text: '重复扣款', at: ['idem', '不再扣款', 0.2] },
    { type: 'achieve', text: '装备：幂等键', at: ['idem', '自己的数据库也一样', 0] },
    { type: 'warn', text: '先查后发，挡不住并发', at: ['race', '一起发出', 0.4] },
    { type: 'achieve', text: '装备：原子占用', at: ['claim', '另一个直接放弃', 0.2] },
    { type: 'achieve', text: '装备：同事务去重', at: ['tx', '不再加分', 0.2] },
    { type: 'objective', idx: 1, at: ['tx', 'vEnd', 0.2] },
    { type: 'achieve', text: '装备：指数退避', at: ['backoff', '默认用指数退避', 0.4] },
    { type: 'achieve', text: '装备：死信队列', at: ['backoff', '送进死信队列', 0.6] },
    { type: 'objective', idx: 2, at: ['cost', 'vEnd', 0.2] },
  ],
};

const Y = 1.2, CY = 0.6;         // 岛面高度；外部岛的岛面
const EXT = 0x5a3f6e, USR = 0x3b4f72; // 外部服务岛、用户岛的顶面颜色（全课统一）
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red };
const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));
const inn = (lt, t, f = 0.45) => eOut(P(lt, t, t + f));
const ST = {
  info: { color: '#e6e4ff' },
  name: { color: '#e0e1ff', border: PAL.indigo },
  ok: { color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime },
  bad: { color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red },
  warn: { color: '#ffe9c2', bg: 'rgba(70,46,8,0.88)', border: PAL.amber },
  ext: { color: '#ffd6f1', bg: 'rgba(70,14,60,0.86)', border: PAL.pink },
};
const tag = (root, text, st = 'info', size = 0.62, x = 0, y = 0, z = 0, font = SANS) => place(root, label(text, { size, font, ...ST[st] }), x, y, z);
const restyle = (l, st) => { const s = ST[st]; l.L.color = s.color; l.L.bg = s.bg || 'rgba(14,16,44,0.82)'; l.L.border = s.border == null ? null : '#' + s.border.toString(16).padStart(6, '0'); return l; };
/** 抛物线跳跃：a→b，k∈[0,1]，h 为额外高度 */
const arc = (a, b, k, h = 2) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + hop(k) * h, lerp(a[2], b[2], k)];
/** 沿多段跳跃移动：legs=[{t0,t1,b,h}]，返回 [pos, 是否在空中] */
function route(lt, start, legs) {
  let p = start;
  for (const L of legs) { if (lt < L.t0) return [p, false]; if (lt < L.t1) return [arc(p, L.b, eIO(P(lt, L.t0, L.t1)), L.h ?? 2), true]; p = L.b; }
  return [p, false];
}
const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
/** 镜头关键帧：ks=[[t,[pos],[tgt]]]，返回 [pos, tgt] */
const camK = (lt, ks) => { const v = keys(lt, ks.map(([t, p, q]) => [t, [...p, ...q]])); return [v.slice(0, 3), v.slice(3)]; };

// ───────── 道具（来自 ch26） ─────────
/** PSP 金库：柱廊 + 金字塔顶 + 圆形金库门 */
function vault({ s = 1 } = {}) {
  const g = new THREE.Group(); g.scale.setScalar(s);
  const plinth = mesh(new RoundedBoxGeometry(8.4, 0.8, 6.4, 3, 0.2), mat(0x2a2550, { rough: 0.6 })); plinth.position.y = 0.4; g.add(plinth);
  const body = mesh(new RoundedBoxGeometry(7, 4.4, 5, 4, 0.3), mat(0x4b3d78, { rough: 0.45, clearcoat: 0.6 })); body.position.y = 3.0; g.add(body);
  for (const x of [-3.05, -2.15, 2.15, 3.05]) { const c = mesh(new THREE.CylinderGeometry(0.26, 0.3, 4.3, 14), mat(0xcfc6ff, { rough: 0.4 })); c.position.set(x, 3.0, 2.75); g.add(c); }
  const lint = mesh(new RoundedBoxGeometry(7.8, 0.5, 5.8, 3, 0.12), mat(0x5a4a8e, { rough: 0.4 })); lint.position.y = 5.45; g.add(lint);
  const roof = mesh(new THREE.ConeGeometry(5.2, 2.2, 4), mat(0x6a58a6, { rough: 0.5, flat: true })); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 0.78); roof.position.y = 6.8; g.add(roof);
  const band = new THREE.Mesh(new THREE.BoxGeometry(7.86, 0.16, 5.86), glowMat(PAL.pink, 1.6)); band.position.y = 5.2; g.add(band);
  const innerM = glowMat(PAL.amber, 1.2); const inner = new THREE.Mesh(new THREE.CircleGeometry(1.25, 40), innerM); inner.position.set(0, 2.6, 2.52); g.add(inner);
  const pivot = new THREE.Group(); pivot.position.set(-1.3, 2.6, 2.62); g.add(pivot);
  const dm = new THREE.MeshPhysicalMaterial({ color: 0xb98a3a, metalness: 0.85, roughness: 0.3, clearcoat: 1, emissive: 0x3a2400, emissiveIntensity: 0.4 });
  const door = mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.3, 40), dm); door.rotation.x = Math.PI / 2; door.position.x = 1.3; pivot.add(door);
  const wheel = mesh(new THREE.TorusGeometry(0.55, 0.08, 8, 24), mat(0xffe2a0, { metal: 0.8, rough: 0.25 })); wheel.position.set(1.3, 0, 0.2); pivot.add(wheel);
  for (let i = 0; i < 3; i++) { const sp = mesh(new THREE.BoxGeometry(1.1, 0.07, 0.07), mat(0xffe2a0, { metal: 0.8, rough: 0.25 })); sp.position.set(1.3, 0, 0.2); sp.rotation.z = i * Math.PI / 3; pivot.add(sp); }
  const o = {
    g, top: 7.9,
    open(k = 0) { pivot.rotation.y = -clamp(k) * 1.7; inner.visible = k > 0.02; return o; },
    inner(c, k = 1.2) { setGlow(innerM, c, k); return o; },
    sign(c, k = 1.6) { setGlow(band.material, c, k); return o; },
  };
  o.open(0); return o;
}
/** 钥匙（幂等键） */
function keyProp(color = PAL.amber) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.8, roughness: 0.25, emissive: color, emissiveIntensity: 0.35, clearcoat: 1 });
  const r = mesh(new THREE.TorusGeometry(0.4, 0.13, 10, 24), m); r.position.x = -0.75; g.add(r);
  const sh = mesh(new THREE.BoxGeometry(1.25, 0.16, 0.16), m); sh.position.x = 0.25; g.add(sh);
  for (const [x, h] of [[0.55, 0.38], [0.8, 0.26]]) { const t = mesh(new THREE.BoxGeometry(0.14, h, 0.14), m); t.position.set(x, -h / 2, 0); g.add(t); }
  return { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); } };
}
/** 数据包：发光小方块（at 收数组） */
function packet(color, s = 0.55) {
  const g = new THREE.Group(); const m = glowMat(color, 1.7);
  g.add(new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.18), m)); const h = halo(color, s * 3, 0.45); g.add(h);
  const o = { g, at(p) { g.position.set(p[0], p[1], p[2]); return o; }, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); return o; }, tint(c) { setGlow(m, c, 1.7); h.material.color.set(c).multiplyScalar(0.45); return o; } };
  return o;
}
/** 带发光边框的平台 */
function slab(w, d, color, h = 0.4) {
  const g = new THREE.Group();
  const b = mesh(new RoundedBoxGeometry(w, h, d, 3, 0.12), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); b.position.y = h / 2; g.add(b);
  const em = glowMat(color, 1.6);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, h + 0.02, sz); g.add(e); }
  const o = { g, color(c, k = 1.6) { setGlow(em, c, k); return o; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; } };
  return o;
}
/** 记录卡片：slab + 顶面文字（从 ch26 recTile 改成可变尺寸） */
function chip(text, color, w = 2.6, d = 1.0) {
  const s = slab(w, d, color, 0.3);
  const t = canvasTex(Math.round(w * 160), Math.round(d * 160), (x, W, H) => { x.fillStyle = '#14163a'; x.fillRect(0, 0, W, H); x.fillStyle = '#f4f1ff'; x.font = `700 ${Math.round(H * 0.56)}px ${SANS}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, W / 2, H / 2 + 4); });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.25, d - 0.2), new THREE.MeshBasicMaterial({ map: t, toneMapped: false, transparent: true }));
  p.rotation.x = -Math.PI / 2; p.position.y = 0.33; s.g.add(p); s.face = p.material;
  return s;
}
/** 雾（超时）：一组慢慢漂移的半透明云团 */
function fogBank(root, cx, cz, n = 16, spread = 6) {
  const tex = canvasTex(256, 256, (x, w) => { const gr = x.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, w, w); });
  const sp = Array.from({ length: n }, (_, i) => {
    const m = new THREE.SpriteMaterial({ map: tex, color: 0xa8a2d8, transparent: true, opacity: 0, depthWrite: false });
    const s = new THREE.Sprite(m); s.renderOrder = 9; root.add(s);
    return { s, m, x: cx + (rnd(i * 3 + 1) - 0.5) * spread * 2, y: Y + 0.6 + rnd(i * 5 + 2) * 3.4, z: cz + (rnd(i * 7 + 3) - 0.5) * 6, sc: 4.5 + rnd(i * 11) * 4, ph: rnd(i * 13) * 6.28 };
  });
  return { set(lt, k) { for (const f of sp) { f.s.position.set(f.x + Math.sin(lt * 0.4 + f.ph) * 1.2, f.y + Math.sin(lt * 0.6 + f.ph) * 0.25, f.z); f.s.scale.setScalar(f.sc * (0.85 + 0.15 * k)); f.m.opacity = 0.4 * k; f.s.visible = k > 0.01; } } };
}
/** 硬币堆：count(n) 显示 n 枚 */
function coinStack(root, x, y, z, n = 6) {
  const cs = Array.from({ length: n }, (_, i) => { const c = coin(); c.g.rotation.x = -Math.PI / 2; place(root, c, x, y + 0.08 + i * 0.15, z); return c; });
  return { cs, count(k) { cs.forEach((c, i) => c.show(i < k ? 1 : 0)); } };
}
/** 共用世界：超时之桥（执行器岛 ↔ PSP 岛） */
function bridgeWorld(root, { seed = 31 } = {}) {
  const A = place(root, island({ r: 7.5, seed, tiles: true }), -15, 0, 0);
  const B = place(root, island({ r: 8.5, seed: seed + 4, top: EXT, deco: false }), 15, 0, -1);
  const exe = place(root, tower({ w: 3.0, d: 3.0, h: 5.4, color: 0x33437e, seed: 262, light: PAL.cyan }), -16.5, Y, -2);
  const db = place(root, silo({ r: 0.95, h: 2.2, color: PAL.cyan, layers: 2 }), -12.4, Y, -3.4);
  const vlt = place(root, vault({ s: 0.9 }), 16, Y, -3);
  const bm = mat(0x6b4a52, { rough: 0.8 });
  for (let k = 0; k < 11; k++) { const pl = mesh(new RoundedBoxGeometry(1.0, 0.3, 3.2, 2, 0.1), bm); pl.position.set(-7.4 + k * 1.33, Y - 0.2, 1.0); root.add(pl); }
  for (const sz of [-0.55, 2.55]) { const rl = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.08, 0.08), glowMat(PAL.cyan, 1.4)); rl.position.set(-0.75, Y + 0.6, sz); root.add(rl); }
  const names = { exe: tag(root, '支付执行器', 'name', 0.6, -16.5, Y + 8.0, -2), psp: tag(root, 'PSP · 外部支付服务商', 'ext', 0.6, 16, Y + 8.4, -3), db: tag(root, '执行器数据库', 'name', 0.55, -12.4, Y + 3.3, -3.4) };
  return { A, B, exe, db, vlt, names };
}
const LANE = { a: [-10.5, Y + 0.9, 1.0], b: [12.0, Y + 0.9, 1.0] };
/** 快递员：头顶一枚硬币的请求精灵 */
function courier(root, color = C.req) {
  const b = place(root, bit({ color, scale: 1.1 }));
  const c = coin(); c.g.position.y = 1.45; c.g.scale.setScalar(0.85); b.g.add(c.g);
  return { b, c };
}

// ───────── 道具（来自 ch10） ─────────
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
    g, inner,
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
    color(c, kk = 1.5) { setGlow(rm, c, kk); setGlow(sm, c, kk * 0.55); return o; },
  };
  return o;
}
/** ch10 的数据包（at 收 Vector3），改名避免与 packet 冲突 */
function orb(color) {
  const g = new THREE.Group(); const m = glowMat(color, 2.4); g.add(new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.5, 0.5, 2, 0.1), m)); g.add(halo(color, 2, 0.8));
  const o = { g, at(p, s = 1) { g.position.copy(p); g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; }, color(c) { setGlow(m, c, 2.4); return o; } };
  return o;
}
const pool = (K, n, scale = 1) => Array.from({ length: n }, () => place(K.root, bit({ color: C.req, scale })));

/** 通知去重的布景（race / claim 共用，来自 ch10 dupWorld） */
function dupWorld(K, seed) {
  const R = K.root;
  place(R, island({ r: 13, seed, tiles: true }), 0, 0, 0);
  const bl = place(R, belt(5, PAL.cyan), -13, Y, 0);
  const qlb = place(R, label('队列（可能重投）', { size: 0.56, color: '#cff6ff', bg: 'rgba(14,16,44,0.8)' }), -10.5, Y + 0.3, 2.4);
  const wk = [-4.4, 4.4].map((z) => { const w = place(R, worker(PAL.cyan), -3, Y, z); w.g.rotation.y = Math.PI / 2; w.g.scale.setScalar(1.35); return w; });
  const wl = [-4.4, 4.4].map((z) => place(R, label('', { size: 0.62, color: '#ffffff', bg: 'rgba(14,16,44,0.88)', border: PAL.cyan }), -3, z > 0 ? Y + 3.0 : Y + 4.4, z));
  const wn = ['worker A', 'worker B'].map((t, i) => place(R, label(t, { size: 0.56, color: '#cff6ff', bg: null }), -3, Y + 0.1, (i ? 4.4 : -4.4) + 1.6));
  const db = place(R, silo({ r: 1.2, h: 2.6, color: PAL.indigo }), -7.6, Y, -5.2);
  const dl = place(R, label('已处理的事件 ID', { size: 0.58, color: '#e0e1ff', border: PAL.indigo }), -7.6, Y + 4.4, -5.2);
  const tp = new THREE.Group(); place(R, tp, 11, -0.6, 0);
  tp.add(island({ r: 4.4, seed: seed + 1, top: EXT, deco: false }).g);
  const tw = tower({ w: 2.8, d: 2.8, h: 4.8, color: 0x2f3368, light: PAL.amber, seed: seed + 2 }); tw.g.position.set(0, 1.2, 0); tp.add(tw.g);
  const tl = place(R, label('第三方推送服务', { size: 0.6, color: '#ffd6f1', bg: 'rgba(70,14,60,0.86)', border: PAL.pink }), 11, CY + 9.0, 0);
  const pi = new THREE.Group(); place(R, pi, 20.5, -0.6, 0.5); pi.add(island({ r: 3.2, seed: seed + 3, top: USR, deco: false }).g);
  const ph = place(R, phone(), 20.5, CY, 0.5); ph.g.rotation.y = -0.08;
  const phl = place(R, label('用户手机', { size: 0.56, color: '#ffffff', bg: 'rgba(14,16,44,0.8)' }), 20.5, CY + 0.1, 3.4);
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
/** 第三方 → 手机：按送达时刻点亮手机横幅 */
function deliver(w, lt, arrivals, cols) {
  w.dlv.forEach((x) => x.show(0));
  arrivals.forEach((ta, j) => {
    const k = P(lt, ta - 0.8, ta), dv = w.dlv[j];
    if (dv && k > 0 && k < 1) { const q = w.b3.curve.getPointAt(eIO(k)); dv.at(q.x, q.y - 0.4, q.z).look(30, 0).tint(cols[j], 0.45).show(0.9); }
  });
  const n = arrivals.filter((t) => lt >= t).length;
  w.ph.set(n, cols).ring(Math.max(0, ...arrivals.map((t) => P(lt, t, t + 0.8)).filter((k) => k < 1)));
}

// ───────── 道具（来自 ch22） ─────────
/** 订房终端 */
function kiosk() {
  const g = new THREE.Group();
  const p = mesh(new RoundedBoxGeometry(1.2, 2.2, 0.9, 3, 0.15), mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 })); p.position.y = 1.1; g.add(p);
  const hd = mesh(new RoundedBoxGeometry(2.2, 1.6, 0.3, 3, 0.12), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })); hd.position.set(0, 2.9, 0.1); hd.rotation.x = -0.25; g.add(hd);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.3), glowMat(0x2a3a8a, 1.0)); scr.position.set(0, 2.92, 0.27); scr.rotation.x = -0.25; g.add(scr);
  const bm = glowMat(PAL.cyan, 1.6); const btn = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.36), bm); btn.position.set(0, 2.62, 0.34); btn.rotation.x = -0.25; g.add(btn);
  return { g, btn(c, k = 1.6) { setGlow(bm, c, k); } };
}
/** 库存量规：玻璃柱 + 液位（已订）+ 上限环 */
function gauge({ h = 5, r = 0.8, scale = 110, cap = 110, color = PAL.cyan } = {}) {
  const g = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(r + 0.35, r + 0.5, 0.4, 40), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.7 })); base.position.y = 0.2; g.add(base);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 48, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xbfd8ff, roughness: 0.05, transparent: true, opacity: 0.16, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
  glass.position.y = 0.4 + h / 2; glass.renderOrder = 5; g.add(glass);
  const lm = glowMat(color, 1.05, { opacity: 0.9 });
  const liq = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r * 0.86, 1, 40), lm); g.add(liq);
  const yOf = (v) => 0.4 + h * v / scale;
  const lim = new THREE.Mesh(new THREE.TorusGeometry(r + 0.1, 0.07, 8, 64), glowMat(PAL.amber, 2.0)); lim.rotation.x = Math.PI / 2; lim.position.y = yOf(cap); g.add(lim);
  const capTop = mesh(new THREE.CylinderGeometry(r + 0.12, r + 0.12, 0.16, 40), mat(0x3a3d78, { rough: 0.3, clearcoat: 1 })); capTop.position.y = 0.4 + h + 0.08; g.add(capTop);
  const o = {
    g, yOf, top: 0.4 + h + 0.16,
    set(v, c = color) { const hh = Math.max(0.001, h * clamp(v / scale)); liq.scale.y = hh; liq.position.y = 0.4 + hh / 2; setGlow(lm, c, 1.05); return o; },
    limit(c, k = 2.0) { setGlow(lim.material, c, k); return o; },
  };
  return o;
}
/** 事务框：玻璃盒 + 发光棱 */
function txBox(w, h, d, color = PAL.cyan) {
  const g = new THREE.Group(), em = glowMat(color, 1.6);
  const E = [[w, 0.1, 0.1, 0, 0, d / 2], [w, 0.1, 0.1, 0, 0, -d / 2], [w, 0.1, 0.1, 0, h, d / 2], [w, 0.1, 0.1, 0, h, -d / 2], [0.1, h, 0.1, w / 2, h / 2, d / 2], [0.1, h, 0.1, -w / 2, h / 2, d / 2], [0.1, h, 0.1, w / 2, h / 2, -d / 2], [0.1, h, 0.1, -w / 2, h / 2, -d / 2], [0.1, 0.1, d, w / 2, h, 0], [0.1, 0.1, d, -w / 2, h, 0], [0.1, 0.1, d, w / 2, 0, 0], [0.1, 0.1, d, -w / 2, 0, 0]];
  for (const [a, b, c, x, y, z] of E) { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), em); m.position.set(x, y, z); g.add(m); }
  const gm = new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.05, roughness: 0.1, depthWrite: false });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gm); glass.position.y = h / 2; g.add(glass);
  return { g, color(c, k = 1.6, op = 0.05) { setGlow(em, c, k); gm.color.set(c); gm.opacity = op; }, show(s) { g.visible = s > 0.01; g.scale.set(1, Math.max(0.001, s), 1); } };
}
/** 订单卡（小箱子） */
function orderBox(color) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.22, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(1.5, 0.5, 1.1, 3, 0.1), m); b.position.y = 0.25; const g = new THREE.Group(); g.add(b);
  const st = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 0.12), glowMat(0xffffff, 1.2)); st.position.set(0, 0.52, 0); g.add(st);
  return { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); }, color(c) { m.color.set(c); m.emissive.set(c); } };
}
/** 本课新道具：地面括号（保留期窗口），set(x0, x1) 按世界坐标重摆四条边 */
function bracket(z0, z1, color = PAL.lime) {
  const g = new THREE.Group(), m = glowMat(color, 1.6);
  const e = [0, 1, 2, 3].map(() => { const b = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), m); g.add(b); return b; });
  const o = {
    g,
    set(x0, x1, y) {
      const w = x1 - x0, cx = (x0 + x1) / 2, d = z1 - z0, cz = (z0 + z1) / 2;
      e[0].position.set(cx, y, z0); e[0].scale.set(w, 1, 0.12); e[1].position.set(cx, y, z1); e[1].scale.set(w, 1, 0.12);
      e[2].position.set(x0, y, cz); e[2].scale.set(0.12, 1, d); e[3].position.set(x1, y, cz); e[3].scale.set(0.12, 1, d); return o;
    },
    color(c, k = 1.6) { setGlow(m, c, k); return o; },
    show(a) { g.visible = a > 0.01; return o; },
  };
  return o;
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const w = bridgeWorld(K.root);
      const fog = fogBank(K.root, 0, 1, 12, 5);
      const cs = coinStack(K.root, 12.5, Y, 4.2, 5);
      const pk = [0, 1, 2].map(() => place(K.root, packet(PAL.cyan, 0.6)));
      return { w, fog, cs, pk };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-8, 4, p), lerp(20, 15, p), lerp(46, 38, p)], [lerp(-2, 3, p), 2, 0], 34);
      K.fx.dof(0.5, 0.22, 2.4);
      s.w.exe.blink(lt); s.w.vlt.open(0.12 + 0.1 * Math.sin(lt)).inner(PAL.amber, 1.0).sign(PAL.pink, 1.6);
      Object.values(s.w.names).forEach((n) => n.show(0));
      s.fog.set(lt, 0.55); s.cs.count(5);
      // 往返的请求：去程青色，回程青柠
      s.pk.forEach((b, i) => {
        const ph = (((lt * 0.2 + i / 3) % 1) + 1) % 1, go = ph < 0.5, k = go ? ph * 2 : (ph - 0.5) * 2;
        b.at(go ? mix(LANE.a, LANE.b, eIO(k)) : mix(LANE.b, LANE.a, eIO(k))).tint(go ? PAL.cyan : PAL.lime).show(Math.min(1, Math.sin(k * Math.PI) * 3));
      });
    },
  },

  // ───────── 问题：超时迷雾（ch26 timeout） ─────────
  timeout: {
    mood: 'action', stage: '问题 · 超时迷雾', portrait: { view: { w: 1080 } },
    build(K) {
      const w = bridgeWorld(K.root);
      const fog = fogBank(K.root, 0, 1, 18, 6);
      const req = place(K.root, packet(PAL.cyan, 0.8));
      const gA = place(K.root, packet(PAL.cyan, 0.8)), gB = place(K.root, packet(PAL.lime, 0.8));
      const pop = place(K.root, burst({ color: PAL.indigo, n: 12, size: 0.12, spread: 1.2, up: 1 }));
      const pop2 = place(K.root, burst({ color: PAL.indigo, n: 12, size: 0.12, spread: 1.2, up: 1, seed: 7 }));
      const timer = tag(K.root, '', 'info', 0.66, -16.5, Y + 8.0, -2, MONO);
      const cs = coinStack(K.root, 12.5, Y, 4.2, 5);
      const gl = { a: tag(K.root, '请求没到？', 'warn', 0.6, -1, Y + 4.2, 1), b: tag(K.root, '已扣款，回复丢了？', 'warn', 0.6, 13.5, Y + 4.6, 4.2), know: tag(K.root, '只知道：没收到回复', 'bad', 0.62, -16.5, Y + 9.8, -2) };
      const T = { req: K.say('执行器请求外部的', -0.3), know: K.say('你只知道', -0.2), a: K.say('也许请求根本没到', -0.3), b: K.say('也许钱已经扣了', -0.3), same: K.say('两种情况', -0.2), memo: K.say('超时不等于失败', -0.2) };
      return { w, fog, req, gA, gB, pop, pop2, timer, cs, gl, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-6, 12, 34], [-2, 3, 0]], [T.know, [-9, 10, 30], [-4, 3, 0]], [T.a + 0.4, [-6, 9, 25], [-3, 3, 1]], [T.b + 0.4, [5, 10, 26], [6, 3, 0]], [T.same + 0.6, [0, 13, 36], [1, 3, 0]], [d, [0, 13, 37], [1, 3, 0]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.fx.dof(0.52, 0.24, 2.2); K.fx.mood(0x2a2a60, 0.25);
      const w = s.w; w.exe.blink(lt); w.vlt.inner(PAL.amber, 1.1);
      s.fog.set(lt, eOut(P(lt, 0.2, T.req + 1.0)));
      // 请求：从执行器出发，没入雾中
      const rq = P(lt, T.req, T.req + 2.0), rp = mix(LANE.a, [1.5, LANE.a[1], 1], rq);
      s.req.at(rp).show(rq > 0 ? 1 - P(rq, 0.55, 1) : 0);
      // 计时器
      const el = Math.max(0, lt - T.req), tout = lt > T.know - 0.2;
      s.timer.set(tout ? '超时' : `等待 ${(el * 1.3).toFixed(1)}s`, tout ? '#ff8f9b' : '#e6e4ff').show(inn(lt, T.req) * (K.U.PORTRAIT ? 1 - inn(lt, T.a, 0.3) : 1));
      s.timer.L.border = tout ? '#ff4d5e' : null;
      w.exe.hot(tout ? 0.6 + 0.3 * Math.sin(lt * 6) : 0);
      const off = K.U.PORTRAIT ? 1 - inn(lt, T.a, 0.3) : 1;
      s.gl.know.show(pulse(lt, T.know + 0.3, T.memo + 0.4, 0.3) * off);
      // 可能一：请求根本没到（在雾里消散）
      const ga = P(lt, T.a, T.a + 1.6), gaP = mix(LANE.a, [0.5, LANE.a[1], 1], eOut(ga));
      s.gA.at(gaP).show(ga > 0 && ga < 1 ? 0.8 * (1 - P(ga, 0.75, 1)) : 0).tint(PAL.cyan);
      s.pop.at(0.5, LANE.a[1], 1).play(P(lt, T.a + 1.25, T.a + 2.0));
      s.gl.a.show(pulse(lt, T.a + 0.6, T.memo + 0.4, 0.3));
      // 可能二：钱已经扣了（金库收下一枚硬币），回复在雾里丢了
      w.vlt.open(pulse(lt, T.b - 0.1, T.b + 1.3, 0.3));
      s.cs.count(lt > T.b + 0.5 ? 4 : 5);
      const gb = P(lt, T.b + 1.0, T.b + 2.6), gbP = mix(LANE.b, [-0.5, LANE.b[1], 1], eOut(gb));
      s.gB.at(gbP).show(gb > 0 && gb < 1 ? 1 - P(gb, 0.7, 1) : 0);
      s.pop2.at(-0.5, LANE.b[1], 1).play(P(lt, T.b + 2.3, T.b + 3.0));
      s.gl.b.show(pulse(lt, T.b + 0.4, T.memo + 0.4, 0.3));
      w.names.exe.show(1 - inn(lt, T.req, 0.3)); w.names.psp.show(1 - pulse(lt, T.memo - 0.4, T.memo + 3.4, 0.3)); w.names.db.show(0);
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.same), fadeOut(lt, d));
      H.card(1356, 590, 500, { tag: 'TIMEOUT', title: '超时 = 结果未知', lines: [['可能：请求没到 PSP', H.COL.ink], ['可能：已扣款，回复丢了', H.COL.ink], ['在调用方看来一模一样', H.COL.amber]], color: H.COL.amber, a });
    },
  },

  // ───────── 朴素做法 → 首领：重复扣款（ch26 dup） ─────────
  dup: {
    mood: 'boss', stage: '朴素做法 · 没回音就重发', portrait: { view: { w: 1080 } },
    build(K) {
      const w = bridgeWorld(K.root);
      const cs = coinStack(K.root, 12.5, Y, 4.2, 5);
      const csL = tag(K.root, '买家的卡', 'name', 0.56, 12.5, Y + 2.0, 5.6);
      const cnt = tag(K.root, '', 'bad', 0.78, 21.5, Y + 4.5, 0.5);
      const pk = place(K.root, packet(PAL.pink, 0.8)), pkL = tag(K.root, '新请求 ID：B2', 'ext', 0.58);
      const fly = coin(); place(K.root, fly);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }));
      const user = place(K.root, bit({ color: PAL.cyan, scale: 1.2 }));
      const btn = place(K.root, slab(1.6, 1.0, PAL.lime, 0.3), -12.5, Y, 4.2);
      const tw = [0, 1].map(() => place(K.root, packet(PAL.cyan, 0.42)));
      const T = { retry: K.say('可这次是一个新请求', -0.2), new: K.say('全新的付款', -0.2), again: K.say('又扣一次', -0.3), two: K.say('首领来了', 0), tap: K.say('连点两下', -0.3) };
      return { w, cs, csL, cnt, pk, pkL, fly, boom, user, btn, tw, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-6, 16, 42], [0, 3, 0]], [T.retry + 0.4, [-4, 13, 36], [0, 3, 0]], [T.new, [8, 12, 28], [12, 3, 0]], [T.two + 1.2, [8, 12, 28], [12, 3, 0]], [T.tap + 0.3, [-10, 11, 30], [-10, 2, 1]], [d, [-8, 12, 32], [-8, 2, 1]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.cam.shake(0.25 * pulse(lt, T.again + 0.4, T.again + 1.4, 0.15));
      K.fx.dof(0.52, 0.24, 2.2); K.fx.mood(0xff2244, 0.12 + 0.35 * eOut(P(lt, T.again, T.two + 0.6)));
      const w = s.w, red = lt > T.again + 0.6; w.exe.blink(lt); w.vlt.inner(red ? PAL.red : PAL.amber, 1.2).sign(red ? PAL.red : PAL.pink, 1.4);
      Object.values(w.names).forEach((n) => n.show(1)); w.names.db.show(0);
      if (K.U.PORTRAIT) w.names.exe.show(1 - pulse(lt, T.new - 0.5, T.tap - 0.2, 0.3));
      // 换新 ID 重试
      const k = P(lt, T.retry, T.retry + 2.0), pp = mix(LANE.a, LANE.b, eIO(k));
      s.pk.at(pp).show(k > 0 && k < 1 ? 1 : 0); s.pkL.g.position.set(pp[0], pp[1] + 1.4, pp[2]); s.pkL.show(k > 0.02 && k < 0.98 ? 1 : 0);
      w.vlt.open(pulse(lt, T.retry + 1.6, T.two + 0.8, 0.4));
      // 第二枚硬币从买家卡里被扣走
      const c2 = P(lt, T.again, T.again + 0.9);
      s.cs.count(lt > T.again ? 3 : 4);
      const cp = arc([12.5, Y + 0.08 + 4 * 0.15 - 0.15, 4.2], [16, Y + 2.3, -0.4], eIO(c2), 3);
      s.fly.g.position.set(...cp); s.fly.g.rotation.set(lt * 6, lt * 4, 0); s.fly.show(c2 > 0 && c2 < 1 ? 1 : 0);
      s.boom.at(16, Y + 2.5, 0).play(P(lt, T.again + 0.8, T.again + 1.8));
      s.cnt.set(lt > T.again + 0.8 ? '扣款 ×2' : '扣款 ×1', lt > T.again + 0.8 ? '#ffd1d6' : '#ffe9c2').show(inn(lt, 0.8));
      s.cnt.L.border = lt > T.again + 0.8 ? '#ff4d5e' : '#ffc04d';
      s.csL.show(1);
      // 同一个坑：用户连点两下
      const u0 = T.tap;
      s.user.at(-12.5, Y + 0.3 + hop(P(lt, u0, u0 + 0.35)) * 0.8 + hop(P(lt, u0 + 0.45, u0 + 0.8)) * 0.8, 6).face(-0.6).show(inn(lt, u0 - 0.8));
      s.btn.show(inn(lt, u0 - 0.8)); s.btn.color(PAL.lime, 1.6 + 1.5 * (pulse(lt, u0 + 0.3, u0 + 0.5, 0.05) + pulse(lt, u0 + 0.75, u0 + 0.95, 0.05)));
      s.tw.forEach((p, i) => { const t0 = u0 + 0.4 + i * 0.45, q = P(lt, t0, t0 + 1.6); p.at(mix([-12.5, Y + 1, 4.2], [-7, Y + 1, 1.4], eOut(q))).show(q > 0 && q < 1 ? 1 : 0); });
    },
    hud(s, lt, d, H) {
      const a0 = pulse(lt, s.T.retry + 0.3, s.T.two - 0.3, 0.3);
      H.card(1356, 640, 500, { tag: 'NAIVE RETRY', title: '换了新标识', lines: [['对方只能当成一笔新付款', H.COL.mute]], color: H.COL.pink, a: a0 });
      const a = Math.min(inn(lt, s.T.tap), fadeOut(lt, d));
      H.card(1356, 640, 500, { tag: 'SAME TRAP', title: '用户连点两下付款', lines: [['两个请求，也会扣两次', H.COL.mute]], color: H.COL.red, a });
    },
  },

  // ───────── 幂等键（ch26 idem） ─────────
  idem: {
    mood: 'action', stage: '反击 · 幂等键', portrait: { view: { w: 1080 } },
    build(K) {
      const w = bridgeWorld(K.root);
      const cs = coinStack(K.root, 12.5, Y, 4.2, 5);
      const cnt = tag(K.root, '扣款 ×1', 'ok', 0.74, 19.5, Y + 5.5, 2);
      const pk = place(K.root, packet(PAL.cyan, 0.8)), key = place(K.root, keyProp()); key.g.scale.setScalar(1.3);
      const pkL = tag(K.root, '幂等键 = 订单 ID：A1', 'warn', 0.58);
      const board = new THREE.Group(); place(K.root, board, 10.5, Y, 2.8); board.rotation.y = -0.25;
      const bd = mesh(new RoundedBoxGeometry(3.4, 2.6, 0.25, 2, 0.1), mat(0x24264d, { rough: 0.5 })); bd.position.y = 2.4; board.add(bd);
      const slots = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.5, 0.1), glowMat(i === 1 ? PAL.lime : PAL.indigo, 1.0)); m.position.set(0, 3.2 - i * 0.75, 0.16); board.add(m); return m; });
      const post = mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.2, 8), mat(0x9aa3c7)); post.position.y = 0.6; board.add(post);
      const bL = tag(K.root, 'A1 · 已处理', 'ok', 0.56, 10.2, Y + 4.6, 3.2);
      const shield = place(K.root, ring(2.4, { color: PAL.lime, w: 0.14, k: 2 }), 11.6, Y + 0.05, 1.4);
      const back = place(K.root, packet(PAL.lime, 0.8)), backL = tag(K.root, '返回上次的结果', 'ok', 0.58);
      const dupR = place(K.root, packet(PAL.cyan, 0.6)), dupL = tag(K.root, '✕ 唯一约束：A1 已存在', 'bad', 0.58, -12.4, Y + 5.6, -3.4);
      const bar = place(K.root, ring(1.5, { color: PAL.red, w: 0.12, k: 2.2 }), -12.4, Y + 2.45, -3.4);
      const multi = [0, 1, 2].map(() => place(K.root, packet(PAL.cyan, 0.45)));
      const multiK = [0, 1, 2].map(() => tag(K.root, 'A1', 'warn', 0.5, 0, 0, 0, MONO));
      const T = { key: K.say('沿用原来的支付订单', -0.3), go: K.say('PSP 一查', -1.4), chk: K.say('这个键处理过了', -0.2), no: K.say('不再扣款', -0.2), ret: K.say('直接返回上次的结果', -0.3), db: K.say('自己的数据库也一样', -0.3), uq: K.say('用唯一约束', -0.2), after: K.say('超时以后', -0.3), orig: K.say('带原键重试', -0.3) };
      return { w, cs, cnt, pk, key, pkL, slots, bL, shield, back, backL, dupR, dupL, bar, multi, multiK, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-14, 9, 22], [-9, 3, 0]], [T.go + 0.6, [-4, 10, 28], [0, 3, 0]], [T.chk + 0.2, [7, 9, 22], [12, 3, 0]], [T.ret + 0.6, [2, 10, 28], [0, 3, 0]], [T.db + 0.6, [-9, 8, 15], [-12, 3, -2]], [T.after + 0.6, [1, 19, 42], [1, 0.5, 0]], [d, [2, 19, 43], [1, 0.5, 0]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.fx.dof(0.52, 0.24, 2.2);
      const w = s.w; w.exe.blink(lt); w.vlt.inner(PAL.amber, 1.1).sign(lt > T.chk ? PAL.lime : PAL.pink, 1.6);
      Object.values(w.names).forEach((n) => n.show(1));
      if (K.U.PORTRAIT) { const away = pulse(lt, T.chk - 0.4, T.ret + 0.4, 0.3); w.names.exe.show(1 - away); w.names.db.show(1 - away); }
      s.cs.count(4);
      // 带钥匙的重试请求
      const k = P(lt, T.go, T.go + 1.8), pp = mix(LANE.a, [10.6, LANE.a[1], 1.6], eIO(k));
      const vis = lt > T.key - 0.2 && lt < T.chk + 0.6;
      s.pk.at(pp).show(vis ? eBack(P(lt, T.key - 0.2, T.key + 0.2)) : 0);
      s.key.g.position.set(pp[0], pp[1] + 1.0, pp[2]); s.key.g.rotation.y = lt * 2; s.key.show(vis ? 1.3 * eBack(P(lt, T.key, T.key + 0.4)) : 0);
      s.pkL.g.position.set(pp[0], pp[1] + 2.3, pp[2]); s.pkL.show(vis ? inn(lt, T.key + 0.2) : 0);
      // 登记牌比对 → 护盾
      const hit = pulse(lt, T.chk, T.chk + 1.2, 0.2) + pulse(lt, T.orig + 1.6, T.orig + 2.8, 0.2);
      s.slots.forEach((m, i) => setGlow(m.material, i === 1 ? PAL.lime : PAL.indigo, i === 1 ? 1.0 + 1.6 * hit : 0.9));
      s.bL.show(inn(lt, T.chk - 0.2));
      s.shield.show(eBack(P(lt, T.no - 0.1, T.no + 0.4)) * (1 - P(lt, T.db, T.db + 0.5)) + eBack(P(lt, T.orig + 1.6, T.orig + 2.0))); s.shield.color(PAL.lime, 1.8 + 0.5 * Math.sin(lt * 6));
      s.cnt.show(inn(lt, 0.6));
      w.vlt.open(0);
      // 返回上次的结果
      const rb = P(lt, T.ret, T.ret + 1.8), rp = mix([11, LANE.b[1], 1.6], LANE.a, eIO(rb));
      s.back.at(rp).show(rb > 0 && rb < 1 ? 1 : 0); s.backL.g.position.set(rp[0], rp[1] + 1.4, rp[2]); s.backL.show(rb > 0.03 && rb < 0.97 ? 1 : 0);
      // 自己的数据库：重复插入被唯一约束弹开
      const dk = P(lt, T.uq - 0.2, T.uq + 1.4);
      const dy = dk < 0.45 ? lerp(Y + 7, Y + 2.9, eIn(dk / 0.45)) : Y + 2.9 + hop((dk - 0.45) / 0.55) * 2.2;
      const dx = -12.4 + (dk > 0.45 ? (dk - 0.45) * 5 : 0);
      s.dupR.at([dx, dy, -3.4]).show(dk > 0 && dk < 1 ? 1 : 0).tint(dk > 0.45 ? PAL.red : PAL.cyan);
      s.bar.show(pulse(lt, T.uq + 0.3, T.after, 0.2));
      s.dupL.show(pulse(lt, T.uq + 0.5, T.after + 0.6, 0.3));
      w.db.fill(0.5);
      // 带原键多次重试，只生效一次
      s.multi.forEach((p, i) => { const t0 = T.orig + i * 0.35, q = P(lt, t0, t0 + 1.8), mp = mix(LANE.a, [10.6, LANE.a[1], 1.6], eIO(q)); p.at(mp).show(q > 0 && q < 1 ? 1 : 0); s.multiK[i].g.position.set(mp[0], mp[1] + 1.0, mp[2]); s.multiK[i].show(q > 0.02 && q < 0.98 ? 1 : 0); });
      s.cnt.set(lt > T.orig + 1.8 ? '扣款 ×1 · 只生效一次' : '扣款 ×1');
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.after), fadeOut(lt, d));
      H.card(1356, 600, 500, { tag: 'AFTER A TIMEOUT', title: '超时以后怎么办', lines: [['✓ 查原请求的状态', H.COL.lime], ['✓ 带原键重试', H.COL.lime], ['✕ 换一个新键再发', H.COL.red]], color: H.COL.amber, a });
    },
  },

  // ───────── 换个场景：通知去重，先查后发（ch10 dup） ─────────
  race: {
    mood: 'action', stage: '换个场景 · 通知去重',
    build(K) {
      const w = dupWorld(K, 26);
      const tDup = K.say('投递两次', -0.4), tRule = K.say('见过就丢'), tRace = K.say('两个 worker 可能同时'), tBoth = K.say('一起发出', -0.2), tTwo = K.say('手机响了两次', -0.6);
      const bits = pool(K, 4, 1.35);
      const pk = [orb(PAL.indigo), orb(PAL.indigo)].map((x) => place(K.root, x));
      const twice = place(K.root, label('✕ 同一条，响了两次', { size: 0.72, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), 17.2, CY + 7.6, 0.5);
      const evL = [0, 1, 2, 3].map(() => place(K.root, label('', { size: 0.5, color: '#ffe9c2', bg: 'rgba(40,30,8,0.82)', border: PAL.amber, font: MONO })));
      const plan = [
        { w: 0, arr: tDup - 0.2, send: tDup + 0.6, col: PAL.cyan, id: '#41' },   // #41 首投：没见过 → 发
        { w: 0, arr: tRule - 0.7, drop: true, col: PAL.cyan, id: '#41' },        // #41 重投：见过 → 丢
        { w: 0, arr: tRace - 0.1, send: tBoth, col: PAL.amber, id: '#42' },      // #42 两份同时到
        { w: 1, arr: tRace - 0.1, send: tBoth + 0.12, col: PAL.amber, id: '#42' },
      ];
      return { w, bits, pk, twice, evL, plan, tDup, tRule, tRace, tBoth, tTwo };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.35 * eOut(P(lt, s.tBoth, s.tTwo + 0.4)));
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([lerp(3.5, 5, p), 1, 0], lerp(-8, 6, p), 34, lerp(37, 35, p), 34);
      K.fx.dof(0.5, 0.26, 2.0);
      dupBase(s.w, lt);
      s.plan.forEach((pl, i) => {
        const b = s.bits[i], l = s.evL[i];
        let pos = approach(lt, pl.arr, pl.w), c = pl.col, vis = 1;
        if (!pos) { b.show(0); l.show(0); return; }
        if (pl.drop) { const k = P(lt, s.tRule + 0.4, s.tRule + 1.4); if (k > 0) c = 0x8a8aa8; pos.y -= eIn(k) * 1.6; vis = 1 - k; }
        if (pl.send != null && lt > pl.send) { const r = sendPath(s.w, pl.w, lt, pl.send); pos = r.p; vis = r.vis; }
        b.at(pos.x, pos.y, pos.z).face(Math.PI / 2).tint(c, 0.4).squash(1).show(vis);
        l.set(pl.id); l.g.position.set(pos.x, pos.y + 1.9, pos.z); l.show(vis > 0.3 && !(pl.send != null && lt > pl.send + 0.3) ? 1 : 0);
      });
      const cols = [PAL.cyan, PAL.amber, PAL.amber];
      deliver(s.w, lt, [s.plan[0].send + 1.9, s.tBoth + 1.9, s.tBoth + 2.02], cols);
      // 查重：worker 去问“见过吗？”
      const chk = (pk, side, t0) => { const k = P(lt, t0, t0 + 0.5), back = P(lt, t0 + 0.6, t0 + 1.0); const a = V(-3, Y + 2.9, side ? 4.4 : -4.4), bb = V(-7.6, Y + 3.2, -5.2); pk.at(k < 1 ? a.clone().lerp(bb, eIO(k)) : bb.clone().lerp(a, eIO(back)), (k > 0 && back < 1) ? 0.7 : 0); };
      if (lt < s.tRule - 1.0) chk(s.pk[0], 0, s.tDup - 0.5); else if (lt < s.tRace) chk(s.pk[0], 0, s.tRule - 0.7); else chk(s.pk[0], 0, s.tRace + 0.1);
      chk(s.pk[1], 1, s.tRace + 0.1);
      // worker 头顶的判断
      const wa = lt < s.tRule - 0.5 ? ['没见过 → 发', '#ffe7b0', pulse(lt, s.tDup + 0.2, s.tDup + 1.6, 0.2)]
        : lt < s.tRace + 0.6 ? ['见过 → 丢弃', '#e8e6ff', pulse(lt, s.tRule, s.tRace - 0.3, 0.2)] : ['没见过 → 发', '#ffe7b0', pulse(lt, s.tRace + 0.7, s.tBoth + 1.4, 0.2)];
      s.w.wl[0].set(wa[0], wa[1]).show(wa[2]);
      s.w.wl[1].set('没见过 → 发', '#ffe7b0').show(pulse(lt, s.tRace + 0.7, s.tBoth + 1.4, 0.2));
      s.twice.show(eOut(P(lt, s.tTwo - 0.2, s.tTwo + 0.3)));
      K.cam.shake(0.18 * pulse(lt, s.tTwo, s.tTwo + 1.0, 0.2));
    },
    hud(s, lt, d, H, K) {
      const t0 = K.say('按事件 ID 去重', -0.2);
      const a = eOut(P(lt, t0, t0 + 0.6)) * (1 - eIn(P(lt, s.tRace + 1.2, s.tRace + 1.7)));
      if (a <= 0) return;
      H.panel(620, 116, 600, 104, { accent: H.COL.indigo, a });
      H.txt('朴素的去重：先查后发', 646, 156, { size: 20, weight: 800, color: H.COL.indigo, ls: 3, a });
      H.txt('事件 ID 见过 → 丢弃　没见过 → 发送', 646, 200, { size: 28, weight: 700, a });
    },
  },

  // ───────── 原子占用 + 稳定幂等键（ch10 idem） ─────────
  claim: {
    mood: 'action', stage: '反击 · 原子占用',
    build(K) {
      const w = dupWorld(K, 28);
      const tClaim = K.say('原子占用'), tOne = K.say('只有一个 worker 能抢到'), tGive = K.say('另一个直接放弃'), tKey = K.say('稳定的幂等键'), tRetry = K.say('对方支持幂等'), tMem = K.say('记住');
      const s1 = tKey - 0.2, s2 = Math.max(tRetry + 0.4, tKey + 1.9);
      const tKnow = Math.max(K.say('重试也认得出', -0.2), s2 + 1.0), tNo = tKnow + 0.7;
      const bits = pool(K, 3, 1.35); // 0: A 手里的 #42   1: B 手里的 #42   2: A 重发
      const keysC = [coin(PAL.amber), coin(PAL.amber)].map((c) => place(K.root, c));
      const pk = [orb(PAL.amber), orb(PAL.amber), orb(PAL.amber)].map((x) => place(K.root, x));
      const lock = new THREE.Group(); place(K.root, lock, -7.6, Y, -5.2);
      const lr = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.1, 10, 64), glowMat(PAL.amber, 2.4)); lr.rotation.x = Math.PI / 2; lr.position.y = 1.4; lock.add(lr);
      const lr2 = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.06, 8, 64), glowMat(PAL.amber, 2)); lr2.rotation.x = Math.PI / 2; lr2.position.y = 2.6; lock.add(lr2);
      const shield = new THREE.Mesh(new THREE.SphereGeometry(4.2, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(PAL.lime, 0.7, { opacity: 0.2, additive: true, side: THREE.DoubleSide })); place(K.root, shield, 11, CY, 0);
      const lost = place(K.root, burst({ color: PAL.red, n: 20, spread: 1.8, up: 2, seed: 11 }));
      const keyL = place(K.root, label('幂等键 #42', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }));
      const okL = place(K.root, label('同一把键 → 不再发', { size: 0.66, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 11, CY + 4.6, 3.6);
      const one = place(K.root, label('✓ 只响一次', { size: 0.72, color: '#e6ffd6', bg: 'rgba(20,60,20,0.9)', border: PAL.lime }), 17.2, CY + 7.6, 0.5);
      const lockL = place(K.root, label('原子占用 #42', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), -7.6, Y + 6.0, -5.2);
      const lostL = place(K.root, label('✕ 响应丢失', { size: 0.58, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }));
      return { w, bits, keysC, pk, lock, lr, lr2, shield, lost, lostL, keyL, okL, one, lockL, tClaim, tOne, tGive, tKey, tRetry, tKnow, tNo, tMem, s1, s2 };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.3 * (1 - P(lt, 0.3, s.tOne + 1)));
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
      // A：拿到占用 → 带幂等键发送；B：放弃
      const bA = s.bits[0], bB = s.bits[1], bR = s.bits[2];
      let pa = approach(lt, tArr, 0), va = 1;
      if (pa && lt > s.s1) { const r = sendPath(s.w, 0, lt, s.s1); pa = r.p; va = r.at3P ? 0 : r.vis; }
      if (pa) bA.at(pa.x, pa.y, pa.z).face(Math.PI / 2).tint(PAL.cyan, 0.4).squash(1).show(va); else bA.show(0);
      const pb = approach(lt, tArr, 1), gk = P(lt, s.tGive + 0.2, s.tGive + 1.2);
      if (pb) { pb.y -= eIn(gk) * 1.6; bB.at(pb.x, pb.y, pb.z).face(Math.PI / 2).tint(gk > 0 ? 0x8a8aa8 : PAL.cyan, 0.3).squash(1).show(1 - gk); } else bB.show(0);
      let pr = null, vr = 0;
      if (lt > s.s2 - 0.4) { pr = workerBack(0); vr = eBack(P(lt, s.s2 - 0.4, s.s2)); if (lt > s.s2) { const r = sendPath(s.w, 0, lt, s.s2); pr = r.p; vr = r.vis * (1 - P(lt, s.tKnow + 0.4, s.tKnow + 1.0)); } }
      if (pr) bR.at(pr.x, pr.y, pr.z).face(Math.PI / 2).tint(PAL.cyan, 0.4).squash(1).show(vr); else bR.show(0);
      // 钥匙（幂等键）跟着 A 的消息
      const kf = P(lt, s.tOne + 0.2, s.tOne + 0.9);
      const keyOn = (c, pos, vis) => { c.g.position.set(pos.x, pos.y + 1.7 + Math.sin(lt * 3) * 0.08, pos.z); c.g.rotation.set(Math.PI / 2, 0, lt * 2); c.show(vis); };
      if (pa && kf > 0) { const from = V(-7.6, Y + 3.2, -5.2), to = V(pa.x, pa.y + 1.7, pa.z); if (kf < 1) { const kp = from.clone().lerp(to, eIO(kf)).add(V(0, hop(kf) * 1.5, 0)); s.keysC[0].g.position.copy(kp); s.keysC[0].g.rotation.set(Math.PI / 2, 0, lt * 4); s.keysC[0].show(0.9); } else keyOn(s.keysC[0], pa, va * 0.9); } else s.keysC[0].show(0);
      if (pr) keyOn(s.keysC[1], pr, vr * 0.9); else s.keysC[1].show(0);
      const kpos = pr && lt > s.s2 - 0.4 && vr > 0.05 ? pr : pa;
      if (kpos && lt > s.tKey - 0.2) { s.keyL.g.position.set(kpos.x, kpos.y + 2.9, kpos.z); s.keyL.show(eOut(P(lt, s.tKey - 0.2, s.tKey + 0.3)) * (kpos === pr ? vr : va)); } else s.keyL.show(0);
      // 第一次：第三方已接受并送到手机，但响应丢了
      deliver(s.w, lt, [s.s1 + 1.9], [PAL.cyan]);
      const rk = P(lt, s.s1 + 1.2, s.s1 + 1.7), cv = s.w.bA.curve; s.pk[2].color(PAL.indigo).at(cv.getPointAt(lerp(1, 0.5, eIO(rk))), rk > 0 && rk < 1 ? 0.7 : 0);
      const pl = cv.getPointAt(0.5); s.lost.at(pl.x, pl.y, pl.z).play(P(lt, s.s1 + 1.7, s.s1 + 2.7));
      s.lostL.g.position.set(pl.x, pl.y + 1.6, pl.z); s.lostL.show(pulse(lt, s.s1 + 1.8, s.s2 + 0.4, 0.25));
      // 第三方认出同一把键：护盾
      const sh = pulse(lt, s.tKnow - 0.1, d - 0.3, 0.3); s.shield.visible = sh > 0.02; s.shield.scale.set(Math.max(0.01, sh), Math.max(0.01, sh * 0.9), Math.max(0.01, sh));
      s.okL.show(eOut(P(lt, s.tKnow, s.tKnow + 0.4)));
      s.one.show(eOut(P(lt, s.tNo, s.tNo + 0.4)));
      s.w.wl[0].set('✓ 抢到占用', '#e6ffd6').show(pulse(lt, s.tOne + 0.3, s.tKey - 0.3, 0.2));
      s.w.wl[1].set('已被占用 → 放弃', '#e8e6ff').show(pulse(lt, s.tOne + 0.6, s.tKey + 1.0, 0.2));
    },
    hud(s, lt, d, H) {
      const a = eOut(P(lt, s.tMem - 0.2, s.tMem + 0.4)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      if (a <= 0) return;
      H.panel(560, 112, 800, 112, { accent: H.COL.lime, a });
      H.txt('✓ 至少一次 + 去重', 592, 160, { size: 30, weight: 800, color: H.COL.lime, a });
      H.txt('✕ 轻率承诺“恰好一次”', 592, 204, { size: 26, weight: 600, color: H.COL.red, a: a * eOut(P(lt, s.tMem + 1.4, s.tMem + 1.9)) });
      H.txt('外部服务要靠幂等键与对方配合', 1330, 204, { size: 20, weight: 600, align: 'right', color: H.COL.mute, a: a * eOut(P(lt, s.tMem + 2.2, s.tMem + 2.7)) });
    },
  },

  // ───────── 新做：去重记录与业务同一事务（自测题 Q01-05 的 E7 例子） ─────────
  tx: {
    mood: 'calm', stage: '装备 · 同事务去重',
    build(K) {
      const R = K.root;
      place(R, island({ r: 13, seed: 71, tiles: true }), -2, 0, 0);
      const bl = place(R, belt(5, PAL.cyan), -14.5, Y, 0);
      const wk = place(R, worker(PAL.cyan), -7, Y, 0); wk.g.rotation.y = Math.PI / 2; wk.g.scale.setScalar(1.3);
      const box = place(R, txBox(9, 4, 5.6, PAL.cyan), 0.5, Y, 0);
      const tbl = place(R, slab(3.2, 3.2, PAL.indigo, 0.35), -1.8, Y, 0);
      const acct = place(R, silo({ r: 1.2, h: 2.8, color: PAL.amber, layers: 2 }), 3, Y, 0);
      const recA = place(R, chip('E7', PAL.indigo, 2.4, 1.0)), recB = place(R, chip('E7', PAL.red, 2.4, 1.0));
      const ev = [0, 1].map(() => place(R, packet(PAL.amber, 0.7)));
      const evL = tag(R, '', 'warn', 0.54);
      const plus = coin(PAL.amber); place(R, plus);
      const ack = [0, 1].map(() => place(R, packet(PAL.lime, 0.5)));
      const lost = place(R, burst({ color: PAL.red, n: 18, spread: 1.6, up: 1.6 }));
      const bump = place(R, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.4, up: 1.2, seed: 5 }), -1.8, Y + 0.9, 0);
      const sh = place(R, ring(2.1, { color: PAL.red, w: 0.14, k: 2.2 }), -1.8, Y + 0.45, 0);
      const L = {
        q: tag(R, '消息队列', 'name', 0.56, -12, Y + 0.3, 2.4), wk: tag(R, '积分服务', 'name', 0.58, -7, Y + 4.2, 0),
        tbl: tag(R, '已处理事件表', 'name', 0.56, -1.8, Y + 5.0, 0), acct: tag(R, '', 'warn', 0.58, 3, Y + 5.0, 0),
        tx: tag(R, '同一个事务', 'info', 0.56, 0.5, Y + 0.2, 3.6), commit: tag(R, '✓ 提交', 'ok', 0.62, 0.5, Y + 6.3, 0),
        lostL: tag(R, '✕ 确认丢失', 'bad', 0.58), uq: tag(R, '✕ 唯一约束：E7 已存在', 'bad', 0.58, -1.8, Y + 3.4, 1.8), keep: tag(R, '✓ 没有多加', 'ok', 0.58, 3, Y + 3.8, 1.8),
      };
      const T = { e7: K.say('事件 E7', -0.4), tx: K.say('在同一个事务里', -0.3), ins: K.say('插入已处理记录', -0.2), add: K.say('再加十分', -0.2), commit: K.say('提交后才确认消息', -0.2), lostT: K.say('确认丢了', -0.4), re: K.say('E7 被重投', -0.4), uq: K.say('插入撞上唯一约束', -0.2), no: K.say('不再加分', -0.2), split: K.say('要是分两步做', -0.3) };
      const a1 = T.commit + 0.6, aL = Math.max(a1 + 0.7, T.lostT + 0.3), a2 = T.no + 0.4;
      const FRONT = [-5.4, Y + 1.9, 0], Q0 = [-14, Y + 0.75, 0], Q1 = [-9.8, Y + 0.75, 0], QA = [-11.2, Y + 1.2, 0];
      return { bl, wk, box, tbl, acct, recA, recB, ev, evL, plus, ack, lost, bump, sh, L, T, a1, aL, a2, FRONT, Q0, Q1, QA };
    },
    update(s, lt, d, K) {
      const T = s.T, F = s.FRONT;
      const cam = camK(lt, [[0, [-9, 15, 27], [-4, 1.5, 0]], [T.tx + 0.5, [-5, 15, 26], [-1.5, 2, 0]], [T.re - 0.4, [-8, 13, 25], [-3.5, 2, 0]], [T.uq + 0.6, [-4, 12, 23], [-1.5, 2, 0]], [d, [-6, 15, 28], [-2.5, 1.5, 0]]]);
      K.cam.set(cam[0], cam[1], 36);
      K.fx.dof(0.5, 0.24, 2.2);
      s.bl.flow(lt);
      s.wk.visor(PAL.cyan).work(lt, Math.max(pulse(lt, T.ins - 0.3, T.commit + 0.3, 0.2), pulse(lt, T.uq - 0.3, T.no + 0.3, 0.2)));
      // 事务框：提交时闪青柠，撞约束时闪红
      const bk = eBack(P(lt, T.tx, T.tx + 0.5)), cm = pulse(lt, T.commit, T.commit + 1.0, 0.15), cf = pulse(lt, T.uq + 0.3, T.no + 0.3, 0.15);
      s.box.show(bk); s.box.color(cm > 0.05 ? PAL.lime : cf > 0.05 ? PAL.red : PAL.cyan, 1.4 + cm + cf, 0.04);
      s.tbl.show(1); s.acct.fill(lt > T.add + 0.8 ? 0.62 : 0.45);
      // 第一次投递：E7 从队列到 worker
      const legs = (t) => [{ t0: t - 1.4, t1: t - 0.2, b: s.Q1, h: 0 }, { t0: t - 0.2, t1: t + 0.5, b: F, h: 1.5 }];
      const [p1] = route(lt, s.Q0, legs(T.e7)), [p2] = route(lt, s.Q0, legs(T.re + 0.6));
      const v1 = lt > T.e7 - 1.6 && lt < T.commit + 0.5, v2 = lt > T.re - 1.0 && lt < T.no + 0.4;
      s.ev[0].at(p1).show(v1 ? eBack(P(lt, T.e7 - 1.6, T.e7 - 1.2)) : 0);
      s.ev[1].at(p2).show(v2 ? eBack(P(lt, T.re - 1.0, T.re - 0.6)) : 0);
      const lp = v2 ? p2 : p1; s.evL.set(v2 ? 'E7（重投）' : 'E7 · 积分 +10'); s.evL.g.position.set(lp[0], lp[1] + 1.4, lp[2]); s.evL.show(v1 || v2 ? 1 : 0);
      // 插入已处理记录
      const ri = P(lt, T.ins, T.ins + 0.8);
      s.recA.g.position.set(...arc(F, [-1.8, Y + 0.38, 0], eIO(ri), 2)); s.recA.show(ri > 0 ? 1 : 0); s.recA.color(lt > T.uq + 0.3 && lt < T.no + 0.6 ? PAL.red : PAL.indigo, 1.6);
      // 账户 +10
      const ai = P(lt, T.add, T.add + 0.8);
      s.plus.g.position.set(...arc(F, [3, Y + 3.3, 0], eIO(ai), 2.5)); s.plus.g.rotation.set(Math.PI / 2, 0, lt * 5); s.plus.show(ai > 0 && ai < 1 ? 1 : 0);
      s.L.acct.set(`积分 ${lt > T.add + 0.8 ? 110 : 100}（示意）`).show(inn(lt, 0.6));
      // 确认（ack）：第一次在半路丢了，第二次送到
      const ap = (k) => arc([-7, Y + 2.8, 0], s.QA, k, 3);
      const k1 = P(lt, s.a1, s.aL) * 0.5, q1 = ap(k1);
      s.ack[0].at(q1).show(lt > s.a1 && lt < s.aL ? 1 : 0);
      const lpos = ap(0.5); s.lost.at(...lpos).play(P(lt, s.aL, s.aL + 1.0));
      s.L.lostL.g.position.set(lpos[0], lpos[1] + 1.4, lpos[2]); s.L.lostL.show(pulse(lt, s.aL, T.uq, 0.25));
      const k2 = P(lt, s.a2, s.a2 + 1.3); s.ack[1].at(ap(eIO(k2))).show(k2 > 0 && k2 < 1 ? 1 : 0);
      s.bl.color(pulse(lt, s.a2 + 1.2, s.a2 + 2.0, 0.2) > 0.1 ? PAL.lime : PAL.cyan);
      s.L.commit.show(pulse(lt, T.commit, s.aL, 0.25));
      // 重投：插入撞上唯一约束，弹回
      const dk = P(lt, T.uq - 0.3, T.uq + 1.3);
      const rp = dk < 0.5 ? arc(F, [-1.8, Y + 1.0, 0], eIO(dk / 0.5), 2) : arc([-1.8, Y + 1.0, 0], [-4.4, Y + 0.6, 2.2], (dk - 0.5) / 0.5, 2.4);
      s.recB.g.position.set(...rp); s.recB.show(dk > 0 && dk < 1 ? 0.9 * (1 - P(dk, 0.85, 1)) : 0);
      s.bump.play(P(lt, T.uq + 0.35, T.uq + 1.2));
      s.sh.show(pulse(lt, T.uq + 0.25, T.no + 0.8, 0.2)); s.sh.color(PAL.red, 2.0 + Math.sin(lt * 8) * 0.4);
      s.L.uq.show(pulse(lt, T.uq + 0.4, T.split, 0.3));
      s.L.keep.show(pulse(lt, T.no, d, 0.3));
      s.L.q.show(1); s.L.wk.show(1); s.L.tbl.show(inn(lt, 0.6)); s.L.tx.show(inn(lt, T.tx + 0.3) * (1 - P(lt, T.re - 0.6, T.re)));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      const a = pulse(lt, T.tx + 0.3, T.split - 0.1, 0.35);
      H.card(1340, 620, 520, { tag: 'ONE TRANSACTION', title: '一个事务，两件事', lines: [['① 插入已处理记录 E7', H.COL.ink], ['② 账户积分 +10', H.COL.amber], ['提交成功后，才确认消息', H.COL.mute]], color: H.COL.cyan, a, size: 24 });
      const b = Math.min(inn(lt, T.split), fadeOut(lt, d));
      H.card(1340, 620, 520, { tag: 'WHY TOGETHER', title: '分两步做会怎样', lines: [['先记 ID，再加分：崩溃 → 漏加', H.COL.red], ['先加分，再记 ID：崩溃 → 多加', H.COL.red], ['同一事务：一起成功或一起回滚', H.COL.lime]], color: H.COL.red, a: b, size: 24 });
    },
  },

  // ───────── 重试节奏：指数退避 + 死信（ch26 retry） ─────────
  backoff: {
    mood: 'action', stage: '装备 · 指数退避',
    build(K) {
      place(K.root, island({ r: 6, seed: 61, tiles: true }), -19, 0, 0);
      const exe = place(K.root, tower({ w: 2.6, d: 2.6, h: 4.6, color: 0x33437e, seed: 262, light: PAL.cyan }), -20.5, Y, -2);
      const exeL = tag(K.root, '调用方', 'name', 0.56, -20.5, Y + 7.2, -2);
      // 退避石阶：间隔 1、2、4、8（示意秒），石阶距离与间隔成正比
      const gaps = [1, 2, 4, 8], U = 2.2, x0 = -10;
      const xs = [x0]; gaps.forEach((g) => xs.push(xs[xs.length - 1] + g * U));
      const stM = mat(0x3a3570, { rough: 0.7, flat: true }), capM = mat(0x2c5e58, { rough: 0.8 });
      xs.forEach((x) => {
        const col = mesh(new THREE.CylinderGeometry(0.9, 0.5, 6, 6), stM); col.position.set(x, Y - 3.4, 0); K.root.add(col);
        const cap = mesh(new THREE.CylinderGeometry(1.6, 1.5, 0.5, 6), capM); cap.position.set(x, Y - 0.25, 0); K.root.add(cap);
      });
      const gates = xs.map((x) => place(K.root, ring(1.35, { color: PAL.cyan, w: 0.14, k: 1.8 }), x, Y + 0.02, 0));
      const gl = gaps.map((g, i) => tag(K.root, `等 ${g}s`, 'info', 0.62, (xs[i] + xs[i + 1]) / 2 + 0.9, Y + 2.6, 0, MONO));
      const rq = beam(xs.map((x) => [x, Y + 0.08, 1.9]), { color: PAL.amber, r: 0.07, k: 1.1, dash: 20 }); K.root.add(rq.g);
      const rqL = tag(K.root, '重试队列', 'warn', 0.6, x0 + 4, Y - 0.4, 3.2);
      place(K.root, island({ r: 4, seed: 66, deco: false, top: 0x4a2f4e }), xs[4] + 7, -3.5, 0);
      const dlq = place(K.root, tank({ r: 1.9, h: 2.4, color: PAL.red }), xs[4] + 7, -3.5 + Y, 0);
      const dlqL = tag(K.root, '死信队列 · 留给人调查', 'bad', 0.6, xs[4] + 7, -3.5 + Y + 4.2, 0);
      const pk = place(K.root, packet(PAL.amber, 0.75));
      const wait = place(K.root, ring(1.0, { color: PAL.amber, w: 0.1, k: 1.8 }));
      const fails = xs.map((x) => place(K.root, burst({ color: PAL.red, n: 12, size: 0.12, spread: 1.2, up: 1.2 }), x + 0.6, Y + 1.0, 0));
      const T = { start: K.say('重试也要讲节奏', 0.4), back: K.say('默认用指数退避', 0), jit: K.say('再加点随机抖动', -0.2), q: K.say('进重试队列', -0.4), dlq: K.say('送进死信队列', -0.6) };
      const hopD = 0.55, unit = Math.max(0.16, (T.dlq - 0.8 - T.start - 0.6 - 4 * hopD) / 15);
      const att = [T.start + 0.6]; gaps.forEach((g) => att.push(att[att.length - 1] + g * unit + hopD));
      return { exe, exeL, xs, gaps, gates, gl, rq, rqL, dlq, dlqL, pk, wait, fails, T, att, unit, hopD };
    },
    update(s, lt, d, K) {
      const T = s.T, xs = s.xs, A = s.att, top = Y + 0.4;
      let pos = [-16, top, 0], col = PAL.amber, wk = -1;
      if (lt < A[0] - 0.3) pos = arc([-16, top, 0], [xs[0], top, 0], eIO(P(lt, T.start - 0.6, A[0] - 0.3)), 2.5);
      else for (let i = 0; i < A.length; i++) {
        if (lt < A[i] - 0.3) break;
        const bump = P(lt, A[i] - 0.3, A[i] + 0.35);
        pos = [xs[i] + Math.sin(bump * Math.PI) * 0.6, top + hop(bump) * 0.5, 0];
        if (lt > A[i] && lt < A[i] + 0.5) col = PAL.red;
        const nx = A[i + 1];
        if (nx !== undefined && lt >= A[i] + 0.35) {
          const hs = nx - s.hopD - 0.3;
          if (lt < hs) { wk = P(lt, A[i] + 0.35, hs); }
          else pos = arc([xs[i], top, 0], [xs[i + 1], top, 0], eIO(P(lt, hs, nx - 0.3)), 1.5 + i * 0.8);
        }
        if (nx === undefined && lt > A[i] + 0.6) { const dk = P(lt, A[i] + 0.6, A[i] + 1.5); pos = arc([xs[i], top, 0], [xs[4] + 7, -3.5 + Y + 1.0, 0], eIn(dk), 2.5); col = PAL.red; }
      }
      const inDlq = lt > A[4] + 1.5;
      s.pk.at(pos).tint(col).show(lt < T.start - 0.6 ? 0 : 1);
      s.wait.g.position.set(pos[0], Y + 0.02, 0); s.wait.show(wk > 0 && wk < 1 ? 1 - wk * 0.6 : 0);
      s.gates.forEach((g, i) => { const hit = pulse(lt, A[i] - 0.05, A[i] + 0.7, 0.1); g.color(hit > 0.2 ? PAL.red : PAL.cyan, 1.8 + hit); });
      s.fails.forEach((f, i) => f.play(P(lt, A[i], A[i] + 0.7)));
      s.gl.forEach((l, i) => l.show(inn(lt, A[i] + 0.3)));
      s.rq.flow(lt * 0.6).draw(inn(lt, T.q, 0.8)); s.rqL.show(inn(lt, T.q));
      s.dlq.color(inDlq ? PAL.red : 0x884455); s.dlqL.show(inn(lt, A[4] + 0.6));
      s.exe.blink(lt); s.exeL.show(1 - inn(lt, A[0], 0.6));
      const fx = clamp(pos[0], -12, xs[4] + 5);
      const cx = lerp(fx, xs[4] + 3, P(lt, A[4] + 0.5, A[4] + 2.0) * 0.5);
      K.cam.set([cx - 1, 13, 28], [cx + 3, Y, 0], 42);
      K.fx.dof(0.5, 0.25, 2.0);
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.back), fadeOut(lt, d));
      H.card(1356, 330, 500, { tag: 'EXPONENTIAL BACKOFF', title: '每次等待翻一倍', lines: [['1s → 2s → 4s → 8s（示意）', H.COL.ink], ['再加随机抖动，错开重试', lt > s.T.jit ? H.COL.amber : H.COL.dim], ['到上限仍失败 → 死信队列', lt > s.T.dlq - 0.3 ? H.COL.red : H.COL.dim]], color: H.COL.amber, a });
    },
  },

  // ───────── 新做（ch22 道具）：幂等的边界——同一件事 vs 不同的人 ─────────
  scope: {
    mood: 'calm', stage: '取舍 · 幂等的边界',
    build(K) {
      const R = K.root;
      place(R, island({ r: 15, seed: 63, tiles: true }), 0, 0, 0);
      const G = [[-10.5, -3.4], [-10.5, 3.4]];
      const ks = G.map(([x, z]) => { const k = place(R, kiosk(), x - 2.6, Y, z); k.g.rotation.y = Math.PI / 2; return k; });
      const us = G.map(([x, z]) => place(R, bit({ color: PAL.cyan, scale: 1.2 }), x, Y, z));
      const uL = ['客人甲', '客人乙'].map((t, i) => tag(R, t, 'name', 0.54, G[i][0] + 0.4, Y + 0.1, G[i][1] + 1.8));
      const gt = place(R, gate({ w: 11, h: 3.4, color: PAL.pink, bars: 3 }), -2.5, Y, 0); gt.g.rotation.y = Math.PI / 2;
      const gtL = tag(R, '幂等键检查', 'ext', 0.6, -2.5, Y + 6.6, 0);
      const gg = place(R, gauge({ h: 5, r: 0.9, scale: 110, cap: 110, color: PAL.cyan }), 9, Y, 0); gg.set(109);
      const ggL = tag(R, '', 'name', 0.6, 9, Y + 7.4, 0);
      const cc = place(R, ring(2.8, { color: PAL.amber, w: 0.16, k: 2.2 }), 9, Y + 0.06, 0);
      const ccL = tag(R, '并发控制 · 第十一课', 'warn', 0.6, 9, Y + 0.4, 3.6);
      const pk = [0, 1, 2].map((i) => place(R, packet(i === 2 ? PAL.indigo : PAL.cyan, 0.6)));
      const pkL = ['R7', 'R7', 'R8'].map((t) => tag(R, t, 'warn', 0.56, 0, 0, 0, MONO));
      const boom = place(R, burst({ color: PAL.pink, n: 20, spread: 1.8, up: 1.6 }));
      const T = { r7: K.say('同一张订单 R7', -0.3), twice: K.say('提交两次', -0.2), blk: K.say('第二次被挡下', -0.5), r8: K.say('另一位客人的 R8', -0.3), pass: K.say('照样放行', -0.3), last: K.say('最后一间房给谁', -0.3), cc: K.say('第十一课的并发控制', -0.2), cmp: K.say('幂等管同一件事', -0.2) };
      const SRC = [[-9.6, Y + 2.0, -3.4], [-9.6, Y + 2.0, 3.4]], GA = [[-2.5, Y + 2.2, -1.8], [-2.5, Y + 2.2, 1.8]], W1 = [6.2, Y + 1.4, -1.5], W2 = [6.2, Y + 1.4, 1.5];
      return { ks, us, uL, gt, gtL, gg, ggL, cc, ccL, pk, pkL, boom, T, SRC, GA, W1, W2 };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-6, 25, 21], [-1.5, 1, 0]], [T.blk + 0.4, [-5, 24, 20], [-1.5, 1, 0]], [T.last, [-1, 24, 21], [1.5, 1, 0]], [d, [0, 25, 22], [2, 1, 0]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.24, 2.2);
      const { SRC, GA, W1, W2 } = s;
      // R7 首次：过检查，到库存前等着
      const a0 = T.r7, a1 = a0 + 1.0, a2 = a1 + 1.0;
      const p0 = lt < a1 ? arc(SRC[0], GA[0], eIO(P(lt, a0, a1)), 2) : arc(GA[0], W1, eIO(P(lt, a1, a2)), 1.5);
      // R7 第二次：被挡下、弹回
      const b0 = T.twice + 0.2, b1 = Math.max(b0 + 0.8, T.blk), b2 = b1 + 1.4;
      const p1 = lt < b1 ? arc(SRC[0], [GA[0][0] - 0.6, GA[0][1], GA[0][2]], eIO(P(lt, b0, b1)), 2) : arc([GA[0][0] - 0.6, GA[0][1], GA[0][2]], [SRC[0][0], SRC[0][1] + 0.6, SRC[0][2]], eIO(P(lt, b1, b2)), 2.5);
      // R8：另一件事，放行
      const c0 = T.r8, c1 = c0 + 1.0, c2 = Math.max(c1 + 1.0, T.pass + 0.4);
      const p2 = lt < c1 ? arc(SRC[1], GA[1], eIO(P(lt, c0, c1)), 2) : arc(GA[1], W2, eIO(P(lt, c1, c2)), 1.5);
      const contend = pulse(lt, T.last, d, 0.3), jig = (i) => contend * Math.sin(lt * 7 + i) * 0.12;
      s.pk[0].at([p0[0], p0[1] + jig(0), p0[2]]).tint(contend > 0.1 ? PAL.amber : PAL.cyan).show(lt > a0 - 0.2 ? 1 : 0);
      s.pk[1].at(p1).tint(lt > b1 ? PAL.lime : PAL.cyan).show(lt > b0 - 0.2 && lt < b2 + 1.2 ? 1 - P(lt, b2 + 0.6, b2 + 1.2) : 0);
      s.pk[2].at([p2[0], p2[1] + jig(1), p2[2]]).tint(contend > 0.1 ? PAL.amber : PAL.indigo).show(lt > c0 - 0.2 ? 1 : 0);
      const lab = [[p0, lt > a0 - 0.2, 'R7'], [p1, lt > b0 - 0.2 && lt < b2 + 0.8, lt > b1 ? '返回原 R7 的结果' : 'R7（再次提交）'], [p2, lt > c0 - 0.2, 'R8']];
      lab.forEach(([p, on, t], i) => { s.pkL[i].set(t); restyle(s.pkL[i], i === 1 && lt > b1 ? 'ok' : 'warn'); s.pkL[i].g.position.set(p[0], p[1] + 1.1, p[2]); s.pkL[i].show(on ? 1 : 0); });
      // 闸门：放行时抬起，挡下时变红
      const open = Math.max(pulse(lt, a1 - 0.4, a1 + 0.5, 0.2), pulse(lt, c1 - 0.4, c1 + 0.5, 0.2));
      const blocked = pulse(lt, b1 - 0.05, b1 + 1.0, 0.1);
      s.gt.open(open * 0.9); s.gt.color(blocked > 0.2 ? PAL.red : PAL.pink); s.gt.lamp(blocked > 0.2 ? PAL.red : PAL.lime);
      s.boom.at(...GA[0]).play(P(lt, b1, b1 + 0.9));
      s.us.forEach((u, i) => u.at(SRC[i][0] - 0.2, Y + hop(pulse(lt, [a0, c0][i] - 0.3, [a0, c0][i] + 0.1, 0.1) * 0.5) * 0.4, SRC[i][2]).look(-13, SRC[i][2]).show(1));
      s.ks.forEach((k, i) => k.btn(pulse(lt, [a0, c0][i] - 0.3, [a0, c0][i] + 0.2, 0.1) > 0.3 || (i === 0 && pulse(lt, b0 - 0.3, b0 + 0.2, 0.1) > 0.3) ? PAL.amber : PAL.cyan));
      // 库存：剩 1 间，两个请求
      s.gg.limit(contend > 0.1 ? PAL.amber : PAL.amber, 2.0 + contend * Math.abs(Math.sin(lt * 5)));
      s.ggL.set(contend > 0.1 ? '已订 109 · 上限 110 · 两个请求' : '已订 109 · 上限 110').show(1); restyle(s.ggL, contend > 0.1 ? 'warn' : 'name');
      s.cc.show(eBack(P(lt, T.cc, T.cc + 0.5))); s.cc.color(PAL.amber, 1.8 + 0.4 * Math.sin(lt * 4));
      s.ccL.show(inn(lt, T.cc + 0.2));
      s.gtL.show(1); s.uL.forEach((l) => l.show(1));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.cmp), fadeOut(lt, d));
      H.card(1330, 640, 530, { tag: 'TWO LAYERS · 两道关', title: '别把两件事混了', lines: [['幂等键：同一件事做几次', H.COL.pink], ['库存控制：不同的人能买几份', H.COL.amber]], color: H.COL.pink, a, size: 24 });
    },
  },

  // ───────── 新做：幂等的代价 ─────────
  cost: {
    mood: 'calm', stage: '代价 · 幂等不是免费的',
    build(K) {
      const R = K.root;
      place(R, island({ r: 14, seed: 91, tiles: true }), 0, 0, 0);
      const caller = place(R, tower({ w: 2.6, d: 2.6, h: 4.6, color: 0x33437e, seed: 262, light: PAL.cyan }), -11.5, Y, -3.5);
      const svc = place(R, tower({ w: 3.2, d: 3.2, h: 6, color: 0x3b3f82, seed: 261 }), 11, Y, -3.5);
      const store = place(R, silo({ r: 1.1, h: 2.4, color: PAL.indigo, layers: 2 }), 11.5, Y, 2.8);
      const KEYS = ['A1 · $3', 'A2 · $8', 'A3 · $5', 'A4 · $2', 'A5 · $3', 'A6 · $9'], X0 = -6.5, DX = 2.6, ZS = -1.8;
      const chips = KEYS.map((k, i) => place(R, chip(k, PAL.cyan, 2.3, 1.0), X0 + i * DX, Y, ZS));
      const win = bracket(ZS - 1.0, ZS + 1.0, PAL.lime); place(R, win);
      const winL = tag(R, '', 'ok', 0.56);
      const shelfL = tag(R, '已存的幂等键（示意）', 'name', 0.54, 0, Y + 0.2, ZS - 2.0);
      const late = place(R, packet(PAL.cyan, 0.7)), lateL = tag(R, 'A1 迟到的重试', 'warn', 0.54);
      const diff = place(R, packet(PAL.cyan, 0.7)), diffL = tag(R, 'A5 · $5', 'warn', 0.54, 0, 0, 0, MONO);
      const boom = place(R, burst({ color: PAL.red, n: 26, spread: 2.4, up: 2.4 }), 11, Y + 3, -1.6);
      const bump = place(R, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.4, up: 1.2, seed: 4 }));
      const L = { none: tag(R, '查无此键 → 放行', 'warn', 0.56), again: tag(R, '✕ 又执行了一次', 'bad', 0.62, 11, Y + 8.6, -3.5), rej: tag(R, '✕ 同键不同金额 → 拒绝', 'bad', 0.58), caller: tag(R, '调用方', 'name', 0.56, -11.5, Y + 6.8, -3.5), svc: tag(R, '服务端', 'name', 0.56, 11, Y + 8.6, -3.5), store: tag(R, '键存储', 'name', 0.54, 11.5, Y + 3.6, 2.8) };
      const xI = place(R, island({ r: 6, seed: 93, top: EXT, deco: false }), 4, -3, -30);
      const xT = place(R, tower({ w: 2.8, d: 2.8, h: 5, color: 0x2f3368, light: PAL.amber, seed: 94 }), 4, -3 + Y, -30);
      const xL = tag(R, '外部服务：不支持幂等？', 'ext', 0.6, 4, -3 + Y + 7.4, -30);
      const qb = beam([[10, Y + 4, -5], [8, Y + 7, -18], [5, -3 + Y + 3.5, -27]], { color: PAL.amber, r: 0.08, k: 1.3, dash: 14 }); R.add(qb.g);
      const qL = tag(R, '查询 + 对账', 'warn', 0.6, 9.5, Y + 5.2, -11);
      const T = { store: K.say('每个键都要存下来', -0.3), ret: K.say('保留期要盖住', -0.3), early: K.say('过期太早', -0.3), late: K.say('迟到的重试', -0.6), diff: K.say('同一个键带着不同金额', -0.4), rej: K.say('直接拒绝', -0.3), ext: K.say('对方不支持幂等', -0.3), risk: K.say('承认重复的风险', -0.2), recon: K.say('靠查询和对账', -0.3) };
      return { caller, svc, store, chips, win, winL, shelfL, late, lateL, diff, diffL, boom, bump, L, xI, xT, xL, qb, qL, T, X0, DX, ZS };
    },
    update(s, lt, d, K) {
      const T = s.T, X0 = s.X0, DX = s.DX, ZS = s.ZS;
      const cam = camK(lt, [[0, [-3, 13, 21], [0, 1.2, -1]], [T.early + 0.8, [-4, 13, 21], [-1, 1.2, -1]], [T.late + 0.4, [-3, 15, 25], [0, 1.5, 0]], [T.diff + 0.2, [-1, 15, 25], [1, 1.5, 0]], [T.ext + 0.8, [-2, 20, 30], [2, 0, -10]], [d, [-1, 20, 31], [2, 0, -10]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      s.caller.blink(lt); s.svc.blink(lt);
      // 键一个个存下来，存储随之涨
      s.chips.forEach((c, i) => {
        const appear = eBack(P(lt, T.store + i * 0.25, T.store + i * 0.25 + 0.4));
        const exp = i < 3 ? eIn(P(lt, T.early + 0.3 + i * 0.15, T.early + 1.0 + i * 0.15)) : 0;
        c.show(appear * (1 - exp)); c.g.position.y = Y - exp * 0.6;
        const isA5 = i === 4, rej = isA5 ? pulse(lt, T.diff + 1.1, T.rej + 1.6, 0.15) : 0;
        c.color(rej > 0.2 ? PAL.red : exp > 0.05 ? 0x666688 : PAL.cyan, 1.4 + rej);
      });
      s.store.fill(0.2 + 0.5 * eOut(P(lt, T.store, T.store + 1.8)));
      // 保留期窗口：先覆盖全部，再缩短到后三个
      const xa = X0 - 1.4, xb = X0 + 5 * DX + 1.4, sh = eIO(P(lt, T.early, T.early + 0.8));
      const wa = inn(lt, T.ret);
      s.win.set(lerp(xa, X0 + 3 * DX - 1.4, sh), xb, Y + 0.15).color(sh > 0.5 ? PAL.red : PAL.lime, 1.6).show(wa);
      s.winL.set(sh > 0.5 ? '保留期太短' : '保留期 ≥ 可能重试的时长'); restyle(s.winL, sh > 0.5 ? 'bad' : 'ok');
      s.winL.g.position.set((lerp(xa, X0 + 3 * DX - 1.4, sh) + xb) / 2, Y + 0.3, ZS + 1.9); s.winL.show(wa * (1 - P(lt, T.diff - 0.3, T.diff)));
      // 迟到的重试：A1 已过期 → 查无此键 → 又执行一次
      const Z2 = 2.4, l0 = T.late, l1 = l0 + 1.1, l2 = l1 + 0.7, l3 = l2 + 1.2;
      let lp;
      if (lt < l1) lp = mix([-11, Y + 1.4, Z2], [X0, Y + 1.4, Z2], eIO(P(lt, l0, l1)));
      else if (lt < l2) lp = [X0, Y + 1.4 + hop(P(lt, l1, l2)) * 0.3, Z2];
      else lp = arc([X0, Y + 1.4, Z2], [10.4, Y + 2.0, -1.6], eIO(P(lt, l2, l3)), 2.5);
      s.late.at(lp).tint(lt > l3 - 0.2 ? PAL.red : PAL.cyan).show(lt > l0 - 0.2 && lt < l3 + 0.2 ? 1 : 0);
      s.lateL.g.position.set(lp[0], lp[1] + 1.2, lp[2]); s.lateL.show(lt > l0 - 0.2 && lt < l3 ? 1 : 0);
      s.L.none.g.position.set(X0, Y + 3.4, Z2 - 0.5); s.L.none.show(pulse(lt, l1, l3, 0.2));
      s.boom.play(P(lt, l3, l3 + 1.0)); s.svc.hot(pulse(lt, l3, l3 + 1.6, 0.2));
      s.L.again.show(pulse(lt, l3 + 0.1, T.diff + 0.8, 0.25)); s.L.svc.show(1 - pulse(lt, l3, T.diff + 0.9, 0.2));
      // 同键不同金额：拒绝
      const xA5 = X0 + 4 * DX, d0 = T.diff, d1 = d0 + 1.1, d2 = d1 + 1.2;
      const dp = lt < d1 ? mix([-11, Y + 1.4, Z2], [xA5, Y + 1.4, Z2], eIO(P(lt, d0, d1))) : arc([xA5, Y + 1.4, Z2], [xA5 - 3, Y + 1.0, Z2 + 1.2], P(lt, d1, d2), 2);
      s.diff.at(dp).tint(lt > d1 ? PAL.red : PAL.cyan).show(lt > d0 - 0.2 && lt < d2 ? 1 - P(lt, d2 - 0.3, d2) : 0);
      s.diffL.g.position.set(dp[0], dp[1] + 1.1, dp[2]); s.diffL.show(lt > d0 - 0.2 && lt < d2 - 0.2 ? 1 : 0);
      s.bump.at(xA5, Y + 1.4, Z2 - 0.6).play(P(lt, d1, d1 + 0.8));
      s.L.rej.g.position.set(xA5 + 1.5, Y + 5.0, Z2 - 1.2); s.L.rej.show(pulse(lt, d1, T.ext + 0.4, 0.25));
      // 外部服务不支持幂等：查询 + 对账
      s.xL.show(inn(lt, T.ext)); s.xT.blink(lt);
      s.qb.flow(lt).draw(eOut(P(lt, T.recon - 0.2, T.recon + 0.8))); s.qL.show(inn(lt, T.recon + 0.3));
      s.shelfL.show(inn(lt, T.store) * (1 - P(lt, T.late, T.late + 0.5)));
      s.L.caller.show(1); s.L.store.show(inn(lt, T.store));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.risk), fadeOut(lt, d));
      H.card(1330, 330, 530, { tag: 'COST · 代价', title: '幂等不是免费的', lines: [['键要存，保留期盖住重试期', H.COL.ink], ['同键不同参数 → 拒绝', H.COL.red], ['对方不支持 → 查询 + 对账', H.COL.amber]], color: H.COL.amber, a, size: 24 });
    },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const w = bridgeWorld(K.root);
      const fw = Array.from({ length: 8 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      const cs = Array.from({ length: 8 }, (_, i) => courier(K.root, [PAL.lime, PAL.cyan, PAL.amber][i % 3]));
      K.meta.stars[0].at = K.say('超时即未知', -0.3); K.meta.stars[1].at = K.say('同一件事一把键', -0.3); K.meta.stars[2].at = K.say('重试有节奏', -0.3);
      return { w, fw, cs };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-20, -30, p), lerp(20, 28, p), lerp(42, 50, p)], [0, lerp(2, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      const w = s.w; w.exe.blink(lt); w.vlt.open(0.6).inner(PAL.lime, 1.2).sign(PAL.lime, 1.6);
      Object.values(w.names).forEach((n) => n.show(0));
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.2; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 10; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
      s.cs.forEach(({ b, c }, i) => { const a = (i / 8) * 6.28 + lt * 0.4; b.at(-15 + Math.cos(a) * 4.5, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.5, Math.sin(a) * 4.5 + 1).face(a + Math.PI).show(1); c.g.rotation.y = lt * 3 + i; });
    },
    cues: () => Array.from({ length: 8 }, (_, i) => [0.6 + i * 1.2, 'firework']),
  },
};

// ───────── 音效节拍 ─────────
scenes.title.cues = () => [[3.4, 'packet', 0.4], [8.4, 'packet', 0.4]];
scenes.timeout.cues = (K, s) => [[s.T.req, 'packet', 0.6], [s.T.know - 0.2, 'tick', 0.6], [s.T.a + 1.3, 'pop', 0.4], [s.T.b + 0.3, 'coin', 0.5], [s.T.b + 2.4, 'pop', 0.4]];
scenes.dup.cues = (K, s) => [[s.T.retry, 'packet', 0.6], [s.T.again, 'coin', 0.7], [s.T.again + 0.8, 'impact', 0.9], [s.T.tap + 0.35, 'select', 0.6], [s.T.tap + 0.8, 'select', 0.6]];
scenes.idem.cues = (K, s) => [[s.T.key, 'select', 0.6], [s.T.go, 'packet', 0.5], [s.T.chk, 'chime', 0.6], [s.T.no, 'shield', 0.8], [s.T.ret, 'packet', 0.5], [s.T.uq + 0.4, 'deny', 0.7], [s.T.orig, 'packet', 0.4], [s.T.orig + 1.7, 'shield', 0.5]];
scenes.race.cues = (K, s) => [[s.plan[0].send, 'whoosh', 0.4], [s.plan[0].send + 1.9, 'pop', 0.6], [s.tRule + 0.4, 'deny', 0.5], [s.tRace + 0.1, 'packet', 0.5], [s.tBoth, 'whoosh', 0.5], [s.tBoth + 1.9, 'pop', 0.7], [s.tBoth + 2.02, 'pop', 0.7], [s.tTwo, 'deny', 0.7]];
scenes.claim.cues = (K, s) => [[s.tClaim, 'lock', 0.8], [s.tOne + 0.3, 'coin', 0.7], [s.tGive + 0.2, 'deny', 0.5], [s.s1 + 1.9, 'pop', 0.7], [s.s1 + 1.7, 'impact', 0.5], [s.tKnow, 'shield', 0.8]];
scenes.tx.cues = (K, s) => [[s.T.e7 - 0.2, 'jump', 0.5], [s.T.tx, 'lock', 0.6], [s.T.ins + 0.8, 'drop', 0.6], [s.T.add + 0.8, 'coin', 0.6], [s.T.commit, 'chime', 0.6], [s.a1, 'packet', 0.5], [s.aL, 'impact', 0.7], [s.T.re + 1.1, 'jump', 0.5], [s.T.uq + 0.35, 'deny', 0.7], [s.a2, 'packet', 0.5], [s.a2 + 1.3, 'pass', 0.6]];
scenes.backoff.cues = (K, s) => [...s.att.map((a) => [a, 'deny', 0.5]), ...s.att.slice(1).map((a) => [a - s.hopD - 0.3, 'jump', 0.4]), [s.att[4] + 1.5, 'drop', 0.7]];
scenes.scope.cues = (K, s) => [[s.T.r7, 'packet', 0.5], [s.T.r7 + 1.0, 'pass', 0.5], [s.T.twice + 0.2, 'packet', 0.5], [Math.max(s.T.twice + 1.0, s.T.blk), 'shield', 0.7], [s.T.r8, 'packet', 0.5], [s.T.r8 + 1.0, 'pass', 0.5], [s.T.cc, 'lock', 0.6]];
scenes.cost.cues = (K, s) => [...[0, 1, 2, 3, 4, 5].map((i) => [s.T.store + i * 0.25, 'pop', 0.35]), [s.T.early + 0.3, 'rewind', 0.4], [s.T.late, 'packet', 0.5], [s.T.late + 3.0, 'impact', 0.8], [s.T.diff + 1.1, 'deny', 0.7], [s.T.recon, 'whoosh', 0.5]];
