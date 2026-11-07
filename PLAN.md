---
intent: PGR9-INT3 — 통합 브랜치(a6f25c5f)에 APR·GL·KPI·FILE 을 합친 뒤 깨진 기존 시험 2건을 새 동작에 맞추고, KPI 검수 권고(대시보드 취소 상태 하드코딩)를 같이 정리한다.
risk: low
bundle: 통합 후 깨진 시험 2건 + KPI 검수 권고 1건을 한 계약으로 묶음(소형 수정 단독 계약 금지 규칙)
owns:
  - tests/pg/pgr3_7_approval_flow.test.ts (approval-instances 전이 단언만)
  - tests/pg/pgr3_7_registry.test.ts (ⓕ transitions 간선 단언의 approval-instances 처리만)
  - src/server/analytics/dashboard.ts
  - tests/pg/pgr7_kpi_dashboard.test.ts
  - REPORT_PGR9-INT3.md
owns_source: 클로드 확인(11-08 04:05, rebuild/pgr2-int a6f25c5f 전체 PG 920건 중 실패 4건). cx1_migrate_lock 2건은 단독 재실행 7건 통과(동시 실행 경합)라 범위 밖. 나머지 2건은 PGR7-APR 이 hr_approval_appr.ts 의 approval-instances transitions 를 비운 의도된 변경 때문(상태 변경은 이제 결재 엔진 API 로만). 실패 위치 pgr3_7_approval_flow.test.ts 66행(전이 400 대신 200 기대), pgr3_7_registry.test.ts 115행(간선 28개 대 32개). 대시보드 하드코딩은 src/server/analytics/dashboard.ts 26행 status 비교, 같은 폴더 status.ts 의 isExcludedSalesStatus 기반 제외 목록을 products.ts·overview.ts 가 이미 쓴다.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_7_ tests/pg/pgr7_kpi_ tests/pg/pgr7_approval_ && npx vitest run src/server/analytics && node scripts/harness/line-guard.mjs && npx eslint src/server/analytics tests/pg --ext .ts --max-warnings=0
attempt: 1
open:
  - none
---

포그라운드로만(시험을 백그라운드로 띄우고 기다리지 마라). 하위 에이전트 금지. 커밋·push 금지(클로드가 검수 후 커밋). BOM 없이. 한글은 편집 도구로. 파일당 200줄 이하. owns 밖 수정 금지 — 특히 hr_approval_appr.ts·결재 엔진은 고치지 마라(전이를 다시 열면 안 된다).

## 할 일
1. pgr3_7_approval_flow.test.ts: approval-instances 를 범용 transition API 로 바꾸는 단계는 이제 400 TRANSITION_NOT_ALLOWED 가 정답이다. 그 단언을 "거부 + DB status 불변 재조회"로 바꾼다. 생성·목록·단건·수정(DRAFT)·취소 단언은 그대로 둔다. 단언을 지우지 말고 새 동작으로 바꿔라.
2. pgr3_7_registry.test.ts ⓕ: approval-instances 는 transitions 가 비어 있는 것이 정답(엔진 전용)이라는 예외를 이름으로 명시해 처리한다(그 자원만, 다른 자원 비교는 그대로). 예외에는 이유 주석 한 줄.
3. dashboard.ts 26행: 'CANCELLED' 하드코딩 대신 status.ts 의 제외 목록(products.ts·overview.ts 와 같은 방식, ANY($n))을 쓴다. 결과 값이 바뀌지 않음을 pgr7_kpi_dashboard 시험이 계속 통과하는 것으로 확인하고, 제외 상태 수주가 합계에서 빠지는 단언이 없으면 하나 추가.

## REPORT_PGR9-INT3.md
바꾼 단언(전/후), 시험 통과 수(명령 출력 원문), verify 각 명령 exit code.
