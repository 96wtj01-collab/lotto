# 로또 6/45 도우미

번호 자동 생성 · 조건 검증/필터 · 역대 당첨번호 분석

## 실행

| 방법 | 명령 | 비고 |
|---|---|---|
| 파일로 열기 | `index.html` 더블클릭 | 모든 기능 동작. 단, 화면에서 최신 회차 업데이트 불가 |
| 로컬 서버 | `npm start` → http://localhost:5173 | 화면의 **최신 회차 업데이트** 버튼 사용 가능 |

Node.js 18 이상 필요 (외부 패키지 없음).

## 역대 당첨번호 갱신

```bash
npm run update
```

동행복권(`/lt645/selectPstLt645InfoNew.do`)에서 보유 회차 이후만 받아 `data/draws.js`에 저장합니다.
매주 토요일 추첨 후 한 번 실행하면 됩니다.

## 구조

```
index.html
css/style.css
data/draws.js        # 역대 당첨번호 (자동 생성)
js/lotto.js          # 생성·분석·필터 핵심 로직 (DOM 없음)
js/app.js            # 자동 생성 / 저장 화면
js/filter.js         # 검증 · 필터 화면
js/history.js        # 역대 당첨번호 화면
scripts/draws.js     # 동행복권 수집 스크립트
server.js            # 로컬 서버 + 업데이트 API
```
