// Level 27 · Digital Wallet (English)
import { THREE, PAL, V, island, tower, bit, label, beam, burst, coin, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, MONO } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 27, title: 'Digital Wallet', en: 'Digital Wallet', quest: 'Guard Every Cent',
  objectives: ['No lost money across shards', 'Make every balance replayable', 'Survive a million TPS'],
  stars: [{ word: 'Transactions', sub: 'Both legs, all or none' }, { word: 'Events', sub: 'Balance comes from events' }, { word: 'Consensus', sub: 'Majority lives, ledger lives' }],
  events: [
    { type: 'boss', text: 'Boss: The Vanishing Dollar', at: ['atomic', 0.5] },
    { type: 'achieve', text: 'Weapon: Two-Phase Commit', at: ['twopc', 'The cost', -0.8] },
    { type: 'achieve', text: 'Weapon: TC/C', at: ['tcc', 'If any step fails', -0.6] },
    { type: 'defeat', text: 'The Vanishing Dollar', at: ['tcc', 'Debit first', 0.2] },
    { type: 'achieve', text: 'Weapon: Saga', at: ['saga', 'Wallets usually use orchestration', -0.2] },
    { type: 'objective', idx: 0, at: ['saga', 'vEnd', 0.2] },
    { type: 'boss', text: 'Boss: The Overwrite', at: ['crud', 0.5] },
    { type: 'defeat', text: 'The Overwrite', at: ['es', 'The balance is just the result', 0.3] },
    { type: 'achieve', text: 'Gear: Snapshots', at: ['replay', 'replay only what comes after', 0.4] },
    { type: 'objective', idx: 1, at: ['replay', 'vEnd', 0.2] },
    { type: 'warn', text: 'Single point of failure', at: ['raft', 'one machine is a single point of failure', 0] },
    { type: 'achieve', text: 'Gear: Raft Replication', at: ['raft', 'a follower takes over', 0.2] },
    { type: 'objective', idx: 2, at: ['shard', 'vEnd', 0.2] },
  ],
};

const Y = 1.2; // 岛面高度
const RED_BG = 'rgba(80,10,24,0.88)', GREEN_BG = 'rgba(20,60,20,0.86)', AMBER_BG = 'rgba(40,30,8,0.88)', INK_BG = 'rgba(14,16,44,0.86)';
const ST = {
  name: { size: 0.62, color: '#dcdaff', bg: null },
  bal: { size: 0.9, color: '#ffe7b0', bg: INK_BG, border: PAL.amber, font: MONO },
  ok: { size: 0.7, color: '#e6ffd6', bg: GREEN_BG, border: PAL.lime },
  bad: { size: 0.7, color: '#ffd1d6', bg: RED_BG, border: PAL.red },
  amb: { size: 0.66, color: '#ffe7b0', bg: AMBER_BG, border: PAL.amber },
  info: { size: 0.62, color: '#cfe9ff', bg: INK_BG, border: PAL.cyan },
  ind: { size: 0.62, color: '#e0e1ff', bg: INK_BG, border: PAL.indigo },
};
const L = (root, text, st, x = 0, y = 0, z = 0, extra = {}) => place(root, label(text, { ...ST[st], ...extra }), x, y, z);
const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));
const arc = (a, b, k, h) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + hop(k) * h, lerp(a[2], b[2], k)];
const setP = (o, p) => { (o.g || o).position.set(p[0], p[1], p[2]); return o; };
const showS = (o, s) => { const g = o.g || o; g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; };
const follow = (l, p, dy, a = 1) => { l.g.position.set(p[0], p[1] + dy, p[2]); l.show(a); };
const camLerp = (K, A, B, k, fov = 36) => K.cam.set(A[0].map((v, i) => lerp(v, B[0][i], k)), A[1].map((v, i) => lerp(v, B[1][i], k)), fov);

// ───────── 本章道具 ─────────
/** 数据包：小立方体 + 光晕 */
function packet(color, s = 0.5) {
  const g = new THREE.Group(); const c = new THREE.Mesh(new RoundedBoxGeometry(s, s, s, 2, 0.1), glowMat(color, 2.0)); g.add(c); g.add(halo(color, s * 3.2, 0.6));
  return { g };
}
/** 挂锁 */
function padlock(s = 1) {
  const g = new THREE.Group(), m = mat(PAL.amber, { metal: 0.7, rough: 0.3, emissive: PAL.amber, ei: 0.3 });
  g.add(mesh(new RoundedBoxGeometry(1.2, 1.0, 0.5, 3, 0.12), m));
  const sh = mesh(new THREE.TorusGeometry(0.38, 0.1, 10, 24, Math.PI), m); sh.position.y = 0.5; g.add(sh);
  const kh = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), glowMat(0x1a1206, 1)); kh.position.set(0, 0, 0.26); g.add(kh);
  g.scale.setScalar(s); const o = { g, show(k) { showS({ g }, k * s); return o; } }; return o;
}
/** 转账封套：玻璃胶囊，里面装着一枚币 */
function capsule() {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new RoundedBoxGeometry(1.9, 1.2, 1.3, 3, 0.3), new THREE.MeshPhysicalMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.22, roughness: 0.08, clearcoat: 1, depthWrite: false }));
  glass.position.y = 0.75; glass.renderOrder = 5; g.add(glass);
  const rimM = glowMat(PAL.amber, 1.6);
  for (const sx of [-1, 1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 40), rimM); r.rotation.y = Math.PI / 2; r.position.set(sx * 0.95, 0.75, 0); g.add(r); }
  const base = mesh(new RoundedBoxGeometry(2.1, 0.22, 1.5, 2, 0.08), mat(0x2b2a5a, { rough: 0.4, clearcoat: 0.7 })); base.position.y = 0.11; g.add(base);
  const c = coin(); c.g.position.y = 0.78; g.add(c.g);
  const o = { g, c, show(k) { showS({ g }, k); return o; }, spin(a) { c.g.rotation.y = a; return o; } }; return o;
}
/** 状态机：底座 + 旋转齿轮 + 发光核心 */
function machine(color = PAL.cyan, r = 1.5) {
  const g = new THREE.Group(), rot = new THREE.Group();
  const base = mesh(new RoundedBoxGeometry(r * 2.4, 1.0, r * 2.4, 3, 0.2), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); base.position.y = 0.5; g.add(base);
  rot.position.y = 1.35; g.add(rot);
  const gm = mat(0x3a3d78, { rough: 0.35, clearcoat: 0.9, metal: 0.3 });
  rot.add(mesh(new THREE.CylinderGeometry(r, r, 0.5, 40), gm));
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, t = mesh(new THREE.BoxGeometry(0.42, 0.5, 0.42), gm); t.position.set(Math.cos(a) * (r + 0.15), 0, Math.sin(a) * (r + 0.15)); t.rotation.y = -a; rot.add(t); }
  const rm = glowMat(color, 1.8); const rg = new THREE.Mesh(new THREE.TorusGeometry(r * 0.62, 0.07, 8, 48), rm); rg.rotation.x = Math.PI / 2; rg.position.y = 0.27; rot.add(rg);
  const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.32, 20, 14), glowMat(color, 1.6)); core.position.y = 0.55; rot.add(core);
  const o = { g, rot, spin(a) { rot.rotation.y = a; return o; }, glow(c, k = 1.8) { setGlow(rm, c, k); setGlow(core.material, c, k * 0.9); return o; } };
  return o;
}
/** 事件砖：只追加的账本条目 */
function tile(color, w = 1.6, d = 2.2) {
  const g = new THREE.Group();
  const body = mesh(new RoundedBoxGeometry(w, 0.34, d, 2, 0.08), mat(0x2a2c5e, { rough: 0.4, clearcoat: 0.8 })); body.position.y = 0.17; g.add(body);
  const em = glowMat(color, 1.5); const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.04, d * 0.62), em); strip.position.y = 0.36; g.add(strip);
  const o = { g, show(k) { showS({ g }, k); return o; }, tint(c, k = 1.5) { setGlow(em, c, k); return o; } }; return o;
}
/** 计数箱 / 命令方块 */
function crate(color, s = 1) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(1.1 * s, 0.8 * s, 1.1 * s, 3, 0.12), m); b.position.y = 0.4 * s; const g = new THREE.Group(); g.add(b);
  const o = { g, show(k) { showS({ g }, k); return o; }, tint(c, ei = 0.25) { m.color.set(c); m.emissive.set(c); m.emissiveIntensity = ei; return o; } }; return o;
}
/** 磁盘片：本地追加日志 */
function platter(color = PAL.amber) {
  const g = new THREE.Group();
  const d = mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.2, 32), mat(0x3a3d78, { rough: 0.25, clearcoat: 1, metal: 0.4 })); g.add(d);
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.035, 6, 40), glowMat(color, 1.6)); r.rotation.x = Math.PI / 2; g.add(r);
  return { g, show(k) { showS({ g }, k); } };
}
/** 王冠（Raft 领导者） */
function crown() { const m = mesh(new THREE.ConeGeometry(0.55, 0.8, 5), glowMat(PAL.amber, 2.0)); const g = new THREE.Group(); g.add(m); return { g }; }
/** 放大镜（审计员） */
function magnifier() {
  const g = new THREE.Group();
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 10, 32), glowMat(PAL.amber, 1.6)); g.add(r);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24), new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.25, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false })); g.add(lens);
  const h = mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.7, 8), mat(0x5a3b36)); h.position.set(0.42, -0.5, 0); h.rotation.z = 0.7; g.add(h);
  return g;
}
/** 一座分片金库岛：储罐 + 名字 + 余额牌 */
function vaultIsle(root, x, z, name, { r = 6.2, color = PAL.indigo, seed = 3, bal = 10, deco = true } = {}) {
  const isl = place(root, island({ r, seed, deco }), x, 0, z);
  const s = place(root, silo({ r: 1.5, h: 3.0, color }), x, Y, z); s.fill(0.55);
  const nm = L(root, name, 'name', x, Y + 0.2, z + 2.6);
  const bl = L(root, `$${bal}`, 'bal', x, Y + 4.6, z);
  return { isl, silo: s, nm, bl, x, z, top: [x, Y + 3.3, z] };
}
/** 两岛之间的木桥（沿 x） */
function bridge(root, x0, x1, z = 0) {
  const bm = mat(0x6b4a52, { rough: 0.8 }), n = Math.round((x1 - x0) / 1.1);
  for (let k = 0; k <= n; k++) { const pl = mesh(new RoundedBoxGeometry(1.0, 0.32, 3.2, 2, 0.1), bm); pl.position.set(x0 + k * (x1 - x0) / n, Y - 0.22, z); root.add(pl); }
  const rails = [];
  for (const sz of [-1, 1]) { const rl = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.08, 0.08), glowMat(PAL.cyan, 1.4)); rl.position.set((x0 + x1) / 2, Y + 0.45, z + sz * 1.5); root.add(rl); rails.push(rl); }
  return rails;
}
/** 金库城：大岛 + 网格储罐（标题 / 规模 / 通关共用） */
function vaultCity(root, { seed = 27 } = {}) {
  place(root, island({ r: 17, seed, tiles: true }), 0, 0, 0);
  const pos = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) pos.push([-11 + i * 5.5, -6.5 + j * 6.5]);
  const silos = pos.map(([x, z], k) => { const s = place(root, silo({ r: 1.25, h: 2.6 + rnd(k * 3) * 0.8, color: k % 3 === 1 ? PAL.cyan : PAL.indigo }), x, Y, z); s.fill(0.3 + rnd(k) * 0.5); return s; });
  for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.4; place(root, island({ r: 4 + rnd(i) * 1.5, seed: seed + i + 1, top: 0x3b5a6e }), Math.cos(a) * 30, -2 - rnd(i + 5) * 3, Math.sin(a) * 26 - 6); }
  return { pos, silos };
}
/** 一个 Raft 节点：塔楼 + 本地日志磁盘 */
function raftNode(root, x, z, { h = 4.6, seed = 1, disks = 6, color = 0x3a3f7a } = {}) {
  const tw = place(root, tower({ w: 2.4, d: 2.4, h, color, seed }), x, Y, z);
  const ds = Array.from({ length: disks }, (_, k) => { const p = platter(); place(root, p, x + 2.4, Y + 0.25 + k * 0.28, z + 0.6); return p; });
  return { tw, ds, x, z, top: [x, Y + h, z] };
}

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) {
      const c = vaultCity(K.root);
      const coins = Array.from({ length: 10 }, () => place(K.root, coin()));
      const pairs = coins.map((_, i) => [Math.floor(rnd(i * 7 + 1) * 15), Math.floor(rnd(i * 11 + 4) * 15)]).map(([a, b]) => [a, a === b ? (b + 3) % 15 : b]);
      return { c, coins, pairs };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([0, 1.5, 0], lerp(-38, -22, p), lerp(34, 28, p), lerp(56, 48, p), 30);
      K.fx.dof(0.5, 0.22, 2.4);
      s.coins.forEach((c, i) => {
        const per = 2.2, ph = (lt / per + rnd(i * 5)) % 1, [a, b] = s.pairs[i];
        const A = [s.c.pos[a][0], Y + 3.6, s.c.pos[a][1]], B = [s.c.pos[b][0], Y + 3.6, s.c.pos[b][1]];
        setP(c, arc(A, B, eIO(ph), 4)); c.g.rotation.set(0, lt * 3 + i, 0); c.show(pulse(ph, 0, 1, 0.12));
      });
    },
  },

  // ───────── 规模：一个节点扛不住 → 分片 ─────────
  scale: {
    mood: 'calm', stage: 'Scout · A Million per Second',
    build(K) {
      const c = vaultCity(K.root);
      const tM = K.say('one million transfers per second'), tK = K.say('about a thousand per second'), tLeg = K.say('But every transfer has two legs'), t2M = K.say('two million account operations'), t2K = K.say('about two thousand nodes'), tSh = K.say('Accounts must be spread');
      const N = 70, bits = [];
      for (let i = 0; i < N; i++) {
        const s0 = 0.3 + i * 0.2 + rnd(i) * 0.12, arrive = s0 + 2.4, x0 = (rnd(i * 3) - 0.5) * 16;
        const tgt = arrive < tSh + 1.2 ? 7 : Math.floor(rnd(i * 13 + 2) * 15);
        bits.push({ b: place(K.root, bit({ color: PAL.cyan, scale: 0.8 })), s0, arrive, x0, tgt });
      }
      const hero = place(K.root, bit({ color: PAL.cyan, scale: 1.3 }));
      const legA = place(K.root, packet(PAL.amber, 0.55)), legB = place(K.root, packet(PAL.lime, 0.55));
      const lA = L(K.root, 'Debit −1', 'amb'), lB = L(K.root, 'Credit +1', 'ok');
      const cap = L(K.root, '≈ 1,000 TPS / node', 'info', 0, Y + 5.6, 0, { size: 0.7 });
      const hot = L(K.root, 'Overloaded!', 'bad', 0, Y + 7.0, 0);
      const note = L(K.root, 'Illustrative: ~2,000 nodes in reality', 'name', 0, Y + 0.3, 11.5, { size: 0.6 });
      return { c, bits, hero, legA, legB, lA, lB, cap, hot, note, tM, tK, tLeg, t2M, t2K, tSh };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tSh - 1.0, s.tSh + 2.2));
      camLerp(K, [[6, 9, 22], [0, 2.6, 1.5]], [[14, 26, 40], [0, 0.5, 0]], k, 36);
      if (lt < s.tSh - 1) K.cam.set([lerp(8, 6, P(lt, 0, s.tSh)), lerp(10, 9, P(lt, 0, s.tSh)), lerp(24, 22, P(lt, 0, s.tSh))], [0, 2.6, 1.5], 36);
      K.fx.dof(0.5, 0.24, 2.2);
      // 储罐：分片前只有中间一个
      s.c.silos.forEach((si, i) => {
        if (i === 7) { const hotK = P(lt, s.tK, s.tK + 1.2) * (1 - P(lt, s.tSh + 0.5, s.tSh + 1.5)); si.color(hotK > 0.5 ? PAL.red : PAL.cyan); si.fill(0.3 + 0.65 * hotK); si.g.visible = true; si.g.scale.setScalar(1); return; }
        const r = eBack(P(lt, s.tSh + 0.2 + i * 0.07, s.tSh + 0.7 + i * 0.07)); si.g.visible = r > 0.01; si.g.scale.set(1, Math.max(0.01, r), 1);
      });
      s.hot.show(pulse(lt, s.tK + 0.8, s.tSh + 0.6, 0.3)); s.cap.show(pulse(lt, s.tK - 0.3, s.tSh + 0.6, 0.3));
      s.note.show(eOut(P(lt, s.tSh + 1.6, s.tSh + 2.2)));
      // 请求流
      for (const r of s.bits) {
        const t = lt - r.s0; if (t < 0 || lt > r.arrive + 0.4) { r.b.show(0); continue; }
        const tg = s.c.pos[r.tgt], T = [tg[0], Y, tg[1] + 1.4], A = [r.x0, Y, 17];
        const u = P(lt, r.s0, r.arrive), p = [lerp(A[0], T[0], u), Y + hop((t * 2.6) % 1) * 0.3, lerp(A[2], T[2], u)];
        r.b.at(...p).look(T[0], T[2]).tint(PAL.cyan).show(eBack(P(t, 0, 0.3)) * (1 - P(lt, r.arrive, r.arrive + 0.35)));
      }
      // 一笔转账，两条腿
      const h0 = s.tLeg - 1.6, hk = lt - h0;
      if (hk > 0 && lt < s.tLeg + 2.6) {
        const z = lerp(14, 5.5, eOut(P(hk, 0, 1.4)));
        s.hero.at(0, Y + (hk < 1.4 ? hop((hk * 2.4) % 1) * 0.3 : 0), z).face(Math.PI).tint(PAL.cyan).squash(lt > s.tLeg ? 1 - 0.3 * pulse(lt, s.tLeg, s.tLeg + 0.3, 0.1) : 1).show(eBack(P(hk, 0, 0.3)) * (1 - P(lt, s.tLeg + 0.2, s.tLeg + 0.5)));
        const kk = P(lt, s.tLeg + 0.2, s.tLeg + 1.6);
        const pa = arc([-0.6, Y + 1, 5.5], [-1.0, Y + 3.2, 1.0], eIO(kk), 0.8), pb = arc([0.6, Y + 1, 5.5], [1.0, Y + 3.2, 1.0], eIO(kk), 0.8);
        setP(s.legA, [lerp(-0.6, -2.6, hop(kk)) + 0, pa[1], pa[2]]); setP(s.legB, [lerp(0.6, 2.6, hop(kk)), pb[1], pb[2]]);
        const sh = lt > s.tLeg + 0.2 && kk < 1 ? 1 : 0; showS(s.legA, sh); showS(s.legB, sh);
        follow(s.lA, [lerp(-0.6, -2.6, hop(kk)), pa[1], pa[2]], 1.0, sh * eOut(P(kk, 0, 0.2))); follow(s.lB, [lerp(0.6, 2.6, hop(kk)), pb[1], pb[2]], 1.0, sh * eOut(P(kk, 0, 0.2)));
      } else { s.hero.show(0); showS(s.legA, 0); showS(s.legB, 0); s.lA.show(0); s.lB.show(0); }
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d);
      const a1 = eOut(P(lt, s.tM, s.tM + 0.5)) * o;
      H.card(1330, 250, 530, { tag: 'TARGET', title: '1M transfers / sec', lines: [['~1,000 TPS per node (book)', H.COL.mute]], color: H.COL.cyan, a: a1, size: 23 });
      const a2 = eOut(P(lt, s.t2M - 0.3, s.t2M + 0.3)) * o;
      H.card(1330, 410, 530, { tag: 'TWO LEGS', title: '× 2 = 2M ops / sec', lines: [['One debit + one credit', H.COL.mute]], color: H.COL.amber, a: a2, size: 23 });
      const a3 = eOut(P(lt, s.t2K - 0.2, s.t2K + 0.4)) * o;
      if (a3 > 0) {
        const x0 = 1330, y0 = 570, w = 530; H.panel(x0, y0, w, 218, { accent: H.COL.lime, a: a3 });
        H.txt('TPS per node', x0 + 28, y0 + 44, { size: 22, color: H.COL.mute, a: a3 }); H.txt('Nodes', x0 + w - 28, y0 + 44, { size: 22, color: H.COL.mute, a: a3, align: 'right' });
        [['100', '20,000'], ['1,000', '2,000'], ['10,000', '200']].forEach(([a, b], i) => {
          const y = y0 + 98 + i * 46, hi = i === 1;
          if (hi) { H.x.save(); H.x.globalAlpha = a3 * 0.22; H.x.fillStyle = H.COL.lime; H.x.fillRect(x0 + 14, y - 32, w - 28, 44); H.x.restore(); }
          H.txt(a, x0 + 28, y, { size: 28, weight: 700, f: H.MONO, a: a3, color: hi ? H.COL.lime : H.COL.ink }); H.txt(b, x0 + w - 28, y, { size: 28, weight: 700, f: H.MONO, a: a3, align: 'right', color: hi ? H.COL.lime : H.COL.ink });
        });
      }
    },
  },

  // ───────── 首领：消失的一美元 ─────────
  atomic: {
    portrait: { view: { w: 1200, cx: 640, cy: 660 } },
    mood: 'boss', stage: 'Boss · The Vanishing Dollar',
    build(K) {
      const A = vaultIsle(K.root, -11, 0, 'Shard 1 · Account A', { seed: 4 }), Cc = vaultIsle(K.root, 11, 0, 'Shard 2 · Account C', { seed: 9, color: PAL.cyan });
      const rails = bridge(K.root, -5.4, 5.4);
      const cn = place(K.root, coin());
      const bolt = beam([[0.6, Y + 13, -1], [-0.8, Y + 9.5, 0.4], [0.9, Y + 7, -0.3], [-0.5, Y + 4.6, 0.3], [0.2, Y + 2.2, 0]], { color: PAL.red, r: 0.14, k: 2.4, dash: 4 }); K.root.add(bolt.g);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }), 0, Y + 2.2, 0);
      const shard = place(K.root, burst({ color: PAL.amber, n: 16, size: 0.12, spread: 2, up: 2, seed: 7 }), 0, Y + 2.2, 0);
      const m1 = L(K.root, '−1', 'amb', -11, Y + 6, 0, { size: 0.8 });
      const lost = L(K.root, '✕ Failure: the dollar is gone', 'bad', 0, Y + 4.6, 0, { size: 0.75 });
      const wait = L(K.root, 'Still waiting for +1…', 'name', 11, Y + 6.2, 0, { size: 0.62 });
      const atom = place(K.root, ring(14.5, { color: PAL.amber, w: 0.14, k: 1.6 }), 0, Y + 0.05, 0);
      return { A, Cc, rails, cn, bolt, boom, shard, m1, lost, wait, atom, tA: K.say('First, take one dollar from A'), tC: K.say('Then, add one dollar to C'), tF: K.say('If a failure hits'), tGone: K.say('the dollar simply vanishes'), tAll: K.say('must fully succeed') };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.5 + 0.12 * Math.sin(lt * 2));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(1, 7, p), lerp(15, 18, p), lerp(31, 37, p)], [lerp(4, 6.5, p), 2, 0], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      const tDeb = s.tA + 0.3, tFly = s.tA + 1.4, tHit = s.tF + 0.4;
      const deb = lt > tDeb;
      s.A.bl.set(deb ? '$9' : '$10', deb ? '#ffd29a' : '#ffe7b0'); s.A.bl.show(1); s.Cc.bl.set('$10'); s.Cc.bl.show(1);
      s.A.silo.fill(deb ? 0.45 : 0.55);
      s.m1.show(pulse(lt, tDeb, tDeb + 1.6, 0.25));
      // 币：从 A 升起 → 沿桥飞向 C → 半路被闪电击碎
      const st = [-11, Y + 3.6, 0];
      if (lt < tDeb) showS(s.cn, 0);
      else if (lt < tHit) {
        const up = eOut(P(lt, tDeb, tDeb + 0.6)), go = P(lt, tFly, tHit);
        const pp = go > 0 ? arc([-11, Y + 5.2, 0], [0, Y + 2.4, 0], eIO(go) * 1, 1.5) : [st[0], lerp(st[1], Y + 5.2, up), 0];
        setP(s.cn, pp); s.cn.g.rotation.set(0, lt * 4, 0); showS(s.cn, 2.2);
      } else showS(s.cn, 0);
      s.bolt.draw(eOut(P(lt, tHit - 0.25, tHit))).flow(lt * 2).alpha(1 - P(lt, tHit + 0.5, tHit + 1.0));
      s.boom.play(P(lt, tHit, tHit + 1.1)); s.shard.play(P(lt, tHit, tHit + 1.4));
      K.cam.shake(0.3 * pulse(lt, tHit, tHit + 0.9, 0.12)); K.fx.flash(1, 0.3, 0.35, 0.3 * pulse(lt, tHit, tHit + 0.4, 0.1));
      for (const r of s.rails) setGlow(r.material, lt > tHit && lt < s.tAll ? PAL.red : PAL.cyan, 1.4);
      s.lost.show(pulse(lt, tHit + 0.3, s.tAll + 0.4, 0.3));
      s.wait.show(pulse(lt, tHit + 0.8, s.tAll + 0.4, 0.3));
      const ak = eOut(P(lt, s.tAll, s.tAll + 0.9)); s.atom.show(ak); s.atom.color(PAL.amber, 1.2 + 0.6 * Math.sin(lt * 4) ** 2);
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d);
      const a = eOut(P(lt, s.tGone - 0.2, s.tGone + 0.4)) * o;
      if (a > 0) {
        const x0 = 1330, y0 = 560, w = 530; H.panel(x0, y0, w, 168, { accent: H.COL.red, a });
        H.txt('Total check (illustrative)', x0 + 26, y0 + 40, { size: 21, weight: 800, color: H.COL.red, a });
        H.txt('$9 + $10 = $19', x0 + 26, y0 + 96, { size: 40, weight: 700, f: H.MONO, a });
        H.txt('Should be $20: money vanished', x0 + 26, y0 + 142, { size: 24, color: H.COL.mute, a });
      }
      const b = eOut(P(lt, s.tAll, s.tAll + 0.5)) * o;
      H.card(1330, 360, 530, { tag: 'ATOMICITY', title: 'Both legs: all or none', lines: [['Debit and credit: both or neither', H.COL.mute]], color: H.COL.amber, a: b * (1 - a * 0) , size: 22 });
    },
  },

  // ───────── 武器一：两阶段提交 ─────────
  twopc: {
    portrait: { view: { w: 1200, cx: 620, cy: 660 } },
    mood: 'action', stage: 'Weapon 1 · Two-Phase Commit',
    build(K) {
      const A = vaultIsle(K.root, -10, 3, 'Database A', { seed: 5, r: 5.6 }), Cc = vaultIsle(K.root, 10, 3, 'Database C', { seed: 10, color: PAL.cyan, r: 5.6 });
      place(K.root, island({ r: 6, seed: 14, top: 0x3b4f72 }), 0, -0.4, -11);
      const co = place(K.root, tower({ w: 3, d: 3, h: 6.5, color: 0x463a7e, seed: 31 }), 0, Y - 0.4, -11);
      const coL = L(K.root, 'Coordinator', 'ind', 0, Y + 7.8, -11, { size: 0.7 });
      const pA = beam([[0, Y + 4, -9.5], [-5, Y + 5, -4], [-10, Y + 3.6, 2]], { color: PAL.indigo, r: 0.06, k: 1.2 }), pC = beam([[0, Y + 4, -9.5], [5, Y + 5, -4], [10, Y + 3.6, 2]], { color: PAL.indigo, r: 0.06, k: 1.2 });
      K.root.add(pA.g, pC.g);
      const locks = [padlock(0.9), padlock(0.9)]; place(K.root, locks[0], -10, Y + 3.9, 4.7); place(K.root, locks[1], 10, Y + 3.9, 4.7);
      const pk = Array.from({ length: 6 }, (_, i) => place(K.root, packet(i < 2 ? PAL.cyan : i < 4 ? PAL.lime : PAL.amber, 0.5)));
      const pl = ['Prepare?', 'Prepare?', 'Yes', 'Yes', 'Commit', 'Commit'].map((t, i) => L(K.root, t, i < 2 ? 'info' : i < 4 ? 'ok' : 'amb', 0, 0, 0, { size: 0.55 }));
      const cn = place(K.root, coin());
      const q = Array.from({ length: 8 }, () => place(K.root, bit({ color: PAL.cyan, scale: 0.85 })));
      const wl = [L(K.root, '⏳ Waiting', 'amb', -10, Y + 2.6, 9.4, { size: 0.6 }), L(K.root, '⏳ Waiting', 'amb', 10, Y + 2.6, 9.4, { size: 0.6 })];
      const down = L(K.root, '✕ Coordinator down', 'bad', 0, Y + 9.6, -11);
      const boom = place(K.root, burst({ color: PAL.red, n: 26, spread: 3, up: 3 }), 0, Y + 6.5, -11);
      const tP = K.say('The coordinator asks'), tY = K.say('If they all say yes'), tC = K.say('it tells them to commit'), tAb = K.say('Otherwise, everyone aborts'), tL = K.say('after preparing'), tS = K.say('The coordinator is also'), tD = K.say('If it falls');
      return { A, Cc, co, coL, pA, pC, locks, pk, pl, cn, q, wl, down, boom, tP, tY, tC, tAb, tL, tS, tD };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tL - 1.0, s.tL + 1.2));
      camLerp(K, [[4, 17, 32], [4, 2.6, -2]], [[1, 14, 32], [4, 2.8, 0]], k, 38);
      K.fx.dof(0.5, 0.26, 2.0);
      const cTop = [0, Y + 5, -9.6], aT = [-10, Y + 3.8, 3], cT = [10, Y + 3.8, 3];
      // 第一轮：准备 → 可以 → 提交；第二轮（tL 起）：准备后协调者倒下，锁一直挂着
      const r2 = lt > s.tL - 0.8, P0 = r2 ? s.tL - 0.6 : s.tP + 0.2;
      const legs = [[0, cTop, aT, P0], [1, cTop, cT, P0], [2, aT, cTop, s.tY - 0.2], [3, cT, cTop, s.tY - 0.2], [4, cTop, aT, s.tC], [5, cTop, cT, s.tC]];
      for (const [i, a, b, t0] of legs) {
        const kk = P(lt, t0, t0 + 0.9), on = kk > 0 && kk < 1 && (!r2 || i < 2);
        const pp = arc(a, b, eIO(kk), 2.2); setP(s.pk[i], pp); showS(s.pk[i], on ? 1 : 0); follow(s.pl[i], pp, 1.1, on ? 1 : 0);
      }
      const lockOn = r2 ? P(lt, P0 + 0.9, P0 + 1.2) : P(lt, P0 + 0.9, P0 + 1.2) * (1 - P(lt, s.tC + 0.9, s.tC + 1.2));
      s.locks.forEach((l, i) => { l.show(eBack(lockOn)); l.g.position.y = Y + 3.9 + (1 - lockOn) * 1.5; l.g.rotation.y = Math.sin(lt * 2 + i) * 0.2; });
      // 提交后：币从 A 到 C
      const ck = P(lt, s.tC + 1.0, s.tC + 2.2), done = lt > s.tC + 2.2 && !r2;
      setP(s.cn, arc([-10, Y + 4.2, 3], [10, Y + 4.2, 3], eIO(ck), 4)); s.cn.g.rotation.set(0, lt * 4, 0); showS(s.cn, ck > 0 && ck < 1 && !r2 ? 1.3 : 0);
      const aBal = lt > s.tC + 1.0 && !r2 ? 9 : r2 ? 9 : 10, cBal = done ? 11 : r2 ? 11 : 10;
      s.A.bl.set(`$${aBal}`); s.Cc.bl.set(`$${cBal}`); s.A.bl.show(1); s.Cc.bl.show(1);
      // 第二轮：排队等锁的请求
      s.q.forEach((b, i) => {
        const side = i % 2 ? 1 : -1, j = Math.floor(i / 2), t0 = s.tL + 0.2 + i * 0.35;
        const tz = 6.6 + j * 1.3, z = lerp(15, tz, eOut(P(lt, t0, t0 + 1.4)));
        b.at(side * 10 + (rnd(i) - 0.5) * 0.6, Y + (lt < t0 + 1.4 ? hop(((lt - t0) * 2.4) % 1) * 0.3 : 0), z).face(Math.PI).tint(PAL.cyan).blink((lt + i) % 2.4 < 0.15).show(lt > t0 ? eBack(P(lt, t0, t0 + 0.3)) * fadeOut(lt, d) : 0);
      });
      s.wl.forEach((l) => l.show(pulse(lt, s.tL + 1.5, d - 0.2, 0.3)));
      // 协调者倒下
      const dn = P(lt, s.tD - 0.2, s.tD + 0.6);
      s.co.hot(Math.max(pulse(lt, s.tS, s.tD + 0.2, 0.3), dn)).load(1 - dn * 0.95); s.co.blink(lt);
      s.boom.play(P(lt, s.tD, s.tD + 1.2)); s.down.show(eOut(P(lt, s.tD + 0.2, s.tD + 0.7)));
      s.pA.draw(1).flow(dn > 0 ? 0 : lt * 0.8).color(dn > 0.5 ? PAL.red : PAL.indigo, 1.2); s.pC.draw(1).flow(dn > 0 ? 0 : lt * 0.8).color(dn > 0.5 ? PAL.red : PAL.indigo, 1.2);
      K.cam.shake(0.2 * pulse(lt, s.tD, s.tD + 0.8, 0.12));
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d);
      const steps = [['Phase 1 · Prepare', 'Coordinator: all ready?', s.tP], ['Phase 2 · Commit', 'All say yes → commit', s.tC - 0.6], ['Otherwise · Abort', 'Any no → all abort', s.tAb]];
      const a0 = pulse(lt, s.tP, s.tL - 0.6, 0.35) * o;
      if (a0 > 0) {
        H.panel(1330, 260, 530, 260, { accent: H.COL.cyan, a: a0 });
        steps.forEach(([t, sub, t0], i) => { const a = eOut(P(lt, t0, t0 + 0.4)) * a0; H.txt(t, 1356, 310 + i * 76, { size: 28, weight: 800, a, color: i === 2 ? H.COL.amber : H.COL.ink }); H.txt(sub, 1356, 342 + i * 76, { size: 22, a, color: H.COL.mute }); });
      }
      const b = eOut(P(lt, s.tL, s.tL + 0.5)) * o;
      H.card(1330, 300, 530, { tag: 'COST', title: 'Locks held while waiting', lines: [['Lock contention → slow', H.COL.mute], ['Coordinator = single point', eOut(P(lt, s.tS, s.tS + 0.4)) > 0.5 ? H.COL.red : 'rgba(0,0,0,0)']], color: H.COL.red, a: b, size: 24 });
    },
  },

  // ───────── 武器二：TC/C ─────────
  tcc: {
    portrait: { view: { w: 1200, cx: 640, cy: 660 } },
    mood: 'action', stage: 'Weapon 2 · TC/C',
    build(K) {
      const A = vaultIsle(K.root, -11, 0, 'Database A', { seed: 6 }), Cc = vaultIsle(K.root, 11, 0, 'Database C', { seed: 12, color: PAL.cyan });
      bridge(K.root, -5.4, 5.4);
      const cp = place(K.root, capsule()); cp.g.scale.setScalar(1.5);
      const cpl = L(K.root, 'In transit · tx-01', 'amb', 0, 0, 0, { size: 0.58 });
      const cn = place(K.root, coin());
      const nop = L(K.root, 'NOP · no-op', 'name', 11, Y + 6.2, 0, { size: 0.62, bg: INK_BG });
      const okA = L(K.root, '✓', 'ok', -11, Y + 6.3, 0, { size: 0.8 }), okC = L(K.root, '✓', 'ok', 11, Y + 6.3, 0, { size: 0.8 });
      const badC = L(K.root, '✕ Response failed', 'bad', 11, Y + 6.3, 0);
      const plus = L(K.root, '+1', 'ok', 11, Y + 6.3, 0, { size: 0.8 }), back = L(K.root, '+1 refunded', 'amb', -11, Y + 6.3, 0, { size: 0.75 });
      const tT = K.say("Try: A's database"), tN = K.say('C does nothing'), tOK = K.say('If both sides succeed'), tCf = K.say('we confirm'), tF = K.say('If any step fails'), tCa = K.say('we cancel'), tO = K.say('Debit first');
      return { A, Cc, cp, cpl, cn, nop, okA, okC, badC, plus, back, tT, tN, tOK, tCf, tF, tCa, tO };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(5, 7, p), lerp(15, 16, p), lerp(33, 34, p)], [lerp(5.5, 6.5, p), 2, 0], 38);
      K.fx.dof(0.5, 0.26, 2.0);
      const rw = s.tF - 0.5; // 读档：回到“尝试已完成”
      const rwk = pulse(lt, rw - 0.15, rw + 0.45, 0.15); K.fx.flash(0.6, 0.8, 1, rwk * 0.35);
      const second = lt > rw;
      // 尝试：币从 A 飞进桥中间的封套
      const tTry = s.tT + 0.5, tIn = tTry + 1.1;
      const capX = second ? lerp(0, -9.2, eIO(P(lt, s.tCa + 0.2, s.tCa + 1.6))) : lerp(0, 9.2, eIO(P(lt, s.tCf + 0.2, s.tCf + 1.6)));
      const capOn = second ? 1 - P(lt, s.tCa + 1.6, s.tCa + 2.0) : eBack(P(lt, tTry - 0.6, tTry)) * (1 - P(lt, s.tCf + 1.6, s.tCf + 2.0));
      setP(s.cp, [capX, Y, 0]); s.cp.show(capOn * 1.5); s.cp.spin(lt * 2);
      const inCap = second || lt > tIn; s.cp.c.show(inCap ? 1 : 0);
      follow(s.cpl, [capX, Y, 0], 3.4, capOn * (second || lt > tIn ? 1 : 0));
      const fk = P(lt, tTry, tIn); setP(s.cn, arc([-11, Y + 3.6, 0], [0, Y + 1.2, 0], eIO(fk), 2.5)); s.cn.g.rotation.set(0, lt * 4, 0); showS(s.cn, !second && fk > 0 && fk < 1 ? 2 : 0);
      // 余额
      let a = 10, c = 10;
      if (!second) { if (lt > tTry) a = 9; if (lt > s.tCf + 1.6) c = 11; }
      else { a = lt > s.tCa + 1.6 ? 10 : 9; }
      s.A.bl.set(`$${a}`, a === 9 ? '#ffd29a' : '#ffe7b0'); s.Cc.bl.set(`$${c}`, c === 11 ? '#e6ffd6' : '#ffe7b0'); s.A.bl.show(1); s.Cc.bl.show(1);
      s.A.silo.fill(a === 9 ? 0.45 : 0.55); s.Cc.silo.fill(c === 11 ? 0.65 : 0.55);
      s.nop.show(!second ? pulse(lt, s.tN - 0.1, s.tOK, 0.3) : 0);
      s.okA.show(!second ? pulse(lt, s.tOK, s.tCf + 0.2, 0.25) : 0); s.okC.show(!second ? pulse(lt, s.tOK + 0.15, s.tCf + 0.2, 0.25) : 0);
      s.plus.show(!second ? pulse(lt, s.tCf + 1.6, rw - 0.1, 0.25) : 0);
      s.badC.show(second ? pulse(lt, rw + 0.4, s.tCa + 1.4, 0.25) : 0);
      s.back.show(second ? pulse(lt, s.tCa + 1.6, d - 0.2, 0.25) : 0);
      s.Cc.silo.color(second && lt < s.tCa + 1.4 && lt > rw + 0.4 ? PAL.red : PAL.cyan);
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d), a = eOut(P(lt, s.tT - 0.6, s.tT)) * o;
      if (a <= 0) return;
      const x0 = 1330, y0 = 320, w = 530, rows = [['Try', '−$1', 'NOP'], ['Confirm', 'NOP', '+$1'], ['Cancel', '+$1', 'NOP']];
      const rw = s.tF - 0.5, cur = lt < s.tCf ? 0 : lt < rw ? 1 : lt < s.tCa ? 0 : 2;
      H.panel(x0, y0, w, 262, { accent: H.COL.amber, a });
      H.txt('TC/C · one local txn per step', x0 + 24, y0 + 38, { size: 20, weight: 800, color: H.COL.amber, a });
      H.txt('A', x0 + 330, y0 + 80, { size: 22, color: H.COL.mute, a, align: 'center' }); H.txt('C', x0 + 450, y0 + 80, { size: 22, color: H.COL.mute, a, align: 'center' });
      rows.forEach(([n, ca, cc], i) => {
        const y = y0 + 128 + i * 46, on = i === cur;
        if (on) { H.x.save(); H.x.globalAlpha = a * 0.22; H.x.fillStyle = i === 2 ? H.COL.amber : H.COL.lime; H.x.fillRect(x0 + 12, y - 32, w - 24, 44); H.x.restore(); }
        H.txt(n, x0 + 24, y, { size: 25, weight: on ? 800 : 600, a: a * (on ? 1 : 0.6) });
        H.txt(ca, x0 + 330, y, { size: 25, f: H.MONO, align: 'center', a: a * (on ? 1 : 0.6) }); H.txt(cc, x0 + 450, y, { size: 25, f: H.MONO, align: 'center', a: a * (on ? 1 : 0.6) });
      });
      const b = eOut(P(lt, s.tO, s.tO + 0.4)) * o;
      H.card(x0, 610, w, { tag: 'ORDER', title: 'Debit first, credit later', lines: [['No spending money in flight', H.COL.mute]], color: H.COL.lime, a: b, size: 23 });
    },
  },

  // ───────── 武器三：Saga ─────────
  saga: {
    mood: 'action', stage: 'Weapon 3 · Saga',
    build(K) {
      place(K.root, island({ r: 16, seed: 18, tiles: true }), 0, 0, 0);
      const A = place(K.root, silo({ r: 1.4, h: 3.0, color: PAL.indigo }), -9, Y, -3.5), Cs = place(K.root, silo({ r: 1.4, h: 3.0, color: PAL.cyan }), 9, Y, -3.5);
      A.fill(0.55); Cs.fill(0.55);
      const bA = L(K.root, '$10', 'bal', -9, Y + 4.6, -3.5), bC = L(K.root, '$10', 'bal', 9, Y + 4.6, -3.5);
      // 一条线：两个步骤台
      const rail = mesh(new RoundedBoxGeometry(22, 0.3, 1.6, 2, 0.1), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); rail.position.set(0, Y + 0.15, 2); K.root.add(rail);
      const rl = new THREE.Mesh(new THREE.BoxGeometry(22, 0.05, 0.08), glowMat(PAL.cyan, 1.2)); rl.position.set(0, Y + 0.32, 2); K.root.add(rl);
      const pads = [-9, 9].map((x) => place(K.root, ring(1.6, { color: PAL.indigo, w: 0.16, k: 1.6 }), x, Y + 0.32, 2));
      const pl = [L(K.root, '① Debit A', 'ind', -9, Y + 0.2, 4.6, { size: 0.66 }), L(K.root, '② Credit C', 'ind', 9, Y + 0.2, 4.6, { size: 0.66 })];
      const runner = place(K.root, bit({ color: PAL.cyan, scale: 1.25 }));
      const cn = place(K.root, coin());
      const ok1 = L(K.root, '✓ Committed', 'ok', -9, Y + 2.7, 2, { size: 0.6 }), bad2 = L(K.root, '✕ Failed', 'bad', 9, Y + 2.7, 2);
      const comp = L(K.root, '↺ Compensate: A +1', 'amb', 0, 0, 0, { size: 0.62 });
      const boom = place(K.root, burst({ color: PAL.red, n: 22, spread: 2.4, up: 2.4 }), 9, Y + 1, 2);
      place(K.root, island({ r: 4.5, seed: 21, top: 0x3b4f72 }), 0, 1.5, -12);
      const orch = place(K.root, tower({ w: 2.6, d: 2.6, h: 5, color: 0x463a7e, seed: 44 }), 0, Y + 1.5, -12);
      const oL = L(K.root, 'Orchestrator', 'ind', 0, Y + 7.8, -12, { size: 0.62 });
      const bm = [beam([[0, Y + 6, -10.5], [-5, Y + 6, -4], [-9, Y + 1.2, 2]], { color: PAL.indigo, r: 0.06, k: 1.2 }), beam([[0, Y + 6, -10.5], [5, Y + 6, -4], [9, Y + 1.2, 2]], { color: PAL.indigo, r: 0.06, k: 1.2 })];
      bm.forEach((b) => K.root.add(b.g));
      const tLn = K.say('Line the operations up'), t1 = K.say('Step one debits A'), t2 = K.say('Step two credits C'), tF = K.say('If step two fails'), tCp = K.say('we compensate in reverse'), tBk = K.say('give A its dollar back'), tOr = K.say('Wallets usually use orchestration'), tPa = K.say('By comparison');
      return { A, Cs, bA, bC, pads, pl, runner, cn, ok1, bad2, comp, boom, orch, oL, bm, tLn, t1, t2, tF, tCp, tBk, tOr, tPa };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tOr - 0.6, s.tOr + 1.4));
      camLerp(K, [[2, 11, 25], [2, 2, 0]], [[6, 15, 28], [4, 3, -3]], k, 38);
      K.fx.dof(0.5, 0.26, 2.0);
      const ln = eOut(P(lt, s.tLn - 0.4, s.tLn + 0.6));
      s.pads.forEach((r, i) => r.show(ln)); s.pl.forEach((l) => l.show(ln));
      // 跑者：起点 → ① → ② (失败) → 退回 ①
      const xr = keys(lt, [[s.t1 - 1.4, -14], [s.t1 - 0.1, -9], [s.t2 - 0.6, -9], [s.t2 + 0.8, 9], [s.tCp - 0.2, 9], [s.tCp + 1.2, -9]], eIO);
      const moving = (lt > s.t1 - 1.4 && lt < s.t1 - 0.1) || (lt > s.t2 - 0.6 && lt < s.t2 + 0.8) || (lt > s.tCp - 0.2 && lt < s.tCp + 1.2);
      const failed = lt > s.tF - 0.2, comping = lt > s.tCp - 0.2;
      s.runner.at(xr, Y + 0.3 + (moving ? hop((lt * 2.6) % 1) * 0.35 : 0), 2).face(comping && lt < s.tCp + 1.2 ? -Math.PI / 2 : Math.PI / 2).tint(comping ? PAL.amber : failed ? PAL.red : PAL.cyan, 0.4).squash(failed && lt < s.tF + 0.15 ? 0.7 : 1).show(eBack(P(lt, s.t1 - 1.4, s.t1 - 1.0)));
      // 余额与步骤状态
      const deb = lt > s.t1 + 0.2, back = lt > s.tCp + 1.3;
      s.bA.set(deb && !back ? '$9' : '$10', deb && !back ? '#ffd29a' : '#ffe7b0'); s.bA.show(1); s.bC.set('$10'); s.bC.show(1);
      s.A.fill(deb && !back ? 0.45 : 0.55);
      const ck = P(lt, s.t1 - 0.1, s.t1 + 0.7); setP(s.cn, arc([-9, Y + 3.6, -3.5], [-9, Y + 1.5, 2], eIO(ck), 1.5)); s.cn.g.rotation.set(0, lt * 4, 0); showS(s.cn, ck > 0 && ck < 1 ? 1 : 0);
      s.ok1.set(back ? '↺ Compensated' : '✓ Committed', back ? '#ffe7b0' : '#e6ffd6'); s.ok1.show(eOut(P(lt, s.t1 + 0.3, s.t1 + 0.7)));
      s.pads[0].color(back ? PAL.amber : deb ? PAL.lime : PAL.indigo, 1.6); s.pads[1].color(failed ? PAL.red : PAL.indigo, 1.6);
      s.bad2.show(eOut(P(lt, s.tF, s.tF + 0.4))); s.boom.play(P(lt, s.tF - 0.1, s.tF + 1.0));
      if (comping && lt < s.tCp + 1.6) follow(s.comp, [xr, Y, 2], 2.6, pulse(lt, s.tCp - 0.2, s.tCp + 1.6, 0.25)); else s.comp.show(0);
      // 编排者
      const ok = eOut(P(lt, s.tOr, s.tOr + 1.0));
      s.bm.forEach((b) => b.draw(ok).flow(lt * 0.9)); s.oL.show(ok); s.orch.blink(lt); s.orch.load(0.3 + 0.7 * ok);
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d);
      const a = eOut(P(lt, s.tPa - 0.2, s.tPa + 0.4)) * o;
      if (a <= 0) return;
      const x0 = 1330, y0 = 260, w = 530; H.panel(x0, y0, w, 214, { accent: H.COL.cyan, a });
      H.txt('TC/C vs Saga', x0 + 24, y0 + 40, { size: 20, weight: 800, color: H.COL.cyan, a, f: H.DISP, ls: 2 });
      H.txt('TC/C: parallel steps', x0 + 24, y0 + 90, { size: 27, weight: 700, a }); H.txt('lower latency', x0 + w - 24, y0 + 90, { size: 23, color: H.COL.lime, a, align: 'right' });
      H.txt('Saga: linear, step by step', x0 + 24, y0 + 142, { size: 27, weight: 700, a });
      H.txt('Both: brief inconsistency, compensation', x0 + 24, y0 + 190, { size: 21, color: H.COL.mute, a });
    },
  },

  // ───────── 首领：覆盖写 ─────────
  crud: {
    portrait: { view: { w: 1650, cx: 540, cy: 640 } },
    mood: 'boss', stage: 'Boss · The Overwrite',
    build(K) {
      place(K.root, island({ r: 13, seed: 33, top: 0x4a2f4e }), 0, 0, 0);
      const ped = mesh(new RoundedBoxGeometry(6.4, 2.2, 2.4, 3, 0.25), mat(0x2b2a5a, { rough: 0.35, clearcoat: 0.8 })); ped.position.set(0, Y + 1.1, -1); K.root.add(ped);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.6), glowMat(0x2a3a8a, 0.9)); scr.position.set(0, Y + 1.1, 0.22); K.root.add(scr);
      const bal = L(K.root, 'Balance $10', 'bal', 0, Y + 1.2, 0.4, { size: 1.5 });
      const stamp = new THREE.Group(); K.root.add(stamp);
      stamp.add(mesh(new RoundedBoxGeometry(2.4, 0.6, 1.4, 3, 0.15), mat(0x6b4a52, { rough: 0.6 })));
      { const hd = mesh(new THREE.CylinderGeometry(0.25, 0.3, 1.6, 10), mat(0x5a3b36)); hd.position.y = 1.1; stamp.add(hd); }
      const shards = [0, 1, 2].map((i) => place(K.root, burst({ color: PAL.indigo, n: 18, size: 0.16, spread: 3, up: 2, seed: 50 + i }), 0, Y + 1.2, 0.6));
      const ghosts = [0, 1, 2].map((i) => { const g = place(K.root, tile(PAL.red, 1.6, 1.6), -4.5 + i * 0, 0, 0); return g; });
      const aud = place(K.root, bit({ color: PAL.amber, scale: 1.35 }));
      const mg = magnifier(); aud.g.children[0].add(mg); mg.position.set(0.7, 0.8, 0.4); mg.scale.setScalar(0.9);
      const q1 = L(K.root, 'Why $11?', 'amb', 0, 0, 0, { size: 0.7 }), q2 = L(K.root, 'And last month?', 'amb', 0, 0, 0, { size: 0.7 });
      const qq = [0, 1, 2].map(() => L(K.root, '?', 'bad', 0, 0, 0, { size: 0.9 }));
      const tCur = K.say('Plain CRUD keeps'), tO = K.say('each new value overwrites'), tAsk = K.say('Then an auditor asks'), tW = K.say('why is the balance'), tM = K.say('What was it last month'), tN = K.say('Nobody can answer'), tR = K.say('Reconciliation finds differences');
      const writes = [[tCur + 0.2, 9], [tO + 0.2, 12], [tO + 1.6, 11]];
      return { ped, bal, stamp, shards, ghosts, aud, q1, q2, qq, writes, tCur, tO, tAsk, tW, tM, tN, tR };
    },
    update(s, lt, d, K) {
      K.fx.mood(0xff2244, 0.5 + 0.1 * Math.sin(lt * 2));
      const k = eIO(P(lt, s.tAsk - 0.8, s.tAsk + 1.2));
      camLerp(K, [[0, 9, 21], [0, 2.8, 0]], [[4, 10, 22], [-1, 2.6, 1]], k, 40);
      K.fx.dof(0.5, 0.26, 2.0);
      // 盖章：每次写入，旧值碎掉
      let v = 10, sy = 4.8, hit = -1;
      s.writes.forEach(([t, val], i) => {
        if (lt > t) v = val;
        const kk = lt - t; if (kk > -0.5 && kk < 0.6) { sy = kk < 0 ? lerp(4.8, 3.2, eIn(P(kk, -0.5, 0))) : lerp(3.2, 4.8, eOut(P(kk, 0.1, 0.6))); hit = i; }
        s.shards[i].play(P(lt, t, t + 1.3));
      });
      s.stamp.position.set(0, Y + sy, 1.0); s.stamp.visible = lt > s.writes[0][0] - 0.6 && lt < s.writes[2][0] + 0.7;
      s.bal.set(`Balance $${v}`, '#ffe7b0'); s.bal.show(1);
      K.cam.shake(0.12 * Math.max(...s.writes.map(([t]) => pulse(lt, t, t + 0.35, 0.08))));
      // 历史空位：本该有记录的地方，什么都没有
      s.ghosts.forEach((g, i) => { g.g.position.set(-3 + i * 3, Y, 4.6); g.show(eOut(P(lt, s.tM + 0.2 + i * 0.15, s.tM + 0.7 + i * 0.15))); g.tint(PAL.red, 0.5 + 0.8 * Math.sin(lt * 5 + i) ** 2); });
      s.qq.forEach((q, i) => { q.g.position.set(-3 + i * 3, Y + (K.U.PORTRAIT ? 0.4 : 1.6) + Math.sin(lt * 3 + i) * 0.15, K.U.PORTRAIT ? 5.6 : 4.6); q.show(eOut(P(lt, s.tM + 0.4 + i * 0.15, s.tM + 0.9 + i * 0.15))); });
      // 审计员
      const ak = lt - (s.tAsk - 1.4), ax = lerp(-11, -6.2, eOut(P(ak, 0, 1.4)));
      s.aud.at(ax, Y + (ak < 1.4 ? hop((ak * 2.4) % 1) * 0.3 : 0), 2.4).look(0, 0).tint(PAL.amber, 0.35).show(ak > 0 ? eBack(P(ak, 0, 0.3)) : 0);
      s.q1.g.position.set(ax, Y + 3.3, 2.4); s.q1.show(pulse(lt, s.tW - 0.2, s.tM - 0.1, 0.25));
      s.q2.g.position.set(ax, Y + 3.3, 2.4); s.q2.show(pulse(lt, s.tM - 0.1, d - 0.2, 0.25));
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d), a = eOut(P(lt, s.tR - 0.2, s.tR + 0.4)) * o;
      H.card(1330, 560, 530, { tag: 'RECONCILIATION', title: 'Finds differences only', lines: [['No root cause, no history', H.COL.mute]], color: H.COL.red, a, size: 23 });
      const b = eOut(P(lt, s.tO + 0.2, s.tO + 0.7)) * (1 - eIn(P(lt, s.tR - 0.6, s.tR - 0.2)));
      H.card(1330, 560, 530, { tag: 'CRUD', title: 'UPDATE balance = 11', lines: [['Old value gone, history gone', H.COL.mute]], color: H.COL.red, a: b, size: 23 });
    },
  },

  // ───────── 反击：事件溯源 ─────────
  es: {
    mood: 'action', stage: 'Gear · Event Sourcing',
    build(K) {
      place(K.root, island({ r: 17, seed: 36, tiles: true }), 0, 0, 0);
      // 命令队列（左）→ 状态机（中）→ 事件日志（右）；状态储罐在后方
      const belt = mesh(new RoundedBoxGeometry(9, 0.36, 2, 3, 0.12), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); belt.position.set(-9.5, Y + 0.18, 2); K.root.add(belt);
      const sm = place(K.root, machine(PAL.cyan, 1.4), -2.6, Y, 2);
      const smL = L(K.root, 'State machine', 'info', -2.6, Y + 3.3, 2, { size: 0.66 });
      const qL = L(K.root, 'Command queue · FIFO', 'name', -9.5, Y + 0.2, 4.0, { size: 0.58 });
      const rail = mesh(new RoundedBoxGeometry(12.6, 0.3, 2.8, 3, 0.1), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 })); rail.position.set(7.4, Y + 0.15, 2); K.root.add(rail);
      const eL = L(K.root, 'Event log', 'name', 7.4, Y + 0.2, 4.4, { size: 0.58 });
      const app = L(K.root, 'Append-only', 'amb', 12.5, Y + 2.4, 2, { size: 0.62 });
      const st = place(K.root, silo({ r: 1.5, h: 3, color: PAL.lime }), 7.4, Y, -4.8); st.fill(0.5);
      const stL = L(K.root, '', 'bal', 7.4, Y + 4.4, -4.8, { size: 0.7 });
      const stN = L(K.root, 'State = result of events', 'name', 7.4, Y + 0.3, -3.6, { size: 0.58 });
      const tC = K.say('A request is a command'), tV = K.say('The state machine validates'), tG = K.say('Only a valid command produces events'), tLow = K.say('If the balance is too low'), tF = K.say('An event is a fact'), tAp = K.say("It's append-only"), tR = K.say('The balance is just the result'), tD = K.say('The balance is just the result', 2.2);
      // 命令：[文字, 处理时刻, 产生的事件]
      const cmds = [['A→C $1', tV - 0.2, [['A −1', 'A', -1], ['C +1', 'C', 1]]], ['B→A $5', tG + 0.5, [['B −5', 'B', -5], ['A +5', 'A', 5]]], ['C→B $50', tLow - 0.3, []], ['A→B $2', tF + 0.9, [['A −2', 'A', -2], ['B +2', 'B', 2]]]];
      const C = cmds.map(([t, tp, evs], i) => ({ t, tp, evs, ok: evs.length > 0, enter: tC - 0.6 + i * 0.5, box: place(K.root, crate(PAL.cyan, 1.1)), lb: L(K.root, t, 'info', 0, 0, 0, { size: 0.5, font: MONO }) }));
      const E = []; C.forEach((c) => c.evs.forEach(([t, acc, dv], j) => E.push({ t, acc, dv, at: c.tp + 0.9 + j * 0.35, tile: place(K.root, tile(dv < 0 ? PAL.amber : PAL.lime, 1.6, 2.2)), lb: L(K.root, t, dv < 0 ? 'amb' : 'ok', 0, 0, 0, { size: 0.48, font: MONO }) })));
      const pk = place(K.root, packet(PAL.lime, 0.4));
      const rej = L(K.root, '✕ Too low · no event', 'bad', -2.6, Y + 4.4, 2, { size: 0.62 });
      const rb = place(K.root, burst({ color: PAL.red, n: 18, spread: 2, up: 2 }), -2.6, Y + 2, 2);
      return { sm, smL, qL, eL, app, st, stL, stN, C, E, pk, rej, rb, tC, tV, tG, tLow, tF, tAp, tR, tD };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 6, p), lerp(12, 13.5, p), lerp(22, 24, p)], [lerp(-1, 5, p), 1.6, lerp(1.5, -0.5, p)], 40);
      K.fx.dof(0.5, 0.26, 2.0);
      s.sm.spin(lt * 0.8 + 3 * Math.max(...s.C.map((c) => P(lt, c.tp, c.tp + 0.9)) .map((u) => (u > 0 && u < 1 ? u : 0))));
      const busy = s.C.find((c) => lt > c.tp && lt < c.tp + 1.0);
      s.sm.glow(busy && !busy.ok ? PAL.red : busy ? PAL.lime : PAL.cyan, busy ? 2.0 : 1.4);
      s.smL.show(1); s.qL.show(1); s.eL.show(1);
      // 命令方块：入队 → 排队前移 → 进状态机
      s.C.forEach((c, i) => {
        if (lt < c.enter) { c.box.show(0); c.lb.show(0); return; }
        const ahead = s.C.filter((o, j) => j < i && lt < o.tp).length;
        const qx = -5.6 - ahead * 2.2, x0 = -15;
        let x = lerp(x0, qx, eOut(P(lt, c.enter, c.enter + 0.8))), y = Y + 0.36, sh = eBack(P(lt, c.enter, c.enter + 0.3));
        if (lt > c.tp - 0.6) { const kk = P(lt, c.tp - 0.6, c.tp); x = lerp(-5.6, -2.6, eIO(kk)); y = Y + 0.36 + hop(kk) * 1.2 + (kk >= 1 ? 1.2 : 0); }
        if (lt > c.tp) { sh = c.ok ? 1 - P(lt, c.tp, c.tp + 0.35) : 1; if (!c.ok) { const kk = P(lt, c.tp + 0.4, c.tp + 1.4); x = lerp(-2.6, -2.0, kk); y = Y + 1.6 + hop(kk) * 1.5 - kk * 2.5; sh = 1 - P(kk, 0.6, 1); c.box.tint(PAL.red, 0.5); } }
        else c.box.tint(PAL.cyan, 0.25);
        setP(c.box, [x, y, 2]); c.box.show(sh); follow(c.lb, [x, y, 2], 1.4, sh > 0.5 ? 1 : 0);
      });
      const bad = s.C[2]; s.rej.show(pulse(lt, bad.tp + 0.2, bad.tp + 2.6, 0.25)); s.rb.play(P(lt, bad.tp + 0.3, bad.tp + 1.3));
      // 事件砖：追加到日志右端
      const bal = { A: 10, B: 10, C: 10 };
      let flying = null;
      s.E.forEach((e, i) => {
        const x = 2.2 + i * 2.05, kk = P(lt, e.at - 0.6, e.at);
        const pp = arc([-2.6, Y + 2.2, 2], [x, Y + 0.3, 2], eIO(kk), 2.4);
        setP(e.tile, kk < 1 ? pp : [x, Y + 0.3, 2]); e.tile.show(kk > 0 ? 1 : 0); e.tile.g.rotation.y = (1 - kk) * 2;
        follow(e.lb, kk < 1 ? pp : [x, Y + 0.3, 2], 1.0, kk >= 1 ? 1 : 0);
        if (lt > e.at + 0.5) bal[e.acc] += e.dv;
        if (lt > e.at && lt < e.at + 0.5) flying = { from: [x, Y + 0.8, 2], k: P(lt, e.at, e.at + 0.5) };
      });
      if (flying) { setP(s.pk, arc(flying.from, [7.4, Y + 3.4, -4.8], eIO(flying.k), 2.5)); showS(s.pk, 1); } else showS(s.pk, 0);
      s.stL.set(`A $${bal.A} · B $${bal.B} · C $${bal.C}`); s.stL.show(eOut(P(lt, s.tC, s.tC + 0.5)));
      s.app.show(eOut(P(lt, s.tAp - 0.2, s.tAp + 0.3)));
      s.stN.show(eOut(P(lt, s.tR - 0.2, s.tR + 0.4)));
      s.st.color(lt > s.tR && lt < s.tR + 1.2 ? PAL.amber : PAL.lime);
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d);
      const a = eOut(P(lt, s.tF - 0.2, s.tF + 0.4)) * (1 - eIn(P(lt, s.tD - 0.6, s.tD - 0.2)));
      H.card(1330, 690, 530, { tag: 'COMMAND vs EVENT', title: 'Command = intent, event = fact', lines: [['Commands can fail; events happened', H.COL.mute]], color: H.COL.cyan, a, size: 23 });
      const b = eOut(P(lt, s.tD - 0.2, s.tD + 0.4)) * o;
      H.card(1330, 690, 530, { tag: 'DETERMINISTIC', title: 'Same events → same balance', lines: [['No external I/O, no randomness', H.COL.mute]], color: H.COL.lime, a: b, size: 23 });
      const n = eOut(P(lt, s.tC, s.tC + 0.5)) * o;
      H.txt('Illustrative balances', 1860, 670, { size: 20, color: H.COL.dim, align: 'right', a: n });
    },
  },

  // ───────── 重放 + 快照 ─────────
  replay: {
    mood: 'calm', stage: 'Skill · Replay',
    build(K) {
      const N = 12, gap = 2.7, x0 = -15;
      const road = mesh(new RoundedBoxGeometry(N * gap + 2, 0.5, 4.2, 3, 0.2), mat(0x2a2850, { rough: 0.6, clearcoat: 0.5 })); road.position.set(x0 + (N - 1) * gap / 2, Y - 0.25, 0); K.root.add(road);
      for (let i = 0; i < 5; i++) place(K.root, island({ r: 4 + rnd(i) * 2, seed: 60 + i }), -22 + i * 11, -2 - rnd(i + 3) * 2, -10 - rnd(i + 7) * 3);
      const dv = [5, -2, 3, -1, 4, -3, 2, -1, 6, -2, -1, 3]; // 每条事件对 A 的增减（示意）
      const tiles = dv.map((v, i) => { const t = place(K.root, tile(v < 0 ? PAL.amber : PAL.lime, 2.0, 2.6), x0 + i * gap, Y, 0); return t; });
      const nums = dv.map((v, i) => L(K.root, `#${i + 1}  ${v > 0 ? '+' : '−'}${Math.abs(v)}`, v < 0 ? 'amb' : 'ok', x0 + i * gap, Y + 0.4, 2.2, { size: 0.46, font: MONO }));
      const head = new THREE.Group(); K.root.add(head);
      const hm = glowMat(PAL.cyan, 1.8);
      for (const sz of [-1, 1]) { const pst = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3, 0.16), hm); pst.position.set(0, 1.5, sz * 2.1); head.add(pst); }
      { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 4.36), hm); bar.position.y = 3; head.add(bar); }
      { const sh = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3), glowMat(PAL.cyan, 0.5, { opacity: 0.12, additive: true, side: THREE.DoubleSide })); sh.rotation.y = Math.PI / 2; sh.position.y = 1.5; head.add(sh); }
      const balL = L(K.root, '', 'bal', 0, 0, 0, { size: 0.8 });
      const v1 = place(K.root, machine(PAL.indigo, 1.0)), v2 = place(K.root, machine(PAL.cyan, 1.0));
      const v1L = L(K.root, 'Old version', 'ind', 0, 0, 0, { size: 0.55 }), v2L = L(K.root, 'New version', 'info', 0, 0, 0, { size: 0.55 });
      const marks = dv.map((_, i) => L(K.root, '✓', 'ok', x0 + i * gap, Y + 2.2, 0, { size: 0.5 }));
      const snap = new THREE.Group(); K.root.add(snap);
      { const cb = mesh(new RoundedBoxGeometry(1.6, 1.6, 1.6, 3, 0.25), new THREE.MeshPhysicalMaterial({ color: PAL.indigo, emissive: PAL.indigo, emissiveIntensity: 0.4, roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.85 })); cb.position.y = 0.8; snap.add(cb); snap.add(halo(PAL.indigo, 4, 0.5)); }
      const snapL = L(K.root, 'Snapshot', 'ind', 0, 0, 0, { size: 0.55 });
      const tAny = K.say('Want the balance at any moment'), tFr = K.say('Replay events from the start'), tSt = K.say('and stop there'), tCo = K.say('Changed the code'), tVe = K.say('Run the old and new versions'), tCm = K.say('compare them one by one'), tSl = K.say('Too slow from the start'), tSn = K.say('Save snapshots'), tAf = K.say('replay only what comes after');
      const cum = []; dv.reduce((a, v, i) => (cum[i] = a + v), 0);
      return { N, gap, x0, dv, cum, tiles, nums, head, balL, v1, v2, v1L, v2L, marks, snap, snapL, tAny, tFr, tSt, tCo, tVe, tCm, tSl, tSn, tAf };
    },
    update(s, lt, d, K) {
      const X = (i) => s.x0 + i * s.gap;
      // 播放头位置（以事件序号计，-0.5 = 起点之前）
      // h = 已应用的事件条数（0..12）；播放头停在第 h 条之后
      const phase3 = lt > s.tSn + 0.2; // 快照阶段
      const h = !phase3 ? keys(lt, [[s.tFr - 0.3, 0], [s.tSt + 0.3, 7]], eIO) : keys(lt, [[s.tAf - 0.2, 8], [s.tAf + 2.4, 12]], eIO);
      const hn = Math.round(h);
      const camX = keys(lt, [[0, -9], [s.tSt + 0.3, X(6)], [s.tVe, 0], [s.tCm + 1.5, 0], [s.tSn, X(7)], [d, X(10)]], eIO) + 3;
      const wide = pulse(lt, s.tVe - 0.4, s.tSn - 0.2, 0.9);
      K.cam.set([camX + 2, lerp(9.5, 13, wide), lerp(17, 23, wide)], [camX, 1.4, 0], lerp(40, 44, wide));
      K.fx.dof(0.5, lerp(0.26, 0.4, wide), 2.0);
      const vers = lt > s.tVe - 0.4 && lt < s.tSn;
      const hx = X(h) - s.gap * 0.5;
      s.head.visible = !vers && lt > s.tFr - 0.6; s.head.position.set(hx, Y, 0);
      const applied = (i) => vers ? 1 : (phase3 && i < 8 ? 0.15 : i < hn ? 1 : 0.3);
      s.tiles.forEach((t, i) => { t.show(1); t.tint(s.dv[i] < 0 ? PAL.amber : PAL.lime, 0.4 + 1.2 * applied(i)); });
      s.nums.forEach((n, i) => n.show(phase3 && i < 8 ? 0.4 : 1));
      const balA = !vers && lt > s.tFr - 0.3;
      s.balL.g.position.set(hx, Y + 4.2, 0);
      s.balL.set(phase3 && lt < s.tAf - 0.2 ? `From snapshot #8: A = $${s.cum[7]}` : hn === 0 ? 'Start: A = $0' : `After #${hn}: A = $${s.cum[hn - 1]}`); s.balL.show(balA ? 1 : 0);
      // 新旧版本并排扫过同一批事件
      const vk = P(lt, s.tVe + 0.2, s.tCm + 1.6), vx = lerp(X(0) - 2.2, X(11) + 2.2, eIO(vk));
      s.v1.g.position.set(vx, Y, -3.6); s.v2.g.position.set(vx - 0.4, Y, 3.6); s.v1.spin(lt * 3); s.v2.spin(-lt * 3);
      const vs = vers ? eBack(P(lt, s.tVe - 0.4, s.tVe + 0.1)) * (1 - P(lt, s.tSn - 0.6, s.tSn - 0.2)) : 0;
      showS(s.v1, vs); showS(s.v2, vs);
      follow(s.v1L, [vx, Y, -3.6], 3.4, vs > 0.5 ? 1 : 0); follow(s.v2L, [vx - 0.4, Y, 3.6], 3.4, vs > 0.5 ? 1 : 0);
      s.marks.forEach((m, i) => m.show(vers && vx > X(i) + 0.3 && lt > s.tCm - 0.8 ? eBack(P(vx, X(i) + 0.3, X(i) + 1.5)) : 0));
      // 快照
      const sk = eBack(P(lt, s.tSn - 0.2, s.tSn + 0.4));
      s.snap.visible = phase3 && sk > 0.02; s.snap.position.set(X(7), Y + 0.4 + Math.sin(lt * 2) * 0.12, -3.4); s.snap.scale.setScalar(Math.max(0.01, sk)); s.snap.rotation.y = lt * 0.6;
      follow(s.snapL, [X(7), Y + 2.9, -3.4], 0, phase3 ? eOut(P(lt, s.tSn + 0.2, s.tSn + 0.7)) : 0);
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d);
      const qs = [['Balance at any time?', 'Replay up to that moment', s.tAny, s.tCo - 0.2], ['New code. Still right?', 'Old vs new, event by event', s.tCo, s.tSl - 0.2], ['Too slow?', 'Snapshot + later events', s.tSl, d]];
      qs.forEach(([q, a, t0, t1], i) => { const k = pulse(lt, t0, t1, 0.35) * o; H.card(1330, 330, 530, { tag: `AUDIT Q${i + 1}`, title: q, lines: [[a, H.COL.lime]], color: H.COL.cyan, a: k, size: 25 }); });
      const n = eOut(P(lt, s.tSn + 0.6, s.tSn + 1.2)) * o;
      H.card(1330, 520, 530, { tag: 'NOTE', title: 'Reproducible ≠ correct', lines: [['Wrong events replay wrong', H.COL.mute]], color: H.COL.amber, a: n, size: 22 });
      H.txt('Illustrative values', 1860, 880, { size: 20, color: H.COL.dim, align: 'right', a: eOut(P(lt, s.tFr, s.tFr + 0.5)) * o });
    },
  },

  // ───────── 本地磁盘 + Raft ─────────
  raft: {
    mood: 'action', stage: 'Gear · Raft Replication',
    build(K) {
      place(K.root, island({ r: 7.5, seed: 40, tiles: true }), 0, 0, 0);
      const nodes = [raftNode(K.root, -1, 0, { seed: 81, h: 5.2 })];
      const db = place(K.root, silo({ r: 1.1, h: 2.2, color: PAL.lime }), -4.4, Y, 1.8); db.fill(0.5);
      const dbL = L(K.root, 'RocksDB · state', 'ok', -4.4, Y + 3.1, 1.8, { size: 0.55 });
      const dkL = L(K.root, 'Local disk · append-only', 'amb', 1.4, Y + 2.7, 0.6, { size: 0.55 });
      for (const [x, z, sd] of [[-13, -7, 41], [13, -7, 42]]) place(K.root, island({ r: 5.5, seed: sd }), x, -0.5, z);
      nodes.push(raftNode(K.root, -13, -7, { seed: 82, h: 4.6, color: 0x463a7e }), raftNode(K.root, 13, -7, { seed: 83, h: 4.6, color: 0x33437e }));
      nodes[1].tw.g.position.y -= 0.5; nodes[2].tw.g.position.y -= 0.5; nodes[1].ds.forEach((p) => (p.g.position.y -= 0.5)); nodes[2].ds.forEach((p) => (p.g.position.y -= 0.5));
      const cr = place(K.root, crown());
      const rep = [beam([[-1, Y + 5, 0], [-7, Y + 7, -4], [-13, Y + 4.4, -7]], { color: PAL.amber, r: 0.07, k: 1.4 }), beam([[-1, Y + 5, 0], [6, Y + 7, -4], [13, Y + 4.4, -7]], { color: PAL.amber, r: 0.07, k: 1.4 }), beam([[-13, Y + 4.4, -7], [0, Y + 8, -9], [13, Y + 4.4, -7]], { color: PAL.amber, r: 0.07, k: 1.4 })];
      rep.forEach((b) => K.root.add(b.g));
      const pk = Array.from({ length: 4 }, () => place(K.root, packet(PAL.amber, 0.42)));
      const inPk = Array.from({ length: 6 }, () => place(K.root, packet(PAL.cyan, 0.4)));
      const boom = place(K.root, burst({ color: PAL.red, n: 26, spread: 3, up: 3 }), -1, Y + 4, 0);
      const spof = L(K.root, '✕ Down', 'bad', -1, Y + 7.4, 0);
      const keyL = L(K.root, 'Event list = source of truth', 'amb', 0, 0, 0, { size: 0.62 });
      const rebuild = L(K.root, 'Rebuildable from events', 'name', -4.4, Y + 0.2, 4.0, { size: 0.55 });
      const maj = L(K.root, 'Majority 2/3 alive ✓', 'ok', 0, Y + 9.5, -8, { size: 0.75 });
      const nl = [L(K.root, 'Leader', 'amb', -1, Y + 0.2, 3.2, { size: 0.55 }), L(K.root, 'Follower', 'ind', -13, Y - 0.3, -3.6, { size: 0.55 }), L(K.root, 'Follower', 'ind', 13, Y - 0.3, -3.6, { size: 0.55 })];
      const tL = K.say('commands and events are appended'), tS = K.say('state lives in a local RocksDB'), tP = K.say('one machine is a single point of failure'), tK = K.say('so the event list is what we protect'), tRb = K.say('State and snapshots can be rebuilt'), tR = K.say('Raft replicates it'), tD = K.say('When the leader goes down'), tT = K.say('a follower takes over'), tM = K.say('While a majority lives');
      return { nodes, db, dbL, dkL, cr, rep, pk, inPk, boom, spof, keyL, rebuild, maj, nl, tL, tS, tP, tK, tRb, tR, tD, tT, tM };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tR - 1.2, s.tR + 1.0));
      camLerp(K, [[4, 10, 21], [-0.5, 3.4, 0.5]], [[0, 16, 27], [0, 3.2, -4]], k, 38);
      K.fx.dof(0.5, lerp(0.26, 0.34, k), 2.0);
      const [n0, n1, n2] = s.nodes;
      // 跟随者岛：tR 前隐藏
      const fk = eBack(P(lt, s.tR - 0.4, s.tR + 0.5));
      for (const n of [n1, n2]) { n.tw.g.visible = fk > 0.02; n.tw.g.scale.set(1, Math.max(0.01, fk), 1); }
      // 磁盘片计数：事件写入
      const ev = (t) => Math.min(6, Math.max(0, Math.floor((t - (s.tL - 0.4)) / 0.55)));
      const nLocal = lt < s.tP ? ev(lt) : ev(s.tP);
      const dead = P(lt, s.tP - 0.2, s.tP + 0.5) * (1 - P(lt, s.tR - 0.6, s.tR)) + P(lt, s.tD - 0.1, s.tD + 0.5);
      const nRep = lt > s.tR ? Math.min(6, 2 + Math.floor((lt - s.tR) / 0.5)) : 0;
      n0.ds.forEach((p, i) => p.show(i < (lt > s.tR ? Math.max(nLocal, Math.min(nRep, lt > s.tD ? 99 : nRep)) : nLocal) ? 1 : 0));
      [n1, n2].forEach((n) => n.ds.forEach((p, i) => p.show(fk > 0.5 && i < (lt > s.tR + 0.5 ? Math.min(6, nRep + (lt > s.tT ? 1 : 0)) : 0) ? 1 : 0)));
      s.inPk.forEach((p, i) => { const t0 = s.tL - 0.9 + i * 0.55, kk = P(lt, t0, t0 + 0.5); setP(p, arc([5, Y + 3, 5], [1.4, Y + 1.5, 0.6], eIO(kk), 1.5)); showS(p, kk > 0 && kk < 1 ? 1 : 0); });
      n0.tw.hot(dead).load(1 - 0.85 * dead); n0.tw.blink(lt); n1.tw.blink(lt + 0.3); n2.tw.blink(lt + 0.6);
      s.boom.play(Math.max(P(lt, s.tP, s.tP + 1.1) * (lt < s.tR ? 1 : 0), P(lt, s.tD, s.tD + 1.1)));
      s.spof.show(pulse(lt, s.tP + 0.2, s.tR - 0.3, 0.25) + pulse(lt, s.tD + 0.2, d - 0.2, 0.25));
      K.cam.shake(0.18 * (pulse(lt, s.tP, s.tP + 0.6, 0.1) + pulse(lt, s.tD, s.tD + 0.6, 0.1)));
      s.db.color(lt > s.tK && lt < s.tR ? PAL.indigo : PAL.lime); s.dbL.show(eOut(P(lt, s.tS - 0.2, s.tS + 0.3)) * (1 - P(lt, s.tR - 0.4, s.tR)));
      s.dkL.show(eOut(P(lt, s.tL, s.tL + 0.4)) * (1 - P(lt, s.tK - 0.4, s.tK)));
      follow(s.keyL, [n0.x + 2.4, Y + 2.6, n0.z + 0.6], 0, pulse(lt, s.tK, s.tR + 0.2, 0.3));
      s.rebuild.show(pulse(lt, s.tRb, s.tR + 0.2, 0.3));
      n0.ds.forEach((p) => { p.g.children[1].material.color.set(PAL.amber).multiplyScalar(1.6 + (lt > s.tK && lt < s.tR ? 1.2 * Math.sin(lt * 6) ** 2 : 0)); });
      // 复制：领导者 → 跟随者
      const leaderNew = lt > s.tT;
      s.rep[0].draw(lt > s.tR && lt < s.tD ? eOut(P(lt, s.tR, s.tR + 0.8)) : 0).flow(lt);
      s.rep[1].draw(lt > s.tR && lt < s.tD ? eOut(P(lt, s.tR + 0.2, s.tR + 1.0)) : 0).flow(lt);
      s.rep[2].draw(leaderNew ? eOut(P(lt, s.tT + 0.2, s.tT + 1.0)) : 0).flow(lt);
      s.pk.forEach((p, i) => {
        let a, b, t0;
        if (lt < s.tD) { t0 = s.tR + 0.6 + Math.floor(i / 2) * 1.0; a = [-1, Y + 5, 0]; b = i % 2 ? [13, Y + 4, -7] : [-13, Y + 4, -7]; }
        else { t0 = s.tT + 0.8 + i * 0.6; a = [-13, Y + 4, -7]; b = [13, Y + 4, -7]; }
        const kk = P(lt, t0, t0 + 0.8); setP(p, arc(a, b, eIO(kk), 3)); showS(p, kk > 0 && kk < 1 ? 1 : 0);
      });
      // 王冠：领导者 → 新领导者
      const ck = P(lt, s.tT - 0.2, s.tT + 0.8);
      const cp = ck <= 0 ? [-1, Y + 7.6, 0] : arc([-1, Y + 7.6, 0], [-13, Y + 6.6, -7], eIO(ck), 4);
      setP(s.cr, cp); s.cr.g.rotation.y = lt; showS(s.cr, lt > s.tR - 0.3 ? eBack(P(lt, s.tR - 0.3, s.tR + 0.3)) : 0);
      s.nl[0].set(lt > s.tD ? 'Old leader' : 'Leader'); s.nl[0].show(lt > s.tR - 0.3 ? 1 : 0); s.nl[1].set(leaderNew ? 'New leader' : 'Follower', leaderNew ? '#ffe7b0' : '#e0e1ff'); s.nl[1].show(fk > 0.5 ? 1 : 0); s.nl[2].show(fk > 0.5 ? 1 : 0);
      s.maj.show(eOut(P(lt, s.tM, s.tM + 0.5)));
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d);
      const a = pulse(lt, s.tL - 0.3, s.tP - 0.3, 0.3);
      H.card(1330, 250, 530, { tag: 'FAST PATH', title: 'Local append + mmap', lines: [['No network hop; sequential writes', H.COL.mute]], color: H.COL.amber, a, size: 23 });
      const b = eOut(P(lt, s.tR + 0.6, s.tR + 1.2)) * o;
      H.card(1330, K.U.PORTRAIT ? 250 : 740, 530, { tag: 'RAFT CONSENSUS', title: 'Committed log is identical', lines: [['Committed once a majority persists', H.COL.mute]], color: H.COL.amber, a: b, size: 23 });
    },
  },

  // ───────── 多个 Raft 组 + 协调者 + 推送 ─────────
  shard: {
    portrait: { view: { w: 1500, cx: 540, cy: 640 } },
    mood: 'action', stage: 'Finale · Sharded Raft Groups',
    build(K) {
      const G = [];
      for (const [gx, sd, name] of [[-12, 51, 'Raft group 1 · A'], [12, 52, 'Raft group 2 · C']]) {
        place(K.root, island({ r: 7, seed: sd }), gx, 0, -6);
        const ns = [[-2.6, -8], [2.6, -8], [0, -3.8]].map(([dx, z], i) => place(K.root, tower({ w: 2, d: 2, h: i === 2 ? 4.4 : 3.6, color: [0x3b3f82, 0x463a7e, 0x33437e][i], seed: sd * 3 + i }), gx + dx, Y, z));
        const cr = place(K.root, crown()); cr.g.position.set(gx, Y + 5.3, -3.8); cr.g.scale.setScalar(0.8);
        const ro = place(K.root, machine(PAL.lime, 0.7), gx + (gx < 0 ? 4.6 : -4.6), Y, -3.2);
        const rl = L(K.root, 'Read-only SM', 'ok', gx + (gx < 0 ? 4.6 : -4.6), Y + 2.4, -3.2, { size: 0.5 });
        const nm = L(K.root, name, 'name', gx, Y + 0.2, 0.4, { size: 0.58 });
        const rp = [beam([[gx, Y + 4, -3.8], [gx - 1.3, Y + 5, -6.5], [gx - 2.6, Y + 3.6, -8]], { color: PAL.amber, r: 0.05, k: 1.3 }), beam([[gx, Y + 4, -3.8], [gx + 1.3, Y + 5, -6.5], [gx + 2.6, Y + 3.6, -8]], { color: PAL.amber, r: 0.05, k: 1.3 })];
        rp.forEach((b) => K.root.add(b.g));
        G.push({ gx, ns, cr, ro, rl, nm, rp });
      }
      place(K.root, island({ r: 6.5, seed: 55, tiles: true }), 0, 0, 7);
      const co = place(K.root, tower({ w: 2.6, d: 2.6, h: 5, color: 0x463a7e, seed: 91 }), 0, Y, 4.5);
      const coL = L(K.root, 'Saga coordinator', 'ind', 0, Y + 6.4, 4.5, { size: 0.62 });
      const px = place(K.root, ring(2.2, { color: PAL.cyan, w: 0.14, k: 1.4 }), 0, Y + 0.05, 10);
      const pxL = L(K.root, 'Reverse proxy', 'info', 0, Y + 0.2, 12.6, { size: 0.55 });
      const user = place(K.root, bit({ color: PAL.cyan, scale: 1.3 }));
      const cmd = [place(K.root, packet(PAL.amber, 0.5)), place(K.root, packet(PAL.lime, 0.5))];
      const cmdL = [L(K.root, 'A −1', 'amb', 0, 0, 0, { size: 0.55, font: MONO }), L(K.root, 'C +1', 'ok', 0, 0, 0, { size: 0.55, font: MONO })];
      const push = [place(K.root, packet(PAL.lime, 0.42)), place(K.root, packet(PAL.lime, 0.42)), place(K.root, packet(PAL.lime, 0.42))];
      const pushL = L(K.root, 'Push ✓', 'ok', 0, 0, 0, { size: 0.5 });
      const okU = L(K.root, '✓ Transfer done', 'ok', 0, 0, 0, { size: 0.7 });
      const tC = K.say('one Raft group has limited capacity'), tSp = K.say('Split accounts across'), tX = K.say('Cross-group transfers'), tCo = K.say('are still coordinated'), tPu = K.say('Read-only state machines push'), tPo = K.say("so clients don't keep polling");
      return { G, co, coL, px, pxL, user, cmd, cmdL, push, pushL, okU, tC, tSp, tX, tCo, tPu, tPo };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tSp - 0.6, s.tSp + 1.4));
      camLerp(K, [[-12, 11, 14], [-12, 2.4, -5]], [[0, 22, 31], [0, 3.6, -1]], k, 38);
      K.fx.dof(0.5, lerp(0.26, 0.4, k), 2.0);
      const g2 = eBack(P(lt, s.tSp + 0.2, s.tSp + 0.9));
      s.G.forEach((g, gi) => {
        const sh = gi === 0 ? 1 : g2;
        g.ns.forEach((n) => { n.g.visible = sh > 0.02; n.g.scale.set(1, Math.max(0.01, sh), 1); n.blink(lt + gi); });
        g.ns.forEach((n) => n.hot(gi === 0 ? pulse(lt, s.tC, s.tSp + 0.6, 0.4) * 0.8 : 0));
        showS(g.cr, sh * 0.8); g.cr.g.rotation.y = lt; showS(g.ro, sh * (lt > s.tX - 0.5 ? 1 : 0)); g.ro.spin(lt * 1.5);
        g.rl.show(lt > s.tX - 0.5 && sh > 0.5 ? 1 : 0); g.nm.show(sh > 0.5 ? 1 : 0);
      });
      const coOn = eBack(P(lt, s.tX - 0.6, s.tX + 0.2)); s.co.g.visible = coOn > 0.02; s.co.g.scale.set(1, Math.max(0.01, coOn), 1); s.co.blink(lt);
      s.coL.show(coOn > 0.5 ? 1 : 0); s.px.show(coOn); s.pxL.show(coOn > 0.5 ? 1 : 0);
      // 生命周期：用户 → 代理 → 协调者 → 组1 (A−1) → 复制 → 推送 ✓ → 协调者 → 组2 (C+1) → 复制 → 推送 ✓ → 用户 ✓
      const T0 = s.tCo - 0.8, co = [0, Y + 5, 4.5];
      const ub = lt - (T0 - 1.2);
      s.user.at(0, Y + (ub < 1.2 ? hop((ub * 2.4) % 1) * 0.3 : 0), lerp(16, 11.5, eOut(P(ub, 0, 1.2)))).face(Math.PI).tint(lt > s.tPo + 0.8 ? PAL.lime : PAL.cyan, 0.4).show(ub > 0 ? eBack(P(ub, 0, 0.3)) : 0);
      const legs = [[0, co, [s.G[0].gx, Y + 4.4, -3.8], T0], [1, co, [s.G[1].gx, Y + 4.4, -3.8], s.tPu - 0.6]];
      for (const [i, a, b, t0] of legs) {
        const kk = P(lt, t0, t0 + 1.1), pp = arc(a, b, eIO(kk), 3.5); setP(s.cmd[i], pp); showS(s.cmd[i], kk > 0 && kk < 1 ? 1 : 0); follow(s.cmdL[i], pp, 1.0, kk > 0 && kk < 1 ? 1 : 0);
        const rk = P(lt, t0 + 1.1, t0 + 1.8); s.G[i].rp.forEach((r) => r.draw(rk > 0 ? eOut(rk) : 0).flow(lt).alpha(1 - P(lt, t0 + 2.6, t0 + 3.0)));
        s.G[i].ns[2].load(1 - 0 + 0.6 * pulse(lt, t0 + 1.0, t0 + 1.8, 0.2));
      }
      // 推送：只读状态机 → 协调者；最后协调者 → 用户
      const pushes = [[[s.G[0].gx + 4.6, Y + 2, -3.2], co, T0 + 1.9], [[s.G[1].gx - 4.6, Y + 2, -3.2], co, s.tPu + 1.3], [co, [0, Y + 1.6, 11.5], s.tPo + 0.1]];
      let pl = null;
      pushes.forEach(([a, b, t0], i) => { const kk = P(lt, t0, t0 + 0.9), pp = arc(a, b, eIO(kk), 2.5); setP(s.push[i], pp); const on = kk > 0 && kk < 1; showS(s.push[i], on ? 1 : 0); if (on && i < 2) pl = pp; });
      if (pl) follow(s.pushL, pl, 1.0, 1); else s.pushL.show(0);
      follow(s.okU, [0, Y, 11.5], 2.6, eOut(P(lt, s.tPo + 1.0, s.tPo + 1.5)));
    },
    hud(s, lt, d, H, K) {
      const o = fadeOut(lt, d);
      const a = eOut(P(lt, s.tPu - 0.2, s.tPu + 0.4)) * o;
      H.card(1330, 250, 530, { tag: 'CQRS · PUSH', title: 'Read-only SMs push results', lines: [['Polling: laggy, and heavy load', H.COL.mute]], color: H.COL.lime, a, size: 22 });
      const b = pulse(lt, s.tC, s.tSp + 0.8, 0.3);
      H.card(1330, 250, 530, { tag: 'LIMIT', title: 'one Raft group has limited capacity', lines: [['Maxed out: shard by account', H.COL.mute]], color: H.COL.red, a: b, size: 23 });
    },
  },

  // ───────── 通关 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      const c = vaultCity(K.root);
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.lime, PAL.indigo][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      const coins = Array.from({ length: 14 }, () => place(K.root, coin()));
      K.meta.stars[0].at = K.say('Transactions:', -0.3); K.meta.stars[1].at = K.say('Events:', -0.3); K.meta.stars[2].at = K.say('Consensus:', -0.3);
      return { c, fw, coins };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.orbit([0, 3, 0], lerp(20, 40, p), lerp(30, 38, p), lerp(46, 56, p), 32);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
      s.coins.forEach((c, i) => { const a = (i / 14) * 6.28 + lt * 0.5; setP(c, [Math.cos(a) * 9, Y + 6 + Math.sin(lt * 2 + i) * 0.6, Math.sin(a) * 9]); c.g.rotation.set(0, lt * 3 + i, 0); c.show(1.3); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.title.cues = () => [];
scenes.scale.cues = (K, s) => [[s.tK + 0.8, 'warn' in {} ? 'impact' : 'impact', 0.5], [s.tLeg + 0.2, 'pop', 0.6], [s.tLeg + 0.35, 'pop', 0.6], [s.tSh + 0.3, 'rise', 0.7]];
scenes.atomic.cues = (K, s) => [[s.tA + 0.3, 'coin', 0.6], [s.tA + 1.4, 'whoosh', 0.4], [s.tF + 0.4, 'impact'], [s.tAll, 'chime', 0.5]];
scenes.twopc.cues = (K, s) => [[s.tP + 0.2, 'packet', 0.5], [s.tP + 1.1, 'lock', 0.6], [s.tY - 0.2, 'packet', 0.5], [s.tC, 'packet', 0.5], [s.tC + 1.0, 'coin', 0.6], [s.tL - 0.6, 'packet', 0.5], [s.tL + 0.3, 'lock', 0.6], [s.tD, 'impact']];
scenes.tcc.cues = (K, s) => [[s.tT + 0.5, 'coin', 0.6], [s.tOK, 'pass', 0.5], [s.tCf + 1.6, 'coin', 0.6], [s.tF - 0.5, 'rewind', 0.7], [s.tF - 0.1, 'deny', 0.6], [s.tCa + 1.6, 'clink', 0.6]];
scenes.saga.cues = (K, s) => [[s.t1 + 0.2, 'coin', 0.6], [s.tF, 'deny', 0.7], [s.tCp + 1.3, 'clink', 0.6], [s.tOr, 'rise', 0.5]];
scenes.crud.cues = (K, s) => [...s.writes.map(([t]) => [t, 'impact', 0.6]), [s.tM + 0.3, 'deny', 0.5]];
scenes.es.cues = (K, s) => [...s.C.map((c) => [c.tp, c.ok ? 'select' : 'deny', 0.6]), ...s.E.map((e) => [e.at, 'drop', 0.45]), [s.tAp, 'lock', 0.5]];
scenes.replay.cues = (K, s) => [[s.tFr, 'rewind', 0.6], [s.tSt + 0.3, 'tick', 0.6], [s.tVe, 'select', 0.5], [s.tSn, 'pop', 0.6], [s.tAf, 'ff', 0.6]];
scenes.raft.cues = (K, s) => [[s.tP, 'impact', 0.7], [s.tR, 'rise', 0.6], [s.tD, 'impact', 0.7], [s.tT, 'chime', 0.6]];
scenes.shard.cues = (K, s) => [[s.tSp + 0.2, 'rise', 0.6], [s.tCo - 0.8, 'packet', 0.5], [s.tPu - 0.6, 'packet', 0.5], [s.tPu + 1.3, 'pass', 0.5], [s.tPo + 1.0, 'objective' in {} ? 'pass' : 'pass', 0.6]];
