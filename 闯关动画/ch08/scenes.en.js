// 第 8 关 · 短网址服务「缩地成寸」
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, tank, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, canvasTex, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, countUp } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 8, title: 'URL Shortener', en: 'URL Shortener', quest: 'Fold the Distance',
  objectives: ['Size the short code', 'Build the create path', 'Fast, countable redirects'],
  stars: [{ word: 'Unique', sub: 'unique ID + Base62' }, { word: 'Cache', sub: 'redirects hit cache first' }, { word: 'Status', sub: '302 to count clicks' }],
  events: [
    { type: 'objective', idx: 0, at: ['scale', 'Plenty of room', 0.6] },
    { type: 'achieve', text: 'Item: Hashing', at: ['hash', 'keep the first seven characters', 0.8] },
    { type: 'boss', text: 'Boss: Hash Collision', at: ['collide', 0.5] },
    { type: 'warn', text: 'Fuller table, more retries', at: ['collide', 'The fuller the table', 0.2] },
    { type: 'achieve', text: 'Item: Bloom Filter', at: ['bloom', 'It only filters', -0.2] },
    { type: 'defeat', text: 'Hash Collision', at: ['base62', 'never collide', 0.1] },
    { type: 'achieve', text: 'Item: Unique ID + Base62', at: ['compare', 0.4] },
    { type: 'objective', idx: 1, at: ['write', 'vEnd', 0.2] },
    { type: 'warn', text: '301: clicks skip the server', at: ['redirect', 'you can\'t count the clicks', -0.4] },
    { type: 'objective', idx: 2, at: ['redirect', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, hash: PAL.amber, id: PAL.indigo, db: PAL.indigo, cache: PAL.amber };
const B62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', HEX = '0123456789abcdef';
const css = (c) => (typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : c);
const arc = (a, b, k, h = 2) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + hop(k) * h, lerp(a[2], b[2], k)];
const URL_LONG = 'en.wikipedia.org/wiki/Systems_design';

// ───────── 本章道具 ─────────
const texCache = new Map();
/** 文字纹理（按内容缓存，自动缩字号以适配宽度） */
function textTex(text, w, h, color = '#ffffff', font = MONO, fill = 0.62) {
  const k = [text, w, h, color, font, fill].join('|'); if (texCache.has(k)) return texCache.get(k);
  const t = canvasTex(w, h, (x) => {
    let fs = h * fill; x.font = `800 ${fs}px ${font}`;
    while (x.measureText(text).width > w * 0.9 && fs > 8) { fs *= 0.93; x.font = `800 ${fs}px ${font}`; }
    x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = color; x.shadowBlur = h * 0.06; x.fillText(text, w / 2, h / 2 + h * 0.04);
  });
  texCache.set(k, t); return t;
}
/** 字符方块：短码的一位。tile(ch,color) → { g, set(ch,color), at, show } */
function tile(ch = 'a', color = PAL.cyan) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const body = mesh(new RoundedBoxGeometry(0.92, 1.12, 0.34, 3, 0.1), mat(0x1f2048, { rough: 0.3, clearcoat: 1 })); body.position.y = 0.56; inner.add(body);
  const fm = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false, map: textTex(ch, 128, 160, css(color), MONO, 0.7) });
  fm.color.setScalar(1.5);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 1.0), fm); face.position.set(0, 0.56, 0.175); inner.add(face);
  const em = glowMat(color, 2); const e = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.07, 0.38), em); e.position.y = 0.04; inner.add(e);
  let cur = ch + color;
  const o = {
    g, inner,
    set(c, col = color) { const k = c + col; if (k !== cur) { cur = k; fm.map = textTex(c, 128, 160, css(col), MONO, 0.7); setGlow(em, col, 2); } return o; },
    at(x, y, z) { g.position.set(x, y, z); return o; },
    show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
    rot(ry = 0, rx = 0) { inner.rotation.set(rx, ry, 0); return o; },
  };
  return o;
}
/** 字牌：长网址 / 短码 / ID 的“实物” */
function sign(text, { w = 5, h = 0.9, color = PAL.cyan, fg = '#e8f6ff', font = MONO } = {}) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const d = 0.24;
  const body = mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(0.12, h * 0.2)), mat(0x1c1e45, { rough: 0.35, clearcoat: 1 })); inner.add(body);
  const px = 120, tw = Math.round(w * px), th = Math.round(h * px);
  const fm = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false, map: textTex(text, tw, th, fg, font) });
  fm.color.setScalar(1.25);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.08, h - 0.06), fm); face.position.z = d / 2 + 0.01; inner.add(face);
  const em = glowMat(color, 2.2);
  for (const sy of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.06, d + 0.03), em); e.position.y = sy * h / 2; inner.add(e); }
  let cur = text + fg;
  const o = {
    g, inner, w,
    set(t, f = fg) { const k = t + f; if (k !== cur) { cur = k; fm.map = textTex(t, tw, th, f, font); } return o; },
    color(c, k = 2.2) { setGlow(em, c, k); return o; },
    at(x, y, z) { g.position.set(x, y, z); return o; },
    show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
    rot(ry = 0, rz = 0) { inner.rotation.set(0, ry, rz); return o; },
  };
  return o;
}
/** 哈希熔炉：左口进、右口出 */
function furnace(color = PAL.amber) {
  const g = new THREE.Group();
  const body = mesh(new RoundedBoxGeometry(3.6, 3.4, 3.2, 4, 0.35), mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 })); body.position.y = 1.95; g.add(body);
  const base = mesh(new RoundedBoxGeometry(4.3, 0.5, 3.9, 3, 0.15), mat(0x24264d, { rough: 0.6 })); base.position.y = 0.25; g.add(base);
  const mm = glowMat(color, 1.8);
  for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.25), mm); m.position.set(sx * 1.815, 1.25, 0); m.rotation.y = sx * Math.PI / 2; g.add(m); }
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.75, 32), glowMat(color, 2)); core.position.set(0, 2.25, 1.61); g.add(core);
  const rg = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.08, 8, 48), glowMat(color, 2.6)); rg.position.copy(core.position); g.add(rg);
  const chim = [];
  for (const sx of [-0.9, 0.9]) {
    const c = mesh(new THREE.CylinderGeometry(0.35, 0.42, 1.6, 16), mat(0x3a3570)); c.position.set(sx, 4.4, -0.6); g.add(c);
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 6, 24), glowMat(color, 2.4)); r.rotation.x = Math.PI / 2; r.position.set(sx, 5.2, -0.6); g.add(r); chim.push(r);
  }
  const hl = halo(color, 2.6, 0.3); hl.position.set(0, 2.25, 1.9); g.add(hl);
  return {
    g,
    heat(k = 0, c = color) { setGlow(mm, c, 0.55 + 0.45 * k); setGlow(core.material, c, 0.5 + 0.35 * k); setGlow(rg.material, c, 1.4 + 0.8 * k); for (const r of chim) setGlow(r.material, c, 1.4 + 0.8 * k); hl.material.color.set(c).multiplyScalar(0.08 + 0.12 * k); return this; },
  };
}
/** 机器塔（ID 生成器 / Base62 转换器）：塔身 + 旋转光环 */
function machine(color = PAL.indigo, h = 4.6) {
  const g = new THREE.Group();
  const tw = tower({ h, w: 2.8, d: 2.8, color: 0x2f3c74, seed: 91, roof: false }); g.add(tw.g);
  const rgM = glowMat(color, 2.4);
  const rg = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.08, 8, 64), rgM); rg.rotation.x = Math.PI / 2 - 0.25; rg.position.y = h * 0.55; g.add(rg);
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), glowMat(color, 2.8)); orb.position.y = h + 0.9; g.add(orb);
  const hl = halo(color, 3, 0.9); hl.position.copy(orb.position); g.add(hl);
  return { g, tw, spin(lt, k = 1) { rg.rotation.z = lt * 1.4 * k; orb.rotation.set(lt * 0.8, lt * 1.1, 0); setGlow(rgM, color, 2 + k); tw.load(0.5 + 0.5 * k); return this; } };
}
/** 数据包 */
function packet(color) {
  const g = new THREE.Group(); const c = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.5, 0.5, 2, 0.1), glowMat(color, 2.4)); g.add(c); g.add(halo(color, 2, 0.8));
  const o = { g, at(x, y, z) { g.position.set(x, y, z); return o; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; }, color(cc) { setGlow(c.material, cc, 2.4); g.children[1].material.color.set(cc).multiplyScalar(0.8); return o; } };
  return o;
}
/** 光线：从 a 连到 b（k 为画出比例） */
const UP = V(0, 1, 0);
function ray(color, r = 0.05) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 8), glowMat(color, 2.4));
  const o = {
    g: m,
    set(a, b, k = 1) { const A = V(...a), Bv = V(...b), dd = Bv.sub(A).multiplyScalar(clamp(k)); const L = dd.length(); m.visible = L > 0.02; if (!m.visible) return o; m.position.copy(A).addScaledVector(dd, 0.5); m.quaternion.setFromUnitVectors(UP, dd.clone().normalize()); m.scale.set(1, L, 1); return o; },
    hide() { m.visible = false; return o; },
    color(c, kk = 2.4) { setGlow(m.material, c, kk); return o; },
  };
  return o;
}
/** 带液位的玻璃罐 */
function liquidTank(r, h, color) {
  const t = tank({ r, h, color });
  const lm = glowMat(color, 0.8, { opacity: 0.5 });
  const liq = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.93, r * 0.93, 1, 48), lm); t.g.add(liq);
  return { ...t, fill(k, c = color) { k = clamp(k); liq.visible = k > 0.003; liq.scale.y = Math.max(0.001, (h - 0.45) * k); liq.position.y = 0.42 + (h - 0.45) * k / 2; setGlow(lm, c, 0.8); return this; } };
}
/** 首领化身：碰撞晶核（红色尖刺多面体） */
function bossCore() {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color: PAL.red, emissive: PAL.red, emissiveIntensity: 0.9, roughness: 0.6, clearcoat: 0, envMapIntensity: 0.3, flatShading: true });
  const c = mesh(new THREE.OctahedronGeometry(1.1, 0), m); g.add(c);
  const spikes = new THREE.Group(); g.add(spikes);
  for (let i = 0; i < 8; i++) { const s = mesh(new THREE.ConeGeometry(0.22, 1.1, 5), m); const a = (i / 8) * Math.PI * 2; s.position.set(Math.cos(a) * 1.1, (i % 2 ? 0.4 : -0.4), Math.sin(a) * 1.1); s.lookAt(Math.cos(a) * 3, (i % 2 ? 1.2 : -1.2), Math.sin(a) * 3); s.rotateX(Math.PI / 2); spikes.add(s); }
  const hl = halo(PAL.red, 6, 1.1); g.add(hl);
  return { g, at(x, y, z) { g.position.set(x, y, z); return this; }, spin(lt) { c.rotation.set(lt * 0.7, lt * 1.1, 0); spikes.rotation.y = -lt * 0.9; return this; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return this; } };
}
/** 挂锁 */
function padlock(color = PAL.amber) {
  const g = new THREE.Group();
  const bm = mat(0xc9962e, { rough: 0.3, metal: 0.6, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(1.3, 1.1, 0.55, 3, 0.15), bm); b.position.y = 0.55; g.add(b);
  const sh = mesh(new THREE.TorusGeometry(0.42, 0.11, 10, 28, Math.PI), mat(0xb8c0dd, { metal: 0.8, rough: 0.25 })); sh.position.y = 1.1; g.add(sh);
  const kh = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), glowMat(color, 2.6)); kh.position.set(0, 0.6, 0.28); g.add(kh);
  { const hh = halo(color, 3, 0.6); hh.position.set(0, 0.7, 0.4); g.add(hh); }
  return { g, at(x, y, z) { g.position.set(x, y, z); return this; }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return this; } };
}
/** 浏览器：小屏幕 */
function browser() {
  const g = new THREE.Group();
  { const bx = mesh(new RoundedBoxGeometry(3.4, 2.4, 0.3, 3, 0.18), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })); bx.position.set(0, 2.2, 0); g.add(bx); }
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.75), glowMat(0x2a3a8a, 1.0)); scr.position.set(0, 2.1, 0.16); g.add(scr);
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.22), glowMat(PAL.cyan, 1.4)); bar.position.set(0, 3.1, 0.165); g.add(bar);
  const st = mesh(new THREE.CylinderGeometry(0.12, 0.12, 1, 8), mat(0x2b2846)); st.position.y = 0.5; g.add(st);
  const ft = mesh(new RoundedBoxGeometry(1.4, 0.15, 0.8, 2, 0.06), mat(0x2b2846)); ft.position.y = 0.08; g.add(ft);
  return { g, scr };
}
/** 平台的发光描边（四根细条） */
function outline(w, d, color, k = 1.6) {
  const g = new THREE.Group(), m = glowMat(color, k);
  for (const [x, z, lw, ld] of [[0, d / 2, w, 0.07], [0, -d / 2, w, 0.07], [w / 2, 0, 0.07, d], [-w / 2, 0, 0.07, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.07, ld), m); e.position.set(x, 0, z); g.add(e); }
  g.userData.m = m; return g;
}
/** 路线上的位置：beam 曲线 u∈[0,1] */
const along = (bm, u) => { const p = bm.at(clamp(u)); return [p.x, p.y, p.z]; };

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      place(K.root, island({ r: 12, seed: 81, tiles: true }), 0, 0, 0);
      const T = [[0, -3, 8.5, 3.6, 0x3b3f82], [-5, -1, 5.5, 3, 0x463a7e], [5, -1.5, 6.5, 3.2, 0x33437e], [-2.5, -7.5, 6, 3, 0x3a3570], [3.5, -7, 4.8, 3, 0x2f3c74]].map(([x, z, h, w, c], i) => place(K.root, tower({ w, d: w, h, color: c, seed: 80 + i }), x, Y, z));
      place(K.root, island({ r: 6.5, seed: 84, top: 0x3b5a6e }), 44, -4, -22);
      const ftw = place(K.root, tower({ h: 5, w: 2.6, d: 2.6, color: 0x4a3f6e, seed: 88 }), 44, Y - 4, -23);
      const pts = []; for (let i = 0; i <= 48; i++) { const u = i / 48; pts.push([lerp(8, 40, u) + Math.sin(u * Math.PI * 6) * 4, -2 + Math.sin(u * Math.PI * 4) * 1.2, lerp(6, -18, u) + Math.cos(u * Math.PI * 6) * 6]); }
      const longRoad = beam(pts, { color: PAL.indigo, r: 0.07, k: 1.1 });
      const jump = beam([[1, Y + 10, -3], [22, Y + 17, -12], [44, Y - 1.5, -22]], { color: PAL.cyan, r: 0.12, k: 2.6 });
      K.root.add(longRoad.g, jump.g);
      const tiles = [...'zn9edcu'].map((c) => place(K.root, tile(c, PAL.cyan)));
      const bits = Array.from({ length: 5 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.9 })));
      return { T, ftw, longRoad, jump, tiles, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-16, -10, p), lerp(15, 12, p), lerp(40, 34, p)], [lerp(14, 16, p), 4, lerp(-4, -6, p)], 36);
      K.fx.dof(0.5, 0.22, 2.4);
      for (const t of s.T) t.blink(lt); s.ftw.blink(lt);
      s.longRoad.flow(lt * 0.3).draw(1); s.jump.flow(lt * 1.2).draw(eOut(P(lt, 1.0, 3.0)));
      s.tiles.forEach((t, i) => { const a = -0.9 + i * 0.3; t.at(13 + Math.sin(a) * 7, Y + 3 + Math.sin(lt * 2 + i * 0.7) * 0.2, 7 + Math.cos(a) * 3 - 3).rot(-0.45 + a * 0.4).show(1.7 * eBack(P(lt, 0.6 + i * 0.12, 1.1 + i * 0.12))); });
      s.bits.forEach((b, i) => { const u = (lt * 0.22 + i / 5) % 1; const q = along(s.jump, u); b.at(q[0], q[1] - 0.5, q[2]).look(44, -22).tint(PAL.cyan).show(lt > 2.6 ? Math.min(1, P(u, 0, 0.06) * (1 - P(u, 0.94, 1)) * 2) : 0); });
    },
  },

  // ───────── 地图：创建与跳转 ─────────
  map: {
    mood: 'calm', stage: 'City Map',
    build(K) {
      place(K.root, island({ r: 10, seed: 21, tiles: true }), 0, 0, 0);
      const svc = place(K.root, tower({ h: 8, w: 4, d: 4, color: 0x3b3f82, seed: 21 }), 0, Y, -2);
      const db = place(K.root, silo({ r: 1.5, h: 3.2, color: C.db }), -5.2, Y, -4);
      const lsvc = place(K.root, label('Shortener', { size: 0.75, color: '#cff6ff', border: PAL.cyan }), 0, Y + 10.8, -2);
      const ldb = place(K.root, label('Database', { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), -5.2, Y + 4.6, -4);
      place(K.root, island({ r: 4.5, seed: 22, top: 0x3b4f72, deco: false }), -17, -0.8, 7);
      place(K.root, island({ r: 5, seed: 23, top: 0x4a3f6e, deco: false }), 4, -0.8, 17);
      place(K.root, island({ r: 5.5, seed: 24, top: 0x3b5a6e }), 12, -1.5, -13);
      const dtw = place(K.root, tower({ h: 5, w: 2.6, d: 2.6, color: 0x4a3f6e, seed: 25 }), 12.5, Y - 1.5, -14.5);
      const ldest = place(K.root, label('Long URL destination', { size: 0.6, color: '#e6ffd6', border: PAL.lime }), 12, Y + 0.4, -9);
      const lw = place(K.root, label('Create', { size: 0.7, color: '#ffe7b0', border: PAL.amber }), -17, Y + 0.2, 10.2);
      const lr = place(K.root, label('Redirect', { size: 0.7, color: '#cff6ff', border: PAL.cyan }), 4, Y + 0.2, 20.6);
      const wPath = beam([[-17, Y - 0.8, 7], [-11, Y + 1.2, 6], [-5, Y + 0.2, 3.5], [-1.6, Y, 2.4]], { color: PAL.amber, r: 0.06, k: 1.4 });
      const rPath = beam([[4, Y - 0.8, 16], [3, Y + 0.6, 10], [1.2, Y, 4], [0.6, Y, 2.4]], { color: PAL.cyan, r: 0.06, k: 1.4 });
      const jArc = beam([[1.8, Y + 4, -0.5], [8, Y + 11, -6], [11.5, Y - 1.3, -12.5]], { color: PAL.lime, r: 0.08, k: 1.8 });
      K.root.add(wPath.g, rPath.g, jArc.g);
      const writer = place(K.root, bit({ color: PAL.amber, scale: 1.2 }));
      const longS = place(K.root, sign(URL_LONG, { w: 6.4, h: 1.05, color: PAL.amber }));
      const shortS = place(K.root, sign('zn9edcu', { w: 2.8, h: 1.05, color: PAL.lime, fg: '#eaffdc' }));
      const readers = Array.from({ length: 10 }, () => place(K.root, bit({ color: C.req, scale: 1 })));
      const tC = K.say('Create:'), tRet = K.say('get back a short code'), tJ = K.say('Redirect:'), tR = K.say('Reads outnumber writes');
      const rs = readers.map((_, i) => tJ - 0.3 + i * Math.min(0.75, (K.vEnd - tJ - 1.5) / 10));
      return { svc, db, lsvc, ldb, dtw, ldest, lw, lr, wPath, rPath, jArc, writer, longS, shortS, readers, rs, tC, tRet, tJ, tR };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tJ - 1.0, s.tJ + 1.4)), fin = eIO(P(lt, s.tR - 0.5, s.tR + 2));
      const cp = [lerp(-17, 0, k), lerp(16, 15, k) + fin * 2, lerp(34, 33, k) + fin * 2], ct = [lerp(-7, 5.5, k), lerp(3.2, 3, k), lerp(2, -1, k)];
      K.cam.set(cp, ct, 38);
      K.fx.dof(0.52, 0.22, 2.2);
      s.svc.blink(lt); s.dtw.blink(lt); s.svc.load(0.6 + 0.4 * pulse(lt, s.tJ, d, 0.4));
      s.wPath.flow(lt).draw(eOut(P(lt, s.tC - 1.2, s.tC))); s.rPath.flow(lt).draw(eOut(P(lt, s.tJ - 1.2, s.tJ))); s.jArc.flow(lt * 1.4).draw(eOut(P(lt, s.tJ + 0.6, s.tJ + 1.6)));
      s.lw.show(eOut(P(lt, s.tC - 0.8, s.tC - 0.2))); s.lr.show(eOut(P(lt, s.tJ - 0.8, s.tJ - 0.2)));
      // 写：带着长网址走到服务门口，长网址被收进去，换回短码
      const t0 = s.tC - 0.7, go = P(lt, t0, t0 + 1.8), back = P(lt, s.tRet + 0.4, s.tRet + 2.2);
      const u = go - back * 0.75, wp = along(s.wPath, u);
      s.writer.at(wp[0], wp[1] + hop((lt * 2.4) % 1) * 0.25 * (go > 0 && go < 1 || back > 0 && back < 1 ? 1 : 0), wp[2]).look(back > 0 ? -17 : 0, back > 0 ? 7 : 2).show(lt > t0 - 0.3 ? 1 : 0);
      const absorb = P(lt, t0 + 1.8, t0 + 2.4);
      s.longS.at(lerp(wp[0], 0, eIn(absorb)), lerp(wp[1] + 2.0, Y + 2.2, absorb), lerp(wp[2], 0.5, eIn(absorb))).rot(-0.3).show(lt > t0 - 0.3 ? 1 - absorb : 0);
      const emit = P(lt, s.tRet - 0.4, s.tRet + 0.4);
      const ws = arc([0, Y + 2.4, 0.5], [wp[0], wp[1] + 2.0, wp[2]], eOut(emit), 2.2);
      s.shortS.at(...ws).rot(-0.3).show(emit > 0 ? eBack(P(emit, 0, 0.4)) : 0).color(PAL.lime);
      // 读：一串用户点击短码 → 服务 → 被送到目的地
      s.readers.forEach((b, i) => {
        const t = lt - s.rs[i]; if (t < 0) { b.show(0); return; }
        if (t < 1.3) { const q = along(s.rPath, eIO(t / 1.3)); b.at(q[0], q[1] + hop((t * 2.6) % 1) * 0.25, q[2]).look(0, 0).tint(C.req).show(eBack(P(t, 0, 0.3))); return; }
        const k2 = P(t, 1.5, 2.9); if (k2 >= 1) { b.show(0); return; }
        const q = along(s.jArc, eIO(k2)); b.at(q[0], q[1] - 0.4, q[2]).look(12, -13).tint(k2 > 0 ? C.ok : C.req, 0.4).show(t < 1.5 ? 1 : 1 - P(k2, 0.85, 1));
      });
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a1 = eOut(P(lt, s.tC - 0.2, s.tC + 0.4)) * (1 - eIn(P(lt, s.tR - 0.6, s.tR - 0.1)));
      H.card(1330, 250, 530, { tag: 'POST · CREATE', title: 'api/v1/data/shorten', lines: [['{ longUrl } → returns shortURL', H.COL.mute]], color: H.COL.amber, a: a1 * out, size: 23 });
      const a2 = eOut(P(lt, s.tJ - 0.2, s.tJ + 0.4)) * (1 - eIn(P(lt, s.tR - 0.6, s.tR - 0.1)));
      H.card(1330, 420, 530, { tag: 'GET · REDIRECT', title: 'api/v1/shortUrl', lines: [['look up longURL → redirect', H.COL.mute]], color: H.COL.cyan, a: a2 * out, size: 23 });
      const a3 = eOut(P(lt, s.tR - 0.2, s.tR + 0.4)) * out;
      if (a3 > 0) {
        H.panel(1330, 250, 530, 200, { accent: H.COL.cyan, a: a3 });
        H.txt('Reads : writes', 1356, 298, { size: 24, color: H.COL.mute, a: a3 });
        H.txt('≈ 10 : 1', 1356, 368, { size: 56, weight: 800, f: H.MONO, a: a3 });
        H.txt('Optimize the read path', 1356, 420, { size: 23, color: H.COL.cyan, a: a3 });
      }
    },
  },

  // ───────── 任务一：短码要几位 ─────────
  scale: {
    mood: 'calm', stage: 'Mission 1 · Code Length',
    build(K) {
      place(K.root, island({ r: 13, seed: 31, tiles: true }), 0, 0, 0);
      const ped = mesh(new RoundedBoxGeometry(8.6, 0.5, 1.8, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); ped.position.set(0, Y + 0.25, 5); K.root.add(ped);
      const pedE = outline(8.6, 1.8, PAL.cyan, 1.4); pedE.position.set(0, Y + 0.5, 5); K.root.add(pedE);
      const reels = Array.from({ length: 7 }, () => place(K.root, tile('?', PAL.cyan)));
      const tk = [place(K.root, liquidTank(2.1, 5, PAL.indigo), -5.2, Y, -3), place(K.root, liquidTank(2.1, 5, PAL.lime), 5.2, Y, -3)];
      const tl = [place(K.root, label('6 chars · 62⁶ ≈ 56.8 B', { size: 0.72, color: '#e0e1ff', border: PAL.indigo }), -5.2, Y + 5.9, -3), place(K.root, label('7 chars · 62⁷ ≈ 3.5 T', { size: 0.72, color: '#e6ffd6', border: PAL.lime }), 5.2, Y + 5.9, -3)];
      const res = [place(K.root, label('✕ Overflow (need is 6x+)', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), -5.2, Y + 0.2, 0.2), place(K.root, label('✓ Only about 10% full', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 5.2, Y + 0.2, 0.2)];
      const em = new THREE.Group(); K.root.add(em);
      const emR = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.1, 8, 48), glowMat(PAL.cyan, 2.4)); emR.rotation.x = Math.PI / 2; em.add(emR); em.add(halo(PAL.cyan, 4, 0.8));
      const eml = place(K.root, label('365 B records', { size: 0.62, color: '#cff6ff', border: PAL.cyan }), 0, 0, 0);
      const drops = Array.from({ length: 26 }, () => { const m = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.32, 0.32, 2, 0.06), glowMat(PAL.cyan, 2)); K.root.add(m); return m; });
      const spill = place(K.root, burst({ color: PAL.red, n: 40, size: 0.14, spread: 3.2, up: 2.4, seed: 7 }), -5.2, Y + 5, -3);
      const tNeed = K.say('One hundred million new links'), tAl = K.say('Our alphabet'), t6 = K.say('Six characters give'), t7 = K.say('Seven characters give'), tOk = K.say('Plenty of room');
      return { reels, tk, tl, res, em, eml, drops, spill, tNeed, tAl, t6, t7, tOk };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(1, 3, p), lerp(9.5, 10.5, p), lerp(24, 25.5, p)], [lerp(2.2, 3.0, p), lerp(4.6, 4.8, p), 0], 40);
      K.fx.dof(0.5, 0.24, 2.0);
      // 转轮：报字符表时转起来，6 位时停在 zn9edc，7 位时补上 u
      const code = 'zn9edcu';
      s.reels.forEach((r, i) => {
        const x = -3.3 + i * 1.1 - (lt < s.t7 - 0.2 ? -0.55 : 0) * (1 - eIO(P(lt, s.t7 - 0.2, s.t7 + 0.4)));
        const vis = i < 6 ? eBack(P(lt, 0.4 + i * 0.08, 0.9 + i * 0.08)) : eBack(P(lt, s.t7 - 0.1, s.t7 + 0.4));
        const stopAt = i < 6 ? s.t6 - 0.6 + i * 0.08 : s.t7 + 0.4;
        const spin = lt > s.tAl - 0.2 && lt < stopAt;
        const ch = spin ? B62[Math.floor(lt * 15 + i * 11) % 62] : lt >= stopAt ? code[i] : '?';
        const segC = (c) => (/[0-9]/.test(c) ? PAL.cyan : /[a-z]/.test(c) ? PAL.indigo : /[A-Z]/.test(c) ? PAL.pink : PAL.cyan);
        r.set(ch, spin ? segC(ch) : lt >= stopAt ? PAL.lime : PAL.cyan).at(x, Y + 0.5 + (spin ? Math.sin(lt * 30 + i) * 0.04 : 0), 5).show(vis);
      });
      // 倒入：先倒左罐（6 位）→ 溢出；再倒右罐（7 位）→ 约 10%
      const pourA = [s.t6 - 0.2, s.t6 + 2.2], pourB = [s.t7 + 0.2, s.t7 + 2.4];
      const ex = keys(lt, [[0, -5.2], [pourA[1] + 0.2, -5.2], [pourB[0] - 0.1, 5.2]], eIO);
      const emOn = eOut(P(lt, s.tNeed - 0.2, s.tNeed + 0.4));
      s.em.position.set(ex, Y + 7.8, -3); s.em.visible = emOn > 0.02; s.em.scale.setScalar(Math.max(0.01, emOn)); s.em.children[0].rotation.z = lt;
      s.eml.g.position.set(ex + 3.0, Y + 7.8, -3); s.eml.show(emOn);
      const fillA = eOut(P(lt, pourA[0] + 0.4, pourA[1])), fillB = 0.104 * eOut(P(lt, pourB[0] + 0.4, pourB[1]));
      const over = P(lt, pourA[0] + 1.6, pourA[1] + 0.4);
      s.tk[0].fill(fillA, over > 0 ? PAL.red : PAL.indigo); s.tk[0].color(over > 0 ? PAL.red : PAL.indigo);
      s.tk[1].fill(fillB, PAL.lime);
      s.spill.play(P(lt, pourA[0] + 1.6, pourA[0] + 3.0));
      s.drops.forEach((m, i) => {
        const inA = lt > pourA[0] && lt < pourA[1], inB = lt > pourB[0] && lt < pourB[1];
        if (!inA && !inB) { m.visible = false; return; }
        const t0 = inA ? pourA[0] : pourB[0], k = ((lt - t0) * 1.4 + i / s.drops.length) % 1;
        const surf = inA ? Y + 0.4 + 4.55 * fillA : Y + 0.4 + 4.55 * fillB;
        m.visible = lt - t0 > (i / s.drops.length) / 1.4; m.position.set(ex + (rnd(i) - 0.5) * 1.2, lerp(Y + 7.5, surf, eIn(k)), -3 + (rnd(i + 5) - 0.5) * 1.2); m.rotation.set(k * 4, k * 3, 0);
      });
      s.tl.forEach((l, i) => l.show(eOut(P(lt, i ? s.t7 - 0.2 : s.t6 - 0.4, i ? s.t7 + 0.3 : s.t6 + 0.1))));
      s.res[0].show(eOut(P(lt, pourA[0] + 1.8, pourA[0] + 2.3))); s.res[1].show(eOut(P(lt, s.tOk - 0.2, s.tOk + 0.3)));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a = eOut(P(lt, s.tNeed - 0.2, s.tNeed + 0.4)) * out; if (a <= 0) return;
      H.panel(1350, 230, 510, 196, { accent: H.COL.cyan, a });
      H.txt('DEMAND', 1376, 272, { size: 20, weight: 800, f: H.DISP, color: H.COL.cyan, ls: 4, a });
      H.txt('100 M/day × 365 × 10 yrs', 1376, 318, { size: 28, weight: 700, a });
      const n = countUp(lt, s.tNeed + 0.8, s.tNeed + 2.2, 0, 365);
      H.txt(`= ${n} B records`, 1376, 386, { size: 46, weight: 800, f: H.MONO, color: H.COL.amber, a: a * eOut(P(lt, s.tNeed + 0.6, s.tNeed + 1.0)) });
      const b = eOut(P(lt, s.tAl - 0.2, s.tAl + 0.4)) * out;
      if (b > 0) {
        H.panel(1350, 446, 510, 118, { accent: H.COL.indigo, a: b });
        H.txt('ALPHABET · 62', 1376, 488, { size: 20, weight: 800, f: H.DISP, color: H.COL.indigo, ls: 2, a: b });
        H.txt('0-9', 1376, 538, { size: 30, weight: 800, f: H.MONO, color: H.COL.cyan, a: b }); H.txt('a-z', 1500, 538, { size: 30, weight: 800, f: H.MONO, color: H.COL.indigo, a: b }); H.txt('A-Z', 1624, 538, { size: 30, weight: 800, f: H.MONO, color: H.COL.pink, a: b });
        H.txt('10+26+26', 1740, 536, { size: 20, color: H.COL.mute, a: b });
      }
    },
  },

  // ───────── 装备一：哈希 ─────────
  hash: {
    mood: 'action', stage: 'Item 1 · Hash & Cut',
    build(K) {
      place(K.root, island({ r: 14, seed: 41, tiles: true }), 1, 0, 0);
      const fu = place(K.root, furnace(C.hash), -4, Y, -1);
      const fl = place(K.root, label('MD5', { size: 0.8, color: '#ffe7b0', border: PAL.amber, font: MONO }), -4, Y + 0.2, 1.9);
      const belt = (x0, x1) => { const m = mesh(new RoundedBoxGeometry(x1 - x0, 0.3, 1.6, 2, 0.1), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); m.position.set((x0 + x1) / 2, Y + 0.15, -1); K.root.add(m); };
      belt(-12.5, -5.8); belt(-2.2, 11);
      const url = place(K.root, sign(URL_LONG, { w: 6.4, h: 1.05, color: PAL.cyan }));
      const hex = '5a62509a84df';
      const tiles = [...hex].map((c) => place(K.root, tile(c, PAL.amber)));
      const laser = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 3.2), glowMat(PAL.red, 3)); laser.position.set(6.25, Y + 1.6, -1); K.root.add(laser);
      const l7 = place(K.root, label('First 7 = short code', { size: 0.66, color: '#ffe7b0', border: PAL.amber }), 2.5, Y + 3.5, -1);
      const l16 = place(K.root, label('Only 16 values each: 0-9 a-f', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 2.5, Y + 3.5, -1);
      const lfix = place(K.root, label('Illustrative: 43 bits → Base62 → 7', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), 2.5, Y + 3.5, -1);
      const tIn = K.say('Drop the long URL'), tOut = K.say('Out comes a string'), tCut = K.say('keep the first seven'), t16 = K.say('But a hex digit'), tFix = K.say('In practice, take more bits'), tB62 = K.say('convert them to Base62');
      return { fu, fl, url, tiles, laser, l7, l16, lfix, tIn, tOut, tCut, t16, tFix, tB62 };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tIn + 0.4, s.tOut + 0.2)), k2 = eIO(P(lt, s.t16 - 0.5, s.t16 + 1));
      K.cam.set([lerp(-5, 3, k), lerp(7.5, 8.5, k), lerp(17.5, 20, k) - k2 * 1.0], [lerp(-5.5, 3.4, k), lerp(2.0, 3.0, k), -1], 40);
      K.fx.dof(0.52, 0.24, 2.0);
      // 长网址沿传送带进炉
      const ux = lerp(-12, -2.6, eIn(P(lt, s.tIn - 0.6, s.tIn + 1.6)));
      const inside = P(ux, -8.8, -2.6);
      s.url.at(ux - inside * 0.0, Y + 0.85, -1).show(1).inner.scale.set(Math.max(0.01, 1 - inside), 1, 1);
      s.url.inner.position.x = -inside * 3.1 * 0; s.url.g.visible = inside < 0.99;
      s.fu.heat(pulse(lt, s.tIn + 0.8, s.tOut + 1.6, 0.3) + 0.6 * P(lt, s.t16, s.t16 + 0.5) * (1 - P(lt, s.tB62, s.tB62 + 0.5)), lt > s.t16 && lt < s.tB62 ? PAL.red : C.hash);
      // 十六进制吐出（整体右移）、切割
      const outK = eOut(P(lt, s.tOut - 0.2, s.tOut + 1.6)), cut = P(lt, s.tCut + 0.3, s.tCut + 1.3);
      const spin16 = lt > s.t16 && lt < s.tB62 - 0.2, b62 = lt >= s.tB62 - 0.2;
      s.tiles.forEach((t, i) => {
        const x = -0.6 + i * 1.0 - (1 - outK) * 12.5;
        if (x < -1.9) { t.show(0); return; }
        let y = Y + 0.3, z = -1, a = 1, ch = '5a62509a84df'[i], col = PAL.amber;
        if (i >= 7) { const f = P(lt, s.tCut + 0.6, s.tCut + 1.6); y -= eIn(f) * 3; z += f * 1.6; a = 1 - P(f, 0.6, 1); t.rot(f * 0.6, f * 1.2); }
        else { y += eOut(cut) * 0.5 + (spin16 ? Math.sin(lt * 26 + i) * 0.04 : 0); t.rot(0, 0); if (spin16) ch = HEX[Math.floor(lt * 14 + i * 5) % 16]; if (b62) { ch = '1LlJZFh'[i]; col = PAL.indigo; } }
        t.set(ch, col).at(x, y, z).show(a);
      });
      s.laser.visible = pulse(lt, s.tCut, s.tCut + 1.0, 0.15) > 0.05; s.laser.scale.y = pulse(lt, s.tCut, s.tCut + 1.0, 0.15);
      s.l7.show(pulse(lt, s.tCut + 0.6, s.t16 - 0.1, 0.3)); s.l16.show(pulse(lt, s.t16 + 0.2, s.tB62 - 0.2, 0.3)); s.lfix.show(eOut(P(lt, s.tB62, s.tB62 + 0.5)));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a = eOut(P(lt, s.t16 + 0.6, s.t16 + 1.2)) * out;
      if (a > 0) {
        H.panel(1350, 236, 510, 196, { accent: H.COL.red, a });
        H.txt('HEX, FIRST 7', 1376, 278, { size: 20, weight: 800, f: H.DISP, color: H.COL.red, ls: 2, a });
        H.txt('16⁷ ≈ 268 M', 1376, 336, { size: 40, weight: 800, f: H.MONO, a });
        H.txt('Need 365 B · under 1/1000', 1376, 400, { size: 24, color: H.COL.red, a });
      }
      const b = eOut(P(lt, s.tB62 + 0.2, s.tB62 + 0.8)) * out;
      H.card(1350, 452, 510, { tag: 'FIX', title: 'More bits → Base62 → cut 7', lines: [['Space back to 62⁷ ≈ 3.5 T', H.COL.lime]], color: H.COL.indigo, a: b, size: 23 });
    },
  },

  // ───────── 首领：哈希碰撞 ─────────
  collide: {
    mood: 'boss', stage: 'Boss · Hash Collision',
    build(K) {
      place(K.root, island({ r: 14, seed: 51, top: 0x4a2f4e }), 0, 0, 0);
      const fu = place(K.root, furnace(C.hash), -7, Y, 1.5);
      // 短码货架（数据库里已占用的短码）：6 列 × 4 行
      const cols = 6, rows = 4, cw = 1.5, sx0 = 4.5 - (cols - 1) * cw / 2, sy0 = Y + 0.9;
      const frame = mesh(new RoundedBoxGeometry(cols * cw + 0.6, rows * cw + 0.6, 1.2, 3, 0.2), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); frame.position.set(4.5, sy0 + (rows - 1) * cw / 2, -3.6); K.root.add(frame);
      const cells = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const hole = new THREE.Mesh(new THREE.PlaneGeometry(cw - 0.22, cw - 0.22), new THREE.MeshBasicMaterial({ color: 0x0b0c24 })); hole.position.set(sx0 + c * cw, sy0 + r * cw, -2.99); K.root.add(hole);
        const blk = new THREE.Mesh(new RoundedBoxGeometry(cw - 0.36, cw - 0.36, 0.4, 2, 0.08), glowMat(C.db, 0.8)); blk.position.set(sx0 + c * cw, sy0 + r * cw, -2.8); K.root.add(blk);
        cells.push({ c, r, x: sx0 + c * cw, y: sy0 + r * cw, blk, base: rnd(r * 7 + c * 3 + 2) < 0.38, fillAt: rnd(r * 11 + c * 5 + 9) });
      }
      const tgt = cells.find((q) => q.c === 2 && q.r === 1), free = cells.find((q) => q.c === 4 && q.r === 2);
      tgt.base = false; free.base = false;
      const shl = place(K.root, label('Database · codes in use', { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), 4.5, Y + 7.6, -3.4);
      const A = { b: place(K.root, bit({ color: C.req, scale: 1.1 })), url: place(K.root, sign('site-a.com/…', { w: 3.0, h: 0.7, color: PAL.cyan })), code: place(K.root, sign('5a62509', { w: 2.8, h: 0.9, color: PAL.amber, fg: '#ffe7b0' })) };
      const Bq = { b: place(K.root, bit({ color: C.req, scale: 1.1 })), url: place(K.root, sign('site-b.com/…', { w: 3.0, h: 0.7, color: PAL.cyan })), code: place(K.root, sign('5a62509', { w: 2.8, h: 0.9, color: PAL.amber, fg: '#ffe7b0' })) };
      const ext = place(K.root, sign('+preset', { w: 1.6, h: 0.7, color: PAL.pink, fg: '#ffd6f1', font: SANS }));
      const code2 = place(K.root, sign('7be04d1', { w: 2.8, h: 0.9, color: PAL.lime, fg: '#eaffdc' }));
      const q = place(K.root, packet(PAL.amber));
      const boom = place(K.root, burst({ color: PAL.red, n: 40, spread: 3, up: 3, seed: 5 }));
      const crash = place(K.root, label('Collision! 5a62509 is taken', { size: 0.72, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), tgt.x, tgt.y + 2.1, -1.6);
      const okL = place(K.root, label('✓ Free', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), free.x, free.y + 1.3, -1.8);
      const retry = place(K.root, label('Retries ×0', { size: 0.75, color: '#ffe7b0', border: PAL.amber, font: SANS }), -7, Y + 6.8, 1.5);
      const core = place(K.root, bossCore());
      const tB = K.say('that slot is already taken') - 2.5, tA = Math.min(K.say('Two different long URLs') - 0.6, tB - 1.7);
      const tExt = K.say('append a predefined string'), tRe = K.say('hash again'), tQ = K.say('check the database, and repeat'), tFree = K.say('until you find a free slot'), tFull = K.say('The fuller the table');
      return { fu, cells, tgt, free, shl, A, Bq, ext, code2, q, boom, crash, okL, retry, core, tA, tB, tX: tB + 2.5, tExt, tRe, tQ, tFree, tFull };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.5 + 0.12 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 0, p), lerp(8.5, 9.5, p), lerp(20, 21.5, p)], [lerp(-0.5, 1.5, p), 3.6, -0.5], 40);
      K.fx.dof(0.5, 0.25, 2.0);
      const mouthL = [-9.2, Y + 0.6, 1.5], mouthR = [-4.6, Y + 1.4, 1.5], tg = [s.tgt.x, s.tgt.y, -2.2], fr = [s.free.x, s.free.y, -2.2];
      // 一个长网址：走到炉口 → 进炉 → 吐出短码 → 飞向货架
      const run = (Q, t0, crashT) => {
        const k = lt - t0; const walk = P(k, 0, 1.0);
        Q.b.at(lerp(-14, mouthL[0] - 0.8, eOut(walk)), Y + hop((k * 2.6) % 1) * 0.25 * (walk < 1 ? 1 : 0), lerp(5.5, 1.5, eOut(walk))).look(mouthL[0], mouthL[2]).tint(C.req).show(k < -0.3 ? 0 : 1 - P(k, 3.0, 3.4));
        const ab = P(k, 1.0, 1.4);
        Q.url.at(lerp(Q.b.g.position.x, mouthL[0], ab), lerp(Y + 2.0, mouthL[1], ab), lerp(Q.b.g.position.z, mouthL[2], ab)).rot(Math.PI / 2 * ab * 0.6).show(k < -0.3 ? 0 : 1 - ab);
        const fly = P(k, 1.5, 2.4);
        let pos = arc(mouthR, tg, eIO(fly), 2.5);
        if (crashT != null && lt > crashT) { const kb = P(lt, crashT, crashT + 0.9); pos = [lerp(tg[0], tg[0] - 1.5, kb), tg[1] + hop(kb) * 1.4 - eIn(kb) * 3, lerp(tg[2], 0.5, kb)]; Q.code.rot(kb * 2, kb * 3).color(PAL.red).set('5a62509', '#ffd1d6').show(1 - P(kb, 0.7, 1)); }
        else Q.code.rot(0, 0).color(PAL.amber).set('5a62509', '#ffe7b0').show(fly > 0 ? eBack(P(fly, 0, 0.3)) * (crashT == null ? 1 - P(lt, t0 + 2.4, t0 + 2.6) : 1) : 0);
        Q.code.at(...pos);
      };
      run(s.A, s.tA, null); run(s.Bq, s.tB, s.tX);
      // 重试：长网址回来、接上预设串、再进炉
      const back = P(lt, s.tExt - 0.4, s.tExt + 0.2), join = eOut(P(lt, s.tExt, s.tExt + 0.8)), re = P(lt, s.tRe - 0.2, s.tRe + 0.5);
      const ux = lerp(-2.4, -5.0, eIn(re)), uy = Y + 3.6 - eIn(re) * 1.8;
      if (lt > s.tExt - 0.4) {
        s.Bq.url.at(ux, uy, 1.5 + 0.0).rot(0).show(eOut(back) * (1 - re)).set('site-b.com/…', '#e8f6ff');
        s.ext.at(lerp(ux + 3.5, ux + 2.3, join), uy, 1.5).show(eOut(P(lt, s.tExt - 0.2, s.tExt + 0.2)) * (1 - re));
      } else s.ext.show(0);
      const out2 = P(lt, s.tQ - 0.6, s.tQ - 0.1), q = P(lt, s.tQ - 0.1, s.tQ + 0.7), land = P(lt, s.tFree - 0.2, s.tFree + 0.6);
      s.code2.at(...(land > 0 ? arc([mouthR[0] + 1.6, mouthR[1] + 1.5, mouthR[2]], fr, eIO(land), 2.5) : [lerp(mouthR[0], mouthR[0] + 1.6, eOut(out2)), mouthR[1] + eOut(out2) * 1.5, mouthR[2]])).show(out2 > 0 ? eBack(P(out2, 0, 0.5)) * (1 - P(land, 0.95, 1)) : 0);
      s.q.at(...arc([mouthR[0] + 1.6, mouthR[1] + 1.5, mouthR[2]], fr, q < 0.5 ? eIO(q * 2) : eIO(2 - q * 2), 2)).show(q > 0 && q < 1 ? 1 : 0);
      s.okL.show(pulse(lt, s.tQ + 0.4, s.tFull, 0.25));
      // 货架：基础占用 + A 落位 + B2 落位 + “越来越满”
      const fullK = eIO(P(lt, s.tFull - 0.2, d - 0.8));
      s.cells.forEach((c) => {
        let on = c.base || c.fillAt < fullK * 0.92, col = C.db, k = 0.8;
        if (c === s.tgt) { on = lt > s.tA + 2.4; if (pulse(lt, s.tX - 0.1, s.tX + 1.2, 0.1) > 0.3) { col = PAL.red; k = 2.6; } }
        if (c === s.free) { on = lt > s.tFree + 0.5 || fullK > 0.9; if (pulse(lt, s.tQ + 0.4, s.tFree + 1.2, 0.2) > 0.3) { col = PAL.lime; k = 2.2; } }
        c.blk.visible = on || (c === s.free && pulse(lt, s.tQ + 0.4, s.tFree + 1.2, 0.2) > 0.3); setGlow(c.blk.material, col, k);
      });
      s.boom.at(s.tgt.x, s.tgt.y, -1.8).play(P(lt, s.tX, s.tX + 1.0));
      s.crash.show(pulse(lt, s.tX + 0.1, s.tExt - 0.3, 0.25));
      K.cam.shake(0.3 * pulse(lt, s.tX, s.tX + 0.8, 0.15) + 0.12 * fullK * (lt > s.tFull ? 1 : 0) * Math.abs(Math.sin(lt * 3)));
      K.fx.flash(1, 0.2, 0.3, 0.25 * pulse(lt, s.tX, s.tX + 0.5, 0.1));
      const n = lt < s.tRe ? 0 : lt < s.tFull ? 1 : 1 + Math.floor(fullK * 7);
      s.retry.set(`Retries ×${n}`, n > 3 ? '#ffb3bd' : '#ffe7b0').show(eOut(P(lt, s.tRe - 0.2, s.tRe + 0.3)));
      s.fu.heat(0.3 + 0.7 * Math.max(pulse(lt, s.tA + 0.9, s.tA + 1.7, 0.2), pulse(lt, s.tB + 0.9, s.tB + 1.7, 0.2), pulse(lt, s.tRe, s.tQ, 0.2), fullK * (0.6 + 0.4 * Math.sin(lt * 9))), fullK > 0.4 ? PAL.red : C.hash);
      s.core.at(11, Y + 6.5 + Math.sin(lt * 1.6) * 0.3, -6).spin(lt).show(eBack(P(lt, s.tX, s.tX + 0.7)) * (1 + 0.25 * fullK));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tFull + 0.2, s.tFull + 0.8)) * (1 - eIn(P(lt, d - 0.6, d - 0.2)));
      if (a <= 0) return;
      H.card(1430, 560, 430, { tag: 'COST', title: 'Fuller means harder to fit', lines: [], color: H.COL.red, a, size: 24 });
      H.statBar(1454, 690, 380, 'Retries', 0.15 + 0.8 * eIO(P(lt, s.tFull, d - 0.8)), { color: H.COL.red, a });
    },
  },

  // ───────── 布隆过滤器 + 唯一约束 ─────────
  bloom: {
    mood: 'action', stage: 'Support Item · Bloom Filter',
    build(K) {
      place(K.root, island({ r: 14, seed: 61, tiles: true }), 0, 0, -1);
      const gt = place(K.root, gate({ w: 11.5, h: 3.4, color: PAL.amber }), 0, Y, 3);
      const N = 12, lit0 = [0, 2, 3, 5, 7, 8, 10];
      const lamps = Array.from({ length: N }, (_, i) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), glowMat(PAL.amber, 1)); m.position.set(-5.5 + i * 1.0, Y + 4.45, 3.1); K.root.add(m);
        const sk = mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.22, 16), mat(0x2b2a5a)); sk.position.set(m.position.x, Y + 4.15, 3.1); K.root.add(sk);
        return { m, x: m.position.x, lit: lit0.includes(i) };
      });
      const bl = place(K.root, label('Bloom filter · bit array', { size: 0.62, color: '#ffe7b0', border: PAL.amber }), -7.6, Y + 4.4, 3);
      const db = place(K.root, silo({ r: 1.9, h: 4, color: C.db }), 0, Y, -9.5);
      const dl = place(K.root, label('Database', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), -3.4, Y + 2.0, -9.5);
      const shield = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.1, 10, 64), glowMat(PAL.lime, 2.4)); shield.rotation.x = Math.PI / 2; shield.position.set(0, Y + 0.4, -9.5); K.root.add(shield);
      const shield2 = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 4.6, 48, 1, true), glowMat(PAL.lime, 0.6, { opacity: 0.14, additive: true, side: THREE.DoubleSide })); shield2.position.set(0, Y + 2.3, -9.5); K.root.add(shield2);
      const ul = place(K.root, label('Unique constraint', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 0, Y + 5.0, -9.5);
      const rays = Array.from({ length: 6 }, () => { const r = ray(PAL.amber, 0.045); K.root.add(r.g); return r; });
      const bits = Array.from({ length: 4 }, () => place(K.root, bit({ color: C.req, scale: 1.15 })));
      const verdict = place(K.root, label('', { size: 0.66, color: '#e6ffd6', border: PAL.lime }), 0, Y + 3.0, 6.8);
      const pk = place(K.root, packet(PAL.amber));
      const dbAns = place(K.root, label('Check the DB', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), 2.8, Y + 4.6, -9.5);
      const rej = place(K.root, label('✕ Duplicate rejected', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 0, 0, 0);
      const t1 = K.say('If it says definitely not there') - 0.9, t2 = K.say('If it says maybe there') - 0.9, tChk = K.say('you still check the database'), tPair = K.say('When two requests') - 0.8, tU = K.say('unique constraint has the final say') - 0.3;
      return { gt, lamps, bl, db, dl, shield, shield2, ul, rays, bits, verdict, pk, dbAns, rej, t1, t2, tChk, tPair, tU };
    },
    update(s, lt, d, K) {
      const kz = eIO(P(lt, s.tPair - 0.3, s.tPair + 1.5));
      K.cam.set([lerp(-1, 2, kz), lerp(14, 15, kz), lerp(24, 22, kz)], [lerp(1.5, 2.5, kz), lerp(2.2, 1.4, kz), lerp(-1, -3.5, kz)], 40);
      K.fx.dof(0.5, 0.26, 2.0);
      // 三拨请求：Q1 一定不存在；Q2 可能存在→查库；Q3/Q4 同时到达、同一短码
      const Q = [
        { t: s.t1, x: 0, pos: [2, 4, 8], pass: s.t1 + 1.9 },
        { t: s.t2, x: 0, pos: [3, 7, 10], pass: s.tChk + 1.4 },
        { t: s.tPair, x: -1.7, pos: [1, 6, 9], pass: s.tPair + 1.9 },
        { t: s.tPair, x: 1.7, pos: [1, 6, 9], pass: s.tPair + 1.9 },
      ];
      const gz = 5.2; let open = 0, lampC = new Map(), verdictTxt = null, vCol = null;
      s.rays.forEach((r) => r.hide());
      let ri = 0;
      Q.forEach((q, i) => {
        const b = s.bits[i], k = lt - q.t;
        if (k < -1.6) { b.show(0); return; }
        const arrive = P(k, -1.6, 0); let x = q.x, z = lerp(15, gz, eOut(arrive)), col = C.req, a = 1;
        // 检查：射线照到 3 盏灯
        const chk = P(k, 0.1, 0.7);
        if (k > 0.1 && lt < q.pass && i < 3) { for (const pi of q.pos) { const L = s.lamps[pi]; if (ri < s.rays.length) s.rays[ri++].set([x, Y + 1.2, z], [L.x, Y + 4.45, 3.1], eOut(chk)).color(PAL.amber); lampC.set(pi, true); } }
        if (i === 3 && k > 0.1 && lt < q.pass) for (const pi of q.pos) { const L = s.lamps[pi]; if (ri < s.rays.length) s.rays[ri++].set([x, Y + 1.2, z], [L.x, Y + 4.45, 3.1], eOut(chk)).color(PAL.amber); }
        if (lt > q.pass) {
          const k2 = lt - q.pass; open = Math.max(open, pulse(k2, -0.2, 1.4, 0.2));
          const bounce = i === 3 && lt > s.tU;
          if (bounce) { const kb = P(lt, s.tU, s.tU + 1.2); z = lerp(-6.4, -3.5, eOut(kb)); col = C.bad; a = 1 - P(kb, 0.8, 1); b.squash(kb < 0.1 ? 0.7 : 1); s.rej.g.position.set(x + 1.2, Y + 2.4, z); }
          else { const tz = i >= 2 ? -6.4 : -7.6; z = lerp(gz, tz, eIO(P(k2, 0, i >= 2 ? 1.2 : 1.6))); col = C.ok; a = i === 3 ? 1 : 1 - P(lt, (i === 2 ? s.tU : q.pass + 1.6), (i === 2 ? s.tU : q.pass + 1.6) + 0.5); }
          x = lerp(q.x, i === 3 ? q.x : q.x * 0.4, P(k2, 0, 1));
        }
        b.at(x, Y + hop((lt * 2.6 + i * 0.3) % 1) * 0.25 * (k < 0 || lt > q.pass ? 1 : 0), z).face(Math.PI).tint(col, 0.4).show(eBack(P(k, -1.6, -1.2)) * a);
        if (i !== 3 && lt < q.pass + 0.8) {
          if (k > 0.7 && k < (q.pass - q.t) + 0.8) { verdictTxt = i === 1 ? 'Maybe there → check DB' : i === 0 ? 'Definitely not → use it' : 'Both see it free → both pass'; vCol = i === 1 ? 'amber' : i === 0 ? 'lime' : 'amber'; }
        }
      });
      s.lamps.forEach((L, i) => {
        const lit = L.lit || (lt > s.t1 + 2.4 && [2, 4, 8].includes(i));
        const hit = lampC.has(i);
        setGlow(L.m.material, hit && !lit ? PAL.red : PAL.amber, hit ? (lit ? 2.6 : 2.4) : lit ? 1.4 : 0.2);
      });
      s.gt.open(open * 0.9).lamp(open > 0.4 ? PAL.lime : PAL.amber);
      s.verdict.set(verdictTxt || '', vCol === 'lime' ? '#e6ffd6' : '#ffe7b0'); s.verdict.L.border = vCol === 'lime' ? '#9dff6a' : '#ffc04d'; s.verdict.L.bg = vCol === 'lime' ? 'rgba(20,60,20,0.88)' : 'rgba(40,30,8,0.88)'; s.verdict.show(verdictTxt ? 1 : 0);
      s.verdict.g.position.set(0, Y + 2.6, 7.6);
      // Q2：查库往返
      const pq = P(lt, s.tChk - 0.2, s.tChk + 1.2);
      s.pk.at(...arc([0, Y + 1.5, gz - 0.5], [0, Y + 3, -8.0], pq < 0.5 ? eIO(pq * 2) : eIO(2 - pq * 2), 2.5)).show(pq > 0 && pq < 1 ? 1 : 0);
      s.dbAns.show(pulse(lt, s.tChk + 0.3, s.tChk + 1.8, 0.2));
      const sh = eBack(P(lt, s.tU - 0.6, s.tU)); s.shield.visible = sh > 0.02; s.shield.scale.setScalar(Math.max(0.01, sh)); s.shield2.visible = sh > 0.02; s.shield2.scale.set(Math.max(0.01, sh), 1, Math.max(0.01, sh));
      setGlow(s.shield.material, PAL.lime, 2.4 + 2 * pulse(lt, s.tU, s.tU + 0.6, 0.1));
      s.ul.show(eOut(P(lt, s.tU - 0.3, s.tU + 0.2))); s.rej.show(pulse(lt, s.tU + 0.2, d - 0.4, 0.25));
      s.db.fill(0.45 + 0.1 * P(lt, s.t1 + 2, s.t1 + 2.6) + 0.1 * P(lt, s.tU, s.tU + 0.5));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a = eOut(P(lt, K.say('It only filters') - 0.2, K.say('It only filters') + 0.4)) * out;
      H.card(1350, 300, 510, { tag: 'BLOOM FILTER', title: 'Only a filter', lines: [['"Definitely not" → use it', H.COL.lime], ['"Maybe" → still query the DB', H.COL.amber], ['Can\'t prove uniqueness', H.COL.red]], color: H.COL.amber, a, size: 23 });
    },
    cues: (K, s) => [[s.t1 + 0.1, 'select', 0.6], [s.t1 + 1.9, 'pass', 0.6], [s.t2 + 0.1, 'select', 0.6], [s.tChk - 0.2, 'packet', 0.6], [s.tChk + 1.4, 'pass', 0.5], [s.tPair + 0.1, 'select', 0.6], [s.tPair + 1.9, 'pass', 0.6], [s.tU - 0.6, 'shield'], [s.tU, 'deny', 0.7]],
  },

  // ───────── 反击：唯一 ID + Base62 ─────────
  base62: {
    mood: 'boss', stage: 'Item 2 · Unique ID + Base62',
    build(K) {
      place(K.root, island({ r: 14.5, seed: 71, tiles: true }), 0, 0, 0);
      const gen = place(K.root, machine(C.id, 4.6), -10.5, Y, -2);
      const gl = place(K.root, label('Distributed ID generator', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), -10.5, Y + 0.2, 0.4);
      const xs = Array.from({ length: 7 }, (_, i) => -6.2 + i * 2.15);
      xs.forEach((x, i) => {
        const h = 1.5 - i * 0.12; const pd = mesh(new RoundedBoxGeometry(1.8, h, 1.8, 3, 0.15), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.7 })); pd.position.set(x, Y + h / 2, -1); K.root.add(pd);
        const e = outline(1.8, 1.8, PAL.indigo, 1.4); e.position.set(x, Y + h, -1); K.root.add(e);
      });
      const steps = []; { let n = 2009215674938n; for (let i = 0; i < 7; i++) { const q = n / 62n, r = Number(n % 62n); steps.push({ n: n.toString(), q: q.toString(), r, ch: B62[r] }); n = q; } }
      const idS = place(K.root, sign('2009215674938', { w: 4.2, h: 0.85, color: PAL.indigo, fg: '#e0e1ff' }));
      const div = place(K.root, label('÷ 62', { size: 0.7, color: '#ffe7b0', border: PAL.amber, font: MONO }), 0, 0, 0);
      const rems = steps.map((st) => place(K.root, tile(st.ch, PAL.indigo)));
      const remL = steps.map((st) => place(K.root, label(`rem ${st.r}`, { size: 0.5, color: '#c9c8ff', bg: null, font: SANS }), 0, 0, 0));
      const plate = mesh(new RoundedBoxGeometry(8.4, 0.4, 1.8, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); plate.position.set(0, Y + 0.2, 4.8); K.root.add(plate); const plG = new THREE.Group(); K.root.add(plG);
      const plE = outline(8.4, 1.8, PAL.lime, 1.2); plE.position.set(0, Y + 0.4, 4.8); K.root.add(plE);
      const codeL = place(K.root, label('Short code zn9edcu', { size: 0.8, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime, font: SANS }), 0, Y - 0.3, 6.9);
      const core = place(K.root, bossCore());
      const boom = place(K.root, burst({ color: PAL.red, n: 60, spread: 6, up: 4, size: 0.2, seed: 9 }));
      const tGen = K.say('First, ask the distributed'), tDiv = K.say('Then divide by sixty-two'), tRev = K.say('Read them backwards'), tBook = K.say('The book\'s thirteen-digit ID'), tWin = K.say('Unique IDs mean');
      const st = Math.min(0.62, (tRev + 0.6 - tDiv) / 7);
      return { gen, gl, xs, steps, idS, div, rems, remL, plE, plate, codeL, core, boom, tGen, tDiv, tRev, tBook, tWin, st };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.45 * (1 - P(lt, s.tWin, s.tWin + 1.2)));
      // 镜头跟着 ID 走，再退到全景看短码
      const prog = P(lt, s.tDiv, s.tDiv + 7 * s.st), back = eIO(P(lt, s.tRev - 0.2, s.tRev + 1.2));
      const wide = eIO(P(lt, s.tDiv - 1.2, s.tDiv + 0.2)), gx = lerp(-8.5, 3.0, wide);
      K.cam.set([lerp(lerp(gx, 2.6, wide), 3.2, back), lerp(lerp(9, 11, wide), 10.5, back), lerp(lerp(18, 22.5, wide), 21, back)], [lerp(gx + 0.5, 3.6, back), lerp(lerp(4.4, 4.2, wide), 3.0, back), lerp(0, 1.4, back)], 40);
      K.fx.dof(0.5, 0.25, 2.0);
      s.gen.spin(lt, 0.4 + pulse(lt, s.tGen, s.tGen + 1.6, 0.3));
      // ID 字牌：从生成器出来，逐级除以 62
      const out = eOut(P(lt, s.tGen + 0.4, s.tGen + 1.4));
      const i = Math.floor(clamp((lt - s.tDiv) / s.st, 0, 7.999)), fk = clamp((lt - s.tDiv) / s.st - i);
      let idx, idy, txt;
      if (lt < s.tDiv) { idx = lerp(-10.5, s.xs[0], eIO(P(lt, s.tGen + 1.4, s.tDiv))); idy = lerp(Y + 3.5, Y + 2.3, out); txt = s.steps[0].n; }
      else if (i < 7) { idx = lerp(s.xs[i], s.xs[Math.min(6, i + 1)], eIO(P(fk, 0.55, 1))); idy = Y + 2.7 - i * 0.12 + hop(P(fk, 0.55, 1)) * 0.6; txt = fk < 0.45 ? s.steps[i].n : s.steps[i].q; }
      else { idx = s.xs[6]; idy = Y + 1.6; txt = '0'; }
      const idA = lt < s.tGen + 0.4 ? 0 : lt < s.tDiv + 7 * s.st ? eBack(P(lt, s.tGen + 0.4, s.tGen + 0.9)) : 1 - P(lt, s.tDiv + 7 * s.st, s.tDiv + 7 * s.st + 0.4);
      s.idS.set(txt, '#e0e1ff').at(idx, idy, -1).show(idA);
      s.div.g.position.set(idx, idy + 1.1, -1); s.div.show(lt > s.tDiv - 0.2 && i < 7 ? pulse(fk, 0.0, 0.6, 0.1) : 0);
      // 余数方块：落在每级台前；“倒着读”时排成短码
      s.rems.forEach((t, j) => {
        const tPop = s.tDiv + j * s.st + 0.3, pop = eBack(P(lt, tPop, tPop + 0.35));
        const fin = 6 - j, fx2 = -3.3 + fin * 1.1;
        const mv = eIO(P(lt, s.tRev - 0.1 + (6 - j) * 0.08, s.tRev + 0.8 + (6 - j) * 0.08));
        const p0 = [s.xs[j], Y + 0.0, 1.0], p1 = [fx2, Y + 0.4, 4.8];
        const pp = arc(p0, p1, mv, 2.2);
        const win = lt > s.tWin;
        t.set(s.steps[j].ch, win ? PAL.lime : mv > 0.99 ? PAL.cyan : PAL.indigo).at(...pp).rot(0).show(pop);
        s.remL[j].g.position.set(s.xs[j], Y + 1.75, 1.2); s.remL[j].show(pop * (1 - P(mv, 0, 0.3)));
      });
      s.codeL.show(eOut(P(lt, s.tBook - 0.2, s.tBook + 0.4)));
      { const pa = eBack(P(lt, s.tRev - 0.7, s.tRev - 0.1)); s.plate.visible = s.plE.visible = pa > 0.02; s.plate.scale.set(Math.max(0.01, pa), 1, 1); s.plE.scale.set(Math.max(0.01, pa), 1, 1); }
      setGlow(s.plE.userData.m, PAL.lime, 1.0 + 1.6 * pulse(lt, s.tWin, s.tWin + 1.2, 0.2));
      // 首领：碰撞晶核在 ID 不重复时被击碎
      const hit = P(lt, s.tWin, s.tWin + 0.3);
      s.core.at(1.5, Y + 7.2 + Math.sin(lt * 1.6) * 0.3, -9).spin(lt * (1 + hit * 4)).show(lt < s.tWin + 0.3 ? 1 + 0.3 * hit : 0);
      s.boom.at(1.5, Y + 7.2, -9).play(P(lt, s.tWin + 0.25, s.tWin + 1.6));
      K.fx.flash(0.8, 1, 0.6, 0.3 * pulse(lt, s.tWin + 0.2, s.tWin + 0.7, 0.1));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a = eOut(P(lt, s.tDiv - 0.3, s.tDiv + 0.3)) * out * (1 - eIn(P(lt, s.tWin - 0.3, s.tWin + 0.2)));
      if (a <= 0) return;
      const x0 = 1300, y0 = 236, w = 560;
      H.panel(x0, y0, w, 66 + 7 * 40, { accent: H.COL.indigo, a });
      H.txt('÷ 62, remainder · alphabet 0-9 a-z A-Z', x0 + 22, y0 + 40, { size: 20, weight: 800, color: H.COL.indigo, a });
      s.steps.forEach((st, j) => {
        const b = a * eOut(P(lt, s.tDiv + j * s.st + 0.3, s.tDiv + j * s.st + 0.6));
        const y = y0 + 84 + j * 40;
        H.txt(st.n, x0 + 300, y, { size: 22, weight: 600, f: H.MONO, align: 'right', color: H.COL.ink, a: b });
        H.txt(`rem ${st.r}`, x0 + 330, y, { size: 22, weight: 600, color: H.COL.mute, a: b });
        H.txt(`→ ${st.ch}`, x0 + 440, y, { size: 24, weight: 800, f: H.MONO, color: H.COL.cyan, a: b });
      });
    },
    cues: (K, s) => [[s.tGen + 0.4, 'rise', 0.6], ...s.steps.map((_, j) => [s.tDiv + j * s.st + 0.3, 'pop', 0.55]), [s.tRev, 'whoosh', 0.5], [s.tWin + 0.25, 'impact']],
  },

  // ───────── 两件装备怎么选 ─────────
  compare: {
    mood: 'calm', stage: 'Item Showdown',
    build(K) {
      place(K.root, island({ r: 15, seed: 81, tiles: true }), 0, 0, 0);
      const mk = (x, col) => { const p = mesh(new RoundedBoxGeometry(9, 0.6, 7, 3, 0.2), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.7 })); p.position.set(x, Y + 0.3, 0); K.root.add(p); const e = outline(9, 7, col, 1.6); e.position.set(x, Y + 0.6, 0); K.root.add(e); };
      mk(-5.6, PAL.amber); mk(5.6, PAL.indigo);
      const fu = place(K.root, furnace(C.hash), -5.6, Y + 0.6, -2); fu.g.scale.setScalar(0.6);
      const gen = place(K.root, machine(C.id, 3.6), 5.6, Y + 0.6, -2.2); gen.g.scale.setScalar(0.65);
      const lh = place(K.root, label('Hash + collision handling', { size: 0.7, color: '#ffe7b0', border: PAL.amber }), -5.6, Y + 0.4, 4.3);
      const lb = place(K.root, label('Unique ID + Base62', { size: 0.7, color: '#e0e1ff', border: PAL.indigo }), 5.6, Y + 0.4, 4.3);
      const hc = ['k8Pq2Za', '5a62509', 'Q7m0xTe', '3vR9bLc'], bc = ['zn9edcu', 'zn9edcv', 'zn9edcw', 'zn9edcx'];
      const hS = hc.map((c) => place(K.root, sign(c, { w: 2.5, h: 0.85, color: PAL.amber, fg: '#ffe7b0' })));
      const bS = bc.map((c) => place(K.root, sign(c, { w: 2.5, h: 0.85, color: PAL.indigo, fg: '#e0e1ff' })));
      const spy = place(K.root, bit({ color: PAL.pink, scale: 1.0 }));
      const boom = place(K.root, burst({ color: PAL.red, n: 26, spread: 1.8, up: 1.8 }));
      const lock = place(K.root, padlock(PAL.amber));
      const lockL = place(K.root, label('Private content still needs auth', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), 0, 0, 0);
      const tH = K.say('Hashing needs no ID generator'), tCol = K.say('but collisions happen'), tB = K.say('Base62 never collides'), tGuess = K.say('sequential IDs'), tAddr = K.say('a short code is just an address');
      return { fu, gen, lh, lb, hS, bS, spy, boom, lock, lockL, tH, tCol, tB, tGuess, tAddr };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), ga = eIO(P(lt, s.tGuess - 0.5, s.tGuess + 1));
      K.cam.set([lerp(0, 2, p) + ga * 1.0, lerp(10, 9.5, p), lerp(23.5, 22.5, p)], [lerp(2.4, 3.2, p) + ga * 0.8, 3.4, 0], 40);
      K.fx.dof(0.5, 0.26, 2.0);
      s.fu.heat(0.4 + 0.6 * pulse(lt, s.tCol - 0.3, s.tCol + 1.2, 0.2)); s.gen.spin(lt, 0.5 + 0.5 * pulse(lt, s.tB - 0.3, s.tB + 1.6, 0.3));
      s.lh.show(eOut(P(lt, s.tH - 0.5, s.tH))); s.lb.show(eOut(P(lt, s.tB - 0.5, s.tB)));
      // 哈希侧：短码散乱（不可预测）；“会碰撞”时两块撞在一起
      s.hS.forEach((sg, i) => {
        const x = -7.9 + (i % 2) * 4.2, z = -0.6 + Math.floor(i / 2) * 2.6, y = Y + 1.4 + (i % 2) * 0.5 + Math.sin(lt * 1.5 + i) * 0.1;
        let xx = x, rot = (rnd(i + 3) - 0.5) * 0.2;
        if (i === 1) { const c = P(lt, s.tCol - 0.2, s.tCol + 0.3); xx = lerp(x, -6.0, eIn(c)) + (c >= 1 ? -0.3 * P(lt, s.tCol + 0.3, s.tCol + 0.8) : 0); }
        sg.at(xx, y, z).rot(rot).color(i === 1 && pulse(lt, s.tCol + 0.25, s.tCol + 1.6, 0.2) > 0.3 ? PAL.red : PAL.amber).show(eBack(P(lt, s.tH - 0.3 + i * 0.1, s.tH + 0.2 + i * 0.1)));
      });
      s.boom.at(-6.4, Y + 1.8, -0.6).play(P(lt, s.tCol + 0.25, s.tCol + 1.2));
      // Base62 侧：短码整齐递增；探子按顺序一个个猜中
      s.bS.forEach((sg, i) => {
        const x = 2.0 + i * 2.65 - 0.6, z = 2.0, y = Y + 1.4;
        const hitT = s.tGuess + 0.4 + i * 0.55, hit = lt > hitT && lt < s.tAddr + 0.4;
        sg.at(x, y, z).rot(0).color(hit ? PAL.pink : PAL.indigo, hit ? 2.8 : 2.2).show(eBack(P(lt, s.tB - 0.3 + i * 0.1, s.tB + 0.2 + i * 0.1)));
      });
      const si = clamp((lt - s.tGuess - 0.4) / 0.55, 0, 3.4);
      const sx = 1.4 + si * 2.65, gotoLock = P(lt, s.tAddr - 0.2, s.tAddr + 0.8), bounce = P(lt, s.tAddr + 0.8, s.tAddr + 1.6);
      const spx = lerp(sx, 5.6, eIO(gotoLock)), spz = lerp(3.6, -0.8, eIO(gotoLock)) + eOut(bounce) * 1.8;
      s.spy.at(spx, Y + 0.6 + hop((si % 1)) * 0.8 + hop(bounce) * 0.8, spz).face(gotoLock > 0 ? Math.PI : Math.PI / 2 * 0).tint(PAL.pink, 0.4).squash(bounce > 0 && bounce < 0.15 ? 0.7 : 1).show(lt > s.tGuess - 0.2 ? eBack(P(lt, s.tGuess - 0.2, s.tGuess + 0.2)) : 0);
      s.lock.at(5.6, Y + 0.7, -0.6 - 1.4).show(eBack(P(lt, s.tAddr + 0.2, s.tAddr + 0.8)));
      s.lockL.g.position.set(5.6, Y + 3.6, -2); s.lockL.show(eOut(P(lt, s.tAddr + 0.6, s.tAddr + 1.1)));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a = eOut(P(lt, s.tH - 0.4, s.tH + 0.2)) * out; if (a <= 0) return;
      const x0 = 1270, y0 = 236, w = 600;
      H.panel(x0, y0, w, 296, { accent: H.COL.cyan, a });
      H.txt('Hash', x0 + 205, y0 + 44, { size: 22, weight: 800, color: H.COL.amber, a }); H.txt('Base62', x0 + 395, y0 + 44, { size: 22, weight: 800, color: H.COL.indigo, a });
      const rows = [['ID generator', 'Not needed', 'Needed', s.tH], ['Collisions', 'Must handle', 'None, IDs unique', s.tCol], ['Predictable', 'Hard to guess', 'Easy to guess', s.tGuess]];
      rows.forEach(([n, h, b, t], i) => {
        const r = a * eOut(P(lt, t - 0.2, t + 0.4)), y = y0 + 100 + i * 54;
        H.txt(n, x0 + 24, y, { size: 22, weight: 600, color: H.COL.mute, a: r });
        H.txt(h, x0 + 205, y, { size: 22, weight: 700, color: i === 1 ? H.COL.red : H.COL.ink, a: r });
        H.txt(b, x0 + 395, y, { size: 22, weight: 700, color: i === 2 ? H.COL.pink : i === 1 ? H.COL.lime : H.COL.ink, a: r });
      });
      const c = eOut(P(lt, s.tAddr - 0.2, s.tAddr + 0.4)) * out;
      H.txt('Short code = address, not permission', x0 + 24, y0 + 268, { size: 24, weight: 800, color: H.COL.amber, a: c });
    },
    cues: (K, s) => [[s.tCol + 0.25, 'impact', 0.6], ...[0, 1, 2, 3].map((i) => [s.tGuess + 0.4 + i * 0.55, 'jump', 0.5]), [s.tAddr + 0.8, 'lock', 0.7]],
  },

  // ───────── 任务二：创建链路 ─────────
  write: {
    mood: 'action', stage: 'Mission 2 · Create Path',
    build(K) {
      place(K.root, island({ r: 15, seed: 91, tiles: true }), 0, 0, 0);
      const web = place(K.root, tower({ h: 6, w: 3.4, d: 3.4, color: 0x3b3f82, seed: 92 }), -5, Y, 1);
      const db = place(K.root, silo({ r: 1.8, h: 3.8, color: C.db }), 0.5, Y, -6);
      const gen = place(K.root, machine(C.id, 4.2), 5.5, Y, -4);
      const lb = [place(K.root, label('Web server', { size: 0.6, color: '#cff6ff', border: PAL.cyan }), -5, Y + 7.2, 1), place(K.root, label('Database', { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), 0.5, Y + 5.2, -6), place(K.root, label('ID generator', { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), 5.5, Y + 6.8, -4)];
      const b62 = place(K.root, furnace(PAL.indigo), 4.5, Y, 4); b62.g.scale.setScalar(0.55); b62.g.rotation.y = -0.4;
      const lb62 = place(K.root, label('Base62', { size: 0.6, color: '#e0e1ff', border: PAL.indigo, font: MONO }), 4.5, Y + 0.2, 6.4);
      const users = [place(K.root, bit({ color: C.req, scale: 1.2 })), place(K.root, bit({ color: C.req, scale: 1.2 }))];
      const urls = [place(K.root, sign('site-a.com/old-post', { w: 4.4, h: 0.85, color: PAL.cyan })), place(K.root, sign('site-c.com/new-page', { w: 4.4, h: 0.85, color: PAL.cyan }))];
      const codes = [place(K.root, sign('zn9edcu', { w: 2.6, h: 0.85, color: PAL.lime, fg: '#eaffdc' })), place(K.root, sign('zn9edcv', { w: 2.6, h: 0.85, color: PAL.lime, fg: '#eaffdc' }))];
      const pk = [place(K.root, packet(PAL.cyan)), place(K.root, packet(PAL.cyan)), place(K.root, packet(PAL.cyan))];
      const idS = place(K.root, sign('2009215674939', { w: 3.6, h: 0.8, color: PAL.indigo, fg: '#e0e1ff' }));
      const bundle = [place(K.root, sign('ID', { w: 0.9, h: 0.55, color: PAL.indigo, fg: '#e0e1ff' })), place(K.root, sign('Code', { w: 1.1, h: 0.55, color: PAL.lime, fg: '#eaffdc', font: SANS })), place(K.root, sign('Long URL', { w: 1.4, h: 0.55, color: PAL.cyan, font: SANS }))];
      const ans = place(K.root, label('', { size: 0.6, color: '#e6ffd6', border: PAL.lime }), 0.5, Y + 6.4, -6);
      const row = place(K.root, label('<2009215674939, zn9edcv, site-c.com/new-page>', { size: 0.5, color: '#e0e1ff', bg: 'rgba(14,16,44,0.88)', border: PAL.indigo, font: MONO }), 0.5, Y + 7.3, -6);
      const tA = K.say('A long URL arrives'), tHas = K.say('If it already has a short code'), tNo = K.say('If not, ask'), tB62 = K.say('convert it to Base62'), tSave = K.say('together in the database');
      return { web, db, gen, lb, b62, lb62, users, urls, codes, pk, idS, bundle, ans, row, tA, tHas, tNo, tB62, tSave };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 1, p), lerp(12, 12.5, p), lerp(24, 25, p)], [lerp(1.5, 2.8, p), 2.6, lerp(0, -0.5, p)], 40);
      K.fx.dof(0.5, 0.26, 2.0);
      s.web.blink(lt); s.gen.spin(lt, 0.4 + pulse(lt, s.tNo + 0.6, s.tNo + 2.2, 0.3));
      s.b62.heat(0.3 + pulse(lt, s.tB62 - 0.3, s.tB62 + 1.2, 0.2), PAL.indigo);
      const door = [-5, Y, 3.6], dbP = [0.5, Y + 2.5, -5.2], genP = [5.5, Y + 2.5, -2.9], b62P = [4.5, Y + 1.2, 4.6];
      const ping = (pk, from, to, t0, dur = 0.9) => { const k = P(lt, t0, t0 + dur); pk.at(...arc(from, to, k < 0.5 ? eIO(k * 2) : eIO(2 - k * 2), 2.2)).show(k > 0 && k < 1 ? 1 : 0); };
      const pt = (from, to, t0, dur = 0.7) => arc(from, to, eIO(P(lt, t0, t0 + dur)), 1.6);
      // 请求 A：已存在 → 直接返回
      const T = [s.tA - 0.8, s.tNo - 1.0];
      [0, 1].forEach((i) => {
        const b = s.users[i], t = lt - T[i], walk = P(t, 0, 1.0), ret = i === 0 ? P(lt, s.tHas + 0.6, s.tHas + 1.6) : P(lt, s.tSave + 1.4, s.tSave + 2.4);
        const bx = lerp(-12, -5, eOut(walk)) - ret * 7, bz = lerp(9, 4.4, eOut(walk)) + ret * 3;
        b.at(bx, Y + hop((t * 2.6) % 1) * 0.25 * ((walk > 0 && walk < 1) || (ret > 0 && ret < 1) ? 1 : 0), bz).look(ret > 0 ? -14 : -5, ret > 0 ? 10 : 1).tint(ret > 0 ? C.ok : C.req, 0.35).show(t < 0 ? 0 : 1 - P(ret, 0.8, 1));
        const ab = P(t, 1.0, 1.4);
        s.urls[i].at(lerp(bx, -5, ab), lerp(Y + 2.2, Y + 2.0, ab), lerp(bz, 2.6, ab)).rot(0.15).show(t < 0 ? 0 : 1 - ab);
      });
      ping(s.pk[0], [-4.5, Y + 3, 2.4], dbP, s.tA + 0.1, 1.2);
      // A 拿回已有短码
      const aRet = P(lt, s.tHas - 0.2, s.tHas + 0.6), aBack = P(lt, s.tHas + 0.6, s.tHas + 1.6);
      s.codes[0].at(...(aBack > 0 ? arc([-5, Y + 3, 3.6], [-12, Y + 2.2, 10.2], eIO(aBack), 1.0) : arc(dbP, [-5, Y + 3, 3.6], eIO(aRet), 2))).rot(0.15).show(aRet > 0 ? eBack(P(aRet, 0, 0.3)) * (1 - P(aBack, 0.85, 1)) : 0);
      // B：数据库没有 → ID 生成器 → Base62 → 存库 → 返回
      ping(s.pk[1], [-4.5, Y + 3, 2.4], dbP, s.tNo - 0.1, 1.0);
      ping(s.pk[2], [-4.5, Y + 3, 2.4], genP, s.tNo + 0.7, 1.1);
      const idOut = P(lt, s.tNo + 1.3, s.tNo + 2.0), idTo = P(lt, s.tB62 - 0.8, s.tB62 - 0.1);
      s.idS.at(...(idTo > 0 ? pt(genP, b62P, s.tB62 - 0.8) : [5.5, lerp(Y + 4.6, Y + 6, eOut(idOut)), -3.1])).rot(-0.3).show(idOut > 0 ? eBack(P(idOut, 0, 0.4)) * (1 - P(idTo, 0.85, 1)) : 0);
      const cOut = P(lt, s.tB62 + 0.4, s.tB62 + 1.0), cTo = P(lt, s.tSave - 0.4, s.tSave + 0.3), cBack = P(lt, s.tSave + 1.4, s.tSave + 2.4);
      const cWeb = [-5, Y + 3, 3.6];
      s.codes[1].at(...(cBack > 0 ? arc(cWeb, [-12, Y + 2.2, 10.2], eIO(cBack), 1.0) : cTo > 0 ? arc([2.6, Y + 3.2, 5], cWeb, eIO(cTo), 2.4) : [lerp(3.6, 2.6, eOut(cOut)), lerp(Y + 1.2, Y + 3.2, eOut(cOut)), 5])).rot(0.15).show(cOut > 0 ? eBack(P(cOut, 0, 0.4)) * (1 - P(cBack, 0.85, 1)) : 0);
      const sv = P(lt, s.tSave + 0.2, s.tSave + 1.2);
      s.bundle.forEach((bd, j) => { const from = [-4.6 + j * 1.2, Y + 4.2 + j * 0.3, 2.6], pp = arc(from, [0.5 + (j - 1) * 0.5, Y + 3.6, -5.2], eIO(sv), 2.5); bd.at(...pp).rot(0.1).show(sv > 0 && sv < 1 ? eBack(P(sv, 0, 0.2)) : 0); });
      s.db.fill(0.4 + 0.18 * eOut(P(lt, s.tSave + 1.0, s.tSave + 1.6))); s.db.color(pulse(lt, s.tSave + 1.0, s.tSave + 2.2, 0.2) > 0.3 ? PAL.lime : C.db);
      // 数据库回答
      const aTxt = lt < s.tNo - 0.3 ? '✓ Exists: zn9edcu' : '✕ Not found';
      s.ans.set(aTxt, lt < s.tNo - 0.3 ? '#e6ffd6' : '#ffd1d6'); s.ans.L.border = lt < s.tNo - 0.3 ? '#9dff6a' : '#ff4d5e'; s.ans.L.bg = lt < s.tNo - 0.3 ? 'rgba(20,60,20,0.88)' : 'rgba(80,10,24,0.88)';
      s.ans.show(Math.max(pulse(lt, s.tHas - 0.4, s.tHas + 1.4, 0.2), pulse(lt, s.tNo + 0.3, s.tNo + 1.8, 0.2)));
      s.row.show(eOut(P(lt, s.tSave + 1.1, s.tSave + 1.6)));
      s.lb.forEach((l) => l.show(lt < s.tSave + 1.0 ? 1 : 1)); s.lb[1].g.position.y = Y + 5.2;
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const st = [['Lookup: URL already there?', s.tA], ['Yes → return it', s.tHas], ['No → get a unique ID', s.tNo], ['ID → Base62 code', s.tB62], ['Save <id, code, long URL>', s.tSave]];
      const a = eOut(P(lt, s.tA - 0.4, s.tA + 0.2)) * out; if (a <= 0) return;
      H.panel(1380, 236, 480, 60 + st.length * 46, { accent: H.COL.cyan, a });
      H.txt('CREATE FLOW', 1404, 276, { size: 20, weight: 800, color: H.COL.cyan, a });
      st.forEach(([t, t0], i) => { const on = lt > t0 - 0.3, cur = on && (i === st.length - 1 || lt < st[i + 1][1] - 0.3); H.txt(`${i + 1}  ${t}`, 1404, 322 + i * 46, { size: 23, weight: cur ? 800 : 600, color: cur ? H.COL.ink : on ? H.COL.mute : H.COL.dim, a: a * (on ? 1 : 0.6) }); });
    },
    cues: (K, s) => [[s.tA + 0.1, 'packet', 0.5], [s.tHas + 0.6, 'pass', 0.5], [s.tNo - 0.1, 'packet', 0.5], [s.tNo + 0.7, 'packet', 0.5], [s.tNo + 1.3, 'pop', 0.6], [s.tB62 + 0.4, 'coin', 0.6], [s.tSave + 1.0, 'drop', 0.6], [s.tSave + 1.4, 'pass', 0.5]],
  },

  // ───────── 任务三：跳转链路 ─────────
  read: {
    mood: 'action', stage: 'Mission 3 · Redirect Path',
    build(K) {
      place(K.root, island({ r: 11, seed: 101, tiles: true }), 0, 0, 0);
      place(K.root, island({ r: 4.5, seed: 102, top: 0x3b4f72, deco: false }), -15, -0.8, 7);
      place(K.root, island({ r: 5.5, seed: 103, top: 0x3b5a6e }), 10.5, -1.5, -12.5);
      const dtw = place(K.root, tower({ h: 5, w: 2.6, d: 2.6, color: 0x4a3f6e, seed: 104 }), 11, Y - 1.5, -14);
      const web = place(K.root, tower({ h: 6.5, w: 3.4, d: 3.4, color: 0x3b3f82, seed: 105 }), -3, Y, 0);
      const cache = place(K.root, silo({ r: 1.3, h: 2.6, color: C.cache }), 3, Y, 4);
      const db = place(K.root, silo({ r: 1.8, h: 3.8, color: C.db }), 3.5, Y, -5.5);
      const lb = [place(K.root, label('Web server', { size: 0.6, color: '#cff6ff', border: PAL.cyan }), -3, Y + 7.6, 0), place(K.root, label('Cache', { size: 0.6, color: '#ffe7b0', border: PAL.amber }), 3, Y + 0.2, 6.2), place(K.root, label('Database', { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), 3.5, Y + 5.2, -5.5), place(K.root, label('Long URL', { size: 0.6, color: '#e6ffd6', border: PAL.lime }), 10.5, Y + 0.2, -8.3)];
      const toWeb = beam([[-15, Y - 0.8, 7], [-10, Y + 1, 5.5], [-5, Y, 2.8]], { color: PAL.cyan, r: 0.05, k: 1.2 });
      const jump = beam([[-1.5, Y + 4.5, 0.5], [6, Y + 11, -6], [10, Y - 1.3, -12]], { color: PAL.lime, r: 0.08, k: 1.8 });
      K.root.add(toWeb.g, jump.g);
      const users = [place(K.root, bit({ color: C.req, scale: 1.15 })), place(K.root, bit({ color: C.req, scale: 1.15 }))];
      const pk = [place(K.root, packet(PAL.cyan)), place(K.root, packet(PAL.cyan)), place(K.root, packet(PAL.indigo))];
      const tag = [place(K.root, label('✓ Hit', { size: 0.66, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 3, Y + 4.4, 4), place(K.root, label('✕ Miss', { size: 0.66, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 3, Y + 4.4, 4), place(K.root, label('Back into cache', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), 3.0, Y + 6.2, -1)];
      const r302 = place(K.root, label('Redirect → long URL', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 0, 0, 0);
      const tClick = K.say('A user clicks a short link'), tC = K.say('check the cache first'), tHit = K.say('On a hit'), tMiss = K.say('On a miss'), tDb = K.say('we query the database'), tPut = K.say('put the result back in the cache'), tRed = K.say('Finally we return a redirect'), tGo = K.say('the browser goes on');
      return { dtw, web, cache, db, lb, toWeb, jump, users, pk, tag, r302, tClick, tC, tHit, tMiss, tDb, tPut, tRed, tGo };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), kr = eIO(P(lt, s.tRed - 0.5, s.tRed + 1.2));
      K.cam.set([lerp(-3, 0, p) + kr * 2, lerp(13, 14, p) + kr * 1, lerp(25, 26, p) + kr * 2], [lerp(0.5, 2, p) + kr * 2, 2.2, lerp(0, -1.5, p) - kr * 1.5], 40);
      K.fx.dof(0.5, 0.26, 2.0);
      s.web.blink(lt); s.dtw.blink(lt);
      s.toWeb.flow(lt).draw(eOut(P(lt, s.tClick - 1.2, s.tClick))); s.jump.flow(lt * 1.4).draw(eOut(P(lt, s.tHit, s.tHit + 0.8)));
      const ping = (pk, from, to, t0, dur, oneWay = false) => { const k = P(lt, t0, t0 + dur); pk.at(...arc(from, to, oneWay ? eIO(k) : k < 0.5 ? eIO(k * 2) : eIO(2 - k * 2), 1.8)).show(k > 0 && k < 1 ? 1 : 0); };
      const webP = [-1.8, Y + 3, 1.6], cP = [3, Y + 2.8, 4], dP = [3.5, Y + 4, -5.5];
      // 两次点击：第一次命中缓存，第二次未命中 → 查库 → 回填
      const T = [s.tClick - 0.4, s.tMiss - 1.4], RED = [s.tHit + 0.3, s.tRed + 0.2];
      [0, 1].forEach((i) => {
        const b = s.users[i], t = lt - T[i];
        if (t < 0) { b.show(0); return; }
        const w = eIO(P(t, 0, 1.2));
        if (lt < RED[i]) { const q = along(s.toWeb, w); b.at(q[0], q[1] + hop((t * 2.6) % 1) * 0.25 * (w < 1 ? 1 : 0), q[2]).look(-3, 0).tint(C.req).show(eBack(P(t, 0, 0.3))); return; }
        const k2 = P(lt, RED[i], RED[i] + 1.6); if (k2 >= 1) { b.show(0); return; }
        const q = along(s.jump, eIO(k2)); b.at(q[0], q[1] - 0.4, q[2]).look(10.5, -12.5).tint(C.ok, 0.4).show(1 - P(k2, 0.85, 1));
      });
      ping(s.pk[0], webP, cP, s.tC - 0.3, 0.9);
      ping(s.pk[1], webP, cP, s.tMiss - 0.4, 0.9);
      const kd = P(lt, s.tDb - 0.2, s.tDb + 1.2);
      s.pk[2].at(...arc(webP, dP, kd < 0.5 ? eIO(kd * 2) : eIO(2 - kd * 2), 2.4)).show(kd > 0 && kd < 1 ? 1 : 0).color(PAL.indigo);
      const kp = P(lt, s.tPut, s.tPut + 1.0);
      // 回填：数据库 → 缓存
      if (kp > 0 && kp < 1) s.pk[2].at(...arc(dP, cP, eIO(kp), 2.4)).show(1).color(PAL.amber);
      s.tag[0].show(pulse(lt, s.tC + 0.3, s.tHit + 1.4, 0.2)); s.tag[1].show(pulse(lt, s.tMiss + 0.1, s.tDb + 0.6, 0.2)); s.tag[2].show(pulse(lt, s.tPut + 0.4, s.tRed, 0.2));
      s.cache.fill(0.55 + 0.25 * P(lt, s.tPut + 0.9, s.tPut + 1.2)); s.cache.color(pulse(lt, s.tC + 0.3, s.tHit + 1.0, 0.2) > 0.3 || pulse(lt, s.tPut + 0.9, s.tPut + 1.8, 0.2) > 0.3 ? PAL.lime : pulse(lt, s.tMiss + 0.1, s.tDb + 0.4, 0.2) > 0.3 ? PAL.red : C.cache);
      s.r302.g.position.set(8.5, Y + 4.2, -8); s.r302.show(Math.max(pulse(lt, s.tHit + 0.3, s.tHit + 1.8, 0.2), pulse(lt, s.tRed + 0.2, d - 0.4, 0.25)));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a = eOut(P(lt, s.tC - 0.2, s.tC + 0.4)) * out; if (a <= 0) return;
      H.panel(1380, 236, 480, 196, { accent: H.COL.amber, a });
      H.txt('REDIRECT PATH', 1404, 276, { size: 20, weight: 800, color: H.COL.amber, a });
      const b = a * eOut(P(lt, s.tHit - 0.2, s.tHit + 0.3)), c = a * eOut(P(lt, s.tMiss - 0.2, s.tMiss + 0.3));
      H.txt('Hit: cache → redirect', 1404, 326, { size: 25, weight: 700, color: H.COL.lime, a: b });
      H.txt('Miss: DB → refill cache', 1404, 372, { size: 25, weight: 700, color: H.COL.amber, a: c });
      H.txt('          → redirect', 1404, 412, { size: 25, weight: 700, color: H.COL.amber, a: c });
    },
    cues: (K, s) => [[s.tC - 0.3, 'packet', 0.5], [s.tC + 0.3, 'chime', 0.5], [s.tHit + 0.3, 'whoosh', 0.5], [s.tMiss - 0.4, 'packet', 0.5], [s.tMiss + 0.1, 'deny', 0.5], [s.tDb - 0.2, 'packet', 0.5], [s.tPut, 'coin', 0.5], [s.tRed + 0.2, 'whoosh', 0.5]],
  },

  // ───────── 301 还是 302 ─────────
  redirect: {
    mood: 'calm', stage: 'Final Choice · 301 or 302',
    build(K) {
      place(K.root, island({ r: 5.5, seed: 111, top: 0x3b4f72, deco: false }), -12, -0.6, 3);
      place(K.root, island({ r: 6.5, seed: 112, tiles: true }), 0, 0, -5);
      place(K.root, island({ r: 5.5, seed: 113, top: 0x3b5a6e }), 12, -0.6, 3);
      const br = place(K.root, browser(), -12, Y - 0.6, 3); br.g.rotation.y = 0.35;
      const svc = place(K.root, tower({ h: 6, w: 3.4, d: 3.4, color: 0x3b3f82, seed: 114 }), 0, Y, -6);
      const dtw = place(K.root, tower({ h: 5, w: 2.6, d: 2.6, color: 0x4a3f6e, seed: 115 }), 12.5, Y - 0.6, 1.5);
      const lb = [place(K.root, label('Browser', { size: 0.6, color: '#cff6ff', border: PAL.cyan }), -12, Y + 0.0, 6.6), place(K.root, label('Shortener', { size: 0.6, color: '#cff6ff', border: PAL.cyan }), 0, Y + 0.3, -1.6), place(K.root, label('Long URL', { size: 0.6, color: '#e6ffd6', border: PAL.lime }), 12, Y + 0.0, 6.6)];
      const toS = beam([[-11, Y + 2.5, 3], [-5, Y + 6, -2], [-1.8, Y + 3, -5]], { color: PAL.cyan, r: 0.07, k: 1.6 });
      const toD = beam([[1.8, Y + 3, -5], [6, Y + 6, -2], [11.5, Y + 0.6, 2.5]], { color: PAL.cyan, r: 0.07, k: 1.6 });
      const direct = beam([[-10.5, Y + 2.0, 3.5], [0, Y + 3.2, 6.5], [11.5, Y + 0.6, 3]], { color: PAL.amber, r: 0.1, k: 2.2 });
      K.root.add(toS.g, toD.g, direct.g);
      const counter = place(K.root, label('Server counted 0 clicks', { size: 0.72, color: '#ffffff', border: PAL.cyan }), 0, Y + 7.8, -6);
      const mode = place(K.root, label('301 Permanent', { size: 1.0, color: '#ffe7b0', border: PAL.amber, font: SANS }), 0, Y + 9.4, -6);
      const mem = place(K.root, sign('Remember: → long URL', { w: 3.8, h: 0.85, color: PAL.amber, fg: '#ffe7b0', font: SANS }));
      const clicks = Array.from({ length: 6 }, () => place(K.root, bit({ color: C.req, scale: 1.0 })));
      const miss = place(K.root, label('✕ These two weren\'t counted', { size: 0.62, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 0, Y + 7.2, 5.5);
      const t301 = K.say('A three-oh-one is a permanent'), tMem = K.say('The browser may remember'), tNext = K.say('go straight to the long URL'), tMiss = K.say('you can\'t count the clicks'), t302 = K.say('A three-oh-two is temporary'), tEach = K.say('Every click comes back'), tHdr = K.say('Whether anything is cached');
      // 点击：[出发时刻, 走直达桥吗, 模式]
      const cl = [[t301 + 0.2, false, 301], [tNext - 0.2, true, 301], [tNext + 0.9, true, 301], [t302 + 0.6, false, 302], [tEach - 0.6, false, 302], [tEach + 0.8, false, 302]];
      return { br, svc, dtw, lb, toS, toD, direct, counter, mode, mem, clicks, miss, cl, t301, tMem, tNext, tMiss, t302, tEach, tHdr };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 2, p), lerp(12, 13, p), lerp(28, 29, p)], [0, 2.6, lerp(-0.5, -1, p)], 40);
      K.fx.dof(0.5, 0.28, 1.8);
      s.svc.blink(lt); s.dtw.blink(lt);
      const is302 = lt > s.t302 - 0.3;
      s.mode.set(is302 ? '302 Temporary' : '301 Permanent', is302 ? '#cff6ff' : '#ffe7b0'); s.mode.L.border = is302 ? '#3ee8ff' : '#ffc04d'; s.mode.show(eOut(P(lt, s.t301 - 0.3, s.t301 + 0.2)) * (1 - 0.0));
      const dr = eOut(P(lt, s.tMem, s.tMem + 1.0)) * (1 - P(lt, s.t302 - 0.6, s.t302));
      s.direct.flow(lt * 1.4).draw(dr).alpha(dr > 0 ? 1 : 0);
      s.toS.flow(lt).draw(1); s.toD.flow(lt).draw(1);
      s.mem.at(-12, Y + 4.7 + Math.sin(lt * 2) * 0.08, 3.4).rot(0.35).show(eBack(P(lt, s.tMem - 0.2, s.tMem + 0.3)) * (1 - P(lt, s.t302 - 0.6, s.t302 - 0.2)));
      let n301 = 0, n302 = 0;
      s.clicks.forEach((b, i) => {
        const [t0, dir, m] = s.cl[i], t = lt - t0;
        if (t < 0) { b.show(0); return; }
        let q;
        if (dir) { const k = eIO(P(t, 0, 2.0)); q = along(s.direct, k); if (k >= 1) { b.show(0); return; } }
        else { const k1 = P(t, 0, 1.2), k2 = P(t, 1.5, 2.7); if (k2 >= 1) { b.show(0); if (m === 301) n301++; else n302++; return; } q = k1 < 1 ? along(s.toS, eIO(k1)) : k2 > 0 ? along(s.toD, eIO(k2)) : [0, Y + 3, -4.2]; if (k1 >= 1) { if (m === 301) n301++; else n302++; } }
        b.at(q[0], q[1] - 0.4, q[2]).face(0).tint(dir ? PAL.amber : C.req, 0.35).show(eBack(P(t, 0, 0.3)));
      });
      const n = is302 ? n302 : n301;
      s.counter.set(`Server counted ${n} click${n === 1 ? '' : 's'}`, is302 ? '#e6ffd6' : n301 >= 1 && lt > s.tMiss - 0.5 ? '#ffb3bd' : '#ffffff'); s.counter.show(eOut(P(lt, s.t301 - 0.1, s.t301 + 0.4)));
      s.miss.show(pulse(lt, s.tMiss - 0.3, s.t302 - 0.4, 0.25));
    },
    hud(s, lt, d, H, K) {
      const out = 1 - eIn(P(lt, d - 0.6, d - 0.2));
      const a = eOut(P(lt, s.tHdr - 0.2, s.tHdr + 0.4)) * out;
      H.card(1330, 236, 530, { tag: 'CACHE HEADERS', title: 'Cache headers decide too', lines: [['e.g. Cache-Control; 302 can be cached', H.COL.mute], ['Bots and prefetch inflate counts', H.COL.mute]], color: H.COL.cyan, a, size: 22 });
    },
    cues: (K, s) => [...s.cl.map(([t, dir]) => [t + (dir ? 1.9 : 1.2), dir ? 'whoosh' : 'tick', 0.6]), [s.tMem, 'lock', 0.6], [s.t302 - 0.5, 'reset', 0.6]],
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const t = scenes.title.build(K);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      K.meta.stars[0].at = K.say('Unique:', -0.3); K.meta.stars[1].at = K.say('Cache:', -0.3); K.meta.stars[2].at = K.say('Status code:', -0.3);
      return { ...t, fw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-22, -30, p), lerp(16, 24, p), lerp(34, 44, p)], [lerp(10, 12, p), lerp(5, 7, p), -6], 36);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      for (const t of s.T) t.blink(lt); s.ftw.blink(lt);
      s.longRoad.flow(lt * 0.3).draw(1).alpha(0.5); s.jump.flow(lt * 1.2).draw(1);
      s.tiles.forEach((t, i) => { const a = -0.9 + i * 0.3; t.set('zn9edcu'[i], PAL.lime).at(15 + Math.sin(a) * 7, Y + 3 + hop(((lt * 0.9 + i * 0.12) % 1)) * 0.4, 9 + Math.cos(a) * 3 - 3).rot(-0.45 + a * 0.4).show(1.7); });
      s.bits.forEach((b, i) => { const u = (lt * 0.22 + i / 5) % 1; const q = along(s.jump, u); b.at(q[0], q[1] - 0.5, q[2]).look(44, -22).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(Math.min(1, P(u, 0, 0.06) * (1 - P(u, 0.94, 1)) * 2)); });
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r + 6, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 8).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍 ─────────
scenes.map.cues = (K, s) => [[s.tC + 1.1, 'drop', 0.5], [s.tRet - 0.4, 'coin', 0.6], ...s.rs.map((t) => [t + 1.5, 'whoosh', 0.35])];
scenes.scale.cues = (K, s) => [[s.tAl - 0.2, 'tick', 0.5], ...Array.from({ length: 6 }, (_, i) => [s.t6 - 0.6 + i * 0.08, 'select', 0.25]), [s.t6 - 0.2, 'rain', 0.6], [s.t6 + 1.4, 'impact', 0.6], [s.t7 - 0.1, 'pop', 0.6], [s.t7 + 0.2, 'rain', 0.5], [s.tOk, 'chime', 0.6]];
scenes.hash.cues = (K, s) => [[s.tIn + 0.8, 'drop', 0.5], [s.tOut - 0.2, 'rise', 0.6], [s.tCut, 'clink', 0.7], [s.tCut + 0.6, 'drop', 0.5], [s.t16 + 0.2, 'deny', 0.6], [s.tB62, 'coin', 0.6]];
scenes.collide.cues = (K, s) => [[s.tA + 1.0, 'drop', 0.5], [s.tA + 2.4, 'pop', 0.6], [s.tB + 1.0, 'drop', 0.5], [s.tX, 'impact'], [s.tExt, 'clink', 0.6], [s.tRe, 'drop', 0.5], [s.tQ - 0.1, 'packet', 0.6], [s.tFree + 0.5, 'pass', 0.6], [s.tFull, 'rain', 0.6]];
