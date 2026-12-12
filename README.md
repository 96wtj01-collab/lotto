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

## 배포 (Cloudflare Pages + GitHub 자동 갱신)

### 1. GitHub 저장소 만들기
1. https://github.com/new 에서 저장소 생성 (README 추가 체크 해제, Private 권장)
2. 이 폴더에서:
   ```bash
   git remote add origin https://github.com/<계정>/<저장소>.git
   git push -u origin main
   ```

### 2. 자동 갱신 확인
- 저장소 **Settings → Actions → General → Workflow permissions** 를 **Read and write** 로 설정
- **Actions → 당첨번호 갱신 → Run workflow** 로 한 번 수동 실행해 성공하는지 확인
- 이후 매주 토 21:40 / 일 10:00 (KST) 자동 실행 → 새 회차가 있으면 `data/draws.js` 커밋

### 3. Cloudflare Pages 연결
1. Cloudflare 대시보드 → **Workers & Pages → Create → Pages → Connect to Git** → 저장소 선택
2. 빌드 설정
   | 항목 | 값 |
   |---|---|
   | Framework preset | None |
   | Build command | `npm run build` |
   | Build output directory | `dist` |
3. **Save and Deploy** → `https://<프로젝트명>.pages.dev` 발급
4. 이후 GitHub에 push(자동 갱신 포함)될 때마다 자동 재배포

### (선택) 나만 접속하도록 잠그기
Cloudflare **Zero Trust → Access → Applications → Add (Self-hosted)** 에 `<프로젝트명>.pages.dev` 를 등록하고
정책을 "내 이메일만 허용"으로 설정하면 이메일 인증 후에만 열립니다 (50명까지 무료).

### 휴대폰 홈 화면에 추가
- iPhone(Safari): 공유 → **홈 화면에 추가**
- Android(Chrome): ⋮ → **홈 화면에 추가**
