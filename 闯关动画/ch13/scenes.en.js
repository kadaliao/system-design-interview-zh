// Level 13 · Search Autocomplete (English)
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, coin, tank, silo, ring, halo, mesh, mat, glowMat, setGlow, place, MONO } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, countUp } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 13, title: 'Search Autocomplete', en: 'Search Autocomplete', quest: 'Light Up the Prefix Tree',
  objectives: ['Plant the prefix tree', 'Pin answers to nodes', 'Ship the new tree safely'],
  stars: [{ word: 'Trie', sub: 'Shared prefixes' }, { word: 'Node Cache', sub: 'Answers pinned early' }, { word: 'Offline Build', sub: 'Heavy lifting offline' }],
  events: [
    { type: 'objective', idx: 0, at: ['trie', 'vEnd', 0.2] },
    { type: 'boss', text: 'BOSS: Live Subtree Scan', at: ['walk', 0.5] },
    { type: 'defeat', text: 'Live Subtree Scan', at: ['cache', 'The t node already holds', 0.3] },
    { type: 'achieve', text: 'Gear: Node Cache', at: ['cache', 'A background job precomputes', 0] },
    { type: 'objective', idx: 1, at: ['type', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Gear: Offline Pipeline', at: ['build', 'The book rebuilds weekly', 0] },
    { type: 'warn', text: 'In-place overwrite mixes versions', at: ['swap', 'or queries will read', 0] },
    { type: 'objective', idx: 2, at: ['swap', 'for rollback', 0.5] },
    { type: 'achieve', text: 'Gear: Filter Layer', at: ['swap', 'block harmful suggestions', 0.4] },
    { type: 'achieve', text: 'Gear: Drop Stale Results', at: ['client', 'drop stale results', 0] },
    { type: 'boss', text: 'BOSS: Hot Short Prefix', at: ['shard', 0.5] },
    { type: 'defeat', text: 'Hot Short Prefix', at: ['shard', 'and merge', 0.5] },
  ],
};

const Y = 1.2;
const TX = { root: 'root', share: 'shared', fake: 'illustrative' };

// ───────── 示意数据：6 个词与搜索次数 ─────────
const WORDS = { tree: 10, true: 35, try: 29, toy: 14, win: 50, wish: 25 };
// [前缀, 父前缀, z]；深度 = 前缀长度，x = X0 + DX·深度
const NODES = [['', null, 1], ['t', '', -4], ['w', '', 7], ['tr', 't', -7.5], ['to', 't', -0.5], ['wi', 'w', 7],
  ['tre', 'tr', -11], ['tru', 'tr', -7.5], ['try', 'tr', -4], ['toy', 'to', -0.5], ['win', 'wi', 4.5], ['wis', 'wi', 8.5],
  ['tree', 'tre', -11], ['true', 'tru', -7.5], ['wish', 'wis', 8.5]];
const X0 = -14, DX = 6.5;
const topk = (p, k = 3) => Object.entries(WORDS).filter(([w]) => w.startsWith(p)).sort((a, b) => b[1] - a[1]).slice(0, k);
const topS = (p) => topk(p).map(([w, f]) => `${w} ${f}`).join(' · ');
const nodeText = (n) => (n.p === '' ? TX.root : n.p);
const wordText = (n) => (n.word != null ? `${n.p} · ${n.word}` : nodeText(n));

/** 前缀树节点：六边形小浮岛 + 发光六角边 */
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
/** 整棵前缀树（浮岛群）。labels=false 时不带名牌（缩小版用） */
function makeTrie(parent, { labels = true, s = 1, at = [0, 0, 0], flags = true } = {}) {
  const g = new THREE.Group(); g.position.set(...at); g.scale.setScalar(s); parent.add(g);
  const N = {}, list = [];
  NODES.forEach(([p, par, z], i) => {
    const d = p.length, pos = V(X0 + DX * d, 0.6 * d, z);
    const isle = nodeIsle(p === '' ? 1.7 : 1.2); isle.g.position.copy(pos); g.add(isle.g);
    const n = { p, par, d, pos, isle, i, word: WORDS[p] };
    if (par != null) {
      const a = N[par].pos, b = pos;
      n.edge = beam([[a.x + 0.7, a.y + 0.32, a.z], [(a.x + b.x) / 2, (a.y + b.y) / 2 + 0.9, (a.z + b.z) / 2], [b.x - 0.7, b.y + 0.32, b.z]], { color: PAL.cyan, r: 0.07, k: 1.4, dash: 6 });
      g.add(n.edge.g);
    }
    if (labels) { n.lab = label(nodeText(n), { size: 0.62, color: '#dff8ff', font: MONO }); n.lab.g.position.set(pos.x, pos.y + 1.45, pos.z); g.add(n.lab.g); }
    if (flags && n.word != null) { n.flag = coin(PAL.amber); n.flag.g.position.set(pos.x + 0.75, pos.y + 0.85, pos.z + 0.5); g.add(n.flag.g); }
    N[p] = n; list.push(n);
  });
  return { g, N, list };
}
/** 每帧设置整棵树的状态（纯函数） */
function trieFrame(T, lt, { show = () => 1, glow = () => [PAL.cyan, 1.2], edge = () => 1, ec = () => [PAL.cyan, 1.4], lab = () => 1, text = nodeText, flag = () => 0 } = {}) {
  for (const n of T.list) {
    const s = show(n), bob = Math.sin(lt * 1.1 + n.i * 0.9) * 0.08;
    n.isle.show(s); n.isle.g.position.y = n.pos.y + bob;
    const [c, k] = glow(n); n.isle.glow(c, k);
    if (n.edge) { const [c2, k2] = ec(n); n.edge.color(c2, k2).draw(edge(n)).flow(lt * 0.6); }
    if (n.lab) { n.lab.set(text(n)).show(s > 0.5 ? lab(n) : 0); n.lab.g.position.y = n.pos.y + 1.45 + bob; }
    if (n.flag) { const f = flag(n); n.flag.show(f * s); n.flag.g.rotation.set(0, lt * 1.6 + n.i, 0); n.flag.g.position.y = n.pos.y + 0.85 + bob + Math.sin(lt * 2 + n.i) * 0.08; }
  }
}
/** 游标沿路径一步步走：times[i] = 第 i 步出发时刻，dur 秒走完一条边。返回世界坐标 */
function walkPos(T, path, times, lt, dur = 0.55) {
  let i = 0; while (i < times.length && lt >= times[i]) i++;
  const top = (n) => V(n.pos.x, n.pos.y + 0.27 + Math.sin(lt * 1.1 + n.i * 0.9) * 0.08, n.pos.z);
  if (i === 0) return { p: top(T.N[path[0]]), moving: false, at: 0 };
  const k = P(lt, times[i - 1], times[i - 1] + dur), child = T.N[path[i]];
  if (k >= 1) return { p: top(child), moving: false, at: i };
  const q = child.edge.at(k); q.y += hop(k) * 0.8; return { p: q, moving: true, at: i - 1, k };
}
const lab = (text, o = {}) => label(text, { size: 0.62, ...o });
const RED = { color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red };
const GRN = { color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime };
const AMB = { color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber };
const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));

// ───────── HUD 小组件 ─────────
/** 搜索框 + 下拉建议：sugg = [[词, 次数], ...] */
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
    const yy = y0 + 86 + 12 + i * 50 + 24, aa = a * sa;
    const pre = wd.startsWith(text) ? text : '';
    const pw = H.txt(pre, x0 + 42, yy, { size: 27, weight: 800, f: H.MONO, color: H.COL.cyan, a: aa });
    H.txt(wd.slice(pre.length), x0 + 42 + pw, yy, { size: 27, weight: 500, f: H.MONO, a: aa });
    if (f != null) H.txt(String(f), x0 + w - 30, yy, { size: 22, f: H.MONO, color: H.COL.mute, align: 'right', a: aa });
  });
  if (note) H.txt(note, x0 + 24, y0 + h - 18, { size: 22, color: H.COL.mute, a });
  return h;
}
/** 耗时表：ms 超过 100 变红 */
function stopwatch(H, x0, y0, w, ms, { a = 1, tag = 'Time per query (illustrative)' } = {}) {
  if (a <= 0.003) return;
  const bad = ms > 100, col = bad ? H.COL.red : H.COL.cyan;
  H.panel(x0, y0, w, 138, { accent: col, a });
  H.txt(tag, x0 + 24, y0 + 40, { size: 22, weight: 700, color: col, a });
  H.txt(`${Math.round(ms)} ms`, x0 + w - 24, y0 + 44, { size: 36, weight: 700, f: H.MONO, align: 'right', a, glow: bad ? 14 : 0 });
  const X = H.x, bx = x0 + 24, bw = w - 48, by = y0 + 82, max = 250;
  X.save(); X.globalAlpha *= a;
  X.fillStyle = 'rgba(255,255,255,0.12)'; X.fillRect(bx, by, bw, 14);
  X.fillStyle = col; X.shadowColor = col; X.shadowBlur = 10; X.fillRect(bx, by, bw * clamp(ms / max), 14); X.shadowBlur = 0;
  const tx = bx + bw * (100 / max); X.fillStyle = H.COL.amber; X.fillRect(tx - 1.5, by - 8, 3, 30);
  X.restore();
  H.txt('100 ms', tx, by + 46, { size: 20, weight: 700, f: H.MONO, color: H.COL.amber, align: 'center', a });
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const T = makeTrie(K.root);
      const bits = Array.from({ length: 6 }, (_, i) => place(K.root, bit({ color: [PAL.cyan, PAL.lime, PAL.amber][i % 3], scale: 0.8 })));
      return { T, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-20, -12, p), lerp(30, 22, p), lerp(36, 30, p)], [lerp(-8, -6, p), 1, lerp(-2, -1, p)], 34);
      K.fx.dof(0.5, 0.24, 2.2);
      const path = ['', 't', 'tr', 'tru', 'true'], ph = (lt * 1.2) % 7;
      trieFrame(s.T, lt, {
        glow: (n) => { const j = path.indexOf(n.p), on = j >= 0 && ph > j ? 1 : 0; return [on ? PAL.lime : PAL.cyan, 1.1 + on * 1.4]; },
        ec: (n) => { const j = path.indexOf(n.p), on = j > 0 && ph > j - 0.4 ? 1 : 0; return [on ? PAL.lime : PAL.cyan, 1.2 + on]; },
        lab: () => eOut(P(lt, 2.0, 3.0)), flag: () => 1,
      });
      const spots = ['t', 'wi', 'tr', 'toy', 'w', 'tre'];
      s.bits.forEach((b, i) => { const n = s.T.N[spots[i]]; b.at(n.pos.x + 0.2, n.pos.y + 0.27 + hop((lt * 1.4 + i * 0.37) % 1) * 0.5, n.pos.z + 0.3).face(0.4).show(eBack(P(lt, 0.8 + i * 0.2, 1.3 + i * 0.2))); });
    },
  },

  // ───────── 考题：朴素做法翻频率表 ─────────
  naive: {
    mood: 'calm', stage: 'The Exam · 100 ms',
    build(K) {
      place(K.root, island({ r: 17, seed: 33, tiles: true }), -7, 0, 0);
      const svc = place(K.root, tower({ h: 6.5, w: 3.6, d: 3.2, color: 0x3b3f82, seed: 131 }), -9, Y, -13);
      const svl = place(K.root, lab('Query service', { border: PAL.indigo, color: '#e0e1ff' }), -9, Y + 8.6, -13);
      const ROWS = [['apple', 44], ['cat', 38], ['tree', 10], ['news', 41], ['true', 35], ['map', 27], ['try', 29], ['sky', 19], ['win', 50], ['toy', 14], ['zoo', 12], ['wish', 25]];
      const rows = ROWS.map(([w, f], i) => {
        const L = f * 0.12, m = new THREE.MeshPhysicalMaterial({ color: 0x4a4f9a, emissive: PAL.indigo, emissiveIntensity: 0.15, roughness: 0.35, clearcoat: 0.8 });
        const g = new THREE.Group(); K.root.add(g);
        const b = mesh(new RoundedBoxGeometry(L, 0.5, 0.8, 2, 0.12), m); b.position.set(L / 2, 0.25, 0); g.add(b);
        const wl = place(K.root, label(w, { size: 0.58, color: '#e8e6ff', bg: null, font: MONO }));
        const fl = place(K.root, label(String(f), { size: 0.55, color: '#bdbbe8', bg: null, font: MONO }));
        return { w, f, L, g, m, wl, fl, hit: w.startsWith('t'), z: -9 + i * 1.5, rank: 0 };
      });
      const hits = rows.filter((r) => r.hit).sort((a, b) => b.f - a.f); hits.forEach((r, k) => (r.rank = k));
      const scan = new THREE.Group(); K.root.add(scan);
      scan.add(new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.06, 0.1), glowMat(PAL.cyan, 1.8)));
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 1.2), glowMat(PAL.cyan, 0.35, { opacity: 0.12, additive: true, side: THREE.DoubleSide })); sheet.position.y = 0.8; scan.add(sheet);
      const q = place(K.root, bit({ color: PAL.cyan, scale: 1.1 })), ql = place(K.root, lab('typed: t', { font: MONO, border: PAL.cyan, color: '#dff8ff' }));
      const tabL = place(K.root, lab('Frequency table · all queries (illustrative)', { color: '#dcdaff', bg: null }), -14, Y + 0.2, 9.6);
      const resL = place(K.root, lab('Sorted', { color: '#e6ffd6', bg: null }), -5, Y + 0.2, 1.8);
      const rain = Array.from({ length: 16 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.75 })));
      const bad = place(K.root, lab('Scan + sort every key: overload', { size: 0.8, ...RED }), -9, Y + 10.4, -13);
      return { svc, svl, rows, hits, scan, q, ql, tabL, resL, rain, bad, tTab: K.say('The naive way scans'), tScan: K.say('find every query'), tSort: K.say('sort them'), tTop: K.say('keep the top few'), tSpam: K.say('Scanning and sorting on every keystroke'), tNo: K.say("just won't hold up") };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-9, -6, p), lerp(25, 23, p), lerp(23, 21, p)], [lerp(-8, -7, p), 1, -0.5], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      const scanDur = 2.2, z0 = -10, z1 = 8;
      const spam = lt > s.tSpam;
      // 扫描线位置：第一遍慢扫；刷屏阶段来回快扫
      let sz = lerp(z0, z1, P(lt, s.tScan + 0.5, s.tScan + 0.5 + scanDur));
      if (spam) { const ph = ((lt - s.tSpam) / 0.55) % 2; sz = lerp(z0, z1, ph < 1 ? ph : 2 - ph); }
      const scanOn = (lt > s.tScan + 0.3 && lt < s.tSort + 0.2) || spam;
      s.scan.visible = scanOn; s.scan.position.set(-14.3, Y + 0.6, sz);
      const back = eIO(P(lt, s.tSpam, s.tSpam + 0.6));
      s.rows.forEach((r, i) => {
        const grow = eBack(P(lt, s.tTab - 0.3 + i * 0.06, s.tTab + 0.2 + i * 0.06));
        const passed = lt > s.tScan + 0.5 + scanDur * P(r.z, z0, z1) || lt > s.tSort;
        const sorted = r.hit ? eIO(P(lt, s.tSort, s.tSort + 1.0)) * (1 - back) : 0;
        const tx = lerp(-17, -6, sorted), tz = lerp(r.z, -4.5 + r.rank * 1.6, sorted), lift = sorted * 0.4 + (r.hit && passed && !spam ? 0.15 : 0);
        r.g.position.set(tx, Y + lift, tz); r.g.scale.set(Math.max(0.001, grow), 1, 1); r.g.visible = grow > 0.01;
        let c = PAL.indigo, ei = 0.15;
        if (!spam && passed) { if (r.hit) { c = lt > s.tTop && r.rank < 3 ? PAL.lime : PAL.cyan; ei = 0.6; } else ei = 0.04; }
        if (spam) { const on = Math.abs(sz - r.z) < 0.9; c = r.hit && on ? PAL.cyan : PAL.indigo; ei = on ? 0.6 : 0.12; }
        if (!spam && lt > s.tTop && r.hit && r.rank >= 3) ei = 0.1;
        r.m.emissive.set(c); r.m.emissiveIntensity = ei; r.m.color.set(ei > 0.3 ? c : 0x4a4f9a);
        const la = grow > 0.5 ? 1 : 0, dim = !spam && passed && !r.hit ? 0.45 : 1;
        r.wl.g.position.set(tx - 1.3, Y + lift + 0.3, tz); r.wl.show(la * dim); r.wl.set(r.w, r.hit && passed && !spam ? (lt > s.tTop && r.rank < 3 ? '#e6ffd6' : '#cff6ff') : '#e8e6ff');
        r.fl.g.position.set(tx + r.L * grow + 0.8, Y + lift + 0.3, tz); r.fl.show(la * dim);
      });
      // 输入 t 的查询精灵：推着扫描线往下走
      const qa = eBack(P(lt, s.tScan - 0.6, s.tScan - 0.1));
      const qz = scanOn ? sz : lt < s.tScan + 0.5 ? z0 : z1;
      s.q.at(-20.2, Y + hop((lt * 2.4) % 1) * (scanOn ? 0.3 : 0.1), qz).face(0.6).tint(spam ? PAL.red : PAL.cyan).show(qa * (1 - P(lt, s.tSpam, s.tSpam + 0.3)));
      s.ql.g.position.set(-20.2, Y + 2.0, qz); s.ql.show(qa * (1 - P(lt, s.tSpam, s.tSpam + 0.3)));
      s.tabL.show(eOut(P(lt, s.tTab, s.tTab + 0.5)) * (1 - P(lt, s.tSort, s.tSort + 0.4)));
      s.resL.show(eOut(P(lt, s.tSort + 0.6, s.tSort + 1.1)) * (1 - back));
      // 刷屏：一大波请求落下
      s.rain.forEach((b, i) => {
        const t0 = s.tSpam + 0.2 + i * 0.16, k = lt - t0; if (k < 0) { b.show(0); return; }
        const x = -21.5 + (i % 3) * 1.1, z = -8 + ((i * 7) % 16), fall = P(k, 0, 0.5);
        b.at(x, Y + (1 - eIn(fall)) * 8 + (fall >= 1 ? hop((k * 2.5) % 1) * 0.3 : 0), z).face(0.8).tint(fall >= 1 ? PAL.red : PAL.cyan, 0.4).show(1);
      });
      const hot = P(lt, s.tSpam + 0.4, s.tNo);
      s.svc.hot(hot).load(0.6 + 0.4 * hot).blink(lt * (1 + 2 * hot)); K.cam.shake(0.2 * P(lt, s.tNo - 0.3, s.tNo + 0.3));
      s.svl.show(eOut(P(lt, 1, 1.6))); s.bad.show(eOut(P(lt, s.tNo - 0.2, s.tNo + 0.3)));
    },
    hud(s, lt, d, H, K) {
      const out = fadeOut(lt, d);
      const L = [['Up to 5 suggestions', 'At most five suggestions'], ['Ranked by search count', 'ranked by how often'], ['Response < 100 ms', 'returned in under'], ['10M DAU · peak 48,000 QPS', 'Ten million daily users']];
      const a = eOut(P(lt, K.say('First, the exam', -0.2), K.say('First, the exam', 0.4))) * out;
      if (a > 0) {
        H.panel(1330, 300, 530, 250, { accent: H.COL.amber, a });
        H.txt('REQUIREMENTS', 1354, 340, { size: 20, weight: 800, f: H.DISP, color: H.COL.amber, ls: 3, a });
        L.forEach(([t, ph], i) => H.txt(t, 1354, 392 + i * 44, { size: 26, weight: 600, a: a * eOut(P(lt, K.say(ph, -0.2), K.say(ph, 0.3))) }));
      }
      const ms = lt < s.tScan ? 0 : lt < s.tSpam ? countUp(lt, s.tScan + 0.5, s.tTop + 0.4, 0, 80) : countUp(lt, s.tSpam, s.tNo + 0.6, 80, 230);
      stopwatch(H, 1330, 580, 530, ms, { a: eOut(P(lt, s.tScan, s.tScan + 0.5)) * out });
    },
  },

  // ───────── 任务一：种下前缀树 ─────────
  trie: {
    mood: 'calm', stage: 'Mission 1 · Plant the Trie',
    build(K) {
      const T = makeTrie(K.root);
      const tR = K.say('plant a prefix tree'), tL = K.say('Each character gets one level'), tS = K.say('a shared prefix is stored only once'), tY = K.say('try all share');
      const tC = K.say('share the nodes t and r'), tE = K.say('Wherever a word ends');
      // 每个节点出现的时刻：先种 tree，再种 true（复用 t、tr），再 try；最后其余的词
      const born = { '': tR, t: tL + 0.3, tr: tL + 0.75, tre: tL + 1.2, tree: tL + 1.65, tru: tS + 0.9, true: tS + 1.35, try: tY + 0.1 };
      const rest = ['to', 'toy', 'w', 'wi', 'win', 'wis', 'wish']; rest.forEach((p, i) => (born[p] = tE + 1.4 + i * 0.18));
      // 复用节点闪一下的时刻
      const reuse = [[tS + 0.1, ['t', 'tr']], [tY - 0.6, ['t', 'tr']]];
      const sh = place(K.root, lab('shared ×3', { size: 0.62, ...GRN }));
      const pops = Object.keys(born).map(() => place(K.root, burst({ color: PAL.cyan, n: 14, size: 0.1, spread: 1.4, up: 1.6 })));
      return { T, born, reuse, sh, pops, tR, tL, tS, tY, tC, tE, tw: [K.say('tree, true'), K.say('true, and try'), K.say('try all share')] };
    },
    update(s, lt, d, K) {
      const camK = keys(lt, [[0, [-16, 1, 6, 14]], [s.tL + 0.2, [-11, 1, -4, 17]], [s.tS + 1.5, [-6, 1, -6, 20]], [s.tE + 0.6, [0.5, 1, -2, 26]], [d, [1.5, 1, -2, 27]]]);
      const [cx, cy, cz, dist] = camK;
      K.cam.set([cx - 1, cy + dist * 0.9, cz + dist * 1.05], [cx + 2.5, cy, cz], 36);
      K.fx.dof(0.5, 0.26, 2.0);
      const hl = (n) => { // 路径高亮：读到 tree/true/try 时点亮对应路径
        let k = 0; ['tree', 'true', 'try'].forEach((w, i) => { if (w.startsWith(n.p) && n.p) k = Math.max(k, pulse(lt, s.tw[i], s.tw[i] + 1.0, 0.2)); });
        for (const [t, ps] of s.reuse) if (ps.includes(n.p)) k = Math.max(k, pulse(lt, t, t + 0.9, 0.15));
        if ((n.p === 't' || n.p === 'tr') && lt > s.tC) k = Math.max(k, 0.8 + 0.2 * Math.sin(lt * 5));
        return k;
      };
      trieFrame(s.T, lt, {
        show: (n) => eBack(P(lt, s.born[n.p], s.born[n.p] + 0.45)),
        glow: (n) => { const k = hl(n); return [k > 0.3 ? PAL.lime : n.word != null && lt > s.tE ? PAL.amber : PAL.cyan, 1.1 + k * 1.5]; },
        edge: (n) => eOut(P(lt, s.born[n.p] - 0.35, s.born[n.p] + 0.1)),
        ec: (n) => { const k = hl(n); return [k > 0.3 ? PAL.lime : PAL.cyan, 1.3 + k]; },
        text: (n) => (lt > s.tE + 0.3 ? wordText(n) : nodeText(n)),
        flag: (n) => eBack(P(lt, Math.max(s.tE, s.born[n.p] + 0.2), Math.max(s.tE, s.born[n.p] + 0.2) + 0.4)),
      });
      Object.keys(s.born).forEach((p, i) => { const n = s.T.N[p]; s.pops[i].at(n.pos.x, n.pos.y + 0.3, n.pos.z).play(P(lt, s.born[p], s.born[p] + 0.8)); });
      const tn = s.T.N.tr; s.sh.g.position.set((s.T.N.t.pos.x + tn.pos.x) / 2, tn.pos.y + 3.0, (s.T.N.t.pos.z + tn.pos.z) / 2); s.sh.show(pulse(lt, s.tC + 0.2, s.tE + 0.4, 0.25));
    },
    hud(s, lt, d, H, K) {
      const out = fadeOut(lt, d);
      const a1 = pulse(lt, s.tC + 0.2, s.tE + 0.1, 0.3) * out;
      H.card(1330, 330, 530, { tag: 'SHARED PREFIX', title: '3 words, one t→r path', lines: [['tree · true · try', H.COL.lime]], color: H.COL.lime, a: a1, size: 26 });
      const a2 = eOut(P(lt, s.tE + 0.3, s.tE + 0.8)) * out;
      H.card(1330, 330, 530, { tag: 'END NODE', title: 'Stores the search count', lines: [['true 35 · try 29 · tree 10', H.COL.amber], ['(illustrative data)', H.COL.mute]], color: H.COL.amber, a: a2, size: 25 });
    },
  },

  // ───────── 首领：子树现算 ─────────
  walk: {
    mood: 'boss', stage: 'Boss · Live Subtree Scan',
    build(K) {
      const T = makeTrie(K.root);
      const cur = place(K.root, bit({ color: PAL.cyan, scale: 1.0 }));
      const tIn = K.say('Type t.'), tTr = K.say('then search its entire subtree'), tCol = K.say('collect every complete word'), tSort = K.say('sort them'), tTop = K.say('keep the top three'), tShort = K.say('The shorter the prefix');
      // 深度优先遍历 t 的子树
      const dfs = ['t', 'tr', 'tre', 'tree', 'tru', 'true', 'try', 'to', 'toy'], tv = {}; dfs.forEach((p, i) => (tv[p] = tTr + 0.2 + i * 0.32));
      // 幽灵子树：示意“真实子树里还有成千上万个词”
      const NG = 520, gm = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.13, 0), glowMat(PAL.pink, 1.8), NG); K.root.add(gm);
      const gp = []; for (let i = 0; i < NG; i++) { const u = rnd(i * 3 + 1), x = -4 + Math.pow(u, 0.8) * 24, z = -15 + rnd(i * 5 + 2) * (13 + u * 6), y = 0.4 + rnd(i * 7 + 3) * (1 + u * 3.5); gp.push([x, y, z]); }
      const ghostL = place(K.root, lab('…thousands more words (illustrative)', { size: 0.62, color: '#ffd6f1', bg: 'rgba(70,14,60,0.85)', border: PAL.pink }), 9, 6.5, -16);
      const words = ['tree', 'true', 'try', 'toy'];
      const chips = words.map((w) => { const g = new THREE.Group(); K.root.add(g); const m = glowMat(PAL.amber, 0.75); g.add(new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.55, 0.55, 2, 0.12), m)); const l = label(`${w} ${WORDS[w]}`, { size: 0.58, color: '#1a1206', bg: null, font: MONO }); g.add(l.g); return { w, g, m, l, f: WORDS[w] }; });
      const order = [...chips].sort((a, b) => b.f - a.f); chips.forEach((c) => (c.rank = order.indexOf(c)));
      const pileL = place(K.root, lab('Sorting live', { size: 0.6, ...AMB }));
      return { T, cur, tIn, tTr, tCol, tSort, tTop, tShort, dfs, tv, gm, gp, ghostL, chips, pileL, M: new THREE.Matrix4(), Q: new THREE.Quaternion(), S: V(), Pp: V() };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.5 + 0.12 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-5, 1, p), lerp(25, 22, p), lerp(25, 24, p)], [lerp(3, 5, p), 1.5, -4], 38);
      K.fx.dof(0.5, 0.28, 1.8);
      K.cam.shake(0.12 * pulse(lt, s.tTr + 0.5, s.tCol, 0.3));
      const vis = (n) => lt > s.tv[n.p] && s.tv[n.p] != null;
      trieFrame(s.T, lt, {
        glow: (n) => { if (n.p === 't' && lt > s.tIn + 0.6) return [PAL.lime, 2.4]; const tv = s.tv[n.p]; if (tv != null && lt > tv) return [PAL.pink, 1.4 + 1.6 * pulse(lt, tv, tv + 0.6, 0.1)]; return [PAL.cyan, n.p.startsWith('w') ? 0.7 : 1.1]; },
        ec: (n) => { if (n.p === 't' && lt > s.tIn) return [PAL.lime, 2.2]; const tv = s.tv[n.p]; return tv != null && lt > tv - 0.2 ? [PAL.pink, 2.0] : [PAL.cyan, n.p.startsWith('w') ? 0.8 : 1.2]; },
        text: wordText, flag: (n) => (n.word != null ? 1 : 0), lab: (n) => (n.p.startsWith('w') ? 0.5 : 1),
      });
      const w = walkPos(s.T, ['', 't'], [s.tIn], lt, 0.6);
      s.cur.at(w.p.x, w.p.y + (w.moving ? 0 : hop((lt * 1.5) % 1) * 0.15), w.p.z).face(Math.PI / 2).tint(lt > s.tIn + 0.6 ? PAL.lime : PAL.cyan).show(eBack(P(lt, s.tIn - 0.8, s.tIn - 0.3)));
      // 幽灵子树：随遍历前沿向右长出
      const front = lerp(-5, 21, eIO(P(lt, s.tTr, s.tTr + 3.6)));
      for (let i = 0; i < s.gp.length; i++) {
        const [x, y, z] = s.gp[i], on = x < front ? eBack(clamp((front - x) / 2)) : 0, fl = 0.7 + 0.3 * Math.sin(lt * 6 + i);
        s.Pp.set(x, y + Math.sin(lt * 1.3 + i) * 0.1, z); s.S.setScalar(Math.max(0.001, on * fl)); s.Q.setFromAxisAngle(V(0, 1, 0), lt + i); s.M.compose(s.Pp, s.Q, s.S); s.gm.setMatrixAt(i, s.M);
      }
      s.gm.instanceMatrix.needsUpdate = true; s.gm.visible = lt > s.tTr;
      s.ghostL.show(eOut(P(lt, s.tTr + 2.2, s.tTr + 2.8)) * (1 - P(lt, s.tShort + 2, s.tShort + 2.5)));
      // 词卡：从词尾节点飞到 t 上方，排序，取前三
      const px = -7.5, py = 6.2, pz = -4;
      s.chips.forEach((c, i) => {
        const n = s.T.N[c.w], t0 = s.tCol + i * 0.3, k = eIO(P(lt, t0, t0 + 0.8));
        const srt = eIO(P(lt, s.tSort, s.tSort + 0.8)), slot = lerp(i, c.rank, srt);
        const tx = px, ty = py - slot * 0.85, tz = pz;
        const x = lerp(n.pos.x, tx, k), y = lerp(n.pos.y + 1, ty, k) + hop(k) * 2.5, z = lerp(n.pos.z, tz, k);
        const sideOut = c.rank >= 3 ? eOut(P(lt, s.tTop, s.tTop + 0.6)) : 0;
        c.g.position.set(x + sideOut * 3.2 + (srt > 0 && srt < 1 ? Math.sin(srt * Math.PI) * (c.rank - i) * 0.6 : 0), y - sideOut * 0.6, z);
        c.g.visible = lt > t0; c.l.show(lt > t0 ? 1 - sideOut * 0.5 : 0);
        setGlow(c.m, lt > s.tTop && c.rank < 3 ? PAL.lime : PAL.amber, c.rank >= 3 && lt > s.tTop ? 0.3 : 0.75);
      });
      s.pileL.g.position.set(px, py + 1.2, pz); s.pileL.show(eOut(P(lt, s.tCol + 0.5, s.tCol + 1.0)));
    },
    hud(s, lt, d, H, K) {
      const out = fadeOut(lt, d);
      const sb = eOut(P(lt, s.tIn - 0.2, s.tIn + 0.3)) * (1 - eIn(P(lt, s.tShort - 0.4, s.tShort))) * out;
      const sa = eOut(P(lt, s.tTop + 0.3, s.tTop + 0.8));
      const h = searchBox(H, 1330, 300, 530, 't', lt > s.tTop ? topk('t') : [], { a: sb, sa, lt });
      const ms = lt < s.tIn ? 0 : countUp(lt, s.tIn, s.tTop + 0.6, 0, 190);
      stopwatch(H, 1330, 300 + Math.max(h, 86) + 20, 530, ms, { a: sb });
      const a = eOut(P(lt, s.tShort - 0.2, s.tShort + 0.4)) * out;
      if (a > 0) {
        H.panel(1330, 300, 530, 260, { accent: H.COL.red, a });
        H.txt('SUBTREE SIZE (ILLUSTRATIVE)', 1354, 338, { size: 19, weight: 800, f: H.DISP, color: H.COL.red, ls: 2, a });
        H.txt('Shorter prefix, bigger tree', 1354, 386, { size: 32, weight: 800, a });
        [['t  ', 0.95, H.COL.red], ['tr ', 0.5, H.COL.amber], ['tre', 0.12, H.COL.lime]].forEach(([p, v, c], i) => H.statBar(1354, 446 + i * 46, 480, `prefix ${p}`, v * eOut(P(lt, s.tShort + i * 0.25, s.tShort + 0.6 + i * 0.25)), { color: c, a, size: 24 }));
      }
    },
  },

  // ───────── 反击：把答案贴在节点上 ─────────
  cache: {
    mood: 'action', stage: 'Gear · Node Cache',
    build(K) {
      const T = makeTrie(K.root);
      const tW = K.say('A background job precomputes'), tT = K.say('The t node already holds'), tCost = K.say('The cost is');
      const visit = ['tr', 'to', 't', 'wi', 'w', ''], vt = visit.map((_, i) => tW + 0.3 + i * 0.62);
      const worker = place(K.root, bit({ color: PAL.amber, scale: 0.9 }));
      const crown = mesh(new THREE.ConeGeometry(0.26, 0.4, 5), glowMat(PAL.amber, 2.4)); crown.position.y = 1.05; worker.g.add(crown);
      const wl = place(K.root, lab('background job', { size: 0.55, ...AMB }));
      const caches = {}; // 每个内部节点：一枚“答案令牌”
      for (const n of T.list) if (n.word == null || n.p === 'tre') caches[n.p] = place(K.root, coin(PAL.lime));
      const show = ['', 't', 'w', 'tr'];
      const banners = Object.fromEntries(show.map((p) => [p, place(K.root, label(topS(p), { size: p === 't' ? 0.7 : 0.55, font: MONO, ...AMB }))]));
      const isl = place(K.root, island({ r: 3.2, seed: 41, deco: false, top: 0x3b4f72 }), -15, -1.8, -7);
      const st = place(K.root, silo({ r: 1.3, h: 3.2, color: PAL.amber }), -15, -0.6, -7);
      const stl = place(K.root, lab('storage', { size: 0.6, ...AMB }), -15, 4.0, -7);
      return { T, visit, vt, worker, wl, caches, banners, st, stl, tW, tT, tCost };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.45 * (1 - P(lt, 0, s.tT + 0.6)));
      const zoom = eIO(P(lt, s.tT - 0.6, s.tT + 0.8)), back = eIO(P(lt, s.tCost - 0.2, s.tCost + 1.2));
      const tg = [lerp(lerp(-1, -7.5, zoom), 0, back), 1.5, lerp(lerp(-1.5, -4, zoom), -1.5, back)];
      K.cam.set([tg[0] - 1, lerp(lerp(25, 13, zoom), 22, back), tg[2] + lerp(lerp(26, 13, zoom), 25, back)], tg, 38);
      K.fx.dof(0.5, 0.28, 1.8);
      const vtOf = (p) => { const i = s.visit.indexOf(p); return i >= 0 ? s.vt[i] : null; };
      trieFrame(s.T, lt, {
        glow: (n) => { const v = vtOf(n.p); if (n.p === 't' && lt > s.tT) return [PAL.lime, 2.2 + 0.4 * Math.sin(lt * 4)]; return v != null && lt > v ? [PAL.amber, 1.3 + 1.5 * pulse(lt, v, v + 0.6, 0.1)] : [PAL.cyan, 1.1]; },
        text: wordText, flag: (n) => (n.word != null ? 1 : 0),
      });
      // 后台任务：在节点之间跳跃，逐个盖章
      const pts = s.visit.map((p) => s.T.N[p].pos);
      let wx = pts[0].x - 4, wy = pts[0].y + 3, wz = pts[0].z;
      for (let i = 0; i < pts.length; i++) {
        const a = i === 0 ? V(pts[0].x + 3, pts[0].y + 3, pts[0].z - 3) : pts[i - 1], b = pts[i], k = eIO(P(lt, s.vt[i] - 0.55, s.vt[i]));
        if (lt >= s.vt[i] - 0.55) { wx = lerp(a.x, b.x, k); wz = lerp(a.z, b.z, k); wy = lerp(a.y, b.y, k) + 0.3 + hop(k) * 2.2; }
      }
      const wOn = eBack(P(lt, s.tW - 0.3, s.tW + 0.2)) * (1 - P(lt, s.vt[5] + 0.8, s.vt[5] + 1.2));
      s.worker.at(wx, wy, wz).face(0).show(wOn); s.wl.g.position.set(wx, wy + 2.1, wz); s.wl.show(wOn * (lt < s.tT ? 1 : 0));
      for (const [p, c] of Object.entries(s.caches)) {
        const n = s.T.N[p], v = vtOf(p) ?? s.vt[0] + 0.3 * n.i * 0.1;
        c.show(eBack(P(lt, v, v + 0.4))); c.g.position.set(n.pos.x - 0.7, n.pos.y + 0.85 + Math.sin(lt * 2 + n.i) * 0.08, n.pos.z + 0.4); c.g.rotation.set(0, lt * 1.4 + n.i, 0);
      }
      for (const [p, b] of Object.entries(s.banners)) {
        const n = s.T.N[p], v = vtOf(p);
        b.g.position.set(n.pos.x, n.pos.y + (p === 't' ? 2.7 : 2.5), n.pos.z);
        const focus = p === 't' ? 1 : 1 - 0.75 * zoom * (1 - back);
        b.show(eOut(P(lt, v + 0.1, v + 0.5)) * focus);
      }
      s.st.fill(lerp(0.25, 0.8, eIO(P(lt, s.tCost, s.tCost + 1.8)))).color(lt > s.tCost ? PAL.amber : PAL.indigo);
      s.stl.set(lt > s.tCost + 0.4 ? 'storage ↑' : 'storage').show(eOut(P(lt, s.tCost - 0.4, s.tCost + 0.2)));
    },
    hud(s, lt, d, H, K) {
      const out = fadeOut(lt, d);
      const a = eOut(P(lt, s.tCost + 0.2, s.tCost + 0.8)) * out;
      H.card(1330, 330, 530, { tag: 'TRADE-OFF · SPACE FOR TIME', title: 'Just walk to the node', lines: [['+ each node stores its top k', H.COL.amber], ['+ no traversal, no sorting', H.COL.lime], ['Illustrative k = 3 (book: up to 5)', H.COL.mute]], color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 换你来敲：每键一层 ─────────
  type: {
    mood: 'action', stage: 'Live · One Level per Key',
    build(K) {
      const T = makeTrie(K.root);
      const path = ['', 't', 'tr', 'tru', 'true'];
      const tk = [K.say('Type t:'), K.say('Type r:'), K.say('Then u'), K.say('finally e')];
      const cur = place(K.root, bit({ color: PAL.cyan, scale: 1.0 }));
      const banners = path.slice(1).map((p) => place(K.root, label(topS(p), { size: 0.62, font: MONO, ...AMB })));
      const keysL = path.slice(1).map((p) => place(K.root, label(p.slice(-1), { size: 0.9, font: MONO, color: '#08091f', bg: 'rgba(62,232,255,0.92)' })));
      return { T, path, tk, cur, banners, keysL, tOne: K.say('Each keystroke moves one level') };
    },
    update(s, lt, d, K) {
      const w = walkPos(s.T, s.path, s.tk, lt, 0.5);
      const cx = keys(lt, [[0, -14], ...s.tk.map((t, i) => [t + 0.5, X0 + DX * (i + 1)]), [Math.max(s.tOne, s.tk[3] + 0.7), X0 + DX * 4], [d, -2]]);
      const wide = eIO(P(lt, s.tOne, s.tOne + 1.6));
      K.cam.set([lerp(cx, 1, wide), lerp(17, 24, wide), lerp(11, 23, wide)], [lerp(cx + 2.2, 4, wide), 1.5, lerp(-5.5, -2, wide)], 38);
      K.fx.dof(0.5, 0.3, 1.8);
      const step = w.at; // 已走到第几层
      trieFrame(s.T, lt, {
        glow: (n) => { const j = s.path.indexOf(n.p); if (j >= 0 && j <= step) return [j === step ? PAL.lime : PAL.cyan, j === step ? 2.4 : 1.6]; return [PAL.cyan, 0.8]; },
        ec: (n) => { const j = s.path.indexOf(n.p); return j > 0 && j <= step ? [PAL.lime, 2.2] : [PAL.cyan, 0.9]; },
        text: wordText, flag: (n) => (n.word != null ? 1 : 0), lab: (n) => (s.path.includes(n.p) ? 1 : 0.55),
      });
      s.cur.at(w.p.x, w.p.y + (w.moving ? 0 : hop((lt * 1.6) % 1) * 0.15), w.p.z).face(Math.PI / 2).tint(PAL.cyan).show(1);
      s.banners.forEach((b, i) => { const n = s.T.N[s.path[i + 1]], t = s.tk[i] + 0.5, nt = s.tk[i + 1] != null ? s.tk[i + 1] + 0.4 : 99; b.g.position.set(n.pos.x, n.pos.y + 2.7, n.pos.z); b.show(eBack(P(lt, t, t + 0.4)) * (lt < nt ? 1 : 0)); });
      s.keysL.forEach((k, i) => { const t = s.tk[i]; k.g.position.set(w.p.x - 1.4, w.p.y + 2.4 + eOut(P(lt, t - 0.3, t + 0.4)) * 0.8, w.p.z); k.show(pulse(lt, t - 0.3, t + 0.8, 0.15)); });
    },
    hud(s, lt, d, H, K) {
      const out = fadeOut(lt, d);
      let i = -1; s.tk.forEach((t, j) => { if (lt >= t - 0.25) i = j; });
      const text = i < 0 ? '' : s.path[i + 1];
      const got = i >= 0 && lt > s.tk[i] + 0.5;
      const sugg = got ? topk(text) : i > 0 ? topk(s.path[i]) : [];
      const h = searchBox(H, 1330, 300, 530, text, sugg, { a: eOut(P(lt, s.tk[0] - 0.8, s.tk[0] - 0.3)) * out, lt, note: got ? `node cache · level ${i + 1}` : null });
      const a = eOut(P(lt, s.tOne, s.tOne + 0.5)) * out;
      H.card(1330, 300 + h + 22, 530, { tag: 'PER KEYSTROKE', title: '1 level · 1 cached list', lines: [['No subtree scan, zero sorts', H.COL.lime]], color: H.COL.lime, a, size: 25 });
    },
  },

  // ───────── 任务三：离线流水线 ─────────
  build: {
    mood: 'calm', stage: 'Mission 3 · Offline Workshop',
    build(K) {
      const SX = [-19, -9.5, 0, 9.5, 19];
      SX.forEach((x, i) => place(K.root, island({ r: 4.4, seed: 50 + i, deco: i % 2 === 0, tiles: true }), x, 0, 0));
      // 0 日志：一叠追加的纸页
      const sheets = Array.from({ length: 12 }, (_, i) => { const m = mesh(new RoundedBoxGeometry(2.8, 0.16, 3.2, 2, 0.05), mat(i % 2 ? 0xe9e4ff : 0xcfd6ff, { rough: 0.6 })); m.position.set(SX[0], Y + 0.1 + i * 0.2, 0); K.root.add(m); return m; });
      const drops = Array.from({ length: 6 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.7 })));
      // 1 聚合器：玻璃桶 + 旋转环
      const agg = place(K.root, tank({ r: 1.6, h: 3.0, color: PAL.indigo }), SX[1], Y, 0);
      const spin = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.12, 8, 6), glowMat(PAL.indigo, 2.4)); spin.position.set(SX[1], Y + 1.6, 0); K.root.add(spin);
      // 2 频率表：六根柱子
      const fw = Object.entries(WORDS);
      const bars = fw.map(([w, f], i) => { const m = mesh(new RoundedBoxGeometry(0.8, 1, 0.8, 2, 0.1), mat(0x4a4f9a, { emissive: PAL.cyan, ei: 0.3, shared: false })); K.root.add(m); return { m, f, x: SX[2] - 2.5 + i * 1.0 }; });
      // 3 工作进程：小前缀树 + 两个小工
      const mini = makeTrie(K.root, { labels: false, flags: false, s: 0.22, at: [SX[3] + 0.4, Y + 0.8, 0.6] });
      const workers = [0, 1].map(() => { const b = place(K.root, bit({ color: PAL.amber, scale: 0.75 })); const c = mesh(new THREE.ConeGeometry(0.22, 0.34, 5), glowMat(PAL.amber, 2.4)); c.position.y = 1.0; b.g.add(c); return b; });
      // 4 存储：缓存 + 数据库
      const sc = place(K.root, silo({ r: 1.2, h: 3.0, color: PAL.cyan }), SX[4] - 1.6, Y, 0), sd = place(K.root, silo({ r: 1.2, h: 3.0, color: PAL.indigo }), SX[4] + 1.6, Y, 0);
      const L = [['Analytics logs · append-only', SX[0]], ['Aggregators', SX[1]], ['Frequency table', SX[2]], ['Workers · rebuild trie', SX[3]], ['Trie cache · Trie DB', SX[4]]].map(([t, x]) => place(K.root, lab(t, { size: 0.62, color: '#e0e1ff', border: PAL.indigo }), x, Y + 4.4, 0));
      const pipes = SX.slice(1).map((x, i) => { const a = SX[i] + 2.4, b = x - 2.4; const bm = beam([[a, Y + 1.6, 0.6], [(a + b) / 2, Y + 3.6, 0.6], [b, Y + 1.6, 0.6]], { color: PAL.cyan, r: 0.09, k: 1.8 }); K.root.add(bm.g); return bm; });
      const pk = Array.from({ length: 8 }, () => place(K.root, packet(PAL.cyan)));
      const week = place(K.root, lab('Rebuilt weekly (per the book)', { size: 0.8, ...AMB }), 0, Y + 9.2, 0);
      const tt = { pipe: K.say('An offline pipeline'), log: K.say('Queries are appended'), agg: K.say('Aggregators'), freq: K.say('into a frequency table'), work: K.say('Workers rebuild'), save: K.say('write it to a cache'), week: K.say('The book rebuilds weekly') };
      return { SX, sheets, drops, agg, spin, bars, mini, workers, sc, sd, L, pipes, pk, week, tt };
    },
    update(s, lt, d, K) {
      const t = s.tt;
      const tx = keys(lt, [[0, -19], [t.log + 0.3, -19], [t.agg, -11], [t.freq, -2], [t.work, 8], [t.save, 16], [t.week - 0.3, 16], [t.week + 1.5, 0]]);
      const wide = eIO(P(lt, t.week - 0.3, t.week + 1.5));
      K.cam.set([lerp(tx - 2, 3, wide), lerp(10, 30, wide), lerp(19, 40, wide)], [lerp(tx, 3, wide), lerp(2.4, 7, wide), 0], lerp(38, 40, wide));
      K.fx.dof(0.5, lerp(0.24, 0.32, wide), 2.0);
      // 日志：精灵落下 → 纸页追加
      s.drops.forEach((b, i) => { const t0 = t.log + 0.1 + i * 0.45, k = P(lt, t0, t0 + 0.55); b.at(s.SX[0] + (i % 2 ? 0.6 : -0.6), Y + 0.2 + 2.6 + (1 - eIn(k)) * 6, 0.3).tint(PAL.cyan).show(k > 0 && k < 1 ? 1 : 0); });
      const nSheet = 4 + Math.floor(clamp((lt - t.log - 0.6) / 0.45, 0, 8)) + Math.floor(Math.max(0, lt - t.week) / 1.2);
      s.sheets.forEach((m, i) => { m.visible = i < Math.min(12, nSheet); });
      // 管道依次接通
      const on = [t.agg - 0.4, t.freq - 0.4, t.work - 0.4, t.save - 0.4];
      s.pipes.forEach((p, i) => p.draw(eOut(P(lt, on[i], on[i] + 0.7))).flow(lt * 1.2));
      s.pk.forEach((pk, i) => { const j = i % 4, ph = ((lt - on[j] - 0.7) * 0.6 + Math.floor(i / 4) * 0.5) % 1; const live = lt > on[j] + 0.7; pk.g.visible = live; if (live) { const q = s.pipes[j].at(ph); pk.g.position.copy(q); } });
      s.spin.rotation.set(Math.PI / 2, 0, lt * (lt > t.agg ? 3 : 0.4)); s.agg.color(lt > t.agg ? PAL.cyan : PAL.indigo);
      s.bars.forEach((b, i) => { const h = 0.2 + b.f * 0.07 * eOut(P(lt, t.freq + i * 0.1, t.freq + 0.8 + i * 0.1)); b.m.scale.set(1, h, 1); b.m.position.set(b.x, Y + h / 2, 0.3); });
      // 小工搭树
      const bornMini = (n) => t.work + 0.3 + n.i * 0.18;
      trieFrame(s.mini, lt, { show: (n) => eBack(P(lt, bornMini(n), bornMini(n) + 0.3)), edge: (n) => eOut(P(lt, bornMini(n) - 0.2, bornMini(n) + 0.1)), glow: () => [PAL.amber, 1.6], ec: () => [PAL.amber, 1.6] });
      s.workers.forEach((b, i) => { const a = lt * 1.3 + i * Math.PI; b.at(s.SX[3] + Math.cos(a) * 2.6, Y + hop((lt * 2 + i * 0.5) % 1) * 0.4, Math.sin(a) * 2.2 + 0.4).face(a + Math.PI).show(eBack(P(lt, t.work - 0.4, t.work))); });
      s.sc.fill(lerp(0.1, 0.8, eOut(P(lt, t.save + 0.3, t.save + 1.6)))); s.sd.fill(lerp(0.1, 0.7, eOut(P(lt, t.save + 0.5, t.save + 1.8))));
      const lt0 = [t.log - 0.4, t.agg - 0.3, t.freq - 0.3, t.work - 0.3, t.save - 0.3];
      s.L.forEach((l, i) => l.show(eOut(P(lt, lt0[i], lt0[i] + 0.4))));
      s.week.show(eOut(P(lt, t.week, t.week + 0.5)));
    },
    hud(s, lt, d, H, K) {
      const a = eOut(P(lt, K.say("don't change much", -0.3), K.say("don't change much", 0.3))) * fadeOut(lt, d);
      H.card(1330, 330, 530, { tag: 'WHY WEEKLY', title: 'Top picks change slowly', lines: [['Per-query updates cost too much', H.COL.mute], ['Fresh data ≠ fast queries', H.COL.amber]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 新树上线：整版切换 + 过滤层 ─────────
  swap: {
    mood: 'action', stage: 'Mission 3 · Ship the New Tree',
    build(K) {
      place(K.root, island({ r: 17, seed: 61, tiles: true }), 0, 0, 0);
      const svc = place(K.root, tower({ h: 5.5, w: 3.4, d: 3.0, color: 0x3b3f82, seed: 161 }), 0, Y, 9);
      const svl = place(K.root, lab('Query service', { border: PAL.indigo, color: '#e0e1ff' }), 0, Y - 0.2, 12.2);
      const pads = [-8.5, 8.5].map((x) => { const r = ring(6.2, { color: PAL.indigo, w: 0.14, k: 1.6 }); place(K.root, r, x, Y, -4); return r; });
      const v1 = makeTrie(K.root, { labels: false, s: 0.36, at: [-8.5 + 0.5, Y + 1.0, -4 + 0.6] });
      const v2 = makeTrie(K.root, { labels: false, s: 0.36, at: [8.5 + 0.5, Y + 1.0, -4 + 0.6] });
      const B = (x) => beam([[Math.sign(x) * 1.9, Y + 3.0, 8.2], [x * 0.53, Y + 2.0, 3.2], [x, Y + 2.4, -2.4]], { color: PAL.lime, r: 0.1, k: 2.0 });
      const b1 = B(-8.5), b2 = B(8.5); K.root.add(b1.g, b2.g);
      const l1 = place(K.root, lab('v1 · live', { size: 0.7, ...GRN }), -8.5, Y + 5.6, -4);
      const l2 = place(K.root, lab('v2 · built on the side', { size: 0.7, color: '#e0e1ff', border: PAL.indigo }), 8.5, Y + 5.6, -4);
      const chk = [place(K.root, lab('validated ✓', { size: 0.62, ...GRN }), 6.2, Y + 0.3, 2.4), place(K.root, lab('warmed ✓', { size: 0.62, ...AMB }), 10.8, Y + 0.3, 2.4)];
      const mix = place(K.root, lab('✕ In-place overwrite: mixed versions', { size: 0.72, ...RED }), -8.5, Y + 7.2, -4);
      const filt = place(K.root, gate({ w: 3.0, h: 3.4, color: PAL.amber, bars: 3 }), 4.5, Y, 3.2); filt.g.rotation.y = -0.56;
      const fl = place(K.root, lab('Filter layer', { size: 0.65, ...AMB }), 4.5, Y + 5.4, 3.2);
      const sug = Array.from({ length: 4 }, (_, i) => place(K.root, packet(i === 2 ? PAL.pink : PAL.lime)));
      const harm = place(K.root, lab('harmful', { size: 0.6, color: '#ffd6f1', bg: 'rgba(70,14,60,0.85)', border: PAL.pink }));
      const fx = place(K.root, burst({ color: PAL.pink, n: 22, spread: 1.6, up: 1.8 }));
      const del = place(K.root, lab('deleted in background', { size: 0.6, ...RED }));
      const warm = Array.from({ length: 3 }, () => place(K.root, bit({ color: PAL.amber, scale: 0.6 })));
      const tt = { bad: K.say('or queries will read'), side: K.say('Build the new one on the side'), val: K.say('validate it'), warm: K.say('warm it up'), sw: K.say('switch the query service'), keep: K.say('Keep the old tree'), del: K.say('Deletion works the same way'), block: K.say('block harmful suggestions'), phys: K.say('delete them physically') };
      return { svc, svl, pads, v1, v2, b1, b2, l1, l2, chk, mix, filt, fl, sug, harm, fx, del, warm, tt };
    },
    update(s, lt, d, K) {
      const t = s.tt, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 6, p), lerp(20, 18, p), lerp(29, 27, p)], [lerp(2, 4, p), 2.2, 0.5], 38);
      K.fx.dof(0.52, 0.28, 1.8);
      const sw = eIO(P(lt, t.sw, t.sw + 1.0)), bad = pulse(lt, t.bad, t.side - 0.2, 0.25);
      // v1：在线；“原地覆盖”预演时节点新旧颜色混杂
      trieFrame(s.v1, lt, {
        glow: (n) => { if (bad > 0.3) return [rnd(n.i * 7 + Math.floor(lt * 6)) < 0.5 ? PAL.pink : PAL.indigo, 1.8]; return [sw > 0.5 ? PAL.indigo : PAL.lime, sw > 0.5 ? 0.7 : 1.4]; },
        ec: () => [sw > 0.5 ? PAL.indigo : PAL.lime, sw > 0.5 ? 0.7 : 1.4],
      });
      const bornV2 = (n) => t.side + 0.2 + n.i * 0.12, del = s.v2.N.toy;
      trieFrame(s.v2, lt, {
        show: (n) => eBack(P(lt, bornV2(n), bornV2(n) + 0.3)) * (n === del ? 1 - eIn(P(lt, t.phys + 0.8, t.phys + 1.6)) : 1),
        edge: (n) => eOut(P(lt, bornV2(n) - 0.2, bornV2(n) + 0.1)) * (n === del ? 1 - P(lt, t.phys + 0.8, t.phys + 1.4) : 1),
        glow: (n) => (n === del && lt > t.phys ? [PAL.red, 2.2] : [sw > 0.5 ? PAL.lime : lt > t.warm ? PAL.amber : PAL.cyan, 1.4 + (lt > t.warm && sw < 0.5 ? 0.6 : 0)]),
        ec: () => [sw > 0.5 ? PAL.lime : PAL.cyan, 1.3],
      });
      s.b1.draw(1 - sw).flow(lt * 1.4); s.b2.draw(sw).flow(lt * 1.4);
      s.pads[0].color(sw > 0.5 ? PAL.indigo : PAL.lime, sw > 0.5 ? 1.0 : 1.8); s.pads[1].color(sw > 0.5 ? PAL.lime : PAL.indigo, sw > 0.5 ? 1.8 : 1.2);
      s.l1.set(lt > t.keep ? 'v1 · kept for rollback' : 'v1 · live', lt > t.keep ? '#ffe7b0' : '#e6ffd6').show(1);
      s.l2.set(sw > 0.5 ? 'v2 · live' : 'v2 · built on the side', sw > 0.5 ? '#e6ffd6' : '#e0e1ff').show(eOut(P(lt, t.side - 0.2, t.side + 0.3)));
      s.chk[0].show(eBack(P(lt, t.val, t.val + 0.4)) * (1 - P(lt, t.del - 0.3, t.del))); s.chk[1].show(eBack(P(lt, t.warm, t.warm + 0.4)) * (1 - P(lt, t.del - 0.3, t.del)));
      s.mix.show(bad);
      s.warm.forEach((b, i) => { const t0 = t.warm + i * 0.3, k = P(lt, t0, t0 + 1.0); const q = s.b2.at(1 - k); b.at(q.x, q.y - 0.4, q.z).tint(PAL.amber).show(k > 0 && k < 1 ? 1 : 0); });
      // 过滤层：建议从 v2 回到查询服务，有害的被挡下
      const fr = eBack(P(lt, t.del, t.del + 0.7)); s.filt.g.visible = fr > 0.02; s.filt.g.scale.set(1, Math.max(0.01, fr), 1); s.fl.show(eOut(P(lt, t.del + 0.4, t.del + 0.8)));
      let fo = 0;
      s.sug.forEach((pk, i) => {
        const t0 = t.block - 1.2 + i * 0.55, k = P(lt, t0, t0 + 1.4), harmful = i === 2;
        const kk = harmful ? Math.min(k, 0.47) : k, q = s.b2.at(1 - kk);
        pk.g.visible = k > 0 && (harmful ? lt < t0 + 0.75 : k < 1); pk.g.position.copy(q);
        if (!harmful && k > 0.4 && k < 0.6) fo = Math.max(fo, 1);
        if (harmful) { s.harm.g.position.set(q.x, q.y + 1.3, q.z); s.harm.show(k > 0 && lt < t0 + 1.6 ? 1 : 0); s.fx.at(q.x, q.y, q.z).play(P(lt, t0 + 0.66, t0 + 1.5)); }
      });
      s.filt.open(fo * 0.8).lamp(lt > t.block - 1.2 + 0.55 * 2 + 0.6 && lt < t.block + 1.2 ? PAL.red : PAL.lime);
      const dn = s.v2.N.toy, dp = V(); dn.isle.g.getWorldPosition(dp);
      s.del.g.position.set(dp.x, dp.y + 1.6, dp.z); s.del.show(pulse(lt, t.phys, d - 0.3, 0.3));
      s.svc.blink(lt);
    },
    hud(s, lt, d, H, K) {
      const t = s.tt, a = eOut(P(lt, t.side, t.side + 0.5)) * (1 - eIn(P(lt, t.del - 0.4, t.del))), steps = [['Build new version', t.side], ['Validate', t.val], ['Warm up', t.warm], ['Switch as a whole', t.sw], ['Keep old for rollback', t.keep]];
      if (a > 0) {
        H.panel(1400, 330, 460, 300, { accent: H.COL.lime, a });
        H.txt('VERSION SWAP', 1424, 370, { size: 19, weight: 800, f: H.DISP, color: H.COL.lime, ls: 2, a });
        steps.forEach(([tx, t0], i) => { const on = lt > t0 + 0.2; H.txt(`${on ? '✓' : '·'} ${i + 1}. ${tx}`, 1424, 420 + i * 44, { size: 25, weight: 600, color: on ? H.COL.lime : H.COL.dim, a }); });
      }
      const b = eOut(P(lt, t.block, t.block + 0.5)) * fadeOut(lt, d);
      H.card(1330, 560, 530, { tag: 'DELETE', title: 'Filter now, delete later', lines: [['Query path: filter applies at once', H.COL.amber], ['Storage: async physical delete', H.COL.mute]], color: H.COL.amber, a: b, size: 24 });
    },
  },

  // ───────── 前端：缓存 + 丢弃过时响应 ─────────
  client: {
    mood: 'calm', stage: 'Front End · Fast Typing',
    build(K) {
      place(K.root, island({ r: 16, seed: 71, tiles: true }), 0, 0, 0);
      const lap = new THREE.Group(); place(K.root, lap, -4, Y, 3);
      lap.add(mesh(new RoundedBoxGeometry(5.2, 0.3, 3.4, 3, 0.12), mat(0x24264d, { rough: 0.4, clearcoat: 0.8 })));
      const scr = new THREE.Group(); scr.position.set(0, 0.2, -1.6); scr.rotation.x = -0.18; lap.add(scr);
      const sb = mesh(new RoundedBoxGeometry(5.2, 3.4, 0.22, 3, 0.12), mat(0x1c1d3a, { rough: 0.3, clearcoat: 1 })); sb.position.y = 1.7; scr.add(sb);
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 2.9), glowMat(0x23306e, 1.0)); sg.position.set(0, 1.7, 0.12); scr.add(sg);
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.42), glowMat(PAL.cyan, 1.3)); bar.position.set(0, 2.6, 0.13); scr.add(bar);
      const rowsM = [0, 1, 2].map((i) => { const r = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.26), glowMat(PAL.white, 0.7)); r.position.set(-0.2, 1.95 - i * 0.5, 0.13); scr.add(r); return r; });
      const chest = place(K.root, tank({ r: 1.3, h: 2.0, color: PAL.amber }), -8.5, Y, 6.5);
      const cc = [0, 1, 2].map((i) => { const c = place(K.root, coin(PAL.amber)); c.g.rotation.x = Math.PI / 2; return c; });
      const chL = place(K.root, lab('Browser cache', { size: 0.6, ...AMB }), -8.5, Y + 3.0, 6.5);
      const lapL = place(K.root, lab('Browser', { size: 0.6, color: '#dff8ff', border: PAL.cyan }), -4, Y + 5.6, 1.4);
      const svc = place(K.root, tower({ h: 6.5, w: 3.4, d: 3.4, color: 0x33437e, seed: 171 }), 6, Y, -6);
      const svL = place(K.root, lab('Autocomplete service', { size: 0.62, border: PAL.indigo, color: '#e0e1ff' }), 6, Y + 8.6, -6);
      const up = beam([[-2, Y + 4.2, 1.5], [1.5, Y + 8.5, -2.5], [4.4, Y + 5, -5]], { color: PAL.cyan, r: 0.08, k: 1.6 });
      const dn = beam([[4.6, Y + 2.2, -4.2], [1.5, Y + 2.6, 0.5], [-1.2, Y + 1.0, 3.4]], { color: PAL.indigo, r: 0.08, k: 1.6 });
      K.root.add(up.g, dn.g);
      const tt = { cache: K.say('The browser caches results'), ajax: K.say('lightweight asynchronous requests'), fast: K.say('when you type fast'), late: K.say('come back after a newer one'), chk: K.say('check the prefix'), ttl: K.say('the cache needs') };
      // 请求 / 响应：[前缀, 发出, 到达服务, 回程出发, 回到浏览器]
      const R = [['wi', tt.ajax + 0.1, 0.9, 0.2], ['t', tt.fast + 0.0, 0.9, 1.8], ['tr', tt.fast + 0.45, 0.9, 0.2]].map(([p, t0, go, wait]) => ({ p, t0, t1: t0 + go, t2: t0 + go + wait, t3: t0 + go + wait + 0.9 }));
      R[1].t2 = tt.late - 0.6; R[1].t3 = tt.chk + 0.1; // t 的响应很慢：最后才回来
      const reqs = R.map((r) => ({ ...r, b: place(K.root, bit({ color: PAL.cyan, scale: 0.8 })), l: place(K.root, label(r.p, { size: 0.62, font: MONO, color: '#08091f', bg: 'rgba(62,232,255,0.92)' })), pk: place(K.root, packet(PAL.lime)), pl: place(K.root, label(`result: ${r.p}`, { size: 0.55, font: MONO, color: '#e6ffd6', bg: 'rgba(20,60,20,0.85)' })) }));
      const drop = place(K.root, lab('prefix t ≠ current tr → drop', { size: 0.68, ...RED }), -2.5, Y + 7.6, 2.5);
      const boom = place(K.root, burst({ color: PAL.red, n: 24, spread: 1.6, up: 1.6 }), -1.2, Y + 1.0, 3.4);
      const hit = place(K.root, lab('Cache hit · no request', { size: 0.6, ...GRN }), -6.6, Y + 4.4, 6.5);
      const ttl = place(K.root, ring(2.0, { color: PAL.amber, w: 0.14, k: 2.2 }), -8.5, Y + 0.1, 6.5);
      const ttlL = place(K.root, lab('TTL expired → refetch', { size: 0.6, ...AMB }), -6.6, Y + 4.4, 6.5);
      return { lap, bar, rowsM, chest, cc, chL, lapL, svc, svL, up, dn, reqs, drop, boom, hit, ttl, ttlL, tt };
    },
    update(s, lt, d, K) {
      const t = s.tt, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(0.5, 2.5, p), lerp(15, 14, p), lerp(25, 24, p)], [lerp(1.5, 2.5, p), 2.8, -1], 38);
      K.fx.dof(0.52, 0.28, 1.8);
      s.up.draw(eOut(P(lt, t.ajax - 0.6, t.ajax))).flow(lt); s.dn.draw(eOut(P(lt, t.ajax - 0.3, t.ajax + 0.3))).flow(lt);
      s.reqs.forEach((r) => {
        const k1 = P(lt, r.t0, r.t1), k3 = P(lt, r.t2, r.t3);
        if (lt > r.t0 && lt < r.t1) { const q = s.up.at(k1); r.b.at(q.x, q.y - 0.5, q.z).tint(PAL.cyan).show(1); r.l.g.position.set(q.x, q.y + 1.2, q.z); r.l.show(1); } else { r.b.show(0); r.l.show(0); }
        const stale = r.p === 't';
        if (lt > r.t2 && lt < r.t3 + (stale ? 0.15 : 0)) { const q = s.dn.at(k3); r.pk.g.visible = true; r.pk.g.position.copy(q); r.pl.g.position.set(q.x, q.y + 1.1, q.z); r.pl.set(`result: ${r.p}`, stale && k3 > 0.85 ? '#ffd1d6' : '#e6ffd6').show(1); } else { r.pk.g.visible = false; r.pl.show(0); }
      });
      const late = s.reqs[1];
      s.boom.play(P(lt, late.t3, late.t3 + 0.9)); s.drop.show(pulse(lt, late.t3, d - 0.4, 0.25) * (1 - P(lt, t.ttl - 0.3, t.ttl)));
      // 缓存箱：命中 / TTL
      const hitK = pulse(lt, t.cache + 0.2, t.ajax - 0.2, 0.25);
      s.chest.color(hitK > 0.3 ? PAL.lime : PAL.amber); s.hit.show(hitK);
      const ttlK = P(lt, t.ttl, t.ttl + 2.2);
      s.cc.forEach((c, i) => {
        let y = Y + 0.7 + i * 0.22, x = -8.5, z = 6.5, sh = 1;
        if (i === 2) { const fk = eIO(P(lt, t.cache + 0.3, t.cache + 1.0)) * (1 - P(lt, t.cache + 1.0, t.cache + 1.3)); x = lerp(-8.5, -4, fk); y += hop(fk) * 3 + fk * 2; }
        if (i === 1) sh = lt > t.ttl + 1.2 ? eBack(P(lt, t.ttl + 1.6, t.ttl + 2.0)) : 1 - eIn(P(lt, t.ttl + 0.8, t.ttl + 1.2));
        c.g.position.set(x, y, z); c.g.rotation.z = lt; c.show(sh);
      });
      s.ttl.show(lt > t.ttl ? 1 - ttlK * 0.9 : 0); s.ttlL.show(eOut(P(lt, t.ttl + 0.2, t.ttl + 0.7)));
      setGlow(s.bar.material, PAL.cyan, 1.0 + 0.5 * Math.sin(lt * 4) ** 2);
      s.svc.blink(lt);
    },
    hud(s, lt, d, H, K) {
      const t = s.tt, [rw, rt, rtr] = s.reqs;
      let text = '', sugg = [];
      if (lt > t.cache) { text = 'w'; sugg = topk('w'); }
      if (lt > rw.t0 - 0.2) { text = 'wi'; sugg = lt > rw.t3 ? topk('wi') : topk('w'); }
      if (lt > rt.t0 - 0.2) { text = 't'; sugg = []; }
      if (lt > rtr.t0 - 0.2) { text = 'tr'; sugg = lt > rtr.t3 ? topk('tr') : []; }
      const a = eOut(P(lt, t.cache - 0.6, t.cache)) * fadeOut(lt, d);
      searchBox(H, 1450, 330, 410, text, sugg, { a, lt, note: lt > rt.t3 ? 'late t result dropped' : null });
    },
  },

  // ───────── 首领：短前缀热点 ─────────
  shard: {
    mood: 'boss', stage: 'Boss · Hot Short Prefix',
    build(K) {
      place(K.root, island({ r: 18, seed: 81, top: 0x4a2f4e, tiles: true }), 0, 0, 0);
      const tt = { sh: K.say('shard it by prefix range'), split: K.say('split uneven ranges further'), map: K.say('A shard map manager'), hot: K.say('is not an even split of traffic'), span: K.say('spans several sub-shards'), pre: K.say('precache its global'), par: K.say('query the shards in parallel'), merge: K.say('and merge') };
      const big = place(K.root, tower({ h: 7, w: 6.5, d: 3.6, color: 0x463a7e, seed: 181 }), -6, Y, -6);
      const bigL = place(K.root, lab('a – m', { size: 0.7, font: MONO, color: '#e0e1ff', border: PAL.indigo }), -6, Y - 0.2, -3.4);
      const SH = [['aa–ag', -14], ['ah–an', -9], ['ao–az', -4], ['b–m', 1.5], ['n–z', 9]];
      const towers = SH.map(([n, x], i) => { const tw = place(K.root, tower({ h: 6.5, w: 3.2, d: 3.2, color: [0x3b3f82, 0x3a3570, 0x2f3c74, 0x463a7e, 0x33437e][i], seed: 190 + i }), x, Y, -6); const l = place(K.root, lab(n, { size: 0.66, font: MONO, color: '#e0e1ff', border: PAL.indigo }), x, Y - 0.2, -3.6); return { tw, l, x, n }; });
      const rt = place(K.root, gate({ w: 4.6, h: 3.8, color: PAL.cyan }), 0, Y, 7);
      const rtL = place(K.root, lab('Shard map manager', { size: 0.66, color: '#dff8ff', border: PAL.cyan }), 5.2, Y + 1.6, 8);
      const fan = [0, 1, 2].map((i) => { const x = towers[i].x; const b = beam([[0, Y + 2.2, 6.4], [x * 0.5, Y + 4.5, 1], [x, Y + 3.5, -4.2]], { color: PAL.red, r: 0.08, k: 2 }); K.root.add(b.g); return b; });
      const demo = [['cat', 3], ['news', 4]].map(([w, j]) => { const x = towers[j].x; const b = beam([[0, Y + 2.2, 6.4], [x * 0.5, Y + 4, 1], [x, Y + 3.5, -4.2]], { color: PAL.cyan, r: 0.07, k: 1.6 }); K.root.add(b.g); return { w, b, j, bt: place(K.root, bit({ color: PAL.cyan, scale: 0.75 })), l: place(K.root, label(w, { size: 0.58, font: MONO, color: '#08091f', bg: 'rgba(62,232,255,0.92)' })) }; });
      const flood = Array.from({ length: 18 }, () => ({ b: place(K.root, bit({ color: PAL.pink, scale: 0.75 })) }));
      const fl = place(K.root, label('a', { size: 0.8, font: MONO, color: '#08091f', bg: 'rgba(255,110,199,0.92)' }));
      const pk = Array.from({ length: 9 }, () => place(K.root, packet(PAL.red)));
      const spanL = place(K.root, lab('prefix a → ask 3 shards', { size: 0.66, ...RED }), -8, Y + 8.8, -6);
      const scroll = place(K.root, coin(PAL.amber)); scroll.g.scale.setScalar(1.8);
      const preL = place(K.root, lab('precached global top k for a', { size: 0.64, ...AMB }), 0, Y + 7.4, 7);
      const mp = [0, 1, 2].map(() => place(K.root, packet(PAL.lime)));
      const mergeL = place(K.root, lab('parallel query → merge', { size: 0.64, ...GRN }), -8, Y + 8.8, -6);
      const mfx = place(K.root, burst({ color: PAL.lime, n: 24, spread: 1.8, up: 2 }), 0, Y + 2.6, 6.4);
      return { big, bigL, towers, rt, rtL, fan, demo, flood, fl, pk, spanL, scroll, preL, mp, mergeL, mfx, tt };
    },
    update(s, lt, d, K) {
      const t = s.tt;
      const calm = P(lt, t.pre + 0.6, t.pre + 2.2);
      K.fx.mood(0xff2244, (0.45 + 0.12 * Math.sin(lt * 2)) * (1 - P(lt, t.merge, t.merge + 1.5)));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 4, p), lerp(19, 17, p), lerp(30, 28, p)], [lerp(1, 2, p), 2.6, 0], 40);
      K.fx.dof(0.5, 0.3, 1.8);
      // 分片：a–m 一整片 → 细分
      const rise = eBack(P(lt, t.sh, t.sh + 0.8)), split = eIO(P(lt, t.split, t.split + 0.9));
      s.big.g.visible = rise > 0.02 && split < 0.98; s.big.g.scale.set(1, Math.max(0.01, rise * (1 - split)), 1); s.bigL.show(rise * (1 - split));
      const hotK = pulse(lt, t.hot + 0.8, t.pre + 1.2, 0.6) * (1 - calm);
      s.towers.forEach((o, i) => {
        const r = i === 4 ? rise : eBack(P(lt, t.split + 0.4 + i * 0.12, t.split + 1.0 + i * 0.12));
        o.tw.g.visible = r > 0.02; o.tw.g.scale.set(1, Math.max(0.01, r), 1); o.l.show(r > 0.5 ? 1 : 0);
        if (i === 4) o.l.set('n–z');
        const h = i < 3 ? hotK : 0; o.tw.hot(h).load(0.5 + 0.5 * h).blink(lt * (1 + h * 2));
      });
      K.cam.shake(0.2 * hotK);
      const ro = eBack(P(lt, t.map - 0.2, t.map + 0.5)); s.rt.g.visible = ro > 0.02; s.rt.g.scale.set(1, Math.max(0.01, ro), 1); s.rtL.show(eOut(P(lt, t.map + 0.2, t.map + 0.6)));
      // 路由演示：cat → b–m，news → n–z
      let gOpen = 0;
      s.demo.forEach((o, i) => {
        const t0 = t.map + 0.8 + i * 0.7, k = P(lt, t0, t0 + 1.4);
        o.b.draw(pulse(lt, t0 + 0.3, t0 + 1.8, 0.2)).flow(lt * 1.5);
        if (k <= 0 || k >= 1) { o.bt.show(0); o.l.show(0); return; }
        const pre = P(k, 0, 0.3), q = pre < 1 ? V(lerp(0, 0, pre), Y, lerp(13, 7, pre)) : o.b.at(P(k, 0.3, 1));
        o.bt.at(q.x, pre < 1 ? Y + hop((k * 6) % 1) * 0.3 : q.y - 0.5, q.z).tint(PAL.cyan).show(1); o.l.g.position.set(q.x, (pre < 1 ? Y : q.y - 0.5) + 1.8, q.z); o.l.show(1);
        gOpen = Math.max(gOpen, pulse(k, 0.2, 0.45, 0.08));
      });
      // 洪水：一大波 a 开头的请求
      let fanOn = 0, lastQ = null;
      s.flood.forEach((o, i) => {
        const t0 = t.hot + 0.2 + i * 0.32, k = lt - t0;
        if (k < 0) { o.b.show(0); return; }
        const cached = t0 > t.pre + 0.4;
        const x = (rnd(i * 3) - 0.5) * 3.4, z = lerp(15, 8.2, clamp(k / 0.9));
        if (k < 0.9) { o.b.at(x, Y + hop((k * 3) % 1) * 0.3, z).face(Math.PI).tint(PAL.pink).show(eBack(P(k, 0, 0.2))); lastQ = [x, z]; return; }
        const k2 = k - 0.9;
        if (cached) { o.b.at(x, Y + hop(P(k2, 0, 0.6)) * 1.0, 8.2 + eOut(P(k2, 0, 1)) * 4).face(0).tint(PAL.lime, 0.5).show(1 - P(k2, 0.9, 1.3)); gOpen = Math.max(gOpen, 0); }
        else { o.b.at(x * 0.3, Y, 7.4).tint(PAL.pink).show(1 - P(k2, 0, 0.25)); fanOn = Math.max(fanOn, pulse(k2, 0, 1.2, 0.15)); }
      });
      s.fl.g.position.set(0, Y + 2.0, lerp(15, 9, P(lt, t.hot, t.hot + 1.2))); s.fl.show(pulse(lt, t.hot + 0.2, t.pre + 0.4, 0.3));
      s.fan.forEach((b, i) => b.draw(Math.max(fanOn * (1 - calm), pulse(lt, t.par, t.par + 1.6, 0.2))).color(lt > t.par - 0.1 ? PAL.lime : PAL.red, 2).flow(lt * 2));
      s.pk.forEach((pk, i) => { const j = i % 3, ph = (lt * 1.4 + Math.floor(i / 3) * 0.33) % 1; pk.g.visible = fanOn * (1 - calm) > 0.3 && lt < t.par - 0.1; if (pk.g.visible) pk.g.position.copy(s.fan[j].at(ph)); });
      s.spanL.show(pulse(lt, t.span - 0.2, t.pre + 0.2, 0.3));
      // 预缓存：网关上挂一枚“答案令牌”，a 的请求直接在门口返回
      const sc = eBack(P(lt, t.pre, t.pre + 0.6));
      s.scroll.g.position.set(2.2, Y + 5.0 + Math.sin(lt * 2) * 0.1, 7.4); s.scroll.g.rotation.set(0, lt * 1.5, 0); s.scroll.show(sc * 1.8);
      s.preL.show(eOut(P(lt, t.pre + 0.3, t.pre + 0.8)) * (1 - P(lt, t.par - 0.4, t.par)));
      // 并发查询 + 合并
      s.mp.forEach((pk, i) => { const k = P(lt, t.par + 0.6, t.par + 1.5); pk.g.visible = k > 0 && k < 1; if (pk.g.visible) pk.g.position.copy(s.fan[i].at(1 - eIO(k))); });
      s.mfx.play(P(lt, t.par + 1.5, t.par + 2.4)); s.mergeL.show(pulse(lt, t.par + 0.2, d - 0.3, 0.3));
      s.rt.open(Math.max(gOpen, fanOn * 0.3) * 0.9).lamp(calm > 0.5 ? PAL.lime : hotK > 0.3 ? PAL.red : PAL.cyan).color(lt > t.pre ? PAL.amber : PAL.cyan);
    },
    hud(s, lt, d, H, K) {
      const t = s.tt, out = fadeOut(lt, d);
      const a = eOut(P(lt, t.hot + 0.6, t.hot + 1.2)) * out;
      if (a > 0) {
        const calm = P(lt, t.pre + 0.6, t.pre + 2.2);
        const col = calm > 0.5 ? H.COL.lime : H.COL.red;
        H.panel(1330, 400, 530, 330, { accent: col, a });
        H.txt('TRAFFIC PER SHARD (ILLUSTRATIVE)', 1354, 438, { size: 19, weight: 800, f: H.DISP, color: col, ls: 2, a });
        H.txt('Even letters ≠ even traffic', 1354, 486, { size: 32, weight: 800, a });
        [['aa–ag', 0.9], ['ah–an', 0.85], ['ao–az', 0.8], ['b–m', 0.3], ['n–z', 0.35]].forEach(([n, v], i) => { const vv = i < 3 ? lerp(v, 0.3, calm) : v; H.txt(n, 1354, 540 + i * 42, { size: 23, weight: 600, f: H.MONO, color: H.COL.mute, a }); H.statBar(1470, 540 + i * 42, 364, '', vv * eOut(P(lt, t.hot + 0.8 + i * 0.1, t.hot + 1.4 + i * 0.1)), { color: vv > 0.6 ? H.COL.red : H.COL.lime, a, size: 23 }); });
      }
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const T = makeTrie(K.root);
      const fw = Array.from({ length: 8 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      const bits = Array.from({ length: 8 }, (_, i) => place(K.root, bit({ color: [PAL.lime, PAL.cyan, PAL.amber][i % 3], scale: 0.8 })));
      K.meta.stars[0].at = K.say('The trie:', -0.3); K.meta.stars[1].at = K.say('The node cache:', -0.3); K.meta.stars[2].at = K.say('The offline build:', -0.3);
      return { T, fw, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(14, 22, p), lerp(26, 34, p), lerp(30, 38, p)], [-1, lerp(2, 4, p), -2], 36);
      K.fx.dof(0.5, 0.32, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      const wave = (lt * 1.4) % 6;
      trieFrame(s.T, lt, { glow: (n) => [n.d <= wave && wave - n.d < 1.2 ? PAL.lime : PAL.cyan, 1.3 + (n.d <= wave && wave - n.d < 1.2 ? 1.2 : 0)], ec: () => [PAL.lime, 1.6], text: wordText, flag: () => 1, lab: () => 0.0 });
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.2, a = rnd(i * 3) * 6.28, r = 5 + rnd(i) * 9; f.at(Math.cos(a) * r - 1, 14 + rnd(i + 2) * 7, Math.sin(a) * r - 4).play(P(lt, t0, t0 + 1.8)); });
      const spots = ['', 't', 'w', 'tr', 'to', 'wi', 'tru', 'win'];
      s.bits.forEach((b, i) => { const n = s.T.N[spots[i]]; b.at(n.pos.x + 0.3, n.pos.y + 0.27 + hop((lt * 1.8 + i * 0.13) % 1) * 0.6, n.pos.z + 0.3).face(0.5).show(1); });
    },
    cues: (K) => Array.from({ length: 8 }, (_, i) => [0.6 + i * 1.2, 'firework']),
  },
};

// ───────── 本章专用小道具 ─────────
/** 数据包：小立方体 + 光晕 */
function packet(color) {
  const g = new THREE.Group(); g.add(new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.5, 0.5, 2, 0.1), glowMat(color, 2.4))); g.add(halo(color, 2, 0.8));
  return { g };
}

// ───────── 音效节拍 ─────────
scenes.naive.cues = (K, s) => [[s.tScan + 0.4, 'whoosh', 0.4], [s.tSort, 'select', 0.6], [s.tTop, 'chime', 0.5], [s.tSpam + 0.3, 'rain', 0.7], [s.tNo, 'impact', 0.8]];
scenes.trie.cues = (K, s) => [...Object.values(s.born).filter((t) => t < s.tE).map((t) => [t, 'pop', 0.5]), [s.tC + 0.2, 'chime', 0.6], [s.tE + 0.3, 'coin', 0.6]];
scenes.walk.cues = (K, s) => [[s.tIn + 0.1, 'jump', 0.6], ...Object.values(s.tv).map((t) => [t, 'tick', 0.5]), ...s.chips.map((c, i) => [s.tCol + i * 0.3 + 0.8, 'clink', 0.5]), [s.tSort, 'select', 0.6], [s.tShort, 'deny', 0.5]];
scenes.cache.cues = (K, s) => [...s.vt.map((t) => [t, 'coin', 0.55]), [s.tT, 'achieve', 0.4], [s.tCost + 0.2, 'rise', 0.5]];
scenes.type.cues = (K, s) => s.tk.flatMap((t) => [[t - 0.25, 'select', 0.6], [t + 0.5, 'pop', 0.5]]);
scenes.build.cues = (K, s) => [[s.tt.log, 'drop', 0.5], [s.tt.agg, 'whoosh', 0.4], [s.tt.freq, 'rise', 0.5], [s.tt.work, 'pop', 0.5], [s.tt.save, 'chime', 0.5]];
scenes.swap.cues = (K, s) => [[s.tt.bad, 'deny', 0.6], [s.tt.side + 0.2, 'rise', 0.5], [s.tt.val, 'tick', 0.6], [s.tt.warm, 'tick', 0.6], [s.tt.sw, 'ff', 0.7], [s.tt.del, 'shield', 0.6], [s.tt.block - 1.2 + 1.1 + 0.66, 'deny', 0.7], [s.tt.phys + 0.8, 'drop', 0.5]];
scenes.client.cues = (K, s) => [[s.tt.cache + 0.3, 'coin', 0.6], ...s.reqs.flatMap((r) => [[r.t0, 'packet', 0.45], [r.t3, r.p === 't' ? 'deny' : 'pass', 0.6]]), [s.tt.ttl + 1.6, 'reset', 0.6]];
scenes.shard.cues = (K, s) => [[s.tt.sh, 'rise', 0.6], [s.tt.split + 0.4, 'rise', 0.6], [s.tt.map, 'lock', 0.5], [s.tt.hot + 0.3, 'rain', 0.8], [s.tt.hot + 1.2, 'impact', 0.7], [s.tt.pre, 'shield', 0.7], [s.tt.par + 0.4, 'packet', 0.6], [s.tt.par + 1.5, 'chime', 0.6]];
