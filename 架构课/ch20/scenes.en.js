// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 20 课 · 为查询建索引「先看怎么查，再定怎么摆」
// 复用：闯关动画 ch16（slow / encode / prefix / boundary / nine / quad + knn / end）、ch13（trie / type 的前缀树与搜索框，改成岛上的六角柱）；
// title / index / prefix 的索引货架 / cost / choose 为新做。
import { THREE, PAL, V, island, bit, label, beam, burst, coin, silo, halo, mesh, mat, glowMat, setGlow, place, lamp, canvasTex, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, tag, restyle, arc, camK, packet, slab, chip, bracket } from '../lib/props.js';

export const meta = {
  no: 20, title: 'Indexing for Queries', en: 'Indexing for Queries', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Decide the query, then the layout',
  objectives: ['Turn a 2D map into one dimension', 'Miss no shop at the border', 'Match the index to the query'],
  stars: [{ word: 'Query first', sub: 'Keep what you need side by side' }, { word: 'Cells pick candidates', sub: 'Add neighbors, filter by distance' }, { word: 'An index is a copy', sub: 'Fast reads, writes maintain it' }],
  events: [
    { type: 'point', text: 'A sorted index', at: ['index', 'the power of an index', 0] },
    { type: 'warn', text: 'Band scan: reads too much', at: ['slow', 'yet you read a huge strip', -0.2] },
    { type: 'point', text: 'Geohash', at: ['prefix', 'The clever part is the prefix', 0.2] },
    { type: 'objective', idx: 0, at: ['prefix', 'vEnd', 0.1] },
    { type: 'problem', text: 'Cell borders', at: ['boundary', 'The trouble is at the cell borders', -0.1] },
    { type: 'solved', text: 'Your cell plus eight neighbors', at: ['nine', 'is back', 0.1] },
    { type: 'objective', idx: 1, at: ['nine', 'But don\'t make the cells too small', -0.2] },
    { type: 'point', text: 'Quadtree', at: ['quad', 'a sparse area stays one block', 0.2] },
    { type: 'point', text: 'Trie', at: ['trie', 'Just take them', 0.3] },
    { type: 'warn', text: 'Until the rebuild, it is stale', at: ['cost', 'always a little behind the main data', -0.2] },
    { type: 'objective', idx: 2, at: ['choose', 'vEnd', 0.1] },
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
const UL = 37.77672, UO = -122.41673; // 原文例子：纬度 37.776720，经度 -122.416730
const CODE6 = ghEnc(UL, UO, 6); // 9q8yym
// 局部地图：1 单位 = 100 米。长度 6 的格子约 966 × 611 米；用户在格内 (0.357, 0.958)，离南边格线约 26 米
const L6 = { w: 9.66, d: 6.11 }, U6 = { x: -L6.w / 2 + 0.357 * L6.w, z: -L6.d / 2 + 0.958 * L6.d };
const NB = [[-1, -1, '9q8yyn'], [0, -1, '9q8yyq'], [1, -1, '9q8yyw'], [-1, 0, '9q8yyj'], [0, 0, '9q8yym'], [1, 0, '9q8yyt'], [-1, 1, '9q8yyh'], [0, 1, '9q8yyk'], [1, 1, '9q8yys']]; // [列, 行(南为正), 编码]

// ───────── 地图类道具（来自闯关动画 ch16） ─────────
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

// 局部地图（长度 6 的九格附近）：边界 / 九格 / 通关 三个场景共用
function localMap(root, seed = 11) {
  const bd = board(root, { w: 34, d: 24, kind: 'city', seed });
  const pts = [];
  for (let i = 0; pts.length < 72; i++) {
    const x = -16 + rnd(i * 7.1 + seed) * 32, z = -11 + rnd(i * 13.3 + seed * 3) * 22;
    if (Math.hypot(x - U6.x, z - U6.z) < 1.1 || Math.hypot(x + 0.2, z - 3.8) < 1.5 || Math.abs(z - L6.d / 2) < 0.25 || Math.abs(Math.abs(x) - L6.w / 2) < 0.25) continue;
    pts.push({ x, z });
  }
  pts.push({ x: -0.2, z: 3.8, B: true }); // 隔壁那家店（示意）：在南边格子里，离用户约 150 米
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
// ───────── 本课新道具 ─────────
/** 编码卡：前 split 个字符（共享前缀）用琥珀色，其余白色 */
function codeChip(code, split, w = 2.7, d = 1.0) {
  const s = slab(w, d, PAL.indigo, 0.3);
  const t = canvasTex(Math.round(w * 160), Math.round(d * 160), (x, W, H) => {
    x.fillStyle = '#14163a'; x.fillRect(0, 0, W, H); x.font = `700 ${Math.round(H * 0.5)}px ${MONO}`; x.textBaseline = 'middle';
    const a = code.slice(0, split), b = code.slice(split), wa = x.measureText(a).width, tw = x.measureText(code).width, x0 = (W - tw) / 2;
    x.fillStyle = '#ffc04d'; x.fillText(a, x0, H / 2 + 4); x.fillStyle = '#f4f1ff'; x.fillText(b, x0 + wa, H / 2 + 4);
  });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.25, d - 0.2), new THREE.MeshBasicMaterial({ map: t, toneMapped: false, transparent: true }));
  p.rotation.x = -PI / 2; p.position.y = 0.33; s.g.add(p); return s;
}

// 前缀树（示意数据，同第三课）：岛面上一层层升高的六角柱，层数 = 前缀长度
const WORDS = { tree: 10, true: 35, try: 29, toy: 14, win: 50, wish: 25 };
const NODES = [['', null, 1], ['t', '', -4], ['w', '', 7], ['tr', 't', -7.5], ['to', 't', -0.5], ['wi', 'w', 7],
  ['tre', 'tr', -11], ['tru', 'tr', -7.5], ['try', 'tr', -4], ['toy', 'to', -0.5], ['win', 'wi', 4.5], ['wis', 'wi', 8.5],
  ['tree', 'tre', -11], ['true', 'tru', -7.5], ['wish', 'wis', 8.5]];
const TX0 = -13, TDX = 6.3;
const topk = (p, k = 3) => Object.entries(WORDS).filter(([w]) => w.startsWith(p)).sort((a, b) => b[1] - a[1]).slice(0, k);
const topS = (p) => topk(p).map(([w, f]) => `${w} ${f}`).join(' · ');
function makeTree(parent, { labels = true, s = 1, at = [0, 0, 0] } = {}) {
  const g = new THREE.Group(); g.position.set(...at); g.scale.setScalar(s); parent.add(g);
  const N = {}, list = [], body = mat(0x2f4f86, { rough: 0.5, clearcoat: 0.6, flat: true });
  NODES.forEach(([p, par, z], i) => {
    const d = p.length, h = 0.7 + 0.5 * d, r = p === '' ? 1.6 : 1.2, pos = V(TX0 + TDX * d, h, z);
    const ng = new THREE.Group(); ng.position.set(pos.x, 0, z); g.add(ng);
    const col = mesh(new THREE.CylinderGeometry(r * 0.94, r, h, 6), body); col.position.y = h / 2; ng.add(col);
    const pm = glowMat(PAL.cyan, 0.5); const plate = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r * 0.7, 0.04, 6), pm); plate.position.y = h + 0.01; ng.add(plate);
    const rm = glowMat(PAL.cyan, 1.3); const rg = new THREE.Group(); rg.rotation.y = PI / 6; rg.position.y = h; ng.add(rg);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.95, 0.06, 6, 6), rm); rim.rotation.x = PI / 2; rg.add(rim);
    const n = { p, par, d, pos, h, i, g: ng, word: WORDS[p], glow(c, k) { setGlow(rm, c, k); setGlow(pm, c, 0.2 + k * 0.2); }, show(k) { ng.visible = k > 0.01; ng.scale.set(1, Math.max(0.001, k), 1); } };
    if (par != null) {
      const a = N[par].pos, b = pos;
      n.edge = beam([[a.x + 0.8, a.y + 0.1, a.z], [(a.x + b.x) / 2, (a.y + b.y) / 2 + 0.9, (a.z + b.z) / 2], [b.x - 0.8, b.y + 0.1, b.z]], { color: PAL.cyan, r: 0.07, k: 1.4, dash: 6, segs: 60 });
      g.add(n.edge.g);
    }
    if (labels) { n.lab = label(p === '' ? 'root' : p, { size: 0.62, color: '#dff8ff', font: p === '' ? SANS : MONO }); n.lab.g.position.set(pos.x, h + 1.15, z); g.add(n.lab.g); }
    N[p] = n; list.push(n);
  });
  return { g, N, list };
}
function treeFrame(T, lt, { show = () => 1, glow = () => [PAL.cyan, 1.2], edge = () => 1, ec = () => [PAL.cyan, 1.4], lab = () => 1, text = (n) => n.p || 'root' } = {}) {
  for (const n of T.list) {
    const k = show(n); n.show(k); const [c, g] = glow(n); n.glow(c, g);
    if (n.edge) { const [c2, k2] = ec(n); n.edge.color(c2, k2).draw(edge(n)).flow(lt * 0.6); }
    if (n.lab) n.lab.set(text(n)).show(k > 0.5 ? lab(n) : 0);
  }
}
/** 游标沿路径一步步走（树的局部坐标） */
function walkPos(T, path, times, lt, dur = 0.55) {
  let i = 0; while (i < times.length && lt >= times[i]) i++;
  const top = (n) => V(n.pos.x, n.pos.y + 0.05, n.pos.z);
  if (i === 0) return { p: top(T.N[path[0]]), moving: false, at: 0 };
  const k = P(lt, times[i - 1], times[i - 1] + dur), child = T.N[path[i]];
  if (k >= 1) return { p: top(child), moving: false, at: i };
  const q = child.edge.at(k); q.y += hop(k) * 0.8; return { p: q, moving: true, at: i - 1 };
}
/** 搜索框 + 下拉建议（来自闯关动画 ch13）：sugg = [[词, 次数], ...] */
function searchBox(H, x0, y0, w, text, sugg, { a = 1, sa = 1, lt = 0, note = null } = {}) {
  if (a <= 0.003) return 0;
  const rows = sugg.length, h = 86 + (rows ? rows * 50 + 12 : 0) + (note ? 44 : 0);
  H.panel(x0, y0, w, h, { accent: H.COL.cyan, a });
  const X = H.x; X.save(); X.globalAlpha *= a;
  X.fillStyle = 'rgba(255,255,255,0.07)'; X.fillRect(x0 + 18, y0 + 16, w - 36, 54);
  X.strokeStyle = 'rgba(62,232,255,0.7)'; X.lineWidth = 2; X.strokeRect(x0 + 18, y0 + 16, w - 36, 54);
  X.lineWidth = 3; X.beginPath(); X.arc(x0 + 46, y0 + 40, 9, 0, 7); X.stroke(); X.beginPath(); X.moveTo(x0 + 53, y0 + 48); X.lineTo(x0 + 61, y0 + 56); X.stroke();
  X.restore();
  const tw = H.txt(text, x0 + 76, y0 + 54, { size: 30, weight: 700, f: H.MONO, a });
  if (lt % 1 < 0.55) { X.save(); X.globalAlpha *= a; X.fillStyle = H.COL.cyan; X.fillRect(x0 + 80 + tw, y0 + 26, 3, 34); X.restore(); }
  sugg.forEach(([wd, f], i) => {
    const yy = y0 + 86 + 12 + i * 50 + 24, aa = a * sa, pre = wd.startsWith(text) ? text : '';
    const pw = H.txt(pre, x0 + 42, yy, { size: 27, weight: 800, f: H.MONO, color: H.COL.cyan, a: aa });
    H.txt(wd.slice(pre.length), x0 + 42 + pw, yy, { size: 27, weight: 500, f: H.MONO, a: aa });
    H.txt(String(f), x0 + w - 30, yy, { size: 22, f: H.MONO, color: H.COL.mute, align: 'right', a: aa });
  });
  if (note) H.txt(note, x0 + 24, y0 + h - 18, { size: 22, color: H.COL.mute, a });
  return h;
}
/** 缩小版四叉树地图：把叶子和图钉按 s 缩放摆到 (cx, cz)。set(i, a, color) 控制第 i 片叶子 */
function miniQuad(root, cx, cz, y, s) {
  const Q = quadData(), leaves = Q.nodes.filter((n) => !n.kids);
  const base = mesh(new RoundedBoxGeometry(QW * s + 0.4, 0.3, QW * s + 0.4, 3, 0.1), mat(0x1b2146, { rough: 0.7 })); base.position.set(cx, y + 0.15, cz); root.add(base);
  const tiles = leaves.map(() => rectFrame(root, PAL.lime, { k: 1.1, t: 0.05, y: y + 0.36 }));
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 8, 6), glowMat(PAL.amber, 1.5), Q.pts.length), M = new THREE.Matrix4();
  Q.pts.forEach((p, i) => { M.makeTranslation(cx + p.x * s, y + 0.46, cz + p.z * s); dots.setMatrixAt(i, M); }); dots.frustumCulled = false; root.add(dots);
  return { n: leaves.length, set(i, a, c = PAL.lime, fa = 0.03) { const n = leaves[i], g = 0.05; tiles[i].set(cx + n.x0 * s + g, cz + n.z0 * s + g, cx + (n.x0 + n.s) * s - g, cz + (n.z0 + n.s) * s - g, a, c, fa); } };
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      board(K.root, { w: 30, d: 20, kind: 'city', seed: 3 });
      const COLS = [PAL.amber, PAL.cyan, PAL.pink, PAL.lime], raw = scatter(120, 30, 20, 3);
      const ix = [0, 0, 0, 0];
      // 同一批图钉，两种摆法：先散在地图上，再按颜色排成一列列
      const pts = raw.map((q, i) => { const c = Math.floor(rnd(i * 5.3 + 2) * 4), j = ix[c]++; return { ...q, c, col: COLS[c], j }; });
      pts.forEach((q) => { q.sx = -12.4 + q.c * 7.2 + (q.j % 4) * 1.55; q.sz = -8.4 + Math.floor(q.j / 4) * 1.75; });
      const pf = pinField(K.root, pts.length), u = place(K.root, bit({ color: C.user, scale: 1.4 }));
      const fr = rectFrame(K.root, PAL.lime, { k: 1.8 });
      return { pts, pf, u, fr, n: ix, tS: K.say('arrange it differently', -0.2), tF: K.say('then decide how to arrange', -0.2) };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-30, -22, p), lerp(30, 21, p), lerp(38, 31, p)], [lerp(-8.5, -7, p), 3.2, lerp(0, -1, p)], 33);
      K.fx.dof(0.5, 0.2, 2.4);
      s.pts.forEach((q, i) => {
        const t0 = s.tS + (q.c * 0.3 + q.j * 0.025), k = eIO(P(lt, t0, t0 + 0.9)), on = q.c === 2 ? P(lt, s.tF, s.tF + 0.4) : 0;
        s.pf.set(i, lerp(q.x, q.sx, k), lerp(q.z, q.sz, k), { s: eBack(P(lt, 0.3 + rnd(i) * 2, 0.7 + rnd(i) * 2)) * (1 + on * 0.2), c: q.col, k: (q.c === 1 ? 1.0 : 1.4) + on * 0.8, y: hop(k) * 2.2 + on * 0.2 });
      });
      s.pf.done();
      const rows = Math.ceil(s.n[2] / 4);
      s.fr.set(-12.4 + 14.4 - 0.9, -9.4, -12.4 + 14.4 + 4.65 + 0.9, -8.4 + (rows - 1) * 1.75 + 0.9, inn(lt, s.tF), PAL.pink, 0.08);
      s.u.at(2 + 2.3, BY + hop((lt * 1.1) % 1) * 0.2, 8.6).face(-0.3).show(eBack(P(lt, 0.6, 1.1)));
    },
  },

  // ───────── 索引为什么快：排好序，跳过去，读一小段 ─────────
  index: {
    mood: 'calm', stage: 'Why it works · Indexes are fast', portrait: { view: { w: 1040 } },
    build(K) {
      const R = K.root; board(R, { w: 32, d: 15, kind: 'plain', seed: 9 });
      const VALS = [3.9, 4.7, 3.2, 4.1, 4.5, 3.6, 4.8, 3.0, 4.3, 4.6, 3.4, 4.0, 3.8, 4.2], X = (i) => -13.65 + i * 2.1, ZT = -4.0, ZI = 3.0;
      const ord = VALS.map((v, i) => i).sort((a, b) => VALS[a] - VALS[b]);
      const cards = VALS.map((v, i) => ({ v, i, rank: ord.indexOf(i), hit: v >= 4.5, t: place(R, chip(v.toFixed(1), PAL.indigo, 1.85, 1.25), X(i), BY, ZT), x: place(R, chip(v.toFixed(1), PAL.cyan, 1.85, 1.25)) }));
      const pf = pinField(R, VALS.length), run = place(R, bit({ color: C.user, scale: 1.15 }));
      const br = bracket(ZI - 1.05, ZI + 1.05, PAL.lime); place(R, br);
      const links = cards.filter((c) => c.hit).map((c) => { const bm = beam([[X(c.rank), BY + 0.5, ZI - 0.7], [(X(c.rank) + X(c.i)) / 2, BY + 2.2, (ZI + ZT) / 2], [X(c.i), BY + 0.5, ZT + 0.7]], { color: PAL.lime, r: 0.05, k: 1.3, dash: 10, segs: 60 }); R.add(bm.g); return { bm, c }; });
      const L = { tab: tag(R, 'Shop table · unsorted', 'name', 0.62, X(6.5), BY + 2.9, ZT - 1.4), idx: tag(R, 'Rating index · sorted', 'info', 0.62, X(1.6), BY + 0.5, ZI + 2.0), cnt: tag(R, '', 'info', 0.72), hit: tag(R, '≥ 4.5 side by side', 'ok', 0.66, X(11.5), BY + 0.5, ZI + 2.0) };
      const T = { tab: K.say('piled in a table'), want: K.say('You want every shop rated'), scan: K.say('you read from the first row'), build: K.say('Now build an index'), adj: K.say('The shops you want sit next to', -0.1), jump: K.say('Jump to the start', -0.3), read: K.say('read a short run', -0.1), pow: K.say('the power of an index', -0.2) };
      const s0 = T.want + 0.2, s1 = T.build - 0.5; cards.forEach((c) => { c.tr = lerp(s0, s1, (c.i + 0.5) / 14); c.tb = T.build + 0.2 + c.rank * 0.1; c.ti = T.read + 0.1 + (c.rank - 10) * 0.4; });
      return { X, ZT, ZI, cards, pf, run, br, links, L, T, s0, s1 };
    },
    update(s, lt, d, K) {
      const { T, X, ZT, ZI } = s, cam = camK(lt, [[0, [-1.5, 14, 17.5], [-0.6, 1, -4.8]], [T.build - 0.3, [0.5, 14, 17.5], [0.2, 1, -4.6]], [T.build + 1.8, [0.5, 21, 20.5], [0.6, 0, -0.6]], [d, [1, 21, 20], [0.8, 0, -0.5]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.3, 1.6);
      const second = lt > T.build; let n1 = 0, n2 = 0;
      s.cards.forEach((c) => {
        const a = eBack(P(lt, 0.3 + c.i * 0.07, 0.7 + c.i * 0.07)), read = lt > c.tr; if (read) n1++;
        const dim = second ? 0.5 : 1, back = c.hit && lt > c.ti + 0.3;
        c.t.show(a).color(back || (read && c.hit && !second) ? PAL.lime : read && !second ? PAL.cyan : PAL.indigo, back ? 1.3 : (read ? 1.2 : 1.0) * dim);
        s.pf.set(c.i, X(c.i), ZT - 1.25, { s: a * 0.9, c: back || (read && c.hit && !second) ? C.ok : C.shop, k: back ? 2.6 : read && !second ? 1.9 : 1.2, y: hop(P(lt, c.tr, c.tr + 0.35)) * 0.6 + (back ? hop(P(lt, c.ti + 0.3, c.ti + 0.75)) * 0.8 : 0) });
        // 复制一份，落到排好序的位置
        const k = eIO(P(lt, c.tb, c.tb + 0.8)), ri = c.hit && lt > c.ti; if (ri) n2++;
        c.x.show(lt > c.tb ? 1 : 0).color(ri ? PAL.lime : PAL.cyan, ri ? 1.0 : c.hit ? 1.0 : 0.8);
        const q = arc([X(c.i), BY + 0.1, ZT], [X(c.rank), BY, ZI], k, 2.6); c.x.g.position.set(q[0], q[1] + (ri ? hop(P(lt, c.ti, c.ti + 0.35)) * 0.5 : 0), q[2]);
      });
      s.pf.done();
      s.links.forEach(({ bm, c }) => bm.draw(eOut(P(lt, c.ti + 0.1, c.ti + 0.6))).flow(lt * 1.2));
      s.br.set(X(10) - 1.05, X(13) + 1.05, BY + 0.08).color(PAL.lime, 0.9 + 0.5 * pulse(lt, T.pow, T.pow + 3, 0.4) * (0.5 + 0.5 * Math.sin(lt * 6))).show(inn(lt, T.adj));
      // 读的人：先从头跑到尾，再直接跳到起点、读四条就停
      const hopB = (t) => hop((t * 2.4) % 1) * 0.35, zr = ZT + 1.9, zi = ZI - 2.0; let x, y = BY, z, f = PI / 2;
      if (lt < s.s0) { x = X(0) - 1.6; z = zr; y += hopB(lt * 0.5); }
      else if (lt < s.s1) { x = lerp(X(0) - 1, X(13) + 0.6, P(lt, s.s0, s.s1)); z = zr; y += hopB(lt); }
      else if (lt < T.jump) { const k = eIO(P(lt, s.s1 + 0.1, s.s1 + 1.6)); x = lerp(X(13) + 0.6, X(0) - 1.2, k); z = lerp(zr, zi, k); y += hop(k) * 1.2; f = k > 0 && k < 1 ? -PI / 2 : 0; }
      else if (lt < T.read) { const k = eIO(P(lt, T.jump, T.read - 0.1)); [x, y, z] = arc([X(0) - 1.2, BY, zi], [X(10), BY, zi], k, 4); }
      else { const k = clamp((lt - T.read - 0.1) / 0.4, 0, 3); x = X(10 + k); z = zi; y += k < 3 ? hopB(lt) : hop((lt * 1.1) % 1) * 0.12; f = k < 3 ? PI / 2 : 0; }
      s.run.at(x, y, z).face(f).tint(lt > T.read + 1.6 ? PAL.lime : PAL.cyan).show(inn(lt, 0.8));
      s.L.cnt.g.position.set(clamp(x, -12, 12.5), y + 2.0, z);
      s.L.cnt.set(lt < T.build + 0.3 ? `Scanned ${n1} rows` : `Read ${n2} rows`, lt > T.read ? '#e6ffd6' : lt > s.s1 ? '#ffb3bd' : '#cff6ff').show((lt < T.build + 0.6 ? inn(lt, s.s0) * (1 - P(lt, T.build + 0.2, T.build + 0.6)) : inn(lt, T.read)));
      s.L.tab.show(inn(lt, T.tab - 0.3)); s.L.idx.show(inn(lt, T.build + 0.9)); s.L.hit.show(inn(lt, T.adj + 0.2));
    },
    hud(s, lt, d, H) {
      const a = inn(lt, s.T.pow + 0.4) * fadeOut(lt, d); if (a <= 0) return;
      H.card(560, 700, 480, { tag: 'SORTED · 14 rows (example)', title: 'From 14 rows to 4', lines: [['No index: scan all 14', H.COL.red], ['With index: read only 4', H.COL.lime]], color: H.COL.lime, a, size: 25 });
    },
  },

  // ───────── 附近的店：两个范围，普通索引只顺一个维度 ─────────
  slow: {
    mood: 'calm', stage: 'New question · Shops nearby',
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
      const res = place(K.root, label('Only 0 in the circle', { size: 0.8, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), U.x, BY + 3.2, U.z - R - 0.6);
      const tR = K.say('You set a range'), tBand = K.say('Sorted by latitude', 0.3), tLon = K.say('then check longitude', -0.2), tFew = K.say('Only a few shops are in the circle', -0.3);
      const sx = (x) => tBand + 0.4 + ((x + 16) / 32) * 3.0;
      for (const q of pts) { q.band = Math.abs(q.z - U.z) <= R; q.box = q.band && Math.abs(q.x - U.x) <= R; q.inC = Math.hypot(q.x - U.x, q.z - U.z) <= R; q.ts = sx(q.x); q.tl = tLon + 0.3 + Math.abs(q.x - U.x) / 16 * 1.4; }
      const nBand = pts.filter((q) => q.band).length, nIn = pts.filter((q) => q.inC).length;
      res.set(`Only ${nIn} in the circle`);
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
      const out = fadeOut(lt, d), a = eOut(P(lt, s.tR, s.tR + 0.5)) * (1 - eIn(P(lt, s.tFew - 0.6, s.tFew - 0.1)));
      H.card(1330, 300, 530, { tag: 'TWO RANGES · sketch', title: 'A range on each axis', lines: [['WHERE lat BETWEEN my_lat ± r', H.COL.cyan], ['AND lng BETWEEN my_lng ± r', H.COL.amber]], color: H.COL.cyan, a: a * out, size: 24 });
      const b = eOut(P(lt, K.say('an ordinary index', -0.2), K.say('an ordinary index', 0.4))) * (1 - eIn(P(lt, s.tFew - 0.6, s.tFew - 0.1)));
      H.card(1330, 500, 530, { tag: 'INDEX', title: 'One dimension at a time', lines: [['Latitude first → a whole band', H.COL.mute]], color: H.COL.indigo, a: b * out, size: 24 });
      const c = eOut(P(lt, s.tFew + 0.6, s.tFew + 1.2)) * out;
      if (c > 0) { H.panel(1330, 330, 530, 170, { accent: H.COL.red, a: c }); H.txt(`Read ${s.nBand} shops`, 1360, 400, { size: 44, weight: 800, color: H.COL.red, a: c }); H.txt(`Only ${s.nIn} were needed (example)`, 1360, 456, { size: 26, color: H.COL.mute, a: c }); }
    },
  },

  // ───────── 二维变一维：Geohash 逐位二分 ─────────
  encode: {
    mood: 'action', stage: 'How · Geohash', portrait: { view: { w: 1140 } },
    build(K) {
      board(K.root, { w: 24, d: 12, kind: 'world', seed: 7, r: 15, tint: 0xb4c0f4 });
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
      const tLon = K.say('Cut longitude into left and right'), tLat = K.say('Cut latitude into top and bottom'), tAlt = K.say('Keep alternating'), t5 = K.say('Every five bits', -0.2), tCode = K.say('is nine, Q', -0.3);
      cuts.forEach((c, i) => { c.t = i === 0 ? tLon + 0.5 : i === 1 ? tLat + 0.5 : i < 10 ? tAlt - 0.6 + (i - 2) * 0.5 : tAlt - 0.6 + 8 * 0.5 + (i - 10) * 0.09; });
      const region = rectFrame(K.root, PAL.amber, { k: 1.25, t: 0.07, y: BY + 0.06 });
      const dims = cuts.slice(0, 12).map((c, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x050616, transparent: true, opacity: 0.5, depthWrite: false })); m.rotation.x = -PI / 2; const [l0, l1, a0, a1] = c.dis; m.scale.set(Math.abs(X(l1) - X(l0)), Math.abs(Z(a0) - Z(a1)), 1); m.position.set((X(l0) + X(l1)) / 2, BY + 0.02 + i * 0.002, (Z(a0) + Z(a1)) / 2); K.root.add(m); return m; });
      const laser = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat(PAL.cyan, 1.6, { opacity: 0.5, additive: true, side: THREE.DoubleSide })); K.root.add(laser);
      const laserE = new THREE.Mesh(new THREE.BoxGeometry(1, 0.08, 0.08), glowMat(PAL.cyan, 3)); K.root.add(laserE);
      const pin = pinField(K.root, 1, 1.2);
      const pl = place(K.root, label('User\'s position', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)', border: PAL.amber }), X(UO), BY + 2.4, Z(UL));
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
      K.cam.set([lerp(cp[0], 0, fin), lerp(cp[1], 16, fin), lerp(cp[2], 15, fin)], [lerp(ct[0], 0, fin), lerp(ct[1], 2.6, fin), lerp(ct[2], -5.4, fin)], 40);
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
      const out = fadeOut(lt, d);
      const n = s.cuts.filter((c) => lt >= c.t).length, a = eOut(P(lt, s.cuts[0].t - 0.2, s.cuts[0].t + 0.2)) * (1 - eIn(P(lt, s.t5 - 0.8, s.t5 - 0.3)));
      if (a > 0 && n > 0) {
        const c = s.cuts[Math.min(n, 30) - 1], col = c.dim === 'lon' ? H.COL.cyan : H.COL.pink;
        H.panel(1380, 300, 480, 196, { accent: col, a });
        H.txt(`Bit ${Math.min(n, 30)}`, 1406, 350, { size: 30, weight: 800, color: col, a, f: H.MONO });
        H.txt(c.dim === 'lon' ? 'Longitude · left / right' : 'Latitude · top / bottom', 1560, 350, { size: 26, weight: 700, a });
        H.txt(c.dim === 'lon' ? (c.b ? 'Right half → 1' : 'Left half → 0') : (c.b ? 'Top half → 1' : 'Bottom half → 0'), 1406, 410, { size: 30, weight: 700, a });
        H.txt('Longitude cyan · latitude pink', 1406, 462, { size: 22, color: H.COL.mute, a });
      }
      const b = eOut(P(lt, s.t5, s.t5 + 0.5)) * out;
      H.card(1380, 560, 480, { tag: 'BASE32', title: '5 bits → 1 character', lines: [['32 = 2 to the power of 5', H.COL.mute]], color: H.COL.amber, a: b * (1 - eIn(P(lt, s.tCode + 0.6, s.tCode + 1.0))), size: 24 });
      const c = eOut(P(lt, s.tCode + 0.8, s.tCode + 1.3)) * out;
      if (c > 0) { H.panel(1380, 560, 480, 150, { accent: H.COL.amber, a: c }); H.txt('37.77672, −122.41673', 1406, 610, { size: 26, color: H.COL.mute, f: H.MONO, a: c }); H.txt(CODE6, 1406, 680, { size: 60, weight: 800, color: H.COL.amber, f: H.MONO, a: c, glow: 18 }); }
    },
  },

  // ───────── 前缀越长格子越小；同格的店在索引里挨在一起 ─────────
  prefix: {
    mood: 'action', stage: 'Key idea · A prefix is a cell',
    build(K) {
      // 三块地图板：长度 4（8 列 × 4 行子格）→ 长度 5（4 列 × 8 行）→ 长度 6
      const defs = [
        { code: CODE6.slice(0, 4), w: 9.6, d: 6.1, cols: 8, rows: 4, pos: [-13.5, 0, 3.5], size: 'about 31 × 20 km' },
        { code: CODE6.slice(0, 5), w: 5.6, d: 7.1, cols: 4, rows: 8, pos: [0, 0, 0], size: 'about 3.9 × 4.9 km' },
        { code: CODE6, w: 9.6, d: 6.1, cols: 1, rows: 1, pos: [13.5, 0, -3.5], size: 'about 970 × 610 m' },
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
        const sl = place(K.root, label(`${df.code.length} chars · ${df.size}`, { size: 0.62, color: '#dcdaff', bg: 'rgba(14,16,44,0.8)' }), df.pos[0], BY - 0.5, df.pos[2] + df.d / 2 + 1.6);
        const cx = df.pos[0] - df.w / 2 + (col + 0.5) * cw, cz = df.pos[2] - df.d / 2 + (row + 0.5) * ch;
        return { g, df, cc, cl, tl, sl, cx, cz, bd };
      });
      const links = [0, 1].map((k) => { const a = plates[k], b = plates[k + 1]; const bm = beam([[a.cx, BY + 1.6, a.cz], [(a.cx + b.df.pos[0]) / 2, BY + 6, (a.cz + b.df.pos[2]) / 2], [b.df.pos[0], BY + 0.4, b.df.pos[2]]], { color: PAL.amber, r: 0.07, k: 1.8 }); K.root.add(bm.g); return bm; });
      // 索引货架：按编码排好序。中间四张是同一格（9q8yym）的店，两侧是别的格子
      const B6 = ghBox(CODE6), dl = B6.lon1 - B6.lon0, da = B6.lat1 - B6.lat0, pt = (u, v, i = 0, j = 0) => ghEnc(B6.lat1 - (v + j) * da, B6.lon0 + (u + i) * dl, 8);
      const p6 = defs[2], uv = [[0.2, 0.3], [0.76, 0.22], [0.5, 0.58], [0.18, 0.82]];
      const items = [...uv.map(([u, v]) => ({ code: pt(u, v), own: true, x: p6.pos[0] - p6.w / 2 + u * p6.w, z: p6.pos[2] - p6.d / 2 + v * p6.d })), ...[[0.4, 0.5, -1, 0], [0.6, 0.3, 0, 1], [0.3, 0.6, 0, -1], [0.5, 0.4, 1, 0]].map((q) => ({ code: pt(...q), own: false }))].sort((a, b) => (a.code < b.code ? -1 : 1));
      const SX = 8.6, SZ = 7.6, SY = 0.4, DXs = 3.0, shelf = place(K.root, slab(25.4, 2.4, 0x2aa0b8, 0.5), SX, SY, SZ);
      const tA = K.say('Each extra character'), tB = K.say('The longer the shared prefix'), tRev = K.say('Turn that around', -0.3), tSame = K.say('shops in the same cell', -0.2), tSort = K.say('Once sorted', -0.3), tAdj = K.say('they sit side by side', -0.1), tFind = K.say('becomes finding one prefix', -0.2), tIdx = K.say('an ordinary index works again', -0.2);
      let oi = 0; items.forEach((it, i) => { it.sx = SX + (i - 3.5) * DXs; it.chip = place(K.root, codeChip(it.code, it.own ? 6 : 0, 2.75, 1.15), it.sx, SY + 0.5, SZ); if (it.own) { it.oi = oi++; it.t0 = tSort - 0.2 + it.oi * 0.22; it.pk = place(K.root, packet(PAL.amber, 0.5)); it.lab = tag(K.root, it.code, 'warn', 0.5, it.x, BY + 1.9, it.z, MONO); } });
      const pf = pinField(K.root, 4, 1.15), owns = items.filter((it) => it.own), br = bracket(SZ - 0.85, SZ + 0.85, PAL.lime); place(K.root, br);
      const L = { shelf: tag(K.root, 'Sorted Geohash index', 'info', 0.6, SX - 8.2, SY + 0.2, SZ + 2.2), hit: tag(K.root, `Prefix ${CODE6} → one run`, 'ok', 0.7, (owns[0].sx + owns[3].sx) / 2, SY + 0.2, SZ + 2.2) };
      return { plates, links, items, owns, pf, br, shelf, L, SY, SZ, tA, tB, tRev, tSame, tSort, tAdj, tFind, tIdx, T: [{ rise: 0.9, link: tA + 0.1, next: tA + 0.9 }, { rise: tA + 1.5, link: tB, next: tB + 0.8 }] };
    },
    update(s, lt, d, K) {
      const cam = camK(lt, [[0, [-9, 20, 26], [-9, 0.5, 2]], [s.tB, [2, 18, 22], [2, 0.5, 0]], [s.tRev, [9, 18, 21], [9.5, 0.5, -1]], [s.tSame + 1.2, [10, 19, 25], [10.6, 0.8, 1.4]], [d, [11, 20, 25.5], [11, 0.8, 1.6]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.28, 1.7);
      const appear = [0.2, s.T[0].next, s.T[1].next], late = P(lt, s.tRev, s.tRev + 0.8);
      s.plates.forEach((pl, k) => {
        const a = eBack(P(lt, appear[k], appear[k] + 0.7)); pl.g.visible = a > 0.01; pl.g.scale.setScalar(Math.max(0.01, a));
        const h = k < 2 ? eOut(P(lt, s.T[k].rise, s.T[k].rise + 0.6)) : 0;
        if (k < 2) pl.cc.set(0.2 + h * 1.4, h); else { const g = inn(lt, s.tSame - 0.3, 0.6); pl.cc.set(0.15 + g * 0.5, g * 0.4); }
        if (pl.cl) { pl.cl.g.position.y = BY + 0.6 + h * 1.4; pl.cl.show(h * (1 - late)); }
        pl.tl.show(inn(lt, appear[k] + 0.3) * (k < 2 ? 1 - late : 1)); pl.sl.show(inn(lt, appear[k] + 0.5) * (k < 2 ? 1 - late : 1 - P(lt, s.tRev, s.tRev + 0.5)));
      });
      s.links.forEach((bm, k) => { bm.draw(eOut(P(lt, s.T[k].link, s.T[k].link + 0.8))).flow(lt * 1.2).alpha(1 - 0.7 * late); });
      s.shelf.show(inn(lt, s.tRev + 0.2, 0.6));
      const hit = P(lt, s.tAdj, s.tAdj + 0.4), find = lt > s.tFind;
      s.items.forEach((it, i) => {
        if (!it.own) { it.chip.show(eBack(P(lt, s.tRev + 0.6 + i * 0.06, s.tRev + 1.0 + i * 0.06))).color(PAL.indigo, find ? 0.7 : 1.2); return; }
        const k = eIO(P(lt, it.t0, it.t0 + 0.9)), pin = eBack(P(lt, appear[2] + 0.5 + it.oi * 0.1, appear[2] + 0.9 + it.oi * 0.1));
        s.pf.set(it.oi, it.x, it.z, { s: pin, c: find ? C.ok : C.shop, k: find ? 2.6 : 1.8, y: find ? hop(P(lt, s.tFind + 0.3 + it.oi * 0.12, s.tFind + 0.8 + it.oi * 0.12)) * 0.8 : 0 });
        it.lab.show(inn(lt, s.tSame + it.oi * 0.15) * (1 - P(lt, it.t0, it.t0 + 0.3)));
        it.pk.at(arc([it.x, BY + 1, it.z], [it.sx, s.SY + 1, s.SZ], k, 2.4)).show(k > 0 && k < 1 ? 1 : 0);
        it.chip.show(eBack(P(lt, it.t0 + 0.8, it.t0 + 1.15))).color(hit > 0.5 ? PAL.lime : PAL.amber, 0.9);
      });
      s.pf.done();
      s.br.set(s.owns[0].sx - 1.5, s.owns[3].sx + 1.5, s.SY + 0.62).color(PAL.lime, 0.9).show(Math.max(inn(lt, s.tAdj), 0) * (lt > s.owns[3].t0 + 0.9 ? 1 : 0));
      s.L.shelf.show(inn(lt, s.tRev + 0.8)); s.L.hit.show(inn(lt, s.tFind));
    },
    hud(s, lt, d, H) {
      H.card(1370, 320, 490, { tag: 'SAME PREFIX · sketch', title: 'Nearby = same prefix', lines: [["LIKE '9q8yym%'", H.COL.amber], ['Jump to the start, read one run', H.COL.lime]], color: H.COL.amber, a: inn(lt, s.tIdx) * fadeOut(lt, d), size: 26 });
    },
  },

  // ───────── 首领：格线边界 ─────────
  boundary: {
    mood: 'action', stage: 'Problem · Cell borders',
    build(K) {
      const m = localMap(K.root, 11);
      const tags = NB.filter(([cx, cz]) => cx === 0 && cz >= 0).map(([cx, cz, code]) => place(K.root, label(code, { size: 0.75, color: cz ? '#ffd6f1' : '#ffe7b0', border: cz ? PAL.pink : PAL.amber, font: MONO }), cx * L6.w + 2.6, BY + 0.6, cz * L6.d + (cz ? 1.0 : -1.4)));
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(34, 1), glowMat(PAL.red, 1.4, { opacity: 0.45, additive: true, side: THREE.DoubleSide })); wall.position.set(0, BY, L6.d / 2); K.root.add(wall);
      const wallE = new THREE.Mesh(new THREE.BoxGeometry(34, 0.1, 0.1), glowMat(PAL.red, 3)); wallE.position.set(0, BY + 0.05, L6.d / 2); K.root.add(wallE);
      const meas = place(K.root, label('About 26 m to the line', { size: 0.62, color: '#cff6ff', bg: 'rgba(14,16,44,0.88)', border: PAL.cyan }), U6.x - 2.6, BY + 1.6, U6.z - 0.2);
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, L6.d / 2 - U6.z), glowMat(PAL.cyan, 2.6)); tick.position.set(U6.x, BY + 0.12, (U6.z + L6.d / 2) / 2); K.root.add(tick);
      const B = m.pts.find((p) => p.B);
      const bl = place(K.root, label('Shop next door', { size: 0.65, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), B.x + 1.6, BY + 2.2, B.z + 0.4);
      const miss = place(K.root, label('✕ Missed!', { size: 0.85, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), B.x + 1.6, BY + 2.2, B.z + 0.4);
      const link = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1), glowMat(PAL.red, 2.4)); K.root.add(link);
      const tStand = K.say('You stand at the south edge', -0.2), tNb = K.say('The shop next door', -0.2), tOwn = K.say('Search only your own cell', -0.2), tMiss = K.say('you miss it', -0.3), tNear = K.say('Remember: the same prefix', -0.1);
      return { ...m, tags, wall, wallE, meas, tick, B, bl, miss, link, tStand, tNb, tOwn, tMiss, tNear };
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
      s.bl.show(pulse(lt, s.tNb, s.tMiss, 0.25)); s.miss.show(eOut(P(lt, s.tMiss, s.tMiss + 0.4)) * (1 - eIn(P(lt, s.tNear + 0.2, s.tNear + 0.6))));
      const la = eOut(P(lt, s.tMiss, s.tMiss + 0.4)), dx = s.B.x - U6.x, dz = s.B.z - U6.z, L = Math.hypot(dx, dz);
      s.link.visible = la > 0.02; s.link.scale.z = L * la; s.link.position.set(U6.x + dx * la / 2, BY + 0.15, U6.z + dz * la / 2); s.link.rotation.y = Math.atan2(dx, dz);
      s.u.at(U6.x, BY + hop(P(lt, s.tStand, s.tStand + 0.5)) * 0.8 + hop((lt * 1.1) % 1) * 0.1, U6.z).look(s.B.x, s.B.z).show(1);
      K.cam.shake(0.18 * pulse(lt, s.tMiss, s.tMiss + 0.9, 0.15));
    },
    hud(s, lt, d, H, K) {
      const out = fadeOut(lt, d);
      const b = eOut(P(lt, s.tNear, s.tNear + 0.5)) * out;
      H.card(1330, 330, 530, { tag: 'ONE-WAY', title: 'Prefix ≠ distance', lines: [['✓ Same prefix → same cell', H.COL.lime], ['✕ Close → prefix may differ', H.COL.red]], color: H.COL.amber, a: b, size: 25 });
      const c = pulse(lt, s.tMiss + 0.3, s.tNear - 0.1, 0.3);
      H.card(1330, 330, 530, { tag: 'MISSED', title: 'Searched only one cell', lines: [['Shop is about 150 m away (example)', H.COL.mute]], color: H.COL.red, a: c, size: 24 });
    },
  },

  // ───────── 反击：九格查询 ─────────
  nine: {
    mood: 'action', stage: 'Solution · Search nine cells',
    build(K) {
      const m = localMap(K.root, 11);
      const R = 5; // 500 米
      const rw = place(K.root, wallRing(PAL.lime, 0.8), U6.x, BY, U6.z);
      const tags = NB.map(([cx, cz, code]) => place(K.root, label(code, { size: 0.6, color: cx === 0 && cz === 0 ? '#fff3c4' : '#ffe7b0', bg: 'rgba(40,30,8,0.82)', font: MONO }), cx * L6.w + (cx === 0 && cz === 0 ? 2.6 : 0), BY + 1.9, cz * L6.d - 1.9));
      // 长度 7：格子约 121 × 153 米；用户在格内 (0.858, 0.832)
      const w7 = 1.21, d7 = 1.53, x7 = U6.x - 0.858 * w7 + w7 / 2, z7 = U6.z - 0.832 * d7 + d7 / 2;
      const c7 = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => { const c = cellCol(w7 - 0.08, d7 - 0.08, PAL.amber, { fill: 0.07, k: 1.2 }); place(K.root, c, x7 + i * w7, BY + 0.02, z7 + j * d7); return c; }));
      const g7 = gridLines(K.root, { xs: [-3, -2, -1, 0, 1, 2, 3, 4].map((k) => x7 - w7 / 2 + k * w7 - 0 * w7), zs: [-3, -2, -1, 0, 1, 2, 3, 4].map((k) => z7 - d7 / 2 + k * d7), x0: x7 - 3.5 * w7, x1: x7 + 3.5 * w7, z0: z7 - 3.5 * d7, z1: z7 + 3.5 * d7, color: PAL.indigo, k: 1.4, t: 0.05 });
      const ok = place(K.root, label('✓ Found again', { size: 0.85, color: '#e6ffd6', bg: 'rgba(20,60,20,0.9)', border: PAL.lime }), -0.2 + 1.6, BY + 2.4, 3.8 + 0.4);
      const cnt = place(K.root, label('0 candidates', { size: 0.8, color: '#cff6ff', border: PAL.cyan }), 0, BY + 4.6, -L6.d * 1.5 - 0.4);
      const bad7 = place(K.root, label('✕ Nine cells fall short', { size: 0.8, color: '#ffd1d6', bg: 'rgba(80,10,24,0.9)', border: PAL.red }), U6.x, BY + 2.6, U6.z - R - 0.8);
      const tFind = K.say('To find shops within', -0.2), tL6 = K.say('choose cells of length six', -0.2), tOwn = K.say('Work out your own cell', -0.2), tNb = K.say('add the eight neighbors', -0.2), tFetch = K.say('fetch them in parallel', -0.2), tDist = K.say('At the end, filter', -0.2), tBack = K.say('is back', -0.6), tFine = K.say('But don\'t make the cells too small', -0.2), t7 = K.say('Length seven', -0.2), tCover = K.say('nine cells cannot cover', -0.2);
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
        c.set(0.15 + h * (isOwn ? 0.9 : 0.55), clamp(h) * 0.5, PAL.amber);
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
      const out = fadeOut(lt, d), a = eOut(P(lt, s.tFind, s.tFind + 0.5)) * (1 - eIn(P(lt, s.tFine - 0.4, s.tFine)));
      if (a > 0) {
        H.panel(1350, 300, 510, 250, { accent: H.COL.lime, a });
        H.txt('Find shops nearby', 1376, 344, { size: 22, weight: 800, color: H.COL.lime, a });
        H.txt('37.776720, −122.416730', 1376, 396, { size: 27, f: H.MONO, a });
        H.txt('Radius 500 m', 1376, 446, { size: 26, color: H.COL.mute, a });
        const b = eOut(P(lt, s.tL6, s.tL6 + 0.4));
        H.txt('→ Geohash length 6', 1376, 510, { size: 32, weight: 800, color: H.COL.amber, a: a * b, glow: 10 });
      }
      const c = eOut(P(lt, s.tFetch, s.tFetch + 0.5)) * (1 - eIn(P(lt, s.tFine - 0.4, s.tFine)));
      if (c > 0) {
        H.panel(1350, 570, 510, 150, { accent: H.COL.cyan, a: c });
        H.txt('① Fetch shop IDs from 9 cells', 1376, 622, { size: 26, weight: 700, color: H.COL.cyan, a: c });
        H.txt('② Filter by real distance', 1376, 680, { size: 26, weight: 700, color: H.COL.lime, a: c * eOut(P(lt, s.tDist, s.tDist + 0.4)) });
      }
      const e = eOut(P(lt, s.t7, s.t7 + 0.5)) * out;
      H.card(1350, 330, 510, { tag: 'TOO FINE', title: 'Length 7: 121 × 153 m', lines: [['Nine cells: about 360 × 460 m', H.COL.mute], ['Not covered → expand further', H.COL.red]], color: H.COL.red, a: e, size: 25 });
    },
  },

  // ───────── 密度不均 → 四叉树；顺带找最近的几家 ─────────
  quad: {
    mood: 'action', stage: 'How · Quadtree',
    build(K) {
      board(K.root, { w: QW, d: QW, kind: 'mixed', seed: 13 });
      const Q = quadData(), pf = pinField(K.root, Q.pts.length);
      const fx = [-1, -0.5, 0, 0.5, 1].map((k) => k * QW / 2);
      const fg = gridLines(K.root, { xs: fx.slice(1, 4), zs: fx.slice(1, 4), x0: -QW / 2, x1: QW / 2, z0: -QW / 2, z1: QW / 2, color: PAL.cyan, k: 1.4 });
      const cellN = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x0 = -QW / 2 + i * 6, z0 = -QW / 2 + j * 6; cellN.push({ x: x0 + 3, z: z0 + 3, n: Q.pts.filter((p) => p.x >= x0 && p.x < x0 + 6 && p.z >= z0 && p.z < z0 + 6).length }); }
      const maxC = cellN.reduce((a, b) => (b.n > a.n ? b : a));
      const nl = cellN.map((c) => place(K.root, label(String(c.n), { size: c === maxC ? 1.1 : 0.7, color: c === maxC ? '#ffd1d6' : c.n === 0 ? '#8f8cc0' : '#e0e1ff', bg: c === maxC ? 'rgba(80,10,24,0.9)' : 'rgba(14,16,44,0.8)', border: c === maxC ? PAL.red : null, font: MONO }), c.x, BY + 0.8, c.z));
      const hot = cellCol(5.8, 5.8, PAL.red, { fill: 0.2 }); place(K.root, hot, maxC.x, BY + 0.02, maxC.z);
      const tiles = quadTiles(K.root, Q.nodes);
      const tCrowd = K.say('a city cell is packed', -0.2), tQ = K.say('So try a quadtree', -0.1), tTh = K.say('over the threshold', -0.2), tSplit = K.say('is split into four', -0.4), tFine = K.say('Dense areas are cut fine', -0.1), tNear = K.say('Finding the nearest few', -0.2), tOwn = K.say('Look in your own block first', -0.2), tGrow = K.say('if that\'s not enough', -0.2);
      const byD = {}; for (const n of Q.nodes) if (n.kids) (byD[n.d] ||= []).push(n);
      for (const [dd, arr] of Object.entries(byD)) arr.forEach((n, j) => { n.ts = tSplit + +dd * 0.75 + j * 0.06; });
      for (const n of Q.nodes) { n.ta = n.parent ? n.parent.ts : tQ + 0.2; n.te = n.kids ? n.ts : 1e6; }
      const leaves = Q.nodes.filter((n) => !n.kids);
      // 最近的 5 家（示意）：自己这块不足 5 家，必须往外扩
      const U = { x: -3.4, z: 3.4 }, near = Q.pts.map((p, i) => ({ i, d: Math.hypot(p.x - U.x, p.z - U.z) })).sort((a, b) => a.d - b.d).slice(0, 5), Rf = near[4].d + 0.4, tDone = tGrow + 1.3;
      const u = place(K.root, bit({ color: C.user, scale: 1.2 }), U.x, BY, U.z), rw = place(K.root, wallRing(PAL.cyan, 0.7), U.x, BY, U.z);
      const bars = near.map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1), glowMat(PAL.lime, 2.4)); K.root.add(m); return m; });
      const cnt = tag(K.root, '', 'ok', 0.72, U.x, BY + 3.2, U.z - 1.0);
      for (const n of leaves) { n.dist = Math.hypot(Math.max(n.x0 - U.x, 0, U.x - n.x0 - n.s), Math.max(n.z0 - U.z, 0, U.z - n.z0 - n.s)); n.mine = n.dist === 0; }
      return { Q, pf, fg, maxC, nl, hot, tiles, leaves, U, near, Rf, tDone, u, rw, bars, cnt, tCrowd, tQ, tTh, tSplit, tFine, tNear, tOwn, tGrow };
    },
    update(s, lt, d, K) {
      const q = P(lt, s.tQ - 0.2, s.tQ + 0.4), ca = inn(lt, s.tCrowd, 0.5) * (1 - q);
      K.fx.mood(0xff2244, 0.35 * ca);
      const cam = camK(lt, [[0, [-3, 26, 23], [0.5, 0, 0.6]], [s.tNear - 0.2, [3, 27, 21.5], [2.2, 0, 0.4]], [s.tNear + 1.6, [-1.5, 21, 22], [-0.6, 0, 2.6]], [d, [-2, 20.5, 21.5], [-0.9, 0, 2.8]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.28, 1.6);
      s.fg.set((1 - q) * 0.9); s.nl.forEach((l) => l.show(ca)); s.hot.set(0.2 + 1.2 * ca, ca * (0.8 + 0.2 * Math.sin(lt * 8)), PAL.red);
      const r = lt < s.tGrow ? 0.7 * inn(lt, s.tOwn) : lerp(0.7, s.Rf, eIO(P(lt, s.tGrow, s.tDone)));
      let found = 0;
      s.Q.pts.forEach((pt, i) => {
        const jit = ca > 0.1 && Math.abs(pt.x - s.maxC.x) < 3 && Math.abs(pt.z - s.maxC.z) < 3 ? Math.sin(lt * 20 + i) * 0.08 : 0, nn = s.near.find((n) => n.i === i), hit = nn && lt > s.tGrow && nn.d < r; if (hit) found++;
        s.pf.set(i, pt.x + jit, pt.z, { s: eBack(P(lt, 0.2 + rnd(i) * 0.8, 0.6 + rnd(i) * 0.8)) * (hit ? 1.1 : 0.72), c: hit ? C.ok : C.shop, k: hit ? 2.0 : 1.15 });
      });
      s.pf.done();
      s.Q.nodes.forEach((n, i) => {
        const t = s.tiles[i]; if (!(lt >= n.ta && lt < n.te + 0.25)) { t.set(0, 0, 1, 1, 0); return; }
        const k = eBack(P(lt, n.ta, n.ta + 0.45)), pr = n.parent, cx = n.x0 + n.s / 2, cz = n.z0 + n.s / 2;
        const x = lerp(pr ? pr.x0 + pr.s / 2 : cx, cx, k), z = lerp(pr ? pr.z0 + pr.s / 2 : cz, cz, k), hs = (n.s / 2 - 0.12) * clamp(k, 0.05, 1.1), over = !!n.kids;
        const vis = !over && ((n.mine && lt > s.tOwn) || (lt > s.tGrow && n.dist < r)), dim = !over && lt > s.tOwn && !vis ? 0.35 : 0.95;
        const col = over ? PAL.red : vis ? (n.mine ? PAL.amber : PAL.cyan) : n.count === 0 ? PAL.indigo : PAL.lime;
        t.set(x - hs, z - hs, x + hs, z + hs, (over ? 1 - P(lt, n.te, n.te + 0.25) : 1) * (over ? 0.7 + 0.3 * Math.sin(lt * 9) : dim), col, over ? 0.05 : vis ? 0.06 : 0.02);
      });
      s.u.at(s.U.x, BY + hop((lt * 1.1) % 1) * 0.12, s.U.z).face(0.4).show(eBack(P(lt, s.tNear, s.tNear + 0.4)));
      s.rw.set(r, lt > s.tOwn ? 1 : 0, PAL.cyan);
      s.near.forEach((n, k) => { const pt = s.Q.pts[n.i], m = s.bars[k], a = eOut(P(lt, s.tDone + k * 0.12, s.tDone + 0.35 + k * 0.12)), dx = pt.x - s.U.x, dz = pt.z - s.U.z; m.visible = a > 0.02; m.scale.z = Math.max(0.01, n.d * a); m.position.set(s.U.x + dx * a / 2, BY + 0.4, s.U.z + dz * a / 2); m.rotation.y = Math.atan2(dx, dz); });
      s.cnt.set(`Found ${found} / 5`).show(inn(lt, s.tGrow));
    },
    hud(s, lt, d, H) {
      const a = inn(lt, s.tQ) * fadeOut(lt, d); if (a <= 0) return;
      const x0 = 1350, y0 = 320, w = 510, h = 345, X = H.x, pos = new Map();
      H.panel(x0, y0, w, h, { accent: H.COL.lime, a });
      H.txt('Quadtree', x0 + 24, y0 + 42, { size: 26, weight: 800, color: H.COL.lime, a });
      H.txt('Threshold 4 (example)', x0 + w - 24, y0 + 42, { size: 22, color: H.COL.mute, align: 'right', a: a * inn(lt, s.tTh) });
      const put = (n, cx) => { pos.set(n, [cx, y0 + 86 + n.d * 37]); if (n.kids) n.kids.forEach((c, i) => put(c, cx + (i - 1.5) * (w - 60) / 4 / Math.pow(4, n.d) * (n.d === 0 ? 1 : 1.6))); };
      put(s.Q.root, x0 + w / 2);
      X.save(); X.globalAlpha *= a;
      for (const n of s.Q.nodes) if (lt >= n.ta && n.parent) { const [x, y] = pos.get(n), [px, py] = pos.get(n.parent); X.strokeStyle = 'rgba(160,170,255,0.35)'; X.lineWidth = 1.5; X.beginPath(); X.moveTo(px, py); X.lineTo(x, y); X.stroke(); }
      for (const n of s.Q.nodes) {
        if (lt < n.ta) continue; const [x, y] = pos.get(n), k = eBack(P(lt, n.ta, n.ta + 0.4));
        const col = n.kids ? (lt < n.ts ? H.COL.red : '#8b8dfc') : n.mine && lt > s.tOwn ? H.COL.amber : n.count === 0 ? '#6c6a9e' : H.COL.lime;
        X.fillStyle = col; X.shadowColor = col; X.shadowBlur = 8; X.beginPath(); X.arc(x, y, Math.max(0.5, (n.mine && lt > s.tOwn ? 9 : n.d < 2 ? 7 : 4.5) * k), 0, 7); X.fill();
      }
      X.restore();
      H.txt(`${s.leaves.filter((n) => lt >= n.ta).length} leaves · at most 4 shops each`, x0 + 24, y0 + h - 22, { size: 22, color: H.COL.mute, a: a * inn(lt, s.tFine) });
    },
  },

  // ───────── 换一种查询：前缀树，敲几个字母走几步 ─────────
  trie: {
    mood: 'action', stage: 'Another query · Trie',
    build(K) {
      place(K.root, island({ r: 18.5, seed: 33, tiles: true, deco: false }), 0, 0, 0);
      for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2 + 0.2, l = lamp(); l.position.set(Math.cos(a) * 17.2, Y, Math.sin(a) * 17.2); K.root.add(l); }
      const TR = makeTree(K.root, { at: [0, Y, 0] });
      const T = { ask: K.say('you type T, R'), tree: K.say('Use a trie'), layer: K.say('each level is one character'), share: K.say('words that start the same'), k1: K.say('Type T, one step', -0.1), k2: K.say('Then type R', -0.1), n: K.say('The number of steps', -0.1), big: K.say('not on the size of the dictionary', -0.5), at: K.say('At that node', -0.1), pre: K.say('the answers are already attached', -0.3), take: K.say('Just take them', -0.2) };
      // 词库里其余的词（示意）：越长越多，路径却不变
      const NG = 420, gm = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.14, 0), glowMat(PAL.indigo, 1.5), NG), gp = []; gm.frustumCulled = false; K.root.add(gm);
      for (let i = 0; i < NG; i++) { const r = Math.sqrt(rnd(i * 3 + 1)) * 16.5, a = rnd(i * 5 + 2) * 2 * PI; gp.push([Math.cos(a) * r, Y + 0.3 + rnd(i * 7 + 3) * 2.2, Math.sin(a) * r, rnd(i * 11 + 4)]); }
      const gl = tag(K.root, 'Other words (example)', 'name', 0.56, 9, Y + 4.6, 10.5);
      const heap = [['tree', -9, -5, 0.2], ['win', -1.5, -8, -0.25], ['try', 5, -3.5, 0.15], ['wish', -6.5, 3.5, -0.15], ['true', 1.5, 2, 0.3], ['toy', 8, 4, -0.2]].map(([w, x, z, a], i) => { const c = place(K.root, chip(w, PAL.cyan, 4.2, 1.7), x, Y, z); c.g.rotation.y = a; c.i = i; return c; }), hl = tag(K.root, 'Dictionary · unorganized (example)', 'name', 0.62, 0, Y + 0.6, 7.2);
      const cur = place(K.root, bit({ color: C.user, scale: 1.05 })), coinT = place(K.root, coin(PAL.lime)), ans = tag(K.root, topS('tr'), 'ok', 0.68, 0, 0, 0, MONO);
      const road = tag(K.root, 'tree · true · try share a path', 'ok', 0.6), st = tag(K.root, '', 'warn', 0.7), pk = [0, 1, 2].map(() => place(K.root, packet(PAL.lime, 0.5)));
      return { TR, T, heap, hl, gm, gp, gl, cur, coinT, ans, road, st, pk, M: new THREE.Matrix4(), Qq: new THREE.Quaternion(), S: V(), Pp: V(), up: V(0, 1, 0) };
    },
    update(s, lt, d, K) {
      const { T, TR } = s;
      const cam = camK(lt, [[0, [-4, 23, 28], [1.5, 0.5, 0]], [T.share, [-4, 21, 25], [1, 1, -1]], [T.k1, [-7, 15, 13], [-2.5, 1, -5]], [T.k2 + 0.6, [-4, 15, 12], [0.5, 1, -6]], [T.n, [-3, 16, 14], [1, 1, -5.5]], [T.big + 1.2, [-2, 23, 23], [3.5, 0.5, -1.5]], [T.at + 0.6, [-0.6, 15.5, 11.5], [3.2, 1.6, -6.4]], [d, [-1, 15, 11], [3.2, 1.6, -6.4]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.3, 1.6);
      s.heap.forEach((c) => { const out = eIn(P(lt, T.tree - 0.2 + c.i * 0.05, T.tree + 0.4 + c.i * 0.05)); c.show(eBack(P(lt, 0.15 + c.i * 0.1, 0.5 + c.i * 0.1)) * (1 - out)).color(PAL.cyan, 0.9); }); s.hl.show(inn(lt, 0.9) * (1 - P(lt, T.tree - 0.3, T.tree)));
      const path = ['', 't', 'tr'], w = walkPos(TR, path, [T.k1 + 0.1, T.k2 + 0.1], lt, 0.6), walking = lt > T.k1 - 0.3;
      const born = (n) => T.tree + 0.1 + n.d * 0.42 + (n.i % 4) * 0.06, sh = pulse(lt, T.share, T.k1 - 0.1, 0.3), hot = (n) => ['t', 'tr', 'tre', 'tru', 'try', 'tree', 'true'].includes(n.p);
      treeFrame(TR, lt, {
        show: (n) => eBack(P(lt, born(n), born(n) + 0.5)), edge: (n) => eOut(P(lt, born(n) + 0.15, born(n) + 0.55)),
        glow: (n) => { const j = path.indexOf(n.p); if (walking) return j >= 0 && j <= w.at ? [j === w.at && j > 0 ? PAL.lime : PAL.cyan, 2.2] : [PAL.cyan, 0.6]; return sh > 0.3 && hot(n) ? [n.p === 't' || n.p === 'tr' ? PAL.lime : PAL.amber, 2.0] : [PAL.cyan, 1.1]; },
        ec: (n) => { const j = path.indexOf(n.p); if (walking) return j > 0 && j <= w.at ? [PAL.lime, 2.2] : [PAL.cyan, 0.7]; return sh > 0.3 && hot(n) ? [n.p === 't' || n.p === 'tr' ? PAL.lime : PAL.amber, 2.2] : [PAL.cyan, 1.2]; },
        lab: (n) => (!walking || path.includes(n.p) ? 1 : 0.4),
      });
      const N = TR.N, g = eIO(P(lt, T.big - 0.2, T.big + 1.4)) * (1 - P(lt, T.at, T.at + 0.5));
      s.gm.visible = g > 0.01;
      if (s.gm.visible) { s.gp.forEach(([x, y, z, o], i) => { s.Pp.set(x, y + Math.sin(lt * 1.3 + i) * 0.1, z); s.S.setScalar(Math.max(0.001, eBack(clamp((g * 1.3 - o) * 4)))); s.Qq.setFromAxisAngle(s.up, lt + i); s.M.compose(s.Pp, s.Qq, s.S); s.gm.setMatrixAt(i, s.M); }); s.gm.instanceMatrix.needsUpdate = true; }
      s.gl.show(g > 0.5 ? 1 : 0);
      s.cur.at(w.p.x, Y + w.p.y + (w.moving ? 0 : hop((lt * 1.5) % 1) * 0.15), w.p.z + 0.3).face(PI / 2).tint(w.at === 2 ? PAL.lime : PAL.cyan).show(eBack(P(lt, T.tree + 0.8, T.tree + 1.2)));
      s.road.g.position.set((N.t.pos.x + N.tr.pos.x) / 2, Y + 4.4, -6.4); s.road.show(sh);
      s.st.g.position.set(w.p.x, Y + w.p.y + 2.9, w.p.z); s.st.set(`Steps: ${w.at}`).show(inn(lt, T.k1 + 0.5) * (1 - P(lt, T.at, T.at + 0.4)));
      const tr = N.tr.pos, ca = eBack(P(lt, T.at + 0.1, T.at + 0.6));
      s.coinT.show(ca * (1 - P(lt, T.take + 0.3, T.take + 0.6)) * 1.3); s.coinT.g.position.set(tr.x - 0.9, Y + tr.y + 0.8, tr.z + 0.9); s.coinT.g.rotation.set(0, lt * 1.6, 0);
      s.ans.g.position.set(tr.x, Y + tr.y + 2.5, tr.z); s.ans.show(inn(lt, T.pre));
      s.pk.forEach((p, i) => { const k = P(lt, T.take + i * 0.15, T.take + 0.8 + i * 0.15); p.at(arc([tr.x, Y + tr.y + 1.4, tr.z], [10, Y + 7, -11], eIO(k), 1.5)).show(k > 0 && k < 1 ? 1 : 0); });
    },
    hud(s, lt, d, H) {
      const T = s.T, out = fadeOut(lt, d), tx = lt < T.tree ? (lt > T.ask + 0.4 ? 'tr' : lt > T.ask ? 't' : '') : lt < T.k1 ? '' : lt < T.k2 ? 't' : 'tr', got = lt > T.take + 0.4;
      searchBox(H, 1350, 320, 510, tx, got ? topk('tr') : [], { a: inn(lt, T.ask - 0.5) * out, sa: inn(lt, T.take + 0.4), lt, note: got ? 'Search counts are examples' : null });
      H.card(1350, 440, 510, { tag: 'STEPS', title: '2 letters = 2 steps', lines: [['Any dictionary size: still 2', H.COL.lime]], color: H.COL.lime, a: pulse(lt, T.n + 0.2, T.take, 0.35), size: 25 });
    },
  },

  // ───────── 代价：占空间、要维护、会滞后 ─────────
  cost: {
    mood: 'calm', stage: 'Cost · An index is an extra copy', portrait: { view: { w: 1040 } },
    build(K) {
      const R = K.root, GX = [-22, -8, 7, 22.5];
      place(R, island({ r: 6, seed: 61, tiles: true }), GX[0], 0, 0);
      GX.slice(1).forEach((x, i) => place(R, island({ r: i === 2 ? 8 : 6.6, seed: 62 + i, tiles: true, deco: false }), x, 0, 0));
      const db = place(R, silo({ r: 1.9, h: 4.4, color: PAL.cyan, layers: 4 }), GX[0], Y, -1.2);
      const T = { copy: K.say('an extra copy', -0.5), space: K.say('It takes space', -0.1), wr: K.say('every write has to', -0.1), nw: K.say('For a new shop', -0.2), geo: K.say('the Geohash index just adds a row', -0.1), quad: K.say('A quadtree may need', -0.2), min: K.say('minutes, for two hundred million', -0.1), trie: K.say('A trie is rebuilt weekly', -0.2), sw: K.say('swapped in whole', -0.2), old: K.say('Rebuilt indexes are', -0.2) };
      // Geohash 索引：一摞排好序的行，新店插进中间
      const rows = ['9q8yyk4z', '9q8yym1c', '9q8yym8p', '9q8yyq2u', '9q8yyt7e'].map((c) => place(R, codeChip(c, 6, 4.6, 1.15))), nr = place(R, codeChip('9q8yym5r', 6, 4.6, 1.15));
      const mq = miniQuad(R, GX[2], 0, Y, 0.34), ord = Array.from({ length: mq.n }, (_, i) => i).sort((a, b) => rnd(a * 3.3) - rnd(b * 3.3));
      const v1 = makeTree(R, { labels: false, s: 0.2, at: [GX[3] - 3.6, Y, 0.6] }), v2 = makeTree(R, { labels: false, s: 0.2, at: [GX[3] + 3.7, Y, 0.6] });
      const pads = [-3.6, 3.7].map((x) => place(R, slab(6.4, 5.6, PAL.indigo, 0.12), GX[3] + x, Y - 0.06, 0.3));
      const bm = [1, 2].map((i) => { const b = beam([[GX[0] + 2, Y + 3.6, -1], [(GX[0] + GX[i]) / 2, Y + 7 + i, -3], [GX[i], Y + 3.2, -1]], { color: PAL.cyan, r: 0.09, k: 1.5 }); R.add(b.g); return b; });
      const pin = pinField(R, 1, 1.9), pk = [0, 1].map(() => place(R, packet(PAL.pink, 0.7)));
      const fx = place(R, burst({ color: PAL.pink, n: 20, spread: 1.8, up: 1.8 }), GX[0], Y + 5, -1.2);
      const L = { db: tag(R, 'Shop table · main data', 'name', 0.62, GX[0], Y + 6.4, -1.2), geo: tag(R, 'Geohash index', 'name', 0.62, GX[1], Y + 4.2, -3.4), quad: tag(R, 'Quadtree (in memory)', 'name', 0.62, GX[2], Y + 4.2, -4.4), trie: tag(R, 'Trie', 'name', 0.62, GX[3], Y + 5.4, -3.4), nw: tag(R, 'New shop', 'ext', 0.6), row: tag(R, '✓ Add a row', 'ok', 0.68, GX[1] + 4.3, Y + 1.0, 0), pct: tag(R, '', 'warn', 0.68, GX[2], Y + 1.6, 5.4), v1: tag(R, 'v1 · live', 'ok', 0.58, GX[3] - 3.6, Y + 0.6, 4.6), v2: tag(R, '', 'name', 0.58, GX[3] + 3.7, Y + 0.6, 4.6), sp: GX.slice(1).map((x) => tag(R, '+1 copy', 'warn', 0.62, x, Y + 2.4, 1)) };
      const late = [tag(R, 'Updated on write', 'ok', 0.62, GX[1], Y + 5.8, -3.4), tag(R, 'Rebuild: minutes', 'warn', 0.62, GX[2], Y + 5.8, -4.4), tag(R, 'Rebuild: weekly', 'bad', 0.62, GX[3], Y + 7.0, -3.4)];
      return { GX, db, T, rows, nr, mq, ord, v1, v2, pads, bm, pin, pk, fx, L, late };
    },
    update(s, lt, d, K) {
      const { T, GX, L } = s;
      const cam = camK(lt, [[0, [-14, 15, 25], [-12, 1.5, 0]], [T.copy + 1.2, [0, 25, 45], [0.5, 2.5, 0]], [T.nw - 0.2, [-1, 24, 44], [0, 2.5, 0]], [T.nw + 1.0, [-15, 14, 22], [-13.5, 2.4, 0]], [T.quad - 0.4, [-11, 14, 20], [-9.6, 1.8, 0]], [T.quad + 1.0, [6, 13.5, 18], [7, 1.6, 0]], [T.trie - 0.4, [7.5, 13.5, 18], [8, 1.6, 0]], [T.trie + 0.9, [21.5, 13.5, 19], [22.5, 1.8, 0]], [T.old - 0.1, [22, 13.5, 19], [22.5, 1.8, 0]], [T.old + 1.5, [1, 25, 45], [0.5, 3.6, 0]], [d, [1.5, 25, 44], [0.5, 3.6, 0]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.34, 1.6);
      const cp = (i) => eBack(P(lt, T.copy + i * 0.3, T.copy + i * 0.3 + 0.5)), tPk = T.nw + 0.9;
      s.db.fill(lerp(0.6, 0.72, P(lt, T.nw + 0.5, T.nw + 1.0))).color(lt > T.nw + 0.5 && lt < T.nw + 1.4 ? PAL.pink : PAL.cyan);
      s.bm.forEach((b, i) => b.draw(eOut(P(lt, T.copy + i * 0.3 - 0.3, T.copy + i * 0.3 + 0.4))).flow(lt * 1.2).alpha(0.8));
      // 新店落进主表 → 通知两份空间索引
      const pd = eIn(P(lt, T.nw, T.nw + 0.5)); s.pin.set(0, GX[0], -1.2, { s: lt > T.nw ? 1 - P(lt, T.nw + 0.5, T.nw + 0.6) : 0, c: PAL.pink, k: 2.4, y: 4.2 + (1 - pd) * 5 }); s.pin.done();
      s.fx.play(P(lt, T.nw + 0.5, T.nw + 1.3)); L.nw.g.position.set(GX[0] + 2.2, BY + 5.4 + (1 - pd) * 5, -1.2); L.nw.show(pulse(lt, T.nw, T.nw + 1.4, 0.2));
      s.pk.forEach((p, i) => { const t0 = i ? T.quad - 0.4 : tPk, k = P(lt, t0, t0 + 0.9), q = s.bm[i].at(k); p.at([q.x, q.y, q.z]).show(k > 0 && k < 1 ? 1 : 0); });
      // Geohash：插入一行，后面的往后挪一格
      const ins = eIO(P(lt, T.geo + 0.2, T.geo + 0.7)), zr = (j) => -3.2 + j * 1.3;
      s.rows.forEach((r, j) => { r.show(cp(0)); r.color(PAL.indigo, 1.3); r.g.position.set(GX[1], Y, zr(j < 2 ? j : j + ins)); });
      const nk = eOut(P(lt, T.geo + 0.4, T.geo + 1.0)); s.nr.show(lt > T.geo + 0.4 ? 1 : 0).color(PAL.lime, 2); s.nr.g.position.set(GX[1], Y + (1 - nk) * 3.5, zr(2));
      L.row.show(pulse(lt, T.geo + 0.9, T.quad + 0.5, 0.3));
      // 四叉树：整棵重建，进度走完才恢复
      const b0 = T.quad + 0.6, b1 = T.trie - 0.5, pr = P(lt, b0, b1), busy = lt > b0 && pr < 1, nL = Math.floor(pr * s.mq.n);
      s.ord.forEach((i, j) => { const on = !busy || j < nL; s.mq.set(i, cp(1) * (on ? 1 : 0.12), busy ? PAL.amber : PAL.lime, on ? 0.05 : 0); });
      L.pct.set(pr >= 1 ? '✓ Built' : `Full rebuild ${Math.round(pr * 100)}%`, pr >= 1 ? '#e6ffd6' : '#ffe9c2').show(pulse(lt, b0 - 0.1, T.old, 0.3));
      // 前缀树：旁边建好 v2，再整体切换
      const bv = (n) => T.trie + 0.4 + n.i * 0.07, sw = P(lt, T.sw + 0.1, T.sw + 0.5);
      treeFrame(s.v1, lt, { show: () => cp(2), edge: () => clamp(cp(2)), glow: () => (sw > 0.5 ? [PAL.indigo, 0.5] : [PAL.lime, 1.5]), ec: () => (sw > 0.5 ? [PAL.indigo, 0.5] : [PAL.lime, 1.3]) });
      treeFrame(s.v2, lt, { show: (n) => eBack(P(lt, bv(n), bv(n) + 0.3)), edge: (n) => eOut(P(lt, bv(n), bv(n) + 0.3)), glow: () => (sw > 0.5 ? [PAL.lime, 1.7] : [PAL.amber, 1.3]), ec: () => (sw > 0.5 ? [PAL.lime, 1.5] : [PAL.amber, 1.2]) });
      s.pads[0].color(sw > 0.5 ? PAL.indigo : PAL.lime, sw > 0.5 ? 0.7 : 1.5).show(clamp(cp(2))); s.pads[1].color(sw > 0.5 ? PAL.lime : PAL.indigo, sw > 0.5 ? 2 : 0.8).show(clamp(cp(2)));
      const tv = pulse(lt, T.trie, T.old, 0.3); L.v1.set(sw > 0.5 ? 'v1 · old' : 'v1 · live', sw > 0.5 ? '#b9b6e0' : '#e6ffd6').show(tv); L.v2.set(sw > 0.5 ? 'v2 · live' : 'v2 · building', sw > 0.5 ? '#e6ffd6' : '#ffe9c2').show(tv);
      L.sp.forEach((l, i) => l.show(pulse(lt, T.space + i * 0.15, T.nw - 0.1, 0.25)));
      L.db.show(1); const fo = lt < T.nw || lt > T.old + 0.4 ? -1 : lt < T.quad + 0.2 ? 0 : lt < T.trie + 0.2 ? 1 : 2; [L.geo, L.quad, L.trie].forEach((l, i) => l.show(fo < 0 || fo === i ? clamp(cp(i)) : 0));
      s.late.forEach((l, i) => l.show(inn(lt, T.old + 0.8 + i * 0.3)));
    },
  },

  // ───────── 取舍：按查询选索引 ─────────
  choose: {
    mood: 'calm', stage: 'Trade-off · Let the query choose', portrait: { view: { w: 1130 } },
    build(K) {
      const R = K.root, PX = [-12.6, -4.2, 4.2, 12.6], PZ = -1.2, PY = Y + 0.4;
      place(R, island({ r: 19, seed: 81, tiles: true }), 0, 0, 0);
      const T = { ask: K.say('Look at the query', -0.2), p: K.say('For lookups by ID', -0.2), g: K.say('For a fixed radius', -0.2), g2: K.say('simple, and easy to update', -0.1), q: K.say('For the nearest few', -0.2), q2: K.say('very uneven density', -0.1), t: K.say('For words by their first letters', -0.2), d: K.say('Many databases have', -0.2), use: K.say('Start with that', -0.1) };
      const pads = PX.map((x) => place(R, slab(7.2, 6.6, PAL.indigo, 0.4), x, Y, PZ));
      const shelf = Array.from({ length: 7 }, (_, i) => { const h = 0.7 + i * 0.38, m = mat(0x2d7f9c, { rough: 0.35, clearcoat: 0.8, emissive: PAL.cyan, ei: 0.12, shared: false }); const b = mesh(new RoundedBoxGeometry(0.66, h, 1.5, 2, 0.1), m); b.position.set(PX[0] - 2.5 + i * 0.83, PY + h / 2, PZ); R.add(b); return m; });
      const nine = NB.map(([cx, cz]) => { const c = cellCol(1.75, 1.45, PAL.amber, { fill: 0.12, k: 1.5 }); place(R, c, PX[1] + cx * 1.85, PY + 0.02, PZ + cz * 1.55); return c; });
      const ring9 = place(R, wallRing(PAL.lime, 0.5), PX[1] + 0.2, PY + 0.05, PZ + 0.3);
      const mq = miniQuad(R, PX[2], PZ, PY - 0.2, 0.23), tr = makeTree(R, { labels: false, s: 0.2, at: [PX[3] + 0.2, PY, PZ + 0.3] });
      const names = ['Ordinary', 'Geohash', 'Quadtree', 'Trie'].map((n, i) => tag(R, n, 'name', 0.78, PX[i], Y + 4.2, PZ - 2.6));
      const when = ['By ID · time range', 'Fixed radius · simple', 'Nearest · uneven', 'Words by prefix'].map((n, i) => tag(R, n, 'ok', 0.6, PX[i], Y + 0.6, PZ + 4.4));
      const qs = [PAL.cyan, PAL.amber, PAL.pink, PAL.lime].map((c) => place(R, bit({ color: c, scale: 1.15 })));
      const db = place(R, silo({ r: 1.9, h: 4.2, color: PAL.cyan }), 0, Y, -11.5), dl = tag(R, 'Built-in spatial index', 'info', 0.7, 0, Y + 6.2, -11.5);
      const bm = [1, 2].map((i) => { const b = beam([[0, Y + 3.4, -9.6], [PX[i] * 0.7, Y + 5.6, -7], [PX[i], PY + 0.8, PZ - 3]], { color: PAL.cyan, r: 0.1, k: 1.8 }); R.add(b.g); return b; });
      const cx = tag(R, 'More complex', 'warn', 0.56, PX[2] + 0.2, Y + 3.2, PZ - 0.5);
      return { PX, PZ, PY, T, t0: [T.p, T.g, T.q, T.t], pads, shelf, nine, ring9, mq, tr, names, when, qs, db, dl, bm, cx };
    },
    update(s, lt, d, K) {
      const { T, PX, PZ, PY, t0 } = s;
      const cam = camK(lt, [[0, [-1.5, 16, 25], [-0.6, 1, -3]], [T.p + 0.8, [-2, 15, 25], [-0.7, 1, -3.2]], [T.t - 0.2, [1.4, 15, 25], [0.5, 1, -3.2]], [T.t + 0.8, [1.8, 15, 25], [0.7, 1, -3.2]], [T.d + 0.9, [0, 16.5, 25], [0, 1.4, -4]], [d, [0, 16.5, 24.5], [0, 1.4, -4]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.32, 1.6);
      const now = t0.reduce((m, t, i) => (lt > t + 0.6 ? i : m), -1), rec = lt > T.d, on = (i) => (lt > t0[i] + 0.6 ? 1 : 0), act = (i) => !rec && now === i;
      s.pads.forEach((p, i) => p.color(on(i) ? PAL.lime : PAL.indigo, act(i) ? 1.4 + 0.2 * Math.sin(lt * 5) : on(i) ? 0.9 : 0.8));
      s.shelf.forEach((m, i) => { const h = on(0) && i >= 3 && i <= 5 && lt > t0[0] + 0.8 + (i - 3) * 0.2; m.color.set(h ? 0x7fd04a : 0x2d7f9c); m.emissive.set(h ? PAL.lime : PAL.cyan); m.emissiveIntensity = h ? 0.55 : 0.12; });
      s.nine.forEach((c, i) => { const h = eBack(P(lt, t0[1] + 0.6 + i * 0.06, t0[1] + 0.9 + i * 0.06)); c.set(0.08 + h * 0.5, 0.35 + 0.5 * clamp(h), h > 0.5 ? PAL.amber : PAL.indigo); });
      s.ring9.set(2.0 * eOut(P(lt, t0[1] + 1.2, t0[1] + 1.8)), 1);
      for (let i = 0; i < s.mq.n; i++) s.mq.set(i, 0.9, on(2) ? PAL.lime : PAL.indigo, on(2) ? 0.06 : 0.01);
      const pw = (lt - t0[3] - 0.7) / 0.35, pth = ['', 't', 'tr', 'tru', 'true'];
      treeFrame(s.tr, lt, { glow: (n) => { const j = pth.indexOf(n.p); return j >= 0 && pw > j ? [PAL.lime, 2] : [PAL.cyan, 0.8]; }, ec: (n) => { const j = pth.indexOf(n.p); return j > 0 && pw > j - 0.5 ? [PAL.lime, 1.8] : [PAL.cyan, 0.7]; } });
      // 四个查询各找各的索引
      s.qs.forEach((b, i) => {
        const h0 = [-3 + i * 2, Y, 7.4], h1 = [PX[i] - 2.4, PY, PZ + 2.6], k = eIO(P(lt, t0[i] - 0.1, t0[i] + 0.7)), q = arc(h0, h1, k, 2.6);
        b.at(q[0], q[1] + (k === 0 || k === 1 ? hop((lt * 1.3 + i * 0.27) % 1) * 0.18 : 0), q[2]).face(k < 1 ? (i - 1.5) * 0.4 : 0).show(eBack(P(lt, 0.3 + i * 0.12, 0.7 + i * 0.12)));
      });
      s.names.forEach((l, i) => l.show(act(i) || rec || now < 0 ? 1 : 0.6)); s.when.forEach((l, i) => l.show(inn(lt, t0[i] + 0.5)));
      s.cx.show(pulse(lt, T.q2 + 0.4, T.t + 0.6, 0.3));
      s.db.fill(0.7).color(rec ? PAL.lime : PAL.indigo, rec ? 2.4 : 1.2); s.dl.show(inn(lt, T.d));
      s.bm.forEach((b) => b.draw(eOut(P(lt, T.d + 0.4, T.d + 1.2))).flow(lt * 1.4));
    },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const m = localMap(K.root, 11);
      const rw = place(K.root, wallRing(PAL.lime, 0.8), U6.x, BY, U6.z);
      K.meta.stars[0].at = K.say('decide how you query', -0.3); K.meta.stars[1].at = K.say('cells pick candidates', -0.3); K.meta.stars[2].at = K.say('an index is a copy', -0.3);
      return { ...m, rw };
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
    },
  },
};

// ───────── 音效节拍 ─────────
scenes.title.cues = (K, s) => [[1.0, 'rise', 0.5], [s.tS, 'whoosh', 0.6], [s.tF, 'select', 0.5]];
scenes.index.cues = (K, s) => [...s.cards.map((c) => [c.tr, 'tick', 0.4]), [s.T.build + 0.2, 'rise', 0.6], [s.T.adj, 'shield', 0.5], [s.T.jump, 'jump', 0.7], ...[0, 1, 2, 3].map((i) => [s.T.read + 0.1 + i * 0.4, 'pass', 0.45])];
scenes.slow.cues = (K, s) => [[s.tR, 'select', 0.6], [s.tBand + 0.4, 'whoosh', 0.5], ...s.pts.filter((q) => q.band).filter((_, i) => i % 3 === 0).map((q) => [q.ts, 'tick', 0.3]), [s.tFew, 'chime', 0.6]];
scenes.encode.cues = (K, s) => [...s.cuts.slice(0, 10).map((c) => [c.t - 0.1, 'clink', 0.5]), ...s.cuts.slice(10).filter((_, i) => i % 3 === 0).map((c) => [c.t, 'tick', 0.35]), ...[0, 1, 2, 3, 4, 5].map((k) => [s.t5 + 0.45 + k * 0.45, 'pop', 0.55])];
scenes.prefix.cues = (K, s) => [[0.9, 'rise', 0.5], [s.T[0].next, 'pop', 0.6], [s.T[1].rise, 'rise', 0.5], [s.T[1].next, 'pop', 0.6], [s.tRev + 0.2, 'whoosh', 0.5], ...s.owns.map((it) => [it.t0 + 0.9, 'clink', 0.55]), [s.tAdj, 'shield', 0.6], [s.tFind + 0.3, 'chime', 0.6]];
scenes.boundary.cues = (K, s) => [[s.tStand, 'jump', 0.6], [s.tNb, 'pop', 0.6], [s.tOwn + 0.1, 'rise', 0.5], [s.tMiss, 'deny', 0.8], [s.tMiss + 0.1, 'impact', 0.6]];
scenes.nine.cues = (K, s) => [[s.tFind, 'select', 0.6], [s.tOwn, 'rise', 0.5], ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => [s.tNb + k * 0.14, 'pop', 0.4]), [s.tFetch + 0.2, 'rain', 0.6], [s.tDist + 0.3, 'shield', 0.6], [s.tBack, 'chime', 0.7], [s.t7 + 0.2, 'tick', 0.5], [s.tCover, 'deny', 0.7]];
scenes.quad.cues = (K, s) => [[s.tCrowd, 'impact', 0.5], [s.tQ, 'shield', 0.5], ...Object.values(s.Q.nodes.filter((n) => n.kids).reduce((m, n) => ((m[n.d] ||= n.ts), m), {})).map((t) => [t, 'clink', 0.6]), [s.tOwn, 'select', 0.5], [s.tGrow, 'rise', 0.5], ...[0, 2, 4].map((k) => [s.tDone + k * 0.12, 'pass', 0.45])];
scenes.trie.cues = (K, s) => [[s.T.ask, 'select', 0.5], [s.T.ask + 0.4, 'select', 0.5], ...[0, 1, 2, 3, 4].map((i) => [s.T.tree + 0.1 + i * 0.42, 'pop', 0.5]), [s.T.share, 'chime', 0.5], [s.T.k1, 'select', 0.6], [s.T.k1 + 0.6, 'jump', 0.5], [s.T.k2, 'select', 0.6], [s.T.k2 + 0.6, 'jump', 0.5], [s.T.big, 'rain', 0.4], [s.T.at + 0.2, 'coin', 0.6], [s.T.take, 'whoosh', 0.5]];
scenes.cost.cues = (K, s) => [...[0, 1, 2].map((i) => [s.T.copy + i * 0.3, 'pop', 0.5]), [s.T.nw + 0.5, 'drop', 0.7], [s.T.nw + 0.9, 'packet', 0.5], [s.T.geo + 0.9, 'clink', 0.6], [s.T.quad + 0.6, 'reset', 0.6], [s.T.trie - 0.5, 'pass', 0.5], [s.T.trie + 0.4, 'rise', 0.5], [s.T.sw + 0.1, 'ff', 0.6]];
scenes.choose.cues = (K, s) => [...s.t0.flatMap((t) => [[t, 'jump', 0.5], [t + 0.7, 'pass', 0.5]]), [s.T.d + 0.4, 'rise', 0.5]];
