---
intent: "PGR31-PU4 — 조사 보고서(ag-inv-pu/REPORT_AG-INV-PU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/orders/purchase-orders/page.tsx"
  - "src/app/[lang]/orders/purchase-orders/components/PurchaseOrdersContent.tsx"
  - "src/hooks/usePurchaseOrders.ts"
  - "src/hooks/usePurchaseOrders.parts.ts"
  - "src/components/SCM/PurchaseOrderTable.tsx"
  - "src/components/SCM/table/PurchaseOrderRow.tsx"
  - "src/components/SCM/table/PurchaseOrderDetailModal.tsx"
  - "src/components/SCM/table/PurchasePaymentInput.tsx"
  - "tests/e2e/w4/purchase_order_lifecycle.spec.ts"
  - "tests/pg/w4_purchase_order_lifecycle.test.ts"
  - "REPORT_PGR31-PU4.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 2
prior_failure:
  - "1차: tests/e2e/w4/purchase_order_lifecycle.spec.ts:84 가 expect(...).toBeVisible().catch(() => {}) 로 단언 실패를 삼켜 시험이 아무것도 검증하지 않을 수 있다."
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### [P-U4] 발주서 목록·결재·상세 및 생명주기 연결 계약 (6개 파일)
- **intent**: 발주 목록 실시간 구독을 `/api/v2/r/purchase-orders`로 전환하고 결재 엔진 연동
- **owns**:
  - `src/app/[lang]/orders/purchase-orders/page.tsx`
  - `src/app/[lang]/orders/purchase-orders/components/PurchaseOrdersContent.tsx`
  - `src/hooks/usePurchaseOrders.ts`
  - `src/hooks/usePurchaseOrders.parts.ts`
  - `src/components/SCM/PurchaseOrderTable.tsx`
  - `src/components/SCM/table/PurchaseOrderRow.tsx`
  - `src/components/SCM/table/PurchaseOrderDetailModal.tsx`
  - `src/components/SCM/table/PurchasePaymentInput.tsx`
  - `tests/e2e/w4/purchase_order_lifecycle.spec.ts` (신규 제안)
  - `tests/pg/w4_purchase_order_lifecycle.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should fetch purchase orders from v2 and approve via /api/v2/engines/approval/act`
  - 단언:
    - `expect(ordersRes.status).toBe(200)` (GET `/api/v2/r/purchase-orders`)
    - `expect(approveRes.status).toBe(200)` (POST `/api/v2/engines/approval/act`)
    - `expect(approveRes.body.status).toBe('APPROVED')`
- **서버가 "없음"이라 막히는 항목**:
  - 사유 입력 기반 잔량 마감(`requestClosePO`)은 P-S의 `/api/v2/purchasing/orders/[id]/close` 배포 후 연결 가능.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/orders/purchase-orders` | `src/app/[lang]/orders/purchase-orders/components/PurchaseOrdersContent.tsx` | 훅 호출 · `src/hooks/usePurchaseOrders.ts:20` | 범용: `/api/v2/r/purchase-orders` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>문서: `/api/v2/d/purchase-orders` (`src/app/api/v2/d/[doc]/route.ts:7`) | 탭 전환 및 자식 컴포넌트 상태 위임 | 레거시의존 |
  | `[lang]/orders/purchase-orders` | `src/hooks/usePurchaseOrders.ts` | **Firestore 직접** · `Companies/{company_code}/PurchaseOrders` onSnapshot (`src/hooks/usePurchaseOrders.ts:35, 40`)<br>**Firestore 직접** · `Companies/{company_code}/Clients` getDocs (`:72`) | 목록: `/api/v2/r/purchase-orders` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>공급처: `/api/v2/r/parties` (`src/app/api/v2/r/[resource]/route.ts:11`) | ① 발주 생성(`createPO`): 옛 `POST /api/trade/purchase-orders` (`:99`) → 대응 v2: `POST /api/v2/d/purchase-orders`<br>② 결재 승인(`approvePO`): 옛 `POST /api/scm/purchase-orders/approve` (`:133`) → 대응 v2: `POST /api/v2/engines/approval/act` (`src/app/api/v2/engines/approval/act/route.ts:5`) | 레거시의존 |
  | `[lang]/orders/purchase-orders` | `src/hooks/usePurchaseOrders.parts.ts` | **Firestore 직접** · `Companies/{company_code}/PurchaseOrders/{poId}/Items` getDocs (`src/hooks/usePurchaseOrders.parts.ts:8`) | 품목: `/api/v2/r/purchase-order-lines` (`src/app/api/v2/r/[resource]/route.ts:11`, **readOnly**)<br>문서행: `/api/v2/d/purchase-orders/[id]/lines` (`src/app/api/v2/d/[doc]/[id]/lines/route.ts:11`) | ① 잔량 마감(`requestClosePO`): 옛 `POST /api/scm` (`action: CLOSE_PO`, `:44`) → 대응 v2: **없음** (취소는 `POST /api/v2/purchasing/orders/[id]/cancel`)<br>② 지급 처리(`requestMarkPOPaid`): 옛 `POST /api/scm` (`action: MARK_PO_PAID`, `:73`) → 대응 v2: 3자대사 `POST /api/v2/purchasing/matches` (`src/app/api/v2/purchasing/matches/route.ts:5`) | 레거시의존 |
  | `[lang]/orders/purchase-orders` | `src/components/SCM/PurchaseOrderTable.tsx` | Props 전달 (`orders`, `onGetItems`, `onApprove`) | 범용: `/api/v2/r/purchase-orders` (`src/app/api/v2/r/[resource]/route.ts:11`) | 결재 승인 핸들러 연결 | 레거시의존 |
  | `[lang]/orders/purchase-orders` | `src/components/SCM/table/PurchaseOrderRow.tsx` | Props 전달 (`po`, `appUser`) | 범용: `/api/v2/r/purchase-orders` (`src/app/api/v2/r/[resource]/route.ts:11`) | ① 일반 승인: `onApprove` → 옛 `POST /api/scm/purchase-orders/approve`<br>② 결재 예약: `onReserve` → 옛 `POST /api/scm/purchase-orders/approve`<br>→ 대응 v2: `POST /api/v2/engines/approval/act` (`src/app/api/v2/engines/approval/act/route.ts:5`) | 레거시의존 |
  | `[lang]/orders/purchase-orders` | `src/components/SCM/table/PurchaseOrderDetailModal.tsx` | 훅 호출 · `src/hooks/usePurchaseOrders.ts:20`<br>품목 조회 · `fetchPOItems` (Firestore) | 범용 품목: `/api/v2/r/purchase-order-lines` (**readOnly**)<br>문서 품목: `/api/v2/d/purchase-orders/[id]/lines` | ① 잔량 마감: `closePO` → 대응 v2: **없음** (취소는 `/api/v2/purchasing/orders/[id]/cancel`)<br>② 대금 지급: `markPOPaid` → 대응 v2: `POST /api/v2/purchasing/matches`<br>③ PDF 저장: 클라이언트 html2canvas/pdf | 레거시의존 |
  | `scm/purchase-orders/approve/route.ts` | `usePurchaseOrders.ts:133` 호출; Firestore 트랜잭션으로 PO 결재선 갱신 | `POST /api/v2/engines/approval/act` (`src/app/api/v2/engines/approval/act/route.ts:5`) 또는 `POST /api/v2/d/purchase-orders/[id]/confirm` | v2 결재 엔진이 준비되어 있으므로, 클라이언트 훅의 엔드포인트 전환만으로 이전 가능. |
  | `trade/purchase-orders/route.ts` | `usePurchaseOrders.ts:99` 호출; Firestore 트랜잭션 발주서 생성 | `POST /api/v2/d/purchase-orders` (`src/app/api/v2/d/[doc]/route.ts:7`) | v2 문서 엔진(`sampleDocuments`에 `purchase-orders` 등록 완료)으로 대체 가능. |

## 보정 (attempt 2) — 이 절만 한다. 화면·훅·PG 시험은 그대로 둔다
1. tests/e2e/w4/purchase_order_lifecycle.spec.ts:84 의 `.catch(() => {})` 를 지워 단언이 실패하면 시험이 실패하게 한다. 같은 파일에 `expect(` 뒤에 `.catch(` 가 붙은 줄이 더 있으면 전부 같은 처리(파일:줄을 REPORT 에).
2. 그래서 시험이 실패하면 단언을 빼지 말고 화면 코드(owns 안)를 고쳐 'PO-2026-9001' 이 실제로 보이게 한다. 가짜 응답이 그 발주를 돌려주는데도 화면에 안 보이면 원인 파일:줄을 REPORT 에 적는다.
3. 검증: npx playwright test tests/e2e/w4/purchase_order_lifecycle.spec.ts (pgr30-pu2 처럼 E2E_BASE_URL=http://127.0.0.1:3000 로 개발 서버를 띄워서), npx tsc --noEmit. 요약 줄 원문을 REPORT 끝 "보정 검증" 에. 서버를 못 띄우면 오류 원문을 적고 멈춘다.
### 보정 금지
- 단언 삭제, `.catch` 로 다시 감싸기, test.skip, 기다림 시간 늘리기로 통과시키기.
