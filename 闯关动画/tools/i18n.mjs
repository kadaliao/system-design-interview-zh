// usage: node tools/i18n.mjs chXX extract   → 打印 scenes.js 里所有给人看的中文字符串（按场景分组）
//        node tools/i18n.mjs chXX build     → 用 strings.en.json 生成 scenes.en.js，并核对缺译、占位符、旁白短语
// strings.en.json：{ 中文: 英文 }。同一中文在不同位置要译成不同英文时，键前加限定，优先级从高到低：
//   "say@场景|中文"（该场景里对齐旁白的短语）、"say|中文"、"场景|中文"、"中文"。
// "_patch": [[生成后的原文, 替换成]]：只给英文版改版面（卡片宽度、坐标等），每条原文必须恰好出现一次。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { chapterPaths } from './paths.mjs';
const [ch, cmd] = process.argv.slice(2), PA = chapterPaths(ch), EN = chapterPaths(ch, 'en');
const src = readFileSync(PA.scenes, 'utf8'), ids = JSON.parse(readFileSync(PA.script, 'utf8')).map((s) => s.id), HAN = /[\u4e00-\u9fff]/;
/** 扫描源码里的字符串字面量（跳过注释；模板字符串整体算一条） */
function literals(s) {
  const out = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '/') { i = s.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i) + 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      const a = i++; let d = 0;
      while (i < s.length) { if (s[i] === '\\') { i += 2; continue; } if (c === '`' && s[i] === '$' && s[i + 1] === '{') { d++; i += 2; continue; } if (d && s[i] === '}') { d--; i++; continue; } if (!d && s[i] === c) break; i++; }
      i++; const raw = s.slice(a + 1, i - 1); if (HAN.test(raw) && !/^\.\.?\//.test(raw)) out.push({ a, b: i, q: c, raw }); continue;
    }
    i++;
  }
  return out;
}
const marks = [...src.matchAll(new RegExp(`^ {0,2}(?:scenes\\.)?(${ids.join('|')})(?:\\.cues)?\\s*[:=]`, 'gm'))].map((m) => [m.index, m[1]]);
const L = literals(src).map((l) => {
  const pre = src.slice(Math.max(0, l.a - 60), l.a), ev = pre.match(/at: \['(\w+)', $/);
  let scene = ''; for (const [i, id] of marks) if (i < l.a) scene = id;
  return { ...l, say: !!ev || /K\.say\($/.test(pre), scene: ev ? ev[1] : scene, line: src.slice(0, l.a).split('\n').length };
});
if (cmd === 'extract') {
  let cur = null; const seen = new Set();
  for (const l of L) {
    const k = `${l.say ? 'say' : ''}|${l.scene}|${l.raw}`; if (seen.has(k)) continue; seen.add(k);
    const g = l.line < 45 && !marks.some(([i]) => i < l.a) ? 'meta' : l.scene || 'shared'; if (g !== cur) console.log(`\n## ${cur = g}`);
    console.log(`${l.line}${l.say ? ` SAY@${l.scene}` : ''}\t${l.raw}`);
  }
} else if (cmd === 'build') {
  const f = `${PA.base}/strings.en.json`, M = JSON.parse(readFileSync(f, 'utf8')), used = new Set(), bad = [];
  const en = existsSync(EN.script) ? Object.fromEntries(JSON.parse(readFileSync(EN.script, 'utf8')).map((s) => [s.id, s.text])) : {};
  if (Object.keys(en).join() !== ids.join()) bad.push('script.en.json 的场景与中文版不一致');
  let out = '', p = 0;
  for (const l of L) {
    const ks = [...(l.say ? [`say@${l.scene}|${l.raw}`, `say|${l.raw}`] : []), `${l.scene}|${l.raw}`, l.raw], k = ks.find((q) => M[q] !== undefined);
    if (!k) { bad.push(`缺译 ${l.line}${l.say ? ` SAY@${l.scene}` : ''}: ${l.raw}`); continue; }
    used.add(k); const v = M[k], hole = (s) => (s.match(/\$\{/g) || []).length;
    if (HAN.test(v)) bad.push(`译文含汉字 ${l.line}: ${v}`);
    if (l.q === '`' && hole(v) !== hole(l.raw)) bad.push(`占位符数量不同 ${l.line}: ${l.raw} → ${v}`);
    if (l.say && !(en[l.scene] || '').includes(v)) bad.push(`短语不在旁白里 ${l.line} @${l.scene}: ${l.raw} → ${v}`);
    out += src.slice(p, l.a) + l.q + (l.q === '`' ? v : v.replace(/\\/g, '\\\\').replaceAll(l.q, `\\${l.q}`)) + l.q; p = l.b;
  }
  out += src.slice(p);
  for (const [a, b] of M._patch || []) { const n = out.split(a).length - 1; if (n !== 1) bad.push(`_patch 原文出现 ${n} 次: ${a.slice(0, 80)}`); else out = out.replace(a, () => b); }
  for (const k of Object.keys(M)) if (k !== '_patch' && !used.has(k)) console.warn('没用到:', k);
  if (bad.length) { console.error(bad.join('\n')); console.error(`✕ ${bad.length} 处问题，未生成`); process.exit(1); }
  writeFileSync(EN.scenes, '// 由 tools/i18n.mjs 从 scenes.js + strings.en.json 生成，不要直接改\n' + out); console.log(`✓ ${EN.scenes.split('/').slice(-2).join('/')}（${L.length} 处）`);
} else { console.error('用法：i18n.mjs chXX extract|build'); process.exit(1); }
