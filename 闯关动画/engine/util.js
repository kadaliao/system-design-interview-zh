// 闯关动画 · 纯函数工具。所有动画都必须是「场景内时间 lt」的纯函数：同一 lt 永远画出同一帧。
export const W = 1920, H = 1080, FPS = 30;
// W×H 是场景作者用的「设计坐标」（横屏 1920×1080）。竖屏版（?fmt=9x16）输出 1080×1920：
// 3D 用同一机位重投影，HUD 外框重新排版，场景自己的信息卡整体搬到下方信息区（见 player.js）。
export const PORTRAIT = typeof location !== 'undefined' && new URLSearchParams(location.search).get('fmt') === '9x16';
export const OW = PORTRAIT ? 1080 : W, OH = PORTRAIT ? 1920 : H;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
/** P(t,a,b)：t 在 [a,b] 内从 0 走到 1 */
export const P = (t, a, b) => clamp((t - a) / (b - a));
export const eOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
export const eIn = (t) => Math.pow(clamp(t), 3);
export const eIO = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const eBack = (t) => { t = clamp(t); const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
export const eElastic = (t) => { t = clamp(t); if (t === 0 || t === 1) return t; return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1; };
export const eExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t)));
/** 进入后保持、离开时退出：in∈[a,a+f]，out∈[b-f,b] */
export const pulse = (t, a, b, f = 0.3) => Math.min(eOut(P(t, a, a + f)), 1 - eIn(P(t, b - f, b)));
/** 确定性随机数 [0,1) */
export const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** 平滑一维噪声 [-1,1]（确定性） */
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return lerp(rnd(i + seed * 1013) * 2 - 1, rnd(i + 1 + seed * 1013) * 2 - 1, u);
}
/** 跳跃：0→1 的抛物线高度 */
export const hop = (t) => 4 * clamp(t) * (1 - clamp(t));
/** 关键帧插值：keys=[[t, value], ...]，value 可以是数字或数组；ease 默认 eIO */
export function keys(t, ks, ease = eIO) {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 0; i < ks.length - 1; i++) {
    const [t0, v0] = ks[i], [t1, v1] = ks[i + 1];
    if (t < t1) {
      const e = ease(P(t, t0, t1));
      return Array.isArray(v0) ? v0.map((x, j) => lerp(x, v1[j], e)) : lerp(v0, v1, e);
    }
  }
  return ks[ks.length - 1][1];
}
/** 计数：在 [a,b] 内从 from 数到 to（整数） */
export const countUp = (t, a, b, from, to) => Math.round(lerp(from, to, eOut(P(t, a, b))));
export const hex = (c) => '#' + c.toString(16).padStart(6, '0');
