---
intent: "PGR31-LU4 — 조사 보고서(ag-inv-lu/REPORT_AG-INV-LU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/orders/shipments/components/WaybillModal.tsx"
  - "src/app/[lang]/orders/shipments/components/parcel/IssueTab.tsx"
  - "src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts"
  - "src/app/[lang]/orders/shipments/components/parcel/IssueHistory.tsx"
  - "src/app/[lang]/orders/shipments/components/parcel/RecipientFields.tsx"
  - "src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts"
  - "src/app/[lang]/orders/shipments/components/waybillForm.logic.test.ts"
  - "src/app/[lang]/orders/shipments/components/parcel/issueForm.logic.test.ts"
  - "src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts"
  - "REPORT_PGR31-LU4.md"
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

### 묶음 4: `L-U4` — 택배 계약 조회 및 운송장 발행 모달 v2 연결
* **대상 컴포넌트**:
  - `src/app/[lang]/orders/shipments/components/WaybillModal.tsx`
  - `src/app/[lang]/orders/shipments/components/parcel/IssueTab.tsx`
  - `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts`
  - `src/app/[lang]/orders/shipments/components/parcel/IssueHistory.tsx`
  - `src/app/[lang]/orders/shipments/components/parcel/RecipientFields.tsx`
  - `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts`
* **소유 파일 (`owns`)**:
  - `src/app/[lang]/orders/shipments/components/WaybillModal.tsx`
  - `src/app/[lang]/orders/shipments/components/parcel/IssueTab.tsx`
  - `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts`
  - `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts`
  - 시험 경로: `src/app/[lang]/orders/shipments/components/waybillForm.logic.test.ts`, `src/app/[lang]/orders/shipments/components/parcel/issueForm.logic.test.ts`, `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts`
* **작업 내용**:
  1. 택배 계약 목록 조회를 `GET /api/v2/r/parcel-contracts`로 전환.
  2. 택배 발행 내역 조회를 `GET /api/v2/r/parcel-issues?shipment_id=...`로 전환.
  3. 택배 발행 요청을 `POST /api/v2/logistics/parcel` (`shipment_id`, `contract_id`)로 전환.
  4. 발행 재시도를 `POST /api/v2/logistics/parcel/[id]/retry`로 전환.
* **실패하는 시험 후보 (이름 및 단언)**:
  1. `useParcelIssue가 GET /api/v2/r/parcel-contracts를 호출하여 유효한 택배 계약 목록을 불러온다`:
     - 단언: `expect(apiFetch).toHaveBeenCalledWith('/api/v2/r/parcel-contracts')`
  2. `택배 발행 클릭 시 POST /api/v2/logistics/parcel로 요청하여 202 Accepted를 반환받는다`:
     - 단언: `expect(apiFetch).toHaveBeenCalledWith('/api/v2/logistics/parcel', expect.objectContaining({ method: 'POST', body: expect.stringContaining('contract_id') }))`
* **서버가 "없음"이라 막히는 항목**:
  1. 수동 운송장 추가/삭제 라우트 (`POST/DELETE /api/v2/shipments/[id]/waybill` 부재).
  2. 택배 발행 취소/고아 승인 라우트 (`/api/v2/logistics/parcel/issues/[id]/cancel`, `/ack-orphan` 부재).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `orders/shipments` | `components/WaybillModal.tsx:51` | v1 API: `POST /api/logistics/shipments/${id}/waybill` | **없음** (v2 출하 자원에 waybill 하위 라우트 부재) | 운송장 번호 수동 등록 | 미전환 |
  | `orders/shipments` | `components/WaybillModal.tsx:76` | v1 API: `DELETE /api/logistics/shipments/${id}/waybill` | **없음** | 운송장 삭제 | 미전환 |
  | `orders/shipments` | `components/WaybillModal.tsx:93` | 순수 브라우저 인쇄 (`printWaybills`) | 해당 없음 | 없음 | 완료 |
  | `orders/shipments` | `components/parcel/runTrackingRefresh.ts:26` | v1 API: `GET /api/usage/monthly` | `GET /api/v2/ai/usage` 또는 **없음** | 사용량 조회 | 미전환 |
  | `orders/shipments` | `components/parcel/runTrackingRefresh.ts:61` | v1 API: `POST /api/logistics/shipments/${id}/tracking-refresh` | **없음** (v2에는 동기 추적 갱신 API 없음) | 택배사 추적 동기 갱신 | 미전환 |
  | `orders/shipments` | `components/parcel/useParcelIssue.ts:61` | v1 API: `GET /api/logistics/parcel/contracts` | `R(parcel-contracts, readOnly: false)`<br>`src/server/resources/domains/inventory_logistics_parcel.ts:42` | 없음 | 미전환 |
  | `orders/shipments` | `components/parcel/useParcelIssue.ts:62` | v1 API: `GET /api/logistics/parcel/recipient-default` | **없음** (자원 상세의 party/주소 필드로 대체) | 수하인 기본정보 조회 | 미전환 |
  | `orders/shipments` | `components/parcel/useParcelIssue.ts:63` | v1 API: `GET /api/logistics/parcel/issues` | `R(parcel-issues, readOnly: true)`<br>`src/server/resources/domains/inventory_logistics_parcel.ts:55` | 없음 | 미전환 |
  | `orders/shipments` | `components/parcel/useParcelIssue.ts:115,136` | v1 API: `POST /api/logistics/parcel/issue` | `POST /api/v2/logistics/parcel`<br>`src/app/api/v2/logistics/parcel/route.ts:5` | 운송장 채번/발행 outbox 큐잉 | 미전환 |
  | `orders/shipments` | `components/parcel/useParcelIssue.ts:173-179` | v1 API: `resolve`, `cancel`, `mark-failed`, `ack-orphan` | `/retry` 외 **없음** (`POST /api/v2/logistics/parcel/[id]/retry`만 존재) | 택배 발행 고아 해결/취소/실패처리 | 미전환 |
