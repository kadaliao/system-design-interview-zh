// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改
// 架构课 第 16 课 · 故障检测与切换「坏了要换，别换出两个」
// 复用：闯关动画 ch12 beat（心跳计时环）、ch06 heal（拆成 gossip / sloppy）、ch28 ha / split（热备、双主、任期隔离，重写成 duoWorld）；
// suspect / timeout / elect / cost / title / end 为新做。
import { THREE, PAL, V, island, tower, gate, bit, label, beam, burst, silo, ring, halo, mesh, mat, glowMat, setGlow, place, canvasTex, MONO, SANS } from '../../闯关动画/engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys } from '../../闯关动画/engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fadeOut, inn, tag, restyle, arc, mix, camK, packet, slab, phone } from '../lib/props.js';

export const meta = {
  no: 16, title: 'Failure Detection & Failover', en: 'Failure Detection & Failover', series: 'SYSTEM ARCHITECTURE', mode: 'lesson', quest: 'Replace a failed leader. Never get two.',
  objectives: ['Tell suspicion from proof', 'Have someone take over', 'Keep only one leader'],
  stars: [{ word: 'Timeout = suspicion', sub: 'Balance speed and accuracy' }, { word: 'Reject the old term', sub: 'The receiver does the checking' }, { word: 'Majority to lead', sub: 'No majority: better to stop' }],
  events: [
    { type: 'point', text: 'Heartbeat', at: ['beat', 'send a signal', 0.2] },
    { type: 'warn', text: 'Timeout ≠ proof', at: ['suspect', 'a timeout is only a suspicion', -0.2] },
    { type: 'objective', idx: 0, at: ['timeout', 'vEnd', 0.2] },
    { type: 'point', text: 'Gossip', at: ['gossip', 'who pass it on', 0] },
    { type: 'point', text: 'Hinted handoff', at: ['sloppy', 'That is hinted handoff', 0] },
    { type: 'point', text: 'Hot standby', at: ['standby', 'but publishes nothing', 0] },
    { type: 'objective', idx: 1, at: ['standby', 'vEnd', 0.2] },
    { type: 'problem', text: 'Two leaders', at: ['split', 'Failover has another danger', -0.1] },
    { type: 'point', text: 'Term', at: ['fence', 'called a term', 0] },
    { type: 'solved', text: 'Reject every older term', at: ['fence', 'is rejected', 0.4] },
    { type: 'point', text: 'Majority election', at: ['elect', 'at most one leader', 0] },
    { type: 'objective', idx: 2, at: ['elect', 'vEnd', 0.2] },
  ],
};

const Y = 1.2, HB = PAL.pink, USR = 0x3b4f72, BLUE = 0x60a5fa, D2R = Math.PI / 180;
const at3 = (o, p) => o.g.position.set(p[0], p[1], p[2]);
const scl = (g, s) => { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); };

// ───────── 道具 ─────────
/** 机器（来自 ch28）：四层机架 + 指示灯。state(alive, hot, lt) */
function server(color = 0x34386e, h = 3.4) {
  const g = new THREE.Group(), bm = new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, clearcoat: 0.6, emissive: PAL.red, emissiveIntensity: 0 });
  const body = mesh(new RoundedBoxGeometry(4.4, h, 3.4, 4, 0.25), bm); body.position.y = h / 2; g.add(body);
  const lm = glowMat(PAL.cyan, 1.8);
  for (let r = 0; r < 4; r++) { const sl = mesh(new RoundedBoxGeometry(3.6, 0.5, 0.1, 2, 0.04), mat(0x1b1d3a, { rough: 0.3 })); sl.position.set(0, 0.6 + r * 0.72, 1.72); g.add(sl); for (const x of [0.5, 1.3]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.05), lm); l.position.set(x, 0.6 + r * 0.72, 1.79); g.add(l); } }
  const sm = glowMat(PAL.cyan, 1.8); const strip = new THREE.Mesh(new THREE.BoxGeometry(4.42, 0.1, 3.42), sm); strip.position.y = h - 0.35; g.add(strip);
  const o = { g, top: h, show(s) { scl(g, s); return o; }, state(alive = 1, hot = 0, lt = 0, base = PAL.cyan) { const c = new THREE.Color(base).lerp(new THREE.Color(PAL.red), hot); setGlow(sm, c, 0.25 + 1.6 * alive); setGlow(lm, c, 0.2 + 1.8 * alive * (0.6 + 0.4 * Math.sin(lt * 9))); bm.emissiveIntensity = 0.25 * hot; return o; } };
  return o;
}
/** 王冠（来自架构课 ch06）：谁戴着谁是主 */
function crown(color = PAL.amber, s = 1.3) {
  const g = new THREE.Group(), m = glowMat(color, 2.2);
  const rg = new THREE.Mesh(new THREE.TorusGeometry(0.42 * s, 0.08 * s, 8, 32), m); rg.rotation.x = Math.PI / 2; g.add(rg);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const c = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.42 * s, 6), m); c.position.set(Math.cos(a) * 0.42 * s, 0.22 * s, Math.sin(a) * 0.42 * s); g.add(c); }
  const h = halo(color, 2.2 * s, 0.6); h.position.y = 0.1; g.add(h);
  const o = { g, show(v) { scl(g, v); return o; }, color(c, k = 2.2) { setGlow(m, c, k); h.material.color.set(c).multiplyScalar(0.27 * k); return o; } };
  return o;
}
/** 哨塔（来自 ch12 beacon）：盯心跳的观察者 */
function beacon(color, h = 4) {
  const g = new THREE.Group();
  const base = mesh(new RoundedBoxGeometry(2.4, 0.5, 2.4, 3, 0.15), mat(0x24264d, { rough: 0.5 })); base.position.y = 0.25; g.add(base);
  const col = mesh(new THREE.CylinderGeometry(0.42, 0.7, h, 8), mat(0x2e2b5e, { rough: 0.45, clearcoat: 0.6 })); col.position.y = h / 2 + 0.5; g.add(col);
  const top = h + 1.15, om = glowMat(color, 2.6); const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), om); head.position.y = top; g.add(head);
  const hl = halo(color, 2.8, 0.5); hl.position.y = top; g.add(hl);
  const rm = glowMat(color, 2.0), rg = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.06, 8, 48), rm); rg.position.y = top; g.add(rg);
  const o = { g, top, spin(lt) { rg.rotation.x = Math.PI / 2 + Math.sin(lt * 1.3) * 0.35; rg.rotation.z = lt * 1.5; return o; }, color(c, k = 2.6) { setGlow(om, c, k); hl.material.color.set(c).multiplyScalar(0.18 * k); setGlow(rm, c, 0.77 * k); return o; } };
  return o;
}
/** 黑箱：从外面看不见里面 */
const qTex = canvasTex(256, 256, (x, w) => { x.fillStyle = '#14163a'; x.fillRect(0, 0, w, w); x.strokeStyle = '#ffc04d'; x.lineWidth = 6; x.strokeRect(14, 14, w - 28, w - 28); x.fillStyle = '#ffc04d'; x.font = `800 170px ${SANS}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', w / 2, w / 2 + 8); });
function blackBox() {
  const g = new THREE.Group(); const b = mesh(new RoundedBoxGeometry(5.4, 4.6, 4.6, 4, 0.25), mat(0x14163a, { rough: 0.5, clearcoat: 0.6 })); b.position.y = 2.3; g.add(b);
  const f = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), new THREE.MeshBasicMaterial({ map: qTex, toneMapped: false })); f.position.set(0, 2.3, 2.32); g.add(f);
  return { g };
}
/** 日志条目 */
function tile(color) {
  const g = new THREE.Group(), em = glowMat(color, 1.3); const b = mesh(new RoundedBoxGeometry(1.9, 0.3, 1.2, 2, 0.08), mat(0x2a2c5e, { rough: 0.8, clearcoat: 0 })); b.position.y = 0.15; g.add(b);
  const e = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.1, 1.24), em); e.position.y = 0.16; g.add(e);
  const o = { g, show(s) { scl(g, s); return o; }, color(c, k = 1.3) { setGlow(em, c, k); return o; } }; return o;
}
/** 选票：一张带勾的卡 */
const vTex = canvasTex(192, 128, (x, w, h) => { x.fillStyle = '#f4f1ff'; x.fillRect(0, 0, w, h); x.strokeStyle = '#2f8f4a'; x.lineWidth = 18; x.lineCap = 'round'; x.beginPath(); x.moveTo(58, 66); x.lineTo(86, 92); x.lineTo(138, 36); x.stroke(); });
function ballot() {
  const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ map: vTex, toneMapped: false, side: THREE.DoubleSide, color: 0xdddddd }); g.add(new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.9), m));
  const b = mesh(new THREE.BoxGeometry(1.45, 1.0, 0.06), mat(0x8b8dfc)); b.position.z = -0.05; g.add(b);
  const o = { g, at(p) { at3(o, p); return o; }, show(s) { scl(g, s); return o; }, tint(c) { m.color.set(c); return o; } }; return o;
}
/** 断网墙：一排红色光柱 */
function cutWall(len, color = PAL.red) {
  const g = new THREE.Group(), m = glowMat(color, 1.6); const n = 8;
  for (let i = 0; i < n; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 5.2 + rnd(i) * 1.6, 0.14), m); p.position.set((i % 2 ? 0.3 : -0.3), 0, -len / 2 + i * len / (n - 1)); g.add(p); }
  const s = new THREE.Mesh(new THREE.PlaneGeometry(len, 5.4), glowMat(color, 0.4, { opacity: 0.05, additive: true, side: THREE.DoubleSide })); s.rotation.y = Math.PI / 2; g.add(s);
  return { g, show(k) { g.visible = k > 0.01; g.scale.set(1, Math.max(0.001, k), 1); } };
}
/** 心跳沿光路流动；on(tStart)=这一跳是否发得出来 */
function hearts(root, path, n = 3) { const a = Array.from({ length: n }, () => place(root, packet(HB, 0.42))); return { set(lt, on, v = 0.8, vis = 1) { a.forEach((p, k) => { const ph = lt * v + k / n, u = ((ph % 1) + 1) % 1, born = lt - u / v, q = path.at(u); p.at([q.x, q.y, q.z]).show(vis * (on(born, u) ? 1 + 0.2 * Math.sin(lt * 16) : 0)); }); } }; }

// ───────── 共用世界：主节点岛 + 热备岛 + 事件来源 + 下游（来自 ch28 haWorld，重写） ─────────
const SA = [-9, -1.6], SB = [9, -1.6];
function duoWorld(K) {
  const R = K.root;
  place(R, island({ r: 6, seed: 61, deco: false, tiles: true }), -9, 0, -1); place(R, island({ r: 6, seed: 62, deco: false, tiles: true }), 9, 0, -1);
  place(R, island({ r: 4.2, seed: 63, deco: false }), 0, 0, -15); place(R, island({ r: 4.8, seed: 64, deco: false, tiles: true }), 0, 0, 14);
  const sa = place(R, server(), SA[0], Y, SA[1]), sb = place(R, server(), SB[0], Y, SB[1]);
  const gA = place(R, gate({ w: 2.8, h: 2.4, bars: 3 }), -8.6, Y, 2.6), gB = place(R, gate({ w: 2.8, h: 2.4, bars: 3 }), 8.6, Y, 2.6);
  const src = place(R, gate({ w: 3.2, h: 2.6, bars: 3, color: PAL.indigo }), 0, Y, -15); src.open(1).lamp(PAL.indigo);
  const dn = place(R, silo({ r: 1.3, h: 2.6, color: PAL.lime }), 0, Y, 15.5);
  const B = (pts, color, r = 0.06, k = 1.2) => { const b = beam(pts, { color, r, k }); R.add(b.g); return b; };
  const evA = B([[0, Y + 0.6, -13], [-5, Y + 3, -9], [-8.2, Y + 1.8, -3.4]], PAL.indigo, 0.07, 1.3), evB = B([[0, Y + 0.6, -13], [5, Y + 3, -9], [8.2, Y + 1.8, -3.4]], PAL.indigo, 0.07, 1.3);
  const hb = B([[-7.6, Y + 3.6, -1.6], [0, Y + 6.2, -1.6], [7.6, Y + 3.6, -1.6]], HB, 0.05, 1.3), hs = hearts(R, hb);
  const outA = B([[-8.6, Y + 0.6, 3.4], [-4.6, Y + 1.2, 9], [-0.8, Y + 0.9, 13.6]], PAL.lime), outB = B([[8.6, Y + 0.6, 3.4], [4.6, Y + 1.2, 9], [0.8, Y + 0.9, 13.6]], PAL.lime);
  const evP = [evA, evB].map((b) => Array.from({ length: 5 }, (_, k) => ({ b, p: place(R, packet([PAL.cyan, PAL.indigo, PAL.amber][k % 3], 0.36)) })));
  const cA = place(R, crown()), cB = place(R, crown());
  const L = { a: tag(R, 'Primary', 'name', 0.64, -9, Y + 6.6, -1.6), b: tag(R, 'Hot standby', 'name', 0.64, 9, Y + 6.6, -1.6), src: tag(R, 'Event stream', 'name', 0.56, 0, Y + 4.4, -15), dn: tag(R, 'Downstream: trade reports', 'name', 0.56, 3.8, Y + 2.6, 16), hb: tag(R, 'Heartbeat', 'ext', 0.56, 0, Y + 7.4, -1.6) };
  return { sa, sb, gA, gB, src, dn, evA, evB, hb, hs, outA, outB, evP, cA, cB, L };
}
/** o: { a:[alive,hot], crA, crB, pubA, pubB, evA, evB, hbOn(born), hbA, badA } —— 每帧把整座城按参数摆好 */
function duoTick(w, lt, o) {
  w.sa.state(o.a[0], o.a[1], lt); w.sb.state(1, 0, lt);
  w.evA.flow(lt * 0.8).draw(1).alpha(o.evA); w.evB.flow(lt * 0.8).draw(1).alpha(o.evB);
  w.evP.forEach((L, i) => L.forEach(({ b, p }, k) => { const u = (lt / 2.4 + k / 5) % 1, q = b.at(u); p.at([q.x, q.y, q.z]).show((i ? o.evB : o.evA) > 0.6 ? pulse(u, 0, 1, 0.1) : 0); }));
  w.hb.flow(lt).draw(1).alpha(o.hbA).color(o.hbDead ? PAL.red : HB, 1.3); w.hs.set(lt, o.hbOn || (() => false), 0.7);
  w.gA.open(o.pubA * 0.9).lamp(o.pubA > 0.5 ? (o.badA ? PAL.red : PAL.lime) : PAL.red); w.gB.open(o.pubB * 0.9).lamp(o.pubB > 0.5 ? PAL.lime : PAL.indigo).color(o.pubB > 0.5 ? PAL.lime : PAL.indigo);
  w.outA.flow(lt).draw(1).alpha(o.pubA).color(o.badA ? PAL.red : PAL.lime, 1.2); w.outB.flow(lt).draw(1).alpha(o.pubB);
  at3(w.cA, [-9, Y + 4.4 + Math.sin(lt * 2) * 0.12, -1.6]); at3(w.cB, [9, Y + 4.4 + Math.sin(lt * 2 + 1) * 0.12, -1.6]); w.cA.g.rotation.y = lt; w.cB.g.rotation.y = lt;
  w.cA.show(o.crA).color(o.badA ? PAL.red : PAL.amber); w.cB.show(o.crB).color(PAL.amber);
  w.dn.fill(0.5);
}

// ───────── 哈希环（来自 ch06）：五个节点 A–E ─────────
const rp = (deg, r) => [Math.sin(deg * D2R) * r, -Math.cos(deg * D2R) * r], ROT = -100;
function ringWorld(K) {
  const R = K.root, r = 10; place(R, island({ r: 16.5, seed: 23, tiles: true }), 0, 0, 0);
  const rg = beam(Array.from({ length: 96 }, (_, i) => { const [x, z] = rp((i / 96) * 360, r); return [x, Y + 0.08, z]; }), { closed: true, color: PAL.indigo, r: 0.13, k: 1.7, dash: 48 }); R.add(rg.g);
  const N = [['A', 18, PAL.cyan], ['B', 90, PAL.indigo], ['C', 162, PAL.pink], ['D', 234, PAL.amber], ['E', 306, BLUE]].map(([name, deg, col]) => {
    const [px, pz] = rp(deg + ROT, r), [sx, sz] = rp(deg + ROT, r + 2.9), padM = glowMat(col, 1.6);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.14, 32), padM); pad.position.set(px, Y + 0.07, pz); R.add(pad);
    const s = place(R, silo({ r: 1.15, h: 2.6, color: col }), sx, Y, sz); s.fill(0.35);
    return { name, deg, col, px, pz, sx, sz, padM, s, l: tag(R, name, 'name', 0.6, sx, Y + 4.4, sz) };
  });
  return { rg, N, r, at: (deg, rr = r) => rp(deg + ROT, rr) };
}
const ringCam = (K, lt, d) => { const p = eIO(P(lt, 0, d)); K.cam.orbit([lerp(8.2, 7.8, p), 0, lerp(0.2, 0.4, p)], lerp(8, -6, p), lerp(57, 54, p), 64, 34); K.fx.dof(0.5, 0.3, 1.8); };
const nodeLook = (n, down) => { n.s.color(down ? PAL.red : n.col); setGlow(n.padM, down ? PAL.red : n.col, 1.4); };

// ───────── 场景 ─────────
export const scenes = {
  title: {
    mood: 'title',
    build(K) { const w = duoWorld(K), tX = 6.2; return { w, tX, boom: place(K.root, burst({ color: PAL.red, n: 26, spread: 3, up: 3 }), -9, Y + 3, -1.6) }; },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)); K.cam.set([lerp(-16, -6, p), lerp(20, 17, p), lerp(40, 35, p)], [lerp(-9, -7.5, p), 2, 0], 38); K.fx.dof(0.5, 0.24, 2.2);
      const dead = P(lt, s.tX, s.tX + 0.4), took = eBack(P(lt, s.tX + 1.6, s.tX + 2.2));
      duoTick(s.w, lt, { a: [1 - 0.85 * dead, dead], crA: 1 - P(lt, s.tX + 1.0, s.tX + 1.5), crB: took, pubA: 1 - dead, pubB: clamp(took), evA: 1 - 0.7 * dead, evB: 1, hbA: 1, hbDead: dead > 0.5, hbOn: (b) => b < s.tX });
      s.boom.play(P(lt, s.tX, s.tX + 1.2)); Object.values(s.w.L).forEach((l) => l.show(0));
    },
  },

  // ───────── 朴素做法：心跳 + 超时（ch12 beat） ─────────
  beat: {
    mood: 'calm', stage: 'Problem · Failed machines stay silent',
    build(K) {
      const R = K.root;
      place(R, island({ r: 6.5, seed: 81, top: USR }), -11, 0, 0); place(R, island({ r: 7.5, seed: 82, tiles: true }), 10, 0, -1);
      const sv = place(R, server(), -11.4, Y, -0.6), ph = place(R, phone(), -11.2, Y, 0.8); ph.g.rotation.y = 0.45;
      const bc = place(R, beacon(PAL.lime, 4.2), 10, Y, -1.5);
      const ticks = Array.from({ length: 30 }, (_, i) => { const a = (i / 30) * Math.PI * 2, m = glowMat(PAL.amber, 0.3), t = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.75), m); t.position.set(10 + Math.sin(a) * 3.6, Y + 0.12, -1.5 + Math.cos(a) * 3.6); t.rotation.y = a; R.add(t); return m; });
      const path = beam([[-10.2, Y + 3.2, 0.4], [-1, Y + 5.6, 0.4], [9.2, Y + 5.1, -1.2]], { color: HB, r: 0.05, k: 1.2 }); R.add(path.g);
      const T = { dead: K.say('When a machine fails', 0.1), q: K.say('it won\'t tell you', 0), hb: K.say('The most common approach', -0.2), go: K.say('send a signal', 0), chat: K.say('Take a chat system', -0.2), five: K.say('beats every five seconds', -0.2), lost: K.say('Missing one or two is fine', -0.2), thr: K.say('After thirty seconds', -0.1), off: K.say('we mark it offline', 0.4) };
      const PER = 1.05, FLY = 0.8, beats = []; for (let t = T.go - 0.1; t < T.thr - 0.9; t += PER) beats.push({ t, lost: false });
      let li = 0; beats.forEach((b, i) => { if (Math.abs(b.t - T.lost) < Math.abs(beats[li].t - T.lost)) li = i; }); beats[li].lost = true;
      const hs = beats.map(() => place(R, packet(HB, 0.5))), pop = place(R, burst({ color: PAL.red, n: 18, spread: 1.4, up: 1.4 })), boom = place(R, burst({ color: PAL.red, n: 26, spread: 3, up: 3 }), -11.4, Y + 3, -0.6);
      const L = { who: tag(R, 'Machine', 'name', 0.62, -11.4, Y + 5.6, 0), nobody: tag(R, 'Failed, and no report', 'bad', 0.64, -11.4, Y + 5.6, 0), bc: tag(R, 'Watchtower', 'name', 0.6, 10, Y - 0.1, 5.6), el: tag(R, '', 'warn', 0.62, 10, Y + 7.9, -1.5), ok: tag(R, 'One miss: under 30s, still online', 'ok', 0.58, 1, Y + 8.2, -1.5), ff: tag(R, '▸▸ Fast forward', 'warn', 0.56, -1, Y + 7.4, 0) };
      return { sv, ph, bc, ticks, path, beats, hs, pop, boom, L, T, PER, FLY, lostT: beats[li].t, arr: beats.filter((b) => !b.lost).map((b) => b.t + FLY) };
    },
    update(s, lt, d, K) {
      const T = s.T, cam = camK(lt, [[0, [-9, 10, 25], [-5, 3, -0.5]], [T.hb + 0.6, [-3, 11, 30], [0, 3.2, -0.5]], [T.thr, [1, 11.5, 29], [0.6, 3.2, -0.5]], [d, [2, 12, 28], [1, 3.2, -0.5]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.52, 0.24, 2.0);
      const dead = P(lt, T.dead, T.dead + 0.4) * (1 - P(lt, T.hb, T.hb + 0.5)), toP = eIO(P(lt, T.chat, T.chat + 0.6));
      s.sv.state(1 - 0.85 * dead, dead, lt).show(1 - toP); s.ph.g.visible = toP > 0.02; s.ph.g.scale.setScalar(Math.max(0.001, 1.15 * eBack(toP)));
      s.boom.play(P(lt, T.dead, T.dead + 1.2));
      s.path.flow(-lt * 0.5).draw(eOut(P(lt, T.hb, T.hb + 0.8))).alpha(0.5); s.pop.play(0);
      s.beats.forEach((b, i) => { const u = (lt - b.t) / s.FLY, h = s.hs[i], q = s.path.at(clamp(u)); h.at([q.x, q.y, q.z]).tint(b.lost && u > 0.35 ? PAL.red : HB).show(u < 0 || u > (b.lost ? 0.5 : 1) ? 0 : 1 + 0.25 * Math.sin(lt * 18)); if (b.lost) { const m = s.path.at(0.5); s.pop.at(m.x, m.y, m.z).play(P(lt, b.t + s.FLY * 0.5, b.t + s.FLY * 0.5 + 0.8)); } });
      const lastA = s.arr.filter((t) => t <= lt).pop(), lastAll = s.arr[s.arr.length - 1];
      let e = lastA == null ? 0 : (lt - lastA) * (5 / s.PER); if (lt > lastAll) e = keys(lt, [[lastAll, 0], [lastAll + 0.5, 2.4], [T.off, 30]], (u) => u); e = Math.min(30, e);
      const sec = Math.floor(e), off = lt >= T.off;
      s.ticks.forEach((m, i) => setGlow(m, off ? PAL.red : i < sec ? (sec > 24 ? PAL.red : PAL.amber) : 0x6c6a9e, i < sec || off ? 2.0 : 0.5));
      const ap = Math.max(0, ...s.arr.map((t) => pulse(lt, t - 0.05, t + 0.4, 0.08)));
      s.bc.spin(lt).color(off ? PAL.red : PAL.lime, 2.0 + 1.2 * ap); s.ph.set(off ? 0 : 2, [0x1c7f90, 0x4f8a34]).ring(0);
      const L = s.L; L.who.set(lt > T.chat + 0.3 ? (off ? 'Client: offline' : 'Client: online') : 'Machine'); restyle(L.who, lt > T.chat + 0.3 ? (off ? 'bad' : 'ok') : 'name'); L.who.show(1 - pulse(lt, T.q, T.hb + 0.2, 0.2));
      L.nobody.show(pulse(lt, T.q, T.hb + 0.2, 0.25)); L.bc.show(1);
      L.el.set(off ? '30s of silence → offline' : `Last heartbeat ${sec}s ago`); restyle(L.el, off ? 'bad' : 'warn'); L.el.show(inn(lt, Math.max(s.arr[0], T.go + 3.5)));
      L.ok.show(pulse(lt, s.lostT + s.FLY * 0.6, T.thr + 0.2, 0.25)); L.ff.show(pulse(lt, T.thr + 0.3, T.off, 0.2));
    },
    hud(s, lt, d, H) { H.card(690, 690, 500, { tag: 'HEARTBEAT', title: '5s beat, 30s timeout', lines: [['Time is sped up here', H.COL.mute]], color: H.COL.lime, a: Math.min(inn(lt, s.T.five), fadeOut(lt, d)), size: 24 }); },
  },

  // ───────── 三种原因，同一个表象（新做） ─────────
  suspect: {
    mood: 'action', stage: 'Question · No heartbeat = dead?',
    build(K) {
      const R = K.root, X = [-11.5, 0, 11.5], Z = -5;
      place(R, island({ r: 4.6, seed: 92, tiles: true, deco: false }), 0, 0, 8.5);
      const bc = place(R, beacon(PAL.lime, 1.0), 0, Y, 9.4);
      const M = X.map((x, i) => {
        place(R, island({ r: 5.2, seed: 93 + i, deco: false, tiles: true }), x, 0, Z);
        const sv = place(R, server(), x, Y, Z), bx = place(R, blackBox(), x, Y, Z), path = beam([[x, Y + 3.8, Z + 1], [x * 0.55, Y + 5.2, 1.5], [x * 0.04, Y + 2.3, 9.1]], { color: HB, r: 0.05, k: 1.3 }); R.add(path.g);
        return { x, sv, bx, path, hs: hearts(R, path, 2), l: tag(R, '', 'name', 0.6, x, Y + 5.9, Z), see: tag(R, 'No heartbeat', 'warn', 0.6, x, Y + 0.2, Z + 4.6) };
      });
      const boom = place(R, burst({ color: PAL.red, n: 26, spread: 2.6, up: 2.6 }), X[0], Y + 3, Z), snap = place(R, burst({ color: PAL.red, n: 14, spread: 1.2, up: 1.2, seed: 6 }));
      const cut = tag(R, '✕ Network cut', 'bad', 0.58, 7.4, Y + 6.2, 0.5);
      const T = { same: K.say('three heartbeats stop together', -0.1), r: [K.say('The first', -0.2), K.say('The second', -0.2), K.say('The third', -0.2)], wake: K.say('soon wakes up', 0.1), cut: K.say('the network is cut', -0.2), out: K.say('From outside', -0.2), same2: K.say('look the same', -0.2), fin: K.say('a timeout is only a suspicion', -0.2) };
      return { bc, M, boom, snap, cut, T, bcL: tag(R, 'Watchtower', 'name', 0.58, 3.4, Y + 1.2, 9) };
    },
    update(s, lt, d, K) {
      const T = s.T, cam = camK(lt, [[0, [-2, 15, 31], [0, 2.4, -0.6]], [T.same + 1.2, [-2, 15, 31], [0, 2.4, -0.6]], [T.r[0] + 0.8, [-7, 13.5, 26], [-4, 2.4, -2]], [T.r[1] + 0.6, [0, 13.5, 26], [0, 2.4, -2]], [T.r[2] + 0.6, [7, 13.5, 27], [4, 2.4, -1.4]], [T.out + 0.8, [0, 14, 31], [0, 2.4, -1]], [d, [0, 13.5, 30], [0, 2.4, -1]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.52, 0.26, 2.0); K.fx.mood(0x2a2a60, 0.25 * inn(lt, T.same));
      const stop = T.same, wake = eOut(P(lt, T.wake, T.wake + 0.5)), got = lt < stop;
      s.bc.spin(lt).color(got ? PAL.lime : PAL.amber, 2.4);
      s.M.forEach((m, i) => {
        const dead = lt > stop ? eOut(P(lt, stop, stop + 0.4)) : 0, open = pulse(lt, T.r[i], T.out, 0.45), closed = inn(lt, stop + 0.3, 0.5) * (1 - open);
        if (i === 0) m.sv.state(1 - 0.9 * dead, dead, lt); else if (i === 1) m.sv.state(1 - 0.75 * dead * (1 - wake), 0, lt > stop && wake < 0.5 ? 0 : lt, wake > 0.5 || !dead ? PAL.cyan : PAL.amber); else m.sv.state(1, 0, lt);
        m.bx.g.visible = closed > 0.01; m.bx.g.position.y = Y + (1 - closed) * 5; m.bx.g.scale.setScalar(Math.max(0.001, Math.min(1, closed * 1.4)));
        m.path.flow(-lt * 0.6).draw(1).alpha(got ? 0.6 : 0.3).color(got ? HB : PAL.red, 1.3);
        m.hs.set(lt, (b, u) => b < stop || (i === 2 && u < 0.45 && lt > T.r[2] && lt < T.out), 0.6);
        const names = ['Crash: really dead', wake > 0.5 ? 'Stuck: awake again' : 'Stuck: GC pause', 'Machine is fine']; const rev = lt > T.r[i] && lt < T.out;
        m.l.set(rev ? names[i] : ['Machine 1', 'Machine 2', 'Machine 3'][i]); restyle(m.l, rev ? ['bad', wake > 0.5 ? 'ok' : 'warn', 'ok'][i] : 'name'); m.l.show(1 - inn(lt, T.fin - 0.4, 0.3));
        m.see.show(inn(lt, stop + 0.5) * (rev ? 0 : 1)); m.see.set(lt > T.same2 ? 'Same: no heartbeat' : 'No heartbeat');
      });
      s.boom.play(P(lt, T.r[0] + 0.3, T.r[0] + 1.4));
      const q = s.M[2].path.at(0.45), cyc = ((lt * 0.6 - 0.45) % 0.5) / 0.6; s.snap.at(q.x, q.y, q.z).play(lt > T.cut && lt < T.out ? P(((cyc % 0.83) + 0.83) % 0.83, 0, 0.8) : 0);
      s.cut.show(pulse(lt, T.cut, T.out, 0.25)); s.bcL.show(1);
    },
    hud(s, lt, d, H) { H.card(1340, 640, 510, { tag: 'SUSPICION', title: 'Suspicion ≠ proof', lines: [['Crash, stuck, network cut', H.COL.ink], ['All look the same from the tower', H.COL.amber]], color: H.COL.amber, a: Math.min(inn(lt, s.T.fin), fadeOut(lt, d)), size: 25 }); },
  },

  // ───────── 取舍：超时设多长（新做） ─────────
  timeout: {
    mood: 'action', stage: 'Trade-off · How long a timeout?', portrait: { view: { w: 1200 }, hud: (s, lt) => (lt > s.T.al - 0.1 ? [1478, 180, 1878, 310] : [1490, 850, 1870, 910]) },
    build(K) {
      const R = K.root, XT = (t) => -11.5 + t * (23 / 70);
      place(R, island({ r: 16, seed: 35, tiles: true }), 0, 0, 0);
      const BT = [0, 5, 10, 15, 30, 35], MISS = [20, 25];
      const TR = [{ z: 6.6, th: 8, n: 'Timeout 8s', st: 'bad' }, { z: 0.6, th: 30, n: 'Timeout 30s', st: 'warn' }, { z: -5.4, th: 17, n: '3 misses', st: 'ok' }].map((c) => {
        const pl = place(R, slab(25, 2.0, PAL.indigo, 0.35), 0, Y, c.z);
        const pins = BT.map((t) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), glowMat(HB, 1.7)); m.position.set(XT(t), Y + 0.75, c.z); R.add(m); return m; });
        const miss = MISS.map((t) => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.05, 8, 24), glowMat(0x8a88b8, 1.2)); m.position.set(XT(t), Y + 0.75, c.z); R.add(m); return m; });
        const bar = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.16, 1.1), glowMat(PAL.amber, 1.1)); R.add(m); return m; });
        const x = new THREE.Mesh(new RoundedBoxGeometry(0.5, 1.5, 0.5, 2, 0.1), glowMat(PAL.red, 1.5)); x.position.set(XT(38), Y + 1.0, c.z); R.add(x);
        return { ...c, pl, pins, miss, bar, x, run: place(R, bit({ color: PAL.cyan, scale: 0.8 })), name: tag(R, c.n, 'name', 0.6, -13.2, Y + 1.8, c.z), f1: tag(R, '', 'bad', 0.58, XT(c.th === 8 ? 23 : 26), Y + 2.5, c.z), f2: tag(R, '', 'ok', 0.58, XT(35 + c.th) + 0.2, Y + 2.5, c.z) };
      });
      const L = { jit: tag(R, 'Network jitter', 'info', 0.54, XT(22.5), Y + 0.3, 9.2), crash: tag(R, 'Really failed', 'bad', 0.54, XT(38), Y + 0.3, 9.2) };
      const T = { s: K.say('Set it short', -0.4), jit: K.say('But one network jitter', 0.1), waste: K.say('a pointless failover', -0.1), l: K.say('Set it long', -0.3), few: K.say('there are fewer mistakes', 0), wait: K.say('But when a machine really fails', 0), long: K.say('it takes ages for anyone', 0.6), mid: K.say('require several missed beats', -0.5), two: K.say('confirm with another source', 0), al: K.say('Alerts follow', -0.2) };
      return { XT, BT, MISS, TR, L, T };
    },
    update(s, lt, d, K) {
      const T = s.T, XT = s.XT, cam = camK(lt, [[0, [-2, 22, 26], [0, 0.6, 2.6]], [T.s + 0.5, [-1.5, 19, 24.5], [0, 0.6, 3.6]], [T.l + 0.6, [0, 21, 24.5], [0, 0.6, 2.8]], [T.mid + 0.6, [1.5, 22.5, 25], [1.3, 0.6, 1.8]], [d, [2, 23, 25], [1.6, 0.6, 1.6]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.3, 1.8);
      const now = [keys(lt, [[T.s, 0], [T.jit, 15], [T.waste, 23], [T.waste + 1.0, 30], [T.l + 0.2, 43]], (u) => u), keys(lt, [[T.l, 0], [T.few - 0.1, 15], [T.few + 0.9, 30], [T.wait, 36], [T.long, 65]], (u) => u), keys(lt, [[T.mid, 0], [T.mid + 0.8, 15], [T.mid + 1.4, 30], [T.two + 0.4, 52]], (u) => u)];
      const st = [T.s, T.l, T.mid];
      s.TR.forEach((c, i) => {
        const n = now[i], on = lt > st[i], a = inn(lt, st[i]), det = 35 + c.th, fals = c.th < 15;
        c.pl.color(on ? [PAL.red, PAL.amber, PAL.lime][i] : PAL.indigo, on ? 1.3 : 0.5); c.name.show(0.35 + 0.65 * a);
        c.pins.forEach((m, k) => scl(m, on && n >= s.BT[k] ? 1 + 0.6 * (1 - P(n, s.BT[k], s.BT[k] + 4)) : 0)); c.miss.forEach((m, k) => scl(m, on && n >= s.MISS[k] ? 1 : 0)); scl(c.x, on && n >= 38 ? 1 : 0);
        [[15, 30, fals], [35, det, true]].forEach(([b0, b1, fire], k) => { const m = c.bar[k], e = Math.min(n, b1), w = Math.max(0, XT(e) - XT(b0)); m.visible = on && w > 0.05; m.scale.x = Math.max(0.001, w); m.position.set(XT(b0) + w / 2, Y + 0.42, c.z); setGlow(m.material, n - b0 >= c.th && fire ? PAL.red : k && i === 1 && n > 42 ? PAL.red : PAL.amber, 0.9); });
        c.run.at(XT(n), Y + 0.4 + hop((lt * 2.2) % 1) * 0.25, c.z + 0.75).face(Math.PI / 2).tint(n >= det ? PAL.lime : PAL.cyan).show(a);
        c.f1.set(fals ? '✕ False failover' : '✓ No mistake'); restyle(c.f1, fals ? 'bad' : 'ok'); c.f1.show(fals ? inn(lt, T.waste) : n >= 30 ? a : 0);
        c.f2.set(['Found in 8s', '30s with no one in charge', 'Two sources agree'][i]); restyle(c.f2, ['ok', 'bad', 'ok'][i]); c.f2.show(on && n >= det - 0.5 ? 1 : 0);
      });
      s.L.jit.show(inn(lt, T.jit)); s.L.crash.show(inn(lt, T.l - 0.3));
    },
    hud(s, lt, d, H) {
      H.txt('Example times and thresholds', 1852, 886, { size: 22, weight: 600, color: H.COL.mute, align: 'right', a: Math.min(inn(lt, s.T.s), fadeOut(lt, d)) });
      H.card(1488, 190, 380, { tag: 'ALERTING', title: 'Fire only if it lasts', lines: [['More in lesson 21', H.COL.mute]], color: H.COL.cyan, a: Math.min(inn(lt, s.T.al), fadeOut(lt, d)), size: 24 });
    },
  },

  // ───────── Gossip（ch06 heal 前半） ─────────
  gossip: {
    mood: 'action', stage: 'Who watches · Gossip',
    build(K) {
      const R = K.root, H = ringWorld(K), bc = place(R, beacon(PAL.lime, 3.2), 0, Y, 0);
      const ln = H.N.map((n) => { const b = beam([[n.sx, Y + 3, n.sz], [n.sx * 0.5, Y + 5, n.sz * 0.5], [0, Y + 4.4, 0]], { color: HB, r: 0.05, k: 1.2 }); R.add(b.g); return { b, hs: hearts(R, b, 2) }; });
      const gp = Array.from({ length: 6 }, () => place(R, packet(HB, 0.46)));
      const T = { one: K.say('One watcher alone', -0.2), sp: K.say('a single point of failure', -0.3), g: K.say('Key-value stores use', -0.2), cnt: K.say('Each node keeps', -0.1), snd: K.say('and sends it to a few random', -0.4), fr: K.say('When C\'s counter stops', -0.8), two: K.say('at least two sources', -0.2), off: K.say('C is marked offline', -0.1) };
      return { H, bc, ln, gp, T, boom: place(R, burst({ color: PAL.red, n: 26, spread: 3, up: 3 }), 0, Y + 4, 0), bl: tag(R, '', 'name', 0.64, 0, Y + 6.4, 0), off: tag(R, '✕ Marked offline', 'bad', 0.68) };
    },
    update(s, lt, d, K) {
      ringCam(K, lt, d); const T = s.T, H = s.H, dead = P(lt, T.sp, T.sp + 0.4), gone = P(lt, T.g, T.g + 0.5), down = lt > T.off;
      H.rg.flow(lt * 0.6).draw(1); s.bc.spin(lt * (1 - dead)).color(dead > 0.5 ? PAL.red : PAL.lime, 2.4 - dead); scl(s.bc.g, 1 - gone); s.bc.g.rotation.z = -0.35 * eOut(dead);
      s.boom.play(P(lt, T.sp, T.sp + 1.2)); s.ln.forEach(({ b, hs }) => { b.flow(lt * 0.6).draw(1).alpha((dead ? 0.35 : 0.8) * (1 - gone) * inn(lt, 0.4)).color(dead ? PAL.red : HB, 1.2); hs.set(lt, (t) => t < T.sp && t > 0.4, 0.7, 1 - gone); });
      s.bl.set(dead > 0.5 ? '✕ Tower down: blind' : 'One tower watches all'); restyle(s.bl, dead > 0.5 ? 'bad' : 'name'); s.bl.show(inn(lt, 0.6) * (1 - gone));
      s.cn = H.N.map((n, i) => { const c = (t) => 40 + i * 7 + Math.floor(Math.max(0, t - 0.2 * i) * 1.6); return i === 2 ? c(Math.min(lt, T.fr)) : c(lt); });
      H.N.forEach((n, i) => { const fz = i === 2 && lt > T.fr; nodeLook(n, i === 2 && down); n.l.set(lt > T.cnt ? `${n.name} · beat ${s.cn[i]}` : n.name); restyle(n.l, fz ? 'bad' : 'name'); n.l.show(1); n.s.fill(0.35); });
      s.gp.forEach((p, j) => { const per = 1.7, ph = j * 0.31, cyc = Math.floor((lt - ph) / per), k = ((lt - ph) / per - cyc) * per / 0.9, a = Math.floor(rnd(cyc * 7 + j) * 5), b = (a + 1 + Math.floor(rnd(cyc * 11 + j * 3) * 4)) % 5, A = H.N[a], B = H.N[b]; const ok = lt > T.snd && k > 0 && k < 1 && !((a === 2 || b === 2) && lt > T.fr - 0.5); p.at(arc([A.sx, Y + 3.2, A.sz], [B.sx, Y + 3.2, B.sz], eIO(clamp(k)), 3)).show(ok ? 1 : 0); });
      { const [x, z] = H.at(162, H.r - 3.4); at3(s.off, [x, Y + 0.9, z]); } s.off.show(inn(lt, T.off));
    },
    hud(s, lt, d, H) {
      const T = s.T, a = Math.min(inn(lt, T.cnt + 0.4), fadeOut(lt, d)); if (a <= 0.01 || !s.cn) return;
      const x0 = 1340, y0 = 330; H.panel(x0, y0, 520, 345, { accent: H.COL.cyan, a });
      H.txt('Each node\'s heartbeat table', x0 + 24, y0 + 50, { size: 30, weight: 800, a }); H.txt('A\'s table', x0 + 190, y0 + 96, { size: 24, color: H.COL.cyan, a }); H.txt('D\'s table', x0 + 350, y0 + 96, { size: 24, color: H.COL.amber, a });
      ['A', 'B', 'C', 'D', 'E'].forEach((n, i) => { const y = y0 + 138 + i * 42, fz = i === 2 && lt > T.fr + 0.6, c = fz ? H.COL.red : H.COL.ink; H.txt(n, x0 + 40, y, { size: 27, weight: 800, f: H.MONO, color: c, a }); H.txt(String(Math.max(0, s.cn[i] - (i && !fz ? 1 : 0))), x0 + 204, y, { size: 27, f: H.MONO, color: c, a }); H.txt(String(Math.max(0, s.cn[i] - (i !== 3 && !fz ? 1 : 0))), x0 + 364, y, { size: 27, f: H.MONO, color: c, a }); });
      H.card(x0, 700, 520, { tag: 'TWO SOURCES', title: 'Two sources say it stopped', lines: [], color: H.COL.red, a: Math.min(inn(lt, T.two), fadeOut(lt, d)) });
    },
  },

  // ───────── 宽松法定人数 + 提示移交（ch06 heal 后半） ─────────
  sloppy: {
    mood: 'action', stage: 'Stand in first · Sloppy quorum',
    build(K) {
      const R = K.root, H = ringWorld(K);
      const T = { skip: K.say('Skip C', 0.2), d: K.say('to D', 0.2), take: K.say('let it hold the data', 0), hint: K.say('with a hint', 0), sq: K.say('This is a sloppy quorum', -0.1), back: K.say('When C recovers', -0.1), hand: K.say('D sends the data back', 0), cost: K.say('The cost', -0.1), no: K.say('the stand-in is not', 0), miss: K.say('reads and writes may not meet', -0.1) };
      return { H, T, key: place(R, bit({ color: PAL.cyan, scale: 1.6 })), cp: [0, 1].map(() => place(R, bit({ color: PAL.lime, scale: 1.5 }))), off: tag(R, '✕ Offline', 'bad', 0.66), back: tag(R, '✓ Recovered', 'ok', 0.66), hint: tag(R, 'Hint: belongs to C', 'warn', 0.62), hand: place(R, packet(PAL.amber, 0.75)), rs: H.N.map((n) => place(R, ring(2.0, { color: PAL.cyan, w: 0.16, k: 2 }), n.sx, Y + 0.04, n.sz)) };
    },
    update(s, lt, d, K) {
      ringCam(K, lt, d); const T = s.T, H = s.H, Dn = H.N[3], Cn = H.N[2], down = lt < T.back + 0.2; H.rg.flow(lt * 0.6).draw(1);
      H.N.forEach((n, i) => { nodeLook(n, i === 2 && down); n.l.set(i === 3 && lt > T.no ? 'D · stand-in' : n.name); restyle(n.l, i === 2 && down ? 'bad' : i === 3 && lt > T.no ? 'warn' : 'name'); n.l.show(1); });
      { const [x, z] = H.at(162, H.r - 3.2); at3(s.off, [x, Y + 0.8, z]); at3(s.back, [x, Y + 0.8, z]); } s.off.show(down ? 1 : 0); s.back.show(pulse(lt, T.back + 0.3, T.cost, 0.3));
      // 键落在环上 → A；副本 → B；第三份在 C 门口弹开 → D
      const v = 62, tG = 1.55, walk = (b, deg, y, sc) => { const [x, z] = H.at(deg), [x2, z2] = H.at(deg + 6); b.at(x, Y + y, z).look(x2, z2).show(sc); };
      const into = (b, n, k) => { const u = eIO(P(k, 0, 0.5)); b.at(lerp(n.px, n.sx, u), Y + hop(u) * 3.2, lerp(n.pz, n.sz, u)).face(0).show(1 - P(k, 0.35, 0.5)); };
      const [lx, lz] = H.at(350), kf = P(lt, 0.4, 1.0); s.key.tint(PAL.cyan, 0.4);
      if (lt < 0.4) s.key.show(0); else if (kf < 1) s.key.at(lx, Y + (1 - eIn(kf)) * 8, lz).face(0).show(1); else if (lt < tG) walk(s.key, lerp(350, 378, P(lt, 1.0, tG)), hop((lt * 2.4) % 1) * 0.25, 1); else into(s.key, H.N[0], lt - tG);
      const tC = T.skip, sC = tC - 144 / v, tD = Math.max(T.d + 0.2, tC + 1.2), aB = tG + 72 / v;
      s.cp.forEach((b, i) => {
        const t0 = i ? Math.max(tG, sC) : tG; if (lt < t0) { b.show(0); return; } const ar = i ? tD : aB;
        if (lt >= ar) { b.tint(PAL.lime, 0.4); into(b, i ? Dn : H.N[1], lt - ar); return; }
        const bn = i && lt > tC && lt < tC + 0.6, deg = !i ? lerp(18, 90, P(lt, t0, ar)) : lt < tC ? lerp(18, 162, P(lt, t0, tC)) : lt < tC + 0.6 ? 162 : lerp(162, 234, P(lt, tC + 0.6, tD));
        b.tint(bn ? PAL.red : PAL.lime, 0.45); walk(b, deg, bn ? hop(P(lt, tC, tC + 0.6)) * 1.4 : hop(((lt - t0) * 2.4) % 1) * 0.25, 1);
      });
      { const [x, z] = H.at(234, H.r - 3.2); at3(s.hint, [x, Y + 0.8, z]); } s.hint.show(pulse(lt, T.hint, T.hand + 0.7, 0.25));
      const hk = P(lt, T.hand + 0.1, T.hand + 1.2); s.hand.at(arc([Dn.sx, Y + 3, Dn.sz], [Cn.sx, Y + 3, Cn.sz], eIO(hk), 3.5)).show(hk > 0 && hk < 1 ? 1 : 0);
      H.N.forEach((n, i) => n.s.fill(0.3 + (i === 0 && lt > tG + 0.5 ? 0.25 : 0) + (i === 1 && lt > aB + 0.5 ? 0.25 : 0) + (i === 3 && lt > tD + 0.5 && hk < 0.1 ? 0.25 : 0) + (i === 2 && hk >= 1 ? 0.25 : 0)));
      s.rs.forEach((r, i) => { r.show(i < 4 ? eBack(P(lt, T.no + i * 0.1, T.no + 0.4 + i * 0.1)) : 0); r.color(i === 3 ? PAL.amber : PAL.cyan, 1.8); });
    },
    hud(s, lt, d, H) {
      const T = s.T, C = H.COL, c = (o, a) => H.card(1340, 340, 520, { size: 25, ...o, a });
      c({ tag: 'SLOPPY QUORUM', title: 'Sloppy quorum', lines: [['Skip the dead, use a healthy one', C.ink]], color: C.amber }, pulse(lt, T.sq, T.back, 0.3));
      c({ tag: 'HINTED HANDOFF', title: 'Hinted handoff', lines: [['Owner is back: return its data', C.ink]], color: C.lime }, pulse(lt, T.hand, T.cost, 0.3));
      c({ tag: 'TRADE-OFF', title: 'Reads may miss writes', lines: [['Original replicas: A, B, C', C.cyan], ['Stand-in D is not one of them', C.amber], ['W + R > N may not overlap', C.red]], color: C.red }, Math.min(inn(lt, T.cost), fadeOut(lt, d)));
    },
  },

  // ───────── 热备（ch28 ha） ─────────
  standby: {
    mood: 'action', stage: 'One-leader services · Hot standby',
    build(K) {
      const w = duoWorld(K), R = K.root, T = { one: K.say('can have only one leader', -0.3), ex: K.say('like a stock exchange', -0.2), av: K.say('Availability must be four nines', -0.2), day: K.say('at most eight point six four', -0.1), sb: K.say('give the primary a hot standby', -0.2), same: K.say('It receives the same events', -0.2), np: K.say('but publishes nothing', -0.1), hb: K.say('heartbeat stops', 0), take: K.say('the standby takes over', 0.1) };
      return { w, T, fl: Array.from({ length: 8 }, () => place(R, bit({ color: PAL.lime, scale: 0.7 }))), boom: place(R, burst({ color: PAL.red, n: 30, spread: 3, up: 3 }), -9, Y + 3.6, -1.6), np: tag(R, 'Not publishing', 'info', 0.58, 8.6, Y + 4.3, 2.6), cut: tag(R, '✕ Heartbeat lost', 'bad', 0.62, 0, Y + 7.4, -1.6) };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, p = eIO(P(lt, 0, d)), k = eIO(P(lt, T.hb - 0.6, T.hb + 0.8)), dead = P(lt, T.hb - 0.1, T.hb + 0.3), took = eOut(P(lt, T.take, T.take + 0.6)), on = inn(lt, T.sb);
      K.cam.set([lerp(-11, -6, p) + k * 4, lerp(23, 20, p), lerp(32, 31, p)], [lerp(2, 3.2, p), 0.8, lerp(3, 3.4, p)], 42); K.fx.dof(0.5, 0.28, 2.0); K.cam.shake(0.25 * pulse(lt, T.hb, T.hb + 0.7, 0.15));
      duoTick(w, lt, { a: [1 - 0.85 * dead, dead], crA: 1 - P(lt, T.take - 0.3, T.take), crB: eBack(P(lt, T.take, T.take + 0.5)), pubA: 1 - dead, pubB: took, evA: 1 - 0.7 * dead, evB: inn(lt, T.same), hbA: on, hbDead: dead > 0.5, hbOn: (b) => b > T.sb && b < T.hb });
      w.sb.show(eBack(P(lt, T.sb, T.sb + 0.5))); w.gB.g.visible = on > 0.1; s.boom.play(P(lt, T.hb, T.hb + 1.2));
      w.L.a.set(dead > 0.5 ? 'Primary ✕' : 'Matching engine · primary'); restyle(w.L.a, dead > 0.5 ? 'bad' : 'name'); w.L.b.set(took > 0.5 ? 'New primary' : 'Hot standby'); restyle(w.L.b, took > 0.5 ? 'ok' : 'name');
      w.L.a.show(inn(lt, T.ex)); w.L.b.show(on); w.L.src.show(inn(lt, T.ex) * (1 - inn(lt, T.hb, 0.2))); w.L.dn.show(inn(lt, T.ex)); w.L.hb.show(on * (1 - dead)); s.np.show(pulse(lt, T.np, T.take, 0.3)); s.cut.show(pulse(lt, T.hb + 0.2, d, 0.3));
      s.fl.forEach((f, j) => { const per = 1.5, u = (lt / per + j / 4) % 1, born = lt - u * per, side = j >= 4, ok = side ? born > T.take + 0.3 : born < T.hb - 0.6, q = (side ? w.outB : w.outA).at(u); f.at(q.x, q.y - 0.3, q.z).look(0, 15).tint(PAL.lime, 0.5).show(ok ? pulse(u, 0, 1, 0.1) : 0); });
    },
    hud(s, lt, d, H) {
      const T = s.T, a = pulse(lt, T.av, T.hb - 0.2, 0.35); if (a <= 0.01) return;
      const y = 350; H.panel(1400, y, 460, 180, { accent: H.COL.cyan, a }); H.txt('AVAILABILITY', 1424, y + 38, { size: 19, weight: 800, f: H.DISP, color: H.COL.cyan, a, ls: 3 }); H.txt('99.99%', 1424, y + 102, { size: 52, weight: 800, f: H.MONO, a }); H.txt('Max 8.64 s down per day', 1424, y + 150, { size: 27, weight: 700, color: H.COL.amber, a: a * inn(lt, T.day) });
    },
  },

  // ───────── 首领：双主（ch28 split 前半） ─────────
  split: {
    mood: 'action', stage: 'Problem · Two leaders',
    build(K) {
      const w = duoWorld(K), R = K.root, T = { no: K.say('The old leader wasn\'t dead', 0), wake: K.say('It wakes up', 0), un: K.say('doesn\'t know it was replaced', 0), send: K.say('keeps publishing', -0.6), dup: K.say('goes out twice', -0.2), self: K.say('Could the old leader check', -0.1), bad: K.say('Not reliable', 0) };
      return { w, T, fl: Array.from({ length: 8 }, () => place(R, bit({ color: PAL.lime, scale: 0.8 }))), ll: Array.from({ length: 8 }, () => tag(R, '#87', 'warn', 0.46, 0, 0, 0, MONO)), n: tag(R, '', 'ok', 0.7, 0, Y + 5.2, 15.5), self: tag(R, '', 'info', 0.68, -9, Y + 6.8, -1.6) };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, z = eOut(P(lt, T.wake, T.wake + 0.6)), cam = camK(lt, [[0, [14, 21, 33], [1.5, 1.6, 2.5]], [T.no, [12, 20, 32], [1.5, 1.6, 2.5]], [T.dup, [6, 19, 32], [1, 1.6, 3.5]], [T.self + 0.8, [-2, 18, 31], [-0.5, 1.4, 4]], [d, [-4, 17.5, 30], [-1, 1.4, 4]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.5, 0.28, 2.0); K.fx.mood(0xff2244, 0.2 + 0.3 * z); K.cam.shake(0.2 * pulse(lt, T.dup, T.dup + 0.8, 0.15));
      const flick = lt > T.no && lt < T.wake ? 0.25 * Math.max(0, Math.sin(lt * 14)) : 0;
      duoTick(w, lt, { a: [0.12 + flick + 0.8 * z, 0.4 + 0.3 * z], crA: eBack(P(lt, T.wake + 0.1, T.wake + 0.6)), crB: 1, pubA: z, pubB: 1, badA: true, evA: 0.3 + 0.7 * z, evB: 1, hbA: 0.4, hbDead: true });
      w.L.a.set(lt > T.un ? 'Old: still the leader!' : lt > T.no ? 'Old leader: just stuck' : 'Old leader'); restyle(w.L.a, 'bad'); w.L.b.set('New leader'); restyle(w.L.b, 'ok'); w.L.a.show(1 - inn(lt, T.self + 0.1, 0.2)); w.L.b.show(1); w.L.src.show(0); w.L.hb.show(0); w.L.dn.show(1);
      s.self.set(lt > T.bad ? '✕ Its information is stale' : 'Self-check: leader? Yes'); restyle(s.self, lt > T.bad ? 'bad' : 'warn'); s.self.show(inn(lt, T.self + 0.3));
      const per = 1.8; s.fl.forEach((f, j) => { const side = j >= 4, u = (lt / per + (j % 4) / 4) % 1, born = lt - u * per, q = (side ? w.outB : w.outA).at(u), ok = side || born > T.send, a = ok ? pulse(u, 0, 1, 0.1) : 0; f.at(q.x, q.y - 0.3, q.z).look(0, 15).tint(side ? PAL.lime : PAL.red, 0.5).show(a); at3(s.ll[j], [q.x, q.y + 1.2, q.z]); s.ll[j].set(`#${87 + Math.max(0, Math.round((born - T.send) / (per / 4)))}`).show(a > 0.6 && lt > T.send && lt < T.self && (j % 2) === 0 ? 1 : 0); });
      const two = lt > T.dup; s.n.set(two ? 'Same trade ×2' : 'Same trade ×1'); restyle(s.n, two ? 'bad' : 'ok'); s.n.show(inn(lt, T.send));
    },
  },

  // ───────── 反击：任期（ch28 split 后半） ─────────
  fence: {
    mood: 'action', stage: 'Solution · Terms',
    build(K) {
      const w = duoWorld(K), R = K.root, T = { nm: K.say('called a term', -0.4), one: K.say('The old leader is one', -0.1), two: K.say('The new leader is two', -0.1), carry: K.say('carries its term', -0.6), rem: K.say('Downstream remembers', -0.2), old: K.say('Anything older', 0), rej: K.say('is rejected', 0), recv: K.say('the receiver does the checking', -0.2), nn: K.say('The old leader need not', 0) };
      return { w, T, fl: Array.from({ length: 8 }, () => place(R, bit({ color: PAL.lime, scale: 0.8 }))), ll: Array.from({ length: 8 }, (_, j) => tag(R, j >= 4 ? 'Term 2' : 'Term 1', j >= 4 ? 'ok' : 'bad', 0.46)), fx: Array.from({ length: 4 }, () => place(R, burst({ color: PAL.red, n: 12, spread: 1.4, up: 1.6, size: 0.12 }))), fen: place(R, gate({ w: 5.4, h: 2.6, bars: 4, color: PAL.lime }), 0, Y, 11.2), fL: tag(R, 'Highest term seen: 2', 'ok', 0.64, 0, Y + 5.4, 11.2), rj: tag(R, '✕ Rejected', 'bad', 0.62, -6.6, Y + 3.4, 10.4) };
    },
    update(s, lt, d, K) {
      const T = s.T, w = s.w, cam = camK(lt, [[0, [12, 20, 31], [1.5, 2.2, 1.5]], [T.carry, [10, 19, 31], [1.5, 2, 3]], [T.rem + 0.6, [6, 18, 33], [1.2, 1.4, 4.2]], [T.recv + 0.5, [4, 18, 33], [2.6, 1.4, 4.2]], [d, [3, 17.5, 32.5], [2.6, 1.4, 4.2]]]);
      K.cam.set(cam[0], cam[1], 40); K.fx.dof(0.48, 0.3, 1.8); K.fx.mood(0xff2244, 0.4 * (1 - P(lt, T.rej, T.rej + 1.5)));
      const up = eBack(P(lt, T.rem, T.rem + 0.6)), out = eOut(P(lt, T.rej + 0.4, T.rej + 1.2));
      duoTick(w, lt, { a: [0.7 - 0.3 * out, 0.6], crA: 1 - 0.35 * out, crB: 1, pubA: 1, pubB: 1, badA: true, evA: 1 - 0.6 * out, evB: 1, hbA: 0.3, hbDead: true });
      w.L.a.set(lt > T.one ? 'Old leader · term 1' : 'Old leader'); restyle(w.L.a, 'bad'); w.L.b.set(lt > T.two ? 'New leader · term 2' : 'New leader'); restyle(w.L.b, 'ok'); w.L.a.show(1); w.L.b.show(1); w.L.src.show(0); w.L.hb.show(0); w.L.dn.show(1);
      s.fen.g.visible = up > 0.01; s.fen.g.scale.set(1, Math.max(0.01, up), 1); s.fen.open(0).lamp(0x5f9a44).color(0x5f9a44); w.dn.color(0x6fa850, 1.4); s.fL.show(inn(lt, T.rem + 0.3)); s.rj.show(inn(lt, T.rej - 0.1));
      const per = 2.0, U = 0.6; s.fx.forEach((f) => f.play(0));
      s.fl.forEach((f, j) => {
        const side = j >= 4, u = (lt / per + (j % 4) / 4 + (side ? 0.12 : 0)) % 1, born = lt - u * per, path = side ? w.outB : w.outA, q0 = path.at(u); let q = [q0.x, q0.y - 0.3, q0.z], a = pulse(u, 0, 1, 0.1), c = side ? PAL.lime : PAL.amber;
        if (!side && born + U * per > T.rem + 0.5) { const m = path.at(U), k = P(u, U, 1); if (u > U) { q = [m.x - eOut(k) * 2.2, m.y - 0.3 + hop(k) * 1.6, m.z - eOut(k) * 1.6]; a = 1 - P(k, 0.6, 1); c = PAL.red; } s.fx[j].at(m.x, m.y + 0.4, m.z).play(u > U ? k : 0); }
        f.at(...q).look(0, 15).tint(c, 0.5).show(a); at3(s.ll[j], [q[0], q[1] + 1.5, q[2]]); s.ll[j].show(lt > T.carry && a > 0.5 && u > 0.12 && u < (side ? 0.8 : 0.74) && j % 2 === 0 ? 1 : 0);
      });
    },
    hud(s, lt, d, H) { H.card(1340, 470, 520, { tag: 'FENCING', title: 'The receiver checks', lines: [['Each new leader: term + 1', H.COL.ink], ['Older than highest → rejected', H.COL.red], ['No need to prove it dead', H.COL.lime]], color: H.COL.lime, a: Math.min(inn(lt, s.T.recv), fadeOut(lt, d)), size: 25 }); },
  },

  // ───────── 多数派选主（新做） ─────────
  elect: {
    mood: 'action', stage: 'Who leads · Majority vote',
    build(K) {
      const R = K.root, XS = [-12.5, 0.5, 12.5], ZS = [0, -4, 0];
      const N = XS.map((x, i) => { place(R, island({ r: 5.4, seed: 71 + i, deco: false, tiles: true }), x, 0, ZS[i]); const z = ZS[i]; return { x, z, sv: place(R, server(), x, Y, z - 1.2), log: Array.from({ length: 6 }, (_, k) => place(R, tile(PAL.cyan), x + 0.2, Y + k * 0.34, z + 2.6)), l: tag(R, '', 'name', 0.6, x, Y + (i === 2 ? 4.9 : 6.5), z - 1.2), bl: place(R, ballot()) }; });
      const bar = beam([[1.6, Y + 3, -3], [6.5, Y + 4.6, -1.6], [11.4, Y + 3, -0.6]], { color: PAL.cyan, r: 0.06, k: 1.3 }), ba0 = beam([[-11.4, Y + 3, -0.6], [-6, Y + 4.6, -1.6], [-0.6, Y + 3, -3]], { color: PAL.cyan, r: 0.06, k: 1.3 }); R.add(bar.g); R.add(ba0.g);
      const T = { first: K.say('Not whoever notices first', -0.2), vote: K.say('They vote', -0.1), each: K.say('each has one vote per term', -0.2), maj: K.say('it takes a majority to lead', -0.2), one: K.say('at most one leader', 0), cut: K.say('If the network splits', -0.2), alone: K.say('the isolated old leader', 0), wr: K.say('new writes', -0.4), no: K.say('can\'t be confirmed', 0), log: K.say('whose log is behind', -0.2), nt: K.say('gets no votes', -0.1) };
      return { N, bar, ba0, T, cr: place(R, crown()), cr0: place(R, crown()), cnt: tag(R, '', 'ok', 0.72, 0.5, Y + 8.4, -5.2), wall: place(R, cutWall(13), -6.1, Y + 1.0, -1), wr: place(R, bit({ color: PAL.cyan, scale: 1 })), rp: [0, 1].map(() => place(R, packet(PAL.amber, 0.5))), ask: place(R, packet(PAL.pink, 0.55)), fx: place(R, burst({ color: PAL.red, n: 16, spread: 1.5, up: 1.5 }), -6.1, Y + 4.4, -1.6), rj: tag(R, '', 'bad', 0.62, -12.5, Y + 0.4, 5.2), me: [1, 2].map((i) => tag(R, 'Me!', 'warn', 0.62, XS[i] + (i === 2 ? 3.4 : 0), Y + 4.6, ZS[i] + 0.6)) };
    },
    update(s, lt, d, K) {
      const T = s.T, N = s.N, cam = camK(lt, [[0, [2, 16, 30], [1, 2.6, -0.5]], [T.vote + 0.4, [3, 14.5, 28], [1.4, 2.8, -0.8]], [T.cut + 0.6, [-2, 17, 31], [0.4, 2.6, -0.5]], [d, [-1, 16, 30], [0.4, 2.6, -0.5]]]);
      K.cam.set(cam[0], cam[1], 39); K.fx.dof(0.5, 0.3, 1.8);
      const aw = eOut(P(lt, T.alone - 0.3, T.alone + 0.3)), won = lt > T.maj + 1.1, nt = lt > T.log, up = lt > T.cut + 0.3;
      N[0].sv.state(0.15 + 0.85 * aw, 0.5 * (1 - aw), lt, PAL.amber); N[1].sv.state(1, 0, lt); N[2].sv.state(1, 0, lt);
      const [l0, l1, l2] = N.map((n) => n.l); l0.set(aw > 0.5 ? (nt ? 'Log behind' : 'Old leader · term 1') : 'Old leader · cut off'); restyle(l0, 'bad'); l1.set(won ? 'New leader · term 2' : lt > T.vote ? 'Candidate · term 2' : 'Node 2'); restyle(l1, won ? 'ok' : lt > T.vote ? 'warn' : 'name'); l2.set('Node 3'); N.forEach((n) => n.l.show(1));
      s.me.forEach((m, i) => m.show(pulse(lt, T.first - 0.5 + i * 0.2, T.vote + 0.2, 0.2)));
      // 选票：每人一张，节点三投给节点二，节点二投自己
      const fly = P(lt, T.maj, T.maj + 0.9); N.forEach((n, i) => { const home = [n.x + 2.4, Y + 4.8, n.z + 0.6], to = [0.5 + (i === 1 ? -0.9 : 0.9), Y + 4.6, -1.8]; n.bl.at(i ? arc(home, to, eIO(fly), 2) : home).tint(i ? 0xdddddd : 0x55556a).show(pulse(lt, T.each + i * 0.15, T.cut, 0.25)); n.bl.g.rotation.y = Math.sin(lt * 2 + i) * 0.2; });
      s.cnt.set(lt > T.wr ? '2 / 3 online → confirmed' : '2 / 3 votes → majority'); s.cnt.show(won ? inn(lt, T.maj + 1.0) : 0);
      at3(s.cr, [0.5, Y + 4.4 + (won ? 0 : 3), -5.2]); s.cr.g.rotation.y = lt; s.cr.show(eBack(P(lt, T.maj + 1.0, T.maj + 1.5))); at3(s.cr0, [-12.5, Y + 4.4, -1.2]); s.cr0.g.rotation.y = lt; s.cr0.show(0.8 * (1 - 0.5 * P(lt, T.log, T.log + 0.5))).color(PAL.red, 0.6 + aw);
      // 网络断开；两边各自处理写
      const w = eOut(P(lt, T.cut, T.cut + 0.5)) * (1 - P(lt, T.log - 0.3, T.log + 0.1)); s.wall.show(w); s.bar.flow(lt).draw(1).alpha(won ? 0.9 : 0.35); s.ba0.flow(lt).draw(1).alpha(nt ? 0.7 : up ? 0 : 0.25).color(nt ? PAL.pink : PAL.cyan, 1.3);
      const wk = P(lt, T.wr - 0.5, T.wr + 0.3); s.wr.at(...mix([-18, Y + 0.1, 7.5], [-13.6, Y, 3.6], eIO(wk))).look(-12.5, 0).tint(lt > T.no ? PAL.red : PAL.cyan).show(pulse(lt, T.wr - 0.5, T.log, 0.2));
      const r0 = P(lt, T.wr + 0.1, T.wr + 0.7); s.rp[0].at(mix([-11.4, Y + 3.4, -0.8], [-6.4, Y + 4.4, -1.6], r0)).show(r0 > 0 && r0 < 1 ? 1 : 0); s.fx.play(P(lt, T.wr + 0.7, T.wr + 1.5));
      const r1 = P(lt, T.cut + 1.0, T.cut + 1.8), q1 = s.bar.at(eIO(r1)); s.rp[1].at([q1.x, q1.y, q1.z]).show(r1 > 0 && r1 < 1 ? 1 : 0);
      N.forEach((n, i) => n.log.forEach((t, k) => { const extra = k >= 4; let v = 1, c = PAL.cyan; if (extra) { if (i === 0) { v = k === 4 ? inn(lt, T.wr + 0.3) * (1 - P(lt, T.log - 0.2, T.log + 0.2)) : 0; c = PAL.red; } else { v = inn(lt, T.cut + (i === 1 ? 0.9 : 1.8) + (k - 4) * 0.5); c = PAL.lime; } } t.show(v).color(c, 1.1); }));
      // 旧主回来要票：日志落后，被拒
      const ak = P(lt, T.log + 0.1, T.log + 0.8), q = s.ba0.at(eIO(ak)); s.ask.at([q.x, q.y, q.z]).show(ak > 0 && ak < 1 ? 1 : 0);
      s.rj.set(nt ? '✕ No votes' : '1 / 3 → can\'t confirm'); s.rj.show(nt ? inn(lt, T.nt) : inn(lt, T.no - 0.2));
    },
    hud(s, lt, d, H) { H.card(1390, 690, 470, { tag: 'MAJORITY', title: 'Two votes of three', lines: [['Enough for one winner only', H.COL.lime]], color: H.COL.amber, a: pulse(lt, s.T.maj + 1.0, s.T.alone, 0.3), size: 25 }); },
  },

  // ───────── 代价与适用范围（新做） ─────────
  cost: {
    mood: 'calm', stage: 'Cost · Fast vs. false failover',
    build(K) {
      const R = K.root, K3 = 3.6, Z = -5;
      place(R, island({ r: 15.5, seed: 91, tiles: true }), 0, 0, 0);
      const seg = [['Detect 0.5s', 0.5, PAL.pink], ['Elect, fence 1s', 1, PAL.amber], ['Catch up 2s', 2, PAL.indigo], ['Verify, open 1.5s', 1.5, PAL.lime]]; let x = -9;
      const S = seg.map(([n, s, c], i) => { const w = s * K3, x0 = x; x += w; return { n, w, x0, c, p: place(R, slab(w - 0.15, 2.2, c, 0.5), x0 + w / 2, Y, Z), l: tag(R, n, 'name', 0.54, x0 + w / 2 - (i ? 0 : 0.4), Y + (i % 2 ? 3.4 : 2.1), Z - 0.4) }; });
      const tw = [-9.6, -6.6, -3.6].map((tx, i) => place(R, tower({ w: 2, d: 2, h: 3.6, color: [0x3a3f7a, 0x463a7e, 0x33437e][i], seed: 41 + i, roof: false }), tx, Y, 3.2));
      const T = { start: K.say('Detecting a failure is only', -0.2), st: [K.say('Detecting a failure is only', 0), K.say('You still elect a leader', 0), K.say('catch up on logs', -0.1), K.say('and verify', -0.1)], go: K.say('before letting traffic in', 0.2), fast: K.say('To go faster', -0.1), cut: K.say('shorten the timeout', -0.1), bad: K.say('false failovers rise too', -0.1), sl: K.say('For stateless services', -0.2), rm: K.say('just remove the machine', -0.2), one: K.say('For services with only one leader', -0.2), maj: K.say('No majority', -0.1), stop: K.say('stop.', -0.1) };
      const L = { goal: tag(R, 'Target: recover in 5s (example)', 'info', 0.58, 0, Y + 5.4, Z - 1), bad: tag(R, 'More false failovers', 'bad', 0.64, -10.2, Y + 4.0, Z), sl: tag(R, 'Stateless: harmless, remove it', 'ok', 0.6, -6.6, Y + 5.5, 3.2), one: tag(R, '', 'warn', 0.6, 6.2, Y + 6.3, 2) };
      return { S, tw, T, L, run: place(R, bit({ color: PAL.cyan, scale: 1.1 })), al: Array.from({ length: 3 }, (_, i) => place(R, burst({ color: PAL.red, n: 14, spread: 1.4, up: 1.6, seed: i + 2 }), -9 + i * 0.7, Y + 1.2, Z)), sv: place(R, server(), 6.2, Y, 1.6), cr: place(R, crown()), gt: place(R, gate({ w: 3.4, h: 2.4, bars: 4 }), 6.2, Y, 5.6), rq: Array.from({ length: 6 }, () => place(R, bit({ color: PAL.cyan, scale: 0.6 }))), rq2: Array.from({ length: 3 }, () => place(R, bit({ color: PAL.cyan, scale: 0.65 }))) };
    },
    update(s, lt, d, K) {
      const T = s.T, L = s.L, cam = camK(lt, [[0, [-3, 11, 14], [0, 2.3, -5]], [T.fast, [-1, 10.5, 13.5], [0, 2.3, -5]], [T.cut + 0.5, [-3, 10.5, 13.5], [-1.2, 2.2, -5]], [T.sl + 0.6, [-2, 15, 25], [-0.8, 1.8, 0.4]], [d, [1.5, 15, 24.5], [0.4, 1.8, 0.6]]]);
      K.cam.set(cam[0], cam[1], 38); K.fx.dof(0.5, 0.3, 1.8);
      const sh = eIO(P(lt, T.cut, T.cut + 0.6)), lat = inn(lt, T.sl - 0.4);
      s.S.forEach((c, i) => { const on = lt > T.st[i]; c.p.color(c.c, on ? 1.6 : 0.35); c.p.g.scale.x = i ? 1 : 1 - 0.55 * sh; c.p.g.position.x = c.x0 + c.w / 2 + (i ? 0 : c.w * 0.275 * sh); c.l.show(inn(lt, T.st[i]) * (1 - lat) * (i ? 1 : 1 - inn(lt, T.bad, 0.2))); }); s.S[0].l.set(lt > T.cut ? 'Shorter timeout' : s.S[0].n);
      L.goal.show(inn(lt, T.st[1]) * (1 - inn(lt, T.fast)));
      const rx = keys(lt, [[T.st[0], s.S[0].x0], [T.st[1], s.S[1].x0], [T.st[2], s.S[2].x0], [T.st[3], s.S[3].x0], [T.go + 0.3, s.S[3].x0 + s.S[3].w]], (u) => u); s.run.at(rx, Y + 0.5 + hop((lt * 2) % 1) * 0.35, -4.2).face(Math.PI / 2).tint(lt > T.go ? PAL.lime : PAL.cyan).show(pulse(lt, T.st[0] - 0.3, T.fast, 0.2));
      s.al.forEach((b, i) => b.play(P(lt, T.bad + i * 0.4, T.bad + 0.9 + i * 0.4))); L.bad.show(pulse(lt, T.bad, T.sl, 0.25));
      // 无状态：三台里摘掉一台，流量转到别处
      const ho = pulse(lt, T.sl + 0.6, T.rm + 0.6, 0.2), rm = eIn(P(lt, T.rm, T.rm + 0.6)); s.sv.show(eBack(lat)); scl(s.gt.g, eBack(lat)); s.tw.forEach((t, i) => { scl(t.g, eBack(clamp(lat))); t.load(lat).hot(i === 1 ? ho : 0); t.g.position.y = Y - (i === 1 ? rm * 4.6 : 0); if (i === 1 && rm >= 1) t.g.visible = false; }); L.sl.show(inn(lt, T.sl + 0.2));
      s.rq.forEach((b, j) => { const per = 1.5, u = (lt / per + j / 6) % 1, born = lt - u * per; let k = j % 3; if (k === 1 && born > T.sl + 0.8) k = j > 2 ? 0 : 2; const tx = [-9.6, -6.6, -3.6][k]; b.at(lerp(-6.6, tx, eIO(u)), Y + hop((u * 3) % 1) * 0.3, lerp(9.5, 4.4, u)).look(tx, 3).tint(born > T.rm ? PAL.lime : PAL.cyan).show(lat * pulse(u, 0, 1, 0.1)); });
      // 只能有一个主：凑不够多数就停
      const sp = P(lt, T.stop, T.stop + 0.4); s.sv.state(1, 0, lt, sp > 0.5 ? PAL.amber : PAL.cyan); at3(s.cr, [6.2, Y + 4.4, 1.6]); s.cr.g.rotation.y = lt; s.cr.show(lat * (1 - eIn(P(lt, T.maj + 0.2, T.maj + 0.7)))); s.gt.open(0.9 * (1 - eIO(sp))).lamp(sp > 0.5 ? PAL.amber : PAL.lime).color(sp > 0.5 ? PAL.amber : PAL.cyan);
      L.one.set(sp > 0.3 ? 'Stop, rather than two leaders' : lt > T.maj ? 'No majority' : 'One leader only: go slower'); restyle(L.one, lt > T.maj && sp <= 0.3 ? 'bad' : 'warn'); L.one.show(inn(lt, T.one));
      s.rq2.forEach((b, j) => { const per = 1.5, u = (lt / per + j / 3) % 1, born = lt - u * per, stp = born + per * 0.6 > T.stop, v = stp ? Math.min(u, 0.55) : u; b.at(6.2, Y + (stp && u > 0.55 ? 0 : hop((u * 3) % 1) * 0.3), lerp(11, 3.8, v)).face(Math.PI).tint(stp ? PAL.amber : PAL.cyan).show(lat * pulse(u, 0, 1, 0.1)); });
    },
    hud(s, lt, d, H) { H.txt('Target and steps are examples', 1852, 886, { size: 22, weight: 600, color: H.COL.mute, align: 'right', a: pulse(lt, s.T.st[1], s.T.sl, 0.3) }); },
  },

  end: {
    mood: 'victory', clear: true,
    build(K) {
      const w = duoWorld(K), R = K.root; K.meta.stars[0].at = K.say('a timeout is only a suspicion', -0.3); K.meta.stars[1].at = K.say('raise the term before changing leaders', -0.3); K.meta.stars[2].at = K.say('a leader needs a majority', -0.3);
      return { w, bs: Array.from({ length: 8 }, () => place(R, bit({ color: PAL.lime }))) };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)); K.cam.set([lerp(14, 22, p), lerp(19, 27, p), lerp(40, 48, p)], [0, lerp(2, 5, p), 0], 34); K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      duoTick(s.w, lt, { a: [1, 0], crA: 0, crB: 1, pubA: 0, pubB: 1, evA: 1, evB: 1, hbA: 1, hbOn: () => true }); s.w.gA.lamp(PAL.indigo); Object.values(s.w.L).forEach((l) => l.show(0));
      s.bs.forEach((b, i) => { const a = (i / 8) * 6.28 + lt * 0.4; b.at(Math.cos(a) * 3.6, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.5, 14 + Math.sin(a) * 3.6).face(-a).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3], 0.4).show(1); });
    },
  },
};

// ───────── 音效节拍 ─────────
scenes.title.cues = (K, s) => [[s.tX, 'impact', 0.5], [s.tX + 1.7, 'chime', 0.5]];
scenes.beat.cues = (K, s) => [[s.T.dead, 'impact', 0.7], ...s.beats.map((b) => [b.t + (b.lost ? s.FLY * 0.5 : s.FLY), b.lost ? 'deny' : 'tick', b.lost ? 0.6 : 0.45]), [s.T.off, 'deny', 0.8]];
scenes.suspect.cues = (K, s) => [[s.T.same, 'drop', 0.7], [s.T.r[0] + 0.3, 'impact', 0.7], [s.T.r[1], 'whoosh', 0.4], [s.T.wake, 'rise', 0.5], [s.T.r[2], 'whoosh', 0.4], [s.T.cut, 'deny', 0.6], [s.T.out + 0.4, 'lock', 0.7]];
scenes.timeout.cues = (K, s) => [[s.T.s, 'select', 0.5], [s.T.waste, 'deny', 0.7], [s.T.l, 'select', 0.5], [s.T.few + 0.9, 'pass', 0.5], [s.T.long, 'impact', 0.6], [s.T.mid, 'select', 0.5], [s.T.two + 0.4, 'chime', 0.6]];
scenes.gossip.cues = (K, s) => [[s.T.sp, 'impact', 0.8], [s.T.snd, 'packet', 0.5], [s.T.snd + 1.0, 'packet', 0.4], [s.T.fr, 'reset', 0.5], [s.T.off, 'deny', 0.7]];
scenes.sloppy.cues = (K, s) => [[0.95, 'drop', 0.5], [s.T.skip, 'jump', 0.6], [s.T.hint, 'lock', 0.5], [s.T.back + 0.3, 'chime', 0.6], [s.T.hand + 0.1, 'packet', 0.6], [s.T.cost, 'tick', 0.5]];
scenes.standby.cues = (K, s) => [[s.T.sb, 'pop', 0.6], [s.T.same, 'packet', 0.5], [s.T.hb, 'impact', 0.8], [s.T.take, 'rise', 0.7], [s.T.take + 0.5, 'pass', 0.5]];
scenes.split.cues = (K, s) => [[s.T.wake, 'rise', 0.6], [s.T.send, 'packet', 0.6], [s.T.dup, 'impact', 0.9], [s.T.self, 'select', 0.5], [s.T.bad, 'deny', 0.7]];
scenes.fence.cues = (K, s) => [[s.T.one, 'tick', 0.6], [s.T.two, 'coin', 0.7], [s.T.carry, 'packet', 0.5], [s.T.rem, 'shield', 0.8], [s.T.rej, 'deny', 0.7], [s.T.recv, 'select', 0.5]];
scenes.elect.cues = (K, s) => [[s.T.first - 0.4, 'jump', 0.5], [s.T.each, 'pop', 0.6], [s.T.maj, 'packet', 0.5], [s.T.maj + 1.1, 'chime', 0.7], [s.T.cut, 'impact', 0.7], [s.T.wr + 0.7, 'deny', 0.6], [s.T.nt, 'deny', 0.6]];
scenes.cost.cues = (K, s) => [...s.T.st.map((t) => [t, 'select', 0.5]), [s.T.go + 0.2, 'pass', 0.6], [s.T.cut, 'whoosh', 0.4], [s.T.bad, 'deny', 0.5], [s.T.rm, 'drop', 0.6], [s.T.stop, 'lock', 0.8]];
