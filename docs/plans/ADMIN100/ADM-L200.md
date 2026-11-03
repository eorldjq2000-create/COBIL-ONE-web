---
intent: ADM-L200 — 관리자 앱 200줄 초과 24개 분할 (여러 묶음)
risk: low
owns:
  - "<묶음별 대상 파일과 같은 폴더의 새 파일>"
  - "scripts/harness/baseline.json"
  - REPORT_ADM-L200.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness
attempt: 1
prior_failure:
  - "18개 병렬 하네스·next build 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하"
  - "firestore.rules·firestore.indexes.json·usagePricingLimits.ts 는 MY-DB 사본과 같아야 한다(parity 게이트). 한쪽만 고치지 마라"
open:
  - none
---

# ADM-L200 — 관리자 앱 200줄 초과 24개 분할 (여러 묶음)

## 대상(클로드 측정, wc -l)
useSystemApi.ts 720 · system-api/page.tsx 719(→ ADM-INT1 에서 같이) · useCobilSettings.ts 416 · useItemTable.ts 415(→ ADM-DEAD1 삭제) · users/page.tsx 354 · subscriptions/page.tsx 325 · system-notices/page.tsx 307 · contexts/AuthContext.tsx 305 · admin-team/page.tsx 281 · MessengerWidget.tsx 278 · SubscriptionAdjustModal.tsx 271 · CommandPalette.tsx 269 · useCompanies.ts 263 · CompaniesTable.tsx 255 · payments/page.tsx 246 · admin-logs/errors/page.tsx 246 · AdminPricingSection.tsx 224 + 시험 파일 3개
## 방식
MY-DB `docs/plans/LINE200/` 과 같다 — 동작 변경 없이 훅·하위 컴포넌트로 분리, export 경로 유지. **한 번에 5~6개씩**(owns 를 그 묶음 파일로 바꿔 적고 실행). AuthContext·결제·구독 화면은 위험 high 로 따로.

## 공통
- **실행 위치: COBIL-admin 저장소.** 이 파일을 COBIL-admin 의 `PLAN.md` 로 복사해 실행.
- 포그라운드만. 하위 에이전트 금지. push·배포 금지(사장님 확인 후). owns 밖 수정 금지.
- 래칫(`scripts/harness/baseline.json`)은 낮추기만.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md 에 수정 파일·verify 끝 10줄·못 한 것·발견했으나 안 고친 것.

커밋 제목: `refactor(admin): ADM-L200 <묶음> 200줄 분할(동작 그대로)`
