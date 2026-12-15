// 时间轴：每段 = 前导 + 旁白时长 + 尾留白。画面、音频、渲染都读这一份。
export const FPS = 30;
export const LEAD = 0.9, TAIL = 1.1;
export function buildTimeline(script, dur) {
  let t = 0;
  const scenes = script.map((s, i) => {
    const lead = i === 0 ? 3.2 : LEAD, tail = i === script.length - 1 ? 4.5 : TAIL;
    const d = lead + dur[s.id] + tail;
    const sc = { ...s, i, start: t, lead, dur: d, voiceDur: dur[s.id] };
    t += d; return sc;
  });
  return { scenes, total: t };
}
