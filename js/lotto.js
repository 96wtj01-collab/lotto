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

  /** 세트 통계 — 향후 검증/필터 조건의 기본 지표 */
  function analyze(set) {
    const sum = set.reduce((a, b) => a + b, 0);
    const odd = set.filter((n) => n % 2 === 1).length;
    const high = set.filter((n) => n >= 23).length;
    let consecutive = 0;
    for (let i = 1; i < set.length; i++) if (set[i] - set[i - 1] === 1) consecutive++;
    return {
      sum,
      odd,
      even: set.length - odd,
      low: set.length - high,
      high,
      consecutive,
      ac: acValue(set),
      sameEnding: maxCount(set.map((n) => n % 10)),
      maxDecade: maxCount(set.map((n) => Math.min(4, Math.floor((n - 1) / 10)))),
      pastMatch: hasHistory() ? bestPastMatch(set).count : null,
      lastDraw: history.last ? set.filter((n) => history.last.slice(2, 8).includes(n)).length : null,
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
  }
  const hasHistory = () => history.draws.length > 0;
  const getDraws = () => history.draws;

  /** 역대 1등 번호와 가장 많이 겹치는 개수와 그 회차 */
  function bestPastMatch(set) {
    const [lo, hi] = toMask(set);
    let best = 0, idx = -1;
    for (let i = 0; i < history.lo.length; i++) {
      const c = popcount(lo & history.lo[i]) + popcount(hi & history.hi[i]);
      if (c > best) { best = c; idx = i; if (c === 6) break; }
    }
    return { count: best, draw: idx >= 0 ? history.draws[idx] : null };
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
  const FILTERS = [
    { key: 'sum', label: '번호 합계', desc: '6개 번호의 합. 역대 당첨번호 대부분이 100~175 구간', bounds: [21, 255], def: [100, 175] },
    { key: 'odd', label: '홀수 개수', desc: '홀:짝 비율. 6:0, 0:6 같은 극단 조합 제외', bounds: [0, 6], def: [2, 4] },
    { key: 'high', label: '고번호 개수', desc: '23~45 번호 개수 (저:고 비율)', bounds: [0, 6], def: [2, 4] },
    { key: 'consecutive', label: '연속번호 쌍', desc: '바로 이어지는 번호 쌍의 수 (예: 12-13)', bounds: [0, 5], def: [0, 1] },
    { key: 'ac', label: 'AC값', desc: '번호 간격의 다양성. 낮을수록 규칙적인 패턴', bounds: [0, 10], def: [7, 10] },
    { key: 'sameEnding', label: '동일 끝수 최대', desc: '끝자리가 같은 번호가 최대 몇 개인지 (예: 3·13·23)', bounds: [1, 6], def: [1, 2] },
    { key: 'maxDecade', label: '번호대 쏠림', desc: '한 번호대(1~10, 11~20 …)에 몰린 최대 개수', bounds: [2, 6], def: [2, 3] },
    { key: 'pastMatch', label: '역대 1등과 최대 일치', desc: '역대 1등 번호와 가장 많이 겹치는 개수. 5개 이상이면 과거 2·3등 조합과 사실상 동일', bounds: [0, 6], def: [0, 4], history: true },
    { key: 'lastDraw', label: '직전 회차 번호 포함', desc: '가장 최근 회차 당첨번호와 겹치는 개수', bounds: [0, 6], def: [0, 2], history: true },
  ];

  /** 현재 적용 가능한 필터인지 (역대 데이터가 필요한 필터는 데이터 로드 시에만) */
  const filterActive = (f, config) => config[f.key] && config[f.key].on && (!f.history || hasHistory());

  function defaultFilterConfig() {
    const cfg = {};
    FILTERS.forEach((f) => (cfg[f.key] = { on: true, min: f.def[0], max: f.def[1] }));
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
    MIN, MAX, PICK, FILTERS,
    generateSet, generateSets, analyze, acValue, ballColor,
    defaultFilterConfig, checkSet, filterCandidates, passRates,
    setHistory, hasHistory, getDraws, bestPastMatch, frequency, gaps,
  };
})(window);
