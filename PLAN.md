---
intent: "PGR97C-AUTH-ORDERS: 구매·영업·SCM 8개 파일이 v2 를 전역 fetch 로 부르며 Authorization 헤더를 안 붙여 v2 서버가 401 을 준다. 표에 적은 14줄의 fetch 를 PGR96 공통 함수 v2AuthFetch 로 바꾸고, 구매요청 등록의 옛 Firestore 경로 폴백(useRequisitions.ts:107-115)을 없앤다"
risk: medium
base: "b5fe1d5e"
owns:
  - src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx
  - src/app/[lang]/orders/purchase-orders/components/PriceContractsPanel.tsx
  - src/app/[lang]/orders/request/components/useRequisitions.ts
  - src/app/[lang]/orders/request/components/useRequisitions.auth.test.ts
  - src/components/sales/frames/crm/CrmCustomerModal.tsx
  - src/components/sales/frames/crm/CrmLeadModal.tsx
  - src/components/sales/report/useSalesReport.ts
  - src/components/SCM/table/PurchaseOrderTrackingModal.tsx
  - src/hooks/purchaseOrders/useUnreceivedReport.ts
  - REPORT_PGR97C-AUTH-ORDERS.md
owns_source: "클로드 grep 재확인(rebuild/pgr35-all). 바꾸는 줄은 아래 표의 14줄과 useRequisitions.ts:107-115 폴백 블록뿐이다. 새 시험 파일 useRequisitions.auth.test.ts 하나를 만든다. 공통 함수 src/lib/v2/authFetch.ts 는 읽기만 한다."
tests_checked:
  - "8개 파일을 import 하는 단위·화면 시험은 grep 0건이다(tests/pg/w4_purchase_requisition.test.ts 는 이름만 언급하는 서버 PG 시험으로 이 계약의 verify 대상이 아니다). 그래서 새 시험 useRequisitions.auth.test.ts 를 만들고, 주문 폴더 화면 시험은 회귀 확인용으로 verify 에 넣는다"
verify: npx tsc --noEmit -p . && npx vitest run src/app/[lang]/orders/request/components/useRequisitions.auth.test.ts && npx vitest run -c vitest.ui.config.mts --passWithNoTests src/app/[lang]/orders src/components/sales src/components/SCM && node scripts/harness/line-guard.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR97C-AUTH-ORDERS — 구매·영업·SCM v2 호출에 인증 붙이기

## 확정 사실

- v2 서버는 Authorization Bearer 헤더가 없으면 401(src/server/http/defineRoute.ts:24-26). 미들웨어는 /api 를 건너뛴다(src/proxy.ts:173). 아래 14줄은 헤더 없이 보낸다.
- 공통 함수 `v2AuthFetch(input: string, init?: RequestInit): Promise<Response>`(src/lib/v2/authFetch.ts, PGR96)는 Supabase 접근 토큰을 붙이고 Response 를 그대로 돌려준다. 세션이 없으면 받은 인자를 그대로 넘긴다. 일반 객체 headers 는 일반 객체로 둔다.
- 시험 도우미 `fakeAuth(token)`(src/lib/v2/__tests__/fixtures.ts:4) 의 `.provider` 를 `setAuthProviderForTest`(src/lib/v2/auth.ts:16) 에 넘기면 그 토큰의 세션이 생기고 되돌림 함수를 돌려준다.
- useRequisitions.ts:106-115 는 v2 등록이 404·503 이면 옛 `/api/trade/purchase-requests`(Firestore)로 다시 보낸다. v2 로 옮긴 뒤 옛 저장소에 따로 쓰면 목록(v2 에서 읽음, :18)에 안 보이는 요청이 생긴다.

## 바꿀 줄 (14줄, 이 줄의 `fetch(` 만 `v2AuthFetch(` 로)

| 파일 | 줄 |
|---|---|
| src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx | :36, :77 |
| src/app/[lang]/orders/purchase-orders/components/PriceContractsPanel.tsx | :33, :79 |
| src/app/[lang]/orders/request/components/useRequisitions.ts | :18, :27, :40, :97 |
| src/components/sales/frames/crm/CrmCustomerModal.tsx | :69 |
| src/components/sales/frames/crm/CrmLeadModal.tsx | :55 |
| src/components/sales/report/useSalesReport.ts | :34 |
| src/components/SCM/table/PurchaseOrderTrackingModal.tsx | :29 |
| src/hooks/purchaseOrders/useUnreceivedReport.ts | :31, :35 |

같은 파일의 옛 경로 fetch 는 바꾸지 않는다: OrderRequestsPanel.tsx:49·:60·:83·:102, PriceContractsPanel.tsx:58·:88.

## 할 일

### §0 실패하는 시험 먼저 — 새 파일 src/app/[lang]/orders/request/components/useRequisitions.auth.test.ts

`vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))`, afterEach 에서 `vi.unstubAllGlobals()` 와 되돌림 함수 호출. 세션은 `setAuthProviderForTest(fakeAuth('tok-req').provider)`.
- R1 `fetchRequisitionsApi('c1')` → fetch 1번, 첫 인자 `'/api/v2/r/purchase-requisitions'`, `new Headers(init.headers).get('Authorization') === 'Bearer tok-req'`, `.get('x-company-id') === 'c1'`.
- R2 `submitRequisitionApi('id-1', 3, 'c1')` → 첫 인자 `'/api/v2/purchasing/requisitions/id-1/submit'`, method `'POST'`, Authorization `'Bearer tok-req'`, body 가 `JSON.stringify({ row_version: 3 })`.
- R3 `cancelRequisitionApi('id-1', '사유', 'c1')` → 첫 인자 `'/api/v2/r/purchase-requisitions/id-1/cancel'`, Authorization `'Bearer tok-req'`.
- R4 세션 없음(`fakeAuth` 대신 getSession 이 `{ data: { session: null }, error: null }` 인 provider) 에서 `fetchRequisitionsApi('c1')` → Authorization 이 `null`, x-company-id 는 `'c1'`.
- §1 전에 R1~R3 이 실패하는 것을 확인하고 보고서에 적는다.

### §1 표의 줄 교체

- 표의 각 줄에서 `fetch(` 를 `v2AuthFetch(` 로만 바꾼다. 인자·헤더·본문(FormData 포함)·await·then 체인은 그대로.
- 각 파일 import 끝에 `import { v2AuthFetch } from '@/lib/v2/authFetch';` 한 줄을 넣는다.
- 파일마다 `v2AuthFetch(` 개수가 표의 줄 수와 같아야 한다. 보고서에 파일별 개수를 적는다.

### §2 구매요청 등록 폴백 제거 — useRequisitions.ts:106-118

현재:
```ts
      if (!res.ok && (res.status === 404 || res.status === 503)) {
        const fallbackRes = await fetch('/api/trade/purchase-requests', { ... });
        if (!fallbackRes.ok) { ... throw ... }
      } else if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.error || '구매요청서 등록에 실패했습니다.');
      }
```
바꾼 뒤:
```ts
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.error || '구매요청서 등록에 실패했습니다.');
      }
```
그 아래 toast.success·fetchRequisitions·return true 는 그대로.

### §3 보고서·커밋

REPORT_PGR97C-AUTH-ORDERS.md 에 §0 실패 출력 요약, 파일별 개수, §2 전후 코드, verify 각 명령 결과. 바뀐 파일 전부와 보고서를 한 커밋으로 `git commit -m "PGR97C-AUTH-ORDERS: 구매·영업 v2 호출 Supabase 인증, 구매요청 옛 폴백 제거"`.

## 금지

- 표에 없는 줄, 특히 옛 경로 fetch(위 '바꾸지 않는다' 목록)를 바꾸지 마라(src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx:49).
- §2 외의 폴백·분기를 지우지 마라. OrderRequestsPanel 의 v2 실패 시 옛 목록 조회(:49)는 이 계약에서 그대로 둔다(src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx:49).
- 호출부에서 토큰을 직접 꺼내 헤더를 손으로 만들지 마라 — v2AuthFetch 하나로만(src/lib/v2/authFetch.ts:1).
- 기존 시험을 고치거나 지우지 마라. src/lib/v2/** 를 고치지 마라. 백그라운드 실행·push·배포 금지(PLAN.md:1).
