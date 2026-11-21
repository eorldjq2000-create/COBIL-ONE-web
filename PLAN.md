---
intent: "PGR95-PORTALV2: 거래처 포털 화면이 v2 서버에 옛 Firebase 토큰을 보내 401 을 받고, 목록 화면은 v2 가 거부하는 cursor 로 다음 페이지를 불러 20건 뒤를 못 본다. 포털 토큰을 Supabase 접근 토큰으로 바꾸고, 출하·청구서·주문 목록을 v2 의 limit/offset/total 방식으로 넘기며, 아직 옛 /api/portal 을 부르는 도우미 5개를 v2 경로로 옮긴다"
risk: medium
base: "13f9623d"
owns:
  - src/lib/portal/client/portalApi.ts
  - src/lib/portal/client/portalApiDocs.ts
  - src/lib/portal/client/types.ts
  - src/app/[lang]/portal/shipments/page.tsx
  - src/app/[lang]/portal/invoices/page.tsx
  - src/app/[lang]/portal/orders/page.tsx
  - src/lib/portal/client/portalApi.test.ts
  - src/app/[lang]/portal/__tests__/portal_shipments_invoices.ui.test.tsx
  - src/app/[lang]/portal/__tests__/portal_paging.ui.test.tsx
  - REPORT_PGR95-PORTALV2.md
owns_source: "클로드 조사(rebuild/pgr35-all 13f9623d). 토큰은 portalApi.ts 한 곳(getPortalAuthToken)이 정하고 portalFetch 와 portal/page.tsx 세 함수가 그것을 쓴다. 페이지 넘김은 출하·청구서·주문 세 화면 파일과 주문 도우미 fetchPortalOrders 에 있다. 옛 경로 도우미는 portalApi.ts 의 fetchPortalMe·fetchPortalSummary 와 portalApiDocs.ts 의 fetchPortalShipments·fetchPortalDeliveryNote·fetchPortalInvoices. 응답 타입은 types.ts. 이 함수들을 부르거나 경로를 단언하는 시험은 portalApi.test.ts·portal_shipments_invoices.ui.test.tsx 이고, 새 시험 파일 portal_paging.ui.test.tsx 를 만든다. 서버 쪽 definePortalRoute.ts·schemas.ts·queries.ts 는 읽기만 한다."
tests_checked:
  - "경로를 정확히 단언하는 포털 시험: portal_orders.ui.test.tsx:134 '/api/v2/portal/orders', :144 '/api/v2/portal/orders/ord-123'; portal_shipments_invoices.ui.test.tsx:122 '/api/v2/portal/shipments', :131 '/api/v2/portal/invoices'; portal_summary.ui.test.tsx:113-114 summary·shipments, :185 '/api/v2/portal/shipments/shp-200/delivery-note'; portal_account_ledger.ui.test.tsx:74 me, :87 ledger; portal_auth_shell.ui.test.tsx:121 me. 첫 페이지는 쿼리 없이 부르도록 설계했으므로 이 단언들은 고치지 않고 그대로 통과해야 한다. portalApi.test.ts:104·:116·:122·:125·:128 은 옛 경로·cursor 를 단언하므로 §5 대로 입력과 기대값을 함께 바꾼다. components/portal/portalComponents.test.ts:70 은 as_of 를 넣는 쪽이라 선택 필드로 바꿔도 영향 없음(verify 에 포함)"
verify: npx tsc --noEmit -p . && npx vitest run src/lib/portal src/components/portal && npx vitest run -c vitest.ui.config.mts src/app/[lang]/portal && node scripts/harness/line-guard.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/portal-auth-points.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run check-i18n && npm run lint
attempt: 1
open:
  - none
---

# PGR95-PORTALV2 — 거래처 포털 v2 토큰·페이지 넘김 전환

## 확정 사실 (줄 번호는 rebuild/pgr35-all 13f9623d 기준)

- 서버: src/server/portal/w4/definePortalRoute.ts:20-30 이 `Authorization: Bearer` 를 `verifyAccessToken`(Supabase 접근 토큰 jose 검증)으로 확인한다. 헤더가 없으면 401 '인증 토큰이 누락되었습니다', 검증 실패면 401.
- 클라이언트 토큰: src/lib/portal/client/portalApi.ts:1 `import { auth } from '@/lib/firebase';`, :36-40 `getPortalAuthToken()` 이 `auth.currentUser.getIdToken()`(Firebase ID 토큰)을 돌려준다. 그래서 v2 포털 라우트가 전부 401 이다. portalFetch(:47-) 는 :58-63 에서 이 함수로 Bearer 를 붙이고, src/app/[lang]/portal/page.tsx:16·:27·:44 도 `getPortalAuthToken().catch(() => null)` 로 쓴다.
- Supabase 토큰 함수: src/lib/v2/auth.ts:22-26 `getAccessToken(): Promise<string | null>` — 세션이 없으면 null, getSession 오류면 throw. portalApi.ts:2 가 이미 같은 모듈에서 `changePassword` 를 가져온다.
- 목록 쿼리: src/server/portal/w4/schemas.ts:17-25 `portalListQuerySchema` = `limit`(1~100, 기본 20)·`offset`, `.strict()` — `cursor` 를 보내면 400. 목록 응답은 `{ rows, total }`(server/portal/w4/shipments.ts:31-34, invoices.ts:29-32, orders.ts:28-31, total 은 `COUNT(*)::int`). `next_cursor` 는 없다.
- 그래서 세 화면의 '다음' 버튼은 늘 꺼져 있고(next_cursor 가 늘 undefined) 21번째 행부터 볼 수 없다:
  - src/app/[lang]/portal/shipments/page.tsx:32-33 `nextCursor`·`cursorHistory` 상태, :40-52 `loadShipments(cursor)` 가 `?cursor=` URL 을 만들고 :46 `setNextCursor(res.next_cursor)`, :58-70 다음/이전 처리, :166-185 버튼(:170 `disabled={cursorHistory.length === 0 || loading}`, :176 `{t('페이지')} {cursorHistory.length + 1}`, :181 `disabled={!nextCursor || loading}`). 파일 196줄.
  - src/app/[lang]/portal/invoices/page.tsx:27-28 상태, :31-43 `loadInvoices(cursor)`(:34 URL, :37 setNextCursor), :49-61 다음/이전, :122-139 버튼(:126·:131·:136). 146줄.
  - src/app/[lang]/portal/orders/page.tsx:17-18 상태, :25-35 `loadOrders(cursor)`(:28 `fetchPortalOrders(cursor)`, :30 setNextCursor), :41-53 다음/이전, :149-166 버튼(:153·:158·:163). 173줄.
  - 주문 도우미 portalApi.ts:138-157 `fetchPortalOrders(cursor?)` 가 :139 에서 `?cursor=` URL, :156 `return { orders, next_cursor: data?.next_cursor }`.
- 옛 경로 도우미(화면에서 쓰는 것은 fetchPortalDeliveryNote 하나 — shipments/page.tsx:76, 나머지는 시험만 부른다): portalApi.ts:115-117 `fetchPortalMe` → '/api/portal/me', :134-136 `fetchPortalSummary` → '/api/portal/summary'; src/lib/portal/client/portalApiDocs.ts:9-12 `fetchPortalShipments(cursor?)` → '/api/portal/shipments?cursor=', :14-16 `fetchPortalDeliveryNote` → '/api/portal/shipments/${id}/delivery-note', :18-21 `fetchPortalInvoices(cursor?)` → '/api/portal/invoices?cursor='. v2 에 같은 이름의 라우트가 모두 있다(src/app/api/v2/portal/{me,summary,shipments,shipments/[id]/delivery-note,invoices}/route.ts).
- 타입: src/lib/portal/client/types.ts:60 `PortalSummaryResponse.as_of: string`(v2 summary 응답 server/portal/w4/summary.ts:56-60 에는 as_of 가 없다; 화면 portal/page.tsx:119 는 없으면 '실시간 거래 현황입니다' 로 대체 표시), :97-100 `PortalOrdersResponse { orders; next_cursor? }`, :114-117 `PortalShipmentsResponse { shipments; next_cursor? }`, :160-163 `PortalInvoicesResponse { invoices; next_cursor? }`. :175 `PortalLedgerResponse.as_of` 는 건드리지 않는다.
- 시험: src/lib/portal/client/portalApi.test.ts:18 `import { auth } from '@/lib/firebase'`, :21-25 firebase 흉내, :27-29 `@/lib/v2/auth` 흉내(changePassword 만), :51-67 Bearer 시험(:52-54 currentUser 설정, :64 `'Bearer valid-id-token'`, :66 초기화), :89-132 경로 시험(:104 '/api/portal/me', :115-116 `fetchPortalOrders('cur1')`→'?cursor=cur1', :121-122 `fetchPortalShipments('cur2')`, :124-125 delivery-note 옛 경로, :127-128 '/api/portal/invoices'). src/app/[lang]/portal/__tests__/portal_shipments_invoices.ui.test.tsx:39-45 firebase 흉내(토큰 'test-portal-token').
- 줄 수 래칫: scripts/harness/line-guard.mjs 가 200줄 초과 파일 수를 기준선과 비교한다. shipments/page.tsx 가 196줄이므로 이 파일은 200줄 이하로 끝나야 한다. portalApi.ts 는 191줄.

## 할 일

### §0 실패하는 시험 먼저 — 새 파일 src/app/[lang]/portal/__tests__/portal_paging.ui.test.tsx

머리말은 portal_shipments_invoices.ui.test.tsx:1-37(React·vitest·testing-library import, toBeInTheDocument 확장, LanguageContext·next/navigation·ModalPortal 흉내)을 그대로 옮기고, `fireEvent` 를 추가로 import 하며, 화면 셋(`../shipments/page`, `../invoices/page`, `../orders/page`)을 import 한다. 토큰 흉내는 `vi.mock('@/lib/v2/auth', () => ({ getAccessToken: vi.fn().mockResolvedValue('test-portal-token'), changePassword: vi.fn() }))`. 가짜 fetch 는 URL 접두어로 응답을 고르고, 각 시험에서 `total` 값만 바꾼다(행은 1개면 충분). 아래 시험이 지금 코드에서 실패하는 것을 먼저 확인하고 보고서에 적는다.

- P1 출하 total 45: 첫 호출이 정확히 `'/api/v2/portal/shipments'`. '다음' 버튼(`screen.getByText('다음')`)이 활성. 누르면 `'/api/v2/portal/shipments?limit=20&offset=20'` 로 호출되고 `'페이지 2'` 가 보인다. '이전' 을 누르면 마지막 호출이 다시 `'/api/v2/portal/shipments'`.
- P2 출하 total 1: '다음'·'이전' 둘 다 `disabled`.
- P3 청구서 total 21: '다음' 한 번 → `'/api/v2/portal/invoices?limit=20&offset=20'`, 그 뒤 '다음' 이 `disabled`(2쪽이 마지막).
- P4 주문 total 41: '다음' 두 번 → 마지막 호출 `'/api/v2/portal/orders?limit=20&offset=40'`, 그 뒤 '다음' 이 `disabled`, `'페이지 3'` 이 보인다.
- P5 P1~P4 에서 fetch 에 넘어간 모든 URL 에 `cursor=` 가 없다(`mockFetch.mock.calls.every(([u]) => !String(u).includes('cursor='))`).
- P6 출하 화면의 fetch 호출 헤더에 `Authorization: Bearer test-portal-token` 이 있다(portalFetch 는 Headers 객체를 넘긴다 — `(init.headers as Headers).get('Authorization')`).

### §1 토큰 교체 — src/lib/portal/client/portalApi.ts

- :1 의 `import { auth } from '@/lib/firebase';` 를 지운다.
- :2 를 `import { changePassword, getAccessToken } from '@/lib/v2/auth';` 로 바꾼다.
- :36-40 `getPortalAuthToken` 본문을 `return getAccessToken().catch(() => null);` 한 줄로 바꾼다(이름·export·반환 타입 `Promise<string | null>` 유지 — portal/page.tsx:11·:16·:27·:44 가 그대로 쓴다). 세션이 없거나 세션 조회가 실패하면 null 이고, 그러면 portalFetch 는 헤더 없이 보내 서버가 401 을 준다(지금 동작과 같은 갈래).
- 바로 아래에 페이지 URL 도우미를 둔다:
  ```ts
  export const PORTAL_PAGE_SIZE = 20;
  export function portalPageUrl(base: string, page: number): string {
    return page > 0 ? `${base}?limit=${PORTAL_PAGE_SIZE}&offset=${page * PORTAL_PAGE_SIZE}` : base;
  }
  ```
  첫 페이지(0)는 쿼리 없이 부른다 — 서버 기본값이 limit 20·offset 0 이고(server/portal/w4/queries.ts:4-5), 기존 정확 경로 단언(tests_checked)이 그대로 통과한다.

### §2 주문 도우미 — portalApi.ts:138-157

- 시그니처를 `fetchPortalOrders(page = 0): Promise<PortalOrdersResponse>` 로 바꾸고 :139 를 `const url = portalPageUrl('/api/v2/portal/orders', page);` 로 바꾼다.
- :156 을 `return { orders, total: Number(data?.total ?? orders.length) };` 로 바꾼다. :140-155 행 매핑은 그대로 둔다.

### §3 옛 경로 도우미 v2 로

- portalApi.ts:116 '/api/portal/me' → '/api/v2/portal/me'. :135 '/api/portal/summary' → '/api/v2/portal/summary'.
- portalApiDocs.ts:9-12 → `fetchPortalShipments(page = 0)` 가 `portalFetch<PortalShipmentsResponse>(portalPageUrl('/api/v2/portal/shipments', page))`. :14-16 경로를 `/api/v2/portal/shipments/${encodeURIComponent(id)}/delivery-note` 로. :18-21 → `fetchPortalInvoices(page = 0)` 가 `portalPageUrl('/api/v2/portal/invoices', page)`. `portalPageUrl` 은 :1 의 `./portalApi` import 에 추가한다. :23-30 ledger 는 그대로.

### §4 타입 — src/lib/portal/client/types.ts

- :60 `as_of: string;` → `as_of?: string;`
- :99, :116, :162 의 `next_cursor?: string;` 을 각각 `total?: number;` 로 바꾼다. 응답 본문 필드(orders/shipments/invoices)는 그대로.

### §5 세 화면 — 같은 모양으로 바꾼다

각 화면에서:
- `nextCursor`·`cursorHistory` 상태 두 줄을 `const [page, setPage] = useState(0);` `const [total, setTotal] = useState(0);` 로 바꾼다.
- 불러오기 함수의 인자를 `(nextPage: number)` 로 바꾸고, 출하·청구서는 URL 을 `portalPageUrl('/api/v2/portal/shipments', nextPage)`(청구서는 '/api/v2/portal/invoices') 로 만든다. 응답 타입 제네릭의 `next_cursor?: string` 을 `total?: number` 로 바꾸고, `setNextCursor(...)` 를 `setTotal(Number(res.total ?? 0)); setPage(nextPage);` 로 바꾼다. 주문은 `fetchPortalOrders(nextPage)` 의 `res.total` 을 같은 식으로 쓴다. 실패(catch) 시에는 지금처럼 목록을 비우고 `setTotal(0)` 도 한다.
- 첫 로드 `useEffect` 는 `loadX(0)`.
- 다음/이전 처리: `const handleNextPage = () => { if ((page + 1) * PORTAL_PAGE_SIZE < total) loadX(page + 1); };` `const handlePrevPage = () => { if (page > 0) loadX(page - 1); };`
- 버튼: 이전 `disabled={page === 0 || loading}`, 다음 `disabled={(page + 1) * PORTAL_PAGE_SIZE >= total || loading}`, 표시 `{t('페이지')} {page + 1}`. 버튼 문구·클래스·마크업은 그대로.
- `PORTAL_PAGE_SIZE`·`portalPageUrl` 은 `@/lib/portal/client/portalApi` 에서 import 한다(shipments/page.tsx:7 의 기존 import 줄에 추가).
- 위치: shipments/page.tsx :32-33·:40-52·:54-56·:58-70·:170·:176·:181, invoices/page.tsx :27-28·:31-43·:45-47·:49-61·:126·:131·:136, orders/page.tsx :17-18·:25-35·:37-39·:41-53·:153·:158·:163.
- 출하 화면은 200줄 이하로 끝나야 한다. 새 줄 수는 보고서에 세 파일 모두 적는다.

### §6 기존 시험 입력 맞추기

- portalApi.test.ts: :18 firebase import 와 :21-25 firebase 흉내를 지우고, :27-29 흉내를 `{ changePassword: vi.fn().mockResolvedValue(undefined), getAccessToken: vi.fn().mockResolvedValue(null) }` 로 바꾼다. :19 import 에 `getAccessToken` 을 추가한다.
- :51-67 Bearer 시험: :52-54 를 `vi.mocked(getAccessToken).mockResolvedValueOnce('valid-id-token');` 로, :66 의 초기화 줄을 지운다. :64 의 `toBe('Bearer valid-id-token')` 단언은 그대로 둔다.
- 같은 describe 안에 시험 둘 추가: (a) `getAccessToken` 이 `mockRejectedValueOnce(new Error('boom'))` 일 때 `fetchPortalSummary()` 가 fetch 를 1번 부르고 헤더 `Authorization` 이 `null`. (b) `fetchPortalOrders(2)` 가 `'/api/v2/portal/orders?limit=20&offset=40'` 을 부르고, 응답 `{ rows: [], total: 41 }` 이면 반환값 `total` 이 41.
- :104 기대값 → '/api/v2/portal/me'. :115-116 → `fetchPortalOrders(1)` 과 '/api/v2/portal/orders?limit=20&offset=20'. :121-122 → `fetchPortalShipments(2)` 와 '/api/v2/portal/shipments?limit=20&offset=40'. :125 → '/api/v2/portal/shipments/shp123/delivery-note'. :128 → '/api/v2/portal/invoices'.
- portal_shipments_invoices.ui.test.tsx:39-45 firebase 흉내를 `vi.mock('@/lib/v2/auth', () => ({ getAccessToken: vi.fn().mockResolvedValue('test-portal-token'), changePassword: vi.fn() }))` 로 바꾼다. :122·:131 단언은 그대로.

### §7 보고서·커밋

REPORT_PGR95-PORTALV2.md 에: §0 시험이 바꾸기 전 실패한 출력 요약, 바꾼 파일과 줄 수(세 화면·portalApi.ts), verify 각 명령 결과. 그다음 바뀐 파일 전부와 보고서를 한 커밋으로 `git commit -m "PGR95-PORTALV2: 포털 Supabase 토큰·limit/offset 페이지 넘김·옛 경로 도우미 v2 전환"`.

## 금지

- portalApi.ts:95-106 `portalLogin`·`portalLogout`(옛 /api/portal/auth/*) 를 고치거나 지우지 마라 — 이 계약 범위 밖이다. portalApi.test.ts:36-50·:69-87·:95-96 의 login/logout 시험도 그대로 둔다.
- 어떤 시험의 단언도 지우거나 느슨하게(toBeDefined·expect.anything 으로 경로 대체·skip) 바꾸지 마라. §6 에 적은 입력·기대값 변경만 허용한다. portal_orders.ui.test.tsx·portal_summary.ui.test.tsx·portal_account_ledger.ui.test.tsx·portal_auth_shell*.ui.test.tsx 는 수정하지 마라(src/app/[lang]/portal/__tests__/portal_orders.ui.test.tsx:134).
- getPortalAuthToken 이 Firebase 토큰을 대신 돌려주는 대체 경로(firebase 가 있으면 그것을 쓰는 분기)를 만들지 마라 — v2 서버는 Firebase 토큰을 받지 않는다(src/server/portal/w4/definePortalRoute.ts:26-30).
- 서버 파일(src/server/portal/**, src/app/api/v2/portal/**)과 portalListQuerySchema 를 고쳐 cursor 를 받게 하지 마라(src/server/portal/w4/schemas.ts:17).
- shipments/page.tsx 가 200줄을 넘게 하지 마라. 줄을 줄이려고 기존 기능(배송 확인서 모달, 상태 표시, 빈 목록 문구)을 지우지 마라(src/app/[lang]/portal/shipments/page.tsx:72).
- src/lib/v2/auth.ts 를 고치지 마라(src/lib/v2/auth.ts:22).
- 백그라운드 실행·push·배포 금지. 하네스·시험은 포그라운드로만(PLAN.md:1).
