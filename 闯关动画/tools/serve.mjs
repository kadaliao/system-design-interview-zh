import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); // 闯关动画/（章节参数都相对这里，如 ch04、../架构课/ch01）
// 本地服务从仓库根目录提供文件，引擎在 /闯关动画/engine/，别的系列（如 ../架构课/）的章节也能被读到
export const SERVE_ROOT = join(ROOT, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
export function serve() {
  return new Promise((res) => {
    const s = createServer((req, rsp) => {
      const f = join(SERVE_ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!f.startsWith(SERVE_ROOT + '/') || !existsSync(f) || !statSync(f).isFile()) { rsp.writeHead(404); return rsp.end(); }
      rsp.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); rsp.end(readFileSync(f));
    }).listen(0, '127.0.0.1', () => res(s));
  });
}
