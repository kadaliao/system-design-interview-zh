// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 6 课 · 复制「多存几份，哪份算数」
// 复用：闯关动画 ch01（replica / lag）、ch19（replicate / acks，连同 rail / crown 等私有道具）；why / failover / cost / title / end 为新做。
import { THREE, PAL, V, island, tower, bit, label, beam, burst, silo, ring, halo, mesh, mat, glowMat, setGlow, place, canvasTex, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, ST, arc, mix, camK, slab, gauge } from '../lib/props.js';

export const meta = {
  no: 6, title: 'Replication', en: 'Replication', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Keep several copies. Which one counts?',
  objectives: ['Read replicas, see your own writes', 'Confirm safely, lose no messages', 'Fail over without losing data'],
  stars: [{ word: 'Replicas always lag', sub: 'Read the primary, or by version' }, { word: 'Wait for replicas', sub: 'ACK: latency vs durability' }, { word: 'Check positions', sub: 'Never promote a lagging replica' }],
  events: [
    { type: 'point', text: 'Read replicas', at: ['why', 'Reads are shared among the copies', 0.6] },
    { type: 'point', text: 'Primary-replica replication', at: ['master', 'the replicas share the reads', 0.4] },
    { type: 'problem', text: 'Replication lag', at: ['lag', 'That brings a problem', -0.1] },
    { type: 'solved', text: 'Just wrote it? Read the primary', at: ['ryw', 'read from the primary', 1.6] },
    { type: 'point', text: 'Read your own writes', at: ['ryw', 'your reads ask for at least forty-two', 0.4] },
    { type: 'objective', idx: 0, at: ['ryw', 'vEnd', 0.2] },
    { type: 'point', text: 'ISR', at: ['leader', 'A message is committed only when', 0.6] },
    { type: 'problem', text: 'Leader crash', at: ['acks', 'Another problem', -0.1] },
    { type: 'solved', text: 'ACK = all: wait for replicas', at: ['all', 'the new leader has the message too', 0.4] },
    { type: 'objective', idx: 1, at: ['all', 'vEnd', 0.2] },
    { type: 'warn', text: 'Promote a lagging replica = lose data', at: ['failover', 'received are lost', 0] },
    { type: 'point', text: 'Replication position', at: ['failover', 'pick the newest', 0.4] },
    { type: 'objective', idx: 2, at: ['cost', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, wr: PAL.amber, msg: PAL.cyan };
const TWC = [0x3b3f82, 0x463a7e, 0x33437e];
const STY = { ...ST, cy: { color: '#cff6ff', border: PAL.cyan } };
const tag = (root, text, st = 'info', size = 0.62, x = 0, y = 0, z = 0, font = SANS) => place(root, label(text, { size, font, ...STY[st] }), x, y, z);
const sty = (l, st) => { const s = STY[st]; l.L.color = s.color; l.L.bg = s.bg || 'rgba(14,16,44,0.82)'; l.L.border = s.border == null ? null : '#' + s.border.toString(16).padStart(6, '0'); return l; };
const lin = (u) => u;

// ───────── 移动工具（来自 ch01） ─────────
/** 按关键帧移动一个精灵：ks = [[t, [x,y,z]], ...]；时间段外隐藏。返回当前位置。 */
function go(b, lt, ks, { col = C.req, hopH = 0.28, ei = 0.32, fin = 0.3, fout = 0.3, faceTo = null } = {}) {
  const t0 = ks[0][0], t1 = ks[ks.length - 1][0];
  if (lt < t0 || lt > t1) { b.show(0); return null; }
  const p = keys(lt, ks, lin);
  let i = 0; while (i < ks.length - 2 && lt >= ks[i + 1][0]) i++;
  let dir = 0, moving = false;
  for (let j = i; j >= 0; j--) { const a = ks[j][1], c = ks[j + 1][1], dx = c[0] - a[0], dz = c[2] - a[2]; if (Math.hypot(dx, dz) > 0.05) { dir = Math.atan2(dx, dz); moving = j === i; break; } }
  b.at(p[0], p[1] + (moving ? hop((((lt - t0) * 2.6) % 1 + 1) % 1) * hopH : 0), p[2]).face(faceTo ?? dir);
  b.tint(typeof col === 'function' ? col(lt) : col, ei).squash(1).show(Math.min(eBack(P(lt, t0, t0 + fin)), 1 - P(lt, t1 - fout, t1)));
  return p;
}
function follow(l, p, dy, a = 1) { if (!p) { l.show(0); return; } l.g.position.set(p[0], p[1] + dy, p[2]); l.show(a); }
const crowd = (root, n, color = C.req, scale = 1) => Array.from({ length: n }, () => place(root, bit({ color, scale })));

// ───────── 本课道具（ch19 的 rail / crown / packet，改名 cube） ─────────
/** 分区日志轨道：n 个格子沿 +x，偏移量 = start + i */
function rail(n, { cell = 1.5, w = 1.9, start = 0, color = PAL.cyan, nums = true } = {}) {
  const g = new THREE.Group(), L = (n - 1) * cell;
  const base = mesh(new RoundedBoxGeometry(L + cell + 0.3, 0.36, w, 3, 0.12), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 }));
  base.position.set(L / 2, 0.18, 0); g.add(base);
  const em = glowMat(color, 1.5);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(L + cell + 0.3, 0.06, 0.06), em); edge.position.set(L / 2, 0.37, w / 2); g.add(edge);
  const edge2 = edge.clone(); edge2.position.z = -w / 2; g.add(edge2);
  const pads = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.MeshPhysicalMaterial({ color: 0x2f3270, roughness: 0.4, clearcoat: 0.8, emissive: color, emissiveIntensity: 0.12 });
    const p = mesh(new RoundedBoxGeometry(cell - 0.18, 0.14, w - 0.9, 2, 0.05), m); p.position.set(i * cell, 0.42, -0.3); g.add(p); pads.push(m);
  }
  if (nums) {
    const tex = canvasTex(n * 128, 64, (x, W, H) => {
      x.clearRect(0, 0, W, H); x.font = '700 40px "SF Mono",Menlo,monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(225,232,255,0.95)';
      for (let i = 0; i < n; i++) x.fillText(String(start + i), i * 128 + 64, 34);
    });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(n * cell, cell / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    pl.rotation.x = -Math.PI / 2; pl.position.set(L / 2, 0.375, w / 2 - 0.34); g.add(pl);
  }
  const o = {
    g, n, cell, start, em,
    pad(i, c = color, k = 0.12) { pads[i].emissive.set(c); pads[i].emissiveIntensity = k; return o; },
    color(c, k = 1.5) { setGlow(em, c, k); return o; },
  };
  return o;
}
/** 数据包：小立方体 + 光晕（at 收 x,y,z） */
function cube(color, s = 0.5) {
  const g = new THREE.Group(); const m = glowMat(color, 2.4); g.add(new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, s * 0.2), m)); const h = halo(color, s * 4, 0.8); g.add(h);
  const o = { g, at(x, y, z) { g.position.set(x, y, z); return o; }, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return o; }, color(cc) { setGlow(m, cc, 2.4); h.material.color.set(cc).multiplyScalar(0.8); return o; } };
  return o;
}
/** 王冠：主库 / Leader */
function crown(color = PAL.amber, s = 1) {
  const g = new THREE.Group(), m = glowMat(color, 2.4);
  const rg = new THREE.Mesh(new THREE.TorusGeometry(0.42 * s, 0.08 * s, 8, 32), m); rg.rotation.x = Math.PI / 2; g.add(rg);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const c = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.42 * s, 6), m); c.position.set(Math.cos(a) * 0.42 * s, 0.22 * s, Math.sin(a) * 0.42 * s); g.add(c); }
  const h = halo(color, 2.2 * s, 0.7); h.position.y = 0.1; g.add(h);
  const o = { g, show(v) { g.visible = v > 0.01; g.scale.setScalar(Math.max(0.001, v)); return o; } };
  return o;
}
/** 新做：机柜（机架）。power(k)：1 通电、0 断电 */
function rack(w = 2.4, h = 4.4, d = 1.6) {
  const g = new THREE.Group();
  const body = mesh(new RoundedBoxGeometry(w, h, d, 3, 0.14), mat(0x24264d, { rough: 0.5, clearcoat: 0.5 })); body.position.y = h / 2; g.add(body);
  const lm = glowMat(PAL.cyan, 1.4);
  const leds = [];
  for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(w - 0.6, 0.1, 0.05), lm); b.position.set(0, 0.6 + i * ((h - 1.1) / 5), d / 2 + 0.02); g.add(b); leds.push(b); }
  const o = { g, power(k, c = PAL.cyan) { setGlow(lm, k > 0.5 ? c : PAL.red, k > 0.5 ? 1.4 : 0.25); return o; } };
  return o;
}
/** 新做：隔离罩（旧主库被隔离） */
function cage(r = 2.6, h = 5.6, color = PAL.red) {
  const g = new THREE.Group(), m = glowMat(color, 1.8);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const b = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, h, 6), m); b.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r); g.add(b); }
  for (const y of [0.1, h]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 8, 64), m); t.rotation.x = Math.PI / 2; t.position.y = y; g.add(t); }
  const sh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 48, 1, true), glowMat(color, 0.4, { opacity: 0.05, additive: true, side: THREE.DoubleSide })); sh.position.y = h / 2; g.add(sh);
  const o = { g, show(v) { g.visible = v > 0.01; g.scale.set(1, Math.max(0.001, v), 1); return o; } };
  return o;
}

// ───────── 共用世界：数据之岛（应用服务器 + 主库 + 三台从库） ─────────
const MP = [0, -4], RP = [[7, -9], [11.5, -2.5], [6.5, 4.8]], WEBX = -12, WEBZ = [-4.5, 0, 4.5];
const MTOP = [MP[0], Y + 4.2, MP[1]];
const rTop = (i) => [RP[i][0], Y + 3.2, RP[i][1]];
function dbWorld(K, { seed = 14 } = {}) {
  const R = K.root;
  place(R, island({ r: 15, seed, tiles: true }), 0, 0, 0);
  const webs = WEBZ.map((z, i) => place(R, tower({ w: 2.6, d: 2.6, h: 4.6, color: TWC[i], seed: 60 + i }), WEBX, Y, z));
  const M = place(R, silo({ r: 1.9, h: 4.2, color: PAL.amber }), MP[0], Y, MP[1]);
  const reps = RP.map(([x, z]) => place(R, silo({ r: 1.4, h: 3.2, color: PAL.cyan }), x, Y, z));
  const rep = RP.map(([x, z]) => place(R, beam([[MP[0] + 1.4, Y + 3.8, MP[1]], [(MP[0] + x) / 2, Y + 5.6, (MP[1] + z) / 2], [x, Y + 3.3, z]], { color: PAL.indigo, r: 0.06, k: 1.6 })));
  const cr = place(R, crown(PAL.amber, 1.1));
  const cp = RP.map(() => place(R, cube(PAL.indigo, 0.42)));
  const lM = tag(R, 'Primary · writes', 'warn', 0.64), lR = RP.map(() => tag(R, 'Replica', 'cy', 0.58));
  const lW = tag(R, 'App servers', 'name', 0.56, WEBX, Y + 0.1, 7.6);
  return { webs, M, reps, rep, cr, cp, lM, lR, lW };
}
/** 复制光路上的小包：on=光路可见度，dead[i]=该从库已坏 */
function repFlow(w, lt, on, dead = []) {
  w.rep.forEach((b, i) => { b.flow(lt * 1.2).draw(on).alpha(dead[i] ? 0.25 : 1); });
  w.cp.forEach((c, i) => { const u = (((lt * 0.45 + i * 0.31) % 1) + 1) % 1, q = w.rep[i].at(u); c.at(q.x, q.y, q.z).show(on > 0.9 && !dead[i] ? Math.sin(u * Math.PI) : 0); });
}
const readDest = (tg) => (tg === 0 ? [MP[0] - 1.6, Y, MP[1] + 2.4] : [RP[tg - 1][0] - 1.7, Y, RP[tg - 1][1] + 1.3]);
const readKeys = (t0, i, tg) => [[t0, [WEBX + 1.8, Y, WEBZ[i % 3]]], [t0 + 1.0, [-4, Y, 1 + tg * 0.8]], [t0 + 2.1, readDest(tg)]];

// ───────── 共用世界：ACK 岛（生产者 + Leader + 两个 Follower，来自 ch19 acks） ─────────
const SP = [[-1.5, 0], [5.5, -4.5], [5.5, 4.5]];
const sTop = (i) => [SP[i][0], Y + 3.45, SP[i][1]];
const POUT = [-8.4, Y + 3, 1];
function ackWorld(K) {
  const R = K.root;
  place(R, island({ r: 15, seed: 91, tiles: true }), 0, 0, 0);
  const prod = place(R, tower({ h: 5, w: 3, d: 3, color: 0x463a7e, seed: 51 }), -10, Y, 1);
  const lProd = tag(R, 'Producer', 'name', 0.62, -10, Y - 0.2, 4.0);
  const si = SP.map(([x, z], i) => place(R, silo({ r: 1.5, h: 3.2, color: i ? PAL.cyan : PAL.amber }), x, Y, z));
  const sl = SP.map(([x, z], i) => tag(R, i ? `Follower ${i}` : 'Leader', i ? 'cy' : 'warn', 0.6, x, Y - 0.2, z + 2.4));
  const pullB = [1, 2].map((i) => place(R, beam([[SP[0][0] + 1.2, Y + 2.2, SP[0][1]], [lerp(SP[0][0], SP[i][0], 0.5), Y + 3.2, SP[i][1] * 0.6], [SP[i][0] - 1.2, Y + 2.2, SP[i][1]]], { color: PAL.indigo, r: 0.04, k: 1.0 })));
  const cr = place(R, crown(PAL.amber, 1));
  const mode = tag(R, '', 'warn', 0.85, -10, Y + 9.4, 1, MONO);
  const lProdS = tag(R, '', 'ok', 0.6, -6.5, Y + 6.0, 1);
  const boom = place(R, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }), SP[0][0], Y + 3, SP[0][1]);
  const lDown = tag(R, '✕ Down', 'bad', 0.7, SP[0][0], Y + 6.0, SP[0][1]);
  return { prod, lProd, si, sl, pullB, cr, mode, lProdS, boom, lDown };
}
/** Leader 宕机：ck∈[0,1] 下沉倾斜；王冠从 Leader 飞到 Follower 1（cm∈[0,1]） */
function ackBase(w, lt, ck, cm) {
  w.prod.blink(lt); w.lProd.show(1);
  w.si[0].g.position.y = Y - ck * 1.0; w.si[0].g.rotation.z = ck * 0.35; w.si[0].color(ck > 0.1 ? PAL.red : PAL.amber).fill(ck > 0.1 ? 0.05 : 0.5);
  w.si[1].color(cm > 0.5 ? PAL.amber : PAL.cyan).fill(0.5); w.si[2].color(PAL.cyan).fill(0.5);
  w.sl[0].show(1 - ck); w.sl[1].set(cm > 0.5 ? 'New leader' : 'Follower 1', cm > 0.5 ? '#ffe7b0' : '#cff6ff'); sty(w.sl[1], cm > 0.5 ? 'warn' : 'cy'); w.sl[1].show(1); w.sl[2].show(1);
  const ca = sTop(0), cb = sTop(1); w.cr.g.position.set(...arc([ca[0], ca[1] + 1.6, ca[2]], [cb[0], cb[1] + 1.6, cb[2]], cm, 3)); w.cr.g.rotation.y = lt; w.cr.show(ck > 0.5 && cm < 0.02 ? 0 : 1);
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const w = dbWorld(K);
      const reads = crowd(K.root, 9), writes = crowd(K.root, 3, C.wr);
      return { w, reads, writes };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-14, -4, p), lerp(20, 17, p), lerp(34, 30, p)], [lerp(-1, 2, p), 1.5, -1], 36);
      K.fx.dof(0.5, 0.22, 2.4);
      const w = s.w; w.webs.forEach((t, i) => t.blink(lt + i)); w.M.fill(0.6); w.reps.forEach((r) => r.fill(0.55));
      w.cr.g.position.set(MTOP[0], MTOP[1] + 1.4 + Math.sin(lt * 2) * 0.1, MTOP[2]); w.cr.g.rotation.y = lt; w.cr.show(1);
      repFlow(w, lt, 1);
      [w.lM, ...w.lR, w.lW].forEach((l) => l.show(0));
      s.reads.forEach((b, i) => { const per = 3.4, t0 = ((i * 0.95) % per) - per; const tt = ((lt - t0) % per + per) % per; go(b, tt, readKeys(0, i, 1 + (i % 3)), { col: (t) => (t > 1.8 ? C.ok : C.req) }); });
      s.writes.forEach((b, i) => { const per = 3.4, tt = ((lt - i * 1.13) % per + per) % per; go(b, tt, [[0, [WEBX + 1.8, Y, -2]], [1.6, [-1.6, Y, -1.4]]], { col: C.wr }); });
    },
  },

  // ───────── 新做：为什么复制 ─────────
  why: {
    mood: 'calm', stage: 'Problem · A single database', portrait: { view: { w: 1160 } },
    build(K) {
      const w = dbWorld(K);
      const q = crowd(K.root, 12);
      const reads = crowd(K.root, 12);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3, seed: 5 }), MP[0], Y + 3, MP[1]);
      const boom2 = place(K.root, burst({ color: PAL.red, n: 20, spread: 2.2, up: 2.4, seed: 9 }), RP[1][0], Y + 2.6, RP[1][1]);
      const lDown = tag(K.root, '✕ Data unavailable', 'bad', 0.7, MP[0], Y + 7.6, MP[1]);
      const lOk = tag(K.root, '✓ Other copies remain', 'ok', 0.62, RP[1][0] + 1.5, Y + 0.2, RP[1][1] + 3.0);
      const T = { all: K.say('every read crowds in here', -0.4), long: K.say('the line keeps growing', -0.3), brk: K.say('if this machine breaks', -0.2), lost: K.say('or even lost', -0.2), copy: K.say('Replication means', -0.2), split: K.say('Reads are shared', -0.6), surv: K.say('if one breaks', -0.2) };
      return { w, q, reads, boom, boom2, lDown, lOk, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [-8, 15, 24], [-3, 2, -2]], [T.brk + 0.5, [-6, 15, 23], [-1.5, 2.5, -2]], [T.copy + 0.4, [0, 21, 33], [4, 1.5, -1]], [d, [1, 22, 34], [4.2, 1.5, -1]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const broke = pulse(lt, T.brk, T.copy + 0.2, 0.25);
      K.fx.mood(0xff2244, 0.35 * broke);
      K.cam.shake(0.25 * pulse(lt, T.brk, T.brk + 0.9, 0.15));
      w.webs.forEach((t, i) => t.blink(lt + i).load(0.8));
      w.M.color(broke > 0.3 ? PAL.red : PAL.indigo).fill(broke > 0.3 ? 0.06 : 0.6);
      w.M.g.position.y = Y - broke * 0.5; w.M.g.rotation.z = broke * 0.12;
      s.boom.play(P(lt, T.brk, T.brk + 1.2));
      w.cr.show(0); w.lM.g.position.set(MP[0], Y + 6.2, MP[1]); w.lM.set(lt > T.copy + 0.6 ? 'Copy' : 'Database', '#e0e1ff'); sty(w.lM, 'name'); w.lM.show(1 - broke);
      s.lDown.set(lt > T.lost ? '✕ Unavailable, even lost' : '✕ Data unavailable'); s.lDown.show(broke);
      // 读请求在唯一的数据库前排队（越排越长）
      const nQ = lt < T.long ? 5 : Math.min(12, 5 + Math.floor((lt - T.long) / 0.22) + 1);
      const qOff = 1 - P(lt, T.copy, T.copy + 0.8);
      s.q.forEach((b, i) => {
        const al = i * 1.25, t0 = i < 5 ? T.all + i * 0.15 : T.long + (i - 5) * 0.22;
        b.at(MP[0] - 1.8 - al * 0.8, Y + (i === 0 ? hop(((lt * 1.2) % 1)) * 0.15 : 0), MP[1] + 1.2 + al * 0.38).face(Math.atan2(1.6, -0.6)).tint(broke > 0.3 ? C.bad : C.req, 0.35).squash(1).show(i < nQ ? eBack(P(lt, t0, t0 + 0.3)) * qOff : 0);
      });
      // 复制：三台副本长出来
      const dead1 = lt > T.surv + 0.2;
      w.reps.forEach((r, i) => {
        const kk = eBack(P(lt, T.copy + 0.2 + i * 0.25, T.copy + 0.8 + i * 0.25)); r.g.visible = kk > 0.02; r.g.scale.set(1, Math.max(0.01, kk), 1);
        const dd = i === 1 && dead1; r.color(dd ? PAL.red : PAL.indigo).fill(dd ? 0.05 : 0.55); r.g.position.y = Y - (dd ? eOut(P(lt, T.surv + 0.2, T.surv + 0.9)) * 0.6 : 0);
        w.lR[i].g.position.set(RP[i][0], Y + 5.0, RP[i][1]); w.lR[i].set(dd ? '✕ Broken' : 'Copy', dd ? '#ffd1d6' : '#e0e1ff'); sty(w.lR[i], dd ? 'bad' : 'name'); w.lR[i].show(eOut(P(lt, T.copy + 0.8 + i * 0.2, T.copy + 1.2 + i * 0.2)));
      });
      s.boom2.play(P(lt, T.surv + 0.2, T.surv + 1.3));
      s.lOk.show(pulse(lt, T.surv + 0.8, d, 0.3));
      repFlow(w, lt, eOut(P(lt, T.copy + 0.6, T.copy + 1.4)), [false, dead1, false]);
      w.lW.show(1);
      // 读分给几份一起扛；坏了一台就绕开
      s.reads.forEach((b, i) => {
        const t0 = T.split - 0.5 + i * 0.42; let tg = i % 4;
        if (tg === 2 && t0 + 2.0 > T.surv + 0.2) tg = i % 8 < 4 ? 1 : 3;
        go(b, lt, readKeys(t0, i, tg), { col: (t) => (t > t0 + 1.8 ? C.ok : C.req) });
      });
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.copy + 0.4), fadeOut(lt, d));
      H.card(1330, 640, 530, { tag: 'WHY REPLICATE', title: 'Same data, several copies', lines: [['Scale reads: copies share the load', H.COL.cyan], ['Survive failure: data is still there', lt > s.T.surv ? H.COL.lime : H.COL.dim]], color: H.COL.indigo, a, size: 24 });
    },
  },

  // ───────── 主从复制（ch01 replica 改） ─────────
  master: {
    mood: 'action', stage: 'Method · Primary-replica replication', portrait: { view: { w: 1120 } },
    build(K) {
      const w = dbWorld(K, { seed: 14 });
      const reads = crowd(K.root, 16), writes = crowd(K.root, 6, C.wr);
      const boomR = place(K.root, burst({ color: PAL.red, n: 20, spread: 2.2, up: 2.4, seed: 9 }), RP[2][0], Y + 2.6, RP[2][1]);
      const boomM = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3, seed: 5 }), MP[0], Y + 3, MP[1]);
      const T = { w: K.say('Writes go only to the primary', -0.4), rep: K.say('The primary copies its changes', -0.2), r: K.say('the replicas share the reads', -0.6), more: K.say('there are usually more replicas'), rdown: K.say('If a replica breaks', -0.2), redir: K.say('its reads move to the others', -0.3), down: K.say('If the primary breaks', -0.2), pro: K.say('promoted to be the new primary', -0.6) };
      return { w, reads, writes, boomR, boomM, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      const cam = camK(lt, [[0, [-8, 16, 25], [-3, 2, -1]], [T.rep + 0.5, [-1, 21, 32], [3.4, 1.5, -1]], [T.rdown, [0, 21, 33], [4, 1.5, -1]], [d, [1, 22, 34], [4.2, 1.5, -1]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      K.cam.shake(0.25 * (pulse(lt, T.rdown, T.rdown + 0.8, 0.15) + pulse(lt, T.down, T.down + 0.9, 0.15)));
      w.webs.forEach((t, i) => t.blink(lt + i).load(0.8));
      const rDead = lt > T.rdown + 0.2, mDead = lt > T.down + 0.2, promoted = lt > T.pro;
      w.M.color(mDead ? PAL.red : PAL.amber).fill(mDead ? 0.05 : 0.6); w.M.g.position.y = Y - (mDead ? eOut(P(lt, T.down + 0.2, T.down + 0.9)) * 0.7 : 0);
      s.boomM.play(P(lt, T.down + 0.2, T.down + 1.3)); s.boomR.play(P(lt, T.rdown + 0.2, T.rdown + 1.3));
      w.lM.g.position.set(MP[0], Y + 6.4, MP[1]); w.lM.set(mDead ? '✕ Primary down' : 'Primary · writes', mDead ? '#ffd1d6' : '#ffe7b0'); sty(w.lM, mDead ? 'bad' : 'warn'); w.lM.show(inn(lt, T.w - 0.2));
      w.reps.forEach((r, i) => {
        const kk = eBack(P(lt, T.rep - 0.2 + i * 0.2, T.rep + 0.4 + i * 0.2)); r.g.visible = kk > 0.02; r.g.scale.set(1, Math.max(0.01, kk), 1);
        const dd = i === 2 && rDead, nm = i === 1 && promoted;
        r.color(dd ? PAL.red : nm ? PAL.amber : PAL.cyan).fill(dd ? 0.05 : 0.55); r.g.position.y = Y - (dd ? eOut(P(lt, T.rdown + 0.2, T.rdown + 0.9)) * 0.6 : 0);
        w.lR[i].g.position.set(RP[i][0], Y + 5.0, RP[i][1]); w.lR[i].set(dd ? '✕ Replica down' : nm ? 'New primary' : 'Replica', dd ? '#ffd1d6' : nm ? '#ffe7b0' : '#cff6ff');
        sty(w.lR[i], dd ? 'bad' : nm ? 'warn' : 'cy'); w.lR[i].show(eOut(P(lt, T.rep + 0.6 + i * 0.2, T.rep + 1.0 + i * 0.2)));
      });
      repFlow(w, lt, eOut(P(lt, T.rep + 0.2, T.rep + 1.0)) * (mDead ? 1 - P(lt, T.down + 0.2, T.down + 0.7) : 1), [false, false, rDead]);
      // 王冠：主库 → 从库 2（提升）
      const cm = eIO(P(lt, T.pro - 0.4, T.pro + 0.4)), tp = rTop(1);
      w.cr.g.position.set(...arc([MTOP[0], MTOP[1] + 1.4 - (mDead ? 0.7 : 0), MTOP[2]], [tp[0], tp[1] + 1.4, tp[2]], cm, 3)); w.cr.g.rotation.y = lt; w.cr.show(inn(lt, T.w - 0.2));
      w.lW.show(1);
      // 写：只发主库；主库坏了、提升之后发新主库
      s.writes.forEach((b, i) => {
        const t0 = T.w - 0.4 + i * 1.7, toNew = t0 + 1.4 > T.down + 0.2;
        if (toNew && t0 < T.pro + 0.1) { b.show(0); return; }
        go(b, lt, toNew ? [[t0, [WEBX + 1.8, Y, -2]], [t0 + 1.2, [-2, Y, 1.5]], [t0 + 2.4, [RP[1][0] - 1.7, Y, RP[1][1] + 1.0]]] : [[t0, [WEBX + 1.8, Y, -2]], [t0 + 1.4, [MP[0] - 1.6, Y, MP[1] + 2.0]]], { col: C.wr });
      });
      // 读：分给从库；从库 3 坏了就绕开
      s.reads.forEach((b, i) => {
        const t0 = T.r - 0.3 + i * 0.5; if (t0 + 2.1 > d) { b.show(0); return; }
        let tg = 1 + (i % 3); if (tg === 3 && t0 + 2.1 > T.rdown + 0.2) tg = i % 2 ? 1 : 2;
        go(b, lt, readKeys(t0, i, tg), { col: (t) => (t > t0 + 1.9 ? C.ok : C.req) });
      });
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.more + 0.2), fadeOut(lt, d));
      H.card(1330, 650, 530, { tag: 'PRIMARY / REPLICA', title: 'Write primary, read replicas', lines: [['All changes go to the primary', H.COL.amber], ['Reads spread over many replicas', H.COL.cyan]], color: H.COL.indigo, a, size: 24 });
    },
  },

  // ───────── 首领：复制延迟（ch01 lag 前半） ─────────
  lag: {
    mood: 'action', stage: 'Problem · Replication lag', portrait: { view: { w: 1200 } },
    build(K) { return lagWorld(K, true); },
    update(s, lt, d, K) {
      const T = s.T;
      K.fx.mood(0xff2244, 0.5);
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(0, 4, p), lerp(14, 13, p), lerp(31, 29, p)], [3.4, 3.4, -0.5], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      K.cam.shake(0.2 * pulse(lt, T.see, T.see + 0.9, 0.15));
      const arrW = T.w + 1.6, mNew = lt > arrW;
      lagBase(s, lt, mNew, false, P(lt, arrW, arrW + 40), lt > arrW);
      s.lagL.set(`Replica behind ${(Math.max(0, lt - arrW) * 0.25).toFixed(1)}s (example)`).show(lt > T.slow ? inn(lt, T.slow) : 0);
      // 写主库 → 立刻刷新读从库（旧）
      const gw = [ME[0] - 1, Y, ME[2] - 1.2];
      const pw = go(s.b[0], lt, [[T.w, gw], [arrW, [LMP[0] + 1.6, Y, LMP[1] + 1.8]]], { col: C.wr, ei: 0.4 });
      follow(s.lb[0], pw, 1.7, pw ? 1 - P(lt, arrW - 0.9, arrW - 0.6) : 0); s.lb[0].set('Change to B', '#ffe7b0');
      const back = T.f + 1.8, ks = [[T.f, gw], [T.f + 1.5, [LRP[0] - 1.6, Y, LRP[1] + 1.8]], [back, [LRP[0] - 1.6, Y, LRP[1] + 1.8]], [back + 1.4, [1.2, Y, 7.2]]];
      const pr = go(s.b[1], lt, ks, { col: (t) => (t > back ? C.bad : C.req), ei: 0.4 });
      follow(s.lb[1], pr, 1.7, pr ? 1 - P(lt, back + 0.5, back + 0.8) : 0); s.lb[1].set(lt > back ? 'A (old)' : 'Read', lt > back ? '#ffd1d6' : '#cff6ff'); sty(s.lb[1], lt > back ? 'bad' : 'cy');
      const seeOld = eOut(P(lt, back + 1.2, back + 1.5));
      s.see.g.position.set(ME[0] - 2.8, ME[1] + 2.4, ME[2] + 0.5); s.see.set('Sees: A ?!', '#ffd1d6'); sty(s.see, 'bad'); s.see.show(seeOld);
      s.me.tint(seeOld > 0.5 ? C.bad : C.req, 0.35);
      [2, 3].forEach((i) => { s.b[i].show(0); s.lb[i].show(0); }); s.other.show(0); s.lo.show(0); s.wait.show(0);
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.see + 0.6), fadeOut(lt, d));
      H.card(1330, 560, 530, { tag: 'REPLICATION LAG', title: 'The new name reverted', lines: [['Primary v42 · replica still v41', H.COL.ink], ['Read hits replica → old value A', H.COL.red]], color: H.COL.red, a, size: 24 });
    },
  },

  // ───────── 反击：读己之写（ch01 lag 后半） ─────────
  ryw: {
    mood: 'action', stage: 'Solution · Read your own writes', portrait: { view: { w: 1180 } },
    build(K) { return lagWorld(K, false); },
    update(s, lt, d, K) {
      const T = s.T;
      K.fx.mood(0xff2244, 0.3 * (1 - P(lt, 0, 1.6)));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(2, 4, p), lerp(14, 14, p), lerp(32, 30, p)], [2.4, 3.2, 0], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const caught = T.caught;
      lagBase(s, lt, true, lt > caught, P(lt, -6, caught), lt < caught + 0.1);
      s.lagL.show(0);
      const gw = [ME[0] - 1, Y, ME[2] - 1.2];
      // 别的用户读从库，看到 A：读己之写不管别人
      const o0 = T.scope, ob = o0 + 1.6, ko = [[o0, [OTH[0] - 0.4, Y, OTH[2] - 1.2]], [ob, [LRP[0] + 1.2, Y, LRP[1] + 2.2]], [ob + 0.3, [LRP[0] + 1.2, Y, LRP[1] + 2.2]], [ob + 1.8, [OTH[0] - 0.3, Y, OTH[2] - 1.0]]];
      const po = go(s.b[3], lt, ko, { col: (t) => (t > ob + 0.3 ? 0x9a9ac8 : C.req), ei: 0.35 });
      follow(s.lb[3], po, 1.7, po && lt > ob + 0.3 ? 1 : 0); s.lb[3].set('A', '#e0e1ff'); sty(s.lb[3], 'name');
      s.other.at(...OTH).face(Math.PI * 1.1).tint(0x8f8fd8, 0.3).squash(1).show(1);
      s.lo.g.position.set(OTH[0] + 0.3, Y + 2.1, OTH[2]); s.lo.set(lt > ob + 1.4 ? 'Others see A: allowed' : 'Other users', '#e0e1ff'); s.lo.show(inn(lt, o0 - 0.3) * (1 - P(lt, T.m - 0.2, T.m + 0.2)));
      // 一：写完后一小段时间，读主库
      const bm = T.m + 1.5, km = [[T.m, gw], [bm, [LMP[0] + 1.6, Y, LMP[1] + 1.8]], [bm + 0.3, [LMP[0] + 1.6, Y, LMP[1] + 1.8]], [bm + 1.7, [-1.2, Y, 7.2]]];
      const pm = go(s.b[1], lt, km, { col: (t) => (t > bm + 0.3 ? C.ok : C.req), ei: 0.4 });
      follow(s.lb[1], pm, 1.7, pm ? 1 : 0); s.lb[1].set(lt > bm + 0.3 ? 'B ✓' : 'Read primary', lt > bm + 0.3 ? '#e6ffd6' : '#ffe7b0'); sty(s.lb[1], lt > bm + 0.3 ? 'ok' : 'warn');
      // 二：带版本号读从库，没追上就等
      const tv = T.min, arr = tv + 1.5, kv = [[tv, gw], [arr, [LRP[0] - 1.6, Y, LRP[1] + 1.8]], [caught + 0.3, [LRP[0] - 1.6, Y, LRP[1] + 1.8]], [caught + 1.7, [1.4, Y, 7.0]]];
      const pv = go(s.b[2], lt, kv, { col: (t) => (t > caught + 0.3 ? C.ok : C.req), ei: 0.4 });
      follow(s.lb[2], pv, 1.7, pv ? 1 : 0); s.lb[2].set(lt > caught + 0.3 ? 'B ✓' : 'Need ≥ v42', lt > caught + 0.3 ? '#e6ffd6' : '#ffe7b0'); sty(s.lb[2], lt > caught + 0.3 ? 'ok' : 'warn');
      const wk = lt > arr && lt < caught + 0.3; s.wait.g.position.set(LRP[0] - 1.6, Y + 0.05, LRP[1] + 1.8); s.wait.show(wk ? 1 + 0.12 * Math.sin(lt * 8) : 0);
      s.alt.flow(lt).draw(eOut(P(lt, T.or - 0.2, T.or + 0.6)));
      s.altL.show(inn(lt, T.or + 0.2));
      // 版本令牌
      s.tok.g.position.set(ME[0] + 3.8, ME[1] + 1.0, ME[2]); s.tok.show(pulse(lt, T.ver, d, 0.3));
      s.b[0].show(0); s.lb[0].show(0);
      const ok1 = pulse(lt, bm + 1.6, T.ver, 0.25), ok2 = eOut(P(lt, caught + 1.6, caught + 1.9));
      s.see.g.position.set(ME[0] - 4.0, ME[1] + 1.4, ME[2] + 0.5); s.see.set('Sees: B ✓', '#e6ffd6'); sty(s.see, 'ok'); s.see.show(Math.max(ok1, ok2));
      s.me.tint(C.req, 0.35);
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.def + 0.4), fadeOut(lt, d));
      H.card(1330, 400, 530, { tag: 'READ YOUR WRITES', title: 'Never see your old data', lines: [['Just after writing: read primary', lt > s.T.m ? H.COL.ink : H.COL.dim], ['With a version: at least v42', lt > s.T.ver ? H.COL.ink : H.COL.dim], ['Behind: wait, or read primary', lt > s.T.wait ? H.COL.ink : H.COL.dim], ['A fixed 1 s is a rule of thumb', lt > s.T.or + 1.2 ? H.COL.amber : H.COL.dim]], color: H.COL.lime, a, size: 23 });
    },
  },

  // ───────── 换个场景：Leader / Follower 与 ISR（ch19 replicate） ─────────
  leader: {
    mood: 'calm', stage: 'New scene · Message queue replicas',
    build(K) {
      place(K.root, island({ r: 14.5, seed: 81, tiles: true }), 0, 0, 0);
      const ZR = [-6, -2, 2, 6], X0 = -2.5, CELL = 1.4, ST0 = 9, N = 7;
      const rails = ZR.map((z) => place(K.root, rail(N, { cell: CELL, start: ST0, w: 1.8 }), X0, Y, z));
      const brk = ZR.map((z, i) => place(K.root, tower({ h: 2.6, w: 2.2, d: 2.2, color: i ? 0x33437e : 0x463a7e, seed: 41 + i, roof: false }), X0 - 3.4, Y, z));
      const bl = ZR.map((z, i) => tag(K.root, i ? `Replica ${i + 1} · Follower` : 'Replica 1 · Leader', i ? 'cy' : 'warn', 0.58, X0 - 3.4, Y + 4.0, z));
      const cr = place(K.root, crown(PAL.amber, 0.9), X0 - 3.4, Y + 3.0, ZR[0]);
      const prod = place(K.root, tower({ h: 4.4, w: 2.6, d: 2.6, color: 0x463a7e, seed: 45 }), -12, Y, -6);
      const lProd = tag(K.root, 'Producer', 'name', 0.62, -12, Y + 5.4, -4.6);
      const T = { w: K.say('Producers write only to the leader'), pull: K.say('followers pull from it'), c13: K.say('The committed offset is thirteen'), two: K.say('has two more messages'), up: K.say('Replicas two and three keep up'), isr: K.say('they stay in the in-sync replica set'), lag: K.say('Replica four is too far behind'), out: K.say('removed for now'), commit: K.say('A message is committed only when') };
      const has = [{}, {}, {}, {}];
      for (let o = 9; o <= 12; o++) { has[0][o] = -1; has[1][o] = -1; has[2][o] = -1; }
      has[3][9] = -1; has[3][10] = -1;
      has[0][13] = T.w + 0.3; has[1][13] = T.pull + 0.3; has[2][13] = T.pull + 0.7; has[3][11] = T.pull + 1.6;
      has[0][14] = T.two + 0.1; has[0][15] = T.two + 0.8; has[1][14] = T.up - 0.6; has[2][14] = T.up - 0.3; has[1][15] = T.up + 0.1; has[2][15] = T.up + 0.4;
      const bits = ZR.map(() => Array.from({ length: N }, () => place(K.root, bit({ color: C.msg, scale: 0.68 }))));
      const flyP = [0, 1, 2].map(() => place(K.root, bit({ color: C.msg, scale: 0.68 })));
      const wall = new THREE.Group(); K.root.add(wall);
      const wp = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 2.2), glowMat(PAL.lime, 0.8, { opacity: 0.22, additive: true, side: THREE.DoubleSide })); wp.rotation.y = Math.PI / 2; wp.position.y = 1.1; wall.add(wp);
      const wb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 15.6), glowMat(PAL.lime, 2.4)); wb.position.y = 2.2; wall.add(wb);
      const wb2 = wb.clone(); wb2.position.y = 0.4; wall.add(wb2);
      const lWall = tag(K.root, 'Committed · 13', 'ok', 0.62), lUnc = tag(K.root, 'Uncommitted', 'warn', 0.58);
      const isr = new THREE.Group(); K.root.add(isr); const im = glowMat(PAL.amber, 2.0);
      const iE = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), im); isr.add(m); return m; });
      const lIsr = tag(K.root, 'ISR', 'warn', 0.8, 0, 0, 0, MONO);
      const lLag = tag(K.root, 'Too far behind · out of ISR', 'bad', 0.6);
      const pulls = ZR.slice(1).map(() => place(K.root, cube(PAL.indigo, 0.3)));
      return { ZR, X0, CELL, ST0, N, rails, brk, bl, cr, prod, lProd, has, bits, flyP, wall, lWall, lUnc, isr, iE, lIsr, lLag, pulls, T };
    },
    update(s, lt, d, K) {
      const T = s.T, p = eIO(P(lt, 0, d));
      K.cam.set([lerp(13, 11, p), lerp(21.5, 21, p), lerp(23, 24, p)], [lerp(0.6, 1.8, p), 0.8, 0.3], 40);
      K.fx.dof(0.5, 0.3, 1.8);
      const cx = (o) => s.X0 + (o - s.ST0) * s.CELL;
      s.prod.blink(lt); s.brk.forEach((b) => b.blink(lt)); s.bl.forEach((l) => l.show(1)); s.lProd.show(1);
      s.cr.g.rotation.y = lt; s.cr.g.position.y = Y + 3.2 + Math.sin(lt * 2) * 0.08; s.cr.show(1);
      const committed = lt > T.commit + 0.3 ? lerp(13, 15, eIO(P(lt, T.commit + 0.3, T.commit + 1.1))) : 13;
      const lag = P(lt, T.out - 0.1, T.out + 0.6);
      let fi = 0; s.flyP.forEach((f) => f.show(0));
      s.ZR.forEach((z, r) => {
        const z2 = z + (r === 3 ? eOut(lag) * 1.6 : 0);
        s.rails[r].g.position.z = z2; s.brk[r].g.position.z = z2; s.bl[r].g.position.z = z2;
        s.bits[r].forEach((b, i) => {
          const o = s.ST0 + i, ta = s.has[r][o];
          if (ta === undefined || lt < ta) { b.show(0); return; }
          const fresh = lt - ta < 0.15, unc = o > committed + 0.01 && lt > T.c13;
          b.at(cx(o), Y + 0.45, z2 - 0.3).face(0.4).tint(r === 3 && lag > 0.5 ? 0x8a6a8a : unc ? PAL.amber : C.msg, unc ? 0.4 : 0.32).squash(fresh ? 0.7 : 1).show(1);
        });
        for (let i = 0; i < s.N; i++) s.rails[r].pad(i, PAL.cyan, s.ST0 + i <= committed && lt > T.c13 && (r < 3 || s.ST0 + i <= 10) ? 0.45 : 0.1);
        s.rails[r].color(r === 3 && lag > 0.5 ? PAL.red : PAL.cyan, r === 3 && lag > 0.5 ? 1.0 : 1.5);
        if (r > 0) {
          let pk = 0;
          for (const [os, ta] of Object.entries(s.has[r])) {
            if (ta < 0) continue; const o = +os, k = P(lt, ta - 0.6, ta);
            if (k > 0 && k < 1 && fi < s.flyP.length) s.flyP[fi++].at(...arc([cx(o), Y + 0.45, s.ZR[0] - 0.3], [cx(o), Y + 0.45, z2 - 0.3], eIO(k), 2.6)).face(0).tint(C.msg).show(1);
            const kq = P(lt, ta - 1.0, ta - 0.6); if (kq > 0 && kq < 1) { pk = 1; s.pulls[r - 1].at(s.X0 - 2.2, Y + 2.6 + hop(kq) * 0.8, lerp(z2, s.ZR[0], eIO(kq))); }
          }
          s.pulls[r - 1].show(pk);
        }
      });
      for (const o of [13, 14, 15]) { const ta = s.has[0][o], k = P(lt, ta - 0.8, ta); if (k > 0 && k < 1 && fi < s.flyP.length) s.flyP[fi++].at(...arc([-10.6, Y + 3.5, -6], [cx(o), Y + 0.45, s.ZR[0] - 0.3], eIO(k), 3.5)).face(Math.PI / 2).tint(C.msg).show(1); }
      const wa = eOut(P(lt, T.c13 - 0.2, T.c13 + 0.4)), wx = cx(committed) + s.CELL / 2;
      s.wall.position.set(wx, Y + 0.2, 0.8); s.wall.visible = wa > 0.01; s.wall.scale.set(1, Math.max(0.01, wa), 1);
      s.lWall.g.position.set(wx, Y + 3.3, -8.6); s.lWall.set(`Committed · ${Math.round(committed)}`).show(wa);
      s.lUnc.g.position.set(cx(14.5), Y + 2.0, s.ZR[0] - 0.3); s.lUnc.show(pulse(lt, T.two + 0.9, T.commit + 0.4, 0.25));
      const ia = eOut(P(lt, T.up - 0.4, T.up + 0.3)), zf = lerp(8.4, 3.6, eIO(lag)), zb = -7.6, xl = s.X0 - 5.2, xr = cx(15) + 1.3;
      const E = [[(xl + xr) / 2, zb, xr - xl, 0.12], [(xl + xr) / 2, zf, xr - xl, 0.12], [xl, (zb + zf) / 2, 0.12, zf - zb], [xr, (zb + zf) / 2, 0.12, zf - zb]];
      s.iE.forEach((m, i) => { const [x, z, w, dd] = E[i]; m.position.set(x, Y + 0.08, z); m.scale.set(w, 1, dd); });
      s.isr.visible = ia > 0.01; setGlow(s.iE[0].material, PAL.amber, 2.0 * ia + 0.3 * pulse(lt, T.isr - 0.2, T.isr + 0.8, 0.2));
      s.lIsr.g.position.set(xr + 0.2, Y + 0.6, zb - 0.4); s.lIsr.show(ia);
      s.lLag.g.position.set(cx(10), Y + 2.2, s.ZR[3] + 1.6 * eOut(lag) - 0.3); s.lLag.show(pulse(lt, T.lag + 0.2, d - 0.3, 0.25));
    },
    hud(s, lt, d, H) {
      const a = Math.min(inn(lt, s.T.commit - 0.2), fadeOut(lt, d));
      H.card(1370, 330, 490, { tag: 'COMMIT', title: 'Committed = all ISR have it', lines: [['ISR: replicas that keep up', H.COL.ink], ['Slow ones leave, no hold-up', H.COL.mute]], color: H.COL.lime, a, size: 23 });
    },
  },

  // ───────── 首领：Leader 宕机（ch19 acks 前半：ACK=0 / 1） ─────────
  acks: {
    mood: 'action', stage: 'Problem · The leader crashes', portrait: { view: { w: 1100 } },
    build(K) {
      const w = ackWorld(K);
      const msg = [0, 1].map(() => place(K.root, bit({ color: C.msg, scale: 0.9 })));
      const ack = place(K.root, cube(PAL.lime, 0.45));
      const poof = place(K.root, burst({ color: PAL.red, n: 12, size: 0.1, spread: 1, up: 1 }));
      const lLost0 = tag(K.root, 'Lost? Nobody knows', 'bad', 0.62, -5.5, Y + 3.8, 2.2);
      const lGone = tag(K.root, 'Confirmed, yet lost!', 'bad', 0.66, -5.5, Y + 3.6, 2);
      const lNo = tag(K.root, '✕ Message missing', 'bad', 0.6, SP[1][0], Y + 6.7, SP[1][1]);
      const T = { ack: K.say('The ACK setting decides', -0.4), a0: K.say('ACK zero'), l0: K.say('know if it\'s lost'), a1: K.say('ACK one'), recv: K.say('the leader confirms on receipt'), x: K.say('it crashes before it can replicate', 0.2), nw: K.say('The new leader doesn\'t have', -0.4), gone: K.say('A confirmed message', -0.2) };
      return { w, msg, ack, poof, lLost0, lGone, lNo, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      K.fx.mood(0xff2244, 0.5 + 0.15 * pulse(lt, T.x, d, 0.3));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-1, 2, p), lerp(17, 16, p), lerp(29, 28, p)], [2.4, 3.0, 0.5], 38);
      K.fx.dof(0.5, 0.28, 1.8);
      K.cam.shake(0.3 * pulse(lt, T.x - 0.1, T.x + 0.8, 0.15));
      const crashed = lt > T.x, ck = crashed ? eOut(P(lt, T.x, T.x + 0.7)) : 0, cm = eIO(P(lt, T.nw - 0.6, T.nw + 0.2));
      ackBase(w, lt, ck, cm);
      w.boom.play(P(lt, T.x, T.x + 1.1)); w.lDown.show(pulse(lt, T.x + 0.3, d, 0.2));
      w.pullB.forEach((b) => b.flow(lt).draw(1).alpha(crashed ? 0.2 : 0.6));
      w.mode.set(lt < T.a1 - 0.2 ? 'ACK = 0' : 'ACK = 1').show(inn(lt, T.ack - 0.2));
      // ACK=0：发出就不管，半路丢了
      { const b = s.msg[0], ts = T.a0 + 0.4, k = P(lt, ts, ts + 1.0); if (k > 0 && k < 1) b.at(...arc(POUT, [-5, Y + 2.2, 2.0], k, 2.5)).face(Math.PI / 2).tint(k > 0.85 ? PAL.red : C.msg, 0.45).show(1 - P(k, 0.85, 1)); else b.show(0); s.poof.at(-5, Y + 2.2, 2.0).play(P(lt, ts + 0.85, ts + 1.6)); }
      s.lLost0.show(pulse(lt, T.l0 - 0.3, T.a1 - 0.2, 0.25));
      // ACK=1：Leader 收下就回执，随后宕机
      { const b = s.msg[1], ts = T.a1 + 0.3, k = P(lt, ts, ts + 0.9);
        if (lt < ts) b.show(0);
        else if (k < 1) b.at(...arc(POUT, sTop(0), eIO(k), 3)).face(Math.PI / 2).tint(C.msg).show(1);
        else { const f = crashed ? P(lt, T.x, T.x + 0.9) : 0, tp = sTop(0); b.at(tp[0] + f * 1.5, tp[1] - ck * 1.0 + hop(f) * 1.5 - f * f * 3, tp[2]).face(Math.PI / 2).tint(crashed ? PAL.red : C.msg, 0.45).show(1 - P(f, 0.6, 1)); } }
      const ak = P(lt, T.recv + 0.6, T.recv + 1.3);
      if (ak > 0 && ak < 1) s.ack.at(...arc(sTop(0), POUT, eIO(ak), 2.5)).show(1); else s.ack.show(0);
      const ps = lt < T.a1 ? (lt > T.a0 + 0.6 ? '✓ Sent (no reply needed)' : '') : (lt > T.recv + 1.3 ? '✓ Confirmed' : '');
      w.lProdS.set(ps).show(ps ? 1 : 0);
      s.lNo.show(pulse(lt, T.nw + 0.2, d, 0.25));
      s.lGone.show(pulse(lt, T.gone, d, 0.25));
    },
    hud(s, lt, d, H) { ackPanel(H, lt, d, s.T.ack, [s.T.a0, s.T.a1, Infinity], lt < s.T.a1 - 0.2 ? 0 : 1, 2); },
  },

  // ───────── 反击：ACK=all（ch19 acks 后半） ─────────
  all: {
    mood: 'action', stage: 'Solution · ACK = all', portrait: { view: { w: 1100 }, hud: [1320, 350, 1870, 814] },
    build(K) {
      const w = ackWorld(K);
      const msg = place(K.root, bit({ color: C.msg, scale: 0.9 }));
      const copies = [1, 2].map(() => place(K.root, bit({ color: C.msg, scale: 0.8 })));
      const ack = place(K.root, cube(PAL.lime, 0.45));
      const lNew = tag(K.root, 'New leader ✓ has the message', 'ok', 0.62, SP[1][0], Y + 6.7, SP[1][1]);
      const T = { all: K.say('ACK all'), sync: K.say('every ISR replica is in sync', -0.4), conf: K.say('only then confirm'), x2: K.say('If the leader crashes again', -0.2), nw: K.say('the new leader has the message too', -0.6), slow: K.say('it\'s the slowest'), trade: K.say('The three ACK settings'), pre: K.say('One condition'), min: K.say('a minimum number of in-sync replicas', -0.3), no: K.say('never elect a lagging replica', -0.3) };
      T.ack2 = Math.max(T.conf + 0.1, T.all + 2.9);
      return { w, msg, copies, ack, lNew, T };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w;
      K.fx.mood(0xff2244, 0.3 * pulse(lt, T.x2, T.nw + 0.6, 0.2));
      const rw = pulse(lt, -0.1, 0.7, 0.2); K.fx.flash(0.6, 0.8, 1, rw * 0.3);
      const cam = camK(lt, [[0, [2, 16, 28], [2.4, 3.0, 0.5]], [T.nw + 0.6, [1, 16, 28], [2.4, 3.0, 0.5]], [d, [-1, 17, 29], [2.6, 3.0, 0.5]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.28, 1.8);
      K.cam.shake(0.3 * pulse(lt, T.x2 - 0.1, T.x2 + 0.8, 0.15));
      const crashed = lt > T.x2, ck = crashed ? eOut(P(lt, T.x2, T.x2 + 0.7)) : 0, cm = eIO(P(lt, T.nw - 0.6, T.nw + 0.2));
      ackBase(w, lt, ck, cm);
      w.boom.play(P(lt, T.x2, T.x2 + 1.1)); w.lDown.show(pulse(lt, T.x2 + 0.3, d, 0.2));
      w.pullB.forEach((b) => b.flow(lt).draw(eOut(P(lt, T.all + 0.6, T.all + 1.2))).alpha(crashed ? 0.25 : 1));
      w.mode.set('ACK = all').show(1);
      // 消息：写 Leader → Follower 拉齐 → 回执
      { const ts = T.all + 0.2, k = P(lt, ts, ts + 0.9), tp = sTop(0);
        if (lt < ts) s.msg.show(0);
        else if (k < 1) s.msg.at(...arc(POUT, tp, eIO(k), 3)).face(Math.PI / 2).tint(C.msg).show(1);
        else s.msg.at(tp[0], tp[1] - ck * 1.0, tp[2]).face(Math.PI / 2).tint(crashed ? PAL.red : C.msg, 0.4).show(1 - P(lt, T.x2 + 0.3, T.x2 + 0.9)); }
      s.copies.forEach((b, i) => {
        const tc = T.all + 1.3 + i * 0.5, k = P(lt, tc, tc + 0.7);
        if (lt < tc) { b.show(0); return; }
        const tp = sTop(i + 1), ls = i === 0 && lt > T.nw; b.at(...arc(sTop(0), [tp[0], tp[1] + (ls ? 0.1 : 0), tp[2]], eIO(k), 2.6)).face(0.3).tint(ls ? PAL.lime : C.msg, ls ? 0.6 : 0.32).show(1);
      });
      const ak = P(lt, T.ack2, T.ack2 + 0.7);
      if (ak > 0 && ak < 1) s.ack.at(...arc(sTop(0), POUT, eIO(ak), 2.5)).show(1); else s.ack.show(0);
      const ps = lt > T.ack2 + 0.7 ? '✓ Confirmed (all ISR)' : lt > T.all + 0.3 ? '… Waiting for ISR' : '';
      w.lProdS.set(ps, ps.startsWith('…') ? '#ffe7b0' : '#e6ffd6'); sty(w.lProdS, ps.startsWith('…') ? 'warn' : 'ok'); w.lProdS.show(ps ? 1 : 0);
      s.lNew.show(pulse(lt, T.nw + 0.2, d, 0.25));
    },
    hud(s, lt, d, H) {
      const T = s.T;
      ackPanel(H, lt, d, T.slow - 0.4, [T.slow - 0.4, T.slow - 0.2, T.slow], 2, 3, [[T.pre, 'The ISR must hold more than the leader'], [T.min, 'Set a minimum in-sync replica count'], [T.no, 'Never elect a lagging replica']]);
      const r = pulse(lt, -0.1, 1.0, 0.2);
      if (r > 0) { H.x.save(); H.x.globalAlpha = r; for (let i = 0; i < 18; i++) { H.x.fillStyle = `rgba(160,220,255,${0.05 + rnd(i + Math.floor(lt * 20)) * 0.08})`; H.x.fillRect(0, rnd(i * 3 + Math.floor(lt * 30)) * 1080, 1920, 2 + rnd(i) * 6); } H.x.restore(); H.txt('↺ Try another way', 960, 560, { size: 64, weight: 800, align: 'center', color: '#bfe8ff', a: r, glow: 24 }); }
    },
  },

  // ───────── 新做：主库宕机，提升哪个从库 ─────────
  failover: {
    mood: 'action', stage: 'Failover · Which replica to promote', portrait: { view: { w: 1180 } },
    build(K) {
      const R = K.root;
      place(R, island({ r: 15, seed: 17, tiles: true }), 0, 0, 0);
      const FM = [-6, -3], FR = [[0.8, -7], [4.6, 3]];
      const M = place(R, silo({ r: 1.9, h: 4.2, color: PAL.amber }), FM[0], Y, FM[1]);
      const reps = FR.map(([x, z]) => place(R, silo({ r: 1.5, h: 3.4, color: PAL.cyan }), x, Y, z));
      const cr = place(R, crown(PAL.amber, 1.1));
      const boom = place(R, burst({ color: PAL.red, n: 30, spread: 3, up: 3, seed: 5 }), FM[0], Y + 3, FM[1]);
      const pos = [tag(R, '', 'warn', 0.62, FM[0] - 4.2, Y + 2.6, FM[1], MONO), ...FR.map(([x, z]) => tag(R, '', 'cy', 0.62, x, Y + 5.6, z, MONO))];
      const nm = [tag(R, 'Primary', 'warn', 0.56, FM[0], Y - 0.1, FM[1] + 3.0), tag(R, 'Replica 1', 'cy', 0.56, FR[0][0], Y - 0.1, FR[0][1] + 2.6), tag(R, 'Replica 2', 'cy', 0.56, FR[1][0], Y - 0.1, FR[1][1] + 2.6)];
      // 主库上的写：116–120（从库 1 只到 115，从库 2 到 119）
      const tail = [116, 117, 118, 119, 120].map(() => place(R, cube(PAL.amber, 0.5)));
      const tailL = [116, 117, 118, 119, 120].map((n) => tag(R, String(n), 'info', 0.44, 0, 0, 0, MONO));
      const lost = place(R, burst({ color: PAL.red, n: 26, spread: 2.4, up: 2, seed: 8 }));
      const lLost = tag(R, '✕ 116–120 lost', 'bad', 0.66, FM[0] + 0.5, Y + 8.0, FM[1]);
      const scan = FR.map(([x, z]) => place(R, ring(2.3, { color: PAL.amber, w: 0.12, k: 2.2 }), x, Y + 0.05, z));
      const fix = place(R, cube(PAL.lime, 0.5)), fixL = tag(R, 'Script restores 120', 'ok', 0.56);
      const cg = place(R, cage(2.7, 5.8), FM[0], Y, FM[1]);
      const lIso = tag(R, 'Old primary · isolated, no writes', 'bad', 0.6, FM[0], Y + 7.6, FM[1]);
      const stray = place(R, bit({ color: C.wr, scale: 0.9 }));
      const T = { crash: K.say('The primary goes down', -0.2), which: K.say('Which replica do you promote'), notNew: K.say('A replica may not be up to date', -0.2), wrong: K.say('Promote one that lags behind', -0.3), lost: K.say('received are lost', -0.3), right: K.say('So before switching', -0.2), pos: K.say('replication position', -0.2), pick: K.say('pick the newest', -0.2), fix: K.say('fill the gaps', -0.3), old: K.say('When the old primary returns', -0.2), iso: K.say('isolate it', -0.2), dbl: K.say('Preventing two primaries') };
      return { FM, FR, M, reps, cr, boom, pos, nm, tail, tailL, lost, lLost, scan, fix, fixL, cg, lIso, stray, T };
    },
    update(s, lt, d, K) {
      const T = s.T, FM = s.FM, FR = s.FR;
      const cam = camK(lt, [[0, [-2, 17, 27], [0.5, 3.0, -1.5]], [T.wrong, [-1, 17, 26], [0.8, 3.0, -1.5]], [T.right + 0.6, [1, 18, 28], [2.4, 3.0, -1.5]], [T.old, [0, 17, 27], [2.0, 3.0, -1.5]], [d, [-1, 17, 27], [2.0, 3.0, -1.5]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      const bad = pulse(lt, T.lost - 0.2, T.right + 0.3, 0.3);
      K.fx.mood(0xff2244, 0.4 * bad);
      const rw = pulse(lt, T.right - 0.1, T.right + 0.7, 0.2); K.fx.flash(0.6, 0.8, 1, rw * 0.3);
      K.cam.shake(0.25 * (pulse(lt, T.crash, T.crash + 0.9, 0.15) + pulse(lt, T.lost, T.lost + 0.8, 0.15)));
      // 主库：宕机 → 回来（被隔离）
      const back = lt > T.old, down = lt > T.crash + 0.1 && !back;
      const sink = down ? eOut(P(lt, T.crash + 0.1, T.crash + 0.8)) : back ? 1 - eOut(P(lt, T.old, T.old + 0.8)) : 0;
      s.M.g.position.y = Y - sink * 1.0; s.M.g.rotation.z = sink * 0.3;
      s.M.color(down ? PAL.red : back ? 0x8a8ab0 : PAL.amber).fill(down ? 0.05 : 0.6);
      s.boom.play(P(lt, T.crash + 0.1, T.crash + 1.2));
      // 复制位点（示意）
      const fixed = lt > T.fix + 1.2;
      const posTxt = ['Position 120', 'Position 115', fixed ? 'Position 120 ✓' : 'Position 119'];
      s.pos.forEach((l, i) => { l.set(posTxt[i]); sty(l, i === 0 ? (down ? 'bad' : 'warn') : i === 2 && fixed ? 'ok' : 'cy'); });
      s.pos[0].show(inn(lt, 0.5) * (1 - P(lt, T.old - 0.3, T.old)));
      const posOn = inn(lt, T.notNew) * (1 - pulse(lt, T.lost + 0.2, T.right, 0.2) * 0);
      s.pos[1].show(posOn); s.pos[2].show(posOn);
      // 王冠：错误路线 → 从库 1；读档重来 → 从库 2
      const mt = [FM[0], Y + 4.2 + 1.4, FM[1]], top = (i) => [FR[i][0], Y + 3.4 + 1.3, FR[i][1]];
      let cp = mt;
      if (lt > T.crash) cp = [mt[0], mt[1] + 1.2 + Math.sin(lt * 3) * 0.2, mt[2]];
      if (lt > T.wrong - 0.2 && lt < T.right) cp = arc(cp, top(0), eIO(P(lt, T.wrong - 0.2, T.wrong + 0.6)), 3);
      if (lt > T.pick - 0.2) cp = arc([mt[0], mt[1] + 1.2, mt[2]], top(1), eIO(P(lt, T.pick - 0.2, T.pick + 0.6)), 3);
      s.cr.g.position.set(...cp); s.cr.g.rotation.y = lt; s.cr.show(1);
      const promo1 = lt > T.wrong + 0.4 && lt < T.right, promo2 = lt > T.pick + 0.4;
      s.reps.forEach((r, i) => r.color((i === 0 && promo1) || (i === 1 && promo2) ? PAL.amber : PAL.cyan).fill(i === 0 ? 0.45 : fixed ? 0.6 : 0.55));
      s.nm[0].set(back ? 'Old primary' : 'Primary'); s.nm[1].set(promo1 ? 'Replica 1 → new primary' : 'Replica 1'); sty(s.nm[1], promo1 ? 'warn' : 'cy'); s.nm[2].set(promo2 ? 'Replica 2 → new primary' : 'Replica 2'); sty(s.nm[2], promo2 ? 'warn' : 'cy');
      s.nm.forEach((l) => l.show(1));
      // 未复制的尾巴：116–120 悬在主库上；错误路线下炸掉
      const lostK = P(lt, T.lost, T.lost + 0.4), gone = lt > T.lost && lt < T.right;
      s.tail.forEach((c, i) => {
        const n = 116 + i, x = FM[0] - 2 + i * 1.0, y = Y + 5.6 + (down ? -sink * 1.0 : 0), z = FM[1] + 1.8;
        let vis = inn(lt, T.notNew + 0.3 + i * 0.1) * (gone ? 1 - lostK : 1);
        vis *= n === 120 ? (lt > T.fix ? 0 : 1) : 1 - P(lt, T.pick + 0.2, T.pick + 0.7); // 116–119 从库 2 已有，只差 120
        c.at(x, y, z).color(gone || bad > 0.4 ? PAL.red : PAL.amber).show(vis * (back ? 1 - P(lt, T.old, T.old + 0.4) : 1));
        s.tailL[i].g.position.set(x, y + 0.9, z); s.tailL[i].show(vis > 0.5 && !back ? 1 : 0);
      });
      s.lost.at(FM[0], Y + 5.6, FM[1] + 1.8).play(P(lt, T.lost, T.lost + 1.1));
      s.lLost.show(pulse(lt, T.lost + 0.2, T.right, 0.25));
      // 确认位点：扫描两台从库
      s.scan.forEach((r, i) => { r.show(pulse(lt, T.pos, T.pick + 0.6, 0.25)); r.color(i === 1 && lt > T.pick - 0.2 ? PAL.lime : PAL.amber, 2.0 + 0.6 * Math.sin(lt * 6)); });
      // 恢复脚本补 120
      const fk = P(lt, T.fix, T.fix + 1.2), fp = arc([FM[0] + 2, Y + 5.6, FM[1] + 1.8], top(1), eIO(fk), 3);
      s.fix.at(...fp).show(fk > 0 && fk < 1 ? 1 : 0); s.fixL.g.position.set(fp[0], fp[1] + 1.1, fp[2]); s.fixL.show(fk > 0.02 && fk < 0.98 ? 1 : pulse(lt, T.fix + 1.2, T.old, 0.2)); if (fk >= 1) s.fixL.g.position.set(top(1)[0], top(1)[1] + 2.2, top(1)[2]);
      // 旧主库回来：隔离罩；一条写请求被挡回
      s.cg.show(eBack(P(lt, T.iso, T.iso + 0.6)));
      s.lIso.show(pulse(lt, T.iso + 0.4, d, 0.3));
      const sk = P(lt, T.iso + 0.8, T.iso + 2.4);
      if (sk > 0 && sk < 1) { const pA = [FM[0] - 8, Y, FM[1] + 6], pB = [FM[0] - 2.6, Y, FM[1] + 1.8]; const q = sk < 0.6 ? mix(pA, pB, eIO(sk / 0.6)) : arc(pB, [FM[0] - 5, Y, FM[1] + 4.5], (sk - 0.6) / 0.4, 1.2); s.stray.at(...q).face(0.8).tint(sk > 0.6 ? PAL.red : C.wr, 0.4).squash(1).show(1); } else s.stray.show(0);
    },
    hud(s, lt, d, H) {
      const T = s.T, a = Math.min(inn(lt, T.right + 0.6), fadeOut(lt, d));
      H.card(1330, 330, 530, { tag: 'FAILOVER', title: 'Check positions first', lines: [['① Check every replica\'s position', lt > T.pos ? H.COL.ink : H.COL.dim], ['② Promote the newest', lt > T.pick ? H.COL.ink : H.COL.dim], ['③ Fill gaps with a script', lt > T.fix ? H.COL.ink : H.COL.dim], ['④ Isolate old primary · Lesson 16', lt > T.iso ? H.COL.amber : H.COL.dim], ['Positions are examples', H.COL.mute]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 新做：代价与边界 ─────────
  cost: {
    mood: 'calm', stage: 'Cost · The limits of replication', portrait: { view: { w: 1200 } },
    build(K) {
      const R = K.root;
      place(R, island({ r: 16, seed: 23, tiles: true }), 0, 0, 0);
      // 左：同一机架 vs 分散到三个机架
      const SAME = [-12, -6.5], SPR = [[-5, -7], [-1, -7], [3, -7]];
      const rS = place(R, rack(), SAME[0], Y, SAME[1]);
      const sS = [-1.6, 0, 1.6].map((dx) => place(R, silo({ r: 0.6, h: 1.6, color: PAL.cyan, layers: 2 }), SAME[0] + dx, Y, SAME[1] + 2.2));
      const rP = SPR.map(([x, z]) => place(R, rack(), x, Y, z));
      const sP = SPR.map(([x, z]) => place(R, silo({ r: 0.6, h: 1.6, color: PAL.cyan, layers: 2 }), x, Y, z + 2.2));
      const plus = SPR.map(([x, z]) => tag(R, '+1 storage · +1 network', 'info', 0.5, x, Y + 2.8, z + 2.2));
      const lS = tag(R, 'Same rack', 'name', 0.58, SAME[0], Y + 5.4, SAME[1]), lP = tag(R, 'Spread across racks', 'name', 0.58, -1, Y + 5.4, -7);
      const xS = tag(R, '✕ One power cut, all gone', 'bad', 0.62, SAME[0], Y + 3.6, SAME[1] + 2.6), oP = tag(R, '✓ Two copies left', 'ok', 0.6, 1, Y + 3.2, -4.4);
      const zap = [place(R, burst({ color: PAL.red, n: 22, spread: 2, up: 2, seed: 3 }), SAME[0], Y + 3, SAME[1] + 1), place(R, burst({ color: PAL.red, n: 16, spread: 1.6, up: 2, seed: 6 }), SPR[0][0], Y + 3, SPR[0][1] + 1)];
      // 右：主库 + 从库，监控与写入
      const M = place(R, silo({ r: 1.7, h: 3.8, color: PAL.amber }), 8, Y, 2);
      const reps = [[12.5, -2.5], [13.5, 3.5]].map(([x, z]) => place(R, silo({ r: 1.2, h: 2.8, color: PAL.cyan }), x, Y, z));
      const cr = place(R, crown(PAL.amber, 1), 8, Y + 5.2, 2);
      const gg = place(R, gauge({ h: 3.6, r: 0.6, scale: 10, cap: 3, color: PAL.cyan }), 3.5, Y, 6.5);
      const lOn = tag(R, 'Database online ✓', 'ok', 0.58, 3.5, Y + 6.6, 6.5), lLag = tag(R, '', 'bad', 0.58, 3.5, Y + 5.6, 6.5, MONO);
      const ws = crowd(R, 24, C.wr), rd = crowd(R, 8);
      const lW = tag(R, 'Writes: primary only', 'warn', 0.62, 8, Y + 7.2, 2), lPart = tag(R, 'Too many writes → Lesson 7', 'warn', 0.6, 8, Y + 8.4, 2);
      const lLess = tag(R, 'Many nodes write → Lesson 8', 'name', 0.56, 13, Y + 5.8, 0.5);
      const T = { each: K.say('Each extra copy', -0.2), spread: K.say('Spread copies across racks', -0.2), same: K.say('in the same rack', -0.2), power: K.say('one power cut', -0.2), mon: K.say('Monitoring uptime', -0.2), lagT: K.say('watch replication lag too', -0.3), rw: K.say('Replication scales reads', -0.2), w: K.say('Writes still crowd into the primary', -0.4), part: K.say('you need partitioning', -0.3), less: K.say('Leaderless replication', -0.4) };
      return { SAME, SPR, rS, sS, rP, sP, plus, lS, lP, xS, oP, zap, M, reps, cr, gg, lOn, lLag, ws, rd, lW, lPart, lLess, T };
    },
    update(s, lt, d, K) {
      const T = s.T;
      const cam = camK(lt, [[0, [-9, 15, 18], [-4, 2, -4.5]], [T.power + 1.2, [-7, 16, 19], [-3.5, 2, -4.5]], [T.mon + 1.0, [6, 15, 24], [9.5, 2.6, 2]], [T.part, [7, 16, 26], [11, 3, 1.5]], [d, [7, 17, 27], [11, 3, 1.5]]]);
      K.cam.set(cam[0], cam[1], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      const L1 = 1 - eIO(P(lt, T.mon, T.mon + 0.6)), R1 = eBack(P(lt, T.mon + 0.2, T.mon + 0.9));
      const grow = (o, k) => { o.g.visible = k > 0.02; o.g.scale.set(1, Math.max(0.01, k), 1); }; // 左区讲完收起，右区再升起
      const off = lt > T.power + 0.2, flick = pulse(lt, T.power, T.power + 0.5, 0.1);
      K.fx.flash(1, 0.3, 0.3, flick * 0.15);
      // 分散副本：一份份出现，每份都有存储和网络开销
      s.sP.forEach((x, i) => { grow(x, eBack(P(lt, T.each + i * 0.5, T.each + 0.5 + i * 0.5)) * L1); const dd = i === 0 && off; x.color(dd ? PAL.red : PAL.cyan).fill(dd ? 0.05 : 0.55); });
      s.plus.forEach((l, i) => l.show(pulse(lt, T.each + 0.4 + i * 0.5, T.spread + 0.4, 0.25)));
      s.rP.forEach((r, i) => { grow(r, L1); r.power(i === 0 && off ? 0 : 1); });
      s.lP.show(inn(lt, T.spread) * L1);
      // 同一机架：三份挤在一起
      const sa = inn(lt, T.same) * L1;
      s.sS.forEach((x) => { x.g.visible = sa > 0.02; x.g.scale.set(1, Math.max(0.01, sa), 1); x.color(off ? PAL.red : PAL.cyan).fill(off ? 0.05 : 0.55); });
      s.rS.g.visible = sa > 0.02; s.rS.g.scale.set(1, Math.max(0.01, sa), 1); s.rS.power(off ? 0 : 1);
      s.lS.show(sa);
      s.zap.forEach((z) => z.play(P(lt, T.power + 0.1, T.power + 1.2)));
      s.xS.show(pulse(lt, T.power + 0.5, T.mon + 0.2, 0.25)); s.oP.show(pulse(lt, T.power + 0.8, T.mon + 0.2, 0.25));
      [s.M, s.gg, ...s.reps].forEach((o) => grow(o, R1));
      // 右：监控复制延迟
      const lagV = lerp(0.4, 8, eIO(P(lt, T.lagT, T.lagT + 1.6)));
      s.gg.set(lagV, lagV > 3 ? PAL.red : PAL.cyan).limit(PAL.amber, 2.0);
      s.lOn.show(inn(lt, T.mon + 0.8)); s.lLag.set(`Replication lag ${lagV.toFixed(1)}s (example)`); s.lLag.show(inn(lt, T.lagT));
      s.M.fill(0.6); s.reps.forEach((r) => r.color(PAL.cyan).fill(0.55));
      s.cr.g.rotation.y = lt; s.cr.g.position.y = Y + 5.2 + Math.sin(lt * 2) * 0.1; s.cr.show(R1);
      // 读由从库分担
      s.rd.forEach((b, i) => { const t0 = T.rw - 0.4 + i * 0.45, e = i % 2 ? [12.2, Y, 5.2] : [11.0, Y, -1.4]; go(b, lt, [[t0, [-1, Y, -4]], [t0 + 1.0, [5, Y, i % 2 ? -1.6 : -2.4]], ...(i % 2 ? [[t0 + 1.6, [10.6, Y, 0.6]]] : []), [t0 + 2.2, e]], { col: (t) => (t > t0 + 1.9 ? C.ok : C.req) }); });
      // 写都挤进主库
      const hotK = pulse(lt, T.w + 0.6, d, 0.4);
      s.M.color(hotK > 0.3 ? PAL.red : PAL.amber, 2.4 + hotK);
      s.ws.forEach((b, i) => { const t0 = T.w - 0.6 + i * 0.32, e = [5.6 + (i % 4) * 1.15, Y, 4.8 + (i % 3) * 0.95]; go(b, lt, [[t0, [2.5 + (i % 2), Y, 12.4]], [t0 + 1.4, e], [t0 + 3.4, e]], { col: (t) => (t > t0 + 2 ? C.bad : C.wr), ei: 0.4, faceTo: Math.PI }); });
      s.lW.show(pulse(lt, T.w, T.part, 0.25)); s.lPart.show(inn(lt, T.part)); s.lLess.show(inn(lt, T.less));
    },
    hud(s, lt, d, H) {
      const T = s.T, a = Math.min(inn(lt, T.rw), fadeOut(lt, d));
      H.card(1350, 600, 510, { tag: 'COST & SCOPE', title: 'Replication is not free', lines: [['Each copy: storage + network', H.COL.ink], ['Across racks: no shared outage', H.COL.ink], ['Watch lag, not just uptime', H.COL.amber], ['Scales reads, not writes', H.COL.red]], color: H.COL.amber, a, size: 23 });
    },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const w = dbWorld(K);
      const cs = crowd(K.root, 8);
      K.meta.stars[0].at = K.say('replicas always lag', -0.3); K.meta.stars[1].at = K.say('wait for enough replicas', -0.3); K.meta.stars[2].at = K.say('check positions', -0.3);
      return { w, cs };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-20, -30, p), lerp(20, 28, p), lerp(42, 50, p)], [0, lerp(2, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      const w = s.w; w.webs.forEach((t, i) => t.blink(lt + i)); w.M.fill(0.6).color(PAL.amber); w.reps.forEach((r) => r.fill(0.55).color(PAL.lime));
      w.cr.g.position.set(MTOP[0], MTOP[1] + 1.4 + Math.sin(lt * 2) * 0.1, MTOP[2]); w.cr.g.rotation.y = lt; w.cr.show(1);
      repFlow(w, lt, 1);
      [w.lM, ...w.lR, w.lW].forEach((l) => l.show(0));
      s.cs.forEach((b, i) => { const a = (i / 8) * 6.28 + lt * 0.4; b.at(-4 + Math.cos(a) * 4.5, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.5, 4 + Math.sin(a) * 4.5).face(a + Math.PI).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(1); });
    },
  },
};

// ───────── lag / ryw 共用布景（来自 ch01 lag） ─────────
const LMP = [-7, -3], LRP = [7, -3], ME = [0, Y, 8.5], OTH = [10, Y, 8.5];
function lagWorld(K, boss) {
  const R = K.root;
  place(R, island({ r: 14, seed: 15, tiles: true, ...(boss ? { top: 0x4a2f4e } : {}) }), 0, 0, 0);
  const M = place(R, silo({ r: 1.9, h: 4.2, color: PAL.amber }), LMP[0], Y, LMP[1]);
  const Rr = place(R, silo({ r: 1.7, h: 3.6, color: C.req }), LRP[0], Y, LRP[1]);
  const lM = tag(R, 'Primary', 'warn', 0.7, LMP[0], Y - 0.2, -0.2), lR = tag(R, 'Replica', 'cy', 0.7, LRP[0], Y - 0.2, -0.2);
  const vM = place(R, label('Name A · v41', { size: 0.85, font: MONO, color: '#fff', bg: 'rgba(14,16,44,0.88)', border: PAL.amber }), LMP[0], Y + 5.6, LMP[1]);
  const vR = place(R, label('Name A · v41', { size: 0.85, font: MONO, color: '#fff', bg: 'rgba(14,16,44,0.88)', border: PAL.cyan }), LRP[0], Y + 5.0, LRP[1]);
  const pipe = place(R, beam([[-5, Y + 2.4, -3], [0, Y + 3.6, -3.5], [5, Y + 2.4, -3]], { color: PAL.indigo, r: 0.08, k: 1.4 }));
  const pk = place(R, cube(PAL.amber, 0.55));
  const lpk = tag(R, 'Copying v42…', 'warn', 0.6);
  const lagL = tag(R, '', 'bad', 0.58, 0, Y + 6.6, -3.5, MONO);
  const me = place(R, bit({ color: C.req, scale: 1.5 }));
  const meL = tag(R, 'You', 'name', 0.56, ME[0], Y - 0.1, ME[2] + 1.6);
  const other = place(R, bit({ color: 0x8f8fd8, scale: 1.3 }));
  const lo = tag(R, 'Other users', 'name', 0.56);
  const see = tag(R, '', 'bad', 0.85);
  const b = [0, 1, 2, 3].map((i) => place(R, bit({ color: i === 0 ? C.wr : C.req, scale: 1.05 })));
  const lb = b.map(() => tag(R, '', 'cy', 0.58));
  const wait = place(R, ring(1.4, { color: PAL.amber, w: 0.14, k: 2.4 }));
  const tok = tag(R, 'Version token v42', 'warn', 0.56, 0, 0, 0, MONO);
  const alt = place(R, beam([[LRP[0] - 1.6, Y + 1.2, LRP[1] + 1.8], [0, Y + 4.4, 0], [LMP[0] + 1.6, Y + 1.2, LMP[1] + 1.8]], { color: PAL.amber, r: 0.06, k: 1.3, dash: 18 }));
  const altL = tag(R, 'Can\'t wait → primary', 'warn', 0.56, 0, Y + 5.2, 0.2);
  let T;
  if (boss) T = { w: K.say('written to the primary', -1.6), v: K.say('the version goes from forty-one'), slow: K.say('Copying takes time', -0.2), still: K.say('the replica is still at forty-one'), f: K.say('You refresh right away', -0.2), see: K.say('you see A again', -0.3) };
  else {
    T = { def: K.say('read your own writes', -0.4), scope: K.say('Not everyone has to see', -0.3), me: K.say('after your own write'), m: K.say('read from the primary', -1.3), ver: K.say('the write returns version forty-two', -0.2), min: K.say('your reads ask for at least forty-two', -0.4), wait: K.say('wait a little', -0.3), or: K.say('or read from the primary instead', -0.3) };
    T.caught = Math.max(T.wait + 0.8, T.min + 2.2);
  }
  return { M, Rr, lM, lR, vM, vR, pipe, pk, lpk, lagL, me, meL, other, lo, see, b, lb, wait, tok, alt, altL, T };
}
/** 主从两罐、版本牌、复制包（u：复制包进度，pkOn：是否在途） */
function lagBase(s, lt, mNew, rNew, u, pkOn) {
  s.M.fill(0.6).color(PAL.amber); s.Rr.fill(0.5).color(rNew ? PAL.lime : C.req);
  s.lM.show(1); s.lR.show(1); s.meL.show(1);
  s.vM.set(mNew ? 'Name B · v42' : 'Name A · v41', mNew ? '#ffe7b0' : '#fff'); s.vM.show(1);
  s.vR.set(rNew ? 'Name B · v42' : 'Name A · v41', rNew ? '#e6ffd6' : '#fff'); s.vR.show(1);
  s.pipe.flow(lt * 0.4).draw(1);
  s.pk.g.visible = pkOn && !rNew; if (s.pk.g.visible) { const q = s.pipe.at(eIO(u) * 0.98 + 0.01); s.pk.g.position.set(q.x, q.y + 0.4, q.z); }
  follow(s.lpk, s.pk.g.visible ? [s.pk.g.position.x, s.pk.g.position.y, s.pk.g.position.z] : null, 1.1, 1);
  s.me.at(...ME).face(Math.PI).squash(1).show(1);
  if (!s.T.ver) s.tok.show(0);
  if (!s.T.or) { s.alt.draw(0); s.altL.show(0); }
}
/** ACK 面板（来自 ch19 acks hud）：rows 出现时刻 ts，cur 高亮行，n 行数，extra 额外的前提行 */
function ackPanel(H, lt, d, t0, ts, cur, n, extra = []) {
  const a = Math.min(eOut(P(lt, t0 - 0.3, t0 + 0.3)), fadeOut(lt, d));
  if (a <= 0.003) return;
  const x0 = 1330, y0 = 360, w = 530, hh = 70 + n * 84 + (extra.length ? 20 + extra.length * 34 : 0);
  H.panel(x0, y0, w, hh, { accent: H.COL.amber, a });
  H.txt('ACK · latency vs durability (example)', x0 + 24, y0 + 42, { size: 22, weight: 800, color: H.COL.amber, a });
  const rows = [['ACK = 0', 1.0, 0.1], ['ACK = 1', 0.7, 0.5], ['ACK = all', 0.3, 0.9]];
  rows.slice(0, n).forEach(([nm, sp, du], i) => {
    const ra = a * eOut(P(lt, ts[i] - 0.3, ts[i] + 0.2)) * (i === cur ? 1 : 0.4), y = y0 + 92 + i * 84;
    H.txt(nm, x0 + 24, y, { size: 28, weight: 800, f: H.MONO, color: i === cur ? H.COL.ink : H.COL.mute, a: ra });
    H.statBar(x0 + 220, y - 14, 290, 'Speed', sp, { color: H.COL.cyan, a: ra, size: 20 });
    H.statBar(x0 + 220, y + 20, 290, 'Safety', du, { color: H.COL.lime, a: ra, size: 20 });
  });
  extra.forEach(([t, s], i) => H.txt(s, x0 + 24, y0 + 70 + n * 84 + 20 + i * 34, { size: 21, weight: 600, color: i === 0 ? H.COL.amber : H.COL.ink, a: a * eOut(P(lt, t - 0.2, t + 0.3)) }));
}

// ───────── 音效节拍 ─────────
scenes.title.cues = () => [[2.0, 'packet', 0.4], [6.0, 'packet', 0.4]];
scenes.why.cues = (K, s) => [[s.T.long, 'rain', 0.5], [s.T.brk, 'impact', 0.8], [s.T.copy + 0.2, 'rise', 0.6], ...[0, 1, 2].map((i) => [s.T.copy + 0.3 + i * 0.25, 'pop', 0.4]), [s.T.surv + 0.2, 'impact', 0.5]];
scenes.master.cues = (K, s) => [[s.T.w + 1.0, 'pass', 0.5], [s.T.rep, 'rise', 0.5], [s.T.r + 1.8, 'pass', 0.4], [s.T.rdown + 0.2, 'deny', 0.6], [s.T.down + 0.2, 'impact', 0.8], [s.T.pro, 'chime', 0.7]];
scenes.lag.cues = (K, s) => [[s.T.w + 1.6, 'clink', 0.6], [s.T.slow, 'tick', 0.5], [s.T.f + 1.8, 'deny', 0.7], [s.T.see, 'impact', 0.6]];
scenes.ryw.cues = (K, s) => [[s.T.scope + 1.9, 'pop', 0.4], [s.T.m + 1.8, 'pass', 0.6], [s.T.ver, 'select', 0.6], [s.T.min + 1.5, 'tick', 0.5], [s.T.caught, 'chime', 0.7], [s.T.caught + 0.3, 'pass', 0.6]];
scenes.leader.cues = (K, s) => [...[13, 14, 15].map((o) => [s.has[0][o], 'drop', 0.5]), ...[1, 2].flatMap((r) => [13, 14, 15].map((o) => [s.has[r][o], 'packet', 0.35])), [s.T.c13, 'chime', 0.5], [s.T.out, 'deny', 0.6], [s.T.commit + 0.3, 'lock', 0.7]];
scenes.acks.cues = (K, s) => [[s.T.a0 + 0.4, 'whoosh', 0.6], [s.T.a0 + 1.25, 'drop', 0.6], [s.T.a1 + 1.2, 'pass', 0.5], [s.T.recv + 0.6, 'packet', 0.6], [s.T.x, 'impact'], [s.T.nw - 0.4, 'whoosh', 0.5], [s.T.gone, 'deny', 0.6]];
scenes.all.cues = (K, s) => [[0.05, 'rewind', 0.7], [s.T.all + 1.1, 'pass', 0.5], [s.T.all + 1.9, 'packet', 0.5], [s.T.all + 2.4, 'packet', 0.5], [s.T.ack2, 'chime', 0.6], [s.T.x2, 'impact', 0.8], [s.T.nw - 0.6, 'shield', 0.7]];
scenes.failover.cues = (K, s) => [[s.T.crash + 0.1, 'impact', 0.8], [s.T.wrong, 'whoosh', 0.5], [s.T.lost, 'impact', 0.7], [s.T.right, 'rewind', 0.6], [s.T.pos, 'tick', 0.5], [s.T.pick, 'chime', 0.7], [s.T.fix + 1.2, 'pop', 0.5], [s.T.iso, 'lock', 0.7], [s.T.iso + 1.8, 'deny', 0.6]];
scenes.cost.cues = (K, s) => [...[0, 1, 2].map((i) => [s.T.each + i * 0.5, 'pop', 0.4]), [s.T.power, 'impact', 0.8], [s.T.lagT, 'tick', 0.5], [s.T.w, 'rain', 0.5]];
