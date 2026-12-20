// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 19 课 · 大文件「只送缺的那一块」
// 复用：闯关动画 ch15（halfway / publish / delta / dedup 前半 / conflict / title / end）、ch24（multipart）、ch14（arch 的两条路、chunks 的预签名票据）；
// relay / presign 重新布景，orphan / size / dedup 的加密段为新做。
import { THREE, PAL, V, island, tower, gate, label, beam, lamp, tree, burst, silo, ring, halo, mesh, mat, glowMat, setGlow, place, holo, bit, SANS, MONO } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { worker, keyProp, tag, restyle, inn, camK } from '../lib/props.js';

export const meta = {
  no: 19, title: 'Handling Large Files', en: 'Handling Large Files', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Send only the missing block',
  objectives: ['Upload directly, bypass the API', 'Hide it until it is complete', 'Send only the changed blocks'],
  stars: [{ word: 'Bytes go direct', sub: 'The API: auth and metadata only' }, { word: 'Resend what\'s missing', sub: 'Numbered blocks, no starting over' }, { word: 'Finish, then publish', sub: 'No one sees half a file' }],
  events: [
    { type: 'point', text: 'Presigned URL', at: ['presign', 'signs a presigned URL', 0.4] },
    { type: 'objective', idx: 0, at: ['presign', 'vEnd', 0.1] },
    { type: 'point', text: 'Multipart upload', at: ['multipart', 'they become one complete file', 0.6] },
    { type: 'problem', text: 'Half-finished file', at: ['halfway', 0.5] },
    { type: 'solved', text: 'Verify, then publish', dur: 2.0, at: ['publish', 'published in one step', 0] },
    { type: 'objective', idx: 1, at: ['publish', 'vEnd', 0.1] },
    { type: 'warn', text: 'Unreferenced ≠ unwanted', at: ['orphan', 'It may be part of someone\'s', 0] },
    { type: 'point', text: 'Reclaim after a grace period', at: ['orphan', 'only then reclaim it', 0.2] },
    { type: 'point', text: 'Block hash', at: ['delta', 'as its identity', 0.2] },
    { type: 'objective', idx: 2, at: ['delta', 'vEnd', 0.1] },
    { type: 'warn', text: 'Encryption breaks dedup', at: ['dedup', 'encryption conflicts with dedup', 0.2] },
    { type: 'point', text: 'Version number', at: ['conflict', 'Keep both copies', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { blk: PAL.cyan, neu: PAL.lime, meta: PAL.indigo, pend: PAL.amber, noti: PAL.pink, bad: PAL.red };
const HASH = ['a3f1', '7c2e', '9d40', '5b88', 'e1c7', '2f6a'];
const IA = [-19, 0, 5], IC = [0, 0, -1], IB = [19, 0, 5]; // 电脑岛 / 云端岛 / 手机岛

// ───────── 小工具 ─────────
const arcAt = (a, b, h, k) => V(lerp(a[0], b[0], k), lerp(a[1], b[1], k) + hop(k) * h, lerp(a[2], b[2], k));
const arcPts = (a, b, h, n = 10) => Array.from({ length: n + 1 }, (_, i) => arcAt(a, b, h, i / n));
const out = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));
const pop = (lt, t0, dd = 0.45) => eBack(P(lt, t0, t0 + dd));
const arr3 = (v) => [v.x, v.y, v.z];

// ───────── 道具（来自闯关动画 ch15） ─────────
/** 数据块：深色圆角体 + 彩色腰带 + 发光顶面。原点在底面中心 */
function block({ color = C.blk, w = 1.4, h = 1.1, d = 1.4 } = {}) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const body = mesh(new RoundedBoxGeometry(w, h, d, 3, 0.14), mat(0x252a62, { rough: 0.35, clearcoat: 1 })); body.position.y = h / 2; inner.add(body);
  const bm = glowMat(color, 2.0), tm = glowMat(color, 0.75);
  const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.12, d + 0.04), bm); band.position.y = h * 0.5; inner.add(band);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.36, d - 0.36), tm); top.rotation.x = -Math.PI / 2; top.position.y = h + 0.006; inner.add(top);
  const o = {
    g, w, h,
    at(x, y, z) { if (x && x.isVector3) g.position.copy(x); else g.position.set(x, y, z); return o; },
    tint(c, k = 1) { setGlow(bm, c, 2.0 * k); setGlow(tm, c, 0.75 * k); return o; },
    show(s = 1) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
    spin(r) { inner.rotation.y = r; return o; },
    tilt(r) { inner.rotation.z = r; return o; },
  };
  return o;
}
/** 空位 / 缺块：红色半透明幽灵框 */
function ghost({ w = 1.4, h = 1.1, d = 1.4, color = C.bad } = {}) {
  const g = new THREE.Group();
  const m = glowMat(color, 0.9, { opacity: 0.22, additive: true });
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.y = h / 2; g.add(b);
  const em = glowMat(color, 2.2);
  for (const [a, bb, c, x, y, z] of [[w, 0.06, 0.06, 0, 0, d / 2], [w, 0.06, 0.06, 0, h, d / 2], [0.06, h, 0.06, -w / 2, h / 2, d / 2], [0.06, h, 0.06, w / 2, h / 2, d / 2], [w, 0.06, 0.06, 0, h, -d / 2], [0.06, 0.06, d, -w / 2, h, 0], [0.06, 0.06, d, w / 2, h, 0]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(a, bb, c), em); e.position.set(x, y, z); g.add(e); }
  return { g, at(x, y, z) { g.position.set(x, y, z); return this; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return this; }, color(c) { setGlow(em, c, 2.2); setGlow(m, c, 0.9); return this; } };
}
/** 文件卡片（带折角的文档）：元数据 / 版本 / 提交 */
function docCard(color = C.meta, { w = 1.8, h = 2.3, scale = 1 } = {}) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const c = 0.55, sh = new THREE.Shape();
  sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - c); sh.lineTo(w / 2 - c, h); sh.lineTo(-w / 2, h); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }); geo.translate(0, 0, -0.07);
  const pm = new THREE.MeshPhysicalMaterial({ color: 0xd9d7f7, roughness: 0.45, clearcoat: 0.6, emissive: color, emissiveIntensity: 0.06 });
  inner.add(mesh(geo, pm));
  const fold = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([V(w / 2 - c, h, 0.13), V(w / 2 - c, h - c, 0.13), V(w / 2, h - c, 0.13)]), new THREE.MeshBasicMaterial({ color: 0x9c99cf, side: THREE.DoubleSide })); inner.add(fold);
  const lm = glowMat(color, 1.8), hm = glowMat(color, 2.4);
  const head = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 0.2, 0.03), hm); head.position.set(-w * 0.2, h - 0.45, 0.13); inner.add(head);
  for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(w * (0.7 - k * 0.14), 0.1, 0.03), lm); b.position.set(-w * (0.0 + k * 0.07), h - 0.95 - k * 0.38, 0.13); inner.add(b); }
  const o = {
    g, inner, h,
    at(x, y, z) { if (x && x.isVector3) g.position.copy(x); else g.position.set(x, y, z); return o; },
    tint(col) { setGlow(lm, col, 1.8); setGlow(hm, col, 2.4); pm.emissive.set(col); return o; },
    show(s = 1) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s * scale)); return o; },
    face(r) { inner.rotation.y = r; return o; },
    tilt(r) { inner.rotation.z = r; return o; },
    red(k) { pm.color.set(0xd9d7f7).lerp(new THREE.Color(PAL.red), clamp(k) * 0.7); return o; },
  };
  return o;
}
/** 笔记本电脑 */
function laptop() {
  const g = new THREE.Group(), cm = mat(0x2d3166, { rough: 0.32, clearcoat: 0.9 });
  const base = mesh(new RoundedBoxGeometry(3.6, 0.24, 2.4, 3, 0.09), cm); base.position.y = 0.12; g.add(base);
  const kb = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.1), glowMat(0x6e7bd8, 0.45)); kb.rotation.x = -Math.PI / 2; kb.position.set(0, 0.245, 0.25); g.add(kb);
  const lid = new THREE.Group(); lid.position.set(0, 0.24, -1.12); lid.rotation.x = -0.22; g.add(lid);
  const shl = mesh(new RoundedBoxGeometry(3.6, 2.4, 0.16, 3, 0.08), cm); shl.position.y = 1.2; lid.add(shl);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.05), glowMat(0x3a4fb0, 1.0)); scr.position.set(0, 1.2, 0.085); lid.add(scr);
  const icon = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.9), glowMat(PAL.cyan, 1.6)); icon.position.set(0, 1.25, 0.09); lid.add(icon);
  return { g, glow(c, k = 1) { setGlow(scr.material, c, k); return this; }, icon };
}
/** 手机 */
function phone() {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  inner.add(mesh(new RoundedBoxGeometry(2.0, 3.6, 0.36, 4, 0.28), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.15), glowMat(0x2a3a8a, 1.0)); scr.position.z = 0.19; inner.add(scr);
  const icon = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.78), glowMat(PAL.cyan, 1.6)); icon.position.set(0, 0.2, 0.2); inner.add(icon);
  inner.children.forEach((m) => (m.position.y += 1.85));
  return { g, inner, glow(c, k = 1) { setGlow(scr.material, c, k); return this; }, icon };
}
/** 块存储货架：底座 + 立柱 + 层板（前沿灯带）。slot(c,r) 返回局部坐标 */
function rack(cols = 4, rows = 2, { sx = 1.9, sy = 1.6, d = 2.0, color = C.blk, roof = true } = {}) {
  const g = new THREE.Group(), W = cols * sx + 0.3, Hh = roof ? rows * sy + 0.25 : 0.5, pm = mat(0x2e2b5e, { rough: 0.95, clearcoat: 0 }); // 哑光：清漆层板在画面边缘会把月光反成眩光
  const base = mesh(new RoundedBoxGeometry(W + 0.5, 0.36, d + 0.5, 3, 0.12), mat(0x24264d, { rough: 0.6 })); base.position.y = 0.18; g.add(base);
  for (let c = 0; c <= cols; c++) for (const sz of [-1, 1]) { const p = mesh(new THREE.BoxGeometry(0.16, Hh, 0.16), pm); p.position.set(-W / 2 + 0.15 + c * sx, 0.36 + Hh / 2, sz * (d / 2 - 0.08)); g.add(p); }
  const strip = glowMat(color, 1.2);
  for (let r = 0; r <= (roof ? rows : 0); r++) {
    const sl = mesh(new THREE.BoxGeometry(W, 0.12, d), pm); sl.position.set(0, 0.36 + r * sy, 0); g.add(sl);
    const st = new THREE.Mesh(new THREE.BoxGeometry(W, 0.06, 0.06), strip); st.position.set(0, 0.4 + r * sy, d / 2 + 0.02); g.add(st);
  }
  const slot = (c, r) => V(-W / 2 + 0.15 + sx * (c + 0.5), 0.42 + r * sy, 0);
  return { g, slot, W, H: Hh + 0.36, wslot(c, r) { return slot(c, r).add(g.position); }, color(c, k = 1.6) { setGlow(strip, c, k); } };
}
/** 元数据记录屏（全息）：标题 + 若干行 + 状态条 */
function record(w = 5.2, h = 3.2, { px = 140 } = {}) {
  const hp = holo(w, h, { px, color: C.meta });
  const o = {
    g: hp.g, alpha: hp.alpha,
    draw(key, title, rows = [], foot = null) {
      hp.draw(key, (x, W, H) => {
        x.fillStyle = 'rgba(14,16,52,0.9)'; x.beginPath(); x.roundRect(4, 4, W - 8, H - 8, 26); x.fill();
        x.strokeStyle = '#8b8dfc'; x.lineWidth = 5; x.stroke();
        x.textBaseline = 'middle'; x.font = `800 54px ${SANS}`; x.fillStyle = '#ffffff'; x.fillText(title, 34, 62);
        x.fillStyle = 'rgba(139,141,252,0.5)'; x.fillRect(34, 104, W - 68, 3);
        rows.forEach(([t, c], i) => { x.font = `600 44px ${SANS}`; x.fillStyle = c || '#dcdcff'; x.fillText(t, 34, 160 + i * 62); });
        if (foot) {
          const [t, c] = foot; x.font = `800 46px ${MONO}`; const tw = x.measureText(t).width + 50;
          x.fillStyle = c; x.globalAlpha = 0.2; x.beginPath(); x.roundRect(30, H - 92, tw, 66, 33); x.fill(); x.globalAlpha = 1;
          x.strokeStyle = c; x.lineWidth = 4; x.stroke(); x.fillStyle = c; x.fillText(t, 55, H - 58);
        }
      });
    },
  };
  return o;
}
/** 数据包：小立方体 + 光晕 */
function packet(color) {
  const g = new THREE.Group(); const c = new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.55, 0.55, 2, 0.1), glowMat(color, 2.4)); g.add(c); g.add(halo(color, 2.2, 0.8));
  return { g, at(p) { g.position.copy(p); return this; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return this; } };
}
/** 光桥：两岛之间的流动光路 */
function bridge(root, a, b, h = 3.5, color = C.blk) { const bm = beam(arcPts(a, b, h, 16), { color, r: 0.08, k: 1.5 }); root.add(bm.g); return bm; }
/** 三座岛 + 设备 */
function archi(root, { A = true, B = true, seed = 15, cr = 9.5 } = {}) {
  const o = {};
  o.C = place(root, island({ r: cr, seed, tiles: true }), ...IC);
  if (A) { o.A = place(root, island({ r: 5.2, seed: seed + 1, top: 0x2f5470 }), IA[0], -0.8, IA[2]); o.lap = place(root, laptop(), IA[0], Y - 0.8, IA[2] + 0.4); o.lap.g.scale.setScalar(1.35); o.lap.g.rotation.y = 0.35; }
  if (B) { o.B = place(root, island({ r: 5.2, seed: seed + 2, top: 0x4a3f6e }), IB[0], -0.8, IB[2]); o.ph = place(root, phone(), IB[0], Y - 0.8, IB[2] + 0.4); o.ph.g.rotation.y = -0.35; o.ph.g.scale.setScalar(1.2); }
  return o;
}
/** 名牌的统一样式 */
const tagL = (t, col, { size = 0.62, bg = 'rgba(14,16,44,0.85)', font = SANS } = {}) => label(t, { size, color: '#ffffff', bg, border: col, font });
const hashL = (t, col = C.blk) => label(t, { size: 0.58, color: '#e6fbff', bg: 'rgba(10,30,44,0.85)', border: col, font: MONO });

/** HUD 上的元数据记录卡：rows = [[文字, 颜色]]，status = [文字, 颜色] */
function recCard(H, x, y, w, { tag, title, rows = [], status = null, a = 1, accent = null }) {
  if (a <= 0.003) return;
  const h = 96 + rows.length * 42 + (status ? 66 : 0) + 8;
  H.panel(x, y, w, h, { accent: accent || H.COL.indigo, a });
  H.txt(tag, x + 24, y + 32, { size: 19, weight: 800, f: H.DISP, color: accent || H.COL.indigo, a });
  H.txt(title, x + 24, y + 72, { size: 30, weight: 800, a });
  rows.forEach(([t, c], i) => H.txt(t, x + 24, y + 116 + i * 42, { size: 25, weight: 600, color: c || H.COL.ink, a }));
  if (status) {
    const [t, c] = status, sy = y + 96 + rows.length * 42 + 10, tw = H.measure(t, 26, 800) + 44;
    H.x.save(); H.x.globalAlpha *= a; H.x.fillStyle = c + '33'; H.cham(x + 24, sy, tw, 46, 10); H.x.fill(); H.x.lineWidth = 2; H.x.strokeStyle = c; H.x.stroke(); H.x.restore();
    H.txt(t, x + 46, sy + 32, { size: 26, weight: 800, color: c, a });
  }
}

/** 发光小块（纠删码分片 / 货单卡 / 票据）：自发光塑料 */
function tile(color, w = 0.9, h = 0.9, d = 0.9) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.25, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.18), m);
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner); inner.add(b);
  const o = {
    g, m,
    at(x, y, z) { if (Array.isArray(x)) g.position.set(...x); else g.position.set(x, y, z); return o; },
    tint(c, ei = 0.55) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; return o; },
    show(s = 1) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
    spin(x = 0, y = 0, z = 0) { inner.rotation.set(x, y, z); return o; },
  };
  return o;
}
/** 闪电：折线光柱，从 h 高处劈到原点 */
function bolt(h = 12, seed = 1) {
  const path = new THREE.CurvePath(); let prev = V(0, h, 0);
  for (let i = 1; i <= 7; i++) { const y = h * (1 - i / 7), nx = i === 7 ? 0 : (rnd(seed * 9 + i) - 0.5) * 1.6, nz = i === 7 ? 0 : (rnd(seed * 5 + i) - 0.5) * 1.2; const p = V(nx, y, nz); path.add(new THREE.LineCurve3(prev, p)); prev = p; }
  const m = glowMat(0xdfe8ff, 2.4), mesh_ = new THREE.Mesh(new THREE.TubeGeometry(path, 56, 0.09, 6, false), m);
  const g = new THREE.Group(); g.add(mesh_); const hl = halo(0xbfd0ff, 4, 0.9); g.add(hl);
  return { g, at(x, y, z) { g.position.set(x, y, z); return this; }, show(a) { g.visible = a > 0.02; m.color.setRGB(0.87, 0.91, 1).multiplyScalar(2.4 * a); hl.material.opacity = a; return this; } };
}
function lerpV(a, b, k) { return a.clone().lerp(b, clamp(k)); }
/** 版本卡 → 块的引用指针（细光线） */
function bridgePtr(root, a, b, color) { const bm = beam([V(...a), V(lerp(a[0], b[0], 0.5), lerp(a[1], b[1], 0.35) + 0.3, lerp(a[2], b[2], 0.5)), V(...b)], { color, r: 0.04, k: 1.6, dash: 8 }); root.add(bm.g); return bm; }

/** 大文件：一整条长箱子，正面一个播放三角 */
function bigFile(color = C.blk) {
  const b = block({ color, w: 3.2, h: 1.5, d: 1.7 });
  const m = glowMat(0xffffff, 1.3), sh = new THREE.Shape(); sh.moveTo(-0.26, -0.32); sh.lineTo(0.34, 0); sh.lineTo(-0.26, 0.32); sh.closePath();
  const t = new THREE.Mesh(new THREE.ShapeGeometry(sh), m); t.position.set(0, 0.76, 0.9); b.g.add(t);
  return b;
}
/** 上传港：客户端岛（左）、API 岛（后）、对象存储岛（右），三条光路 */
function port(root, { seed = 40, api = true } = {}) {
  const o = {};
  o.A = place(root, island({ r: 6.5, seed, top: 0x2f5470, deco: false }), -17, 0, 4);
  for (const [x, z] of [[-22.3, 4.5], [-13.2, 0.2]]) place(root, lamp(), x, Y, z);
  for (const [x, z, k] of [[-21.6, 7, 1], [-20.2, 8.6, 0.8], [-15.6, -0.9, 0.9]]) place(root, tree(k, 3), x, Y, z);
  o.S = place(root, island({ r: 7.5, seed: seed + 1, tiles: true }), 17, 0, 4);
  o.lap = place(root, laptop(), -19.6, Y, 2); o.lap.g.scale.setScalar(1.35); o.lap.g.rotation.y = 0.35;
  o.rk = place(root, rack(4, 2), 18.5, Y, 0.8); o.rk.color(C.blk, 0.6);
  for (const [c, r] of [[0, 0], [1, 0], [3, 0], [1, 1], [2, 1]]) place(root, block()).at(o.rk.wslot(c, r)).tint(C.blk, 0.55);
  o.L = { cli: tag(root, 'Client', 'info', 0.6, -19.6, Y + 4.8, 2), st: tag(root, 'Object storage', 'name', 0.62, 18.5, Y + 4.9, 0.8) };
  if (api) {
    o.G = place(root, island({ r: 5.5, seed: seed + 2, top: 0x463a6e, deco: false }), 0, 0, -10);
    o.api = place(root, tower({ w: 3, d: 3, h: 5.6, color: 0x463a7e, seed: 17 }), 0, Y, -10.5);
    o.db = place(root, silo({ r: 1.0, h: 2.2, color: C.meta, layers: 2 }), 3.3, Y, -8.4);
    o.up = beam(arcPts([-14.6, Y + 1.7, 4.5], [-1.9, Y + 2.4, -9], 3.2, 14), { color: C.blk, r: 0.1, k: 1.4 }); root.add(o.up.g);
    o.dn = beam(arcPts([1.9, Y + 2.4, -9], [14.4, Y + 1.9, 2.6], 3.2, 14), { color: C.blk, r: 0.1, k: 1.4 }); root.add(o.dn.g);
    o.L.api = tag(root, 'API server', 'name', 0.62, 0, Y + 8.4, -10.5);
    o.L.db = tag(root, 'Metadata', 'name', 0.52, 3.3, Y + 3.2, -8.4);
  }
  o.data = beam(arcPts([-13.6, Y + 1.5, 6.4], [13.2, Y + 1.7, 6.4], 2.8, 16), { color: C.blk, r: 0.15, k: 1.6 }); root.add(o.data.g);
  return o;
}
/** 沿光路搬箱子：u=0 在 a，u=1 在 b，两端各用一小段接上光路；dy 让箱子中心落在光路上 */
function ride(bm, a, b, u, dy = 0.75) {
  if (u <= 0) return a.clone(); if (u >= 1) return b.clone();
  const q = bm.at(u).add(V(0, -dy, 0));
  return u < 0.12 ? a.clone().lerp(q, u / 0.12) : u > 0.88 ? q.lerp(b, (u - 0.88) / 0.12) : q;
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title', portrait: { view: { cx: 440 } },
    build(K) {
      const w = archi(K.root);
      const rk = place(K.root, rack(4, 2), -3.2, Y, -3.5);
      const stored = Array.from({ length: 6 }, (_, i) => place(K.root, block({ color: i === 4 ? C.neu : C.blk })));
      const db = place(K.root, silo({ r: 1.4, h: 3.4, color: C.meta }), 5, Y, -3);
      const notif = place(K.root, tower({ w: 2, d: 2, h: 4.2, color: 0x4a356e, light: PAL.pink, seed: 7 }), 4.6, Y, 3.4);
      const bAC = bridge(K.root, [IA[0] + 3, Y + 1.6, IA[2] - 0.5], [-7.5, Y + 1.0, -1.5], 4), bCB = bridge(K.root, [6.5, Y + 1.0, 0.5], [IB[0] - 3, Y + 1.6, IB[2] - 0.5], 4, C.noti);
      const fly = Array.from({ length: 6 }, (_, i) => place(K.root, block({ color: i % 3 === 1 ? C.neu : C.blk, w: 1.0, h: 0.8, d: 1.0 })));
      return { w, rk, stored, db, notif, bAC, bCB, fly };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-18, -4, p), lerp(30, 24, p), lerp(60, 54, p)], [lerp(-8, -3, p), 8, 0], 32);
      K.fx.dof(0.5, 0.22, 2.4);
      s.stored.forEach((b, i) => b.at(s.rk.wslot(i % 4, Math.floor(i / 4))).show(1));
      s.db.fill(0.45 + 0.1 * Math.sin(lt)); s.notif.blink(lt);
      s.bAC.flow(lt * 0.8).draw(1); s.bCB.flow(lt * 0.8).draw(1);
      s.fly.forEach((b, i) => { const br = i < 3 ? s.bAC : s.bCB, u = ((lt * 0.16 + (i % 3) / 3) % 1); b.at(br.at(u).add(V(0, -0.4, 0))).spin(lt + i).show(pulse(u, 0, 1, 0.08)); });
      s.w.lap.glow(0x3a4fb0, 1 + 0.3 * Math.sin(lt * 2)); s.w.ph.glow(0x2a3a8a, 1 + 0.3 * Math.sin(lt * 2 + 1));
    },
  },


  // ───────── 问题：API 搬字节 → 两条路（ch14 arch 的想法，重新布景） ─────────
  relay: {
    mood: 'action', stage: 'Problem · Who carries the bytes?', portrait: { view: { w: 1040 } },
    build(K) {
      const R = K.root, w = port(R, { seed: 40 });
      const files = [0, 1, 2, 3].map(() => place(R, bigFile()));
      const logins = [0, 1, 2].map(() => place(R, bit({ color: C.meta, scale: 0.95 })));
      const stuck = tag(R, 'Login request · stuck', 'bad', 0.6, -3.6, Y + 2.2, -6);
      const full = tag(R, '✕ Large files fill the bandwidth', 'bad', 0.64, 0, Y + 9.8, -10.5);
      const ctl = [0, 1, 2].map(() => place(R, packet(C.meta)));
      const lc = tag(R, 'Control path · small requests', 'name', 0.6, -9.5, Y + 6.6, -3.5), ld = tag(R, 'Data path · bytes', 'ok', 0.64, 0, Y + 5.8, 6.4);
      const boom = place(R, burst({ color: PAL.red, n: 26, spread: 3, up: 3 }), 0, Y + 4, -8.6);
      const T = { give: K.say('hand the file to the API', -0.2), fwd: K.say('then copies it into object storage', -0.2), each: K.say('Every byte passes'), many: K.say('When several large files', -0.6), full: K.say('they eat all the bandwidth', -0.2), login: K.say('Even a small login request', -0.3), two: K.say('So split it into two paths', -0.2), ctl: K.say('The control path takes', -0.2), dat: K.say('The data path takes bytes', -0.3) };
      return { w, files, logins, stuck, full, ctl, lc, ld, boom, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const c = camK(lt, [[0, [-7, 15, 34], [-4, 3, -1]], [T.many - 0.4, [-3, 15, 34], [-1, 3.4, -2]], [T.full + 0.6, [-3, 12.5, 25], [-1.5, 4, -5]], [T.two - 0.2, [-3, 12.5, 25], [-1.5, 4, -5]], [T.two + 1.4, [0, 18, 39], [0, 3.4, -1]], [d, [0, 18.5, 38], [0, 3.4, -1]]]);
      K.cam.set(c[0], c[1], 38); K.fx.dof(0.5, 0.24, 2.0);
      const hot = pulse(lt, T.full - 0.3, T.two + 0.8, 0.5);
      K.fx.mood(0xff2244, 0.3 * hot); K.cam.shake(0.2 * pulse(lt, T.full, T.full + 0.8, 0.15));
      w.api.blink(lt).hot(hot).load(0.6 + 0.4 * hot); s.boom.play(P(lt, T.full, T.full + 1.0));
      const split = P(lt, T.two, T.two + 0.8);
      w.up.flow(lt * 0.8).draw(eOut(P(lt, T.give - 0.4, T.give + 0.5))).color(hot > 0.3 ? C.bad : split > 0.5 ? C.meta : C.blk, 1.4);
      w.dn.flow(lt * 0.8).draw(eOut(P(lt, T.fwd - 0.4, T.fwd + 0.4))).alpha(1 - split).color(hot > 0.3 ? C.bad : C.blk, 1.4);
      w.data.flow(lt * 0.8).draw(eOut(P(lt, T.dat - 0.2, T.dat + 0.8)));
      // 大文件：先走 API（两跳），涌来时堵在门口；分路后改走数据路
      const home = (i) => [V(-14.6, Y, 5.2), V(-17.6, Y, 7.4), V(-13.6, Y, 7.6), V(-15.6, Y + 1.5, 7.5)][i];
      const door = V(-2.6, Y + 1.4, -8.2);
      s.files.forEach((f, i) => {
        let p, show = eBack(P(lt, 0.2 + i * 0.12, 0.7 + i * 0.12)), col = C.blk, yaw = 0;
        if (i === 0) {
          const u = eIO(P(lt, T.give, T.give + 1.6)), v = eIO(P(lt, T.fwd + 0.3, T.fwd + 2.1));
          if (v > 0) { p = ride(w.dn, V(2.4, Y + 1.4, -8.2), V(15.2, Y + 0.4, 3.4), v); show *= 1 - P(v, 0.9, 1); }
          else p = ride(w.up, home(0), door, u);
        } else {
          const t0 = T.many + (i - 1) * 0.35, stop = 0.9 - (i - 1) * 0.2;
          const u = eIO(P(lt, t0, t0 + 1.5)) * stop * (1 - eIO(P(lt, T.two, T.two + 1.1)));
          const t1 = T.dat + 0.1 + (i - 1) * 0.5, v = eIO(P(lt, t1, t1 + 1.9));
          if (v > 0) { p = ride(w.data, home(i), [0, V(13.6, Y, 7.0), V(17.0, Y, 7.4), V(15.3, Y + 1.5, 7.2)][i], v); col = v >= 1 ? C.neu : C.blk; }
          else { p = ride(w.up, home(i), door, u); col = hot > 0.3 && u > 0.1 ? C.bad : C.blk; }
        }
        f.at(p).tint(col).spin(yaw).show(show);
      });
      // 登录小请求：排在门外；分路后放行
      s.logins.forEach((b, i) => {
        const k = eBack(P(lt, T.login + i * 0.2, T.login + 0.4 + i * 0.2)), go = P(lt, T.ctl + i * 0.3, T.ctl + 0.7 + i * 0.3);
        b.at(lerp(-2.2 - i * 1.35, 0, eIO(go)), Y + hop(go) * 1.2, lerp(-6.2, -8.6, eIO(go))).face(hot > 0.3 ? 0.4 * Math.sin(lt * 5 + i) : 0).tint(lt > T.two + 0.4 ? C.neu : C.meta, 0.45).show(k * (1 - P(go, 0.85, 1)));
      });
      s.stuck.show(pulse(lt, T.login + 0.3, T.two + 0.2, 0.25)); s.full.show(pulse(lt, T.full + 0.1, T.two + 0.2, 0.25));
      s.ctl.forEach((p, i) => { const t0 = T.ctl + 0.3 + i * 0.8, u = P(lt, t0, t0 + 1.2); p.at(w.up.at(u)).show(u > 0 && u < 1 ? 0.8 : 0); });
      w.db.fill(0.25 + 0.5 * eOut(P(lt, T.ctl + 1.2, T.ctl + 2.6)));
      s.lc.show(inn(lt, T.ctl)); s.ld.show(inn(lt, T.dat + 0.3));
      w.L.cli.show(1); w.L.st.show(inn(lt, T.fwd)); w.L.api.show(lt > T.full && lt < T.two + 0.2 ? 0 : 1); w.L.db.show(inn(lt, T.ctl + 0.6));
    },
  },

  // ───────── 预签名地址（票据来自 ch14 chunks） ─────────
  presign: {
    mood: 'action', stage: 'Presigned URL · A timed ticket', portrait: { view: { w: 1000 }, hud: (s, lt) => (lt > s.T.who - 0.6 ? [60, 620, 580, 830] : [1320, 330, 1840, 560]) },
    build(K) {
      const R = K.root, w = port(R, { seed: 40 });
      const gt = place(R, gate({ w: 4.4, h: 3.8, color: PAL.amber }), 11.6, Y, 6.2); gt.g.rotation.y = 0.95;
      const f = place(R, bigFile());
      const bad = place(R, bit({ color: PAL.pink, scale: 1.25 }));
      const mkT = (col) => { // 发光票据 + 倒计时环
        const g = new THREE.Group(), e = glowMat(col, 1.8), r = glowMat(PAL.amber, 2.4);
        g.add(mesh(new RoundedBoxGeometry(2.0, 0.14, 1.2, 2, 0.05), mat(0x2b2a5a, { rough: 0.3, clearcoat: 1 })));
        const ed = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.06, 1.26), e); ed.position.y = 0.04; g.add(ed);
        const tm = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.07, 8, 40), r); tm.rotation.x = -Math.PI / 2; tm.position.set(0.5, 0.13, 0); g.add(tm);
        R.add(g); return { g, e, tm };
      };
      const tk = mkT(PAL.lime), tk2 = mkT(PAL.pink), ask = place(R, packet(C.meta));
      const L = { want: tag(R, 'I want to upload a video', 'info', 0.58), ok: tag(R, '✓ Allowed', 'ok', 0.58, 0, Y + 9.6, -10.5), no: tag(R, '✕ No permission', 'bad', 0.6, 10.2, Y + 6.4, 6.2), tk: tag(R, 'Presigned URL', 'ok', 0.6), who: tag(R, 'Anyone holding it can use it', 'warn', 0.6), exp: tag(R, '✕ Expired', 'bad', 0.62, 10.2, Y + 6.4, 6.2) };
      const scan = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.4, 2.4), glowMat(PAL.lime, 2.2)); R.add(scan);
      const T = { door: K.say('can\'t let just anyone in', -0.6), ask: K.say('The client first asks the API', -0.1), want: K.say('I want to upload a video'), chk: K.say('The API checks permissions', -0.1), sign: K.say('signs a presigned URL', -0.1), only: K.say('It can only write to this one', -0.2), exp: K.say('it expires soon', -0.2), go: K.say('uploads the bytes directly', -0.8), who: K.say('whoever holds this URL', -0.2), short: K.say('So keep it short-lived', -0.2), ver: K.say('verify size and type', -0.2) };
      return { w, gt, f, bad, tk, tk2, ask, L, scan, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const c = camK(lt, [[0, [9, 11, 27], [8, 3.4, 2]], [T.ask - 0.5, [9, 11, 27], [8, 3.4, 2]], [T.ask + 1.0, [-6, 15, 32], [-5, 3.4, -2]], [T.only, [-6, 14, 30], [-5.5, 3.6, -1]], [T.go - 0.3, [-5, 14.5, 32], [-4, 3.6, 0]], [T.go + 1.6, [6, 14, 33], [7, 3.6, 1]], [T.who + 0.6, [10, 12, 29], [11, 3.6, 2]], [d, [10.5, 12, 28], [11.5, 3.6, 2]]]);
      K.cam.set(c[0], c[1], 38); K.fx.dof(0.5, 0.24, 2.0);
      w.api.blink(lt); w.dn.draw(0); w.db.fill(0.5);
      w.up.flow(lt * 0.8).draw(eOut(P(lt, T.ask - 0.3, T.ask + 0.5))).color(C.meta, 1.4).alpha(1 - 0.6 * P(lt, T.go, T.go + 0.8));
      w.data.flow(lt * 0.8).draw(eOut(P(lt, T.go - 0.4, T.go + 0.6)));
      setGlow(w.api.band.material, PAL.cyan, 2.2 + 3 * pulse(lt, T.chk, T.sign + 0.4, 0.2));
      // 请求去，票据回
      const ua = eIO(P(lt, T.ask, T.ask + 1.5)), ap = w.up.at(ua); s.ask.at(ap).show(ua > 0 && ua < 1 ? 1 : 0);
      s.L.want.g.position.copy(ap).add(V(0, 1.4, 0)); s.L.want.show(pulse(lt, T.ask + 0.2, T.chk + 0.2, 0.2));
      s.L.ok.show(pulse(lt, T.chk + 0.3, T.only, 0.25));
      const ur = eIO(P(lt, T.sign + 0.1, T.sign + 1.5)), hold = V(-14.2, Y + 3.2 + 0.12 * Math.sin(lt * 2), 5.6);
      let tp = ur < 1 ? w.up.at(1 - ur).add(V(0, 0.5 * ur, 0)).lerp(hold, P(ur, 0.8, 1)) : hold;
      const home = V(-14.4, Y, 6.2), gateP = V(11.4, Y + 0.4, 6.2), dst = V(15.0, Y, 5.0);
      const uf = eIO(P(lt, T.go, T.go + 2.4)), fp = uf < 0.85 ? ride(w.data, home, V(11.6, Y + 0.4, 6.2), uf / 0.85) : gateP.clone().lerp(dst, (uf - 0.85) / 0.15);
      if (uf > 0) tp = fp.clone().add(V(0, 2.6, 0));
      const left = 1 - 0.75 * P(lt, T.exp, T.short + 0.8), dead = lt > T.short + 0.9;
      s.tk.g.visible = lt > T.sign + 0.1 && lt < T.who; s.tk.g.position.copy(tp); s.tk.g.rotation.set(0.5, 0.3 * Math.sin(lt), 0); s.tk.tm.scale.setScalar(left);
      s.L.tk.g.position.copy(tp).add(V(0, 1.2, 0)); s.L.tk.show(pulse(lt, T.sign + 0.5, T.who, 0.2));
      s.f.at(fp).tint(uf >= 1 ? C.neu : C.blk).show(eBack(P(lt, T.ask + 0.4, T.ask + 0.9)));
      // 闸门：没票不开，票到才开；过期后再关
      const open = pulse(lt, T.go + 1.4, T.go + 3.0, 0.35);
      s.gt.open(open * 0.95).lamp(open > 0.3 ? PAL.lime : dead ? PAL.red : PAL.amber).color(open > 0.3 ? PAL.lime : PAL.amber);
      // 陌生人：开头空手被弹回；后来捡到票据，但票据过期了
      const h1 = P(lt, T.door - 0.9, T.door), b1 = P(lt, T.door, T.door + 0.7);
      const h2 = P(lt, T.who, T.who + 1.4), h3 = P(lt, T.short + 0.5, T.short + 1.1), b2 = P(lt, T.short + 1.1, T.short + 1.8);
      let bx, by = Y, bs;
      if (lt < T.ask + 0.8) { bx = lerp(lerp(5.4, 10.2, eIO(h1)), 7.4, eOut(b1)); by = Y + 0.9 + hop(b1) * 1.6 + Math.sin(lt * 3) * 0.12; bs = eBack(P(lt, 0.2, 0.7)) * (1 - P(lt, T.ask, T.ask + 0.5)); }
      else { bx = lerp(lerp(lerp(6.2, 8.2, eIO(h2)), 10.0, eIO(h3)), 6.6, eOut(b2)); by = Y + 0.9 + hop(b2) * 1.6 + Math.sin(lt * 3) * 0.12; bs = eBack(P(lt, T.who, T.who + 0.4)) * (1 - P(lt, T.ver + 0.6, T.ver + 1.0)); }
      const bz = 8.2; s.bad.at(bx, by, bz).look(20, 8).tint(PAL.pink, 0.45).show(bs);
      s.L.no.show(pulse(lt, T.door, T.ask + 0.5, 0.2));
      s.tk2.g.visible = lt > T.who + 0.1 && bs > 0.05; s.tk2.g.position.set(bx, by + 2.0, bz); s.tk2.g.rotation.set(0.5, 0.3 * Math.sin(lt * 1.3), 0); s.tk2.tm.scale.setScalar(Math.max(0.05, left)); setGlow(s.tk2.e, dead ? PAL.red : PAL.lime, 1.8);
      s.L.who.g.position.set(bx, by + 3.2, bz); s.L.who.show(pulse(lt, T.who + 0.4, T.short + 0.6, 0.2)); s.L.exp.show(pulse(lt, T.short + 1.0, T.ver + 0.8, 0.2));
      // 核对
      const sk = P(lt, T.ver, T.ver + 1.4); s.scan.visible = sk > 0 && sk < 1; s.scan.position.set(lerp(13.2, 16.8, sk), Y + 1.2, 5.0);
      w.L.cli.show(inn(lt, T.ask)); w.L.st.show(1); w.L.api.show(lt > T.chk + 0.3 && lt < T.only ? 0 : inn(lt, T.ask)); w.L.db.show(0);
    },
    hud(s, lt, d, H) {
      const T = s.T, a = pulse(lt, T.only - 0.3, T.ver - 0.1, 0.35), v = lt > T.ver ? inn(lt, T.ver + 0.1) * (1 - eIn(P(lt, d - 0.6, d - 0.2))) : 0;
      const ls = [['Action: write only', H.COL.ink], ['Location: video-9527 (example)', H.COL.ink]]; if (lt > T.exp) ls.push([lt > T.short + 0.9 ? 'Valid for: expired' : 'Valid for: a few minutes (example)', lt > T.short + 0.9 ? H.COL.red : H.COL.amber]);
      H.card(lt > T.who - 0.6 ? 70 : 1330, lt > T.who - 0.6 ? 630 : 340, 500, { tag: 'PRE-SIGNED URL', title: 'Presigned URL', lines: ls, color: H.COL.lime, a: a * (1 - pulse(lt, T.go - 0.3, T.who, 0.3)), size: 24 });
      H.card(70, 630, 500, { tag: 'VERIFY', title: 'Received object', lines: [[lt > T.ver + 0.8 ? 'Size ✓' : 'Size …', lt > T.ver + 0.8 ? H.COL.lime : H.COL.mute], [lt > T.ver + 1.2 ? 'Type ✓' : 'Type …', lt > T.ver + 1.2 ? H.COL.lime : H.COL.mute]], color: H.COL.lime, a: v, size: 24 });
    },
  },

  // ───────── 朴素：一口气传 → 分段上传（ch24 multipart，换到上传港） ─────────
  multipart: {
    portrait: { view: { w: 1000, cx: 540, cy: 680 } },
    mood: 'action', stage: 'In parts · Multipart upload',
    build(K) {
      const R = K.root, w = port(R, { seed: 40, api: false });
      w.data.draw(0); w.L.st.show(1); w.L.cli.show(1);
      const PX = 13.6, PZ = 6.2, pad = mesh(new RoundedBoxGeometry(5.6, 0.3, 2.4, 3, 0.1), mat(0x23244a, { rough: 0.95, clearcoat: 0 })); pad.position.set(PX, Y + 0.15, PZ); R.add(pad);
      const lanes = [3.8, 5.8, 7.8].map((z) => { const b = beam([[-12.2, Y + 0.7, z], [0, Y + 4.6, z], [10.8, Y + 0.7, lerp(PZ, z, 0.35)]], { color: PAL.cyan, r: 0.06, k: 1.0 }); R.add(b.g); return b; });
      const big = place(R, bigFile()), bl = tag(R, 'Large file', 'info', 0.6);
      const bo = place(R, bolt(12, 31)), fx = place(R, burst({ color: PAL.red, n: 30, size: 0.14, spread: 2.4, up: 2.5 }));
      const rs = tag(R, '↺ Start over', 'bad', 0.7, -14.5, Y + 4.4, 5.6);
      const N = 6, PW = 4.2 / N;
      const parts = Array.from({ length: N + 1 }, (_, i) => place(R, block({ w: PW - 0.08, h: 1.4, d: 1.7, color: i === N ? C.neu : C.blk })));
      const tick = place(R, tile(PAL.amber, 1.3, 0.14, 0.8)), tl = tag(R, 'upload ID', 'warn', 0.52, 0, 0, 0, MONO);
      const etags = Array.from({ length: N }, () => tag(R, 'ETag ✓', 'ok', 0.44, 0, 0, 0, MONO));
      const fxP = place(R, burst({ color: PAL.red, n: 16, size: 0.1, spread: 1.4, up: 1.8, seed: 7 })), boP = place(R, bolt(9, 41));
      const list = place(R, tile(C.meta, 1.3, 0.14, 0.9)), ll = tag(R, 'Part no. + ETag', 'name', 0.52);
      const done = place(R, bigFile(C.ok ?? PAL.lime)), sl = tag(R, 'Example: 6 parts', 'info', 0.52, -14.6, Y + 3.4, 5.6);
      const T = { go: K.say('Send a big file in one go', -0.3), half: K.say('one network glitch', 0), redo: K.say('means starting over', 0.1), mp: K.say('So cut it up'), init: K.say('First, initiate', -0.2), cut: K.say('Split the file into parts', -0.1), up: K.say('upload in parallel', -0.1), et: K.say('Each part that succeeds'), fail: K.say('If a part fails', 0.1), retry: K.say('resend only that part', -0.1), commit: K.say('submit the part numbers and receipts', -0.1), asm: K.say('they become one complete file') };
      const FAILI = 3, FL = 1.9, dep = Array.from({ length: N }, (_, i) => (i === FAILI ? T.fail - 0.95 : T.up + i * 0.4));
      return { w, pad, lanes, big, bl, bo, fx, rs, parts, tick, tl, etags, fxP, boP, list, ll, done, sl, T, N, PW, PX, PZ, dep, FAILI, FL };
    },
    update(s, lt, d, K) {
      const T = s.T, N = s.N, FL = s.FL;
      K.fx.mood(0xff2244, 0.35 * pulse(lt, T.half, T.mp + 1.0, 0.4) + 0.2 * pulse(lt, T.fail, T.retry + 1.0, 0.3));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 1, p), lerp(15, 14.5, p), lerp(40, 38, p)], [lerp(-1, 0.2, p), 2.8, 3], 38);
      K.fx.dof(0.5, 0.34, 1.0); s.w.data.draw(0); s.w.rk.color(C.blk, 0.35);
      const L1 = s.lanes[1], home = V(-14.4, Y, 5.8);
      s.lanes.forEach((b, i) => b.flow(lt).draw(i === 1 ? eOut(P(lt, 0.4, 1.2)) : eOut(P(lt, T.up - 0.8, T.up))).color(i === 1 && lt > T.half && lt < T.mp ? C.bad : PAL.cyan, 1.0));
      // A：整个大文件一口气传，半路断线
      const ua = 0.5 * P(lt, T.go, T.half), pa = L1.at(ua).add(V(0, -0.7, 0)), fall = P(lt, T.half, T.half + 1.0);
      if (lt < T.go) s.big.at(home).tilt(0).tint(C.blk).show(eBack(P(lt, 0.2, 0.7)));
      else if (lt < T.half) s.big.at(home.clone().lerp(pa, P(ua, 0, 0.06))).tilt(0).tint(C.blk).show(1);
      else if (lt < T.redo) s.big.at(pa.x, pa.y - eIn(fall) * 8, pa.z).tilt(fall * 0.8).tint(C.bad).show(1 - P(fall, 0.8, 1));
      else s.big.at(home).tilt(0).tint(C.blk).show(eBack(P(lt, T.redo, T.redo + 0.4)) * (lt < T.cut ? 1 : 0));
      const ph = L1.at(0.5);
      s.bo.at(ph.x, ph.y - 0.4, ph.z).show(pulse(lt, T.half - 0.1, T.half + 0.4, 0.08)); s.fx.at(ph.x, ph.y, ph.z).play(fall);
      if (lt < T.mp) { K.fx.flash(1, 0.3, 0.35, 0.22 * pulse(lt, T.half - 0.05, T.half + 0.35, 0.1)); K.cam.shake(0.25 * pulse(lt, T.half, T.half + 0.6, 0.15)); }
      s.bl.g.position.copy(s.big.g.position).add(V(0, 2.2, 0)); s.bl.show(lt < T.half ? 1 : 0);
      s.rs.show(pulse(lt, T.redo - 0.1, T.mp + 0.6, 0.25));
      // B：初始化 → upload ID
      const ki = P(lt, T.init, T.init + 1.4), SRV = [11.5, Y + 1.6, 5.8], CLI = [-13.6, Y + 2.6, 5.8];
      const tp = arcAt(SRV, CLI, 4, eIO(ki)); s.tick.at(tp.x, tp.y, tp.z).spin(ki < 1 ? ki * 6 : 0.5, 0, 0).show(ki > 0 && lt < T.commit ? 1 : 0);
      s.tl.g.position.copy(tp).add(V(0, 0.9, 0)); s.tl.show(ki > 0 && lt < T.commit ? 1 : 0);
      s.sl.g.position.set(-14.6, Y + 5.2, 5.6); s.sl.show(pulse(lt, T.cut, T.up + 1.6, 0.25));
      const spread = eOut(P(lt, T.cut, T.cut + 0.6)), padX = (i) => s.PX - 2.1 + s.PW * (i + 0.5);
      for (let i = 0; i <= N; i++) {
        const c = s.parts[i], idx = i === N ? s.FAILI : i, lane = s.lanes[idx % 3];
        const p0 = V(home.x - 2.1 + s.PW * (idx + 0.5) + (idx - 2.5) * 0.3 * spread, home.y, home.z);
        const t0 = i === N ? T.retry : s.dep[i], fl = i === N ? 1.5 : FL, k = P(lt, t0, t0 + fl);
        let pos = p0, col = i === N ? C.neu : C.blk, sc = lt > T.cut ? 1 : 0;
        if (i === N) sc = eBack(P(lt, T.retry - 0.5, T.retry - 0.1));
        const end = V(padX(idx), Y + 0.3, s.PZ);
        if (k > 0) { const e = eIO(k), pp = lane.at(e).add(V(0, -0.7, 0)); pos = e < 0.1 ? p0.clone().lerp(pp, e / 0.1) : e > 0.92 ? pp.lerp(end, (e - 0.92) / 0.08) : pp; }
        if (k >= 1) { pos = end; col = C.neu; }
        if (i === s.FAILI && lt > T.fail) { const f = P(lt, T.fail, T.fail + 0.9), pp = lane.at(eIO(P(T.fail, t0, t0 + FL))); pos = V(pp.x, pp.y - 0.7 - eIn(f) * 6, pp.z); col = C.bad; sc *= 1 - P(f, 0.7, 1); }
        if (k >= 1) sc *= 1 - P(lt, T.asm + 0.1, T.asm + 0.3);
        c.at(pos).tint(col).show(sc);
        if (i < N) { const tA = i === s.FAILI ? T.retry + 1.5 : s.dep[i] + FL, et = s.etags[i]; et.g.position.set(padX(i), Y + 2.4 + (i % 3) * 0.85, s.PZ); et.show(pulse(lt, tA, Math.max(tA + 1.2, T.commit + 0.1), 0.2)); }
      }
      const pf = s.lanes[s.FAILI % 3].at(eIO(P(T.fail, s.dep[s.FAILI], s.dep[s.FAILI] + FL)));
      s.boP.at(pf.x, pf.y - 0.6, pf.z).show(pulse(lt, T.fail - 0.1, T.fail + 0.35, 0.08)); s.fxP.at(pf.x, pf.y - 0.4, pf.z).play(P(lt, T.fail, T.fail + 0.9));
      if (lt > T.fail - 0.2 && lt < T.fail + 0.6) K.fx.flash(1, 0.3, 0.35, 0.18 * pulse(lt, T.fail - 0.05, T.fail + 0.35, 0.1));
      // 提交：块号 + ETag 列表飞向服务端 → 拼成完整文件
      const kc = P(lt, T.commit + 0.2, T.commit + 1.6), lp = arcAt(CLI, SRV, 4, eIO(kc));
      s.list.at(lp.x, lp.y, lp.z).spin(kc * 6, 0, 0).show(kc > 0 && kc < 1 ? 1 : 0); s.ll.g.position.copy(lp).add(V(0, 0.9, 0)); s.ll.show(kc > 0 && kc < 1 ? 1 : 0);
      const dk = P(lt, T.asm + 0.1, T.asm + 0.7); s.done.at(s.PX, Y + 0.3 + hop(dk) * 0.8, s.PZ).tint(C.neu).show(1.15 * eBack(dk));
    },
    hud(s, lt, d, H) {
      const T = s.T, st = [['① Initiate', T.init], ['② Upload in parallel', T.up], ['③ Resend failed only', T.retry], ['④ Complete', T.commit]];
      const a = eOut(P(lt, T.init - 0.4, T.init + 0.2)) * (1 - eIn(P(lt, d - 0.6, d - 0.2))); if (a <= 0) return;
      let x = 600;
      for (const [t, t0] of st) {
        const on = lt >= t0 - 0.1, w = H.measure(t, 25, 700) + 34;
        H.panel(x, 238, w, 48, { c: 8, a: a * (on ? 1 : 0.45), accent: on ? H.COL.cyan : H.COL.dim, glow: on ? 12 : 0 });
        H.txt(t, x + 17, 271, { size: 25, weight: 700, a: a * (on ? 1 : 0.5), color: on ? H.COL.ink : H.COL.mute }); x += w + 14;
      }
    },
  },

  // ───────── 首领：半截文件（ch15） ─────────
  halfway: {
    mood: 'action', stage: 'Problem · Half-finished file', portrait: { view: { w: 1160 } },
    build(K) {
      const w = archi(K.root);
      const rk = place(K.root, rack(3, 2), -2.5, Y, -3.5);
      const bAC = bridge(K.root, [IA[0] + 3.4, Y + 4.0, IA[2] + 0.6], [-4.8, Y + 3.2, -3.2], 5);
      const bCB = bridge(K.root, [1, Y + 3.2, -3.2], [IB[0] - 2.4, Y + 3.2, IB[2] + 0.4], 2.5);
      const up = [0, 1, 2, 3, 4, 5].map(() => place(K.root, block({ w: 1.0, h: 0.8, d: 1.0 })));
      const down = [0, 1, 2].map(() => place(K.root, block({ w: 1.0, h: 0.8, d: 1.0 })));
      const holes = [3, 4, 5].map(() => place(K.root, ghost({ w: 1.0, h: 0.8, d: 1.0 })));
      const snap = place(K.root, burst({ color: PAL.red, n: 30, spread: 2.5, up: 2 }), -12, Y + 6.5, 1);
      const cut = place(K.root, tagL('✕ Disconnected', PAL.red), -12, Y + 8.4, 1);
      const bad = place(K.root, tagL('✕ Broken file · 3 / 6 blocks', PAL.red, { size: 0.7 }), IB[0], Y + 6.6, IB[2]);
      const arrived = place(K.root, label('Arrived 0 / 6', { size: 0.62, color: '#e6fbff', bg: 'rgba(10,20,44,0.85)', border: PAL.cyan, font: MONO }), -2.5, Y + 4.4, -2.5);
      const tU = K.say('uploading block by block', -0.6), tX = K.say('the network suddenly drops'), tD = K.say('A phone downloads it now'), tB = K.say('a broken file');
      const tL = K.say('But the file name is already', -0.2);
      const sp = clamp((tX - tU - 1.4) / 2.4, 0.3, 0.9); // 让前三块恰好在断线前到达
      return { w, rk, bAC, bCB, up, down, holes, snap, cut, bad, arrived, tU, tX, tD, tB, tL, sp };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.5);
      const pos = keys(lt, [[0, [-12, 17, 36]], [s.tD - 0.4, [-10, 18, 37]], [s.tD + 1.2, [8, 18, 38]], [d, [9, 17, 37]]]);
      const tgt = keys(lt, [[0, [-9, 4, 0]], [s.tD - 0.4, [-8, 4, 0]], [s.tD + 1.2, [9, 4, 0]], [d, [10, 4, 0]]]);
      K.cam.set(pos, tgt, 34);
      K.fx.dof(0.5, 0.26, 1.8);
      K.cam.shake(0.25 * pulse(lt, s.tX - 0.1, s.tX + 0.8, 0.1) + 0.25 * pulse(lt, s.tB, s.tB + 0.8, 0.1));
      K.fx.flash(1, 0.15, 0.25, 0.3 * pulse(lt, s.tX, s.tX + 0.35, 0.08));
      const brk = lt > s.tX ? 1 : 0, fl = brk ? (Math.sin(lt * 40) > 0 ? 0.6 : 0.2) * (1 - P(lt, s.tX, s.tX + 1.2)) : 1;
      s.bAC.flow(lt * 0.8).draw(brk ? (lt < s.tX + 1.2 ? 1 : 0.42) : 1).color(brk ? C.bad : C.blk, 1.5 * fl + (brk ? 0.4 : 0)).alpha(brk ? Math.max(0.35, fl) : 1);
      s.bCB.flow(lt * 0.8).draw(eOut(P(lt, s.tD - 0.3, s.tD + 0.4))).color(C.bad, 1.3);
      const fx = IA[0], fy = Y + 4.0, fz = IA[2] + 0.6, lp = (i) => V(fx + (i - 2.5) * 1.15, fy, fz);
      const slot = (i) => s.rk.wslot(i % 3, Math.floor(i / 3));
      let n = 0;
      s.up.forEach((b, i) => {
        const t0 = s.tU + i * s.sp, t1 = t0 + 1.4, k = eIO(P(lt, t0, t1));
        if (t1 <= s.tX) { // 断线前到达
          if (k >= 1) n++;
          const q = k <= 0 ? lp(i) : k >= 1 ? slot(i) : k > 0.92 ? s.bAC.at(0.92).lerp(slot(i), (k - 0.92) / 0.08) : s.bAC.at(k);
          b.at(q).spin(k > 0 && k < 1 ? k * 6 : 0).tilt(0).tint(C.blk).show(1); return;
        }
        if (t0 >= s.tX) { b.at(lp(i)).spin(0).tilt(0).tint(lt > s.tX ? C.bad : C.blk, 0.7).show(1); return; }
        // 断线时还在路上：坠入云海
        const q = lt < s.tX ? (k > 0 ? s.bAC.at(k) : lp(i)) : s.bAC.at(eIO(P(s.tX, t0, t1)));
        const fall = Math.max(0, lt - s.tX);
        b.at(q.x, q.y - fall * fall * 6, q.z).spin(k * 6 + fall * 5).tilt(fall * 3).tint(fall > 0 ? C.bad : C.blk).show(1 - P(fall, 0.8, 1.3));
      });
      s.arrived.set(`Arrived ${n} / 6`, n < 6 && lt > s.tX ? '#ffb3bd' : '#e6fbff').show(eOut(P(lt, s.tU, s.tU + 0.4)));
      s.snap.play(P(lt, s.tX, s.tX + 1.2)); s.cut.show(pulse(lt, s.tX + 0.1, s.tD + 0.5, 0.25));
      // 另一台设备下载：只有 3 块，拼出一个缺口文件
      const bp = (i) => V(IB[0] + (i - 2.5) * 1.15, Y + 4.0, IB[2] + 0.6);
      s.down.forEach((b, i) => { const t0 = s.tD + i * 0.35, k = eIO(P(lt, t0, t0 + 1.3)); b.at(arcAt(arr3(slot(i)), arr3(bp(i)), 4, k)).spin(k * 6).tint(lt > s.tB ? C.bad : C.blk, 1).show(k > 0 ? 1 : 0); });
      s.holes.forEach((g, j) => { const i = j + 3; g.at(bp(i).x, bp(i).y, bp(i).z).show(eBack(P(lt, s.tD + 1.4 + j * 0.15, s.tD + 1.8 + j * 0.15)) * (0.9 + 0.1 * Math.sin(lt * 10))); });
      s.bad.show(eOut(P(lt, s.tB, s.tB + 0.4)));
      s.w.ph.glow(lt > s.tB ? PAL.red : 0x2a3a8a, lt > s.tB ? 1.3 : 1);
    },
    hud(s, lt, d, H) {
      recCard(H, 1410, 195, 440, { tag: 'FILE LIST', title: 'report.pdf', rows: [['Looks: ready to download', H.COL.ink], ['Actually: 3 / 6 blocks', H.COL.red]], accent: H.COL.red, a: inn(lt, s.tL) * out(lt, d) });
    },
  },


  // ───────── 反击：上传状态机（ch15） ─────────
  publish: {
    mood: 'action', stage: 'Solution · Upload state machine', portrait: { view: { w: 1120 } },
    build(K) {
      const w = archi(K.root);
      const rk = place(K.root, rack(3, 2), -2.5, Y, -3.5);
      const db = place(K.root, silo({ r: 1.3, h: 3.2, color: C.meta }), 4.4, Y, -3.2);
      const bAC = bridge(K.root, [IA[0] + 3.4, Y + 4.0, IA[2] + 0.6], [-4.8, Y + 3.2, -3.2], 5);
      const bCB = bridge(K.root, [6, Y + 3, -1], [IB[0] - 2.4, Y + 3.2, IB[2] + 0.4], 4, C.noti);
      const gt = place(K.root, gate({ w: 3.6, h: 3.6, color: PAL.amber }), 7.6, Y, 1.5); gt.g.rotation.y = 0.75;
      const gl = place(K.root, tagL('Hidden from other devices', PAL.amber, { size: 0.58 }), 7.6, Y - 0.4, 4.6);
      const up = [0, 1, 2, 3, 4, 5].map(() => place(K.root, block({ w: 1.0, h: 0.8, d: 1.0 })));
      const resend = place(K.root, tagL('Skip 1–3 · resume from block 4', PAL.lime, { size: 0.6 }), IA[0], Y + 6.2, IA[2] + 0.6);
      const cut = place(K.root, tagL('Offline · still pending', PAL.amber, { size: 0.6 }), -12, Y + 8.4, 1);
      const scan = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.2, 2.6), glowMat(PAL.lime, 2.2)); K.root.add(scan);
      const pings = [0, 1, 2].map(() => place(K.root, ring(1, { color: C.noti, w: 0.12, k: 2.4 })));
      const tP = K.say('as pending', -0.4), tA = 0, tX = K.say('A dropped connection is no problem'), tR = K.say('continue with the remaining blocks', -0.3), tAll = K.say('Once every block is in'), tV = K.say('check the list and checksums'), tU = K.say('does the status become'), tN = K.say('published in one step', 0.5);
      // 发送时刻：前三块在断线前到达；第四块刚出发就断线；续传后发 4、5、6
      const s0 = K.say('Other devices can\'t see it', -0.6), sp = clamp((tX - 0.2 - 1.3 - s0) / 2, 0.35, 0.9);
      const send = [s0, s0 + sp, s0 + 2 * sp, tR + 0.1, tR + 0.6, tR + 1.1];
      return { w, rk, db, bAC, bCB, gt, gl, up, resend, cut, scan, pings, tP, tA, tX, tR, tAll, tV, tU, tN, send };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.35 * (1 - P(lt, s.tU, s.tU + 1.0)));
      const pos = keys(lt, [[0, [-11, 18, 37]], [s.tV - 0.5, [-8, 18, 37]], [s.tN + 0.3, [6, 18, 38]], [d, [7, 18, 37]]]);
      const tgt = keys(lt, [[0, [-7, 5.6, 0]], [s.tV - 0.5, [-5, 5.6, 0]], [s.tN + 0.3, [7, 5.4, 0]], [d, [8, 5.4, 0]]]);
      K.cam.set(pos, tgt, 34);
      K.fx.dof(0.5, 0.26, 1.8);
      const off = lt > s.tX && lt < s.tR, fl = off ? (Math.sin(lt * 30) > 0 ? 0.25 : 0.1) : 1;
      s.bAC.flow(lt * 0.8).draw(off ? 0.45 : 1).color(off ? C.pend : C.blk, 1.5).alpha(off ? 0.4 + fl : 1);
      const fx = IA[0], fy = Y + 4.0, fz = IA[2] + 0.6, lp = (i) => V(fx + (i - 2.5) * 1.15, fy, fz);
      const slot = (i) => s.rk.wslot(i % 3, Math.floor(i / 3));
      let n = 0;
      s.up.forEach((b, i) => {
        const t0 = s.send[i], k = eIO(P(lt, t0, t0 + 1.3));
        // 断线那一刻：第 4 块刚出发就被弹回
        if (i === 3) { const kb = P(lt, s.tX - 0.5, s.tX + 0.3); if (lt > s.tX - 0.5 && lt < s.tR) { const q = s.bAC.at(0.18 * hop(kb)); b.at(q).tint(C.pend).show(1).spin(0); return; } }
        if (k >= 1) n++;
        const q = k <= 0 ? lp(i) : k >= 1 ? slot(i) : k > 0.92 ? s.bAC.at(0.92).lerp(slot(i), (k - 0.92) / 0.08) : s.bAC.at(k);
        const vk = lt > s.tV ? pulse(lt, s.tV + 0.2 + i * 0.18, s.tU + 0.4, 0.15) : 0;
        b.at(q).spin(k > 0 && k < 1 ? k * 6 : 0).tint(lt > s.tU ? C.neu : vk > 0 ? C.neu : C.blk, 1 + vk * 0.5).show(1);
      });
      // 扫描校验
      const sk = P(lt, s.tV, s.tV + 1.2), r0 = s.rk.wslot(0, 0), r2 = s.rk.wslot(2, 0);
      s.scan.visible = sk > 0 && sk < 1; s.scan.position.set(lerp(r0.x - 1.2, r2.x + 1.2, sk), Y + 2.1, r0.z);
      // 元数据记录：pending → uploaded
      const upd = lt > s.tU, st = upd ? ['uploaded', '#9dff6a'] : ['pending', '#ffc04d'];
      const vrf = lt > s.tV + 1.2;
      s.db.color(upd ? C.neu : C.meta, 2.4 + 2 * pulse(lt, s.tU, s.tU + 0.8, 0.1)); s.db.fill(0.2 + n * 0.1);
      // 闸门：pending 时关着，uploaded 后打开
      const og = eOut(P(lt, s.tU + 0.1, s.tU + 0.7));
      s.gt.open(og * 0.9).lamp(upd ? PAL.lime : PAL.amber).color(upd ? PAL.lime : PAL.amber); s.gt.g.visible = lt > s.tP - 0.6; s.gt.g.scale.set(1, Math.max(0.01, eBack(P(lt, s.tP - 0.6, s.tP + 0.2))), 1);
      s.gl.set(upd ? '✓ Published · visible' : 'Hidden from other devices', upd ? '#e6ffd6' : '#ffffff'); s.gl.L.border = upd ? '#9dff6a' : '#ffc04d'; s.gl.show(eOut(P(lt, s.tP + 0.2, s.tP + 0.6)));
      s.resend.show(pulse(lt, s.tR - 0.1, s.tAll + 0.2, 0.3)); s.cut.show(pulse(lt, s.tX + 0.1, s.tR, 0.25));
      // 通知：粉色波纹沿光桥奔向手机
      s.bCB.flow(lt).draw(eOut(P(lt, s.tN - 0.2, s.tN + 0.6))).alpha(1);
      s.pings.forEach((r, i) => { const k = P(lt, s.tN + i * 0.5, s.tN + 1.6 + i * 0.5); r.g.position.set(6, Y + 0.05, -1); r.show(k > 0 && k < 1 ? 0.5 + k * 6 : 0); r.color(C.noti, 2.4 * (1 - k)); });
      s.w.ph.glow(lt > s.tN + 1.2 ? PAL.pink : 0x2a3a8a, lt > s.tN + 1.2 ? 1.2 + 0.4 * Math.sin(lt * 8) : 1);
    },
  },


  // ───────── 孤儿块与宽限期（新做） ─────────
  orphan: {
    mood: 'calm', stage: 'Cleanup · Dealing with orphan blocks', portrait: { view: { w: 1200 } },
    build(K) {
      const R = K.root;
      place(R, island({ r: 13, seed: 52, tiles: true }), 0, 0, 0);
      const rk = place(R, rack(6, 1, { sx: 2.2, roof: false }), -2.4, Y, -1.5), sl = (i) => rk.wslot(i, 0);
      const blocks = [0, 1, 2, 3, 4, 5].map(() => place(R, block()));
      const XA = sl(1).x, XB = sl(4).x, CY = Y + 4.4;
      const cA = place(R, docCard(C.pend, { w: 1.5, h: 1.9 })), cB = place(R, docCard(C.blk, { w: 1.5, h: 1.9 }));
      const pA = [0, 1, 2].map((i) => bridgePtr(R, [XA, CY, -1.5], arr3(sl(i).add(V(0, 1.15, 0))), C.pend)), pB = [3, 4, 5].map((i) => bridgePtr(R, [XB, CY, -1.5], arr3(sl(i).add(V(0, 1.15, 0))), C.blk));
      const lA = tag(R, 'Upload A · in progress', 'warn', 0.58, XA, CY + 2.8, -1.5), lB = tag(R, 'Upload B · in progress', 'name', 0.58, XB, CY + 2.8, -1.5);
      const orp = tag(R, 'Orphans · wasted space', 'bad', 0.6, XA, Y - 0.1, 0.4), hand = tag(R, 'Uploading · hands off', 'bad', 0.6, XB, Y + 2.7, 0.2);
      const marks = [0, 1, 2, 3, 4].map(() => place(R, ring(1.15, { color: PAL.amber, w: 0.14, k: 2.4 })));
      const flags = [0, 1, 2, 3, 4].map(() => tag(R, 'Marked', 'warn', 0.46));
      const wk = place(R, worker(PAL.amber)); wk.g.scale.setScalar(1.45);
      const booms = [0, 1, 2].map((i) => place(R, burst({ color: 0x9aa3c7, n: 20, spread: 1.8, up: 2.2, seed: 3 + i })));
      const inB = beam(arcPts([6.2, Y + 8.6, -2.5], arr3(sl(5).add(V(0, 0.6, 0))), 0.4, 10), { color: C.blk, r: 0.06, k: 1.3 }); R.add(inB.g);
      const T = { gone: K.say('never comes back', -0.2), left: K.say('The blocks already uploaded', -0.1), orph: K.say('They become orphans', -0.2), clean: K.say('you need a cleanup job', -0.3), but: K.say('But don\'t delete a block', -0.1), live: K.say('It may be part of someone\'s', -0.1), mark: K.say('Mark it first', -0.1), grace: K.say('After a grace period', -0.1), again: K.say('check again', -0.1), conf: K.say('Confirm no upload is in progress', -0.1), gc: K.say('only then reclaim it', -0.1) };
      return { rk, sl, blocks, cA, cB, pA, pB, lA, lB, orp, hand, marks, flags, wk, booms, inB, XA, XB, CY, T };
    },
    update(s, lt, d, K) {
      const T = s.T, c = camK(lt, [[0, [-5, 10, 22], [-3.4, 3.6, -1]], [T.orph + 0.4, [-5, 10, 22], [-3.4, 3.6, -1]], [T.clean, [-0.6, 10, 23], [0.2, 3.6, -0.5]], [d, [0.2, 10, 22.5], [0.5, 3.6, -0.5]]]);
      K.cam.set(c[0], c[1], 38); K.fx.dof(0.5, 0.26, 1.8);
      const gone = eIO(P(lt, T.gone, T.gone + 0.9)), gcK = (i) => P(lt, T.gc + i * 0.16, T.gc + 0.5 + i * 0.16);
      s.cA.at(s.XA, s.CY + gone * 0.6, -1.5).tint(C.pend).face(Math.sin(lt) * 0.15).show(eBack(P(lt, 0.2, 0.7)) * (1 - gone));
      s.lA.set(lt > T.gone ? 'Upload A · client gone' : 'Upload A · in progress'); restyle(s.lA, lt > T.gone ? 'bad' : 'warn'); s.lA.show(inn(lt, 0.4) * (1 - P(lt, T.gc, T.gc + 0.5)));
      s.pA.forEach((b, i) => b.flow(lt).draw(inn(lt, 0.4 + i * 0.1) * (1 - eIO(P(lt, T.left + i * 0.2, T.left + 0.6 + i * 0.2)))).color(lt > T.gone ? C.bad : C.pend, 1.5));
      const seeB = inn(lt, T.clean);
      s.cB.at(s.XB, s.CY, -1.5).tint(C.blk).face(-Math.sin(lt) * 0.15).show(seeB); s.lB.show(seeB);
      const kb = eIO(P(lt, T.conf - 0.2, T.conf + 1.1)), landed = kb >= 1;
      s.pB.forEach((b, i) => b.flow(lt).draw(i < 2 ? seeB : landed ? 1 : 0));
      s.inB.flow(lt).draw(seeB);
      s.blocks.forEach((b, i) => {
        const q = s.sl(i);
        if (i < 3) { const orp = lt > T.orph; b.at(q).spin(0).tint(orp ? 0x9aa3c7 : C.blk, orp ? 0.4 : 1).show(1 - gcK(i)); return; }
        if (i < 5) { b.at(q).spin(0).tint(lt > T.conf + 0.2 ? C.neu : C.blk).show(eBack(P(lt, T.clean - 0.1 + (i - 3) * 0.2, T.clean + 0.4 + (i - 3) * 0.2))); return; }
        b.at(kb > 0 && kb < 1 ? s.inB.at(kb).add(V(0, -0.5, 0)) : q).spin(kb < 1 ? kb * 6 : 0).tint(C.neu).show(kb > 0 ? 1 : 0);
      });
      // 标记 → 宽限期 → 摘掉 / 回收
      s.marks.forEach((m, i) => {
        const q = s.sl(i), on = inn(lt, T.mark + i * 0.12), B = i > 2, off = B ? P(lt, T.conf + 0.3, T.conf + 0.8) : gcK(i);
        m.g.position.set(q.x, q.y + 1.5, q.z); m.color(B && lt > T.conf + 0.1 ? C.neu : !B && lt > T.conf + 0.1 ? C.bad : PAL.amber, 2.2 + 0.6 * Math.sin(lt * 5)); m.show(on * (1 - off));
        s.flags[i].g.position.set(q.x, q.y - 0.1, q.z + 1.6); s.flags[i].show(on * (1 - off));
      });
      s.booms.forEach((b, i) => { const q = s.sl(i); b.at(q.x, q.y + 0.6, q.z).play(gcK(i)); });
      s.orp.show(pulse(lt, T.orph, T.mark, 0.25)); s.hand.show(pulse(lt, T.live, T.mark + 0.1, 0.25));
      // 清理机器人：从左边上岛，差点动了正在传的块，再按规矩来
      const x = keys(lt, [[T.clean, -11], [T.clean + 1.0, s.XA], [T.but, s.XA], [T.live - 0.1, s.XB - 1.1], [T.mark, s.XB - 1.1], [T.mark + 0.9, 0], [T.conf, 0], [T.gc, s.XA], [d, s.XA]]);
      const red = lt > T.live - 0.1 && lt < T.mark; s.wk.g.position.set(x, Y, -4.6); s.wk.g.rotation.y = (red ? 0.18 * Math.sin(lt * 18) * (1 - P(lt, T.live, T.live + 0.8)) : 0);
      s.wk.visor(red ? C.bad : PAL.amber).work(lt, lt > T.mark && lt < T.mark + 0.8 || lt > T.gc ? 1 : 0.15); s.wk.g.visible = lt > T.clean - 0.1;
    },
    hud(s, lt, d, H) {
      const T = s.T, a = inn(lt, T.mark) * (1 - eIn(P(lt, d - 0.6, d - 0.2))); if (a <= 0) return;
      const g = P(lt, T.grace, T.again), c2 = lt > T.conf + 0.2;
      H.panel(1370, 330, 490, 230, { accent: H.COL.amber, a });
      H.txt('Wait between the two checks', 1394, 374, { size: 26, weight: 800, a });
      H.statBar(1394, 426, 440, 'Grace period (example)', g, { color: H.COL.amber, a, size: 23 });
      H.txt(c2 ? 'Upload B: active → keep' : 'Upload B: …', 1394, 478, { size: 25, color: c2 ? H.COL.lime : H.COL.mute, a });
      H.txt(c2 ? 'Upload A: no one there → reclaim' : 'Upload A: …', 1394, 526, { size: 25, color: c2 ? H.COL.red : H.COL.mute, a });
    },
  },

  // ───────── 增量同步（ch15） ─────────
  delta: {
    mood: 'action', stage: 'Benefit two · Delta sync', portrait: { view: { w: 1120 } },
    build(K) {
      const w = archi(K.root, { B: false });
      const rk = place(K.root, rack(4, 2), -3.2, Y, -3.5);
      const old = [0, 1, 2, 3].map(() => place(K.root, block()));
      const nb = place(K.root, block({ color: C.neu }));
      const db = place(K.root, silo({ r: 1.4, h: 3.4, color: C.meta }), 4.6, Y, -2.4);
      const bAC = bridge(K.root, [IA[0] + 2.4, Y + 4.4, IA[2] + 0.4], [-5.5, Y + 3.2, -3.2], 5);
      const local = [0, 1, 2, 3].map((i) => place(K.root, block({ color: C.blk })));
      const lh = [0, 1, 2, 3].map((i) => place(K.root, hashL(i === 2 ? HASH[4] : HASH[i], i === 2 ? PAL.lime : PAL.cyan)));
      const oh = [0, 1, 2, 3].map((i) => { const l = place(K.root, hashL(HASH[i])); l.L.px = 19; return l; });
      rk.color(C.blk, 0.3);
      const list = place(K.root, docCard(C.meta, { w: 1.2, h: 1.5 }));
      const reply = place(K.root, packet(PAL.amber));
      const miss = place(K.root, tagL('Server: only block 3 missing', PAL.amber), IA[0], Y + 7.6, IA[2] + 0.6);
      const reuse = place(K.root, tagL('Reuse the old blocks', PAL.cyan, { size: 0.55 }), -3.2, Y + 4.3, -2.4);
      const tE = K.say('Say a report changes slightly'), tLo = K.say('Compute a hash for each block'), tLi = K.say('sends the new block list to the server'), tC = K.say('The server compares'), tR = K.say('only block three is missing', -0.3), tU = K.say('So upload just that block'), tD = K.say('That is delta sync');
      return { w, rk, old, nb, db, bAC, local, lh, oh, list, reply, miss, reuse, tE, tLo, tLi, tC, tR, tU, tD };
    },
    update(s, lt, d, K) {
      const pos = keys(lt, [[0, [-19, 10, 22]], [s.tLi - 0.5, [-18, 11, 24]], [s.tLi + 1.0, [-9, 17, 36]], [d, [-8, 17, 35]]]);
      const tgt = keys(lt, [[0, [-18, 5.2, 4]], [s.tLi - 0.5, [-17, 5.2, 3]], [s.tLi + 1.0, [-7, 4.4, -1]], [d, [-6, 4.4, -1]]]);
      K.cam.set(pos, tgt, 34);
      K.fx.dof(0.52, 0.28, 1.1);
      s.bAC.flow(lt * 0.8).draw(1);
      const fx = IA[0], fy = Y + 4.4, fz = IA[2] + 0.6;
      const lp = (i) => V(fx + (i - 1.5) * 1.75, fy, fz);
      // 本地文件：第 3 块被改（变青柠）
      const ek = P(lt, s.tE, s.tE + 0.6);
      s.local.forEach((b, i) => {
        const ch = i === 2, dim = !ch && lt > s.tU + 0.4 ? 0.45 : 1;
        b.at(lp(i).add(V(0, ch ? hop(ek) * 0.8 : 0, 0))).tint(ch && ek > 0.5 ? C.neu : C.blk, dim).show(1).spin(ch ? ek * 6.28 : 0);
        s.lh[i].g.position.copy(lp(i).add(V(0, 2.0, 0))); s.lh[i].show(eOut(P(lt, s.tLo + 0.3 + i * 0.3, s.tLo + 0.7 + i * 0.3)) * (1 - P(lt, s.tLi + 0.6, s.tLi + 1.0)));
      });
      // 服务器端：旧块 + 对照结果
      s.old.forEach((b, i) => {
        const ok = i !== 2, ck = ok ? pulse(lt, s.tC + 0.2 + i * 0.3, s.tR + 0.5, 0.2) : 0;
        b.at(s.rk.wslot(i, 0)).tint(ck > 0 ? C.neu : C.blk, lerp(0.35, 1, P(lt, s.tLi, s.tLi + 1)) + ck * 0.5).show(1);
        s.oh[i].g.position.copy(s.rk.wslot(i, 0).add(V(0, 1.6, 0.6)));
        s.oh[i].set(HASH[i], ok && ck > 0 ? '#c9ff9d' : '#e6fbff'); s.oh[i].show(eOut(P(lt, s.tC - 0.2, s.tC + 0.2)) * (1 - P(lt, s.tU, s.tU + 0.4)));
      });
      // 块清单飞到元数据库
      const kl = eIO(P(lt, s.tLi, s.tLi + 1.4));
      s.list.at(arcAt([fx, fy + 1.6, fz], [4.6, Y + 4, -2.4], 8, kl)).face(kl * 6.28).show(pulse(lt, s.tLi - 0.2, s.tLi + 1.5, 0.2));
      // 回复：只缺第 3 块
      const kr = P(lt, s.tR, s.tR + 1.0);
      s.reply.at(arcAt([4.6, Y + 4.5, -2.4], [fx, fy + 1.6, fz], 8, eIO(kr))).show(kr > 0 && kr < 1 ? 1 : 0);
      s.miss.show(pulse(lt, s.tR + 0.9, s.tD, 0.3));
      // 只上传第 3 块：沿光桥进货架
      const ku = eIO(P(lt, s.tU, s.tU + 1.8)), dst = s.rk.wslot(0, 1);
      let np = lp(2);
      if (ku > 0) { const q = s.bAC.at(ku); np = ku < 0.08 ? lp(2).lerp(q, ku / 0.08) : ku > 0.92 ? q.lerp(dst, (ku - 0.92) / 0.08) : q; }
      s.nb.at(np).spin(ku * 8).show(ku > 0 ? 1 : 0).tint(C.neu, 1.2);
      s.reuse.show(eOut(P(lt, s.tU + 1.2, s.tU + 1.8)));
      s.w.lap.glow(0x3a4fb0, 1);
    },
    hud(s, lt, d, H, K) {
      const cmpN = [0, 1, 2, 3].filter((i) => lt > s.tC + 0.2 + i * 0.3).length;
      const rows = [0, 1, 2, 3].map((i) => i < cmpN ? (i === 2 ? [`3   ${HASH[4]}   ✕ missing`, H.COL.red] : [`${i + 1}   ${HASH[i]}   ✓ have it`, H.COL.lime]) : [`${i + 1}   ${i === 2 ? HASH[4] : HASH[i]}`, H.COL.ink]);
      recCard(H, 1330, 185, 530, { tag: 'METADATA · SERVER CHECK', title: 'New block list', rows, a: pulse(lt, s.tLi + 1.1, s.tD - 0.1, 0.3) });
      const a = eOut(P(lt, s.tD - 0.2, s.tD + 0.4)) * out(lt, d);
      if (a <= 0) return;
      H.panel(1330, 230, 530, 200, { accent: H.COL.lime, a });
      H.txt('Upload traffic (example)', 1354, 274, { size: 22, weight: 800, color: H.COL.lime, a });
      H.statBar(1354, 330, 480, 'Full re-upload', 1, { color: H.COL.red, a, size: 24 });
      H.statBar(1354, 390, 480, 'Delta sync', 0.25, { color: H.COL.lime, a, size: 24 });
    },
  },


  // ───────── 去重（ch15）+ 加密（新做） ─────────
  dedup: {
    mood: 'calm', stage: 'Identical blocks, stored once', portrait: { view: { w: 1200 } },
    build(K) {
      place(K.root, island({ r: 12, seed: 31, tiles: true }), 0, 0, 0);
      const rk = place(K.root, rack(5, 1, { sx: 2.2, sy: 1.8, roof: false }), 0, Y, -1);
      const blocks = [0, 1, 2, 3, 4].map((i) => place(K.root, block({ color: i === 4 ? C.neu : C.blk })));
      const refs = [0, 1, 2, 3, 4].map(() => place(K.root, label('Refs ×1', { size: 0.5, color: '#e6fbff', bg: 'rgba(10,20,44,0.85)', font: MONO })));
      const hl = [0, 1, 2, 3, 4].map((i) => place(K.root, label(HASH[i], { size: 0.56, color: '#e6fbff', bg: 'rgba(10,20,44,0.7)', font: MONO })));
      const v1 = place(K.root, docCard(C.blk)), v2 = place(K.root, docCard(C.neu));
      const v1l = place(K.root, tagL('Version v1', PAL.cyan, { size: 0.6 })), v2l = place(K.root, tagL('Version v2', PAL.lime, { size: 0.6 }));
      const P1 = [-4, Y + 5.0, 1.5], P2 = [4, Y + 5.0, 1.5];
      const sl = (i) => arr3(s0.rk.wslot(i, 0).add(V(0, 1.15, 0)));
      const s0 = { rk };
      const ptr1 = [0, 1, 2, 3].map((i) => bridgePtr(K.root, P1, sl(i), C.blk));
      const ptr2 = [0, 1, 4, 3].map((i) => bridgePtr(K.root, P2, sl(i), C.neu));
      const dup = place(K.root, block({ color: C.blk }));
      const dupL = place(K.root, tagL('a3f1 exists · not stored again', PAL.cyan, { size: 0.55 }), rk.wslot(0, 0).x, Y + 2.9, 0.4);
      const keep = place(K.root, tagL('Still used by v2 · keep', PAL.lime, { size: 0.58 }), -2.2, Y + 3.2, 0.6);
      // 加密段：同一块复制两份，各用一把钥匙加密，得到两个不同的哈希
      const enc = [0, 1].map(() => place(K.root, block({ w: 1.7, h: 1.4, d: 1.7 }))), keysP = [PAL.amber, PAL.pink].map((c) => place(K.root, keyProp(c)));
      const encL = [0, 1].map(() => place(K.root, label('a3f1', { size: 0.66, color: '#e6fbff', bg: 'rgba(10,20,44,0.88)', border: PAL.cyan, font: MONO })));
      const same = place(K.root, tagL('Same content', PAL.cyan, { size: 0.6 }), 2.0, Y + 7.2, 2), neq = place(K.root, label('≠', { size: 1.5, color: '#ffd1d6', bg: null }), 2.0, Y + 4.1, 2), noD = place(K.root, tagL('✕ No longer a match', PAL.red, { size: 0.64 }), 2.0, Y + 7.2, 2);
      const tS = K.say('stored only once'), tP = K.say('Different files and versions'), tZ = K.say('That is deduplication', 0.8), tDel = K.say('Deleting needs care too'), tK = K.say('while anyone still points', -0.1), tE = K.say('encryption conflicts with dedup', -0.2), tSame = K.say('the same content', -0.1), tKey = K.say('with a different key', -0.1), tNo = K.say('the hashes no longer match', -0.1), tThink = K.say('So decide early', -0.1);
      return { rk, blocks, refs, hl, v1, v2, v1l, v2l, P1, P2, ptr1, ptr2, dup, dupL, keep, enc, keysP, encL, same, neq, noD, tS, tP, tZ, tDel, tK, tE, tSame, tKey, tNo, tThink };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(1, 4, p), lerp(7.5, 7, p), lerp(21, 19.5, p)], [lerp(2.4, 3.0, p), 5.0, -0.5], 36);
      K.fx.dof(0.5, 0.26, 1.8);
      const kV2 = eOut(P(lt, s.tP - 0.2, s.tP + 0.8)), kDel = eIO(P(lt, s.tDel + 0.3, s.tDel + 1.4));
      const gc = 0, hide = 1 - eIO(P(lt, s.tE, s.tE + 0.7)); // 进入加密段时，版本卡和指针退场
      // 版本卡
      s.v1.at(s.P1[0], s.P1[1] - 1.15, s.P1[2]).face(Math.sin(lt) * 0.15).red(P(lt, s.tDel, s.tDel + 0.5)).show(eBack(P(lt, 0.4, 1.0)) * (1 - P(kDel, 0.6, 1)));
      s.v1l.g.position.set(s.P1[0], s.P1[1] + 1.6, s.P1[2]); s.v1l.show(eOut(P(lt, 0.8, 1.2)) * (1 - P(kDel, 0.4, 0.8)));
      s.v2.at(s.P2[0], s.P2[1] - 1.15, s.P2[2]).face(-Math.sin(lt) * 0.15).show(eBack(P(lt, s.tS - 0.2, s.tS + 0.4)) * hide);
      s.v2l.g.position.set(s.P2[0], s.P2[1] + 1.6, s.P2[2]); s.v2l.show(eOut(P(lt, s.tS, s.tS + 0.4)) * hide);
      s.ptr1.forEach((b, i) => b.flow(lt).draw(eOut(P(lt, 1.0 + i * 0.15, 1.6 + i * 0.15)) * (1 - kDel)).color(lt > s.tDel ? C.bad : C.blk, 1.6));
      s.ptr2.forEach((b, i) => b.flow(lt).draw(eOut(P(lt, s.tP - 0.2 + i * 0.15, s.tP + 0.4 + i * 0.15)) * hide));
      // 引用计数
      const r1 = (i) => (i < 4 ? 1 - (kDel >= 1 ? 1 : 0) : 0), r2 = (i) => ([0, 1, 3, 4].includes(i) && kV2 > 0.6 ? 1 : 0);
      s.blocks.forEach((b, i) => {
        const n = r1(i) + r2(i), dead = i === 2 && kDel >= 1, shown = i === 4 ? eBack(P(lt, s.tP - 0.2, s.tP + 0.3)) : 1;
        const kp = i !== 2 && kDel >= 1 ? pulse(lt, s.tK, s.tE, 0.3) : 0;
        b.at(s.rk.wslot(i, 0)).tint(dead ? 0x9aa3c7 : i === 4 ? C.neu : kp > 0 ? C.neu : C.blk, dead ? 0.35 : 1 + kp * 0.5).show(i === 2 ? shown * (1 - gc) : shown);
        s.refs[i].g.position.copy(s.rk.wslot(i, 0).add(V(0, -0.1, 1.5)));
        s.refs[i].set(`Refs ×${n}`, n === 0 ? '#ffb3bd' : n === 2 ? '#e6ffd6' : '#e6fbff'); s.refs[i].show(eOut(P(lt, 1.2, 1.6)) * (i === 4 ? shown : 1) * (i === 2 ? 1 - gc : 1) * hide);
        s.hl[i].g.position.copy(s.rk.wslot(i, 0).add(V(0, 0.55, 0.85))); s.hl[i].show(eOut(P(lt, 0.8, 1.2)) * (i === 4 ? shown : 1) * (i === 2 ? 1 - gc : 1) * hide);
      });
      // 重复的块想再存一份：并入已有的那块
      const kd = P(lt, s.tS - 0.4, s.tS + 1.0), dst = s.rk.wslot(0, 0);
      s.dup.at(arcAt([dst.x + 7, Y + 5, 3], [dst.x, dst.y, dst.z], 2, eIO(kd))).spin(kd * 6).show(kd > 0 && kd < 1 ? 1 - P(kd, 0.8, 1) : 0);
      s.dupL.show(pulse(lt, s.tS + 0.8, s.tZ, 0.3));
      s.keep.show(pulse(lt, s.tK, s.tE + 0.1, 0.3));
      // 加密段
      const e0 = s.rk.wslot(0, 0), ke = eIO(P(lt, s.tE + 0.5, s.tSame + 0.5)), kk = P(lt, s.tKey, s.tKey + 1.1), done = kk >= 1;
      s.enc.forEach((b, i) => {
        const x = 2.0 + (i ? 3.2 : -3.2), p = V(e0.x, e0.y, e0.z).lerp(V(x, Y + 3.4, 2), ke).add(V(0, hop(ke) * 1.5, 0));
        b.at(p).spin(lt * 0.5 + kk * 6).tint(done ? (i ? PAL.pink : PAL.amber) : C.blk, 1 + pulse(lt, s.tKey + 0.8, s.tKey + 1.6, 0.2)).show(ke > 0 ? 1 : 0);
        const q = eIO(kk), kp = s.keysP[i]; kp.g.position.set(x + (i ? 1 : -1) * lerp(3.0, 0, q), Y + 4.1, lerp(4.2, 3.0, q)); kp.g.rotation.set(0, i ? 0 : Math.PI, kk * 3); kp.show(1.2 * eBack(P(lt, s.tKey - 0.5, s.tKey)) * (1 - P(kk, 0.8, 1)));
        s.encL[i].g.position.set(p.x, p.y + 2.3, p.z); s.encL[i].set(done ? (i ? '41bd' : 'c80e') : 'a3f1'); s.encL[i].L.border = done ? (i ? '#ff6ec7' : '#ffc04d') : '#3ee8ff'; s.encL[i].show(ke >= 1 ? 1 : 0);
      });
      s.same.show(pulse(lt, s.tSame + 0.4, s.tNo + 0.1, 0.25)); s.neq.show(inn(lt, s.tNo + 0.2)); s.noD.show(inn(lt, s.tNo + 0.4));
    },
    hud(s, lt, d, H) {
      const a = inn(lt, s.tThink) * out(lt, d);
      H.card(1330, 340, 530, { tag: 'ORDER', title: 'The order matters', lines: [['Hash, then encrypt: still matches', H.COL.lime], ['Encrypt, then hash: no match', H.COL.red]], color: H.COL.amber, a, size: 25 });
    },
  },

  // ───────── 取舍：一块切多大（新做） ─────────
  size: {
    mood: 'calm', stage: 'Trade-off · How big is a block?', portrait: { view: { w: 1080 } },
    build(K) {
      const R = K.root; place(R, island({ r: 15, seed: 61, tiles: true }), 0, 0, 0);
      const LEN = 14, X0 = -13, ZB = -3.4, ZS = 2.6, NB = 4, NS = 28;
      const row = (n, z) => Array.from({ length: n }, (_, i) => { const w = LEN / n, b = place(R, block({ w: w - (n > 9 ? 0.09 : 0.18), h: 1.4, d: 2.0 })); return { b, x: X0 + w * (i + 0.5), z }; });
      const big = row(NB, ZB), small = row(NS, ZS);
      const sheet = () => place(R, tile(C.meta, 1.9, 0.15, 1.4)), mb = Array.from({ length: NB }, sheet), ms = Array.from({ length: NS }, sheet);
      const L = { b: tag(R, 'Large · 4 blocks', 'info', 0.6, X0 + LEN / 2, Y - 0.1, ZB + 1.6), s: tag(R, 'Small · 28 blocks', 'info', 0.6, X0 + LEN / 2, Y - 0.1, ZS + 1.7), mb: tag(R, 'List: 4 rows', 'name', 0.54, 2.7, Y + 1.9, ZB), ms: tag(R, 'List: 28 rows', 'name', 0.54, 5.2, Y + 6.3, ZS), rb: tag(R, 'Resend a large block', 'bad', 0.6), rs: tag(R, 'Resend a small block', 'ok', 0.6), tiny: tag(R, 'Small file · sent whole', 'ok', 0.6) };
      const whole = place(R, block({ w: LEN, h: 1.4, d: 2.0 }), X0 + LEN / 2, Y, ZB), wholeL = tag(R, 'One whole file', 'info', 0.6, X0 + LEN / 2, Y + 2.6, ZB);
      const tiny = place(R, block({ w: 0.8, h: 0.8, d: 0.8, color: C.neu }));
      const bm = [place(R, burst({ color: PAL.red, n: 24, spread: 2.2, up: 2 })), place(R, burst({ color: PAL.red, n: 12, size: 0.1, spread: 1, up: 1.4, seed: 5 }))];
      const T = { big: K.say('Cut large', -0.2), few: K.say('there are fewer blocks', -0.2), cut: K.say('But one failure', -0.1), re: K.say('means resending a large block', -0.1), small: K.say('Cut small', -0.2), cheap: K.say('resending is cheap', -0.2), many: K.say('But more blocks', -0.2), meta: K.say('mean more metadata', -0.2), four: K.say('A cloud drive, say', -0.1), mb: K.say('blocks of up to four megabytes', -0.1), ten: K.say('A ten-gigabyte file', -0.1), k: K.say('about twenty-five hundred', -0.1), tiny: K.say('Don\'t split small files', -0.1) };
      return { whole, wholeL, big, small, mb, ms, L, tiny, bm, T, X0, LEN, ZB, ZS };
    },
    update(s, lt, d, K) {
      const T = s.T, c = camK(lt, [[0, [-2, 13, 25], [-1.5, 2.4, 0]], [T.small - 0.2, [0, 13, 25], [0.4, 2.4, -0.4]], [T.small + 1.2, [0.4, 13, 25.5], [0.8, 2.6, 0.2]], [d, [1.0, 13.5, 26], [1.2, 2.6, 0.2]]]);
      K.cam.set(c[0], c[1], 38); K.fx.dof(0.5, 0.26, 1.8);
      const wh = lt < T.big + 0.15 ? eBack(P(lt, 0.2, 0.7)) : 0; s.whole.show(wh); s.wholeL.show(clamp(wh) * (1 - P(lt, T.big - 0.2, T.big)));
      const run = (arr, bad, tb, tr, t0, st) => arr.forEach(({ b, x, z }, i) => {
        const on = eBack(P(lt, t0 + i * st, t0 + 0.4 + i * st)); let y = Y, col = C.blk, sc = on;
        if (i === bad) {
          const f = P(lt, tb, tb + 0.6), r = P(lt, tr, tr + 0.8);
          if (r > 0) { y = Y + 4.5 * (1 - eIO(r)) + (arr.length > 9 ? 0.5 * (1 - P(lt, T.four, T.four + 0.5)) : 0); col = C.neu; } else if (f > 0) { col = C.bad; y = Y - 1.5 * eIn(P(f, 0.4, 1)); sc = on * (1 - P(f, 0.7, 1)); }
        }
        b.at(x, y, z).tint(col).show(sc);
      });
      run(s.big, 2, T.cut + 0.1, T.re + 0.1, T.big, 0.15); run(s.small, 17, T.small + 0.9, T.cheap + 0.2, T.small - 0.5, 0.03);
            s.mb.forEach((m, i) => m.at(2.7, Y + 0.12 + i * 0.2, s.ZB).show(eBack(P(lt, T.few + 0.2 + i * 0.12, T.few + 0.5 + i * 0.12))));
      s.ms.forEach((m, i) => m.at(5.2, Y + 0.12 + i * 0.2, s.ZS).tint(lt > T.meta ? PAL.amber : C.meta, lt > T.meta ? 0.25 : 0.55).show(eBack(P(lt, T.many + 0.2 + i * 0.05, T.many + 0.5 + i * 0.05))));
      const bb = s.big[2], bs = s.small[17];
      s.bm[0].at(bb.x, Y + 1, bb.z).play(P(lt, T.cut + 0.1, T.cut + 1.0)); s.bm[1].at(bs.x, Y + 1, bs.z).play(P(lt, T.small + 0.9, T.small + 1.6));
      s.L.rb.g.position.set(bb.x, Y + 3.0, bb.z); s.L.rb.show(pulse(lt, T.re + 0.1, T.small + 0.2, 0.25)); s.L.rs.g.position.set(bs.x, Y + 2.8, bs.z); s.L.rs.show(pulse(lt, T.cheap + 0.1, T.meta + 0.6, 0.25));
      s.L.b.show(inn(lt, T.big + 0.2)); s.L.s.show(inn(lt, T.small)); s.L.mb.show(inn(lt, T.few + 0.5)); s.L.ms.show(inn(lt, T.many + 1.2));
      const kt = eIO(P(lt, T.tiny + 0.3, T.tiny + 2.0)), tp = arcAt([-12, Y, 7.2], [1.5, Y, 7.2], 1.6, kt);
      s.tiny.at(tp).tint(C.neu).show(eBack(P(lt, T.tiny - 0.1, T.tiny + 0.3))); s.L.tiny.g.position.copy(tp).add(V(0, 1.7, 0)); s.L.tiny.show(inn(lt, T.tiny + 0.1));
    },
    hud(s, lt, d, H) {
      const T = s.T, x = 1370, w = 490, o = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a1 = pulse(lt, T.few, T.four + 0.1, 0.3), a2 = inn(lt, T.small + 0.2) * (1 - P(lt, T.four - 0.2, T.four + 0.1)), a3 = inn(lt, T.four + 0.2) * o;
      if (a1 > 0) { H.panel(x, 330, w, 150, { accent: H.COL.cyan, a: a1 }); H.txt('Large (example)', x + 24, 372, { size: 26, weight: 800, a: a1 }); H.statBar(x + 24, 416, w - 48, 'Resend cost', lt > T.re ? 0.9 : 0, { color: H.COL.red, a: a1, size: 23 }); H.statBar(x + 24, 458, w - 48, 'Metadata', 0.2, { color: H.COL.lime, a: a1, size: 23 }); }
      if (a2 > 0) { H.panel(x, 500, w, 150, { accent: H.COL.cyan, a: a2 }); H.txt('Small (example)', x + 24, 542, { size: 26, weight: 800, a: a2 }); H.statBar(x + 24, 586, w - 48, 'Resend cost', lt > T.cheap ? 0.1 : 0, { color: H.COL.lime, a: a2, size: 23 }); H.statBar(x + 24, 628, w - 48, 'Metadata', lt > T.many + 0.6 ? 0.9 : 0, { color: H.COL.red, a: a2, size: 23 }); }
      if (a3 > 0) {
        const ls = [['Max block size: 4 MB', H.COL.ink]]; if (lt > T.ten) ls.push(['10 GB file ÷ 4 MB', H.COL.ink]); if (lt > T.k) ls.push(['≈ 2,500 blocks', H.COL.lime]);
        H.card(x, 340, w, { tag: 'BLOCK SIZE', title: 'Example: a cloud drive', lines: ls, color: H.COL.amber, a: a3, size: 27 });
      }
    },
  },

  // ───────── 冲突：两份都留下（ch15） ─────────
  conflict: {
    mood: 'action', stage: 'Two devices edit at once', portrait: { view: { w: 1040 }, hud: [1370, 550, 1870, 780] },
    build(K) {
      const w = archi(K.root);
      const ped = new THREE.Group(); place(K.root, ped, 0, Y, 1);
      ped.add(mesh(new THREE.CylinderGeometry(2.6, 3.0, 1.0, 8), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 }))).position.y = 0.5;
      const pr = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.08, 8, 8), glowMat(C.meta, 2.2)); pr.rotation.x = Math.PI / 2; pr.position.y = 1.02; ped.add(pr);
      const db = place(K.root, silo({ r: 1.3, h: 3.0, color: C.meta }), -5, Y, -4.5);
      const ver = place(K.root, label('Server version v1', { size: 0.85, color: '#ffffff', bg: 'rgba(14,16,44,0.9)', border: PAL.indigo, font: SANS }), -5, Y - 0.4, -1.2);
      const cA = place(K.root, docCard(C.blk, { scale: 1.5 })), cB = place(K.root, docCard(PAL.amber, { scale: 1.5 }));
      const tA = place(K.root, tagL('Laptop: edit A', PAL.cyan, { size: 0.58 })), tB = place(K.root, tagL('Phone: edit B', PAL.amber, { size: 0.58 }));
      const boom = place(K.root, burst({ color: PAL.red, n: 36, spread: 3, up: 3 }), 0, Y + 2.5, 1);
      const lost = place(K.root, tagL('✕ Edit A silently lost', PAL.red, { size: 0.7 }), 0, Y + 6.6, 1);
      const shield = new THREE.Mesh(new THREE.SphereGeometry(3.6, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(PAL.red, 0.7, { opacity: 0.16, additive: true, side: THREE.DoubleSide })); shield.position.set(0, Y + 1, 1); K.root.add(shield);
      const okL = place(K.root, tagL('✓ Latest: v2', PAL.lime, { size: 0.62 })), cfL = place(K.root, tagL('Conflict copy (phone)', PAL.amber, { size: 0.62 }));
      const no = place(K.root, tagL('✕ Based on v1, now v2 → conflict', PAL.red, { size: 0.62 }), 5.5, Y - 0.4, 4.6);
      const t0 = K.say('edit the report at once'), tF = K.say('If the later one just overwrites', -0.3), tO = K.say('the earlier edit silently'), tRw = K.say('So every commit', -0.3), t1 = K.say('The first one', -0.4), tV2 = K.say('processed becomes version two'), t2 = K.say('The later one is flagged', -0.8), tX = K.say('flagged as a conflict'), tK = K.say('Keep both copies', -0.2);
      return { w, ped, pr, db, ver, cA, cB, tA, tB, boom, lost, shield, okL, cfL, no, t0, tF, tO, tRw, t1, tV2, t2, tX, tK };
    },
    update(s, lt, d, K) {
      const bad = lt < s.tRw;
      K.fx.mood(0xff2244, bad ? 0.4 : 0.3 * (1 - P(lt, s.tK, s.tK + 1.5)));
      const pos = keys(lt, [[0, [0, 24, 50]], [s.tF, [0, 22, 46]], [s.tRw, [0, 24, 50]], [s.t2 + 0.5, [0, 23.5, 49]], [s.tK + 0.6, [0, 18, 38]], [d, [0, 15, 30]]]);
      const tgt = keys(lt, [[0, [0, 3, 2]], [s.tF, [0, 3, 2]], [s.tRw, [0, 3, 2]], [s.t2 + 0.5, [0, 3, 2]], [s.tK + 0.6, [0, 3.6, 1]], [d, [0, 3.8, 1]]]);
      K.cam.set(pos, tgt, 34);
      K.fx.dof(0.5, 0.26, 1.8);
      const rw = pulse(lt, s.tRw - 0.1, s.tRw + 0.7, 0.2);
      K.cam.shake(bad ? 0.3 * pulse(lt, s.tO, s.tO + 0.8, 0.15) : 0.25 * pulse(lt, s.tX - 0.2, s.tX + 0.5, 0.1));
      K.fx.flash(...(rw > 0 ? [0.6, 0.8, 1, rw * 0.35] : [1, 0.15, 0.25, 0.3 * pulse(lt, s.tO + 0.2, s.tO + 0.6, 0.1)]));
      const pa = V(IA[0], Y + 3.0, IA[2] + 0.8), pb = V(IB[0], Y + 3.0, IB[2] + 0.8), top = V(0, Y + 1.0, 1), left = V(-1.5, Y + 1.0, 1), right = V(1.5, Y + 1.0, 1);
      const edit = eOut(P(lt, s.t0, s.t0 + 0.6));
      let a, b, aRed = 0, aShow = 1, bTint = PAL.amber;
      if (bad) {
        // 失败示范：A 先落地，B 紧跟着砸下来盖掉 A
        const ka = eIO(P(lt, s.tF, s.tF + 1.1)), kb = eIO(P(lt, s.tF + 0.6, s.tO + 0.2));
        a = ka > 0 ? arcAt(arr3(pa), arr3(top), 4.5, ka) : pa; b = kb > 0 ? arcAt(arr3(pb), arr3(top), 4.5, kb) : pb;
        aRed = P(lt, s.tO, s.tO + 0.3); aShow = 1 - P(lt, s.tO + 0.2, s.tO + 0.5);
      } else {
        const ka = eIO(P(lt, s.t1, s.t1 + 1.1)), kb = eIO(P(lt, s.t2, s.t2 + 1.1));
        a = ka > 0 ? arcAt(arr3(pa), arr3(lerpV(top, left, P(lt, s.tK, s.tK + 0.8))), 4.5, ka) : pa;
        if (ka >= 1) a = lerpV(top, left, eIO(P(lt, s.tK, s.tK + 0.8)));
        // B：被版本号挡回 → 再作为冲突副本放到旁边
        const bounce = P(lt, s.t2 + 1.1, s.t2 + 1.8), place2 = eIO(P(lt, s.tK, s.tK + 0.9));
        const hit = V(3.2, Y + 1.6, 1);
        b = kb > 0 ? arcAt(arr3(pb), arr3(hit), 4.5, kb) : pb;
        if (kb >= 1) b = place2 > 0 ? arcAt(arr3(V(5.5, Y + 2.2, 1)), arr3(right), 2, place2) : V(lerp(3.2, 5.5, eOut(bounce)), Y + 1.6 + hop(bounce) * 1.4 - bounce * 0.4, 1);
        bTint = lt > s.t2 + 1.1 && place2 < 1 ? PAL.red : PAL.amber;
      }
      s.cA.at(a).tint(C.blk).red(aRed).face(Math.sin(lt * 1.3) * 0.2).show(eBack(P(lt, 0.3, 0.8)) * aShow);
      s.cB.at(b).tint(bTint).face(-Math.sin(lt * 1.3) * 0.2).show(eBack(P(lt, 0.4, 0.9)));
      s.tA.g.position.copy(a).add(V(0, 4.2, 0)); s.tB.g.position.copy(b).add(V(0, 4.2, 0));
      const tagA = bad ? 'Laptop: edit A' : lt < s.tK ? 'Edit A · based on v1' : '', tagB = bad ? 'Phone: edit B' : lt < s.tK ? 'Edit B · based on v1' : '';
      s.tA.set(tagA); s.tB.set(tagB);
      const landA = !bad && lt > s.t1 + 1.1, landB = !bad && lt > s.t2 + 1.0;
      s.tA.show(tagA && !landA ? edit * (bad ? aShow : 1) : 0); s.tB.show(tagB && !landB ? edit : 0);
      s.boom.play(P(lt, s.tO + 0.15, s.tO + 1.2)); s.lost.show(pulse(lt, s.tO + 0.3, s.tRw - 0.1, 0.25));
      // 版本号
      const v2 = !bad && lt > s.tV2 - 0.2;
      s.ver.set(v2 ? 'Server version v2' : 'Server version v1', v2 ? '#e6ffd6' : '#ffffff'); s.ver.L.border = v2 ? '#9dff6a' : '#8b8dfc';
      s.db.color(v2 ? C.neu : C.meta, 2.4 + 2 * pulse(lt, s.tV2 - 0.2, s.tV2 + 0.6, 0.1)); s.db.fill(0.5);
      setGlow(s.pr.material, bad ? C.meta : v2 ? C.neu : C.meta, 2.2);
      // 冲突护盾：B 撞上去
      const sh = !bad ? pulse(lt, s.t2 + 0.8, s.tK + 0.2, 0.2) : 0;
      s.shield.visible = sh > 0.01; s.shield.material.opacity = 0.16 * sh + 0.2 * pulse(lt, s.t2 + 1.05, s.t2 + 1.4, 0.08);
      s.no.show(!bad ? pulse(lt, s.t2 + 1.1, s.tK + 0.3, 0.25) : 0);
      s.okL.g.position.copy(left).add(V(-0.8, 4.4, 0)); s.okL.show(!bad ? eOut(P(lt, s.tK + 0.6, s.tK + 1.0)) : 0);
      s.cfL.g.position.copy(right).add(V(0.8, 4.4, 0)); s.cfL.show(!bad ? eOut(P(lt, s.tK + 0.8, s.tK + 1.2)) : 0);
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tRw - 0.1, s.tRw + 1.1, 0.2);
      if (a > 0) { H.x.save(); H.x.globalAlpha = a; for (let i = 0; i < 18; i++) { H.x.fillStyle = `rgba(160,220,255,${0.05 + rnd(i + Math.floor(lt * 20)) * 0.08})`; H.x.fillRect(0, rnd(i * 3 + Math.floor(lt * 30)) * 1080, 1920, 2 + rnd(i) * 6); } H.x.restore(); H.txt('↺ Again, this time with version numbers', 960, 420, { size: 56, weight: 800, align: 'center', color: '#bfe8ff', a, glow: 24 }); }
      const c = eOut(P(lt, K.say('let the user choose', -0.2), K.say('let the user choose', 0.4))) * out(lt, d);
      if (c > 0) {
        H.panel(1380, 560, 480, 210, { accent: H.COL.amber, a: c });
        H.txt('The user decides', 1404, 606, { size: 22, weight: 800, color: H.COL.amber, a: c });
        const b2 = eOut(P(lt, K.say('or overwrite', -0.2), K.say('or overwrite', 0.4))) * out(lt, d);
        H.panel(1404, 640, 200, 96, { accent: H.COL.lime, a: c, c: 10 }); H.txt('Merge', 1504, 700, { size: 32, weight: 800, align: 'center', a: c });
        H.panel(1636, 640, 200, 96, { accent: H.COL.cyan, a: b2, c: 10 }); H.txt('Overwrite', 1736, 700, { size: 32, weight: 800, align: 'center', a: b2 });
      }
    },
  },


  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const w = archi(K.root);
      const rk = place(K.root, rack(4, 2), -3.2, Y, -3.5);
      const stored = Array.from({ length: 7 }, (_, i) => place(K.root, block({ color: i === 4 ? C.neu : C.blk })));
      const db = place(K.root, silo({ r: 1.4, h: 3.4, color: C.meta }), 5, Y, -3);
      const bAC = bridge(K.root, [IA[0] + 3, Y + 1.6, IA[2] - 0.5], [-7.5, Y + 1.0, -1.5], 4), bCB = bridge(K.root, [6.5, Y + 1.0, 0.5], [IB[0] - 3, Y + 1.6, IB[2] - 0.5], 4, C.neu);
      const fly = Array.from({ length: 6 }, (_, i) => place(K.root, block({ color: i % 2 ? C.neu : C.blk, w: 1.0, h: 0.8, d: 1.0 })));
      K.meta.stars[0].at = K.say('bytes go direct', -0.3); K.meta.stars[1].at = K.say('number the blocks', -0.3); K.meta.stars[2].at = K.say('finish first, then publish', -0.3);
      return { w, rk, stored, db, bAC, bCB, fly };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-6, 6, p), lerp(30, 38, p), lerp(56, 64, p)], [0, lerp(3, 6, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.stored.forEach((b, i) => b.at(s.rk.wslot(i % 4, Math.floor(i / 4))).show(1));
      s.db.fill(0.6); s.bAC.flow(lt * 0.8).draw(1); s.bCB.flow(lt * 0.8).draw(1);
      s.fly.forEach((b, i) => { const br = i < 3 ? s.bAC : s.bCB, u = ((lt * 0.18 + (i % 3) / 3) % 1); b.at(br.at(u).add(V(0, -0.4, 0))).spin(lt + i).show(pulse(u, 0, 1, 0.08)); });
      s.w.lap.glow(PAL.lime, 0.9); s.w.ph.glow(PAL.lime, 0.9);
    },
  },

};

scenes.publish.hud = (s, lt, d, H, K) => {
  // 由 update 每帧重算 n 不可靠（交错渲染），这里按时间重新数一遍
  const n = s.send.filter((t, i) => lt >= t + 1.3).length;
  const upd = lt > s.tU, vrf = lt > s.tV + 1.2, off = lt > s.tX && lt < s.tR;
  recCard(H, 1330, 185, 530, {
    tag: 'METADATA', title: 'report.pdf · new version',
    rows: [[`Blocks: ${n} / 6${off ? '   offline…' : ''}`, off ? H.COL.amber : H.COL.ink], [vrf ? 'List ✓   Checksums ✓' : 'List …   Checksums …', vrf ? H.COL.lime : H.COL.mute]],
    status: upd ? ['Status: uploaded', H.COL.lime] : ['Status: pending', H.COL.amber], accent: upd ? H.COL.lime : H.COL.amber,
    a: eOut(P(lt, s.tP - 0.2, s.tP + 0.3)) * (1 - P(lt, s.tN - 0.7, s.tN - 0.45)), // 击败横幅出现前让开
  });
};


// ───────── 音效节拍 ─────────
scenes.relay.cues = (K, s) => [[s.T.give, 'whoosh', 0.4], [s.T.fwd + 0.3, 'whoosh', 0.4], ...[0, 1, 2].map((i) => [s.T.many + i * 0.35, 'whoosh', 0.35]), [s.T.full, 'impact', 0.8], [s.T.login + 0.2, 'deny', 0.5], [s.T.two, 'rewind', 0.5], [s.T.ctl + 0.3, 'packet', 0.5], ...[0, 1, 2].map((i) => [s.T.dat + 2.0 + i * 0.55, 'clink', 0.5])];
scenes.presign.cues = (K, s) => [[s.T.door, 'deny', 0.6], [s.T.ask, 'packet', 0.5], [s.T.chk + 0.3, 'pass', 0.5], [s.T.sign + 1.4, 'coin', 0.6], [s.T.go, 'whoosh', 0.5], [s.T.go + 1.5, 'lock', 0.5], [s.T.go + 2.4, 'clink', 0.6], [s.T.short + 1.1, 'deny', 0.7], [s.T.ver + 0.8, 'tick', 0.6], [s.T.ver + 1.2, 'tick', 0.6]];
scenes.multipart.cues = (K, s) => [[s.T.half, 'impact'], [s.T.redo, 'reset', 0.7], [s.T.init + 1.4, 'coin', 0.6], [s.T.cut, 'pop', 0.5], ...s.dep.filter((_, i) => i !== s.FAILI).map((t) => [t + 1.9, 'pass', 0.35]), [s.T.fail, 'deny', 0.8], [s.T.retry + 1.5, 'pass', 0.6], [s.T.commit + 0.2, 'packet', 0.5], [s.T.asm + 0.2, 'shield', 0.7]];
scenes.orphan.cues = (K, s) => [[s.T.gone, 'drop', 0.6], [s.T.clean, 'select', 0.5], [s.T.live, 'deny', 0.6], ...[0, 1, 2, 3, 4].map((i) => [s.T.mark + i * 0.12, 'tick', 0.45]), [s.T.conf + 1.1, 'clink', 0.5], ...[0, 1, 2].map((i) => [s.T.gc + i * 0.16, 'pop', 0.5])];
scenes.dedup.cues = (K, s) => [[s.tS + 0.9, 'clink', 0.6], [s.tDel + 0.3, 'drop', 0.6], [s.tK, 'shield', 0.5], [s.tKey, 'lock', 0.6], [s.tNo + 0.2, 'deny', 0.7], [s.tThink, 'select', 0.5]];
scenes.size.cues = (K, s) => [[s.T.big, 'pop', 0.5], [s.T.cut + 0.1, 'deny', 0.7], [s.T.re + 0.9, 'drop', 0.7], [s.T.small, 'pop', 0.4], [s.T.small + 0.9, 'tick', 0.6], [s.T.cheap + 1.0, 'pass', 0.5], [s.T.many + 0.2, 'rise', 0.6], [s.T.k, 'chime', 0.5], [s.T.tiny + 0.3, 'whoosh', 0.5], [s.T.tiny + 2.0, 'pass', 0.6]];
scenes.delta.cues = (K, s) => [[s.tE, 'pop', 0.6], [s.tLi, 'packet', 0.6], ...[0, 1, 2, 3].map((i) => [s.tC + 0.2 + i * 0.3, i === 2 ? 'deny' : 'tick', 0.5]), [s.tR, 'packet', 0.5], [s.tU, 'whoosh', 0.5], [s.tU + 1.8, 'pass', 0.6]];
scenes.halfway.cues = (K, s) => [...[0, 1, 2].map((i) => [s.tU + i * s.sp + 1.4, 'clink', 0.5]), [s.tX, 'impact'], [s.tD, 'whoosh', 0.5], [s.tB, 'deny', 0.8]];
scenes.publish.cues = (K, s) => [[s.tP, 'lock', 0.6], ...s.send.map((t) => [t + 1.3, 'clink', 0.5]), [s.tX - 0.1, 'deny', 0.6], [s.tR, 'reset', 0.5], [s.tV, 'tick', 0.6], [s.tU, 'chime', 0.7], [s.tN, 'packet', 0.6]];
scenes.conflict.cues = (K, s) => [[s.tO, 'impact'], [s.tRw, 'rewind'], [s.t1 + 1.1, 'pass', 0.6], [s.t2 + 1.1, 'deny', 0.8], [s.tK + 0.6, 'chime', 0.6]];
