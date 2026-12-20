// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 15 课 · 流处理「河水不停，账要算准」
// 复用：闯关动画 ch21（mr / window / time / late / wm / once / atomic 改写，recon 重新布景）；title / stream / wait / end 为新做。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, tank, halo, mesh, mat, glowMat, setGlow, place, canvasTex, MONO } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, arc, chip } from '../lib/props.js';

export const meta = {
  no: 15, title: 'Stream Processing', en: 'Stream Processing', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'The river never stops. Count it right.',
  objectives: ['Cut an endless stream into windows', 'Catch the late clicks', 'Count once, even after a crash'],
  stars: [{ word: 'Use event time', sub: 'The watermark decides when to close' }, { word: 'Commit together', sub: 'Or make downstream idempotent' }, { word: 'Keep the raw events', sub: 'Reconcile, recompute, correct' }],
  events: [
    { type: 'point', text: 'Map and Reduce', at: ['mr', 'into one overall ranking', 0.6] },
    { type: 'point', text: 'Tumbling window', at: ['window', 'with no overlap', 0] },
    { type: 'point', text: 'Sliding window', at: ['window', 'These windows overlap', 0] },
    { type: 'objective', idx: 0, at: ['window', 'vEnd', 0.2] },
    { type: 'point', text: 'Event time', at: ['time', 'assign windows by event time', 0.6] },
    { type: 'problem', text: 'Late clicks', at: ['late', 'some clicks arrive late', -0.1] },
    { type: 'point', text: 'Watermark', at: ['wm', 'a watermark: an estimate', 0] },
    { type: 'solved', text: 'Close when the watermark passes', at: ['wm', 'is still counted', -0.8] },
    { type: 'point', text: 'Side output', at: ['wait', 'to a side output', 0.3] },
    { type: 'objective', idx: 1, at: ['wait', 'vEnd', 0.2] },
    { type: 'problem', text: 'Replay after a crash', at: ['once', 'The second problem', -0.1] },
    { type: 'point', text: 'Atomic commit', at: ['atomic', 'or both do', 0.8] },
    { type: 'point', text: 'Idempotent write', at: ['atomic', 'Writing it twice changes nothing', 0.6] },
    { type: 'solved', text: 'The result counts once', at: ['atomic', 'the result counts once', 0.6] },
    { type: 'objective', idx: 2, at: ['atomic', 'vEnd', 0.2] },
    { type: 'point', text: 'Daily reconciliation', at: ['recon', 'fix any difference', 0.4] },
  ],
};

const mixCol = (k) => new THREE.Color(0xdfe6ff).lerp(new THREE.Color(PAL.red), clamp(k) * 0.85).getHex();
const Y = 1.2; // 岛面高度
const C = { click: PAL.cyan, ok: PAL.lime, bad: PAL.red, res: PAL.amber, agg: PAL.indigo, wm: PAL.cyan };
const NODE = [PAL.amber, PAL.cyan, PAL.indigo];
const RED_BG = 'rgba(80,10,24,0.88)', GREEN_BG = 'rgba(20,60,20,0.86)', AMBER_BG = 'rgba(40,30,8,0.88)', INK_BG = 'rgba(14,16,44,0.84)';
const lbl = (root, t, o, x = 0, y = 0, z = 0) => place(root, label(t, o), x, y, z);
const tagBad = (root, t, x = 0, y = 0, z = 0, size = 0.7) => lbl(root, t, { size, color: '#ffd1d6', bg: RED_BG, border: PAL.red }, x, y, z);
const tagOk = (root, t, x = 0, y = 0, z = 0, size = 0.7) => lbl(root, t, { size, color: '#e6ffd6', bg: GREEN_BG, border: PAL.lime }, x, y, z);
const tagAmb = (root, t, x = 0, y = 0, z = 0, size = 0.7) => lbl(root, t, { size, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber }, x, y, z);
const tagInk = (root, t, x = 0, y = 0, z = 0, size = 0.65, border = PAL.indigo) => lbl(root, t, { size, color: '#e0e1ff', bg: INK_BG, border }, x, y, z);
const camKeys = (K, lt, ks, fov = 34) => { // ks = [[t, pos, tgt, fov?], ...]
  let i = 0; while (i < ks.length - 1 && lt >= ks[i + 1][0]) i++;
  if (i >= ks.length - 1) { const k = ks[ks.length - 1]; return K.cam.set(k[1], k[2], k[3] ?? fov); }
  const a = ks[i], b = ks[i + 1], e = eIO(P(lt, a[0], b[0]));
  K.cam.set(a[1].map((v, j) => lerp(v, b[1][j], e)), a[2].map((v, j) => lerp(v, b[2][j], e)), lerp(a[3] ?? fov, b[3] ?? fov, e));
};
const out = fadeOut;

// ───────── 来自 ch21 的小道具 ─────────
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
/** 储罐顶盖改哑光：亮面顶盖会把月光反射成一团白光 */
function matte(o) { o.g.children.forEach((c) => { if (c.isMesh && c.material.clearcoat === 1 && c.material.roughness === 0.3) c.material = mat(0x3a3d78, { rough: 0.85, clearcoat: 0 }); }); return o; }
/** 云团（拥堵的网络） */
function cloudPuff(seed = 1) {
  const g = new THREE.Group(), m = mat(0x5a5f9a, { rough: 0.9, clearcoat: 0 });
  for (let i = 0; i < 6; i++) { const s = mesh(new THREE.SphereGeometry(0.9 + rnd(seed * 7 + i) * 0.7, 16, 12), m, false); s.position.set((i - 2.5) * 0.9, rnd(seed + i) * 0.6, (rnd(seed * 3 + i) - 0.5) * 1.2); g.add(s); }
  return g;
}

const place_m = (r, o, x, y, z) => matte(place(r, o, x, y, z));
// ───────── 新道具：数据之河 ─────────
/** river(points, {w})：沿曲线铺一条发光的河面 + 流线。at(u, off) 取河面上的点（off 为横向偏移） */
function river(points, { w = 3.4, color = PAL.cyan, lanes = 5, dash = 18 } = {}) {
  const g = new THREE.Group(), curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), false, 'catmullrom', 0.35);
  const sideAt = (u) => { const t = curve.getTangentAt(clamp(u)); return V(t.z, 0, -t.x).normalize(); };
  const at = (u, off = 0) => curve.getPointAt(clamp(u)).addScaledVector(sideAt(u), off);
  const N = 140, pos = [], idx = [];
  for (let i = 0; i <= N; i++) { const a = at(i / N, -w / 2), b = at(i / N, w / 2); pos.push(a.x, a.y, a.z, b.x, b.y, b.z); if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const water = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x1c4a8c, roughness: 0.85, emissive: 0x123a78, emissiveIntensity: 0.55, side: THREE.DoubleSide })); water.receiveShadow = true; g.add(water);
  const ls = Array.from({ length: lanes }, (_, i) => {
    const off = lerp(-w / 2, w / 2, i / (lanes - 1)), edge = i === 0 || i === lanes - 1;
    const b = beam(Array.from({ length: 24 }, (_, k) => { const p = at(k / 23, off); p.y += 0.05; return p; }), { color, r: edge ? 0.07 : 0.035, k: edge ? 1.2 : 0.7, dash: edge ? 3 : dash + i * 3 }); g.add(b.g); return b;
  });
  return { g, curve, at, flow(t) { ls.forEach((b, i) => b.flow(t * (1.2 + (i % 2) * 0.4))); return this; } };
}
/** 河上的一串数据精灵：匀速漂流，过闸（uG）后变青柠；返回已过闸的数量 */
function drifters(root, rv, n, { uG = 0.5, speed = 0.06, scale = 0.7, w = 2.2 } = {}) {
  const bs = Array.from({ length: n }, (_, i) => ({ off: (rnd(i * 7 + 2) - 0.5) * w, b: place(root, bit({ color: C.click, scale })) }));
  return {
    update(lt, a = 1) {
      let near = 0;
      bs.forEach((o, i) => {
        const u = (lt * speed + i / n) % 1, p = rv.at(u, o.off), q = rv.at(Math.min(1, u + 0.01), o.off);
        near = Math.max(near, 1 - Math.abs(u - uG) / 0.018);
        o.b.at(p.x, p.y + 0.05 + Math.sin(lt * 3 + i * 1.7) * 0.08, p.z).look(q.x + 0.001, q.z).tint(u > uG ? PAL.lime : C.click).show(a * Math.min(P(u, 0, 0.06), 1 - P(u, 0.94, 1)));
      });
      return Math.max(0, near);
    },
  };
}
/** 片头 / 通关共用：三处源头汇成一条河，穿过城市的闸门 */
function riverCity(root) {
  place(root, island({ r: 12, seed: 151, tiles: true }), 0, 0, 0);
  const tw = place(root, tower({ h: 8, w: 3.2, d: 3.2, color: 0x3b3f82, seed: 152 }), -4.6, Y, -3.4), tw2 = place(root, tower({ h: 5.2, w: 2.6, d: 2.6, color: 0x463a7e, seed: 153 }), -7.6, Y, 1.4);
  const db = place_m(root, silo({ r: 1.5, h: 3.4, color: PAL.amber }), -3.4, Y, 4.2);
  const rv = river([[10, 3.6, -27], [7, 2.0, -16], [4.6, Y + 0.14, -10], [3.2, Y + 0.12, 0], [4.6, Y + 0.12, 8.5], [6.6, Y + 0.12, 12.8], [10, -2, 20], [16, -8, 30]], { w: 3.6 }); root.add(rv.g);
  const gt = place(root, gate({ w: 5.4, h: 4.4, color: PAL.cyan }), 3.2, Y, 0);
  const dr = drifters(root, rv, 26, { uG: 0.5, speed: 0.045, scale: 0.8 });
  const src = [[-7, 3.5, -30, 'Click', PAL.amber], [5, 5.5, -42, 'Order', PAL.cyan], [16, 2.6, -36, 'Sensor', PAL.indigo]].map(([x, y, z, t, c], k) => {
    place(root, island({ r: 4.6, seed: 160 + k, top: [0x3b4f72, 0x4a3f6e, 0x2f5a62][k], deco: false }), x, y - Y, z);
    if (k === 0) place(root, billboard(c, 1.1), x, y, z); else if (k === 1) place(root, tower({ h: 4, w: 2.4, d: 2.4, color: 0x4a3f7e, seed: 165 }), x, y, z); else { const m = mesh(new THREE.CylinderGeometry(0.16, 0.3, 4.4, 10), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); m.position.set(x, y + 2.2, z); root.add(m); const h = halo(PAL.indigo, 3.2, 0.8); h.position.set(x, y + 4.6, z); root.add(h); }
    const bm = beam([[x, y + 0.6, z + 3], [lerp(x, 10, 0.6), y - 0.2, lerp(z, -27, 0.6)], [10, 3.8, -27]], { color: c, r: 0.12, k: 1.2 }); root.add(bm.g);
    return { bm, L: tagInk(root, t, x, y + 5.9, z, 0.62, c) };
  });
  return { tw, tw2, db, rv, gt, dr, src };
}
function cityUpdate(A, lt) {
  A.tw.blink(lt); A.tw2.blink(lt + 1); A.db.fill(0.5 + 0.2 * Math.sin(lt * 0.6)); A.rv.flow(lt);
  const near = A.dr.update(lt); A.gt.open(1).lamp(near > 0.3 ? PAL.lime : PAL.cyan);
  A.src.forEach((s, i) => s.bm.flow(lt * 0.9 + i * 0.3).draw(1));
}

// ───────── 共用：迟到 / 水位线 的时间台 ─────────
// 事件时间 e（12:00:00 之后的秒）→ x：两只托盘 12:00 [-7.5,-0.1]、12:01 [0.1,7.5]
const ex = (e) => -7.5 + (e / 60) * 7.4 + (e >= 60 ? 0.2 : 0);
function timeDeck(K, { wallOn = false } = {}) {
  const root = K.root;
  place(root, island({ r: 13.5, seed: 27, tiles: true }), 0, 0, 0);
  const tA = place(root, tray(7.4, 3.6, PAL.indigo), -3.8, Y, 0), tB = place(root, tray(7.4, 3.6, PAL.indigo), 3.8, Y, 0);
  const lA = lbl(root, 'Window 12:00', { size: 0.7, color: '#dcdaff', bg: null, font: MONO }, -3.8, Y + 0.2, 2.6), lB = lbl(root, 'Window 12:01', { size: 0.7, color: '#dcdaff', bg: null, font: MONO }, 3.8, Y + 0.2, 2.6);
  const ck = place(root, clock(1.4), 6.6, Y, -5.5);
  const ckL = lbl(root, 'Processing time 12:00:56', { size: 0.62, color: '#cfefff', bg: INK_BG, border: PAL.cyan, font: MONO }, 6.6, Y + 7.1, -5.5);
  const db = place_m(root, silo({ r: 1.4, h: 3.2, color: PAL.amber }), 11.2, Y, 1.5);
  const dbL = tagAmb(root, 'Aggregate store', 11.2, Y + 4.3, 1.5, 0.6);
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
  D.ck.set((proc % 60) / 60); D.ckL.set(`Processing time ${fmtT(proc)}`).show(1);
  D.tA.lid(lidA).glow(lidA > 0.5 ? 0.2 : 0.6 + 0.2 * Math.sin(lt * 3)); D.tB.lid(0).glow(0.3);
  D.lA.show(1); D.lB.show(1);
  D.inside.forEach(({ e, z, b }) => b.at(ex(e), Y + D.tA.floor, z).face(0).tint(C.click).show(1 - 0.999 * eOut(clamp(lidA * 1.3 - 0.3))));
  D.cnt.set(String(cntN), cntCol).show(1 - P(lidA, 0.6, 0.9));
  D.route.flow(lt * 0.8).draw(1); D.db.fill(0.3);
}

// ───────── 共用：宕机重放 的工位（队列 → 聚合节点 → 下游） ─────────
function crashDeck(K) {
  const root = K.root;
  place(root, island({ r: 14, seed: 36, tiles: true }), 0, 0, 0);
  const rl = place(root, rail(8, { start: 96, cell: 1.25 }), -13, Y, 2.2);
  const fl = place(root, flag(PAL.amber), 0, Y, 0.6);
  const flL = lbl(root, 'Saved offset 95', { size: 0.58, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO });
  const qL = lbl(root, 'Message queue · offset', { size: 0.55, color: '#cfe9ff', bg: null }, -5.4, Y - 0.1, 4.1);
  const tw = place(root, tower({ h: 5.2, w: 2.8, d: 2.8, color: 0x3a3f7a, seed: 291 }), 1.5, Y, 0);
  const twL = tagInk(root, 'Aggregation node', 1.5, Y + 8.0, 0, 0.6);
  const db = place_m(root, silo({ r: 1.7, h: 3.8, color: PAL.amber }), 9.5, Y, 0.5);
  const dbL = lbl(root, 'Store ad1 · 12:00 = —', { size: 0.62, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO }, 9.5, Y + 5.6, 0.5);
  const evs = Array.from({ length: 5 }, () => place(root, packet(C.click, 0.42, 0.5)));
  const res = [0, 1].map(() => place(root, packet(PAL.amber, 0.62)));
  const resL = [0, 1].map(() => lbl(root, '5', { size: 0.6, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO }));
  const boom = place(root, burst({ color: PAL.red, n: 30, size: 0.18, spread: 3, up: 3.5 }), 1.5, Y + 4, 0);
  const crashL = tagBad(root, 'Crash!', 1.5, Y + 8.0, 0, 0.8);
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
    build(K) { return { A: riverCity(K.root), t: [K.say('Clicks,'), K.say('orders,'), K.say('sensor')] }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(22, 14, p), lerp(25, 20, p), lerp(42, 38, p)], [lerp(-7, -6.5, p), 2.6, lerp(-6, -5, p)], 38);
      K.fx.dof(0.5, 0.3, 1.8);
      cityUpdate(s.A, lt); s.A.src.forEach((o, i) => o.L.show(inn(lt, s.t[i] - 0.1) * fadeOut(lt, d)));
    },
  },

  // ───────── 水库与河：批处理和流处理 ─────────
  stream: {
    mood: 'calm', stage: 'The reservoir and the river', portrait: { view: { w: 1080 } },
    build(K) {
      const root = K.root;
      place(root, island({ r: 15, seed: 171, tiles: true }), 0, 0, 0);
      const tk = place(root, tank({ r: 2.9, h: 4, color: PAL.amber }), -9, Y, 1);
      const wm = new THREE.MeshPhysicalMaterial({ color: 0x1f5fc8, emissive: 0x1a6ad8, emissiveIntensity: 0.9, roughness: 0.7 });
      const water = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 1, 48), wm); root.add(water);
      const tw = place(root, tower({ h: 4.6, w: 2.6, d: 2.6, color: 0x5a4a3a, seed: 172 }), -2.6, Y, -5);
      const pipe = beam([[-7, Y + 1.2, -1], [-5, Y + 2.2, -3], [-3.6, Y + 1.6, -4.2]], { color: PAL.amber, r: 0.1, k: 1.3 }); root.add(pipe.g);
      const rain = Array.from({ length: 26 }, (_, i) => place(root, packet(PAL.cyan, 0.36, 0.45)));
      const rv = river([[24, -3, -26], [12, 1.1, -12.5], [8.2, Y + 0.12, -7], [7, Y + 0.12, 0], [8.2, Y + 0.12, 7], [11, Y + 0.12, 12], [16, -1, 18], [23, -6, 26]], { w: 3.4 }); root.add(rv.g);
      const gt = place(root, gate({ w: 5.2, h: 4.2, color: PAL.cyan }), 7, Y, 0);
      const dr = drifters(root, rv, 18, { uG: 0.5, speed: 0.075, scale: 0.78 });
      const db = place_m(root, silo({ r: 1.3, h: 2.8, color: PAL.lime }), 1.2, Y, 4.2);
      const res = Array.from({ length: 10 }, () => place(root, packet(PAL.lime, 0.42, 0.5)));
      const L = {
        tk: tagAmb(root, 'Batch · collect a full day', -9, Y + 5.6, 1, 0.64), tw: tagAmb(root, 'Results tomorrow', -2.6, Y + 7.4, -5, 0.6),
        rv: tagInk(root, 'Stream · one event at a time', 7, Y + 6.6, 0, 0.64, PAL.cyan), n: lbl(root, '', { size: 0.62, color: '#e6ffd6', bg: GREEN_BG, border: PAL.lime, font: MONO }, 1.2, Y + 4.0, 4.2),
      };
      return { tk, water, tw, pipe, rain, rv, gt, dr, db, res, L, tRes: K.say('Batch processing is like'), tNight: K.say('compute it once at night', -0.2), tTmr: K.say('see the results tomorrow', -0.1), tFlow: K.say('But the river never stops', -0.3), tOne: K.say('handles each event as it comes', -0.1), tMin: K.say('with results in minutes'), tPick: K.say('If tomorrow is soon enough', -0.2), tPick2: K.say('If you can\'t wait', -0.1) };
    },
    update(s, lt, d, K) {
      camKeys(K, lt, [[0, [-10, 14, 24], [-6, 2, -0.5]], [s.tNight, [-9, 13, 22], [-6, 2, -1]], [s.tFlow + 0.8, [1, 15, 28], [2.6, 1.5, -1]], [s.tPick, [3, 15, 27], [4, 1.5, -1]], [s.tPick + 1.2, [2, 18, 32], [2, 1, 0]], [d, [3, 18.5, 33], [2, 1, 0]]], 38);
      K.fx.dof(0.52, 0.3, 1.6);
      // 水库：慢慢蓄满，夜里一次放空
      const fillK = P(lt, 0.8, s.tNight - 0.2), drain = eIO(P(lt, s.tNight, s.tNight + 1.5)), lv = Math.max(0.02, 3.3 * fillK * (1 - drain));
      s.water.scale.y = lv; s.water.position.set(-9, Y + 0.42 + lv / 2, 1);
      s.rain.forEach((p, i) => { const u = (lt * 0.55 + i / 26 * 3.1) % 1, sx = -20 + rnd(i) * 3, sz = -6 + rnd(i * 3) * 12; p.at(...arc([sx, Y + 3 + rnd(i * 5) * 3, sz], [-9 + (rnd(i * 2) - 0.5) * 2.6, Y + 0.6 + lv, 1 + (rnd(i * 9) - 0.5) * 2.6], u, 3)).show(lt < s.tNight - 0.6 + u ? Math.min(P(u, 0, 0.15), 1 - P(u, 0.92, 1)) * P(lt, 0, 0.6) : 0); });
      s.pipe.flow(lt * 2).draw(drain).alpha(lt > s.tNight ? 1 - P(lt, s.tTmr + 1.5, s.tTmr + 2.2) : 0);
      s.tw.blink(lt).load(0.25 + 0.75 * pulse(lt, s.tNight + 0.3, s.tTmr + 1.2, 0.4));
      s.tk.color(PAL.amber);
      // 河：一直在流，过一条算一条
      const on = eOut(P(lt, s.tFlow, s.tFlow + 0.8));
      s.rv.flow(lt); const near = s.dr.update(lt, 1); s.gt.open(1).lamp(near > 0.3 && on > 0.5 ? PAL.lime : PAL.cyan);
      const per = 1 / (0.075 * 18), k0 = Math.ceil(s.tOne / per); let n = 0;
      s.res.forEach((r) => r.show(0));
      for (let k = k0; k * per <= lt; k++) { const t0 = k * per, u = P(lt, t0, t0 + 0.9); if (u >= 1) { n++; continue; } s.res[k % 10].at(...arc([7, Y + 1.2, 0.4], [1.2, Y + 2.9, 4.2], eIO(u), 1.8)).show(1 - P(u, 0.85, 1)); }
      s.db.fill(clamp(0.08 + n * 0.035)).color(PAL.lime, 1.6);
      s.L.n.set(`${n} counted`).show(inn(lt, s.tOne)); s.L.rv.show(on);
      s.L.tk.show(inn(lt, s.tRes)); s.L.tw.show(inn(lt, s.tTmr));
    },
    hud(s, lt, d, H) {
      const o = fadeOut(lt, d), a = inn(lt, s.tPick) * o, b = inn(lt, s.tPick2) > 0.5;
      H.card(60, 640, 500, { tag: 'WHICH ONE', title: 'How long can you wait?', lines: [['Until tomorrow → batch, simpler', H.COL.amber], ...(b ? [['Only minutes → streaming', H.COL.lime]] : [])], color: H.COL.cyan, a, size: 25 });
    },
  },

  // ───────── 拆开来数 ─────────
  mr: {
    mood: 'action', stage: 'Basics · Split up the counting',
    build(K) {
      const root = K.root;
      place(root, island({ r: 16, seed: 24, tiles: true }), 0, 0, 0);
      const gt = place(root, gate({ w: 3.6, h: 3.8, color: PAL.cyan }), -9, Y, 0); gt.g.rotation.y = Math.PI / 2;
      const gL = tagInk(root, 'Map · ad_id % 3', -9, Y + 6.3, 0, 0.62, PAL.cyan);
      const counts = [2, 7, 3, 6, 1, 5, 3, 4, 2]; // ad0..ad8（示意）
      const NZ = [-6, 0, 6], BX = [-2.0, 0.4, 2.8];
      const pads = NZ.map((z, n) => { const p = mesh(new RoundedBoxGeometry(7.4, 0.3, 3.0, 2, 0.1), mat(0x2a2850, { rough: 0.5 })); p.position.set(0.4, Y + 0.15, z); root.add(p); const e = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.05, 3.1), glowMat(NODE[n], 0.9, { opacity: 0.22, additive: true })); e.position.set(0.4, Y + 0.32, z); root.add(e); const pg = new THREE.Group(); root.add(pg); pg.add(p, e); return pg; });
      const solo = place(root, tower({ h: 5, w: 3, d: 3, color: 0x3b3f82, seed: 241 }), 0.4, Y, 0), soloL = tagBad(root, 'One machine: can\'t keep up', 0.4, Y + 8.2, 0, 0.66);
      const crowd = Array.from({ length: 34 }, (_, i) => ({ z0: (rnd(i * 5 + 2) - 0.5) * 9, z1: (rnd(i * 3 + 8) - 0.5) * 5, b: place(root, bit({ color: 0xdfe6ff, scale: 0.62 })) }));
      const bars = counts.map((c, ad) => { const n = ad % 3, k = Math.floor(ad / 3); const b = place(root, bar(NODE[n]), BX[k], Y + 0.3, NZ[n]); return { b, n, k, c, ad, x: BX[k], z: NZ[n], L: lbl(root, '', { size: 0.5, color: '#f4f1ff', bg: INK_BG, font: MONO }) }; });
      const nL = NZ.map((z, n) => lbl(root, `Node ${n}`, { size: 0.55, color: '#e0e1ff', bg: null }, -5.4, Y + 0.3, z));
      // 点击流：按广告打乱
      const seq = []; counts.forEach((c, ad) => { for (let i = 0; i < c; i++) seq.push(ad); });
      const order = seq.map((ad, i) => ({ ad, r: rnd(i * 7 + 3) })).sort((a, b) => a.r - b.r).map((o) => o.ad);
      const tM = K.say('Map routes by ad ID'), tA = K.say('Aggregation nodes count in memory'), tR = K.say('Reduce then merges'), tG = K.say('into one overall ranking');
      const span = tR - 0.6 - (tM - 0.4);
      const flow = order.map((ad, i) => ({ ad, s0: tM - 1.4 + (i / order.length) * span, z0: (rnd(i * 5 + 1) - 0.5) * 5, b: place(root, bit({ color: 0xdfe6ff, scale: 0.62 })) }));
      flow.forEach((f) => { f.tMap = f.s0 + 1.2; f.tIn = f.tMap + 1.1; });
      const cand = []; [0, 1, 2].forEach((n) => { const mine = bars.filter((b) => b.n === n).sort((a, b) => b.c - a.c).slice(0, 2); mine.forEach((b, j) => cand.push({ ...b, t0: tR + 0.2 + (n * 2 + j) * 0.18 })); });
      const rank = [...cand].sort((a, b) => b.c - a.c);
      const pod = podium(root, 11, 0.5);
      cand.forEach((c) => { c.pk = place(root, packet(NODE[c.n], 0.55)); c.cl = lbl(root, `ad${c.ad} · ${c.c}`, { size: 0.5, color: '#f4f1ff', bg: INK_BG, border: NODE[c.n], font: MONO }); c.r = rank.indexOf(c); });
      const crownL = tagOk(root, 'Global top 3', 11, Y + 6.2, 0.5, 0.66);
      const rL = tagInk(root, 'Reduce', 11, Y - 0.2, 3.6, 0.6, PAL.amber);
      return { pads, solo, soloL, crowd, tOver: K.say('One machine can\'t keep up'), tSplit: K.say('split the work into three steps', -0.2), gt, gL, bars, nL, flow, cand, pod, crownL, rL, tM, tA, tR, tG, tWin: K.say('the merge never misses a winner') };
    },
    update(s, lt, d, K) {
      camKeys(K, lt, [[0, [-8, 17, 27], [-3, 2, 0]], [s.tOver, [-8, 18, 26], [-3, 1.5, 0]], [s.tM, [-11, 20, 26], [-3, 1, 0]], [s.tA, [-6, 22, 27], [-1, 1.5, 0]], [s.tR + 0.3, [4, 21, 27], [4, 2, 0]], [d, [4, 20, 27], [2.6, 2, 0]]], 36);
      K.fx.dof(0.52, 0.3, 1.6);
      // 第一幕：一台机器，点击越堆越多；拆分后沉下去，换上三个节点
      const gone = eIn(P(lt, s.tSplit, s.tSplit + 0.7)), up = eBack(P(lt, s.tSplit + 0.5, s.tSplit + 1.1)), heat = P(lt, s.tOver - 2, s.tOver + 0.5);
      s.solo.hot(heat).load(1).blink(lt); s.solo.g.position.y = Y - gone * 9; s.solo.g.visible = gone < 0.99; s.soloL.show(pulse(lt, s.tOver, s.tSplit + 0.2, 0.25));
      s.crowd.forEach((c, i) => {
        const t0 = 0.4 + i * (s.tOver + 0.6) / 34, k = P(lt, t0, t0 + 2.2), stay = i % 3 > 0 || i > 20, stop = -1.9 - (i % 7) * 0.95 - (stay ? 0.4 : 0);
        const x = stay ? lerp(-15.5, stop, eOut(k)) : lerp(-15.5, 0, k), z = lerp(c.z0, stay ? c.z1 : 0, eIO(k));
        c.b.at(x, Y + hop((lt * 2.4 + i * 0.37) % 1) * 0.25, z).face(Math.PI / 2).tint(stay && k >= 1 ? mixCol(heat) : 0xdfe6ff).show(lt < t0 ? 0 : (stay ? 1 : 1 - P(k, 0.85, 1)) * (1 - gone));
      });
      s.pads.forEach((p) => { p.visible = up > 0.01; p.scale.setScalar(Math.max(0.001, up)); });
      s.bars.forEach((B) => { B.b.g.visible = up > 0.5; });
      s.gt.g.visible = up > 0.01; s.gt.g.scale.setScalar(Math.max(0.001, up)); s.pod.g.visible = up > 0.01;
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
        B.L.g.position.set(B.x, Y + 0.3 + B.b.h(n) + 0.55, B.z); B.L.set(`ad${B.ad}·${n}`).show(n > 0 ? eOut(P(lt, s.tA - 1.2, s.tA - 0.6)) * (1 - P(lt, s.tR - 0.2, s.tR + 0.3) * (lead ? 0 : 0.6)) : 0);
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
      s.crownL.show(0); s.rL.set(lt > s.tG + 0.6 ? 'Reduce · top 3 (example)' : 'Reduce', lt > s.tG + 0.6 ? '#e6ffd6' : '#e0e1ff').show(eOut(P(lt, s.tR - 0.4, s.tR)));
      s.gL.show(eOut(P(lt, s.tM - 0.2, s.tM + 0.3)));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tWin - 0.4, s.tWin + 0.2)) * out(lt, d);
      H.card(1330, 756, 530, { tag: 'WHY IT WORKS', title: 'One ad, one node', lines: [['Each node counts fully, then merge', H.COL.mute], ['9 ads and a top 3, as an example', H.COL.dim]], color: H.COL.lime, a, size: 23 });
    },
  },

  // ───────── 切窗口 ─────────
  window: {
    portrait: { view: { w: 1080, cx: 540, cy: 660 } },
    mood: 'calm', stage: 'How · Cut it into windows',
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
      const tS = K.say('For what\'s hot in the last few minutes'), steps = [0, 1, 2, 3].map((k) => tS + 0.6 + k * 1.7);
      // 切之前：没有尽头的流
      const lanes = [-1, 0, 1].map((z) => { const b = beam([[-30, Y + 0.35, z], [0, Y + 0.35, z], [30, Y + 0.35, z]], { color: PAL.cyan, r: 0.05, k: 0.9, dash: 40 }); root.add(b.g); return b; });
      const drift = Array.from({ length: 22 }, (_, i) => ({ z: (rnd(i * 4 + 1) - 0.5) * 2.4, ph: i / 22, b: place(root, bit({ color: C.click, scale: 0.6 })) }));
      const endL = tagInk(root, 'No end', 0, Y + 3.0, 0, 0.7, PAL.cyan), multi = tagOk(root, '', X(3), Y + 0.2, 4.4, 0.6);
      return { lanes, drift, endL, multi, star: pts.findIndex((p) => p.i === 3), tCut: K.say('Cut it into windows', 0.2), trays, tl, cl, pts, cur, frames, fl, counts, X, W, tS, steps, tSweep: [K.say('For clicks per minute', -0.6), K.say('with no overlap', 0.6)], tOv: K.say('These windows overlap') };
    },
    update(s, lt, d, K) {
      camKeys(K, lt, [[0, [-3, 14, 24], [-1, 1.5, 0]], [s.tSweep[0], [-3, 14, 23], [-2, 1.5, 0]], [s.tSweep[1], [0, 15, 24], [0, 1.5, 0]], [d, [3, 17, 25], [1.5, 2, 0]]], 38);
      K.fx.dof(0.52, 0.3, 1.6);
      const cx = lerp(-13.2, 13.2, P(lt, s.tSweep[0], s.tSweep[1])), sliding = P(lt, s.tS - 0.4, s.tS + 0.2);
      s.cur.position.set(cx, Y, 0); s.cur.visible = lt > s.tSweep[0] - 0.2 && lt < s.tS;
      const cutK = P(lt, s.tCut + 0.4, s.tCut + 1.6);
      s.lanes.forEach((b) => b.flow(lt * 1.5).draw(1).alpha(1 - cutK)); s.endL.show(pulse(lt, 0.6, s.tCut + 0.4, 0.3));
      s.drift.forEach((o, i) => { const x = -21 + 42 * ((lt * 0.11 + o.ph) % 1); o.b.at(x, Y + 0.25 + Math.sin(lt * 3 + i) * 0.08, o.z).face(Math.PI / 2).tint(C.click).show(Math.min(P(x, -21, -17), 1 - P(x, 17, 21)) * (1 - cutK)); });
      s.trays.forEach((t, i) => { const k = eBack(P(lt, s.tCut + i * 0.16, s.tCut + 0.4 + i * 0.16)); t.g.visible = k > 0.01; t.g.scale.setScalar(Math.max(0.001, k)); });

      const nIn = s.steps.filter((t, k) => k > 0 && lt >= t).length;
      s.multi.set(`This click: in ${nIn} windows`).show(lt > s.steps[1] ? 1 : 0);
      s.pts.forEach((p, pi) => { const hi = pi === s.star && lt > s.tS; const t0 = s.tSweep[0] + ((p.x + 13.2) / 26.4) * (s.tSweep[1] - s.tSweep[0]), k = P(lt, t0 - 0.5, t0); p.b.at(p.x, lerp(Y + 4.5, Y + 0.31, eIn(k)), p.z).face(0.2).tint(hi ? PAL.lime : C.click, hi ? 0.6 : 0.32).squash(k > 0.98 && k < 1 ? 0.8 : 1).show(k > 0 ? (hi ? 1.45 : 1) : 0); });
      s.trays.forEach((t, i) => { const x1 = s.X(i) + s.W / 2, x0 = x1 - s.W, inC = cx > x0 && cx < x1 && lt < s.tS; t.glow(inC ? 1 : 0.35); });
      s.cl.forEach((l, i) => { const x1 = s.X(i) + s.W / 2; const t1 = s.tSweep[0] + ((x1 + 13.2) / 26.4) * (s.tSweep[1] - s.tSweep[0]); l.show(eBack(P(lt, t1, t1 + 0.35)) * (1 - 0.6 * sliding)); });
      s.tl.forEach((l, i) => l.show(eOut(P(lt, s.tCut + 0.3 + i * 0.16, s.tCut + 0.6 + i * 0.16))));
      // 滑动窗口：每步右移一分钟，旧窗口留下淡影
      let cur = -1; s.steps.forEach((t, k) => { if (lt >= t) cur = k; });
      s.frames.forEach((g, k) => {
        const a = lt < s.steps[k] ? 0 : k === cur ? 1 : 0.28;
        const rise = eOut(P(lt, s.steps[k], s.steps[k] + 0.5));
        g.visible = a > 0.01; g.position.set(s.X(k + 1), Y + 0.35 + (k === cur ? 0 : 0) + (1 - rise) * 1.5, (k - cur) * 0.0);
        g.userData.set(a, k === cur ? PAL.lime : PAL.indigo);
        const sum = s.counts[k] + s.counts[k + 1] + s.counts[k + 2];
        const L = s.fl[k]; L.g.position.set(s.X(k + 1), Y + 3.4, 0); L.set(`Last 3 minutes = ${sum}`).show(k === cur ? rise : 0);
      });
    },
    hud(s, lt, d, H, K) {
      const o = out(lt, d);
      const a1 = pulse(lt, K.say('use tumbling windows', -0.4), s.tS - 0.3, 0.35);
      H.card(1330, 730, 530, { tag: 'TUMBLING', title: 'One ledger per minute', lines: [['No overlap → clicks per minute', H.COL.mute]], color: H.COL.amber, a: a1, size: 24 });
      const a2 = eOut(P(lt, s.tS + 0.2, s.tS + 0.8)) * o;
      H.card(1330, 700, 530, { tag: 'SLIDING', title: 'Every minute, look back', lines: [['Overlap → what\'s hot lately', H.COL.mute], ['Example: looks back 3 minutes', H.COL.dim]], color: H.COL.lime, a: a2, size: 24 });
    },
  },

  // ───────── 两个时间 ─────────
  time: {
    mood: 'calm', stage: 'Key idea · Two times',
    build(K) {
      const root = K.root;
      place(root, island({ r: 5.2, seed: 33, deco: false, top: 0x3b4f72 }), -17, -0.8, 5);
      const bb = place(root, billboard(PAL.amber, 0.9), -18, Y - 0.8, 3.8); bb.g.rotation.y = 0.7;
      place(root, island({ r: 11, seed: 34, tiles: true }), 6, 0, 0);
      const tA = place(root, tray(5.4, 3.4, PAL.indigo, { lid: false }), 3.2, Y, -0.5), tB = place(root, tray(5.4, 3.4, PAL.indigo, { lid: false }), 9.2, Y, -0.5);
      const lA = lbl(root, 'Window 12:00', { size: 0.62, color: '#dcdaff', bg: null, font: MONO }, 3.2, Y + 0.2, 1.9), lB = lbl(root, 'Window 12:01', { size: 0.62, color: '#dcdaff', bg: null, font: MONO }, 9.2, Y + 0.2, 1.9);
      const ck = place(root, clock(1.3), 6.2, Y, -6);
      const ckL = lbl(root, '', { size: 0.6, color: '#cfefff', bg: INK_BG, border: PAL.cyan, font: MONO }, 6.2, Y + 6.6, -6);
      const net = place(root, cloudPuff(5), -7, Y + 4.2, 8.5);
      const netL = tagInk(root, 'Network · queue · retry', -7, Y + 6.6, 8.5, 0.55);
      const fast = beam([[-15, Y, 6], [-9, Y + 1.6, 5.6], [-3, Y + 1.4, 4.4], [1.5, Y + 0.6, 3.2]], { color: C.click, r: 0.06, k: 1.0 });
      const slow = beam([[-15, Y, 6], [-10.5, Y + 3.5, 9], [-7, Y + 5.2, 9.5], [-3.5, Y + 3.6, 7.5], [-0.5, Y + 1.4, 4.6], [1.5, Y + 0.6, 3.2]], { color: PAL.indigo, r: 0.05, k: 0.9 });
      root.add(fast.g, slow.g);
      const tE = K.say('Event time is'), tPr = K.say('Processing time is'), tNet = K.say('Networks and queues'), tBad = K.say('but late clicks'), tFix = K.say('assign windows by event time');
      const B = [ // 事件秒（12:00 之后）、出发、路线、到达
        { e: 57, s0: tE + 0.2, path: slow, arr: tNet + 1.6 }, { e: 58, s0: tE + 0.7, path: fast, arr: tPr + 0.6 }, { e: 59, s0: tE + 1.2, path: slow, arr: tBad - 0.2 },
      ].map((o, i) => ({ ...o, b: place(root, bit({ color: C.click, scale: 0.95 })), L: lbl(root, `At 12:00:${o.e}`, { size: 0.52, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO }), rx: 3.2 + (i - 1) * 1.4 }));
      const bad = tagBad(root, '✕ Wrong minute', 9.2, Y + 3.6, -0.5, 0.66), good = tagOk(root, '✓ Goes to 12:00', 3.2, Y + 3.6, -0.5, 0.66);
      const boom = place(root, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.4, up: 1.6 }), 9.2, Y + 0.6, -0.5);
      // 处理时间：开场 12:00:55，到最后一颗到达时恰为 12:01:10（示意）
      const proc = (lt) => 55 + 15 * clamp((lt - tE) / (tBad - 0.2 - tE));
      return { bb, tA, tB, lA, lB, ck, ckL, net, netL, fast, slow, B, bad, good, boom, proc, tE, tPr, tNet, tBad, tFix };
    },
    update(s, lt, d, K) {
      camKeys(K, lt, [[0, [-10, 15, 28], [-5, 2, 3]], [s.tNet, [-4, 16, 29], [-1, 2.5, 2]], [s.tBad - 0.3, [6, 13, 20], [5.6, 2, -0.5]], [d, [5, 12, 19], [5.6, 2, -0.5]]], 38);
      K.fx.dof(0.52, 0.28, 1.6);
      const pr = s.proc(lt); s.ck.set((pr % 60) / 60); s.ckL.set(`Processing time ${fmtT(pr)}`).show(eOut(P(lt, s.tPr - 0.3, s.tPr + 0.3)));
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
      H.card(1330, 636, 530, { tag: 'EVENT TIME', title: 'When the click happened', lines: [['Sent along with the click', H.COL.mute]], color: H.COL.amber, a, size: 24 });
      const a2 = eOut(P(lt, s.tPr - 0.2, s.tPr + 0.4)) * (1 - eIn(P(lt, s.tBad - 0.4, s.tBad)));
      H.card(1330, 764, 530, { tag: 'PROCESSING TIME', title: 'When the server handled it', lines: [['Read from the server\'s own clock', H.COL.mute]], color: H.COL.cyan, a: a2, size: 24 });
      const a3 = eOut(P(lt, s.tFix + 0.5, s.tFix + 1.0)) * out(lt, d);
      H.card(1380, 640, 490, { tag: 'TRADE-OFF', title: 'Accurate, but more work', lines: [['Must handle late, unordered data', H.COL.amber], ['Client clocks can be wrong too', H.COL.mute]], color: H.COL.amber, a: a3, size: 24 });
    },
  },

  // ───────── 首领一：迟到的点击 ─────────
  late: {
    portrait: { view: { w: 1080, cx: 540, cy: 660 } },
    mood: 'action', stage: 'Problem · Late clicks',
    build(K) {
      const D = timeDeck(K);
      const tPass = K.say('once the clock passes twelve oh one', 0.3), tClose = K.say('close the previous minute', 0.2), tArr = K.say('the ledger is already closed', -0.2);
      const lb = place(K.root, bit({ color: C.click, scale: 1.4 }));
      const lbL = lbl(K.root, 'Happened 12:00:59', { size: 0.6, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO });
      const miss = tagBad(K.root, '✕ Missed', -3.8, Y + 4.2, 1.2, 0.85), short = tagBad(K.root, 'One click short', 11.2, Y + 5.6, 1.5, 0.66);
      const boom = place(K.root, burst({ color: PAL.red, n: 26, size: 0.16, spread: 2.4, up: 2.4 }), ex(59), Y + 1.4, 0.6);
      const proc = (lt) => keys(lt, [[0.5, 50], [tPass, 60], [tClose, 61.5], [tArr, 70]], (x) => x);
      return { D, lb, lbL, miss, short, boom, tClose, tArr, proc, tHit: tArr };
    },
    update(s, lt, d, K) {
      const D = s.D;
      K.fx.mood(0xff2244, 0.5 + 0.12 * Math.sin(lt * 2));
      camKeys(K, lt, [[0, [-10, 16, 27], [-1, 2.5, 1]], [s.tClose - 0.5, [-5, 15, 25], [0, 2.5, 0]], [s.tArr + 0.2, [-3, 14, 24], [0.6, 2.5, 0]], [d, [-2, 14, 24], [0.6, 2.5, 0]]], 38);
      K.fx.dof(0.52, 0.28, 1.6);
      const pr = s.proc(lt), lid = eOut(P(lt, s.tClose, s.tClose + 0.45));
      deckBase(D, lt, pr, { lidA: lid });
      // 结账：结果包飞到聚合库
      const kr = P(lt, s.tClose + 0.4, s.tClose + 1.6), rp = arc([-3.8, Y + 1.6, 0], [11.2, Y + 3.6, 1.5], eIO(kr), 4);
      D.res.at(...rp).show(kr > 0 && kr < 1 ? 1 : 0); D.resL.g.position.set(rp[0], rp[1] + 1.1, rp[2]); D.resL.set('ad1 = 2').show(kr > 0 && kr < 0.95 ? 1 : 0);
      D.dbL.set(lt > s.tClose + 1.6 ? 'Store ad1 · 12:00 = 2' : 'Aggregate store').show(kr > 0.6 && kr < 1 ? 0 : 1);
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
    mood: 'action', stage: 'Solution · Watermark',
    build(K) {
      const D = timeDeck(K, { wallOn: true });
      const tW = K.say('a watermark: an estimate'), tEnd = K.say('When the clock passes twelve oh one'), tCross = K.say('Wait until the watermark passes'), tKeep = K.say('The window is still that one minute'), tLate = K.say('A late click that arrives before then', -0.3), tShut = K.say('is still counted', 0.4);
      // 处理时间与水位线（示意：水位线落后 12 秒）
      const proc = (lt) => keys(lt, [[0.4, 48], [tEnd, 60.5], [tShut, 72], [tShut + 3, 76]], (x) => x);
      const wmk = (lt) => proc(lt) - 12;
      const lb = place(K.root, bit({ color: C.click, scale: 1.4 }));
      const lbL = lbl(K.root, 'Happened 12:00:59', { size: 0.6, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber, font: MONO });
      const endL = lbl(K.root, 'End 12:01:00', { size: 0.55, color: '#cfefff', bg: INK_BG, border: PAL.cyan, font: MONO }, ex(59.9), Y + 7.8, 0);
      const keepL = tagInk(K.root, 'Window [12:00, 12:01) unchanged', -3.8, Y + 4.9, 0, 0.6, PAL.lime);
      const wait = tagInk(K.root, 'Not yet · wait for watermark', -3.8, Y + 4.9, 0, 0.6, PAL.cyan);
      const ok = tagOk(K.root, '✓ Counted', -3.8, Y + 4.9, 0, 0.72);
      return { D, proc, wmk, lb, lbL, endL, wait, ok, tW, tEnd, tLate, tShut, tCross, tKeep, keepL };
    },
    update(s, lt, d, K) {
      const D = s.D;
      camKeys(K, lt, [[0, [-3, 17, 27], [0, 2.8, 0]], [s.tLate, [-5, 15, 24], [-1.5, 2.5, 0]], [d, [-3, 15, 24], [0.5, 2.5, 0]]], 38);
      K.fx.dof(0.52, 0.28, 1.6);
      const pr = s.proc(lt), w = s.wmk(lt), lid = eOut(P(lt, s.tShut, s.tShut + 0.45));
      const inLate = lt > s.tLate + 0.6;
      deckBase(D, lt, pr, { lidA: lid, cntN: inLate ? 3 : 2, cntCol: inLate ? '#e6ffd6' : '#ffe7b0' });
      // 水位线
      const wa = eOut(P(lt, 0.4, 1.2)); D.W.g.position.set(ex(clamp(w, 0, 75)), Y + 0.32, 0); D.W.show(wa, lt);
      D.wL.g.position.set(ex(clamp(w, 0, 75)), Y + 6.3, 0); D.wL.set(`Watermark ${fmtT(w)}`).show(wa);
      s.endL.set(lt > s.tCross ? 'Window end 12:01:00' : 'End 12:01:00').show(pulse(lt, s.tEnd - 0.3, s.tShut + 0.8, 0.3));
      s.wait.show(pulse(lt, s.tEnd + 0.2, s.tKeep - 0.2, 0.25)); s.keepL.show(pulse(lt, s.tKeep, s.tLate + 0.5, 0.25)); s.ok.show(pulse(lt, s.tLate + 0.7, s.tShut + 0.2, 0.2));
      // 结果包：水位线越过终点后才输出，带着 3
      const kr = P(lt, s.tShut + 0.4, s.tShut + 1.6), rp = arc([-3.8, Y + 1.6, 0], [11.2, Y + 3.6, 1.5], eIO(kr), 4);
      D.res.at(...rp).color(PAL.lime).show(kr > 0 && kr < 1 ? 1 : 0); D.resL.g.position.set(rp[0], rp[1] + 1.1, rp[2]); D.resL.set('ad1 = 3').show(kr > 0 && kr < 0.95 ? 1 : 0);
      D.dbL.set(lt > s.tShut + 1.6 ? 'Store ad1 · 12:00 = 3' : 'Aggregate store').show(kr > 0.6 && kr < 1 ? 0 : 1);
      // 迟到的那张：水位线还没过终点，照样进托盘
      const k = P(lt, 0.6, s.tLate), q = D.route.at(Math.pow(k, 0.8));
      let p;
      if (lt < s.tLate) p = [q.x, q.y - 0.4 + hop((lt * 1.6) % 1) * 0.2, q.z];
      else { const kb = P(lt, s.tLate, s.tLate + 0.7); p = arc([2, Y + 0.3, 4.2], [ex(52), Y + D.tA.floor, 0], eIO(kb), 2.4); }
      const inside = lt > s.tLate + 0.7, gone = 1 - 0.999 * eOut(clamp(lid * 1.3 - 0.3));
      s.lb.at(...p).face(0).tint(inside ? PAL.lime : C.click, inside ? 0.5 : 0.32);
      s.lb.show(inside ? gone : 1); s.lbL.g.position.set(p[0], p[1] + 2.2, p[2]); s.lbL.show(inside ? (1 - P(lt, s.tShut - 0.4, s.tShut)) : 1);
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tW + 0.6, s.tKeep - 0.2, 0.35);
      H.card(1330, 692, 530, { tag: 'WATERMARK', title: 'How far is event time?', lines: [['An estimate, behind the clock', H.COL.mute], ['Example: 12 seconds behind', H.COL.dim]], color: H.COL.cyan, a, size: 24 });
      const b = eOut(P(lt, s.tKeep, s.tKeep + 0.5)) * out(lt, d);
      H.card(1330, 692, 530, { tag: 'WINDOW', title: 'Same window, later close', lines: [['Which window: event time', H.COL.mute], ['When to close: watermark', H.COL.cyan]], color: H.COL.lime, a: b, size: 24 });
    },
    cues: (K, s) => [[s.tLate + 0.7, 'pass', 0.6], [s.tShut, 'lock', 0.6], [s.tShut + 1.6, 'chime', 0.5]],
  },
  // ───────── 取舍：等多久 ─────────
  wait: {
    mood: 'calm', stage: 'Trade-off · How long to wait',
    build(K) {
      const root = K.root;
      place(root, island({ r: 16, seed: 181, tiles: true }), 0, 0, 0);
      const X = (i) => -10.5 + i * 2.1, cnt = [6, 5, 3, 2, 1, 1]; // 晚到时长的分布（示意）：大多准时，尾巴很长
      const strip = mesh(new RoundedBoxGeometry(23, 0.22, 2.6, 3, 0.1), mat(0x23244a, { rough: 0.6 })); strip.position.set(0, Y + 0.11, 0); root.add(strip);
      const bs = []; cnt.forEach((c, i) => { for (let j = 0; j < c; j++) bs.push({ i, j, x: X(i), t0: 0.5 + i * 0.28 + j * 0.16, b: place(root, bit({ color: C.click, scale: 0.85 })) }); });
      const late = place(root, bit({ color: C.click, scale: 1.0 })), lateL = tagBad(root, 'Always something later', 0, 0, 0, 0.6);
      const W = place(root, wall(5.6, 3.6, C.wm), 0, Y + 0.2, 0), wL = lbl(root, 'Close here', { size: 0.62, color: '#cfefff', bg: INK_BG, border: PAL.cyan });
      const side = place(root, tank({ r: 1.5, h: 2.0, color: PAL.amber }), 8.6, Y, 5.4), sideL = tagAmb(root, 'Side output → fix later', 8.6, Y + 0.2, 8.0, 0.6);
      const f1 = place(root, flag(PAL.cyan, 3.4), X(1) + 1.05, Y, 3.2), f2 = place(root, flag(PAL.amber, 3.4), X(5) + 1.05, Y, 3.2);
      const f1L = tagInk(root, 'Dashboard · wait less', X(1) + 1.05, Y + 0.1, 4.6, 0.62, PAL.cyan), f2L = tagAmb(root, 'Billing · wait more', X(5) + 1.05, Y + 0.1, 4.6, 0.62);
      const ax = [lbl(root, 'On time', { size: 0.55, color: '#dcdaff', bg: null }, X(0), Y + 0.1, 2.0), lbl(root, 'Later and later →', { size: 0.55, color: '#dcdaff', bg: null }, X(4), Y + 0.1, 2.0)];
      return { X, bs, late, lateL, W, wL, side, sideL, f1, f2, f1L, f2L, ax, tShort: K.say('Wait less'), tLong: K.say('Wait longer', -0.1), tEver: K.say('And however long you wait'), tSide: K.say('to a side output', -0.3), tA: K.say('A dashboard needs speed', -0.2), tB: K.say('Billing needs accuracy', -0.2) };
    },
    update(s, lt, d, K) {
      camKeys(K, lt, [[0, [-4, 12, 24], [-2, 2, 0]], [s.tShort, [-3, 12, 24], [-1.5, 2.2, 0]], [s.tEver, [1, 13, 25], [1, 2.2, 0.5]], [s.tSide + 1, [1.5, 14, 25], [1.5, 1.8, 1]], [d, [1, 15, 26], [1.5, 1.6, 1]]], 38);
      K.fx.dof(0.44, 0.36, 1.3);
      const xs = s.X(1) + 1.05, xl = s.X(5) + 1.05, sideP = [8.6, Y + 0.5, 5.4];
      const x = keys(lt, [[s.tShort - 0.4, -12], [s.tShort + 0.7, xs], [s.tLong, xs], [s.tLong + 1.8, xl], [s.tA, xl], [s.tA + 0.9, xs], [s.tB, xs], [s.tB + 0.9, xl]]), wa = inn(lt, s.tShort - 0.5);
      s.x = x; s.W.g.position.x = x; s.W.show(wa, lt); s.wL.g.position.set(x, Y + 6.6, 0); s.wL.show(wa);
      let miss = 0;
      s.bs.forEach((o) => {
        const k = P(lt, o.t0, o.t0 + 0.45), ok = o.x < x, judged = lt > s.tShort - 0.2; if (!ok) miss++;
        o.b.at(o.x, lerp(Y + 6, Y + 0.22 + o.j * 0.78, eIn(k)), 0).face(0).tint(!judged ? C.click : ok ? PAL.lime : PAL.red, 0.3).show(k > 0 ? 1 : 0);
      });
      s.miss = miss + (lt > s.tEver ? 1 : 0);
      // 更晚的那一个：慢慢走来，撞上已经结账的线，被送进侧输出
      const kw = P(lt, s.tEver - 0.2, s.tSide), ks = P(lt, s.tSide, s.tSide + 1.2), p = ks > 0 ? arc([5.0, Y + 0.25, 0.4], sideP, eIO(ks), 3) : [lerp(12, 5.0, kw), Y + 0.25 + hop((lt * 2) % 1) * 0.25, 0.4];
      s.late.at(...p).face(ks > 0 ? 0.6 : -Math.PI / 2 + 0.5).tint(ks > 0.5 ? PAL.amber : PAL.red, 0.5).show(inn(lt, s.tEver - 0.4)); s.lateL.g.position.set(p[0], p[1] + 2.0, p[2]); s.lateL.show(pulse(lt, s.tEver, s.tSide + 0.1, 0.25));
      const sk = eBack(P(lt, s.tSide - 0.9, s.tSide - 0.3)); s.side.g.visible = sk > 0.01; s.side.g.scale.setScalar(Math.max(0.001, sk)); s.side.color(PAL.amber); s.sideL.show(inn(lt, s.tSide));
      const fk = (f, t) => { const k = eBack(P(lt, t, t + 0.45)); f.g.visible = k > 0.01; f.g.scale.setScalar(Math.max(0.001, k)); };
      fk(s.f1, s.tA); fk(s.f2, s.tB); s.f1L.show(inn(lt, s.tA + 0.2)); s.f2L.show(inn(lt, s.tB + 0.2));
      s.ax.forEach((l) => l.show(inn(lt, 0.8)));
    },
    hud(s, lt, d, H) {
      const a = inn(lt, s.tShort - 0.2) * fadeOut(lt, d); if (a <= 0) return;
      const w = clamp((s.x + 12) / (s.X(5) + 13.05)), o = H.COL;
      H.panel(620, 706, 680, 172, { accent: o.cyan, a });
      H.txt('Where to draw the line', 646, 750, { size: 28, weight: 800, a }); H.txt('Example', 1274, 750, { size: 22, color: o.dim, align: 'right', a });
      H.statBar(646, 800, 628, 'Wait time', 0.1 + 0.7 * w, { color: w > 0.6 ? o.amber : o.lime, a, size: 24 }); H.statBar(646, 848, 628, 'Missed', clamp(s.miss / 10), { color: s.miss > 2 ? o.red : o.lime, a, size: 24 });
    },
  },

  // ───────── 首领二：宕机重放 ─────────
  once: {
    portrait: { view: { w: 1080, cx: 540, cy: 660 } },
    mood: 'action', stage: 'Problem · Replay after a crash',
    build(K) {
      const D = crashDeck(K);
      const tRead = K.say('The trouble is', -0.4), tSendHi = K.say('send the result downstream'), tFlagHi = K.say('then record how far it has read'), tA = K.say('Send first'), tB = K.say('Record first');
      const dup = tagBad(K.root, '✕ Counted twice', 9.5, Y + 7.1, 0.5, 0.75), lost = tagBad(K.root, '✕ Result lost', 9.5, Y + 7.1, 0.5, 0.75);
      const step = [tagAmb(K.root, '① Send downstream', 5.8, Y + 6.8, 0.3, 0.58), tagAmb(K.root, '② Record offset', -6.5, Y + 4.8, 0.6, 0.58)];
      return { D, dup, lost, step, tRead, tSendHi, tFlagHi, tA, tB, tCrashA: tA + 1.9, tRedoA: tA + 3.0, tCrashB: tB + 1.4 };
    },
    update(s, lt, d, K) {
      const D = s.D;
      K.fx.mood(0xff2244, 0.45 + 0.1 * Math.sin(lt * 2));
      camKeys(K, lt, [[0, [-7, 17, 29], [-2, 2.5, 0]], [s.tSendHi, [-4, 17, 29], [-1, 2.5, 0]], [s.tA, [-2, 16, 28], [0, 2.8, 0]], [d, [-1, 16, 28], [0, 2.8, 0]]], 38);
      K.fx.dof(0.52, 0.3, 1.6); K.fx.bloom(0.4, 0.45, 0.95);
      const phaseB = lt >= s.tB - 0.3;
      // ── 第一幕：先发后记 ──
      let flagOff = 95, hot = 0, dbTxt = 'Store ad1 · 12:00 = —', dbCol = '#ffe7b0';
      if (!phaseB) {
        hot = pulse(lt, s.tCrashA, s.tRedoA, 0.15);
        crashBase(D, lt, { flagOff, hot });
        readEvents(D, lt, s.tRead);
        if (lt >= s.tRedoA) readEvents(D, lt, s.tRedoA);
        const a1 = sendResult(D, lt, s.tA + 0.3, 0), a2 = lt > s.tRedoA + 1.2 && sendResult(D, lt, s.tRedoA + 1.2, 1, { fail: true });
        if (a1) dbTxt = 'Store ad1 · 12:00 = 5';
        if (a2) { dbTxt = 'Store ad1 · 12:00 = 5 + 5'; dbCol = '#ffb3bd'; }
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
        dbTxt = 'Store ad1 · 12:00 = —'; dbCol = '#ffb3bd';
        s.lost.show(eOut(P(lt, s.tCrashB + 1.6, s.tCrashB + 2.0))); s.dup.show(0);
      }
      D.dbL.set(dbTxt, dbCol).show(1); D.db.color(dbCol === '#ffb3bd' ? PAL.red : PAL.amber);
      s.step[0].show(pulse(lt, s.tSendHi - 0.2, s.tA, 0.25)); s.step[1].show(pulse(lt, s.tFlagHi - 0.2, s.tA, 0.25));
      K.cam.shake(0.22 * (pulse(lt, s.tCrashA, s.tCrashA + 0.6, 0.1) + pulse(lt, s.tCrashB, s.tCrashB + 0.6, 0.1)));
      K.fx.flash(1, 0.2, 0.3, 0.2 * (pulse(lt, s.tCrashA, s.tCrashA + 0.35, 0.1) + pulse(lt, s.tCrashB, s.tCrashB + 0.35, 0.1)));
    },
    hud(s, lt, d, H, K) {
      const a1 = pulse(lt, s.tA - 0.2, s.tB - 0.4, 0.3), a2 = eOut(P(lt, s.tB - 0.2, s.tB + 0.3)) * out(lt, d);
      H.card(1330, 700, 530, { tag: 'ORDER A', title: 'Send, then record', lines: [['Crash → old offset, sent again', H.COL.mute]], color: H.COL.red, a: a1, size: 23 });
      H.card(1330, 700, 530, { tag: 'ORDER B', title: 'Record, then send', lines: [['Crash → new offset, never sent', H.COL.mute]], color: H.COL.red, a: a2, size: 23 });
    },
    cues: (K, s) => [[s.tCrashA, 'impact', 0.7], [s.tRedoA + 2.3, 'deny', 0.6], [s.tCrashB, 'impact', 0.7], [s.tCrashB + 1.6, 'deny', 0.6]],
  },

  // ───────── 反击：原子提交 + 幂等写入 ─────────
  atomic: {
    portrait: { view: { w: 1080, cx: 540, cy: 660 } },
    mood: 'action', stage: 'Solution · Two ways',
    build(K) {
      const D = crashDeck(K);
      const cap = new THREE.Group(); K.root.add(cap);
      const cm = glowMat(PAL.lime, 1.6, { opacity: 0.9 });
      const t1 = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.07, 8, 64), cm); cap.add(t1); const t2 = t1.clone(); t2.rotation.y = Math.PI / 2; cap.add(t2);
      const capL = tagOk(K.root, 'Atomic: position + result', 0, 0, 0, 0.62);
      const tBind = K.say('tie them together'), tAtom = K.say('commit the position and the result'), tCrash = K.say('Either neither counts', -0.1), tRedo = tCrash + 0.8, tAll = Math.max(K.say('or both do', 0.3), tRedo + 0.7), tIdem = K.say('Second, make downstream'), tKey = K.say('use ad plus window'), tTwice = K.say('Writing it twice changes nothing'), tEo = K.say('Remember, exactly once');
      const keyL = lbl(K.root, 'Unique key ad1 · 12:00', { size: 0.58, color: '#e6ffd6', bg: GREEN_BG, border: PAL.lime, font: MONO }, 9.5, Y + 6.9, 0.5);
      const once = tagOk(K.root, 'Write = 5, not + 5', 9.5, Y + 8.2, 0.5, 0.66);
      const shield = new THREE.Mesh(new THREE.SphereGeometry(2.6, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(PAL.lime, 0.6, { opacity: 0.16, additive: true, side: THREE.DoubleSide })); shield.position.set(9.5, Y, 0.5); K.root.add(shield);
      return { D, cap, cm, capL, keyL, once, shield, tBind, tAtom, tAll, tIdem, tKey, tTwice, tEo, tCrash, tRedo };
    },
    update(s, lt, d, K) {
      const D = s.D;
      camKeys(K, lt, [[0, [-5, 17, 29], [-1, 2.8, 0]], [s.tIdem - 0.4, [-3, 16, 28], [0, 2.8, 0]], [s.tKey, [7, 13, 21], [6, 3.5, 0]], [d, [8, 13, 22], [6.5, 3.5, 0]]], 38);
      K.fx.dof(0.52, 0.3, 1.6); K.fx.bloom(0.4, 0.45, 0.95);
      // 绑定胶囊：结果包与旗子一起，崩溃时一起回滚，重启后一起提交
      const commit = P(lt, s.tAll - 0.2, s.tAll + 0.8), hot = pulse(lt, s.tCrash, s.tRedo, 0.15);
      const flagOff = lerp(95, 100, eIO(commit));
      crashBase(D, lt, { flagOff, hot }); D.flL.show(1 - P(lt, s.tKey - 1.2, s.tKey - 0.6)); D.qL.show(1 - P(lt, s.tKey - 1.2, s.tKey - 0.6));
      const bound = eOut(P(lt, s.tBind, s.tBind + 0.6));
      s.cap.position.set(1.5, Y + 2.6, 3.6); s.cap.rotation.set(lt * 0.8, lt * 1.1, 0); s.cap.visible = bound > 0.01 && commit < 1; s.cap.scale.setScalar(Math.max(0.001, bound * (1 - commit)));
      setGlow(s.cm, hot > 0.3 ? PAL.red : PAL.lime, 1.6);
      s.capL.g.position.set(1.5, Y + 4.9, 3.6); s.capL.show(bound * (1 - P(commit, 0.6, 1)) * (1 - hot));
      // 结果包：崩溃时随胶囊一起消失（都不算），重启后与 offset 一起提交
      const ra = lt < s.tCrash ? bound : lt < s.tRedo ? 1 - P(lt, s.tCrash, s.tCrash + 0.3) : eOut(P(lt, s.tRedo, s.tRedo + 0.4));
      if (lt < s.tAll - 0.2) D.res[0].at(1.5, Y + 2.6, 3.6).color(hot > 0.3 ? PAL.red : PAL.amber).show(ra);
      const arrived = sendResult(D, lt, s.tAll - 0.2, 0);
      D.boom.play(P(lt, s.tCrash, s.tCrash + 1.0)); D.crashL.show(pulse(lt, s.tCrash, s.tRedo, 0.2));
      // 幂等：同一份结果再写一次，下游按唯一键覆盖，值不变
      const dupArr = lt > s.tTwice && sendResult(D, lt, s.tTwice - 0.3, 1);
      let txt = 'Store ad1 · 12:00 = —';
      if (arrived) txt = 'Store ad1 · 12:00 = 5';
      D.dbL.set(txt, arrived ? '#e6ffd6' : '#ffe7b0').show(1); D.db.color(arrived ? PAL.lime : PAL.amber);
      const sh = eOut(P(lt, s.tKey - 0.2, s.tKey + 0.5)); s.shield.visible = sh > 0.01; s.shield.scale.setScalar(Math.max(0.001, sh)); s.shield.material.opacity = 0.07 * sh + 0.12 * pulse(lt, s.tTwice + 0.7, s.tTwice + 1.4, 0.15);
      s.keyL.show(sh); s.once.show(eOut(P(lt, s.tTwice + 0.9, s.tTwice + 1.4)));
      K.cam.shake(0.2 * pulse(lt, s.tCrash, s.tCrash + 0.6, 0.1));
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tAtom - 0.2, s.tIdem - 0.3, 0.3);
      H.card(1330, 700, 530, { tag: 'ATOMIC COMMIT', title: 'All or nothing', lines: [['Crash → roll back both, redo', H.COL.mute]], color: H.COL.lime, a, size: 23 });
      const c = eOut(P(lt, s.tEo, s.tEo + 0.5)) * out(lt, d);
      H.card(1330, 700, 530, { tag: 'EXACTLY ONCE', title: 'The result counts once', lines: [['Messages may be sent many times', H.COL.mute]], color: H.COL.cyan, a: c, size: 24 });
      const b = pulse(lt, s.tIdem, s.tEo - 0.2, 0.3);
      H.card(1330, 700, 530, { tag: 'IDEMPOTENT WRITE', title: 'Unique key, final number', lines: [['Write “5”, not “add 5”', H.COL.mute]], color: H.COL.lime, a: b, size: 23 });
    },
    cues: (K, s) => [[s.tBind, 'lock', 0.6], [s.tCrash, 'impact', 0.5], [s.tRedo, 'rewind', 0.5], [s.tAll + 0.9, 'pass', 0.6], [s.tTwice + 0.8, 'shield', 0.6]],
  },

  // ───────── 最后的保险：留底、Lambda / Kappa、对账 ─────────
  recon: {
    mood: 'calm', stage: 'Last safeguard · Raw data and checks',
    build(K) {
      const root = K.root;
      place(root, island({ r: 17, seed: 26, tiles: true }), 0, 0, 0);
      const arch = place_m(root, silo({ r: 1.8, h: 3.8, color: PAL.cyan, layers: 4 }), -10, Y, -7), archL = tagInk(root, 'Raw events · kept', -10, Y + 5.1, -7, 0.6, PAL.cyan);
      const rl = place(root, rail(4, { start: 0, nums: false }), -13, Y, -1);
      const batch = place(root, tower({ h: 4.2, w: 2.5, d: 2.5, color: 0x6a4f2c, light: PAL.amber, seed: 261 }), -3, Y, -7);
      const replay = place(root, tower({ h: 4.2, w: 2.5, d: 2.5, color: 0x3b3f82, seed: 262 }), -3, Y, -7), live = place(root, tower({ h: 4.2, w: 2.5, d: 2.5, color: 0x3b3f82, seed: 262 }), 3, Y, -1);
      const db = place_m(root, silo({ r: 1.7, h: 3.6, color: PAL.amber }), 10, Y, -4), dbL = tagAmb(root, 'Aggregate store', 10, Y + 4.9, -4, 0.6);
      const mk = (pts, c) => { const b = beam(pts, { color: c, r: 0.07, k: 1.1 }); root.add(b.g); return b; };
      const b1 = mk([[-8.1, Y + 1, -7], [-6.2, Y + 1.5, -7], [-4.4, Y + 1, -7]], PAL.amber), b2 = mk([[-8.2, Y + 0.8, -1], [-3.4, Y + 1.3, -1], [1.6, Y + 1, -1]], PAL.cyan), b3 = mk([[-1.6, Y + 1.2, -7], [3.4, Y + 2.6, -6.2], [8.3, Y + 1.8, -4.6]], PAL.amber), b4 = mk([[4.4, Y + 1.2, -1], [6.4, Y + 2.2, -2], [8.3, Y + 1.8, -3.4]], PAL.cyan);
      const cA = chip('Batch', PAL.amber, 3.4, 1.2), cB = chip('Stream', PAL.cyan, 3.4, 1.2), cC = chip('Shared', PAL.cyan, 3.4, 1.2); place(root, cA, -3, Y, -4.6); place(root, cB, 3, Y, 1.4); place(root, cC, -3, Y, -4.6);
      const bL = tagAmb(root, 'Batch', -3, Y + 6.6, -7, 0.58), sL = tagInk(root, 'Live stream', 3, Y + 6.6, -1, 0.58, PAL.cyan), rpL = tagOk(root, 'Replay · own machines', -3, Y + 6.6, -7, 0.6);
      const pk = Array.from({ length: 6 }, () => place(root, packet(PAL.cyan, 0.4, 0.45))), pl = Array.from({ length: 4 }, () => place(root, packet(PAL.cyan, 0.34, 0.4)));
      const A = [6, 3, 4, 5, 2], R = [6, 3, 5, 5, 2], BX = (i) => -6.6 + i * 2.6; // 每个广告的点击数：聚合库 vs 重算（示意，ad3 少了一笔）
      const bA = A.map((v, i) => place(root, bar(PAL.amber, 0.42), BX(i) - 0.5, Y, 5)), bR = R.map((v, i) => place(root, bar(PAL.cyan, 0.42), BX(i) + 0.5, Y, 5));
      const rowA = tagAmb(root, 'Aggregate store', -5.4, Y - 0.1, 7.3, 0.55), rowR = tagInk(root, 'Recomputed', -1, Y - 0.1, 7.3, 0.55, PAL.cyan), rowN = lbl(root, 'Example counts', { size: 0.5, color: '#a9a6d6', bg: null }, 3.4, Y - 0.1, 7.3);
      const diff = tagBad(root, 'ad3 off by 1', BX(2), Y + 3.4, 5, 0.64), fix = tagOk(root, '✓ Corrected', BX(2), Y + 3.4, 5, 0.64);
      const scan = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.6), glowMat(PAL.lime, 2.0)); root.add(scan);
      return { arch, archL, rl, batch, replay, live, db, dbL, b1, b2, b3, b4, cA, cB, cC, bL, sL, rpL, pk, pl, A, R, BX, bA, bR, rowA, rowR, rowN, diff, fix, scan,
        tArch: K.say('keep the raw events', -0.2), tTwo: K.say('Write batch and streaming separately', -0.2), tL: K.say('that is the Lambda architecture'), tCost: K.say('at the cost of two codebases'), tK: K.say('Keep only the streaming code', 0.1), tRep: K.say('recompute history by replay', -0.1), tKa: K.say('that is Kappa'), tPow: K.say('But give replay its own machines'), tDay: K.say('Then every day', 0.2), tCmp: K.say('compare with the aggregate store', -0.2), tFix: K.say('fix any difference') };
    },
    update(s, lt, d, K) {
      camKeys(K, lt, [[0, [-9, 14, 18], [-6, 2, -4]], [s.tTwo + 0.6, [1, 17, 23], [1.5, 1.5, -3.5]], [s.tDay - 0.3, [2, 17, 22], [2, 1.5, -3.5]], [s.tDay + 1.3, [0.5, 17, 25], [0.6, 2.6, -0.6]], [d, [0.8, 16.5, 24.5], [0.8, 2.6, -0.4]]], 38);
      K.fx.dof(0.52, 0.32, 1.5);
      const t2 = inn(lt, s.tTwo), sink = eIO(P(lt, s.tK, s.tK + 1.0)), rise = eBack(P(lt, s.tRep - 0.3, s.tRep + 0.5)), kap = lt > s.tK + 0.5;
      s.arch.fill(0.3 + 0.6 * P(lt, s.tArch, s.tTwo)); s.archL.show(inn(lt, s.tArch));
      s.rl.padAll(C.click, 0.12 + 0.2 * Math.max(0, Math.sin(lt * 5)) ** 4);
      s.batch.blink(lt); s.batch.g.position.y = Y - sink * 8; s.batch.g.visible = sink < 0.99; s.live.blink(lt);
      s.replay.blink(lt); s.replay.g.visible = rise > 0.01; s.replay.g.scale.setScalar(Math.max(0.001, rise));
      s.b1.flow(lt).draw(kap ? rise : t2).color(kap ? PAL.cyan : PAL.amber, 1.1).alpha(kap ? clamp(rise) : 1 - sink); s.b3.flow(lt).draw(kap ? rise : t2).color(kap ? PAL.cyan : PAL.amber, 1.1).alpha(kap ? clamp(rise) : 1 - sink);
      s.b2.flow(lt).draw(1); s.b4.flow(lt).draw(1); s.db.fill(0.5);
      s.pl.forEach((p, i) => { const u = (lt * 0.4 + i / 4) % 1, q = (u < 0.5 ? s.b2 : s.b4).at((u * 2) % 1), w = (u * 2) % 1; p.at(q.x, q.y + 0.1, q.z).color(u < 0.5 ? PAL.cyan : PAL.amber).show(Math.min(P(w, 0, 0.12), 1 - P(w, 0.85, 1))); });
      s.pk.forEach((p, i) => { const u = (lt * 0.55 + i / 6) % 1, b = u < 0.5 ? s.b1 : s.b3, w = (u * 2) % 1, q = b.at(w); p.at(q.x, q.y + 0.1, q.z).color(u < 0.5 ? PAL.cyan : PAL.amber).show((lt > s.tRep ? clamp(rise) : 0) * Math.min(P(w, 0, 0.12), 1 - P(w, 0.85, 1))); });
      s.cA.show(eBack(P(lt, s.tTwo + 0.2, s.tTwo + 0.7)) * (1 - sink)).color(lt > s.tCost ? PAL.red : PAL.amber); s.cB.show(eBack(P(lt, s.tTwo + 0.6, s.tTwo + 1.1)) * (1 - P(lt, s.tDay, s.tDay + 0.4))).color(lt > s.tCost && !kap ? PAL.red : PAL.cyan); s.cC.show(rise).color(PAL.cyan);
      s.bL.show(t2 * (1 - sink)); s.sL.show(t2 * (1 - P(lt, s.tDay, s.tDay + 0.4))); s.rpL.set(lt > s.tPow ? 'Replay · own machines' : 'Replay instance').show(inn(lt, s.tRep)); s.dbL.show(t2 * (1 - P(lt, s.tFix - 0.3, s.tFix + 0.1)));
      const on = inn(lt, s.tDay + 0.2), fixed = eOut(P(lt, s.tFix + 0.2, s.tFix + 0.9));
      s.bA.forEach((b, i) => { b.set((s.A[i] + (i === 2 ? fixed : 0)) * on).tint(i === 2 && lt > s.tCmp + 0.8 ? (fixed > 0.5 ? PAL.lime : PAL.red) : PAL.amber); b.g.visible = on > 0.01; });
      s.bR.forEach((b, i) => { b.set(s.R[i] * eOut(P(lt, s.tDay + 0.6 + i * 0.16, s.tDay + 1.4 + i * 0.16))); b.g.visible = on > 0.01; });
      s.rowA.show(on); s.rowR.show(inn(lt, s.tDay + 0.6)); s.rowN.show(on);
      const ks = P(lt, s.tCmp, s.tCmp + 1.3); s.scan.position.set(lerp(-8, 5.4, ks), Y + 0.3, 5); s.scan.visible = ks > 0 && ks < 1;
      s.diff.show(pulse(lt, s.tCmp + 0.8, s.tFix + 0.3, 0.2)); s.fix.show(inn(lt, s.tFix + 0.5));
    },
    hud(s, lt, d, H) {
      const o = fadeOut(lt, d), a = pulse(lt, s.tL - 0.2, s.tK + 0.1, 0.3), b = pulse(lt, s.tKa - 0.4, s.tDay + 0.2, 0.3), c = inn(lt, s.tCmp) * o;
      H.card(1330, 620, 530, { tag: 'LAMBDA', title: 'Batch and stream, separate', lines: [['Cost: two codebases to maintain', H.COL.red]], color: H.COL.amber, a, size: 25 });
      H.card(1330, 620, 530, { tag: 'KAPPA', title: 'Streaming code only', lines: [['Recompute = replay raw events', H.COL.ink], ['Cost: extra, isolated machines', H.COL.amber]], color: H.COL.cyan, a: b, size: 25 });
      H.card(1330, 620, 530, { tag: 'RECONCILIATION', title: 'Recompute and compare daily', lines: [['Very late clicks are added here', H.COL.mute]], color: H.COL.lime, a: c, size: 25 });
    },
    cues: (K, s) => [[s.tCost, 'deny', 0.4], [s.tK, 'drop', 0.5], [s.tRep - 0.2, 'rewind', 0.5], [s.tCmp + 0.8, 'deny', 0.5], [s.tFix + 0.4, 'chime', 0.6]],
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const A = riverCity(K.root);
      K.meta.stars[0].at = K.say('count by event time', -0.3); K.meta.stars[1].at = K.say('commit the position and the result', -0.3); K.meta.stars[2].at = K.say('keep the raw events', -0.3);
      return { A };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(26, 34, p), lerp(18, 25, p), lerp(34, 44, p)], [1, lerp(2, 5, p), -2], 36);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      cityUpdate(s.A, lt); s.A.src.forEach((o) => o.L.show(0));
    },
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
