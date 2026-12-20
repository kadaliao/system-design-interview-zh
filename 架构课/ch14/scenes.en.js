// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 14 课 · 事件溯源「让每个数字说得清来历」
// 复用：闯关动画 ch27（crud / es / replay / raft 的道具与机制）、ch28（chaos / seq 的两台机器对照）；naive / ledger / snapshot / cqrs / cost / title / end 为新做。
import { THREE, PAL, V, island, tower, bit, beam, burst, coin, silo, ring, halo, mesh, mat, glowMat, setGlow, place, canvasTex, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, tag, restyle, arc, mix, camK, packet, slab } from '../lib/props.js';

export const meta = {
  no: 14, title: 'Event Sourcing', en: 'Event Sourcing', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Every number can explain itself',
  objectives: ['Record changes, not just results', 'Replay the state at any moment', 'Protect events, split reads/writes'],
  stars: [{ word: 'Store the facts', sub: 'Results can always be recomputed' }, { word: 'Deterministic replay', sub: 'Outside inputs go into events' }, { word: 'Keep the event list', sub: 'State and views can be rebuilt' }],
  events: [
    { type: 'problem', text: 'Overwriting', at: ['crud', 'The problem is overwriting', -0.1] },
    { type: 'solved', text: 'Append only: recompute any balance', at: ['ledger', 'added up from the start', 0.9] },
    { type: 'point', text: 'Event log', at: ['es', 'append only', 0.2] },
    { type: 'objective', idx: 0, at: ['es', 'vEnd', 0.2] },
    { type: 'point', text: 'Replay', at: ['replay', 'stop at that moment', 0.5] },
    { type: 'point', text: 'Snapshot', at: ['snapshot', 'on recovery, continue from there', 0] },
    { type: 'warn', text: 'Result differs', at: ['determ', 'the balance no longer matches', 0.2] },
    { type: 'objective', idx: 1, at: ['determ', 'vEnd', 0.2] },
    { type: 'warn', text: 'Single point of failure', at: ['raft', 'it is a single point of failure', -0.1] },
    { type: 'point', text: 'Raft replication', at: ['raft', 'it counts as committed', 0.4] },
    { type: 'point', text: 'CQRS', at: ['cqrs', 'each builds its own view', 0.2] },
    { type: 'objective', idx: 2, at: ['cqrs', 'vEnd', 0.2] },
  ],
};

const Y = 1.2;                                   // 岛面高度
const READ = 0x3b4f72;                           // 只读侧岛屿的顶面颜色
const hexs = (c) => '#' + c.toString(16).padStart(6, '0');
const setP = (o, p) => { (o.g || o).position.set(p[0], p[1], p[2]); return o; };
const showS = (o, s) => { const g = o.g || o; g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; };
const colOf = (v) => (v < 0 ? PAL.amber : PAL.lime);
const sgn = (v) => (v < 0 ? `−${-v}` : `+${v}`);

// ───────── 本课道具 ─────────
/** 画布屏：draw(key, fn) 只在 key 变化时重绘 */
function screen(w, h, px = 110) {
  const t = canvasTex(Math.round(w * px), Math.round(h * px), () => {});
  const m = new THREE.MeshBasicMaterial({ map: t, toneMapped: false, transparent: true });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  let key = null;
  return { p, m, draw(k, fn) { if (k === key) return; key = k; const { c, x } = t.userData; x.clearRect(0, 0, c.width, c.height); fn(x, c.width, c.height); t.needsUpdate = true; } };
}
/** 事件卡：斜立的账本条目，序号 + 内容直接写在卡面上 */
function evCard(n, text, color, { w = 2.2, h = 1.6 } = {}) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  inner.rotation.x = -0.5; inner.position.set(0, 0.16, 0.35);
  const body = mesh(new RoundedBoxGeometry(w, h, 0.26, 3, 0.1), mat(0x2a2c5e, { rough: 0.4, clearcoat: 0.8 })); body.position.y = h / 2; inner.add(body);
  const s = screen(w - 0.16, h - 0.16, 130); s.p.position.set(0, h / 2, 0.14); inner.add(s.p);
  const em = glowMat(color, 1.4), bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, 0.3), em); bar.position.y = h; inner.add(bar);
  const foot = mesh(new RoundedBoxGeometry(w * 0.7, 0.2, 1.1, 2, 0.06), mat(0x1d1f3e, { rough: 0.5 })); foot.position.y = 0.1; g.add(foot);
  const o = {
    g, h,
    set(nn, tx, c = color) {
      s.draw(`${nn}|${tx}|${c}`, (x, W, H) => {
        x.fillStyle = '#11133a'; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillStyle = '#b9b6ea'; let ns = Math.round(H * 0.25); x.font = `700 ${ns}px ${MONO}`; const nw = x.measureText(nn).width; if (nw > W * 0.9) { ns = Math.floor(ns * W * 0.9 / nw); x.font = `700 ${ns}px ${MONO}`; } x.fillText(nn, W / 2, H * 0.2);
        let fs = Math.round(H * 0.5); x.font = `800 ${fs}px ${SANS}`; const mw = x.measureText(tx).width; if (mw > W * 0.9) { fs = Math.floor(fs * W * 0.9 / mw); x.font = `800 ${fs}px ${SANS}`; }
        x.fillStyle = hexs(c); x.fillText(tx, W / 2, H * 0.64);
      }); return o;
    },
    /** k：0 暗 → 1 亮；c：边条颜色 */
    lit(k = 1, c = color) { setGlow(em, c, 0.35 + 1.15 * k); if (c === PAL.red) s.m.color.setRGB(2.2, 0.75, 0.85); else s.m.color.setScalar(0.35 + 0.65 * clamp(k)); return o; },
    show(k) { showS({ g }, k); return o; },
  };
  o.set(n, text); return o;
}
/** 状态机：底座 + 旋转齿轮 + 发光核心（ch27） */
function machine(color = PAL.cyan, r = 1.5) {
  const g = new THREE.Group(), rot = new THREE.Group();
  const base = mesh(new RoundedBoxGeometry(r * 2.4, 1.0, r * 2.4, 3, 0.2), mat(0x24264d, { rough: 0.85, clearcoat: 0.05 })); base.position.y = 0.5; g.add(base);
  rot.position.y = 1.35; g.add(rot);
  const gm = mat(0x3a3d78, { rough: 0.75, clearcoat: 0.1 });
  rot.add(mesh(new THREE.CylinderGeometry(r, r, 0.5, 40), gm));
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, t = mesh(new THREE.BoxGeometry(0.42, 0.5, 0.42), gm); t.position.set(Math.cos(a) * (r + 0.15), 0, Math.sin(a) * (r + 0.15)); t.rotation.y = -a; rot.add(t); }
  const rm = glowMat(color, 1.8), rg = new THREE.Mesh(new THREE.TorusGeometry(r * 0.62, 0.07, 8, 48), rm); rg.rotation.x = Math.PI / 2; rg.position.y = 0.27; rot.add(rg);
  const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.32, 20, 14), glowMat(color, 1.6)); core.position.y = 0.55; rot.add(core);
  const o = { g, spin(a) { rot.rotation.y = a; return o; }, glow(c, k = 1.8) { setGlow(rm, c, k); setGlow(core.material, c, k * 0.9); return o; } };
  return o;
}
/** 命令方块（ch27 crate） */
function crate(color, s = 1) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(1.1 * s, 0.8 * s, 1.1 * s, 3, 0.12), m); b.position.y = 0.4 * s; const g = new THREE.Group(); g.add(b);
  const o = { g, show(k) { showS({ g }, k); return o; }, tint(c, ei = 0.25) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; return o; } }; return o;
}
/** 账本轨道：哑光底 + 两条光边 */
function rail(root, x0, x1, z, d = 2.6, color = PAL.cyan) {
  const w = x1 - x0, cx = (x0 + x1) / 2;
  const b = mesh(new RoundedBoxGeometry(w, 0.34, d, 3, 0.12), mat(0x23244a, { rough: 0.7, clearcoat: 0.2 })); b.position.set(cx, Y + 0.17, z); root.add(b);
  const m = glowMat(color, 1.2);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.06, 0.06), m); e.position.set(cx, Y + 0.36, z + s * (d / 2 - 0.08)); root.add(e); }
  return { b, color(c, k = 1.2) { setGlow(m, c, k); } };
}
const RT = Y + 0.34; // 轨道面
/** 播放头：跨在轨道上的光门（ch27） */
function playhead(root, d = 3.4, h = 3.0) {
  const g = new THREE.Group(); root.add(g); const m = glowMat(PAL.cyan, 1.6);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.13, h, 0.13), m); p.position.set(0, h / 2, s * d / 2); g.add(p); }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, d + 0.13), m); bar.position.y = h; g.add(bar);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(d, h), glowMat(PAL.cyan, 0.4, { opacity: 0.1, additive: true, side: THREE.DoubleSide })); sh.rotation.y = Math.PI / 2; sh.position.y = h / 2; g.add(sh);
  return { g, at(x, z = 0) { g.position.set(x, Y, z); }, show(v) { g.visible = v > 0.01; }, color(c) { setGlow(m, c, 1.6); } };
}
/** 快照水晶（ch27） */
function crystal(s = 1) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const b = mesh(new RoundedBoxGeometry(1.6 * s, 1.6 * s, 1.6 * s, 3, 0.25), new THREE.MeshPhysicalMaterial({ color: PAL.indigo, emissive: PAL.indigo, emissiveIntensity: 0.4, roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.85 }));
  b.position.y = 1.0 * s; inner.add(b); const h = halo(PAL.indigo, 3.6 * s, 0.4); h.position.y = 1.0 * s; inner.add(h);
  return { g, spin(a) { inner.rotation.y = a; }, show(k) { showS({ g }, k); } };
}
/** 哑光地台（lib 的 slab 大尺寸时会把月光反射成眩光，这里换哑光面） */
function pad(w, d, color, h = 0.25) {
  const g = new THREE.Group(), em = glowMat(color, 1.2);
  const b = mesh(new RoundedBoxGeometry(w, h, d, 3, 0.1), mat(0x23244a, { rough: 0.9, clearcoat: 0 })); b.position.y = h / 2; g.add(b);
  for (const [x, z, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(x, h + 0.02, z); g.add(e); }
  const o = { g, color(c, k = 1.2) { setGlow(em, c, k); return o; }, show(k) { showS({ g }, k); return o; } }; return o;
}
/** 放大镜（审计员，ch27） */
function magnifier() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 10, 32), glowMat(PAL.amber, 1.4)));
  g.add(new THREE.Mesh(new THREE.CircleGeometry(0.4, 24), new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.25, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false })));
  const h = mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.7, 8), mat(0x5a3b36)); h.position.set(0.42, -0.5, 0); h.rotation.z = 0.7; g.add(h);
  return g;
}
function auditor(root) { const b = place(root, bit({ color: PAL.amber, scale: 1.4 })); const m = magnifier(); m.position.set(0.72, 0.8, 0.4); m.scale.setScalar(0.9); b.g.children[0].add(m); return b; }
/** 竖立的牌子：立柱 + 画布屏 + 光边 */
function board(w, h, color = PAL.indigo, leg = 0.7) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) { const p = mesh(new THREE.CylinderGeometry(0.12, 0.15, leg + 0.3, 8), mat(0x9aa3c7, { metal: 0.5, rough: 0.4 })); p.position.set(s * w * 0.36, (leg + 0.3) / 2, 0); g.add(p); }
  const b = mesh(new RoundedBoxGeometry(w, h, 0.35, 3, 0.14), mat(0x24264d, { rough: 0.5, clearcoat: 0.5 })); b.position.y = leg + h / 2; g.add(b);
  const em = glowMat(color, 1.3), t = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, 0.38), em); t.position.y = leg + h; g.add(t);
  const s = screen(w - 0.24, h - 0.24, 110); s.p.position.set(0, leg + h / 2, 0.19); g.add(s.p);
  return { g, s, color(c, k = 1.3) { setGlow(em, c, k); }, show(k) { showS({ g }, k); } };
}
/** 余额表：三行账户。rows=[[名, 余额, 高亮 0..1, 高亮色]] */
function balanceTable(root, x, z) {
  const b = place(root, board(8.2, 5.4, PAL.indigo, 0.5), x, Y, z);
  const rowY = (i) => Y + 0.5 + 5.4 - 1.95 - i * 1.35; // 每行中心的世界高度
  return {
    b, rowY,
    draw(rows, title = 'Balance table') {
      const q = rows.map((r) => [r[0], r[1], Math.round(clamp(r[2] || 0) * 8), r[3] || PAL.lime]);
      b.s.draw(JSON.stringify(q) + title, (c, W, H) => {
        c.fillStyle = '#10123a'; c.fillRect(0, 0, W, H); c.textBaseline = 'middle';
        c.font = `700 ${H * 0.085}px ${SANS}`; c.fillStyle = '#a9a6d6'; c.textAlign = 'left'; c.fillText(title, W * 0.06, H * 0.12); c.textAlign = 'right'; c.fillText('Current balance', W * 0.94, H * 0.12);
        q.forEach(([n, v, k, col], i) => {
          const y = H * (0.2 + i * 0.262), h = H * 0.23;
          c.fillStyle = '#1c1f52'; c.beginPath(); c.roundRect(W * 0.04, y, W * 0.92, h, 14); c.fill();
          if (k) { c.globalAlpha = 0.45 * k / 8; c.fillStyle = hexs(col); c.fill(); c.globalAlpha = 1; }
          c.font = `700 ${h * 0.5}px ${SANS}`; c.fillStyle = '#f4f1ff'; c.textAlign = 'left'; c.fillText(n, W * 0.08, y + h / 2);
          c.font = `800 ${h * 0.62}px ${MONO}`; c.fillStyle = '#ffe7b0'; c.textAlign = 'right'; c.fillText(`$${v}`, W * 0.92, y + h / 2);
        });
      });
    },
  };
}
/** 印章（覆盖写）：章面朝 −z，从正前方盖下去 */
function stampProp(root) {
  const g = new THREE.Group(); root.add(g);
  g.add(mesh(new RoundedBoxGeometry(2.6, 1.3, 0.6, 3, 0.15), mat(0x8a3f4a, { rough: 0.5 })));
  const f = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.0, 0.08), glowMat(PAL.red, 1.2)); f.position.z = -0.32; g.add(f);
  const hd = mesh(new THREE.CylinderGeometry(0.26, 0.32, 1.5, 12), mat(0x5a3b36)); hd.rotation.x = Math.PI / 2; hd.position.z = 1.0; g.add(hd);
  const kn = mesh(new THREE.SphereGeometry(0.42, 18, 12), mat(0x5a3b36)); kn.position.z = 1.8; g.add(kn);
  return g;
}

// 全课同一本账：每条事件对账户 A 的增减（示意）。前四条就是「记账本」那一幕里的四条。
const DV = [10, -2, 3, -1, 4, -3, 2, -1, 6, -2, -1, 3];
const CUM = []; DV.reduce((a, v, i) => (CUM[i] = a + v), 0);
const GAP = 2.55, X0 = -GAP * 5.5, XE = (i) => X0 + i * GAP;
/** 账本大道：十二条事件排成一条路（replay / snapshot 共用，来自 ch27 replay） */
function roadWorld(K, seed) {
  const R = K.root;
  rail(R, X0 - 1.8, XE(11) + 1.8, 0, 3.0);
  for (let i = 0; i < 4; i++) place(R, island({ r: 5.2 + rnd(i + seed) * 1.4, seed: seed + i }), -18 + i * 12, -1.6 - rnd(i + 3) * 0.8, -7 - rnd(i + 7) * 2);
  for (let i = 0; i < 3; i++) place(R, island({ r: 3.4, seed: seed + 9 + i, deco: false }), -12.5 + i * 12.5, -0.35, 0);
  const cards = DV.map((v, i) => place(R, evCard(`#${i + 1}`, sgn(v), colOf(v)), XE(i), RT, 0));
  const head = playhead(R), bal = tag(R, '', 'warn', 0.8, 0, 0, 0, MONO);
  return { cards, head, bal };
}
/** 播放头停在第 h 条之后 */
const headX = (h) => XE(h) - GAP * 0.5;

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const R = K.root;
      place(R, island({ r: 14, seed: 14, tiles: true }), 7, 0, 0);
      rail(R, -3.5, 17.5, 1.5, 3.0);
      const cards = DV.slice(0, 8).map((v, i) => place(R, evCard(`#${i + 1}`, sgn(v), colOf(v)), -1.9 + i * GAP, RT, 1.5));
      const head = playhead(R);
      const sm = place(R, machine(PAL.cyan, 1.5), 2.2, Y, -5.4), st = place(R, silo({ r: 1.7, h: 3.8, color: PAL.lime }), 9.6, Y, -5.8);
      const bal = tag(R, '', 'warn', 0.8, 9.6, Y + 5.2, -5.8, MONO);
      for (let i = 0; i < 4; i++) place(R, island({ r: 3 + rnd(i) * 2, seed: 30 + i }), [-20, -10, 26, 34][i], -3 - rnd(i + 5) * 3, [-14, -26, -20, -4][i]);
      return { cards, head, sm, st, bal };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-5, 2, p), lerp(13, 10.5, p), lerp(31, 26, p)], [lerp(-0.4, 2.0, p), 2.4, 0], 36);
      K.fx.dof(0.52, 0.24, 2.2);
      const h = keys(lt, [[2.6, 0], [d - 2.2, 8]], (t) => t), n = Math.floor(h + 0.001);
      s.head.at(-1.9 + (h - 0.5) * GAP, 1.5);
      s.cards.forEach((c, i) => c.show(1).lit(i < n ? 1 : 0.35));
      s.sm.spin(lt * 1.4); s.st.fill(n ? CUM[n - 1] / 20 : 0.02);
      s.bal.set(n ? `Balance $${CUM[n - 1]}` : 'Balance $0').show(1);
    },
  },

  // ───────── 朴素做法：只存当前状态 ─────────
  naive: {
    mood: 'calm', stage: 'Naive way · Store only the balance',
    build(K) {
      const R = K.root;
      place(R, island({ r: 13, seed: 33, tiles: true }), 0, 0, 0);
      const tb = balanceTable(R, 0, -2.5);
      const u = place(R, bit({ color: PAL.cyan, scale: 1.4 })), uL = tag(R, 'Transfer: A pays C $2', 'info', 0.6);
      const pk = [0, 1].map(() => place(R, packet(PAL.cyan, 0.6)));
      const q = place(R, bit({ color: PAL.indigo, scale: 1.4 })), qL = tag(R, 'How much does A have?', 'name', 0.6);
      const b = beam([[6.4, Y + 1.8, 3.2], [5.6, Y + 4.4, 1.0], [3.2, tb.rowY(0), -2.1]], { color: PAL.indigo, r: 0.07, k: 1.3 }); R.add(b.g);
      const T = { row: K.say('one row per account', -0.2), tx: K.say('When a transfer comes in', -0.3), upd: K.say('to the new value', -0.5), fast: K.say('Queries are fast', -0.2), ok: K.say('Plenty of systems work this way', 0) };
      return { tb, u, uL, pk, q, qL, b, T };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3.5, 2.5, p), lerp(9.5, 8.5, p), lerp(22, 20, p)], [lerp(-0.3, 1.2, p), 3.4, 0], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      const up = lt > T.upd + 0.6, fl = pulse(lt, T.upd + 0.5, T.upd + 2.0, 0.25), ap = (i) => 0.5 * pulse(lt, T.row + i * 0.25, T.row + i * 0.25 + 0.9, 0.2), rd = pulse(lt, T.fast + 0.4, T.fast + 2.0, 0.2);
      s.tb.draw([['Account A', up ? 8 : 10, Math.max(fl, ap(0), rd), rd > 0.1 ? PAL.indigo : fl > 0.1 ? PAL.lime : PAL.cyan], ['Account B', 10, ap(1), PAL.cyan], ['Account C', up ? 12 : 10, Math.max(fl, ap(2)), fl > 0.1 ? PAL.lime : PAL.cyan]]);
      const k = P(lt, T.tx - 0.6, T.tx + 0.4), ux = lerp(-12, -6.8, eOut(k));
      s.u.at(ux, Y + (k < 1 ? hop((k * 3) % 1) * 0.4 : hop(P(lt, T.upd - 0.5, T.upd - 0.1)) * 0.6), 2.6).face(0.75).show(k > 0 ? 1 : 0);
      s.uL.g.position.set(ux, Y + 2.8, 2.6); s.uL.show(pulse(lt, T.tx, T.fast - 0.2, 0.3));
      s.pk.forEach((o, i) => { const kk = P(lt, T.upd - 0.3, T.upd + 0.6); o.at(arc([-6.3, Y + 1.6, 2.2], [-2.4, s.tb.rowY(i * 2), -2.0], eIO(kk), 1.6)).show(kk > 0 && kk < 1 ? 1 : 0); });
      const qk = P(lt, T.fast - 1.0, T.fast - 0.1), qx = lerp(12, 7.0, eOut(qk));
      s.q.at(qx, Y + (qk < 1 ? hop((qk * 3) % 1) * 0.4 : 0), 3.4).face(-0.75).show(qk > 0 ? 1 : 0);
      s.qL.set(lt > T.fast + 1.1 ? '$8, found in one lookup' : 'How much does A have?'); restyle(s.qL, lt > T.fast + 1.1 ? 'ok' : 'name'); s.qL.g.position.set(qx, Y + 2.8, 3.4); s.qL.show(inn(lt, T.fast - 0.2));
      s.b.flow(lt * 1.5).draw(eOut(P(lt, T.fast, T.fast + 0.5)));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.upd + 0.3), fadeOut(lt, d));
      H.card(1330, 300, 530, { tag: 'STORE THE STATE', title: 'Only the current state', lines: [['UPDATE balance = 8', H.COL.ink], ['✓ Fast queries   ✓ Simple', H.COL.lime]], color: H.COL.cyan, a, size: 24 });
      H.txt('Example balances', 1600, 880, { size: 20, color: H.COL.mute, align: 'right', a: inn(lt, 1) * fadeOut(lt, d) });
    },
  },

  // ───────── 首领：覆盖写（ch27 crud） ─────────
  crud: {
    mood: 'action', stage: 'Problem · Overwriting',
    build(K) {
      const R = K.root;
      place(R, island({ r: 13, seed: 33, top: 0x4a2f4e, tiles: true }), 0, 0, 0);
      const tb = balanceTable(R, 0, -2.5), st = stampProp(R);
      const aud = auditor(R);
      const old = tag(R, 'Old value $8', 'bad', 0.66, 0, 0, 0, MONO);
      const sh = place(R, burst({ color: PAL.amber, n: 26, size: 0.15, spread: 2.6, up: 1.8 }), 2.4, tb.rowY(0), -1.6);
      const slots = [0, 1, 2].map((i) => place(R, slab(2.4, 1.6, PAL.red, 0.2), -3.6 + i * 3.1, Y, 3.6));
      const qq = [0, 1, 2].map((i) => tag(R, '?', 'bad', 0.85, -3.6 + i * 3.1, Y + 1.0, 3.6));
      const L = { hist: tag(R, 'History: empty', 'bad', 0.58, -0.5, Y + 0.1, 5.4), q: tag(R, '', 'warn', 0.7) };
      const T = { aud: K.say('the auditor shows up', -0.6), over: K.say('the new value replaces the old one', 0.3), gone: K.say('the history is gone', -0.2), why: K.say('why is this balance', -0.2), last: K.say('what was it last month', -0.1), none: K.say('Nobody can answer', 0), rec: K.say('Reconciliation can only tell you', -0.2) };
      return { tb, st, aud, old, sh, slots, qq, L, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-3, 9, 22], [-1, 3.2, 0]], [T.over - 0.2, [2.5, 8.5, 19], [0.8, 4.7, -1]], [T.gone - 0.2, [2.5, 8.5, 19], [0.8, 4.7, -1]], [T.gone + 0.9, [-1.5, 10.5, 21.5], [0.2, 2.6, 0.6]], [d, [0.5, 10.5, 21.5], [0.8, 2.6, 0.6]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.26, 2.0);
      K.fx.mood(0xff2244, 0.2 + 0.35 * eOut(P(lt, T.aud, T.over)));
      const hit = T.over + 0.35, up = lt > hit, fl = pulse(lt, hit, hit + 1.4, 0.15);
      s.tb.draw([['Account A', up ? 11 : 8, fl, PAL.red], ['Account B', up ? 7 : 10, fl * 0.5, PAL.red], ['Account C', 12, 0]]);
      // 印章从正前方压上 A 行
      const ry = s.tb.rowY(0), z = lt < hit ? lerp(6, -1.7, eIn(P(lt, hit - 0.7, hit))) : lerp(-1.7, 6, eIO(P(lt, hit + 0.35, hit + 1.2)));
      s.st.position.set(2.4, ry + (lt < hit ? lerp(2, 0, P(lt, hit - 0.7, hit)) : lerp(0, 2.5, P(lt, hit + 0.35, hit + 1.2))), z); s.st.visible = lt > hit - 0.75 && lt < hit + 1.15;
      K.cam.shake(0.22 * pulse(lt, hit, hit + 0.5, 0.08));
      s.sh.play(P(lt, hit, hit + 1.3));
      // 旧值掉下来，碎掉
      const f = P(lt, hit + 0.2, hit + 1.7); s.old.g.position.set(2.4 + f * 1.4, ry - 1.0 - 3.4 * eIn(f), 0.4 + f * 2); s.old.show(f > 0 && f < 1 ? 1 - P(f, 0.8, 1) : 0);
      // 历史空位
      s.slots.forEach((g, i) => { g.show(eOut(P(lt, T.gone + 0.5 + i * 0.12, T.gone + 1.0 + i * 0.12))).color(PAL.red, 0.8 + 0.6 * Math.sin(lt * 4 + i) ** 2); });
      s.qq.forEach((q, i) => { q.g.position.y = Y + 1.1 + Math.sin(lt * 3 + i) * 0.12; q.show(inn(lt, T.last + 0.2 + i * 0.12)); });
      s.L.hist.show(inn(lt, T.gone + 0.9));
      const ak = P(lt, T.aud - 0.6, T.aud + 0.7), ax = lerp(-12, -7.2, eOut(ak));
      s.aud.at(ax, Y + (ak < 1 ? hop((ak * 3) % 1) * 0.35 : 0), 2.2).face(0.6).tint(PAL.amber, 0.35).show(ak > 0 ? 1 : 0);
      s.L.q.set(lt < T.last - 0.1 ? 'Why is it $11?' : 'And last month?'); s.L.q.g.position.set(ax + 0.6, Y + 3.2, 2.2); s.L.q.show(inn(lt, T.why));
    },
    hud(s, lt, d, H) {
      H.txt('Example balances', 1600, 880, { size: 20, color: H.COL.mute, align: 'right', a: inn(lt, 1) * fadeOut(lt, d) });
      const b = pulse(lt, s.T.over + 1.0, s.T.rec - 0.3, 0.3);
      H.card(1330, 620, 530, { tag: 'OVERWRITE', title: 'UPDATE balance = 11', lines: [['Old value gone, and its history too', H.COL.mute]], color: H.COL.red, a: b, size: 24 });
      const a = Math.min(inn(lt, s.T.rec), fadeOut(lt, d));
      H.card(1330, 620, 530, { tag: 'RECONCILIATION', title: 'It only finds a mismatch', lines: [['Cannot say which step went wrong', H.COL.mute], ['Cannot rebuild the history', H.COL.mute]], color: H.COL.red, a, size: 24 });
    },
  },

  // ───────── 新做：记账本，存变化 ─────────
  ledger: {
    mood: 'action', stage: 'Solution · The account book',
    build(K) {
      const R = K.root, G = 3.0, x = (i) => -4.5 + i * G;
      place(R, island({ r: 13, seed: 36, tiles: true }), 0, 0, 0);
      rail(R, -7, 7.6, 2, 3.0);
      const txt = [['#1 in', '+10', PAL.lime], ['#2 out', '−2', PAL.amber], ['#3 in', '+3', PAL.lime], ['#4 fixes #3', '−1', PAL.pink]];
      const cards = txt.map((t) => place(R, evCard(...t, { w: 2.5, h: 1.9 })));
      const st = place(R, silo({ r: 1.7, h: 3.4, color: PAL.lime }), 0, Y, -5);
      const bal = tag(R, '', 'warn', 0.95, 0, Y + 5.0, -5, MONO);
      const head = playhead(R, 3.4, 3.2), run = tag(R, '', 'info', 0.72, 0, 0, 0, MONO);
      const stamp = stampProp(R), shield = place(R, ring(1.9, { color: PAL.lime, w: 0.14, k: 1.8 }), x(2), RT + 0.04, 2);
      const puff = [0, 1, 2, 3].map((i) => place(R, burst({ color: txt[i][2], n: 12, size: 0.1, spread: 1.4, up: 1, seed: 60 + i }), x(i), RT + 0.3, 2.6));
      const only = place(R, evCard('Result only', '$11', PAL.red, { w: 3.0, h: 2.1 }), 0, RT, 2), slots = [0, 1, 2, 3].map((i) => place(R, pad(2.5, 1.9, PAL.cyan, 0.06), x(i), RT, 2)), spl = [0, 1, 2].map(() => place(R, packet(PAL.cyan, 0.6)));
      const L = { keep: tag(R, 'Old lines: no edits', 'ok', 0.6, x(2), Y + 4.2, 2), err: tag(R, 'Wrong entry', 'bad', 0.56, x(2), Y + 0.2, 4.4), fix: tag(R, 'Correction', 'ok', 0.56, x(3), Y + 0.2, 4.4), end: tag(R, 'Append at the end →', 'name', 0.56, 0, 0, 0) };
      const T = { turn: K.say('store the changes', 0), c: [K.say('ten dollars in', 0), K.say('two dollars out', 0), K.say('three dollars in', 0), K.say('Append a correction', 0.1)], app: K.say('append a line at the end', -0.3), sum: K.say('The current balance', 0), wrong: K.say('What if an entry is wrong', -0.1), no: K.say('Don\'t edit the old line', 0), both: K.say('The mistake and the fix', -0.2) };
      return { x, cards, only, slots, spl, st, bal, head, run, stamp, shield, puff, L, T };
    },
    update(s, lt, d, K) {
      const T = s.T, x = s.x;
      const cam = camK(lt, [[0, [-3.5, 9.5, 21], [-1, 2.6, 0]], [T.sum, [0, 9, 19.5], [0.4, 2.8, 0]], [T.wrong + 0.4, [2.5, 8.6, 18.5], [1.6, 2.6, 0.5]], [d, [3.5, 9, 19.5], [1.6, 2.6, 0.5]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.26, 2.0); K.fx.mood(0xff2244, 0.35 * (1 - P(lt, 0, T.app)));
      let b = 0; const vals = [10, -2, 3, -1];
      s.cards.forEach((c, i) => {
        const k = P(lt, T.c[i] - 0.5, T.c[i]); if (lt >= T.c[i]) b += vals[i];
        setP(c, [x(i), RT + 5 * (1 - eIn(k)), 2]); const err = i === 2 ? pulse(lt, T.wrong, d, 0.3) : 0;
        c.show(k > 0 ? Math.min(1, k * 4) : 0).lit(1, err > 0.3 ? PAL.red : undefined); s.puff[i].play(P(lt, T.c[i], T.c[i] + 0.7));
      });
      const ok = eIn(P(lt, T.turn, T.turn + 0.5)); s.only.show(1 - ok).lit(1, PAL.red);
      s.slots.forEach((o, i) => o.show(eBack(P(lt, T.turn + 0.7 + i * 0.2, T.turn + 1.2 + i * 0.2))).color(PAL.cyan, 0.8 + 0.5 * pulse(lt, T.app + i * 0.25, T.app + i * 0.25 + 0.8, 0.2)));
      s.spl.forEach((o, i) => { const k = P(lt, T.turn + 0.3, T.turn + 1.2 + i * 0.1); o.at(arc([0, RT + 1.2, 2], [x(i), RT + 0.4, 2], eIO(k), 1.8)).show(k > 0 && k < 1 ? 1 : 0); });
      const sw = P(lt, T.sum, T.sum + 2.0), hx = lerp(x(0) - 1.5, x(2) + 1.5, sw), n = [0, 1, 2].filter((i) => hx > x(i)).length;
      const so = pulse(lt, T.sum - 0.1, T.wrong - 0.2, 0.25);
      s.head.at(hx, 2); s.head.show(so); s.run.set(['0', '10', '10 − 2 = 8', '10 − 2 + 3 = 11'][n]); s.run.g.position.set(hx, Y + 4.0, 2); s.run.show(so);
      s.bal.set(`Balance $${b}`).show(inn(lt, T.c[0])); s.st.fill(b / 14).color(so > 0.3 && n === 3 ? PAL.amber : PAL.lime);
      // 印章想改旧行，被挡回
      const h = T.no + 0.35, sk = P(lt, h - 0.7, h), bk = P(lt, h, h + 0.8);
      s.stamp.position.set(x(2) + bk * 2.5, RT + 1.2 + lerp(2.5, 0.6, eIn(sk)) + hop(bk * 0.6) * 2, 2 + lerp(6, 2.0, eIn(sk)) + bk * 6); s.stamp.rotation.x = -bk * 1.2; s.stamp.visible = sk > 0 && bk < 1;
      s.shield.show(pulse(lt, h - 0.15, T.both + 0.6, 0.2)); s.shield.color(PAL.lime, 1.5 + 0.5 * Math.sin(lt * 8));
      s.L.keep.show(pulse(lt, h, T.both - 0.1, 0.25)); s.L.err.show(inn(lt, T.wrong)); s.L.fix.show(inn(lt, T.c[3] + 0.3));
      s.L.end.g.position.set(x(0) - 0.6, Y + 2.6, 2); s.L.end.show(pulse(lt, T.app, T.c[0] - 0.2, 0.25));
    },
    hud(s, lt, d, H) {
      H.txt('Example amounts', 1600, 880, { size: 20, color: H.COL.mute, align: 'right', a: inn(lt, 1) * fadeOut(lt, d) });
      const a = Math.min(inn(lt, s.T.both), fadeOut(lt, d));
      H.card(1330, 330, 530, { tag: 'APPEND ONLY', title: 'Store changes, get balance', lines: [['10 − 2 + 3 − 1 = 10', H.COL.amber], ['Every step stays on the books', H.COL.lime]], color: H.COL.lime, a, size: 24 });
    },
  },

  // ───────── 事件溯源全流程（ch27 es） ─────────
  es: {
    mood: 'action', stage: 'How · Event sourcing', portrait: { view: { w: 1120 } },
    build(K) {
      const R = K.root;
      place(R, island({ r: 17, seed: 36, tiles: true }), 0, 0, 0);
      rail(R, -14, -5, 2, 2.2, PAL.cyan); rail(R, 0.8, 15.6, 2, 3.0, PAL.lime);
      const sm = place(R, machine(PAL.cyan, 1.6), -2.4, Y, 2), st = place(R, silo({ r: 1.7, h: 3.2, color: PAL.lime }), 7.4, Y, -5);
      const L = { q: tag(R, 'Command queue, in order', 'name', 0.58, -9.5, Y + 0.2, 4.2), sm: tag(R, 'State machine', 'name', 0.6, -2.4, Y + 0.2, 4.8), ev: tag(R, 'Event log', 'name', 0.58, 2.2, Y + 0.2, 4.6), st: tag(R, '', 'warn', 0.72, 7.4, Y + 4.8, -5, MONO), rej: tag(R, '✕ Low balance: no event', 'bad', 0.62, -2.4, Y + 5.4, 2), stN: tag(R, 'State = result of events', 'ok', 0.58, 7.4, Y + 6.1, -5) };
      const T = { cmd: K.say('first it is treated as a command', -0.3), chk: K.say('The state machine checks them', 0), gen: K.say('it produces an event', -0.2), low: K.say('Not enough balance', 0), fact: K.say('An event is a fact', 0), app: K.say('append only', 0), state: K.say('State is the result', 0) };
      const cmds = [['A→C $1', T.chk + 0.2, [['A −1', 'A', -1], ['C +1', 'C', 1]]], ['B→A $5', T.gen + 0.3, [['B −5', 'B', -5], ['A +5', 'A', 5]]], ['C→B $50', T.low, []], ['A→B $2', T.fact + 0.4, [['A −2', 'A', -2], ['B +2', 'B', 2]]]];
      const C = cmds.map(([t, tp, evs], i) => ({ tp, evs, ok: evs.length > 0, enter: T.cmd - 0.9 + i * 0.35, box: place(R, crate(PAL.cyan, 1.2)), lb: tag(R, t, 'info', 0.52, 0, 0, 0, MONO) }));
      const E = []; C.forEach((c) => c.evs.forEach(([t, acc, dv], j) => E.push({ acc, dv, at: c.tp + 0.9 + j * 0.35, card: place(R, evCard(`#${E.length + 1}`, t, colOf(dv))) })));
      const pk = place(R, packet(PAL.lime, 0.5)), rb = place(R, burst({ color: PAL.red, n: 18, spread: 2, up: 2 }), -2.4, Y + 2.4, 2);
      return { sm, st, L, T, C, E, pk, rb };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-5, 11.5, 22], [-4, 1.8, 0.5]], [T.gen + 0.6, [-1, 12, 22], [0, 1.8, 0]], [T.fact + 1.0, [4, 12.5, 23], [3.2, 1.6, -0.6]], [d, [5, 12.5, 23], [3.8, 1.6, -0.6]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.26, 2.0);
      const busy = s.C.find((c) => lt > c.tp && lt < c.tp + 1.0);
      s.sm.spin(lt * 0.8 + 2.5 * s.C.reduce((a, c) => a + eIO(P(lt, c.tp, c.tp + 0.9)), 0)); s.sm.glow(busy ? (busy.ok ? PAL.lime : PAL.red) : PAL.cyan, busy ? 2.0 : 1.4);
      s.C.forEach((c, i) => {
        const ahead = s.C.filter((o, j) => j < i && lt > o.tp - 0.6 ? false : j < i).length, qx = -6.2 - ahead * 2.1;
        let x = lerp(-15, qx, eOut(P(lt, c.enter, c.enter + 0.8))), y = RT, sh = eBack(P(lt, c.enter, c.enter + 0.3));
        if (lt > c.tp - 0.6) { const k = P(lt, c.tp - 0.6, c.tp); x = lerp(-6.2, -2.4, eIO(k)); y = RT + hop(k) * 1.4 + eIO(k) * 1.9; }
        if (lt > c.tp) { sh = 1 - P(lt, c.tp, c.tp + 0.35); if (!c.ok) { const k = P(lt, c.tp + 0.5, c.tp + 1.5); x = lerp(-2.4, -5.4, k); y = Y + 2.2 + hop(k) * 1.8 - k * 1.6; sh = 1 - P(k, 0.7, 1); } }
        c.box.tint(!c.ok && lt > c.tp ? PAL.red : PAL.cyan, 0.3); setP(c.box, [x, y, 2]); c.box.show(lt < c.enter ? 0 : sh);
        c.lb.g.position.set(x, y + 1.5, 2); c.lb.show(lt > c.enter + 0.2 && sh > 0.6 && lt < c.tp - 0.1 ? 1 : 0);
      });
      const bad = s.C[2]; s.L.rej.show(pulse(lt, bad.tp + 0.2, bad.tp + 2.6, 0.25)); s.rb.play(P(lt, bad.tp + 0.3, bad.tp + 1.3));
      const bal = { A: 10, B: 10, C: 10 }; let fly = null;
      s.E.forEach((e, i) => {
        const x = 2.2 + i * 2.42, k = P(lt, e.at - 0.6, e.at), q = k < 1 ? arc([-2.4, Y + 2.2, 2], [x, RT, 2], eIO(k), 2.6) : [x, RT, 2];
        setP(e.card, q); e.card.show(k > 0 ? Math.min(1, 0.3 + k) : 0).lit(lt > T.state ? 0.7 + 0.3 * pulse(lt, T.state + i * 0.2, T.state + i * 0.2 + 0.5, 0.15) : 1);
        if (lt > e.at + 0.5) bal[e.acc] += e.dv;
        if (lt > e.at && lt < e.at + 0.5) fly = { from: [x, Y + 1.6, 1.6], k: P(lt, e.at, e.at + 0.5) };
        const t2 = T.state + i * 0.2; if (lt > t2 && lt < t2 + 0.5) fly = { from: [x, Y + 1.6, 1.6], k: P(lt, t2, t2 + 0.5) };
      });
      if (fly) s.pk.at(arc(fly.from, [7.4, Y + 3.2, -5], eIO(fly.k), 2)).show(1); else s.pk.show(0);
      s.L.st.set(`A $${bal.A} · B $${bal.B} · C $${bal.C}`).show(inn(lt, T.chk)); s.L.stN.show(inn(lt, T.state));
      s.L.q.show(1 - P(lt, T.fact, T.fact + 0.5)); s.L.sm.show(1); s.L.ev.show(inn(lt, T.gen)); s.st.color(lt > T.state ? PAL.amber : PAL.lime).fill(0.55);
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.fact), fadeOut(lt, d));
      H.card(1330, 660, 530, { tag: 'COMMAND vs EVENT', title: 'Intention vs. fact', lines: [['Command: may be rejected', H.COL.cyan], ['Event: happened, never modified', H.COL.lime]], color: H.COL.cyan, a, size: 24 });
      H.txt('Example balances', 1860, 880, { size: 20, color: H.COL.mute, align: 'right', a: inn(lt, 1) * fadeOut(lt, d) });
    },
  },

  // ───────── 重放（ch27 replay） ─────────
  replay: {
    mood: 'calm', stage: 'Use · Replay',
    build(K) {
      const R = K.root, w = roadWorld(K, 60);
      const m = [place(R, machine(PAL.indigo, 1.0)), place(R, machine(PAL.cyan, 1.0))], mL = [tag(R, 'Old version', 'name', 0.56), tag(R, 'New version', 'info', 0.56)];
      const mk = DV.map((_, i) => tag(R, i === 8 ? '✕' : '✓', i === 8 ? 'bad' : 'ok', 0.5, XE(i), Y + 2.7, 0));
      const L = { diff: tag(R, 'First difference: $18 vs. $17', 'bad', 0.66, XE(8), Y + 5.3, 0), bad5: tag(R, '#5 recorded wrong', 'bad', 0.64, XE(4), Y + 3.6, 0), stop: tag(R, 'That moment', 'ok', 0.6, headX(7), Y + 0.1, 2.6), v: tag(R, 'Event +4, record +3: mismatch', 'bad', 0.64, XE(4), Y + 6.2, 0) };
      const vch = place(R, evCard('External record', '+3', PAL.cyan, { w: 2.7, h: 1.9 }), XE(4), Y + 3, 0);
      const T = { q1: K.say('Want the balance at any moment', -0.3), go: K.say('Replay the events from the start', -0.2), stop: K.say('stop at that moment', 0.2), q2: K.say('Changed the code', -0.2), two: K.say('Let the old and new versions', -0.1), first: K.say('find the first difference', 0.2), bad: K.say('if an event was recorded wrong', -0.2), re: K.say('the replay is wrong too', 0), ext: K.say('reconcile with external records', -0.1) };
      return { w, m, mL, mk, L, vch, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [-5.5, 11, 22], [-5.5, 1.0, 0]], [T.go + 0.1, [-5.5, 11, 22], [-5.5, 1.0, 0]], [T.stop, [1, 11, 21], [0, 1.6, 0]], [T.two, [1, 14, 26], [0, 1.6, 0]], [T.first + 0.6, [6, 11, 21], [5, 2.0, 0]], [T.bad - 0.1, [6, 11, 21], [5, 2.0, 0]], [T.bad + 1.2, [0, 10, 18], [-0.6, 3.0, 0]], [d, [0.6, 10, 18], [-0.4, 3.0, 0]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.34, 1.8);
      const ver = lt > T.q2 && lt < T.bad - 0.1, aud = lt >= T.bad - 0.1;
      const h = aud ? keys(lt, [[T.bad, 3], [T.re + 0.6, 5]], (t) => t) : keys(lt, [[T.go, 0], [T.stop + 0.3, 7]], (t) => t), n = Math.floor(h + 0.01);
      w.head.at(headX(h)); w.head.show(ver ? 0 : lt > T.go - 0.6 ? 1 : 0); w.head.color(aud && n >= 5 ? PAL.red : PAL.cyan);
      w.bal.set(n ? `After #${n}: A = $${CUM[n - 1]}` : 'Start: A = $0'); w.bal.g.position.set(headX(h), Y + 4.0, 0); w.bal.show(ver || aud || lt < T.go - 0.4 ? 0 : 1);
      const k = eIO(P(lt, T.two + 0.4, T.first)), vx = lerp(XE(0) - 2, XE(8), k);
      w.cards.forEach((c, i) => { const bad = (ver && i === 8 && lt > T.first) || (aud && i === 4); c.show(1).lit(bad ? 1 : ver ? (vx > XE(i) ? 1 : 0.5) : i < n ? 1 : 0.25, bad ? PAL.red : undefined); });
      const ms = ver ? eBack(P(lt, T.two - 0.2, T.two + 0.3)) * (1 - P(lt, T.bad - 0.6, T.bad - 0.2)) : 0;
      s.m.forEach((m, i) => { const z = i ? 3.3 : -3.3; setP(m, [vx, Y - 0.1, z]); showS(m, ms); m.spin((i ? -1 : 1) * lt * 3); s.mL[i].g.position.set(vx, Y + (i ? 0.0 : 3.1), z + (i ? 1.6 : 0)); s.mL[i].show(ms > 0.5 ? 1 : 0); });
      s.mk.forEach((m, i) => m.show(ver && i <= 8 && (i < 8 ? vx > XE(i) + 0.3 : lt > T.first) ? 1 - P(lt, T.bad - 0.5, T.bad - 0.2) : 0));
      s.L.diff.show(ver ? pulse(lt, T.first + 0.2, T.bad - 0.1, 0.25) : 0);
      s.L.stop.show(pulse(lt, T.stop + 0.3, T.q2, 0.25));
      const vk = P(lt, T.ext, T.ext + 0.6); s.vch.g.position.y = lerp(Y + 8, Y + 3.0, eOut(vk)); s.vch.show(vk > 0 ? 1 : 0); s.L.v.show(inn(lt, T.ext + 0.7)); s.L.bad5.show(pulse(lt, T.bad + 0.5, T.ext + 0.2, 0.2));
    },
    hud(s, lt, d, H) {
      const T = s.T, o = fadeOut(lt, d);
      [['Balance at any moment?', 'Replay up to that moment', T.q1, T.q2 - 0.1, H.COL.lime], ['Code changed. Still right?', 'Same events, compared one by one', T.q2, T.bad - 0.3, H.COL.lime], ['Replayable ≠ correct', 'Wrong event in, wrong replay out', T.bad, d + 1, H.COL.amber]].forEach(([q, a, t0, t1, c], i) => H.card(1330, 730, 530, { tag: i < 2 ? 'AUDIT' : 'WATCH OUT', title: q, lines: [[a, c]], color: i < 2 ? H.COL.cyan : H.COL.amber, a: pulse(lt, t0, t1, 0.3) * o, size: 25 }));
      H.txt('Example values', 1300, 880, { size: 20, color: H.COL.mute, align: 'right', a: inn(lt, 1) * o });
    },
  },

  // ───────── 快照：状态 + 序号 ─────────
  snapshot: {
    mood: 'action', stage: 'How · Snapshots',
    build(K) {
      const R = K.root, w = roadWorld(K, 60);
      const cr = place(R, crystal(1.25), XE(7), Y + 0.2, -3.6);
      const lk = beam([[XE(7), Y + 2, -3.2], [XE(7) + 0.4, Y + 3.2, -1.6], [XE(7), Y + 1.6, 0]], { color: PAL.indigo, r: 0.07, k: 1.4 }); R.add(lk.g);
      const L = { sn: tag(R, '', 'name', 0.66, XE(7), Y + 4.9, -3.6, MONO), miss: tag(R, 'From #10: #9 is missed', 'bad', 0.6, XE(9) + 0.3, Y + 0.1, 2.9), dup: tag(R, 'From #8: #8 counts twice', 'bad', 0.6, XE(5) + 1.2, Y + 0.1, 2.9) };
      const T = { all: K.say('replaying from the start every time', -0.3), slow: K.say('too slow', 0), snap: K.say('take regular snapshots', -0.2), cont: K.say('on recovery, continue from there', -0.2), key: K.say('a snapshot must remember', -0.2), e8: K.say('up to event eight', 0), n9: K.say('continue from event nine', 0), miss: K.say('miss an event', -0.1), dup: K.say('count one twice', -0.1) };
      return { w, cr, lk, L, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [-6, 12, 23], [-6, 1.4, 0]], [T.slow + 0.6, [-4, 13, 24], [-3, 1.4, 0]], [T.snap + 0.6, [4, 11, 20], [4, 2, -0.6]], [T.key, [4.4, 10.5, 19], [5.2, 1.5, -0.6]], [d, [6.4, 11, 20.5], [6.4, 1.4, -0.4]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.34, 1.8);
      const ph = lt > T.snap, go = lt > T.cont, end = T.n9 + 1.9;
      const h = !ph ? keys(lt, [[T.all, 0], [T.slow + 0.9, 4]], (t) => t) : keys(lt, [[T.n9, 8], [end, 12]], (t) => t), n = Math.floor(h + 0.01);
      const err = lt > T.miss;
      w.head.at(headX(h)); w.head.show(err ? 0 : !ph ? 1 - P(lt, T.snap - 0.4, T.snap) : go ? 1 : 0); w.head.color(PAL.cyan);
      w.bal.set(!ph ? (lt > T.slow - 0.1 ? 'Many more…' : n ? `After #${n}: A = $${CUM[n - 1]}` : 'Start: A = $0') : n === 8 ? 'From snapshot: A = $12' : `After #${n}: A = $${CUM[n - 1]}`); w.bal.g.position.set(headX(h) + (ph ? lerp(1.2, -2.2, P(h, 8, 12)) : 0), Y + 4.0, 0); w.bal.show(err ? 0 : !ph ? 1 - P(lt, T.snap - 0.4, T.snap) : inn(lt, T.cont));
      w.cards.forEach((c, i) => {
        const e8 = i === 7 && lt > T.key ? pulse(lt, T.e8 - 0.2, T.n9 + 0.4, 0.2) : 0, red = (i === 8 && lt > T.miss) || (i === 7 && lt > T.dup);
        c.show(1).lit(red ? 1 : err ? 0.3 : !ph ? (i < n ? 1 : 0.35) : i < 8 ? 0.12 + 0.88 * e8 : i < n ? 1 : 0.5, red ? PAL.red : e8 > 0.2 ? PAL.indigo : undefined);
        c.g.position.y = RT + (red ? Math.abs(Math.sin(lt * 5)) * 0.25 : 0);
      });
      s.cr.show(ph ? eBack(P(lt, T.snap, T.snap + 0.6)) : 0); s.cr.spin(lt * 0.6);
      s.lk.flow(lt).draw(lt > T.e8 - 0.3 ? eOut(P(lt, T.e8 - 0.3, T.e8 + 0.4)) : 0);
      s.L.sn.set(lt > T.key ? 'Snapshot: A = $12, up to #8' : 'Snapshot: A = $12').show(ph ? inn(lt, T.snap + 0.4) : 0);
      s.L.miss.show(inn(lt, T.miss, 0.3)); s.L.dup.show(inn(lt, T.dup, 0.3));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.key), fadeOut(lt, d));
      H.card(1330, 730, 530, { tag: 'SNAPSHOT', title: 'Save state + position', lines: [['Snapshot at #8 → resume from #9', H.COL.lime], ['If lost, recompute from the start', H.COL.mute]], color: H.COL.indigo, a, size: 24 });
      H.txt('Example values', 1300, 880, { size: 20, color: H.COL.mute, align: 'right', a: inn(lt, 1) * fadeOut(lt, d) });
    },
  },

  // ───────── 确定性（ch28 chaos / seq 的两台机器对照，换成汇率的例子） ─────────
  determ: {
    mood: 'action', stage: 'Condition · Be deterministic',
    build(K) {
      const R = K.root;
      const M = [-11, 11].map((x, i) => { place(R, island({ r: 5.4, seed: 51 + i, tiles: true, deco: false }), x, 0, -1); return place(R, machine(PAL.cyan, 1.9), x, Y, -1); });
      place(R, island({ r: 6.6, seed: 57, deco: false, tiles: true }), 0, 0, 8);
      place(R, island({ r: 4.6, seed: 58, top: 0x5a3f6e, deco: false }), 0, -0.4, -9);
      rail(R, -4.6, 4.6, 8, 3.0);
      const cards = [['#41', '+$10', PAL.lime], ['#42', '+€10', PAL.lime], ['#43', '−$2', PAL.amber]].map((c, i) => place(R, evCard(...c, { w: 2.5, h: 1.8 }), -2.9 + i * 2.9, RT, 8));
      const rb = place(R, board(5.2, 3.0, PAL.pink, 1.6), 0, Y - 0.4, -9);
      const path = M.map((m, i) => { const s = i ? 1 : -1; const b = beam([[s * 4.6, Y + 1.0, 7.4], [s * 7.6, Y + 2.6, 5], [s * 10, Y + 2.2, 1.6]], { color: PAL.cyan, r: 0.07, k: 1.3 }); R.add(b.g); return b; });
      const ask = M.map((m, i) => { const s = i ? 1 : -1; const b = beam([[s * 9.6, Y + 2.6, -2], [s * 6, Y + 5.2, -6], [s * 2.6, Y + 3.2, -8.6]], { color: PAL.pink, r: 0.08, k: 1.5 }); R.add(b.g); return b; });
      const pk = [0, 1].map(() => [0, 1, 2].map((j) => place(R, packet([PAL.lime, PAL.lime, PAL.amber][j], 0.55))));
      const fx = place(R, packet(PAL.pink, 0.7));
      const L = { n: [tag(R, 'First run', 'name', 0.64, -11, Y + 0.1, 3.0), tag(R, 'Replay next month', 'name', 0.64, 11, Y + 0.1, 3.0)], r: [tag(R, '', 'warn', 0.9, -11, Y + 4.6, -1, MONO), tag(R, '', 'warn', 0.9, 11, Y + 4.6, -1, MONO)], eq: tag(R, '', 'ok', 1.5, 0, Y + 2.5, 0), eqL: tag(R, '', 'ok', 0.62, 0, Y + 0.6, 0.6), t: tag(R, '✕ Read the clock', 'bad', 0.58, -5.6, Y + 6.4, -9), rn: tag(R, '✕ Random numbers', 'bad', 0.58, 5.6, Y + 6.4, -9), list: tag(R, 'Same events, same order', 'info', 0.58, 0, Y + 0.1, 10.8) };
      const T = { same: K.say('The same ordered input', -0.2), res: K.say('gives the same result', 0.2), ask: K.say('look up the current exchange rate', -0.3), next: K.say('Replay it next month', -0.2), bad: K.say('the balance no longer matches', 0), also: K.say('Reading the clock', -0.2), rnd: K.say('using random numbers', -0.1), fix: K.say('write the rate into the event', -0.3), read: K.say('on replay, only read the record', 0), ord: K.say('As for ordering', 0) };
      return { M, cards, rb, path, ask, pk, fx, L, T };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L;
      const cam = camK(lt, [[0, [-2, 16, 31], [0, 1.8, 0.5]], [T.ask, [-3, 14.5, 28], [-1, 2.4, -1]], [T.also, [2, 14.5, 28], [1, 2.4, -1]], [T.fix + 0.4, [0, 13.5, 27], [0, 2.2, 0.5]], [d, [0, 15, 30], [0, 1.8, 0.8]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.3, 1.8);
      const isBad = lt > T.bad && lt < T.read + 1.6; K.fx.mood(0xff2244, 0.3 * pulse(lt, T.bad, T.fix + 0.5, 0.5)); K.cam.shake(0.16 * pulse(lt, T.bad, T.bad + 0.6, 0.1));
      // 三轮处理：确定性的样子 → 读实时汇率 → 固化之后
      const runs = [[T.same, T.same], [T.ask + 0.2, T.next + 0.3], [T.read, T.read]];
      s.pk.forEach((row, m) => row.forEach((p, j) => {
        let on = null; runs.forEach((r) => { const t0 = r[m] + j * 0.3, k = P(lt, t0, t0 + 0.9); if (k > 0 && k < 1) on = k; });
        if (on == null) { p.show(0); return; } const q = s.path[m].at(eIO(on)); p.at([q.x, q.y, q.z]).show(1);
      }));
      const busy = (m) => Math.max(...runs.map((r) => pulse(lt, r[m] + 0.6, r[m] + 1.8, 0.2)));
      s.M.forEach((m, i) => { m.spin((i ? -1 : 1) * (lt * 0.6 + 3 * runs.reduce((a, r) => a + eIO(P(lt, r[i] + 0.6, r[i] + 1.8)), 0))); m.glow(isBad && i ? PAL.red : lt > T.read + 1.6 || lt < T.ask ? PAL.lime : PAL.cyan, 1.4 + 0.6 * busy(i)); });
      s.path.forEach((b) => b.flow(lt * 0.8).draw(eOut(P(lt, 0.5, 1.6))));
      // 汇率牌
      const jan = lt < T.next + 0.1, fl = pulse(lt, T.next, T.next + 0.8, 0.2), fixed = lt > T.fix + 1.0;
      s.rb.s.draw(jan ? 'a' : 'b', (c, W, H) => { c.fillStyle = '#2a1038'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffd6f1'; c.font = `700 ${H * 0.2}px ${SANS}`; c.fillText(jan ? 'Original rate' : 'Rate next month', W / 2, H * 0.22); c.font = `800 ${H * 0.34}px ${MONO}`; c.fillStyle = '#ffffff'; c.fillText(jan ? '€1 = $1.1' : '€1 = $1.2', W / 2, H * 0.64); });
      const ra = inn(lt, T.ask - 0.4); s.rb.show(ra); s.rb.color(PAL.pink, 1.2 + 1.4 * fl);
      const off = 1 - P(lt, T.read - 0.4, T.read + 0.2);
      s.ask[0].flow(lt * 1.4).draw(eOut(P(lt, T.ask, T.ask + 0.7))).alpha(off); s.ask[1].flow(lt * 1.4).draw(eOut(P(lt, T.next + 0.2, T.next + 0.9))).alpha(lt > T.next + 0.2 ? off : 0); s.ask[1].color(lt > T.bad ? PAL.red : PAL.pink);
      // 汇率写进事件 #42
      const fk = P(lt, T.fix, T.fix + 1.0); s.fx.at(arc([0, Y + 3, -8.6], [0, RT + 1.2, 8], eIO(fk), 3)).show(fk > 0 && fk < 1 ? 1 : 0);
      s.cards[1].set('#42', fixed ? '€10×1.1' : '+€10', fixed ? PAL.pink : PAL.lime);
      s.cards.forEach((c, i) => c.show(1 + (i === 1 ? 0.25 * pulse(lt, T.fix + 0.9, T.fix + 2.2, 0.25) : 0)).lit(lt > T.ord ? 0.6 + 0.4 * pulse(lt, T.ord + i * 0.35, T.ord + i * 0.35 + 0.7, 0.2) : 1, i === 1 && fixed ? PAL.pink : undefined));
      // 结果牌
      const r0 = lt > T.ask + 1.9 ? '$19' : null, r1 = lt > T.read + 1.6 ? '$19' : lt > T.bad ? '$20' : null;
      const demo = lt > T.res && lt < T.ask - 0.2;
      L.r[0].set(r0 ? `A = ${r0}` : 'Result ✓'); L.r[1].set(r1 ? `A = ${r1}` : 'Result ✓'); restyle(L.r[0], lt > T.read + 1.6 || demo ? 'ok' : 'warn'); restyle(L.r[1], isBad ? 'bad' : lt > T.read + 1.6 || demo ? 'ok' : 'warn');
      L.r[0].show(demo ? pulse(lt, T.res, T.ask - 0.2, 0.25) : r0 ? inn(lt, T.ask + 1.9) : 0); L.r[1].show(demo ? pulse(lt, T.res, T.ask - 0.2, 0.25) : r1 ? (lt > T.read && lt < T.read + 1.6 ? 1 - busy(1) * 0.6 : inn(lt, T.bad)) : 0);
      const good = lt > T.read + 1.6; L.eq.set(isBad ? '≠' : '='); restyle(L.eq, isBad ? 'bad' : 'ok'); L.eqL.set(isBad ? 'Replay mismatch' : 'Same result'); restyle(L.eqL, isBad ? 'bad' : 'ok');
      const ea = demo ? pulse(lt, T.res, T.ask - 0.2, 0.25) : isBad ? pulse(lt, T.bad, T.fix, 0.25) : good ? inn(lt, T.read + 1.6) : 0; L.eq.show(ea); L.eqL.show(ea);
      L.t.show(pulse(lt, T.also, T.fix, 0.25)); L.rn.show(pulse(lt, T.rnd, T.fix, 0.25)); L.n.forEach((l) => l.show(1)); L.list.show(1);
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.fix + 0.8), fadeOut(lt, d));
      H.card(1356, 690, 504, { tag: 'DETERMINISTIC', title: 'Outside input → a fact', lines: [['Time, random, rate → into event', H.COL.lime]], color: H.COL.lime, a, size: 24 });
      H.txt('Example rates and balances', 1860, 880, { size: 20, color: H.COL.mute, align: 'right', a: inn(lt, 1) * fadeOut(lt, d) });
    },
  },

  // ───────── 保住事件：Raft（ch27 raft） ─────────
  raft: {
    mood: 'action', stage: 'How · Replicate the events',
    build(K) {
      const R = K.root, pos = [[0, 0, 0], [-14, -0.4, -7], [14, -0.4, -7]];
      place(R, island({ r: 8.2, seed: 40, tiles: true }), 0, 0, 0);
      const fi = [1, 2].map((i) => { const g = new THREE.Group(); place(R, g, ...pos[i]); g.add(island({ r: 5.4, seed: 40 + i, top: READ }).g); return g; });
      const N = pos.map(([x, y, z], i) => {
        const tw = place(R, tower({ w: 2.6, d: 2.6, h: i ? 4.6 : 5.2, color: [0x3a3f7a, 0x463a7e, 0x33437e][i], seed: 81 + i }), x - (i ? 1.2 : 0), Y + y, z - (i ? 0.8 : 1.4));
        // 事件日志：一叠账页
        const log = Array.from({ length: 6 }, (_, k) => { const g = new THREE.Group(), v = DV[k]; const b = mesh(new RoundedBoxGeometry(2.2, 0.3, 1.5, 2, 0.08), mat(0x2a2c5e, { rough: 0.85, clearcoat: 0 })); b.position.y = 0.15; g.add(b); const em = glowMat(colOf(v), 1.3); const e = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.1, 1.54), em); e.position.y = 0.16; g.add(e); place(R, g, x + (i ? 2.4 : 0), Y + y + k * 0.4, z + (i ? 1.4 : 2.9)); return { g, em, c: colOf(v) }; });
        return { tw, log, x, y: Y + y, z, lx: x + (i ? 2.4 : 0), lz: z + (i ? 1.4 : 2.9) };
      });
      const st = place(R, silo({ r: 1.2, h: 2.4, color: PAL.lime }), -4.6, Y, 1.6), cr = place(R, crystal(1.1), 4.6, Y, 1.6);
      const rb = [-1, 1].map((s) => { const b = beam([[s * 1.1, Y + 1.6, 2.9], [s * 2.8, Y + 3.4, 2.4], [s * 4.4, Y + 2.0, 1.7]], { color: PAL.amber, r: 0.08, k: 1.5 }); R.add(b.g); return b; });
      const rep = [beam([[0, Y + 2.6, 2.9], [-6, Y + 6.4, -0.6], [-11.6, Y + 2.2, -5.6]], { color: PAL.amber, r: 0.07, k: 1.4 }), beam([[0, Y + 2.6, 2.9], [8, Y + 6.4, -0.6], [16.4, Y + 2.2, -5.6]], { color: PAL.amber, r: 0.07, k: 1.4 }), beam([[-11.6, Y + 2.2, -5.6], [2, Y + 8.2, -9], [16.4, Y + 2.2, -5.6]], { color: PAL.amber, r: 0.07, k: 1.4 })]; rep.forEach((b) => R.add(b.g));
      const pk = Array.from({ length: 4 }, () => place(R, packet(PAL.amber, 0.5)));
      const cw = new THREE.Group(); R.add(cw); cw.add(mesh(new THREE.ConeGeometry(0.6, 0.9, 5), glowMat(PAL.amber, 1.7)));
      const boom = place(R, burst({ color: PAL.red, n: 26, spread: 3, up: 3 }), 0, Y + 4, 0);
      const L = { st: tag(R, 'State', 'ok', 0.6, -4.6, Y + 3.5, 1.6), cr: tag(R, 'Snapshot', 'name', 0.6, 4.6, Y + 3.5, 1.6), log: tag(R, 'Event list', 'warn', 0.62, 0, Y + 0.1, 4.6), sp: tag(R, '', 'bad', 0.7, 0, Y + 7.2, -1), n: [tag(R, 'Leader', 'warn', 0.58, 0, Y + 8.4, -1), tag(R, 'Follower', 'name', 0.58, -14, Y - 0.4, -3), tag(R, 'Follower', 'name', 0.58, 14, Y - 0.4, -3)], com: tag(R, '', 'ok', 0.72, 0, Y + 9.6, -6), two: tag(R, 'Two leaders? → Lesson 16', 'info', 0.58, 0, Y + 8.0, -8) };
      const T = { rb: K.say('can both be rebuilt from events', -0.5), lose: K.say('State and snapshots', -0.1), only: K.say('The one thing to protect', -0.1), sp: K.say('it is a single point of failure', -0.1), raft: K.say('use Raft to replicate it', -0.1), com: K.say('Once a majority has written', 0.2), down: K.say('If the leader crashes', 0), take: K.say('a follower takes over', 0), ok: K.say('the ledger is still there', 0), two: K.say('How do we avoid two leaders', 0) };
      return { N, fi, st, cr, rb, rep, pk, cw, boom, L, T };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L, N = s.N;
      const cam = camK(lt, [[0, [3, 10, 20], [0, 2.8, 0.6]], [T.only + 0.4, [2, 8.5, 17], [0, 2.8, 0.6]], [T.sp + 0.3, [2, 9, 18], [0, 3.4, 0]], [T.raft + 1.2, [0, 16.5, 28], [0, 2.8, -2.6]], [d, [-1.5, 16, 27.5], [-0.5, 2.8, -2.6]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.32, 1.8);
      // 状态、快照消失，再由事件重建
      const gone = P(lt, T.lose, T.lose + 0.6), back = P(lt, T.rb + 0.5, T.rb + 1.3), sv = 1 - eIn(gone) + eBack(back);
      showS(s.st, clamp(sv, 0, 1.2)); s.cr.show(clamp(sv, 0, 1.2)); s.cr.spin(lt * 0.6); s.st.fill(0.6 * (gone < 1 ? 1 : back));
      s.rb.forEach((b) => b.flow(lt * 1.4).draw(lt > T.rb - 0.2 && lt < T.only ? eOut(P(lt, T.rb - 0.2, T.rb + 0.5)) : 0));
      const la = 1 - P(lt, T.raft - 0.3, T.raft + 0.2); L.st.set(lt > T.rb + 1 ? 'State · can be rebuilt' : 'State').show(la); L.cr.set(lt > T.rb + 1 ? 'Snapshot · can be rebuilt' : 'Snapshot').show(la);
      L.log.set(lt > T.only ? 'Event list · must be kept' : 'Event list').show(la);
      const spot = pulse(lt, T.only, T.raft, 0.3), lone = pulse(lt, T.sp, T.raft + 0.3, 0.3), dead = lt > T.down ? eOut(P(lt, T.down, T.down + 0.4)) : 0;
      // 各节点的日志页数：领导者 5 → 6；左跟随者先写下第 6 条，右跟随者稍后
      const fk = eBack(P(lt, T.raft - 0.2, T.raft + 0.7)), cnt = [lt > T.com - 0.8 ? 6 : 5, lt > T.com ? 6 : Math.floor(5.01 * P(lt, T.raft + 0.6, T.com - 0.9)), lt > T.take + 1.6 ? 6 : Math.floor(5.01 * P(lt, T.raft + 0.8, T.com - 0.7))];
      N.forEach((n, i) => {
        n.log.forEach((p, k) => { showS(p.g, k < cnt[i] && (i === 0 || fk > 0.5) ? 1 : 0); setGlow(p.em, i === 0 && (lone > 0.2 || dead) ? PAL.red : p.c, (i === 0 && dead ? 0.5 : 1.1) + (i === 0 ? 0.9 * spot * Math.sin(lt * 5) ** 2 : 0) + (k === 5 ? 1.2 * pulse(lt, T.com, T.com + 1.4, 0.2) : 0)); });
        n.tw.blink(lt + i * 0.3); if (i) { n.tw.g.visible = fk > 0.02; n.tw.g.scale.set(1, Math.max(0.01, fk), 1); } else n.tw.hot(Math.max(0.7 * lone, dead)).load(1 - 0.9 * dead);
      });
      s.fi.forEach((g) => { g.visible = fk > 0.02; g.position.y = lerp(-9, -0.4, clamp(fk)); });
      s.rep[0].flow(lt).draw(lt > T.raft && !dead ? eOut(P(lt, T.raft + 0.3, T.raft + 1.0)) : 0); s.rep[1].flow(lt).draw(lt > T.raft && !dead ? eOut(P(lt, T.raft + 0.5, T.raft + 1.2)) : 0); s.rep[2].flow(lt).draw(lt > T.take + 0.6 ? eOut(P(lt, T.take + 0.6, T.take + 1.3)) : 0);
      s.pk.forEach((p, i) => { const dn = lt > T.down; const bm = dn ? s.rep[2] : s.rep[i % 2], t0 = dn ? T.take + 0.9 + i * 0.7 : i < 2 ? T.raft + 0.9 : T.com - 0.8, k = P(lt, t0, t0 + 0.8), q = bm.at(eIO(k)); p.at([q.x, q.y, q.z]).show(k > 0 && k < 1 && !(dn && lt < T.take) ? 1 : 0); });
      L.sp.set(lt > T.down ? '✕ Crashed' : 'One copy = one point of failure'); L.sp.show(Math.max(lone, lt > T.down ? inn(lt, T.down + 0.1) : 0));
      s.boom.play(P(lt, T.down, T.down + 1.1)); K.cam.shake(0.18 * pulse(lt, T.down, T.down + 0.6, 0.1));
      const ck = P(lt, T.take, T.take + 0.9), cp = arc([0, Y + 7.5, -1.4], [-15.2, Y + 6.8, -7.8], eIO(ck), 4); s.cw.position.set(...cp); s.cw.rotation.y = lt; showS(s.cw, lt > T.raft ? eBack(P(lt, T.raft, T.raft + 0.5)) : 0);
      L.n[0].show(lt > T.raft && lt < T.down ? inn(lt, T.raft) : 0); L.n[1].set(ck >= 1 ? 'New leader' : 'Follower'); restyle(L.n[1], ck >= 1 ? 'warn' : 'name'); L.n[1].show(fk > 0.5 ? 1 : 0); L.n[2].show(fk > 0.5 ? 1 : 0);
      L.com.set(lt > T.ok ? 'Majority alive, ledger safe' : '2 of 3 written → committed'); L.com.show(Math.max(pulse(lt, T.com, T.down + 0.2, 0.25), pulse(lt, T.ok, T.two, 0.25)));
      L.two.show(inn(lt, T.two));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      const a = pulse(lt, T.only, T.sp - 0.05, 0.3);
      H.card(1330, 200, 530, { tag: 'SOURCE OF TRUTH', title: 'One authoritative record', lines: [['Everything else is derived from it', H.COL.mute]], color: H.COL.amber, a, size: 24 });
      const b = Math.min(inn(lt, T.com + 0.4), fadeOut(lt, d));
      H.card(1330, 720, 530, { tag: 'RAFT · CONSENSUS', title: 'Committed, in one order', lines: [['Commit = saved on a majority', H.COL.mute]], color: H.COL.amber, a: b, size: 24 });
    },
  },

  // ───────── 新做：读写分离（CQRS） ─────────
  cqrs: {
    mood: 'action', stage: 'How · Separate reads and writes',
    build(K) {
      const R = K.root, EX = (i) => -7.4 + i * 2.55;
      place(R, island({ r: 12, seed: 70, tiles: true }), -4.5, 0, 5);
      const sm = place(R, machine(PAL.lime, 1.5), -12.2, Y, 5); rail(R, -9.2, 5.2, 5, 3.0, PAL.lime);
      const cards = DV.slice(0, 5).map((v, i) => place(R, evCard(`#${i + 1}`, sgn(v), colOf(v)), EX(i), RT, 5));
      const cmd = [0, 1].map(() => place(R, crate(PAL.cyan, 1.1)));
      const RX = [-8, 4, 16], names = ['Current balance', 'Statement', 'Totals by type'], cols = [PAL.cyan, PAL.indigo, PAL.pink];
      const rd = RX.map((x, i) => { const g = new THREE.Group(); place(R, g, x, -0.3, -8.6); g.add(island({ r: 5.4, seed: 72 + i, top: READ, deco: false }).g); const m = machine(cols[i], 0.85); m.g.position.set(-3.6, Y, 2.2); g.add(m.g); const b = board(7.2, 4.8, cols[i], 0.4); b.g.position.set(0.4, Y, -0.8); g.add(b.g); return { g, m, b }; });
      const bm = RX.map((x, i) => { const b = beam([[EX(2) + i * 1.6, Y + 1.6, 4.4], [lerp(EX(2), x, 0.6), Y + 2.4, 0], [x - 3.6, Y + 1.7, -6.2]], { color: cols[i], r: 0.07, k: 1.3 }); R.add(b.g); return b; });
      const pk = RX.map((_, i) => [0, 1, 2].map(() => place(R, packet(cols[i], 0.45))));
      const us = RX.map((x, i) => place(R, bit({ color: cols[i], scale: 1.5 })));
      const L = { w: tag(R, 'Write: append only', 'ok', 0.64, -11.0, Y + 0.1, 8.2), ev: tag(R, 'Event list', 'warn', 0.58, -2.2, Y + 0.1, 7.6), no: tag(R, 'Statement? Scan them all…', 'bad', 0.62, 0, Y + 3.4, 5), r: names.map((n, i) => tag(R, 'Read-only · ' + n, i === 2 ? 'ext' : 'name', 0.56, RX[i] + 0.4, Y - 0.3, -3.6)) };
      const T = { bad: K.say('but poor for querying', -0.2), sp: K.say('So separate reads from writes', 0), wr: K.say('The write side', -0.1), rd: K.say('the read side', -0.1), sub: K.say('subscribe to the same event list', -0.1), self: K.say('each builds its own view', 0), a: K.say('One answers the current balance', 0), b: K.say('One answers the statement history', 0), nw: K.say('Add another read-only state machine', -0.2), re: K.say('replay the events through it', -0.1) };
      return { sm, cards, cmd, rd, bm, pk, us, L, T, EX, RX };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L;
      const cam = camK(lt, [[0, [-4, 9.5, 23], [-3.5, 2, 3]], [T.sp, [-5, 10.5, 24], [-4, 2, 3]], [T.rd + 0.6, [-1.5, 13.5, 25.5], [-1.2, 2.4, -1]], [T.nw - 0.2, [-0.5, 13.5, 25.5], [-0.4, 2.4, -1]], [T.nw + 1.0, [4, 15.5, 31], [3.8, 2.2, -1]], [d, [4.5, 15.5, 31], [4, 2.2, -1]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.32, 1.8);
      // 写侧：命令 → 状态机 → 追加
      const tw = [T.wr + 0.5, T.self + 0.3];
      const app = tw.map((t) => t + 1.0); let busy = 0;
      s.cmd.forEach((c, i) => { const k = P(lt, tw[i] - 0.9, tw[i]); setP(c, arc([-19, Y + 1, 7.5], [-12.2, Y + 2.2, 5], eIO(k), 2)); c.show(k > 0 && k < 1 ? 1 : 0); busy = Math.max(busy, pulse(lt, tw[i], tw[i] + 1.0, 0.15)); });
      s.sm.spin(lt * 0.8 + 2 * tw.reduce((a, t) => a + eIO(P(lt, t, t + 1)), 0)); s.sm.glow(PAL.lime, 1.3 + busy);
      const sc = pulse(lt, T.bad, T.sp + 0.2, 0.25), scan = P(lt, T.bad, T.sp + 0.2) * 3;
      s.cards.forEach((c, i) => { const k = i < 3 ? 1 : P(lt, app[i - 3] - 0.6, app[i - 3]); setP(c, k < 1 ? arc([-12.2, Y + 2.2, 5], [s.EX(i), RT, 5], eIO(k), 2.6) : [s.EX(i), RT, 5]); c.show(k > 0 ? Math.min(1, k + 0.3) : 0); const hot = sc > 0.2 && Math.floor(scan) === i; c.lit(hot ? 1 : sc > 0.2 ? 0.4 : 1, hot ? PAL.red : undefined); });
      L.no.g.position.set(s.EX(Math.min(2, Math.floor(scan))), Y + 3.5, 5); L.no.show(sc);
      // 读侧：各视图已经应用到第几条
      const open = [T.rd, T.rd + 0.3, T.nw], lag = 0.9;
      const base = [T.self - 0.4, T.self - 0.2, T.re + 0.2];
      const seen = s.RX.map((_, i) => { let n = 0; for (let k = 0; k < 5; k++) { const te = k < 3 ? -9 : app[k - 3]; if (lt > Math.max(base[i] + k * 0.28, te + lag)) n = k + 1; } return n; });
      s.rd.forEach((r, i) => {
        const a = P(lt, open[i], open[i] + 0.7); r.g.visible = a > 0.01; r.g.position.y = lerp(-10, -0.3, eOut(a)); r.m.spin(lt * 1.5 + i); r.m.glow([PAL.cyan, PAL.indigo, PAL.pink][i], 1.3);
        const n = seen[i], inS = DV.slice(0, n).filter((v) => v > 0).reduce((x, y) => x + y, 0), outS = -DV.slice(0, n).filter((v) => v < 0).reduce((x, y) => x + y, 0);
        r.b.s.draw(`${i}|${n}`, (c, W, H) => {
          c.fillStyle = '#10123a'; c.fillRect(0, 0, W, H); c.textBaseline = 'middle'; c.textAlign = 'center';
          c.fillStyle = '#a9a6d6'; c.font = `700 ${H * 0.13}px ${SANS}`; c.fillText(['Current balance', 'Statement', 'Totals by type'][i], W / 2, H * 0.13);
          if (i === 0) { c.fillStyle = '#ffe7b0'; c.font = `800 ${H * 0.4}px ${MONO}`; c.fillText(n ? `$${CUM[n - 1]}` : '…', W / 2, H * 0.58); }
          else if (i === 1) { c.font = `700 ${H * 0.135}px ${MONO}`; for (let k = 0; k < n; k++) { const y = H * (0.3 + k * 0.15); c.textAlign = 'left'; c.fillStyle = '#b9b6ea'; c.fillText(`#${k + 1}`, W * 0.1, y); c.textAlign = 'center'; c.fillStyle = hexs(colOf(DV[k])); c.fillText(sgn(DV[k]), W * 0.45, y); c.textAlign = 'right'; c.fillStyle = '#f4f1ff'; c.fillText(`$${CUM[k]}`, W * 0.9, y); } }
          else { c.font = `800 ${H * 0.2}px ${SANS}`; c.fillStyle = hexs(PAL.lime); c.fillText(n ? `In $${inS}` : '…', W / 2, H * 0.45); c.fillStyle = hexs(PAL.amber); c.fillText(n ? `Out $${outS}` : '', W / 2, H * 0.75); }
        });
        s.bm[i].flow(lt).draw(lt > (i < 2 ? T.sub : T.nw + 0.5) ? eOut(P(lt, i < 2 ? T.sub + i * 0.2 : T.nw + 0.5, (i < 2 ? T.sub + i * 0.2 : T.nw + 0.5) + 0.7)) : 0);
        s.pk[i].forEach((p, j) => { const t0 = i < 2 ? (j < 2 ? T.self - 0.9 + j * 0.4 : app[1]) : T.re - 0.5 + j * 0.4, k = P(lt, t0, t0 + 0.8), q = s.bm[i].at(eIO(k)); p.at([q.x, q.y, q.z]).show(k > 0 && k < 1 ? 1 : 0); });
        const tu = [T.a, T.b, T.re + 1.2][i], uk = P(lt, tu - 0.7, tu); s.us[i].at(s.RX[i] + lerp(6.4, 3.2, eOut(uk)), Y - 0.3 + hop((uk * 2) % 1) * 0.5 + hop(P(lt, tu + 0.3, tu + 0.7)) * 0.6, -5.4).face(-0.5).show(uk > 0 ? Math.min(1, uk * 3) : 0);
        r.b.color([PAL.cyan, PAL.indigo, PAL.pink][i], 1.2 + 1.4 * pulse(lt, tu, tu + 1.2, 0.2)); L.r[i].show(a >= 1 ? 1 : 0);
      });
      L.w.show(inn(lt, T.wr)); L.ev.show(1);
    },
    hud(s, lt, d, H) {
      H.txt('Example values', 1300, 880, { size: 20, color: H.COL.mute, align: 'right', a: inn(lt, 1) * fadeOut(lt, d) });
      const a = pulse(lt, s.T.self + 0.4, s.T.nw - 0.1, 0.3);
      H.card(1330, 690, 530, { tag: 'CQRS', title: 'One event list, many views', lines: [['Write: append   Read: own views', H.COL.mute]], color: H.COL.cyan, a, size: 24 });
      const b = Math.min(inn(lt, s.T.re), fadeOut(lt, d));
      H.card(1330, 690, 530, { tag: 'NEW VIEW', title: 'Write side stays as it is', lines: [['Replay old events to fill it in', H.COL.lime]], color: H.COL.pink, a: b, size: 24 });
    },
  },

  // ───────── 新做：代价与适用范围 ─────────
  cost: {
    mood: 'calm', stage: 'Trade-off · When is it worth it?', portrait: { view: { w: 1120 } },
    build(K) {
      const R = K.root; place(R, island({ r: 17, seed: 91, tiles: true }), 0, 0, 0);
      const XS = [-10, 0, 10], pads = XS.map((x, i) => place(R, pad(7.6, 6.4, [PAL.amber, PAL.pink, PAL.cyan][i], 0.25), x, Y, 0));
      const base = Y + 0.25;
      const pile = Array.from({ length: 42 }, (_, i) => { const c = i % 3, k = Math.floor(i / 3); const g = new THREE.Group(); const b = mesh(new RoundedBoxGeometry(1.7, 0.3, 2.2, 2, 0.08), mat(0x2a2c5e, { rough: 0.85, clearcoat: 0 })); g.add(b); const col = rnd(i * 7) < 0.45 ? PAL.amber : PAL.lime; const e = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.08, 2.24), glowMat(col, 1.1)); g.add(e); place(R, g, XS[0] - 2 + c * 2, base + 0.17 + k * 0.36, 0.2); return { g, y: base + 0.17 + k * 0.36 }; });
      const old = place(R, evCard('Years ago', 'v1 format', PAL.amber, { w: 2.6, h: 1.8 })), mm = place(R, machine(PAL.cyan, 1.3), XS[1] + 1.9, base, -0.4), ad = place(R, ring(1.5, { color: PAL.lime, w: 0.14, k: 1.8 })); ad.g.rotation.z = Math.PI / 2;
      const bump = place(R, burst({ color: PAL.red, n: 14, size: 0.12, spread: 1.4, up: 1.2 }), XS[1] + 0.3, base + 1.6, 0.4);
      const wr = place(R, evCard('Written to', '#12', PAL.lime, { w: 2.6, h: 1.9 }), XS[2] - 1.9, base, 0.6), vw = place(R, board(3.0, 2.5, PAL.cyan, 0.5), XS[2] + 1.9, base, -0.4);
      const lk = beam([[XS[2] - 1.2, base + 2, 0.4], [XS[2], base + 3.4, 0], [XS[2] + 1.2, base + 2.4, -0.2]], { color: PAL.cyan, r: 0.06, k: 1.2 }); R.add(lk.g); const pk = place(R, packet(PAL.cyan, 0.42));
      const L = { a: tag(R, '① Storage keeps growing', 'warn', 0.66, XS[0], Y + 0.1, 4.2), b: tag(R, '② Must read old formats', 'ext', 0.66, XS[1], Y + 0.1, 4.2), c: tag(R, '③ Views lag behind', 'info', 0.66, XS[2], Y + 0.1, 4.2), no: tag(R, '✕ Can\'t read it', 'bad', 0.6, XS[1] + 0.6, base + 4.0, 0), up: tag(R, 'Convert by version ✓', 'ok', 0.6, XS[1] + 0.2, base + 4.0, 0), late: tag(R, '', 'warn', 0.58, XS[2] + 1.2, base + 4.2, -0.4) };
      const T = { a: K.say('First, events', -0.2), b: K.say('Second, event formats', -0.2), b2: K.say('new code must still read', -0.2), c: K.say('Third, read views', -0.2), c2: K.say('a read may return', -0.2), yes: K.say('you need audits and a full trail', -0.3), no: K.say('Where only the current value matters', -0.2), st: K.say('just store the state', -0.2) };
      return { XS, base, pads, pile, old, mm, ad, bump, wr, vw, lk, pk, L, T };
    },
    update(s, lt, d, K) {
      const T = s.T, [xa, xb, xc] = s.XS, L = s.L, base = s.base;
      const cam = camK(lt, [[0, [-3, 13, 27], [-1, 2.2, 0]], [T.a + 0.5, [-8.5, 9.5, 19], [-7.5, 2.8, 0]], [T.b - 0.1, [-8, 9.5, 19], [-7.5, 2.8, 0]], [T.b + 0.9, [0.5, 8.5, 17.5], [0.6, 2.4, 0]], [T.c - 0.1, [0.5, 8.5, 17.5], [0.6, 2.4, 0]], [T.c + 0.9, [8.5, 8.5, 17.5], [8.8, 2.4, 0]], [T.yes - 0.3, [8.5, 8.5, 17.5], [8.8, 2.4, 0]], [T.yes + 1.0, [6.0, 16, 35], [6.9, 1.8, 0]], [d, [6.4, 16, 35], [7.0, 1.8, 0]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.3, 1.8);
      const n = 6 + 36 * P(lt, T.a, d - 1); s.pile.forEach((p, i) => { const k = clamp(n - i); p.g.position.y = p.y + (1 - eIn(k)) * 3; showS(p.g, k > 0 ? Math.min(1, k * 3) : 0); });
      // ② 旧事件：第一次撞上读不懂，第二次经过版本转换
      const h1 = T.b + 1.5, h2 = T.b2 + 1.3, A = [xb - 2.4, base, 0.9], B = [xb - 0.5, base + 0.3, 0.6];
      let p = A; if (lt < h1 + 0.6) p = lt < h1 ? mix(A, B, eIn(P(lt, h1 - 0.5, h1))) : arc(B, A, eOut(P(lt, h1, h1 + 0.6)), 0.8); else p = mix(A, [xb + 1.9, base + 1.4, 0.2], eIO(P(lt, h2 - 0.5, h2 + 0.6)));
      const conv = lt > h2; setP(s.old, p); s.old.set('Years ago', conv ? 'v2 format' : 'v1 format', conv ? PAL.lime : PAL.amber); s.old.show(lt > h2 + 0.3 && lt < h2 + 1.6 ? 1 - P(lt, h2 + 0.3, h2 + 0.7) : lt >= h2 + 1.6 ? 0 : 1).lit(1, conv ? PAL.lime : lt > h1 && lt < h1 + 0.7 ? PAL.red : undefined);
      s.bump.play(P(lt, h1, h1 + 0.8)); L.no.show(pulse(lt, h1, T.b2 + 0.3, 0.2)); L.up.show(pulse(lt, T.b2 + 0.4, T.c + 0.2, 0.25)); s.ad.g.position.set(xb - 0.2, base + 1.3, 0.6); s.ad.show(eBack(P(lt, T.b2 + 0.2, T.b2 + 0.6)));
      s.mm.spin(lt + 3 * eIO(P(lt, h2, h2 + 1.2))); s.mm.glow(lt > h1 && lt < h1 + 1 ? PAL.red : conv ? PAL.lime : PAL.cyan, 1.4);
      // ③ 视图慢一步
      const t0 = T.c2 - 2.6, per = 2.6, cyc = Math.max(0, Math.floor((lt - t0) / per)), fr = lt < t0 ? -1 : lt - t0 - cyc * per, ev = 12 + (lt < t0 ? 0 : cyc + 1), vs = lt < t0 ? 12 : fr > 2.2 ? ev : ev - 1;
      s.wr.set('Written to', `#${ev}`); s.wr.lit(1); s.vw.s.draw(`v${vs}`, (c, W, H) => { c.fillStyle = '#10123a'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#a9a6d6'; c.font = `700 ${H * 0.19}px ${SANS}`; c.fillText('View at', W / 2, H * 0.24); c.fillStyle = '#cff6ff'; c.font = `800 ${H * 0.36}px ${MONO}`; c.fillText(`#${vs}`, W / 2, H * 0.64); });
      s.lk.flow(lt).draw(1); const pk = P(fr, 1.1, 2.2), q = s.lk.at(eIO(pk)); s.pk.at([q.x, q.y, q.z]).show(pk > 0 && pk < 1 ? 1 : 0);
      L.late.set(vs < ev ? 'One behind: old value' : 'Caught up'); restyle(L.late, vs < ev ? 'warn' : 'ok'); L.late.show(pulse(lt, T.c2, T.yes, 0.25));
      [T.a, T.b, T.c].forEach((t, i) => { s.pads[i].color([PAL.amber, PAL.pink, PAL.cyan][i], 1.0 + 1.0 * pulse(lt, t, t + 2.4, 0.3)); [L.a, L.b, L.c][i].show(Math.max(pulse(lt, t, [T.b, T.c, T.yes][i] + 0.3, 0.3), inn(lt, T.yes + 0.5))); });
    },
    hud(s, lt, d, H) {
      H.txt('Example numbers', 1600, 880, { size: 20, color: H.COL.mute, align: 'right', a: inn(lt, 1) * fadeOut(lt, d) });
      const T = s.T, o = fadeOut(lt, d);
      H.card(1330, 290, 530, { tag: 'WORTH IT', title: 'Accounting and trading', lines: [['Needs audits and a full trail', H.COL.lime]], color: H.COL.lime, a: Math.min(inn(lt, T.yes + 0.4), o), size: 25 });
      H.card(1330, 470, 530, { tag: 'SKIP IT', title: 'Only current value matters', lines: [['Just store the state: simpler', H.COL.amber]], color: H.COL.amber, a: Math.min(inn(lt, T.no + 0.2), o), size: 25 });
    },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const R = K.root, w = roadWorld(K, 60);
      const cs = Array.from({ length: 8 }, (_, i) => place(R, bit({ color: [PAL.lime, PAL.cyan, PAL.amber][i % 3], scale: 1.1 })));
      const aud = auditor(R);
      K.meta.stars[0].at = K.say('store the facts', -0.3); K.meta.stars[1].at = K.say('replay must be deterministic', -0.3); K.meta.stars[2].at = K.say('protect the event list', -0.3);
      return { w, cs, aud };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-8, -14, p), lerp(14, 20, p), lerp(30, 38, p)], [0, lerp(1, 4, p), 0], 36);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      const h = ((lt * 1.6) % 13 + 13) % 13, n = Math.floor(h);
      s.w.cards.forEach((c, i) => c.show(1).lit(i < n ? 1 : 0.45)); s.w.head.at(headX(h)); s.w.head.show(1); s.w.bal.show(0);
      s.cs.forEach((b, i) => { const x = -13 + ((i * 3.6 + lt * 1.5) % 27); b.at(x, RT + hop((lt * 1.8 + i * 0.13) % 1) * 0.5, 2.0).face(Math.PI / 2).show(Math.min(1, (x + 13) * 2, (14 - x) * 2)); });
      s.aud.at(-9, Y - 0.5 + hop((lt * 1.5) % 1) * 0.7, -5).face(0.3).show(0);
    },
  },
};

// ───────── 音效节拍 ─────────
scenes.title.cues = (K) => [1, 2, 3, 4].map((i) => [2.6 + i * 1.6, 'tick', 0.35]);
scenes.naive.cues = (K, s) => [[s.T.row, 'pop', 0.4], [s.T.row + 0.25, 'pop', 0.4], [s.T.row + 0.5, 'pop', 0.4], [s.T.upd - 0.3, 'packet', 0.5], [s.T.upd + 0.6, 'coin', 0.6], [s.T.fast + 1.1, 'pass', 0.5]];
scenes.crud.cues = (K, s) => [[s.T.over + 0.35, 'impact', 0.9], [s.T.over + 1.8, 'drop', 0.5], [s.T.why, 'select', 0.5], [s.T.last + 0.2, 'deny', 0.5], [s.T.none, 'deny', 0.6]];
scenes.ledger.cues = (K, s) => [...s.T.c.map((t) => [t, 'drop', 0.6]), [s.T.sum + 0.1, 'ff', 0.4], [s.T.no + 0.35, 'shield', 0.8], [s.T.both, 'chime', 0.5]];
scenes.es.cues = (K, s) => [...s.C.map((c) => [c.tp, c.ok ? 'select' : 'deny', 0.6]), ...s.E.map((e) => [e.at, 'drop', 0.45]), [s.T.state, 'chime', 0.5]];
scenes.replay.cues = (K, s) => [[s.T.go, 'rewind', 0.6], [s.T.stop + 0.3, 'lock', 0.6], [s.T.two, 'select', 0.5], [s.T.first, 'deny', 0.7], [s.T.re + 0.6, 'tick', 0.5], [s.T.ext + 0.5, 'drop', 0.6]];
scenes.snapshot.cues = (K, s) => [[s.T.all, 'rewind', 0.5], [s.T.snap, 'pop', 0.7], [s.T.e8, 'lock', 0.5], [s.T.n9, 'ff', 0.6], [s.T.miss, 'deny', 0.5], [s.T.dup, 'deny', 0.6]];
scenes.determ.cues = (K, s) => [[s.T.same, 'packet', 0.5], [s.T.res, 'pass', 0.5], [s.T.ask, 'packet', 0.5], [s.T.next, 'tick', 0.6], [s.T.bad, 'impact', 0.7], [s.T.fix, 'whoosh', 0.5], [s.T.fix + 1.0, 'lock', 0.7], [s.T.read, 'packet', 0.5], [s.T.read + 1.6, 'chime', 0.7]];
scenes.raft.cues = (K, s) => [[s.T.lose, 'reset', 0.5], [s.T.rb + 0.5, 'rise', 0.6], [s.T.raft, 'rise', 0.6], [s.T.raft + 0.9, 'packet', 0.5], [s.T.com, 'lock', 0.6], [s.T.down, 'impact', 0.8], [s.T.take + 0.8, 'chime', 0.6]];
scenes.cqrs.cues = (K, s) => [[s.T.bad, 'deny', 0.4], [s.T.wr + 1.5, 'drop', 0.5], [s.T.rd, 'rise', 0.5], [s.T.sub, 'packet', 0.5], [s.T.a, 'pass', 0.5], [s.T.b, 'pass', 0.5], [s.T.nw, 'rise', 0.6], [s.T.re, 'ff', 0.5]];
scenes.cost.cues = (K, s) => [[s.T.a, 'drop', 0.5], [s.T.a + 0.5, 'drop', 0.4], [s.T.b + 1.5, 'deny', 0.6], [s.T.b2 + 1.3, 'pass', 0.6], [s.T.c2 + 1.1, 'packet', 0.5], [s.T.yes + 0.4, 'select', 0.5], [s.T.no + 0.2, 'select', 0.5]];
