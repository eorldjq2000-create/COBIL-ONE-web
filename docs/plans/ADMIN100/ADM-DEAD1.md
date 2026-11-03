---
intent: ADM-DEAD1 — 관리자 앱의 죽은 복사본 삭제
risk: low
owns:
  - "src/components/inventory/AddItemForm.tsx"
  - "src/components/inventory/MoveItemsModal.tsx"
  - "src/hooks/useItemTable.ts"
  - "scripts/harness/baseline.json"
  - REPORT_ADM-DEAD1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness
attempt: 1
prior_failure:
  - "18개 병렬 하네스·next build 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하"
  - "firestore.rules·firestore.indexes.json·usagePricingLimits.ts 는 MY-DB 사본과 같아야 한다(parity 게이트). 한쪽만 고치지 마라"
open:
  - none
---

# ADM-DEAD1 — 관리자 앱의 죽은 복사본 삭제

## 근거
고객앱에서 복사만 되고 관리자 앱 어디서도 import 하지 않는 파일(클로드 grep 사용처 0):
`components/inventory/AddItemForm.tsx`, `components/inventory/MoveItemsModal.tsx`, `hooks/useItemTable.ts`(415줄 — 200줄 래칫 1개 감소).
## 할 일
- 삭제 전 `grep -rn "AddItemForm\|MoveItemsModal\|useItemTable" src` 0건 재확인 → `git rm`. 폴더가 비면 폴더도. 기준선 낮추기.

## 공통
- **실행 위치: COBIL-admin 저장소.** 이 파일을 COBIL-admin 의 `PLAN.md` 로 복사해 실행.
- 포그라운드만. 하위 에이전트 금지. push·배포 금지(사장님 확인 후). owns 밖 수정 금지.
- 래칫(`scripts/harness/baseline.json`)은 낮추기만.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md 에 수정 파일·verify 끝 10줄·못 한 것·발견했으나 안 고친 것.

커밋 제목: `chore(admin): ADM-DEAD1 사용처 0인 재고 화면 복사본 3개 삭제`
