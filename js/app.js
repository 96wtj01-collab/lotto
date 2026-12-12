(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const STORAGE_KEY = 'lotto.saved.v1';

  // data/draws.js (npm run update 로 생성) 가 있으면 역대 당첨번호 로드
  Lotto.setHistory(window.LOTTO_DRAWS && window.LOTTO_DRAWS.draws);

  const state = {
    mode: 'include',
    include: new Set(),
    exclude: new Set(),
    current: [],
    saved: loadSaved(),
  };

  /* ---------- 공통 렌더 ---------- */
  function ballEl(n, size = '') {
    const el = document.createElement('span');
    el.className = `ball ${Lotto.ballColor(n)} ${size}`.trim();
    el.textContent = n;
    return el;
  }

  function setRow(set, idx, { delay = true, extra } = {}) {
    const li = document.createElement('li');
    li.className = 'set';

    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = String.fromCharCode(65 + (idx % 26));
    li.appendChild(label);

    const balls = document.createElement('div');
    balls.className = 'balls';
    set.forEach((n, i) => {
      const b = ballEl(n);
      if (delay) b.style.animationDelay = `${idx * 60 + i * 70}ms`;
      if (state.include.has(n) && delay) b.classList.add('fixed');
      balls.appendChild(b);
    });
    li.appendChild(balls);

    const s = Lotto.analyze(set);
    const stats = document.createElement('div');
    stats.className = 'stats';
    stats.innerHTML =
      `<span title="번호 합계">합 <b>${s.sum}</b></span>` +
      `<span title="홀수:짝수">홀짝 <b>${s.odd}:${s.even}</b></span>` +
      `<span title="저(1~22):고(23~45)">저고 <b>${s.low}:${s.high}</b></span>` +
      `<span title="AC값 (번호 복잡도)">AC <b>${s.ac}</b></span>`;
    li.appendChild(stats);

    if (extra) li.appendChild(extra);
    if (Lotto.hasHistory()) attachHistory(li, stats, set);
    return li;
  }

  /** 역대 당첨번호 대입 결과: 요약 칩 + 펼침 상세 */
  function attachHistory(li, stats, set) {
    const bt = Lotto.backtestSet(set);
    const won = Lotto.RANKS.filter((r) => bt.counts[r.rank] > 0);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'hist-chip' + (bt.counts[1] + bt.counts[2] + bt.counts[3] ? ' big' : '');
    chip.textContent = won.length
      ? '역대 ' + won.map((r) => `${r.label} ${bt.counts[r.rank]}회`).join(' · ')
      : `역대 당첨 없음 (최대 ${bt.best.match}개 일치)`;
    chip.title = `역대 ${bt.total}회 추첨에 이 번호를 대입한 결과 — 눌러서 자세히 보기`;
    stats.appendChild(chip);

    let detail = null;
    chip.addEventListener('click', () => {
      if (detail) {
        detail.remove();
        detail = null;
        chip.classList.remove('open');
        return;
      }
      chip.classList.add('open');
      detail = document.createElement('div');
      detail.className = 'hist-detail';
      const mine = new Set(set);
      const rows = bt.hits.slice(0, 30).map((h) => {
        const nums = h.draw.slice(2, 8)
          .map((n) => `<span class="ball sm ${mine.has(n) ? Lotto.ballColor(n) : 'miss'}">${n}</span>`)
          .join('');
        const bonus = `<span class="ball sm ${h.rank === 2 ? Lotto.ballColor(h.draw[8]) : 'miss'}">${h.draw[8]}</span>`;
        return `<li><b class="rk r${h.rank}">${h.rank}등</b><span class="dno">${h.draw[0]}회</span><time>${h.draw[1]}</time>` +
          `<div class="balls">${nums}<span class="plus">+</span>${bonus}</div></li>`;
      });
      detail.innerHTML =
        `<p>역대 <b>${bt.total.toLocaleString()}회</b> 추첨에 이 번호를 대입했을 때 — ` +
        Lotto.RANKS.map((r) => `${r.label} <b>${bt.counts[r.rank]}</b>`).join(' · ') + '</p>' +
        (rows.length
          ? `<p class="muted">4개 이상 일치한 회차 (색칠된 공이 일치한 번호)</p><ol>${rows.join('')}</ol>` +
            (bt.hits.length > 30 ? `<p class="muted">외 ${bt.hits.length - 30}회</p>` : '')
          : `<p class="muted">4개 이상 일치한 회차는 없습니다. 가장 많이 겹친 회차: ${bt.best.draw ? `${bt.best.draw[0]}회 ${bt.best.match}개` : '-'}</p>`);
      li.appendChild(detail);
    });
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 1800);
  }

  function copyText(text) {
    navigator.clipboard?.writeText(text).then(
      () => toast('클립보드에 복사했습니다.'),
      () => toast('복사에 실패했습니다.')
    );
  }

  const fmt = (sets) => sets.map((s, i) => `${String.fromCharCode(65 + (i % 26))}: ${s.join(', ')}`).join('\n');

  /* ---------- 번호 선택 그리드 ---------- */
  function renderGrid() {
    const grid = $('#numGrid');
    grid.innerHTML = '';
    for (let n = Lotto.MIN; n <= Lotto.MAX; n++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `pick ${Lotto.ballColor(n)}`;
      if (state.include.has(n)) b.classList.add('inc');
      if (state.exclude.has(n)) b.classList.add('exc');
      b.textContent = n;
      b.addEventListener('click', () => togglePick(n));
      grid.appendChild(b);
    }
    $('#incCount').textContent = `${state.include.size}/5`;
    $('#excCount').textContent = state.exclude.size;
  }

  function togglePick(n) {
    const own = state.mode === 'include' ? state.include : state.exclude;
    const other = state.mode === 'include' ? state.exclude : state.include;
    if (own.has(n)) {
      own.delete(n);
    } else {
      if (state.mode === 'include' && own.size >= 5) return toast('고정수는 최대 5개까지 가능합니다.');
      if (state.mode === 'exclude' && Lotto.MAX - (own.size + 1) - state.include.size < Lotto.PICK - state.include.size)
        return toast('제외수가 너무 많습니다.');
      other.delete(n);
      own.add(n);
    }
    renderGrid();
  }

  /* ---------- 생성 ---------- */
  function generate() {
    const count = clampCount();
    try {
      state.current = Lotto.generateSets(count, {
        include: [...state.include],
        exclude: [...state.exclude],
      });
    } catch (e) {
      return toast(e.message);
    }
    const list = $('#results');
    list.innerHTML = '';
    state.current.forEach((set, i) => {
      const save = document.createElement('button');
      save.type = 'button';
      save.className = 'icon';
      save.title = '저장';
      save.textContent = '☆';
      save.addEventListener('click', () => {
        if (save.dataset.saved) return;
        addSaved([set]);
        save.dataset.saved = '1';
        save.textContent = '★';
      });
      list.appendChild(setRow(set, i, { extra: save }));
    });
    $('#copyAll').disabled = $('#saveAll').disabled = false;
  }

  function clampCount() {
    const input = $('#count');
    const v = Math.min(10, Math.max(1, parseInt(input.value, 10) || 1));
    input.value = v;
    return v;
  }

  /* ---------- 저장 ---------- */
  function loadSaved() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
      return [];
    }
  }

  function persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.saved));
    renderSaved();
  }

  function addSaved(sets) {
    const now = new Date().toISOString();
    sets.forEach((numbers) => state.saved.unshift({ numbers, createdAt: now }));
    persist();
    toast(`${sets.length}개 세트를 저장했습니다.`);
  }

  function renderSaved() {
    $('#savedCount').textContent = state.saved.length;
    const list = $('#savedList');
    list.innerHTML = '';
    if (!state.saved.length) {
      list.innerHTML = '<li class="empty">저장한 번호가 없습니다.</li>';
      return;
    }
    state.saved.forEach((item, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'meta';
      const date = document.createElement('time');
      date.textContent = new Date(item.createdAt).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' });
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'icon';
      del.title = '삭제';
      del.textContent = '✕';
      del.addEventListener('click', () => {
        state.saved.splice(i, 1);
        persist();
      });
      wrap.append(date, del);
      list.appendChild(setRow(item.numbers, i, { delay: false, extra: wrap }));
    });
  }

  /* ---------- 이벤트 바인딩 ---------- */
  document.querySelectorAll('.tab[data-view]').forEach((tab) =>
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
      document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${tab.dataset.view}`));
      document.dispatchEvent(new CustomEvent('lotto:view', { detail: tab.dataset.view }));
    })
  );

  document.querySelectorAll('#pickMode button').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      document.querySelectorAll('#pickMode button').forEach((b) => b.classList.toggle('active', b === btn));
      $('#numGrid').dataset.mode = state.mode;
    })
  );

  $('#clearPick').addEventListener('click', () => {
    state.include.clear();
    state.exclude.clear();
    renderGrid();
  });
  $('#countDown').addEventListener('click', () => { $('#count').value = +$('#count').value - 1; clampCount(); });
  $('#countUp').addEventListener('click', () => { $('#count').value = +$('#count').value + 1; clampCount(); });
  $('#count').addEventListener('change', clampCount);
  $('#generateBtn').addEventListener('click', generate);
  $('#copyAll').addEventListener('click', () => copyText(fmt(state.current)));
  $('#saveAll').addEventListener('click', () => state.current.length && addSaved(state.current));
  $('#copySaved').addEventListener('click', () => state.saved.length && copyText(fmt(state.saved.map((s) => s.numbers))));
  $('#clearSaved').addEventListener('click', () => {
    if (state.saved.length && confirm('저장한 번호를 모두 삭제할까요?')) {
      state.saved = [];
      persist();
    }
  });

  $('#numGrid').dataset.mode = state.mode;
  renderGrid();
  renderSaved();

  // 다른 화면(검증·필터)에서 쓰는 공용 API
  window.LottoApp = {
    toast,
    copyText,
    fmt,
    ballEl,
    setRow,
    addSaved,
    getSaved: () => state.saved.map((s) => s.numbers),
    getPicks: () => ({ include: [...state.include], exclude: [...state.exclude] }),
  };
})();
