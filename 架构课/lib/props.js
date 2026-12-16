// 架构课 · 公共道具与小工具（从第 12 课抽出：来自闯关动画 ch26 / ch10 / ch22 的道具，以及几个常用的动画小工具）
// 用法：import { worker, belt, phone, slab, chip, tag, camK } from '../lib/props.js';
// 各课可直接用；要改造就复制到自己的 scenes.js 里改名，不要改这个文件（多课共用，改了会影响已出片的课）。
import { THREE, PAL, V, halo, mesh, mat, glowMat, setGlow, place, canvasTex, label, coin, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, hop, keys, rnd } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));
export const inn = (lt, t, f = 0.45) => eOut(P(lt, t, t + f));
export const ST = {
  info: { color: '#e6e4ff' },
  name: { color: '#e0e1ff', border: PAL.indigo },
  ok: { color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime },
  bad: { color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red },
  warn: { color: '#ffe9c2', bg: 'rgba(70,46,8,0.88)', border: PAL.amber },
  ext: { color: '#ffd6f1', bg: 'rgba(70,14,60,0.86)', border: PAL.pink },
};
export const tag = (root, text, st = 'info', size = 0.62, x = 0, y = 0, z = 0, font = SANS) => place(root, label(text, { size, font, ...ST[st] }), x, y, z);
export const restyle = (l, st) => { const s = ST[st]; l.L.color = s.color; l.L.bg = s.bg || 'rgba(14,16,44,0.82)'; l.L.border = s.border == null ? null : '#' + s.border.toString(16).padStart(6, '0'); return l; };
/** 抛物线跳跃：a→b，k∈[0,1]，h 为额外高度 */
export const arc = (a, b, k, h = 2) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + hop(k) * h, lerp(a[2], b[2], k)];
/** 沿多段跳跃移动：legs=[{t0,t1,b,h}]，返回 [pos, 是否在空中] */
export function route(lt, start, legs) {
  let p = start;
  for (const L of legs) { if (lt < L.t0) return [p, false]; if (lt < L.t1) return [arc(p, L.b, eIO(P(lt, L.t0, L.t1)), L.h ?? 2), true]; p = L.b; }
  return [p, false];
}
export const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
/** 镜头关键帧：ks=[[t,[pos],[tgt]]]，返回 [pos, tgt] */
export const camK = (lt, ks) => { const v = keys(lt, ks.map(([t, p, q]) => [t, [...p, ...q]])); return [v.slice(0, 3), v.slice(3)]; };

// ───────── 道具（来自 ch26） ─────────
/** PSP 金库：柱廊 + 金字塔顶 + 圆形金库门 */
export function vault({ s = 1 } = {}) {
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
export function keyProp(color = PAL.amber) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.8, roughness: 0.25, emissive: color, emissiveIntensity: 0.35, clearcoat: 1 });
  const r = mesh(new THREE.TorusGeometry(0.4, 0.13, 10, 24), m); r.position.x = -0.75; g.add(r);
  const sh = mesh(new THREE.BoxGeometry(1.25, 0.16, 0.16), m); sh.position.x = 0.25; g.add(sh);
  for (const [x, h] of [[0.55, 0.38], [0.8, 0.26]]) { const t = mesh(new THREE.BoxGeometry(0.14, h, 0.14), m); t.position.set(x, -h / 2, 0); g.add(t); }
  return { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); } };
}
/** 数据包：发光小方块（at 收数组） */
export function packet(color, s = 0.55) {
  const g = new THREE.Group(); const m = glowMat(color, 1.7);
  g.add(new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.18), m)); const h = halo(color, s * 3, 0.45); g.add(h);
  const o = { g, at(p) { g.position.set(p[0], p[1], p[2]); return o; }, show(k) { g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); return o; }, tint(c) { setGlow(m, c, 1.7); h.material.color.set(c).multiplyScalar(0.45); return o; } };
  return o;
}
/** 带发光边框的平台 */
export function slab(w, d, color, h = 0.4) {
  const g = new THREE.Group();
  const b = mesh(new RoundedBoxGeometry(w, h, d, 3, 0.12), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); b.position.y = h / 2; g.add(b);
  const em = glowMat(color, 1.6);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, h + 0.02, sz); g.add(e); }
  const o = { g, color(c, k = 1.6) { setGlow(em, c, k); return o; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; } };
  return o;
}
/** 记录卡片：slab + 顶面文字（从 ch26 recTile 改成可变尺寸） */
export function chip(text, color, w = 2.6, d = 1.0) {
  const s = slab(w, d, color, 0.3);
  const t = canvasTex(Math.round(w * 160), Math.round(d * 160), (x, W, H) => { x.fillStyle = '#14163a'; x.fillRect(0, 0, W, H); x.fillStyle = '#f4f1ff'; x.font = `700 ${Math.round(H * 0.56)}px ${SANS}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, W / 2, H / 2 + 4); });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.25, d - 0.2), new THREE.MeshBasicMaterial({ map: t, toneMapped: false, transparent: true }));
  p.rotation.x = -Math.PI / 2; p.position.y = 0.33; s.g.add(p); s.face = p.material;
  return s;
}
/** 雾（超时）：一组慢慢漂移的半透明云团 */
export function fogBank(root, cx, cz, n = 16, spread = 6, y0 = 1.2) {
  const tex = canvasTex(256, 256, (x, w) => { const gr = x.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, w, w); });
  const sp = Array.from({ length: n }, (_, i) => {
    const m = new THREE.SpriteMaterial({ map: tex, color: 0xa8a2d8, transparent: true, opacity: 0, depthWrite: false });
    const s = new THREE.Sprite(m); s.renderOrder = 9; root.add(s);
    return { s, m, x: cx + (rnd(i * 3 + 1) - 0.5) * spread * 2, y: y0 + 0.6 + rnd(i * 5 + 2) * 3.4, z: cz + (rnd(i * 7 + 3) - 0.5) * 6, sc: 4.5 + rnd(i * 11) * 4, ph: rnd(i * 13) * 6.28 };
  });
  return { set(lt, k) { for (const f of sp) { f.s.position.set(f.x + Math.sin(lt * 0.4 + f.ph) * 1.2, f.y + Math.sin(lt * 0.6 + f.ph) * 0.25, f.z); f.s.scale.setScalar(f.sc * (0.85 + 0.15 * k)); f.m.opacity = 0.4 * k; f.s.visible = k > 0.01; } } };
}
/** 硬币堆：count(n) 显示 n 枚 */
export function coinStack(root, x, y, z, n = 6) {
  const cs = Array.from({ length: n }, (_, i) => { const c = coin(); c.g.rotation.x = -Math.PI / 2; place(root, c, x, y + 0.08 + i * 0.15, z); return c; });
  return { cs, count(k) { cs.forEach((c, i) => c.show(i < k ? 1 : 0)); } };
}

// ───────── 道具（来自 ch10） ─────────
/** worker 机器人：visor 朝 +z（放置时转 π/2 朝 +x） */
export function worker(color = PAL.cyan) {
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
export function phone() {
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
export function belt(len, color) {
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
export function orb(color) {
  const g = new THREE.Group(); const m = glowMat(color, 2.4); g.add(new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.5, 0.5, 2, 0.1), m)); g.add(halo(color, 2, 0.8));
  const o = { g, at(p, s = 1) { g.position.copy(p); g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; }, color(c) { setGlow(m, c, 2.4); return o; } };
  return o;
}

// ───────── 道具（来自 ch22） ─────────
/** 订房终端 */
export function kiosk() {
  const g = new THREE.Group();
  const p = mesh(new RoundedBoxGeometry(1.2, 2.2, 0.9, 3, 0.15), mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 })); p.position.y = 1.1; g.add(p);
  const hd = mesh(new RoundedBoxGeometry(2.2, 1.6, 0.3, 3, 0.12), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })); hd.position.set(0, 2.9, 0.1); hd.rotation.x = -0.25; g.add(hd);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.3), glowMat(0x2a3a8a, 1.0)); scr.position.set(0, 2.92, 0.27); scr.rotation.x = -0.25; g.add(scr);
  const bm = glowMat(PAL.cyan, 1.6); const btn = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.36), bm); btn.position.set(0, 2.62, 0.34); btn.rotation.x = -0.25; g.add(btn);
  return { g, btn(c, k = 1.6) { setGlow(bm, c, k); } };
}
/** 库存量规：玻璃柱 + 液位（已订）+ 上限环 */
export function gauge({ h = 5, r = 0.8, scale = 110, cap = 110, color = PAL.cyan } = {}) {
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
export function txBox(w, h, d, color = PAL.cyan) {
  const g = new THREE.Group(), em = glowMat(color, 1.6);
  const E = [[w, 0.1, 0.1, 0, 0, d / 2], [w, 0.1, 0.1, 0, 0, -d / 2], [w, 0.1, 0.1, 0, h, d / 2], [w, 0.1, 0.1, 0, h, -d / 2], [0.1, h, 0.1, w / 2, h / 2, d / 2], [0.1, h, 0.1, -w / 2, h / 2, d / 2], [0.1, h, 0.1, w / 2, h / 2, -d / 2], [0.1, h, 0.1, -w / 2, h / 2, -d / 2], [0.1, 0.1, d, w / 2, h, 0], [0.1, 0.1, d, -w / 2, h, 0], [0.1, 0.1, d, w / 2, 0, 0], [0.1, 0.1, d, -w / 2, 0, 0]];
  for (const [a, b, c, x, y, z] of E) { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), em); m.position.set(x, y, z); g.add(m); }
  const gm = new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.05, roughness: 0.1, depthWrite: false });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gm); glass.position.y = h / 2; g.add(glass);
  return { g, color(c, k = 1.6, op = 0.05) { setGlow(em, c, k); gm.color.set(c); gm.opacity = op; }, show(s) { g.visible = s > 0.01; g.scale.set(1, Math.max(0.001, s), 1); } };
}
/** 订单卡（小箱子） */
export function orderBox(color) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.22, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(1.5, 0.5, 1.1, 3, 0.1), m); b.position.y = 0.25; const g = new THREE.Group(); g.add(b);
  const st = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 0.12), glowMat(0xffffff, 1.2)); st.position.set(0, 0.52, 0); g.add(st);
  return { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); }, color(c) { m.color.set(c); m.emissive.set(c); } };
}
/** 本课新道具：地面括号（保留期窗口），set(x0, x1) 按世界坐标重摆四条边 */
export function bracket(z0, z1, color = PAL.lime) {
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
