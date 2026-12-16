// Level 16 · Proximity Service "Nine-Cell Hunt" (English)
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, halo, mesh, mat, glowMat, setGlow, place, lamp, canvasTex, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, countUp } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 16, title: 'Proximity Service', en: 'Proximity Service', quest: 'Nine-Cell Hunt',
  objectives: ['Give the map cell codes', 'Find nearby shops in nine cells', 'Pick the right spatial index'],
  stars: [{ word: 'Cells', sub: 'Find the cell, then fetch' }, { word: 'Neighbors', sub: 'Nine cells cover edges' }, { word: 'Density', sub: 'Quadtrees split by density' }],
  events: [
    { type: 'warn', text: 'Strip scan: reads too much', at: ['slow', 'yet you read a huge chunk', -0.2] },
    { type: 'achieve', text: 'Gear: Geohash', at: ['encode', 'becomes nine', 1.2] },
    { type: 'objective', idx: 0, at: ['prefix', 'vEnd', 0.2] },
    { type: 'boss', text: 'Boss: The Grid Line', at: ['boundary', 0.5] },
    { type: 'defeat', text: 'The Grid Line', at: ['nine', 'The shop next door is back', 0.6] },
    { type: 'objective', idx: 1, at: ['nine', "But don't go too fine", -0.4] },
    { type: 'achieve', text: 'Cache key: Geohash', at: ['flow', 'Cache by Geohash', 0.6] },
    { type: 'boss', text: 'Boss: Uneven Density', at: ['quad', 0.5] },
    { type: 'defeat', text: 'Uneven Density', at: ['quad', 'Dense areas get fine cells', 0] },
    { type: 'achieve', text: 'Gear: Quadtree', at: ['quad', 'sparse areas stay one big block', 0.4] },
    { type: 'warn', text: 'Startup build takes minutes', at: ['knn', 'that takes minutes', 0] },
    { type: 'achieve', text: 'Gear: Google S2', at: ['s2', 'great for geofencing', 0] },
    { type: 'objective', idx: 2, at: ['s2', 'vEnd', 0.3] },
  ],
};

const Y = 1.2, BY = Y + 0.35; // 岛面高度、地图板面高度
const C = { shop: PAL.amber, cand: PAL.cyan, ok: PAL.lime, bad: PAL.red, user: PAL.cyan };
const PI = Math.PI;

// ───────── Geohash（真实算法，用于编码、格子与邻格） ─────────
const B32 = '0123456789bcdefghjkmnpqrstuvwxyz';
function ghEnc(lat, lon, n) {
  const lo = [-180, 180], la = [-90, 90]; let even = true, s = '', v = 0;
  for (let i = 0; i < n * 5; i++) { const r = even ? lo : la, x = even ? lon : lat, m = (r[0] + r[1]) / 2, b = x >= m ? 1 : 0; if (b) r[0] = m; else r[1] = m; v = v * 2 + b; if (i % 5 === 4) { s += B32[v]; v = 0; } even = !even; }
  return s;
}
function ghBox(code) {
  const lon = [-180, 180], lat = [-90, 90]; let even = true;
  for (const ch of code) { const v = B32.indexOf(ch); for (let j = 4; j >= 0; j--) { const r = even ? lon : lat, m = (r[0] + r[1]) / 2; if ((v >> j) & 1) r[0] = m; else r[1] = m; even = !even; } }
  return { lon0: lon[0], lon1: lon[1], lat0: lat[0], lat1: lat[1] };
}
const UL = 37.77672, UO = -122.41673; // 书中例子：纬度 37.776720，经度 -122.416730
const CODE6 = ghEnc(UL, UO, 6); // 9q8yym
// 局部地图：1 单位 = 100 米。长度 6 的格子约 966 × 611 米；用户在格内 (0.357, 0.958)，离南边格线约 26 米
const L6 = { w: 9.66, d: 6.11 }, U6 = { x: -L6.w / 2 + 0.357 * L6.w, z: -L6.d / 2 + 0.958 * L6.d };
const NB = [[-1, -1, '9q8yyn'], [0, -1, '9q8yyq'], [1, -1, '9q8yyw'], [-1, 0, '9q8yyj'], [0, 0, '9q8yym'], [1, 0, '9q8yyt'], [-1, 1, '9q8yyh'], [0, 1, '9q8yyk'], [1, 1, '9q8yys']]; // [列, 行(南为正), 编码]

// ───────── 本章道具 ─────────
/** 地图板：浮岛 + 厚板 + 手绘地图纹理 + 发光包边 */
function board(root, { w, d, kind = 'city', seed = 1, r = null, draw = null, island: isl = true, lamps = true, tint = 0xffffff } = {}) {
  const R = r ?? Math.hypot(w, d) / 2 + 1.0;
  if (isl) place(root, island({ r: R, seed, deco: false }), 0, 0, 0);
  const slab = mesh(new RoundedBoxGeometry(w + 0.7, 0.7, d + 0.7, 3, 0.25), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); slab.position.y = BY - 0.35; root.add(slab);
  const px = 2048, py = Math.round(2048 * d / w);
  const tex = canvasTex(px, py, (x, W, H) => { drawMap(x, W, H, kind, seed, w, d); if (draw) draw(x, W, H); });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: tex, color: tint, roughness: 0.85, metalness: 0 }));
  top.rotation.x = -PI / 2; top.position.y = BY + 0.005; top.receiveShadow = true; root.add(top);
  const em = glowMat(PAL.cyan, 1.1);
  for (const [lx, lz, x, z] of [[w + 0.7, 0.08, 0, d / 2 + 0.35], [w + 0.7, 0.08, 0, -d / 2 - 0.35], [0.08, d + 0.7, w / 2 + 0.35, 0], [0.08, d + 0.7, -w / 2 - 0.35, 0]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lx, 0.08, lz), em); e.position.set(x, BY - 0.02, z); root.add(e); }
  if (isl && lamps) for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2 + 0.2, rr = R * 0.92, x = Math.cos(a) * rr, z = Math.sin(a) * rr; if (Math.abs(x) < w / 2 + 1.2 && Math.abs(z) < d / 2 + 1.2) continue; const l = lamp(); l.position.set(x, Y, z); root.add(l); }
  return { top, tex, w, d, R };
}
/** 地图纹理：city 街区；mixed 城区 + 农田；world 示意世界地图；plain 素底 */
function drawMap(x, W, H, kind, seed, wu, du) {
  x.fillStyle = '#131b38'; x.fillRect(0, 0, W, H);
  if (kind === 'world') {
    const X = (lon) => ((lon + 180) / 360) * W, Yp = (lat) => ((90 - lat) / 180) * H;
    x.fillStyle = '#1f3160'; x.strokeStyle = '#2c4680'; x.lineWidth = 4;
    for (const [lo, la, rx, ry, rot] of [[-105, 48, 34, 20, -0.3], [-85, 18, 12, 10, 0.4], [-60, -15, 15, 26, 0.25], [15, 50, 22, 11, 0], [20, 3, 21, 28, 0], [90, 45, 52, 22, 0.05], [105, 15, 14, 12, 0], [135, -25, 18, 11, 0], [-40, 72, 14, 7, 0]]) {
      x.beginPath(); x.ellipse(X(lo), Yp(la), (rx / 360) * W, (ry / 180) * H, rot, 0, 7); x.fill(); x.stroke();
    }
    x.strokeStyle = 'rgba(160,180,255,0.10)'; x.lineWidth = 2;
    for (let lo = -150; lo < 180; lo += 30) { x.beginPath(); x.moveTo(X(lo), 0); x.lineTo(X(lo), H); x.stroke(); }
    for (let la = -60; la < 90; la += 30) { x.beginPath(); x.moveTo(0, Yp(la)); x.lineTo(W, Yp(la)); x.stroke(); }
    return;
  }
  if (kind === 'plain') return;
  const s = W / 24, cityAt = kind === 'mixed' ? (u, v) => Math.hypot(u - 0.72, v - 0.28) < 0.3 + rnd(Math.floor(u * 40) * 7 + Math.floor(v * 40)) * 0.05 : () => true;
  for (let i = 0; i * s < W; i++) for (let j = 0; j * s < H; j++) {
    const r0 = rnd(i * 31 + j * 7 + seed * 13), u = (i + 0.5) * s / W, v = (j + 0.5) * s / H;
    if (!cityAt(u, v)) {
      x.fillStyle = ['#18302f', '#1b2e3a', '#1d3530', '#172a36'][Math.floor(r0 * 4)]; x.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      x.strokeStyle = 'rgba(120,200,170,0.07)'; x.lineWidth = 2; for (let k = 1; k < 5; k++) { x.beginPath(); x.moveTo(i * s + 4, j * s + k * s / 5); x.lineTo(i * s + s - 4, j * s + k * s / 5); x.stroke(); }
      continue;
    }
    const st = s * 0.17;
    x.fillStyle = r0 < 0.1 ? '#1a3639' : ['#1e2a50', '#222e58', '#1b2649'][Math.floor(rnd(i * 5 + j * 11 + seed) * 3)];
    x.beginPath(); x.roundRect(i * s + st / 2, j * s + st / 2, s - st, s - st, 6); x.fill();
    if (r0 >= 0.1) { x.fillStyle = 'rgba(120,140,220,0.12)'; for (let k = 0; k < 3; k++) { const bx = i * s + st + rnd(i * 3 + j + k * 17) * (s - st * 3), by = j * s + st + rnd(i + j * 3 + k * 23) * (s - st * 3); x.fillRect(bx, by, s * 0.18, s * 0.18); } }
  }
  x.strokeStyle = 'rgba(70,92,160,0.55)'; x.lineWidth = s * 0.16;
  x.beginPath(); x.moveTo(0, H * 0.15); x.lineTo(W, H * 0.85); x.stroke();
  x.beginPath(); x.moveTo(W * 0.35, 0); x.lineTo(W * 0.55, H); x.stroke();
  x.strokeStyle = '#163a58'; x.lineWidth = s * 0.6; x.beginPath(); x.moveTo(-20, H * (0.62 + rnd(seed) * 0.15)); x.bezierCurveTo(W * 0.3, H * 0.95, W * 0.6, H * 0.45, W + 20, H * (0.7 + rnd(seed + 1) * 0.2)); x.stroke();
  x.strokeStyle = '#1e5577'; x.lineWidth = s * 0.18; x.stroke();
}
/** 商家图钉（实例化）：set(i, x, z, {s, c, k, y}) 每帧对每个钉子都要调用，最后 done() */
function pinField(root, n, scale = 1) {
  const hg = new THREE.SphereGeometry(0.27, 16, 12); hg.translate(0, 0.98, 0);
  const sg = new THREE.ConeGeometry(0.15, 0.78, 10); sg.rotateX(PI); sg.translate(0, 0.39, 0);
  const Hm = new THREE.InstancedMesh(hg, new THREE.MeshBasicMaterial({ color: 0xffffff }), n), Sm = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.2 }), n);
  for (const m of [Hm, Sm]) { m.frustumCulled = false; m.castShadow = true; root.add(m); }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Pv = V(), Sv = V(), Cc = new THREE.Color();
  for (let i = 0; i < n; i++) { Hm.setColorAt(i, Cc.set(0)); Sm.setColorAt(i, Cc.set(0)); M.makeScale(0, 0, 0); Hm.setMatrixAt(i, M); Sm.setMatrixAt(i, M); }
  return {
    set(i, x, z, { s = 1, c = C.shop, k = 1.8, y = 0 } = {}) {
      Pv.set(x, BY + y, z); Sv.setScalar(Math.max(0.0001, s * scale)); M.compose(Pv, Q, Sv); Hm.setMatrixAt(i, M); Sm.setMatrixAt(i, M);
      Hm.setColorAt(i, Cc.set(c).multiplyScalar(k)); Sm.setColorAt(i, Cc.set(c).multiplyScalar(0.45));
    },
    done() { Hm.instanceMatrix.needsUpdate = Sm.instanceMatrix.needsUpdate = true; Hm.instanceColor.needsUpdate = Sm.instanceColor.needsUpdate = true; },
  };
}
/** 发光格子柱：set(h, a, color) */
function cellCol(w, d, color, { k = 2.2, fill = 0.2 } = {}) {
  const g = new THREE.Group(), fm = glowMat(color, 0.9, { opacity: fill, additive: true }), em = glowMat(color, k, { opacity: 0.999 }), t = 0.08;
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, 1, d), fm); box.renderOrder = 4; g.add(box);
  const bars = [];
  for (const yy of [0, 1]) for (const [lx, lz, px, pz] of [[w, t, 0, d / 2], [w, t, 0, -d / 2], [t, d, w / 2, 0], [t, d, -w / 2, 0]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(lx, t, lz), em); m.position.set(px, 0, pz); m.userData.yy = yy; g.add(m); bars.push(m); }
  const posts = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sz]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(t, 1, t), em); m.position.set(sx * w / 2, 0.5, sz * d / 2); g.add(m); return m; });
  const o = {
    g,
    set(h = 1, a = 1, c = color) {
      h = Math.max(0.03, h); g.visible = a > 0.01; box.scale.y = h; box.position.y = h / 2; fm.opacity = fill * clamp(a);
      for (const b of bars) b.position.y = b.userData.yy * h; for (const p of posts) { p.scale.y = h; p.position.y = h / 2; }
      setGlow(em, c, k); em.opacity = clamp(a); setGlow(fm, c, 0.9); return o;
    },
  };
  o.set(0.1, 0); return o;
}
/** 平面矩形框 + 填充（可任意改尺寸）：set(x0,z0,x1,z1,a,color,fillA) */
function rectFrame(root, color, { k = 2.2, t = 0.09, y = BY + 0.04 } = {}) {
  const g = new THREE.Group(); root.add(g);
  const em = glowMat(color, k, { opacity: 0.999 }), fm = glowMat(color, 0.8, { opacity: 0.15, additive: true });
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fm); fill.rotation.x = -PI / 2; g.add(fill);
  const ex = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, t, t), em); g.add(m); return m; });
  const ez = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(t, t, 1), em); g.add(m); return m; });
  g.position.y = y;
  const o = {
    g,
    set(x0, z0, x1, z1, a = 1, c = color, fa = 0.15) {
      g.visible = a > 0.01; const w = Math.max(0.01, x1 - x0), d = Math.max(0.01, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      fill.scale.set(w, d, 1); fill.position.set(cx, 0, cz); fm.opacity = fa * a;
      ex[0].scale.x = ex[1].scale.x = w + t; ex[0].position.set(cx, 0, z0); ex[1].position.set(cx, 0, z1);
      ez[0].scale.z = ez[1].scale.z = d + t; ez[0].position.set(x0, 0, cz); ez[1].position.set(x1, 0, cz);
      setGlow(em, c, k); em.opacity = clamp(a); setGlow(fm, c, 0.8); return o;
    },
  };
  return o;
}
/** 地面网格线 */
function gridLines(root, { xs = [], zs = [], x0, x1, z0, z1, y = BY + 0.03, color = PAL.cyan, k = 1.5, t = 0.07 }) {
  const m = glowMat(color, k, { opacity: 0.999 }), g = new THREE.Group(); root.add(g);
  for (const x of xs) { const b = new THREE.Mesh(new THREE.BoxGeometry(t, 0.03, z1 - z0), m); b.position.set(x, y, (z0 + z1) / 2); g.add(b); }
  for (const z of zs) { const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.03, t), m); b.position.set((x0 + x1) / 2, y, z); g.add(b); }
  return { g, set(a, c = color, kk = k) { g.visible = a > 0.01; m.opacity = clamp(a); setGlow(m, c, kk); } };
}
/** 圆形光墙（搜索半径）：set(r, a, color) */
function wallRing(color, h = 0.7, k = 2) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uC: { value: new THREE.Color(color).multiplyScalar(k) }, uA: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 uC; uniform float uA; varying vec2 vUv; void main(){ float a = pow(max(1.0-vUv.y,0.0),1.7)*0.7 + smoothstep(0.12,0.0,vUv.y)*0.9; gl_FragColor = vec4(uC, a*uA); }',
  });
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, h, 128, 1, true), m); cyl.position.y = h / 2; cyl.renderOrder = 6;
  const g = new THREE.Group(); g.add(cyl);
  const o = { g, set(r, a = 1, c = color) { g.visible = a > 0.01 && r > 0.02; g.scale.set(Math.max(0.01, r), 1, Math.max(0.01, r)); m.uniforms.uA.value = clamp(a); m.uniforms.uC.value.set(c).multiplyScalar(k); return o; } };
  return o;
}
/** 雷达扫描扇面：g.rotation.y = 角度 */
function sweep(color, R = 6, L = 1.1) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uC: { value: new THREE.Color(color).multiplyScalar(1.6) }, uL: { value: L }, uA: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 uC; uniform float uL,uA; varying vec2 vUv; void main(){ vec2 p=vUv*2.-1.; float r=length(p); float a=atan(p.y,p.x); if(a<0.) a+=6.2831853; float k=clamp(a/uL,0.,1.); gl_FragColor=vec4(uC, pow(max(k,0.0),2.4)*0.5*uA*smoothstep(1.,0.9,r)); }',
  });
  const s = new THREE.Mesh(new THREE.CircleGeometry(R, 64, 0, L), m); s.rotation.x = -PI / 2; s.renderOrder = 5;
  const g = new THREE.Group(); g.add(s); return { g, L, mat: m };
}
/** 数据包：小立方体 + 光晕 */
function packet(color, s = 0.5) {
  const g = new THREE.Group(); g.add(new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.2), glowMat(color, 2.4))); g.add(halo(color, s * 4, 0.8));
  return { g, at(p) { g.position.copy(p); return g; }, show(a) { g.visible = a > 0.01; g.scale.setScalar(Math.max(0.001, a)); } };
}
/** 比特方块（经度位 / 纬度位） */
function bitBlock(color) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(0.56, 0.56, 0.56, 3, 0.1), m); const g = new THREE.Group(); g.add(b); b.position.y = 0.28;
  return { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); } };
}
/** 确定性散点 */
function scatter(n, w, d, seed, margin = 0.9) {
  return Array.from({ length: n }, (_, i) => ({ x: -w / 2 + margin + rnd(i * 7.3 + seed * 11) * (w - 2 * margin), z: -d / 2 + margin + rnd(i * 13.7 + seed * 5) * (d - 2 * margin) }));
}
function gauss(i, seed) { const u = Math.max(1e-4, rnd(i * 3.1 + seed)), v = rnd(i * 5.7 + seed * 2); return [Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * PI * v), Math.sqrt(-2 * Math.log(u)) * Math.sin(2 * PI * v)]; }
const angDiff = (a, b) => { let d = (a - b) % (2 * PI); if (d < 0) d += 2 * PI; return d; };
const OUT = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));

// 局部地图（长度 6 的九格附近）：边界 / 九格 / 通关 三个场景共用
function localMap(root, seed = 11) {
  const bd = board(root, { w: 34, d: 24, kind: 'city', seed });
  const pts = [];
  for (let i = 0; pts.length < 72; i++) {
    const x = -16 + rnd(i * 7.1 + seed) * 32, z = -11 + rnd(i * 13.3 + seed * 3) * 22;
    if (Math.hypot(x - U6.x, z - U6.z) < 1.1 || Math.hypot(x + 1.0, z - 3.6) < 1.0 || Math.abs(z - L6.d / 2) < 0.25 || Math.abs(Math.abs(x) - L6.w / 2) < 0.25) continue;
    pts.push({ x, z });
  }
  pts.push({ x: -1.0, z: 3.6, B: true }); // 隔壁那家店（示意）：在南边格子里，离用户约 80 米
  for (const p of pts) { p.cx = Math.floor((p.x + L6.w / 2) / L6.w); p.cz = Math.floor((p.z + L6.d / 2) / L6.d); p.dist = Math.hypot(p.x - U6.x, p.z - U6.z); p.in9 = Math.abs(p.cx) <= 1 && Math.abs(p.cz) <= 1; }
  const pf = pinField(root, pts.length);
  const xs = [-1.5, -0.5, 0.5, 1.5].map((k) => k * L6.w), zs = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((k) => k * L6.d).filter((z) => Math.abs(z) < 12);
  const grid = gridLines(root, { xs, zs, x0: -17, x1: 17, z0: -12, z1: 12, color: PAL.cyan, k: 1.3 });
  const cols = NB.map(([cx, cz]) => { const c = cellCol(L6.w - 0.25, L6.d - 0.25, PAL.amber, { fill: 0.09 }); place(root, c, cx * L6.w, BY + 0.02, cz * L6.d); return c; });
  const u = place(root, bit({ color: C.user, scale: 1.25 }), U6.x, BY, U6.z);
  return { bd, pts, pf, grid, cols, u };
}

// 四叉树地图（四叉树 / k 近邻 共用）：城区密、乡下稀（示意）
const QW = 24, QT = 4, QMAX = 5;
function quadData() {
  const pts = [];
  for (let i = 0; i < 40; i++) { const [a, b] = gauss(i, 3); pts.push({ x: clamp(5.2 + a * 1.7, -11.6, 11.6), z: clamp(-5.0 + b * 1.7, -11.6, 11.6) }); }
  for (let i = 0; i < 12; i++) pts.push({ x: 0.5 + rnd(i * 9 + 1) * 11, z: -11.5 + rnd(i * 4 + 7) * 11 });
  for (let i = 0; i < 9; i++) pts.push({ x: -11.3 + rnd(i * 17 + 5) * 22.6, z: -1 + rnd(i * 23 + 9) * 12.3 });
  for (let i = 0; i < 3; i++) pts.push({ x: -11 + rnd(i * 29 + 3) * 10, z: -11 + rnd(i * 31 + 2) * 9 });
  const nodes = [];
  const build = (list, x0, z0, s, d, parent, qi) => {
    const inside = list.filter((p) => p.x >= x0 && p.x < x0 + s && p.z >= z0 && p.z < z0 + s);
    const n = { x0, z0, s, d, count: inside.length, kids: null, parent, qi, id: nodes.length }; nodes.push(n);
    if (inside.length > QT && d < QMAX) { const h = s / 2; n.kids = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j], k) => build(inside, x0 + i * h, z0 + j * h, h, d + 1, n, k)); }
    return n;
  };
  const root = build(pts, -QW / 2, -QW / 2, QW, 0, null, 0);
  return { pts, nodes, root };
}
function quadTiles(root, nodes) {
  return nodes.map((n) => { const t = rectFrame(root, PAL.cyan, { k: 1.15, t: 0.07, y: BY + 0.05 + n.d * 0.012 }); return t; });
}
const qColor = (n) => (n.count > QT ? PAL.red : n.count === 0 ? PAL.indigo : PAL.lime);

// Hilbert 曲线（8×8）
function d2xy(n, d) { let x = 0, y = 0, t = d; for (let s = 1; s < n; s *= 2) { const rx = 1 & (t >> 1), ry = 1 & (t ^ rx); if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } [x, y] = [y, x]; } x += s * rx; y += s * ry; t >>= 2; } return [x, y]; }

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      board(K.root, { w: 30, d: 20, kind: 'city', seed: 3 });
      const pts = scatter(120, 30, 20, 3).filter((q) => Math.hypot(q.x, q.z) > 1.2);
      const pf = pinField(K.root, pts.length);
      const u = place(K.root, bit({ color: C.user, scale: 1.4 }), 0, BY, 0);
      const rw = place(K.root, wallRing(PAL.cyan, 0.7), 0, BY, 0);
      const sw = place(K.root, sweep(PAL.cyan, 6), 0, BY + 0.06, 0);
      return { pts, pf, u, rw, sw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-30, -22, p), lerp(30, 21, p), lerp(38, 31, p)], [lerp(-9.5, -8.5, p), 3.5, lerp(0, -1, p)], 32);
      K.fx.dof(0.5, 0.2, 2.4);
      const R = 6, a = lt * 1.5;
      s.sw.g.rotation.y = a; s.sw.g.visible = lt > 1.4; s.rw.set(R * eOut(P(lt, 1.0, 2.2)), 1);
      s.pts.forEach((q, i) => {
        const dd = Math.hypot(q.x, q.z), pa = Math.atan2(-q.z, q.x), hit = dd < R && lt > 1.4 ? 1 - clamp(angDiff(a + s.sw.L, pa) / 1.6) : 0;
        s.pf.set(i, q.x, q.z, { s: eBack(P(lt, 0.3 + rnd(i) * 2, 0.7 + rnd(i) * 2)) * (1 + hit * 0.25), c: hit > 0.05 ? C.ok : C.shop, k: 1.5 + hit * 1.5, y: hit * 0.25 });
      });
      s.pf.done();
      s.u.at(0, BY + hop((lt * 1.1) % 1) * 0.2, 0).face(0.4).show(1);
    },
  },

  // ───────── 朴素二维搜索：横带扫描 ─────────
  slow: {
    mood: 'calm', stage: 'Probe · 2D Range Query',
    build(K) {
      board(K.root, { w: 32, d: 22, kind: 'city', seed: 5 });
      const U = { x: 3, z: 1 }, R = 3.4;
      const pts = scatter(160, 32, 22, 5).filter((q) => Math.hypot(q.x - U.x, q.z - U.z) > 0.8);
      const pf = pinField(K.root, pts.length);
      const u = place(K.root, bit({ color: C.user, scale: 1.1 }), U.x, BY, U.z);
      const rw = place(K.root, wallRing(PAL.lime, 0.6), U.x, BY, U.z);
      const bx = rectFrame(K.root, PAL.amber, { k: 2.2 });
      const band = rectFrame(K.root, PAL.cyan, { k: 1.4, y: BY + 0.03 });
      const scan = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 2 * R + 0.4), glowMat(PAL.cyan, 2.6)); K.root.add(scan);
      const scanH = halo(PAL.cyan, 6, 0.6); K.root.add(scanH);
      const cnt = place(K.root, label('Read 0', { size: 0.8, color: '#cff6ff', border: PAL.cyan }), 0, 0, 0);
      const res = place(K.root, label('Only 0 in circle', { size: 0.8, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), U.x, BY + 3.2, U.z - R - 0.6);
      const tR = K.say('bound latitude and longitude'), tBand = K.say('Filter by latitude', 0.3), tLon = K.say('then check longitude', -0.2), tFew = K.say('Only a few shops', -0.3);
      const sx = (x) => tBand + 0.4 + ((x + 16) / 32) * 3.0;
      for (const q of pts) { q.band = Math.abs(q.z - U.z) <= R; q.box = q.band && Math.abs(q.x - U.x) <= R; q.inC = Math.hypot(q.x - U.x, q.z - U.z) <= R; q.ts = sx(q.x); q.tl = tLon + 0.3 + Math.abs(q.x - U.x) / 16 * 1.4; }
      const nBand = pts.filter((q) => q.band).length, nIn = pts.filter((q) => q.inC).length;
      res.set(`Only ${nIn} in circle`);
      return { U, R, pts, pf, u, rw, bx, band, scan, scanH, cnt, res, tR, tBand, tLon, tFew, sx, nBand, nIn };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(10, 7, p), lerp(30, 27, p), lerp(30, 27, p)], [lerp(5, 5.5, p), 0, lerp(1.6, 2, p)], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const { U, R } = s;
      s.rw.set(R * eOut(P(lt, s.tR - 0.6, s.tR + 0.2)), 1);
      s.bx.set(U.x - R, U.z - R, U.x + R, U.z + R, eOut(P(lt, s.tR, s.tR + 0.6)), PAL.amber, 0.05);
      const ba = eOut(P(lt, s.tBand - 0.2, s.tBand + 0.4));
      s.band.set(-16, U.z - R, 16, U.z + R, ba * (1 - 0.5 * P(lt, s.tFew, s.tFew + 1)), PAL.cyan, 0.2);
      const scanX = lerp(-16, 16, P(lt, s.tBand + 0.4, s.tBand + 3.4)), sa = pulse(lt, s.tBand + 0.2, s.tBand + 3.7, 0.25);
      s.scan.visible = sa > 0.02; s.scan.position.set(scanX, BY + 1.1, U.z); s.scan.scale.y = Math.max(0.01, sa); s.scanH.visible = s.scan.visible; s.scanH.position.set(scanX, BY + 1, U.z);
      let nRead = 0;
      s.pts.forEach((q, i) => {
        let c = C.shop, k = 1.4, sc = 0.85, y = 0;
        if (q.band && lt >= q.ts) {
          nRead++; c = C.cand; k = 2.2; sc = 1 + 0.3 * pulse(lt, q.ts, q.ts + 0.5, 0.15); y = hop(P(lt, q.ts, q.ts + 0.4)) * 0.5;
          if (!q.box && lt >= q.tl) { c = C.bad; k = 1.2; sc = lerp(1, 0.6, P(lt, q.tl, q.tl + 0.4)); }
          if (q.box && lt >= s.tFew) { c = q.inC ? C.ok : C.bad; k = q.inC ? 2.8 : 1.2; sc = q.inC ? 1.25 + 0.1 * Math.sin(lt * 5) : 0.6; y = q.inC ? hop(P(lt, s.tFew, s.tFew + 0.5)) * 0.8 : 0; }
        }
        s.pf.set(i, q.x, q.z, { s: sc, c, k, y });
      });
      s.pf.done();
      s.cnt.g.position.set(clamp(scanX, -14, 14), BY + 3.0, U.z - R - 0.6); s.cnt.set(`Read ${nRead}`, lt > s.tFew ? '#ffb3bd' : '#cff6ff'); s.cnt.show(eOut(P(lt, s.tBand + 0.4, s.tBand + 0.8)));
      if (lt > s.tBand + 3.5) s.cnt.g.position.set(-11, BY + 3.0, U.z - R - 0.6);
      s.res.show(eOut(P(lt, s.tFew + 0.3, s.tFew + 0.8)));
      s.u.at(U.x, BY + hop((lt * 1.2) % 1) * 0.15, U.z).face(0).show(1);
    },
    hud(s, lt, d, H, K) {
      const out = OUT(lt, d), a = eOut(P(lt, s.tR, s.tR + 0.5)) * (1 - eIn(P(lt, s.tFew - 0.6, s.tFew - 0.1)));
      H.card(1330, 300, 530, { tag: 'NAIVE SQL · FROM THE BOOK', title: 'Bound lat and lng', lines: [['WHERE lat BETWEEN lat ± r', H.COL.cyan], ['AND lng BETWEEN lng ± r', H.COL.amber]], color: H.COL.cyan, a: a * out, size: 24 });
      const b = eOut(P(lt, K.say('regular index', -0.2), K.say('regular index', 0.4))) * (1 - eIn(P(lt, s.tFew - 0.6, s.tFew - 0.1)));
      H.card(1330, 500, 530, { tag: 'INDEX', title: 'One dimension at a time', lines: [['Latitude first → a full strip', H.COL.mute]], color: H.COL.indigo, a: b * out, size: 24 });
      const c = eOut(P(lt, s.tFew + 0.6, s.tFew + 1.2)) * out;
      if (c > 0) { H.panel(1330, 330, 530, 170, { accent: H.COL.red, a: c }); H.txt(`Read ${s.nBand}`, 1360, 400, { size: 44, weight: 800, color: H.COL.red, a: c }); H.txt(`Only ${s.nIn} needed (illustrative)`, 1360, 456, { size: 26, color: H.COL.mute, a: c }); }
    },
  },

  // ───────── 装备一：Geohash 逐位二分 ─────────
  encode: {
    mood: 'action', stage: 'Gear 1 · Geohash',
    build(K) {
      board(K.root, { w: 24, d: 12, kind: 'world', seed: 7, r: 15, tint: 0x7f8fd8 });
      const X = (lon) => -12 + 24 * (lon + 180) / 360, Z = (lat) => -6 + 12 * (90 - lat) / 180;
      // 逐位二分：记录每一刀
      const cuts = []; let lo = [-180, 180], la = [-90, 90], even = true;
      for (let i = 0; i < 30; i++) {
        const prev = [...lo, ...la], r = even ? lo : la, v = even ? UO : UL, m = (r[0] + r[1]) / 2, b = v >= m ? 1 : 0;
        if (b) r[0] = m; else r[1] = m;
        const now = [...lo, ...la];
        // 被丢掉的那一半（地图坐标）
        const dis = even ? (b ? [prev[0], m, prev[2], prev[3]] : [m, prev[1], prev[2], prev[3]]) : (b ? [prev[0], prev[1], prev[2], m] : [prev[0], prev[1], m, prev[3]]);
        cuts.push({ dim: even ? 'lon' : 'lat', m, b, now, dis });
        even = !even;
      }
      const tLon = K.say('Cut longitude into left and right'), tLat = K.say('Then cut latitude'), tAlt = K.say('Keep alternating'), t5 = K.say('Every five bits', -0.2), tCode = K.say('becomes nine', -0.3);
      cuts.forEach((c, i) => { c.t = i === 0 ? tLon + 0.5 : i === 1 ? tLat + 0.5 : i < 10 ? tAlt - 0.6 + (i - 2) * 0.5 : tAlt - 0.6 + 8 * 0.5 + (i - 10) * 0.09; });
      const region = rectFrame(K.root, PAL.amber, { k: 1.25, t: 0.07, y: BY + 0.06 });
      const dims = cuts.slice(0, 12).map((c, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x050616, transparent: true, opacity: 0.5, depthWrite: false })); m.rotation.x = -PI / 2; const [l0, l1, a0, a1] = c.dis; m.scale.set(Math.abs(X(l1) - X(l0)), Math.abs(Z(a0) - Z(a1)), 1); m.position.set((X(l0) + X(l1)) / 2, BY + 0.02 + i * 0.002, (Z(a0) + Z(a1)) / 2); K.root.add(m); return m; });
      const laser = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat(PAL.cyan, 1.6, { opacity: 0.5, additive: true, side: THREE.DoubleSide })); K.root.add(laser);
      const laserE = new THREE.Mesh(new THREE.BoxGeometry(1, 0.08, 0.08), glowMat(PAL.cyan, 3)); K.root.add(laserE);
      const pin = pinField(K.root, 1, 1.2);
      const pl = place(K.root, label("Book's user spot", { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), X(UO), BY + 2.4, Z(UL));
      // 比特方块：6 组 × 5 位，悬在地图北侧
      const bx = (i) => -9.6 + Math.floor(i / 5) * 3.9 + (i % 5) * 0.66, bz = -7.9, by = BY + 2.2;
      const blocks = cuts.map((c, i) => { const b = place(K.root, bitBlock(c.dim === 'lon' ? PAL.cyan : PAL.pink), bx(i), by, bz); return b; });
      const digits = cuts.map((c, i) => place(K.root, label(String(c.b), { size: 0.55, color: '#ffffff', bg: null, font: MONO }), bx(i), by + 0.3, bz + 0.45));
      const slots = cuts.map((c, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.56), glowMat(c.dim === 'lon' ? PAL.cyan : PAL.pink, 0.7)); m.position.set(bx(i), by - 0.05, bz); K.root.add(m); return m; });
      const chars = CODE6.split('').map((ch, k) => place(K.root, label(ch, { size: 1.5, color: '#ffe7b0', border: PAL.amber, font: MONO }), bx(k * 5 + 2), by + 2.0, bz));
      const brk = CODE6.split('').map((_, k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.07, 0.07), glowMat(PAL.amber, 2.4)); m.position.set(bx(k * 5 + 2), by + 0.85, bz); K.root.add(m); return m; });
      return { X, Z, cuts, region, dims, laser, laserE, pin, pl, blocks, digits, slots, chars, brk, tLon, tLat, tAlt, t5, tCode };
    },
    update(s, lt, d, K) {
      const { X, Z, cuts } = s;
      let n = 0; for (const c of cuts) if (lt >= c.t) n++;
      const reg = n === 0 ? [-180, 180, -90, 90] : cuts[n - 1].now;
      const k0 = Math.min(n, 11), prog = keys(lt, [[0, 0], [cuts[0].t, 0.15], [cuts[1].t, 0.3], [cuts[9].t, 1], [s.t5 + 2, 1]], eIO);
      const px = X(UO), pz = Z(UL);
      const fin = eIO(P(lt, s.t5 - 0.2, s.t5 + 1.0));
      const cp = [lerp(0, px + 1.5, prog), lerp(22, 10, prog), lerp(20, pz + 10, prog)], ct = [lerp(0, px, prog), lerp(0, BY, prog), lerp(-3.2, pz, prog)];
      K.cam.set([lerp(cp[0], 0, fin), lerp(cp[1], 15, fin), lerp(cp[2], 12, fin)], [lerp(ct[0], 0, fin), lerp(ct[1], 2.6, fin), lerp(ct[2], -5.4, fin)], 40);
      K.fx.dof(0.5, 0.22, 2.0);
      // 当前区域（只画到第 12 刀，之后太小）
      const rr = n <= 12 ? reg : cuts[11].now;
      s.region.set(X(rr[0]), Z(rr[3]), X(rr[1]), Z(rr[2]), eOut(P(lt, cuts[0].t - 0.1, cuts[0].t + 0.4)) * (1 - P(lt, s.t5, s.t5 + 0.6) * 0.6), PAL.amber, n < 4 ? 0.03 : 0.1);
      s.dims.forEach((m, i) => { m.visible = lt >= cuts[i].t; m.material.opacity = 0.42 * eOut(P(lt, cuts[i].t, cuts[i].t + 0.35)); });
      // 激光刀：只在前 10 刀出现
      const ci = cuts.findIndex((c, i) => i < 10 && lt > c.t - 0.45 && lt < c.t + 0.35);
      if (ci >= 0) {
        const c = cuts[ci], prev = ci === 0 ? [-180, 180, -90, 90] : cuts[ci - 1].now, a = pulse(lt, c.t - 0.45, c.t + 0.35, 0.15), drop = eOut(P(lt, c.t - 0.45, c.t));
        const hgt = 2.2 * Math.max(0.25, 1 - ci * 0.08);
        if (c.dim === 'lon') { const len = Math.abs(Z(prev[2]) - Z(prev[3])); s.laser.rotation.set(0, PI / 2, 0); s.laser.scale.set(len, hgt, 1); s.laser.position.set(X(c.m), BY + hgt / 2 + (1 - drop) * 3, (Z(prev[2]) + Z(prev[3])) / 2); s.laserE.rotation.set(0, PI / 2, 0); s.laserE.scale.x = len; }
        else { const len = Math.abs(X(prev[1]) - X(prev[0])); s.laser.rotation.set(0, 0, 0); s.laser.scale.set(len, hgt, 1); s.laser.position.set((X(prev[0]) + X(prev[1])) / 2, BY + hgt / 2 + (1 - drop) * 3, Z(c.m)); s.laserE.rotation.set(0, 0, 0); s.laserE.scale.x = len; }
        s.laserE.position.set(s.laser.position.x, s.laser.position.y - hgt / 2, s.laser.position.z);
        s.laser.visible = s.laserE.visible = a > 0.02; s.laser.material.opacity = 0.5 * a; setGlow(s.laser.material, c.dim === 'lon' ? PAL.cyan : PAL.pink, 1.6); setGlow(s.laserE.material, c.dim === 'lon' ? PAL.cyan : PAL.pink, 3);
      } else s.laser.visible = s.laserE.visible = false;
      s.pin.set(0, px, pz, { s: eBack(P(lt, 0.4, 0.9)) * lerp(1, 0.45, prog), c: PAL.lime, k: 2.6 }); s.pin.done();
      s.pl.g.position.set(px, BY + lerp(2.4, 1.3, prog), pz); s.pl.show(eOut(P(lt, 0.8, 1.3)) * (1 - P(lt, cuts[2].t, cuts[2].t + 0.4)) + eOut(P(lt, s.t5 + 0.4, s.t5 + 0.9)));
      cuts.forEach((c, i) => {
        const a = eBack(P(lt, c.t, c.t + (i < 10 ? 0.35 : 0.18)));
        s.blocks[i].show(a); s.blocks[i].g.position.y = BY + 2.2 + hop(P(lt, c.t, c.t + 0.3)) * 0.4;
        s.digits[i].show(eOut(P(lt, c.t + 0.05, c.t + 0.3)));
        s.slots[i].visible = lt > 0.8;
      });
      CODE6.split('').forEach((_, k) => { const t0 = s.t5 + 0.3 + k * 0.45; s.brk[k].visible = lt > t0; s.brk[k].scale.x = Math.max(0.01, eOut(P(lt, t0, t0 + 0.3))); s.chars[k].show(eBack(P(lt, t0 + 0.15, t0 + 0.55))); s.chars[k].set(CODE6[k], lt > s.tCode ? '#fff3c4' : '#ffe7b0'); });
    },
    hud(s, lt, d, H, K) {
      const out = OUT(lt, d);
      const n = s.cuts.filter((c) => lt >= c.t).length, a = eOut(P(lt, s.cuts[0].t - 0.2, s.cuts[0].t + 0.2)) * (1 - eIn(P(lt, s.t5 - 0.8, s.t5 - 0.3)));
      if (a > 0 && n > 0) {
        const c = s.cuts[Math.min(n, 30) - 1], col = c.dim === 'lon' ? H.COL.cyan : H.COL.pink;
        H.panel(1380, 300, 480, 196, { accent: col, a });
        H.txt(`Bit ${Math.min(n, 30)}`, 1406, 350, { size: 30, weight: 800, color: col, a, f: H.MONO });
        H.txt(c.dim === 'lon' ? 'Longitude · left/right' : 'Latitude · top/bottom', 1530, 350, { size: 26, weight: 700, a });
        H.txt(c.dim === 'lon' ? (c.b ? 'Right half → 1' : 'Left half → 0') : (c.b ? 'Top half → 1' : 'Bottom half → 0'), 1406, 410, { size: 30, weight: 700, a });
        H.txt('Lng bits cyan · lat bits pink', 1406, 462, { size: 22, color: H.COL.mute, a });
      }
      const b = eOut(P(lt, s.t5, s.t5 + 0.5)) * out;
      H.card(1380, 560, 480, { tag: 'BASE32', title: '5 bits → 1 character', lines: [['32 = 2 to the 5th', H.COL.mute]], color: H.COL.amber, a: b * (1 - eIn(P(lt, s.tCode + 0.6, s.tCode + 1.0))), size: 24 });
      const c = eOut(P(lt, s.tCode + 0.8, s.tCode + 1.3)) * out;
      if (c > 0) { H.panel(1380, 560, 480, 150, { accent: H.COL.amber, a: c }); H.txt('37.77672, −122.41673', 1406, 610, { size: 26, color: H.COL.mute, f: H.MONO, a: c }); H.txt(CODE6, 1406, 680, { size: 60, weight: 800, color: H.COL.amber, f: H.MONO, a: c, glow: 18 }); }
    },
  },

  // ───────── 前缀越长，格子越小 ─────────
  prefix: {
    mood: 'calm', stage: 'Longer Prefix · Smaller Cell',
    build(K) {
      // 三块地图板：长度 4（8 列 × 4 行子格）→ 长度 5（4 列 × 8 行）→ 长度 6
      const defs = [
        { code: CODE6.slice(0, 4), w: 9.6, d: 6.1, cols: 8, rows: 4, pos: [-13.5, 0, 3.5], size: '~31 × 20 km' },
        { code: CODE6.slice(0, 5), w: 5.6, d: 7.1, cols: 4, rows: 8, pos: [0, 0, 0], size: '~3.9 × 4.9 km' },
        { code: CODE6, w: 9.6, d: 6.1, cols: 1, rows: 1, pos: [13.5, 0, -3.5], size: '~970 × 610 m' },
      ];
      const plates = defs.map((df, k) => {
        const g = new THREE.Group(); place(K.root, g, ...df.pos);
        place(g, island({ r: Math.hypot(df.w, df.d) / 2 + 1.4, seed: 20 + k, deco: false }), 0, 0, 0);
        const b = ghBox(df.code), cw = df.w / df.cols, ch = df.d / df.rows;
        const col = df.cols > 1 ? Math.floor((UO - b.lon0) / ((b.lon1 - b.lon0) / df.cols)) : 0, row = df.rows > 1 ? Math.floor((b.lat1 - UL) / ((b.lat1 - b.lat0) / df.rows)) : 0;
        const bd = board(g, { w: df.w, d: df.d, kind: 'city', seed: 30 + k, island: false, draw: (x, W, H) => {
          if (df.cols === 1) return;
          x.strokeStyle = 'rgba(62,232,255,0.55)'; x.lineWidth = 4;
          for (let i = 1; i < df.cols; i++) { x.beginPath(); x.moveTo(i * W / df.cols, 0); x.lineTo(i * W / df.cols, H); x.stroke(); }
          for (let j = 1; j < df.rows; j++) { x.beginPath(); x.moveTo(0, j * H / df.rows); x.lineTo(W, j * H / df.rows); x.stroke(); }
          x.font = `700 ${Math.round(Math.min(W / df.cols, H / df.rows) * 0.42)}px "SF Mono",Menlo,monospace`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(200,210,255,0.55)';
          for (let i = 0; i < df.cols; i++) for (let j = 0; j < df.rows; j++) { if (i === col && j === row) continue; const lon = b.lon0 + (i + 0.5) * (b.lon1 - b.lon0) / df.cols, lat = b.lat1 - (j + 0.5) * (b.lat1 - b.lat0) / df.rows; x.fillText(ghEnc(lat, lon, df.code.length + 1).slice(-1), (i + 0.5) * W / df.cols, (j + 0.5) * H / df.rows); }
        } });
        const cc = cellCol(cw - 0.08, ch - 0.08, PAL.amber, { fill: 0.25 }); place(g, cc, -df.w / 2 + (col + 0.5) * cw, BY + 0.02, -df.d / 2 + (row + 0.5) * ch);
        const nxt = df.cols > 1 ? ghEnc(UL, UO, df.code.length + 1).slice(-1) : '';
        const cl = nxt ? place(g, label(nxt, { size: 0.9, color: '#fff3c4', bg: null, font: MONO }), -df.w / 2 + (col + 0.5) * cw, BY + 0.6, -df.d / 2 + (row + 0.5) * ch) : null;
        const tl = place(K.root, label(df.code, { size: 1.05, color: '#ffe7b0', border: PAL.amber, font: MONO }), df.pos[0], BY + 4.4, df.pos[2] - df.d / 2 + 0.2);
        const sl = place(K.root, label(`Length ${df.code.length} · ${df.size}`, { size: 0.62, color: '#dcdaff', bg: 'rgba(14,16,44,0.8)' }), df.pos[0], BY - 0.5, df.pos[2] + df.d / 2 + 1.6);
        const cx = df.pos[0] - df.w / 2 + (col + 0.5) * cw, cz = df.pos[2] - df.d / 2 + (row + 0.5) * ch;
        return { g, df, cc, cl, tl, sl, cx, cz, bd };
      });
      // 用户（长度 6 板上的真实位置）
      const p6 = plates[2], ux = p6.df.pos[0] - p6.df.w / 2 + 0.357 * p6.df.w, uz = p6.df.pos[2] - p6.df.d / 2 + 0.958 * p6.df.d;
      const u = place(K.root, bit({ color: C.user, scale: 0.9 }), ux, BY, uz);
      const links = [0, 1].map((k) => { const a = plates[k], b = plates[k + 1]; const bm = beam([[a.cx, BY + 1.6, a.cz], [(a.cx + b.df.pos[0]) / 2, BY + 6, (a.cz + b.df.pos[2]) / 2], [b.df.pos[0], BY + 0.4, b.df.pos[2]]], { color: PAL.amber, r: 0.07, k: 1.8 }); K.root.add(bm.g); return bm; });
      const tA = K.say('Each extra character'), tB = K.say('The longer the shared prefix'), tQ = K.say('At query time');
      const T = [
        { rise: 0.9, link: tA + 0.2, next: tA + 1.1 },
        { rise: tA + 1.6, link: tB + 0.2, next: tB + 1.0 },
      ];
      const hl = [K.say('five hundred meters uses length six', -0.2), K.say('one or two kilometers', -0.2), K.say('five or twenty kilometers', -0.2)];
      return { plates, u, links, T, tA, tB, tQ, hl };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, s.tQ + 0.5)), q = eIO(P(lt, s.tQ, s.tQ + 1.5));
      K.cam.set([lerp(-9, 8, p) - q * 10, lerp(20, 17, p) + q * 10, lerp(26, 20, p) + q * 8], [lerp(-9, 8, p) - q * 9, 0.5 - q * 1.5, lerp(2, -2, p) + q * 4], 38);
      K.fx.dof(0.5, 0.26, 1.8);
      const appear = [0.2, s.T[0].next, s.T[1].next];
      const hi = s.hl.reduce((c, t, i) => (lt >= t ? 2 - i : c), -1);
      s.plates.forEach((pl, k) => {
        const a = eBack(P(lt, appear[k], appear[k] + 0.7)); pl.g.visible = a > 0.01; pl.g.scale.setScalar(Math.max(0.01, a));
        const rt = k < 2 ? s.T[k].rise : 99, h = eOut(P(lt, rt, rt + 0.6));
        if (k < 2) pl.cc.set(0.2 + h * 1.4, h); else pl.cc.set(0.3 + 0.2 * Math.sin(lt * 3), 0);
        if (pl.cl) { pl.cl.g.position.y = BY + 0.6 + h * 1.4; pl.cl.show(h); }
        const lit = hi === k ? 1 : 0;
        pl.tl.show(eOut(P(lt, appear[k] + 0.3, appear[k] + 0.8))); pl.tl.set(pl.df.code, lit ? '#ffffff' : '#ffe7b0');
        pl.sl.show(eOut(P(lt, appear[k] + 0.5, appear[k] + 1.0)) * (hi < 0 || lit ? 1 : 0.35));
        pl.bd.top.material.emissive.set(lit ? 0x2a2a10 : 0x000000);
      });
      s.links.forEach((bm, k) => { bm.draw(eOut(P(lt, s.T[k].link, s.T[k].link + 0.8))).flow(lt * 1.2).alpha(1 - 0.6 * P(lt, s.tQ, s.tQ + 1)); });
      s.u.at(s.u.g.position.x, BY + hop((lt * 1.2) % 1) * 0.15, s.u.g.position.z).face(0).show(eBack(P(lt, appear[2] + 0.5, appear[2] + 0.9)));
    },
    hud(s, lt, d, H, K) {
      const out = OUT(lt, d), a = eOut(P(lt, s.tQ, s.tQ + 0.5)) * out;
      if (a <= 0) return;
      const rows = [['0.5 km', 'Length 6', H.COL.amber], ['1 / 2 km', 'Length 5', H.COL.cyan], ['5 / 20 km', 'Length 4', H.COL.indigo]];
      H.panel(1350, 560, 510, 300, { accent: H.COL.amber, a });
      H.txt('Radius → length · from the book', 1376, 604, { size: 22, weight: 800, color: H.COL.amber, a });
      rows.forEach(([r, l, c], i) => {
        const on = eOut(P(lt, s.hl[i], s.hl[i] + 0.4));
        H.txt(r, 1376, 668 + i * 64, { size: 30, weight: 700, a: a * (0.45 + 0.55 * on), f: H.SANS });
        H.txt('→  ' + l, 1620, 668 + i * 64, { size: 30, weight: 800, color: c, a: a * (0.45 + 0.55 * on), glow: on * 12 });
      });
    },
  },

  // ───────── 首领：格线边界 ─────────
  boundary: {
    mood: 'boss', stage: 'Boss · The Grid Line',
    build(K) {
      const m = localMap(K.root, 11);
      const tags = NB.filter(([cx, cz]) => cx === 0 && cz >= 0).map(([cx, cz, code]) => place(K.root, label(code, { size: 0.75, color: cz ? '#ffd6f1' : '#ffe7b0', border: cz ? PAL.pink : PAL.amber, font: MONO }), cx * L6.w + 2.6, BY + 0.6, cz * L6.d + (cz ? 1.0 : -1.4)));
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(34, 1), glowMat(PAL.red, 1.4, { opacity: 0.45, additive: true, side: THREE.DoubleSide })); wall.position.set(0, BY, L6.d / 2); K.root.add(wall);
      const wallE = new THREE.Mesh(new THREE.BoxGeometry(34, 0.1, 0.1), glowMat(PAL.red, 3)); wallE.position.set(0, BY + 0.05, L6.d / 2); K.root.add(wallE);
      const meas = place(K.root, label('~26 m from the line', { size: 0.62, color: '#cff6ff', bg: 'rgba(14,16,44,0.88)', border: PAL.cyan }), U6.x - 2.6, BY + 1.6, U6.z - 0.2);
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, L6.d / 2 - U6.z), glowMat(PAL.cyan, 2.6)); tick.position.set(U6.x, BY + 0.12, (U6.z + L6.d / 2) / 2); K.root.add(tick);
      const B = m.pts.find((p) => p.B);
      const bl = place(K.root, label('Shop next door', { size: 0.65, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), B.x + 1.6, BY + 2.2, B.z + 0.4);
      const miss = place(K.root, label('✕ Missed!', { size: 0.85, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), B.x + 1.6, BY + 2.2, B.z + 0.4);
      const link = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1), glowMat(PAL.red, 2.4)); K.root.add(link);
      const tStand = K.say('stands on the south edge', -0.2), tNb = K.say('The shop next door', -0.2), tOwn = K.say('Search only your own cell', -0.2), tMiss = K.say('you miss it', -0.3), tEq = K.say('Across the equator', -0.2), tNear = K.say('Being close', -0.3);
      return { ...m, tags, wall, wallE, meas, tick, B, bl, miss, link, tStand, tNb, tOwn, tMiss, tEq, tNear };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.5 + 0.12 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(5.5, 3, p), lerp(9.5, 15, p), lerp(17, 19, p)], [lerp(-0.8, -0.2, p), BY, lerp(3.4, 2.4, p)], 38);
      K.fx.dof(0.48, 0.2, 2.2);
      s.grid.set(0.9);
      const own = eOut(P(lt, s.tOwn, s.tOwn + 0.6));
      s.cols.forEach((c, i) => c.set(NB[i][0] === 0 && NB[i][1] === 0 ? 0.2 + own * 1.4 : 0.1, NB[i][0] === 0 && NB[i][1] === 0 ? own : 0, PAL.amber));
      s.tags.forEach((t, i) => t.show(eOut(P(lt, 0.8 + i * 0.4, 1.3 + i * 0.4))));
      const wa = eOut(P(lt, s.tMiss - 0.2, s.tMiss + 0.5)), flick = 0.75 + 0.25 * Math.sin(lt * 17) * Math.sin(lt * 5.3);
      s.wall.visible = wa > 0.01; s.wall.scale.y = 2.4 * wa; s.wall.position.y = BY + 1.2 * wa; s.wall.material.opacity = 0.42 * flick;
      setGlow(s.wallE.material, lt > s.tMiss ? PAL.red : PAL.cyan, lt > s.tMiss ? 3 * flick : 1.5); s.wallE.visible = lt > s.tStand;
      const ma = pulse(lt, s.tStand + 0.2, s.tNb + 0.4, 0.3); s.meas.show(ma); s.tick.visible = ma > 0.02;
      s.pts.forEach((q, i) => {
        let c = C.shop, k = 1.5, sc = 0.9, y = 0;
        const inOwn = q.cx === 0 && q.cz === 0;
        if (inOwn && lt > s.tOwn + 0.3) { const t0 = s.tOwn + 0.3 + rnd(i) * 0.6; if (lt > t0) { c = C.ok; k = 2.6; sc = 1.1; y = hop(P(lt, t0, t0 + 0.45)) * 0.7; } }
        if (q.B) { sc = 1.3 + 0.25 * pulse(lt, s.tNb, s.tNb + 1.2, 0.2); k = 2.4; if (lt > s.tMiss) { c = C.bad; k = 2.2 + Math.sin(lt * 9) * 0.6; } }
        s.pf.set(i, q.x, q.z, { s: sc, c, k, y });
      });
      s.pf.done();
      s.bl.show(pulse(lt, s.tNb, s.tMiss, 0.25)); s.miss.show(eOut(P(lt, s.tMiss, s.tMiss + 0.4)) * (1 - eIn(P(lt, s.tEq + 0.4, s.tEq + 0.8))));
      const la = eOut(P(lt, s.tMiss, s.tMiss + 0.4)), dx = s.B.x - U6.x, dz = s.B.z - U6.z, L = Math.hypot(dx, dz);
      s.link.visible = la > 0.02; s.link.scale.z = L * la; s.link.position.set(U6.x + dx * la / 2, BY + 0.15, U6.z + dz * la / 2); s.link.rotation.y = Math.atan2(dx, dz);
      s.u.at(U6.x, BY + hop(P(lt, s.tStand, s.tStand + 0.5)) * 0.8 + hop((lt * 1.1) % 1) * 0.1, U6.z).look(s.B.x, s.B.z).show(1);
      K.cam.shake(0.18 * pulse(lt, s.tMiss, s.tMiss + 0.9, 0.15));
    },
    hud(s, lt, d, H, K) {
      const out = OUT(lt, d);
      const a = eOut(P(lt, s.tEq, s.tEq + 0.5)) * out;
      H.card(1330, 300, 530, { tag: 'EQUATOR · ILLUSTRATIVE', title: '~220 m apart', lines: [['lat +0.001  →  s0p058', H.COL.cyan], ['lat −0.001  →  kpzpgx', H.COL.pink]], color: H.COL.red, a, size: 26 });
      const b = eOut(P(lt, s.tNear, s.tNear + 0.5)) * out;
      H.card(1330, 540, 530, { tag: 'ONE-WAY RULE', title: 'Prefix ≠ distance', lines: [['✓ Same prefix → same cell', H.COL.lime], ['✕ Close → maybe not same prefix', H.COL.red]], color: H.COL.amber, a: b, size: 25 });
      const c = pulse(lt, s.tMiss + 0.3, s.tEq - 0.1, 0.3);
      H.card(1330, 330, 530, { tag: 'MISSED', title: 'Own cell only', lines: [['Shop next door ~80 m (illustrative)', H.COL.mute]], color: H.COL.red, a: c, size: 24 });
    },
  },

  // ───────── 反击：九格查询 ─────────
  nine: {
    mood: 'action', stage: 'Strike Back · Nine Cells',
    build(K) {
      const m = localMap(K.root, 11);
      const R = 5; // 500 米
      const rw = place(K.root, wallRing(PAL.lime, 0.8), U6.x, BY, U6.z);
      const tags = NB.map(([cx, cz, code]) => place(K.root, label(code, { size: 0.6, color: cx === 0 && cz === 0 ? '#fff3c4' : '#ffe7b0', bg: 'rgba(40,30,8,0.82)', font: MONO }), cx * L6.w + (cx === 0 && cz === 0 ? 2.6 : 0), BY + 1.9, cz * L6.d - 1.9));
      // 长度 7：格子约 121 × 153 米；用户在格内 (0.858, 0.832)
      const w7 = 1.21, d7 = 1.53, x7 = U6.x - 0.858 * w7 + w7 / 2, z7 = U6.z - 0.832 * d7 + d7 / 2;
      const c7 = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => { const c = cellCol(w7 - 0.08, d7 - 0.08, PAL.amber, { fill: 0.25, k: 2.6 }); place(K.root, c, x7 + i * w7, BY + 0.02, z7 + j * d7); return c; }));
      const g7 = gridLines(K.root, { xs: [-3, -2, -1, 0, 1, 2, 3, 4].map((k) => x7 - w7 / 2 + k * w7 - 0 * w7), zs: [-3, -2, -1, 0, 1, 2, 3, 4].map((k) => z7 - d7 / 2 + k * d7), x0: x7 - 3.5 * w7, x1: x7 + 3.5 * w7, z0: z7 - 3.5 * d7, z1: z7 + 3.5 * d7, color: PAL.indigo, k: 1.4, t: 0.05 });
      const ok = place(K.root, label('✓ Found it', { size: 0.85, color: '#e6ffd6', bg: 'rgba(20,60,20,0.9)', border: PAL.lime }), -1.0 + 1.8, BY + 2.4, 3.6 + 0.6);
      const cnt = place(K.root, label('0 candidates', { size: 0.8, color: '#cff6ff', border: PAL.cyan }), 0, BY + 4.6, -L6.d * 1.5 - 0.4);
      const bad7 = place(K.root, label("✕ Nine cells can't cover it", { size: 0.8, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), U6.x, BY + 2.6, U6.z - R - 0.8);
      const tFind = K.say('To find restaurants within', -0.2), tL6 = K.say('picks length six', -0.2), tOwn = K.say('computes your cell', -0.2), tNb = K.say('plus its eight neighbors', -0.2), tFetch = K.say('It fetches the businesses', -0.2), tDist = K.say('then filters out', -0.2), tBack = K.say('The shop next door is back', -0.1), tFine = K.say("But don't go too fine", -0.2), t7 = K.say('a length seven cell', -0.2), tCover = K.say("can't cover the circle", -0.2);
      for (const q of m.pts) { q.tf = tFetch + 0.2 + rnd(q.x * 3 + q.z) * 1.0; q.td = tDist + 0.3 + (q.dist / 16) * 1.2; }
      const nCand = m.pts.filter((q) => q.in9).length;
      return { ...m, R, rw, tags, c7, g7, ok, cnt, bad7, nCand, tFind, tL6, tOwn, tNb, tFetch, tDist, tBack, tFine, t7, tCover };
    },
    update(s, lt, d, K) {
      const p1 = eIO(P(lt, 0, 2)), p2 = eIO(P(lt, s.tFine - 0.2, s.tFine + 1.6));
      K.cam.set([lerp(lerp(4, 5, p1), 1.5, p2), lerp(lerp(20, 34, p1), 17, p2), lerp(lerp(22, 30, p1), 17, p2)], [lerp(lerp(-1, 3.4, p1), U6.x + 2.6, p2), 0.5, lerp(lerp(3, 1.8, p1), U6.z - 0.8, p2)], 36);
      K.fx.dof(0.5, 0.26, 1.8);
      const fine = P(lt, s.tFine, s.tFine + 0.6);
      s.grid.set(lerp(0.7 + 0.3 * pulse(lt, s.tL6, s.tL6 + 1.5, 0.3), 0.25, fine));
      const rA = eOut(P(lt, s.tFind, s.tFind + 0.8));
      const rc = lt > s.tCover ? PAL.red : PAL.lime;
      s.rw.set(s.R * rA, 1, rc);
      s.cols.forEach((c, i) => {
        const [cx, cz] = NB[i], isOwn = cx === 0 && cz === 0, t0 = isOwn ? s.tOwn : s.tNb + [0, 1, 2, 5, 8, 7, 6, 3].indexOf(i) * 0.14;
        const h = eBack(P(lt, t0, t0 + 0.5)) * (1 - eIO(fine));
        c.set(0.15 + h * (isOwn ? 0.9 : 0.55), clamp(h) * 0.75, PAL.amber);
        s.tags[i].show(eOut(P(lt, t0 + 0.2, t0 + 0.6)) * (1 - fine));
      });
      s.pts.forEach((q, i) => {
        let c = C.shop, k = 1.4, sc = 0.85, y = 0;
        if (q.in9 && lt > q.tf) { c = C.cand; k = 2.3; sc = 1; y = hop(P(lt, q.tf, q.tf + 0.4)) * 0.9; }
        if (q.in9 && lt > q.td) { const inC = q.dist <= s.R; c = inC ? C.ok : C.bad; k = inC ? 2.6 : 1.1; sc = inC ? 1.12 : lerp(1, 0.55, P(lt, q.td, q.td + 0.4)); y = inC ? hop(P(lt, q.td, q.td + 0.4)) * 0.6 : 0; }
        if (q.B && lt > s.tBack) { sc = 1.35 + 0.15 * Math.sin(lt * 6); k = 3; }
        if (lt > s.tFine + 0.4) { const inC = q.dist <= s.R; c = inC ? C.ok : C.shop; k = inC ? 1.8 : 1.1; sc = inC ? 0.95 : 0.7; y = 0; }
        s.pf.set(i, q.x, q.z, { s: sc, c, k, y });
      });
      s.pf.done();
      const nc = s.pts.filter((q) => q.in9 && lt > q.tf).length;
      s.cnt.set(lt > s.tDist + 1.5 ? `${s.pts.filter((q) => q.in9 && q.dist <= s.R).length} in circle · ${s.nCand} candidates` : `${nc} candidates`, lt > s.tDist + 1.5 ? '#e6ffd6' : '#cff6ff');
      s.cnt.show(eOut(P(lt, s.tFetch, s.tFetch + 0.4)) * (1 - fine));
      s.ok.show(eOut(P(lt, s.tBack, s.tBack + 0.4)) * (1 - fine));
      // 长度 7
      s.g7.set(eOut(P(lt, s.t7 - 0.3, s.t7 + 0.4)) * 0.9);
      s.c7.forEach((c, i) => { const t0 = s.t7 + 0.2 + i * 0.07, h = eBack(P(lt, t0, t0 + 0.4)); c.set(0.15 + h * 0.9, clamp(h), PAL.amber); });
      s.bad7.show(eOut(P(lt, s.tCover, s.tCover + 0.4)));
      s.u.at(U6.x, BY + hop((lt * 1.1) % 1) * 0.12, U6.z).face(0.3).show(1);
    },
    hud(s, lt, d, H, K) {
      const out = OUT(lt, d), a = eOut(P(lt, s.tFind, s.tFind + 0.5)) * (1 - eIn(P(lt, s.tFine - 0.4, s.tFine)));
      if (a > 0) {
        H.panel(1350, 300, 510, 250, { accent: H.COL.lime, a });
        H.txt('FROM THE BOOK', 1376, 344, { size: 22, weight: 800, color: H.COL.lime, a });
        H.txt('37.776720, −122.416730', 1376, 396, { size: 27, f: H.MONO, a });
        H.txt('Radius 500 m · restaurants', 1376, 446, { size: 26, color: H.COL.mute, a });
        const b = eOut(P(lt, s.tL6, s.tL6 + 0.4));
        H.txt('→ Geohash length 6', 1376, 510, { size: 32, weight: 800, color: H.COL.amber, a: a * b, glow: 10 });
      }
      const c = eOut(P(lt, s.tFetch, s.tFetch + 0.5)) * (1 - eIn(P(lt, s.tFine - 0.4, s.tFine)));
      if (c > 0) {
        H.panel(1350, 570, 510, 150, { accent: H.COL.cyan, a: c });
        H.txt('① Fetch IDs from 9 cells', 1376, 622, { size: 26, weight: 700, color: H.COL.cyan, a: c });
        H.txt('② Filter by real distance', 1376, 680, { size: 26, weight: 700, color: H.COL.lime, a: c * eOut(P(lt, s.tDist, s.tDist + 0.4)) });
      }
      const e = eOut(P(lt, s.t7, s.t7 + 0.5)) * out;
      H.card(1350, 330, 510, { tag: 'TOO FINE', title: 'Length 7: 121 × 153 m', lines: [['Nine cells ≈ 360 × 460 m', H.COL.mute], ['Too small → expand further', H.COL.red]], color: H.COL.red, a: e, size: 25 });
    },
  },

  // ───────── 整条链路 ─────────
  flow: {
    mood: 'calm', stage: 'The Full Read Path',
    build(K) {
      const P0 = { cl: [-22, 0, 5], lb: [-10.5, 0, 3], lbs: [1.5, 0, 0], geo: [15, 0, -6.5], det: [15.5, 0, 7] };
      place(K.root, island({ r: 5, seed: 41, deco: true }), ...P0.cl);
      place(K.root, island({ r: 4, seed: 42, deco: false, tiles: true }), ...P0.lb);
      place(K.root, island({ r: 7.5, seed: 43, deco: true, tiles: true }), ...P0.lbs);
      place(K.root, island({ r: 4.6, seed: 44, deco: true }), ...P0.geo);
      place(K.root, island({ r: 4.6, seed: 45, deco: true }), ...P0.det);
      // 手机 + 用户
      const ph = new THREE.Group(); place(K.root, ph, P0.cl[0] + 1.2, Y, P0.cl[2] - 0.8);
      ph.add(mesh(new RoundedBoxGeometry(2.2, 3.8, 0.36, 4, 0.28), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })));
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 3.3), glowMat(0x23335f, 1.0)); scr.position.z = 0.19; ph.add(scr);
      const mapdot = new THREE.Mesh(new THREE.CircleGeometry(0.22, 24), glowMat(PAL.cyan, 2.4)); mapdot.position.set(0, 0.2, 0.2); ph.add(mapdot);
      ph.children.forEach((m) => (m.position.y += 1.9)); ph.rotation.y = 0.35;
      const u = place(K.root, bit({ color: C.user, scale: 1.1 }), P0.cl[0] - 1.6, Y, P0.cl[2] + 0.6);
      const gt = place(K.root, gate({ w: 3.4, h: 3.4, color: PAL.indigo }), ...[P0.lb[0], Y, P0.lb[2]]); gt.g.rotation.y = PI / 2;
      const tw = [[-2.2, -2.2, 6.5], [1.4, -3.2, 7.5], [4.4, -0.8, 6], [0.4, 2.6, 6.8]].map(([x, z, h], i) => place(K.root, tower({ w: 2.4, d: 2.4, h, color: [0x3b3f82, 0x33437e, 0x463a7e, 0x2f3c74][i], seed: 160 + i }), P0.lbs[0] + x, Y, P0.lbs[2] + z));
      const geo = place(K.root, silo({ r: 1.6, h: 3.4, color: PAL.pink }), P0.geo[0], Y, P0.geo[2]);
      const det = place(K.root, silo({ r: 1.6, h: 3.4, color: PAL.indigo }), P0.det[0], Y, P0.det[2]);
      const add = place(K.root, burst({ color: PAL.cyan, n: 24, spread: 2.5, up: 3 }), P0.lbs[0] + 0.4, Y + 1, P0.lbs[2] + 2.6);
      const arc = (a, b, h = 3, y0 = 1.6, y1 = 1.6) => [[a[0], Y + y0, a[2]], [(a[0] + b[0]) / 2, Y + h, (a[2] + b[2]) / 2], [b[0], Y + y1, b[2]]];
      const paths = {
        cl_lb: beam(arc([P0.cl[0] + 1.2, 0, P0.cl[2] - 0.8], P0.lb, 3.5, 3.4, 1.6), { color: PAL.cyan, r: 0.06, k: 1.0 }),
        lb_lbs: beam(arc(P0.lb, [P0.lbs[0] + 1.4, 0, P0.lbs[2] - 3.2], 4, 1.6, 7.8), { color: PAL.cyan, r: 0.06, k: 1.0 }),
        lbs_geo: beam(arc([P0.lbs[0] + 4.4, 0, P0.lbs[2] - 0.8], P0.geo, 5, 6, 4), { color: PAL.pink, r: 0.06, k: 1.0 }),
        lbs_det: beam(arc([P0.lbs[0] + 4.4, 0, P0.lbs[2] - 0.8], P0.det, 5, 6, 4), { color: PAL.indigo, r: 0.06, k: 1.0 }),
      };
      for (const b of Object.values(paths)) K.root.add(b.g);
      const req = packet(PAL.cyan, 0.55); K.root.add(req.g);
      const fan = Array.from({ length: 9 }, () => { const pk = packet(PAL.pink, 0.32); K.root.add(pk.g); return pk; });
      const ids = Array.from({ length: 9 }, () => { const pk = packet(PAL.amber, 0.3); K.root.add(pk.g); return pk; });
      const dq = Array.from({ length: 3 }, () => { const pk = packet(PAL.indigo, 0.36); K.root.add(pk.g); return pk; });
      const dr = Array.from({ length: 3 }, () => { const pk = packet(PAL.lime, 0.36); K.root.add(pk.g); return pk; });
      const res = packet(PAL.lime, 0.6); K.root.add(res.g);
      const L = (t, o = {}) => label(t, { size: 0.62, color: '#e0e1ff', ...o });
      const labs = [
        place(K.root, L('Client'), P0.cl[0], Y - 0.6, P0.cl[2] + 4.0),
        place(K.root, L('Load balancer'), P0.lb[0], Y - 0.6, P0.lb[2] + 3.4),
        place(K.root, L('LBS · read-only · stateless', { border: PAL.cyan }), P0.lbs[0], Y - 0.6, P0.lbs[2] + 6.4),
        place(K.root, L('Geohash Redis', { border: PAL.pink, font: SANS }), P0.geo[0], Y + 5.4, P0.geo[2]),
        place(K.root, L('Business Redis', { border: PAL.indigo }), P0.det[0], Y + 5.4, P0.det[2]),
      ];
      const kv1 = place(K.root, label('cell → business IDs', { size: 0.58, color: '#ffe0f4', bg: 'rgba(60,10,48,0.85)' }), P0.geo[0], Y - 0.4, P0.geo[2] + 3.6);
      const kv2 = place(K.root, label('ID → name · address · reviews', { size: 0.58, color: '#e0e1ff', bg: 'rgba(14,16,60,0.85)' }), P0.det[0], Y - 0.4, P0.det[2] + 3.6);
      const list = place(K.root, label('① 120 m  ② 260 m  ③ 410 m', { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), P0.cl[0] + 1.2, Y + 6.2, P0.cl[2] - 0.8);
      const gps = place(K.root, label('', { size: 0.6, color: '#ffd1d6', bg: 'rgba(14,16,44,0.88)', font: MONO }), P0.cl[0] - 1.6, Y + 2.4, P0.cl[2] + 0.6);
      const tReq = K.say('The client sends'), tLbs = K.say('which routes to the location service', -0.3), tAdd = K.say('just add servers', -0.1), tGeo = K.say('It queries the Geohash Redis', -0.1), tDet = K.say('then pulls details', -0.1), tSort = K.say('sorts by distance', -0.2), tKey = K.say('Cache by Geohash', -0.2), tMove = K.say('take one step', -0.2);
      return { P0, ph, u, gt, tw, geo, det, add, paths, req, fan, ids, dq, dr, res, labs, kv1, kv2, list, gps, tReq, tLbs, tAdd, tGeo, tDet, tSort, tKey, tMove };
    },
    update(s, lt, d, K) {
      const { P0 } = s;
      const tx = keys(lt, [[0, -7], [s.tLbs, -4], [s.tGeo, 1], [s.tSort, -2], [s.tKey, -8], [d, -7]], eIO);
      K.cam.set([tx + 2, 26, 33], [tx, 1.5, 1.5], 40);
      K.fx.dof(0.5, 0.28, 1.6);
      for (const b of Object.values(s.paths)) b.draw(1).flow(lt * 0.8).alpha(0.55);
      const along = (b, k, lift = 0) => { const p = b.at(clamp(k)); p.y += lift; return p; };
      // 请求：客户端 → 负载均衡 → LBS
      const k1 = P(lt, s.tReq + 0.2, s.tReq + 1.6), k2 = P(lt, s.tLbs, s.tLbs + 1.2);
      if (lt < s.tLbs) { s.req.at(along(s.paths.cl_lb, eIO(k1))); s.req.show(k1 > 0 && k1 < 1 ? 1 : 0); } else { s.req.at(along(s.paths.lb_lbs, eIO(k2))); s.req.show(k2 < 1 ? 1 : 0); }
      const gOpen = pulse(lt, s.tReq + 1.2, s.tLbs + 0.6, 0.2); s.gt.open(gOpen * 0.9).lamp(gOpen > 0.4 ? PAL.lime : PAL.indigo);
      s.tw.forEach((t, i) => { t.blink(lt + i * 0.3); t.load(i === 1 ? 0.6 + 0.5 * pulse(lt, s.tLbs + 1.1, s.tSort + 0.5, 0.3) : 0.6); });
      const ad = eBack(P(lt, s.tAdd, s.tAdd + 0.6)); s.tw[3].g.visible = ad > 0.01; s.tw[3].g.scale.set(1, Math.max(0.01, ad), 1); s.add.play(P(lt, s.tAdd, s.tAdd + 1.0));
      // 并行查 Geohash Redis：9 个格子键
      s.fan.forEach((pk, i) => { const t0 = s.tGeo + i * 0.06, k = P(lt, t0, t0 + 1.1), off = (i - 4) * 0.35; const p = along(s.paths.lbs_geo, eIO(k)); p.x += off * 0.3; p.y += off * 0.4; pk.at(p); pk.show(k > 0 && k < 1 ? 1 : 0); });
      s.ids.forEach((pk, i) => { const t0 = s.tGeo + 1.4 + i * 0.06, k = P(lt, t0, t0 + 1.0), off = (i - 4) * 0.35; const p = along(s.paths.lbs_geo, 1 - eIO(k)); p.x += off * 0.3; p.y += off * 0.4; pk.at(p); pk.show(k > 0 && k < 1 ? 1 : 0); });
      s.dq.forEach((pk, i) => { const t0 = s.tDet + i * 0.1, k = P(lt, t0, t0 + 1.0), off = (i - 1) * 0.5; const p = along(s.paths.lbs_det, eIO(k)); p.y += off; pk.at(p); pk.show(k > 0 && k < 1 ? 1 : 0); });
      s.dr.forEach((pk, i) => { const t0 = s.tDet + 1.3 + i * 0.1, k = P(lt, t0, t0 + 1.0), off = (i - 1) * 0.5; const p = along(s.paths.lbs_det, 1 - eIO(k)); p.y += off; pk.at(p); pk.show(k > 0 && k < 1 ? 1 : 0); });
      s.geo.fill(0.55 + 0.25 * pulse(lt, s.tGeo + 1.0, s.tGeo + 1.8, 0.2)); s.det.fill(0.6 + 0.25 * pulse(lt, s.tDet + 0.9, s.tDet + 1.6, 0.2));
      // 结果返回：LBS → 负载均衡 → 客户端
      const k3 = P(lt, s.tSort + 0.3, s.tSort + 1.3), k4 = P(lt, s.tSort + 1.3, s.tSort + 2.5);
      if (lt < s.tSort + 1.3) { s.res.at(along(s.paths.lb_lbs, 1 - eIO(k3))); s.res.show(k3 > 0 && k3 < 1 ? 1 : 0); } else { s.res.at(along(s.paths.cl_lb, 1 - eIO(k4))); s.res.show(k4 < 1 ? 1 : 0); }
      s.list.show(eOut(P(lt, s.tSort + 2.4, s.tSort + 2.9)) * (1 - eIn(P(lt, s.tKey - 0.2, s.tKey + 0.3))));
      s.labs.forEach((l, i) => l.show(eOut(P(lt, 0.4 + i * 0.25, 0.9 + i * 0.25))));
      s.kv1.show(eOut(P(lt, s.tGeo + 1.2, s.tGeo + 1.7))); s.kv2.show(eOut(P(lt, s.tDet + 1.1, s.tDet + 1.6)));
      // 人一动：坐标变了，Geohash 没变（示意）
      const mv = eIO(P(lt, s.tMove, s.tMove + 0.8));
      s.u.at(P0.cl[0] - 1.6 + mv * 0.9, Y + hop(P(lt, s.tMove, s.tMove + 0.8)) * 0.6 + hop((lt * 1.2) % 1) * 0.1, P0.cl[2] + 0.6).face(PI / 2).show(1);
      s.gps.g.position.set(P0.cl[0] - 1.6 + mv * 0.9, Y + 2.4, P0.cl[2] + 0.6);
      s.gps.set(lt < s.tMove + 0.4 ? '37.776720, −122.416730' : '37.776741, −122.416702', lt < s.tMove + 0.4 ? '#cff6ff' : '#ffd1d6'); s.gps.show(eOut(P(lt, s.tKey, s.tKey + 0.4)));
    },
    hud(s, lt, d, H, K) {
      const out = OUT(lt, d), a = eOut(P(lt, s.tKey + 0.2, s.tKey + 0.7)) * out;
      H.card(1330, 600, 530, { tag: 'CACHE KEY', title: 'Key by Geohash', lines: [['GPS: changes with every step → miss', H.COL.red], [`Geohash: same cell (${CODE6}) → hit`, H.COL.lime], ['Coordinates are illustrative', H.COL.mute]], color: H.COL.pink, a, size: 24 });
    },
  },

  // ───────── 首领二：密度不均 → 四叉树 ─────────
  quad: {
    mood: 'boss', stage: 'Boss · Uneven Density',
    build(K) {
      board(K.root, { w: QW, d: QW, kind: 'mixed', seed: 13 });
      const Q = quadData(), pf = pinField(K.root, Q.pts.length);
      const fx = [-1, -0.5, 0, 0.5, 1].map((k) => k * QW / 2);
      const fg = gridLines(K.root, { xs: fx.slice(1, 4), zs: fx.slice(1, 4), x0: -QW / 2, x1: QW / 2, z0: -QW / 2, z1: QW / 2, color: PAL.cyan, k: 1.4 });
      const cellN = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x0 = -QW / 2 + i * 6, z0 = -QW / 2 + j * 6; cellN.push({ i, j, x: x0 + 3, z: z0 + 3, n: Q.pts.filter((p) => p.x >= x0 && p.x < x0 + 6 && p.z >= z0 && p.z < z0 + 6).length }); }
      const maxC = cellN.reduce((a, b) => (b.n > a.n ? b : a));
      const nl = cellN.map((c) => place(K.root, label(String(c.n), { size: c === maxC ? 1.1 : 0.7, color: c === maxC ? '#ffd1d6' : c.n === 0 ? '#8f8cc0' : '#e0e1ff', bg: c === maxC ? 'rgba(80,10,24,0.9)' : 'rgba(14,16,44,0.8)', border: c === maxC ? PAL.red : null, font: MONO }), c.x, BY + 0.8, c.z));
      const hot = cellCol(5.8, 5.8, PAL.red, { fill: 0.2 }); place(K.root, hot, maxC.x, BY + 0.02, maxC.z);
      const tiles = quadTiles(K.root, Q.nodes);
      const tCrowd = K.say('a city cell is packed', -0.2), tQ = K.say('Fight back with a quadtree', -0.1), tSplit = K.say('split it into four', -0.5), tTh = K.say('The book uses one hundred', -0.2), tFine = K.say('Dense areas get fine cells', -0.2), tCoarse = K.say('sparse areas stay one big block', -0.2);
      // 分裂时刻：按深度依次进行
      const byD = {}; for (const n of Q.nodes) if (n.kids) (byD[n.d] ||= []).push(n);
      for (const [dd, arr] of Object.entries(byD)) arr.forEach((n, j) => { n.ts = tSplit + +dd * 0.95 + j * 0.08; });
      for (const n of Q.nodes) { n.ta = n.parent ? n.parent.ts : tQ + 0.2; n.te = n.kids ? n.ts : 1e9; }
      const leaves = Q.nodes.filter((n) => !n.kids);
      return { Q, pf, fg, cellN, maxC, nl, hot, tiles, leaves, tCrowd, tQ, tSplit, tTh, tFine, tCoarse };
    },
    update(s, lt, d, K) {
      const bossOn = lt < s.tFine + 0.4;
      K.fx.mood(0xff2244, 0.5 * (1 - P(lt, s.tFine, s.tFine + 1.5)) + 0.1 * Math.sin(lt * 2) * (bossOn ? 1 : 0));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-6, 4, p), lerp(25, 27, p), lerp(23, 21, p)], [lerp(-1.5, 0.5, p), 0, lerp(0.8, 0.4, p)], 38);
      K.fx.dof(0.5, 0.28, 1.6);
      const q = P(lt, s.tQ - 0.2, s.tQ + 0.4);
      s.fg.set((1 - q) * 0.9);
      const ca = eOut(P(lt, s.tCrowd, s.tCrowd + 0.5)) * (1 - q);
      s.nl.forEach((l) => l.show(ca));
      s.hot.set(0.2 + 1.2 * ca, ca * (0.8 + 0.2 * Math.sin(lt * 8)), PAL.red);
      s.Q.pts.forEach((pt, i) => { const jit = lt > s.tCrowd && lt < s.tQ && Math.abs(pt.x - s.maxC.x) < 3 && Math.abs(pt.z - s.maxC.z) < 3 ? Math.sin(lt * 20 + i) * 0.08 : 0; s.pf.set(i, pt.x + jit, pt.z, { s: eBack(P(lt, 0.2 + rnd(i) * 0.8, 0.6 + rnd(i) * 0.8)) * 0.85, c: C.shop, k: 1.9 }); });
      s.pf.done();
      s.Q.nodes.forEach((n, i) => {
        const t = s.tiles[i], vis = lt >= n.ta && lt < n.te + 0.25;
        if (!vis) { t.set(0, 0, 1, 1, 0); return; }
        const k = eBack(P(lt, n.ta, n.ta + 0.45)), pr = n.parent, cx = n.x0 + n.s / 2, cz = n.z0 + n.s / 2;
        const px = pr ? pr.x0 + pr.s / 2 : cx, pz = pr ? pr.z0 + pr.s / 2 : cz, x = lerp(px, cx, k), z = lerp(pz, cz, k), hs = (n.s / 2 - 0.12) * clamp(k, 0.05, 1.1);
        const fade = n.kids ? 1 - P(lt, n.te, n.te + 0.25) : 1;
        const over = n.count > 4 && !n.kids ? 0 : n.count > 4 ? 1 : 0;
        const col = over ? PAL.red : n.count === 0 ? PAL.indigo : PAL.lime;
        t.set(x - hs, z - hs, x + hs, z + hs, fade * (over ? 0.7 + 0.3 * Math.sin(lt * 9) : 0.95), col, over ? 0.05 : n.count === 0 ? 0.01 : 0.025);
      });
    },
    hud(s, lt, d, H, K) {
      const out = OUT(lt, d), a = eOut(P(lt, s.tQ, s.tQ + 0.5)) * out;
      if (a <= 0) return;
      const x0 = 1340, y0 = 300, w = 520, h = 330;
      H.panel(x0, y0, w, h, { accent: H.COL.lime, a });
      H.txt('QUADTREE', x0 + 24, y0 + 42, { size: 24, weight: 800, color: H.COL.lime, a });
      const tb = eOut(P(lt, s.tTh, s.tTh + 0.4));
      H.txt('Split at: book 100 · here 4 (illus.)', x0 + w - 24, y0 + 42, { size: 18, color: H.COL.mute, align: 'right', a: a * tb });
      // 树：根在上，逐层展开
      const pos = new Map(), X = H.x;
      const place2 = (n, cx) => { pos.set(n, [cx, y0 + 90 + n.d * 46]); if (n.kids) n.kids.forEach((c, i) => place2(c, cx + (i - 1.5) * (w - 60) / 4 / Math.pow(4, n.d) * (n.d === 0 ? 1 : 1.6))); };
      place2(s.Q.root, x0 + w / 2);
      X.save(); X.globalAlpha = a;
      for (const n of s.Q.nodes) {
        if (lt < n.ta) continue; const [x, y] = pos.get(n);
        if (n.parent) { const [px, py] = pos.get(n.parent); X.strokeStyle = 'rgba(160,170,255,0.35)'; X.lineWidth = 1.5; X.beginPath(); X.moveTo(px, py); X.lineTo(x, y); X.stroke(); }
      }
      for (const n of s.Q.nodes) {
        if (lt < n.ta) continue; const [x, y] = pos.get(n), k = eBack(P(lt, n.ta, n.ta + 0.4));
        const col = n.kids ? (lt < n.ts ? H.COL.red : '#8b8dfc') : n.count === 0 ? '#6c6a9e' : H.COL.lime;
        X.fillStyle = col; X.shadowColor = col; X.shadowBlur = 8; X.beginPath(); X.arc(x, y, Math.max(0.5, (n.d < 2 ? 7 : 4.5) * k), 0, 7); X.fill();
      }
      X.restore();
      const leaves = s.leaves.filter((n) => lt >= n.ta).length;
      H.txt(`${leaves} leaves · each ≤ 4 shops`, x0 + 24, y0 + h - 22, { size: 22, color: H.COL.mute, a: a * eOut(P(lt, s.tFine, s.tFine + 0.5)) });
    },
  },

  // ───────── k 近邻 + 运维代价 ─────────
  knn: {
    mood: 'calm', stage: 'Quadtree · K Nearest',
    build(K) {
      board(K.root, { w: QW, d: QW, kind: 'mixed', seed: 13 });
      const Q = quadData(), pf = pinField(K.root, Q.pts.length);
      const leaves = Q.nodes.filter((n) => !n.kids), tiles = leaves.map(() => rectFrame(K.root, PAL.lime, { k: 1.2, t: 0.07, y: BY + 0.05 }));
      const U = { x: -6.4, z: 5.2 }, kN = 3;
      const ds = Q.pts.map((p, i) => ({ i, d: Math.hypot(p.x - U.x, p.z - U.z) })).sort((a, b) => a.d - b.d), near = ds.slice(0, kN), Rf = near[kN - 1].d + 0.4;
      const tLeaf = K.say('First find the leaf', -0.2), tGrow = K.say('Grow the search', -0.3), tDone = K.say('until you have k', 0.2);
      const rOf = (lt) => keys(lt, [[tGrow, 0.6], [tDone, Rf]], eIO);
      const leafD = leaves.map((n) => { const dx = Math.max(n.x0 - U.x, 0, U.x - (n.x0 + n.s)), dz = Math.max(n.z0 - U.z, 0, U.z - (n.z0 + n.s)); return Math.hypot(dx, dz); });
      const u = place(K.root, bit({ color: C.user, scale: 1.1 }), U.x, BY, U.z);
      const rw = place(K.root, wallRing(PAL.cyan, 0.7), U.x, BY, U.z);
      const links = near.map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1), glowMat(PAL.lime, 2.6)); K.root.add(m); return m; });
      const cnt = place(K.root, label('Found 0 / 3', { size: 0.8, color: '#e6ffd6', border: PAL.lime }), U.x, BY + 3.4, U.z - 1.2);
      // 右侧：服务器岛（启动建树）
      const SX = 24, SZ = -2;
      place(K.root, island({ r: 6, seed: 52, deco: true, tiles: true }), SX, 0, SZ);
      const tw = place(K.root, tower({ w: 3, d: 3, h: 7, color: 0x3b3f82, seed: 171 }), SX + 1.5, Y, SZ - 1.8);
      const gt = place(K.root, gate({ w: 3, h: 3, color: PAL.indigo }), SX - 2.2, Y, SZ + 1.6); gt.g.rotation.y = PI / 2;
      const qb = Array.from({ length: 4 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.8 })));
      const prog = place(K.root, label('Building 0%', { size: 0.75, color: '#ffe7b0', border: PAL.amber, font: SANS }), SX + 1.5, Y + 9.6, SZ - 1.8);
      const holoT = new THREE.Group(); place(K.root, holoT, SX + 1.5, Y + 8.3, SZ - 1.8);
      const htiles = leaves.map((n) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(n.s * 0.16 - 0.04, n.s * 0.16 - 0.04), glowMat(PAL.amber, 1.4, { opacity: 0.7, additive: true, side: THREE.DoubleSide })); m.rotation.x = -PI / 2; m.position.set((n.x0 + n.s / 2) * 0.16, 0, (n.z0 + n.s / 2) * 0.16); holoT.add(m); return m; });
      const newPin = pinField(K.root, 1, 1.3);
      const tCost = K.say('The catch', -0.3), tMin = K.say('that takes minutes', -0.4), tNo = K.say("it can't take traffic", -0.3), tUpd = K.say('Updates often mean', -0.2);
      const order = leaves.map((n, i) => i).sort((a, b) => rnd(a * 3.3) - rnd(b * 3.3));
      return { Q, pf, leaves, tiles, U, near, Rf, rOf, leafD, u, rw, links, cnt, SX, SZ, tw, gt, qb, prog, holoT, htiles, newPin, order, tLeaf, tGrow, tDone, tCost, tMin, tNo, tUpd };
    },
    update(s, lt, d, K) {
      const pan = eIO(P(lt, s.tCost - 0.3, s.tCost + 1.4));
      K.cam.set([lerp(-5, 17, pan), lerp(22, 18, pan), lerp(22, 24, pan)], [lerp(-3, 21, pan), lerp(0, 5.2, pan), lerp(2.5, -1.5, pan)], 38);
      K.fx.dof(0.5, 0.28, 1.6);
      const r = lt < s.tGrow ? 0.6 * eOut(P(lt, s.tLeaf, s.tLeaf + 0.5)) : s.rOf(lt), rA = lt > s.tLeaf ? 1 : 0;
      s.rw.set(r, rA * (1 - 0.6 * P(lt, s.tDone + 1, s.tDone + 2)), PAL.cyan);
      const myLeaf = s.leaves.findIndex((n) => s.U.x >= n.x0 && s.U.x < n.x0 + n.s && s.U.z >= n.z0 && s.U.z < n.z0 + n.s);
      const rb = P(lt, s.tUpd + 0.6, s.tUpd + 1.0) > 0 && lt < s.tUpd + 1.8 ? 1 : 0; // 重建闪烁
      s.leaves.forEach((n, i) => {
        const visited = (i === myLeaf && lt > s.tLeaf) || (lt > s.tGrow && s.leafD[i] < r);
        const hs = n.s / 2 - 0.1, cx = n.x0 + n.s / 2, cz = n.z0 + n.s / 2;
        s.tiles[i].set(cx - hs, cz - hs, cx + hs, cz + hs, (visited ? 1 : 0.55) * (1 - 0.7 * rb * (0.5 + 0.5 * Math.sin(lt * 20 + i))), visited ? (i === myLeaf ? PAL.amber : PAL.cyan) : PAL.indigo, visited ? 0.05 : 0.01);
      });
      let found = 0;
      s.Q.pts.forEach((pt, i) => {
        const dd = Math.hypot(pt.x - s.U.x, pt.z - s.U.z), isNear = s.near.some((n) => n.i === i), hit = lt > s.tGrow && dd < r && isNear;
        if (hit) found++;
        s.pf.set(i, pt.x, pt.z, { s: hit ? 1.2 : 0.8, c: hit ? C.ok : C.shop, k: hit ? 2.8 : 1.5, y: 0 });
      });
      s.pf.done();
      s.cnt.set(`Found ${found} / 3`, found >= 3 ? '#e6ffd6' : '#cff6ff'); s.cnt.show(eOut(P(lt, s.tGrow, s.tGrow + 0.4)) * (1 - pan));
      s.near.forEach((n, k) => { const pt = s.Q.pts[n.i], m = s.links[k], a = eOut(P(lt, s.tDone + 0.2 + k * 0.15, s.tDone + 0.6 + k * 0.15)); const dx = pt.x - s.U.x, dz = pt.z - s.U.z, L = Math.hypot(dx, dz); m.visible = a > 0.02; m.scale.z = L * a; m.position.set(s.U.x + dx * a / 2, BY + 0.5, s.U.z + dz * a / 2); m.rotation.y = Math.atan2(dx, dz); });
      s.u.at(s.U.x, BY + hop((lt * 1.1) % 1) * 0.12, s.U.z).face(0.6).show(1);
      // 服务器：启动建树 → 开门；商家更新 → 重建
      const b1 = P(lt, s.tMin - 0.4, s.tNo + 1.4), b2 = P(lt, s.tUpd + 0.8, d - 0.6), building = (lt < s.tNo + 1.4) || (lt > s.tUpd + 0.6 && b2 < 1);
      const pct = lt < s.tUpd + 0.6 ? b1 : b2;
      s.prog.set(lt > s.tUpd + 0.6 && b2 < 1 ? `Rebuild ${Math.round(b2 * 100)}%` : pct >= 1 ? 'Ready ✓' : `Building ${Math.round(pct * 100)}%`, pct >= 1 && !(lt > s.tUpd + 0.6 && b2 < 1) ? '#e6ffd6' : '#ffe7b0');
      s.prog.show(eOut(P(lt, s.tCost, s.tCost + 0.5)));
      const nT = Math.floor(pct * s.htiles.length);
      s.htiles.forEach((m, i) => { m.visible = lt > s.tCost && s.order.indexOf(i) < nT; });
      s.tw.blink(lt); s.tw.load(building ? 0.35 : 1);
      const open = !building && lt > s.tNo + 1.4 ? eOut(P(lt, s.tNo + 1.4, s.tNo + 1.8)) * (lt > s.tUpd + 0.6 ? 1 - P(lt, s.tUpd + 0.6, s.tUpd + 0.9) : 1) : 0;
      s.gt.open(open * 0.9).lamp(open > 0.4 ? PAL.lime : PAL.red);
      s.qb.forEach((b, i) => {
        const tGo = s.tNo + 1.6 + i * 0.35, k = lt - tGo;
        if (k < 0) b.at(s.SX - 5.4 - i * 1.1, Y + hop((lt * 1.4 + i * 0.3) % 1) * 0.15, s.SZ + 1.6).face(PI / 2).tint(PAL.cyan).show(eOut(P(lt, s.tCost + 0.4 + i * 0.1, s.tCost + 0.8 + i * 0.1)));
        else b.at(s.SX - 5.4 + Math.min(k, 1.6) * 4.5, Y + hop((k * 2.4) % 1) * 0.3, s.SZ + 1.6 - P(k, 0.8, 1.6) * 2.5).face(PI / 2).tint(PAL.lime, 0.45).show(1 - P(k, 1.3, 1.7));
      });
      const np = eIn(P(lt, s.tUpd - 0.3, s.tUpd + 0.4)); s.newPin.set(0, 7.5, 7.5, { s: lt > s.tUpd - 0.3 ? 1 : 0, c: PAL.pink, k: 2.6, y: (1 - np) * 6 }); s.newPin.done();
    },
    hud(s, lt, d, H, K) {
      const out = OUT(lt, d), a = eOut(P(lt, s.tCost + 0.6, s.tCost + 1.1)) * out;
      H.card(1330, 560, 530, { tag: 'COST', title: 'Built in memory at boot', lines: [['200M businesses ≈ minutes (sped up)', H.COL.mute], ['No traffic until ready', H.COL.amber], ['Updates often mean a rebuild', H.COL.red]], color: H.COL.amber, a, size: 24 });
      const b = pulse(lt, s.tLeaf, s.tCost, 0.3);
      H.card(1330, 330, 530, { tag: 'K-NEAREST · k = 3 (ILLUS.)', title: 'Not enough? Grow it', lines: [['Visit only leaves it touches', H.COL.mute]], color: H.COL.cyan, a: b, size: 24 });
    },
  },

  // ───────── 装备三：Google S2 ─────────
  s2: {
    mood: 'calm', stage: 'Gear 3 · Google S2',
    build(K) {
      const N = 8, S = 2, half = N * S / 2;
      const idx = []; for (let d = 0; d < N * N; d++) { const [x, y] = d2xy(N, d); idx[y * N + x] = d; }
      const cc = (x, y) => [-half + (x + 0.5) * S, -half + (y + 0.5) * S];
      board(K.root, { w: 16, d: 16, kind: 'plain', seed: 61, draw: (c, W, H) => {
        c.strokeStyle = 'rgba(139,141,252,0.35)'; c.lineWidth = 3; for (let i = 1; i < N; i++) { c.beginPath(); c.moveTo(i * W / N, 0); c.lineTo(i * W / N, H); c.stroke(); c.beginPath(); c.moveTo(0, i * H / N); c.lineTo(W, i * H / N); c.stroke(); }
        c.font = `700 ${Math.round(W / N * 0.26)}px "SF Mono",Menlo,monospace`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(200,205,255,0.5)';
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) c.fillText(String(idx[y * N + x]), (x + 0.5) * W / N, (y + 0.5) * H / N);
      } });
      const pts = Array.from({ length: N * N }, (_, d) => { const [x, y] = d2xy(N, d), [wx, wz] = cc(x, y); return [wx, BY + 0.3, wz]; });
      const curve = beam(pts, { color: PAL.amber, r: 0.08, k: 1.3, dash: 30, segs: 600 }); K.root.add(curve.g);
      const runner = place(K.root, bit({ color: PAL.amber, scale: 0.8 }));
      // 编号相邻 → 空间相邻；空间相邻 → 编号可能差很远
      let far = null; for (let y = 0; y < N; y++) for (let x = 0; x < N - 1; x++) { const a = idx[y * N + x], b = idx[y * N + x + 1], g = Math.abs(a - b); if (!far || g > far.g) far = { g, A: [x, y], B: [x + 1, y], a, b }; }
      const nearP = { A: d2xy(N, 21), B: d2xy(N, 22), a: 21, b: 22 };
      const mk = (xy, col) => { const c = cellCol(S - 0.12, S - 0.12, col, { fill: 0.28, k: 2.6 }); const [x, z] = cc(...xy); place(K.root, c, x, BY + 0.02, z); return c; };
      const nc = [mk(nearP.A, PAL.lime), mk(nearP.B, PAL.lime)], fc = [mk(far.A, PAL.pink), mk(far.B, PAL.pink)];
      const nl = place(K.root, label(`#${nearP.a} and #${nearP.b}: adjacent numbers, adjacent cells`, { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), ...(() => { const [x, z] = cc(...nearP.A); return [x, BY + 2.6, z]; })());
      const fl = place(K.root, label(`#${far.a} and #${far.b}: side by side, ${far.g} apart`, { size: 0.6, color: '#ffe0f4', bg: 'rgba(60,10,48,0.88)', border: PAL.pink }), ...(() => { const [x, z] = cc(...far.A); return [x + 1, BY + 3.0, z]; })());
      // 地理围栏：多边形 + 不同层级的单元覆盖（示意）
      const poly = [[1.1, 0.9], [5.4, 0.5], [7.4, 2.6], [6.8, 6.9], [3.6, 7.5], [0.6, 5.4]];
      const inPoly = (x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
      const cov = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) cov[y * N + x] = inPoly(x + 0.5, y + 0.5);
      const used = new Array(N * N).fill(false), cells = [];
      for (const sz of [4, 2, 1]) for (let y = 0; y < N; y += sz) for (let x = 0; x < N; x += sz) {
        let all = true; for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) if (!cov[(y + j) * N + x + i] || used[(y + j) * N + x + i]) all = false;
        if (!all) continue; for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) used[(y + j) * N + x + i] = true;
        cells.push({ x, y, sz });
      }
      const fence = beam([...poly, poly[0]].map(([x, y]) => [-half + x * S, BY + 0.5, -half + y * S]), { color: PAL.lime, r: 0.09, k: 2.0, closed: false, segs: 300 }); K.root.add(fence.g);
      const ccol = { 4: PAL.indigo, 2: PAL.cyan, 1: PAL.lime };
      const fcells = cells.map((c) => { const col = cellCol(c.sz * S - 0.16, c.sz * S - 0.16, ccol[c.sz], { fill: 0.08, k: 1.25 }); place(K.root, col, -half + (c.x + c.sz / 2) * S, BY + 0.02, -half + (c.y + c.sz / 2) * S); return { col, c }; });
      const fenceL = place(K.root, label('Geofence: big cells inside, small at the edge (illus.)', { size: 0.6, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 0, BY + 5.2, -half - 0.4);
      const tH = K.say('along a Hilbert curve', -0.2), tLine = K.say('on a single line', -0.2), tNear = K.say('Neighboring numbers', -0.2), tFar = K.say('two cells side by side', -0.2), tFence = K.say('S2 can also cover', -0.2), tGF = K.say('great for geofencing', -0.2);
      return { N, S, curve, runner, pts, nc, fc, nl, fl, far, fence, fcells, fenceL, tH, tLine, tNear, tFar, tFence, tGF };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-4, 3, p), lerp(24, 26, p), lerp(20, 17, p)], [lerp(-0.5, 0.5, p), 0, lerp(1.2, 0.6, p)], 38);
      K.fx.dof(0.5, 0.3, 1.5);
      const dp = P(lt, s.tH, s.tLine + 1.2), fz = P(lt, s.tFence - 0.2, s.tFence + 0.6);
      s.curve.draw(eIO(dp)).flow(lt * 0.6).alpha(1 - 0.75 * fz);
      const u = eIO(dp), pt = s.curve.at(Math.max(0.001, u));
      s.runner.at(pt.x, pt.y - 0.25, pt.z).show(dp > 0 && dp < 1 ? 1 : 0);
      const na = eOut(P(lt, s.tNear, s.tNear + 0.5)) * (1 - fz), fa = eOut(P(lt, s.tFar, s.tFar + 0.5)) * (1 - fz);
      s.nc.forEach((c) => c.set(0.2 + na * 1.2, na)); s.fc.forEach((c) => c.set(0.2 + fa * 1.6, fa));
      s.nl.show(na * (1 - P(lt, s.tFar, s.tFar + 0.4) * 0.5)); s.fl.show(fa);
      s.fence.draw(eIO(P(lt, s.tFence, s.tFence + 1.2))).flow(lt * 0.8);
      s.fcells.forEach(({ col, c }, i) => { const t0 = s.tFence + 1.0 + i * 0.12 + (c.sz === 4 ? 0 : c.sz === 2 ? 0.5 : 1.0); const h = eBack(P(lt, t0, t0 + 0.45)); col.set(0.12 + h * (c.sz === 4 ? 0.9 : c.sz === 2 ? 0.6 : 0.35), clamp(h) * 0.8); });
      s.fenceL.show(eOut(P(lt, s.tGF, s.tGF + 0.5)));
    },
    hud(s, lt, d, H, K) {
      const out = OUT(lt, d), a = eOut(P(lt, s.tH, s.tH + 0.5)) * (1 - eIn(P(lt, s.tFence - 0.4, s.tFence)));
      H.card(1340, 300, 520, { tag: 'HILBERT CURVE · 8×8 ILLUS.', title: '2D laid out as a line', lines: [['Numbers 0 → 63 in one stroke', H.COL.mute]], color: H.COL.amber, a, size: 24 });
      const b = eOut(P(lt, s.tGF, s.tGF + 0.5)) * out;
      H.card(1340, 300, 520, { tag: 'GEOFENCE', title: 'Any shape of region', lines: [['Min / max level, max cell count', H.COL.mute], ['Cost: harder to implement', H.COL.amber]], color: H.COL.lime, a: b, size: 24 });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const m = localMap(K.root, 11);
      const rw = place(K.root, wallRing(PAL.lime, 0.8), U6.x, BY, U6.z);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      K.meta.stars[0].at = K.say('Cells:', -0.3); K.meta.stars[1].at = K.say('Neighbors:', -0.3); K.meta.stars[2].at = K.say('Density:', -0.3);
      return { ...m, rw, fw };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(26, 34, p), lerp(22, 30, p), lerp(30, 38, p)], [0, lerp(2, 4, p), 1], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.grid.set(0.8);
      s.cols.forEach((c, i) => { const h = eBack(P(lt, 0.3 + i * 0.1, 0.8 + i * 0.1)); c.set(0.2 + h * 0.8, h * 0.6, PAL.lime); });
      s.rw.set(5, 1, PAL.lime);
      s.pts.forEach((q, i) => { const inC = q.dist <= 5; s.pf.set(i, q.x, q.z, { s: inC ? 1.1 : 0.85, c: inC ? C.ok : C.shop, k: inC ? 2.6 : 1.4, y: inC ? hop((lt * 1.2 + rnd(i)) % 1) * 0.4 : 0 }); });
      s.pf.done();
      s.u.at(U6.x, BY + hop((lt * 1.6) % 1) * 0.5, U6.z).face(lt).show(1);
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 9; f.at(Math.cos(a) * r, 15 + rnd(i + 2) * 8, Math.sin(a) * r - 4).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍 ─────────
scenes.title.cues = (K, s) => [[1.0, 'rise', 0.5]];
scenes.slow.cues = (K, s) => [[s.tR, 'select', 0.6], [s.tBand + 0.4, 'whoosh', 0.5], ...s.pts.filter((q) => q.band).filter((_, i) => i % 3 === 0).map((q) => [q.ts, 'tick', 0.3]), [s.tFew, 'chime', 0.6]];
scenes.encode.cues = (K, s) => [...s.cuts.slice(0, 10).map((c) => [c.t - 0.1, 'clink', 0.5]), ...s.cuts.slice(10).filter((_, i) => i % 3 === 0).map((c) => [c.t, 'tick', 0.35]), ...[0, 1, 2, 3, 4, 5].map((k) => [s.t5 + 0.45 + k * 0.45, 'pop', 0.55])];
scenes.prefix.cues = (K, s) => [[0.9, 'rise', 0.5], [s.T[0].link, 'whoosh', 0.5], [s.T[0].next, 'pop', 0.6], [s.T[1].rise, 'rise', 0.5], [s.T[1].link, 'whoosh', 0.5], [s.T[1].next, 'pop', 0.6], ...s.hl.map((t) => [t + 0.1, 'select', 0.6])];
scenes.boundary.cues = (K, s) => [[s.tStand, 'jump', 0.6], [s.tNb, 'pop', 0.6], [s.tOwn + 0.1, 'rise', 0.5], [s.tMiss, 'deny', 0.8], [s.tMiss + 0.1, 'impact', 0.6]];
scenes.nine.cues = (K, s) => [[s.tFind, 'select', 0.6], [s.tOwn, 'rise', 0.5], ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => [s.tNb + k * 0.14, 'pop', 0.4]), [s.tFetch + 0.2, 'rain', 0.6], [s.tDist + 0.3, 'shield', 0.6], [s.tBack, 'chime', 0.7], [s.t7 + 0.2, 'tick', 0.5], [s.tCover, 'deny', 0.7]];
scenes.flow.cues = (K, s) => [[s.tReq + 0.2, 'packet', 0.5], [s.tLbs, 'pass', 0.5], [s.tAdd, 'pop', 0.6], [s.tGeo, 'packet', 0.6], [s.tGeo + 1.4, 'coin', 0.5], [s.tDet, 'packet', 0.5], [s.tDet + 1.3, 'coin', 0.5], [s.tSort + 0.3, 'whoosh', 0.5], [s.tSort + 2.4, 'chime', 0.6], [s.tMove, 'jump', 0.5]];
scenes.quad.cues = (K, s) => [[s.tCrowd, 'impact', 0.5], [s.tQ, 'shield', 0.5], ...Object.values(s.Q.nodes.filter((n) => n.kids).reduce((m, n) => ((m[n.d] ||= n.ts), m), {})).map((t) => [t, 'clink', 0.6])];
scenes.knn.cues = (K, s) => [[s.tLeaf, 'select', 0.6], [s.tGrow, 'rise', 0.5], ...s.near.map((n, k) => [s.tDone + 0.2 + k * 0.15, 'pass', 0.5]), [s.tNo + 1.4, 'lock', 0.6], [s.tUpd + 0.4, 'drop', 0.6], [s.tUpd + 0.7, 'reset', 0.6]];
scenes.s2.cues = (K, s) => [[s.tH, 'whoosh', 0.5], [s.tNear, 'chime', 0.5], [s.tFar, 'deny', 0.5], [s.tFence, 'rise', 0.5], [s.tFence + 1.0, 'pop', 0.5], [s.tFence + 1.5, 'pop', 0.5], [s.tFence + 2.0, 'pop', 0.5]];
