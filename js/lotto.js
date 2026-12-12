/**
 * 로또 6/45 핵심 로직 (UI와 분리된 순수 함수 모음)
 * 이후 '검증/필터링' 화면에서도 그대로 재사용할 수 있도록 DOM 의존성 없이 작성.
 */
(function (global) {
  'use strict';

  const MIN = 1;
  const MAX = 45;
  const PICK = 6;

  /** 0 이상 max 미만의 균일 난수 (crypto 사용, modulo bias 제거) */
  function randomInt(max) {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / max) * max;
    let x;
    do {
      crypto.getRandomValues(buf);
      x = buf[0];
    } while (x >= limit);
    return x % max;
  }

  /**
   * 번호 한 세트 생성
   * @param {Object} opts
   * @param {number[]} opts.include  반드시 포함할 번호 (최대 5개)
   * @param {number[]} opts.exclude  제외할 번호
   * @returns {number[]} 오름차순 정렬된 6개 번호
   */
  function generateSet({ include = [], exclude = [] } = {}) {
    const fixed = [...new Set(include)].filter((n) => n >= MIN && n <= MAX);
    if (fixed.length > PICK - 1) throw new Error('고정수는 최대 5개까지 지정할 수 있습니다.');

    const blocked = new Set([...exclude, ...fixed]);
    const pool = [];
    for (let n = MIN; n <= MAX; n++) if (!blocked.has(n)) pool.push(n);

    const need = PICK - fixed.length;
    if (pool.length < need) throw new Error('제외수가 너무 많아 번호를 생성할 수 없습니다.');

    // 부분 Fisher–Yates 셔플
    for (let i = 0; i < need; i++) {
      const j = i + randomInt(pool.length - i);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return [...fixed, ...pool.slice(0, need)].sort((a, b) => a - b);
  }

  /** 여러 세트 생성 (중복 세트 방지) */
  function generateSets(count, opts) {
    const seen = new Set();
    const result = [];
    let guard = 0;
    while (result.length < count && guard++ < count * 50) {
      const set = generateSet(opts);
      const key = set.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(set);
    }
    return result;
  }

  const PRIMES = new Set([2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43]);

  /**
   * 세트 통계 — 검증/필터 조건의 지표
   * @param {number[]} set 오름차순 6개
   * @param {Object} [ctx] makeContext() 결과. 생략 시 최신 회차 기준
   */
  function analyze(set, ctx = history.ctx) {
    const sum = set.reduce((a, b) => a + b, 0);
    const odd = set.filter((n) => n % 2 === 1).length;
    const high = set.filter((n) => n >= 23).length;
    let consecutive = 0;
    for (let i = 1; i < set.length; i++) if (set[i] - set[i - 1] === 1) consecutive++;
    const flow = ctx
      ? {
          pastMatch: bestPastMatch(set, ctx.limit).count,
          lastDraw: set.filter((n) => ctx.last.has(n)).length,
          neighbor: set.filter((n) => !ctx.last.has(n) && (ctx.last.has(n - 1) || ctx.last.has(n + 1))).length,
          recent5: set.filter((n) => ctx.recent5.has(n)).length,
          cold10: set.filter((n) => !ctx.recent10.has(n)).length,
        }
      : { pastMatch: null, lastDraw: null, neighbor: null, recent5: null, cold10: null };
    return {
      ...flow,
      first: set[0],
      last: set[set.length - 1],
      span: set[set.length - 1] - set[0],
      decades: new Set(set.map((n) => Math.min(4, Math.floor((n - 1) / 10)))).size,
      prime: set.filter((n) => PRIMES.has(n)).length,
      mul3: set.filter((n) => n % 3 === 0).length,
      endSum: set.reduce((a, n) => a + (n % 10), 0),
      over31: set.filter((n) => n >= 32).length,
      slipLine: Math.max(maxCount(set.map((n) => Math.floor((n - 1) / 7))), maxCount(set.map((n) => (n - 1) % 7))),
      sum,
      odd,
      even: set.length - odd,
      low: set.length - high,
      high,
      consecutive,
      ac: acValue(set),
      sameEnding: maxCount(set.map((n) => n % 10)),
      maxDecade: maxCount(set.map((n) => Math.min(4, Math.floor((n - 1) / 10)))),
    };
  }

  /* ---------- 역대 당첨번호 ---------- */
  // draws: [회차, 추첨일, n1..n6, 보너스] 오름차순
  const history = { draws: [], lo: null, hi: null, last: null };

  function toMask(set) {
    let lo = 0, hi = 0;
    for (const n of set) n <= 31 ? (lo |= 1 << (n - 1)) : (hi |= 1 << (n - 32));
    return [lo >>> 0, hi];
  }
  function popcount(x) {
    x -= (x >>> 1) & 0x55555555;
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  function setHistory(draws) {
    history.draws = Array.isArray(draws) ? draws : [];
    const n = history.draws.length;
    history.lo = new Uint32Array(n);
    history.hi = new Uint32Array(n);
    history.draws.forEach((d, i) => {
      const [lo, hi] = toMask(d.slice(2, 8));
      history.lo[i] = lo;
      history.hi[i] = hi;
    });
    history.last = n ? history.draws[n - 1] : null;
    history.ctx = makeContext(n);
    history.stats = null;
  }

  /**
   * 회차 흐름 지표 계산용 컨텍스트: limit 회차 "이전"까지의 데이터만 사용
   * (역대 당첨번호 검증 시 미래 데이터를 쓰지 않도록)
   */
  function makeContext(limit) {
    if (limit < 1) return null;
    const ds = history.draws;
    const setOf = (from) => new Set(ds.slice(Math.max(0, from), limit).flatMap((d) => d.slice(2, 8)));
    return { limit, last: setOf(limit - 1), recent5: setOf(limit - 5), recent10: setOf(limit - 10) };
  }

  /** 역대 당첨번호 각각의 지표 (각 회차 직전까지의 데이터 기준, 앞 10회 제외) — 캐시 */
  function historyStats() {
    if (!history.stats) {
      history.stats = [];
      for (let i = 10; i < history.draws.length; i++)
        history.stats.push(analyze(history.draws[i].slice(2, 8), makeContext(i)));
    }
    return history.stats;
  }
  const hasHistory = () => history.draws.length > 0;
  const getDraws = () => history.draws;

  /** 역대 1등 번호와 가장 많이 겹치는 개수와 그 회차 */
  function bestPastMatch(set, limit = history.lo.length) {
    const [lo, hi] = toMask(set);
    let best = 0, idx = -1;
    for (let i = 0; i < limit; i++) {
      const c = popcount(lo & history.lo[i]) + popcount(hi & history.hi[i]);
      if (c > best) { best = c; idx = i; if (c === 6) break; }
    }
    return { count: best, draw: idx >= 0 ? history.draws[idx] : null };
  }

  /** 등수별 1장당 당첨 확률 (분자 / 8,145,060) */
  const TOTAL_COMBOS = 8145060;
  const RANKS = [
    { rank: 1, label: '1등', rule: '6개 일치', ways: 1 },
    { rank: 2, label: '2등', rule: '5개 + 보너스', ways: 6 },
    { rank: 3, label: '3등', rule: '5개 일치', ways: 228 },
    { rank: 4, label: '4등', rule: '4개 일치', ways: 11115 },
    { rank: 5, label: '5등', rule: '3개 일치', ways: 182780 },
  ];

  /** 한 세트를 역대 모든 회차에 대입: 등수별 당첨 횟수와 4개 이상 일치한 회차 */
  function backtestSet(set) {
    const [lo, hi] = toMask(set);
    const counts = [0, 0, 0, 0, 0, 0]; // index = 등수
    const hits = [];
    let best = { match: 0, draw: null };
    for (let i = 0; i < history.lo.length; i++) {
      const m = popcount(lo & history.lo[i]) + popcount(hi & history.hi[i]);
      if (m > best.match) best = { match: m, draw: history.draws[i] };
      if (m < 3) continue;
      const d = history.draws[i];
      const rank = m === 6 ? 1 : m === 5 ? (set.includes(d[8]) ? 2 : 3) : m === 4 ? 4 : 5;
      counts[rank]++;
      if (m >= 4) hits.push({ draw: d, match: m, rank });
    }
    hits.sort((a, b) => a.rank - b.rank || b.draw[0] - a.draw[0]);
    return { counts, hits, best, total: history.draws.length };
  }

  /** 번호별 출현 횟수 (최근 recent회, 0이면 전체). 보너스 제외 */
  function frequency(recent = 0) {
    const freq = new Array(MAX + 1).fill(0);
    const list = recent ? history.draws.slice(-recent) : history.draws;
    for (const d of list) for (let k = 2; k < 8; k++) freq[d[k]]++;
    return { freq, rounds: list.length };
  }

  /** 번호별 마지막 출현 이후 지난 회차 수 */
  function gaps() {
    const g = new Array(MAX + 1).fill(null);
    const n = history.draws.length;
    for (let i = n - 1; i >= 0; i--)
      for (let k = 2; k < 8; k++) {
        const v = history.draws[i][k];
        if (g[v] === null) g[v] = n - 1 - i;
      }
    return g;
  }

  function maxCount(arr) {
    const c = {};
    let m = 0;
    for (const v of arr) m = Math.max(m, (c[v] = (c[v] || 0) + 1));
    return m;
  }

  /**
   * 검증 필터 정의 — 모든 필터는 analyze() 결과의 한 지표에 대한 [min, max] 범위 조건
   * bounds: 지표가 가질 수 있는 전체 범위, def: 기본 권장 범위
   */
  /** 필터 그룹 (화면 표시 순서) */
  const FILTER_GROUPS = [
    { id: 'basic', label: '기본 구성' },
    { id: 'spread', label: '번호 분포' },
    { id: 'flow', label: '회차 흐름', note: '직전 회차·최근 회차와의 관계' },
    { id: 'popular', label: '인기 조합 피하기', note: '많은 사람이 고르는 조합은 당첨 시 당첨금을 나눠 갖게 됨' },
  ];

  // on: 기본 활성 여부. 기본 범위는 역대 당첨번호의 약 90~97%가 들어오도록 설정
  const FILTERS = [
    // 기본 구성
    { group: 'basic', key: 'sum', label: '번호 합계', desc: '6개 번호의 합', bounds: [21, 255], def: [100, 175] },
    { group: 'basic', key: 'odd', label: '홀수 개수', desc: '홀:짝 비율. 전부 홀수(6:0)·전부 짝수(0:6)는 역대 약 3%', bounds: [0, 6], def: [1, 5] },
    { group: 'basic', key: 'high', label: '고번호 개수', desc: '23~45 번호 개수 (저:고 비율)', bounds: [0, 6], def: [1, 5] },
    { group: 'basic', key: 'consecutive', label: '연속번호 쌍', desc: '바로 이어지는 번호 쌍의 수 (예: 12-13)', bounds: [0, 5], def: [0, 2] },
    { group: 'basic', key: 'ac', label: 'AC값', desc: '번호 간격의 다양성. 낮을수록 규칙적인 패턴', bounds: [0, 10], def: [7, 10] },
    { group: 'basic', key: 'sameEnding', label: '동일 끝수 최대', desc: '끝자리가 같은 번호가 최대 몇 개인지 (예: 3·13·23)', bounds: [1, 6], def: [1, 3] },
    // 번호 분포
    { group: 'spread', key: 'first', label: '첫 번호', desc: '가장 작은 번호', bounds: [1, 40], def: [1, 17] },
    { group: 'spread', key: 'last', label: '마지막 번호', desc: '가장 큰 번호', bounds: [6, 45], def: [28, 45] },
    { group: 'spread', key: 'span', label: '번호 폭', desc: '마지막 번호 − 첫 번호', bounds: [5, 44], def: [20, 44] },
    { group: 'spread', key: 'decades', label: '사용 번호대 수', desc: '1~10·11~20·21~30·31~40·41~45 중 몇 구간을 쓰는지', bounds: [1, 5], def: [3, 5] },
    { group: 'spread', key: 'maxDecade', label: '번호대 쏠림', desc: '한 번호대에 몰린 최대 개수', bounds: [2, 6], def: [2, 3] },
    { group: 'spread', key: 'prime', label: '소수 개수', desc: '2·3·5·7·11·13·17·19·23·29·31·37·41·43', bounds: [0, 6], def: [0, 4], on: false },
    { group: 'spread', key: 'mul3', label: '3의 배수 개수', desc: '3·6·9 … 45', bounds: [0, 6], def: [0, 4], on: false },
    { group: 'spread', key: 'endSum', label: '끝수 합', desc: '각 번호 끝자리의 합', bounds: [0, 54], def: [15, 37], on: false },
    // 회차 흐름
    { group: 'flow', key: 'lastDraw', label: '이월수', desc: '직전 회차 당첨번호가 다시 나온 개수. 1개 이상인 회차는 역대 약 61%', bounds: [0, 6], def: [0, 2], history: true },
    { group: 'flow', key: 'neighbor', label: '이웃수', desc: '직전 회차 번호의 ±1 번호 개수 (예: 직전 15 → 14·16)', bounds: [0, 6], def: [0, 3], history: true, on: false },
    { group: 'flow', key: 'recent5', label: '최근 5회 출현 번호', desc: '최근 5회 안에 나온 번호의 개수', bounds: [0, 6], def: [1, 5], history: true, on: false },
    { group: 'flow', key: 'cold10', label: '최근 10회 미출현 번호', desc: '최근 10회 동안 안 나온 번호의 개수', bounds: [0, 6], def: [0, 3], history: true, on: false },
    { group: 'flow', key: 'pastMatch', label: '역대 1등과 최대 일치', desc: '역대 1등 번호와 가장 많이 겹치는 개수. 5개 이상이면 과거 2·3등 조합과 사실상 동일', bounds: [0, 6], def: [0, 4], history: true },
    // 인기 조합 피하기
    { group: 'popular', key: 'over31', label: '32 이상 번호', desc: '전부 1~31이면 생일·기념일 조합 — 가장 많이 고르는 유형', bounds: [0, 6], def: [1, 6] },
    { group: 'popular', key: 'slipLine', label: '용지 한 줄 몰림', desc: '구매 용지(7×7)의 같은 가로·세로줄에 몰린 최대 개수. 일렬로 칠하는 조합 방지', bounds: [1, 6], def: [1, 3] },
  ];

  /** 현재 적용 가능한 필터인지 (역대 데이터가 필요한 필터는 데이터 로드 시에만) */
  const filterActive = (f, config) => config[f.key] && config[f.key].on && (!f.history || hasHistory());

  function defaultFilterConfig() {
    const cfg = {};
    FILTERS.forEach((f) => (cfg[f.key] = { on: f.on !== false, min: f.def[0], max: f.def[1] }));
    return cfg;
  }

  /**
   * 세트 검증
   * @returns {{pass:boolean, stats:Object, checks:{key,label,value,min,max,pass}[]}}
   */
  function checkSet(set, config) {
    const stats = analyze(set);
    const checks = FILTERS.filter((f) => filterActive(f, config)).map((f) => {
      const { min, max } = config[f.key];
      const value = stats[f.key];
      return { key: f.key, label: f.label, value, min, max, pass: value >= min && value <= max };
    });
    return { pass: checks.every((c) => c.pass), stats, checks };
  }

  /** 랜덤 후보 sampleSize개를 만들어 필터 통과 세트만 반환 */
  function filterCandidates(sampleSize, config, genOpts) {
    const passed = [];
    const seen = new Set();
    for (let i = 0; i < sampleSize; i++) {
      const set = generateSet(genOpts);
      const key = set.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      if (checkSet(set, config).pass) passed.push(set);
    }
    return { total: seen.size, passed };
  }

  /** 무작위 표본 기준 필터별/전체 통과율 */
  function passRates(sample, config) {
    const per = {};
    FILTERS.forEach((f) => (per[f.key] = 0));
    let all = 0;
    for (const stats of sample) {
      let ok = true;
      for (const f of FILTERS) {
        if (f.history && !hasHistory()) continue;
        const c = config[f.key];
        const p = stats[f.key] >= c.min && stats[f.key] <= c.max;
        if (p) per[f.key]++;
        if (c.on && !p) ok = false;
      }
      if (ok) all++;
    }
    const n = sample.length;
    Object.keys(per).forEach((k) => (per[k] /= n));
    return { per, all: all / n };
  }

  /** AC값(Arithmetic Complexity): 서로 다른 차이값 개수 - (6-1) */
  function acValue(set) {
    const diffs = new Set();
    for (let i = 0; i < set.length; i++)
      for (let j = i + 1; j < set.length; j++) diffs.add(set[j] - set[i]);
    return diffs.size - (set.length - 1);
  }

  /** 동행복권 공 색상 구간 */
  function ballColor(n) {
    if (n <= 10) return 'yellow';
    if (n <= 20) return 'blue';
    if (n <= 30) return 'red';
    if (n <= 40) return 'gray';
    return 'green';
  }

  global.Lotto = {
    MIN, MAX, PICK, FILTERS, FILTER_GROUPS, historyStats,
    generateSet, generateSets, analyze, acValue, ballColor,
    defaultFilterConfig, checkSet, filterCandidates, passRates,
    setHistory, hasHistory, getDraws, bestPastMatch, frequency, gaps,
    TOTAL_COMBOS, RANKS, backtestSet,
  };
})(window);
