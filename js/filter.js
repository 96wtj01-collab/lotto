/** 번호 검증 · 필터 화면 */
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const App = window.LottoApp;
  const CFG_KEY = 'lotto.filters.v1';
  const SAMPLE_N = 20000;

  const state = {
    config: loadConfig(),
    sample: null, // 통과율 계산용 무작위 표본의 통계
    checkPicks: new Set(),
    sampleSize: 10000,
    narrowed: [],
  };

  /* ---------- 설정 저장 ---------- */
  function loadConfig() {
    const cfg = Lotto.defaultFilterConfig();
    try {
      const saved = JSON.parse(localStorage.getItem(CFG_KEY)) || {};
      Object.keys(cfg).forEach((k) => saved[k] && Object.assign(cfg[k], saved[k]));
    } catch { /* 기본값 사용 */ }
    return cfg;
  }
  function saveConfig() {
    localStorage.setItem(CFG_KEY, JSON.stringify(state.config));
  }

  const pct = (r) => `${(r * 100).toFixed(r < 0.1 ? 1 : 0)}%`;

  /* ---------- 필터 조건 UI ---------- */
  function renderFilters() {
    const list = $('#filterList');
    list.innerHTML = '';
    Lotto.FILTER_GROUPS.forEach((g) => {
      const head = document.createElement('div');
      head.className = 'fgroup';
      head.innerHTML = `<b>${g.label}</b>${g.note ? `<small>${g.note}</small>` : ''}`;
      list.appendChild(head);
      Lotto.FILTERS.filter((f) => f.group === g.id).forEach((f) => renderFilterRow(list, f));
    });
  }

  function renderFilterRow(list, f) {
    {
      const c = state.config[f.key];
      const row = document.createElement('div');
      row.className = 'filter' + (c.on ? '' : ' off');
      row.dataset.key = f.key;

      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = c.on;
      toggle.className = 'toggle';
      toggle.addEventListener('change', () => {
        c.on = toggle.checked;
        row.classList.toggle('off', !c.on);
        onConfigChange();
      });

      const text = document.createElement('div');
      text.className = 'ftext';
      text.innerHTML = `<b>${f.label}</b><small>${f.desc}</small>`;
      if (f.history && !Lotto.hasHistory()) {
        row.classList.add('off', 'nodata');
        toggle.disabled = true;
        text.innerHTML += '<small class="warn">역대 당첨번호 데이터가 없어 비활성화됨</small>';
      }

      const range = document.createElement('div');
      range.className = 'frange';
      const minSel = makeSelect(f, c.min);
      const maxSel = makeSelect(f, c.max);
      minSel.addEventListener('change', () => {
        c.min = +minSel.value;
        if (c.min > c.max) { c.max = c.min; maxSel.value = c.max; }
        onConfigChange();
      });
      maxSel.addEventListener('change', () => {
        c.max = +maxSel.value;
        if (c.max < c.min) { c.min = c.max; minSel.value = c.min; }
        onConfigChange();
      });
      const tilde = document.createElement('span');
      tilde.textContent = '~';
      range.append(minSel, tilde, maxSel);

      const rate = document.createElement('div');
      rate.className = 'frate';
      rate.innerHTML =
        '<div class="rline" title="무작위 조합 중 통과 비율"><em>무작위</em><div class="bar"><i></i></div><span></span></div>' +
        '<div class="rline win" title="역대 1등 당첨번호 중 통과 비율"><em>당첨</em><div class="bar"><i></i></div><span></span></div>';

      row.append(toggle, text, range, rate);
      list.appendChild(row);
    }
  }

  function makeSelect(f, value) {
    const sel = document.createElement('select');
    for (let v = f.bounds[0]; v <= f.bounds[1]; v++) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = v;
      sel.appendChild(o);
    }
    sel.value = value;
    return sel;
  }

  function ensureSample() {
    if (state.sample) return;
    state.sample = [];
    for (let i = 0; i < SAMPLE_N; i++) state.sample.push(Lotto.analyze(Lotto.generateSet()));
  }

  function renderRates() {
    ensureSample();
    const rnd = Lotto.passRates(state.sample, state.config);
    const win = Lotto.hasHistory() ? Lotto.passRates(Lotto.historyStats(), state.config) : null;
    const put = (el, r) => {
      el.querySelector('i').style.width = r == null ? '0' : pct(r);
      el.querySelector('span').textContent = r == null ? '-' : pct(r);
    };
    document.querySelectorAll('#filterList .filter').forEach((row) => {
      const key = row.dataset.key;
      const nodata = row.classList.contains('nodata');
      const [r1, r2] = row.querySelectorAll('.rline');
      put(r1, nodata ? null : rnd.per[key]);
      put(r2, nodata || !win ? null : win.per[key]);
    });
    $('#overallBar').style.width = pct(rnd.all);
    $('#overallRate').textContent = pct(rnd.all);
    $('#overallRate').title = `무작위 조합 ${SAMPLE_N.toLocaleString()}개 중 약 ${Math.round(rnd.all * SAMPLE_N).toLocaleString()}개 통과`;
    $('#overallWinBar').style.width = win ? pct(win.all) : '0';
    $('#overallWinRate').textContent = win ? pct(win.all) : '-';
    $('#overallWinRate').title = win ? `역대 당첨번호 ${Lotto.historyStats().length}회 중 ${Math.round(win.all * Lotto.historyStats().length)}회 통과` : '';
    $('#overallNote').textContent = win
      ? `현재 조건이면 무작위 조합의 ${pct(1 - rnd.all)}를 걸러내고, 역대 당첨번호는 ${pct(1 - win.all)}를 놓칩니다. 두 비율이 비슷하면 당첨 확률을 바꾸지 못하고 후보 수만 줄입니다.`
      : '';
    state.lastRates = { rnd, win };
    renderOdds();
  }

  /* ---------- 당첨 확률 ---------- */
  const oneIn = (p) => (p >= 0.01 ? `${(p * 100).toFixed(1)}%` : `1 / ${Math.round(1 / p).toLocaleString()}`);

  function renderOdds() {
    if (!state.lastRates) return;
    const { rnd, win } = state.lastRates;
    const N = clampTickets();
    const rows = Lotto.RANKS.map((r) => ({ ...r, p: r.ways / Lotto.TOTAL_COMBOS }));
    const anyWays = Lotto.RANKS.reduce((a, r) => a + r.ways, 0);
    rows.push({ label: '5등 이상', rule: '하나라도 당첨', p: anyWays / Lotto.TOTAL_COMBOS, any: true });

    // N장(서로 다른 번호) 중 1장 이상 당첨 확률
    const atLeast = (r) => (r.rank === 1 ? Math.min(1, N * r.p) : 1 - Math.pow(1 - r.p, N));
    $('#oddsTable').innerHTML =
      `<thead><tr><th>등수</th><th>조건</th><th>1장당</th><th>${N}장 중 1장 이상</th></tr></thead><tbody>` +
      rows.map((r) =>
        `<tr class="${r.any ? 'any' : ''}"><td><b>${r.label}</b></td><td>${r.rule}</td><td>${oneIn(r.p)}</td><td>${oneIn(atLeast(r))}</td></tr>`
      ).join('') +
      '</tbody>';

    const box = $('#oddsEffect');
    const p = rnd.all;
    const pool = Math.round(p * Lotto.TOTAL_COMBOS);
    let html =
      `<p><b>필터 영향</b> — 현재 조건을 통과하는 조합은 약 <b>${pool.toLocaleString()}개</b> (전체의 ${pct(p)})입니다.</p>`;
    if (win && p > 0) {
      const n = Lotto.historyStats().length;
      const q = win.all;
      const ratio = q / p;
      const se = Math.sqrt((q * (1 - q)) / n) / p;
      const lo = Math.max(0, ratio - 1.96 * se), hi = ratio + 1.96 * se;
      const same = lo <= 1 && hi >= 1;
      html +=
        `<ul>` +
        `<li>역대 당첨번호 ${n.toLocaleString()}회 중 <b>${pct(q)}</b>가 이 조건 안에 들어왔습니다.</li>` +
        `<li>1등 확률 배수: <b>×${ratio.toFixed(2)}</b> <span class="muted">(95% 범위 ×${lo.toFixed(2)} ~ ×${hi.toFixed(2)})</span> → ` +
        (same ? '<b>통계적으로 변화 없음</b>' : ratio > 1 ? '역대 데이터상 약간 높게 나왔지만 우연일 가능성이 큽니다' : '<b class="neg">오히려 불리</b>한 조건입니다') + `</li>` +
        `<li>매 회차 당첨번호가 조건 밖에 있어 <b>1등 기회가 아예 없는 회차</b>가 약 ${pct(1 - q)}입니다.</li>` +
        `</ul>`;
    }
    html += `<p class="muted">추첨은 매번 무작위라 어떤 번호든 1장당 확률은 같습니다. 그래서 위 표의 확률은 필터와 관계없이 동일하며, 필터는 "어느 회차에 기회가 있는지"만 바꿉니다.</p>`;
    box.innerHTML = html;
  }

  function clampTickets() {
    const input = $('#ticketCount');
    const v = Math.min(100, Math.max(1, parseInt(input.value, 10) || 1));
    input.value = v;
    return v;
  }

  function onConfigChange() {
    saveConfig();
    renderRates();
    renderCheck();
    renderSavedCheck();
  }

  /* ---------- 검증 결과 표 ---------- */
  function checkTable(set) {
    const res = Lotto.checkSet(set, state.config);
    const wrap = document.createElement('div');

    const verdict = document.createElement('div');
    verdict.className = 'verdict ' + (res.pass ? 'ok' : 'ng');
    const failed = res.checks.filter((c) => !c.pass).length;
    verdict.textContent = res.pass
      ? `모든 조건 통과 (${res.checks.length}개 조건)`
      : `${failed}개 조건 미통과 / ${res.checks.length}개 조건`;
    wrap.appendChild(verdict);

    const table = document.createElement('table');
    table.className = 'ctable';
    table.innerHTML =
      '<thead><tr><th>조건</th><th>값</th><th>허용 범위</th><th>결과</th></tr></thead>' +
      '<tbody>' +
      res.checks
        .map(
          (c) =>
            `<tr class="${c.pass ? '' : 'fail'}"><td>${c.label}</td><td><b>${c.value}</b></td>` +
            `<td>${c.min} ~ ${c.max}</td><td>${c.pass ? '✔ 통과' : '✘ 미통과'}</td></tr>`
        )
        .join('') +
      '</tbody>';
    wrap.appendChild(table);

    if (Lotto.hasHistory()) {
      const m = Lotto.bestPastMatch(set);
      const p = document.createElement('p');
      p.className = 'past-match';
      p.innerHTML = m.draw
        ? `역대 1등 번호와 최대 <b>${m.count}개</b> 일치 — <b>${m.draw[0]}회</b> (${m.draw[1]}) : ${m.draw.slice(2, 8).join(', ')}` +
          (m.count === 6 ? ' <span class="badge ng">과거 1등과 동일!</span>' : '')
        : '역대 1등 번호와 겹치는 번호가 없습니다.';
      const bt = Lotto.backtestSet(set);
      p.innerHTML += `<br>역대 ${bt.total.toLocaleString()}회에 대입하면 — ` +
        Lotto.RANKS.map((r) => `${r.label} <b>${bt.counts[r.rank]}</b>회`).join(' · ');
      wrap.appendChild(p);
    }
    return wrap;
  }

  /* ---------- 직접 검증 ---------- */
  function renderCheckGrid() {
    const grid = $('#checkGrid');
    grid.innerHTML = '';
    for (let n = Lotto.MIN; n <= Lotto.MAX; n++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `pick ${Lotto.ballColor(n)}` + (state.checkPicks.has(n) ? ' inc' : '');
      b.textContent = n;
      b.addEventListener('click', () => {
        if (state.checkPicks.has(n)) state.checkPicks.delete(n);
        else if (state.checkPicks.size >= 6) return App.toast('6개까지 선택할 수 있습니다.');
        else state.checkPicks.add(n);
        syncCheckInput();
        renderCheckGrid();
        renderCheck();
      });
      grid.appendChild(b);
    }
  }

  function syncCheckInput() {
    $('#checkInput').value = [...state.checkPicks].sort((a, b) => a - b).join(' ');
  }

  function parseCheckInput() {
    const nums = ($('#checkInput').value.match(/\d+/g) || []).map(Number);
    const valid = [...new Set(nums.filter((n) => n >= Lotto.MIN && n <= Lotto.MAX))].slice(0, 6);
    state.checkPicks = new Set(valid);
    renderCheckGrid();
    renderCheck();
  }

  function renderCheck() {
    const box = $('#checkResult');
    box.innerHTML = '';
    const set = [...state.checkPicks].sort((a, b) => a - b);
    if (set.length < 6) {
      box.innerHTML = `<p class="hint">번호 6개를 입력하면 검증 결과가 표시됩니다. (현재 ${set.length}개)</p>`;
      return;
    }
    const balls = document.createElement('div');
    balls.className = 'balls';
    set.forEach((n) => balls.appendChild(App.ballEl(n)));
    box.append(balls, checkTable(set));
  }

  /* ---------- 대량 추리기 ---------- */
  function narrow() {
    const count = clampPick();
    const opts = $('#usePicks').checked ? App.getPicks() : {};
    let res;
    try {
      res = Lotto.filterCandidates(state.sampleSize, state.config, opts);
    } catch (e) {
      return App.toast(e.message);
    }
    state.narrowed = res.passed.slice(0, count);

    $('#narrowSummary').innerHTML =
      `후보 <b>${res.total.toLocaleString()}</b>개 중 <b>${res.passed.length.toLocaleString()}</b>개가 조건을 통과 ` +
      `(${pct(res.passed.length / res.total)}) → 그중 <b>${state.narrowed.length}</b>세트를 무작위로 골랐습니다.`;

    const list = $('#narrowResults');
    list.innerHTML = '';
    $('#narrowHead').hidden = !state.narrowed.length;
    if (!state.narrowed.length) {
      list.innerHTML = '<li class="empty">조건을 통과한 조합이 없습니다. 조건을 완화하거나 후보 수를 늘려보세요.</li>';
      return;
    }
    state.narrowed.forEach((set, i) => {
      const save = document.createElement('button');
      save.type = 'button';
      save.className = 'icon';
      save.title = '저장';
      save.textContent = '☆';
      save.addEventListener('click', () => {
        if (save.dataset.saved) return;
        App.addSaved([set]);
        save.dataset.saved = '1';
        save.textContent = '★';
        renderSavedCheck();
      });
      list.appendChild(App.setRow(set, i, { extra: save }));
    });
  }

  function clampPick() {
    const input = $('#pickCount');
    const v = Math.min(10, Math.max(1, parseInt(input.value, 10) || 1));
    input.value = v;
    return v;
  }

  /* ---------- 저장 번호 검증 ---------- */
  function renderSavedCheck() {
    const sets = App.getSaved();
    const list = $('#savedCheck');
    list.innerHTML = '';
    if (!sets.length) {
      $('#savedCheckSummary').textContent = '';
      list.innerHTML = '<li class="empty">저장한 번호가 없습니다.</li>';
      return;
    }
    let ok = 0;
    sets.forEach((set, i) => {
      const res = Lotto.checkSet(set, state.config);
      if (res.pass) ok++;
      const badge = document.createElement('span');
      badge.className = 'badge ' + (res.pass ? 'ok' : 'ng');
      const fails = res.checks.filter((c) => !c.pass);
      badge.textContent = res.pass ? '통과' : `미통과 ${fails.length}`;
      badge.title = res.pass ? '모든 조건 통과' : fails.map((c) => `${c.label}: ${c.value} (허용 ${c.min}~${c.max})`).join('\n');
      const li = App.setRow(set, i, { delay: false, extra: badge });
      if (!res.pass) li.classList.add('dim');
      list.appendChild(li);
    });
    $('#savedCheckSummary').textContent = `${sets.length}세트 중 ${ok}세트 통과`;
  }

  /* ---------- 이벤트 ---------- */
  $('#resetFilters').addEventListener('click', () => {
    state.config = Lotto.defaultFilterConfig();
    renderFilters();
    onConfigChange();
  });
  $('#checkInput').addEventListener('input', parseCheckInput);
  $('#checkInput').addEventListener('blur', syncCheckInput);
  $('#clearCheck').addEventListener('click', () => {
    state.checkPicks.clear();
    syncCheckInput();
    renderCheckGrid();
    renderCheck();
  });
  document.querySelectorAll('#sampleSize button').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.sampleSize = +btn.dataset.n;
      document.querySelectorAll('#sampleSize button').forEach((b) => b.classList.toggle('active', b === btn));
    })
  );
  $('#pickDown').addEventListener('click', () => { $('#pickCount').value = +$('#pickCount').value - 1; clampPick(); });
  $('#pickUp').addEventListener('click', () => { $('#pickCount').value = +$('#pickCount').value + 1; clampPick(); });
  $('#pickCount').addEventListener('change', clampPick);
  $('#narrowBtn').addEventListener('click', narrow);
  $('#ticketDown').addEventListener('click', () => { $('#ticketCount').value = +$('#ticketCount').value - 1; renderOdds(); });
  $('#ticketUp').addEventListener('click', () => { $('#ticketCount').value = +$('#ticketCount').value + 1; renderOdds(); });
  $('#ticketCount').addEventListener('change', renderOdds);
  $('#copyNarrow').addEventListener('click', () => state.narrowed.length && App.copyText(App.fmt(state.narrowed)));
  $('#saveNarrow').addEventListener('click', () => {
    if (!state.narrowed.length) return;
    App.addSaved(state.narrowed);
    renderSavedCheck();
  });

  // 역대 데이터가 갱신되면 표본·필터 다시 계산
  document.addEventListener('lotto:history', () => {
    state.sample = null;
    if (!inited) return;
    renderFilters();
    onConfigChange();
  });

  let inited = false;
  document.addEventListener('lotto:view', (e) => {
    if (e.detail !== 'filter') return;
    if (!inited) {
      inited = true;
      renderFilters();
      renderRates();
      renderCheckGrid();
      renderCheck();
    }
    renderSavedCheck();
  });
})();
