---
intent: "PGR39-FIX — 묶음 보정 3건. (1) PGR38-ID3 이 시험 목에 맞추려고 넣은 'getAccessSession 오류면 apiFetch 로 다시 부르기' 대체 경로 9곳 제거, 시험은 v2Fetch 를 목으로 대체 (2) PGR37-UU2 포털 출고 목록이 서버에 없는 응답 모양을 읽는 것 보정 (3) src/lib/v2/__tests__ 화면 시험이 어떤 vitest 설정에도 안 잡히는 것 보정"
risk: medium
bundle: "소형 보정 3건 묶음 — 규칙 8"
owns:
  - "src/hooks/sales/useSalesOrderActions.ts"
  - "src/hooks/sales/useSalesReturns.ts"
  - "src/hooks/usePurchaseOrders.ts"
  - "src/hooks/usePurchaseOrders.parts.ts"
  - "src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts"
  - "src/hooks/approval-dashboard/approvalActions.test.ts"
  - "src/hooks/useOrdersBranchScope.test.ts"
  - "src/lib/v2/__tests__/idem_b1.ui.test.tsx"
  - "src/lib/v2/__tests__/idem_b2.ui.test.tsx"
  - "src/lib/v2/__tests__/idem_b3.ui.test.tsx"
  - "src/lib/v2/__tests__/idem_b4.ui.test.tsx"
  - "src/lib/v2/__tests__/idem_b5.ui.test.tsx"
  - "src/lib/v2/__tests__/idem_b6.ui.test.tsx"
  - "src/lib/v2/__tests__/idem_b7.ui.test.tsx"
  - "src/components/approval/__tests__/w4ApprovalDelegations.ui.test.tsx"
  - "vitest.ui.config.mts"
  - "src/app/[lang]/portal/page.tsx"
  - "src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx"
  - "REPORT_PGR39-FIX.md"
owns_source: "클로드 확인(11-10 21:50). 레인은 rebuild/pgr35-all 에 rebuild/pgr38-id3 과 rebuild/pgr37-uu2 를 병합한 상태(6bb24cf0). 대체 경로 9곳은 git grep 으로 확인한 줄 번호. 서버 출고 목록 응답은 src/server/portal/w4/shipments.ts:10 의 rows 와 total, 행 모양은 src/server/portal/w4/types.ts 의 PortalShipmentDto(id, document_no, sales_order_id, carrier_id, tracking_no, shipped_at, delivered_at, status). 거래명세서는 src/server/portal/w4/deliveryNote.ts:76 에서 shipment_no 를 이미 document_no 로 바꿔 주므로 손대지 않는다. v2Fetch 목 선례는 src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx:9. vitest.ui.config.mts include 에 src/lib/v2 아래 .ui.test.tsx 패턴이 없어 idem_b1~b7 이 정식 실행 0건. idem_b4 는 w4ApprovalDelegations.ui.test.tsx:37 에서 import 하는 우회로 돌고 있다."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.ui.config.mts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**단언 삭제·완화·skip 금지, 기능 삭제 금지, 서버(src/app/api/**·src/server/**) 수정 금지. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 1 (먼저) — 시험이 실제로 돌게
1. `vitest.ui.config.mts` 의 `include` 배열에 `'src/lib/v2/**/*.ui.test.tsx'` 한 줄을 추가한다. 다른 줄은 건드리지 않는다.
2. `src/components/approval/__tests__/w4ApprovalDelegations.ui.test.tsx:37` 의 `import '@/lib/v2/__tests__/idem_b4.ui.test';` 한 줄을 지운다(이제 정식 설정이 idem_b4 를 직접 잡으므로 두 번 돈다). 그 파일의 다른 줄은 건드리지 않는다.
3. `npx vitest run -c vitest.ui.config.mts src/lib/v2/__tests__` 를 돌려 **idem_b1~b7 파일 7개가 실행되는지**(0건 아님) 확인하고 결과 건수를 REPORT 에 적는다. 이 시점에 idem_b1~b7 중 실패가 있으면 그 시험 이름과 오류 첫 줄을 REPORT 에 적고, 할 일 3 의 방식(v2Fetch 목)으로만 고친다.

## 할 일 2 — 시험 목에 맞춘 대체 경로 제거 (PGR38-ID3)
아래 9곳은 모두 `v2Fetch` 가 던진 오류의 message 에 "getAccessSession" 이 들어 있으면 `apiFetch` 로 같은 요청을 다시 보내는 분기다. 운영에서 v2 세션이 없을 때 옛 클라이언트로 다시 보내 v2 인증 경계를 우회하므로 금지된 패턴이다.
| 파일:줄 | 고칠 모양 |
|---|---|
| src/hooks/sales/useSalesOrderActions.ts:47-56 | `try { await v2Fetch(...) } catch (fetchErr) { if (... "getAccessSession" ...) {...} else throw }` 전체를 `await v2Fetch(path, { method, branchId: form.branch_id \|\| undefined, headers, body });` 한 줄로 |
| src/hooks/sales/useSalesOrderActions.ts:87 근처 | 위와 같은 모양으로 v2Fetch 호출 한 줄만 남긴다 |
| src/hooks/sales/useSalesReturns.ts:99-108 | 안쪽 try/catch 를 없애고 `const data = await v2Fetch<SubmitSalesReturnResponse>(path, { method, headers, body });` |
| src/hooks/usePurchaseOrders.ts:95 근처, :127 근처 | v2Fetch 호출만 남긴다 |
| src/hooks/usePurchaseOrders.parts.ts:52 근처, :73 근처, :120 근처 | v2Fetch 호출만 남긴다. :73 은 cancel 호출의 같은 분기 |
| src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts:157-163 | `await v2Fetch(path, { method, companyId: companyId \|\| undefined, headers, body: bodyStr });` 한 줄로 |
- 멱등키 ref 처리(성공 뒤에만 null)는 그대로 둔다. 바깥 try/catch 의 오류 문구·toast 는 그대로 둔다.
- 이 파일들에서 `apiFetch` 가 더 이상 안 쓰이면 그 import 만 지운다. 훅 매개변수로 받는 `apiFetch` 는 지우지 않는다(호출부가 owns 밖).
- 완료 조건: `git grep -n 'includes("getAccessSession")' -- src` 출력 0줄.

## 할 일 3 — 시험은 v2Fetch 를 목으로
- `src/hooks/approval-dashboard/approvalActions.test.ts`, `src/hooks/useOrdersBranchScope.test.ts`, `src/lib/v2/__tests__/idem_b3.ui.test.tsx` 가 할 일 2 뒤에 실패하면, 각 파일 위쪽에 `vi.mock('@/lib/v2/client', ...)` 로 `v2Fetch: vi.fn()` 을 두고(선례 src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx:9), 지금 apiFetch 목에 걸던 기대(경로·method·Idempotency-Key 헤더·호출 횟수)를 **같은 값으로** v2Fetch 목 호출 인자에 건다. 기대값을 바꾸거나 단언 개수를 줄이지 않는다.
- idem_b3 의 "실패 후 재시도는 같은 키" 단언은 v2Fetch 목이 첫 호출에 reject, 둘째 호출에 resolve 하도록 해서 두 호출의 Idempotency-Key 가 같음을 단언한다.

## 할 일 4 — 포털 출고 목록 응답 모양 (PGR37-UU2)
- `src/app/[lang]/portal/page.tsx` 의 `fetchV2PortalShipments`(34-43줄 근처): `return data.shipments || data.rows || [];` 를 지우고, `data.rows` 를 화면 타입 `PortalShipmentSummaryView` 로 바꿔 돌려준다. 대응: `id`=id, `shipment_no`=document_no, `created_at`=shipped_at ?? '', `status`=status, `carrier_name`='' (서버 DTO 에 운송사 이름이 없다), `tracking_number`=tracking_no ?? '', `delivered_at`=delivered_at ?? undefined. `data.shipments` 를 읽는 대체 경로는 남기지 않는다. `data.rows` 가 배열이 아니면 빈 배열.
- `src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx:99-110, 148-152` 의 출고 목록 가짜 응답을 서버 실제 모양 `{ rows: [{ id, document_no, sales_order_id: null, carrier_id: null, tracking_no, shipped_at, delivered_at: null, status }], total: 1 }` 으로 바꾼다. 화면에 보이는 문구(문서번호·운송장번호·날짜)에 거는 단언은 **값 그대로** 유지한다(가짜 응답의 document_no 를 지금 단언하는 shipment_no 값과 같게 둔다).
- 시험 하나 추가(같은 파일, 새 it): 가짜 응답이 `{ shipments: [...] }`(옛 모양)이면 출고 목록 항목이 0개로 보이는지 단언 — 옛 모양을 읽는 대체 경로가 없다는 증거.
- 요약 응답에 as_of 가 없는 것은 page.tsx:118 이 이미 대체 문구로 처리하므로 손대지 않는다.

## 보고
REPORT_PGR39-FIX.md: 할 일마다 바뀐 파일:줄, `git grep -n 'includes("getAccessSession")' -- src` 출력, 할 일 1·3 의 실행 건수, verify 각 명령의 exit code.

## 금지할 쉬운 길
- src/hooks/usePurchaseOrders.parts.ts:52 등 9곳의 대체 경로를 다른 조건(예: `err.code`, `typeof window`)으로 바꿔 남기는 것.
- 시험에서 `process.env.VITEST` 나 전역 플래그로 운영 코드 분기를 만드는 것.
- portal 시험 가짜 응답에 `shipments`·`rows` 를 둘 다 넣어 통과시키는 것.
- 할 일 1 에서 include 패턴을 `src/**/*.ui.test.tsx` 처럼 넓히는 것.
