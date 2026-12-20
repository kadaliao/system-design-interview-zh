// usage: node tools/peek.mjs chXX [--lang en] scene:t1,t2 scene2:t1 ... [--out build/peek.jpg] [--cols 2]
// 一次打开播放器，按「场景:场景内秒」取帧并拼成总览图（负数秒 = 从场景结尾倒数）
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { serve } from './serve.mjs';
import { acquire } from './lock.mjs';
import { buildTimeline } from '../engine/timeline.js';
import { takeLang, takeFmt, chapterPaths, openPlayer } from './paths.mjs';
const a = process.argv.slice(2), ch = a.shift(), lang = takeLang(a), fmt = takeFmt(a), PA = chapterPaths(ch, lang, fmt);
const take = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a.splice(i, 2)[1] : d; };
const out = `${PA.base}/${take('--out', lang === 'zh' ? 'build/peek.jpg' : 'build/en/peek.jpg')}`, cols = +take('--cols', 2);
const TL = buildTimeline(JSON.parse(readFileSync(PA.script, 'utf8')), JSON.parse(readFileSync(PA.durations, 'utf8')));
const ts = a.flatMap((spec) => { const [id, ls] = spec.split(':'); const sc = TL.scenes.find((s) => s.id === id); if (!sc) throw new Error('no scene ' + id); return ls.split(',').map(Number).map((t) => sc.start + (t < 0 ? sc.dur + t : t)); });
const D = `${PA.build}/stills/${basename(out, '.jpg')}`; // 按输出名分目录：同一章并行取帧互不覆盖
 mkdirSync(D, { recursive: true });
const relGpu = await acquire('peek', 2, 600); // 全机最多 2 个取帧浏览器
const srv = await serve(); const { br, pages: [pg] } = await openPlayer(chromium, srv.address().port, ch, lang, 1, fmt);
const files = [];
for (const [i, t] of ts.entries()) { await pg.evaluate((n) => window.renderFrame(n), Math.round(t * 30)); const f = `${D}/p${i}.jpg`; await pg.screenshot({ path: f, type: 'jpeg', quality: 88 }); files.push(f); }
await br.close(); srv.close(); relGpu();
const n = files.length, c = Math.min(cols, n), rows = Math.ceil(n / c);
if (n === 1) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', files[0], '-vf', fmt ? 'scale=810:1440' : 'scale=1440:810', out]);
else execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', files.map((_, i) => `[${i}:v]scale=${fmt ? '540:960' : '960:540'}[v${i}]`).join(';') + ';' + files.map((_, i) => `[v${i}]`).join('') + `xstack=inputs=${n}:layout=${files.map((_, i) => `${(i % c) * (fmt ? 540 : 960)}_${Math.floor(i / c) * (fmt ? 960 : 540)}`).join('|')}:fill=black`, '-frames:v', '1', out]);
console.log('peek:', out, `${c}x${rows}`);
