---
intent: PGR20-XFIX — W4 병합 뒤 통합 하네스 19/21(coverage·ui)의 회귀 3건을 고친다. 단독 실행에서도 실패하는 진짜 회귀: ① src/components/common/branchMultiSelect.logic.test.ts '1개 이상이면 쉼표로 연결된 문자열 반환' ② src/lib/branch/hqLiteralGuard.test.ts 'HQ·본사 문자열 직접 비교 금지'(위반 1건 발견, expected null to be 'HQ') ③ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx '경비 한 건이 null 이면 금액 미제공 표시'.
risk: medium
bundle: 같은 원인(W4 X-S·D-S 병합 뒤 회귀) 3건을 한 계약으로 묶음
owns:
  - src/components/common/BranchMultiSelect.tsx
  - src/components/common/branchMultiSelect.logic.ts
  - src/lib/branch/**
  - src/server/analytics/**
  - src/app/api/v2/analytics/**
  - src/components/finance/**
  - src/app/[lang]/finance/components/**
  - src/hooks/offline-sync/**
  - src/contexts/OfflineSyncQueueContext.tsx
  - src/components/common/__tests__/**
  - REPORT_PGR20-XFIX.md
owns_source: 클로드 확인(11-09 02:40) — A:/lanes/_int19_harness.log(판 3e31a2a6) coverage·ui FAIL, 같은 3건을 통합 브랜치 A:/lanes/pgr2int 에서 단독 실행해도 실패(branchMultiSelect·hqLiteralGuard 2 failed, 경비 대시보드 1 failed). BranchMultiSelect 의 최근 변경은 4aa39d5a(PGR16-XS 1차). 경비 대시보드는 B-U 레인(X-S 병합 전 기준)에서는 통과 → X-S 또는 D-S(src/server/analytics·src/app/api/v2/analytics) 병합 뒤 깨짐. 원인 파일은 git log 와 git diff 로 확정할 것.
verify: npx tsc --noEmit -p . && npx vitest run && npx vitest run -c vitest.ui.config.mts && npx vitest run -c vitest.pg.config.mts && node scripts/check_i18n.js && node scripts/harness/client-secret-guard.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && git diff --quiet HEAD -- db scripts/harness
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 설계 문서는 읽지 마라.
**시험 단언 삭제·완화·skip 금지. hqLiteralGuard 검사 규칙(허용 예외 목록) 완화 금지.** 회귀는 코드에서 고친다. 시험이 옛 동작을 기대하고 새 동작이 계약상 의도된 것이라고 판단하면, 그 근거(어느 계약의 어느 항목)를 REPORT 에 적고 같은 강도로 단언을 바꾼다 — 판단이 애매하면 코드를 고쳐 기존 동작을 지킨다.

## 할 일
1. 세 시험을 단독으로 돌려 실패 원문을 REPORT 에. `git log -5 --stat` 과 `git diff` 로 원인 커밋·파일을 확정해 REPORT 에.
2. branchMultiSelect: 1개 이상 선택 시 쉼표 연결 문자열 반환을 되살린다(X-S 의 새 v2 인터페이스와 함께 동작하게).
3. hqLiteralGuard: 위반 위치를 찾아 HQ/본사 문자열 직접 비교를 기존 지점 판정 함수(src/lib/branch) 호출로 바꾼다.
4. 경비 대시보드: 경비 한 건이 null 이면 합계 자리에 '금액 미제공'을 보이는 동작을 되살린다(D-S·X-S 변경과 함께).
5. 위 verify 전체를 포그라운드로(Postgres 확인 후). **단위 시험 전체 `npx vitest run` 포함** — 결과 원문 줄을 REPORT 에.
