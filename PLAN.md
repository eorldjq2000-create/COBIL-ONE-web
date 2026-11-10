---
intent: "PGR30-PU3 — 조사 보고서(ag-inv-pu/REPORT_AG-INV-PU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx"
  - "src/components/SCM/PurchaseOrderForm.tsx"
  - "src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts"
  - "src/components/SCM/purchase-order/POApprovalLineSection.tsx"
  - "src/components/SCM/purchase-order/POItemsTable.tsx"
  - "src/components/SCM/purchase-order/usePOCreditRisk.ts"
  - "src/components/finance/CreditRiskAlarmBanner.tsx"
  - "tests/e2e/w4/purchase_order_form.spec.ts"
  - "tests/pg/w4_purchase_order_form.test.ts"
  - "REPORT_PGR30-PU3.md"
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

### [P-U3] 발주서(PO) 등록 폼 및 결재선·신용위험 연결 계약 (6개 파일)
- **intent**: 발주서 기안 폼에서 Firestore Users 직접 쿼리를 제거하고 `/api/v2/hr/employees` 및 `/api/v2/d/purchase-orders`로 전환
- **owns**:
  - `src/components/SCM/PurchaseOrderForm.tsx`
  - `src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts`
  - `src/components/SCM/purchase-order/POApprovalLineSection.tsx`
  - `src/components/SCM/purchase-order/POItemsTable.tsx`
  - `src/components/SCM/purchase-order/usePOCreditRisk.ts`
  - `src/components/finance/CreditRiskAlarmBanner.tsx`
  - `tests/e2e/w4/purchase_order_form.spec.ts` (신규 제안)
  - `tests/pg/w4_purchase_order_form.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should load staff from /api/v2/hr/employees and create purchase order via /api/v2/d/purchase-orders`
  - 단언:
    - `expect(staffFetchUrl).toBe('/api/v2/hr/employees')`
    - `expect(createPoRes.status).toBe(201)` (POST `/api/v2/d/purchase-orders`)
    - `expect(createPoRes.body.header.po_number).toMatch(/^PO-/ )`
    - `expect(createPoRes.body.lines.length).toBeGreaterThan(0)`
- **서버가 "없음"이라 막히는 항목**:
  - 국세청 거래처 상태 실시간 조회 v2 부재 (신용 감지 실패 시 차단하지 않고 경고만 표시하도록 프론트엔드 폴백 적용 필요).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/orders/purchase-orders` | `src/components/SCM/PurchaseOrderForm.tsx` | 로직 훅 호출 · `src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts:49` | 문서: `/api/v2/d/purchase-orders` (`src/app/api/v2/d/[doc]/route.ts:7`) | 기안 상신: `onCreate` prop → `POST /api/v2/d/purchase-orders` | 레거시의존 |
  | `[lang]/orders/purchase-orders` | `src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts` | **Firestore 직접** · `Users` getDocs (`src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts:56`)<br>옛 API · `GET /api/scm/price-master?item_id=...` (`:103`) | 직원: `/api/v2/hr/employees` (`src/app/api/v2/hr/employees/route.ts:4`) 또는 `/api/v2/r/employees`<br>단가: `/api/v2/r/price-lists` (`src/app/api/v2/r/[resource]/route.ts:11`) | 기안 상신: `handleSubmit` → `onCreate` (`createPO`) | 레거시의존 |
  | `[lang]/orders/purchase-orders` | `src/components/SCM/purchase-order/usePOCreditRisk.ts` | 옛 API · `POST /api/external-apis/nts` (`src/lib/scm/ntsBusinessApi.ts:63`) | 대응 v2: **없음** (국세청 사업자 진위/상태조회 전용 v2 없음; 공용 외부 송신 경계 필요) | 쓰기 없음 (실시간 위험 판정 결과 반환) | 레거시의존 |
  | `[lang]/orders/purchase-orders` | `src/components/SCM/purchase-order/POApprovalLineSection.tsx` | Props 전달 (`availableStaff`, `selectedApproverIds`) | 결재엔진: `/api/v2/engines/approval/submit` (`src/app/api/v2/engines/approval/submit/route.ts:5`) | 쓰기 없음 (결재선 선택 로컬 상태) | 레거시의존 |
  | `[lang]/orders/purchase-orders` | `src/components/SCM/purchase-order/POItemsTable.tsx` | Props 전달 (`items`, `submitting`) | 품목: `/api/v2/r/items` (`src/app/api/v2/r/[resource]/route.ts:11`) | 쓰기 없음 (품목 추가/삭제 로컬 상태) | 레거시의존 |
- 화면 시험을 tests/ui·tests/finance 같은 수집 경로 밖에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx 다 — 화면 시험은 src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx 에 쓰고 `npx vitest run -c vitest.ui.config.mts` 전체 실행 결과에 그 파일 이름이 찍힌 원문을 REPORT 에 붙인다.
- tests/e2e 의 page.route 가짜 응답이 메서드나 x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect. 가짜 응답은 메서드·x-company-id 가 틀리면 400 을 주고, 요청 횟수는 시험 끝에서 바깥 변수로 단언한다.
