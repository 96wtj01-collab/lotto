/**
 * 배포용 빌드: 웹사이트에 필요한 파일만 dist/ 로 복사
 * (server.js, scripts/, README 등은 공개 사이트에 올라가지 않음)
 * Cloudflare Pages 설정 — Build command: npm run build / Output directory: dist
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const INCLUDE = ['index.html', 'css', 'js', 'data'];

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST);
for (const item of INCLUDE) {
  const src = path.join(ROOT, item);
  if (!fs.existsSync(src)) throw new Error(`빌드 대상 없음: ${item}`);
  fs.cpSync(src, path.join(DIST, item), { recursive: true });
}

// 당첨번호 데이터는 항상 최신본을 받도록 캐시 정책 지정 (Cloudflare Pages _headers)
fs.writeFileSync(
  path.join(DIST, '_headers'),
  '/data/*\n  Cache-Control: no-cache\n/js/*\n  Cache-Control: no-cache\n/css/*\n  Cache-Control: no-cache\n'
);

console.log('빌드 완료 →', path.relative(ROOT, DIST), INCLUDE.join(', '));
