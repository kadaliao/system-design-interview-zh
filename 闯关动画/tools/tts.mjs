// usage: node tools/tts.mjs chXX [--lang en] [--force]
// 逐段合成旁白（Gemini 3.8 Flash TTS，经 OpenRouter，串行 + 退避重试）→ build/audio/vo-<id>.wav，并写 durations(.en).json
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { takeLang, chapterPaths } from './paths.mjs';
import { acquireSync } from './lock.mjs';
const [ch, ...a] = process.argv.slice(2), lang = takeLang(a), PA = chapterPaths(ch, lang);
const S = `${homedir()}/.agents/skills/tts/scripts/tts.py`;
// 渠道：默认 aihubmix（2026-12-16 OpenRouter 余额用完，用户同意改走 aihubmix 的同款 Gemini TTS，音色不变）
const PROV = process.env.TTS_PROVIDER || 'aihubmix', SLOTS = PROV === 'openrouter' ? 1 : 3;
const script = JSON.parse(readFileSync(PA.script, 'utf8'));
mkdirSync(`${PA.build}/audio`, { recursive: true });
const dur = {}; const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
for (const s of script) {
  const f = `${PA.build}/audio/vo-${s.id}.wav`, sig = `${PA.voice}|${PA.style}|${s.text}`, txt = f.replace('.wav', '.txt');
  if (a.includes('--force') || !existsSync(f) || !existsSync(txt) || readFileSync(txt, 'utf8') !== sig) {
    for (let k = 0; ; k++) {
      const rel = acquireSync('tts', SLOTS, 180); // OpenRouter 账户只允许 1 个请求在途：全机串行；aihubmix 放 3 路
      try { execFileSync('python3', [S, s.text, '--voice', PA.voice, '--style', PA.style, '--provider', PROV, '-o', f], { stdio: ['ignore', 'ignore', 'pipe'] }); rel(); break; }
      catch (e) { rel(); const msg = String(e.stderr || e.message).slice(0, 200); console.error(`retry ${s.id} (${k + 1}): ${msg}`); if (k >= 7) throw e; sleep(5000 * (k + 1)); }
    }
    // 去掉首尾静音，统一 48k 单声道
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', f, '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse', '-ar', '48000', '-ac', '1', f + '.tmp.wav']);
    execFileSync('mv', [f + '.tmp.wav', f]);
    writeFileSync(txt, sig); console.log('tts', s.id);
  }
  dur[s.id] = +(+execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim()).toFixed(3);
}
writeFileSync(PA.durations, JSON.stringify(dur, null, 1));
console.log(PA.voice, `旁白合计 ${Object.values(dur).reduce((x, y) => x + y, 0).toFixed(1)}s`);
