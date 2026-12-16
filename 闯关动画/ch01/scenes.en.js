// 第 1 关 · 从零扩展到百万用户「把小岛建成百万之城」
import { THREE, PAL, island, tower, gate, bit, label, beam, burst, coin, tank, silo, ring, halo, floorGlow, mesh, mat, glowMat, setGlow, place, MONO, SANS } from '../engine/kit.js';
import { clamp, lerp, P, eOut, eIn, eIO, eBack, pulse, rnd, hop, keys, countUp } from '../engine/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const meta = {
  no: 1, title: 'Scale From Zero to Millions', en: 'Scaling from Zero to Millions', quest: 'Grow the Island into a City',
  objectives: ['Move the database out', 'Add web servers at will', 'Data tier holds millions'],
  stars: [{ word: 'Stateless', sub: '+ redundancy' }, { word: 'Cache', sub: '+ CDN' }, { word: 'Sharding', sub: '+ decoupling' }],
  events: [
    { type: 'objective', idx: 0, at: ['single', 'so each tier can scale alone', 0.6] },
    { type: 'boss', text: 'Boss: Single Point of Failure', at: ['scale', 'Watch out, boss', -0.2] },
    { type: 'achieve', text: 'Item: Server Pool', at: ['scale', 'Build a pool of servers', 0.4] },
    { type: 'defeat', text: 'Single Point of Failure', at: ['scale', 'traffic shifts to server two', 0.5] },
    { type: 'achieve', text: 'Item: Shared Session Store', at: ['stateless', 'into shared storage', 0.8] },
    { type: 'objective', idx: 1, at: ['stateless', 'vEnd', 0.2] },
    { type: 'achieve', text: 'Item: Read Replicas', at: ['replica', 'share the reads', 0] },
    { type: 'boss', text: 'Boss: Replication Lag', at: ['lag', 0.5] },
    { type: 'defeat', text: 'Replication Lag', at: ['lag', 'vEnd', 0.1] },
    { type: 'achieve', text: 'Item: Cache', at: ['cache', 'fill the cache', 0.6] },
    { type: 'achieve', text: 'Item: CDN', at: ['geo', 'from the origin and caches it', 0.8] },
    { type: 'achieve', text: 'Item: Multi Data Center', at: ['geo', 'traffic switches to another', 0.6] },
    { type: 'achieve', text: 'Item: Message Queue', at: ['queue', 'instead of crushing the service', 0] },
    { type: 'achieve', text: 'Item: Sharding', at: ['shard', 'holds only its part', 0] },
    { type: 'boss', text: 'Final Boss: Celebrity Hotspot', at: ['celeb', 0.5] },
    { type: 'defeat', text: 'Celebrity Hotspot', at: ['celeb', 'The shard calms down', 0] },
    { type: 'objective', idx: 2, at: ['celeb', 'vEnd', 0.3] },
  ],
};

const Y = 1.2; // 岛面高度
const C = { req: PAL.cyan, ok: PAL.lime, bad: PAL.red, wr: PAL.amber, db: PAL.indigo, cache: PAL.pink };
const TWC = [0x3b3f82, 0x463a7e, 0x33437e, 0x3a3570, 0x2f3c74];
const fadeOut = (lt, d) => 1 - eIn(P(lt, d - 0.6, d - 0.2));
const lin = (u) => u;
const TAG = { red: { color: '#ffd1d6', bg: 'rgba(80,10,24,0.88)', border: PAL.red }, ok: { color: '#e6ffd6', bg: 'rgba(20,60,20,0.88)', border: PAL.lime }, amb: { color: '#ffe7b0', bg: 'rgba(40,30,8,0.88)', border: PAL.amber }, pink: { color: '#ffe0f4', bg: 'rgba(60,10,48,0.85)', border: PAL.pink }, ind: { color: '#e0e1ff', border: PAL.indigo }, cy: { color: '#cff6ff', border: PAL.cyan } };
const tag = (root, text, style, size = 0.65, font = SANS) => place(root, label(text, { size, font, ...style }));

// ───────── 移动工具 ─────────
/**
 * 按关键帧移动一个精灵：ks = [[t, [x,y,z]], ...]（线性插值）；时间段外隐藏。
 * 朝向取当前（或最近一段在动的）路段方向，保证纯函数。返回当前位置。
 */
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
/** 两点之间的抛物线航线（关键帧），h = 最高点抬升 */
function arcK(t0, t1, a, b, h = 3, n = 10) { return Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [lerp(t0, t1, u), [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + hop(u) * h, lerp(a[2], b[2], u)]]; }); }
/** 标签跟随一个点 */
function follow(l, p, dy, a = 1) { if (!p) { l.show(0); return; } l.g.position.set(p[0], p[1] + dy, p[2]); l.show(a); }
/** 一群精灵 */
const crowd = (root, n, color = C.req, scale = 1) => Array.from({ length: n }, () => place(root, bit({ color, scale })));

// ───────── HUD：在线用户计数（示意） ─────────
function users(H, lt, d, v0, v1, t0, t1) {
  const a = eOut(P(lt, 0.3, 0.9)) * fadeOut(lt, d);
  if (a <= 0) return;
  const v = Math.round(lerp(v0, v1, eIO(P(lt, t0, t1))));
  H.panel(56, 792, 320, 90, { accent: H.COL.lime, a, c: 12, glow: 10 });
  H.txt('Online users (illustrative)', 78, 824, { size: 20, weight: 700, color: H.COL.lime, a });
  H.txt(v.toLocaleString('en-US'), 78, 866, { size: 36, weight: 700, f: H.MONO, a, glow: pulse(lt, t0, t1, 0.3) * 10, glowC: H.COL.lime });
}

// ───────── 场景 ─────────
export const scenes = {
  // ───────── 片头：一座小岛、一台服务器 ─────────
  title: {
    mood: 'title',
    build(K) {
      place(K.root, island({ r: 8, seed: 2, tiles: true }), 0, 0, 0);
      const tw = place(K.root, tower({ w: 2.8, d: 2.8, h: 4.2, color: TWC[0], seed: 3 }), 0, Y, -0.5);
      // 远处的空岛：蓝图里的未来城市
      const plots = [[-18, -3, -10, 6], [16, -4, -16, 6.5], [-2, -6, -26, 7], [24, -2, 2, 5], [-26, -4, 6, 5.5], [8, -7, -34, 6]];
      const ghosts = [];
      plots.forEach(([x, y, z, r], i) => {
        place(K.root, island({ r, seed: 20 + i, deco: i % 2 === 0 }), x, y, z);
        for (let k = 0; k < 3; k++) { const h = 3 + rnd(i * 5 + k) * 5, w = 1.8 + rnd(i * 3 + k) * 1.4; const gq = blueprint(w, h, w, PAL.cyan); gq.position.set(x + (k - 1) * (w + 0.8), y + Y, z + (rnd(i + k * 7) - 0.5) * 2); K.root.add(gq); ghosts.push(gq); }
      });
      const bits = crowd(K.root, 4);
      return { tw, ghosts, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(26, 20, p), lerp(17, 13, p), lerp(30, 25, p)], [lerp(-14, -12, p), lerp(3, 2.4, p), lerp(-1, 0, p)], 34);
      K.fx.dof(0.5, 0.22, 2.4);
      s.tw.blink(lt); s.tw.load(0.8);
      s.ghosts.forEach((g, i) => { g.children[0].material.opacity = (0.18 + 0.22 * (0.5 + 0.5 * Math.sin(lt * 1.6 + i))) * eOut(P(lt, 0.6 + i * 0.12, 1.6 + i * 0.12)); });
      s.bits.forEach((b, i) => { const a = i * 1.57 + lt * 0.5, r = 4.2; b.at(Math.cos(a) * r, Y + hop((lt * 1.8 + i * 0.3) % 1) * 0.3, Math.sin(a) * r - 0.5).face(a + Math.PI).tint(C.req).show(1); });
    },
  },

  // ───────── 起点：单服务器 → 拆出数据库 ─────────
  single: {
    mood: 'calm', stage: 'Start · One Server',
    build(K) {
      place(K.root, island({ r: 9, seed: 5, tiles: true }), 0, 0, 0);
      place(K.root, island({ r: 4.6, seed: 6, top: 0x3b4f72, deco: false }), -15, -0.8, 9);
      const dbI = place(K.root, island({ r: 5, seed: 7, top: 0x3a3f6e, deco: true }), 15, -1.2, -4);
      // 一台服务器：底座上挤着 Web、数据库、缓存
      const base = place(K.root, plinth(8.4, 5.2, PAL.cyan), 0, Y, -0.6);
      const web = place(K.root, tower({ w: 2.8, d: 2.8, h: 5.2, color: TWC[0], seed: 11 }), -2.1, Y + 0.5, -1.2);
      const db = place(K.root, silo({ r: 1.0, h: 2.4, color: C.db }), 1.6, Y + 0.5, -1.6);
      const ca = place(K.root, crate(C.cache, 1.3, 0.8), 1.7, Y + 0.5 + 0.4, 1.0);
      const lw = tag(K.root, 'Web', TAG.cy, 0.6), ld = tag(K.root, 'Database', TAG.ind, 0.6), lc = tag(K.root, 'Cache', TAG.pink, 0.6);
      const ls = tag(K.root, 'One server', { color: '#dfe6ff', bg: null }, 0.62);
      // DNS 指路牌
      const dns = place(K.root, signpost(PAL.amber), -13.5, Y - 0.8, 7.6);
      const ldns = tag(K.root, 'DNS', TAG.amb, 0.75);
      const route = beam([[-13, Y - 0.6, 8.6], [-8, Y + 2.2, 7], [-3, Y + 0.6, 4.6], [-0.5, Y, 3.4]], { color: PAL.cyan, r: 0.06, k: 1.2 });
      K.root.add(route.g);
      const dbBeam = beam([[1.5, Y + 1.5, -1.4], [8, Y + 4.2, -3], [14.5, Y + 1.2, -4]], { color: PAL.indigo, r: 0.08, k: 1.6 });
      K.root.add(dbBeam.g);
      const ldb2 = tag(K.root, 'Database server', TAG.ind, 0.7);
      const hot = tag(K.root, 'Fighting for CPU & memory', TAG.red, 0.7);
      // 第一位用户
      const u = place(K.root, bit({ color: C.req, scale: 1.25 }));
      const lu = tag(K.root, 'api.mysite.com', { ...TAG.cy, font: MONO }, 0.6, MONO);
      const pk = place(K.root, packet(PAL.lime));
      const lpk = tag(K.root, 'HTML / JSON', TAG.ok, 0.58);
      const many = crowd(K.root, 16);
      const tDNS = K.say('DNS turns it into'), tReq = K.say('the request goes straight'), tResp = K.say('for a web page'), tMany = K.say('As users grow', -0.6), tMove = K.say('move the database', -0.2), tTwo = K.say('so each tier can scale');
      return { base, web, db, ca, lw, ld, lc, ls, dns, ldns, route, dbBeam, ldb2, hot, u, lu, pk, lpk, many, dbI, tDNS, tReq, tResp, tMany, tMove, tTwo };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tMove - 1.0, s.tMove + 1.4));
      K.cam.set([lerp(-5, 5, k), lerp(17, 18, k), lerp(34, 33, k)], [lerp(-6.5, 4, k), lerp(1.2, 1.6, k), lerp(3, -1, k)], 38);
      K.fx.dof(0.52, 0.22, 2.2);
      // 第一位用户：DNS 问路 → 直奔服务器 → 拿回响应
      const tA = s.tDNS - 1.6, ip = s.tDNS + 0.4, tGo = s.tReq - 0.3, tArr = tGo + 1.6, tBack = Math.max(s.tResp + 0.3, tArr + 0.5);
      const P0 = [-16.5, Y - 0.8, 10.5], P1 = [-13.3, Y - 0.8, 8.8], P2 = [-0.6, Y, 3.4];
      const up = go(s.u, lt, [[tA, P0], [tA + 1.2, P1], [tGo, P1], ...arcK(tGo, tArr, P1, P2, 2.6).slice(1), [tBack, P2], ...arcK(tBack, tBack + 2.3, P2, P1, 2.6).slice(1), [tBack + 3.0, P1]], { col: (t) => (t > tBack ? C.ok : C.req) });
      follow(s.lu, up, 1.9, up && lt < tArr - 0.2 ? 1 : 0);
      s.lu.set(lt < ip ? 'api.mysite.com' : '15.125.23.214', lt < ip ? '#cff6ff' : '#ffe7b0');
      const pkp = lt > tArr - 0.1 && lt < tBack + 2.3 ? (lt < tBack ? [P2[0] + 0.4, Y + 1.8 + hop(P(lt, tArr - 0.1, tArr + 0.4)) * 1.2, P2[2] - 1.4 * (1 - P(lt, tArr - 0.1, tArr + 0.4))] : (() => { const q = keys(lt, arcK(tBack, tBack + 2.3, P2, P1, 2.6), lin); return [q[0], q[1] + 1.6, q[2]]; })()) : null;
      s.pk.g.visible = !!pkp; if (pkp) s.pk.g.position.set(...pkp);
      follow(s.lpk, pkp, 0.9, pkp ? pulse(lt, tArr, tBack + 2.2, 0.25) : 0);
      setGlow(s.dns.board.material, PAL.amber, 0.8 + 1.2 * pulse(lt, s.tDNS - 0.3, s.tDNS + 0.9, 0.2));
      s.route.flow(lt * 0.8).draw(eOut(P(lt, tGo - 0.8, tGo + 0.4)));
      // 用户一多：一股请求涌向服务器
      let crowdIn = 0;
      s.many.forEach((b, i) => {
        const t0 = s.tMany + i * 0.32, a = [-13 + (rnd(i) - 0.5) * 1.4, Y - 0.8, 8.6 + (rnd(i + 5) - 0.5) * 1.4], z = [-0.6 + (rnd(i * 3) - 0.5) * 2.6, Y, 3.4 + rnd(i * 7) * 0.8];
        const pp = go(b, lt, arcK(t0, t0 + 2.2, a, z, 2.4), { col: C.req, fout: 0.25 });
        if (pp && lt > t0 + 1.9) crowdIn++;
      });
      const heat = pulse(lt, s.tMany + 1.6, s.tMove + 0.6, 0.6);
      s.web.hot(heat).load(0.7 + 0.3 * heat); s.web.blink(lt * (1 + heat * 2));
      s.db.color(heat > 0.4 && Math.sin(lt * 14) > 0 ? C.bad : C.db);
      s.ca.glow(0.4 + heat * 0.6); s.ca.tint(heat > 0.4 && Math.sin(lt * 14 + 1) > 0 ? C.bad : C.cache);
      const sh = heat > 0.3 ? Math.sin(lt * 40) * 0.05 * heat : 0;
      s.web.g.position.x = -2.1 + sh;
      s.hot.g.position.set(0, Y + 7.2, -0.6); s.hot.show(pulse(lt, s.tMany + 2.0, s.tMove + 0.2, 0.3));
      // 数据库搬家：从底座飞到专用岛上，并放大
      const mv = eIO(P(lt, s.tMove, s.tMove + 1.6)), dst = [15, Y - 1.2, -4];
      s.db.g.position.set(lerp(1.6, dst[0], mv), lerp(Y + 0.5, dst[1], mv) + hop(mv) * 6, lerp(-1.6, dst[2], mv));
      s.db.g.scale.setScalar(lerp(1, 1.7, eOut(P(lt, s.tMove + 0.6, s.tMove + 1.8))));
      s.db.fill(0.55);
      s.dbBeam.flow(lt).draw(eOut(P(lt, s.tMove + 1.4, s.tTwo + 0.4)));
      s.ldb2.g.position.set(15, Y + 4.4, -4); s.ldb2.show(eOut(P(lt, s.tMove + 1.6, s.tMove + 2.2)));
      // 名牌
      const la = 1 - P(lt, s.tMove - 0.4, s.tMove);
      s.lw.g.position.set(-2.1, Y + 7.6, -1.2); s.lw.show(eOut(P(lt, 0.6, 1.2)) * (s.hot.L.a > 0.05 ? 0 : 1));
      s.ld.g.position.set(1.6, Y + 3.6, -1.6); s.ld.show(eOut(P(lt, 0.9, 1.5)) * la);
      s.lc.g.position.set(1.7, Y + 2.4, 1.0); s.lc.show(eOut(P(lt, 1.2, 1.8)) * (1 - P(lt, s.tMany + 1.8, s.tMany + 2.2)));
      s.ls.g.position.set(0, Y + 0.3, 2.6); s.ls.show(eOut(P(lt, 0.6, 1.2)) * (1 - P(lt, s.tMany + 1.8, s.tMany + 2.2)));
      s.ldns.g.position.set(-13.5, Y + 3.0, 7.6); s.ldns.show(eOut(P(lt, s.tDNS - 0.8, s.tDNS - 0.2)));
    },
    hud(s, lt, d, H, K) { users(H, lt, d, 1, 1000, s.tMany - 0.4, s.tMany + 3); },
  },

  // ───────── 纵向 vs 横向 · 首领：单点故障 ─────────
  scale: {
    mood: 'action', stage: 'Scale Up · Scale Out',
    build(K) {
      place(K.root, island({ r: 13, seed: 8, tiles: true }), 0, 0, 0);
      const big = place(K.root, tower({ w: 3.8, d: 3.8, h: 6, color: TWC[0], seed: 21 }), 0, Y, -1.5);
      const ceil = new THREE.Group(); K.root.add(ceil);
      const cm = new THREE.Mesh(new THREE.BoxGeometry(9, 0.08, 7), glowMat(PAL.red, 0.8, { opacity: 0.25, additive: true })); ceil.add(cm);
      for (const [w, dd, x, z] of [[9, 0.1, 0, 3.5], [9, 0.1, 0, -3.5], [0.1, 7, 4.5, 0], [0.1, 7, -4.5, 0]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, dd), glowMat(PAL.red, 2.4)); e.position.set(x, 0, z); ceil.add(e); }
      ceil.position.set(0, Y + 10.2, -1.5);
      const lceil = tag(K.root, 'Hardware limit', TAG.red, 0.75);
      const chips = ['CPU +', 'RAM +', 'CPU +'].map((t) => tag(K.root, t, TAG.amb, 0.6, MONO));
      const spark = place(K.root, burst({ color: PAL.red, n: 34, spread: 4, up: 4, seed: 9 }), 0, Y + 5, -1.5);
      const down = tag(K.root, 'Whole site down', TAG.red, 0.85);
      // 服务器池 + 负载均衡器
      const xs = [-6.5, 0, 6.5];
      const pool = xs.map((x, i) => place(K.root, tower({ w: 3.2, d: 3.2, h: 6.2, color: TWC[i + 1], seed: 30 + i }), x, Y, -4.5));
      const lpool = xs.map((x, i) => tag(K.root, `Server ${i + 1}`, TAG.cy, 0.6));
      const lb = place(K.root, gate({ w: 4.8, h: 3.3, color: PAL.indigo }), 0, Y, 9.5);
      const llb = tag(K.root, 'Load balancer', TAG.ind, 0.75);
      const routes = xs.map((x) => { const bm = beam([[0, Y + 0.3, 9.5], [x * 0.6, Y + 0.3, 3.5], [x, Y + 0.3, -2.5]], { color: PAL.indigo, r: 0.07, k: 1.6 }); K.root.add(bm.g); return bm; });
      const x1 = tag(K.root, '✕ Down', TAG.red, 0.7);
      const tV = K.say('Scaling up adds'), tCap = K.say("there's a hardware limit", -0.3), tBoss = K.say('Watch out, boss', -0.2), tFall = K.say('If this machine falls', 0.2), tH = K.say('So scale out', -0.3), tLB = K.say('with a load balancer in front'), tDown = K.say('Server one goes down', -0.1), tRe = K.say('traffic shifts to server two');
      // 请求：撞向大机器（倒下后被弹回）；之后经负载均衡器轮流分给池子
      const early = crowd(K.root, 9);
      const eSpec = early.map((_, i) => ({ t0: tCap - 2 + i * 0.75, x: (rnd(i * 3) - 0.5) * 2.4 }));
      const flow = crowd(K.root, 18);
      const fSpec = []; let rr = 0;
      for (let i = 0; i < 18; i++) {
        const t0 = tLB - 1.2 + i * 0.5, atLB = t0 + 1.6; let to;
        if (atLB < tDown + 0.4) { to = rr % 3; rr++; } else { to = 1 + (i % 2); }
        fSpec.push({ t0, atLB, to, x: (rnd(i * 5) - 0.5) * 2 });
      }
      return { big, ceil, lceil, chips, spark, down, pool, lpool, lb, llb, routes, x1, early, eSpec, flow, fSpec, xs, tV, tCap, tBoss, tFall, tH, tLB, tDown, tRe };
    },
    update(s, lt, d, K) {
      const wide = eIO(P(lt, s.tH - 0.6, s.tH + 1.6));
      K.cam.set([lerp(12, 4, wide), lerp(10, 20, wide), lerp(27, 28, wide)], [lerp(0, 0.5, wide), lerp(5.4, 2.4, wide), lerp(-1.5, -0.5, wide)], lerp(42, 40, wide));
      K.fx.dof(0.5, 0.22, 2.2);
      const crash = lt > s.tFall - 0.4 && lt < s.tH + 0.8;
      K.fx.mood(0xff2244, 0.55 * pulse(lt, s.tBoss - 0.2, s.tH + 1.2, 0.5));
      // 纵向：塔楼长高，顶到上限
      const grow = eOut(P(lt, s.tV + 0.4, s.tCap + 0.4)), sink = eIn(P(lt, s.tH, s.tH + 1.0));
      const bump = pulse(lt, s.tCap + 0.3, s.tCap + 0.9, 0.15);
      s.big.g.scale.set(1 + grow * 0.15, Math.max(0.01, (1 + grow * 0.45 - bump * 0.03) * (1 - sink)), 1 + grow * 0.15);
      s.big.g.visible = sink < 0.99;
      const fall = eIO(P(lt, s.tFall - 0.3, s.tFall + 0.6));
      s.big.g.rotation.z = fall * 0.16; s.big.hot(crash ? 1 : 0).load(crash ? 0.05 : 0.85); s.big.blink(crash ? 0 : lt);
      s.spark.play(P(lt, s.tFall - 0.3, s.tFall + 1.2));
      K.cam.shake(0.3 * pulse(lt, s.tFall - 0.3, s.tFall + 0.8, 0.15) + 0.12 * bump);
      s.ceil.visible = lt > s.tCap - 0.8 && sink < 0.9; s.ceil.children.forEach((m, i) => { if (i) setGlow(m.material, PAL.red, 2.4 + 2 * bump); });
      s.lceil.g.position.set(-5.2, Y + 10.4, -1.5); s.lceil.show(eOut(P(lt, s.tCap - 0.4, s.tCap + 0.2)) * (1 - sink));
      s.chips.forEach((c, i) => { const t0 = s.tV + 0.6 + i * 0.6; c.g.position.set(2.8 + (i % 2) * 0.6, Y + 3 + i * 1.8 + eOut(P(lt, t0, t0 + 0.5)) * 0.4, 0.6); c.show(pulse(lt, t0, s.tBoss - 0.4, 0.3)); });
      s.down.g.position.set(0, Y + 6.5, 2.5); s.down.show(pulse(lt, s.tFall + 0.3, s.tH + 0.2, 0.3));
      s.early.forEach((b, i) => {
        const sp = s.eSpec[i], arr = sp.t0 + 2.0, z1 = 1.4;
        if (arr > s.tH) { b.show(0); return; }
        if (arr < s.tFall) { go(b, lt, [[sp.t0, [sp.x, Y, 15]], [arr, [sp.x * 0.4, Y, z1]], [arr + 0.35, [sp.x * 0.2, Y, z1 - 1]]], { col: (t) => (t > arr - 0.1 ? C.ok : C.req) }); return; }
        const k = lt - arr; if (k < 0) { go(b, lt, [[sp.t0, [sp.x, Y, 15]], [arr, [sp.x * 0.4, Y, z1]]]); return; }
        b.at(sp.x * 0.4, Y + hop(P(k, 0, 0.5)) * 0.9, z1 + eOut(P(k, 0, 1.2)) * 3.5).face(Math.PI).tint(C.bad, 0.45).squash(k < 0.12 ? 0.7 : 1).show(1 - P(k, 1.3, 1.7));
      });
      // 横向：池子长出来，负载均衡器分发
      const pop = (i) => eBack(P(lt, s.tH + 0.6 + i * 0.25, s.tH + 1.2 + i * 0.25));
      const off1 = lt > s.tDown;
      s.pool.forEach((tw, i) => { const k = pop(i); tw.g.visible = k > 0.02; tw.g.scale.set(1, Math.max(0.01, k), 1); const dead = i === 0 && off1; tw.hot(dead ? 1 : 0).load(dead ? 0.05 : 0.85); tw.blink(dead ? 0 : lt); });
      s.lpool.forEach((l, i) => { l.g.position.set(s.xs[i], Y + 9.2, -4.5); l.show(eOut(P(lt, s.tH + 1.2, s.tH + 1.7))); });
      const lbk = eBack(P(lt, s.tLB - 0.4, s.tLB + 0.4)); s.lb.g.visible = lbk > 0.02; s.lb.g.scale.set(1, Math.max(0.01, lbk), 1);
      s.llb.g.position.set(0, Y + 5.4, 9.5); s.llb.show(eOut(P(lt, s.tLB, s.tLB + 0.5)));
      s.routes.forEach((r, i) => { r.flow(lt).draw(eOut(P(lt, s.tLB + 0.2, s.tLB + 1.0))); r.color(i === 0 && off1 ? PAL.red : PAL.indigo, i === 0 && off1 ? 0.7 : 1.6); });
      s.x1.g.position.set(s.xs[0], Y + 7.6, -4.5); s.x1.show(eOut(P(lt, s.tDown, s.tDown + 0.4)));
      let open = 0;
      s.flow.forEach((b, i) => {
        const sp = s.fSpec[i], x = s.xs[sp.to];
        if (sp.t0 < s.tLB - 0.6) { b.show(0); return; }
        open = Math.max(open, pulse(lt, sp.atLB - 0.2, sp.atLB + 0.6, 0.15));
        go(b, lt, [[sp.t0, [sp.x, Y, 16]], [sp.atLB, [0, Y, 9.9]], [sp.atLB + 0.9, [x * 0.6, Y, 3.5]], [sp.atLB + 1.7, [x, Y, -2.7]]], { col: (t) => (t > sp.atLB ? C.ok : C.req), ei: 0.4 });
      });
      s.lb.open(open * 0.9).lamp(open > 0.4 ? PAL.lime : PAL.indigo);
    },
    hud(s, lt, d, H, K) {
      users(H, lt, d, 1000, 10000, s.tH, s.tLB + 2);
      const o = fadeOut(lt, d);
      const a = pulse(lt, s.tV + 0.2, s.tBoss - 0.3, 0.3);
      H.card(1340, 360, 520, { tag: 'VERTICAL · SCALE UP', title: 'One bigger machine', lines: [['More CPU and RAM: simple', H.COL.ink], ['Hardware limit, still one point', H.COL.mute]], color: H.COL.amber, a, size: 24 });
      const b = eOut(P(lt, s.tH + 0.8, s.tH + 1.4)) * o * (1 - eIn(P(lt, s.tDown - 0.6, s.tDown - 0.2)));
      H.card(1340, 360, 520, { tag: 'HORIZONTAL · SCALE OUT', title: 'Many machines', lines: [['A pool of servers', H.COL.ink], ['Load balancer spreads requests', H.COL.mute]], color: H.COL.cyan, a: b, size: 24 });
    },
  },

  // ───────── 无状态 Web 层 ─────────
  stateless: {
    mood: 'calm', stage: 'Stateless Web Tier',
    build(K) {
      place(K.root, island({ r: 14, seed: 12, tiles: true }), 0, 0, 0);
      const xs = [-6.5, 0, 6.5, 12], TZ = -3.5; // 塔楼后移，避开闸门遮挡
      const ws = xs.map((x, i) => place(K.root, tower({ w: 3, d: 3, h: 5.6, color: TWC[i % 5], seed: 50 + i }), x, Y, TZ));
      const lws = xs.slice(0, 3).map((x, i) => tag(K.root, `#${i + 1}`, TAG.cy, 0.6));
      const lb = place(K.root, gate({ w: 4.6, h: 3.2, color: PAL.indigo }), 0, Y, 8.8);
      const me = place(K.root, bit({ color: C.req, scale: 1.5 }));
      const lme = tag(K.root, 'You', TAG.cy, 0.62);
      const ses = place(K.root, coin(PAL.amber)); ses.g.scale.setScalar(1.3);
      const lses = tag(K.root, 'session · in #1 memory', TAG.amb, 0.6);
      const SP = [-12, 5]; const store = place(K.root, silo({ r: 1.7, h: 3.2, color: PAL.amber }), SP[0], Y, SP[1]);
      const lstore = tag(K.root, 'Shared store · sessions', TAG.amb, 0.7);
      const links = xs.map((x) => { const bm = beam([[x, Y + 3, TZ], [(x + SP[0]) / 2, Y + 6 + Math.abs(x - SP[0]) * 0.15, (SP[1] + TZ) / 2], [SP[0], Y + 3.2, SP[1]]], { color: PAL.amber, r: 0.06, k: 1.5 }); K.root.add(bm.g); return bm; });
      const relog = tag(K.root, '✕ Please sign in again', TAG.red, 0.72);
      const okl = tag(K.root, '✓ Knows you', TAG.ok, 0.7);
      const auto = tag(K.root, '+ Auto add', TAG.ok, 0.66);
      const reqs = crowd(K.root, 5, C.req, 1.0);
      const tLog = K.say('If a login lives', -0.4), tNext = K.say('the next request', -0.2), tMv = K.say('Move sessions into', -0.2), tSL = K.say('the web tier becomes stateless'), tAny = K.say('Traffic rises', -2.4), tUp = K.say('Traffic rises', -0.2), tDn = K.say('It falls', -0.2);
      // [出发时刻, 去几号, 结果] 结果：login 登录 / fail 被要求重登 / ok 认得
      const R = [[tLog, 0, 'login'], [tNext, 1, 'fail'], [tSL - 0.3, 1, 'ok'], [tAny, 2, 'ok'], [tAny + 0.8, 0, 'ok']];
      return { TZ, SP, xs, ws, lws, lb, me, lme, ses, lses, store, lstore, links, relog, okl, auto, reqs, R, tLog, tNext, tMv, tSL, tAny, tUp, tDn };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d)), back = eIO(P(lt, s.tMv - 0.6, s.tMv + 1.2));
      K.cam.set([lerp(2, 5, p), lerp(21, 23, back), lerp(31, 33, back)], [lerp(-1, 0.5, p), 0.8, lerp(2.5, 1.5, back)], 40);
      K.fx.dof(0.52, 0.22, 2.2);
      const sl = lt > s.tMv + 1.2; // 已迁到共享存储
      s.ws.forEach((tw, i) => { tw.blink(lt + i * 0.3); tw.load(0.85); if (i === 3) { const k = eBack(P(lt, s.tUp, s.tUp + 0.6)) * (1 - eIO(P(lt, s.tDn, s.tDn + 0.9))); tw.g.visible = k > 0.02; tw.g.scale.set(1, Math.max(0.01, k), 1); } });
      s.lws.forEach((l, i) => { l.g.position.set(s.xs[i], Y + 8.4, s.TZ); l.show(eOut(P(lt, 0.6, 1.1))); });
      s.me.at(0, Y, 13.5).face(Math.PI).tint(C.req).show(1).squash(1 + 0.04 * Math.sin(lt * 3));
      s.lme.g.position.set(0, Y + 2.2, 13.5); s.lme.show(eOut(P(lt, 0.4, 0.9)));
      // store
      const sk = eBack(P(lt, s.tMv, s.tMv + 0.7)); s.store.g.visible = sk > 0.02; s.store.g.scale.set(1, Math.max(0.01, sk), 1); s.store.fill(0.4);
      s.lstore.g.position.set(s.SP[0], Y + 5, s.SP[1]); s.lstore.show(eOut(P(lt, s.tMv + 0.4, s.tMv + 0.9)));
      s.links.forEach((l, i) => { const vis = i < 3 ? 1 : s.ws[3].g.visible ? s.ws[3].g.scale.y : 0; l.flow(lt).draw(eOut(P(lt, s.tMv + 0.8, s.tMv + 1.6)) * (vis > 0.6 ? 1 : 0)); });
      // session 令牌：登录后出现在 1 号门前 → 迁到共享存储
      const tIn = s.R[0][0] + 2.3, mv = eIO(P(lt, s.tMv + 0.6, s.tMv + 1.6));
      const sp = [lerp(s.xs[0], s.SP[0], mv), lerp(Y + 3.2, Y + 4.4, mv) + hop(mv) * 4, lerp(s.TZ + 2.5, s.SP[1], mv)];
      s.ses.g.position.set(...sp); s.ses.g.rotation.set(0, lt * 2, 0); s.ses.show(eBack(P(lt, tIn, tIn + 0.4)));
      s.lses.g.position.set(sp[0], sp[1] + 1.4, sp[2]); s.lses.show(pulse(lt, tIn + 0.2, s.tMv + 0.4, 0.3));
      // 请求
      let open = 0, failP = null, okP = null;
      s.reqs.forEach((b, i) => {
        const [t0, to, res] = s.R[i], x = s.xs[to], atLB = t0 + 0.9, atW = atLB + 1.3;
        open = Math.max(open, pulse(lt, atLB - 0.2, atLB + 0.6, 0.15));
        const P0 = [0.6, Y, 12.5], P1 = [0, Y, 9.1], P2 = [x * 0.7, Y, 3.4], P3 = [x, Y, s.TZ + 2.9];
        const ks = [[t0, P0], [atLB, P1], [atLB + 0.6, P2], [atW, P3]];
        if (res === 'fail') ks.push([atW + 0.3, P3], [atW + 0.9, [x, Y, 3.6]], [atW + 2.0, [x * 0.5, Y, 6]]);
        else ks.push([atW + 0.4, P3]);
        const col = (t) => (t < atW ? C.req : res === 'fail' ? C.bad : C.ok);
        const pp = go(b, lt, ks, { col, ei: 0.4, sq: res === 'fail' && lt > atW && lt < atW + 0.15 ? 0.7 : 1 });
        if (res === 'fail' && lt > atW) failP = pp || [x, Y, 3.6];
        if (res === 'ok' && lt > atW && i === 2) okP = [x, Y, s.TZ + 2.9];
      });
      s.lb.open(open * 0.9).lamp(open > 0.4 ? PAL.lime : PAL.indigo);
      const tf = s.R[1][0] + 2.2;
      s.relog.g.position.set(s.xs[1], Y + 3.2, 3.6); s.relog.show(pulse(lt, tf, s.tMv + 0.2, 0.3));
      const to2 = s.R[2][0] + 2.2;
      s.okl.g.position.set(s.xs[1], Y + 3.2, 3.2); s.okl.show(pulse(lt, to2, to2 + 2.2, 0.3));
      s.auto.g.position.set(s.xs[3], Y + 8.2, s.TZ); s.auto.set(lt < s.tDn ? '+ Auto add' : '- Auto remove', lt < s.tDn ? '#e6ffd6' : '#ffe7b0'); s.auto.show(pulse(lt, s.tUp + 0.3, s.tDn + 0.9, 0.25));
    },
    hud(s, lt, d, H, K) {
      users(H, lt, d, 10000, 50000, s.tUp - 0.4, s.tUp + 1.6);
      const a = eOut(P(lt, s.tSL - 0.2, s.tSL + 0.4)) * fadeOut(lt, d) * (1 - eIn(P(lt, d - 1.2, d - 0.8)));
      H.card(1340, 330, 520, { tag: 'STATELESS', title: 'State in shared storage', lines: [['Any server serves any request', H.COL.ink], ['So it autoscales with traffic', H.COL.mute]], color: H.COL.amber, a, size: 24 });
    },
  },

  // ───────── 任务二：主从复制 ─────────
  replica: {
    mood: 'calm', stage: 'Mission 2 · Replication',
    build(K) {
      place(K.root, island({ r: 15, seed: 14, tiles: true }), 0, 0, 0);
      const webX = -12, webZ = [-4.5, 0, 4.5];
      const webs = webZ.map((z, i) => place(K.root, tower({ w: 2.6, d: 2.6, h: 4.6, color: TWC[i], seed: 60 + i }), webX, Y, z));
      const M = place(K.root, silo({ r: 1.9, h: 4.2, color: C.db }), 0, Y, -4);
      const lM = tag(K.root, 'Database', TAG.ind, 0.75);
      const lock = lockIcon(); K.root.add(lock); lock.position.set(0, Y + 5.6, -4);
      const lq = tag(K.root, 'All waiting on one row lock', TAG.amb, 0.66);
      const RP = [[8, -8], [10.5, -1.5], [7.5, 5]];
      const R = RP.map(([x, z]) => place(K.root, silo({ r: 1.4, h: 3.2, color: C.req }), x, Y, z));
      const lR = RP.map(() => tag(K.root, 'Replica · reads', TAG.cy, 0.6));
      const rep = RP.map(([x, z]) => { const bm = beam([[0, Y + 3.6, -4], [x * 0.5, Y + 5.4, (z - 4) / 2], [x, Y + 3.0, z]], { color: PAL.indigo, r: 0.06, k: 1.6 }); K.root.add(bm.g); return bm; });
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 3, up: 3, seed: 5 }), 0, Y + 3, -4);
      const crown = mesh(new THREE.ConeGeometry(0.5, 0.8, 5), glowMat(PAL.amber, 2.6)); K.root.add(crown);
      const lnew = tag(K.root, 'Promoted to master', TAG.amb, 0.7);
      const qBits = crowd(K.root, 12);
      const reads = crowd(K.root, 12), writes = crowd(K.root, 5, C.wr);
      const tAdd = K.say("more web servers won't help", -0.4), tMS = K.say('so add replication'), tR = K.say('more replicas share'), tMore = K.say('share the reads'), tDown = K.say('If the master dies'), tPro = K.say('promote a replica', -0.6);
      return { webX, webZ, webs, M, lM, lock, lq, RP, R, lR, rep, boom, crown, lnew, qBits, reads, writes, tAdd, tMS, tR, tMore, tDown, tPro };
    },
    update(s, lt, d, K) {
      const k = eIO(P(lt, s.tMS - 0.6, s.tMS + 1.6));
      K.cam.set([lerp(-4, 0, k), lerp(14, 21, k), lerp(22, 33, k)], [lerp(-3.5, 1, k), lerp(2, 1.5, k), lerp(-2, -1, k)], lerp(38, 40, k));
      K.fx.dof(0.5, 0.24, 2.0);
      // 第三台 Web 冒出来：锁前的队伍只会更长
      s.webs.forEach((w, i) => { const kk = i === 1 ? eBack(P(lt, s.tAdd, s.tAdd + 0.6)) : 1; w.g.visible = kk > 0.02; w.g.scale.set(1, Math.max(0.01, kk), 1); w.blink(lt + i); w.load(0.8); });
      const nQ = lt < s.tAdd + 0.4 ? 6 : Math.min(12, 6 + Math.floor((lt - s.tAdd - 0.4) / 0.25) + 1);
      const qFade = 1 - P(lt, s.tMS + 0.2, s.tMS + 1.0);
      s.qBits.forEach((b, i) => {
        const along = i * 0.95, x = -1.6 - along * 0.8, z = -3 + along * 0.38;
        const vis = i < nQ ? eBack(P(lt, i < 6 ? 0.4 + i * 0.12 : s.tAdd + 0.4 + (i - 6) * 0.25, (i < 6 ? 0.4 + i * 0.12 : s.tAdd + 0.4 + (i - 6) * 0.25) + 0.3)) : 0;
        b.at(x, Y + (i === 0 ? hop((lt * 1.2) % 1) * 0.15 : 0), z).face(Math.atan2(1.6, -0.6)).tint(i === 0 ? C.wr : C.req).squash(1).show(vis * qFade);
      });
      s.lock.visible = lt < s.tMS + 0.8; s.lock.scale.setScalar(Math.max(0.01, eBack(P(lt, 0.6, 1.1)) * (1 - P(lt, s.tMS + 0.2, s.tMS + 0.8)))); s.lock.rotation.y = Math.sin(lt * 2) * 0.3;
      s.lq.g.position.set(-5.2, Y + 2.8, -0.8); s.lq.set(lt < s.tAdd + 0.6 ? 'All waiting on one row lock' : 'More web, longer line', '#ffe7b0'); s.lq.show(pulse(lt, 1.0, s.tMS + 0.4, 0.3));
      // 主库 → 从库
      const dead = lt > s.tDown + 0.3;
      s.M.color(dead ? PAL.red : lt > s.tMS ? PAL.amber : C.db); s.M.fill(dead ? 0.05 : 0.6);
      s.boom.play(P(lt, s.tDown + 0.2, s.tDown + 1.3));
      s.lM.g.position.set(0, Y + 7.0, -4); s.lM.set(dead ? 'Master · down' : lt > s.tMS ? 'Master · writes only' : 'Database', dead ? '#ffd1d6' : lt > s.tMS ? '#ffe7b0' : '#e0e1ff'); s.lM.show(1);
      const promoted = lt > s.tPro;
      s.R.forEach((r, i) => {
        const kk = eBack(P(lt, s.tMS + 0.3 + i * 0.25, s.tMS + 0.9 + i * 0.25)); r.g.visible = kk > 0.02; r.g.scale.set(1, Math.max(0.01, kk), 1);
        r.color(promoted && i === 1 ? PAL.amber : C.req); r.fill(0.55);
        s.lR[i].g.position.set(s.RP[i][0], Y + 5.0, s.RP[i][1]); s.lR[i].set(promoted && i === 1 ? 'New master · writes' : 'Replica · reads', promoted && i === 1 ? '#ffe7b0' : '#cff6ff'); s.lR[i].show(eOut(P(lt, s.tMS + 0.8 + i * 0.2, s.tMS + 1.3 + i * 0.2)));
      });
      s.rep.forEach((r, i) => { r.flow(lt * 1.2).draw(eOut(P(lt, s.tMS + 1.0, s.tMS + 1.8))); r.alpha(dead ? 1 - P(lt, s.tDown + 0.3, s.tDown + 0.8) : 1); });
      const ck = eBack(P(lt, s.tPro, s.tPro + 0.6)); s.crown.visible = ck > 0.02; s.crown.scale.setScalar(Math.max(0.01, ck)); s.crown.position.set(s.RP[1][0], Y + 4.1 + Math.sin(lt * 3) * 0.1, s.RP[1][1]); s.crown.rotation.y = lt;
      s.lnew.g.position.set(s.RP[1][0], Y + 6.6, s.RP[1][1]); s.lnew.show(pulse(lt, s.tPro + 0.4, d - 0.4, 0.3));
      // 读写分流
      s.reads.forEach((b, i) => {
        const t0 = s.tR - 0.4 + i * 0.55, ri = i % 3, z0 = s.webZ[i % 3], [rx, rz] = s.RP[ri];
        go(b, lt, [[t0, [s.webX + 1.8, Y, z0]], [t0 + 1.0, [-4, Y, 3.5 + ri]], [t0 + 2.2, [rx - 1.6, Y, rz + 1.2]]], { col: (t) => (t > t0 + 1.9 ? C.ok : C.req) });
      });
      s.writes.forEach((b, i) => {
        const t0 = s.tR - 0.2 + i * 1.5, toNew = t0 + 1.4 > s.tDown + 0.3;
        const end = toNew ? [s.RP[1][0] - 1.6, Y, s.RP[1][1] + 0.6] : [-1.4, Y, -2.6];
        if (toNew && t0 < s.tPro + 0.2) { b.show(0); return; }
        go(b, lt, [[t0, [s.webX + 1.8, Y, -2]], [t0 + 1.4, toNew ? [-2, Y, 0] : [-1.4, Y, -2.6]], ...(toNew ? [[t0 + 2.6, end]] : [])], { col: C.wr });
      });
    },
    hud(s, lt, d, H, K) {
      users(H, lt, d, 50000, 100000, s.tMS, s.tMore + 1);
      const o = fadeOut(lt, d);
      const a = eOut(P(lt, s.tAdd - 0.2, s.tAdd + 0.4)) * (1 - eIn(P(lt, s.tMS - 0.2, s.tMS + 0.3)));
      H.card(1340, 330, 520, { tag: 'LOCK WAIT', title: 'More web won\'t fix it', lines: [['The lock is in the database', H.COL.ink], ['Find the wait, then add there', H.COL.mute]], color: H.COL.amber, a, size: 23 });
      const b = eOut(P(lt, s.tMore + 3.3, s.tMore + 3.9)) * o;
      H.card(1340, 600, 520, { tag: 'MASTER / SLAVE', title: 'Master writes, replicas read', lines: [['Writes go to the master', H.COL.amber], ['Reads spread over replicas', H.COL.cyan]], color: H.COL.indigo, a: b, size: 24 });
    },
  },

  // ───────── 首领：复制延迟 ─────────
  lag: {
    mood: 'boss', stage: 'Boss · Replication Lag',
    build(K) {
      place(K.root, island({ r: 14, seed: 15, top: 0x4a2f4e }), 0, 0, 0);
      const M = place(K.root, silo({ r: 1.9, h: 4.2, color: PAL.amber }), -7, Y, -3);
      const R = place(K.root, silo({ r: 1.7, h: 3.6, color: C.req }), 7, Y, -3);
      const lM = tag(K.root, 'Master', TAG.amb, 0.7), lR = tag(K.root, 'Replica', TAG.cy, 0.7);
      const vM = tag(K.root, 'name A · v41', { color: '#fff', bg: 'rgba(14,16,44,0.88)', border: PAL.amber }, 0.85, MONO);
      const vR = tag(K.root, 'name A · v41', { color: '#fff', bg: 'rgba(14,16,44,0.88)', border: PAL.cyan }, 0.85, MONO);
      const pipe = beam([[-5, Y + 2.4, -3], [0, Y + 3.6, -3.5], [5, Y + 2.4, -3]], { color: PAL.indigo, r: 0.08, k: 1.4 }); K.root.add(pipe.g);
      const pk = place(K.root, packet(PAL.amber));
      const lpk = tag(K.root, 'v42 replicating…', TAG.amb, 0.6);
      const me = place(K.root, bit({ color: C.req, scale: 1.5 }));
      const see = tag(K.root, 'Sees: A', TAG.red, 0.85);
      const b = [0, 1, 2, 3].map((i) => place(K.root, bit({ color: i === 0 ? C.wr : C.req, scale: 1.05 })));
      const lb = b.map((_, i) => tag(K.root, ['set B', 'read', 'read master', 'need ≥ v42'][i], i === 0 ? TAG.amb : i === 3 ? TAG.amb : TAG.cy, 0.58));
      const wait = place(K.root, ring(1.4, { color: PAL.amber, w: 0.14, k: 2.4 }));
      const tW = K.say('on the master', -1.6), tF = K.say('You refresh', -0.2), tSee = K.say('and you see A', -0.3), tM = K.say('read the master', -1.4), tV = K.say('tag the write with a version', -0.6), tWait = K.say('wait, or', -0.3), tCatch = K.say('or read the master', -0.6);
      return { M, R, lM, lR, vM, vR, pipe, pk, lpk, me, see, b, lb, wait, tW, tF, tSee, tM, tV, tWait, tCatch };
    },
    update(s, lt, d, K) {
      const win = lt > s.tM;
      K.fx.mood(0xff2244, 0.55 * (1 - P(lt, s.tCatch, s.tCatch + 1.5)));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-1, 4, p), lerp(14, 13, p), lerp(31, 29, p)], [2.2, 3.4, -0.5], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      const MP = [-7, -3], RPp = [7, -3], ME = [0, Y, 8.5];
      const arrW = s.tW + 1.6, mNew = lt > arrW;
      s.M.fill(0.6); s.R.fill(0.5); s.M.color(PAL.amber);
      s.lM.g.position.set(-7, Y - 0.2, -0.2); s.lR.g.position.set(7, Y - 0.2, -0.2); s.lM.show(1); s.lR.show(1);
      s.vM.g.position.set(-7, Y + 5.6, -3); s.vM.set(mNew ? 'name B · v42' : 'name A · v41', mNew ? '#ffe7b0' : '#fff'); s.vM.show(1);
      const caught = s.tCatch; // 复制到达从库的时刻
      const rNew = lt > caught;
      s.vR.g.position.set(7, Y + 5.0, -3); s.vR.set(rNew ? 'name B · v42' : 'name A · v41', rNew ? '#e6ffd6' : '#fff'); s.vR.show(1);
      s.R.color(rNew ? PAL.lime : C.req);
      // 复制包：慢慢爬
      const u = P(lt, arrW, caught);
      const pkOn = lt > arrW && lt < caught + 0.1; s.pk.g.visible = pkOn; if (pkOn) { const q = s.pipe.at(eIO(u) * 0.98 + 0.01); s.pk.g.position.set(q.x, q.y + 0.4, q.z); }
      follow(s.lpk, pkOn ? [s.pk.g.position.x, s.pk.g.position.y, s.pk.g.position.z] : null, 1.1, pkOn ? 1 : 0);
      s.pipe.flow(lt * 0.4).draw(1);
      s.me.at(...ME).face(Math.PI).tint(C.req).squash(1).show(1);
      // 四趟请求：写主库 / 读从库（旧）/ 读主库（新）/ 带版本读从库（等追平）
      const gw = [ME[0] - 1, Y, ME[2] - 1.2];
      const tr = [
        [[s.tW, gw], [arrW, [MP[0] + 1.6, Y, MP[1] + 1.8]]],
        [[s.tF, gw], [s.tF + 1.5, [RPp[0] - 1.6, Y, RPp[1] + 1.8]], [s.tF + 1.8, [RPp[0] - 1.6, Y, RPp[1] + 1.8]], [s.tF + 3.2, [1.2, Y, 7.2]]],
        [[s.tM, gw], [s.tM + 1.5, [MP[0] + 1.6, Y, MP[1] + 1.8]], [s.tM + 1.8, [MP[0] + 1.6, Y, MP[1] + 1.8]], [s.tM + 3.2, [-1.2, Y, 7.2]]],
        [[s.tV, gw], [s.tV + 1.5, [RPp[0] - 1.6, Y, RPp[1] + 1.8]], [caught + 0.3, [RPp[0] - 1.6, Y, RPp[1] + 1.8]], [caught + 1.7, [1.4, Y, 7.0]]],
      ];
      const back = [null, s.tF + 1.8, s.tM + 1.8, caught + 0.3];
      tr.forEach((ks, i) => {
        const pp = go(s.b[i], lt, ks, { col: (t) => (i === 0 ? C.wr : back[i] && t > back[i] ? (i === 1 ? C.bad : C.ok) : C.req), ei: 0.4 });
        follow(s.lb[i], pp, 1.7, pp ? 1 - P(lt, ks[ks.length - 1][0] - 0.9, ks[ks.length - 1][0] - 0.6) : 0);
        if (back[i] && lt > back[i]) s.lb[i].set(i === 1 ? 'A (old)' : 'B', i === 1 ? '#ffd1d6' : '#e6ffd6');
        else s.lb[i].set(['set B', 'read', 'read master', 'need ≥ v42'][i], i === 0 || i === 3 ? '#ffe7b0' : '#cff6ff');
      });
      const wk = lt > s.tV + 1.5 && lt < caught + 0.3; s.wait.g.position.set(RPp[0] - 1.6, Y + 0.05, RPp[1] + 1.8); s.wait.show(wk ? 1 + 0.12 * Math.sin(lt * 8) : 0);
      // 用户看到什么
      const seeOld = pulse(lt, s.tF + 3.0, s.tM, 0.25), seeNew1 = pulse(lt, s.tM + 3.0, s.tV + 1.2, 0.25), seeNew2 = eOut(P(lt, caught + 1.6, caught + 1.9));
      s.see.g.position.set(ME[0] - 2.2, ME[1] + 3.0, ME[2]);
      if (seeOld > 0) s.see.set('Sees: A ?!', '#ffd1d6'), (s.see.L.bg = 'rgba(80,10,24,0.88)'), (s.see.L.border = '#ff4d5e'), s.see.show(seeOld);
      else if (seeNew1 + seeNew2 > 0) s.see.set('Sees: B ✓', '#e6ffd6'), (s.see.L.bg = 'rgba(20,60,20,0.88)'), (s.see.L.border = '#9dff6a'), s.see.show(Math.max(seeNew1, seeNew2));
      else s.see.show(0);
      s.me.tint(seeOld > 0.5 ? C.bad : C.req, 0.35);
    },
    hud(s, lt, d, H, K) {
      users(H, lt, d, 100000, 100000, 0, 1);
      const a = eOut(P(lt, s.tM + 0.4, s.tM + 1.0)) * fadeOut(lt, d);
      if (a <= 0) return;
      H.card(1340, 560, 520, { tag: 'READ YOUR WRITES', title: 'Just wrote? Skip old copies', lines: [['Right after a write: master', H.COL.ink], ['Version: replica below v42', H.COL.ink], ['→ wait for it, or read master', H.COL.mute]], color: H.COL.lime, a, size: 23 });
    },
  },

  // ───────── 缓存 ─────────
  cache: {
    mood: 'action', stage: 'Item · Cache',
    build(K) {
      place(K.root, island({ r: 14, seed: 16, tiles: true }), 0, 0, 0);
      const W = place(K.root, tower({ w: 3, d: 3, h: 5.4, color: TWC[0], seed: 70 }), -11, Y, -1);
      const lW = tag(K.root, 'Web', TAG.cy, 0.6);
      const rack = place(K.root, plinth(8.2, 3, PAL.pink), -1, Y, 1);
      const lrack = tag(K.root, 'Cache (memory)', TAG.pink, 0.7);
      const D = place(K.root, silo({ r: 1.9, h: 4.4, color: C.db }), 9, Y, -4);
      const lD = tag(K.root, 'Database', TAG.ind, 0.7);
      const SX = [-4, -2, 0, 2].map((x) => x - 0); // 4 个槽位
      // 缓存项：key, 初始槽位, 出现时刻, 消失时刻（由 build 计算）
      const tHit = K.say('On a hit', -1.6), tMiss = K.say('On a miss', -0.4), tTTL = K.say('Set an expiry time', -0.2), tLRU = K.say('when full', -0.4), tInc = K.say('The cost', -0.2), tRate = K.say('Watch the hit rate', -0.2);
      const missBack = tMiss + 4.2; // 带回数据、回填的时刻
      const items = [
        { key: 'user:7', slot: 0, t0: -1, t1: 1e9 },
        { key: 'user:3', slot: 1, t0: -1, t1: tLRU + 1.2, lru: true },
        { key: 'item:5', slot: 2, t0: -1, t1: 1e9 },
        { key: 'user:9', slot: 3, t0: missBack, t1: 1e9 },
        { key: 'user:4', slot: 1, t0: tLRU + 1.4, t1: 1e9 },
      ];
      const crates = items.map(() => place(K.root, crate(PAL.pink, 1.4, 0.8)));
      const lk = items.map((it) => tag(K.root, it.key, { color: '#ffe0f4', bg: 'rgba(30,10,40,0.82)', font: MONO }, 0.5, MONO));
      const ttl = items.map(() => place(K.root, ring(0.75, { color: PAL.amber, w: 0.1, k: 2.0 })));
      const rq = crowd(K.root, 3, C.req, 1.1);
      const lrq = rq.map(() => tag(K.root, '', { ...TAG.cy, font: MONO }, 0.55, MONO));
      const res = tag(K.root, 'Hit', TAG.ok, 0.66);
      const fill = place(K.root, crate(PAL.pink, 1.4, 0.8)); // 从数据库带回来的数据
      const fill2 = place(K.root, crate(PAL.pink, 1.4, 0.8));
      const evict = tag(K.root, 'Least recent → evict', TAG.amb, 0.6);
      const wr = place(K.root, bit({ color: C.wr, scale: 1.05 }));
      const stale = tag(K.root, 'Cache still old', TAG.amb, 0.6);
      const dbNew = tag(K.root, 'user:7 updated', TAG.amb, 0.6);
      const storm = crowd(K.root, 14, C.req, 0.85);
      return { W, lW, rack, lrack, D, lD, SX, items, crates, lk, ttl, rq, lrq, res, fill, fill2, evict, wr, stale, dbNew, storm, tHit, tMiss, tTTL, tLRU, tInc, tRate, missBack };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 1, p), lerp(14, 15, p), lerp(26, 27, p)], [lerp(-1, 0.5, p), 2.6, lerp(0, -0.5, p)], 38);
      K.fx.dof(0.5, 0.24, 2.0);
      s.W.blink(lt); s.W.load(0.85);
      s.lW.g.position.set(-11, Y + 7.6, -1); s.lW.show(1);
      s.lrack.g.position.set(-1, Y + 0.3, 3.4); s.lrack.show(1);
      s.lD.g.position.set(9, Y + 6.4, -4); s.lD.show(1);
      const slotP = (i) => [s.SX[i] + 0.0, Y + 0.5 + 0.4, 1];
      const lastUse = { 0: s.tHit + 1.4, 2: -5, 3: s.missBack, 1: -9 }; // 示意的最近使用时刻
      // 缓存项
      s.items.forEach((it, i) => {
        const c = s.crates[i], l = s.lk[i], r = s.ttl[i];
        const inK = it.t0 < 0 ? 1 : eBack(P(lt, it.t0, it.t0 + 0.4));
        const ev = it.lru ? P(lt, it.t1 - 0.9, it.t1) : 0;
        if (lt < it.t0 || lt > it.t1) { c.show(0); l.show(0); r.show(0); return; }
        const [x, y, z] = slotP(it.slot);
        c.g.position.set(x - ev * 1.5, y + hop(ev) * 1.2 - ev * ev * 3, z + ev * 3); c.g.rotation.set(ev * 2, 0, ev * 3); c.show(inK * (1 - P(ev, 0.7, 1)));
        const hit = i === 0 ? pulse(lt, s.tHit + 1.2, s.tHit + 2.2, 0.15) : 0;
        c.tint(i === 0 && lt > s.tInc + 1.2 && lt < s.tRate ? PAL.amber : PAL.pink); c.glow(0.5 + hit * 1.5);
        l.g.position.set(x, y + 1.1, z); l.show(inK * (1 - ev));
        // TTL 光圈：随时间缩小
        const ta = eOut(P(lt, s.tTTL, s.tTTL + 0.5)) * (1 - ev);
        r.g.position.set(x, Y + 0.56, z); r.show(ta * (0.55 + 0.45 * (1 - ((lt * 0.12 + i * 0.27) % 1))));
      });
      // 请求：命中 / 未命中 → 数据库 → 回填 / 再一次未命中触发淘汰
      const front = [-1, Y, 3.8], wp = [-9.2, Y, 0], dbp = [7, Y, -2.4];
      const R = [
        { key: 'user:7', ks: [[s.tHit, wp], [s.tHit + 1.2, front], [s.tHit + 1.5, front], [s.tHit + 2.5, wp]], back: s.tHit + 1.4, ok: true },
        { key: 'user:9', ks: [[s.tMiss, wp], [s.tMiss + 1.2, front], [s.tMiss + 1.5, front], [s.tMiss + 2.7, dbp], [s.tMiss + 3.0, dbp], [s.missBack, front], [s.missBack + 0.2, front], [s.missBack + 1.3, wp]], back: s.tMiss + 2.9 },
        { key: 'user:4', ks: [[s.tLRU - 3.0, wp], [s.tLRU - 2.0, front], [s.tLRU - 1.0, dbp], [s.tLRU - 0.8, dbp], [s.tLRU + 1.4, front], [s.tLRU + 1.6, front], [s.tLRU + 2.6, wp]], back: s.tLRU - 0.9 },
      ];
      R.forEach((r, i) => {
        const pp = go(s.rq[i], lt, r.ks, { col: (t) => (t > r.back ? C.ok : C.req), ei: 0.4 });
        follow(s.lrq[i], pp, 1.6, pp ? 1 : 0); s.lrq[i].set(r.key);
      });
      const hitA = pulse(lt, s.tHit + 1.2, s.tHit + 2.6, 0.2), missA = pulse(lt, s.tMiss + 1.3, s.tMiss + 2.6, 0.2);
      s.res.g.position.set(-1, Y + 4.4, 3.8); s.res.set(hitA > 0 ? '✓ Hit' : '✕ Miss → query DB', hitA > 0 ? '#e6ffd6' : '#ffe7b0'); s.res.L.border = hitA > 0 ? '#9dff6a' : '#ffc04d'; s.res.L.bg = hitA > 0 ? 'rgba(20,60,20,0.88)' : 'rgba(40,30,8,0.88)'; s.res.show(Math.max(hitA, missA));
      // 数据随请求回来：未命中那次 → 回填到 3 号槽
      const f1 = P(lt, s.tMiss + 3.0, s.missBack);
      s.fill.g.visible = f1 > 0 && f1 < 1; if (s.fill.g.visible) { const q = keys(f1, [[0, dbp], [1, front]], lin); s.fill.g.position.set(q[0], Y + 2.2 + hop(f1) * 1.5, q[2]); s.fill.g.rotation.set(0, lt * 2, 0); s.fill.show(1); }
      const f2 = P(lt, s.tLRU - 0.8, s.tLRU + 1.4);
      s.fill2.g.visible = f2 > 0 && f2 < 1; if (s.fill2.g.visible) { const q = keys(f2, [[0, dbp], [1, front]], lin); s.fill2.g.position.set(q[0], Y + 2.2 + hop(f2) * 1.5, q[2]); s.fill2.g.rotation.set(0, lt * 2, 0); s.fill2.show(1); }
      s.evict.g.position.set(s.SX[1], Y + 3.0, 1.5); s.evict.show(pulse(lt, s.tLRU - 0.2, s.tLRU + 1.6, 0.25));
      // 不一致：写请求只改了数据库
      const pw = go(s.wr, lt, [[s.tInc - 1.2, [3, Y, 6]], [s.tInc + 0.4, [7.2, Y, -1.8]]], { col: C.wr });
      const inc = pulse(lt, s.tInc + 0.5, s.tRate - 0.2, 0.25);
      s.dbNew.g.position.set(9, Y + 1.0, -0.6); s.dbNew.show(inc);
      s.stale.g.position.set(s.SX[0], Y + 3.0, 1.2); s.stale.show(inc);
      s.D.color(lt > s.tRate + 1.5 ? PAL.red : C.db); s.D.fill(0.55 + 0.4 * P(lt, s.tRate + 1, s.tRate + 4));
      // 命中率下滑：大量未命中直冲数据库
      s.storm.forEach((b, i) => { const t0 = s.tRate + 0.6 + i * 0.28; go(b, lt, [[t0, [-0.5 + (rnd(i) - 0.5) * 2, Y, 3.6]], [t0 + 1.4, [7 + (rnd(i + 3) - 0.5) * 1.6, Y, -2 + (rnd(i + 9) - 0.5) * 1.4]]], { col: C.req, fout: 0.2 }); });
    },
    hud(s, lt, d, H, K) {
      users(H, lt, d, 100000, 200000, s.tHit, s.tMiss + 2);
      const o = fadeOut(lt, d);
      const a = eOut(P(lt, s.tRate, s.tRate + 0.6)) * o;
      if (a <= 0) return;
      const k = eIO(P(lt, s.tRate + 0.6, s.tRate + 2.6));
      const hr = Math.round(lerp(98, 80, k)), miss = Math.round(lerp(200, 2000, k));
      H.card(1340, 560, 520, { tag: 'HIT RATE · 10K READS/S (ILLUS.)', title: `Hit rate ${hr}%`, lines: [[`To database: ${miss.toLocaleString('en-US')} reads/s`, k > 0.9 ? H.COL.red : H.COL.ink], ['18 points lower: 10× DB reads', H.COL.mute]], color: H.COL.pink, a, size: 23 });
      H.statBar(1364, 758, 470, 'Hits', hr / 100, { color: H.COL.pink, a });
    },
  },

  // ───────── CDN + 多数据中心 ─────────
  geo: {
    mood: 'action', stage: 'Items · CDN & Data Centers',
    build(K) {
      const DC = [[-14, -7], [14, -7]];
      DC.forEach(([x, z], i) => place(K.root, island({ r: 6.5, seed: 40 + i, tiles: true }), x, -0.5, z));
      const dcT = DC.map(([x, z], i) => [place(K.root, tower({ w: 2.6, d: 2.6, h: 5.6, color: TWC[i], seed: 80 + i }), x - 2, Y - 0.5, z - 1), place(K.root, tower({ w: 2.4, d: 2.4, h: 4.2, color: TWC[i + 2], seed: 84 + i }), x + 1.2, Y - 0.5, z - 2.6)]);
      const dcS = DC.map(([x, z]) => place(K.root, silo({ r: 1.2, h: 2.8, color: C.db }), x + 2.6, Y - 0.5, z + 1));
      const lDC = DC.map((_, i) => tag(K.root, i ? 'Data center · US-East' : 'Data center · US-West (origin)', TAG.ind, 0.66));
      const UP = [[-17, 11], [17, 11]], EP = [[-8, 9.5], [8, 9.5]];
      UP.forEach(([x, z], i) => place(K.root, island({ r: 3.6, seed: 50 + i, top: 0x3b4f72 }), x, -1.2, z));
      EP.forEach(([x, z], i) => place(K.root, island({ r: 2.6, seed: 55 + i, top: 0x4a3f6e, deco: false }), x, -0.8, z));
      const edge = EP.map(([x, z]) => place(K.root, tank({ r: 0.9, h: 1.8, color: PAL.lime }), x, Y - 0.8, z));
      const lE = EP.map(() => tag(K.root, 'CDN node', TAG.ok, 0.6));
      const file = place(K.root, crate(PAL.lime, 0.8, 0.8)); const fileC = place(K.root, crate(PAL.lime, 0.8, 0.8));
      const lfile = tag(K.root, 'logo.png', { ...TAG.ok, font: MONO }, 0.55, MONO);
      const origin = beam([[-14, Y + 2.5, -4], [-11, Y + 5, 3], [-8, Y + 1.5, 9]], { color: PAL.lime, r: 0.06, k: 1.4 }); K.root.add(origin.g);
      const geodns = place(K.root, signpost(PAL.amber), 0, Y - 1.2, 13);
      place(K.root, island({ r: 2.8, seed: 58, top: 0x3a3f6e, deco: false }), 0, -1.6, 13);
      const lgeo = tag(K.root, 'GeoDNS', TAG.amb, 0.72);
      const rL = beam([[-17, Y - 0.6, 10], [-16, Y + 3, 2], [-14, Y + 0.5, -3]], { color: PAL.cyan, r: 0.08, k: 1.6 });
      const rR = beam([[17, Y - 0.6, 10], [16, Y + 3, 2], [14, Y + 0.5, -3]], { color: PAL.cyan, r: 0.08, k: 1.6 });
      const rX = beam([[-17, Y - 0.6, 10], [-4, Y + 8, 4], [10, Y + 3, -2], [14, Y + 0.5, -3]], { color: PAL.amber, r: 0.08, k: 1.8 });
      const sync = beam([[-11, Y + 1, -6], [0, Y + 4, -9], [11, Y + 1, -6]], { color: PAL.indigo, r: 0.07, k: 1.6 });
      for (const b of [rL, rR, rX, sync]) K.root.add(b.g);
      const lsync = tag(K.root, 'Data replication', TAG.ind, 0.6);
      const down = tag(K.root, '✕ Failed', TAG.red, 0.8);
      const boom = place(K.root, burst({ color: PAL.red, n: 30, spread: 4, up: 3, seed: 7 }), -14, Y + 3, -7);
      const u1 = place(K.root, bit({ color: C.req, scale: 1.15 })), u2 = place(K.root, bit({ color: C.req, scale: 1.15 }));
      const lu = tag(K.root, '', TAG.ok, 0.58);
      const crowdL = crowd(K.root, 8), crowdR = crowd(K.root, 8);
      const tCDN = K.say('to a CDN', -0.4), tNear = K.say('Users fetch from the nearest node'), tMissC = K.say("If it's missing", -0.2), tCache = K.say('from the origin and caches it'), tDC = K.say('The service can also', -0.4), tGeo = K.say('GeoDNS sends users'), tFail = K.say('If one fails', -0.2), tSw = K.say('traffic switches to another', -0.3);
      return { DC, dcT, dcS, lDC, UP, EP, edge, lE, file, fileC, lfile, origin, geodns, lgeo, rL, rR, rX, sync, lsync, down, boom, u1, u2, lu, crowdL, crowdR, tCDN, tNear, tMissC, tCache, tDC, tGeo, tFail, tSw };
    },
    update(s, lt, d, K) {
      const w = eIO(P(lt, s.tDC - 0.4, s.tDC + 1.8));
      K.cam.set([lerp(-5, 0, w), lerp(13, 24, w), lerp(31, 38, w)], [lerp(-12, 0, w), lerp(0.5, -1, w), lerp(3, 0.5, w)], lerp(40, 40, w));
      K.fx.dof(0.5, lerp(0.22, 0.3, w), 2.0);
      const dead = lt > s.tFail + 0.2;
      s.dcT.forEach((ts, i) => ts.forEach((t) => { t.hot(i === 0 && dead ? 1 : 0).load(i === 0 && dead ? 0.05 : 0.85); t.blink(i === 0 && dead ? 0 : lt); }));
      s.dcS.forEach((sl, i) => { sl.color(i === 0 && dead ? PAL.red : C.db); sl.fill(0.55); });
      s.boom.play(P(lt, s.tFail + 0.1, s.tFail + 1.2));
      s.lDC.forEach((l, i) => { l.g.position.set(s.DC[i][0], Y + 7.2, s.DC[i][1]); l.show(1); });
      s.down.g.position.set(s.DC[0][0], Y + 8.8, s.DC[0][1]); s.down.show(eOut(P(lt, s.tFail + 0.3, s.tFail + 0.7)));
      s.lE.forEach((l, i) => { l.g.position.set(s.EP[i][0], Y + 2.0, s.EP[i][1]); l.show(eOut(P(lt, s.tCDN, s.tCDN + 0.5))); });
      s.edge.forEach((e, i) => e.color(PAL.lime));
      // CDN：第一位用户未命中 → 节点回源 → 缓存；第二位直接命中
      const E = [s.EP[0][0] - 1.4, Y - 0.8, s.EP[0][1] + 0.6], U = [s.UP[0][0] + 1.2, Y - 1.2, s.UP[0][1]];
      const t1 = s.tNear - 0.6, tBack = s.tCache + 0.3, t2 = s.tCache + 1.0;
      const p1 = go(s.u1, lt, [[t1, U], [t1 + 1.4, E], [tBack, E], [tBack + 1.4, U], [tBack + 1.6, U]], { col: (t) => (t > tBack ? C.ok : C.req) });
      const p2 = go(s.u2, lt, [[t2, [U[0], U[1], U[2] + 1.2]], [t2 + 1.2, [E[0], E[1], E[2] + 0.8]], [t2 + 1.5, [E[0], E[1], E[2] + 0.8]], [t2 + 2.7, [U[0], U[1], U[2] + 1.2]]], { col: (t) => (t > t2 + 1.4 ? C.ok : C.req) });
      s.origin.flow(lt).draw(eOut(P(lt, s.tMissC, s.tMissC + 0.6)) * (1 - P(lt, s.tDC, s.tDC + 0.5)));
      const ff = P(lt, s.tMissC + 0.6, s.tCache);
      s.file.g.visible = ff > 0 && ff < 1; if (s.file.g.visible) { const q = s.origin.at(ff); s.file.g.position.set(q.x, q.y + 0.6, q.z); s.file.g.rotation.y = lt * 2; s.file.show(1); }
      const cached = lt > s.tCache;
      s.fileC.g.position.set(s.EP[0][0], Y - 0.8 + 2.4 + Math.sin(lt * 2) * 0.1, s.EP[0][1]); s.fileC.g.rotation.y = lt; s.fileC.show(cached ? eBack(P(lt, s.tCache, s.tCache + 0.4)) * (1 - P(lt, s.tDC + 0.5, s.tDC + 1)) : 0); s.fileC.glow(1 + pulse(lt, t2 + 1.1, t2 + 1.7, 0.1));
      { const fp = s.file.g.visible ? s.file.g.position : s.fileC.g.visible ? s.fileC.g.position : null; follow(s.lfile, fp ? [fp.x, fp.y, fp.z] : null, 1.0, fp ? 1 : 0); }
      const la = lt < s.tCache ? pulse(lt, s.tMissC, s.tCache + 0.2, 0.2) : pulse(lt, t2 + 1.2, s.tDC + 0.4, 0.2);
      s.lu.g.position.set(s.EP[0][0], Y + 3.3, s.EP[0][1]); s.lu.set(lt < s.tCache ? 'Missing → fetch origin' : '✓ Hit, served', lt < s.tCache ? '#ffe7b0' : '#e6ffd6'); s.lu.L.border = lt < s.tCache ? '#ffc04d' : '#9dff6a'; s.lu.show(la);
      // 多数据中心：GeoDNS 就近分流，故障时切换
      const geoOn = eOut(P(lt, s.tGeo - 0.2, s.tGeo + 0.8));
      setGlow(s.geodns.board.material, PAL.amber, 0.8 + 1.0 * geoOn);
      s.lgeo.g.position.set(0, Y + 1.6, 13); s.lgeo.show(eOut(P(lt, s.tDC + 0.6, s.tDC + 1.2)));
      s.rL.flow(lt).draw(geoOn); s.rL.color(dead ? PAL.red : PAL.cyan, dead ? 0.6 : 1.6); s.rL.alpha(dead ? 1 - P(lt, s.tSw, s.tSw + 0.6) : 1);
      s.rR.flow(lt).draw(geoOn);
      s.rX.flow(lt).draw(eOut(P(lt, s.tSw, s.tSw + 1.0)));
      s.sync.flow(lt * 0.6).draw(eOut(P(lt, s.tDC + 1.2, s.tDC + 2.2))); s.sync.alpha(dead ? 0.35 : 1);
      s.lsync.g.position.set(0, Y + 5.6, -9); s.lsync.show(eOut(P(lt, s.tDC + 1.6, s.tDC + 2.2)));
      const run = (arr, bm, alt, side) => arr.forEach((b, i) => {
        const per = 3.2, t0 = s.tGeo + 0.3 + i * 0.5, ph = (lt - t0) / per;
        if (lt < t0) { b.show(0); return; }
        const cyc = Math.floor(ph), u = ph - cyc, tStart = t0 + cyc * per, useAlt = side === 0 && tStart > s.tSw + 0.4;
        if (side === 0 && !useAlt && tStart + per * 0.6 > s.tFail + 0.2 && tStart < s.tSw + 0.4) { b.show(0); return; }
        const q = (useAlt ? alt : bm).at(u);
        b.at(q.x, q.y + 0.2, q.z).face(0).tint(C.req, 0.35).squash(1).show(Math.min(eBack(P(u, 0, 0.1)), 1 - P(u, 0.85, 1)) * 0.95);
      });
      run(s.crowdL, s.rL, s.rX, 0); run(s.crowdR, s.rR, s.rR, 1);
    },
    hud(s, lt, d, H, K) {
      users(H, lt, d, 200000, 500000, s.tDC, s.tGeo + 1.5);
      const a = pulse(lt, s.tCDN + 3.6 + 0.2, s.tDC - 0.2, 0.3);
      H.card(1340, 330, 520, { tag: 'CDN', title: 'Static files nearby', lines: [['Images · CSS · JavaScript', H.COL.ink], ['On update, invalidate old copy', H.COL.mute]], color: H.COL.lime, a, size: 23 });
    },
  },

  // ───────── 消息队列 ─────────
  queue: {
    mood: 'action', stage: 'Item · Message Queue',
    build(K) {
      place(K.root, island({ r: 14, seed: 18, tiles: true }), 0, 0, 0);
      const Pt = place(K.root, tower({ w: 3, d: 3, h: 5.6, color: TWC[1], seed: 90 }), -11, Y, -1);
      const lP = tag(K.root, 'Producer · web', TAG.cy, 0.62);
      const belt = mesh(new RoundedBoxGeometry(12.4, 0.4, 2.2, 3, 0.15), mat(0x24264d, { rough: 0.5, clearcoat: 0.6 })); belt.position.set(-1.2, Y + 0.2, 1); K.root.add(belt);
      const stripes = new THREE.Group(); K.root.add(stripes);
      for (let k = 0; k < 16; k++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 2.0), glowMat(PAL.amber, 0.9)); st.position.set(0, Y + 0.42, 1); stripes.add(st); }
      const lQ = tag(K.root, 'Message queue', TAG.amb, 0.66);
      const CW = [[9, -3.4], [9, 3.6]];
      const cons = CW.map(([x, z], i) => place(K.root, tower({ w: 2.6, d: 2.6, h: 3.8, color: TWC[3 + i], seed: 95 + i }), x, Y, z));
      const lC = CW.map(() => tag(K.root, 'Consumer', TAG.ind, 0.6));
      const ledger = tag(K.root, 'Done: —', { color: '#e0e1ff', bg: 'rgba(14,16,44,0.88)', border: PAL.indigo, font: MONO }, 0.6, MONO);
      // 排队模拟（确定性）：到达时刻 → 出队时刻（消费者匀速，每 0.9 秒取一条）
      const tStart = K.say('Producers put messages', -0.4), tPeak = K.say('In a spike', -0.6), tDup = K.say('may arrive twice', -1.8), T = 0.95;
      const arr = []; for (let i = 0; i < 4; i++) arr.push(tStart + i * 1.4); for (let i = 0; i < 9; i++) arr.push(tPeak + i * 0.28);
      const sim = []; let next = tStart + 1.6;
      for (const a of arr) { const exit = Math.max(next, a + 1.4); next = exit + T; sim.push({ a, exit }); }
      sim.forEach((m, i) => { m.cw = i % 2; m.name = i === 5 ? 'E7' : ''; });
      const dupT = Math.max(tDup, sim[5].exit + 1.5);
      const msgs = sim.map(() => place(K.root, crate(PAL.amber, 0.9, 0.9)));
      const lm = tag(K.root, 'E7', { ...TAG.amb, font: MONO }, 0.55, MONO);
      const dup = place(K.root, crate(PAL.amber, 0.9, 0.9));
      const ldup = tag(K.root, 'E7', { ...TAG.amb, font: MONO }, 0.55, MONO);
      const skip = tag(K.root, 'E7 done · skip', TAG.ok, 0.62);
      const puff = place(K.root, burst({ color: PAL.indigo, n: 16, spread: 1.4, up: 1.5, size: 0.12 }), 0, 0, 0);
      const backlog = tag(K.root, '', { ...TAG.amb, font: MONO }, 0.62, MONO);
      return { Pt, lP, stripes, lQ, CW, cons, lC, ledger, sim, msgs, lm, dup, ldup, skip, puff, backlog, tStart, tPeak, tDup, dupT, T };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-2, 2, p), lerp(15, 16, p), lerp(29, 30, p)], [lerp(-0.5, 0.5, p), 1.6, 0.5], 40);
      K.fx.dof(0.5, 0.24, 2.0);
      s.stripes.children.forEach((st, k) => { st.position.x = -7.2 + ((k * 0.78 + lt * 1.0) % 12.2); });
      s.lP.g.position.set(-11, Y + 7.8, -1); s.lP.show(1);
      s.lQ.g.position.set(-1.2, Y - 0.1, 3.4); s.lQ.show(1);
      s.lC.forEach((l, i) => { l.g.position.set(s.CW[i][0], Y + 5.8, s.CW[i][1]); l.show(1); });
      // 生产者在高峰时也不被拖住（窗口常亮）；消费者按自己的节奏亮灯
      s.Pt.load(0.85); s.Pt.blink(lt);
      const slotX = (q) => 4.4 - q * 1.05;
      let inQ = 0, busy = [0, 0];
      s.sim.forEach((m, i) => {
        const c = s.msgs[i];
        if (lt < m.a - 0.5) { c.show(0); return; }
        const q0 = s.sim.filter((o, j) => j < i && o.exit > m.a).length; // 到达时前面还有几条
        if (lt < m.a) { const k = P(lt, m.a - 0.5, m.a); c.g.position.set(lerp(-9.4, slotX(Math.min(q0, 10)), k), Y + 3.4 + hop(k) * 1.4 - k * 2.5, 1); c.g.rotation.set(0, k * 3, 0); c.show(1); c.glow(0.6); return; }
        if (lt < m.exit) {
          let q = 0; for (let j = 0; j < i; j++) { const o = s.sim[j]; q += 1 - eIO(P(lt, o.exit, o.exit + 0.4)); }
          c.g.position.set(slotX(q), Y + 0.9, 1); c.g.rotation.set(0, 0, 0); c.show(1); c.glow(0.5); inQ++; return;
        }
        const k = P(lt, m.exit, m.exit + 1.1), [cx, cz] = s.CW[m.cw];
        busy[m.cw] = Math.max(busy[m.cw], pulse(lt, m.exit + 0.8, m.exit + 1.8, 0.2));
        c.g.position.set(lerp(slotX(0), cx - 1.6, eIO(k)), Y + 0.9 + hop(k) * 1.2, lerp(1, cz, eIO(k))); c.show(1 - P(k, 0.85, 1)); c.glow(0.5);
      });
      s.cons.forEach((c, i) => { c.load(0.4 + 0.6 * busy[i]); c.blink(lt + i); });
      const e7 = s.sim[5];
      const pE = s.msgs[5].g.visible ? [s.msgs[5].g.position.x, s.msgs[5].g.position.y, s.msgs[5].g.position.z] : null;
      follow(s.lm, pE, 1.0, pE && lt < e7.exit + 1.0 ? 1 : 0);
      const done = s.sim.filter((m) => lt > m.exit + 1.1).length, e7done = lt > e7.exit + 1.1;
      s.ledger.g.position.set(9, Y - 0.2, 7.6); s.ledger.set(e7done ? 'Done: … E7 ✓' : 'Done: …', e7done ? '#e6ffd6' : '#e0e1ff'); s.ledger.show(eOut(P(lt, s.tStart + 2, s.tStart + 2.6)));
      s.backlog.g.position.set(1.0, Y + 3.4, 1); s.backlog.set(`Backlog ${inQ}`, inQ >= 5 ? '#ffe7b0' : '#cff6ff'); s.backlog.show(pulse(lt, s.tPeak + 0.8, s.tDup - 0.2, 0.3));
      // 重复投递的 E7：消费者查表 → 跳过
      const td = s.dupT, kd = P(lt, td, td + 2.2), cz = s.CW[1][1], cx = s.CW[1][0];
      const dvis = lt > td && lt < td + 3.2;
      if (dvis) { const q = keys(kd, [[0, [-9.4, Y + 3.4, 1]], [0.4, [slotX(0), Y + 0.9, 1]], [1, [cx - 1.8, Y + 0.9, cz]]], lin); s.dup.g.position.set(q[0], q[1] + (kd > 0.4 ? hop(P(kd, 0.4, 1)) * 1.2 : 0), q[2]); s.dup.show(1 - P(lt, td + 2.4, td + 2.8)); s.dup.glow(0.5); s.dup.tint(lt > td + 2.3 ? PAL.indigo : PAL.amber); }
      else s.dup.show(0);
      follow(s.ldup, dvis ? [s.dup.g.position.x, s.dup.g.position.y, s.dup.g.position.z] : null, 1.0, dvis ? 1 - P(lt, td + 2.4, td + 2.8) : 0);
      s.puff.at(cx - 1.8, Y + 1, cz).play(P(lt, td + 2.4, td + 3.3));
      s.skip.g.position.set(cx - 1.8, Y + 3.4, cz); s.skip.show(pulse(lt, td + 2.3, d - 0.3, 0.3));
    },
    hud(s, lt, d, H, K) {
      users(H, lt, d, 500000, 500000, 0, 1);
      const a = eOut(P(lt, s.dupT + 0.2, s.dupT + 0.8)) * fadeOut(lt, d);
      if (a > 0) H.card(560, 640, 520, { tag: 'IDEMPOTENT', title: 'Many arrivals, one effect', lines: [['Dedupe by event ID: skip done', H.COL.ink]], color: H.COL.indigo, a, size: 23 });
    },
  },

  // ───────── 任务三：分片 ─────────
  shard: {
    mood: 'calm', stage: 'Mission 3 · Sharding',
    build(K) {
      place(K.root, island({ r: 15, seed: 22, tiles: true }), 0, 0, 0);
      const big = place(K.root, silo({ r: 2.6, h: 5.2, color: C.db }), 0, Y, -2);
      const lbig = tag(K.root, 'One DB · too full', TAG.red, 0.72);
      const SX = [-9, -3, 3, 9];
      const sh = SX.map((x) => place(K.root, silo({ r: 1.5, h: 3.4, color: C.db }), x, Y, -2));
      const lsh = SX.map((_, i) => tag(K.root, `Shard ${i}`, TAG.ind, 0.62));
      const router = place(K.root, gate({ w: 4.4, h: 2.6, color: PAL.indigo, bars: 3 }), 0, Y, 8);
      const lr = tag(K.root, 'user_id % 4', { ...TAG.ind, font: MONO }, 0.7, MONO);
      const ids = [25, 12, 7, 34, 41, 80, 58, 63];
      const recs = ids.map(() => place(K.root, crate(PAL.cyan, 1.0, 0.8)));
      const lids = ids.map((id) => tag(K.root, `${id}`, { color: '#cff6ff', bg: 'rgba(14,16,44,0.82)', font: MONO }, 0.55, MONO));
      const join = beam([[-9, Y + 3.6, -2], [-3, Y + 7.5, -3], [3, Y + 7.5, -3], [9, Y + 3.6, -2]], { color: PAL.red, r: 0.07, k: 1.6 }); K.root.add(join.g);
      const ljoin = tag(K.root, 'Cross-shard JOIN ✕', TAG.red, 0.66);
      const split = place(K.root, burst({ color: PAL.indigo, n: 30, spread: 5, up: 3, seed: 11 }), 0, Y + 3, -2);
      const tCap = K.say('can only scale up so far', -0.4), tSp = K.say('so shard it', -0.3), tKey = K.say('Pick a shard key'), tSame = K.say('Each shard has the same schema'), tEven = K.say('The key should spread data evenly'), tJoin = K.say('cross-shard joins', -0.3), tDen = K.say('so we denormalize', -0.3);
      return { big, lbig, SX, sh, lsh, router, lr, ids, recs, lids, join, ljoin, split, tCap, tSp, tKey, tSame, tEven, tJoin, tDen };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-3, 3, p), lerp(22, 23, p), lerp(27, 29, p)], [0, 0.6, lerp(0, 0.5, p)], 40);
      K.fx.dof(0.5, 0.24, 2.0);
      const gone = eIn(P(lt, s.tSp, s.tSp + 0.6));
      s.big.g.visible = gone < 0.99; s.big.g.scale.set(1 + 0.04 * Math.sin(lt * 10) * (1 - gone), Math.max(0.01, 1 - gone), 1 + 0.04 * Math.sin(lt * 10) * (1 - gone));
      s.big.fill(1); s.big.color(Math.sin(lt * 6) > 0 ? PAL.red : C.db);
      s.lbig.g.position.set(0, Y + 7.2, -2); s.lbig.set(lt < s.tCap ? 'One DB · too full' : 'Scale-up has a limit', '#ffd1d6'); s.lbig.show(eOut(P(lt, 0.4, 0.9)) * (1 - gone));
      s.split.play(P(lt, s.tSp + 0.2, s.tSp + 1.4));
      const cnt = [0, 0, 0, 0];
      s.recs.forEach((c, i) => {
        const id = s.ids[i], to = id % 4, t0 = s.tKey + 0.2 + i * 0.55, tA = t0 + 1.2, tB = tA + 1.2;
        const l = s.lids[i];
        if (lt < t0) { c.show(0); l.show(0); return; }
        let q;
        if (lt < tA) q = keys(lt, [[t0, [(rnd(i) - 0.5) * 3, Y + 0.6, 16]], [tA, [0, Y + 0.6, 8.6]]], lin);
        else q = keys(lt, arcK(tA, tB, [0, Y + 0.6, 8.6], [s.SX[to], Y + 3.6, -2], 3), lin);
        const inS = lt > tB; if (inS) cnt[to]++;
        c.g.position.set(...q); c.g.rotation.set(0, lt * 1.5 + i, 0); c.show(eBack(P(lt, t0, t0 + 0.3)) * (1 - P(lt, tB - 0.2, tB))); c.glow(0.6);
        l.g.position.set(q[0], q[1] + 1.0, q[2]); l.set(lt > tA ? `${id} → ${to}` : `${id}`); l.show(lt < tB ? 1 : 0);
      });
      s.sh.forEach((x, i) => { const k = eBack(P(lt, s.tSp + 0.3 + i * 0.15, s.tSp + 0.9 + i * 0.15)); x.g.visible = k > 0.02; x.g.scale.set(1, Math.max(0.01, k), 1); x.fill(0.15 + cnt[i] * 0.2); x.color(C.db); });
      s.lsh.forEach((l, i) => { l.g.position.set(s.SX[i], Y + 5.2, -2); l.show(eOut(P(lt, s.tSp + 0.9, s.tSp + 1.4))); });
      const rk = eBack(P(lt, s.tKey - 0.4, s.tKey + 0.3)); s.router.g.visible = rk > 0.02; s.router.g.scale.set(1, Math.max(0.01, rk), 1);
      s.router.open(0.9 * Math.max(0, ...s.ids.map((_, i) => pulse(lt, s.tKey + 1.2 + i * 0.55, s.tKey + 1.8 + i * 0.55, 0.12)))).lamp(PAL.lime);
      s.lr.g.position.set(0, Y + 5.0, 8); s.lr.show(eOut(P(lt, s.tKey + 0.2, s.tKey + 0.7)));
      s.join.flow(lt).draw(eOut(P(lt, s.tJoin, s.tJoin + 0.6))); s.join.alpha(1 - P(lt, d - 0.8, d - 0.3));
      s.ljoin.g.position.set(0, Y + 8.6, -3); s.ljoin.set(lt > s.tDen ? 'Cross-shard JOIN → denormalize' : 'Cross-shard JOIN ✕', lt > s.tDen ? '#ffe7b0' : '#ffd1d6'); s.ljoin.L.border = lt > s.tDen ? '#ffc04d' : '#ff4d5e'; s.ljoin.show(eOut(P(lt, s.tJoin + 0.3, s.tJoin + 0.8)));
    },
    hud(s, lt, d, H, K) {
      users(H, lt, d, 500000, 800000, s.tSp, s.tSame);
      const o = fadeOut(lt, d);
      const a = eOut(P(lt, s.tKey + 0.6, s.tKey + 1.2)) * o * (1 - eIn(P(lt, s.tEven - 0.6, s.tEven - 0.2)));
      H.card(1340, 600, 520, { tag: 'SHARD KEY', title: 'Route by user_id', lines: [['user_id % 4 → shard (illus.)', H.COL.ink], ['Same schema, own part only', H.COL.mute]], color: H.COL.indigo, a, size: 23 });
      const b = eOut(P(lt, s.tEven, s.tEven + 0.6)) * o;
      H.card(1340, 560, 520, { tag: 'CHALLENGES', title: 'New problems', lines: [['Resharding: data must move', H.COL.ink], ['Celebrity: one shard melts', H.COL.ink], ['Cross-shard JOIN → denormalize', H.COL.ink]], color: H.COL.amber, a: b, size: 23 });
    },
  },

  // ───────── 最终首领：名人热点 ─────────
  celeb: {
    mood: 'boss', stage: 'Final Boss · Celebrity Hotspot',
    build(K) {
      place(K.root, island({ r: 18, seed: 24, top: 0x4a2f4e, tiles: true }), 0, 0, 0);
      const SX = [-9, -3, 3, 9, -15, 15];
      const sh = SX.map((x) => place(K.root, silo({ r: 1.5, h: 3.4, color: C.db }), x, Y, -1));
      const lsh = SX.map((_, i) => tag(K.root, `Shard ${i}`, TAG.ind, 0.6));
      const router = place(K.root, gate({ w: 4.4, h: 2.6, color: PAL.indigo, bars: 3 }), 0, Y, 9);
      const star = place(K.root, bit({ color: PAL.amber, scale: 2.2 }));
      const crown = mesh(new THREE.ConeGeometry(0.3, 0.45, 5), glowMat(PAL.amber, 2.6)); star.g.children[0].add(crown); crown.position.y = 1.15;
      const lstar = tag(K.root, 'Celebrity · user_id 42', TAG.amb, 0.7);
      const fans = crowd(K.root, 30, C.req, 0.85);
      const hot = tag(K.root, 'Overloaded!', TAG.red, 0.8);
      const same = tag(K.root, 'Same user_id → same shard', TAG.red, 0.62);
      const ded = place(K.root, silo({ r: 1.8, h: 3.8, color: PAL.amber }), 5.2, Y, 6.8);
      const lded = tag(K.root, 'Dedicated shard', TAG.amb, 0.68);
      const CX = [-12, -8.5, -5];
      const caches = CX.map((x) => place(K.root, silo({ r: 1.0, h: 2.2, color: PAL.pink, layers: 2 }), x, Y, 4.2));
      const lca = tag(K.root, 'Caches share reads', TAG.pink, 0.64);
      const move = place(K.root, crate(PAL.amber, 1.1, 1.1));
      const boom = place(K.root, burst({ color: PAL.red, n: 24, spread: 2.5, up: 3, seed: 13 }), 3, Y + 3.5, -1);
      // 名人 → 请求流 → 数据所在分片的连线（先指 2 号分片，反击后改指专用分片）
      const SA = [-6.5, Y + 2.0, 10], GA = [0, Y + 2.9, 9.2];
      const toS2 = beam([SA, [-3, Y + 2.6, 10.4], GA, [2, Y + 3.8, 4], [3, Y + 3.9, -1]], { color: PAL.amber, r: 0.08, k: 1.8 }); K.root.add(toS2.g);
      const toDed = beam([SA, [-3, Y + 2.6, 10.4], GA, [3.2, Y + 3.6, 8.4], [5.2, Y + 4.1, 6.8]], { color: PAL.amber, r: 0.08, k: 1.8 }); K.root.add(toDed.g);
      const lreq = tag(K.root, 'All reads: user_id 42', TAG.amb, 0.6);
      const tHot = K.say('lands on one shard', -0.6), tAdd = K.say("More shards won't help", -0.3), tDed = K.say('give the celebrity a dedicated shard', -0.3), tCa = K.say('spread the reads across several caches', -0.6), tCalm = K.say('The shard calms down', -0.3);
      return { toS2, toDed, lreq, SX, sh, lsh, router, star, lstar, fans, hot, same, ded, lded, CX, caches, lca, move, boom, tHot, tAdd, tDed, tCa, tCalm };
    },
    update(s, lt, d, K) {
      const fixed = lt > s.tCa + 0.4;
      K.fx.mood(0xff2244, 0.55 * (1 - P(lt, s.tCalm, s.tCalm + 1.5)));
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(-4, 3, p), lerp(25, 27, p), lerp(28, 30, p)], [0, 0, lerp(-1.5, -3, p)], 42);
      K.fx.dof(0.5, 0.28, 1.8);
      const over = pulse(lt, s.tHot, s.tCa + 1.0, 0.5);
      K.cam.shake(0.18 * pulse(lt, s.tHot + 0.4, s.tHot + 1.6, 0.2));
      s.sh.forEach((x, i) => {
        const k = i < 4 ? 1 : eBack(P(lt, s.tAdd + (i - 4) * 0.3, s.tAdd + 0.6 + (i - 4) * 0.3)); x.g.visible = k > 0.02; x.g.scale.set(1, Math.max(0.01, k), 1);
        const h = i === 2 ? over : 0; x.fill(i === 2 ? 0.3 + 0.7 * over : 0.25); x.color(h > 0.4 && Math.sin(lt * 12) > -0.3 ? PAL.red : C.db);
        x.g.position.x = s.SX[i] + (i === 2 ? Math.sin(lt * 37) * 0.06 * over : 0);
        s.lsh[i].g.position.set(s.SX[i], Y + 5.1, -1); s.lsh[i].show(i < 4 ? 1 : eOut(P(lt, s.tAdd + 0.6, s.tAdd + 1.1)));
      });
      s.boom.play(((lt - s.tHot) % 1.4) / 1.4 * (lt > s.tHot && lt < s.tCa ? 1 : 0));
      s.hot.g.position.set(3, Y + 6.6, -1); s.hot.show(pulse(lt, s.tHot + 0.6, s.tCa + 0.6, 0.3));
      s.same.g.position.set(3, Y + 8.2, -1); s.same.show(pulse(lt, s.tAdd + 0.9, s.tDed, 0.3));
      s.star.at(-6.5, Y, 10).face(0.4).tint(PAL.amber, 0.5).squash(1 + 0.05 * Math.sin(lt * 4)).show(1);
      s.lstar.g.position.set(-7.5, Y + 3.6, 10); s.lstar.show(eOut(P(lt, 0.6, 1.1)));
      const swap = P(lt, s.tDed + 1.5, s.tDed + 2.1);
      s.toS2.flow(lt).draw(eOut(P(lt, 1.2, 2.6))).alpha(1 - swap).color(lt > s.tHot ? PAL.red : PAL.amber, 1.8);
      s.toDed.flow(lt).draw(eOut(P(lt, s.tDed + 1.5, s.tDed + 2.3))).alpha(swap);
      const rp = (swap < 0.5 ? s.toS2 : s.toDed).at(0.32);
      s.lreq.g.position.set(rp.x + 1.6, rp.y + 1.3, rp.z); s.lreq.show(pulse(lt, 2.0, s.tHot + 1.2, 0.3));
      // 专用分片 + 缓存
      const dk = eBack(P(lt, s.tDed, s.tDed + 0.6)); s.ded.g.visible = dk > 0.02; s.ded.g.scale.set(1, Math.max(0.01, dk), 1); s.ded.fill(0.6);
      s.lded.g.position.set(4.6, Y + 5.6, 6.8); s.lded.show(eOut(P(lt, s.tDed + 0.4, s.tDed + 0.9)));
      const mk = P(lt, s.tDed + 0.5, s.tDed + 1.7); s.move.g.visible = mk > 0 && mk < 1; if (s.move.g.visible) { const q = keys(mk, arcK(0, 1, [3, Y + 3.6, -1], [5.2, Y + 4.2, 6.8], 4), lin); s.move.g.position.set(...q); s.move.g.rotation.set(0, lt * 3, 0); s.move.show(1); }
      s.caches.forEach((c, i) => { const k = eBack(P(lt, s.tCa + i * 0.15, s.tCa + 0.6 + i * 0.15)); c.g.visible = k > 0.02; c.g.scale.set(1, Math.max(0.01, k), 1); c.fill(0.5); });
      s.lca.g.position.set(-8.5, Y + 3.8, 4.2); s.lca.show(eOut(P(lt, s.tCa + 0.5, s.tCa + 1.0)));
      // 粉丝请求：先全部冲向 2 号分片；反击后分给三份缓存
      let open = 0;
      s.fans.forEach((b, i) => {
        const per = 2.4, t0 = 0.8 + i * 0.16, ph = (lt - t0) / per;
        if (lt < t0) { b.show(0); return; }
        const cyc = Math.floor(ph), u = ph - cyc, ts = t0 + cyc * per, after = ts > s.tCa + 0.2;
        if (!after && ts + per * 0.5 > s.tCa + 0.2 && ts < s.tCa + 0.2) { b.show(0); return; }
        const x0 = (rnd(i) - 0.5) * 6, A = [x0, Y, 18], G = [0, Y, 9.2];
        const Bp = after ? [s.CX[i % 3] + (rnd(i + 4) - 0.5) * 1.0, Y, 5.5] : [3 + (rnd(i + 4) - 0.5) * 1.4, Y, 0.8];
        const q = u < 0.45 ? keys(u, [[0, A], [0.45, G]], lin) : keys(u, [[0.45, G], [0.5, after ? [-1.5, Y, 8.4] : [1.2, Y, 7]], [1, Bp]], lin);
        if (Math.abs(u - 0.45) < 0.06) open = 1;
        b.at(q[0], q[1] + hop((u * 6) % 1) * 0.25, q[2]).face(Math.PI).tint(after ? C.ok : u > 0.5 ? PAL.red : C.req, 0.38).squash(1).show(Math.min(eBack(P(u, 0, 0.08)), 1 - P(u, 0.9, 1)));
      });
      s.router.open(open * 0.85).lamp(fixed ? PAL.lime : PAL.red);
    },
    hud(s, lt, d, H, K) {
      users(H, lt, d, 800000, 1000000, s.tCalm - 1, s.tCalm + 1);
      const o = fadeOut(lt, d);
      const a = eOut(P(lt, s.tDed + 0.6, s.tDed + 1.2)) * o;
      H.card(1340, 600, 520, { tag: 'HOTSPOT', title: 'Isolate, then spread', lines: [['Celebrity data: own shard', H.COL.amber], ['Repeated reads: many caches', H.COL.pink], ['More shards can\'t split one ID', H.COL.mute]], color: H.COL.amber, a, size: 23 });
    },
  },

  // ───────── 通关：百万之城 ─────────
  end: {
    mood: 'victory', clear: true,
    build(K) {
      place(K.root, island({ r: 16, seed: 30, tiles: true }), 0, 0, 0);
      const xs = [-7, -2.5, 2, 6.5];
      const tws = xs.map((x, i) => place(K.root, tower({ w: 3, d: 3, h: 5.5 + rnd(i) * 3, color: TWC[i], seed: 100 + i }), x, Y, -4));
      place(K.root, gate({ w: 5, h: 3.8, color: PAL.lime }), 0, Y, 7).open(0.9);
      place(K.root, silo({ r: 1.6, h: 3.6, color: PAL.amber }), -10, Y, 4); place(K.root, silo({ r: 1.3, h: 3, color: C.req }), -12, Y, -2);
      place(K.root, silo({ r: 1.0, h: 2.2, color: PAL.pink, layers: 2 }), 10, Y, 4); place(K.root, silo({ r: 1.0, h: 2.2, color: PAL.pink, layers: 2 }), 12, Y, 0);
      [[-24, -2, -14], [22, -3, -16], [0, -4, -28], [26, -1, 6]].forEach(([x, y, z], i) => { place(K.root, island({ r: 6, seed: 60 + i }), x, y, z); for (let k = 0; k < 2; k++) place(K.root, tower({ w: 2.4, d: 2.4, h: 4 + rnd(i * 3 + k) * 3, color: TWC[(i + k) % 5], seed: 120 + i * 2 + k }), x + (k - 0.5) * 3.4, y + Y, z); });
      const links = [[[0, Y + 4, -4], [-24, Y + 2, -14]], [[0, Y + 4, -4], [22, Y + 1, -16]], [[0, Y + 4, -4], [0, Y, -28]], [[0, Y + 4, -4], [26, Y + 3, 6]]].map(([a, b]) => { const bm = beam([a, [(a[0] + b[0]) / 2, Y + 9, (a[2] + b[2]) / 2], b], { color: PAL.cyan, r: 0.07, k: 1.4 }); K.root.add(bm.g); return bm; });
      const fw = Array.from({ length: 9 }, (_, i) => place(K.root, burst({ color: [PAL.amber, PAL.cyan, PAL.pink, PAL.lime][i % 4], n: 40, size: 0.22, spread: 6, up: 5, seed: 40 + i })));
      const bits = crowd(K.root, 16);
      K.meta.stars[0].at = K.say('stateless plus redundancy', -0.3); K.meta.stars[1].at = K.say('Cache plus CDN', -0.3); K.meta.stars[2].at = K.say('Sharding plus decoupling', -0.3);
      return { tws, links, fw, bits };
    },
    update(s, lt, d, K) {
      const p = eIO(P(lt, 0, d));
      K.cam.set([lerp(32, 40, p), lerp(18, 28, p), lerp(38, 46, p)], [0, lerp(3, 5, p), 0], 34);
      K.fx.dof(0.5, 0.3, 1.6); K.fx.bloom(0.6, 0.5, 0.9);
      s.tws.forEach((t, i) => { t.blink(lt + i); t.load(1); });
      s.links.forEach((l) => l.flow(lt).draw(1));
      s.fw.forEach((f, i) => { const t0 = 0.6 + i * 1.15; const a = rnd(i * 3) * 6.28, r = 6 + rnd(i) * 8; f.at(Math.cos(a) * r, 16 + rnd(i + 2) * 8, Math.sin(a) * r - 6).play(P(lt, t0, t0 + 1.8)); });
      s.bits.forEach((b, i) => { const a = (i / 16) * 6.28 + lt * 0.4; b.at(Math.cos(a) * 11, Y + hop((lt * 1.8 + i * 0.13) % 1) * 0.6, Math.sin(a) * 11 + 1).face(a + Math.PI).tint([PAL.lime, PAL.cyan, PAL.amber][i % 3]).show(1); });
    },
    cues: (K) => Array.from({ length: 9 }, (_, i) => [0.6 + i * 1.15, 'firework']),
  },
};

// ───────── 本章专用小道具 ─────────
/** 底座平台：带发光边框的厚板 */
function plinth(w, d, color) {
  const g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(w, 0.5, d, 3, 0.15), mat(0x23244a, { rough: 0.5, clearcoat: 0.6 }))).position.y = 0.25;
  const em = glowMat(color, 1.6);
  for (const [sx, sz, lw, ld] of [[0, d / 2, w, 0.08], [0, -d / 2, w, 0.08], [w / 2, 0, 0.08, d], [-w / 2, 0, 0.08, d]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.08, ld), em); e.position.set(sx, 0.52, sz); g.add(e); }
  return g;
}
/** 蓝图线框（远处未来的建筑） */
function blueprint(w, h, d, color) {
  const g = new THREE.Group();
  const ls = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), new THREE.LineBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, opacity: 0.3, depthWrite: false }));
  ls.position.y = h / 2; g.add(ls); return g;
}
/** 指路牌（DNS / GeoDNS）：返回 { g, board } */
function signpost(color) {
  const g = new THREE.Group();
  const pole = mesh(new THREE.CylinderGeometry(0.1, 0.13, 2.6, 8), mat(0x2b2846, { metal: 0.5, rough: 0.4 })); pole.position.y = 1.3; g.add(pole);
  const bd = mesh(new RoundedBoxGeometry(2.4, 1.0, 0.25, 2, 0.1), mat(0x2e2b5e, { rough: 0.4, clearcoat: 0.8 })); bd.position.y = 2.4; g.add(bd);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.75), glowMat(color, 0.9)); board.position.set(0, 2.4, 0.14); g.add(board);
  const b2 = board.clone(); b2.material = board.material; b2.position.z = -0.14; b2.rotation.y = Math.PI; g.add(b2);
  const h = halo(color, 3, 0.5); h.position.y = 2.4; g.add(h);
  return { g, board };
}
/** 挂锁 */
function lockIcon() {
  const g = new THREE.Group(), m = mat(PAL.amber, { metal: 0.7, rough: 0.3, emissive: PAL.amber, ei: 0.35 });
  g.add(mesh(new RoundedBoxGeometry(1.2, 1.0, 0.5, 3, 0.12), m));
  const sh = mesh(new THREE.TorusGeometry(0.38, 0.1, 10, 24, Math.PI), m); sh.position.y = 0.5; g.add(sh);
  const kh = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), glowMat(0x1a1206, 1)); kh.position.set(0, 0, 0.26); g.add(kh);
  return g;
}
/** 数据块 / 消息箱：tint 换色，glow 调亮度 */
function crate(color, w = 1.4, h = 0.8) {
  const m = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.3, clearcoat: 1 });
  const b = mesh(new RoundedBoxGeometry(w, h, w, 3, 0.12), m); const g = new THREE.Group(); g.add(b);
  const o = { g, show(s) { g.visible = s > 0.01; g.scale.setScalar(Math.max(0.001, s)); return o; }, glow(k) { m.emissiveIntensity = 0.04 + 0.3 * k; return o; }, tint(c) { m.color.set(c); m.emissive.set(c); return o; } };
  return o;
}
/** 数据包：小立方体 + 光晕 */
function packet(color) {
  const g = new THREE.Group(); const c = new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.55, 0.55, 2, 0.1), glowMat(color, 2.4)); g.add(c); g.add(halo(color, 2, 0.8));
  return { g };
}

// ───────── 音效节拍（[场景内秒, 音效名, 音量]）─────────
scenes.single.cues = (K, s) => [[s.tDNS, 'select', 0.6], [s.tReq + 2.0, 'pass', 0.5], [s.tResp + 0.2, 'packet', 0.5], [s.tMany + 1.6, 'rain', 0.6], [s.tMove, 'rise'], [s.tMove + 1.6, 'impact', 0.6]];
scenes.scale.cues = (K, s) => [[s.tV + 0.6, 'rise', 0.6], [s.tCap + 0.3, 'impact', 0.7], [s.tFall - 0.2, 'impact'], [s.tH + 0.6, 'pop', 0.5], [s.tH + 0.85, 'pop', 0.5], [s.tH + 1.1, 'pop', 0.5], [s.tLB, 'lock', 0.6], [s.tDown, 'deny', 0.7], ...s.fSpec.filter((f) => f.t0 >= s.tLB - 0.6).map((f) => [f.atLB, 'pass', 0.35])];
scenes.stateless.cues = (K, s) => [[s.R[0][0] + 2.3, 'coin', 0.6], [s.R[1][0] + 2.2, 'deny', 0.7], [s.tMv, 'rise', 0.6], [s.tMv + 1.6, 'clink', 0.5], [s.R[2][0] + 2.2, 'pass', 0.6], [s.R[3][0] + 2.2, 'pass', 0.5], [s.tUp, 'pop', 0.6], [s.tDn, 'drop', 0.5]];
scenes.replica.cues = (K, s) => [[0.6, 'lock', 0.5], [s.tAdd, 'pop', 0.5], [s.tMS + 0.3, 'rise', 0.6], [s.tDown + 0.2, 'impact', 0.8], [s.tPro, 'chime', 0.7]];
scenes.lag.cues = (K, s) => [[s.tW + 1.6, 'clink', 0.6], [s.tF + 1.8, 'deny', 0.7], [s.tM + 1.8, 'pass', 0.6], [s.tV + 1.5, 'tick', 0.5], [s.tCatch, 'chime', 0.7], [s.tCatch + 0.3, 'pass', 0.6]];
scenes.cache.cues = (K, s) => [[s.tHit + 1.3, 'pass', 0.6], [s.tMiss + 1.4, 'deny', 0.5], [s.tMiss + 2.8, 'packet', 0.5], [s.missBack, 'pop', 0.6], [s.tLRU + 0.3, 'drop', 0.6], [s.tLRU + 1.4, 'pop', 0.5], [s.tInc + 0.4, 'clink', 0.5], [s.tRate + 0.8, 'rain', 0.6]];
scenes.geo.cues = (K, s) => [[s.tMissC + 0.6, 'packet', 0.6], [s.tCache, 'coin', 0.6], [s.tCache + 2.1, 'pass', 0.6], [s.tGeo, 'select', 0.6], [s.tFail + 0.1, 'impact'], [s.tSw, 'rise', 0.6]];
scenes.queue.cues = (K, s) => [...s.sim.map((m) => [m.a, 'drop', 0.35]), ...s.sim.map((m) => [m.exit + 1.0, 'tick', 0.5]), [s.dupT + 2.3, 'shield', 0.7]];
scenes.shard.cues = (K, s) => [[s.tSp + 0.2, 'impact', 0.6], ...[0, 1, 2, 3].map((i) => [s.tSp + 0.3 + i * 0.15, 'pop', 0.4]), ...s.ids.map((_, i) => [s.tKey + 1.4 + i * 0.55, 'packet', 0.35]), [s.tJoin, 'deny', 0.6]];
scenes.celeb.cues = (K, s) => [[s.tHot, 'rain', 0.8], [s.tHot + 0.6, 'impact', 0.7], [s.tAdd, 'pop', 0.5], [s.tAdd + 0.3, 'pop', 0.5], [s.tDed, 'shield', 0.7], [s.tCa, 'pop', 0.5], [s.tCa + 0.15, 'pop', 0.5], [s.tCa + 0.3, 'pop', 0.5], [s.tCalm, 'chime', 0.7]];
