---
intent: "PGR33-QU5 — 조사 보고서(ag-inv-qu/REPORT_AG-INV-QU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/qms/tabs/QmsSpecsTab.tsx"
  - "src/components/qms/tabs/QmsNcrsTab.tsx"
  - "src/components/qms/tabs/QmsCapasTab.tsx"
  - "src/components/qms/tabs/QmsHoldsTab.tsx"
  - "src/components/qms/modals/QmsSpecEditorModal.tsx"
  - "src/components/qms/modals/QmsConcessionModal.tsx"
  - "src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx"
  - "tests/pg/w4_qms_spec_ncr_capa.test.ts"
  - "REPORT_PGR33-QU5.md"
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

### 묶음 5: Q-U5 — QMS 기준서·NCR·CAPA 및 LOT 격리보류 화면 연결
- **intent**: 검사 기준서 버전 관리, NCR 발행 및 CAPA 승격, LOT 보류/해제 워크플로우를 v2 자원 라우트로 정밀 연결
- **owns**:
  - `src/components/qms/tabs/QmsSpecsTab.tsx`
  - `src/components/qms/tabs/QmsNcrsTab.tsx`
  - `src/components/qms/tabs/QmsCapasTab.tsx`
  - `src/components/qms/tabs/QmsHoldsTab.tsx`
  - `src/components/qms/modals/QmsSpecEditorModal.tsx`
  - `src/components/qms/modals/QmsConcessionModal.tsx`
  - `src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_qms_spec_ncr_capa.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should escalate NCR to CAPA and approve concession via v2 transition`
  - 단언:
    - `expect(capaRes.status).toBe(201)` (POST `/api/v2/r/capas`)
    - `expect(ncrTransitionRes.status).toBe(200)` (POST `/api/v2/r/nonconformances/${id}/transition`)
    - `expect(holdReleaseRes.status).toBe(200)` (PATCH `/api/v2/r/quality-holds/${id}`)
    - `expect(concessionRes.status).toBe(200)` (POST `/api/v2/r/quality-inspections/${id}/transition`)
- **서버가 "없음"이라 막히는 항목**:
  - 없음 (모든 자원 `quality-specs`, `nonconformances`, `capas`, `quality-holds` 및 transition 라우트 기구현).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/production/qc` | `src/components/qms/tabs/QmsSpecsTab.tsx` | v2 병렬 호출 · `v2List('quality-specs')`, `v2List('items')` (`src/components/qms/tabs/QmsSpecsTab.tsx:31-32`) | 범용: `/api/v2/r/quality-specs`, `/api/v2/r/items` | 기준서 사용중지 `PATCH /api/v2/r/quality-specs/[id]` (`:57`) | **완료 (v2 단독)** |
  | `[lang]/production/qc` | `src/components/qms/tabs/QmsNcrsTab.tsx` | Props 전달 (`ncrs`) | 범용: `/api/v2/r/nonconformances` | ① CAPA 승격: `POST /api/v2/r/capas` (`src/components/qms/tabs/QmsNcrsTab.tsx:25`)<br>② NCR 상태 전이: `POST /api/v2/r/nonconformances/[id]/transition` (`:35`) | **완료 (v2 단독)** |
  | `[lang]/production/qc` | `src/components/qms/tabs/QmsCapasTab.tsx` | v2 호출 · `v2List('capas', {})` (`src/components/qms/tabs/QmsCapasTab.tsx:28`) | 범용: `/api/v2/r/capas` | ① 원인/대책 저장: `PATCH /api/v2/r/capas/[id]` (`:47`)<br>② 상태 전이: `POST /api/v2/r/capas/[id]/transition` | **완료 (v2 단독)** |
  | `[lang]/production/qc` | `src/components/qms/modals/QmsConcessionModal.tsx` | Props 전달 (`inspection`) | 범용 상태전이: `/api/v2/r/quality-inspections/[id]/transition` (`src/components/qms/modals/QmsConcessionModal.tsx:46`) | 특채 승인 `POST /api/v2/r/quality-inspections/[id]/transition` (`target_status: CONCESSION`) | **완료 (v2 단독)** |
