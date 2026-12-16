// Level 15 · Design Google Drive (English)
// 世界：左边「电脑岛」，中间「云端岛」（块存储货架 + 元数据储罐 + 通知塔），右边「手机岛」，光桥相连。
import { THREE, PAL, V, island, tower, gate, label, beam, burst, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, holo, tank, bit, SANS, MONO } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 15, title: 'Design Google Drive', en: 'Design Google Drive', quest: 'Cross-Island Sync',
  objectives: ['Store content and directory apart', 'Send only changed blocks', 'Sync every device safely'],
  stars: [{ word: 'Chunking', sub: 'Blocks apart from directory' }, { word: 'Delta', sub: 'Send only changed blocks' }, { word: 'Conflict copies', sub: 'On a clash, keep both' }],
  events: [
    { type: 'objective', idx: 0, at: ['split', 'each one scales on its own', 1.0] },
    { type: 'achieve', text: 'Item: Block List', at: ['chunk', "you have the file's block list", 0.6] },
    { type: 'objective', idx: 1, at: ['delta', "That's delta sync", 0.6] },
    { type: 'achieve', text: 'Item: Deduplication', at: ['dedup', "That's deduplication", 0] },
    { type: 'boss', text: 'BOSS: Half-Uploaded File', at: ['halfway', 0.5] },
    { type: 'defeat', text: 'Half-Uploaded File', at: ['publish', 'Only then does the status', 0.9] },
    { type: 'achieve', text: 'Item: Long Polling', at: ['sync', 'the server answers right away', 0.5] },
    { type: 'boss', text: 'BOSS: Edit Conflict', at: ['conflict', 0.5] },
    { type: 'defeat', text: 'Edit Conflict', at: ['conflict', 'Both copies are kept', 0.3] },
    { type: 'objective', idx: 2, at: ['conflict', 'vEnd', 0.2] },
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

// ───────── 本章道具 ─────────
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
  const g = new THREE.Group(), W = cols * sx + 0.3, Hh = roof ? rows * sy + 0.25 : 0.5, pm = mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 });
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

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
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

  // ───────── 两座仓库：内容 vs 目录 ─────────
  split: {
    mood: 'calm', stage: 'Two Cloud Warehouses',
    build(K) {
      const w = archi(K.root, { B: false });
      const rk = place(K.root, rack(4, 2), -3.2, Y, -3.5);
      const rk2 = place(K.root, rack(4, 1), -3.2, Y + 3.6, -3.5);
      const db = place(K.root, silo({ r: 1.4, h: 3.4, color: C.meta }), 4.6, Y, -2.4);
      const db2 = place(K.root, silo({ r: 1.1, h: 2.6, color: C.meta }), 7.4, Y, -4.6);
      const bAC = bridge(K.root, [IA[0] + 3.4, Y + 4.4, IA[2] + 0.6], [-5.5, Y + 1.6, -3.2], 5);
      const file = [0, 1, 2, 3].map(() => place(K.root, block()));
      const card = place(K.root, docCard(C.meta, { w: 1.4, h: 1.8 }));
      const L = {
        rk: place(K.root, tagL('Block storage · big, plentiful', PAL.cyan), -3.2, Y - 0.3, -1.4),
        db: place(K.root, tagL('Metadata DB · small, changes often', PAL.indigo), 5.6, Y - 0.3, 0),
        sc: place(K.root, tagL('↑ Each scales on its own ↑', PAL.lime), 1.6, Y + 7.4, -4),
        f: place(K.root, tagL('report.pdf', PAL.cyan, { size: 0.6 }), IA[0], Y + 7.3, IA[2] + 0.6),
      };
      const tF = K.say('File contents are big'), tCut = K.say('cut them into blocks'), tB = K.say('keep them in block storage'), tM = K.say('like the file name'), tMD = K.say('go into the metadata database'), tS = K.say('Store them apart');
      return { w, rk, rk2, db, db2, bAC, file, card, L, tF, tCut, tB, tM, tMD, tS };
    },
    update(s, lt, d, K) {
      const k1 = eIO(P(lt, s.tB - 1.2, s.tB + 1.0)), k2 = eIO(P(lt, s.tS - 0.8, s.tS + 1.2));
      const pos = keys(lt, [[0, [-20, 9.5, 22]], [s.tB - 1.2, [-19, 9.5, 22]], [s.tB + 1.0, [-8, 14, 30]], [s.tS - 0.8, [-8, 14, 30]], [s.tS + 1.2, [-1, 15, 27]]]);
      const tgt = keys(lt, [[0, [-18, 4.6, 3]], [s.tB - 1.2, [-17.5, 4.6, 3]], [s.tB + 1.0, [-6, 3.6, -1]], [s.tS - 0.8, [-6, 3.6, -1]], [s.tS + 1.2, [0.5, 3.6, -3.5]]]);
      K.cam.set(pos, tgt, 34);
      K.fx.dof(0.52, 0.24, 2.0);
      s.bAC.flow(lt * 0.8).draw(eOut(P(lt, s.tB - 0.6, s.tB + 0.4)));
      // 文件：四块拼成一份 → 切开 → 沿光桥飞进货架
      const gap = eOut(P(lt, s.tCut - 0.2, s.tCut + 0.4)) * 0.4, fx = IA[0], fy = Y + 4.4, fz = IA[2] + 0.6;
      s.file.forEach((b, i) => {
        const x0 = fx + (i - 1.5) * (1.4 + gap), a = [x0, fy, fz], t0 = s.tB + i * 0.35, k = eIO(P(lt, t0, t0 + 1.5));
        const dst = s.rk.wslot(i, 0), p = k <= 0 ? V(...a) : k >= 1 ? dst : (() => { const u = k; const q = s.bAC.at(u); return u < 0.1 ? V(lerp(a[0], q.x, u / 0.1), lerp(a[1], q.y, u / 0.1), lerp(a[2], q.z, u / 0.1)) : u > 0.9 ? q.lerp(dst, (u - 0.9) / 0.1) : q; })();
        b.at(p).show(eBack(P(lt, s.tF - 0.6, s.tF))).spin(k > 0 && k < 1 ? k * 6 : 0).tint(C.blk, 1 + 0.6 * pulse(lt, s.tCut - 0.2, s.tCut + 0.8, 0.2));
      });
      // 目录卡：从文件上方升起 → 飞进元数据储罐
      const kc = eIO(P(lt, s.tMD - 0.4, s.tMD + 1.0));
      const c0 = [fx, fy + 1.6 + eOut(P(lt, s.tM, s.tM + 0.6)) * 0.8, fz], c1 = [4.6, Y + 3.8, -2.4];
      s.card.at(arcAt(c0, c1, 7, kc)).face(kc * 6.28).show(eBack(P(lt, s.tF - 0.3, s.tF + 0.3)) * (1 - P(kc, 0.85, 1)));
      s.db.fill(0.25 + 0.25 * eOut(P(kc, 0.9, 1))); s.db.color(C.meta, 2.4 + 2 * pulse(kc, 0.9, 1.6, 0.1));
      // 扩容：第二排货架、第二个储罐升起
      const g1 = eBack(P(lt, s.tS + 0.2, s.tS + 1.0)), g2 = eBack(P(lt, s.tS + 0.6, s.tS + 1.4));
      s.rk2.g.visible = g1 > 0.02; s.rk2.g.scale.set(1, Math.max(0.01, g1), 1);
      s.db2.g.visible = g2 > 0.02; s.db2.g.scale.set(1, Math.max(0.01, g2), 1); s.db2.fill(0.3);
      s.L.f.show(pulse(lt, s.tF - 0.3, s.tB, 0.3));
      s.L.rk.show(eOut(P(lt, s.tB + 0.6, s.tB + 1.2))); s.L.db.show(eOut(P(lt, s.tMD + 0.4, s.tMD + 1.0))); s.L.sc.show(eOut(P(lt, s.tS + 1.0, s.tS + 1.6)));
      s.w.lap.glow(0x3a4fb0, 1);
    },
  },

  // ───────── 装备一：切块 ─────────
  chunk: {
    mood: 'action', stage: 'Item 1 · Chunking',
    build(K) {
      place(K.root, island({ r: 12.5, seed: 21, tiles: true }), 0, 0, 0);
      const plat = mesh(new RoundedBoxGeometry(11, 0.4, 3.2, 3, 0.12), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); plat.position.set(-1.5, Y + 0.2, 1); K.root.add(plat);
      const W = [2.0, 2.0, 2.0, 1.0];
      const blocks = W.map((w) => place(K.root, block({ w, h: 1.6, d: 1.8 })));
      const laser = new THREE.Group(); K.root.add(laser);
      laser.add(new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.2), glowMat(PAL.red, 1.2, { opacity: 0.5, additive: true, side: THREE.DoubleSide })));
      laser.children[0].rotation.y = Math.PI / 2; laser.children[0].position.y = 1.6;
      const lb = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.4, 0.08), glowMat(0xffb3bd, 3)); lb.position.y = 1.7; laser.add(lb);
      const emit = mesh(new RoundedBoxGeometry(0.7, 0.5, 2.8, 2, 0.12), mat(0x2e2b5e)); emit.position.y = 3.6; laser.add(emit);
      const scan = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.08, 10, 64), glowMat(PAL.amber, 2.6)); scan.rotation.y = Math.PI / 2; K.root.add(scan);
      const sizes = ['4 MB', '4 MB', '4 MB', '2 MB'].map((t) => place(K.root, label(t, { size: 0.55, color: '#cfe9ff', bg: 'rgba(14,16,44,0.8)', font: MONO })));
      const hashes = HASH.slice(0, 4).map((h) => place(K.root, hashL(h, PAL.amber)));
      const fname = place(K.root, tagL('report.pdf · 14 MB (illustrative)', PAL.cyan), -1.5, Y + 3.6, 1);
      const maxL = place(K.root, tagL('Max 4 MB per block', PAL.red), -1.5, Y + 6.0, 1);
      const list = place(K.root, record(4.4, 4.4, { px: 130 }), 7.6, Y + 3.6, -1.6); list.g.rotation.y = -0.35;
      const done = place(K.root, tagL('✓ Rebuilt from the list', PAL.lime), -1.5, Y + 3.9, 1);
      const tCut = K.say('at most four megabytes', -0.4), tH = K.say('Each block gets a hash'), tL = K.say('Put the hashes in order'), tR = K.say('follow the list', -0.2);
      return { W, blocks, laser, scan, sizes, hashes, fname, maxL, list, done, tCut, tH, tL, tR };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-7, 3, p), lerp(11, 9.5, p), lerp(21, 20, p)], [lerp(-1.5, 1.8, p), 2.6, 0], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      // 切割：激光依次扫过三个切口；每切一刀，右边的块向右让出空隙
      const cutT = [0, 1, 2].map((i) => s.tCut + 0.5 + i * 0.55);
      const join = (i) => 1 - eIO(P(lt, s.tR + i * 0.35, s.tR + 0.6 + i * 0.35)); // 拼回
      const gapK = (i) => eOut(P(lt, cutT[i], cutT[i] + 0.35)) * join(i + 1);
      const x0 = -1.5 - 3.5, xs = []; let x = x0;
      for (let i = 0; i < 4; i++) { if (i > 0) x += gapK(i - 1) * 0.9; xs.push(x + s.W[i] / 2); x += s.W[i]; }
      const lift = (i) => hop(P(lt, s.tR + i * 0.35, s.tR + 0.6 + i * 0.35)) * 0.8;
      s.blocks.forEach((b, i) => {
        const hk = pulse(lt, s.tH + i * 0.45, s.tH + i * 0.45 + 0.6, 0.15), fin = pulse(lt, s.tR + 1.8, d, 0.3);
        b.at(xs[i], Y + 0.4 + lift(i), 1).tint(fin > 0 ? C.neu : hk > 0 ? PAL.amber : C.blk, 1 + hk * 0.6).show(eBack(P(lt, 0.3 + i * 0.1, 0.8 + i * 0.1)));
      });
      const cxAt = (i) => (xs[i] + s.W[i] / 2 + xs[i + 1] - s.W[i + 1] / 2) / 2;
      const lx = keys(lt, [[cutT[0] - 0.3, cxAt(0)], [cutT[0] + 0.1, cxAt(0)], [cutT[1], cxAt(1)], [cutT[2], cxAt(2)]], eIO);
      const la = pulse(lt, s.tCut - 0.1, cutT[2] + 0.6, 0.25);
      s.laser.visible = la > 0.02; s.laser.position.set(lx, Y + 0.4 + (1 - la) * 3, 1);
      // 扫描环：给每一块算哈希
      const sk = P(lt, s.tH - 0.2, s.tH + 1.8);
      s.scan.visible = sk > 0 && sk < 1; s.scan.position.set(lerp(xs[0] - 1.2, xs[3] + 1, sk), Y + 1.2, 1);
      s.sizes.forEach((l, i) => { l.g.position.set(xs[i], Y + 0.2, 2.6); l.show(eOut(P(lt, (cutT[i] ?? cutT[2] + 0.3), (cutT[i] ?? cutT[2] + 0.3) + 0.4)) * join(1)); });
      s.hashes.forEach((l, i) => { l.g.position.set(xs[i], Y + 2.9 + lift(i), 1); l.show(eOut(P(lt, s.tH + i * 0.45 + 0.2, s.tH + i * 0.45 + 0.6)) * (1 - P(lt, s.tR + 1.8, s.tR + 2.2))); });
      s.fname.show(pulse(lt, 0.8, s.tCut + 0.2, 0.3)); s.maxL.show(pulse(lt, s.tCut, s.tH - 0.2, 0.3)); s.done.show(eOut(P(lt, s.tR + 1.9, s.tR + 2.4)));
      // 块清单：按顺序一行行写入
      const nRow = [0, 1, 2, 3].filter((i) => lt > s.tL + 0.3 + i * 0.4).length, hl = lt > s.tR ? clamp(Math.floor((lt - s.tR) / 0.35), 0, 3) : -1;
      s.list.alpha(eOut(P(lt, s.tL - 0.3, s.tL + 0.3)));
      s.list.draw(`${nRow}|${hl}`, 'Block list', HASH.slice(0, 4).map((h, i) => i < nRow ? [`${i + 1}   ${h}${i === hl ? '   ◀' : ''}`, i === hl ? '#9dff6a' : '#ffe7b0'] : ['', '#000']), null);
    },
  },

  // ───────── 增量同步 ─────────
  delta: {
    mood: 'action', stage: 'Send Only Changed Blocks',
    build(K) {
      const w = archi(K.root, { B: false });
      const rk = place(K.root, rack(4, 2), -3.2, Y, -3.5);
      const old = [0, 1, 2, 3].map(() => place(K.root, block()));
      const nb = place(K.root, block({ color: C.neu }));
      const db = place(K.root, silo({ r: 1.4, h: 3.4, color: C.meta }), 4.6, Y, -2.4);
      const bAC = bridge(K.root, [IA[0] + 2.4, Y + 4.4, IA[2] + 0.4], [-5.5, Y + 3.2, -3.2], 5);
      const local = [0, 1, 2, 3].map((i) => place(K.root, block({ color: C.blk })));
      const lh = [0, 1, 2, 3].map((i) => place(K.root, hashL(i === 2 ? HASH[4] : HASH[i], i === 2 ? PAL.lime : PAL.cyan)));
      const oh = [0, 1, 2, 3].map((i) => place(K.root, hashL(HASH[i])));
      const list = place(K.root, docCard(C.meta, { w: 1.2, h: 1.5 }));
      const reply = place(K.root, packet(PAL.amber));
      const miss = place(K.root, tagL('Server: only block 3 missing', PAL.amber), IA[0], Y + 7.6, IA[2] + 0.6);
      const reuse = place(K.root, tagL('The rest reuse old blocks', PAL.cyan, { size: 0.55 }), -3.2, Y + 4.3, -2.4);
      const tE = K.say('Only a small piece'), tLo = K.say('The client splits the file locally'), tLi = K.say('sends the new block list'), tC = K.say('The server checks it'), tR = K.say('only block three is missing', -0.3), tU = K.say('uploads just that one block'), tD = K.say("That's delta sync");
      return { w, rk, old, nb, db, bAC, local, lh, oh, list, reply, miss, reuse, tE, tLo, tLi, tC, tR, tU, tD };
    },
    update(s, lt, d, K) {
      const pos = keys(lt, [[0, [-19, 10, 22]], [s.tLi - 0.5, [-18, 11, 24]], [s.tLi + 1.0, [-9, 17, 36]], [d, [-8, 17, 35]]]);
      const tgt = keys(lt, [[0, [-18, 5.2, 4]], [s.tLi - 0.5, [-17, 5.2, 3]], [s.tLi + 1.0, [-7, 4.4, -1]], [d, [-6, 4.4, -1]]]);
      K.cam.set(pos, tgt, 34);
      K.fx.dof(0.52, 0.24, 2.0);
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
        b.at(s.rk.wslot(i, 0)).tint(ck > 0 ? C.neu : C.blk, 1 + ck * 0.5).show(1);
        s.oh[i].g.position.copy(s.rk.wslot(i, 0).add(V(0, 1.6, 0.6)));
        s.oh[i].set(ok && ck > 0 ? `✓ ${HASH[i]}` : HASH[i]); s.oh[i].show(eOut(P(lt, s.tC - 0.2, s.tC + 0.2)) * (1 - P(lt, s.tU, s.tU + 0.4)));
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
      recCard(H, 1330, 320, 530, { tag: 'METADATA · SERVER CHECK', title: 'New block list', rows, a: pulse(lt, s.tLi + 1.1, s.tD - 0.1, 0.3) });
      const a = eOut(P(lt, s.tD - 0.2, s.tD + 0.4)) * out(lt, d);
      if (a <= 0) return;
      H.panel(1330, 320, 530, 200, { accent: H.COL.lime, a });
      H.txt('Upload traffic (illustrative)', 1354, 364, { size: 22, weight: 800, color: H.COL.lime, a });
      H.statBar(1354, 420, 480, 'Full re-upload', 1, { color: H.COL.red, a, size: 24 });
      H.statBar(1354, 480, 480, 'Delta sync', 0.25, { color: H.COL.lime, a, size: 24 });
    },
  },

  // ───────── 去重与回收 ─────────
  dedup: {
    mood: 'calm', stage: 'Item 2 · Deduplication',
    build(K) {
      place(K.root, island({ r: 12, seed: 31, tiles: true }), 0, 0, 0);
      const rk = place(K.root, rack(5, 1, { sx: 2.2, sy: 1.8, roof: false }), 0, Y, -1);
      const blocks = [0, 1, 2, 3, 4].map((i) => place(K.root, block({ color: i === 4 ? C.neu : C.blk })));
      const refs = [0, 1, 2, 3, 4].map(() => place(K.root, label('refs ×1', { size: 0.5, color: '#e6fbff', bg: 'rgba(10,20,44,0.85)', font: MONO })));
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
      const timer = place(K.root, ring(1.6, { color: PAL.amber, w: 0.14, k: 2.4 }));
      const timerL = place(K.root, tagL('Retention', PAL.amber, { size: 0.55 }));
      const boom = place(K.root, burst({ color: 0x9aa3c7, n: 26, spread: 2.4, up: 2.6 }));
      const gone = place(K.root, tagL('No refs · retention over → reclaim', PAL.amber, { size: 0.58 }), 0, Y + 3.2, 0.6);
      const tS = K.say('identical blocks are stored only once'), tP = K.say('Different files and different versions'), tZ = K.say('compressed by file type'), tDel = K.say('Careful when deleting'), tK = K.say('still referenced'), tG = K.say('Only unreferenced blocks'), tGo = K.say('can be reclaimed');
      return { rk, blocks, refs, hl, v1, v2, v1l, v2l, P1, P2, ptr1, ptr2, dup, dupL, keep, timer, timerL, boom, gone, tS, tP, tZ, tDel, tK, tG, tGo };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(1, 4, p), lerp(7.5, 7, p), lerp(21, 19.5, p)], [lerp(2.4, 3.0, p), 5.0, -0.5], 36);
      K.fx.dof(0.5, 0.26, 1.8);
      const kV2 = eOut(P(lt, s.tP - 0.2, s.tP + 0.8)), kDel = eIO(P(lt, s.tDel + 0.3, s.tDel + 1.4));
      const kGc = P(lt, s.tG + 0.2, s.tGo + 0.1), gc = P(lt, s.tGo + 0.1, s.tGo + 0.6);
      // 版本卡
      s.v1.at(s.P1[0], s.P1[1] - 1.15, s.P1[2]).face(Math.sin(lt) * 0.15).red(P(lt, s.tDel, s.tDel + 0.5)).show(eBack(P(lt, 0.4, 1.0)) * (1 - P(kDel, 0.6, 1)));
      s.v1l.g.position.set(s.P1[0], s.P1[1] + 1.6, s.P1[2]); s.v1l.show(eOut(P(lt, 0.8, 1.2)) * (1 - P(kDel, 0.4, 0.8)));
      s.v2.at(s.P2[0], s.P2[1] - 1.15, s.P2[2]).face(-Math.sin(lt) * 0.15).show(eBack(P(lt, s.tS - 0.2, s.tS + 0.4)));
      s.v2l.g.position.set(s.P2[0], s.P2[1] + 1.6, s.P2[2]); s.v2l.show(eOut(P(lt, s.tS, s.tS + 0.4)));
      s.ptr1.forEach((b, i) => b.flow(lt).draw(eOut(P(lt, 1.0 + i * 0.15, 1.6 + i * 0.15)) * (1 - kDel)).color(lt > s.tDel ? C.bad : C.blk, 1.6));
      s.ptr2.forEach((b, i) => b.flow(lt).draw(eOut(P(lt, s.tP - 0.2 + i * 0.15, s.tP + 0.4 + i * 0.15))));
      // 引用计数
      const r1 = (i) => (i < 4 ? 1 - (kDel >= 1 ? 1 : 0) : 0), r2 = (i) => ([0, 1, 3, 4].includes(i) && kV2 > 0.6 ? 1 : 0);
      s.blocks.forEach((b, i) => {
        const n = r1(i) + r2(i), dead = i === 2 && kDel >= 1, shown = i === 4 ? eBack(P(lt, s.tP - 0.2, s.tP + 0.3)) : 1;
        const kp = i !== 2 && kDel >= 1 ? pulse(lt, s.tK, s.tG, 0.3) : 0;
        b.at(s.rk.wslot(i, 0)).tint(dead ? 0x9aa3c7 : i === 4 ? C.neu : kp > 0 ? C.neu : C.blk, dead ? 0.35 : 1 + kp * 0.5).show(i === 2 ? shown * (1 - gc) : shown);
        s.refs[i].g.position.copy(s.rk.wslot(i, 0).add(V(0, -0.1, 1.5)));
        s.refs[i].set(`refs ×${n}`, n === 0 ? '#ffb3bd' : n === 2 ? '#e6ffd6' : '#e6fbff'); s.refs[i].show(eOut(P(lt, 1.2, 1.6)) * (i === 4 ? shown : 1) * (i === 2 ? 1 - gc : 1));
        s.hl[i].g.position.copy(s.rk.wslot(i, 0).add(V(0, 0.55, 0.85))); s.hl[i].show(eOut(P(lt, 0.8, 1.2)) * (i === 4 ? shown : 1) * (i === 2 ? 1 - gc : 1));
      });
      // 重复的块想再存一份：并入已有的那块
      const kd = P(lt, s.tS - 0.4, s.tS + 1.0), dst = s.rk.wslot(0, 0);
      s.dup.at(arcAt([dst.x + 7, Y + 5, 3], [dst.x, dst.y, dst.z], 2, eIO(kd))).spin(kd * 6).show(kd > 0 && kd < 1 ? 1 - P(kd, 0.8, 1) : 0);
      s.dupL.show(pulse(lt, s.tS + 0.8, s.tZ, 0.3));
      s.keep.show(pulse(lt, s.tK, s.tG + 0.2, 0.3));
      const tc = s.rk.wslot(2, 0);
      s.timer.g.position.set(tc.x, tc.y + 0.02, tc.z); s.timer.g.rotation.z = 0; s.timer.show(kGc > 0 && gc < 1 ? 1 : 0); s.timer.g.scale.setScalar(Math.max(0.001, 1 - kGc * 0.4));
      s.timerL.g.position.set(tc.x, tc.y + 1.9, tc.z + 0.6); s.timerL.set(`Retention ${Math.round(kGc * 100)}%`); s.timerL.show(kGc > 0 && gc < 0.5 ? 1 : 0);
      s.boom.at(tc.x, tc.y + 0.6, tc.z).play(gc);
      s.gone.show(eOut(P(lt, s.tGo + 0.3, s.tGo + 0.8)));
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tZ - 0.2, s.tDel, 0.3);
      if (a > 0) H.card(1330, 330, 530, { tag: 'COMPRESSION', title: 'Compress by file type', lines: [['Text: compresses well', H.COL.ink], ['Images, video: already compressed', H.COL.mute]], color: H.COL.cyan, a, size: 23 });
    },
  },

  // ───────── 首领：半截文件 ─────────
  halfway: {
    mood: 'boss', stage: 'Boss · Half-Uploaded File',
    build(K) {
      const w = archi(K.root);
      const rk = place(K.root, rack(3, 2), -2.5, Y, -3.5);
      const bAC = bridge(K.root, [IA[0] + 3.4, Y + 4.0, IA[2] + 0.6], [-4.8, Y + 3.2, -3.2], 5);
      const bCB = bridge(K.root, [1, Y + 3.2, -3.2], [IB[0] - 2.4, Y + 3.2, IB[2] + 0.4], 5);
      const up = [0, 1, 2, 3, 4, 5].map(() => place(K.root, block({ w: 1.0, h: 0.8, d: 1.0 })));
      const down = [0, 1, 2].map(() => place(K.root, block({ w: 1.0, h: 0.8, d: 1.0 })));
      const holes = [3, 4, 5].map(() => place(K.root, ghost({ w: 1.0, h: 0.8, d: 1.0 })));
      const snap = place(K.root, burst({ color: PAL.red, n: 30, spread: 2.5, up: 2 }), -12, Y + 6.5, 1);
      const cut = place(K.root, tagL('✕ Connection lost', PAL.red), -12, Y + 8.4, 1);
      const bad = place(K.root, tagL('✕ Broken file · 3 / 6 blocks', PAL.red, { size: 0.7 }), IB[0], Y + 6.6, IB[2]);
      const arrived = place(K.root, label('Arrived 0 / 6', { size: 0.62, color: '#e6fbff', bg: 'rgba(10,20,44,0.85)', border: PAL.cyan, font: MONO }), -2.5, Y + 4.4, -2.5);
      const tU = K.say('going up block by block', -0.6), tX = K.say('suddenly the network drops'), tD = K.say('If another device'), tB = K.say('a broken file');
      const sp = clamp((tX - tU - 1.4) / 2.4, 0.3, 0.9); // 让前三块恰好在断线前到达
      return { w, rk, bAC, bCB, up, down, holes, snap, cut, bad, arrived, tU, tX, tD, tB, sp };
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
  },

  // ───────── 反击：上传状态机 ─────────
  publish: {
    mood: 'action', stage: 'Strike Back · Upload State Machine',
    build(K) {
      const w = archi(K.root);
      const rk = place(K.root, rack(3, 2), -2.5, Y, -3.5);
      const db = place(K.root, silo({ r: 1.3, h: 3.2, color: C.meta }), 4.4, Y, -3.2);
      const bAC = bridge(K.root, [IA[0] + 3.4, Y + 4.0, IA[2] + 0.6], [-4.8, Y + 3.2, -3.2], 5);
      const bCB = bridge(K.root, [6, Y + 3, -1], [IB[0] - 2.4, Y + 3.2, IB[2] + 0.4], 4, C.noti);
      const gt = place(K.root, gate({ w: 3.6, h: 3.6, color: PAL.amber }), 7.6, Y, 1.5); gt.g.rotation.y = 0.75;
      const gl = place(K.root, tagL('Hidden from other devices', PAL.amber, { size: 0.58 }), 7.6, Y - 0.4, 4.6);
      const up = [0, 1, 2, 3, 4, 5].map(() => place(K.root, block({ w: 1.0, h: 0.8, d: 1.0 })));
      const resend = place(K.root, tagL('Blocks 1–3 not resent · resume at 4', PAL.lime, { size: 0.6 }), IA[0], Y + 6.2, IA[2] + 0.6);
      const cut = place(K.root, tagL('Disconnected · still pending', PAL.amber, { size: 0.6 }), -12, Y + 8.4, 1);
      const scan = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.2, 2.6), glowMat(PAL.lime, 2.2)); K.root.add(scan);
      const pings = [0, 1, 2].map(() => place(K.root, ring(1, { color: C.noti, w: 0.12, k: 2.4 })));
      const tP = K.say('as pending', -0.4), tA = K.say('Blocks keep arriving', -0.3), tX = K.say('If the connection drops'), tR = K.say('picks up where it left off', -0.5), tAll = K.say('Once every block is in'), tV = K.say('checksums are verified'), tU = K.say('Only then does the status'), tN = K.say('a notification goes out');
      // 发送时刻：前三块在断线前到达；第四块刚出发就断线；续传后发 4、5、6
      const s0 = K.say("other devices can't see it"), sp = clamp((tX - 0.2 - 1.3 - s0) / 2, 0.35, 0.9);
      const send = [s0, s0 + sp, s0 + 2 * sp, tR + 0.2, tR + 0.9, tR + 1.6];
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

  // ───────── 同步到手机：长轮询 + 离线队列 ─────────
  sync: {
    mood: 'calm', stage: 'Item 3 · Long Polling',
    build(K) {
      const w = archi(K.root, { A: false });
      const rk = place(K.root, rack(3, 2), -5.5, Y, -3.5);
      const db = place(K.root, silo({ r: 1.2, h: 3.0, color: C.meta }), 3.2, Y, -5.0);
      const api = place(K.root, tower({ w: 2.4, d: 2.4, h: 5.5, color: 0x3b3f82, seed: 77 }), -0.4, Y, -4.8);
      const notif = place(K.root, tower({ w: 2.0, d: 2.0, h: 4.2, color: 0x4a356e, light: PAL.pink, seed: 9 }), 5.6, Y, 1.6);
      const q = place(K.root, tank({ r: 1.0, h: 2.4, color: C.noti }), 1.0, Y, 4.4);
      const L = {
        api: place(K.root, tagL('API server', PAL.indigo, { size: 0.58 }), -0.4, Y + 8.4, -4.8),
        no: place(K.root, tagL('Notification service', PAL.pink, { size: 0.58 }), 5.6, Y - 0.2, 3.8),
        q: place(K.root, tagL('Offline backup queue', PAL.pink, { size: 0.55 }), 1.0, Y - 0.2, 6.6),
        hang: place(K.root, tagL('Hanging request · waiting', PAL.pink, { size: 0.55 })),
        off: place(K.root, tagL('Phone offline', 0x9aa3c7, { size: 0.65 }), IB[0], Y - 0.6, IB[2] + 4.2),
        on: place(K.root, tagL('Back online · catch up', PAL.lime, { size: 0.65 }), IB[0], Y - 0.6, IB[2] + 4.2),
        meta: place(K.root, tagL('v2 · block list', PAL.indigo, { size: 0.55 })),
      };
      const tether = beam(arcPts([IB[0] - 1, Y + 3.2, IB[2]], [5.6, Y + 5.2, 1.6], 2.5, 12), { color: C.noti, r: 0.06, k: 1.6 }); K.root.add(tether.g);
      const bRB = bridge(K.root, [-4.5, Y + 3.4, -3.2], [IB[0] - 2.2, Y + 5.6, IB[2] + 0.6], 6);
      const pk = place(K.root, packet(C.noti)), mq = place(K.root, packet(C.meta)), card = place(K.root, docCard(C.meta, { w: 1.0, h: 1.3 }));
      const file = [0, 1, 2, 3].map((i) => place(K.root, block({ w: 1.0, h: 0.8, d: 1.0 })));
      const nb = place(K.root, block({ w: 1.0, h: 0.8, d: 1.0, color: C.neu }));
      const qi = [0, 1].map(() => place(K.root, docCard(C.noti, { w: 0.7, h: 0.9 })));
      const flash = place(K.root, burst({ color: PAL.lime, n: 20, spread: 1.6, up: 2 }), 3.2, Y + 3.5, -5.0);
      const tH = K.say('The phone keeps a request hanging', -0.3), tC = K.say('the moment something changes'), tA = K.say('the server answers right away'), tM = K.say('fetches the latest metadata', -0.3), tD = K.say("downloads only the blocks it's missing", -0.2), tO = K.say('puts them together in order'), tOff = K.say('If the phone was offline', -0.2), tQ = K.say('offline backup queue', -0.6), tOn = K.say('catches up once');
      return { w, rk, db, api, notif, q, L, tether, bRB, pk, mq, card, file, nb, qi, flash, tH, tC, tA, tM, tD, tO, tOff, tQ, tOn };
    },
    update(s, lt, d, K) {
      const pos = keys(lt, [[0, [17, 14, 34]], [s.tM - 0.3, [15, 14, 34]], [s.tM + 1.2, [8, 17, 38]], [s.tOff, [9, 17, 38]], [s.tOff + 1.4, [10, 15, 36]], [d, [11, 15, 35]]]);
      const tgt = keys(lt, [[0, [12, 3.8, 2]], [s.tM - 0.3, [11, 3.8, 2]], [s.tM + 1.2, [7, 3.6, 0]], [s.tOff, [8, 3.6, 0]], [s.tOff + 1.4, [9, 3.0, 2.5]], [d, [10, 3.0, 2.5]]]);
      K.cam.set(pos, tgt, 34);
      K.fx.dof(0.5, 0.26, 1.8);
      s.api.blink(lt); s.notif.blink(lt); s.notif.load(0.6 + 0.8 * pulse(lt, s.tC, s.tA + 0.4, 0.15));
      const ph = V(IB[0], Y + 3.2, IB[2] + 0.4), nt = V(5.6, Y + 5.2, 1.6), ap = V(-0.4, Y + 6.4, -4.8);
      // 长轮询：请求飞到通知塔 → 挂着 → 有变化立刻返回
      const k1 = eIO(P(lt, s.tH, s.tH + 1.0)), k2 = eIO(P(lt, s.tA - 0.1, s.tA + 0.35));
      s.tether.flow(lt * 0.6).draw(k2 > 0 ? 1 - k2 : k1).alpha(1);
      let pp = null;
      if (lt > s.tH && lt < s.tA - 0.1) pp = k1 < 1 ? s.tether.at(k1) : nt.clone().add(V(0, Math.sin(lt * 4) * 0.2, 0));
      else if (k2 > 0 && k2 < 1) pp = s.tether.at(1 - k2);
      s.pk.show(pp ? 1 : 0); if (pp) s.pk.at(pp);
      s.L.hang.g.position.copy(nt).add(V(0, 1.6, 0)); s.L.hang.show(pulse(lt, s.tH + 1.0, s.tA, 0.25));
      s.flash.play(P(lt, s.tC, s.tC + 1.0)); s.db.color(lt > s.tC && lt < s.tA + 1 ? C.neu : C.meta); s.db.fill(0.55);
      // 取元数据：手机 → API → 手机（带回块清单）
      const km = eIO(P(lt, s.tM, s.tM + 0.9)), kb = eIO(P(lt, s.tM + 1.0, s.tM + 2.0));
      s.mq.show(km > 0 && km < 1 ? 1 : 0); s.mq.at(arcAt(arr3(ph), arr3(ap), 4, km));
      s.card.at(arcAt(arr3(ap), arr3(ph.clone().add(V(0, 2.6, 0))), 4, kb)).face(kb * 6.28).show(kb > 0 ? 1 - P(lt, s.tD + 1.5, s.tD + 2.0) : 0);
      s.L.meta.g.position.copy(s.card.g.position).add(V(0, 2.0, 0)); s.L.meta.show(kb >= 1 ? 1 - P(lt, s.tD + 1.5, s.tD + 2.0) : 0);
      // 手机上的文件：旧的 9d40 被换成新块 e1c7
      const fp = (i) => V(IB[0] - 4.3, Y + 0.1 + 0.0, IB[2] - 1.6 + (i - 1.5) * 0.0).add(V((i - 1.5) * 1.15, 0, 0));
      const base = (i) => V(IB[0] + (i - 1.5) * 1.15, Y + 5.4, IB[2] + 0.6);
      const kd = eIO(P(lt, s.tD, s.tD + 1.6)), ko = eOut(P(lt, s.tO, s.tO + 0.6));
      s.bRB.flow(lt).draw(pulse(lt, s.tD - 0.3, s.tD + 2.0, 0.3));
      s.file.forEach((b, i) => {
        const p = base(i); if (i === 2) { const kx = P(lt, s.tD + 1.2, s.tD + 1.7); p.add(V(0, kx * 1.6, 1.2 * kx)); b.show(1 - kx); } else b.show(eBack(P(lt, 0.4 + i * 0.1, 0.9 + i * 0.1)));
        b.at(p).tint(ko > 0 && i !== 2 ? C.neu : C.blk, 1 + 0.5 * pulse(lt, s.tO + i * 0.15, s.tO + 0.8 + i * 0.15, 0.15));
      });
      const nbp = kd < 1 ? (kd > 0.92 ? s.bRB.at(0.92).lerp(base(2), (kd - 0.92) / 0.08) : s.bRB.at(kd)) : base(2);
      s.nb.at(nbp).spin(kd < 1 ? kd * 8 : 0).show(kd > 0 ? 1 : 0).tint(C.neu, 1 + 0.5 * pulse(lt, s.tO + 0.3, s.tO + 1.1, 0.15));
      // 离线：手机变暗，变更进队列；上线后补拉
      const off = lt > s.tOff && lt < s.tOn, kOn = P(lt, s.tOn, s.tOn + 1.4);
      s.w.ph.glow(off ? 0x1a1c33 : lt > s.tA && lt < s.tA + 0.8 ? PAL.pink : 0x2a3a8a, off ? 0.3 : 1); setGlow(s.w.ph.icon.material, off ? 0x444466 : PAL.cyan, off ? 0.5 : 1.6);
      s.w.B.rim.material.color.set(off ? 0x444466 : PAL.cyan).multiplyScalar(off ? 0.6 : 1.05);
      s.L.off.show(pulse(lt, s.tOff + 0.2, s.tOn, 0.25)); s.L.on.show(eOut(P(lt, s.tOn + 0.1, s.tOn + 0.5)));
      s.L.q.show(eOut(P(lt, s.tQ - 0.3, s.tQ + 0.2)));
      s.qi.forEach((c, i) => {
        const t0 = s.tQ - 0.6 + i * 0.9, k = eIO(P(lt, t0, t0 + 0.9)), qpos = V(1.0, Y + 0.5 + i * 0.5, 4.4);
        const kk = eIO(P(lt, s.tOn + 0.3 + i * 0.4, s.tOn + 1.3 + i * 0.4));
        let p = arcAt(arr3(nt), arr3(qpos), 2, k); if (kk > 0) p = arcAt(arr3(qpos), arr3(ph), 5, kk);
        c.at(p).face(k * 3).show(k > 0 ? 1 - P(kk, 0.85, 1) : 0);
      });
    },
  },

  // ───────── 首领：编辑冲突 ─────────
  conflict: {
    mood: 'boss', stage: 'Boss · Edit Conflict',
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
      const lost = place(K.root, tagL('✕ Edit A silently overwritten', PAL.red, { size: 0.7 }), 0, Y + 6.6, 1);
      const shield = new THREE.Mesh(new THREE.SphereGeometry(3.6, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(PAL.red, 0.7, { opacity: 0.16, additive: true, side: THREE.DoubleSide })); shield.position.set(0, Y + 1, 1); K.root.add(shield);
      const okL = place(K.root, tagL('✓ Latest v2', PAL.lime, { size: 0.62 })), cfL = place(K.root, tagL('Conflict copy (phone)', PAL.amber, { size: 0.62 }));
      const no = place(K.root, tagL('✕ Based on v1 ≠ current v2 → conflict', PAL.red, { size: 0.62 }), 5.5, Y - 0.4, 4.6);
      const t0 = K.say('edit the same file'), tF = K.say('The real danger'), tO = K.say('silently overwriting'), tRw = K.say('So every commit', -0.3), t1 = K.say('The server handles the first one', -0.4), tV2 = K.say('goes up to two'), t2 = K.say('The second one is still based', -0.3), tX = K.say('marked as a conflict'), tK = K.say('Both copies are kept', -0.2);
      return { w, ped, pr, db, ver, cA, cB, tA, tB, boom, lost, shield, okL, cfL, no, t0, tF, tO, tRw, t1, tV2, t2, tX, tK };
    },
    update(s, lt, d, K) {
      const bad = lt < s.tRw;
      K.fx.mood(0xff2244, bad ? 0.55 : 0.55 * (1 - P(lt, s.tK, s.tK + 1.5)));
      const pos = keys(lt, [[0, [0, 24, 50]], [s.tF, [0, 22, 46]], [s.tRw, [0, 24, 50]], [s.tK, [0, 18, 38]], [d, [0, 15, 30]]]);
      const tgt = keys(lt, [[0, [0, 3, 2]], [s.tF, [0, 3, 2]], [s.tRw, [0, 3, 2]], [s.tK, [0, 3.6, 1]], [d, [0, 3.8, 1]]]);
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
      if (a > 0) { H.x.save(); H.x.globalAlpha = a; for (let i = 0; i < 18; i++) { H.x.fillStyle = `rgba(160,220,255,${0.05 + rnd(i + Math.floor(lt * 20)) * 0.08})`; H.x.fillRect(0, rnd(i * 3 + Math.floor(lt * 30)) * 1080, 1920, 2 + rnd(i) * 6); } H.x.restore(); H.txt('↺ Rewind: this time with versions', 960, 560, { size: 56, weight: 800, align: 'center', color: '#bfe8ff', a, glow: 24 }); }
      const c = eOut(P(lt, K.say('you choose to merge', -0.2), K.say('you choose to merge', 0.4))) * out(lt, d);
      if (c > 0) {
        H.panel(1380, 560, 480, 210, { accent: H.COL.amber, a: c });
        H.txt('YOUR CHOICE', 1404, 606, { size: 22, weight: 800, color: H.COL.amber, a: c });
        const b2 = eOut(P(lt, K.say('replace one with the other', -0.2), K.say('replace one with the other', 0.4))) * out(lt, d);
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
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      K.meta.stars[0].at = K.say('Chunking:', -0.3); K.meta.stars[1].at = K.say('Delta:', -0.3); K.meta.stars[2].at = K.say('Conflict copies:', -0.3);
      return { w, rk, stored, db, bAC, bCB, fly, fw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-6, 6, p), lerp(30, 38, p), lerp(56, 64, p)], [0, lerp(3, 6, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.stored.forEach((b, i) => b.at(s.rk.wslot(i % 4, Math.floor(i / 4))).show(1));
      s.db.fill(0.6); s.bAC.flow(lt * 0.8).draw(1); s.bCB.flow(lt * 0.8).draw(1);
      s.fly.forEach((b, i) => { const br = i < 3 ? s.bAC : s.bCB, u = ((lt * 0.18 + (i % 3) / 3) % 1); b.at(br.at(u).add(V(0, -0.4, 0))).spin(lt + i).show(pulse(u, 0, 1, 0.08)); });
      s.w.lap.glow(PAL.lime, 0.9); s.w.ph.glow(PAL.lime, 0.9);
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 8 + rnd(i) * 10; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};
scenes.publish.hud = (s, lt, d, H, K) => {
  // 由 update 每帧重算 n 不可靠（交错渲染），这里按时间重新数一遍
  const n = s.send.filter((t, i) => lt >= t + 1.3).length;
  const upd = lt > s.tU, vrf = lt > s.tV + 1.2, off = lt > s.tX && lt < s.tR;
  recCard(H, 1330, 390, 530, {
    tag: 'METADATA RECORD', title: 'report.pdf · v2',
    rows: [[`Blocks: ${n} / 6${off ? '   offline…' : ''}`, off ? H.COL.amber : H.COL.ink], [vrf ? 'List ✓   Checksums ✓' : 'List …   Checksums …', vrf ? H.COL.lime : H.COL.mute]],
    status: upd ? ['Status: uploaded', H.COL.lime] : ['Status: pending', H.COL.amber], accent: upd ? H.COL.lime : H.COL.amber,
    a: eOut(P(lt, s.tP - 0.2, s.tP + 0.3)) * out(lt, d),
  });
};

function lerpV(a, b, k) { return a.clone().lerp(b, clamp(k)); }
/** 版本卡 → 块的引用指针（细光线） */
function bridgePtr(root, a, b, color) { const bm = beam([V(...a), V(lerp(a[0], b[0], 0.5), lerp(a[1], b[1], 0.35) + 0.3, lerp(a[2], b[2], 0.5)), V(...b)], { color, r: 0.04, k: 1.6, dash: 8 }); root.add(bm.g); return bm; }

// ───────── 音效节拍 ─────────
scenes.split.cues = (K, s) => [[s.tCut, 'pop', 0.6], ...[0, 1, 2, 3].map((i) => [s.tB + i * 0.35, 'whoosh', 0.35]), [s.tMD + 0.9, 'clink', 0.6], [s.tS + 0.2, 'rise', 0.7]];
scenes.chunk.cues = (K, s) => [...[0, 1, 2].map((i) => [s.tCut + 0.5 + i * 0.55, 'deny', 0.35]), ...[0, 1, 2, 3].map((i) => [s.tH + i * 0.45 + 0.2, 'tick', 0.6]), ...[0, 1, 2, 3].map((i) => [s.tL + 0.3 + i * 0.4, 'select', 0.4]), ...[0, 1, 2, 3].map((i) => [s.tR + 0.6 + i * 0.35, 'clink', 0.45]), [s.tR + 1.9, 'chime', 0.6]];
scenes.delta.cues = (K, s) => [[s.tE, 'pop', 0.6], [s.tLi, 'packet', 0.6], ...[0, 1, 2, 3].map((i) => [s.tC + 0.2 + i * 0.3, i === 2 ? 'deny' : 'tick', 0.5]), [s.tR, 'packet', 0.5], [s.tU, 'whoosh', 0.5], [s.tU + 1.8, 'pass', 0.6]];
scenes.dedup.cues = (K, s) => [[s.tS + 0.9, 'clink', 0.6], [s.tDel + 0.3, 'drop', 0.6], [s.tK, 'shield', 0.5], [s.tG + 0.2, 'tick', 0.5], [s.tGo + 0.1, 'pop', 0.7]];
scenes.halfway.cues = (K, s) => [...[0, 1, 2].map((i) => [s.tU + i * s.sp + 1.4, 'clink', 0.5]), [s.tX, 'impact'], [s.tD, 'whoosh', 0.5], [s.tB, 'deny', 0.8]];
scenes.publish.cues = (K, s) => [[s.tP, 'lock', 0.6], ...s.send.map((t) => [t + 1.3, 'clink', 0.5]), [s.tX - 0.1, 'deny', 0.6], [s.tR, 'reset', 0.5], [s.tV, 'tick', 0.6], [s.tU, 'chime', 0.7], [s.tN, 'packet', 0.6]];
scenes.sync.cues = (K, s) => [[s.tH, 'packet', 0.5], [s.tC, 'pop', 0.6], [s.tA, 'pass', 0.6], [s.tM, 'packet', 0.5], [s.tD, 'whoosh', 0.4], [s.tO, 'chime', 0.5], [s.tOff, 'drop', 0.5], [s.tOn, 'rise', 0.6]];
scenes.conflict.cues = (K, s) => [[s.tO, 'impact'], [s.tRw, 'rewind'], [s.t1 + 1.1, 'pass', 0.6], [s.t2 + 1.1, 'deny', 0.8], [s.tK + 0.6, 'chime', 0.6]];
