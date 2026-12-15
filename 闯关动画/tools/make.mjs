// usage: node tools/make.mjs chXX [--lang en] [--no-music]   一键：旁白 → 时间轴 → 音效事件 → 配乐混音 → 逐帧渲染成片
import { execFileSync } from 'node:child_process';
import { ROOT } from './serve.mjs';
import { takeLang } from './paths.mjs';
const [ch, ...rest] = process.argv.slice(2), lang = takeLang(rest), L = ['--lang', lang];
const run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit', cwd: ROOT });
run('node', ['tools/tts.mjs', ch, ...L]);
run('node', ['tools/dump.mjs', ch, ...L]);
run('node', ['tools/cues.mjs', ch, ...L]);
run('.venv/bin/python', ['tools/audio.py', ch, lang, ...rest.filter((x) => x === '--no-music')]);
run('node', ['tools/render.mjs', ch, ...L]);
