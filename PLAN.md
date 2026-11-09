---
intent: "CX-FLAKY — 동시 실행 때 5초 초과로 흔들리는 시험 2개(expenseDashboardTotals.ui·excelEngine)와 관리자 앱 rateLimit.test 의 refund 한도 초과 시험을 근본 원인으로 안정화."
risk: high
bundle: "11-09 심야 일괄 — 클로드 사용량 소진 중 코덱스·안티 최대 가동."
owns:
  - "src/components/finance/__tests__/**"
  - "src/components/finance/**"
  - "src/lib/excel/**"
  - "apps/admin/src/lib/rateLimit*.ts"
  - "apps/admin/src/lib/rateLimit.test.ts"
  - "src/test/**"
  - "REPORT_CX-FLAKY.md"
owns_source: "클로드 확인(11-09 23:30) — 통합 브랜치 b537fc12. 근거 문서 A:/lanes/_HANDOFF_20261109_2300.md, A:/lanes/pgr24-wl0/REPORT_PGR24-WL0.md, A:/lanes/_w4plan/W4_BUNDLES.md."
verify: "npx tsc --noEmit && npx vitest run"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.
검증(전부 포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

## 할 일
1. 각 시험이 시간을 어디에 쓰는지 측정(단독·동시 실행 비교 원문을 REPORT 에): src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx '경비 한 건이 null이면…', src/lib/excel/excelEngine.test.ts 'returns ExcelJS namespace…', apps/admin/src/lib/rateLimit.test.ts '7. refund 한도 초과: 429, Firestore 쓰기 0회'.
2. 느린 원인을 고친다(불필요한 전체 Provider 렌더·waitFor 폴링·실제 동적 import·실제 타이머 등). 단언 내용은 그대로, 제한 시간 변경 금지.
3. 안정성 증명: 세 파일을 5회 반복하면서 동시에 npx vitest run 을 1회 돌려 모두 통과한 원문.
