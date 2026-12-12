/**
 * 동행복권 로또 6/45 역대 당첨번호 수집 모듈
 * - 기존 data/draws.js 를 읽어 마지막 회차 이후만 증분 수집
 * - 결과는 브라우저에서 file:// 로도 읽을 수 있게 JS 파일(window.LOTTO_DRAWS)로 저장
 */
'use strict';

const fs = require('fs');
const path = require('path');

const BASE = 'https://www.dhlottery.co.kr';
const API = `${BASE}/lt645/selectPstLt645InfoNew.do`;
const OUT = path.join(__dirname, '..', 'data', 'draws.js');
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (lotto-helper)',
  'X-Requested-With': 'XMLHttpRequest',
  Accept: 'application/json',
};
const DELAY_MS = 150; // 서버 부담을 줄이기 위한 요청 간 대기

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readExisting() {
  try {
    const src = fs.readFileSync(OUT, 'utf8');
    const json = src.slice(src.indexOf('=') + 1).trim().replace(/;$/, '');
    return JSON.parse(json).draws || [];
  } catch {
    return [];
  }
}

function writeOut(draws) {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const payload = { source: BASE, updatedAt: new Date().toISOString(), draws };
  const body = draws.map((d) => '    ' + JSON.stringify(d)).join(',\n');
  const text =
    '/* 자동 생성 파일 — `npm run update` 로 갱신. 형식: [회차, 추첨일, 번호1~6, 보너스] */\n' +
    `window.LOTTO_DRAWS = {\n  "source": ${JSON.stringify(payload.source)},\n` +
    `  "updatedAt": ${JSON.stringify(payload.updatedAt)},\n  "draws": [\n${body}\n  ]\n};\n`;
  fs.writeFileSync(OUT, text, 'utf8');
  return payload;
}

async function getJson(url) {
  const res = await fetch(url, { headers: HEADERS, redirect: 'manual' });
  if (res.status !== 200) throw new Error(`동행복권 응답 오류 (HTTP ${res.status}) — API 주소가 바뀌었을 수 있습니다.`);
  return res.json();
}

/** 결과 페이지의 회차 선택 박스에서 최신 회차 번호를 읽음 */
async function fetchLatestRound() {
  const res = await fetch(`${BASE}/lt645/result`, { headers: { 'User-Agent': HEADERS['User-Agent'] } });
  const html = await res.text();
  const m = html.match(/id="opt_val"\s+value="(\d+)"/) || html.match(/<option value="(\d+)"/);
  if (!m) throw new Error('최신 회차를 확인할 수 없습니다.');
  return Number(m[1]);
}

function toRow(x) {
  const d = String(x.ltRflYmd);
  return [
    Number(x.ltEpsd),
    `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`,
    ...[x.tm1WnNo, x.tm2WnNo, x.tm3WnNo, x.tm4WnNo, x.tm5WnNo, x.tm6WnNo].map(Number).sort((a, b) => a - b),
    Number(x.bnsWnNo),
  ];
}

/**
 * @param {(msg:string)=>void} log
 * @returns {Promise<{added:number, latest:number, total:number, updatedAt:string}>}
 */
async function updateDraws(log = () => {}) {
  const existing = readExisting();
  const byRound = new Map(existing.map((d) => [d[0], d]));
  const known = existing.length ? Math.max(...byRound.keys()) : 0;

  const latest = await fetchLatestRound();
  log(`최신 회차: ${latest}회 / 보유: ${known ? known + '회' : '없음'}`);
  if (latest <= known) {
    return { added: 0, latest, total: existing.length, updatedAt: null };
  }

  // 첫 요청: center(최신 회차 포함 10개), 이후 older(cursor 미만 10개). cursor는 실존 회차여야 함
  let url = `${API}?srchDir=center&srchLtEpsd=${latest}`;
  let cursor = latest + 1;
  let added = 0;
  while (cursor - 1 > known) {
    const json = await getJson(url);
    const list = (json.data && json.data.list) || [];
    if (!list.length) break;
    for (const x of list) {
      const row = toRow(x);
      if (row[0] > known && !byRound.has(row[0])) added++;
      byRound.set(row[0], row);
    }
    const next = Math.min(...list.map((x) => Number(x.ltEpsd)));
    if (next >= cursor) break; // 진행이 없으면 중단 (무한 루프 방지)
    cursor = next;
    url = `${API}?srchDir=older&srchCursorLtEpsd=${cursor}`;
    log(`  ${cursor}회까지 수집 (${added}개 추가)`);
    await sleep(DELAY_MS);
  }

  const draws = [...byRound.values()].sort((a, b) => a[0] - b[0]);
  if (!added) return { added: 0, latest, total: draws.length, updatedAt: null };
  const payload = writeOut(draws);
  return { added, latest, total: draws.length, updatedAt: payload.updatedAt };
}

module.exports = { updateDraws, OUT };

if (require.main === module) {
  updateDraws(console.log)
    .then((r) => console.log(r.added ? `완료: ${r.added}개 회차 추가, 총 ${r.total}회` : `이미 최신입니다 (총 ${r.total}회)`))
    .catch((e) => {
      console.error('실패:', e.message);
      process.exit(1);
    });
}
