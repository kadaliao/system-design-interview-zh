// Level 14 · YouTube "Escort the Original" (English version)
// 主线：一部原片的旅程 —— 分块上传 → GOP 切分 → DAG 转码 → worker 并行 → 发布 ready → 自适应码率 → CDN 边缘 → 算成本
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, coin, tank, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, holo, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, countUp } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 14, title: 'YouTube', en: 'Design YouTube', quest: 'Escort the Original',
  objectives: ['Get the original into storage', 'Transcode into many versions', 'Start smooth playback'],
  stars: [{ word: 'Chunks', sub: 'Patch only the broken one' }, { word: 'DAG', sub: 'No dependency, run in parallel' }, { word: 'CDN', sub: 'Serve nearby, mind cache hits' }],
  events: [
    { type: 'warn', text: 'Myth: API relays video bytes', at: ['arch', "they'd collapse first", 0.4] },
    { type: 'boss', text: 'Boss: Broken Upload', at: ['upload', 'Watch out, boss incoming', 0.1] },
    { type: 'achieve', text: 'Gear: Pre-signed URL', at: ['chunks', 'can only write to one location', 0.4] },
    { type: 'defeat', text: 'Broken Upload', at: ['chunks', 'only that chunk is resent', 1.5] },
    { type: 'objective', idx: 0, at: ['chunks', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Gear: GOP Split', at: ['gop', 'decodes on its own', 0] },
    { type: 'achieve', text: 'Gear: DAG', at: ['dag', 'can start at the same time', 0.2] },
    { type: 'objective', idx: 1, at: ['workers', 'vEnd', 0.2] },
    { type: 'boss', text: 'Boss: Ghost 404', at: ['ready', 0.5] },
    { type: 'defeat', text: 'Ghost 404', at: ['ready', 'Only then publish ready', 1.3] },
    { type: 'achieve', text: 'Gear: Adaptive Bitrate', at: ['abr', 'The goal: fewer stalls', -0.4] },
    { type: 'achieve', text: 'Gear: Edge Cache', at: ['cdn', 'caches the segment', 0.4] },
    { type: 'objective', idx: 2, at: ['cdn', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { vid: PAL.amber, ctl: PAL.indigo, ok: PAL.lime, bad: PAL.red, edge: PAL.cyan };
const outA = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));
/** 两点之间的抛物线拱 */
const arc = (a, b, h = 4, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + Math.sin(u * Math.PI) * h, lerp(a[2], b[2], u)]; });

// ───────── 本章道具 ─────────
/** 原片胶卷盘：轴沿 z，向 +x 滚动时 roll(-x/r) */
function reel(r = 1.3) {
  const g = new THREE.Group(), spin = new THREE.Group(); g.add(spin); spin.position.y = r;
  const body = mesh(new THREE.CylinderGeometry(r, r, 0.55, 48), mat(0x3a2f62, { rough: 0.3, clearcoat: 1 })); body.rotation.x = Math.PI / 2; spin.add(body);
  const rm = glowMat(PAL.amber, 2.2), hm = mat(0x15122e, { rough: 0.8 });
  for (const sz of [-1, 1]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r - 0.05, 0.07, 8, 64), rm); t.position.z = sz * 0.29; spin.add(t);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; const h = new THREE.Mesh(new THREE.CircleGeometry(r * 0.2, 20), hm); h.position.set(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, sz * 0.29); if (sz < 0) h.rotation.y = Math.PI; spin.add(h); }
    const hub = new THREE.Mesh(new THREE.CircleGeometry(r * 0.14, 20), glowMat(PAL.amber, 2.6)); hub.position.z = sz * 0.29; if (sz < 0) hub.rotation.y = Math.PI; spin.add(hub);
  }
  g.add(floorGlow(PAL.amber, r * 3, 0.5));
  const o = {
    g, r,
    at(x, y, z) { g.position.set(x, y, z); return o; },
    roll(a) { spin.rotation.z = a; return o; },
    head(a) { g.rotation.y = a; return o; },
    tint(c) { setGlow(rm, c, 2.2); return o; },
    show(s) { s = Math.max(0, s); g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; },
  };
  return o;
}
/** 视频块 / 任务块：发光圆角方块 */
function chunk(color = PAL.amber, s = 0.8) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.5, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.15), m); const g = new THREE.Group(); g.add(b);
  const h = halo(color, s * 2.8, 0.55); g.add(h);
  const o = {
    g, b,
    at(x, y, z) { g.position.set(x, y, z); return o; },
    tint(c, ei = 0.5) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; h.material.color.set(c).multiplyScalar(0.55); return o; },
    spin(a) { b.rotation.set(a * 0.6, a, 0); return o; },
    show(k) { k = Math.max(0, k); g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k)); return o; },
  };
  return o;
}
/** 屏幕（观众的电视 / 客户端）：mode = off | play | playing | 404 | ready */
function screen(w = 3.4, h = 2.1) {
  const g = new THREE.Group(), cy = 1.3 + h / 2;
  const fr = mesh(new RoundedBoxGeometry(w + 0.35, h + 0.35, 0.3, 3, 0.12), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })); fr.position.y = cy; g.add(fr);
  const st = mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.2, 8), mat(0x2b2846, { metal: 0.4 })); st.position.y = 0.6; g.add(st);
  const bs = mesh(new RoundedBoxGeometry(1.6, 0.18, 0.9, 2, 0.06), mat(0x2b2846)); bs.position.y = 0.09; g.add(bs);
  const d = holo(w, h, { px: 110, frame: false }); d.g.position.set(0, cy, 0.16); g.add(d.g);
  const gl = halo(PAL.cyan, w * 1.5, 0.3); gl.position.set(0, cy, 0.3); g.add(gl);
  const o = {
    g, top: cy + h / 2 + 0.2,
    mode(m, txt = '', prog = 0) {
      const key = `${m}|${txt}|${Math.round(prog * 24)}`;
      const col = m === '404' ? PAL.red : m === 'ready' || m === 'playing' ? PAL.lime : PAL.cyan;
      gl.material.color.set(col).multiplyScalar(m === 'off' ? 0.08 : 0.35);
      d.draw(key, (x, W, H) => {
        const bg = { off: '#0a0b1e', play: '#16205a', playing: '#123a4a', '404': '#5a0d1e', ready: '#123f2a' }[m] || '#0a0b1e';
        x.fillStyle = bg; x.fillRect(0, 0, W, H);
        if (m === 'off') return;
        if (m === 'playing') { // 画面：远山 + 太阳，表示正在播放
          const gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#2b6f9a'); gr.addColorStop(1, '#173a5a'); x.fillStyle = gr; x.fillRect(0, 0, W, H);
          x.fillStyle = '#ffd36b'; x.beginPath(); x.arc(W * 0.72, H * 0.32, H * 0.12, 0, 7); x.fill();
          x.fillStyle = '#2f8f7a'; x.beginPath(); x.moveTo(0, H * 0.8); x.lineTo(W * 0.3, H * 0.45); x.lineTo(W * 0.55, H * 0.75); x.lineTo(W * 0.75, H * 0.5); x.lineTo(W, H * 0.8); x.lineTo(W, H); x.lineTo(0, H); x.fill();
          x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(W * 0.06, H * 0.9, W * 0.88, 8); x.fillStyle = '#9dff6a'; x.fillRect(W * 0.06, H * 0.9, W * 0.88 * prog, 8);
        }
        if (m === 'play' || m === 'ready') { x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(W * 0.42, H * 0.22); x.lineTo(W * 0.62, H * 0.4); x.lineTo(W * 0.42, H * 0.58); x.closePath(); x.fill(); }
        if (m === '404') { x.fillStyle = '#ffd1d6'; x.font = `800 ${H * 0.42}px ${MONO}`; x.textAlign = 'center'; x.fillText('404', W / 2, H * 0.6); }
        if (txt) { x.fillStyle = m === '404' ? '#ffd1d6' : '#ffffff'; x.font = `700 ${H * 0.13}px ${SANS}`; x.textAlign = 'center'; x.fillText(txt, W / 2, m === '404' ? H * 0.85 : m === 'playing' ? H * 0.2 : H * 0.8); }
        x.strokeStyle = m === '404' ? '#ff4d5e' : m === 'ready' || m === 'playing' ? '#9dff6a' : '#3ee8ff'; x.lineWidth = 6; x.strokeRect(3, 3, W - 6, H - 6);
      });
      return o;
    },
  };
  o.mode('off'); return o;
}
/** 3D 进度条 */
function bar3d(len, color) {
  const g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(len + 0.3, 0.42, 0.42, 2, 0.12), mat(0x1c1d3a, { rough: 0.4 })));
  const fm = glowMat(color, 2.2), f = new THREE.Mesh(new THREE.BoxGeometry(1, 0.26, 0.26), fm); f.position.z = 0.1; g.add(f);
  return { g, set(k, c = color) { k = clamp(k); f.visible = k > 0.002; f.scale.x = Math.max(0.001, len * k); f.position.x = -len / 2 + (len * k) / 2; setGlow(fm, c, 2.2); } };
}
/** 幽灵 404（首领） */
function ghost(color = PAL.red) {
  const g = new THREE.Group(), m = glowMat(color, 1.4, { opacity: 0.6, additive: true });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.9, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), m); head.position.y = 1.2; g.add(head);
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 1.2, 32, 1, true), m); skirt.position.y = 0.6; g.add(skirt);
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), mat(0x0b0b1a)); e.position.set(sx * 0.3, 1.4, 0.8); g.add(e); }
  g.add(halo(color, 4.5, 0.6));
  const o = { g, at(x, y, z) { g.position.set(x, y, z); return o; }, show(s) { s = Math.max(0, s); g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; } };
  return o;
}
/** 工位（worker / 转码服务器）：矮塔 + 顶部旋转齿环 */
function station(seed = 1, color = PAL.cyan) {
  const t = tower({ w: 2.6, d: 2.6, h: 3.2, color: 0x33437e, seed, roof: false });
  const rm = glowMat(color, 1.6), rg = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.13, 8, 6), rm); rg.rotation.x = Math.PI / 2; rg.position.y = 3.45; t.g.add(rg);
  const pad = mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.2, 6), mat(0x2b2a5a, { rough: 0.3, clearcoat: 1 })); pad.position.y = 3.3; t.g.add(pad);
  return { ...t, top: 3.4, set(lt, busy = 0, col = color) { rg.rotation.z = lt * (0.4 + busy * 4); setGlow(rm, col, 1.0 + busy * 1.8); t.load(0.35 + busy * 0.65); return this; } };
}
/** 雷电：一串折线发光段 */
function bolt(h = 9, seed = 1) {
  const g = new THREE.Group(), m = glowMat(0xe8f4ff, 3.2);
  let x = 0, y = h; for (let i = 0; i < 6; i++) { const nx = (rnd(seed + i) - 0.5) * 1.4, ny = h - (i + 1) * (h / 6); const len = Math.hypot(nx - x, ny - y); const s = new THREE.Mesh(new THREE.BoxGeometry(0.14, len, 0.14), m); s.position.set((x + nx) / 2, (y + ny) / 2, 0); s.rotation.z = Math.atan2(-(nx - x), ny - y) + Math.PI; g.add(s); x = nx; y = ny; }
  g.add(halo(0xbfe0ff, 6, 0.9));
  return g;
}

// ───────── 共用：整张地图（片头、全局图、通关） ─────────
const M = { cli: [-20, 6], api: [-9, 17], ori: [-7, -5], trn: [7, -4], cdn: [19, 6], v1: [27, 16], v2: [13, 18] };
function worldMap(root) {
  const I = (k, r, seed, top) => place(root, island({ r, seed, top, deco: r > 5 }), M[k][0], 0, M[k][1]);
  I('cli', 6, 3, 0x3b4f72); I('api', 5, 7, 0x463a6e); I('ori', 6, 5, 0x4a3f6e); I('trn', 7.5, 9, 0x2c5e58); I('cdn', 5.5, 11, 0x3b5a6e); I('v1', 4.5, 13, 0x3b4f72); I('v2', 4.5, 15, 0x3b4f72);
  const cliS = place(root, screen(2.6, 1.6), M.cli[0] + 1.8, Y, M.cli[1] - 1.5); cliS.g.rotation.y = -0.4;
  const rl = place(root, reel(1.1), M.cli[0] - 1.5, Y, M.cli[1] + 1.2);
  const apiT = place(root, tower({ h: 6, w: 3, d: 3, color: 0x463a7e, seed: 7 }), M.api[0] - 1.2, Y, M.api[1] - 1);
  const metaS = place(root, silo({ r: 1.1, h: 2.4, color: PAL.indigo }), M.api[0] + 2.2, Y, M.api[1] + 1.2);
  const oriS = place(root, silo({ r: 2.0, h: 4.2, color: PAL.amber }), M.ori[0], Y, M.ori[1]);
  const fac = [[-3.6, -1.5], [0, -3.4], [3.6, -1.5]].map(([dx, dz], i) => place(root, station(20 + i), M.trn[0] + dx, Y, M.trn[1] + dz));
  const trnS = place(root, silo({ r: 1.5, h: 3.2, color: PAL.cyan }), M.trn[0] + 0.5, Y, M.trn[1] + 3.6);
  const edge = place(root, tower({ h: 5, w: 2.8, d: 2.8, color: 0x2f3c74, seed: 9 }), M.cdn[0], Y, M.cdn[1] - 0.5);
  const dish = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.1, 8, 48), glowMat(PAL.cyan, 2.2)); dish.rotation.x = Math.PI / 2; dish.position.set(M.cdn[0], Y + 5.8, M.cdn[1] - 0.5); root.add(dish);
  const scr = [place(root, screen(2.4, 1.5), M.v1[0] - 1.4, Y, M.v1[1]), place(root, screen(2.4, 1.5), M.v1[0] + 1.6, Y, M.v1[1] - 1.2), place(root, screen(2.4, 1.5), M.v2[0], Y, M.v2[1] - 0.5)];
  scr[1].g.rotation.y = -0.5; scr[2].g.rotation.y = 0.3;
  const P3 = (k, dx = 0, dy = 1.5, dz = 0) => [M[k][0] + dx, Y + dy, M[k][1] + dz];
  const B = {
    ghostApi: beam(arc(P3('cli', 1, 0.3, 2), P3('api', -1.2, 0.3, -1), 2.5), { color: PAL.amber, r: 0.12, k: 1.4 }),
    ctl: beam(arc(P3('cli', 0, 1.2, 3), P3('api', -1.2, 2, 0), 4), { color: C.ctl, r: 0.07, k: 2.0 }),
    ctl2: beam(arc(P3('api', -1.2, 2, 0), P3('api', 2.2, 2.6, 1.2), 1.5, 4), { color: C.ctl, r: 0.07, k: 2.0 }),
    d1: beam(arc(P3('cli', -1.5, 1.1, 1.2), P3('ori', 0, 1.2, 1.5), 5), { color: C.vid, r: 0.14, k: 2.2 }),
    d2: beam(arc(P3('ori', 1.5, 2.5, 0), P3('trn', -3.6, 3.6, -1.5), 4), { color: C.vid, r: 0.14, k: 2.2 }),
    d3: beam(arc(P3('trn', 0.5, 3.4, 3.6), P3('cdn', 0, 3, -0.5), 5), { color: C.edge, r: 0.12, k: 2.2 }),
    d4: beam(arc(P3('cdn', 0.5, 3, 0), P3('v1', -1.4, 2.4, 0), 3), { color: C.edge, r: 0.1, k: 2.2 }),
    d5: beam(arc(P3('cdn', -0.5, 3, 0), P3('v2', 0, 2.4, -0.5), 3), { color: C.edge, r: 0.1, k: 2.2 }),
  };
  for (const b of Object.values(B)) root.add(b.g);
  const L = {
    cli: place(root, label('Client', { size: 0.62, color: '#cfe9ff' }), M.cli[0], Y - 0.5, M.cli[1] + 4.5),
    api: place(root, label('API servers', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), M.api[0] - 1.2, Y + 7.6, M.api[1] - 1),
    meta: place(root, label('Metadata DB', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), M.api[0] + 2.2, Y + 3.6, M.api[1] + 1.2),
    ori: place(root, label('Original storage', { size: 0.62, color: '#ffe7b0', border: PAL.amber }), M.ori[0], Y + 5.6, M.ori[1]),
    trn: place(root, label('Transcoders', { size: 0.62, color: '#cff6ff', border: PAL.cyan }), M.trn[0], Y + 6.0, M.trn[1] - 3.4),
    cdn: place(root, label('CDN', { size: 0.66, color: '#cff6ff', border: PAL.cyan }), M.cdn[0], Y + 7.2, M.cdn[1] - 0.5),
    v: place(root, label('Viewers', { size: 0.62, color: '#e6ffd6' }), M.v1[0], Y - 0.5, M.v1[1] + 4),
  };
  return { rl, cliS, apiT, metaS, oriS, fac, trnS, edge, dish, scr, B, L };
}
function mapIdle(m, lt, { lit = 1, labels = 0 } = {}) {
  m.apiT.blink(lt); m.edge.blink(lt); m.fac.forEach((f, i) => f.set(lt + i, lit * 0.6));
  m.dish.rotation.z = lt * 0.5;
  for (const L of Object.values(m.L)) L.show(labels);
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const m = worldMap(K.root);
      const vs = Array.from({ length: 6 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.8 })));
      const pk = Array.from({ length: 6 }, (_, i) => place(K.root, chunk(i < 3 ? C.vid : C.edge, 0.55)));
      return { m, vs, pk };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-30, -4, p), lerp(30, 24, p), lerp(46, 50, p)], [lerp(-4, 6, p), 0, lerp(4, 6, p)], 36);
      K.fx.dof(0.5, 0.24, 2.2);
      mapIdle(s.m, lt);
      s.m.rl.roll(lt * 0.6).show(1);
      const { B } = s.m; B.ghostApi.draw(0); B.ctl.draw(1).flow(lt * 0.6); B.ctl2.draw(1).flow(lt * 0.6);
      for (const k of ['d1', 'd2', 'd3', 'd4', 'd5']) B[k].draw(1).flow(lt * 0.8);
      s.m.oriS.fill(0.6); s.m.trnS.fill(0.7);
      s.m.scr.forEach((sc, i) => sc.mode('playing', '', ((lt * 0.08 + i * 0.3) % 1)));
      s.m.cliS.mode('play');
      const route = [B.d1, B.d2, B.d3, B.d4, B.d5, B.d3];
      s.pk.forEach((c, i) => { const u = (lt * 0.22 + i * 0.37) % 1; const pp = route[i].at(u); c.at(pp.x, pp.y, pp.z).spin(lt * 2 + i).show(pulse(u, 0, 1, 0.1)); });
      const vp = [[M.v1[0] - 1.4, M.v1[1] + 2.4], [M.v1[0] + 1, M.v1[1] + 2], [M.v1[0] + 2.6, M.v1[1] + 0.6], [M.v2[0] - 1, M.v2[1] + 1.8], [M.v2[0] + 1, M.v2[1] + 1.6], [M.cli[0] + 0.5, M.cli[1] + 2.5]];
      s.vs.forEach((b, i) => b.at(vp[i][0], Y + hop((lt * 1.4 + rnd(i)) % 1) * 0.25, vp[i][1]).face(Math.PI + (rnd(i + 2) - 0.5)).show(1));
    },
  },

  // ───────── 全局：两条路 ─────────
  arch: {
    mood: 'calm', stage: 'Map · Two Roads',
    build(K) {
      const m = worldMap(K.root);
      const cp = Array.from({ length: 3 }, () => place(K.root, chunk(C.ctl, 0.5)));
      const ver = [0.75, 0.6, 0.45].map((s) => place(K.root, chunk(C.edge, s)));
      const fwd = [0, 1, 2].map(() => place(K.root, chunk(C.edge, 0.5)));
      const boom = place(K.root, burst({ color: PAL.red, n: 26, spread: 3, up: 3 }), M.api[0] - 1.2, Y + 4, M.api[1] - 1);
      const tags = {
        auth: place(K.root, label('Auth · metadata', { size: 0.58, color: '#e0e1ff', bg: 'rgba(30,24,70,0.85)', border: PAL.indigo }), 0, 0, 0),
        meta: place(K.root, label('Title · size', { size: 0.58, color: '#e0e1ff', bg: 'rgba(30,24,70,0.85)', border: PAL.indigo }), M.api[0] + 2.2, Y + 5.0, M.api[1] + 1.2),
        x: place(K.root, label('✕ Crushed by video bytes', { size: 0.7, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), M.api[0] - 1.2, Y + 9.4, M.api[1] - 1),
        many: place(K.root, label('Many versions', { size: 0.58, color: '#cff6ff', bg: 'rgba(10,40,60,0.85)', border: PAL.cyan }), M.trn[0] + 0.5, Y + 6.0, M.trn[1] + 3.6),
      };
      const tBad = K.say('If the API servers'), tCrush = K.say("they'd collapse first"), tCtl = K.say('On the control road'), tMeta = K.say('metadata database'), tData = K.say('On the data road'), tTrn = K.say('transcoding servers turn'), tCdn = K.say('the CDN delivers');
      return { m, cp, ver, fwd, boom, tags, tBad, tCrush, tCtl, tMeta, tData, tTrn, tCdn };
    },
    update(s, lt, d, K) {
      const { m } = s, { B } = m;
      const cam = keys(lt, [[0, [-14, 30, 44, -12, 0, 8]], [s.tCtl - 0.6, [-14, 30, 44, -12, 0, 8]], [s.tData + 0.6, [-6, 36, 50, -4, 0, 5]], [s.tCdn + 1.6, [6, 38, 52, 6, 0, 6]]]);
      K.cam.set(cam.slice(0, 3), cam.slice(3), 38);
      K.fx.dof(0.5, 0.26, 2.0);
      mapIdle(m, lt);
      // 误区：原片滚向 API 服务器 → 塔楼过载 → 弹回
      const toA = P(lt, s.tBad + 0.4, s.tCrush + 0.1), back = P(lt, s.tCrush + 0.4, s.tCrush + 1.6);
      B.ghostApi.draw(eOut(P(lt, s.tBad, s.tBad + 0.8))).flow(lt).alpha(1 - P(lt, s.tCrush + 1.2, s.tCrush + 2.0)).color(lt > s.tCrush ? PAL.red : PAL.amber, 1.4);
      const hot = pulse(lt, s.tCrush, s.tCtl - 0.2, 0.3);
      m.apiT.hot(hot).load(0.5 + hot * 0.5);
      K.cam.shake(0.22 * pulse(lt, s.tCrush, s.tCrush + 0.9, 0.15));
      s.boom.play(P(lt, s.tCrush + 0.05, s.tCrush + 1.1));
      s.tags.x.show(pulse(lt, s.tCrush + 0.3, s.tCtl, 0.25));
      // 原片：去 API（误）→ 回家 → 沿数据路进原片存储
      const home = [M.cli[0] - 1.5, Y, M.cli[1] + 1.2];
      const toO = P(lt, s.tData + 0.5, s.tData + 2.3);
      if (lt < s.tData + 0.5) {
        const k = Math.max(eIO(toA) * (1 - eIO(back)), 0) * 0.93;
        const pp = k > 0 ? B.ghostApi.at(k) : V(...home);
        m.rl.at(pp.x, k > 0 ? pp.y - 1.6 : Y, pp.z).head(0.9).roll(-k * 14).tint(lt > s.tCrush && lt < s.tCrush + 1.6 ? PAL.red : PAL.amber).show(1);
      } else {
        const pp = B.d1.at(eIO(toO));
        m.rl.at(pp.x, pp.y - 1.4, pp.z).head(-0.6).roll(-toO * 18).tint(PAL.amber).show(1 - P(toO, 0.85, 1));
      }
      // 控制路
      B.ctl.draw(eOut(P(lt, s.tCtl, s.tCtl + 0.9))).flow(lt * 0.8); B.ctl2.draw(eOut(P(lt, s.tCtl + 0.7, s.tCtl + 1.3))).flow(lt * 0.8);
      s.cp.forEach((c, i) => { const t0 = s.tCtl + 0.5 + i * 0.9, u = P(lt, t0, t0 + 1.4), u2 = P(lt, t0 + 1.4, t0 + 2.0); if (u <= 0 || u2 >= 1) { c.show(0); return; } const pp = u < 1 ? B.ctl.at(u) : B.ctl2.at(u2); c.at(pp.x, pp.y, pp.z).spin(lt * 3).show(1); });
      s.tags.auth.g.position.set(M.api[0] - 1.2, Y + 9.2, M.api[1] - 1); s.tags.auth.show(pulse(lt, s.tCtl + 0.8, s.tData + 0.3, 0.3));
      s.tags.meta.show(pulse(lt, s.tMeta - 0.3, d, 0.3));
      m.metaS.fill(0.2 + 0.5 * eOut(P(lt, s.tCtl + 2, s.tMeta + 1)));
      // 数据路
      B.d1.draw(eOut(P(lt, s.tData, s.tData + 0.8))).flow(lt * 0.8);
      m.oriS.fill(0.1 + 0.7 * eOut(P(lt, s.tData + 2.0, s.tData + 2.8)));
      B.d2.draw(eOut(P(lt, s.tTrn - 0.6, s.tTrn + 0.3))).flow(lt * 0.8);
      const busy = pulse(lt, s.tTrn + 0.4, s.tCdn + 0.4, 0.3);
      m.fac.forEach((f, i) => f.set(lt + i, 0.3 + busy * 0.7));
      s.tags.many.show(pulse(lt, s.tTrn + 1.0, d, 0.3));
      m.trnS.fill(0.1 + 0.6 * eOut(P(lt, s.tTrn + 1.0, s.tTrn + 2.0)));
      // 一个原片块 → 转码 → 三个版本
      s.ver.forEach((c, i) => {
        const t0 = s.tTrn - 0.2, u = P(lt, t0, t0 + 1.1);
        if (u <= 0) { c.show(0); return; }
        if (u < 1) { const pp = B.d2.at(eIO(u)); c.at(pp.x, pp.y, pp.z).tint(C.vid).spin(lt * 3).show(i === 0 ? 1 : 0); return; }
        const k = P(lt, t0 + 1.1, t0 + 1.9), tx = M.trn[0] + 0.5 + (i - 1) * 1.1, tz = M.trn[1] + 3.6;
        const sx = M.trn[0] - 3.6, sz = M.trn[1] - 1.5;
        c.at(lerp(sx, tx, eIO(k)), Y + 3.8 + hop(k) * 2 + (k >= 1 ? 0.3 * Math.sin(lt * 2 + i) : 0), lerp(sz, tz, eIO(k))).tint(C.edge).spin(lt * 2 + i).show(1 - P(lt, s.tCdn + 0.2, s.tCdn + 0.6));
      });
      B.d3.draw(eOut(P(lt, s.tCdn - 0.2, s.tCdn + 0.6))).flow(lt * 0.8);
      B.d4.draw(eOut(P(lt, s.tCdn + 0.6, s.tCdn + 1.2))).flow(lt * 0.8); B.d5.draw(eOut(P(lt, s.tCdn + 0.6, s.tCdn + 1.2))).flow(lt * 0.8);
      s.fwd.forEach((c, i) => {
        const t0 = s.tCdn + 0.2 + i * 0.25, u = P(lt, t0, t0 + 1.3), u2 = P(lt, t0 + 1.3, t0 + 2.1);
        if (u <= 0 || u2 >= 1) { c.show(0); return; }
        const pp = u < 1 ? B.d3.at(eIO(u)) : (i === 1 ? B.d5 : B.d4).at(eIO(u2)); c.at(pp.x, pp.y, pp.z).spin(lt * 3).show(1);
      });
      m.scr.forEach((sc, i) => { const on = lt > s.tCdn + 2.2 + i * 0.2; sc.mode(on ? 'playing' : 'off', '', on ? P(lt, s.tCdn + 2.2, d + 4) : 0); });
      m.cliS.mode('play');
      // 名牌依次出现
      const sh = (t) => eOut(P(lt, t, t + 0.5));
      m.L.cli.show(1); m.L.api.show(sh(s.tBad)); m.L.meta.show(sh(s.tMeta - 0.6)); m.L.ori.show(sh(s.tData + 0.6)); m.L.trn.show(sh(s.tTrn)); m.L.cdn.show(sh(s.tCdn)); m.L.v.show(sh(s.tCdn + 1.2));
    },
  },

  // ───────── 任务一 · 首领：上传中断 ─────────
  upload: {
    mood: 'boss', stage: 'Mission 1 · Into Storage',
    build(K) {
      place(K.root, island({ r: 6.5, seed: 3, top: 0x3b4f72 }), -16.5, 0, 0);
      place(K.root, island({ r: 6.5, seed: 5, top: 0x4a3f6e }), 16.5, 0, 0);
      const pm = mat(0x6b4a52, { rough: 0.8 });
      const planks = Array.from({ length: 19 }, (_, k) => { const p = mesh(new RoundedBoxGeometry(1.0, 0.35, 3.2, 2, 0.1), pm); const x = -9.9 + k * 1.1; p.position.set(x, Y - 0.2, 0); K.root.add(p); return { p, x, k }; });
      const sl = place(K.root, silo({ r: 2.1, h: 4.4, color: PAL.amber }), 17.5, Y, -1);
      const scr = place(K.root, screen(2.6, 1.7), -19, Y, -2.4); scr.g.rotation.y = 0.3;
      const rl = place(K.root, reel(1.5)), rl2 = place(K.root, reel(1.5));
      const pb = place(K.root, bar3d(16, PAL.amber), 0, Y + 3.9, -2.2);
      const pl = place(K.root, label('Upload 0%', { size: 0.85, color: '#ffe7b0', border: PAL.amber, font: SANS }), 0, Y + 4.9, -2.2);
      const bl = new THREE.Group(); bl.add(bolt(10, 3)); place(K.root, bl, 3.9, Y, 0);
      const boom = place(K.root, burst({ color: PAL.red, n: 34, spread: 3.5, up: 3.5 }), 3.9, Y + 1, 0);
      const lc = place(K.root, label('Client', { size: 0.62, color: '#cfe9ff' }), -17, Y - 0.4, 4.6);
      const ls = place(K.root, label('Original storage', { size: 0.7, color: '#ffe7b0', border: PAL.amber }), 17.5, Y + 6.2, -1);
      const lre = place(K.root, label('↺ Start over', { size: 0.75, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), -12.5, Y + 4.6, 0);
      const xs = -12.5, xe = 14.5, xb = 3.9;
      const tAs = K.say('The book assumes'), tBoss = K.say('Watch out, boss incoming'), tGo = K.say('Send one huge file'), tSh = K.say('the network hiccups'), tRe = K.say('Start over from zero');
      const tb = tSh + 0.15, v = (xb - 0.6 - xs) / (tb - tGo);
      return { planks, sl, scr, rl, rl2, pb, pl, bl, boom, lc, ls, lre, xs, xe, xb, v, tAs, tBoss, tGo, tSh, tRe, tb };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.5 * eOut(P(lt, s.tBoss, s.tBoss + 1)) + 0.12 * Math.sin(lt * 2) * P(lt, s.tBoss, s.tBoss + 1));
      const xr = lt < s.tGo ? s.xs : Math.min(s.xb - 0.6, s.xs + (lt - s.tGo) * s.v);
      const fall = P(lt, s.tb, s.tb + 1.3);
      const cx = keys(lt, [[0, -6], [s.tGo, -5], [s.tb, 1.5], [d, 1]], eIO);
      K.cam.set([cx - 1, lerp(12, 11, P(lt, s.tGo, s.tb)), 36 + 2 * P(lt, s.tb + 1, d)], [cx, 3.4, 0], 42);
      K.fx.dof(0.5, 0.26, 2.0);
      // 原片滚动；断线后坠落
      if (lt < s.tb) s.rl.at(xr, Y, 0).roll(-(xr - s.xs) / 1.5).tint(PAL.amber).show(1);
      else s.rl.at(xr + eOut(fall) * 1.4, Y - 14 * fall * fall, 0).roll(-(xr - s.xs) / 1.5 - fall * 4).tint(PAL.red).show(1 - P(fall, 0.7, 1));
      // 木板断裂
      s.planks.forEach(({ p, x, k }) => {
        const br = (k === 12 || k === 13) && lt > s.tb;
        const f = br ? P(lt, s.tb, s.tb + 1.4) : 0;
        p.position.set(x + (br ? (k === 12 ? -1 : 1) * f * 0.8 : 0), Y - 0.2 - 12 * f * f, 0); p.rotation.set(0, 0, br ? (k === 12 ? 1 : -1) * f * 2 : 0); p.visible = f < 0.95;
      });
      s.bl.visible = lt > s.tb - 0.2 && lt < s.tb + 0.4 && Math.floor(lt * 20) % 2 === 0;
      s.boom.play(P(lt, s.tb, s.tb + 1.2));
      K.cam.shake(0.35 * pulse(lt, s.tb - 0.1, s.tb + 1.0, 0.15));
      K.fx.flash(1, 0.9, 0.95, 0.35 * pulse(lt, s.tb - 0.15, s.tb + 0.35, 0.08));
      // 进度条
      const pct = clamp((xr - s.xs) / (s.xe - s.xs));
      const failed = lt > s.tb, reset = lt > s.tRe;
      s.pb.set(reset ? 0 : pct, failed ? PAL.red : PAL.amber);
      s.pl.set(reset ? 'Upload 0% · restart' : failed ? `✕ Dropped at ${Math.round(pct * 100)}%` : `Upload ${Math.round(pct * 100)}%`, failed && !reset ? '#ffb3bd' : '#ffe7b0').show(eOut(P(lt, s.tGo - 0.6, s.tGo)));
      s.rl2.at(s.xs, Y, 0).roll(0).tint(PAL.amber).show(eBack(P(lt, s.tRe, s.tRe + 0.5)));
      s.lre.show(eOut(P(lt, s.tRe + 0.2, s.tRe + 0.7)));
      s.sl.fill(0.05); s.scr.mode('play');
      s.lc.show(1); s.ls.show(1);
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tAs - 0.2, s.tGo + 0.8, 0.4);
      H.card(1330, 400, 530, { tag: 'FROM THE BOOK', title: 'Originals are big', lines: [['Average video: 300 MB', H.COL.ink], ['Max per video: 1 GB', H.COL.mute]], color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 反击：分块并行 + 预签名 URL ─────────
  chunks: {
    mood: 'boss', stage: 'Strike Back · Parallel Chunks',
    build(K) {
      place(K.root, island({ r: 6.5, seed: 3, top: 0x3b4f72 }), -16.5, 0, 0);
      place(K.root, island({ r: 6.5, seed: 5, top: 0x4a3f6e }), 16.5, 0, 0);
      place(K.root, island({ r: 4.5, seed: 7, top: 0x463a6e, deco: false }), 0, -1.2, -15);
      const api = place(K.root, tower({ h: 5.5, w: 3, d: 3, color: 0x463a7e, seed: 17 }), 0, Y - 1.2, -15.5);
      const la = place(K.root, label('API servers', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), 0, Y + 6.2, -15.5);
      const sl = place(K.root, silo({ r: 2.1, h: 4.4, color: PAL.amber }), 17.5, Y, -1);
      const ls = place(K.root, label('Received 0 / 8', { size: 0.75, color: '#ffe7b0', border: PAL.amber }), 17.5, Y + 6.3, -1);
      const scr = place(K.root, screen(2.6, 1.7), -19, Y, -2.4); scr.g.rotation.y = 0.3;
      const rl = place(K.root, reel(1.5), -15, Y, 0);
      const home = (i) => [-15.6 + (i % 4 - 1.5) * 1.15, Y + 0.45, (Math.floor(i / 4) - 0.5) * 1.3 + 0.4];
      const zl = (i) => -2.6 + i * 0.75;
      const lanes = Array.from({ length: 8 }, (_, i) => { const b = beam(arc([-12.5, Y + 0.6, zl(i)], [15.4, Y + 3.0, -1 + zl(i) * 0.35], 3.2 + (i % 3) * 0.7), { color: PAL.amber, r: 0.05, k: 1.2, segs: 120 }); K.root.add(b.g); return b; });
      const cubes = Array.from({ length: 8 }, () => place(K.root, chunk(PAL.amber, 0.8)));
      const re = place(K.root, chunk(PAL.amber, 0.8));
      const ask = place(K.root, chunk(C.ctl, 0.5));
      const askB = beam(arc([-14, Y + 1.5, -1.5], [0, Y + 3.5, -14], 4), { color: C.ctl, r: 0.05, k: 1.6 }); K.root.add(askB.g);
      // 预签名 URL：发光票据 + 倒计时环
      const tk = new THREE.Group(); K.root.add(tk);
      tk.add(mesh(new RoundedBoxGeometry(2.0, 0.12, 1.2, 2, 0.05), mat(0x2b2a5a, { rough: 0.3, clearcoat: 1 })));
      const tkE = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.06, 1.24), glowMat(PAL.lime, 1.8)); tkE.position.y = 0.04; tk.add(tkE);
      const tmr = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 40, Math.PI * 2), glowMat(PAL.amber, 2.4)); tmr.rotation.x = -Math.PI / 2; tmr.position.set(0.55, 0.12, 0); tk.add(tmr);
      tk.add(halo(PAL.lime, 3.5, 0.5));
      const lt1 = place(K.root, label('Pre-signed URL', { size: 0.66, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 0, 0, 0);
      const boom = place(K.root, burst({ color: PAL.red, n: 22, spread: 2, up: 2 }));
      const tCut = K.say('Cut the original into small chunks'), tApi = K.say('the API authenticates you'), tSign = K.say('signs a time-limited'), tOnly = K.say('can only write to one location'), tSend = K.say('the client sends each chunk'), tFail = K.say('If one chunk breaks'), tRetry = K.say('only that chunk is resent'), tRes = K.say('resumable upload');
      const FI = 5, start = (i) => tSend + 0.2 + i * 0.12;
      const D = clamp((tFail + 0.2 - start(FI)) / 0.6, 1.6, 4.0);
      const land = (i) => (i === FI ? tRetry + 1.3 : start(i) + D);
      return { api, la, sl, ls, scr, rl, home, lanes, cubes, re, ask, askB, tk, tmr, lt1, boom, FI, start, D, land, tCut, tApi, tSign, tOnly, tSend, tFail, tRetry, tRes };
    },
    update(s, lt, d, K) {
      const win = P(lt, s.tRetry + 1.2, s.tRetry + 2.6);
      K.fx.mood(0xff2244, 0.45 * (1 - win));
      const cam = keys(lt, [[0, [-11, 9, 21, -13, 2, 0]], [s.tApi - 0.3, [-11, 9, 21, -13, 2, 0]], [s.tApi + 1.0, [-8, 14, 24, -7, 2, -6]], [s.tSend - 0.2, [-8, 14, 24, -7, 2, -6]], [s.tSend + 1.2, [0, 15, 37, 0, 3, -2]], [d, [1, 14.5, 36, 0.5, 3, -2]]]);
      K.cam.set(cam.slice(0, 3), cam.slice(3), 42);
      K.fx.dof(0.5, 0.26, 2.0);
      s.api.blink(lt); s.scr.mode('play'); s.la.show(1);
      // 原片 → 8 块
      const cut = P(lt, s.tCut, s.tCut + 0.6);
      s.rl.roll(0).show(1 - eIO(cut));
      // 鉴权请求 + 预签名票据
      const ua = P(lt, s.tApi, s.tApi + 0.9); const ap = s.askB.at(eIO(ua));
      s.askB.draw(eOut(P(lt, s.tApi - 0.2, s.tApi + 0.5))).flow(lt).alpha(1 - P(lt, s.tSend, s.tSend + 0.6));
      s.ask.at(ap.x, ap.y, ap.z).spin(lt * 3).show(ua > 0 && ua < 1 ? 1 : 0);
      setGlow(s.api.band.material, PAL.cyan, 2.2 + 3 * pulse(lt, s.tApi + 0.8, s.tSign + 0.4, 0.2));
      const ut = P(lt, s.tSign, s.tSign + 1.0), tp = s.askB.at(1 - eIO(ut));
      const tkPos = ut < 1 ? [tp.x, tp.y + 0.5, tp.z] : [-15, Y + 3.2 + Math.sin(lt * 2) * 0.12, 0.2];
      s.tk.visible = lt > s.tSign; s.tk.position.set(...tkPos); s.tk.rotation.set(0.35, lt * 0.4, 0);
      s.tmr.scale.setScalar(1 - 0.5 * P(lt, s.tSign + 1, d)); s.tmr.rotation.z = lt * 2;
      s.lt1.g.position.set(tkPos[0], tkPos[1] + 1.2, tkPos[2]);
      s.lt1.set(lt > s.tOnly ? 'Pre-signed URL · time-limited · one location' : 'Pre-signed URL · time-limited').show(lt > s.tSign + 0.3 ? 1 : 0);
      // 8 条并行航线
      let landed = 0;
      s.lanes.forEach((ln, i) => {
        const failK = i === s.FI ? pulse(lt, s.start(i) + 0.6 * s.D, s.tRetry, 0.2) : 0;
        ln.draw(eOut(P(lt, s.tSend - 0.4 + i * 0.05, s.tSend + 0.4 + i * 0.05))).flow(lt * 0.9).color(failK > 0.5 ? PAL.red : PAL.amber, 1.2 + failK);
      });
      s.cubes.forEach((c, i) => {
        const [hx, hy, hz] = s.home(i), pop = eBack(P(lt, s.tCut + 0.1 + i * 0.05, s.tCut + 0.5 + i * 0.05));
        const t0 = s.start(i), u = P(lt, t0, t0 + s.D);
        if (lt < t0) { c.at(lerp(-15, hx, pop), lerp(Y + 1.5, hy, pop), lerp(0, hz, pop)).spin(0).tint(PAL.amber).show(pop); return; }
        if (i === s.FI) { // 半路断线
          const uf = Math.min(u, 0.6), pp = s.lanes[i].at(uf), fk = P(lt, t0 + 0.6 * s.D, t0 + 0.6 * s.D + 1.0);
          c.at(pp.x, pp.y - 6 * fk * fk, pp.z).spin(lt * 4).tint(fk > 0 ? PAL.red : PAL.amber).show(1 - P(fk, 0.5, 1));
          s.boom.at(pp.x, pp.y, pp.z).play(fk);
          return;
        }
        const pp = s.lanes[i].at(u); c.at(pp.x, pp.y, pp.z).spin(lt * 3 + i).tint(PAL.amber).show(1 - P(u, 0.9, 1));
        if (u >= 1) landed++;
      });
      // 只重传这一块
      const ur = P(lt, s.tRetry, s.tRetry + 1.3), rp = s.lanes[s.FI].at(eIO(ur));
      const [hx, hy, hz] = s.home(s.FI);
      if (lt < s.tRetry) s.re.at(hx, hy, hz).spin(0).tint(PAL.amber).show(eBack(P(lt, s.tFail + 0.8, s.tFail + 1.2)));
      else s.re.at(rp.x, rp.y, rp.z).spin(lt * 4).tint(PAL.lime).show(1 - P(ur, 0.9, 1));
      if (ur >= 1) landed++;
      s.sl.fill(0.05 + 0.9 * landed / 8);
      s.ls.set(landed === 8 ? '✓ Received 8 / 8' : `Received ${landed} / 8`, landed === 8 ? '#e6ffd6' : '#ffe7b0').show(eOut(P(lt, s.tSend, s.tSend + 0.4)));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tRetry - 0.1, s.tRetry + 0.5)) * outA(lt, d);
      H.card(1330, 560, 530, { tag: 'RESUMABLE UPLOAD', title: 'Resend only the broken one', lines: [['Resent: 1 of 8 chunks (illustrative)', H.COL.mute]], color: H.COL.lime, a, size: 24 });
    },
  },

  // ───────── 任务二：按 GOP 切 ─────────
  gop: {
    mood: 'calm', stage: 'Mission 2 · Cut at GOPs',
    build(K) {
      place(K.root, island({ r: 14, seed: 19, tiles: true }), 0, 0, 0);
      const rail = mesh(new RoundedBoxGeometry(18, 0.3, 1.4, 2, 0.1), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); rail.position.set(0, Y + 0.15, 0); K.root.add(rail);
      const F = Array.from({ length: 16 }, (_, i) => {
        const I = i % 4 === 0, h = I ? 2.0 : 1.5, col = I ? PAL.amber : PAL.cyan;
        const m = new THREE.MeshPhysicalMaterial({ color: col, emissive: col, emissiveIntensity: I ? 0.55 : 0.3, roughness: 0.3, clearcoat: 1 });
        const g = new THREE.Group(); const t = mesh(new RoundedBoxGeometry(0.8, h, 0.22, 2, 0.06), m); t.position.y = h / 2; g.add(t);
        const inner = new THREE.Mesh(new THREE.PlaneGeometry(0.58, h - 0.35), new THREE.MeshBasicMaterial({ color: 0x0c0e2a, transparent: true, opacity: 0.55 })); inner.position.set(0, h / 2, 0.115); g.add(inner);
        place(K.root, g, -7.5 + i, Y + 0.3, 0);
        return { g, m, I, h, col, x: -7.5 + i, gi: Math.floor(i / 4) };
      });
      const arcs = F.map((f, j) => { if (f.I) return null; const i0 = j - (j % 4), a = F[i0]; const b = beam(arc([f.x, Y + 0.3 + f.h + 0.1, 0], [a.x, Y + 0.3 + a.h + 0.1, 0], 0.35 + (j % 4) * 0.22, 10), { color: PAL.cyan, r: 0.045, k: 1.6, segs: 40 }); K.root.add(b.g); return { b, j, i0 }; });
      const blade = () => { const g = new THREE.Group(); const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.2, 1.8), glowMat(0xffffff, 2.6)); p.position.y = 1.6; g.add(p); g.add(halo(0xffffff, 3, 0.5)); K.root.add(g); return g; };
      const b1 = blade(), bG = [0, 1, 2].map(blade);
      const Ilab = F.filter((f) => f.I).map((f) => place(K.root, label('I', { size: 0.6, color: '#ffe7b0', bg: null, font: MONO })));
      const broke = place(K.root, label("✕ Second half can't decode", { size: 0.7, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 0, 0, 0);
      const gl = [0, 1, 2, 3].map((g) => place(K.root, label(`GOP ${g + 1}`, { size: 0.62, color: '#e6ffd6', bg: 'rgba(20,60,20,0.8)', border: PAL.lime }), 0, 0, 0));
      const rings = [0, 1, 2, 3].map(() => place(K.root, ring(2.3, { color: PAL.lime, w: 0.1, k: 1.8 })));
      const tRef = K.say('Later frames depend'), tMid = K.say('Cut in the middle'), tBr = K.say("the second half can't be decoded"), tGop = K.say('So the preprocessor cuts at GOP'), tKey = K.say('Each chunk starts with a key frame'), tInd = K.say('decodes on its own');
      return { F, arcs, b1, bG, Ilab, broke, gl, rings, tRef, tMid, tBr, tGop, tKey, tInd };
    },
    update(s, lt, d, K) {
      const cam = keys(lt, [[0, [-1, 9.5, 20, 2.2, 1.4, 0]], [s.tMid - 0.5, [-1, 9, 18.5, 2, 1.4, 0]], [s.tMid + 0.6, [-1.5, 8.5, 16.5, 1.2, 1.4, 0]], [s.tGop - 0.4, [-1.5, 8.5, 16.5, 1.2, 1.4, 0]], [s.tGop + 1.0, [0.8, 10, 22.5, 3.6, 1.3, 0]], [d, [1.6, 10, 22, 3.8, 1.3, 0]]]);
      K.cam.set(cam.slice(0, 3), cam.slice(3), 42);
      K.fx.dof(0.5, 0.26, 2.0);
      const enter = eOut(P(lt, 0.2, 1.6));
      const cut1 = Math.min(eOut(P(lt, s.tMid + 0.3, s.tMid + 0.9)), 1 - eIO(P(lt, s.tGop - 0.7, s.tGop - 0.15)));
      const split = eOut(P(lt, s.tGop + 0.5, s.tGop + 1.2));
      const off = (f, i) => (1 - enter) * -14 + (i >= 6 ? cut1 * 1.8 : 0) + (f.gi - 1.5) * 1.5 * split;
      const bad = pulse(lt, s.tBr - 0.4, s.tGop - 0.2, 0.3);
      s.F.forEach((f, i) => {
        f.g.position.x = f.x + off(f, i);
        const isBad = (i === 6 || i === 7) && bad > 0.5, ok = split > 0.5 && lt > s.tInd;
        const c = isBad ? PAL.red : f.I && ok ? PAL.lime : f.col;
        f.m.color.set(c); f.m.emissive.set(c); f.m.emissiveIntensity = f.I ? 0.55 + 0.4 * pulse(lt, s.tKey, s.tKey + 1.2, 0.3) : 0.3;
      });
      s.arcs.forEach((a) => {
        if (!a) return; const f = s.F[a.j];
        const broken = a.j >= 6 && a.i0 < 6 && cut1 > 0.02;
        a.b.g.position.x = off(f, a.j);
        a.b.draw(eOut(P(lt, s.tRef - 0.2 + a.j * 0.04, s.tRef + 0.6 + a.j * 0.04))).flow(lt * 0.8).color(broken ? PAL.red : PAL.cyan, 1.6).alpha(broken ? 1 - cut1 * 0.85 : 1);
      });
      // 刀：先切在组中间，再切在组边界
      const drop = (t0) => Math.min(eIn(P(lt, t0, t0 + 0.3)), 1 - eOut(P(lt, t0 + 0.55, t0 + 0.9)));
      const k1 = drop(s.tMid); s.b1.visible = k1 > 0.01; s.b1.position.set(-2, Y + 0.3 + (1 - k1) * 5, 0);
      s.bG.forEach((b, j) => { const k = drop(s.tGop + 0.1 + j * 0.08); b.visible = k > 0.01; b.position.set(-4 + j * 4, Y + 0.3 + (1 - k) * 5, 0); });
      K.cam.shake(0.08 * (pulse(lt, s.tMid + 0.25, s.tMid + 0.6, 0.1)));
      s.Ilab.forEach((l, g) => { const f = s.F[g * 4]; l.g.position.set(f.g.position.x, Y + 0.3 + f.h + 0.9, 0); l.show(eOut(P(lt, s.tRef - 0.5, s.tRef))); });
      s.broke.g.position.set(-1 + 1.8 * cut1, Y + 3.4, 0); s.broke.show(bad);
      s.gl.forEach((l, g) => { const x = -7.5 + g * 4 + 1.5 + (g - 1.5) * 1.5 * split; l.g.position.set(x, Y - 0.2, 2.2); l.set(lt > s.tInd ? `✓ GOP ${g + 1}` : `GOP ${g + 1}`); l.show(eOut(P(lt, s.tKey - 0.2 + g * 0.12, s.tKey + 0.3 + g * 0.12))); });
      s.rings.forEach((r, g) => { const x = -7.5 + g * 4 + 1.5 + (g - 1.5) * 1.5 * split; r.g.position.set(x, Y + 0.02, 0); r.show(eBack(P(lt, s.tInd - 0.2 + g * 0.1, s.tInd + 0.3 + g * 0.1))); });
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tRef - 0.2, s.tGop + 0.4, 0.4);
      H.card(1330, 360, 530, { tag: 'FRAMES (ILLUSTRATIVE)', title: 'Frames depend on others', lines: [['Gold: key frame, a full picture', H.COL.amber], ['Cyan: needs earlier frames', H.COL.cyan]], color: H.COL.cyan, a, size: 23 });
      const b = eOut(P(lt, s.tInd - 0.1, s.tInd + 0.5)) * outA(lt, d);
      H.card(1330, 360, 530, { tag: 'GOP · GROUP OF PICTURES', title: 'Each starts at a key frame', lines: [['Decodes and transcodes alone', H.COL.lime], ['4 frames per group (illustrative)', H.COL.mute]], color: H.COL.lime, a: b, size: 23 });
    },
  },

  // ───────── DAG ─────────
  dag: {
    mood: 'calm', stage: 'Transcode · The DAG',
    build(K) {
      place(K.root, island({ r: 15, seed: 23, tiles: true }), 0, 0, 0);
      const N = [
        { n: 'Original', x: -11, z: 0, c: PAL.amber, from: -1, tier: 0 },
        { n: 'Video', x: -3, z: -5, c: PAL.cyan, from: 0, tier: 1 }, { n: 'Audio', x: -3, z: 0.5, c: PAL.cyan, from: 0, tier: 1 }, { n: 'Metadata', x: -3, z: 6, c: PAL.cyan, from: 0, tier: 1 },
        { n: 'Video encodes ×N', x: 6.5, z: -9, c: PAL.indigo, from: 1, tier: 2 }, { n: 'Thumbnail', x: 6.5, z: -4.5, c: PAL.indigo, from: 1, tier: 2 }, { n: 'Watermark', x: 6.5, z: 0, c: PAL.indigo, from: 1, tier: 2 }, { n: 'Audio encode', x: 6.5, z: 4.5, c: PAL.indigo, from: 2, tier: 2 },
      ];
      for (const nd of N) {
        const g = new THREE.Group(); place(K.root, g, nd.x, Y, nd.z);
        const ped = mesh(new THREE.CylinderGeometry(1.25, 1.45, 0.7, 6), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); ped.position.y = 0.35; g.add(ped);
        nd.rm = glowMat(nd.c, 1.2); const rg = new THREE.Mesh(new THREE.TorusGeometry(1.27, 0.06, 8, 6), nd.rm); rg.rotation.x = Math.PI / 2; rg.position.y = 0.72; g.add(rg);
        nd.pips = Array.from({ length: 12 }, (_, k) => { const a = (k / 12) * Math.PI * 2; const pm = glowMat(nd.c, 0.3); const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.2), pm); p.position.set(Math.cos(a) * 0.95, 0.76, Math.sin(a) * 0.95); g.add(p); return pm; });
        nd.core = nd.tier === 0 ? null : chunk(nd.c, 0.75); if (nd.core) { nd.core.g.position.y = 1.6; g.add(nd.core.g); }
        if (nd.tier === 0) { nd.reel = reel(0.75); nd.reel.g.position.y = 0.7; g.add(nd.reel.g); }
        nd.g = g; nd.lab = place(K.root, label(nd.n, { size: 0.62, color: '#ffffff', border: nd.c }), nd.x, Y + 3.1, nd.z);
      }
      const E = N.filter((nd) => nd.from >= 0).map((nd) => { const a = N[nd.from]; const b = beam(arc([a.x + 1, Y + 1.2, a.z], [nd.x - 1, Y + 1.2, nd.z], 1.4), { color: nd.c, r: 0.07, k: 1.8, segs: 80 }); K.root.add(b.g); const pk = place(K.root, chunk(a.c, 0.45)); return { nd, b, pk }; });
      const zone = (x, w, col) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 19), glowMat(col, 0.5, { opacity: 0.16, additive: true })); m.rotation.x = -Math.PI / 2; m.position.set(x, Y + 0.03, -1.5); K.root.add(m); return m; };
      const Z = [zone(-3, 4.4, PAL.cyan), zone(6.5, 4.4, PAL.indigo)];
      const ZL = [place(K.root, label('Stage 1', { size: 0.6, color: '#cff6ff', bg: null }), -3, Y + 0.3, 9.6), place(K.root, label('Stage 2', { size: 0.6, color: '#e0e1ff', bg: null }), 6.5, Y + 0.3, 9.6)];
      const par = place(K.root, label('4 run at once', { size: 0.8, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 6.5, Y + 4.6, -2.2);
      const tG = K.say('directed acyclic graph'), tS = K.say('The original splits'), tV = K.say('The video then branches'), tP = K.say('Tasks with no dependencies');
      return { N, E, Z, ZL, par, tG, tS, tV, tP };
    },
    update(s, lt, d, K) {
      const a = lerp(-0.42, 0.18, eIO(P(lt, 0, d)));
      K.cam.set([Math.sin(a) * 27 + 1, lerp(20, 22, eIO(P(lt, 0, d))), Math.cos(a) * 27 - 1], [2.8, 1.2, -4.2], 40);
      K.fx.dof(0.5, 0.3, 1.8);
      const tierT = [[0, 0], [s.tS + 0.7, s.tS + 2.2], [s.tV + 0.9, s.tP + 1.4]];
      s.N.forEach((nd, i) => {
        const appear = nd.tier === 0 ? 1 : eBack(P(lt, s.tG - 0.3 + i * 0.1, s.tG + 0.2 + i * 0.1));
        nd.g.scale.setScalar(Math.max(0.001, appear)); nd.g.visible = appear > 0.01;
        const [a0, a1] = tierT[nd.tier]; const prog = nd.tier === 0 ? 1 : P(lt, a0, a1), done = prog >= 1;
        const n = Math.floor(prog * 12);
        nd.pips.forEach((pm, k) => setGlow(pm, done ? PAL.lime : nd.c, k < n ? 2.4 : 0.3));
        setGlow(nd.rm, done && nd.tier > 0 ? PAL.lime : nd.c, 1.2 + (prog > 0 && !done ? 1.2 : 0));
        if (nd.core) nd.core.spin(prog > 0 && !done ? lt * 4 : lt * 0.6).tint(done ? PAL.lime : nd.c, 0.5).at(0, 1.6 + Math.sin(lt * 2 + i) * 0.1, 0);
        if (nd.reel) nd.reel.roll(lt * 0.8);
        nd.lab.show(appear > 0.5 ? 1 : 0);
      });
      s.E.forEach(({ nd, b, pk }, j) => {
        const t0 = nd.tier === 1 ? s.tS : s.tV;
        b.draw(eOut(P(lt, s.tG - 0.1 + j * 0.1, s.tG + 0.6 + j * 0.1))).flow(lt * 0.7).alpha(0.45 + 0.55 * pulse(lt, t0, t0 + 1.6, 0.3));
        const u = P(lt, t0, t0 + 0.9), pp = b.at(eIO(u)); pk.at(pp.x, pp.y, pp.z).spin(lt * 3).show(u > 0 && u < 1 ? 1 : 0);
      });
      s.Z[0].visible = lt > s.tS; s.Z[0].material.opacity = 0.16 * eOut(P(lt, s.tS, s.tS + 0.6)) * (1 + pulse(lt, s.tS, s.tS + 2.4, 0.3));
      s.Z[1].visible = lt > s.tV; s.Z[1].material.opacity = 0.16 * eOut(P(lt, s.tV, s.tV + 0.6)) * (1 + pulse(lt, s.tP, d, 0.3));
      s.ZL[0].show(eOut(P(lt, s.tS, s.tS + 0.5))); s.ZL[1].show(eOut(P(lt, s.tV, s.tV + 0.5)));
      s.par.show(eOut(P(lt, s.tP + 0.2, s.tP + 0.7)));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tP + 0.6, s.tP + 1.2)) * outA(lt, d);
      H.card(1330, 400, 530, { tag: 'DAG (ILLUSTRATIVE)', title: 'No dependency, parallel', lines: [['Stage 1: video · audio · metadata', H.COL.cyan], ['Stage 2: encodes · thumbnail · watermark', H.COL.indigo]], color: H.COL.lime, a, size: 22 });
    },
  },

  // ───────── worker 并行 + 重试 ─────────
  workers: {
    mood: 'action', stage: 'Transcode · Parallel Workers',
    build(K) {
      place(K.root, island({ r: 16, seed: 29, tiles: true }), 0, 0, 0);
      const tmp = place(K.root, silo({ r: 1.6, h: 3.6, color: PAL.indigo }), -12.5, Y, 4.5);
      const out = place(K.root, silo({ r: 1.8, h: 4.0, color: PAL.cyan }), 8.8, Y, 5.5);
      const belt = mesh(new RoundedBoxGeometry(7.6, 0.4, 1.8, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); belt.position.set(-6.7, Y + 0.2, 4.5); K.root.add(belt);
      const stripes = Array.from({ length: 12 }, () => { const st = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 1.6), glowMat(PAL.indigo, 0.9)); K.root.add(st); return st; });
      const hub = new THREE.Group(); place(K.root, hub, -1.5, Y, 4.5);
      hub.add(mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.6, 24), mat(0x2b2a5a, { rough: 0.3, clearcoat: 1 }))).position.y = 0.3;
      const arm = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.1, 8, 3), glowMat(PAL.amber, 2.2)); arm.rotation.x = Math.PI / 2; arm.position.y = 0.75; hub.add(arm);
      const WP = [[-4.5, -4.5], [0.5, -5.8], [5.5, -4.5]];
      const W = WP.map(([x, z], i) => place(K.root, station(40 + i), x, Y, z));
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.6), glowMat(PAL.lime, 0.5, { opacity: 0.18, additive: true })); pad.rotation.x = -Math.PI / 2; pad.position.set(4.3, Y + 0.03, 5.2); K.root.add(pad);
      const L = [
        place(K.root, label('Temp storage', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), -12.5, Y + 5.2, 4.5),
        place(K.root, label('Task queue', { size: 0.6, color: '#e0e1ff', bg: null }), -6.7, Y - 0.2, 6.6),
        place(K.root, label('Scheduler', { size: 0.6, color: '#ffe7b0', bg: null }), -1.5, Y - 0.2, 6.9),
        ...WP.map(([x, z], i) => place(K.root, label(`worker ${i + 1}`, { size: 0.6, color: '#cff6ff', border: PAL.cyan }), x, Y + 5.6, z)),
        place(K.root, label('Transcoded storage', { size: 0.62, color: '#cff6ff', border: PAL.cyan }), 8.8, Y - 0.3, 8.2),
      ];
      const ts = K.say('puts tasks into') + 0.2, tFail = K.say('If a task fails'), tRetry = K.say("it's retried from there"), tDone = K.say("When everything's done"), tSch = K.say('It matches each task'), tTmp = K.say('Intermediate results');
      // 确定性模拟：8 个切片任务、3 个 worker，切片 5 第一次失败（示意）
      const sim = (R) => {
        const F = [ts + 1.0, ts + 1.3, ts + 1.6], q = Array.from({ length: 8 }, (_, i) => ({ task: i + 1, emerge: ts + i * 0.28, retry: false })), A = [];
        let done = 0;
        while (q.length) {
          q.sort((a, b) => a.emerge - b.emerge); const it = q.shift();
          let w = 0; for (let k = 1; k < 3; k++) if (F[k] < F[w]) w = k;
          const start = Math.max(F[w], it.emerge + 1.4), end = start + R, ok = !(it.task === 5 && !it.retry);
          A.push({ ...it, w, start, disp: start - 0.8, end, ok }); F[w] = end + 0.15;
          if (!ok) q.push({ task: 5, emerge: Math.max(end + 0.4, tRetry), retry: true });
        }
        return A;
      };
      let best = null, bestE = 1e9;
      for (let R = 1.0; R <= 2.8; R += 0.05) { const A = sim(R), f = A.find((a) => !a.ok); const e = Math.abs(f.end - (tFail + 0.3)); if (e < bestE) { bestE = e; best = A; } }
      const A = best;
      let order = 0; for (const a of [...A].sort((x, y) => x.end - y.end)) if (a.ok) a.slot = order++;
      const crates = A.map(() => place(K.root, chunk(PAL.amber, 0.9)));
      const boom = place(K.root, burst({ color: PAL.red, n: 24, spread: 2, up: 2.4 }));
      const tb = beam(arc([-12.5, Y + 3.8, 4.5], [-10.4, Y + 0.8, 4.5], 1.4, 4), { color: PAL.indigo, r: 0.08, k: 2 }); K.root.add(tb.g);
      const ob = beam(arc([4.5, Y + 1, 5.2], [8.8, Y + 4.2, 5.5], 2.5, 6), { color: PAL.lime, r: 0.1, k: 2 }); K.root.add(ob.g);
      return { tmp, out, stripes, hub, arm, W, WP, pad, L, A, crates, boom, tb, ob, ts, tFail, tRetry, tDone, tSch, tTmp };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-5, -2, p), lerp(14.5, 13.5, p), lerp(22, 21, p)], [lerp(-1.4, -0.4, p), 1.2, -1.5], 46);
      K.fx.dof(0.5, 0.3, 1.8);
      s.stripes.forEach((st, k) => st.position.set(-10.3 + ((k * 0.65 + lt * 0.9) % 7.2), Y + 0.42, 4.5));
      s.arm.rotation.z = lt * 1.5; s.L.forEach((l) => l.show(1));
      const qx = (slot) => -3.9 - slot * 1.05, wTop = (w) => [s.WP[w][0], Y + 3.75, s.WP[w][1]];
      const padP = (slot) => [3.2 + (slot % 4) * 0.75, Y + 0.45, 4.6 + Math.floor(slot / 4) * 1.0];
      const busy = [0, 0, 0], fail = [0, 0, 0];
      let finished = 0;
      s.A.forEach((a, i) => {
        const c = s.crates[i];
        if (lt < a.emerge) { c.show(0); return; }
        if (lt < a.disp) { // 排队：前面的人离开后往前挪
          let q = 0; for (const o of s.A) if (o !== a && o.emerge < a.emerge && lt >= o.emerge) q += 1 - eIO(P(lt, o.disp, o.disp + 0.4));
          const e = eOut(P(lt, a.emerge, a.emerge + 0.9)), x = lerp(-11.2, qx(q), e);
          c.at(x, Y + 0.85 + hop(P(lt, a.emerge, a.emerge + 0.9)) * 1.2 * (1 - P(lt, a.emerge + 0.45, a.emerge + 0.9)) + (e < 0.5 ? (1 - e * 2) * 2.4 : 0), 4.5).spin(0).tint(a.retry ? PAL.amber : PAL.amber).show(eBack(P(lt, a.emerge, a.emerge + 0.3)));
          return;
        }
        if (lt < a.start) { // 调度器 → worker
          const k = P(lt, a.disp, a.start), [wx, wy, wz] = wTop(a.w);
          c.at(lerp(qx(0), wx, eIO(k)), lerp(Y + 0.85, wy, eIO(k)) + hop(k) * 2.5, lerp(4.5, wz, eIO(k))).spin(lt * 3).tint(PAL.amber).show(1);
          return;
        }
        if (lt < a.end) { const [wx, wy, wz] = wTop(a.w); busy[a.w] = 1; c.at(wx, wy + 0.1 * Math.sin(lt * 9), wz).spin(lt * 6).tint(PAL.amber).show(1); return; }
        if (!a.ok) { const [wx, wy, wz] = wTop(a.w), k = P(lt, a.end, a.end + 1.0); fail[a.w] = pulse(lt, a.end, a.end + 1.4, 0.15); c.at(wx, wy + hop(k) * 1.2, wz + k * 1.5).spin(lt * 6).tint(PAL.red).show(1 - P(k, 0.5, 1)); s.boom.at(wx, wy, wz).play(k); return; }
        const k = P(lt, a.end, a.end + 0.8), [wx, wy, wz] = wTop(a.w), [px, py, pz] = padP(a.slot), kd = P(lt, s.tDone + a.slot * 0.08, s.tDone + 0.9 + a.slot * 0.08);
        finished++;
        if (kd <= 0) c.at(lerp(wx, px, eIO(k)), lerp(wy, py, eIO(k)) + hop(k) * 2, lerp(wz, pz, eIO(k))).spin(lt * 2 * (1 - k)).tint(PAL.lime).show(1);
        else { const pp = s.ob.at(eIO(kd)); c.at(pp.x, pp.y, pp.z).spin(lt * 3).tint(PAL.lime).show(1 - P(kd, 0.85, 1)); }
      });
      s.W.forEach((w, i) => { w.set(lt + i, busy[i], fail[i] > 0.3 ? PAL.red : busy[i] ? PAL.amber : PAL.cyan); w.blink(lt); w.hot(fail[i]); });
      const retryPull = pulse(lt, s.tRetry - 0.4, s.tRetry + 1.2, 0.2);
      s.tb.draw(Math.max(eOut(P(lt, s.ts - 0.2, s.ts + 0.4)) * (1 - P(lt, s.ts + 2.8, s.ts + 3.2)), retryPull)).flow(lt).color(retryPull > 0.1 ? PAL.amber : PAL.indigo, 2);
      s.tmp.fill(0.75 - 0.4 * P(lt, s.ts, s.ts + 2.5)); s.tmp.color(retryPull > 0.1 ? PAL.amber : PAL.indigo);
      s.ob.draw(eOut(P(lt, s.tDone - 0.3, s.tDone + 0.3))).flow(lt);
      s.out.fill(0.05 + 0.85 * eOut(P(lt, s.tDone + 0.6, s.tDone + 1.8)));
      s.pad.material.opacity = 0.18 * (1 - P(lt, s.tDone + 0.8, s.tDone + 1.4));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.ts + 0.6, s.ts + 1.2)) * outA(lt, d);
      if (a <= 0) return;
      const x0 = 1340, y0 = 200, w = 520;
      H.panel(x0, y0, w, 290, { accent: H.COL.cyan, a });
      H.txt('Running queue', x0 + 24, y0 + 42, { size: 22, weight: 800, color: H.COL.cyan, a });
      H.txt('illustrative', x0 + w - 24, y0 + 42, { size: 20, align: 'right', color: H.COL.mute, a });
      for (let w0 = 0; w0 < 3; w0++) {
        const run = s.A.find((r) => r.w === w0 && lt >= r.start && lt < r.end + (r.ok ? 0 : 1.0)), y = y0 + 96 + w0 * 56;
        const failNow = run && !run.ok && lt >= run.end;
        H.txt(`worker ${w0 + 1}`, x0 + 24, y, { size: 24, weight: 700, a });
        H.txt(run ? (failNow ? `chunk ${run.task} failed` : `chunk ${run.task}${run.retry ? ' retry' : ''}`) : 'idle', x0 + 170, y, { size: 24, weight: 700, color: failNow ? H.COL.red : run ? H.COL.amber : H.COL.mute, a });
        if (run && !failNow) H.statBar(x0 + 330, y, 160, '', P(lt, run.start, run.end), { color: H.COL.amber, a, size: 20 });
      }
      const waiting = s.A.filter((r) => lt >= r.emerge && lt < r.disp).length, doneN = s.A.filter((r) => r.ok && lt >= r.end).length;
      H.txt(`Queue: ${waiting} waiting · done ${doneN} / 8`, x0 + 24, y0 + 266, { size: 22, color: H.COL.mute, a });
    },
  },

  // ───────── 首领：幽灵 404 ─────────
  ready: {
    mood: 'boss', stage: 'Boss · Ghost 404',
    build(K) {
      place(K.root, island({ r: 15, seed: 31, top: 0x4a2f4e }), 0, 0, 0);
      const base = mesh(new RoundedBoxGeometry(8.4, 0.5, 3.0, 3, 0.15), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); base.position.set(-6.3, Y + 0.25, -1.5); K.root.add(base);
      const names = ['360p', '720p', '1080p', 'Manifest'], cols = [PAL.cyan, PAL.cyan, PAL.cyan, PAL.amber];
      const slots = names.map((n, i) => {
        const x = -9 + i * 1.9, t = place(K.root, tank({ r: 0.7, h: 2.8, color: cols[i] }), x, Y + 0.5, -1.5);
        const fm = glowMat(cols[i], 1.8), f = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 1, 32), fm); K.root.add(f);
        const l = place(K.root, label(n, { size: 0.6, color: '#ffffff', border: cols[i] }), x, Y - 0.1, 0.9);
        return { x, t, f, fm, l, col: cols[i] };
      });
      const ls = place(K.root, label('Transcoded storage', { size: 0.62, color: '#cff6ff', bg: null }), -6.3, Y + 4.9, -1.5);
      const road = mesh(new RoundedBoxGeometry(11, 0.12, 1.8, 2, 0.05), mat(0x2a2850, { rough: 0.6 })); road.position.set(2, Y + 0.06, 2.2); K.root.add(road);
      // 检查杆：杆臂横跨道路，抬起放行
      const gt = { g: new THREE.Group(), arm: new THREE.Group() }; place(K.root, gt.g, 1.2, Y, 3.6);
      gt.g.add(mesh(new RoundedBoxGeometry(0.6, 1.8, 0.6, 2, 0.12), mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 }))).position.y = 0.9;
      gt.lampM = glowMat(PAL.amber, 2.4); const lb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), gt.lampM); lb.position.y = 2.0; gt.g.add(lb);
      gt.arm.position.y = 1.4; gt.g.add(gt.arm); gt.armM = glowMat(PAL.amber, 2.0);
      for (let k = 0; k < 5; k++) { const seg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.6), k % 2 ? mat(0xf4f1ff, { rough: 0.4 }) : gt.armM); seg.position.z = -0.4 - k * 0.6; gt.arm.add(seg); }
      gt.lab = place(K.root, label('Check: on disk + verified', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), 1.2, Y + 4.4, 3.6);
      const sc = place(K.root, screen(3.8, 2.3), 9, Y, -0.6); sc.g.rotation.y = -0.3;
      const viewer = place(K.root, bit({ color: PAL.cyan, scale: 1.2 }));
      const msg = place(K.root, bit({ color: PAL.indigo, scale: 1.0 })); const env = chunk(PAL.indigo, 0.45); env.g.position.y = 1.35; msg.g.add(env.g);
      const lm = place(K.root, label('Completion event', { size: 0.6, color: '#e0e1ff', border: PAL.indigo }), 0, 0, 0);
      const gh = place(K.root, ghost());
      const lnd = place(K.root, label('✕ File not on disk yet', { size: 0.72, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), -6.3, Y + 6.0, -1.5);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }));
      const pop = place(K.root, burst({ color: PAL.lime, n: 36, spread: 3.5, up: 3.5, seed: 7 }));
      const tEvt = K.say('The completion event'), tNot = K.say("the video isn't on disk yet"), tSee = K.say('The user sees ready'), tClick = K.say('clicks, and gets'), tFix = K.say('To beat it'), tPer = K.say('are persisted'), tVer = K.say('and verified'), tRdy = K.say('Only then publish ready'), tLate = K.say('Higher resolutions');
      return { slots, ls, gt, sc, viewer, msg, env, lm, gh, lnd, boom, pop, tEvt, tNot, tSee, tClick, t404: tClick + 0.6, tFix, tPer, tVer, tRdy, tLate };
    },
    update(s, lt, d, K) {
      const bad = lt < s.tFix, win = P(lt, s.tRdy + 1.2, s.tRdy + 2.4);
      K.fx.mood(0xff2244, 0.55 * (1 - win) + 0.1 * Math.sin(lt * 2) * (1 - win));
      const cam = keys(lt, [[0, [-0.5, 11, 24, 1.5, 2.6, 0]], [s.t404 - 0.4, [2, 10, 20, 3.5, 2.8, 0]], [s.tFix, [2, 10, 20, 3.5, 2.8, 0]], [s.tFix + 1.0, [0.5, 11, 24, 1.5, 2.6, 0]], [d, [2.5, 10.5, 23, 2, 2.6, 0]]]);
      K.cam.set(cam.slice(0, 3), cam.slice(3), 42);
      K.fx.dof(0.5, 0.28, 2.0);
      const rw = pulse(lt, s.tFix - 0.1, s.tFix + 0.7, 0.2); K.fx.flash(0.6, 0.8, 1, rw * 0.35);
      K.cam.shake(0.3 * pulse(lt, s.t404, s.t404 + 0.9, 0.15));
      K.fx.flash(1, 0.15, 0.25, 0.25 * pulse(lt, s.t404, s.t404 + 0.4, 0.1) + rw * 0.0);
      // 存储槽进度
      const fills = bad ? [0.3, 0.2, 0.08, 0].map((v, i) => v + 0.1 * P(lt, 0, s.tFix)) : [
        lerp(0.4, 1, eIO(P(lt, s.tFix + 0.6, s.tPer))), lerp(0.3, 1, eIO(P(lt, s.tFix + 0.6, s.tPer + 0.6))), lerp(0.18, 0.6, P(lt, s.tFix + 0.6, s.tRdy)) + 0.4 * eIO(P(lt, s.tLate, s.tLate + 2.2)), eIO(P(lt, s.tPer - 0.4, s.tVer - 0.2)),
      ];
      const verified = !bad && lt > s.tVer;
      s.slots.forEach((sl, i) => {
        const k = clamp(fills[i]), h = Math.max(0.01, 2.4 * k); sl.f.scale.y = h; sl.f.position.set(sl.x, Y + 0.5 + 0.45 + h / 2, -1.5); sl.f.visible = k > 0.01;
        const ok = (verified && i !== 2) || (i === 2 && !bad && fills[2] >= 0.999);
        setGlow(sl.fm, ok ? PAL.lime : sl.col, 1.8); sl.t.color(ok ? PAL.lime : sl.col);
        sl.l.set(ok ? `✓ ${['360p', '720p', '1080p', 'Manifest'][i]}` : ['360p', '720p', '1080p', 'Manifest'][i], ok ? '#e6ffd6' : '#ffffff').show(1);
      });
      s.ls.show(1);
      s.lnd.show(bad ? pulse(lt, s.tNot, s.tFix - 0.2, 0.25) : 0);
      // 送信的小精灵
      let mx, my = Y, mt = 0;
      if (bad) { const k = P(lt, s.tEvt, s.tEvt + 1.3); mx = lerp(-2, 6.4, eIO(k)); mt = k; }
      else { const k1 = P(lt, s.tFix + 0.5, s.tFix + 1.3), k2 = P(lt, s.tRdy, s.tRdy + 1.2); mx = k2 > 0 ? lerp(-0.2, 6.4, eIO(k2)) : lerp(-2, -0.2, eIO(k1)); mt = k2 > 0 ? k2 : k1; }
      const moving = mt > 0 && mt < 1;
      s.msg.at(mx, my + (moving ? hop((lt * 2.8) % 1) * 0.35 : 0), 2.2).face(Math.PI / 2).show(1);
      s.lm.g.position.set(mx, Y + 2.8, 2.2); s.lm.show(1);
      // 关卡门：修复阶段才出现
      const gk = bad ? 0 : eBack(P(lt, s.tFix + 0.3, s.tFix + 0.9)), up = bad ? 0 : eOut(P(lt, s.tRdy - 0.2, s.tRdy + 0.4));
      s.gt.g.visible = gk > 0.02; s.gt.g.scale.set(1, Math.max(0.01, gk), 1); s.gt.arm.rotation.x = up * 1.35;
      const gc = lt > s.tRdy - 0.2 ? PAL.lime : PAL.amber; setGlow(s.gt.lampM, gc, 2.4); setGlow(s.gt.armM, gc, 2.0);
      s.gt.lab.set(lt > s.tRdy - 0.2 ? '✓ Publish ready' : 'Check: on disk + verified', lt > s.tRdy - 0.2 ? '#e6ffd6' : '#ffe7b0').show(gk > 0.5 ? 1 : 0);
      // 屏幕与观众
      const vx = 6.8, vz = 3.2, click = bad ? P(lt, s.tClick, s.tClick + 0.5) : P(lt, s.tRdy + 1.3, s.tRdy + 1.8);
      s.viewer.at(vx, Y + hop(click) * 0.9, vz).look(9, -0.6).squash(click > 0.9 && click < 1 ? 0.8 : 1).tint(bad && lt > s.t404 ? PAL.red : PAL.cyan, bad && lt > s.t404 ? 0.45 : 0.32).show(1);
      if (bad) s.sc.mode(lt > s.t404 ? '404' : lt > s.tSee ? 'play' : 'off', lt > s.t404 ? 'Video not found' : lt > s.tSee ? 'Ready to play' : '');
      else if (lt < s.tRdy + 1.2) s.sc.mode('off');
      else if (lt < s.tRdy + 1.8) s.sc.mode('ready', fills[2] >= 0.999 ? '360p · 720p · 1080p' : '360p · 720p');
      else s.sc.mode('playing', fills[2] >= 0.999 ? '1080p is live' : '360p · 720p', P(lt, s.tRdy + 1.8, d + 6));
      s.boom.at(9, Y + 3.4, 0).play(bad ? P(lt, s.t404, s.t404 + 1.1) : 0);
      // 幽灵：404 时从屏幕里冒出；ready 时被击散
      const gIn = bad ? eBack(P(lt, s.t404 + 0.1, s.t404 + 0.7)) : 1 - P(lt, s.tRdy + 1.2, s.tRdy + 1.5);
      s.gh.at(10.8 + Math.sin(lt * 1.3) * 0.4, Y + 2.2 + Math.sin(lt * 2.2) * 0.3 + (bad ? (1 - gIn) * -1 : 0), 1.8).show((bad ? lt > s.t404 : true) ? gIn : 0);
      s.gh.g.rotation.y = Math.sin(lt * 1.6) * 0.3;
      s.pop.at(10.8, Y + 3, 1.8).play(bad ? 0 : P(lt, s.tRdy + 1.2, s.tRdy + 2.4));
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.t404 + 0.4, s.tFix - 0.1, 0.3);
      H.card(1330, 610, 530, { tag: 'BUG · JUMPED THE GUN', title: 'Playable ≠ on disk', lines: [['Event first, file still writing', H.COL.mute]], color: H.COL.red, a, size: 24 });
      const b = eOut(P(lt, s.tVer, s.tVer + 0.5)) * outA(lt, d);
      H.card(1330, 610, 530, { tag: 'READY CONDITIONS', title: 'Persist, then publish', lines: [['✓ Required versions persisted', H.COL.lime], ['✓ Manifest persisted', H.COL.lime], ['✓ Verified', H.COL.lime]], color: H.COL.lime, a: b, size: 23 });
      const rr = pulse(lt, s.tFix - 0.1, s.tFix + 1.0, 0.2);
      if (rr > 0) { H.x.save(); H.x.globalAlpha = rr; for (let i = 0; i < 18; i++) { H.x.fillStyle = `rgba(160,220,255,${0.05 + rnd(i + Math.floor(lt * 20)) * 0.08})`; H.x.fillRect(0, rnd(i * 3 + Math.floor(lt * 30)) * 1080, 1920, 2 + rnd(i) * 6); } H.x.restore(); H.txt('↺ Reload save', 960, 560, { size: 64, weight: 800, align: 'center', color: '#bfe8ff', a: rr, glow: 24 }); }
    },
  },

  // ───────── 任务三：自适应码率 ─────────
  abr: {
    mood: 'action', stage: 'Mission 3 · Adaptive Bitrate',
    build(K) {
      place(K.root, island({ r: 18, seed: 37, tiles: true }), 4, 0, 0);
      const LY = [Y + 0.35, Y + 1.55, Y + 2.75], LZ = [2.8, 0, -2.8], cols = [PAL.cyan, PAL.indigo, PAL.amber], names = ['360p', '720p', '1080p'];
      for (let q = 0; q < 3; q++) { const st = mesh(new RoundedBoxGeometry(31, LY[q] - Y + 0.05, 2.6, 2, 0.1), mat([0x2a2850, 0x2d2b58, 0x302e60][q], { rough: 0.95, clearcoat: 0 })); st.position.set(4.5, Y + (LY[q] - Y) / 2, LZ[q]); K.root.add(st); }
      const NS = 16, X = (i) => -9 + i * 1.8;
      const tiles = [];
      for (let q = 0; q < 3; q++) for (let i = 0; i < NS; i++) {
        const m = new THREE.MeshPhysicalMaterial({ color: cols[q], emissive: cols[q], emissiveIntensity: 0.25, roughness: 0.75, clearcoat: 0 });
        const t = mesh(new RoundedBoxGeometry(1.4, 0.3, 1.9, 2, 0.08), m); t.position.set(X(i), LY[q] + 0.15, LZ[q]); K.root.add(t); tiles.push({ t, m, q, i });
      }
      const LL = names.map((n, q) => place(K.root, label(n, { size: 0.62, color: '#ffffff', border: cols[q] }), -11.6, LY[q] + 0.8, LZ[q]));
      const pl = place(K.root, bit({ color: PAL.cyan, scale: 1.1 }));
      const man = holo(3.6, 2.4, { px: 110, color: PAL.amber }); place(K.root, man, -12.5, Y + 4.4, 0);
      man.draw('m', (x, W, H) => { x.fillStyle = 'rgba(14,16,44,0.9)'; x.fillRect(0, 0, W, H); x.fillStyle = '#ffc04d'; x.font = `800 ${H * 0.13}px ${MONO}`; x.fillText('#MANIFEST', W * 0.08, H * 0.2); x.font = `600 ${H * 0.12}px ${MONO}`; x.fillStyle = '#ffffff'; ['1080p  seg 1..N', ' 720p  seg 1..N', ' 360p  seg 1..N'].forEach((l, i) => x.fillText(l, W * 0.08, H * (0.42 + i * 0.18))); x.fillStyle = '#ffc04d'; x.fillRect(0, 0, W, 6); });
      const lman = place(K.root, label('Manifest', { size: 0.62, color: '#ffe7b0', border: PAL.amber }), -12.5, Y + 6.2, 0);
      const lpro = place(K.root, label('MPEG-DASH · Apple HLS', { size: 0.58, color: '#ffe7b0', bg: 'rgba(40,30,8,0.85)' }), -12.5, Y + 2.4, 0.5);
      const cloud = new THREE.Group(); K.root.add(cloud);
      const cm = mat(0x4a4870, { rough: 0.9, clearcoat: 0 });
      [[0, 0, 0, 1.6], [1.5, -0.2, 0.3, 1.2], [-1.5, -0.3, 0.2, 1.1], [0.6, 0.6, -0.4, 1.1], [-0.7, 0.4, 0.5, 1.0]].forEach(([x, y, z, r]) => { const sp = mesh(new THREE.SphereGeometry(r, 20, 14), cm); sp.position.set(x, y, z); cloud.add(sp); });
      const rain = Array.from({ length: 22 }, () => { const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.7, 0.05), glowMat(0x9ab0ff, 1.4, { opacity: 0.7 })); K.root.add(r); return r; });
      const tMan = K.say('fetches the manifest'), tSeg = K.say('one segment at a time'), tPro = K.say('over protocols like'), tAbr = K.say('Adaptive bitrate'), tDrop = K.say('When the network slows'), tUp = K.say('When it recovers'), tGoal = K.say('The goal: fewer stalls');
      const T = (K.vEnd + 0.6 - tSeg) / (NS - 1.5);
      const tq = (t) => (t < tSeg + T ? 1 : t < tDrop + 0.2 ? 2 : t < tDrop + 0.2 + T ? 1 : t < tUp + 0.2 ? 0 : t < tUp + 0.2 + T ? 1 : 2);
      const seg = Array.from({ length: NS }, (_, i) => { const t = tSeg + i * T; return { t, q: tq(t) }; });
      const net = (t) => (t < tDrop - 0.3 ? 1 : t < tUp - 0.3 ? lerp(1, 0.22, eIO(P(t, tDrop - 0.3, tDrop + 0.6))) : lerp(0.22, 1, eIO(P(t, tUp - 0.3, tUp + 0.8))));
      return { LY, LZ, X, NS, tiles, LL, pl, man, lman, lpro, cloud, rain, tMan, tSeg, tPro, tAbr, tDrop, tUp, tGoal, T, seg, net };
    },
    update(s, lt, d, K) {
      // 播放头：在段与段之间跳跃
      const f = clamp((lt - s.tSeg) / s.T, -1, s.NS - 1), i0 = Math.floor(Math.max(0, f)), k = f - i0;
      const A = s.seg[i0], B = s.seg[Math.min(s.NS - 1, i0 + 1)];
      let px, py, pz;
      if (f < 0) { const e = eOut(P(lt, s.tMan, s.tSeg)); px = lerp(-12.5, s.X(0), e); py = lerp(Y, s.LY[1] + 0.3, e) + hop(e) * 1.5; pz = lerp(1.2, s.LZ[1], e); }
      else if (i0 >= s.NS - 1) { px = s.X(s.NS - 1); py = s.LY[A.q] + 0.3; pz = s.LZ[A.q]; }
      else { const kk = P(k, 0.55, 1); px = lerp(s.X(i0), s.X(i0 + 1), eIO(kk)); py = lerp(s.LY[A.q], s.LY[B.q], eIO(kk)) + 0.3 + hop(kk) * 1.3; pz = lerp(s.LZ[A.q], s.LZ[B.q], eIO(kk)); }
      s.pl.at(px, py, pz).face(Math.PI / 2).squash(f >= 0 && k < 0.08 ? 0.82 : 1).show(1);
      K.cam.set([px - 3, 11, 18], [px + 3, 2.4, -1], 42);
      K.fx.dof(0.5, 0.28, 2.0);
      s.tiles.forEach(({ t, m, q, i }) => {
        const sg = s.seg[i], taken = f >= i - 0.02 && sg.q === q, cur = taken && i === i0;
        const c = taken ? PAL.lime : [PAL.cyan, PAL.indigo, PAL.amber][q];
        m.color.set(c); m.emissive.set(c); m.emissiveIntensity = cur ? 0.9 : taken ? 0.45 : 0.18;
      });
      s.LL.forEach((l, q) => { l.g.position.x = Math.max(-11.6, px - 4.5); l.show(1); });
      s.man.alpha(pulse(lt, s.tMan - 0.3, s.tSeg + 2.5, 0.3)); s.lman.show(pulse(lt, s.tMan - 0.3, s.tSeg + 2.5, 0.3)); s.lpro.show(pulse(lt, s.tPro - 0.2, s.tPro + 3.4, 0.3));
      const storm = 1 - s.net(lt);
      s.cloud.visible = storm > 0.05; s.cloud.position.set(px + 4, Y + 8.5 - storm * 1.5, -0.5); s.cloud.scale.setScalar(Math.max(0.01, storm * 1.2));
      s.rain.forEach((r, j) => { const ph = (lt * 1.6 + rnd(j)) % 1; r.visible = storm > 0.3; r.position.set(px + 4 + (rnd(j * 3) - 0.5) * 5, Y + 8 - ph * 7, -0.5 + (rnd(j * 7) - 0.5) * 3); });
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, s.tAbr - 0.2, s.tAbr + 0.4)) * outA(lt, d);
      if (a <= 0) return;
      const x0 = 1330, y0 = 380, w = 530, h = 250, span = 9;
      H.panel(x0, y0, w, h, { accent: H.COL.cyan, a });
      H.txt('Throughput (illustrative)', x0 + 24, y0 + 40, { size: 22, weight: 800, color: H.COL.cyan, a });
      const gx = x0 + 24, gy = y0 + 66, gw = w - 48, gh = 120;
      const Yv = (v) => gy + gh - v * gh;
      H.x.save(); H.x.globalAlpha = a;
      for (const [v, n] of [[0.75, '1080p'], [0.45, '720p']]) { H.x.strokeStyle = 'rgba(255,255,255,0.18)'; H.x.setLineDash([6, 6]); H.x.beginPath(); H.x.moveTo(gx, Yv(v)); H.x.lineTo(gx + gw, Yv(v)); H.x.stroke(); }
      H.x.setLineDash([]); H.x.strokeStyle = H.COL.cyan; H.x.lineWidth = 4; H.x.beginPath();
      for (let j = 0; j <= 60; j++) { const t = lt - span + (j / 60) * span, v = s.net(Math.max(0, t)) * 0.9; const X = gx + (j / 60) * gw; if (j) H.x.lineTo(X, Yv(v)); else H.x.moveTo(X, Yv(v)); }
      H.x.stroke(); H.x.restore();
      H.txt('1080p', gx + gw, Yv(0.75) - 8, { size: 18, align: 'right', color: H.COL.mute, a }); H.txt('720p', gx + gw, Yv(0.45) - 8, { size: 18, align: 'right', color: H.COL.mute, a });
      const f = (lt - s.tSeg) / s.T, q = s.seg[clamp(Math.floor(f), 0, s.NS - 1)].q;
      H.txt(`Now: ${['360p', '720p', '1080p'][q]}`, x0 + 24, y0 + h - 22, { size: 24, weight: 700, color: q === 2 ? H.COL.amber : q === 1 ? H.COL.indigo : H.COL.cyan, a });
      H.txt('Buffer holds → no stall', x0 + w - 24, y0 + h - 22, { size: 22, align: 'right', color: H.COL.lime, a });
    },
  },

  // ───────── CDN 边缘：命中与回源 ─────────
  cdn: {
    mood: 'calm', stage: 'CDN · Hit and Miss',
    build(K) {
      place(K.root, island({ r: 7, seed: 41, tiles: true }), 0, 0, 0);
      place(K.root, island({ r: 6, seed: 43, top: 0x4a3f6e }), 0, -3, -28);
      place(K.root, island({ r: 4.5, seed: 45, top: 0x3b4f72, deco: false }), -15, -0.6, 8);
      place(K.root, island({ r: 4.5, seed: 47, top: 0x3b4f72, deco: false }), 15, -0.6, 8);
      const edge = place(K.root, tower({ h: 5, w: 3, d: 3, color: 0x2f3c74, seed: 49 }), 0, Y, -2.5);
      const dish = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.1, 8, 48), glowMat(PAL.cyan, 2.2)); dish.rotation.x = Math.PI / 2; dish.position.set(0, Y + 5.8, -2.5); K.root.add(dish);
      const rack = new THREE.Group(); place(K.root, rack, 0, Y, 2.2);
      rack.add(mesh(new RoundedBoxGeometry(4.6, 0.3, 1.6, 2, 0.08), mat(0x2b2a5a, { rough: 0.3, clearcoat: 1 }))).position.y = 1.1;
      const slotM = [0, 1, 2].map((i) => { const m = glowMat(PAL.cyan, 0.8, { opacity: 0.4, additive: true }); const p = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 1.1), m); p.position.set(-1.4 + i * 1.4, 1.28, 0); rack.add(p); return m; });
      const cached = [0, 1, 2].map((i) => { const c = chunk(PAL.cyan, 0.7); c.g.position.set(-1.4 + i * 1.4, 1.75, 0); rack.add(c.g); return c; });
      const ori = place(K.root, silo({ r: 2.4, h: 5, color: PAL.amber }), 0, Y - 3, -28);
      const sA = place(K.root, screen(2.6, 1.6), -15.5, Y - 0.6, 7); sA.g.rotation.y = 0.5;
      const sB = place(K.root, screen(2.6, 1.6), 15.5, Y - 0.6, 7); sB.g.rotation.y = -0.5;
      const vA = place(K.root, bit({ color: PAL.cyan, scale: 1.1 })), vB = place(K.root, bit({ color: PAL.cyan, scale: 1.1 }));
      const VA = [-13.8, Y - 0.6, 9.5], VB = [13.8, Y - 0.6, 9.5], EG = [0, Y + 2.8, 2.2];
      const bA = beam(arc(VA.map((v, i) => v + (i === 1 ? 1 : 0)), EG, 2.5), { color: PAL.cyan, r: 0.07, k: 1.6 }), bB = beam(arc(VB.map((v, i) => v + (i === 1 ? 1 : 0)), EG, 2.5), { color: PAL.cyan, r: 0.07, k: 1.6 });
      const bO = beam(arc([0, Y + 5, -3], [0, Y + 2.2, -27], 7), { color: PAL.amber, r: 0.1, k: 2.0 });
      K.root.add(bA.g, bB.g, bO.g);
      const req = [0, 1, 2].map(() => place(K.root, chunk(PAL.cyan, 0.4)));
      const segs = [0, 1, 2, 3].map(() => place(K.root, chunk(PAL.cyan, 0.6)));
      const crowd = Array.from({ length: 10 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.75 })));
      const L = {
        edge: place(K.root, label('CDN edge', { size: 0.66, color: '#cff6ff', border: PAL.cyan }), 0, Y + 7.2, -2.5),
        ori: place(K.root, label('Origin', { size: 0.7, color: '#ffe7b0', border: PAL.amber }), 0, Y + 3.6, -28),
        hit: place(K.root, label('✓ Hit', { size: 0.75, color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }), 0, Y + 4.2, 3.4),
        miss: place(K.root, label('✕ Miss → go to origin', { size: 0.75, color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }), 0, Y + 4.2, 3.4),
        cnt: place(K.root, label('', { size: 0.66, color: '#e6ffd6', bg: 'rgba(14,16,44,0.85)', border: PAL.lime, font: SANS }), 0, Y - 0.4, 6.6),
      };
      const tHit = K.say('On a hit'), tMiss = K.say('On a miss'), tBack = K.say('goes back to the origin'), tCache = K.say('caches the segment'), tNext = K.say('the next viewer'), tHot = K.say('Popular videos');
      return { edge, dish, rack, slotM, cached, ori, sA, sB, vA, vB, VA, VB, bA, bB, bO, req, segs, crowd, L, tHit, tMiss, tBack, tCache, tNext, tHot };
    },
    update(s, lt, d, K) {
      const far = pulse(lt, s.tBack - 0.4, s.tCache + 0.6, 0.8);
      K.cam.set([lerp(0, 16, far), lerp(16, 26, far), lerp(33, 26, far)], [0, lerp(3.2, -1, far), lerp(0, -11, far)], lerp(42, 44, far));
      K.fx.dof(0.5, 0.3, 1.8);
      s.edge.blink(lt); s.dish.rotation.z = lt * 0.6;
      // 时序：A 命中（槽 0）；B 没命中（槽 1）→ 回源 → 缓存 → 给 B；A 再要槽 1 → 命中
      const tA = s.tHit - 1.0, tB = s.tMiss - 0.8, tO1 = s.tBack, tO2 = s.tBack + 1.2, tC = Math.max(tO2 + 1.1, s.tCache), tA2 = s.tNext - 0.4;
      const go = (b, t0, dur = 0.8) => P(lt, t0, t0 + dur);
      const ride = (c, bm, u, rev = false) => { if (u <= 0 || u >= 1) { c.show(0); return; } const pp = bm.at(rev ? 1 - eIO(u) : eIO(u)); c.at(pp.x, pp.y, pp.z).spin(lt * 4).show(1); };
      s.bA.draw(eOut(P(lt, tA - 0.4, tA))).flow(lt); s.bB.draw(eOut(P(lt, tB - 0.4, tB))).flow(lt);
      s.bO.draw(eOut(P(lt, tO1 - 0.2, tO1 + 0.5))).flow(lt).alpha(1 - 0.7 * P(lt, tC + 0.5, tC + 1.2));
      ride(s.req[0], s.bA, go(0, tA)); ride(s.req[1], s.bB, go(0, tB)); ride(s.req[2], s.bA, go(0, tA2));
      ride(s.segs[0], s.bA, go(0, tA + 0.9), true);
      // 回源：边缘 → 源站 → 边缘
      const uo = P(lt, tO1, tO2 - 0.1), ub = P(lt, tO2, tC - 0.1);
      if (uo > 0 && uo < 1) { const pp = s.bO.at(eIO(uo)); s.segs[1].at(pp.x, pp.y, pp.z).tint(PAL.cyan).spin(lt * 4).show(0.7); }
      else if (ub > 0 && ub < 1) { const pp = s.bO.at(1 - eIO(ub)); s.segs[1].at(pp.x, pp.y, pp.z).tint(PAL.amber).spin(lt * 4).show(1.2); }
      else s.segs[1].show(0);
      ride(s.segs[2], s.bB, go(0, tC + 0.2), true);
      ride(s.segs[3], s.bA, go(0, tA2 + 0.9), true);
      s.cached[0].tint(PAL.cyan).spin(lt).show(1); s.cached[2].tint(PAL.cyan).spin(lt + 1).show(1);
      s.cached[1].tint(lt > tC + 0.6 ? PAL.cyan : PAL.amber).spin(lt + 2).show(eBack(P(lt, tC - 0.1, tC + 0.3)));
      const hitF = Math.max(pulse(lt, tA + 0.8, tA + 1.8, 0.15), pulse(lt, tA2 + 0.8, tA2 + 1.8, 0.15));
      const missF = pulse(lt, tB + 0.8, tC, 0.2);
      s.slotM.forEach((m, i) => setGlow(m, i === 1 && missF > 0.2 ? PAL.red : (i === 0 && pulse(lt, tA + 0.8, tA + 1.8, 0.15) > 0.2) || (i === 1 && pulse(lt, tA2 + 0.8, tA2 + 1.8, 0.15) > 0.2) ? PAL.lime : PAL.cyan, 0.8 + 1.6 * (i === 1 ? Math.max(missF, hitF) : hitF)));
      s.L.hit.show(hitF); s.L.miss.show(missF * (1 - hitF)); s.L.edge.show(1); s.L.ori.show(far);
      s.ori.fill(0.8);
      s.vA.at(s.VA[0], s.VA[1] + hop(Math.max(go(0, tA - 0.3, 0.4), go(0, tA2 - 0.3, 0.4))) * 0.6, s.VA[2]).look(0, 0).tint(PAL.cyan).show(1);
      s.vB.at(s.VB[0], s.VB[1] + hop(go(0, tB - 0.3, 0.4)) * 0.6, s.VB[2]).look(0, 0).tint(lt > tB + 1 && lt < tC + 1 ? PAL.amber : PAL.cyan).show(1);
      s.sA.mode(lt > tA + 1.7 ? 'playing' : 'off', '', P(lt, tA + 1.7, d + 4)); s.sB.mode(lt > tC + 1.0 ? 'playing' : 'off', '', P(lt, tC + 1.0, d + 4));
      // 热门：一大群观众直接在边缘命中
      let hits = 0;
      s.crowd.forEach((b, i) => {
        const t0 = s.tHot + 0.2 + i * 0.35, k = P(lt, t0, t0 + 1.4); const side = i % 2 ? 1 : -1;
        if (k <= 0 || k >= 1) { b.show(0); if (k >= 1) hits++; return; }
        const x = side * lerp(9, 2.2, eIO(P(k, 0, 0.5))), z = lerp(5 + rnd(i) * 2, 3.6, eIO(P(k, 0, 0.5)));
        b.at(k < 0.5 ? x : lerp(side * 2.2, side * 9, eIO(P(k, 0.55, 1))), Y + hop((k * 3) % 1) * 0.3, k < 0.5 ? z : lerp(3.6, 6.5, eIO(P(k, 0.55, 1)))).look(k < 0.5 ? 0 : side * 12, k < 0.5 ? 2 : 8).tint(k > 0.5 ? PAL.lime : PAL.cyan, 0.4).show(1);
      });
      s.L.cnt.set(`Edge hits ${2 + hits} · origin 1`).show(eOut(P(lt, s.tHot - 0.2, s.tHot + 0.3)));
    },
  },

  // ───────── 成本：长尾 ─────────
  cost: {
    mood: 'calm', stage: 'The Bill · Long Tail',
    build(K) {
      place(K.root, island({ r: 17, seed: 53, tiles: true }), 0, 0, 0);
      const N = 18, X = (i) => -15 + i * 1.35;
      const bars = Array.from({ length: N }, (_, i) => {
        const h = 0.5 + 6.8 / Math.pow(1 + i * 0.7, 1.15), hot = i < 4, od = i >= 13, col = hot ? PAL.amber : PAL.indigo;
        const m = new THREE.MeshPhysicalMaterial({ color: col, emissive: col, emissiveIntensity: 0.3, roughness: 0.3, clearcoat: 1, transparent: true, opacity: 1 });
        const b = mesh(new RoundedBoxGeometry(1.1, h, 1.1, 2, 0.1), m); b.position.set(X(i), Y + h / 2, -1); K.root.add(b);
        return { b, m, h, hot, od, col, x: X(i) };
      });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(4.2, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(PAL.cyan, 0.7, { opacity: 0.16, additive: true, side: THREE.DoubleSide }));
      dome.scale.set(1.15, 1.75, 1); dome.position.set(-12.95, Y, -1); K.root.add(dome);
      const dr = place(K.root, ring(4.2, { color: PAL.cyan, w: 0.12 }), -12.95, Y, -1); dr.g.scale.set(1.15, 1, 1);
      const srv = place(K.root, tower({ h: 7, w: 4, d: 3.6, color: 0x3b3f82, seed: 55 }), 4, Y, -10);
      const sb = bars.slice(4, 13).map((br) => { const b = beam(arc([4, Y + 4, -8.5], [br.x, Y + br.h + 0.2, -1], 2.5, 6), { color: PAL.indigo, r: 0.05, k: 1.6, segs: 60 }); K.root.add(b.g); return b; });
      const coins = Array.from({ length: 14 }, (_, i) => { const c = coin(); place(K.root, c, -6 + (i % 2) * 0.1, Y + 0.2 + i * 0.27, 6.5); c.g.rotation.set(Math.PI / 2, 0, 0); return c; });
      const req = place(K.root, bit({ color: PAL.cyan, scale: 0.9 }));
      const spin = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.08, 8, 24, Math.PI * 1.4), glowMat(PAL.amber, 2.4)); K.root.add(spin);
      const L = {
        cdn: place(K.root, label('Popular · CDN', { size: 0.66, color: '#cff6ff', border: PAL.cyan }), -12.95, Y + 6.5, 3.4),
        srv: place(K.root, label('Unpopular · high-capacity servers', { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), 4, Y + 8.6, -10),
        od: place(K.root, label('On-demand transcode', { size: 0.62, color: '#ffe7b0', border: PAL.amber }), X(15), Y + 3.4, -1),
        wait: place(K.root, label('First play waits', { size: 0.6, color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }), X(15), Y + 2.2, 1.4),
        views: place(K.root, label('Views (illustrative)', { size: 0.58, color: '#dcdaff', bg: null }), 0, Y - 0.3, 1.8),
      };
      const tCalc = K.say("With the book's assumptions"), tSum = K.say("That's one hundred fifty thousand"), tTail = K.say('viewing has a long tail'), tHot = K.say('Popular videos use the CDN'), tCold = K.say('Unpopular ones go to'), tOD = K.say('transcoded on demand'), tCost = K.say('The price:');
      return { bars, dome, dr, srv, sb, coins, req, spin, L, X, tCalc, tSum, tTail, tHot, tCold, tOD, tCost };
    },
    update(s, lt, d, K) {
      const cam = keys(lt, [[0, [-9, 8, 17, -6, 2.6, 4]], [s.tTail - 0.6, [-9, 8, 17, -6, 2.6, 4]], [s.tTail + 1.4, [-5, 14, 28, -2, 3.4, -2]], [s.tOD, [-4.5, 13, 27, -2, 3.2, -2]], [d, [-4, 12.5, 26, -1.5, 3.2, -2]]]);
      K.cam.set(cam.slice(0, 3), cam.slice(3), 42);
      K.fx.dof(0.5, 0.3, 1.8);
      const nC = Math.round(14 * eOut(P(lt, s.tCalc + 0.5, s.tSum + 1.2)));
      s.coins.forEach((c, i) => c.show(i < nC ? 1.7 : 0));
      const odLit = P(lt, s.tOD + 1.8, s.tOD + 2.3);
      s.bars.forEach((br, i) => {
        const g = eOut(P(lt, s.tTail - 0.3 + i * 0.06, s.tTail + 0.5 + i * 0.06));
        br.b.scale.y = Math.max(0.01, g); br.b.position.y = Y + (br.h * g) / 2; br.b.visible = g > 0.01;
        const dim = br.od && !(i === 15 && odLit > 0);
        br.m.opacity = dim ? 0.3 + 0.1 * Math.sin(lt * 3 + i) : 1; br.m.emissiveIntensity = br.hot ? 0.3 + 0.4 * pulse(lt, s.tHot, s.tCold, 0.3) : i === 15 ? 0.3 + 0.6 * odLit : 0.3;
        const c = i === 15 && odLit > 0 ? PAL.lime : br.col; br.m.color.set(c); br.m.emissive.set(c);
      });
      const dk = eBack(P(lt, s.tHot, s.tHot + 0.7)); s.dome.visible = dk > 0.02; s.dome.scale.set(1.15 * dk, 1.75 * dk, dk); s.dr.show(dk);
      s.sb.forEach((b, j) => b.draw(eOut(P(lt, s.tCold + j * 0.08, s.tCold + 0.6 + j * 0.08))).flow(lt));
      s.srv.blink(lt); s.srv.load(0.5 + 0.5 * eOut(P(lt, s.tCold, s.tCold + 1)));
      // 按需转码：观众来了，才开始转
      const rk = P(lt, s.tOD - 0.6, s.tOD + 0.4), X15 = s.X(15);
      s.req.at(lerp(X15 + 3, X15, eOut(rk)), Y + hop((lt * 2.5) % 1) * 0.25 * (rk < 1 ? 1 : 0), lerp(4, 1.8, eOut(rk))).look(X15, -1).tint(odLit > 0.5 ? PAL.lime : PAL.cyan).show(eBack(P(lt, s.tOD - 0.6, s.tOD - 0.3)));
      const sp = pulse(lt, s.tOD + 0.4, s.tOD + 2.2, 0.2); s.spin.visible = sp > 0.02; s.spin.position.set(X15, Y + 2.6, -0.2); s.spin.rotation.z = -lt * 5; s.spin.scale.setScalar(Math.max(0.01, sp));
      s.L.cdn.show(eOut(P(lt, s.tHot + 0.3, s.tHot + 0.8))); s.L.srv.show(eOut(P(lt, s.tCold, s.tCold + 0.5))); s.L.od.show(eOut(P(lt, s.tOD, s.tOD + 0.4)));
      s.L.wait.show(eOut(P(lt, s.tCost, s.tCost + 0.5))); s.L.views.show(eOut(P(lt, s.tTail, s.tTail + 0.5)));
    },
    hud(s, lt, d, H, K) {
      const a = pulse(lt, s.tCalc - 0.2, s.tTail + 1.4, 0.4);
      if (a > 0) {
        H.panel(1330, 330, 530, 250, { accent: H.COL.amber, a });
        H.txt("Book's assumptions · old price, rough", 1354, 370, { size: 20, weight: 800, color: H.COL.amber, a });
        H.txt('5M × 5 × 0.3 GB', 1354, 428, { size: 32, weight: 700, f: H.MONO, a });
        H.txt('× $0.02 / GB', 1354, 474, { size: 32, weight: 700, f: H.MONO, a });
        const b = eOut(P(lt, s.tSum, s.tSum + 0.5)) * a;
        H.txt(`= $${countUp(lt, s.tSum, s.tSum + 1.4, 0, 150000).toLocaleString('en-US')} / day`, 1354, 540, { size: 40, weight: 800, f: H.MONO, color: H.COL.amber, a: b, glow: 14, glowC: H.COL.amber });
      }
      const c = eOut(P(lt, s.tCost, s.tCost + 0.5)) * outA(lt, d);
      H.card(1330, 620, 530, { tag: 'TRADE-OFF', title: 'Savings have a price', lines: [['Slower first play', H.COL.ink], ['More load on origin', H.COL.ink]], color: H.COL.red, a: c, size: 24 });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const m = worldMap(K.root);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 60 + i })));
      const pk = Array.from({ length: 6 }, (_, i) => place(K.root, chunk(i < 2 ? C.vid : C.edge, 0.55)));
      K.meta.stars[0].at = K.say('Chunks:', -0.3); K.meta.stars[1].at = K.say('DAG:', -0.3); K.meta.stars[2].at = K.say('CDN:', -0.3);
      return { m, fw, pk };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(10, 2, p), lerp(34, 44, p), lerp(46, 58, p)], [lerp(3, 4, p), 2, lerp(5, 4, p)], 36);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      mapIdle(s.m, lt);
      const { B } = s.m; B.ghostApi.draw(0); B.ctl.draw(1).flow(lt); B.ctl2.draw(1).flow(lt);
      for (const k of ['d1', 'd2', 'd3', 'd4', 'd5']) B[k].draw(1).flow(lt);
      s.m.oriS.fill(0.8); s.m.trnS.fill(0.9); s.m.rl.roll(lt).show(1); s.m.cliS.mode('ready');
      s.m.scr.forEach((sc, i) => sc.mode('playing', '', ((lt * 0.1 + i * 0.3) % 1)));
      const route = [B.d1, B.d2, B.d3, B.d4, B.d5, B.d3];
      s.pk.forEach((c, i) => { const u = (lt * 0.25 + i * 0.37) % 1; const pp = route[i].at(u); c.at(pp.x, pp.y, pp.z).spin(lt * 2 + i).show(pulse(u, 0, 1, 0.1)); });
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 10; f.at(Math.cos(a) * r + 3, 18 + rnd(i + 2) * 8, Math.sin(a) * r - 2).play(P(lt, t0, t0 + 1.8)); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍 ─────────
scenes.arch.cues = (K, s) => [[s.tCrush, 'impact', 0.7], [s.tCtl + 0.5, 'packet', 0.5], [s.tData + 0.5, 'whoosh', 0.5], [s.tTrn + 0.9, 'pop', 0.5], [s.tCdn + 0.4, 'packet', 0.5], [s.tCdn + 2.2, 'chime', 0.5]];
scenes.upload.cues = (K, s) => [[s.tGo, 'rise', 0.5], [s.tb - 0.1, 'impact'], [s.tb + 0.4, 'drop', 0.7], [s.tRe, 'reset', 0.7]];
scenes.chunks.cues = (K, s) => [[s.tCut + 0.1, 'pop', 0.6], [s.tApi, 'packet', 0.5], [s.tSign + 0.9, 'coin', 0.6], ...Array.from({ length: 8 }, (_, i) => [s.start(i), 'whoosh', 0.25]), [s.start(s.FI) + 0.6 * s.D, 'deny', 0.8], [s.tRetry, 'whoosh', 0.5], [s.tRetry + 1.3, 'pass', 0.7]];
scenes.gop.cues = (K, s) => [[s.tMid + 0.3, 'clink', 0.7], [s.tBr, 'deny', 0.5], [s.tGop + 0.4, 'clink', 0.6], [s.tGop + 0.5, 'clink', 0.5], [s.tGop + 0.6, 'clink', 0.5], [s.tInd, 'chime', 0.6]];
scenes.dag.cues = (K, s) => [[s.tG, 'select', 0.5], [s.tS, 'packet', 0.6], [s.tS + 2.2, 'pass', 0.5], [s.tV, 'packet', 0.6], [s.tP + 1.4, 'pass', 0.6]];
scenes.workers.cues = (K, s) => s.A.flatMap((a) => [[a.disp, 'tick', 0.4], [a.end, a.ok ? 'pop' : 'deny', a.ok ? 0.4 : 0.8]]).concat([[s.tRetry, 'rewind', 0.5], [s.tDone + 0.3, 'whoosh', 0.6]]);
scenes.ready.cues = (K, s) => [[s.tEvt, 'whoosh', 0.5], [s.t404, 'impact'], [s.tFix, 'rewind'], [s.tFix + 0.4, 'lock', 0.7], [s.tVer, 'chime', 0.6], [s.tRdy, 'pass', 0.7], [s.tRdy + 1.2, 'shield', 0.8]];
scenes.abr.cues = (K, s) => s.seg.map((g) => [g.t + 0.55 * s.T, 'tick', 0.3]).concat([[s.tMan, 'pop', 0.5], [s.tDrop, 'rain', 0.5]]);
scenes.cdn.cues = (K, s) => [[s.tHit - 0.2, 'pass', 0.5], [s.tMiss, 'deny', 0.6], [s.tBack, 'whoosh', 0.6], [s.tCache, 'coin', 0.6], [s.tNext + 0.4, 'pass', 0.6]];
scenes.cost.cues = (K, s) => [[s.tSum, 'coin', 0.7], [s.tTail, 'rise', 0.5], [s.tHot, 'shield', 0.5], [s.tOD + 0.4, 'tick', 0.5], [s.tOD + 1.8, 'pop', 0.6]];
