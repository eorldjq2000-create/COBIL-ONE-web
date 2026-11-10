---
intent: "PGR33-QU4 — 조사 보고서(ag-inv-qu/REPORT_AG-INV-QU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/qms/tabs/QmsQueueTab.tsx"
  - "src/components/qms/tabs/QmsInspectionsTab.tsx"
  - "src/components/qms/modals/QmsInspectionEntryModal.tsx"
  - "src/components/qms/modals/QmsInspectionEntryTable.tsx"
  - "src/components/qms/modals/QmsInspectionEntryResult.tsx"
  - "src/hooks/qms/useInspectionEntry.ts"
  - "src/components/qms/__tests__/qms_inspection_entry.ui.test.tsx"
  - "tests/pg/w4_qms_inspection_entry.test.ts"
  - "REPORT_PGR33-QU4.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### 묶음 4: Q-U4 — QMS 품질 검사 대기열 및 측정치 입력·판정 화면 연결
- **intent**: 품질 검사 대기열과 시료별 측정치 입력/자동 판정 모달을 v2 검사 실행 라우트로 전환
- **owns**:
  - `src/components/qms/tabs/QmsQueueTab.tsx`
  - `src/components/qms/tabs/QmsInspectionsTab.tsx`
  - `src/components/qms/modals/QmsInspectionEntryModal.tsx`
  - `src/components/qms/modals/QmsInspectionEntryTable.tsx`
  - `src/components/qms/modals/QmsInspectionEntryResult.tsx`
  - `src/hooks/qms/useInspectionEntry.ts`
  - `src/components/qms/__tests__/qms_inspection_entry.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_qms_inspection_entry.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should load pending inspections and execute inspection with sample results via v2`
  - 단언:
    - `expect(queueRes.status).toBe(200)` (GET `/api/v2/r/quality-inspections?status=PLANNED`)
    - `expect(executeRes.status).toBe(200)` (POST `/api/v2/qms/inspections/${id}/execute`)
    - `expect(executeRes.body.status).toMatch(/PASSED|FAILED/)`
- **서버가 "없음"이라 막히는 항목**:
  - Q-S의 `POST /api/v2/qms/inspections/[id]/execute` 배포 전까지는 측정치 일괄 제출 및 판정 실행 불가.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/production/qc` | `src/components/qms/tabs/QmsQueueTab.tsx` | v2 호출 · `v2List('quality-inspections', { filters: { status: 'PLANNED' } })` (`src/components/qms/tabs/QmsQueueTab.tsx:24`) | 범용: `/api/v2/r/quality-inspections` | 쓰기 없음 (대기 검사 선택) | **완료 (v2 단독)** |
  | `[lang]/production/qc` | `src/components/qms/tabs/QmsInspectionsTab.tsx` | Props 전달 (`inspections`)<br>CoA 훅 · `useQmsCoa` (`src/hooks/qms/useQmsCoa.ts:37`) | 범용: `/api/v2/r/quality-inspections`<br>CoA: **없음** (옛 `/api/qms/coa` 호출) | ① CoA 발행: 옛 `POST /api/qms/coa` → 대응 v2: **없음**<br>② 보관기간 연장: `QmsRetentionExtendBar` (준비 중 안내) | 부분 |
  | `[lang]/production/qc` | `src/components/qms/modals/QmsInspectionEntryModal.tsx` | v2 기준서 조회 · `v2List('quality-specs')` (`:49`)<br>훅 호출 · `useInspectionEntry` (`src/hooks/qms/useInspectionEntry.ts:8`) | 범용: `/api/v2/r/quality-specs`, `/api/v2/r/quality-inspections` | 검사 측정값 제출 `executeInspection` (옛 `POST /api/qms/inspections/[id]/execute` 호출) → 대응 v2: **없음** (품질 결과 `quality-results` readOnly 일괄 기록 및 판정 배치 라우트 부재) | 부분 |
  | `[lang]/production/qc` | `src/hooks/qms/useInspectionEntry.ts` | 순수 판정 헬퍼 `judgeBySpec`<br>옛 API · `POST /api/qms/inspections/${inspectionId}/execute` (`src/hooks/qms/useInspectionEntry.ts:91`) | 대응 v2: **없음** (서버 검사 판정/결과 등록 엔드포인트 부재; `quality-results` readOnly) | 검사 실행 및 판정값 제출 | 레거시의존 |
  | `qms/inspections/[id]/execute/route.ts` | `useInspectionEntry.ts:91` 호출; 검사 측정치 일괄 제출 및 판정 | 대응 v2: **없음** (`quality-results`가 readOnly이므로 서버 원자 실행 라우트 필수) | **핵심 서버 결손 (Q-S 선행 필요)**. |
