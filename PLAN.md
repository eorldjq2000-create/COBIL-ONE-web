---
intent: "PGR98-SALESORDERS: 판매주문 화면 훅이 회사 코드가 있으면(=로그인한 모든 사용자) 옛 Firestore SalesOrders 를 구독하고 v2 조회는 건너뛴다. Firestore 구독을 지우고 v2 목록(sales-orders·parties)과 v2 실시간 갱신으로 바꾸며, v2 행을 화면 모양(거래처명·금액·상태)으로 옮기는 매핑을 고친다"
risk: medium
base: "13f9623d"
owns:
  - src/hooks/useSalesOrders.ts
  - src/hooks/sales-orders/salesOrderTypes.ts
  - src/hooks/useOrdersBranchScope.test.ts
  - src/app/[lang]/orders/sales-orders/__tests__/salesOrdersV2.ui.test.tsx
  - REPORT_PGR98-SALESORDERS.md
owns_source: "클로드 조사(rebuild/pgr35-all 13f9623d). 판매주문 데이터는 훅 useSalesOrders.ts 한 곳이 가져오고 화면 SalesOrdersContent.tsx:14 가 그 반환값만 쓴다. 매핑 함수는 salesOrderTypes.ts. 이 훅을 시험하는 파일은 useOrdersBranchScope.test.ts 하나(:7, :80-113)다. 새 시험 파일 하나를 만든다. 화면·표 컴포넌트(SalesOrderTable.tsx 등)와 useSalesOrders.parts.ts 는 읽기만 한다."
tests_checked:
  - "useSalesOrders 를 import 하는 시험은 src/hooks/useOrdersBranchScope.test.ts 뿐이다(:7 import, :80-95 'useSalesOrders off (ALL): onSnapshot 1회', :97-113 'useSalesOrders on ([BR_1, 공통]): subscribeScoped'). 두 시험은 지우는 Firestore 구독을 단언하므로 §4 대로 새 파일의 v2 시험(S1·S8)으로 대체한다. 같은 파일의 usePurchaseOrders·useSalesCatalogData 시험(:115-)은 그대로 통과해야 한다. mapSalesOrderDoc 은 useSalesOrders.ts:8 만 쓴다(grep 확인). 화면 시험 src/app/[lang]/orders/__tests__/ordersDashboard.ui.test.tsx 는 analytics 만 다룬다"
verify: npx tsc --noEmit -p . && npx vitest run src/hooks/useOrdersBranchScope.test.ts src/hooks/sales-orders && npx vitest run -c vitest.ui.config.mts src/app/[lang]/orders && node scripts/harness/line-guard.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR98-SALESORDERS — 판매주문 훅 Firestore → v2

## 확정 사실 (rebuild/pgr35-all 13f9623d)

- src/hooks/useSalesOrders.ts (184줄):
  - :5-7 `import { db } from "@/lib/firebase"`, `import { collection, query, orderBy, limit } from "firebase/firestore"`, `import { subscribeScoped } from "@/lib/branch/clientScope"`. :8 `mapSalesOrderDoc` import.
  - :23-41 `appUser.company_code` 가 있으면 `Companies/{cc}/SalesOrders` 를 onSnapshot(subscribeScoped)으로 구독.
  - :43-69 `fetchOrders` 와 :71-83 `fetchClients` 는 :44·:72 `if (appUser?.company_code) return;` 때문에 회사 코드가 있으면 아무것도 안 한다. 로그인 사용자는 회사 코드가 항상 있다(src/contexts/auth/fromMeProfile.ts:17 `company_code: profile.company.code`). 그래서 v2 경로는 죽어 있고 화면은 옛 Firestore 를 본다.
  - :47 `v2List("sales-orders", { limit: 50, offset: 0 })`, :48-60 행 매핑(:52 `row.party_name || row.recipient_name`, :55 `Number(row.total_amount ?? 0)`, :57 `row.status || "PENDING"`, :58 `row.created_at || new Date().toISOString()`), :74 `v2List("parties", { limit: 100 })`, :75-78 거래처 매핑(`trade_name || legal_name || party_code || "이름 없음"`).
  - :85-88 첫 로드, :90-140 `createOrder`(v2Mutate POST /api/v2/sales-orders — 그대로 둔다), :142-144 `getOrderItems`, :146-172 `loadMore`(:150 `v2List("sales-orders", { limit: 50, offset })`, :151-163 같은 매핑 복사본).
- v2 `sales-orders` 목록 열: src/server/resources/domains/sales_purchase_sales_orders.ts:36-44 `document_no, party_id, order_date, delivery_due_date, currency_code, total_amount_krw, status` + 자동 열 `id, row_version`(src/server/resources/sql.ts:26-32). `party_name`·`total_amount`·`created_at`·`memo`·`quotation_id` 는 목록에 없다. 정렬은 created_at DESC(sql.ts:60). resourceType 은 `sales_order`(:20).
- v2 상태값은 DRAFT·APPROVED·PARTIALLY_FULFILLED·FULFILLED·CANCELLED 인데 화면 타입은 `"PENDING" | "SHIPPED" | "CANCELLED"`(src/hooks/sales-orders/salesOrderTypes.ts:23)이고 표가 SHIPPED='출고 완료', PENDING='출고 대기', 그 밖='취소됨' 으로 그린다(src/components/SCM/SalesOrderTable.tsx:65-69, :131-134). 그래서 지금 v2 행이 오면 FULFILLED·DRAFT 등이 전부 '취소됨' 으로 보인다.
- salesOrderTypes.ts:34-49 `mapSalesOrderDoc`(Firestore 문서용)은 useSalesOrders.ts:8 만 쓴다.
- 실시간: src/hooks/v2/useV2Realtime.ts:6 `useV2Realtime(companyId, resourceTypes, refetch)`. 같은 모듈의 출하 화면이 `useV2Realtime(appUser?.company_code, ["shipment"], fetchShipments)`(src/app/[lang]/orders/shipments/components/ShipmentsContent.tsx:56), 목록은 `v2List<any>("shipments", { limit: 200 }, { companyId: cc })`(:29) 로 부른다.
- v2List 시그니처: src/lib/v2/client.ts:122 `v2List(resource, params, init)` — init.companyId 가 x-company-id 헤더가 된다(:66).
- 시험 src/hooks/useOrdersBranchScope.test.ts: :7 `import { useSalesOrders }`, :80-95·:97-113 Firestore 구독 단언 두 개. :23-28 react 를 흉내(useState·useEffect·useCallback·useRef 만)내므로 이 파일에서는 훅을 렌더링 없이 부른다.

## 할 일

### §0 실패하는 시험 먼저 — 새 파일 src/app/[lang]/orders/sales-orders/__tests__/salesOrdersV2.ui.test.tsx

`renderHook`·`waitFor`·`act` 는 `@testing-library/react` 에서. 흉내: `@/contexts/AuthContext`(`useAuth: vi.fn()`), `@/lib/v2/client`(`v2List: vi.fn()`, `v2Mutate: vi.fn()` — v2List 는 resource 이름으로 응답을 고른다), `@/hooks/v2/useV2Realtime`(`useV2Realtime: vi.fn()`), `sonner`(`toast: { error: vi.fn(), success: vi.fn() }`), `firebase/firestore`(`onSnapshot: vi.fn(() => vi.fn())` 와 collection·query·orderBy·limit 빈 함수). 기본 응답: sales-orders → `{ rows: [{ id: 'so-1', document_no: 'SO-0001', party_id: 'p1', order_date: '2026-11-18', delivery_due_date: '2026-11-30', currency_code: 'KRW', total_amount_krw: '132000', status: 'FULFILLED', row_version: 1 }] }`, parties → `{ rows: [{ id: 'p1', trade_name: '한빛상사' }] }`. useAuth 기본값 `{ appUser: { company_code: 'COMP_1' }, currentViewBranchId: null }`.

- S1 첫 로드에 v2List 가 정확히 두 번: `('sales-orders', { limit: 50, offset: 0 }, { companyId: 'COMP_1' })`, `('parties', { limit: 100 }, { companyId: 'COMP_1' })`. `onSnapshot` 0번.
- S2 `result.current.salesOrders[0]` 가 `{ id: 'so-1', order_number: 'SO-0001', client_id: 'p1', client_name: '한빛상사', estimate_id: null, estimate_number: null, total_amount: 132000, delivery_date: '2026-11-30', status: 'SHIPPED', created_at: '2026-11-18', memo: '' }` 와 `toEqual`. `result.current.clients` 가 `[{ id: 'p1', client_name: '한빛상사' }]`.
- S3 `mapV2SalesOrderStatus` 를 salesOrderTypes 에서 직접 import 해 표 검사: DRAFT→'PENDING', APPROVED→'PENDING', PARTIALLY_FULFILLED→'PENDING', FULFILLED→'SHIPPED', CANCELLED→'CANCELLED', undefined→'PENDING'.
- S4 useAuth `{ appUser: { company_code: null } }` → v2List 0번, `loading` 이 false 가 된다.
- S5 `useV2Realtime` 이 `('COMP_1', ['sales_order'], <함수>)` 로 불린다. 그 세 번째 인자를 `act` 안에서 부르면 v2List('sales-orders', …) 호출이 한 번 더 늘어난다.
- S6 sales-orders 응답이 50행이면 `hasMore` true, `act(() => result.current.loadMore())` 뒤 마지막 호출이 `('sales-orders', { limit: 50, offset: 50 }, { companyId: 'COMP_1' })`.
- S7 거래처 목록에 없는 party_id 행 → `client_name` 이 `''`(오류 없음).
- S8 `setClientBranchScope(['BR_1', '공통'])`(`@/lib/branch/clientScope`) 후 첫 로드 → v2List 인자가 S1 과 완전히 같다(지점 필터를 요청에 붙이지 않는다 — 서버 RLS 에 맡긴다. usePurchaseOrders 시험 useOrdersBranchScope.test.ts:131-145 와 같은 원칙). afterEach 에서 `setClientBranchScope('ALL')`.

### §1 src/hooks/sales-orders/salesOrderTypes.ts

:34-49 `mapSalesOrderDoc` 를 지우고 아래 둘로 바꾼다(:1-32 타입은 그대로).
```ts
export function mapV2SalesOrderStatus(status: unknown): SalesOrder['status'] {
  if (status === 'FULFILLED') return 'SHIPPED';
  if (status === 'CANCELLED') return 'CANCELLED';
  return 'PENDING';
}

export function mapV2SalesOrderRow(row: any, clientNames: ReadonlyMap<string, string>): SalesOrder {
  const partyId = row.party_id ? String(row.party_id) : '';
  return {
    id: String(row.id),
    order_number: row.document_no || `SO-${String(row.id).substring(0, 8)}`,
    client_id: partyId,
    client_name: clientNames.get(partyId) || row.party_name || row.recipient_name || '',
    estimate_id: row.quotation_id || null,
    estimate_number: null,
    total_amount: Number(row.total_amount_krw ?? row.total_amount ?? 0),
    delivery_date: row.delivery_due_date || '',
    status: mapV2SalesOrderStatus(row.status),
    created_at: row.created_at || row.order_date || '',
    memo: row.memo || '',
  };
}
```

### §2 src/hooks/useSalesOrders.ts

- :5-7 import 세 줄을 지운다. :8 의 `mapSalesOrderDoc` 를 `mapV2SalesOrderRow` 로 바꾼다. `import { useV2Realtime } from "@/hooks/v2/useV2Realtime";` 를 추가한다.
- :23-41 Firestore 구독 useEffect 를 지운다.
- `const clientNamesRef = useRef<Map<string, string>>(new Map());` 를 상태 선언 옆에 둔다.
- :43-69 `fetchOrders` 를 이렇게 바꾼다: `const cc = appUser?.company_code; if (!cc) { setLoading(false); return; }` → `setLoading(true)` → `const [ordersRes, partiesRes] = await Promise.all([v2List<any>("sales-orders", { limit: 50, offset: 0 }, { companyId: cc }), v2List<any>("parties", { limit: 100 }, { companyId: cc })]);` → 거래처 매핑(:75-78 식 그대로)으로 `setClients(mapped)` 하고 `clientNamesRef.current = new Map(mapped.map((c) => [c.id, c.client_name]))` → `const orders = (ordersRes.rows || []).map((row: any) => mapV2SalesOrderRow(row, clientNamesRef.current));` → `setSalesOrders(orders); setOffset(orders.length); setHasMore(orders.length === 50);`. catch·finally 는 지금과 같다. 의존성 `[appUser?.company_code]`.
- :71-83 `fetchClients` 를 지운다(fetchOrders 에 합쳤다). :85-88 을 `useEffect(() => { fetchOrders(); }, [fetchOrders]);` 로.
- 그 아래에 `useV2Realtime(appUser?.company_code, ["sales_order"], fetchOrders);`.
- :146-172 `loadMore`: :150 을 `v2List<any>("sales-orders", { limit: 50, offset }, { companyId: appUser?.company_code ?? undefined })` 로, :151-163 매핑 복사본을 `(res.rows || []).map((row: any) => mapV2SalesOrderRow(row, clientNamesRef.current))` 로 바꾼다.
- :90-140 createOrder, :142-144 getOrderItems, :174-183 반환값 모양은 바꾸지 않는다.

### §3 src/hooks/useOrdersBranchScope.test.ts

- :7 `import { useSalesOrders } from './useSalesOrders';` 를 지운다.
- :80-95, :97-113 두 시험을 지운다. 대체 단언은 §0 의 S1(onSnapshot 0번·지점 없는 요청)과 S8(지점 범위에서도 같은 요청)이다. 보고서에 '지운 시험 2개 → 대체 S1·S8' 을 적는다.
- 그 밖의 줄(firebase 흉내 :30·:40-50, usePurchaseOrders·useSalesCatalogData 시험)은 바꾸지 않는다.

### §4 보고서·커밋

REPORT_PGR98-SALESORDERS.md 에 §0 시험이 바꾸기 전 실패한 출력 요약, 바뀐 파일과 useSalesOrders.ts 새 줄 수, firebase-ratchet 출력(파일 수가 줄었는지), verify 각 명령 결과. 그다음 바뀐 파일 전부와 보고서를 한 커밋으로 `git commit -m "PGR98-SALESORDERS: 판매주문 훅 Firestore 구독 제거·v2 목록·실시간 전환"`.

## 금지

- createOrder 의 v2Mutate 호출·멱등 키 처리(src/hooks/useSalesOrders.ts:108-131)를 바꾸지 마라.
- Firestore 구독을 조건부로 남기는 분기(예: v2 실패 시 Firestore)를 만들지 마라 — 회사 코드가 있는 사용자는 전부 v2 다(src/contexts/auth/fromMeProfile.ts:17).
- 화면·표 컴포넌트(src/components/SCM/SalesOrderTable.tsx:65, src/app/[lang]/orders/sales-orders/components/SalesOrdersContent.tsx:14)와 SalesOrder 타입의 status 값 목록(src/hooks/sales-orders/salesOrderTypes.ts:23)을 바꾸지 마라.
- 지점 필터를 v2List 인자에 붙이지 마라(src/hooks/useOrdersBranchScope.test.ts:131).
- 날짜가 없을 때 `new Date().toISOString()` 같은 지금 시각으로 채우지 마라 — 빈 문자열로 둔다(src/hooks/useSalesOrders.ts:58).
- §3 에 적은 두 시험 말고는 어떤 시험·단언도 지우거나 느슨하게 바꾸지 마라. 백그라운드 실행·push·배포 금지(PLAN.md:1).
