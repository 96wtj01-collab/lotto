/**
 * 로컬 개발 서버 (의존성 없음)
 *  - 정적 파일 제공
 *  - POST /api/update-draws : 동행복권에서 최신 회차 수집 후 data/draws.js 갱신
 * 실행: npm start  →  http://localhost:5173
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { updateDraws, OUT } = require('./scripts/draws');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 5173;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

let updating = null;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === '/api/update-draws' && req.method === 'POST') {
    try {
      updating = updating || updateDraws((m) => console.log(m)).finally(() => (updating = null));
      const result = await updating;
      const src = fs.readFileSync(OUT, 'utf8');
      const data = JSON.parse(src.slice(src.indexOf('=') + 1).trim().replace(/;$/, ''));
      res.writeHead(200, { 'Content-Type': TYPES['.json'] });
      res.end(JSON.stringify({ ok: true, ...result, data }));
    } catch (e) {
      res.writeHead(502, { 'Content-Type': TYPES['.json'] });
      res.end(JSON.stringify({ ok: false, message: e.message }));
    }
    return;
  }

  // 정적 파일
  const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT) || /[\\/](node_modules|scripts)[\\/]|server\.js$/.test(file)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
});

server.listen(PORT, '127.0.0.1', () => console.log(`로또 도우미: http://localhost:${PORT}`));
