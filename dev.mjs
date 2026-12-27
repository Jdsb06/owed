// Local server. If .env has a key, it forwards model calls so the key never reaches the page.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { direct, MODELS } from './gemini.js';
export function key() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  return existsSync('.env') ? (readFileSync('.env', 'utf8').match(/^GEMINI_API_KEY=\s*["']?([^"'\s]+)/m)?.[1] || '') : '';
}
const FILES = { '/': 'index.html', '/app.js': 'app.js', '/agent.js': 'agent.js', '/rules.js': 'rules.js', '/statement.js': 'statement.js', '/sample.js': 'sample.js', '/gemini.js': 'gemini.js', '/style.css': 'style.css', '/recorded-run.json': 'recorded-run.json' };
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' };
if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 4710);
  http.createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://x').pathname;
      const local = /^(localhost|127\.0\.0\.1):/.test(req.headers.host || '');
      if (path === '/api/status') { res.writeHead(200, { 'content-type': TYPE.json }); return res.end(JSON.stringify({ proxy: Boolean(key()) })); }
      const model = path.match(/^\/api\/model\/([\w.-]+)$/)?.[1];
      if (model && req.method === 'POST' && local && MODELS.includes(model) && key() && req.headers['content-type'] === 'application/json') {
        let body = ''; for await (const c of req) { body += c; if (body.length > 1e6) throw new Error('Too large'); }
        const r = await direct(key())(model, JSON.parse(body));
        res.writeHead(r.status, { 'content-type': TYPE.json }); return res.end(await r.text());
      }
      if (!FILES[path]) { res.writeHead(404); return res.end('Not found'); }
      const data = await readFile(new URL(FILES[path], import.meta.url));
      res.writeHead(200, { 'content-type': TYPE[FILES[path].split('.').pop()] + '; charset=utf-8', 'cache-control': 'no-store' });
      res.end(data);
    } catch { res.writeHead(500); res.end('Server error'); }
  }).listen(port, '127.0.0.1', () => console.log(`Owed on http://localhost:${port} (model key ${key() ? 'found' : 'not set'})`));
}
