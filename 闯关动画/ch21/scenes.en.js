// Level 21 · Ad Click Event Aggregation (English)
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, tank, halo, floorGlow, mesh, mat, glowMat, setGlow, place, canvasTex, MONO } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 21, title: 'Ad Click Event Aggregation', en: 'Ad Click Event Aggregation', quest: 'Not a Cent Off',
  objectives: ['Build the click pipeline', 'Catch the late clicks', 'Bill exactly once'],
  stars: [{ word: 'Event Time', sub: 'Watermarks catch late clicks' }, { word: 'Exactly Once', sub: 'Offset + result, together' }, { word: 'Reconcile', sub: 'Keep raw, recompute daily' }],
  events: [
    { type: 'objective', idx: 0, at: ['mr', "the merge can't miss", 1.2] },
    { type: 'achieve', text: 'Gear: Tumbling Window', at: ['window', 'no overlap', 0] },
    { type: 'achieve', text: 'Gear: Sliding Window', at: ['window', 'Those windows overlap', 0] },
    { type: 'achieve', text: 'Gear: Event Time', at: ['time', 'so windows follow event time', 0.6] },
    { type: 'boss', text: 'Boss: The Late Click', at: ['late', 0.5] },
    { type: 'achieve', text: 'Gear: Watermark', at: ['wm', 'It estimates how far', 0] },
    { type: 'defeat', text: 'The Late Click', at: ['wm', 'so it still counts', 0.4] },
    { type: 'objective', idx: 1, at: ['wm', 'vEnd', 0.2] },
    { type: 'boss', text: 'Boss: Crash and Replay', at: ['once', 0.5] },
    { type: 'defeat', text: 'Crash and Replay', at: ['atomic', 'Both succeed', 0.2] },
    { type: 'achieve', text: 'Gear: Idempotent Write', at: ['atomic', 'it still counts once', 0] },
    { type: 'objective', idx: 2, at: ['atomic', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Gear: Daily Reconcile', at: ['recon', 'fix any difference', 0.3] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { click: PAL.cyan, ok: PAL.lime, bad: PAL.red, res: PAL.amber, agg: PAL.indigo, wm: PAL.cyan };
const NODE = [PAL.amber, PAL.cyan, PAL.indigo];
const RED_BG = 'rgba(80,10,24,0.88)', GREEN_BG = 'rgba(20,60,20,0.86)', AMBER_BG = 'rgba(40,30,8,0.88)', INK_BG = 'rgba(14,16,44,0.84)';
const lbl = (root, t, o, x = 0, y = 0, z = 0) => place(root, label(t, o), x, y, z);
const tagBad = (root, t, x = 0, y = 0, z = 0, size = 0.7) => lbl(root, t, { size, color: '#ffd1d6', bg: RED_BG, border: PAL.red }, x, y, z);
const tagOk = (root, t, x = 0, y = 0, z = 0, size = 0.7) => lbl(root, t, { size, color: '#e6ffd6', bg: GREEN_BG, border: PAL.lime }, x, y, z);
const tagAmb = (root, t, x = 0, y = 0, z = 0, size = 0.7) => lbl(root, t, { size, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber }, x, y, z);
const tagInk = (root, t, x = 0, y = 0, z = 0, size = 0.65, border = PAL.indigo) => lbl(root, t, { size, color: '#e0e1ff', bg: INK_BG, border }, x, y, z);
const camLerp = (K, A, B, k, fov = 34) => K.cam.set(A[0].map((v, i) => lerp(v, B[0][i], k)), A[1].map((v, i) => lerp(v, B[1][i], k)), fov);
const camKeys = (K, lt, ks, fov = 34) => { // ks = [[t, pos, tgt, fov?], ...]
  let i = 0; while (i < ks.length - 1 && lt >= ks[i + 1][0]) i++;
  if (i >= ks.length - 1) { const k = ks[ks.length - 1]; return K.cam.set(k[1], k[2], k[3] ?? fov); }
  const a = ks[i], b = ks[i + 1], e = eIO(P(lt, a[0], b[0]));
  K.cam.set(a[1].map((v, j) => lerp(v, b[1][j], e)), a[2].map((v, j) => lerp(v, b[2][j], e)), lerp(a[3] ?? fov, b[3] ?? fov, e));
};
const out = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));
const arc = (a, b, k, h) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + hop(k) * h, lerp(a[2], b[2], k)];

// ───────── 本章专用小道具 ─────────
/** 数据包：小立方体 + 光晕（结果、事件副本） */
function packet(color, s = 0.5, hk = 0.7) {
  const g = new THREE.Group(); const m = glowMat(color, 2.0); const c = new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.2), m); g.add(c); const h = halo(color, s * 3.2, hk); g.add(h);
  const o = { g, at(x, y, z) { g.position.set(x, y, z); return o; }, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return o; }, color(cc) { setGlow(m, cc, 2.0); h.material.color.set(cc).multiplyScalar(hk); return o; } };
  return o;
}
/** 广告牌：两根柱子 + 发光屏 + 「点击」按钮 */
function billboard(color, s = 1) {
  const g = new THREE.Group();
  for (const sx of [-1, 1]) { const p = mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.4, 8), mat(0x2b2846, { metal: 0.5, rough: 0.4 })); p.position.set(sx * 1.25, 1.2, 0); g.add(p); }
  const fr = mesh(new RoundedBoxGeometry(3.4, 2.0, 0.28, 3, 0.1), mat(0x2a2d5c, { rough: 0.4, clearcoat: 0.8 })); fr.position.y = 3.2; g.add(fr);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.6), glowMat(color, 0.9)); scr.position.set(0, 3.2, 0.15); g.add(scr);
  const st = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.24), glowMat(0xffffff, 1.1)); st.position.set(-0.45, 3.5, 0.16); g.add(st);
  const st2 = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.16), glowMat(0xffffff, 0.7)); st2.position.set(-0.75, 3.1, 0.16); g.add(st2);
  const btn = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.34), glowMat(PAL.lime, 1.3)); btn.position.set(0.9, 2.75, 0.16); g.add(btn);
  g.scale.setScalar(s);
  return { g, flash(k) { setGlow(scr.material, color, 0.9 + 0.7 * k); setGlow(btn.material, PAL.lime, 1.3 + 1.6 * k); } };
}
/** 分钟账本（窗口）：一只开口的托盘，可带盖子。lid(k)：0 打开 → 1 合上 */
function tray(w, d, color, { lid = true } = {}) {
  const g = new THREE.Group(); let cur = color;
  const b = mesh(new RoundedBoxGeometry(w, 0.3, d, 2, 0.1), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); b.position.y = 0.15; g.add(b);
  const wm = mat(0x2d2f63, { rough: 0.4, clearcoat: 0.8 }), em = glowMat(color, 1.4);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.18], [0, -d / 2, w, 0.18], [w / 2, 0, 0.18, d], [-w / 2, 0, 0.18, d]]) {
    const m = mesh(new THREE.BoxGeometry(lw, 0.7, ld), wm); m.position.set(sx, 0.55, sz); g.add(m);
    const e = new THREE.Mesh(new THREE.BoxGeometry(lw + 0.02, 0.06, ld + 0.02), em); e.position.set(sx, 0.92, sz); g.add(e);
  }
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, d - 0.3), glowMat(color, 0.5, { opacity: 0.2, additive: true })); fl.rotation.x = -Math.PI / 2; fl.position.y = 0.31; g.add(fl);
  let piv = null;
  if (lid) {
    piv = new THREE.Group(); piv.position.set(0, 0.95, -d / 2); g.add(piv);
    const lm = mesh(new RoundedBoxGeometry(w + 0.1, 0.16, d + 0.05, 2, 0.06), mat(0x3a3d78, { rough: 0.35, clearcoat: 0.9 })); lm.position.set(0, 0.08, d / 2); piv.add(lm);
    const ls = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.04, 0.3), em); ls.position.set(0, 0.17, d / 2); piv.add(ls);
  }
  const o = {
    g, w, d, floor: 0.31,
    lid(k) { if (piv) { piv.rotation.x = lerp(-2.55, 0, clamp(k)); piv.visible = true; } return o; },
    glow(k) { setGlow(em, cur, 0.6 + 1.3 * k); fl.material.opacity = 0.03 + 0.09 * k; setGlow(fl.material, cur, 0.5); return o; },
    color(c) { cur = c; return o; },
  };
  o.lid(0).glow(0.4); return o;
}
/** 处理时间时钟：立柱 + 表盘 + 秒针。set(frac) 秒针转到 frac 圈 */
function clock(r = 1.5, color = PAL.cyan) {
  const g = new THREE.Group();
  const post = mesh(new THREE.CylinderGeometry(0.12, 0.16, 3.2, 8), mat(0x2b2846, { metal: 0.5, rough: 0.4 })); post.position.y = 1.6; g.add(post);
  const face = new THREE.Group(); face.position.y = 3.2 + r; g.add(face);
  const rim = mesh(new THREE.CylinderGeometry(r + 0.18, r + 0.18, 0.4, 48), mat(0x2d2f63, { rough: 0.3, clearcoat: 1 })); rim.rotation.x = Math.PI / 2; face.add(rim);
  const tex = canvasTex(256, 256, (x) => {
    x.fillStyle = '#0c0f2e'; x.beginPath(); x.arc(128, 128, 126, 0, 7); x.fill(); x.strokeStyle = 'rgba(170,235,255,0.95)';
    for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2, L = i % 5 ? 8 : 20; x.lineWidth = i % 5 ? 3 : 7; x.beginPath(); x.moveTo(128 + Math.sin(a) * (118 - L), 128 - Math.cos(a) * (118 - L)); x.lineTo(128 + Math.sin(a) * 118, 128 - Math.cos(a) * 118); x.stroke(); }
  });
  const fm = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); fm.position.z = 0.21; face.add(fm);
  const hand = new THREE.Group(); hand.position.z = 0.26; face.add(hand);
  const hm = new THREE.Mesh(new THREE.BoxGeometry(0.11, r * 0.86, 0.05), glowMat(color, 1.8)); hm.position.y = r * 0.42; hand.add(hm);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), glowMat(PAL.amber, 1.8)); hub.position.z = 0.28; face.add(hub);
  return { g, top: 3.2 + 2 * r, set(f) { hand.rotation.z = -f * Math.PI * 2; }, color(c) { setGlow(hm.material, c, 1.8); } };
}
/** 水位线：一面沿 x 推进的发光水幕 */
function wall(h, d, color = PAL.cyan) {
  const g = new THREE.Group();
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(d, h), glowMat(color, 0.6, { opacity: 0.07, additive: true, side: THREE.DoubleSide })); sheet.rotation.y = Math.PI / 2; sheet.position.y = h / 2; g.add(sheet);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, d), glowMat(color, 2.0)); top.position.y = h; g.add(top);
  const bot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, d), glowMat(color, 1.8)); bot.position.y = 0.06; g.add(bot);
  const lines = []; for (let i = 1; i < 4; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, d), glowMat(color, 1.0, { opacity: 0.5, additive: true })); l.position.y = (h * i) / 4; g.add(l); lines.push(l); }
  return { g, show(a, lt = 0) { g.visible = a > 0.01; sheet.material.opacity = 0.07 * a; lines.forEach((l, i) => { l.position.y = ((h * (i + 1)) / 4 + lt * 0.6) % h; }); } };
}
/** 分区日志轨道（第一级队列）：n 个格子沿 +x，偏移量 = start + i */
function rail(n, { cell = 1.3, w = 1.8, start = 0, color = PAL.cyan, nums = true } = {}) {
  const g = new THREE.Group(), L = (n - 1) * cell;
  const base = mesh(new RoundedBoxGeometry(L + cell + 0.3, 0.36, w, 3, 0.12), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); base.position.set(L / 2, 0.18, 0); g.add(base);
  const em = glowMat(color, 1.4);
  for (const sz of [w / 2, -w / 2]) { const e = new THREE.Mesh(new THREE.BoxGeometry(L + cell + 0.3, 0.06, 0.06), em); e.position.set(L / 2, 0.37, sz); g.add(e); }
  const pads = [];
  for (let i = 0; i < n; i++) { const m = new THREE.MeshPhysicalMaterial({ color: 0x2f3270, roughness: 0.4, clearcoat: 0.8, emissive: color, emissiveIntensity: 0.12 }); const p = mesh(new RoundedBoxGeometry(cell - 0.18, 0.14, w - 0.9, 2, 0.05), m); p.position.set(i * cell, 0.42, -0.25); g.add(p); pads.push(m); }
  if (nums) {
    const tex = canvasTex(n * 128, 64, (x, W, H) => { x.clearRect(0, 0, W, H); x.font = '700 40px "SF Mono",Menlo,monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(225,232,255,0.95)'; for (let i = 0; i < n; i++) x.fillText(String(start + i), i * 128 + 64, 34); });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(n * cell, cell / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); pl.rotation.x = -Math.PI / 2; pl.position.set(L / 2, 0.375, w / 2 - 0.3); g.add(pl);
  }
  const o = { g, n, cell, start, x: (off) => (off - start) * cell, pad(i, c = color, k = 0.12) { pads[i].emissive.set(c); pads[i].emissiveIntensity = k; return o; }, padAll(c = color, k = 0.12) { for (let i = 0; i < n; i++) o.pad(i, c, k); return o; } };
  return o;
}
/** 书签旗：已记下的 offset */
function flag(color, h = 2.6) {
  const g = new THREE.Group();
  const pole = mesh(new THREE.CylinderGeometry(0.06, 0.08, h, 8), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); pole.position.y = h / 2; g.add(pole);
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(1.25, -0.38); sh.lineTo(0, -0.76); sh.closePath();
  const fm = glowMat(color, 1.5, { side: THREE.DoubleSide }); const f = new THREE.Mesh(new THREE.ShapeGeometry(sh), fm); f.position.set(0.04, h - 0.05, 0); g.add(f);
  const base = mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.16, 16), mat(0x2b2846)); base.position.y = 0.08; g.add(base);
  return { g, color(c) { setGlow(fm, c, 1.5); } };
}
/** 计数柱：底座 + 可伸缩的发光柱（高度 = 计数） */
function bar(color, unit = 0.32) {
  const g = new THREE.Group();
  const base = mesh(new RoundedBoxGeometry(1.1, 0.2, 1.1, 2, 0.06), mat(0x2a2850, { rough: 0.5 })); base.position.y = 0.1; g.add(base);
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.3, clearcoat: 1 });
  const col = mesh(new RoundedBoxGeometry(0.8, 1, 0.8, 2, 0.08), m); g.add(col);
  const o = { g, m, set(n) { const h = Math.max(0.001, n * unit); col.scale.y = h; col.position.y = 0.2 + h / 2; col.visible = n > 0.02; return o; }, h: (n) => 0.2 + n * unit, tint(c, k = 0.35) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = k; return o; } };
  return o.set(0);
}
/** 领奖台（Reduce：全局榜单） */
function podium(root, x, z) {
  const g = new THREE.Group(); g.position.set(x, Y, z); root.add(g);
  const hs = [1.6, 1.1, 0.7], xs = [0, -2.1, 2.1], cols = [PAL.amber, 0xc9d2ff, 0xd08a5a];
  hs.forEach((h, i) => {
    const b = mesh(new RoundedBoxGeometry(2, h, 2, 3, 0.12), mat(0x34306e, { rough: 0.4, clearcoat: 0.8 })); b.position.set(xs[i], h / 2, 0); g.add(b);
    const s = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.08, 2.02), glowMat(cols[i], 1.4)); s.position.set(xs[i], h - 0.12, 0); g.add(s);
  });
  return { g, spot: (i) => [x + xs[i], Y + hs[i], z] };
}
/** Matte silo cap: a glossy cap reflects the moon as a white blob */
function matte(o) { o.g.children.forEach((c) => { if (c.isMesh && c.material.clearcoat === 1 && c.material.roughness === 0.3) c.material = mat(0x3a3d78, { rough: 0.85, clearcoat: 0 }); }); return o; }
/** 数据箱（一天的原始数据） */
function crate(color) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.22, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(1.05, 0.8, 1.05, 2, 0.1), m); const g = new THREE.Group(); g.add(b); b.position.y = 0.4;
  return { g, m, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); } };
}
/** 云团（拥堵的网络） */
function cloudPuff(seed = 1) {
  const g = new THREE.Group(), m = mat(0x5a5f9a, { rough: 0.9, clearcoat: 0 });
  for (let i = 0; i < 6; i++) { const s = mesh(new THREE.SphereGeometry(0.9 + rnd(seed * 7 + i) * 0.7, 16, 12), m, false); s.position.set((i - 2.5) * 0.9, rnd(seed + i) * 0.6, (rnd(seed * 3 + i) - 0.5) * 1.2); g.add(s); }
  return g;
}

const place_m = (r, o, x, y, z) => matte(place(r, o, x, y, z));
// ───────── 共用：点击群岛（片头 / 通关） ─────────
function archi(root, seed = 21) {
  place(root, island({ r: 10, seed, tiles: true }), 0, 0, 0);
  const tw = place(root, tower({ h: 8, w: 3.2, d: 3.2, color: 0x3b3f82, seed: 211 }), -2.6, Y, -2.8);
  const tw2 = place(root, tower({ h: 5.4, w: 2.6, d: 2.6, color: 0x463a7e, seed: 212 }), 2.6, Y, -4.6);
  const db = place_m(root, silo({ r: 1.6, h: 3.6, color: PAL.amber }), 3.4, Y, 1.4); db.fill(0.6);
  const isles = [[-20, 8, 0], [-4, 21, 1], [17, 14, 2]].map(([x, z, ci], k) => {
    place(root, island({ r: 4.6, seed: seed + 5 + k, top: [0x3b4f72, 0x4a3f6e, 0x2f5a62][k], deco: false }), x, -1.4, z);
    const bb = place(root, billboard(NODE[ci]), x, Y - 1.4, z); const ry = Math.atan2(-x, -z); bb.g.rotation.y = ry;
    const dir = [Math.sin(ry), Math.cos(ry)], perp = [dir[1], -dir[0]];
    const bits = [-1, 0, 1].map((j) => { const b = place(root, bit({ color: C.click, scale: 0.9 })); return { b, p: [x + dir[0] * 2.4 + perp[0] * j * 1.3, z + dir[1] * 2.4 + perp[1] * j * 1.3], ph: rnd(k * 9 + j) }; });
    const bm = beam([[x * 0.86, Y - 0.6, z * 0.86], [x * 0.6, Y + 3.5, z * 0.6], [x * 0.33, Y + 3.2, z * 0.33], [x * 0.16, Y + 1.2, z * 0.16]], { color: NODE[ci], r: 0.07, k: 1.1 });
    root.add(bm.g);
    const pk = Array.from({ length: 4 }, () => place(root, packet(NODE[ci], 0.36, 0.5)));
    return { bb, bits, bm, pk, ry };
  });
  return { tw, tw2, db, isles };
}
function archiUpdate(A, lt) {
  A.tw.blink(lt); A.tw2.blink(lt); A.db.fill(0.55 + 0.1 * Math.sin(lt * 0.8));
  A.isles.forEach((I, k) => {
    let fl = 0;
    I.bits.forEach(({ b, p, ph }, j) => { const c = (lt * 0.7 + ph) % 1, jump = hop(P(c, 0, 0.35)); fl = Math.max(fl, pulse(c, 0.15, 0.45, 0.1)); b.at(p[0], Y - 1.4 + jump * 0.8, p[1]).face(I.ry + Math.PI).squash(c < 0.05 ? 0.8 : 1).tint(C.click).show(1); });
    I.bb.flash(fl);
    I.bm.flow(lt * 0.8).draw(1);
    I.pk.forEach((pk, i) => { const u = (lt * 0.3 + i / 4 + k * 0.17) % 1; const q = I.bm.at(u); pk.at(q.x, q.y + 0.1, q.z).show(Math.min(P(u, 0, 0.08), 1 - P(u, 0.9, 1))); });
  });
}

// ───────── 共用：迟到 / 水位线 的时间台 ─────────
// 事件时间 e（12:00:00 之后的秒）→ x：两只托盘 12:00 [-7.5,-0.1]、12:01 [0.1,7.5]
const ex = (e) => -7.5 + (e / 60) * 7.4 + (e >= 60 ? 0.2 : 0);
function timeDeck(K, { wallOn = false } = {}) {
  const root = K.root;
  place(root, island({ r: 13.5, seed: 27, tiles: true }), 0, 0, 0);
  const tA = place(root, tray(7.4, 3.6, PAL.indigo), -3.8, Y, 0), tB = place(root, tray(7.4, 3.6, PAL.indigo), 3.8, Y, 0);
  const lA = lbl(root, '12:00 window', { size: 0.7, color: '#dcdaff', bg: null, font: MONO }, -3.8, Y + 0.2, 2.6), lB = lbl(root, '12:01 window', { size: 0.7, color: '#dcdaff', bg: null, font: MONO }, 3.8, Y + 0.2, 2.6);
  const ck = place(root, clock(1.4), 0, Y, -5.5);
  const ckL = lbl(root, 'Processing 12:00:56', { size: 0.62, color: '#cfefff', bg: INK_BG, border: PAL.cyan, font: MONO }, 0, Y + 7.1, -5.5);
  const db = place_m(root, silo({ r: 1.4, h: 3.2, color: PAL.amber }), 11.2, Y, 1.5);
  const dbL = tagAmb(root, 'Agg DB', 11.2, Y + 4.3, 1.5, 0.6);
  const inside = [8, 31].map((e, i) => ({ e, z: i ? 0.6 : -0.7, b: place(root, bit({ color: C.click, scale: 0.75 })) }));
  const cnt = lbl(root, '2', { size: 0.9, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO }, -3.8, Y + 2.6, -1.2);
  const res = place(root, packet(PAL.amber, 0.6)); const resL = lbl(root, 'ad1 = 2', { size: 0.6, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO });
  const W = wallOn ? place(root, wall(5.2, 5.2, C.wm), 0, Y, 0) : null;
  const wL = wallOn ? lbl(root, 'Watermark', { size: 0.62, color: '#cfefff', bg: INK_BG, border: PAL.cyan, font: MONO }) : null;
  const net = place(root, cloudPuff(3), -9.5, Y + 1.4, 8.5);
  const route = beam([[-12.5, Y + 0.4, 11], [-9.5, Y + 2.6, 8.5], [-6, Y + 0.8, 5.6], [-2, Y + 0.6, 4.4], [2, Y + 0.5, 4.2]], { color: C.click, r: 0.06, k: 1.0 });
  root.add(route.g);
  return { tA, tB, lA, lB, ck, ckL, db, dbL, inside, cnt, res, resL, W, wL, net, route };
}
const fmtT = (s) => { s = Math.max(0, Math.floor(s)); const m = Math.floor(s / 60), ss = s % 60; return `12:0${m}:${String(ss).padStart(2, '0')}`; };
function deckBase(D, lt, proc, { lidA = 0, cntN = 2, cntCol = '#ffe7b0' } = {}) {
  D.ck.set((proc % 60) / 60); D.ckL.set(`Processing ${fmtT(proc)}`).show(1);
  D.tA.lid(lidA).glow(lidA > 0.5 ? 0.2 : 0.6 + 0.2 * Math.sin(lt * 3)); D.tB.lid(0).glow(0.3);
  D.lA.show(1); D.lB.show(1);
  D.inside.forEach(({ e, z, b }) => b.at(ex(e), Y + D.tA.floor, z).face(0).tint(C.click).show(1 - 0.999 * eOut(clamp(lidA * 1.3 - 0.3))));
  D.cnt.set(String(cntN), cntCol).show(1 - P(lidA, 0.6, 0.9));
  D.route.flow(lt * 0.8).draw(1); D.db.fill(0.3);
}

// ───────── 共用：宕机重放 的工位（队列 → 聚合节点 → 下游） ─────────
function crashDeck(K) {
  const root = K.root;
  place(root, island({ r: 14, seed: 29, tiles: true }), 0, 0, 0);
  const rl = place(root, rail(8, { start: 96, cell: 1.25 }), -13, Y, 2.2);
  const fl = place(root, flag(PAL.amber), 0, Y, 0.6);
  const flL = lbl(root, 'Saved offset 95', { size: 0.58, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO });
  const qL = lbl(root, 'Queue · offsets', { size: 0.55, color: '#cfe9ff', bg: null }, -8.6, Y - 0.1, 4.1);
  const tw = place(root, tower({ h: 5.2, w: 2.8, d: 2.8, color: 0x3a3f7a, seed: 291 }), 1.5, Y, 0);
  const twL = tagInk(root, 'Agg node', 1.5, Y + 8.0, 0, 0.6);
  const db = place_m(root, silo({ r: 1.7, h: 3.8, color: PAL.amber }), 9.5, Y, 0.5);
  const dbL = lbl(root, 'Sink ad1 · 12:00 = —', { size: 0.62, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO }, 9.5, Y + 5.6, 0.5);
  const evs = Array.from({ length: 5 }, () => place(root, packet(C.click, 0.42, 0.5)));
  const res = [0, 1].map(() => place(root, packet(PAL.amber, 0.62)));
  const resL = [0, 1].map(() => lbl(root, '5', { size: 0.6, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO }));
  const boom = place(root, burst({ color: PAL.red, n: 30, size: 0.18, spread: 3, up: 3.5 }), 1.5, Y + 4, 0);
  const crashL = tagBad(root, 'CRASH!', 1.5, Y + 8.0, 0, 0.8);
  const sendBeam = beam([[3, Y + 3.2, 0.2], [6, Y + 5.2, 0.3], [8.6, Y + 4.4, 0.5]], { color: PAL.amber, r: 0.06, k: 1.0 }); root.add(sendBeam.g);
  return { rl, fl, flL, qL, tw, twL, db, dbL, evs, res, resL, boom, crashL, sendBeam };
}
const railX = (D, off) => -13 + (off - 96) * 1.25;
/** 工位每帧的基础状态：flagOff = 已记 offset；hot = 宕机红色程度 */
function crashBase(D, lt, { flagOff = 95, hot = 0 } = {}) {
  D.fl.g.position.set(railX(D, flagOff + 0.5), Y + 0.36, 0.6); D.flL.g.position.set(railX(D, flagOff + 0.5), Y + 3.4, 0.6); D.flL.set(`Saved offset ${Math.round(flagOff)}`).show(1);
  D.qL.show(1); D.tw.hot(hot).load(1 - 0.75 * hot).blink(lt); D.twL.show(1 - P(hot, 0.05, 0.3));
  D.rl.padAll(C.click, 0.12); D.sendBeam.flow(lt).draw(1).alpha(0.35);
  D.db.fill(0.35); D.boom.play(0); D.crashL.show(0);
  D.evs.forEach((e) => e.show(0)); D.res.forEach((r) => r.show(0)); D.resL.forEach((r) => r.show(0));
}
/** 读事件：offset 96..100 依次从轨道滑进节点（[t0, t0+1.6]） */
function readEvents(D, lt, t0) {
  D.evs.forEach((e, i) => {
    const s = t0 + i * 0.22, k = P(lt, s, s + 0.9), x0 = railX(D, 96 + i);
    if (lt < s - 0.01 || k >= 1) { if (lt < s) { e.at(x0, Y + 0.9, 1.95).show(1); D.rl.pad(i, C.click, 0.5); } return; }
    const p = arc([x0, Y + 0.9, 1.95], [1.5, Y + 2.6, 1.6], eIO(k), 1.6); e.at(...p).show(1 - P(k, 0.8, 1));
  });
}
/** 发结果：一只琥珀色结果包从节点飞到下游（[t0, t0+1.1]），返回是否已到达 */
function sendResult(D, lt, t0, i = 0, { fail = false } = {}) {
  const k = P(lt, t0, t0 + 1.1); if (lt < t0) return false;
  const p = D.sendBeam.at(eIO(k)); const r = D.res[i], L = D.resL[i];
  r.at(p.x, p.y + 0.2, p.z).color(fail ? PAL.red : PAL.amber).show(1 - P(k, 0.85, 1));
  L.g.position.set(p.x, p.y + 1.3, p.z); L.set('5').show(1 - P(k, 0.8, 1));
  return k >= 1;
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) { return { A: archi(K.root) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(27, 19, p), lerp(30, 21, p), lerp(53, 45, p)], [lerp(-13, -11, p), 2, lerp(15, 14, p)], 34);
      K.fx.dof(0.5, 0.24, 2.2);
      archiUpdate(s.A, lt);
    },
  },

  // ───────── 规模 ─────────
  scale: {
    mood: 'calm', stage: 'Sizing It Up',
    build(K) {
      const root = K.root;
      place(root, island({ r: 13, seed: 22, tiles: true }), 0, 0, 0);
      const sl = place_m(root, silo({ r: 2.3, h: 5, color: PAL.cyan, layers: 4 }), -3.5, Y, -1);
      const slL = tagInk(root, 'Raw click events', -3.5, Y + 6.3, -1, 0.6, PAL.cyan);
      const bm = beam([[-22, Y + 13, 8], [-14, Y + 10, 4], [-7, Y + 8.5, 0], [-3.5, Y + 5.6, -1]], { color: PAL.cyan, r: 0.1, k: 1.0 }); root.add(bm.g);
      const N = 40, pk = Array.from({ length: N }, () => place(root, packet(PAL.cyan, 0.34, 0.45)));
      const crates = Array.from({ length: 30 }, (_, i) => { const c = place(root, crate(i ? PAL.indigo : PAL.amber)); c.g.position.set(2 + (i % 6) * 1.2, Y, -3.2 + Math.floor(i / 6) * 1.2); return c; });
      const dayL = tagAmb(root, '1 day ≈ 100 GB', 2, Y + 2.0, -3.2, 0.6);
      const monL = tagInk(root, '1 month ≈ 3 TB', 5, Y + 2.6, 4.6, 0.7, PAL.indigo);
      const peakL = tagAmb(root, 'Peak = average × 5', -11, Y + 11.4, 2.6, 0.62);
      const bill = tagOk(root, 'Decides what advertisers pay', -3.5, Y + 8.0, -1, 0.66);
      return { sl, slL, bm, pk, crates, dayL, monL, peakL, bill, t1: K.say('One billion clicks a day'), tPk: K.say('fifty thousand at peak'), tDay: K.say('one hundred gigabytes a day'), tMon: K.say('three terabytes a month'), tBill: K.say('they decide what advertisers pay', -0.2) };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(10, 14, p), lerp(13, 15, p), lerp(25, 27, p)], [lerp(-1, 0, p), 4, 0], 38);
      K.fx.dof(0.52, 0.24, 2.0);
      const peak = eOut(P(lt, s.tPk, s.tPk + 0.8));
      s.bm.flow(lt * (1 + 2 * peak)).draw(eOut(P(lt, 0.3, 1.6))).color(PAL.cyan, 1.0 + 0.8 * peak);
      s.pk.forEach((pk, i) => {
        const base = i % 5 === 0, a = base ? 1 : peak;
        const u = (lt * (0.16 + 0.1 * peak) + i / s.pk.length) % 1, q = s.bm.at(u);
        pk.at(q.x, q.y, q.z).show(a * Math.min(P(u, 0, 0.05), 1 - P(u, 0.92, 1)) * P(lt, s.t1 - 0.5, s.t1));
      });
      s.sl.fill(0.15 + 0.6 * P(lt, s.t1, d));
      s.crates.forEach((c, i) => { const t0 = i === 0 ? s.tDay : s.tMon + (i - 1) * 0.06; c.show(eBack(P(lt, t0, t0 + 0.4))); });
      s.slL.show(eOut(P(lt, 0.8, 1.4)));
      s.dayL.show(pulse(lt, s.tDay + 0.2, s.tMon + 0.4, 0.25)); s.monL.show(eOut(P(lt, s.tMon + 1.0, s.tMon + 1.5)));
      s.peakL.show(pulse(lt, s.tPk + 0.3, s.tDay, 0.3)); s.bill.show(eOut(P(lt, s.tBill, s.tBill + 0.5)));
    },
    hud(s, lt, d, H, K) {
      const o = out(lt, d), a = eOut(P(lt, s.t1 - 0.2, s.t1 + 0.4)) * o;
      const L = [['Average ≈ 10,000 / s', K.say('about ten thousand per second')], ['Peak ≈ 50,000 / s', s.tPk], ['≈ 0.1 KB per event', K.say('At about zero point one')], ['A few minutes late is OK', K.say('Results may lag')]];
      H.card(1330, 300, 530, { tag: 'SCALE', title: '1 billion clicks / day', lines: L.filter(([, t0]) => lt > t0 - 0.2).map(([t]) => [t, H.COL.ink]), color: H.COL.cyan, a, size: 25 });
    },
  },

  // ───────── 任务一：流水线 ─────────
  pipe: {
    portrait: { view: { w: 1080, cx: 540, cy: 660 } },
    mood: 'action', stage: 'Mission 1 · Build the Pipeline',
    build(K) {
      const root = K.root, X = [-24, -12, 0, 12, 24];
      X.forEach((x, i) => place(root, island({ r: i === 0 || i === 4 ? 4.8 : 5.6, seed: 23 + i, deco: false, top: [0x3b4f72, 0x2c5e58, 0x3b3f6e, 0x2c5e58, 0x4a3f6e][i] }), x, i % 2 ? 0 : -0.4, 0));
      place(root, island({ r: 3.8, seed: 31, deco: false, top: 0x3b4f72 }), -12, -1.2, -11);
      const bb = place(root, billboard(PAL.amber, 0.9), -25.5, Y - 0.4, -1.2); bb.g.rotation.y = 0.5;
      const clickers = [0, 1].map((j) => place(root, bit({ color: C.click, scale: 0.85 })));
      const q1 = place(root, rail(6, { start: 0, nums: false }), -15.25, Y, 0);
      const raw = place_m(root, silo({ r: 1.5, h: 3.2, color: PAL.cyan }), -12, Y - 1.2, -11);
      const agg = [[-1.2, -1.2, 6.2], [1.4, -1.6, 5], [0, 1.6, 4.2]].map(([x, z, h], i) => place(root, tower({ h, w: 2.0, d: 2.0, color: 0x3b3f82, seed: 230 + i }), x, Y, z));
      const q2 = place(root, rail(6, { start: 0, nums: false, color: PAL.amber }), 8.75, Y, 0);
      const db = place_m(root, silo({ r: 1.7, h: 3.6, color: PAL.amber }), 24, Y - 0.4, -0.5);
      const L = {
        ad: tagInk(root, 'Ad clicks', -24, Y + 4.6, 0, 0.6, PAL.cyan), q1: tagInk(root, 'Queue ①', -12, Y - 0.4, 2.6, 0.58, PAL.cyan),
        raw: tagInk(root, 'Raw data · backup', -12, Y + 3.0, -11, 0.58, PAL.cyan), agg: tagInk(root, 'Aggregation', 0, Y + 7.8, 0, 0.62), q2: tagInk(root, 'Queue ②', 12, Y - 0.4, 2.6, 0.58, PAL.amber),
        db: tagInk(root, 'Agg DB → dashboard', 24, Y + 4.2, -0.5, 0.58, PAL.amber),
      };
      const slow = tagBad(root, 'Downstream slow', 24, Y + 5.6, -0.5, 0.62), pile = tagAmb(root, 'Results wait in the queue', 12, Y + 3.2, 0, 0.58), up = tagOk(root, 'Upstream unaffected', -12, Y + 3.0, 0, 0.6);
      const branch = beam([[-12, Y + 0.6, -0.8], [-12, Y + 2.6, -5], [-12, Y + 2.4, -9.2]], { color: PAL.cyan, r: 0.05, k: 0.9 }); root.add(branch.g);
      const links = [beam([[-21.5, Y + 0.8, 0], [-18, Y + 1.6, 0], [-15.8, Y + 0.8, 0]], { color: PAL.cyan, r: 0.05, k: 0.8 }), beam([[-8.3, Y + 0.8, 0], [-5.5, Y + 1.6, 0], [-2.6, Y + 0.8, 0]], { color: PAL.cyan, r: 0.05, k: 0.8 }),
        beam([[2.6, Y + 0.8, 0], [5.5, Y + 1.6, 0], [8.2, Y + 0.8, 0]], { color: PAL.amber, r: 0.05, k: 0.8 }), beam([[15.8, Y + 0.8, 0], [19, Y + 1.6, 0], [22, Y + 0.8, 0]], { color: PAL.amber, r: 0.05, k: 0.8 })];
      links.forEach((b) => root.add(b.g));
      // 点击事件：沿 x 从广告岛跑到聚合服务（匀速）
      const tC0 = K.say('Clicks enter the first'), clicks = Array.from({ length: 30 }, (_, i) => ({ t0: tC0 - 1.2 + i * 0.55, pk: place(root, packet(C.click, 0.36, 0.45)), cp: place(root, packet(C.click, 0.3, 0.4)) }));
      // 结果：每 1.5 秒一份，沿 q2 → 聚合库；下游变慢后 3.4 秒才吃下一份
      const tE0 = K.say('Every minute, the aggregation'), tSlow = K.say('a slow downstream', -1.4), res = [];
      let last = -99;
      for (let k = 0; k < 12; k++) { const e = tE0 + k * 1.5, a = e + (14.9 - 2.6) / 6; const per = a > tSlow ? 3.4 : 0; const c = Math.max(a, last + per); last = c; res.push({ e, a, c, pk: place(root, packet(PAL.amber, 0.55)) }); }
      return { bb, clickers, q1, raw, agg, q2, db, L, slow, pile, up, branch, links, clicks, res, tC0, tE0, tSlow, tRaw: K.say('raw events are stored'), tQ: K.say('Queues decouple the stages') };
    },
    update(s, lt, d, K) {
      camKeys(K, lt, [[0, [-30, 12, 20], [-16, 1.5, -1]], [s.tRaw + 0.5, [-22, 15, 24], [-11, 1.5, -3]], [s.tE0 + 0.5, [-2, 22, 34], [0, 1, -1]], [s.tQ - 0.5, [-2, 22, 34], [0, 1, -1]], [d, [6, 25, 42], [6, 1, -1]]], 36);
      K.fx.dof(0.52, 0.28, 1.6);
      // 点击的小人
      let fl = 0;
      s.clickers.forEach((b, j) => { const c = (lt * 0.9 + j * 0.5) % 1; fl = Math.max(fl, pulse(c, 0.15, 0.4, 0.1)); b.at(-24.6 + j * 1.6, Y - 0.4 + hop(P(c, 0, 0.35)) * 0.7, 0.8 + j * 0.4).face(Math.PI + 0.4).tint(C.click).show(1); });
      s.bb.flash(fl);
      const spd = 6, x0 = -22, xA = -2.6;
      s.clicks.forEach(({ t0, pk, cp }) => {
        const x = x0 + (lt - t0) * spd; pk.at(x, Y + 0.8 + (x > -15.8 && x < -8.3 ? -0.2 : 0), 0).show(lt < t0 || x > xA ? 0 : Math.min(P(x, x0, x0 + 1), 1 - P(x, xA - 0.8, xA)));
        // 副本落库留底：在队列中段分流
        const tb = t0 + (-12 - x0) / spd, kb = P(lt, tb, tb + 1.3), q = s.branch.at(kb);
        cp.at(q.x, q.y, q.z).show(lt > s.tRaw - 0.5 && lt > tb && kb < 1 ? 1 - P(kb, 0.85, 1) : 0);
      });
      s.q1.padAll(C.click, 0.12 + 0.25 * Math.max(0, Math.sin(lt * 6)) ** 4);
      s.branch.flow(lt).draw(eOut(P(lt, s.tRaw - 0.6, s.tRaw + 0.3)));
      s.raw.fill(0.2 + 0.5 * P(lt, s.tRaw, d));
      s.links.forEach((b, i) => b.flow(lt).draw(i < 2 ? 1 : eOut(P(lt, s.tE0 - 0.6, s.tE0 + 0.3))));
      s.agg.forEach((t, i) => t.blink(lt + i * 0.3).load(0.8 + 0.2 * Math.sin(lt * 4 + i)));
      // 结果：沿 x 前进；在队列头前排队
      const head = 14.9, slotX = (q) => head - q * 1.3;
      s.res.forEach((r, i) => {
        if (lt < r.e) { r.pk.show(0); return; }
        let q = 0; for (let j = 0; j < i; j++) { const o = s.res[j]; if (o.a <= lt + 99) q += lt < o.c ? 1 : 1 - eIO(P(lt, o.c, o.c + 0.4)); }
        if (lt < r.c) { const x = Math.min(2.6 + (lt - r.e) * 6, slotX(q)); r.pk.at(x, Y + 0.95, 0).color(PAL.amber).show(eBack(P(lt, r.e, r.e + 0.3))); return; }
        const k = P(lt, r.c, r.c + 0.7); r.pk.at(lerp(head, 23, eIO(k)), Y + 0.95 + hop(k) * 1.6 + k * 1.2, lerp(0, -0.5, k)).show(1 - P(k, 0.8, 1));
      });
      const sl = P(lt, s.tSlow, s.tSlow + 0.6);
      s.db.fill(0.25 + 0.4 * P(lt, s.tE0, d)).color(sl > 0.5 ? PAL.red : PAL.amber);
      s.slow.show(eOut(sl)); s.pile.show(eOut(P(lt, s.tSlow + 2.2, s.tSlow + 2.8))); s.up.show(eOut(P(lt, s.tQ + 2.0, s.tQ + 2.6)));
      s.L.ad.show(1); s.L.q1.show(eOut(P(lt, s.tC0 - 0.3, s.tC0 + 0.3))); s.L.raw.show(eOut(P(lt, s.tRaw, s.tRaw + 0.4))); s.L.agg.show(eOut(P(lt, s.tE0 - 0.5, s.tE0)));
      s.L.q2.show(eOut(P(lt, s.tE0 + 1.2, s.tE0 + 1.7))); s.L.db.show(eOut(P(lt, s.tE0 + 2.2, s.tE0 + 2.7)) * (1 - sl));
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tE0 + 0.4, s.tQ - 0.2, 0.35);
      H.card(1330, 230, 530, { tag: 'EVERY MINUTE', title: 'Counts + top 100', lines: [['ad_id · minute · count', H.COL.mute], ['Top 100 of the last minute', H.COL.mute]], color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── MapReduce ─────────
  mr: {
    mood: 'action', stage: 'Gear · MapReduce',
    build(K) {
      const root = K.root;
      place(root, island({ r: 16, seed: 24, tiles: true }), 0, 0, 0);
      const gt = place(root, gate({ w: 3.6, h: 3.8, color: PAL.cyan }), -9, Y, 0); gt.g.rotation.y = Math.PI / 2;
      const gL = tagInk(root, 'Map · ad_id % 3', -9, Y + 6.3, 0, 0.62, PAL.cyan);
      const counts = [2, 7, 3, 6, 1, 5, 3, 4, 2]; // ad0..ad8（示意）
      const NZ = [-5.5, 0, 5.5], BX = [-1.4, 0.4, 2.2];
      const pads = NZ.map((z, n) => { const p = mesh(new RoundedBoxGeometry(6.2, 0.3, 3.0, 2, 0.1), mat(0x2a2850, { rough: 0.5 })); p.position.set(0.4, Y + 0.15, z); root.add(p); const e = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.05, 3.1), glowMat(NODE[n], 0.9, { opacity: 0.22, additive: true })); e.position.set(0.4, Y + 0.32, z); root.add(e); return p; });
      const bars = counts.map((c, ad) => { const n = ad % 3, k = Math.floor(ad / 3); const b = place(root, bar(NODE[n]), BX[k], Y + 0.3, NZ[n]); return { b, n, k, c, ad, x: BX[k], z: NZ[n], L: lbl(root, '', { size: 0.5, color: '#f4f1ff', bg: INK_BG, font: MONO }) }; });
      const nL = NZ.map((z, n) => lbl(root, `Node ${n}`, { size: 0.55, color: '#e0e1ff', bg: null }, -2.9, Y + 0.6, z + 1.9));
      // 点击流：按广告打乱
      const seq = []; counts.forEach((c, ad) => { for (let i = 0; i < c; i++) seq.push(ad); });
      const order = seq.map((ad, i) => ({ ad, r: rnd(i * 7 + 3) })).sort((a, b) => a.r - b.r).map((o) => o.ad);
      const tM = K.say('Map routes clicks'), tA = K.say('Aggregate nodes count'), tR = K.say('Reduce merges'), tG = K.say('a global ranking');
      const span = tR - 0.6 - (tM - 0.4);
      const flow = order.map((ad, i) => ({ ad, s0: tM - 1.4 + (i / order.length) * span, z0: (rnd(i * 5 + 1) - 0.5) * 5, b: place(root, bit({ color: 0xdfe6ff, scale: 0.62 })) }));
      flow.forEach((f) => { f.tMap = f.s0 + 1.2; f.tIn = f.tMap + 1.1; });
      const cand = []; [0, 1, 2].forEach((n) => { const mine = bars.filter((b) => b.n === n).sort((a, b) => b.c - a.c).slice(0, 2); mine.forEach((b, j) => cand.push({ ...b, t0: tR + 0.2 + (n * 2 + j) * 0.18 })); });
      const rank = [...cand].sort((a, b) => b.c - a.c);
      const pod = podium(root, 11, 0.5);
      cand.forEach((c) => { c.pk = place(root, packet(NODE[c.n], 0.55)); c.cl = lbl(root, `ad${c.ad} · ${c.c}`, { size: 0.5, color: '#f4f1ff', bg: INK_BG, border: NODE[c.n], font: MONO }); c.r = rank.indexOf(c); });
      const crownL = tagOk(root, 'Global Top 3', 11, Y + 6.2, 0.5, 0.66);
      const rL = tagInk(root, 'Reduce', 11, Y - 0.2, 3.6, 0.6, PAL.amber);
      return { gt, gL, bars, nL, flow, cand, pod, crownL, rL, tM, tA, tR, tG, tWin: K.say("the merge can't miss") };
    },
    update(s, lt, d, K) {
      camKeys(K, lt, [[0, [-14, 20, 26], [-5, 1, 0]], [s.tA, [-6, 22, 27], [-1, 1.5, 0]], [s.tR + 0.3, [4, 21, 27], [4, 2, 0]], [d, [6, 19, 24], [5, 2.5, 0]]], 36);
      K.fx.dof(0.52, 0.3, 1.6);
      let gOpen = 0;
      const got = s.bars.map(() => 0);
      s.flow.forEach((f) => {
        const t = lt - f.s0, B = s.bars[f.ad], col = NODE[B.n];
        if (t < 0) { f.b.show(0); return; }
        if (lt < f.tMap) { const k = P(lt, f.s0, f.tMap); f.b.at(lerp(-16, -9.6, k), Y + hop((t * 2.6) % 1) * 0.25, lerp(f.z0, 0, eIO(k))).face(Math.PI / 2).tint(0xdfe6ff).show(eBack(P(t, 0, 0.3))); return; }
        gOpen = Math.max(gOpen, pulse(lt - f.tMap, -0.2, 0.6, 0.12));
        if (lt < f.tIn) { const k = eIO(P(lt, f.tMap, f.tIn)); const x = lerp(-8.4, B.x, k), z = lerp(0, B.z + 1.0, k); f.b.at(x, Y + 0.3 + hop((lt * 2.6) % 1) * 0.25, z).look(B.x, B.z + 1.0).tint(col).show(1); return; }
        const k = P(lt, f.tIn, f.tIn + 0.35); got[f.ad] += k >= 1 ? 1 : 0;
        f.b.at(B.x, Y + 0.3 + hop(k) * 1.6 + (B.b.h(got[f.ad]) * k), B.z + 1.0 * (1 - k)).tint(col).show(1 - P(k, 0.6, 1));
      });
      s.gt.open(gOpen * 0.9).lamp(gOpen > 0.3 ? PAL.lime : PAL.cyan);
      s.bars.forEach((B, i) => {
        const n = got[i], lead = s.cand.find((c) => c.ad === B.ad), top = lead ? pulse(lt, lead.t0 - 0.3, s.tG + 0.4, 0.3) : 0;
        B.b.set(n).tint(NODE[B.n], 0.3 + 0.6 * top);
        B.L.g.position.set(B.x, Y + 0.3 + B.b.h(n) + 0.55, B.z); B.L.set(`ad${B.ad} · ${n}`).show(n > 0 ? eOut(P(lt, s.tA - 1.2, s.tA - 0.6)) * (1 - P(lt, s.tR - 0.2, s.tR + 0.3) * (lead ? 0 : 0.6)) : 0);
      });
      s.nL.forEach((l) => l.show(eOut(P(lt, s.tM, s.tM + 0.5))));
      // Reduce：候选飞到台前排成一列，再按名次上台
      s.cand.forEach((c) => {
        const k = P(lt, c.t0, c.t0 + 0.9), from = [c.x, Y + 0.3 + c.b.h(c.c) + 0.4, c.z], row = [7.6 + (5 - c.r) * 0, Y + 0.7, -5 + c.r * 2.0];
        const line = [8.2, Y + 0.6 + (5 - c.r) * 0, -4.6 + c.r * 1.9];
        let p = arc(from, line, eIO(k), 2.4), a = lt < c.t0 ? 0 : 1;
        const kp = P(lt, s.tG - 0.6 + c.r * 0.15, s.tG + 0.3 + c.r * 0.15);
        if (c.r < 3) { const sp = s.pod.spot(c.r); p = kp > 0 ? arc(line, [sp[0], sp[1] + 0.4, sp[2]], eIO(kp), 1.8) : p; }
        else a *= 1 - P(kp, 0, 0.8);
        c.pk.at(...p).show(a); c.cl.g.position.set(p[0], p[1] + 1.0, p[2]); c.cl.show(a);
      });
      s.crownL.show(0); s.rL.set(lt > s.tG + 0.6 ? 'Reduce · Global Top 3' : 'Reduce', lt > s.tG + 0.6 ? '#e6ffd6' : '#e0e1ff').show(eOut(P(lt, s.tR - 0.4, s.tR)));
      s.gL.show(eOut(P(lt, s.tM - 0.2, s.tM + 0.3)));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tWin - 0.4, s.tWin + 0.2)) * out(lt, d);
      H.card(1330, 240, 530, { tag: 'WHY IT WORKS', title: 'One ad, one node', lines: [['Local leaders → merge = global', H.COL.mute], ['9 ads and Top 3: illustrative', H.COL.dim]], color: H.COL.lime, a, size: 23 });
    },
  },

  // ───────── 两种窗口 ─────────
  window: {
    portrait: { view: { w: 1080, cx: 540, cy: 660 } },
    mood: 'calm', stage: 'Gear · Two Windows',
    build(K) {
      const root = K.root;
      place(root, island({ r: 16, seed: 25, tiles: false }), 0, 0, 0);
      const counts = [3, 5, 2, 4, 6, 3], W = 4.3, X = (i) => -10.75 + i * W;
      const trays = counts.map((c, i) => place(root, tray(W - 0.25, 3.4, PAL.indigo, { lid: false }), X(i), Y, 0));
      const tl = counts.map((c, i) => lbl(root, `12:0${i}`, { size: 0.58, color: '#dcdaff', bg: null, font: MONO }, X(i), Y + 0.1, 2.6));
      const cl = counts.map((c, i) => lbl(root, String(c), { size: 0.85, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO }, X(i), Y + 2.4, 0));
      const pts = []; counts.forEach((c, i) => { for (let j = 0; j < c; j++) pts.push({ i, x: X(i) - (W - 1.2) / 2 + (W - 1.2) * ((j + 0.5) / c), z: (rnd(i * 11 + j) - 0.5) * 1.8, b: place(root, bit({ color: C.click, scale: 0.55 })) }); });
      const cur = new THREE.Group(); root.add(cur);
      const cb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4, 0.1), glowMat(PAL.cyan, 1.8)); cb.position.y = 2; cur.add(cur.userData.h = halo(PAL.cyan, 1.5, 0.6)); cur.add(cb);
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 4), glowMat(PAL.cyan, 0.5, { opacity: 0.05, additive: true, side: THREE.DoubleSide })); sheet.rotation.y = Math.PI / 2; sheet.position.y = 2; cur.add(sheet);
      const fw = 3 * W - 0.1, frames = [0, 1, 2, 3].map((k) => { const g = winFrame(fw, 2.2, 4.0, PAL.lime); g.position.set(X(k + 1), Y + 0.35 + k * 0.0, 0); root.add(g); return g; });
      const fl = [0, 1, 2, 3].map((k) => lbl(root, '', { size: 0.62, color: '#e6ffd6', bg: GREEN_BG, border: PAL.lime, font: MONO }));
      const tS = K.say('For the hottest ads'), steps = [0, 1, 2, 3].map((k) => tS + 0.6 + k * 1.7);
      return { trays, tl, cl, pts, cur, frames, fl, counts, X, W, tS, steps, tSweep: [0.9, K.say('no overlap', 0.6)], tOv: K.say('Those windows overlap') };
    },
    update(s, lt, d, K) {
      camKeys(K, lt, [[0, [-6, 13, 21], [-4, 1.5, 0]], [s.tSweep[1], [0, 15, 24], [0, 1.5, 0]], [d, [3, 17, 25], [1.5, 2, 0]]], 38);
      K.fx.dof(0.52, 0.3, 1.6);
      const cx = lerp(-13.2, 13.2, P(lt, s.tSweep[0], s.tSweep[1])), sliding = P(lt, s.tS - 0.4, s.tS + 0.2);
      s.cur.position.set(cx, Y, 0); s.cur.visible = lt < s.tS;
      s.pts.forEach((p) => { const t0 = s.tSweep[0] + ((p.x + 13.2) / 26.4) * (s.tSweep[1] - s.tSweep[0]), k = P(lt, t0 - 0.5, t0); p.b.at(p.x, lerp(Y + 4.5, Y + 0.31, eIn(k)), p.z).face(0.2).tint(C.click).squash(k > 0.98 && k < 1 ? 0.8 : 1).show(k > 0 ? 1 : 0); });
      s.trays.forEach((t, i) => { const x1 = s.X(i) + s.W / 2, x0 = x1 - s.W, inC = cx > x0 && cx < x1 && lt < s.tS; t.glow(inC ? 1 : 0.35); });
      s.cl.forEach((l, i) => { const x1 = s.X(i) + s.W / 2; const t1 = s.tSweep[0] + ((x1 + 13.2) / 26.4) * (s.tSweep[1] - s.tSweep[0]); l.show(eBack(P(lt, t1, t1 + 0.35)) * (1 - 0.6 * sliding)); });
      s.tl.forEach((l) => l.show(1));
      // 滑动窗口：每步右移一分钟，旧窗口留下淡影
      let cur = -1; s.steps.forEach((t, k) => { if (lt >= t) cur = k; });
      s.frames.forEach((g, k) => {
        const a = lt < s.steps[k] ? 0 : k === cur ? 1 : 0.28;
        const rise = eOut(P(lt, s.steps[k], s.steps[k] + 0.5));
        g.visible = a > 0.01; g.position.set(s.X(k + 1), Y + 0.35 + (k === cur ? 0 : 0) + (1 - rise) * 1.5, (k - cur) * 0.0);
        g.userData.set(a, k === cur ? PAL.lime : PAL.indigo);
        const sum = s.counts[k] + s.counts[k + 1] + s.counts[k + 2];
        const L = s.fl[k]; L.g.position.set(s.X(k + 1), Y + 3.4, 0); L.set(`Last 3 min = ${sum}`).show(k === cur ? rise : 0);
      });
    },
    hud(s, lt, d, H, K) {
      const o = out(lt, d);
      const a1 = pulse(lt, K.say('use a tumbling window', -0.4), s.tS - 0.3, 0.35);
      H.card(1330, 730, 530, { tag: 'TUMBLING WINDOW', title: 'One ledger per minute', lines: [['No overlap → clicks per minute', H.COL.mute]], color: H.COL.amber, a: a1, size: 24 });
      const a2 = eOut(P(lt, s.tS + 0.2, s.tS + 0.8)) * o;
      H.card(1330, 700, 530, { tag: 'SLIDING WINDOW', title: 'Last M min, every min', lines: [['Overlapping → hot ads, last M min', H.COL.mute], ['M = 3, counts illustrative', H.COL.dim]], color: H.COL.lime, a: a2, size: 24 });
    },
  },

  // ───────── 任务二：两种时间 ─────────
  time: {
    mood: 'calm', stage: 'Mission 2 · Two Clocks',
    build(K) {
      const root = K.root;
      place(root, island({ r: 5.2, seed: 33, deco: false, top: 0x3b4f72 }), -17, -0.8, 5);
      const bb = place(root, billboard(PAL.amber, 0.9), -18, Y - 0.8, 3.8); bb.g.rotation.y = 0.7;
      place(root, island({ r: 11, seed: 34, tiles: true }), 6, 0, 0);
      const tA = place(root, tray(5.4, 3.4, PAL.indigo, { lid: false }), 3.2, Y, -0.5), tB = place(root, tray(5.4, 3.4, PAL.indigo, { lid: false }), 9.2, Y, -0.5);
      const lA = lbl(root, '12:00 window', { size: 0.62, color: '#dcdaff', bg: null, font: MONO }, 3.2, Y + 0.2, 1.9), lB = lbl(root, '12:01 window', { size: 0.62, color: '#dcdaff', bg: null, font: MONO }, 9.2, Y + 0.2, 1.9);
      const ck = place(root, clock(1.3), 6.2, Y, -6);
      const ckL = lbl(root, '', { size: 0.6, color: '#cfefff', bg: INK_BG, border: PAL.cyan, font: MONO }, 6.2, Y + 6.6, -6);
      const net = place(root, cloudPuff(5), -7, Y + 4.2, 8.5);
      const netL = tagInk(root, 'Network · queues · retries', -7, Y + 6.6, 8.5, 0.55);
      const fast = beam([[-15, Y, 6], [-9, Y + 1.6, 5.6], [-3, Y + 1.4, 4.4], [1.5, Y + 0.6, 3.2]], { color: C.click, r: 0.06, k: 1.0 });
      const slow = beam([[-15, Y, 6], [-10.5, Y + 3.5, 9], [-7, Y + 5.2, 9.5], [-3.5, Y + 3.6, 7.5], [-0.5, Y + 1.4, 4.6], [1.5, Y + 0.6, 3.2]], { color: PAL.indigo, r: 0.05, k: 0.9 });
      root.add(fast.g, slow.g);
      const tE = K.say('Event time is when'), tPr = K.say('Processing time is when'), tNet = K.say('Networks and queues'), tBad = K.say('By processing time'), tFix = K.say('We need accuracy', 0.6);
      const B = [ // 事件秒（12:00 之后）、出发、路线、到达
        { e: 57, s0: tE + 0.2, path: slow, arr: tNet + 1.6 }, { e: 58, s0: tE + 0.7, path: fast, arr: tPr + 0.6 }, { e: 59, s0: tE + 1.2, path: slow, arr: tBad - 0.2 },
      ].map((o, i) => ({ ...o, b: place(root, bit({ color: C.click, scale: 0.95 })), L: lbl(root, `Event 12:00:${o.e}`, { size: 0.52, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO }), rx: 3.2 + (i - 1) * 1.4 }));
      const bad = tagBad(root, '✕ Wrong minute', 9.2, Y + 3.6, -0.5, 0.66), good = tagOk(root, '✓ Back to 12:00', 3.2, Y + 3.6, -0.5, 0.66);
      const boom = place(root, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.4, up: 1.6 }), 9.2, Y + 0.6, -0.5);
      // 处理时间：开场 12:00:55，到最后一颗到达时恰为 12:01:10（示意）
      const proc = (lt) => 55 + 15 * clamp((lt - tE) / (tBad - 0.2 - tE)) + (lt > tBad ? 0 : 0);
      return { bb, tA, tB, lA, lB, ck, ckL, net, netL, fast, slow, B, bad, good, boom, proc, tE, tPr, tNet, tBad, tFix };
    },
    update(s, lt, d, K) {
      camKeys(K, lt, [[0, [-10, 15, 28], [-5, 2, 3]], [s.tNet, [-4, 16, 29], [-1, 2.5, 2]], [s.tBad - 0.3, [6, 13, 20], [5.6, 2, -0.5]], [d, [5, 12, 19], [5.6, 2, -0.5]]], 38);
      K.fx.dof(0.52, 0.28, 1.6);
      const pr = s.proc(lt); s.ck.set((pr % 60) / 60); s.ckL.set(`Processing ${fmtT(pr)}`).show(eOut(P(lt, s.tPr - 0.3, s.tPr + 0.3)));
      s.fast.flow(lt).draw(1); s.slow.flow(lt * 0.5).draw(eOut(P(lt, 0.5, 1.5)));
      s.netL.show(eOut(P(lt, s.tNet - 0.2, s.tNet + 0.3))); s.lA.show(1); s.lB.show(1);
      s.bb.flash(Math.max(...s.B.map((o) => pulse(lt, o.s0 - 0.3, o.s0 + 0.1, 0.1))));
      let wrong = 0;
      s.B.forEach((o, i) => {
        if (lt < o.s0 - 0.4) { o.b.show(0); o.L.show(0); return; }
        let p, col = C.click;
        if (lt < o.arr) { const k = P(lt, o.s0, o.arr), q = o.path.at(o.path === s.slow ? Math.pow(k, 1.6) : k); p = [q.x, q.y - 0.4 + hop((lt * 2.4) % 1) * 0.2, q.z]; }
        else {
          const k = P(lt, o.arr, o.arr + 0.7);
          if (i < 2) p = arc([1.5, Y + 0.2, 3.2], [o.rx, Y + 0.31, -0.5], eIO(k), 1.5);
          else { // 最后一颗：先被按处理时间丢进 12:01，再被按事件时间挪回 12:00
            const kf = P(lt, s.tFix, s.tFix + 0.9);
            p = kf > 0 ? arc([9.2, Y + 0.31, -0.5], [4.6, Y + 0.31, -0.5], eIO(kf), 2.4) : arc([1.5, Y + 0.2, 3.2], [9.2, Y + 0.31, -0.5], eIO(k), 2.0);
            wrong = k >= 1 && kf <= 0 ? 1 : 0; col = kf > 0.5 ? PAL.lime : k >= 1 ? PAL.red : C.click;
          }
        }
        o.b.at(...p).face(0.3).tint(col, col === C.click ? 0.32 : 0.5).show(eBack(P(lt, o.s0 - 0.4, o.s0)));
        o.L.g.position.set(p[0], p[1] + 1.6, p[2]); o.L.show(eOut(P(lt, o.s0 - 0.2, o.s0 + 0.3)) * (i < 2 ? 1 - P(lt, o.arr + 0.8, o.arr + 1.2) : 1));
      });
      s.tA.glow(0.4); s.tB.glow(wrong ? 0.9 : 0.35);
      s.bad.show(pulse(lt, s.tBad + 0.6, s.tFix + 0.2, 0.25)); s.boom.play(P(lt, s.tBad + 0.5, s.tBad + 1.2));
      s.good.show(eOut(P(lt, s.tFix + 0.9, s.tFix + 1.3)));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tE - 0.2, s.tE + 0.4)) * (1 - eIn(P(lt, s.tBad - 0.4, s.tBad)));
      H.card(1330, 250, 530, { tag: 'EVENT TIME', title: 'When it happened', lines: [['Printed on the receipt', H.COL.mute]], color: H.COL.amber, a, size: 24 });
      const a2 = eOut(P(lt, s.tPr - 0.2, s.tPr + 0.4)) * (1 - eIn(P(lt, s.tBad - 0.4, s.tBad)));
      H.card(1330, 400, 530, { tag: 'PROCESSING TIME', title: 'When it arrived', lines: [['Read off the server clock', H.COL.mute]], color: H.COL.cyan, a: a2, size: 24 });
    },
  },

  // ───────── 首领：迟到的点击 ─────────
  late: {
    portrait: { view: { w: 1080, cx: 540, cy: 660 } },
    mood: 'boss', stage: 'Boss · The Late Click',
    build(K) {
      const D = timeDeck(K);
      const tClose = K.say("The twelve o'clock window", 1.0), tArr = K.say('The click is missed', -0.4);
      const lb = place(K.root, bit({ color: C.click, scale: 1.4 }));
      const lbL = lbl(K.root, 'Event 12:00:59', { size: 0.6, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO });
      const miss = tagBad(K.root, '✕ Missed', -3.8, Y + 4.2, 1.2, 0.85), short = tagBad(K.root, 'Bill short by one', 11.2, Y + 5.6, 1.5, 0.66);
      const boom = place(K.root, burst({ color: PAL.red, n: 26, size: 0.16, spread: 2.4, up: 2.4 }), ex(59), Y + 1.4, 0.6);
      const proc = (lt) => 54 + 16 * clamp((lt - 0.5) / (tArr - 0.5));
      return { D, lb, lbL, miss, short, boom, tClose, tArr, proc, tHit: tArr };
    },
    update(s, lt, d, K) {
      const D = s.D;
      K.fx.mood(0xff2244, 0.5 + 0.12 * Math.sin(lt * 2));
      camKeys(K, lt, [[0, [-10, 16, 27], [-1, 2.5, 1]], [s.tClose - 0.5, [-5, 15, 25], [0, 2.5, 0]], [s.tArr + 0.2, [-4, 13, 22], [-1, 2.5, 0]], [d, [-2, 14, 24], [0, 2.5, 0]]], 38);
      K.fx.dof(0.52, 0.28, 1.6);
      const pr = s.proc(lt), lid = eOut(P(lt, s.tClose, s.tClose + 0.45));
      deckBase(D, lt, pr, { lidA: lid });
      // 结账：结果包飞到聚合库
      const kr = P(lt, s.tClose + 0.4, s.tClose + 1.6), rp = arc([-3.8, Y + 1.6, 0], [11.2, Y + 3.6, 1.5], eIO(kr), 4);
      D.res.at(...rp).show(kr > 0 && kr < 1 ? 1 : 0); D.resL.g.position.set(rp[0], rp[1] + 1.1, rp[2]); D.resL.set('ad1 = 2').show(kr > 0 && kr < 0.95 ? 1 : 0);
      D.dbL.set(lt > s.tClose + 1.6 ? 'Agg DB ad1 · 12:00 = 2' : 'Agg DB').show(1);
      // 迟到的那张：沿拥堵路线慢慢挪，到了却撞上盖子
      const k = P(lt, 0.6, s.tArr), q = D.route.at(Math.pow(k, 0.8));
      let p, col = C.click;
      if (lt < s.tArr) p = [q.x, q.y - 0.4 + hop((lt * 1.6) % 1) * 0.2, q.z];
      else { const kb = P(lt, s.tArr, s.tArr + 0.6), kk = P(lt, s.tArr + 0.6, s.tArr + 1.6); p = [lerp(2, ex(59), eIO(kb)), Y + 0.3 + hop(kb) * 2.6 + 1.4 * P(kb, 0.5, 1) * (1 - kk), lerp(4.2, 0.4 + 2.4 * kk, eIO(kb))]; col = kb > 0.8 ? PAL.red : C.click; }
      s.lb.at(...p).face(-0.4).tint(col, col === PAL.red ? 0.55 : 0.32).squash(lt > s.tArr + 0.55 && lt < s.tArr + 0.75 ? 0.7 : 1).show(1);
      s.lbL.g.position.set(p[0], p[1] + 2.2, p[2]); s.lbL.show(1);
      s.boom.play(P(lt, s.tArr + 0.55, s.tArr + 1.4)); K.cam.shake(0.25 * pulse(lt, s.tArr + 0.5, s.tArr + 1.0, 0.1));
      K.fx.flash(1, 0.2, 0.3, 0.2 * pulse(lt, s.tArr + 0.55, s.tArr + 0.9, 0.1));
      s.miss.show(eOut(P(lt, s.tArr + 0.7, s.tArr + 1.1))); s.short.show(eOut(P(lt, s.tArr + 1.5, s.tArr + 2.0)));
      D.lA.show(1);
    },
    cues: (K, s) => [[s.tClose, 'lock', 0.7], [s.tArr + 0.6, 'impact', 0.7], [s.tArr + 0.7, 'deny', 0.6]],
  },

  // ───────── 反击：水位线 ─────────
  wm: {
    portrait: { view: { w: 1080, cx: 540, cy: 660 } },
    mood: 'action', stage: 'Strike Back · Watermark',
    build(K) {
      const D = timeDeck(K, { wallOn: true });
      const tW = K.say('It estimates how far'), tEnd = K.say('When a window ends'), tLate = K.say('The late receipt', -0.3), tShut = K.say('so it still counts', 0.4), tToo = K.say('Anything far too late', -0.2);
      // 处理时间与水位线（示意：水位线 = 已见最大事件时间 − 12 秒）
      const proc = (lt) => 50 + 22 * clamp((lt - 0.4) / (tShut - 0.4)) + 8 * clamp((lt - tShut) / (tToo + 1.5 - tShut));
      const wmk = (lt) => Math.min(proc(lt) - 12, 60 + 8 * clamp((lt - tShut) / 2));
      const lb = place(K.root, bit({ color: C.click, scale: 1.4 }));
      const lbL = lbl(K.root, 'Event 12:00:59', { size: 0.6, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO });
      const vb = place(K.root, bit({ color: C.click, scale: 1.0 }));
      const vbL = lbl(K.root, 'Event 12:00:40', { size: 0.55, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO });
      const side = place(K.root, tank({ r: 1.0, h: 1.8, color: PAL.amber }), -10.5, Y, 2.5);
      const sideL = tagAmb(K.root, 'Side output → reconcile', -10.5, Y + 3.0, 2.5, 0.6);
      const endL = lbl(K.root, 'Ends 12:01:00', { size: 0.55, color: '#cfefff', bg: INK_BG, border: PAL.cyan, font: MONO }, ex(59.9), Y + 5.9, -1.8);
      const wait = tagInk(K.root, 'Wait for the watermark', -3.8, Y + 3.9, 0, 0.6, PAL.cyan);
      const ok = tagOk(K.root, '✓ Counted', -3.8, Y + 4.8, 0, 0.72);
      return { D, proc, wmk, lb, lbL, vb, vbL, side, sideL, endL, wait, ok, tW, tEnd, tLate, tShut, tToo };
    },
    update(s, lt, d, K) {
      const D = s.D;
      camKeys(K, lt, [[0, [-3, 17, 27], [0, 2.8, 0]], [s.tLate, [-5, 15, 24], [-1.5, 2.5, 0]], [s.tToo - 0.6, [-4, 15, 25], [-1, 2.5, 0]], [d, [-9, 15, 25], [-3, 2.5, 1]]], 38);
      K.fx.dof(0.52, 0.28, 1.6);
      const pr = s.proc(lt), w = s.wmk(lt), lid = eOut(P(lt, s.tShut, s.tShut + 0.45));
      const inLate = lt > s.tLate + 0.6;
      deckBase(D, lt, pr, { lidA: lid, cntN: inLate ? 3 : 2, cntCol: inLate ? '#e6ffd6' : '#ffe7b0' });
      // 水位线
      const wa = eOut(P(lt, 0.4, 1.2)); D.W.g.position.set(ex(clamp(w, 0, 75)), Y + 0.32, 0); D.W.show(wa, lt);
      D.wL.g.position.set(ex(clamp(w, 0, 75)), Y + 6.3, 0); D.wL.set(`Watermark ${fmtT(w)}`).show(wa);
      s.endL.show(pulse(lt, s.tEnd - 0.3, s.tShut + 0.8, 0.3));
      s.wait.show(pulse(lt, s.tEnd + 0.2, s.tLate, 0.25)); s.ok.show(pulse(lt, s.tLate + 0.7, s.tShut + 0.2, 0.2));
      // 结果包：水位线越过终点后才输出，带着 3
      const kr = P(lt, s.tShut + 0.4, s.tShut + 1.6), rp = arc([-3.8, Y + 1.6, 0], [11.2, Y + 3.6, 1.5], eIO(kr), 4);
      D.res.at(...rp).color(PAL.lime).show(kr > 0 && kr < 1 ? 1 : 0); D.resL.g.position.set(rp[0], rp[1] + 1.1, rp[2]); D.resL.set('ad1 = 3').show(kr > 0 && kr < 0.95 ? 1 : 0);
      D.dbL.set(lt > s.tShut + 1.6 ? 'Agg DB ad1 · 12:00 = 3' : 'Agg DB').show(1);
      // 迟到的那张：水位线还没过终点，照样进托盘
      const k = P(lt, 0.6, s.tLate), q = D.route.at(Math.pow(k, 0.8));
      let p;
      if (lt < s.tLate) p = [q.x, q.y - 0.4 + hop((lt * 1.6) % 1) * 0.2, q.z];
      else { const kb = P(lt, s.tLate, s.tLate + 0.7); p = arc([2, Y + 0.3, 4.2], [ex(52), Y + D.tA.floor, 0], eIO(kb), 2.4); }
      const inside = lt > s.tLate + 0.7, gone = 1 - 0.999 * eOut(clamp(lid * 1.3 - 0.3));
      s.lb.at(...p).face(0).tint(inside ? PAL.lime : C.click, inside ? 0.5 : 0.32);
      s.lb.show(inside ? gone : 1); s.lbL.g.position.set(p[0], p[1] + 2.2, p[2]); s.lbL.show(inside ? (1 - P(lt, s.tShut - 0.4, s.tShut)) : 1);
      // 实在太晚的：撞上已合上的盖子，滑进侧输出
      const tv = s.tToo, kv = P(lt, tv - 1.6, tv + 0.2);
      let vp;
      if (lt < tv + 0.2) { const qq = D.route.at(kv); vp = [qq.x, qq.y - 0.4, qq.z]; }
      else { const k1 = P(lt, tv + 0.2, tv + 0.8), k2 = P(lt, tv + 0.8, tv + 1.8); vp = k2 > 0 ? arc([ex(40), Y + 1.6, 1.0], [-10.5, Y + 0.5, 2.5], eIO(k2), 2) : arc([2, Y + 0.3, 4.2], [ex(40), Y + 1.6, 1.0], eIO(k1), 2.2); }
      s.vb.at(...vp).face(-0.6).tint(lt > tv + 0.8 ? PAL.amber : C.click).show(lt < tv - 1.6 ? 0 : 1 - P(lt, tv + 1.7, tv + 2.0));
      s.vbL.g.position.set(vp[0], vp[1] + 1.7, vp[2]); s.vbL.show(lt < tv - 1.6 ? 0 : 1 - P(lt, tv + 1.7, tv + 2.0));
      s.side.color(PAL.amber); { const k = eBack(P(lt, tv - 1.0, tv - 0.4)); s.side.g.visible = k > 0.01; s.side.g.scale.setScalar(Math.max(0.001, k)); } s.sideL.show(eOut(P(lt, tv + 0.6, tv + 1.1)));
    },
    hud(s, lt, d, H, K) {
      const t0 = K.say('Wait less', -0.2), a = pulse(lt, t0, K.say('Anything far too late', -0.3), 0.35);
      if (a <= 0) return;
      H.panel(60, 560, 530, 256, { accent: H.COL.cyan, a });
      H.txt('How long to wait', 84, 606, { size: 26, weight: 800, a });
      H.txt('Short', 84, 660, { size: 24, color: H.COL.cyan, a }); H.statBar(200, 660, 360, 'Latency', 0.25, { color: H.COL.lime, a }); H.statBar(200, 700, 360, 'Misses', 0.7, { color: H.COL.red, a });
      const b = eOut(P(lt, K.say('Wait longer', -0.2), K.say('Wait longer', 0.3))) * a;
      H.txt('Long', 84, 748, { size: 24, color: H.COL.amber, a: b }); H.statBar(200, 748, 360, 'Latency', 0.7, { color: H.COL.amber, a: b }); H.statBar(200, 788, 360, 'Misses', 0.2, { color: H.COL.lime, a: b });
    },
    cues: (K, s) => [[s.tLate + 0.7, 'pass', 0.6], [s.tShut, 'lock', 0.6], [s.tToo + 0.25, 'clink', 0.6], [s.tToo + 1.6, 'drop', 0.5]],
  },

  // ───────── 首领：宕机重放 ─────────
  once: {
    portrait: { view: { w: 1080, cx: 540, cy: 660 } },
    mood: 'boss', stage: 'Mission 3 · Exactly Once',
    build(K) {
      const D = crashDeck(K);
      const tRead = K.say('After computing a result', -1.2), tSendHi = K.say('send it downstream'), tFlagHi = K.say('record the offset'), tA = K.say('Send first, then record?'), tB = K.say('Record first, then send?');
      const dup = tagBad(K.root, '✕ Double billed', 9.5, Y + 7.1, 0.5, 0.75), lost = tagBad(K.root, '✕ Result lost', 9.5, Y + 7.1, 0.5, 0.75);
      const step = [tagAmb(K.root, '① Send downstream', 5.8, Y + 6.8, 0.3, 0.58), tagAmb(K.root, '② Save offset', -6.5, Y + 4.8, 0.6, 0.58)];
      return { D, dup, lost, step, tRead, tSendHi, tFlagHi, tA, tB, tCrashA: tA + 1.9, tRedoA: tA + 3.0, tCrashB: tB + 1.4 };
    },
    update(s, lt, d, K) {
      const D = s.D;
      K.fx.mood(0xff2244, 0.45 + 0.1 * Math.sin(lt * 2));
      camKeys(K, lt, [[0, [-7, 17, 29], [-2, 2.5, 0]], [s.tSendHi, [-4, 17, 29], [-1, 2.5, 0]], [s.tA, [-2, 16, 28], [0, 2.8, 0]], [d, [-1, 16, 28], [0, 2.8, 0]]], 38);
      K.fx.dof(0.52, 0.3, 1.6); K.fx.bloom(0.4, 0.45, 0.95);
      const phaseB = lt >= s.tB - 0.3;
      // ── 第一幕：先发后记 ──
      let flagOff = 95, hot = 0, dbTxt = 'Sink ad1 · 12:00 = —', dbCol = '#ffe7b0';
      if (!phaseB) {
        hot = pulse(lt, s.tCrashA, s.tRedoA, 0.15);
        crashBase(D, lt, { flagOff, hot });
        readEvents(D, lt, s.tRead);
        if (lt >= s.tRedoA) readEvents(D, lt, s.tRedoA);
        const a1 = sendResult(D, lt, s.tA + 0.3, 0), a2 = lt > s.tRedoA + 1.2 && sendResult(D, lt, s.tRedoA + 1.2, 1, { fail: true });
        if (a1) dbTxt = 'Sink ad1 · 12:00 = 5';
        if (a2) { dbTxt = 'Sink ad1 · 12:00 = 5 + 5'; dbCol = '#ffb3bd'; }
        D.boom.play(P(lt, s.tCrashA, s.tCrashA + 1.0)); D.crashL.show(pulse(lt, s.tCrashA, s.tRedoA, 0.2));
        s.dup.show(eOut(P(lt, s.tRedoA + 2.3, s.tRedoA + 2.7)) * (1 - P(lt, s.tB - 0.6, s.tB - 0.3))); s.lost.show(0);
        if (lt < s.tRead) D.evs.forEach((e, i) => { e.at(railX(D, 96 + i), Y + 0.9, 1.95).show(1); });
      } else {
        // ── 第二幕：先记后发 ──
        const kf = eIO(P(lt, s.tB + 0.2, s.tB + 1.0)); flagOff = lerp(95, 100, kf);
        hot = pulse(lt, s.tCrashB, s.tCrashB + 1.4, 0.15);
        crashBase(D, lt, { flagOff, hot });
        if (lt < s.tB + 0.2) D.res[0].at(1.5, Y + 4.6, 0.8).color(PAL.amber).show(1);
        else { const kd = P(lt, s.tCrashB, s.tCrashB + 0.5); D.res[0].at(1.5, Y + 4.6 + kd, 0.8).color(PAL.red).show(1 - kd); }
        D.boom.play(P(lt, s.tCrashB, s.tCrashB + 1.0)); D.crashL.show(pulse(lt, s.tCrashB, s.tCrashB + 1.4, 0.2));
        D.rl.padAll(C.click, 0.12); for (let i = 0; i < 5; i++) D.rl.pad(i, PAL.indigo, 0.05);
        dbTxt = 'Sink ad1 · 12:00 = —'; dbCol = '#ffb3bd';
        s.lost.show(eOut(P(lt, s.tCrashB + 1.6, s.tCrashB + 2.0))); s.dup.show(0);
      }
      D.dbL.set(dbTxt, dbCol).show(1); D.db.color(dbCol === '#ffb3bd' ? PAL.red : PAL.amber);
      s.step[0].show(pulse(lt, s.tSendHi - 0.2, s.tA, 0.25)); s.step[1].show(pulse(lt, s.tFlagHi - 0.2, s.tA, 0.25));
      K.cam.shake(0.22 * (pulse(lt, s.tCrashA, s.tCrashA + 0.6, 0.1) + pulse(lt, s.tCrashB, s.tCrashB + 0.6, 0.1)));
      K.fx.flash(1, 0.2, 0.3, 0.2 * (pulse(lt, s.tCrashA, s.tCrashA + 0.35, 0.1) + pulse(lt, s.tCrashB, s.tCrashB + 0.35, 0.1)));
    },
    hud(s, lt, d, H, K) {
      const a1 = pulse(lt, s.tA - 0.2, s.tB - 0.4, 0.3), a2 = eOut(P(lt, s.tB - 0.2, s.tB + 0.3)) * out(lt, d);
      H.card(1330, 700, 530, { tag: 'ORDER A', title: 'Send, then save', lines: [['Crash → redo from old offset', H.COL.mute]], color: H.COL.red, a: a1, size: 23 });
      H.card(1330, 700, 530, { tag: 'ORDER B', title: 'Save, then send', lines: [['Crash → resume past it, never sent', H.COL.mute]], color: H.COL.red, a: a2, size: 23 });
    },
    cues: (K, s) => [[s.tCrashA, 'impact', 0.7], [s.tRedoA + 2.3, 'deny', 0.6], [s.tCrashB, 'impact', 0.7], [s.tCrashB + 1.6, 'deny', 0.6]],
  },

  // ───────── 反击：原子提交 + 幂等写入 ─────────
  atomic: {
    portrait: { view: { w: 1080, cx: 540, cy: 660 } },
    mood: 'action', stage: 'Strike Back · Atomic Commit',
    build(K) {
      const D = crashDeck(K);
      const cap = new THREE.Group(); K.root.add(cap);
      const cm = glowMat(PAL.lime, 1.6, { opacity: 0.9 });
      const t1 = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.07, 8, 64), cm); cap.add(t1); const t2 = t1.clone(); t2.rotation.y = Math.PI / 2; cap.add(t2);
      const capL = tagOk(K.root, 'Atomic: offset + result', 0, 0, 0, 0.62);
      const tBind = K.say('tie the two together'), tAtom = K.say('atomically'), tAll = K.say('Both succeed'), tIdem = K.say('Or make the downstream'), tKey = K.say('write by a unique key'), tTwice = K.say('Write the same result twice');
      const keyL = lbl(K.root, 'Key ad1 · 12:00', { size: 0.58, color: '#e6ffd6', bg: GREEN_BG, border: PAL.lime, font: MONO }, 9.5, Y + 6.9, 0.5);
      const once = tagOk(K.root, 'Write = 5, not + 5', 9.5, Y + 8.2, 0.5, 0.66);
      const shield = new THREE.Mesh(new THREE.SphereGeometry(2.6, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(PAL.lime, 0.6, { opacity: 0.16, additive: true, side: THREE.DoubleSide })); shield.position.set(9.5, Y, 0.5); K.root.add(shield);
      return { D, cap, cm, capL, keyL, once, shield, tBind, tAtom, tAll, tIdem, tKey, tTwice, tCrash: tAtom + 0.6, tRedo: tAtom + 1.6 };
    },
    update(s, lt, d, K) {
      const D = s.D;
      camKeys(K, lt, [[0, [-5, 17, 29], [-1, 2.8, 0]], [s.tIdem - 0.4, [-3, 16, 28], [0, 2.8, 0]], [s.tKey, [7, 13, 21], [6, 3.5, 0]], [d, [8, 13, 22], [6.5, 3.5, 0]]], 38);
      K.fx.dof(0.52, 0.3, 1.6); K.fx.bloom(0.4, 0.45, 0.95);
      // 绑定胶囊：结果包与旗子一起，崩溃时一起回滚，重启后一起提交
      const commit = P(lt, s.tAll - 0.2, s.tAll + 0.8), hot = pulse(lt, s.tCrash, s.tRedo, 0.15);
      const flagOff = lerp(95, 100, eIO(commit));
      crashBase(D, lt, { flagOff, hot });
      const bound = eOut(P(lt, s.tBind, s.tBind + 0.6));
      s.cap.position.set(1.5, Y + 4.4, 0.4); s.cap.rotation.set(lt * 0.8, lt * 1.1, 0); s.cap.visible = bound > 0.01 && commit < 1; s.cap.scale.setScalar(Math.max(0.001, bound));
      setGlow(s.cm, hot > 0.3 ? PAL.red : PAL.lime, 1.6);
      s.capL.g.position.set(1.5, Y + 6.8, 0.4); s.capL.show(bound * (1 - P(commit, 0.6, 1)) * (1 - hot));
      // 结果包：崩溃时随胶囊一起消失（都不算），重启后与 offset 一起提交
      const ra = lt < s.tCrash ? bound : lt < s.tRedo ? 1 - P(lt, s.tCrash, s.tCrash + 0.3) : eOut(P(lt, s.tRedo, s.tRedo + 0.4));
      if (lt < s.tAll - 0.2) D.res[0].at(1.5, Y + 4.4, 0.4).color(hot > 0.3 ? PAL.red : PAL.amber).show(ra);
      const arrived = sendResult(D, lt, s.tAll - 0.2, 0);
      D.boom.play(P(lt, s.tCrash, s.tCrash + 1.0)); D.crashL.show(pulse(lt, s.tCrash, s.tRedo, 0.2));
      // 幂等：同一份结果再写一次，下游按唯一键覆盖，值不变
      const dupArr = lt > s.tTwice && sendResult(D, lt, s.tTwice - 0.3, 1);
      let txt = 'Sink ad1 · 12:00 = —';
      if (arrived) txt = 'Sink ad1 · 12:00 = 5';
      D.dbL.set(txt, arrived ? '#e6ffd6' : '#ffe7b0').show(1); D.db.color(arrived ? PAL.lime : PAL.amber);
      const sh = eOut(P(lt, s.tKey - 0.2, s.tKey + 0.5)); s.shield.visible = sh > 0.01; s.shield.scale.setScalar(Math.max(0.001, sh)); s.shield.material.opacity = 0.07 * sh + 0.12 * pulse(lt, s.tTwice + 0.7, s.tTwice + 1.4, 0.15);
      s.keyL.show(sh); s.once.show(eOut(P(lt, s.tTwice + 0.9, s.tTwice + 1.4)));
      K.cam.shake(0.2 * pulse(lt, s.tCrash, s.tCrash + 0.6, 0.1));
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tAtom - 0.2, s.tIdem - 0.3, 0.3);
      H.card(1330, 700, 530, { tag: 'ATOMIC COMMIT', title: 'Both or neither', lines: [['Crash → both roll back, redo once', H.COL.mute]], color: H.COL.lime, a, size: 23 });
      const b = eOut(P(lt, s.tIdem, s.tIdem + 0.5)) * out(lt, d);
      H.card(1330, 700, 530, { tag: 'IDEMPOTENT WRITE', title: 'Write by unique key', lines: [['Same result twice, counted once', H.COL.mute]], color: H.COL.lime, a: b, size: 23 });
    },
    cues: (K, s) => [[s.tBind, 'lock', 0.6], [s.tCrash, 'impact', 0.5], [s.tRedo, 'rewind', 0.5], [s.tAll + 0.9, 'pass', 0.6], [s.tTwice + 0.8, 'shield', 0.6]],
  },

  // ───────── 最后的保险：对账 ─────────
  recon: {
    portrait: { view: { w: 1080, cx: 540, cy: 660 } },
    mood: 'calm', stage: 'Safety Net · Reconcile',
    build(K) {
      const root = K.root;
      place(root, island({ r: 16, seed: 26, tiles: true }), 0, 0, 0);
      // 后排：Lambda 的两条路（批 + 流），之后批处理那条沉下去
      const laneB = beam([[-12, Y + 0.6, -8], [12, Y + 0.6, -8]], { color: PAL.amber, r: 0.08, k: 1.0 }), laneS = beam([[-12, Y + 0.6, -4.5], [12, Y + 0.6, -4.5]], { color: PAL.cyan, r: 0.08, k: 1.0 });
      root.add(laneB.g, laneS.g);
      const twB = place(root, tower({ h: 4.2, w: 2.4, d: 2.4, color: 0x5a4a3a, light: PAL.amber, seed: 261 }), -3, Y, -8.2);
      const twS = place(root, tower({ h: 4.2, w: 2.4, d: 2.4, color: 0x3b3f82, seed: 262 }), 3, Y, -4.5);
      const lB = tagAmb(root, 'Batch · one codebase', -7, Y + 2.0, -8, 0.56), lS = tagInk(root, 'Streaming · another one', -7, Y + 2.0, -4.5, 0.56, PAL.cyan);
      const kap = tagOk(root, 'Kappa: one streaming path', 3, Y + 6.6, -4.5, 0.62);
      // 前排：原始事件 → 重算实例 → 与聚合库对账
      const arch = place_m(root, silo({ r: 2.0, h: 4.2, color: PAL.cyan, layers: 4 }), -11, Y, 4); arch.fill(0.85);
      const archL = tagInk(root, 'Raw events · kept', -11, Y + 5.5, 4, 0.58, PAL.cyan);
      const rep = beam([[-9, Y + 1.0, 4], [-6, Y + 2.2, 4.2], [-3.4, Y + 1.0, 4.2]], { color: PAL.cyan, r: 0.07, k: 1.0 }); root.add(rep.g);
      const twR = place(root, tower({ h: 4.2, w: 2.4, d: 2.4, color: 0x3b3f82, seed: 263 }), -2, Y, 4.2);
      const twRL = tagInk(root, 'Recompute · same logic', -2, Y + 6.4, 4.2, 0.56, PAL.cyan);
      const pk = Array.from({ length: 6 }, () => place(root, packet(PAL.cyan, 0.36, 0.45)));
      const A = [6, 3, 4, 5, 2], R = [6, 3, 5, 5, 2]; // 每条广告的点击数：聚合库 vs 重算（示意，ad3 少了一笔）
      const bA = A.map((v, i) => place(root, bar(PAL.amber, 0.45), 2.6 + i * 2.1, Y, 4)), bR = R.map((v, i) => place(root, bar(PAL.cyan, 0.45), 3.45 + i * 2.1, Y, 4));
      [...bA, ...bR].forEach((b) => b.g.scale.set(0.72, 1, 0.72));
      const rowA = tagAmb(root, 'Amber: Agg DB (illustrative)', 5, Y - 0.1, 6.6, 0.52), rowR = tagInk(root, 'Cyan: recomputed', 10, Y - 0.1, 6.6, 0.52, PAL.cyan);
      const diff = tagBad(root, 'Off by 1', 7.0, Y + 3.4, 4, 0.62), fix = tagOk(root, 'Fixed', 7.0, Y + 3.4, 4, 0.62);
      const scan = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.4), glowMat(PAL.lime, 2.0)); scan.position.set(0, Y + 0.25, 4); root.add(scan);
      const tL = K.say('the Lambda architecture'), tK = K.say('This design follows Kappa'), tRep = K.say('recomputed by replay'), tDay = K.say('every day we recompute'), tCmp = K.say('reconcile against'), tFix = K.say('fix any difference');
      return { laneB, laneS, twB, twS, lB, lS, kap, arch, archL, rep, twR, twRL, pk, A, R, bA, bR, rowA, rowR, diff, fix, scan, tL, tK, tRep, tDay, tCmp, tFix };
    },
    update(s, lt, d, K) {
      camKeys(K, lt, [[0, [2, 18, 20], [0, 2, -6]], [s.tK + 0.6, [2, 18, 20], [0, 2, -6]], [s.tRep + 0.2, [-1, 16, 28], [0, 2.5, 2.5]], [d, [1, 15, 27], [1, 2.5, 3]]], 38);
      K.fx.dof(0.52, 0.3, 1.6);
      const sink = eIO(P(lt, s.tK, s.tK + 1.2));
      s.laneB.flow(lt).draw(1).alpha(1 - sink); s.laneS.flow(lt).draw(1);
      s.twB.g.position.y = Y - sink * 5.5; s.twB.g.visible = sink < 0.99; s.twB.blink(lt); s.twS.blink(lt);
      s.lB.show(eOut(P(lt, s.tL - 1.5, s.tL - 1.0)) * (1 - sink)); s.lS.show(eOut(P(lt, s.tL - 1.0, s.tL - 0.5)) * (1 - sink)); s.kap.show(eOut(P(lt, s.tK + 0.8, s.tK + 1.3)));
      const rp = eOut(P(lt, s.tRep - 0.6, s.tRep + 0.2));
      s.rep.flow(-lt).draw(rp); s.twR.blink(lt); s.archL.show(eOut(P(lt, s.tRep - 1.4, s.tRep - 0.8))); s.twRL.show(rp);
      s.pk.forEach((p, i) => { const u = (lt * 0.6 + i / 6) % 1, q = s.rep.at(u); p.at(q.x, q.y + 0.1, q.z).show(rp * Math.min(P(u, 0, 0.1), 1 - P(u, 0.85, 1))); });
      const grow = (i) => eOut(P(lt, s.tDay - 0.3 + i * 0.15, s.tDay + 0.5 + i * 0.15));
      const fixed = eOut(P(lt, s.tFix + 0.2, s.tFix + 0.9));
      s.bA.forEach((b, i) => { b.set(s.A[i] + (i === 2 ? fixed : 0)).tint(i === 2 && lt > s.tCmp + 0.5 ? (fixed > 0.5 ? PAL.lime : PAL.red) : PAL.amber, 0.35); b.g.visible = rp > 0.01; });
      s.bR.forEach((b, i) => { b.set(s.R[i] * grow(i)); b.g.visible = rp > 0.01; });
      s.rowA.show(rp); s.rowR.show(grow(0));
      const ks = P(lt, s.tCmp - 0.2, s.tCmp + 1.4); s.scan.position.x = lerp(1.8, 12.6, ks); s.scan.visible = ks > 0 && ks < 1;
      s.diff.show(pulse(lt, s.tCmp + 0.5, s.tFix + 0.3, 0.2)); s.fix.show(eOut(P(lt, s.tFix + 0.5, s.tFix + 0.9)));
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tL - 0.3, s.tRep, 0.3);
      H.card(1330, 300, 530, { tag: 'LAMBDA → KAPPA', title: 'Two codebases → one', lines: [['History: replay, same logic', H.COL.mute]], color: H.COL.cyan, a, size: 23 });
      const b = eOut(P(lt, s.tCmp, s.tCmp + 0.5)) * out(lt, d);
      H.card(1330, 300, 530, { tag: 'DAILY RECONCILIATION', title: 'Recompute daily, fix', lines: [], color: H.COL.lime, a: b, size: 23 });
    },
    cues: (K, s) => [[s.tK, 'drop', 0.5], [s.tRep - 0.4, 'rewind', 0.5], [s.tCmp + 0.5, 'warn', 0.5], [s.tFix + 0.4, 'chime', 0.6]],
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const A = archi(K.root);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.indigo, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 60 + i })));
      K.meta.stars[0].at = K.say('Event time:', -0.3); K.meta.stars[1].at = K.say('Exactly once:', -0.3); K.meta.stars[2].at = K.say('Reconciliation:', -0.3);
      return { A, fw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(30, 40, p), lerp(20, 28, p), lerp(36, 46, p)], [0, lerp(3, 5, p), 6], 36);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      archiUpdate(s.A, lt);
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 4).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

/** 滑动窗口框：发光棱的玻璃盒；userData.set(a, color) */
function winFrame(w, h, d, color) {
  const g = new THREE.Group(), em = glowMat(color, 1.8);
  const E = [[w, 0.1, 0.1, 0, 0, d / 2], [w, 0.1, 0.1, 0, 0, -d / 2], [w, 0.1, 0.1, 0, h, d / 2], [w, 0.1, 0.1, 0, h, -d / 2], [0.1, h, 0.1, w / 2, h / 2, d / 2], [0.1, h, 0.1, -w / 2, h / 2, d / 2], [0.1, h, 0.1, w / 2, h / 2, -d / 2], [0.1, h, 0.1, -w / 2, h / 2, -d / 2], [0.1, 0.1, d, w / 2, h, 0], [0.1, 0.1, d, -w / 2, h, 0], [0.1, 0.1, d, w / 2, 0, 0], [0.1, 0.1, d, -w / 2, 0, 0]];
  for (const [a, b, c, x, y, z] of E) { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), em); m.position.set(x, y, z); g.add(m); }
  const gm = new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.07, roughness: 0.1, depthWrite: false });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gm); glass.position.y = h / 2; g.add(glass);
  g.userData.set = (a, c) => { setGlow(em, c, 0.4 + 1.4 * a); gm.color.set(c); gm.opacity = 0.08 * a; };
  return g;
}
