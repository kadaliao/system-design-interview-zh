// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 3 课 · 缓存「把答案放近一点」
// 复用：闯关动画 ch01 cache（aside / evict，以及 title / end 的缓存世界）、ch14 cdn（cdn）、ch13 cache（precompute）、
//       ch11 ghost（ids / ghost 的布景与道具）、ch22 cache（lag）；why / trade 为新做（trade 用了 ch11 的天平道具）。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, coin, silo, ring, halo, floorGlow, holo, mesh, mat, glowMat, setGlow, place, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, ST, tag, restyle, arc, mix, camK, slab, bracket } from '../lib/props.js';

export const meta = {
  no: 3, title: 'Caching', en: 'Caching', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Keep the answers close',
  objectives: ['Cache the data you read most', 'Control cache size and lifetime', 'Tell the cache from the truth'],
  stars: [{ word: 'Cache read-heavy', sub: 'Judge it by hit rate' }, { word: 'Caches go stale', sub: 'Update DB, delete cache, set expiry' }, { word: 'Not the truth', sub: 'Filter on read; DB decides' }],
  events: [
    { type: 'point', text: 'In-memory cache', at: ['why', 'most reads never touch the database', 0.4] },
    { type: 'point', text: 'Cache-aside', at: ['aside', 'write the result back to the cache', 0.6] },
    { type: 'objective', idx: 0, at: ['aside', 'vEnd', 0.2] },
    { type: 'point', text: 'TTL expiry', at: ['evict', 'That is the TTL', 0] },
    { type: 'point', text: 'LRU eviction', at: ['evict', 'has to leave', 0.2] },
    { type: 'warn', text: 'Hit rate −18 points, DB reads ×10', at: ['evict', 'grow ten times', -0.2] },
    { type: 'objective', idx: 1, at: ['evict', 'vEnd', 0.2] },
    { type: 'point', text: 'CDN', at: ['cdn', 'keeps a copy', 0.4] },
    { type: 'point', text: 'Precomputed answers', at: ['precompute', 'On the t node', 0.3] },
    { type: 'point', text: 'Store only IDs', at: ['ids', 'holds only post IDs', 0.3] },
    { type: 'problem', text: 'Ghost posts', at: ['ghost', 'ghost posts', -0.2] },
    { type: 'solved', text: 'Filter by permission on read', at: ['ghost', 'then clean up old IDs', 0.7] },
    { type: 'warn', text: 'Caches lag', at: ['lag', 'always a little behind', 0] },
    { type: 'objective', idx: 2, at: ['trade', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, wr: PAL.amber, db: PAL.indigo, cache: PAL.pink, id: PAL.amber };
const lin = (u) => u;
const AMB_TXT = '#ffe7b0';

// ───────── 移动工具（来自 ch01） ─────────
/** 按关键帧移动一个精灵：ks = [[t, [x,y,z]], ...]（线性插值）；时间段外隐藏。返回当前位置 */
function go(b, lt, ks, { col = C.req, hopH = 0.28, ei = 0.32, fin = 0.3, fout = 0.3, sq = 1, faceTo = null } = {}) {
  const t0 = ks[0][0], t1 = ks[ks.length - 1][0];
  if (lt < t0 || lt > t1) { b.show(0); return null; }
  const p = keys(lt, ks, lin);
  let i = 0; while (i < ks.length - 2 && lt >= ks[i + 1][0]) i++;
  let dir = 0, moving = false;
  for (let j = i; j >= 0; j--) { const a = ks[j][1], c = ks[j + 1][1], dx = c[0] - a[0], dz = c[2] - a[2]; if (Math.hypot(dx, dz) > 0.05) { dir = Math.atan2(dx, dz); moving = j === i; break; } }
  b.at(p[0], p[1] + (moving ? hop(((lt - t0) * 2.6) % 1) * hopH : 0), p[2]).face(faceTo ?? dir);
  b.tint(typeof col === 'function' ? col(lt) : col, ei).squash(sq).show(Math.min(eBack(P(lt, t0, t0 + fin)), 1 - P(lt, t1 - fout, t1)));
  return p;
}
/** 标签跟随一个点 */
function follow(l, p, dy, a = 1) { if (!p) { l.show(0); return; } l.g.position.set(p[0], p[1] + dy, p[2]); l.show(a); }
const crowd = (root, n, color = C.req, scale = 1) => Array.from({ length: n }, () => place(root, bit({ color, scale })));
const arcP = (a, b, u, h = 3) => V(lerp(a.x, b.x, u), lerp(a.y, b.y, u) + hop(u) * h, lerp(a.z, b.z, u));

// ───────── 道具 ─────────
/** 数据块 / 缓存项（ch01）：tint 换色，glow 调亮度 */
function crate(color, w = 1.4, h = 0.8) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(w, h, w, 3, 0.12), m); const g = new THREE.Group(); g.add(b);
  const o = { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; }, glow(k) { m.emissiveIntensity = 0.04 + 0.3 * k; return o; }, tint(c) { m.color.set(c); m.emissive.set(c); return o; } };
  return o;
}
/** CDN 上的文件块（ch14 chunk） */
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
/** 用户的屏幕（ch14 screen，只保留 off / playing 两种画面） */
function screen(w = 3.4, h = 2.1) {
  const g = new THREE.Group(), cy = 1.3 + h / 2;
  const fr = mesh(new RoundedBoxGeometry(w + 0.35, h + 0.35, 0.3, 3, 0.12), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })); fr.position.y = cy; g.add(fr);
  const st = mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.2, 8), mat(0x2b2846, { metal: 0.4 })); st.position.y = 0.6; g.add(st);
  const bs = mesh(new RoundedBoxGeometry(1.6, 0.18, 0.9, 2, 0.06), mat(0x2b2846)); bs.position.y = 0.09; g.add(bs);
  const d = holo(w, h, { px: 110, frame: false }); d.g.position.set(0, cy, 0.16); g.add(d.g);
  const gl = halo(PAL.cyan, w * 1.5, 0.3); gl.position.set(0, cy, 0.3); g.add(gl);
  const o = {
    g,
    mode(m, prog = 0) {
      const key = `${m}|${Math.round(prog * 24)}`;
      gl.material.color.set(m === 'off' ? PAL.cyan : PAL.lime).multiplyScalar(m === 'off' ? 0.08 : 0.35);
      d.draw(key, (x, W, H) => {
        x.fillStyle = '#0a0b1e'; x.fillRect(0, 0, W, H);
        if (m === 'off') return;
        const gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#2b6f9a'); gr.addColorStop(1, '#173a5a'); x.fillStyle = gr; x.fillRect(0, 0, W, H);
        x.fillStyle = '#ffd36b'; x.beginPath(); x.arc(W * 0.72, H * 0.32, H * 0.12, 0, 7); x.fill();
        x.fillStyle = '#2f8f7a'; x.beginPath(); x.moveTo(0, H * 0.8); x.lineTo(W * 0.3, H * 0.45); x.lineTo(W * 0.55, H * 0.75); x.lineTo(W * 0.75, H * 0.5); x.lineTo(W, H * 0.8); x.lineTo(W, H); x.lineTo(0, H); x.fill();
        x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(W * 0.06, H * 0.9, W * 0.88, 8); x.fillStyle = '#9dff6a'; x.fillRect(W * 0.06, H * 0.9, W * 0.88 * prog, 8);
        x.strokeStyle = '#9dff6a'; x.lineWidth = 6; x.strokeRect(3, 3, W - 6, H - 6);
      });
      return o;
    },
  };
  o.mode('off'); return o;
}
/** 帖子 ID 小票（ch11） */
function idTag(color = C.id, s = 1) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.3, clearcoat: 1 });
  g.add(mesh(new RoundedBoxGeometry(0.9, 0.42, 0.1, 2, 0.05), m));
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.06, 12), new THREE.MeshBasicMaterial({ color: 0x1a1030 })); hole.position.set(-0.3, 0, 0.051); g.add(hole);
  const ln = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.08), new THREE.MeshBasicMaterial({ color: 0x5a3a10 })); ln.position.set(0.1, 0, 0.051); g.add(ln);
  const o = { g, m, show(k) { g.visible = k > 0.01; g.scale.setScalar(s * Math.max(0.001, k)); return o; }, tint(c, ei = 0.6) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; return o; } };
  return o;
}
/** 帖子正文卡片（ch11）。ghost(k)：变成半透明的红色幽灵 */
function postCard({ img = PAL.cyan, s = 1 } = {}) {
  const g = new THREE.Group(), w = 1.5, h = 1.9;
  const pm = new THREE.MeshPhysicalMaterial({ color: 0xeeeaff, roughness: 0.35, clearcoat: 1, emissive: 0x8a88c8, emissiveIntensity: 0.3, transparent: true });
  g.add(mesh(new RoundedBoxGeometry(w, h, 0.12, 3, 0.1), pm));
  const imM = glowMat(img, 1.25, { opacity: 0.999 }); const im = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, h * 0.4), imM); im.position.set(0, h * 0.12, 0.065); g.add(im);
  const avM = glowMat(img, 1.8, { opacity: 0.999 }); const av = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), avM); av.position.set(-w * 0.3, h * 0.39, 0.066); g.add(av);
  const lnM = new THREE.MeshBasicMaterial({ color: 0x6a6a9e, transparent: true });
  const hd = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.4, 0.1), lnM); hd.position.set(w * 0.05, h * 0.39, 0.066); g.add(hd);
  for (let k = 0; k < 2; k++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(w * (0.78 - k * 0.25), 0.09), lnM); l.position.set(-(k * 0.25 * w) / 2, -h * 0.2 - k * 0.22, 0.066); g.add(l); }
  g.scale.setScalar(s);
  const o = {
    g, s,
    show(k) { g.visible = k > 0.01; g.scale.setScalar(s * Math.max(0.001, k)); return o; },
    ghost(k = 0) { pm.opacity = 1 - 0.6 * k; pm.color.set(0xeeeaff).lerp(new THREE.Color(0xff6a7a), k); pm.emissive.set(0x8a88c8).lerp(new THREE.Color(PAL.red), k); imM.opacity = 1 - 0.7 * k; avM.opacity = 1 - 0.5 * k; lnM.opacity = 1 - 0.6 * k; return o; },
    avatar(c) { setGlow(avM, c, 1.8); return o; },
  };
  return o.ghost(0);
}
/** 天平（ch11）：tilt(角度 > 0 时左盘下沉)；pan(i) 给出托盘面中心的世界坐标 */
function balance(root, x, z, { color = PAL.amber, arm = 3.8 } = {}) {
  const g = new THREE.Group(); g.position.set(x, Y, z); root.add(g);
  { const _m = mesh(new THREE.CylinderGeometry(1.3, 1.6, 0.6, 8), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8, flat: true })); _m.position.y = 0.3; g.add(_m); }
  { const _m = mesh(new THREE.CylinderGeometry(0.22, 0.3, 5.4, 10), mat(0x3a3d78, { metal: 0.4, rough: 0.35 })); _m.position.y = 3.0; g.add(_m); }
  const H = 5.8;
  const piv = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), glowMat(color, 2.2)); piv.position.y = H; g.add(piv);
  const bar = new THREE.Group(); bar.position.y = H; g.add(bar);
  bar.add(mesh(new RoundedBoxGeometry(arm * 2 + 0.6, 0.28, 0.4, 2, 0.1), mat(0x4a4690, { metal: 0.3, rough: 0.35 })));
  const strip = new THREE.Mesh(new THREE.BoxGeometry(arm * 2, 0.06, 0.42), glowMat(color, 1.6)); bar.add(strip);
  const pans = [-1, 1].map((sx) => {
    const p = new THREE.Group(); g.add(p);
    p.add(mesh(new THREE.CylinderGeometry(1.7, 1.4, 0.24, 32), mat(0x2d2f63, { rough: 0.3, clearcoat: 1 })));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.05, 8, 48), glowMat(color, 1.8)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.12; p.add(rim);
    const lines = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.4, 4), mat(0x9aa3c7)); lines.position.y = 1.3; p.add(lines);
    return { p, sx };
  });
  const o = {
    g, H, arm,
    tilt(a) { bar.rotation.z = a; for (const { p, sx } of pans) p.position.set(sx * arm * Math.cos(a), H + sx * arm * Math.sin(a) - 2.5, 0); return o; },
    pan(i) { const { sx } = pans[i], a = bar.rotation.z; return [x + sx * arm * Math.cos(a), Y + H + sx * arm * Math.sin(a) - 2.5 + 0.12, z]; },
  };
  return o.tilt(0);
}
/** 酒店楼（ch22 hotel，去掉了窗口接口） */
function hotel({ w = 6, d = 4.4, h = 11, color = 0x4a3a7e, seed = 22 } = {}) {
  const t = tower({ w, d, h, color, seed, roof: false }), g = t.g;
  const sb = mesh(new RoundedBoxGeometry(w * 0.8, 1.1, 0.5, 3, 0.15), mat(0x2a2050, { rough: 0.4, clearcoat: 0.8 })); sb.position.set(0, h + 0.75, 0); g.add(sb);
  const sm = glowMat(PAL.pink, 1.7);
  for (const [x, ww, hh] of [[-0.45, 0.16, 0.8], [0.45, 0.16, 0.8], [0, 0.9, 0.14]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, 0.08), sm); b.position.set(x, h + 0.75, 0.28); g.add(b); }
  const dm = glowMat(PAL.amber, 1.4); const door = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.8), dm); door.position.set(0, 1.4, d / 2 + 0.02); g.add(door);
  return t;
}

// ───────── 前缀树（ch13，示意数据：6 个词与搜索次数） ─────────
const WORDS = { tree: 10, true: 35, try: 29, toy: 14, win: 50, wish: 25 };
const NODES = [['', null, 1], ['t', '', -4], ['w', '', 7], ['tr', 't', -7.5], ['to', 't', -0.5], ['wi', 'w', 7],
  ['tre', 'tr', -11], ['tru', 'tr', -7.5], ['try', 'tr', -4], ['toy', 'to', -0.5], ['win', 'wi', 4.5], ['wis', 'wi', 8.5],
  ['tree', 'tre', -11], ['true', 'tru', -7.5], ['wish', 'wis', 8.5]];
const TX0 = -14, TDX = 6.5;
const topk = (p, k = 3) => Object.entries(WORDS).filter(([w]) => w.startsWith(p)).sort((a, b) => b[1] - a[1]).slice(0, k);
const topS = (p) => topk(p).map(([w, f]) => `${w} ${f}`).join(' · ');
const nodeText = (n) => (n.p === '' ? 'root' : n.p);
const wordText = (n) => (n.word != null ? `${n.p} · ${n.word}` : nodeText(n));
function nodeIsle(r = 1.2) {
  const g = new THREE.Group();
  const cap = mesh(new THREE.CylinderGeometry(r, r * 0.95, 0.5, 6), mat(0x2b4d6e, { rough: 0.55, clearcoat: 0.5, flat: true })); g.add(cap);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.74, r * 0.74, 0.03, 6), glowMat(PAL.cyan, 0.5)); plate.position.y = 0.26; g.add(plate);
  const rimM = glowMat(PAL.cyan, 1.4), rg = new THREE.Group(); rg.rotation.y = Math.PI / 6; g.add(rg);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 1.0, 0.06, 6, 6), rimM); rim.rotation.x = Math.PI / 2; rim.position.y = 0.26; rg.add(rim);
  const rock = mesh(new THREE.ConeGeometry(r * 0.88, r * 1.9, 6), mat(0x3a2f5e, { rough: 0.9, flat: true, clearcoat: 0 })); rock.rotation.x = Math.PI; rock.position.y = -0.25 - r * 0.95; g.add(rock);
  const hl = halo(PAL.cyan, r * 3.2, 0.3); hl.position.y = 0.5; g.add(hl);
  return {
    g,
    glow(c, k = 1.4) { setGlow(rimM, c, k); setGlow(plate.material, c, 0.3 + k * 0.25); hl.material.color.set(c).multiplyScalar(0.12 + 0.12 * k); },
    show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); },
  };
}
function makeTrie(parent) {
  const g = new THREE.Group(); parent.add(g);
  const N = {}, list = [];
  NODES.forEach(([p, par, z], i) => {
    const d = p.length, pos = V(TX0 + TDX * d, 0.6 * d, z);
    const isle = nodeIsle(p === '' ? 1.7 : 1.2); isle.g.position.copy(pos); g.add(isle.g);
    const n = { p, par, d, pos, isle, i, word: WORDS[p] };
    if (par != null) {
      const a = N[par].pos, b = pos;
      n.edge = beam([[a.x + 0.7, a.y + 0.32, a.z], [(a.x + b.x) / 2, (a.y + b.y) / 2 + 0.9, (a.z + b.z) / 2], [b.x - 0.7, b.y + 0.32, b.z]], { color: PAL.cyan, r: 0.07, k: 1.4, dash: 6 });
      g.add(n.edge.g);
    }
    n.lab = label(nodeText(n), { size: 0.62, color: '#dff8ff', font: MONO }); n.lab.g.position.set(pos.x, pos.y + 1.45, pos.z); g.add(n.lab.g);
    if (n.word != null) { n.flag = coin(PAL.amber); n.flag.g.position.set(pos.x + 0.75, pos.y + 0.85, pos.z + 0.5); g.add(n.flag.g); }
    N[p] = n; list.push(n);
  });
  return { g, N, list };
}
function trieFrame(T, lt, { glow = () => [PAL.cyan, 1.2], ec = () => [PAL.cyan, 1.4], text = nodeText, flag = () => 0, lab = () => 1 } = {}) {
  for (const n of T.list) {
    const bob = Math.sin(lt * 1.1 + n.i * 0.9) * 0.08;
    n.isle.show(1); n.isle.g.position.y = n.pos.y + bob;
    const [c, k] = glow(n); n.isle.glow(c, k);
    if (n.edge) { const [c2, k2] = ec(n); n.edge.color(c2, k2).draw(1).flow(lt * 0.6); }
    n.lab.set(text(n)).show(lab(n)); n.lab.g.position.y = n.pos.y + 1.45 + bob;
    if (n.flag) { const f = flag(n); n.flag.show(f); n.flag.g.rotation.set(0, lt * 1.6 + n.i, 0); n.flag.g.position.y = n.pos.y + 0.85 + bob + Math.sin(lt * 2 + n.i) * 0.08; }
  }
}

// ───────── 共用世界 ─────────
/** 缓存岛（ch01 cache）：Web 服务器 · 缓存台（4 个槽位）· 数据库 */
const SX = [-4, -2, 0, 2];
const slotP = (i) => [SX[i], Y + 0.9, 1];
const WP = [-9.2, Y, 0], FRONT = [-1, Y, 3.8], DBP = [7, Y, -2.4];
function cacheWorld(K) {
  const R = K.root;
  place(R, island({ r: 14, seed: 16, tiles: true }), 0, 0, 0);
  const W = place(R, tower({ w: 3, d: 3, h: 5.4, color: 0x3b3f82, seed: 70 }), -11, Y, -1);
  const rack = place(R, slab(8.2, 3, PAL.pink, 0.5), -1, Y, 1);
  const D = place(R, silo({ r: 1.9, h: 4.4, color: C.db }), 9, Y, -4);
  const L = { W: tag(R, 'Web server', 'name', 0.6, -11, Y + 7.6, -1), rack: tag(R, 'Cache (memory)', 'ext', 0.66, -1, Y + 0.3, 3.4), D: tag(R, 'Database', 'name', 0.66, 8.2, Y + 5.6, -4) };
  return { W, rack, D, L };
}
/** 一组缓存项（箱子 + 键名） */
const cacheItems = (K, names) => names.map((k) => ({ c: place(K.root, crate(PAL.pink, 1.4, 0.8)), l: tag(K.root, k, 'ext', 0.5, 0, 0, 0, MONO) }));
/** 从数据库飞回缓存台的数据箱 */
function flyBox(o, lt, t0, t1, to) {
  const k = P(lt, t0, t1);
  if (k <= 0 || k >= 1) { o.show(0); return; }
  const q = mix(DBP, to, eIO(k)); o.g.position.set(q[0], Y + 2.2 + hop(k) * 1.5 + (to[1] - Y - 0.9) * k, q[2]); o.g.rotation.set(0, lt * 2, 0); o.show(1);
}

/** 新闻流岛（ch11 ghost）：你的新闻流缓存（ID 小票架）· 内容缓存 · 数据库 · 你的屏幕 */
const rk = (i) => V(-8.2, Y + 4.8 - i * 1.15, 0.2);
const SCX = 5.8; // 屏幕的 x
const col = (r) => V(SCX, Y + 6.2 - r * 1.75, 0.8);
const HYD = V(-3.5, Y + 3.2, -4.5), DBF = V(1.5, Y + 3.2, -7.5);
function feedWorld(K, seed = 111) {
  const R = K.root;
  place(R, island({ r: 14, seed, tiles: true }), 0, 0, 0);
  const rack = new THREE.Group(); place(R, rack, -9, Y, 0);
  { const m = mesh(new THREE.CylinderGeometry(0.12, 0.16, 5.6, 8), mat(0x3a3d78, { metal: 0.4, rough: 0.35 })); m.position.y = 2.8; rack.add(m); }
  { const m = mesh(new RoundedBoxGeometry(2.4, 0.3, 2.0, 2, 0.1), mat(0x2b2a5a)); m.position.y = 0.15; rack.add(m); }
  const ids = ['#88', '#87', '#86', '#85'];
  const rT = ids.map(() => place(R, idTag(C.id, 1.3)));
  const rL = ids.map((t) => place(R, label(t, { size: 0.55, color: AMB_TXT, bg: null, font: MONO })));
  const rackL = tag(R, 'Your feed cache (IDs only)', 'warn', 0.58, -9, Y - 0.3, 2.4);
  const hyd = place(R, silo({ r: 1.1, h: 2.4, color: PAL.indigo }), -3.5, Y, -4.5);
  const hydL = tag(R, 'Content cache', 'name', 0.58, -3.5, Y + 3.5, -4.5);
  const db = place(R, silo({ r: 1.0, h: 2.6, color: PAL.indigo, layers: 4 }), 1.5, Y, -7.5);
  const dbL = tag(R, 'Database', 'name', 0.56, 1.5, Y + 3.9, -7.5);
  const frame = mesh(new RoundedBoxGeometry(2.4, 7.6, 0.25, 3, 0.2), mat(0x2a2d5c, { rough: 0.3, clearcoat: 1 })); frame.position.set(SCX, Y + 3.6, 0.4); R.add(frame);
  const fglow = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 7.2), glowMat(PAL.cyan, 0.3, { opacity: 0.05, additive: true })); fglow.position.set(SCX, Y + 3.6, 0.54); R.add(fglow);
  for (const sx of [-1.2, 1.2]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.06, 7.6, 0.06), glowMat(PAL.cyan, 1.8)); e.position.set(SCX + sx, Y + 3.6, 0.55); R.add(e); }
  const scrL = tag(R, 'Your news feed', 'info', 0.6, SCX, Y + 8.1, 0.6); scrL.L.border = '#3ee8ff';
  const me = place(R, bit({ color: C.req, scale: 1.2 }));
  const cards = [PAL.lime, PAL.pink, PAL.amber, PAL.cyan].map((c) => place(R, postCard({ img: c, s: 0.72 })));
  return { rT, rL, rackL, hyd, hydL, db, dbL, scrL, me, cards };
}
const IMG = [PAL.lime, PAL.pink, PAL.amber, PAL.cyan];

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const w = cacheWorld(K);
      const items = cacheItems(K, ['user:7', 'user:3', 'item:5', 'user:9']);
      const rq = crowd(K.root, 4, C.req, 1.0);
      return { w, items, rq };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-14, 6, p), lerp(20, 16, p), lerp(36, 31, p)], [lerp(-3, 1, p), 2, 0], 36);
      K.fx.dof(0.5, 0.24, 2.2);
      s.w.W.blink(lt); s.w.D.fill(0.55);
      Object.values(s.w.L).forEach((l) => l.show(0));
      s.items.forEach(({ c, l }, i) => { const [x, y, z] = slotP(i); c.g.position.set(x, y + Math.sin(lt * 1.5 + i) * 0.05, z); c.show(1).glow(0.5 + 0.6 * Math.sin(lt * 2 + i * 1.3) ** 2); l.show(0); });
      // 来回的读请求：在缓存台前命中，带着青柠色返回
      s.rq.forEach((b, i) => {
        const per = 3.2, ph = ((((lt + i * per / 4) / per) % 1) + 1) % 1, z = i % 2 ? 0.6 : -0.6;
        const out = ph < 0.5, k = out ? eIO(P(ph, 0, 0.42)) : eIO(P(ph, 0.55, 0.97));
        const q = out ? mix(WP, FRONT, k) : mix(FRONT, WP, k);
        b.at(q[0], Y + hop((ph * 6) % 1) * 0.25, q[2] + z).face(out ? Math.atan2(8.2, 3.8) : Math.atan2(-8.2, -3.8)).tint(out ? C.req : C.ok, 0.4).squash(1).show(Math.min(1, Math.sin(ph * Math.PI) * 4));
      });
    },
  },

  // ───────── 新做：缓存为什么有效 ─────────
  why: {
    mood: 'calm', stage: 'Principle · Why a cache works',
    build(K) {
      const w = cacheWorld(K);
      const RX = [4.6, 6.3, 8.0, 9.7, 11.4], HOT = [1, 3], RZ = 2.6;
      place(K.root, slab(8.6, 2.2, PAL.indigo, 0.35), 8, Y, RZ);
      const recs = RX.map((x) => place(K.root, crate(PAL.indigo, 1.2, 0.7), x, Y + 0.75, RZ));
      const heat = RX.map((x) => place(K.root, ring(1.0, { color: PAL.amber, w: 0.1, k: 2 }), x, Y + 0.42, RZ));
      const shelfL = tag(K.root, 'Data in the database', 'name', 0.54, 8, Y + 0.2, RZ + 1.9);
      const hotL = tag(K.root, 'Hot: just a few', 'warn', 0.58, 8, Y + 2.2, RZ);
      const wr = place(K.root, bit({ color: C.wr, scale: 1.05 }));
      const wrL = tag(K.root, 'Create link ×1', 'warn', 0.54);
      const rq = crowd(K.root, 14, C.req, 0.9);
      const cnt = tag(K.root, '', 'info', 0.62, -11, Y + 7.6, -1, MONO);
      const hc = HOT.map(() => place(K.root, crate(PAL.pink, 1.4, 0.8)));
      const T = { w: K.say('A short link is created once', -0.4), r: K.say('but clicked many times', -0.4), hot: K.say('reads tend to crowd', -0.2), num: K.say('the latency numbers from lesson two', -0.2), mem: K.say('Put the hot data in memory', -0.2), no: K.say('most reads never touch the database', -0.3) };
      return { w, RX, HOT, RZ, recs, heat, shelfL, hotL, wr, wrL, rq, cnt, hc, T, SP: 0.42 };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, RZ = s.RZ, FZ = RZ + 1.7;
      const cam = camK(lt, [[0, [-2, 17.5, 33], [0.5, 3.0, 0.5]], [T.hot, [0, 17, 31], [0.8, 3.2, 0.8]], [T.mem, [0, 17, 31], [0.5, 3.2, 0.5]], [d, [-1, 17, 31.5], [0.2, 3.0, 0.5]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      w.W.blink(lt);
      w.rack.show(eBack(P(lt, T.mem - 0.3, T.mem + 0.3)));
      w.L.rack.show(inn(lt, T.mem)); w.L.D.show(1); w.L.W.show(1 - inn(lt, T.w + 1.6, 0.3));
      // 写一次：琥珀色请求创建一条记录（2 号，后来成了热门）
      const pw = go(s.wr, lt, [[T.w, WP], [T.w + 0.9, [-1, Y, FZ]], [T.w + 1.7, [s.RX[1], Y, FZ]], [T.w + 2.3, [s.RX[1], Y, FZ]]], { col: C.wr });
      follow(s.wrL, pw, 1.7, pw ? 1 : 0);
      // 读很多次：大多数读落在热门的两条上；热数据进了内存后，读到缓存台就返回
      s.rq.forEach((b) => b.show(0));
      const kMax = Math.floor((lt - T.r) / s.SP);
      for (let k = Math.max(0, kMax - 9); k <= kMax; k++) {
        const t0 = T.r + k * s.SP, hot = rnd(k * 7 + 1) < 0.8, i = hot ? s.HOT[k % 2] : [0, 2, 4][k % 3];
        const toCache = hot && t0 > T.mem + 0.7, z = ((k % 3) - 1) * 0.5;
        const a = [WP[0], Y, WP[2] + z];
        const ks = toCache ? [[t0, a], [t0 + 0.9, [FRONT[0], Y, FRONT[2] + z]], [t0 + 1.05, [FRONT[0], Y, FRONT[2] + z]], [t0 + 1.9, a]]
          : [[t0, a], [t0 + 0.9, [-1, Y, FZ + 0.3 + z]], [t0 + 1.6, [s.RX[i], Y, FZ]], [t0 + 1.8, [s.RX[i], Y, FZ]], [t0 + 2.5, [-1, Y, FZ + 0.3 + z]], [t0 + 3.4, a]];
        const back = toCache ? t0 + 0.97 : t0 + 1.7;
        go(s.rq[k % 14], lt, ks, { col: (t) => (t > back ? C.ok : C.req), ei: 0.4 });
      }
      const n = Math.max(0, Math.floor((lt - T.r - 1.2) / s.SP) + 1);
      const wrote = lt > T.w + 1.7;
      s.cnt.set(lt < T.r + 1.2 ? '1 write' : `1 write · ${n} reads (example)`, '#e6e4ff').show(wrote ? inn(lt, T.w + 1.7) : 0);
      // 记录与热度
      s.recs.forEach((c, i) => { const isHot = s.HOT.includes(i); c.show(i === 1 ? eBack(P(lt, T.w + 1.7, T.w + 2.1)) : 1).tint(PAL.indigo).glow(isHot ? 0.5 + 1.3 * inn(lt, T.hot) * (0.75 + 0.25 * Math.sin(lt * 5 + i)) : 0.35); });
      s.heat.forEach((r, i) => { r.show(s.HOT.includes(i) ? inn(lt, T.hot) : 0); r.color(PAL.amber, 1.6 + 0.8 * Math.sin(lt * 5 + i)); });
      s.hotL.show(pulse(lt, T.hot + 0.3, T.mem + 0.4, 0.3)); s.shelfL.show(inn(lt, 0.5) * (1 - pulse(lt, T.hot + 0.3, T.mem + 0.4, 0.3)));
      // 热数据搬进内存
      s.hc.forEach((c, j) => { const k = P(lt, T.mem + j * 0.3, T.mem + 0.9 + j * 0.3); const p = arc([s.RX[s.HOT[j]], Y + 0.75, RZ], slotP(j + 1), eIO(k), 3); c.g.position.set(...p); c.g.rotation.y = k < 1 ? lt * 3 : 0; c.show(k > 0 ? 1 : 0).glow(0.6 + 0.5 * pulse(lt, T.no, T.no + 1.5, 0.3)); });
      const busy = P(lt, T.r + 1, T.r + 3.5) * (1 - P(lt, T.no, T.no + 1.5));
      w.D.fill(0.45 + 0.35 * busy).color(busy > 0.5 ? PAL.amber : C.db, 2.4 + busy);
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.num), 1 - P(lt, s.T.mem + 0.6, s.T.mem + 1.1));
      if (a <= 0) return;
      H.panel(590, 112, 740, 150, { accent: H.COL.amber, a });
      H.txt('LATENCY · LESSON 2', 616, 148, { size: 20, weight: 800, color: H.COL.amber, ls: 3, a });
      H.txt('Over 1,000× apart', 1304, 150, { size: 24, weight: 800, align: 'right', color: H.COL.amber, a: a * inn(lt, s.T.num + 2.6) });
      const X = H.x, bx = 830, bw = 330;
      const row = (name, v, k, y, c) => {
        H.txt(name, 616, y, { size: 26, weight: 700, a });
        X.save(); X.globalAlpha *= a; X.fillStyle = 'rgba(255,255,255,0.1)'; X.fillRect(bx, y - 16, bw, 14); X.fillStyle = c; X.shadowColor = c; X.shadowBlur = 10; X.fillRect(bx, y - 16, Math.max(3, bw * k), 14); X.restore();
        H.txt(v, 1304, y, { size: 26, weight: 700, f: H.MONO, align: 'right', color: c, a });
      };
      const g = eOut(P(lt, s.T.num + 0.6, s.T.num + 2.6));
      row('Main memory', '100 ns', g / 1500, 196, H.COL.lime);
      row('SSD read', '150 µs', g, 240, H.COL.red);
    },
  },

  // ───────── 旁路缓存：命中、未命中回填、写时删缓存（ch01 cache 前半） ─────────
  aside: {
    mood: 'action', stage: 'Approach · Cache-aside',
    build(K) {
      const w = cacheWorld(K);
      const it = cacheItems(K, ['user:7 · v1', 'user:3', 'item:5']);
      const f9 = cacheItems(K, ['user:9'])[0], f7 = cacheItems(K, ['user:7 · v2'])[0];
      const fly = [0, 1].map(() => place(K.root, crate(PAL.pink, 1.4, 0.8)));
      const rq = crowd(K.root, 3, C.req, 1.1);
      const lrq = ['user:7', 'user:9', 'user:7'].map((t) => tag(K.root, t, 'info', 0.55, 0, 0, 0, MONO));
      lrq.forEach((l) => { l.L.border = '#3ee8ff'; });
      const res = tag(K.root, '', 'ok', 0.66, -1, Y + 4.4, 3.8);
      const wr = place(K.root, bit({ color: C.wr, scale: 1.05 }));
      const wrL = tag(K.root, 'Update user:7', 'warn', 0.56);
      const dbNew = tag(K.root, '① Database: user:7 = v2', 'warn', 0.58, 9, Y + 1.2, -0.8);
      const zap = beam([[8, Y + 4.2, -3.2], [3, Y + 7, -1.5], [-4, Y + 2.0, 1]], { color: PAL.red, r: 0.08, k: 1.8 }); K.root.add(zap.g);
      const pop = place(K.root, burst({ color: PAL.red, n: 20, spread: 1.6, up: 1.8 }), -4, Y + 1.0, 1);
      const delL = tag(K.root, '② Delete the cached value', 'bad', 0.58, -4, Y + 3.0, 1);
      const retryL = tag(K.root, 'Delete failed → retry', 'warn', 0.54, 3, Y + 7.6, -1.5);
      const T = { hit: K.say('On a hit, return', -1.4), miss: K.say('On a miss', -0.5), fill: K.say('write the result back to the cache', 0), wr: K.say('update the database first', -1.4), del: K.say('then delete the old value', -0.2), retry: K.say('If the delete fails', -0.2), next: K.say('The next read', -0.9) };
      T.back9 = Math.max(T.miss + 3.5, T.fill + 0.2);
      return { w, it, f9, f7, fly, rq, lrq, res, wr, wrL, dbNew, zap, pop, delL, retryL, T };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 1, p), lerp(14, 15, p), lerp(26, 27, p)], [lerp(-1, 0.5, p), 2.6, lerp(0, -0.5, p)], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const w = s.w; w.W.blink(lt); w.W.load(0.85); w.D.fill(0.55);
      Object.values(w.L).forEach((l) => l.show(1));
      // 缓存项：user:7 v1 在被删掉前一直在；user:9、user:7 v2 回填进来
      const tDel = T.del + 0.5, n0 = T.next + 2.9;
      const put = (o, i, a, up = 0) => { const [x, y, z] = slotP(i); o.c.g.position.set(x, y, z); o.c.g.rotation.set(0, 0, 0); o.c.show(a); o.l.g.position.set(x, y + 1.1 + up, z); o.l.show(a > 0.5 ? 1 : 0); };
      put(s.it[0], 0, 1 - P(lt, tDel, tDel + 0.3), 0.85); s.it[0].c.tint(lt > T.del && lt < tDel + 0.3 ? PAL.red : PAL.pink).glow(0.5 + 1.5 * pulse(lt, T.hit + 1.2, T.hit + 2.2, 0.15));
      put(s.it[1], 1, 1); s.it[1].c.glow(0.5); put(s.it[2], 2, 1); s.it[2].c.glow(0.5);
      put(s.f9, 3, eBack(P(lt, T.back9, T.back9 + 0.4))); s.f9.c.glow(0.5 + pulse(lt, T.back9, T.back9 + 1, 0.2));
      put(s.f7, 0, eBack(P(lt, n0, n0 + 0.4)), 0.85); s.f7.c.tint(PAL.pink).glow(0.6 + pulse(lt, n0, n0 + 1, 0.2)); restyle(s.f7.l, 'ok');
      s.pop.play(P(lt, tDel, tDel + 0.9));
      // 读请求：① 命中  ② 未命中 → 数据库 → 回填  ③ 删除后再读 → 未命中 → 取回新值
      const t3 = T.next;
      const R = [
        { ks: [[T.hit, WP], [T.hit + 1.2, FRONT], [T.hit + 1.5, FRONT], [T.hit + 2.5, WP]], back: T.hit + 1.4 },
        { ks: [[T.miss, WP], [T.miss + 1.2, FRONT], [T.miss + 1.5, FRONT], [T.miss + 2.6, DBP], [T.miss + 2.9, DBP], [T.back9, FRONT], [T.back9 + 0.2, FRONT], [T.back9 + 1.3, WP]], back: T.miss + 2.8 },
        { ks: [[t3, WP], [t3 + 0.9, FRONT], [t3 + 1.1, FRONT], [t3 + 1.9, DBP], [t3 + 2.1, DBP], [t3 + 2.9, FRONT], [t3 + 3.05, FRONT], [t3 + 3.9, WP]], back: t3 + 2.0 },
      ];
      R.forEach((r, i) => { const pp = go(s.rq[i], lt, r.ks, { col: (t) => (t > r.back ? C.ok : C.req), ei: 0.4 }); follow(s.lrq[i], pp, 1.6, pp ? 1 : 0); });
      flyBox(s.fly[0], lt, T.miss + 2.9, T.back9, slotP(3));
      flyBox(s.fly[1], lt, t3 + 2.1, t3 + 2.9, slotP(0));
      s.fly[1].tint(PAL.lime);
      const hitA = pulse(lt, T.hit + 1.2, T.hit + 2.6, 0.2), missA = Math.max(pulse(lt, T.miss + 1.3, T.miss + 2.6, 0.2), pulse(lt, t3 + 0.9, t3 + 2.0, 0.2));
      s.res.set(hitA > 0 ? '✓ Hit' : '✕ Miss → query database'); restyle(s.res, hitA > 0 ? 'ok' : 'warn'); s.res.show(Math.max(hitA, missA));
      // 写：先更新数据库，再删缓存
      const pw = go(s.wr, lt, [[T.wr, [3, Y, 6.5]], [T.wr + 1.4, [7.2, Y, -1.4]], [T.wr + 1.8, [7.2, Y, -1.4]]], { col: C.wr });
      follow(s.wrL, pw, 1.6, pw ? 1 : 0);
      s.dbNew.show(pulse(lt, T.wr + 1.3, t3 + 2.4, 0.25));
      s.zap.flow(lt * 1.5).draw(eOut(P(lt, T.del, T.del + 0.5))).alpha(Math.max(pulse(lt, T.del, T.del + 1.3, 0.2), pulse(lt, T.retry, T.retry + 1.3, 0.2)));
      s.delL.show(pulse(lt, tDel, t3 + 0.8, 0.25)); s.retryL.show(pulse(lt, T.retry, t3 + 0.6, 0.25));
      w.D.color(C.db, 2.4 + 1.5 * pulse(lt, T.wr + 1.3, T.wr + 2.2, 0.2));
    },
    hud(s, lt, d, H) {
      const T = s.T, a = Math.min(inn(lt, T.wr - 0.4), fadeOut(lt, d));
      H.card(1340, 620, 520, { tag: 'CACHE-ASIDE', title: 'Read cache, write DB', lines: [['Read: cache, else DB, then fill', H.COL.ink], ['Write: update DB, delete cache', lt > T.del ? H.COL.amber : H.COL.dim], ['Delete fails: retry or compensate', lt > T.retry ? H.COL.amber : H.COL.dim]], color: H.COL.pink, a, size: 23 });
    },
  },

  // ───────── 过期、淘汰与命中率（ch01 cache 后半） ─────────
  evict: {
    mood: 'action', stage: 'Approach · Expiry and eviction',
    build(K) {
      const w = cacheWorld(K);
      const T = { ttl: K.say('Give every item an expiry time', -0.2), exp: K.say('delete it when time is up', -0.1), full: K.say('when it is full', -0.6), lru: K.say('Evict the least recently used', -0.2), old: K.say('the item nobody has touched', -0.2), out: K.say('has to leave', -0.5), rate: K.say('Also watch the hit rate', -0.2) };
      const items = [
        { key: 'user:7', slot: 0, t0: -1, t1: 1e9, ttl: 1e9 },
        { key: 'user:3', slot: 1, t0: -1, t1: T.out + 0.9, lru: true, ttl: 1e9 },
        { key: 'item:5', slot: 2, t0: -1, t1: T.exp + 1.0, exp: true, ttl: T.exp + 0.35 },
        { key: 'user:9', slot: 3, t0: -1, t1: 1e9, ttl: 1e9 },
        { key: 'user:5', slot: 2, t0: T.full + 0.6, t1: 1e9, ttl: 1e9 },
        { key: 'user:4', slot: 1, t0: T.out + 1.0, t1: 1e9, ttl: 1e9 },
      ];
      const its = cacheItems(K, items.map((x) => x.key));
      // 有效期条：缓存台前沿的一根细条，越短越接近过期
      const ttl = items.map(() => { const m = glowMat(PAL.amber, 1.8), b = new THREE.Mesh(new THREE.BoxGeometry(1, 0.14, 0.2), m), bg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.3), mat(0x14163a)); b.position.y = 0.05; const g = new THREE.Group(); g.add(bg, b); K.root.add(g); return { g, set(rem, c) { b.scale.x = Math.max(0.001, 1.4 * rem); b.position.x = -0.7 * (1 - rem); setGlow(m, c, 1.8); }, show(a) { g.visible = a > 0.3; } }; });
      const fl5 = place(K.root, crate(PAL.pink, 1.4, 0.8)), nw = place(K.root, crate(PAL.pink, 1.4, 0.8));
      const nwL = tag(K.root, 'user:4 · new', 'ext', 0.52, 0, 0, 0, MONO);
      const expPop = place(K.root, burst({ color: PAL.amber, n: 16, size: 0.12, spread: 1.3, up: 1.4 }), SX[2], Y + 1.0, 1);
      const L = { ttl: tag(K.root, 'Bar = time left', 'warn', 0.56, -1, Y + 0.3, 5.2), exp: tag(K.root, 'Expired → delete', 'warn', 0.58, SX[2], Y + 3.0, 1.2), full: tag(K.root, 'Full 4/4 (example)', 'warn', 0.56, -1, Y + 0.3, 5.2), old: tag(K.root, 'Untouched the longest', 'warn', 0.56, SX[1], Y + 2.9, 1.2), lru: tag(K.root, 'LRU: evict', 'bad', 0.58, SX[1], Y + 2.9, 1.2) };
      const storm = crowd(K.root, 26, C.req, 0.85);
      return { w, T, items, its, ttl, fl5, nw, nwL, expPop, L, storm };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-2, 14, 25], [-1, 3.0, 0]], [T.ttl, [-1.5, 13, 22.5], [-0.8, 2.8, 0.3]], [T.rate - 0.6, [-0.5, 13, 22.5], [-0.5, 2.8, 0.3]], [T.rate + 0.8, [0, 14.5, 26], [0.5, 2.8, -0.3]], [d, [1, 15, 27], [1, 2.8, -0.4]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const w = s.w; w.W.blink(lt); w.W.load(0.85);
      w.L.W.show(1); w.L.D.g.position.x = 6.4; w.L.D.show(1); w.L.rack.show(1);
      s.items.forEach((it, i) => {
        const { c, l } = s.its[i], r = s.ttl[i];
        if (lt < it.t0 || lt > it.t1) { c.show(0); l.show(0); r.show(0); return; }
        const [x, y, z] = slotP(it.slot);
        const inK = it.t0 < 0 ? 1 : eBack(P(lt, it.t0, it.t0 + 0.4));
        const ev = it.lru ? P(lt, it.t1 - 0.9, it.t1) : 0, ex = it.exp ? P(lt, it.ttl, it.t1) : 0;
        c.g.position.set(x - ev * 1.5, y + hop(ev) * 1.2 - ev * ev * 3 - ex * 0.7, z + ev * 3); c.g.rotation.set(ev * 2, 0, ev * 3);
        c.show(inK * (1 - P(ev, 0.7, 1)) * (1 - ex));
        const old = it.lru ? pulse(lt, T.old, it.t1, 0.2) : 0;
        c.tint(ex > 0 ? 0x8a6a40 : PAL.pink).glow(it.lru ? 0.5 - 0.35 * old : 0.5);
        l.g.position.set(x, y + 1.1, z); l.show(inK * (1 - ev) * (1 - ex));
        // 有效期条：随时间缩短，快到期时变红
        const rem = it.exp ? 1 - P(lt, T.ttl, it.ttl) : [0.9, 0.7, 1, 0.8, 1, 1][i] - 0.2 * P(lt, Math.max(T.ttl, it.t0), d);
        r.g.position.set(x, Y + 0.56, 2.15); r.set(rem, rem < 0.35 ? PAL.red : PAL.amber);
        r.show(inn(lt, Math.max(T.ttl, it.t0 + 0.3)) * (1 - ev) * (it.exp ? 1 - P(lt, it.ttl, it.ttl + 0.2) : 1));
      });
      s.expPop.play(P(lt, s.items[2].ttl, s.items[2].ttl + 0.9));
      s.L.exp.show(pulse(lt, s.items[2].ttl, T.full + 0.4, 0.25));
      // 回填 user:5（缓存满了）；新来的 user:4 悬在上方，等 LRU 腾位置
      flyBox(s.fl5, lt, T.full - 0.4, T.full + 0.6, slotP(2));
      const hov = [1, Y + 3.5, 1.2], nk = P(lt, T.lru - 1.2, T.lru - 0.2), dk = P(lt, T.out + 0.6, T.out + 1.0);
      if (nk > 0 && dk < 1) {
        const q = nk < 1 ? arc([DBP[0], Y + 2.2, DBP[2]], hov, eIO(nk), 1.5) : dk > 0 ? mix(hov, slotP(1), eIO(dk)) : [hov[0], hov[1] + Math.sin(lt * 3) * 0.12, hov[2]];
        s.nw.g.position.set(...q); s.nw.g.rotation.set(0, lt * 1.5, 0); s.nw.show(1).glow(1.0);
        s.nwL.g.position.set(q[0], q[1] + 1.1, q[2]); s.nwL.show(dk > 0 ? 0 : 1);
      } else { s.nw.show(0); s.nwL.show(0); }
      s.L.full.show(pulse(lt, T.full + 0.6, T.rate, 0.3)); s.L.ttl.show(pulse(lt, T.ttl + 0.2, T.full + 0.5, 0.25));
      s.L.old.show(pulse(lt, T.old, T.out, 0.2)); s.L.lru.show(pulse(lt, T.out + 0.05, T.rate - 0.2, 0.2));
      // 命中率下滑：大量未命中直冲数据库
      w.D.color(lt > T.rate + 2.2 ? PAL.red : C.db); w.D.fill(0.55 + 0.4 * P(lt, T.rate + 1, T.rate + 4));
      s.storm.forEach((b, i) => { const t0 = T.rate + 0.6 + i * 0.26; go(b, lt, [[t0, [-0.5 + (rnd(i) - 0.5) * 2, Y, 3.6]], [t0 + 1.4, [7 + (rnd(i + 3) - 0.5) * 1.6, Y, -2 + (rnd(i + 9) - 0.5) * 1.4]]], { col: C.req, fout: 0.2 }); });
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.rate, 0.6), fadeOut(lt, d));
      if (a <= 0) return;
      const k = eIO(P(lt, s.T.rate + 0.6, s.T.rate + 2.6));
      const hr = Math.round(lerp(98, 80, k)), miss = Math.round(lerp(200, 2000, k));
      H.card(1340, 560, 520, { tag: 'HIT RATE · 10K READS/S (EXAMPLE)', title: `Hit rate ${hr}%`, lines: [[`Reach the DB: ${miss.toLocaleString('en-US')}/s`, k > 0.9 ? H.COL.red : H.COL.ink], ['Down 18 points, DB reads ×10', H.COL.mute], ' '], color: H.COL.pink, a, size: 23 });
      H.statBar(1364, 738, 470, 'Hits', hr / 100, { color: H.COL.pink, a });
    },
  },

  // ───────── CDN：把缓存放到用户身边（ch14 cdn） ─────────
  cdn: {
    mood: 'calm', stage: 'Approach · CDN',
    build(K) {
      place(K.root, island({ r: 7, seed: 41, tiles: true }), 0, 0, 0);
      place(K.root, island({ r: 6, seed: 43, top: 0x4a3f6e }), 0, -3, -28);
      place(K.root, island({ r: 4.5, seed: 45, top: 0x3b4f72, deco: false }), -15, -0.6, 8);
      place(K.root, island({ r: 4.5, seed: 47, top: 0x3b4f72, deco: false }), 15, -0.6, 8);
      const edge = place(K.root, tower({ h: 5, w: 3, d: 3, color: 0x2f3c74, seed: 49 }), 0, Y, -2.5);
      const dish = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.1, 8, 48), glowMat(PAL.cyan, 2.2)); dish.rotation.x = Math.PI / 2; dish.position.set(0, Y + 5.8, -2.5); K.root.add(dish);
      const rack = new THREE.Group(); place(K.root, rack, 0, Y, 2.2);
      { const m = mesh(new RoundedBoxGeometry(4.6, 0.3, 1.6, 2, 0.08), mat(0x2b2a5a, { rough: 0.3, clearcoat: 1 })); m.position.y = 1.1; rack.add(m); }
      const slotM = [0, 1, 2].map((i) => { const m = glowMat(PAL.cyan, 0.8, { opacity: 0.4, additive: true }); const p = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 1.1), m); p.position.set(-1.4 + i * 1.4, 1.28, 0); rack.add(p); return m; });
      const cached = [0, 1, 2].map((i) => { const c = chunk(PAL.cyan, 0.7); c.g.position.set(-1.4 + i * 1.4, 1.75, 0); rack.add(c.g); return c; });
      const ori = place(K.root, silo({ r: 2.4, h: 5, color: PAL.amber }), 0, Y - 3, -28);
      const sA = place(K.root, screen(2.6, 1.6), -15.5, Y - 0.6, 7); sA.g.rotation.y = 0.5;
      const sB = place(K.root, screen(2.6, 1.6), 15.5, Y - 0.6, 7); sB.g.rotation.y = -0.5;
      const vA = place(K.root, bit({ color: PAL.cyan, scale: 1.1 })), vB = place(K.root, bit({ color: PAL.cyan, scale: 1.1 }));
      const VA = [-13.8, Y - 0.6, 9.5], VB = [13.8, Y - 0.6, 9.5], EG = [0, Y + 2.8, 2.2];
      const arcPts = (a, b, h = 4, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + Math.sin(u * Math.PI) * h, lerp(a[2], b[2], u)]; });
      const bA = beam(arcPts([VA[0], VA[1] + 1, VA[2]], EG, 2.5), { color: PAL.cyan, r: 0.07, k: 1.6 }), bB = beam(arcPts([VB[0], VB[1] + 1, VB[2]], EG, 2.5), { color: PAL.cyan, r: 0.07, k: 1.6 });
      const bO = beam(arcPts([0, Y + 5, -3], [0, Y + 2.2, -27], 7), { color: PAL.amber, r: 0.1, k: 2.0 });
      K.root.add(bA.g, bB.g, bO.g);
      const req = [0, 1, 2].map(() => place(K.root, chunk(PAL.cyan, 0.4)));
      const segs = [0, 1, 2, 3].map(() => place(K.root, chunk(PAL.cyan, 0.6)));
      const oldPop = place(K.root, burst({ color: PAL.red, n: 16, size: 0.12, spread: 1.2, up: 1.4 }), -1.4, Y + 1.8, 2.2);
      const L = {
        edge: tag(K.root, 'CDN node · near users', 'info', 0.64, 0, Y + 7.2, -2.5),
        ori: tag(K.root, 'Origin', 'warn', 0.7, 0, Y + 3.6, -28),
        files: tag(K.root, 'Images · styles · scripts', 'info', 0.56, 0, Y + 0.1, 4.2),
        hit: tag(K.root, '✓ Hit', 'ok', 0.75, 0, Y + 4.2, 3.4),
        miss: tag(K.root, '✕ Miss → to origin', 'bad', 0.75, 0, Y + 4.2, 3.4),
        old: tag(K.root, '✕ Old file invalidated', 'bad', 0.62, -1.6, Y + 4.2, 3.0),
        uA: tag(K.root, 'User A', 'name', 0.56, -15, Y - 0.2, 11.6), uB: tag(K.root, 'User B', 'name', 0.56, 15, Y - 0.2, 11.6),
      };
      L.edge.L.border = '#3ee8ff'; L.files.L.border = '#3ee8ff';
      const T = { st: K.say('Images, styles, and scripts', -0.2), hit: K.say('On a hit, it answers'), miss: K.say('On a miss'), back: K.say('the node goes back to the origin'), cache: K.say('keeps a copy'), next: K.say('The next user'), upd: K.say('When a file changes', -0.2) };
      return { edge, dish, rack, slotM, cached, ori, sA, sB, vA, vB, VA, VB, bA, bB, bO, req, segs, oldPop, L, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const far = pulse(lt, T.back - 0.4, T.cache + 0.6, 0.8);
      K.cam.set([lerp(3, 17, far), lerp(17, 28, far), lerp(33, 33, far)], [0, lerp(2.4, -3, far), lerp(0, -8, far)], lerp(42, 49, far));
      K.fx.dof(0.5, 0.3, 1.8);
      s.edge.blink(lt); s.dish.rotation.z = lt * 0.6;
      // 时序：A 命中（槽 0）；B 没命中（槽 1）→ 回源 → 缓存 → 给 B；A 再要槽 1 → 命中
      const tA = T.hit - 1.0, tB = T.miss - 0.8, tO1 = T.back, tO2 = T.back + 1.2, tC = Math.max(tO2 + 1.1, T.cache), tA2 = T.next - 0.4;
      const go1 = (t0, dur = 0.8) => P(lt, t0, t0 + dur);
      const ride = (c, bm, u, rev = false) => { if (u <= 0 || u >= 1) { c.show(0); return; } const pp = bm.at(rev ? 1 - eIO(u) : eIO(u)); c.at(pp.x, pp.y, pp.z).spin(lt * 4).show(1); };
      s.bA.draw(eOut(P(lt, tA - 0.4, tA))).flow(lt); s.bB.draw(eOut(P(lt, tB - 0.4, tB))).flow(lt);
      s.bO.draw(eOut(P(lt, tO1 - 0.2, tO1 + 0.5))).flow(lt).alpha(1 - P(lt, tC + 0.3, tC + 0.9));
      ride(s.req[0], s.bA, go1(tA)); ride(s.req[1], s.bB, go1(tB)); ride(s.req[2], s.bA, go1(tA2));
      ride(s.segs[0], s.bA, go1(tA + 0.9), true);
      const uo = P(lt, tO1, tO2 - 0.1), ub = P(lt, tO2, tC - 0.1);
      if (uo > 0 && uo < 1) { const pp = s.bO.at(eIO(uo)); s.segs[1].at(pp.x, pp.y, pp.z).tint(PAL.cyan).spin(lt * 4).show(0.7); }
      else if (ub > 0 && ub < 1) { const pp = s.bO.at(1 - eIO(ub)); s.segs[1].at(pp.x, pp.y, pp.z).tint(PAL.amber).spin(lt * 4).show(1.2); }
      else s.segs[1].show(0);
      ride(s.segs[2], s.bB, go1(tC + 0.2), true);
      ride(s.segs[3], s.bA, go1(tA2 + 0.9), true);
      // 节点上的缓存：文件更新后，旧的槽 0 失效
      const inv = P(lt, T.upd + 0.4, T.upd + 1.2);
      s.cached[0].tint(lt > T.upd + 0.2 ? PAL.red : PAL.cyan).spin(lt).show(1 - inv);
      s.cached[2].tint(PAL.cyan).spin(lt + 1).show(1);
      s.cached[1].tint(lt > tC + 0.6 ? PAL.cyan : PAL.amber).spin(lt + 2).show(eBack(P(lt, tC - 0.1, tC + 0.3)));
      s.oldPop.play(P(lt, T.upd + 1.0, T.upd + 1.9));
      const hitF = Math.max(pulse(lt, tA + 0.8, tA + 1.8, 0.15), pulse(lt, tA2 + 0.8, tA2 + 1.8, 0.15));
      const missF = pulse(lt, tB + 0.8, tC, 0.2);
      s.slotM.forEach((m, i) => setGlow(m, i === 1 && missF > 0.2 ? PAL.red : (i === 0 && pulse(lt, tA + 0.8, tA + 1.8, 0.15) > 0.2) || (i === 1 && pulse(lt, tA2 + 0.8, tA2 + 1.8, 0.15) > 0.2) ? PAL.lime : i === 0 && inv > 0 ? PAL.red : PAL.cyan, 0.8 + 1.6 * (i === 1 ? Math.max(missF, hitF) : hitF)));
      s.L.hit.show(hitF); s.L.miss.show(missF * (1 - hitF)); s.L.edge.show(1 - far); s.L.ori.show(far);
      s.L.files.show(inn(lt, T.st) * (1 - far)); s.L.old.show(pulse(lt, T.upd + 0.3, d, 0.25));
      s.L.uA.show(1 - far); s.L.uB.show(1 - far);
      s.ori.fill(0.8);
      s.vA.at(s.VA[0], s.VA[1] + hop(Math.max(go1(tA - 0.3, 0.4), go1(tA2 - 0.3, 0.4))) * 0.6, s.VA[2]).look(0, 0).tint(PAL.cyan).show(1);
      s.vB.at(s.VB[0], s.VB[1] + hop(go1(tB - 0.3, 0.4)) * 0.6, s.VB[2]).look(0, 0).tint(lt > tB + 1 && lt < tC + 1 ? PAL.amber : PAL.cyan).show(1);
      s.sA.mode(lt > tA + 1.7 ? 'playing' : 'off', P(lt, tA + 1.7, d + 4)); s.sB.mode(lt > tC + 1.0 ? 'playing' : 'off', P(lt, tC + 1.0, d + 4));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.upd + 0.6), fadeOut(lt, d));
      H.card(1330, 330, 530, { tag: 'CDN · NOTES', title: 'Static content, nearby', lines: [['Billed by traffic in and out', H.COL.ink], ['Expiry: not too long or too short', H.COL.ink], ['File changed: invalidate old copies', H.COL.amber]], color: H.COL.cyan, a, size: 24 });
    },
  },

  // ───────── 缓存算好的答案：前缀树节点挂 top-k（ch13 cache） ─────────
  precompute: {
    mood: 'action', stage: 'Approach · Precompute the answers',
    build(K) {
      const T = makeTrie(K.root);
      const tS = K.say('scanning and sorting on every keystroke', -0.2), tW = K.say('a background job works out'), tT = K.say('On the t node'), tCost = K.say('The cost is');
      const visit = ['tr', 'to', 't', 'wi', 'w', ''], vt = visit.map((_, i) => tW + 0.3 + i * 0.62);
      const worker = place(K.root, bit({ color: PAL.amber, scale: 0.9 }));
      const crown = mesh(new THREE.ConeGeometry(0.26, 0.4, 5), glowMat(PAL.amber, 2.4)); crown.position.y = 1.05; worker.g.add(crown);
      const wl = tag(K.root, 'Background job', 'warn', 0.55);
      const caches = {};
      for (const n of T.list) if (n.word == null || n.p === 'tre') caches[n.p] = place(K.root, coin(PAL.lime));
      const banners = Object.fromEntries(['', 't', 'w', 'tr'].map((p) => [p, tag(K.root, topS(p), 'warn', p === 't' ? 0.7 : 0.55, 0, 0, 0, MONO)]));
      const stI = place(K.root, island({ r: 3.2, seed: 41, deco: false, top: 0x3b4f72 }), -15, -1.8, -7);
      const st = place(K.root, silo({ r: 1.3, h: 3.2, color: PAL.amber }), -15, -0.6, -7);
      const stl = tag(K.root, 'Storage', 'warn', 0.6, -15, 4.0, -7);
      const scanL = tag(K.root, 'Live scan: walk the whole subtree', 'bad', 0.62, -7.5, 4.2, -4);
      return { T, visit, vt, worker, wl, caches, banners, stI, st, stl, scanL, tS, tW, tT, tCost };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.4 * pulse(lt, s.tS, s.tW + 0.6, 0.5));
      const zoom = eIO(P(lt, s.tT - 0.6, s.tT + 0.8)), back = eIO(P(lt, s.tCost - 0.2, s.tCost + 1.2));
      const tg = [lerp(lerp(-1, -6, zoom), 0, back), 1.5, lerp(lerp(0.4, -3, zoom), 0.4, back)];
      K.cam.set([tg[0] - 1, lerp(lerp(26, 16, zoom), 25, back), tg[2] + lerp(lerp(26, 16, zoom), 26, back)], tg, 38);
      K.fx.dof(0.5, 0.28, 1.8);
      const vtOf = (p) => { const i = s.visit.indexOf(p); return i >= 0 ? s.vt[i] : null; };
      // 现扫现排：t 下面的整棵子树一层层闪红
      const scan = (n) => (n.p.startsWith('t') && lt > s.tS && lt < s.tW ? pulse(lt, s.tS + 0.3 + (n.d - 1) * 0.35, s.tW, 0.2) : 0);
      trieFrame(s.T, lt, {
        glow: (n) => { const v = vtOf(n.p); if (n.p === 't' && lt > s.tT) return [PAL.lime, 2.2 + 0.4 * Math.sin(lt * 4)]; if (scan(n) > 0.3) return [PAL.red, 1.4 + 0.8 * Math.abs(Math.sin(lt * 6 + n.d))]; return v != null && lt > v ? [PAL.amber, 1.3 + 1.5 * pulse(lt, v, v + 0.6, 0.1)] : [PAL.cyan, 1.1]; },
        ec: (n) => (scan(n) > 0.3 ? [PAL.red, 1.8] : [PAL.cyan, 1.4]),
        text: wordText, flag: (n) => (n.word != null ? 1 : 0), lab: (n) => (n.d >= 3 || n.p[0] === 'w' ? 1 - zoom * (1 - back) : 1),
      });
      s.scanL.show(pulse(lt, s.tS + 0.4, s.tW, 0.25));
      // 后台任务：在节点之间跳跃，逐个挂上答案
      const pts = s.visit.map((p) => s.T.N[p].pos);
      let wx = pts[0].x - 4, wy = pts[0].y + 3, wz = pts[0].z;
      for (let i = 0; i < pts.length; i++) {
        const a = i === 0 ? V(pts[0].x + 3, pts[0].y + 3, pts[0].z - 3) : pts[i - 1], b = pts[i], k = eIO(P(lt, s.vt[i] - 0.55, s.vt[i]));
        if (lt >= s.vt[i] - 0.55) { wx = lerp(a.x, b.x, k); wz = lerp(a.z, b.z, k); wy = lerp(a.y, b.y, k) + 0.3 + hop(k) * 2.2; }
      }
      const wOn = eBack(P(lt, s.tW - 0.3, s.tW + 0.2)) * (1 - P(lt, s.vt[5] + 0.8, s.vt[5] + 1.2));
      s.worker.at(wx, wy, wz).face(0).show(wOn); s.wl.g.position.set(wx, wy + 2.1, wz); s.wl.show(wOn * (lt < s.tT ? 1 : 0));
      for (const [p, c] of Object.entries(s.caches)) {
        const n = s.T.N[p], v = vtOf(p) ?? s.vt[0] + 0.03 * n.i;
        c.show(eBack(P(lt, v, v + 0.4))); c.g.position.set(n.pos.x - 0.7, n.pos.y + 0.85 + Math.sin(lt * 2 + n.i) * 0.08, n.pos.z + 0.4); c.g.rotation.set(0, lt * 1.4 + n.i, 0);
      }
      for (const [p, b] of Object.entries(s.banners)) {
        const n = s.T.N[p], v = vtOf(p);
        b.g.position.set(n.pos.x, n.pos.y + (p === 't' ? 2.7 : p === '' ? 3.1 : 2.5), n.pos.z);
        b.show(eOut(P(lt, v + 0.1, v + 0.5)) * (p === 't' ? 1 : 1 - zoom * (1 - back)));
      }
      { const v = lt > s.tCost - 0.5, q = eBack(P(lt, s.tCost - 0.5, s.tCost + 0.1)); for (const o of [s.stI, s.st]) { o.g.visible = v; o.g.scale.setScalar(Math.max(0.001, q)); } }
      s.st.fill(lerp(0.25, 0.8, eIO(P(lt, s.tCost, s.tCost + 1.8)))).color(lt > s.tCost ? PAL.amber : PAL.indigo);
      s.stl.set(lt > s.tCost + 0.4 ? 'Storage ↑' : 'Storage').show(eOut(P(lt, s.tCost - 0.4, s.tCost + 0.2)));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.tCost + 0.2, 0.6), fadeOut(lt, d));
      H.card(1330, 330, 530, { tag: 'TRADE-OFF: SPACE FOR TIME', title: 'Just walk to the node', lines: [['+ Each node stores its top k', H.COL.amber], ['+ No scan, no sort, just return', H.COL.lime], ['Example: k = 3, sample counts', H.COL.mute]], color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 新做（ch11 道具）：缓存只存 ID，详情另取 ─────────
  ids: {
    mood: 'calm', stage: 'Approach · Cache only the IDs',
    build(K) {
      const w = feedWorld(K);
      // 另外两位读者的新闻流（只画一根小架子）
      const others = [[-12.6, -3.6, 'Reader B'], [4.0, -9.2, 'Reader C']].map(([x, z, n]) => {
        const g = new THREE.Group(); place(K.root, g, x, Y, z);
        { const m = mesh(new THREE.CylinderGeometry(0.1, 0.13, 3.4, 8), mat(0x3a3d78, { metal: 0.4, rough: 0.35 })); m.position.y = 1.7; g.add(m); }
        { const m = mesh(new RoundedBoxGeometry(1.6, 0.25, 1.4, 2, 0.08), mat(0x2b2a5a)); m.position.y = 0.12; g.add(m); }
        return { x, z, t: place(K.root, idTag(C.id, 1.1)), l: tag(K.root, `${n}'s feed`, 'warn', 0.5, x + (x > 0 ? 1.5 : 0), Y + 4.2, z) };
      });
      const author = place(K.root, bit({ color: PAL.pink, scale: 1.15 }));
      const aL = tag(K.root, 'Author posts', 'ext', 0.56, -3.5, Y + 2.4, 5.4);
      const card = place(K.root, postCard({ img: PAL.lime, s: 0.8 }));
      const fan = [0, 1, 2].map(() => place(K.root, idTag(C.id, 1.2)));
      const oneL = tag(K.root, 'Body stored once', 'ok', 0.58, -3.5, Y + 5.0, -4.5);
      const missL = tag(K.root, '#85 miss → database', 'name', 0.54, 1.5, Y + 5.4, -7.5);
      const T = { post: K.say('One post goes into', -0.2), waste: K.say('copying the whole post', -0.2), id: K.say('holds only post IDs', -0.3), one: K.say('The body is stored once', -0.2), read: K.say('At read time', -0.2), hyd: K.say('then go to the content cache', -0.2), full: K.say('get the full posts back', -0.3) };
      return { w, others, author, aL, card, fan, oneL, missL, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      K.cam.orbit([keys(lt, [[0, -2.8], [T.read, -2], [d, -1.2]]), 3.7, 0.3], keys(lt, [[0, -16], [T.read, -8], [d, -2]]), keys(lt, [[0, 16], [d, 14]]), keys(lt, [[0, 26], [T.read, 25], [d, 24.5]]), 38);
      K.fx.dof(0.5, 0.3, 1.8);
      // 发帖：正文进内容缓存，三张 ID 小票分到三个人的新闻流
      const t0 = T.post + 0.3, A = V(-3.5, Y + 1.6, 4.6);
      s.author.at(-3.5, Y + hop(P(lt, t0 - 0.4, t0)) * 0.5, 5.4).look(-3.5, -4.5).tint(PAL.pink, 0.4).show(1);
      s.aL.show(pulse(lt, T.post - 0.3, T.id, 0.3));
      const ck = P(lt, t0, t0 + 1.0);
      s.card.g.position.copy(arcP(A, HYD, eIO(ck), 2)); s.card.g.rotation.set(0, -0.3, 0); s.card.show(ck > 0 && ck < 1 ? 1 : 0);
      const dests = [rk(0), V(s.others[0].x + 0.5, Y + 2.8, s.others[0].z + 0.15), V(s.others[1].x + 0.5, Y + 2.8, s.others[1].z + 0.15)];
      const fanT = t0 + 1.1;
      s.fan.forEach((f, j) => { const k = P(lt, fanT + j * 0.25, fanT + 1.0 + j * 0.25); f.g.position.copy(arcP(HYD, dests[j], eIO(k), 3)); f.g.rotation.set(0, lt * 3, 0); f.show(k > 0 && k < 1 ? 1 : 0); });
      s.others.forEach((o, j) => { const arr = fanT + 1.0 + (j + 1) * 0.25; o.t.g.position.copy(dests[j + 1]); o.t.show(lt > arr ? 1 : 0); o.l.show(1 - P(lt, T.read, T.read + 0.4)); });
      w.hyd.fill(0.5).color(PAL.indigo, 2.4 + 2 * pulse(lt, T.one, T.read, 0.3)); w.hydL.show(1); s.oneL.show(pulse(lt, T.one + 0.2, d, 0.3));
      w.db.fill(0.6).color(PAL.indigo, 2.4 + 2 * pulse(lt, T.hyd + 0.5, T.full + 1.6, 0.2)); w.dbL.show(1);
      w.rackL.show(1); w.scrL.show(1);
      // 你的新闻流缓存：#88 是刚发的那张
      const arr0 = fanT + 1.0;
      const tRead = T.read + 0.2, gap = 0.45;
      w.rT.forEach((t, i) => {
        const on = i === 0 ? lt > arr0 : true, glowK = pulse(lt, T.id, T.one, 0.3);
        const out = P(lt, tRead + i * gap, tRead + i * gap + 0.6);
        t.g.position.copy(rk(i)); t.g.rotation.set(0, 0, Math.sin(lt * 2 + i) * 0.05); t.tint(C.id, 0.6 + 0.8 * glowK); t.show(on ? 1 : 0);
        w.rL[i].g.position.copy(rk(i)).add(V(1.4, 0, 0)); w.rL[i].show(on ? 1 : 0);
      });
      // 读：小票 → 内容缓存（#85 去数据库）→ 换成完整帖子 → 你的屏幕
      w.cards.forEach((c, i) => {
        const ti = tRead + i * gap, src = i === 3 ? DBF : HYD;
        const k1 = P(lt, ti, ti + 0.7), k2 = P(lt, Math.max(ti + 0.7, T.full - 0.4 + i * 0.25), Math.max(ti + 1.6, T.full + 0.5 + i * 0.25));
        let p = arcP(rk(i), src, eIO(k1), 1.5);
        if (k2 > 0) p = arcP(src, col(i), eIO(k2), 2);
        c.g.position.copy(p); c.g.rotation.set(0, -0.2, 0); c.ghost(0).avatar(IMG[i]); c.show(k1 > 0.5 ? 1 : 0);
      });
      s.missL.show(pulse(lt, tRead + 3 * gap + 0.6, d - 0.5, 0.25));
      s.w.me.at(8.4, Y + hop(P(lt, T.full + 1.6, T.full + 2.1)) * 0.6, 2.6).face(-0.9).tint(lt > T.full + 1.6 ? C.ok : C.req, 0.4).squash(1).show(1);
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.waste), 1 - P(lt, s.T.read, s.T.read + 0.5));
      if (a <= 0) return;
      H.panel(560, 112, 800, 112, { accent: H.COL.amber, a });
      H.txt('✕ Copy the whole post per follower', 592, 160, { size: 28, weight: 800, color: H.COL.red, a });
      H.txt('✓ One ID each, body stored once', 592, 204, { size: 28, weight: 800, color: H.COL.lime, a: a * inn(lt, s.T.id) });
    },
  },

  // ───────── 首领：幽灵帖（ch11 ghost） ─────────
  ghost: {
    mood: 'action', stage: 'Problem · Ghost posts',
    build(K) {
      const w = feedWorld(K);
      const why = [tag(K.root, '✕ Deleted', 'bad', 0.58), tag(K.root, '✕ Blocked', 'bad', 0.58)];
      const gt = place(K.root, gate({ w: 4.4, h: 4.4, color: PAL.lime, bars: 4 }), 1.2, Y, 0.5); gt.g.rotation.y = Math.PI / 2 - 0.75;
      const gtL = tag(K.root, 'On read: filter by permission', 'ok', 0.62, 1.2, Y + 6.6, 0.5);
      const hitL = tag(K.root, 'Hit ≠ still visible', 'warn', 0.62, -3.5, Y + 4.6, -4.5);
      const eyes = [1, 2].map(() => { const g = new THREE.Group(); for (const sx of [-0.22, 0.22]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), glowMat(0xffffff, 2)); e.position.set(sx, 0.15, 0.12); e.scale.set(1, 1.4, 0.5); g.add(e); } K.root.add(g); return g; });
      const zap = [1, 2].map(() => place(K.root, burst({ color: PAL.red, n: 22, size: 0.14, spread: 2, up: 2 })));
      const clean = [1, 2].map(() => place(K.root, burst({ color: PAL.amber, n: 14, size: 0.1, spread: 1.2, up: 1.4 })));
      const cleanL = tag(K.root, 'Async cleanup of old IDs', 'warn', 0.6, -9, Y - 0.3, 2.4);
      const S = { tDel: K.say('The author deletes a post'), tBlk: K.say('you block someone'), tStale: K.say('the old ID may still'), tHit: K.say('A cache hit does not mean', -0.2), tAll: K.say('Accept everything'), tGh: K.say('a ghost shows up'), tFix: K.say('The fix'), tFil: K.say('filter by current permissions'), tCl: K.say('then clean up old IDs') };
      return { w, why, gt, gtL, hitL, eyes, zap, clean, cleanL, ...S };
    },
    update(s, lt, d, K) {
      const w = s.w, fixed = lt > s.tFix;
      K.fx.mood(0xff2244, fixed ? 0.5 * (1 - P(lt, s.tFil + 1.0, s.tCl)) : 0.45 + 0.2 * pulse(lt, s.tGh, s.tFix, 0.4));
      K.cam.orbit([keys(lt, [[0, -2.5], [s.tAll, -1.8], [s.tGh, -1.2], [s.tFix, -1.5], [s.tCl, -1.2]]), 4.0, 0.5], keys(lt, [[0, -14], [s.tFix, -4], [s.tFix + 1, -14], [d, -2]]), keys(lt, [[0, 13], [s.tFix, 15], [d, 13]]), keys(lt, [[0, 24.5], [s.tAll, 24], [s.tGh, 23], [s.tFix, 24.5], [d, 24]]), 38);
      K.fx.dof(0.5, 0.3, 1.8);
      K.fx.flash(0.6, 0.8, 1, pulse(lt, s.tFix - 0.1, s.tFix + 0.7, 0.2) * 0.35);
      const bad = [1, 2];
      // 缓存里的 4 张小票：坏的两张标红，最后异步清理
      w.rT.forEach((t, i) => {
        const isBad = bad.includes(i), stale = isBad && lt > s.tStale - 0.2, gone = isBad ? P(lt, s.tCl + 0.4 + (i - 1) * 0.3, s.tCl + 1.0 + (i - 1) * 0.3) : 0;
        t.g.position.copy(rk(i)); t.g.rotation.set(0, 0, Math.sin(lt * 2 + i) * 0.05); t.tint(stale ? PAL.red : C.id, stale ? 0.5 + 0.3 * Math.sin(lt * 6) ** 2 : 0.6); t.show(1 - gone);
        w.rL[i].g.position.copy(rk(i)).add(V(1.4, 0, 0)); w.rL[i].show(1 - gone);
        if (isBad) s.clean[i - 1].at(rk(i).x, rk(i).y, rk(i).z).play(P(lt, s.tCl + 0.4 + (i - 1) * 0.3, s.tCl + 1.4 + (i - 1) * 0.3));
      });
      s.why.forEach((l, k) => { const p = rk(bad[k]); l.g.position.copy(p).add(V(-2.6, 0.2, 0.4)); l.show(eOut(P(lt, [s.tDel, s.tBlk][k], [s.tDel, s.tBlk][k] + 0.4)) * (1 - P(lt, s.tFix - 0.2, s.tFix + 0.2))); });
      s.cleanL.show(pulse(lt, s.tCl, d - 0.3, 0.25)); w.rackL.show(1 - P(lt, s.tCl - 0.3, s.tCl));
      s.hitL.show(pulse(lt, s.tHit, s.tAll + 0.3, 0.3)); w.hydL.show(1);
      // 组装 → 屏幕。第一轮照单全收；第二轮过闸检查
      const t0 = fixed ? s.tFix + 0.8 : s.tAll - 0.2, gap = fixed ? 0.35 : 0.45, gX = 1.2;
      w.cards.forEach((c, i) => {
        const isBad = bad.includes(i), ti = t0 + i * gap;
        const k1 = P(lt, ti, ti + 0.6), k2 = P(lt, ti + 0.6, ti + 1.5);
        const slotIdx = fixed ? [0, -1, -1, 1][i] : i;
        const dest = slotIdx >= 0 ? col(slotIdx) : V(gX, Y + 2.6, 0.5);
        let p = arcP(rk(i), HYD, eIO(k1), 1.5);
        if (k2 > 0) p = fixed && isBad ? arcP(HYD, dest, eIO(Math.min(1, k2 * 1.4)), 1.5) : arcP(HYD, dest, eIO(k2), 2);
        const killed = fixed && isBad && k2 * 1.4 >= 1;
        const kz = fixed && isBad ? P(lt, ti + 0.6 + 0.9 / 1.4, ti + 0.6 + 0.9 / 1.4 + 0.6) : 0;
        const wob = !fixed && isBad && k2 >= 1 ? Math.sin(lt * 3 + i) * 0.15 : 0;
        c.g.position.copy(p).add(V(wob, wob * 0.5, 0)); c.g.rotation.set(0, -0.2, wob * 0.4);
        c.ghost(isBad && k1 >= 1 ? (i === 1 ? 1 : 0.55) : 0); c.avatar(i === 2 && k1 >= 1 ? PAL.red : IMG[i]);
        c.show(k1 > 0.5 ? (killed ? 0 : 1) : 0);
        if (isBad) {
          const e = s.eyes[i - 1]; e.position.copy(p).add(V(wob, wob * 0.5, 0.1)); e.rotation.copy(c.g.rotation); e.visible = !fixed && k2 > 0.3; e.scale.setScalar(0.72);
          s.zap[i - 1].at(gX, Y + 2.6, 0.5).play(kz);
        }
      });
      const gr = eBack(P(lt, s.tFix + 0.2, s.tFix + 0.9));
      s.gt.g.visible = gr > 0.02; s.gt.g.scale.set(1, Math.max(0.01, gr), 1);
      const gFlash = w.cards.reduce((m, _, i) => (bad.includes(i) && fixed ? Math.max(m, pulse(lt, t0 + i * gap + 1.2, t0 + i * gap + 1.9, 0.1)) : m), 0);
      s.gt.lamp(gFlash > 0.2 ? PAL.red : PAL.lime).color(gFlash > 0.2 ? PAL.red : PAL.lime).open(0.85 * pulse(lt, t0 + 0.6, t0 + 0.6 + 3 * gap + 1.2, 0.2) * (gFlash > 0.2 ? 0 : 1));
      s.gtL.show(eOut(P(lt, s.tFil - 0.2, s.tFil + 0.3)) * (1 - P(lt, s.tCl - 0.4, s.tCl)));
      w.hyd.fill(0.5); w.db.fill(0.6); w.dbL.show(1); w.scrL.show(1);
      const scared = !fixed && lt > s.tGh;
      w.me.at(8.4, Y + (scared ? hop((lt * 4) % 1) * 0.25 : hop(P(lt, s.tFil + 2.5, s.tFil + 3.0)) * 0.6), 2.6).face(-0.9).tint(scared ? PAL.pink : fixed && lt > s.tFil + 2.5 ? C.ok : C.req, 0.4).squash(scared ? 0.9 : 1).show(1);
    },
  },

  // ───────── 缓存会滞后：CDC 异步同步（ch22 cache） ─────────
  lag: {
    mood: 'calm', stage: 'Cost · Caches lag',
    build(K) {
      place(K.root, island({ r: 15, seed: 71, tiles: true }), 0, 0, 0);
      const ht = place(K.root, hotel({ w: 5, d: 3.6, h: 4.4, seed: 23 }), 0, Y, -9.5);
      const rd = place(K.root, silo({ r: 1.6, h: 3.4, color: PAL.pink }), -7.5, Y, -1.5);
      const db = place(K.root, silo({ r: 1.9, h: 4.2, color: PAL.indigo }), 7.5, Y, -1.5);
      const rdL = tag(K.root, 'Redis · 1 left', 'ext', 0.72, -7.5, Y + 5.4, -1.5);
      const dbL = tag(K.root, 'Database · 1 left', 'name', 0.72, 7.5, Y + 6.2, -1.5);
      const keyL = tag(K.root, 'hotelID_roomTypeID_{date}', 'info', 0.48, -7.5, Y + 0.2, 1.6, MONO);
      const cdc = beam([[7.5, Y + 4.6, -1.5], [4, Y + 7.5, -2], [-4, Y + 7.5, -2], [-7.5, Y + 3.8, -1.5]], { color: PAL.amber, r: 0.08, k: 1.4 }); K.root.add(cdc.g);
      const cdcL = tag(K.root, 'CDC · async sync', 'warn', 0.6, 0, Y + 9.0, -2);
      const ev = place(K.root, chunk(PAL.amber, 0.55));
      const A = place(K.root, bit({ color: C.req, scale: 1.2 })), B = place(K.root, bit({ color: PAL.indigo, scale: 1.2 }));
      const bL = tag(K.root, 'Another guest', 'name', 0.52);
      const sub = place(K.root, chunk(PAL.cyan, 0.5));
      const aL = tag(K.root, '', 'ext', 0.6);
      const T = { intro: K.say('the rooms left are cached', -0.2), b: K.say('Database changes flow'), lag: K.say('always a little behind'), see: K.say('You see one room left'), sold: K.say('by the time you submit'), db: K.say('The database has the final check'), rule: K.say('The cache is only for display') };
      T.book = T.b - 0.2; T.arr = T.db + 1.0;
      return { ht, rd, db, rdL, dbL, keyL, cdc, cdcL, ev, A, B, bL, sub, aL, T };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 5, p), lerp(12.5, 14, p), lerp(26, 25, p)], [lerp(2, 3.5, p), 3.2, -0.8], 40);
      K.fx.dof(0.5, 0.28, 2.0);
      const dbLeft = lt > T.book ? 0 : 1, rdLeft = lt > T.arr ? 0 : 1;
      s.dbL.set(`Database · ${dbLeft} left`); restyle(s.dbL, dbLeft ? 'name' : 'warn'); s.dbL.show(inn(lt, 0.4, 0.5));
      s.rdL.set(`Redis · ${rdLeft} left${rdLeft && !dbLeft ? ' (stale)' : ''}`); restyle(s.rdL, rdLeft && !dbLeft ? 'bad' : 'ext'); s.rdL.show(inn(lt, T.intro, 0.5));
      s.db.fill(dbLeft ? 0.3 : 0.05); s.rd.fill(rdLeft ? 0.3 : 0.05);
      s.keyL.show(inn(lt, T.intro + 0.5, 0.5) * fadeOut(lt, d));
      // 另一位客人：先到数据库订走最后一间
      const bk = P(lt, T.book - 2.2, T.book - 0.3), bm = bk > 0 && bk < 1;
      let bx = lerp(14, 7.5, eIO(bk)), bz = lerp(6, 2.4, eIO(bk)), by = Y + (bm ? hop((lt * 2.6) % 1) * 0.28 : 0);
      if (bk >= 1) { const k = P(lt, T.book - 0.2, T.book + 0.6); by = Y + hop(k) * 0.6; bz = lerp(2.4, 2.0, k); }
      s.B.at(bx, by, bz); if (bk < 1) s.B.look(7.5, 2.4); else s.B.look(7.5, -1.5);
      const bA = Math.min(eBack(P(lt, T.book - 2.2, T.book - 1.8)), 1 - P(lt, T.book + 1.2, T.book + 1.8));
      s.B.tint(lt > T.book ? C.ok : PAL.indigo, 0.4).show(bA);
      s.bL.g.position.set(bx, by + 2.2, bz); s.bL.set(lt > T.book ? '✓ Took the last room' : 'Another guest'); restyle(s.bL, lt > T.book ? 'ok' : 'name'); s.bL.show(bA > 0.5 ? 1 : 0);
      // CDC：变化慢慢爬过去
      const ck = P(lt, T.book + 0.4, T.arr);
      s.cdc.flow(lt * 0.5).draw(eOut(P(lt, T.b - 0.6, T.b + 0.8))); s.cdcL.show(inn(lt, T.b, 0.5));
      if (ck > 0 && ck < 1) { const q = s.cdc.at(ck); s.ev.at(q.x, q.y, q.z).spin(lt * 3).show(1); } else s.ev.show(0);
      s.rd.color(PAL.pink, 2.4 + 1.5 * pulse(lt, T.arr, T.arr + 0.6, 0.1));
      // 你：看缓存 → 提交 → 被数据库拒绝
      s.A.at(-2.8, Y + hop(P(lt, T.see - 0.1, T.see + 0.3)) * 0.4, 3.4).tint(lt > T.sold ? C.bad : C.req, 0.4).show(eBack(P(lt, 0.4, 0.8)));
      if (lt > T.see + 0.3) s.A.look(7.5, -1.5); else s.A.look(-7.5, -1.5);
      const sk = P(lt, T.see + 0.5, T.sold), rk2 = P(lt, T.sold, T.sold + 0.8);
      if (sk > 0 && sk < 1) { const q = arc([-2.8, Y + 1.8, 3.4], [5.6, Y + 2.6, -0.4], eIO(sk), 3); s.sub.at(...q).tint(PAL.cyan).spin(lt * 4).show(1); }
      else if (rk2 > 0 && rk2 < 1) { const q = arc([5.6, Y + 2.6, -0.4], [2, Y + 0.8, 3], eIO(rk2), 1.6); s.sub.at(...q).tint(PAL.red).spin(lt * 4).show(1 - rk2 * 0.5); }
      else s.sub.show(0);
      s.db.color(lt > T.sold && lt < T.sold + 0.8 ? PAL.red : PAL.indigo, 2.4);
      s.aL.g.position.set(-2.8, Y + 2.5, 3.4); s.aL.set(lt < T.sold ? 'You see: 1 room left' : '✕ Rejected: sold out'); restyle(s.aL, lt < T.sold ? 'ext' : 'bad'); s.aL.show(inn(lt, T.see - 0.2, 0.5) * (1 - P(lt, T.rule - 0.2, T.rule + 0.2)));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.rule - 0.2, 0.6), fadeOut(lt, d));
      H.card(1330, 340, 530, { tag: 'CACHE ≠ TRUTH', title: 'Who decides?', lines: [['Redis: only shows rooms left', H.COL.pink], ['Database: decides the booking', H.COL.lime]], color: H.COL.pink, a, size: 24 });
    },
  },

  // ───────── 新做：取舍——新旧换速度，什么不该缓存 ─────────
  trade: {
    mood: 'calm', stage: 'Trade-off · Freshness for speed',
    build(K) {
      const R = K.root;
      place(R, island({ r: 15, seed: 91, tiles: true }), 0, 0, 0);
      const bal = balance(R, 0, -5, { color: PAL.amber, arm: 3.8 });
      const wS = place(R, crate(PAL.lime, 1.3, 0.8)), wF = place(R, crate(PAL.indigo, 1.3, 0.8));
      const sL = tag(R, 'Speed', 'ok', 0.62), fL = tag(R, 'Freshness', 'name', 0.62);
      const cache = place(R, slab(6.4, 3, PAL.pink, 0.4), -9.5, Y, 2);
      const cacheL = tag(R, 'Cache', 'ext', 0.62, -9.5, Y + 0.2, 4.2);
      const db = place(R, silo({ r: 1.6, h: 3.6, color: C.db }), 9.5, Y, 0.5);
      const dbL = tag(R, 'Database (authority)', 'name', 0.6, 9.5, Y + 5.2, 0.5);
      const names = ['Product pages', 'Popular posts', 'Checkout price', 'Stock'];
      const DEST = [[-11, Y + 0.8, 2], [-8, Y + 0.8, 2], [7.4, Y + 0.75, 3.2], [10.2, Y + 0.75, 3.6]];
      const items = names.map((_, i) => place(R, crate(i < 2 ? PAL.pink : PAL.cyan, 1.3, 0.7)));
      const itemL = names.map((t) => tag(R, t, 'info', 0.54));
      itemL.forEach((l) => { l.L.border = '#7d86e0'; });
      const okL = tag(R, '✓ Slightly stale is fine: cache', 'ok', 0.56, -9.5, Y + 3.6, 2);
      const chkL = tag(R, 'Recheck before the sale', 'warn', 0.56, 9.5, Y + 6.6, 0.5);
      const zone = place(R, bracket(6.2, 9.4, PAL.red));
      const NO = ['Always changing', 'Low hit rate', 'Costly, can\'t invalidate'], NX = [-6, 0, 6];
      const noC = NO.map(() => place(R, crate(PAL.red, 1.3, 0.7)));
      const noL = NO.map((t) => tag(R, '✕ ' + t, 'bad', 0.56));
      const zoneL = tag(R, 'Don\'t cache', 'bad', 0.66, 0, Y + 0.2, 10.4);
      const T = { t0: K.say('So a cache trades', -0.2), ok: K.say('Where slightly stale is fine', -0.2), okGo: K.say('cache with confidence', -0.6), chk: K.say('prices and stock at checkout', -0.2), chkGo: K.say('must be checked again in the database', -0.4), no: K.say('three kinds of data', -0.3), n1: K.say('data that changes every time', -0.3), n2: K.say('data with a low hit rate', -0.3), n3: K.say('data where a mistake', -0.3) };
      return { bal, wS, wF, sL, fL, cache, cacheL, db, dbL, DEST, items, itemL, okL, chkL, zone, NX, noC, noL, zoneL, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-3, 19, 28], [0, 2.5, -0.5]], [T.chk, [-1, 19, 28], [0.5, 2.5, -0.5]], [T.no, [0, 21, 30], [0, 1.5, 1.5]], [d, [1, 21, 31], [0, 1.5, 1.5]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.28, 2.0);
      // 天平：先向「速度」倾，核对权威数据时又向「新鲜」倾
      const a = lerp(lerp(0, 0.2, eIO(P(lt, T.t0, T.t0 + 1.2))), -0.2, eIO(P(lt, T.chkGo - 0.2, T.chkGo + 1.0)));
      s.bal.tilt(a + Math.sin(lt * 2) * 0.01);
      const pL = s.bal.pan(0), pR = s.bal.pan(1);
      s.wS.g.position.set(pL[0], pL[1] + 0.4, pL[2]); s.wS.show(1).glow(0.8); s.wF.g.position.set(pR[0], pR[1] + 0.4, pR[2]); s.wF.show(1).glow(0.8);
      s.sL.g.position.set(pL[0], pL[1] + 1.4, pL[2]); s.sL.show(1); s.fL.g.position.set(pR[0], pR[1] + 1.4, pR[2]); s.fL.show(1);
      s.cacheL.show(1); s.dbL.show(1); s.db.fill(0.55);
      // 四样数据：前两样进缓存，后两样回数据库核对
      const SPAWN = [[-3.6, Y + 0.75, 5.4], [-1.2, Y + 0.75, 5.4], [1.2, Y + 0.75, 5.4], [3.6, Y + 0.75, 5.4]];
      s.items.forEach((c, i) => {
        const tIn = i < 2 ? T.ok + 0.4 + i * 0.5 : T.chk + i * 0.3 - 0.3, tGo = (i < 2 ? T.okGo : T.chkGo) + (i % 2) * 0.3;
        const k = P(lt, tGo, tGo + 0.9);
        const q = arc(SPAWN[i], s.DEST[i], eIO(k), 3);
        c.g.position.set(...q); c.g.rotation.y = k > 0 && k < 1 ? lt * 3 : 0; c.show(eBack(P(lt, tIn, tIn + 0.4))).glow(0.7);
        s.itemL[i].g.position.set(q[0], q[1] + 1.0, q[2]); s.itemL[i].show(lt > tIn + 0.2 ? 1 : 0);
      });
      s.cache.color(PAL.pink, 1.6 + 1.2 * pulse(lt, T.okGo + 0.6, T.okGo + 1.8, 0.2));
      s.okL.show(pulse(lt, T.okGo + 0.8, T.no + 0.2, 0.3));
      s.db.color(C.db, 2.4 + 1.6 * pulse(lt, T.chkGo + 0.6, T.chkGo + 1.8, 0.2));
      s.chkL.show(pulse(lt, T.chkGo + 0.8, d, 0.3));
      // 别缓存区
      const za = inn(lt, T.no, 0.5);
      s.zone.set(-8.6, 8.6, Y + 0.08).color(PAL.red, 1.6).show(za); s.zoneL.show(za);
      [T.n1, T.n2, T.n3].forEach((t, i) => {
        const c = s.noC[i], k = eBack(P(lt, t, t + 0.4)), x = s.NX[i];
        c.g.position.set(x, Y + 0.6 + (1 - P(lt, t, t + 0.4)) * 1.5, 7.8); c.g.rotation.y = 0.3; c.show(k).glow(0.6);
        s.noL[i].g.position.set(x, Y + 1.9, 7.8); s.noL[i].show(lt > t + 0.2 ? 1 : 0);
      });
    },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const w = cacheWorld(K);
      const items = cacheItems(K, ['user:7', 'user:3', 'item:5', 'user:9']);
      const cs = crowd(K.root, 8, C.ok, 1.0);
      K.meta.stars[0].at = K.say('cache when reads far outnumber', -0.3); K.meta.stars[1].at = K.say('a cache always goes stale', -0.3); K.meta.stars[2].at = K.say('the cache is not the truth', -0.3);
      return { w, items, cs };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-20, -30, p), lerp(20, 28, p), lerp(40, 48, p)], [0, lerp(2, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.w.W.blink(lt); s.w.D.fill(0.55);
      Object.values(s.w.L).forEach((l) => l.show(0));
      s.items.forEach(({ c, l }, i) => { const [x, y, z] = slotP(i); c.g.position.set(x, y + Math.sin(lt * 2 + i) * 0.08, z); c.show(1).glow(0.6 + 0.6 * Math.sin(lt * 3 + i) ** 2); l.show(0); });
      s.cs.forEach((b, i) => { const a = (i / 8) * 6.28 + lt * 0.4; b.at(-1 + Math.cos(a) * 6, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.5, 1 + Math.sin(a) * 4.5).face(a + Math.PI).tint([PAL.lime, PAL.cyan, PAL.pink][i % 3], 0.4).squash(1).show(1); });
    },
  },
};

// ───────── 音效节拍 ─────────
scenes.title.cues = () => [[3.4, 'pass', 0.35], [6.6, 'pass', 0.35], [9.8, 'pass', 0.35]];
scenes.why.cues = (K, s) => [[s.T.w + 1.7, 'pop', 0.5], [s.T.r + 1.6, 'packet', 0.4], [s.T.r + 2.0, 'packet', 0.4], [s.T.hot + 0.2, 'chime', 0.5], [s.T.num + 0.6, 'tick', 0.5], [s.T.mem, 'rise', 0.6], [s.T.mem + 0.9, 'pop', 0.5], [s.T.mem + 1.2, 'pop', 0.5], [s.T.no, 'pass', 0.5]];
scenes.aside.cues = (K, s) => [[s.T.hit + 1.3, 'pass', 0.6], [s.T.miss + 1.4, 'deny', 0.5], [s.T.miss + 2.8, 'packet', 0.5], [s.T.back9, 'pop', 0.6], [s.T.wr + 1.4, 'clink', 0.5], [s.T.del + 0.1, 'whoosh', 0.5], [s.T.del + 0.5, 'impact', 0.5], [s.T.retry, 'whoosh', 0.4], [s.T.next + 1.0, 'deny', 0.5], [s.T.next + 2.9, 'pop', 0.6]];
scenes.evict.cues = (K, s) => [[s.T.ttl, 'tick', 0.5], [s.items[2].ttl, 'drop', 0.6], [s.T.full + 0.6, 'pop', 0.5], [s.T.lru - 0.2, 'packet', 0.5], [s.T.out + 0.2, 'drop', 0.6], [s.T.out + 1.0, 'pop', 0.5], [s.T.rate + 0.8, 'rain', 0.6]];
scenes.cdn.cues = (K, s) => [[s.T.hit - 0.2, 'pass', 0.5], [s.T.miss, 'deny', 0.6], [s.T.back, 'whoosh', 0.6], [s.T.cache, 'coin', 0.6], [s.T.next + 0.4, 'pass', 0.6], [s.T.upd + 1.0, 'drop', 0.5]];
scenes.precompute.cues = (K, s) => [[s.tS + 0.3, 'whoosh', 0.4], [s.tS + 1.0, 'deny', 0.4], ...s.vt.map((t) => [t, 'coin', 0.55]), [s.tT, 'achieve', 0.4], [s.tCost + 0.2, 'rise', 0.5]];
scenes.ids.cues = (K, s) => [[s.T.post + 0.3, 'select', 0.5], [s.T.post + 1.3, 'drop', 0.5], [s.T.post + 1.6, 'coin', 0.4], [s.T.post + 1.85, 'coin', 0.4], [s.T.post + 2.1, 'coin', 0.4], [s.T.read + 0.4, 'packet', 0.4], [s.T.full, 'pop', 0.5], [s.T.full + 1.6, 'chime', 0.5]];
scenes.ghost.cues = (K, s) => [[s.tDel, 'deny', 0.5], [s.tBlk, 'deny', 0.5], [s.tGh, 'impact', 0.5], [s.tFix, 'rewind'], [s.tFix + 0.3, 'rise', 0.6], [s.tFix + 0.8 + 0.35 + 1.2, 'shield', 0.6], [s.tFix + 0.8 + 0.7 + 1.2, 'shield', 0.6], [s.tCl + 0.4, 'reset', 0.6]];
scenes.lag.cues = (K, s) => [[s.T.book, 'pass', 0.5], [s.T.book + 0.4, 'packet', 0.4], [s.T.see + 0.5, 'packet', 0.4], [s.T.sold, 'deny', 0.7], [s.T.arr, 'pop', 0.5]];
scenes.trade.cues = (K, s) => [[s.T.t0 + 0.2, 'tick', 0.5], [s.T.okGo + 0.8, 'pop', 0.5], [s.T.okGo + 1.1, 'pop', 0.5], [s.T.chkGo + 0.2, 'whoosh', 0.4], [s.T.chkGo + 0.9, 'clink', 0.5], [s.T.n1, 'deny', 0.5], [s.T.n2, 'deny', 0.5], [s.T.n3, 'deny', 0.5]];
