// 闯关动画 · 道具库（所有章节共用，保证同一角色全系列长相一致）。
// 约定：每个道具返回一个对象 { g: THREE.Group, ...setter }；setter 只根据传入参数设置状态（纯函数式），不累积。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PAL } from './world.js';
import { rnd, clamp, lerp, eOut, eBack, P } from './util.js';

export { THREE, PAL };
export const SANS = '"PingFang SC","Hiragino Sans GB","Helvetica Neue",sans-serif';
export const DISPLAY = '"Avenir Next Condensed","Avenir Next","PingFang SC",sans-serif';
export const MONO = '"SF Mono","Menlo",monospace';
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const css = (c) => (typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : c);

// ───────── 材质 ─────────
const mcache = new Map();
/** 实体材质（塑料/陶瓷般的微缩模型质感）。shared=false 时返回新实例（要单独改色时用） */
export function mat(color, { rough = 0.55, metal = 0.0, emissive = 0x000000, ei = 0, clearcoat = 0.35, flat = false, shared = true, opacity = 1 } = {}) {
  const k = [color, rough, metal, emissive, ei, clearcoat, flat, opacity].join('|');
  if (shared && mcache.has(k)) return mcache.get(k);
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity: ei, clearcoat, clearcoatRoughness: 0.4, flatShading: flat, transparent: opacity < 1, opacity });
  if (shared) mcache.set(k, m); return m;
}
/** 发光材质：强度 > 1 才会被泛光吃到 */
export function glowMat(color, intensity = 2.2, { opacity = 1, additive = false, side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), transparent: opacity < 1 || additive, opacity, side, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !additive });
  m.userData.base = new THREE.Color(color); m.userData.k = intensity; return m;
}
export function setGlow(m, color, intensity) { m.color.set(color).multiplyScalar(intensity); }
const shadowed = (o, cast = true, recv = true) => { o.traverse((c) => { if (c.isMesh) { c.castShadow = cast; c.receiveShadow = recv; } }); return o; };
export const mesh = (geo, m, cast = true) => shadowed(new THREE.Mesh(geo, m), cast, true);

// ───────── 画布纹理 ─────────
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData = { c, x }; return t;
}
function rrect(x, a, b, w, h, r) { x.beginPath(); x.roundRect(a, b, w, h, r); }
const glowTex = canvasTex(128, 128, (x, w) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });

/** 柔光晕（加法混合的面片，放在发光体下方/周围） */
export function halo(color, size = 3, intensity = 1.2) {
  const m = new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(color).multiplyScalar(intensity), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const s = new THREE.Sprite(m); s.scale.setScalar(size); return s;
}
/** 地面光斑（水平放置） */
export function floorGlow(color, size = 3, intensity = 0.9) {
  const m = new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(color).multiplyScalar(intensity), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m); p.rotation.x = -Math.PI / 2; p.position.y = 0.03; return p;
}

// ───────── 文字标签（3D 锚点，2D 清晰绘制：位置跟随物体，不受景深/泛光影响） ─────────
export const LABELS = [];
/**
 * label('429', { color, bg, border, size, font }) → { g, set(text,color), show(a) }
 * g 是 3D 锚点（放到世界里）；文字由 HUD 层按锚点的屏幕位置绘制。size=1 ≈ 40px 字高。bg=null 则无底板。
 */
export function label(text, { size = 1, color = '#ffffff', bg = 'rgba(14,16,44,0.82)', border = null, weight = 700, font = SANS } = {}) {
  const g = new THREE.Group();
  const L = { g, text: String(text), color, bg, border: border == null ? null : css(border), px: Math.round(size * 40), weight, font, a: 1 };
  LABELS.push(L);
  const o = {
    g, L,
    set(t, col) { L.text = String(t); if (col) L.color = col; return o; },
    show(a = 1) { L.a = clamp(a); g.visible = L.a > 0.01; return o; },
  };
  return o;
}

// ───────── 浮岛（每个场景的舞台） ─────────
export function island({ r = 14, top = 0x2c5e58, soil = 0x5b3f4f, rock = 0x332a55, seed = 1, deco = true, tiles = false, h = 1.2 } = {}) {
  const g = new THREE.Group();
  // 顶面：圆角圆柱（车削轮廓）
  const prof = [], R = r, b = 0.5;
  prof.push(new THREE.Vector2(0, h)); for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; prof.push(new THREE.Vector2(R - b + Math.sin(a) * b, h - b + Math.cos(a) * b)); }
  prof.push(new THREE.Vector2(R, 0.2)); prof.push(new THREE.Vector2(R - 0.3, 0));
  prof.reverse(); // 车削轮廓须自下而上，法线才朝外/朝上（否则从上方看顶面被背面剔除，透出云海）
  const topM = mesh(new THREE.LatheGeometry(prof, 72), mat(top, { rough: 0.85, clearcoat: 0.05 }), false); g.add(topM);
  if (tiles) { // 地砖网格：广场感
    const tt = canvasTex(1024, 1024, (x, w) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, w); x.strokeStyle = 'rgba(255,255,255,0.10)'; x.lineWidth = 3; for (let i = 0; i <= 16; i++) { x.beginPath(); x.moveTo(i * w / 16, 0); x.lineTo(i * w / 16, w); x.moveTo(0, i * w / 16); x.lineTo(w, i * w / 16); x.stroke(); } });
    const tm = new THREE.Mesh(new THREE.CircleGeometry(r - 0.6, 64), new THREE.MeshBasicMaterial({ map: tt, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    tm.rotation.x = -Math.PI / 2; tm.position.y = h + 0.01; g.add(tm);
  }
  // 泥土层
  const soilM = mesh(new THREE.CylinderGeometry(r - 0.25, r - 0.9, 1.4, 48, 1, true), mat(soil, { rough: 0.95, clearcoat: 0, flat: true }), false); soilM.position.y = -0.6; g.add(soilM);
  // 岩石底座：倒锥 + 抖动顶点（确定性）
  const cone = new THREE.ConeGeometry(r - 0.9, r * 1.15, 14, 5, true); cone.rotateX(Math.PI); cone.translate(0, -1.3 - r * 0.575, 0);
  const pa = cone.attributes.position;
  for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); if (y < -1.4) { const k = 1 + (rnd(i * 13 + seed * 7) - 0.5) * 0.35; pa.setX(i, pa.getX(i) * k); pa.setZ(i, pa.getZ(i) * k); pa.setY(i, y + (rnd(i * 5 + seed) - 0.5) * r * 0.08); } }
  cone.computeVertexNormals(); const rk = mesh(cone, mat(rock, { rough: 0.9, clearcoat: 0, flat: true }), false); g.add(rk);
  // 悬垂的小碎石
  for (let i = 0; i < 6; i++) {
    const a = rnd(seed * 31 + i) * 6.28, d = r * (0.6 + rnd(i + seed) * 0.5), s = 0.6 + rnd(i * 3 + seed) * 1.2;
    const st = mesh(new THREE.DodecahedronGeometry(s, 0), mat(rock, { rough: 0.9, flat: true, clearcoat: 0 }), false);
    st.position.set(Math.cos(a) * d, -3 - rnd(i * 7 + seed) * r * 0.5, Math.sin(a) * d); st.rotation.set(rnd(i), rnd(i + 1), rnd(i + 2)); g.add(st);
  }
  // 岛沿的光边（微缩模型的“底座灯带”）
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r - 0.05, 0.05, 8, 128), glowMat(PAL.cyan, 1.05)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.35; g.add(rim);
  if (deco) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.28 + rnd(seed + i) * 0.4, d = r * (0.84 + rnd(seed * 3 + i) * 0.08);
      if (rnd(seed * 9 + i) < 0.55) { const t = tree(0.7 + rnd(i * 5 + seed) * 0.6, seed + i); t.position.set(Math.cos(a) * d, h, Math.sin(a) * d); g.add(t); }
      else { const l = lamp(); l.position.set(Math.cos(a) * d, h, Math.sin(a) * d); g.add(l); }
    }
  }
  g.userData.top = h; return { g, top: h, rim };
}
export function tree(s = 1, seed = 0) {
  const g = new THREE.Group();
  const tr = mesh(new THREE.CylinderGeometry(0.08 * s, 0.12 * s, 0.6 * s, 6), mat(0x5a3b36, { rough: 0.9 })); tr.position.y = 0.3 * s; g.add(tr);
  const cols = [0x2f8f7a, 0x3aa38b, 0x4d6fb0, 0x6a5bb5];
  for (let k = 0; k < 3; k++) { const c = mesh(new THREE.ConeGeometry((0.55 - k * 0.12) * s, 0.8 * s, 7), mat(cols[(seed + k) % 4], { rough: 0.7, flat: true })); c.position.y = (0.75 + k * 0.38) * s; g.add(c); }
  return g;
}
export function lamp(color = PAL.amber) {
  const g = new THREE.Group();
  const p = mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.5, 6), mat(0x2b2846, { metal: 0.5, rough: 0.4 })); p.position.y = 0.75; g.add(p);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), glowMat(color, 3)); b.position.y = 1.55; g.add(b);
  const h = halo(color, 1.6, 0.7); h.position.y = 1.55; g.add(h);
  return g;
}

// ───────── 请求精灵（全系列的“请求 / 消息 / 用户”） ─────────
const bodyGeo = new THREE.SphereGeometry(0.5, 32, 20), eyeGeo = new THREE.SphereGeometry(0.11, 12, 8), pupGeo = new THREE.SphereGeometry(0.06, 10, 6);
const eyeM = mat(0xffffff, { rough: 0.2 }), pupM = mat(0x0b0b1a, { rough: 0.2 });
/**
 * bit({color}) → { g, at(x,y,z), face(rad), tint(color,glow), squash(k), show(s), blink(on) }
 * 身体半径 0.5，脚底在 y=0（自己的局部原点）。
 */
export function bit({ color = PAL.cyan, scale = 1, eyes = true } = {}) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const bm = new THREE.MeshPhysicalMaterial({ color, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15, emissive: color, emissiveIntensity: 0.32, sheen: 0.15, sheenColor: new THREE.Color(0xffffff) });
  const body = mesh(bodyGeo, bm); body.scale.set(1, 0.92, 1); body.position.y = 0.46; inner.add(body);
  const eyeL = new THREE.Group(), eyeR = new THREE.Group();
  if (eyes) for (const [e, sx] of [[eyeL, -1], [eyeR, 1]]) {
    const w = new THREE.Mesh(eyeGeo, eyeM); const p = new THREE.Mesh(pupGeo, pupM); p.position.z = 0.07; e.add(w); e.add(p);
    e.position.set(sx * 0.17, 0.55, 0.41); inner.add(e);
  }
  const fg = floorGlow(color, 1.8, 0.35); g.add(fg);
  g.scale.setScalar(scale);
  const o = {
    g, body, mat: bm,
    at(x, y = 0, z = 0) { g.position.set(x, y, z); return o; },
    face(a) { inner.rotation.y = a; return o; },
    /** 朝向某点（世界 xz） */
    look(x, z) { inner.rotation.y = Math.atan2(x - g.position.x, z - g.position.z); return o; },
    tint(c, ei = 0.32) { bm.color.set(c); bm.emissive.set(c); bm.emissiveIntensity = ei; fg.material.color.set(c).multiplyScalar(0.35); return o; },
    squash(k = 1) { inner.scale.set(1 / Math.sqrt(k), k, 1 / Math.sqrt(k)); return o; },
    show(s = 1) { s = Math.max(0, s); g.visible = s > 0.01; g.scale.setScalar(scale * s); return o; },
    blink(on) { const k = on ? 0.15 : 1; eyeL.scale.y = k; eyeR.scale.y = k; return o; },
  };
  return o;
}

// ───────── 建筑：服务器塔楼 ─────────
function windowsTex(cols, rows, seed) {
  return canvasTex(256, 512, (x, w, h) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
    const cw = w / cols, rh = h / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const on = rnd(seed * 97 + i * 13 + j * 7) < 0.62; if (!on) continue;
      const v = 0.55 + rnd(seed + i * 3 + j) * 0.45; x.fillStyle = `rgba(255,255,255,${v})`;
      x.fillRect(i * cw + cw * 0.22, j * rh + rh * 0.25, cw * 0.56, rh * 0.5);
    }
  });
}
/**
 * tower({w,d,h,color,light}) → { g, load(k), hot(k), blink(lt) }
 * load：窗户亮度（0 暗 → 1 亮）；hot：红色过载程度。
 */
export function tower({ w = 3.2, d = 3.2, h = 7, color = 0x3a3f7a, light = PAL.amber, seed = 1, roof = true } = {}) {
  const g = new THREE.Group();
  const wt = windowsTex(4, Math.max(4, Math.round(h * 1.4)), seed);
  const bm = new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, clearcoat: 0.5, emissive: light, emissiveMap: wt, emissiveIntensity: 1.6 });
  const body = mesh(new RoundedBoxGeometry(w, h, d, 4, 0.28), bm); body.position.y = h / 2; g.add(body);
  const base = mesh(new RoundedBoxGeometry(w + 0.6, 0.5, d + 0.6, 3, 0.15), mat(0x24264d, { rough: 0.6 })); base.position.y = 0.25; g.add(base);
  const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.12, d + 0.04), glowMat(PAL.cyan, 2.2)); band.position.y = h - 0.5; g.add(band);
  let bulb = null;
  if (roof) {
    const cap = mesh(new RoundedBoxGeometry(w * 0.7, 0.5, d * 0.7, 3, 0.15), mat(0x2a2d5c)); cap.position.y = h + 0.25; g.add(cap);
    const ant = mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.6, 6), mat(0x9aa3c7, { metal: 0.6, rough: 0.3 })); ant.position.y = h + 1.2; g.add(ant);
    bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), glowMat(PAL.red, 3)); bulb.position.y = h + 2.05; g.add(bulb);
  }
  const o = {
    g, body, band, top: h,
    load(k = 1) { bm.emissiveIntensity = 0.25 + 1.6 * k; return o; },
    hot(k = 0) { bm.emissive.set(light).lerp(new THREE.Color(PAL.red), clamp(k)); setGlow(band.material, new THREE.Color(PAL.cyan).lerp(new THREE.Color(PAL.red), clamp(k)), 2.2 + k * 1.5); return o; },
    blink(lt) { if (bulb) bulb.visible = (lt * 1.3) % 1 < 0.55; return o; },
  };
  return o;
}

// ───────── 数据库储罐 ─────────
/** silo({r,h,color}) → { g, fill(k), color(c) }：分层圆柱 + 发光接缝 + 内部液位 */
export function silo({ r = 1.6, h = 3.6, color = PAL.indigo, layers = 3 } = {}) {
  const g = new THREE.Group(), lh = h / layers;
  const sm = mat(0x2d2f63, { rough: 0.35, clearcoat: 0.8 });
  const seams = [];
  for (let i = 0; i < layers; i++) {
    const c = mesh(new THREE.CylinderGeometry(r, r, lh - 0.12, 48), sm); c.position.y = lh * i + lh / 2; g.add(c);
    const s = new THREE.Mesh(new THREE.TorusGeometry(r + 0.01, 0.05, 8, 64), glowMat(color, 2.4)); s.rotation.x = Math.PI / 2; s.position.y = lh * (i + 1) - 0.03; g.add(s); seams.push(s);
  }
  const capTop = mesh(new THREE.CylinderGeometry(r * 0.98, r, 0.22, 48), mat(0x3a3d78, { rough: 0.3, clearcoat: 1 })); capTop.position.y = h + 0.05; g.add(capTop);
  // 液位窗：正面一条竖向玻璃，内部发光柱按 fill 升降
  const win = new THREE.Mesh(new THREE.PlaneGeometry(r * 0.5, h - 0.4), new THREE.MeshBasicMaterial({ color: 0x0a0c22 }));
  win.position.set(0, h / 2, r + 0.01); g.add(win);
  const liq = new THREE.Mesh(new THREE.PlaneGeometry(r * 0.42, 1), glowMat(color, 2.0)); liq.position.set(0, 0, r + 0.02); g.add(liq);
  const o = {
    g, top: h + 0.2,
    fill(k = 0.5) { k = clamp(k); const hh = (h - 0.5) * k + 0.001; liq.scale.y = hh; liq.position.y = 0.25 + hh / 2; return o; },
    color(c, k = 2.4) { for (const s of seams) setGlow(s.material, c, k); setGlow(liq.material, c, 2.0); return o; },
  };
  o.fill(0.5); return o;
}

// ───────── 城门 / 闸机 ─────────
/** gate({w,h,color}) → { g, open(k), lamp(color) }：两根门柱 + 横梁 + 能量栅栏（open=1 抬起） */
export function gate({ w = 6, h = 4.6, color = PAL.cyan, bars = 4 } = {}) {
  const g = new THREE.Group(), pm = mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 });
  for (const sx of [-1, 1]) {
    const p = mesh(new RoundedBoxGeometry(1, h, 1, 3, 0.18), pm); p.position.set(sx * w / 2, h / 2, 0); g.add(p);
    const cap = mesh(new THREE.ConeGeometry(0.75, 1.1, 4), mat(0x403b80, { rough: 0.4, flat: true })); cap.position.set(sx * w / 2, h + 0.55, 0); cap.rotation.y = Math.PI / 4; g.add(cap);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, h * 0.8, 1.02), glowMat(color, 1.4)); strip.position.set(sx * (w / 2 - 0.5), h * 0.45, 0); g.add(strip);
  }
  const beam = mesh(new RoundedBoxGeometry(w + 1.2, 0.8, 1.1, 3, 0.2), pm); beam.position.y = h + 0.1; g.add(beam);
  const lampM = glowMat(PAL.lime, 2.4); const lb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), lampM); lb.position.set(0, h + 0.75, 0.2); g.add(lb);
  const lh = halo(PAL.lime, 2.6, 0.9); lh.position.copy(lb.position); g.add(lh);
  const barG = new THREE.Group(); g.add(barG); const barM = glowMat(color, 1.5, { opacity: 0.9 });
  for (let i = 0; i < bars; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(w - 1, 0.12, 0.12), barM); b.position.y = 0.6 + i * ((h - 1.2) / (bars - 1)); barG.add(b); }
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w - 1, h - 0.8), glowMat(color, 0.45, { opacity: 0.14, additive: true, side: THREE.DoubleSide })); sheet.position.y = h / 2; barG.add(sheet);
  const o = {
    g, w, h,
    open(k = 0) { k = clamp(k); barG.scale.y = Math.max(0.001, 1 - k); barG.position.y = h * k * 0.92; barG.visible = k < 0.99; return o; },
    lamp(c) { setGlow(lampM, c, 2.4); lh.material.color.set(c).multiplyScalar(0.9); return o; },
    color(c) { setGlow(barM, c, 1.5); setGlow(sheet.material, c, 0.45); return o; },
  };
  o.open(0); return o;
}

// ───────── 令牌币 / 玻璃桶 ─────────
const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.13, 32);
export function coin(color = PAL.amber) {
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.85, roughness: 0.25, emissive: color, emissiveIntensity: 0.22, clearcoat: 1 });
  const c = mesh(coinGeo, m); c.rotation.x = Math.PI / 2;
  const g = new THREE.Group(); g.add(c);
  const star = new THREE.Mesh(new THREE.CircleGeometry(0.2, 5), glowMat(0xfff2c4, 1.25)); star.position.z = 0.07; g.add(star);
  const star2 = star.clone(); star2.position.z = -0.07; star2.rotation.y = Math.PI; g.add(star2);
  return { g, mat: m, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); } };
}
/** tank({r,h}) → 透明玻璃筒（桶/队列容器），上沿发光 */
export function tank({ r = 2, h = 3.4, color = PAL.cyan } = {}) {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 64, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xbfd8ff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.16, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
  glass.position.y = h / 2; glass.renderOrder = 5; g.add(glass);
  const base = mesh(new THREE.CylinderGeometry(r + 0.25, r + 0.4, 0.4, 64), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.7 })); base.position.y = 0.2; g.add(base);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 10, 96), glowMat(color, 2.6)); rim.rotation.x = Math.PI / 2; rim.position.y = h; g.add(rim);
  const rim2 = rim.clone(); rim2.position.y = 0.42; g.add(rim2);
  return { g, rim, top: h, color(c) { setGlow(rim.material, c, 2.6); } };
}

// ───────── 光路（流动的数据线） ─────────
/**
 * beam(points, {color, r}) → { g, curve, draw(p), flow(t), at(u) }
 * draw：已画出的比例；flow：流动相位（传全局或场景时间）。
 */
export function beam(points, { color = PAL.cyan, r = 0.09, k = 2.4, dash = 14, closed = false, segs = 200 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : V(...p))), closed, 'catmullrom', 0.2);
  const geo = new THREE.TubeGeometry(curve, segs, r, 10, closed);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uC: { value: new THREE.Color(color).multiplyScalar(k) }, uP: { value: 1 }, uT: { value: 0 }, uD: { value: dash }, uA: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 uC; uniform float uP,uT,uD,uA; varying vec2 vUv;
      void main(){ if(vUv.x>uP) discard; float s = fract(vUv.x*uD - uT); float d = 0.35 + 0.65*smoothstep(0.0,0.25,s)*smoothstep(1.0,0.55,s);
        float head = smoothstep(uP-0.03, uP, vUv.x)*step(uP,0.999); gl_FragColor = vec4(uC*(d+head*1.5), uA*(0.55+0.45*d)); }`,
  });
  const g = new THREE.Group(); const tm = new THREE.Mesh(geo, m); tm.renderOrder = 3; g.add(tm);
  const o = { g, curve, mat: m, draw(p = 1) { m.uniforms.uP.value = clamp(p); g.visible = p > 0.001; return o; }, flow(t) { m.uniforms.uT.value = t; return o; }, alpha(a) { m.uniforms.uA.value = a; g.visible = a > 0.01; return o; }, at(u) { return curve.getPointAt(clamp(u)); }, color(c, kk = k) { m.uniforms.uC.value.set(c).multiplyScalar(kk); return o; } };
  return o;
}

// ───────── 粒子爆裂（确定性） ─────────
/** burst({color,n}) → { g, at(x,y,z), play(k) }：k∈[0,1] 为爆裂进度，k<=0 或 >=1 时隐藏 */
export function burst({ color = PAL.amber, n = 26, size = 0.16, spread = 3, up = 2.5, seed = 3 } = {}) {
  const g = new THREE.Group(); const im = new THREE.InstancedMesh(new THREE.OctahedronGeometry(size, 0), glowMat(color, 3), n); g.add(im);
  const dirs = []; for (let i = 0; i < n; i++) { const a = rnd(seed * 50 + i) * 6.28, e = rnd(seed * 70 + i); dirs.push(V(Math.cos(a) * (0.4 + e), 0.6 + rnd(i + seed) * 1.2, Math.sin(a) * (0.4 + e))); }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(), Pp = V();
  const o = {
    g, at(x, y, z) { g.position.set(x, y, z); return o; },
    play(k) {
      g.visible = k > 0 && k < 1; if (!g.visible) return o;
      const e = eOut(k);
      for (let i = 0; i < n; i++) { const d = dirs[i]; Pp.set(d.x * spread * e, d.y * up * e - 3.5 * k * k, d.z * spread * e); Q.setFromEuler(new THREE.Euler(k * 7 + i, k * 5, 0)); S.setScalar(1 - k); M.compose(Pp, Q, S); im.setMatrixAt(i, M); }
      im.instanceMatrix.needsUpdate = true; return o;
    },
  };
  o.play(0); return o;
}

// ───────── 地面光圈 / 区域 ─────────
export function ring(r = 2, { color = PAL.cyan, w = 0.12, k = 2.2 } = {}) {
  const m = glowMat(color, k, { opacity: 0.95 }); const t = new THREE.Mesh(new THREE.RingGeometry(r - w, r, 96), m);
  t.rotation.x = -Math.PI / 2; t.position.y = 0.04; const g = new THREE.Group(); g.add(t);
  return { g, mat: m, color(c, kk = k) { setGlow(m, c, kk); }, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); } };
}
/** 发光面板（全息屏）：draw(ctx2d,w,h) 由场景提供；key 变化才重绘 */
export function holo(wu = 6, hu = 3.4, { px = 120, color = PAL.cyan, frame = true } = {}) {
  const tex = canvasTex(Math.round(wu * px), Math.round(hu * px), () => {});
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide, depthWrite: false });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(wu, hu), m); p.renderOrder = 8; const g = new THREE.Group(); g.add(p);
  if (frame) { const f = new THREE.Mesh(new THREE.PlaneGeometry(wu + 0.25, hu + 0.25), glowMat(color, 1.2, { opacity: 0.25, additive: true })); f.position.z = -0.02; g.add(f); }
  let key = null;
  return { g, mat: m, draw(k, fn) { if (k === key) return; key = k; const { c, x } = tex.userData; x.clearRect(0, 0, c.width, c.height); fn(x, c.width, c.height); tex.needsUpdate = true; }, alpha(a) { m.opacity = a; g.visible = a > 0.01; } };
}
/** 在场景里放一组对象的便捷函数 */
export function place(parent, o, x = 0, y = 0, z = 0) { const g = o.g || o; g.position.set(x, y, z); parent.add(g); return o; }
