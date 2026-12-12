/** 역대 당첨번호 화면 */
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const App = window.LottoApp;

  const state = { period: 0, shown: 20, query: '' };

  /* ---------- 상태 / 업데이트 ---------- */
  function renderStatus() {
    const box = $('#historyStatus');
    const draws = Lotto.getDraws();
    const meta = window.LOTTO_DRAWS || {};
    if (!draws.length) {
      box.innerHTML =
        '<b>역대 당첨번호 데이터가 없습니다.</b><br>' +
        '<span class="muted">터미널에서 <code>npm run update</code> 실행 후 새로고침하거나, <code>npm start</code>로 실행한 뒤 아래 버튼을 누르세요.</span>';
      return;
    }
    const first = draws[0], last = draws[draws.length - 1];
    const updated = meta.updatedAt ? new Date(meta.updatedAt).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : '-';
    box.innerHTML =
      `<b>${first[0]}회 ~ ${last[0]}회</b> <span class="muted">(${first[1]} ~ ${last[1]}) · 총 ${draws.length.toLocaleString()}회</span><br>` +
      `<span class="muted">데이터 출처: 동행복권 · 마지막 갱신 ${updated}` +
      (isHosted ? ' · 매주 토요일 추첨 후 자동 갱신' : '') + '</span>';
  }

  // 로컬 서버(npm start)에서만 화면 업데이트 API 사용 가능. 배포 사이트는 GitHub Actions가 매주 자동 갱신
  const isLocalServer = ['localhost', '127.0.0.1'].includes(location.hostname);
  const isHosted = location.protocol.startsWith('http') && !isLocalServer;

  async function update() {
    if (isHosted) {
      // 배포 사이트: 최신 배포본을 다시 불러오기만 함
      location.reload();
      return;
    }
    if (location.protocol === 'file:') {
      alert(
        '파일로 직접 연 상태에서는 동행복권 서버에 접속할 수 없습니다 (브라우저 보안 정책).\n\n' +
          '방법 1) 터미널에서  npm start  실행 후 http://localhost:5173 접속 → 이 버튼 사용\n' +
          '방법 2) 터미널에서  npm run update  실행 후 이 페이지 새로고침'
      );
      return;
    }
    const btn = $('#updateDraws');
    btn.disabled = true;
    btn.textContent = '가져오는 중…';
    try {
      const res = await fetch('/api/update-draws', { method: 'POST' });
      const json = await res.json();
      if (!json.ok) throw new Error(json.message || '업데이트 실패');
      window.LOTTO_DRAWS = json.data;
      Lotto.setHistory(json.data.draws);
      document.dispatchEvent(new CustomEvent('lotto:history'));
      App.toast(json.added ? `${json.added}개 회차를 새로 가져왔습니다.` : '이미 최신 회차까지 받아져 있습니다.');
    } catch (e) {
      App.toast('업데이트 실패: ' + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = isHosted ? '새로고침' : '최신 회차 업데이트';
    }
  }

  /* ---------- 최신 회차 ---------- */
  function drawBalls(d, big) {
    const wrap = document.createElement('div');
    wrap.className = 'balls';
    d.slice(2, 8).forEach((n) => wrap.appendChild(App.ballEl(n, big ? '' : 'sm')));
    const plus = document.createElement('span');
    plus.className = 'plus';
    plus.textContent = '+';
    wrap.append(plus, App.ballEl(d[8], big ? '' : 'sm'));
    return wrap;
  }

  function renderLatest() {
    const box = $('#latestDraw');
    const draws = Lotto.getDraws();
    box.innerHTML = '';
    if (!draws.length) return;
    const d = draws[draws.length - 1];
    const head = document.createElement('div');
    head.className = 'latest-head';
    head.innerHTML = `<b>${d[0]}회</b> <span class="muted">${d[1]} 추첨</span>`;
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'link';
    copy.textContent = '검증 화면에서 확인';
    copy.addEventListener('click', () => {
      document.querySelector('.tab[data-view="filter"]').click();
      const inp = $('#checkInput');
      inp.value = d.slice(2, 8).join(' ');
      inp.dispatchEvent(new Event('input'));
      inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    head.appendChild(copy);
    box.append(head, drawBalls(d, true));
  }

  /* ---------- 출현 빈도 ---------- */
  function renderFreq() {
    const chart = $('#freqChart');
    chart.innerHTML = '';
    if (!Lotto.hasHistory()) return;
    const { freq, rounds } = Lotto.frequency(state.period);
    const gap = Lotto.gaps();
    const max = Math.max(...freq.slice(1));
    const expected = (rounds * 6) / 45;

    for (let n = 1; n <= 45; n++) {
      const col = document.createElement('div');
      col.className = 'fcol' + (n === 1 || n % 5 === 0 ? ' tick' : '');
      col.title = `${n}번: ${freq[n]}회 출현 (${((freq[n] / rounds) * 100).toFixed(1)}%) · 마지막 출현 ${gap[n] === 0 ? '최근 회차' : gap[n] + '회 전'}`;
      col.innerHTML =
        `<span class="fval">${freq[n]}</span>` +
        `<div class="fbar ${Lotto.ballColor(n)}" style="height:${(freq[n] / max) * 100}%"></div>` +
        `<span class="fnum">${n}</span>`;
      chart.appendChild(col);
    }
    const line = document.createElement('div');
    line.className = 'expected';
    line.style.bottom = `calc(22px + (100% - 40px) * ${expected / max})`;
    line.title = `기대값 ${expected.toFixed(1)}회`;
    chart.appendChild(line);

    const order = [...Array(45)].map((_, i) => i + 1);
    const hot = [...order].sort((a, b) => freq[b] - freq[a]).slice(0, 6);
    const cold = [...order].sort((a, b) => freq[a] - freq[b]).slice(0, 6);
    const absent = [...order].sort((a, b) => gap[b] - gap[a]).slice(0, 6);
    const chips = (nums, label) =>
      nums.map((n) => `<span class="ball sm ${Lotto.ballColor(n)}" title="${label(n)}">${n}</span>`).join('');

    $('#freqSummary').innerHTML =
      `<div><h3>많이 나온 번호</h3><div class="balls">${chips(hot, (n) => freq[n] + '회')}</div></div>` +
      `<div><h3>적게 나온 번호</h3><div class="balls">${chips(cold, (n) => freq[n] + '회')}</div></div>` +
      `<div><h3>오래 안 나온 번호</h3><div class="balls">${chips(absent, (n) => gap[n] + '회째 미출현')}</div>` +
      `<small class="muted">${absent.map((n) => `${n}번 ${gap[n]}회`).join(' · ')}</small></div>`;
    $('#freqCaption').textContent =
      `${state.period ? '최근 ' + rounds + '회' : '전체 ' + rounds + '회'} 기준 · 점선은 기대값(${expected.toFixed(1)}회) · 보너스 번호 제외`;
  }

  /* ---------- 회차 목록 ---------- */
  function renderList() {
    const list = $('#drawList');
    list.innerHTML = '';
    let draws = Lotto.getDraws().slice().reverse();
    if (!draws.length) return;
    if (state.query) {
      const q = state.query;
      draws = /^\d+$/.test(q) && +q > 45
        ? draws.filter((d) => String(d[0]).startsWith(q))
        : draws.filter((d) => {
            const nums = (q.match(/\d+/g) || []).map(Number);
            return nums.every((n) => d.slice(2, 8).includes(n));
          });
    }
    const total = draws.length;
    draws.slice(0, state.shown).forEach((d) => {
      const li = document.createElement('li');
      li.className = 'draw';
      li.innerHTML = `<span class="dno">${d[0]}회</span><time>${d[1]}</time>`;
      li.appendChild(drawBalls(d, false));
      list.appendChild(li);
    });
    if (!total) list.innerHTML = '<li class="empty">검색 결과가 없습니다.</li>';
    $('#moreDraws').hidden = state.shown >= total;
    $('#drawCount').textContent = state.query ? `${total}건` : '';
  }

  function renderAll() {
    renderStatus();
    renderLatest();
    renderFreq();
    renderList();
  }

  /* ---------- 이벤트 ---------- */
  if (isHosted) {
    $('#updateDraws').textContent = '새로고침';
    $('#updateDraws').title = '당첨번호는 매주 토요일 추첨 후 자동으로 갱신됩니다';
  }
  $('#updateDraws').addEventListener('click', update);
  document.querySelectorAll('#freqPeriod button').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.period = +btn.dataset.n;
      document.querySelectorAll('#freqPeriod button').forEach((b) => b.classList.toggle('active', b === btn));
      renderFreq();
    })
  );
  $('#drawSearch').addEventListener('input', (e) => {
    state.query = e.target.value.trim();
    state.shown = 20;
    renderList();
  });
  $('#moreDraws').addEventListener('click', () => {
    state.shown += 30;
    renderList();
  });
  document.addEventListener('lotto:history', renderAll);
  document.addEventListener('lotto:view', (e) => e.detail === 'history' && renderAll());
})();
