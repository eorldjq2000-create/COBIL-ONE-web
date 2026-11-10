---
intent: "PGR31-PU1 — 조사 보고서(ag-inv-pu/REPORT_AG-INV-PU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/orders/request/page.tsx"
  - "src/app/[lang]/orders/request/components/RequisitionContent.tsx"
  - "src/app/[lang]/orders/request/components/RequisitionFormModal.tsx"
  - "src/app/[lang]/orders/request/components/requisition.logic.ts"
  - "src/app/[lang]/orders/request/components/useRequisitions.ts"
  - "tests/e2e/w4/purchase_requisition.spec.ts"
  - "tests/pg/w4_purchase_requisition.test.ts"
  - "REPORT_PGR31-PU1.md"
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

### [P-U1] 구매요청(PR) 화면 및 결재 상신 연결 계약 (5개 파일)
- **intent**: 구매요청 관리 화면을 v2 문서 엔드포인트 및 결재 상신 전용 라우트로 100% 전환
- **owns**:
  - `src/app/[lang]/orders/request/page.tsx`
  - `src/app/[lang]/orders/request/components/RequisitionContent.tsx`
  - `src/app/[lang]/orders/request/components/RequisitionFormModal.tsx`
  - `src/app/[lang]/orders/request/components/requisition.logic.ts`
  - `src/app/[lang]/orders/request/components/useRequisitions.ts`
  - `tests/e2e/w4/purchase_requisition.spec.ts` (신규 제안)
  - `tests/pg/w4_purchase_requisition.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should load requisitions from /api/v2/r/purchase-requisitions and submit approval via v2`
  - 단언:
    - `expect(mockFetch).toHaveBeenCalledWith('/api/v2/r/purchase-requisitions', expect.anything())`
    - `expect(submitRes.status).toBe(200)` (POST `/api/v2/purchasing/requisitions/${id}/submit`)
    - `expect(cancelRes.status).toBe(200)` (POST `/api/v2/r/purchase-requisitions/${id}/cancel`)
- **서버가 "없음"이라 막히는 항목**:
  - P-S의 `POST /api/v2/d/purchase-requisitions`가 배포되기 전까지는 머리글과 행 동시 생성 불가.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/orders/purchase-orders` | `src/app/[lang]/orders/purchase-orders/components/RfqPanel.tsx` | 훅 호출 · `useRfqs` (`src/app/[lang]/orders/purchase-orders/components/useRfqs.ts:20`)<br>훅 호출 · `useRequisitions` (`src/app/[lang]/orders/request/components/useRequisitions.ts:32`) | 범용: `/api/v2/r/request-for-quotes` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>범용: `/api/v2/r/supplier-quotes` (`:11`) | 낙찰 실행: `handleAward` → `awardRfq` 연결 | 레거시의존 |
  | `[lang]/orders/request` | `src/app/[lang]/orders/request/components/RequisitionContent.tsx` | 훅 호출 · `src/app/[lang]/orders/request/components/useRequisitions.ts:24` | 범용: `/api/v2/r/purchase-requisitions` (`src/app/api/v2/r/[resource]/route.ts:11`) | ① 결재 상신: `handleSubmitPr` → `useRequisitions.submitRequisition`<br>② 요청 취소: `handleCancelPr` → `useRequisitions.cancelRequisition` | 레거시의존 |
  | `[lang]/orders/request` | `src/app/[lang]/orders/request/components/useRequisitions.ts` | 옛 API · `GET /api/trade/purchase-requests` (`src/app/[lang]/orders/request/components/useRequisitions.ts:46`) | 범용 목록: `/api/v2/r/purchase-requisitions` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>범용 품목: `/api/v2/r/purchase-requisition-lines` (**readOnly**) | ① 구매요청 생성: 옛 `POST /api/trade/purchase-requests` (`:74`) → 대응 v2: **없음** (머리글+행 동시 저장 문서 엔드포인트 `/api/v2/d/purchase-requisitions` 부재; 범용 `POST /api/v2/r/purchase-requisitions`는 머리글만 생성)<br>② 결재 상신: 옛 `POST /api/trade/purchase-requests/${id}/submit` (`:99`) → 대응 v2: `POST /api/v2/purchasing/requisitions/[id]/submit` (`src/app/api/v2/purchasing/requisitions/[id]/submit/route.ts:5`)<br>③ 요청 취소: 옛 `DELETE /api/trade/purchase-requests/${id}` (`:121`) → 대응 v2: `POST /api/v2/r/purchase-requisitions/[id]/cancel` (`src/app/api/v2/r/[resource]/[id]/cancel/route.ts:18`) | 레거시의존 |
  | `[lang]/orders/request` | `src/app/[lang]/orders/request/components/RequisitionFormModal.tsx` | 마스터 품목 v2 훅 · `src/hooks/useMasterItems.ts:27` | 품목: `/api/v2/r/items` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>창고: `/api/v2/r/warehouses` | 구매요청 등록: `onSubmit` prop → 옛 `POST /api/trade/purchase-requests`<br>→ 대응 v2: **없음** (머리글+행 동시 저장 문서 엔드포인트 필요) | 부분 |
  | `trade/purchase-requests/route.ts` | `useRequisitions.ts:46, 74` 호출; Firestore 구매요청 목록/생성 | `GET /api/v2/r/purchase-requisitions` (조회)<br>생성: **없음** (머리글+행 동시 저장 문서 엔드포인트 부재) | `POST /api/v2/d/purchase-requisitions` 등록 필요. |
  | `trade/purchase-requests/[id]/route.ts` | `useRequisitions.ts:121` 호출; Firestore 구매요청 조회/삭제 | `GET /api/v2/r/purchase-requisitions/[id]`<br>취소: `POST /api/v2/r/purchase-requisitions/[id]/cancel` | 취소 상태 전이 라우트로 매핑 가능. |
  | `trade/purchase-requests/[id]/submit/route.ts` | `useRequisitions.ts:99` 호출; 결재선 설정 및 상태를 `SUBMITTED`로 변경 | `POST /api/v2/purchasing/requisitions/[id]/submit` (`src/app/api/v2/purchasing/requisitions/[id]/submit/route.ts:5`) | **v2 엔드포인트 구현 완료**. 클라이언트 훅 호출 전환 필요. |
