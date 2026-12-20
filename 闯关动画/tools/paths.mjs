// 各章按语言区分的文件路径。zh 无后缀；en 带 .en 后缀，产物放 build/en/、成片放 out/en/。
import { basename, dirname } from 'node:path';
import { ROOT } from './serve.mjs';
export const VOICE = { zh: { voice: 'Puck', style: 'warm, confident and lively video-game guide narrating a level to the player; clear standard Mandarin; brisk but unhurried pace; a touch of suspense on warnings, triumphant on victories' },
  en: { voice: 'Puck', style: 'warm, confident and lively video-game guide narrating a level to the player; clear American English; brisk but unhurried pace; a touch of suspense on warnings, triumphant on victories' } };
/** 架构课：老师讲课的口吻，不用游戏向导的口吻 */
const LESSON = { zh: 'calm, clear and friendly teacher explaining a software architecture concept to students; standard Mandarin; natural conversational pace, steady and unhurried; light emphasis on key terms; no theatrical or game-show delivery',
  en: 'calm, clear and friendly teacher explaining a software architecture concept to students; clear American English; natural conversational pace, steady and unhurried; light emphasis on key terms; no theatrical or game-show delivery' };
export function takeLang(args) { const i = args.indexOf('--lang'); return i >= 0 ? args.splice(i, 2)[1] : 'zh'; }
/** --portrait → 竖屏 9:16（成片放 out[/en]/9x16/，帧目录 frames-9x16） */
export function takeFmt(args) { const i = args.indexOf('--portrait'); if (i >= 0) { args.splice(i, 1); return '9x16'; } return ''; }
/** 章节短名：ch04、../架构课/ch01 都取最后一段（用于成片文件名） */
export const chName = (ch) => basename(ch);
export function chapterPaths(ch, lang = 'zh', fmt = '') {
  const sfx = lang === 'zh' ? '' : `.${lang}`, base = `${ROOT}/${ch}`;
  return { base, script: `${base}/script${sfx}.json`, scenes: `${base}/scenes${sfx}.js`, durations: `${base}/durations${sfx}.json`,
    build: lang === 'zh' ? `${base}/build` : `${base}/build/${lang}`, out: (lang === 'zh' ? `${base}/out` : `${base}/out/${lang}`) + (fmt ? `/${fmt}` : ''), fmt, ...VOICE[lang] || VOICE.en, ...(basename(dirname(base)) === '架构课' ? { style: LESSON[lang] || LESSON.en } : {}) };
}
export const metaOf = (file, readFileSync) => { const m = readFileSync(file, 'utf8').match(/export const meta\s*=\s*\{([\s\S]*?)\n\};?/)?.[1] || ''; return { title: (m.match(/title:\s*'([^']+)'/) || [])[1], en: (m.match(/en:\s*'([^']+)'/) || [])[1] || '' }; };
/** 打开播放页（GPU 渲染的无头 Chrome） */
export async function openPlayer(chromium, port, ch, lang, n = 1, fmt = '') {
  const br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--font-render-hinting=none'] });
  const pages = [];
  for (let i = 0; i < n; i++) {
    const pg = await br.newPage({ viewport: fmt === '9x16' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 } });
    let fail; const broken = new Promise((_, rej) => { fail = rej; }); broken.catch(() => {});
    pg.on('pageerror', (e) => { console.error('[pageerror]', e.message); fail(e); }); pg.on('console', (m) => m.type() === 'error' && console.error('[console]', m.text()));
    await pg.goto(`http://127.0.0.1:${port}/${encodeURIComponent(basename(ROOT))}/${process.env.QUEST_ENGINE || 'engine'}/index.html?ch=${encodeURIComponent(ch)}&lang=${lang}${fmt ? `&fmt=${fmt}` : ''}`);
    await Promise.race([pg.waitForFunction(() => window.__ready === true, null, { timeout: 120000 }), broken]); // 加载时出错就立刻失败
    pages.push(pg);
  }
  return { br, pages };
}
