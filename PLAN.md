---
intent: "PGR35-OLDT1 — 합류 레인에서 깨진 옛 Firestore 단위 시험 4파일(구매 발주·생산 현황·생산 데이터·무역 업로드)을 지우지 않고 v2 동작 시험으로 다시 쓰고, DrawingDoc 타입 누락(타입 오류 1건)을 고친다. 화면 훅·컴포넌트 본문은 고치지 않는다 — 레인 안티가 화면을 v2 로 옮기면서 기존 시험을 놓쳤다."
risk: medium
bundle: "옛 Firestore 시험 재작성 — 같은 원인(화면의 v2 전환)으로 깨진 단위 시험 4파일과 같은 레인이 만든 타입 누락 1건을 한 묶음으로."
owns:
  - "src/hooks/useOrdersBranchScope.test.ts"
  - "src/hooks/useShadowTracker.scope.test.ts"
  - "src/hooks/production/fetchProductionData.scope.test.ts"
  - "src/components/trade/tradeDocsRender.test.ts"
  - "src/lib/production/ecos/types.ts"
  - "REPORT_PGR35-OLDT1.md"
owns_source: "클로드 확인(11-10 19:20) — 합류 레인 pgr35-all a6a192af 에서 단위 시험 실패와 타입 오류 재현, 조사 에이전트가 각 대상 훅과 시험을 코드 대조(실행은 클로드가 합류 레인에서). 서버 RLS 는 db/migrations/0001_init.sql:3890-3896 이며 branch_id 열을 가진 표(구매 발주 :620, 생산 지시 :977)에 company_branch_scope 정책이 자동 적용되고 열은 app._record_template(:124-126)에서 온다. 현재 동작: usePurchaseOrders.ts:22-63, useShadowTracker.ts:35-80, fetchProductionData.ts:13-124, TradeUpload.tsx:97-155 와 useTradeUpload.ts:46-113. 타입 누락: src/lib/production/ecos/types.ts:39-48 DrawingDoc 에 file_object_id 없음, DB 열 :1081, 채우는 곳 src/app/[lang]/production/bom/components/BomPageClient.tsx:65-66. 영향 시험 3개: routing_tracker.ui.test.tsx:172-179, production_orders.ui.test.tsx:127, bom.ui.test.tsx:39."
verify: "npx tsc --noEmit && npx vitest run src/hooks/useOrdersBranchScope.test.ts src/hooks/useShadowTracker.scope.test.ts src/hooks/production/fetchProductionData.scope.test.ts src/components/trade/tradeDocsRender.test.ts && npx vitest run -c vitest.ui.config.mts src/components/production/ecos/__tests__/bom_eco.ui.test.tsx src/components/production/__tests__/routing_tracker.ui.test.tsx src/components/production/__tests__/production_orders.ui.test.tsx src/app/[lang]/production/__tests__/bom.ui.test.tsx"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**옛 시험 파일의 삭제·skip·단언 약화 금지(사장님 규칙). 옛 시험이 지키던 대상(지점 격리)은 서버 RLS 가 이어받았고, 새 시험은 "클라이언트가 지점 조건을 만들지 않고 v2 로 요청한다"를 증명한다. 시험은 옛 시험보다 개수와 단언이 많아야 한다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 (파일마다 실패하는 이유를 먼저 확인하고 고친다)
1. **src/hooks/useOrdersBranchScope.test.ts** — usePurchaseOrders 옛 2건(:102-140)을 교체. useSalesOrders 2건(:67-100)과 useSalesCatalogData 1건(:142-158)은 그대로 둔다. 실패 원인: 훅이 onSnapshot 을 안 부르고, 시험의 `useApiClient: vi.fn(() => vi.fn())`(:24)이 매번 새 목을 만들어 반환값이 undefined 라 res.ok 에서 예외. useApiClient 는 mockReturnValue(fetchMock)로 고정하고 fetchMock 은 요청 경로가 맞을 때만 `{ ok: true, json: async () => ({ rows }) }`, 아니면 `{ ok: false }`. 새 시험:
   - 'usePurchaseOrders: ALL 범위에서도 지점 조건을 URL 에 붙이지 않는다' — '/api/v2/r/purchase-orders?limit=200' 정확히 1회, 어떤 URL 에도 'branch' 없음, firestore.onSnapshot 0회.
   - "usePurchaseOrders: 범위 ['BR_1'] 이어도 요청이 같다(서버 RLS 위임)" — 같은 URL 1회, URL 에 branch_uid·branch_id 없음, fetchMock 두 번째 인자 undefined.
   - 'usePurchaseOrders: 발주와 거래처 각 1회' — fetchMock 호출 2회, URL 은 '/api/v2/r/purchase-orders?limit=200' 과 '/api/v2/r/parties?limit=200'.
   - 'usePurchaseOrders: company_code 없으면 요청 0회' — appUser 가 빈 객체면 fetchMock 0회.
2. **src/hooks/useShadowTracker.scope.test.ts** — 옛 2건(:69-117)을 교체. 실패 원인: react 목(:7-12)에 useCallback 이 없고(useShadowTracker.ts:3 이 사용), 훅이 Firestore 대신 apiFetch 로 `/api/v2/r/production-orders?limit=100`(headers 'x-company-id')을 부른다. useApiClient 를 목으로 바꾸고 react 목에 `useCallback: (fn) => fn` 을 추가, useEffect 즉시 실행(:9-11)은 유지. 새 시험:
   - 'ALL 범위: production-orders limit=100 1회 조회' — fetchMock 1회, 첫 인자 '/api/v2/r/production-orders?limit=100', 두 번째 인자 headers['x-company-id'] 가 appUser.company_code 와 같음, onSnapshot 0회.
   - "범위 ['BR_1','공통'] 이어도 요청에 지점 조건 없음" — URL 같음, URL 에 'branch' 없음, headers 에 'x-branch-id' 키 없음.
   - 'company_code 없으면 요청 0회'.
   - 'rows 매핑' — 입력 `{ id: 'abcdef', document_no: 'PRD-1', planned_quantity: '500', status: 'RELEASED', due_date: '2026-11-05T00:00:00Z' }` → setErpDb 첫 인자 [0] 이 processId 'PRD-1', quantity 500, date '2026-11-05'(useShadowTracker.ts:51-77).
   - '!ok 이면 setErpDb 미호출' — `{ ok: false }` 응답에 setErpDb 0회.
3. **src/hooks/production/fetchProductionData.scope.test.ts** — 옛 2건(:94-160)을 교체. 실패 원인: 시험이 apiFetch 를 주입하지 않아 전역 fetch 로 실제 네트워크를 탄다(fetchProductionData.ts:13). fetch 목을 URL별로 분기해 주입(창고 `{id:'wh-1', name:'창고1', branch_id:'지점1'}`·`{id:'wh-2', branch_id:'지점2'}`, 주문 `{id:'po-1', warehouse_id:'wh-1'}`·`{id:'po-2', warehouse_id:'wh-2'}`, 응답 모양 `{ rows: [...] }`, overview 는 `{ summary: {...} }`). 새 시험:
   - 'v2 경로 4개 각 1회' — fetch 정확히 4회, URL 집합 '/api/v2/r/warehouses', '/api/v2/r/boms', '/api/v2/r/production-orders', '/api/v2/production/overview?starts_on=2026-10-01&ends_on=2026-10-31'(targetMonth '2026-10'), firestore.getDocs 0회.
   - 'x-company-id 는 항상, x-branch-id 는 ALL 이 아닐 때만' — currentViewBranchId '지점1' 이면 모든 호출 headers 에 둘 다 있음, 'ALL' 과 null 이면 x-branch-id 키 없음.
   - 'ALL 범위·일반 사원: 허용 지점 창고와 그 창고 주문만 남는다' — role 'staff', branch '지점1', allowedBranches ['지점1'] → warehouses 1개(id 'wh-1'), orders 1개(id 'po-1')(fetchProductionData.ts:56-69, :101-112 클라이언트 후처리 동작).
   - "범위 ['B1','공통']: 후처리를 건너뛴다" — warehouses 2개, orders 2개, 요청 URL 에 branch_uid 없음.
   - '응답 실패는 빈 결과' — fetch 가 `{ ok: false }` 이거나 reject 하면 warehouses·boms·orders 가 [] 이고 snapshotData 가 null.
   - 'company_code 없으면 null 반환, fetch 0회'.
4. **src/components/trade/tradeDocsRender.test.ts** — TradeUpload 옛 1건(:89-100)만 교체하고 TradeDocList 3건(:26,:60 근처)은 그대로 둔다. 실패 원인: 옛 단언이 '준비 중' 안내와 파일 입력 부재를 요구하는데 TradeUpload.tsx:97-155 는 이제 업로드 폼(파일 입력 :127, 제출 버튼 '올리기' :149-152)을 그린다. 새 시험(renderToStaticMarkup 방식 유지):
   - "TradeUpload IDLE: 업로드 폼을 렌더하고 '준비 중' 문구는 없다" — toContain('type="file"'), toContain('올리기'), toContain('서류 종류'), not.toContain('준비 중').
   - 'TradeUpload IDLE: 외부 전송 고지를 보이고 렌더 중 onUpload 는 호출하지 않는다' — toContain('Google Gemini'), toContain('Upstage'), onUpload 호출 0회(TradeUpload.tsx:140-142 고지).
   - 'TradeUpload 파일 미선택: 올리기 버튼 disabled' — `/<button[^>]*type="submit"[^>]*disabled/` 일치, type="submit" 버튼 1개.
   - 'TradeUpload READY: 예상 요금과 읽기 시작 안내, 파일 입력 없음' — 입력 step 'READY', estimate `{ pageCount: 1, estimatedCoins: 10, freeTrialLeft: 0 }` → toContain('읽기 시작'), toContain('나중에 읽기'), not.toContain('type="file"').
   먼저 TradeUpload.tsx 를 읽어 위 문구가 실제로 있는지 확인하고, 다르면 실제 문구로 쓰고 REPORT 에 차이를 적는다(소스 문구는 바꾸지 않는다).
5. **src/lib/production/ecos/types.ts:39-48** DrawingDoc 에 `file_object_id?: string | null;` 한 줄을 추가한다(DB 열이 not null 이 아니고 BomPageClient.tsx:65-66 이 채우는 필드이며 DrawingPreviewModal.tsx:21 이 as any 로 읽던 값이다). 이것이 src/components/production/ecos/__tests__/bom_eco.ui.test.tsx:187 의 타입 오류 TS2353 의 원인이다. 시험 파일과 DrawingPreviewModal.tsx 는 고치지 않는다.
6. 검증(포그라운드): verify 전체, 그다음 `npx vitest run` 단위 전체와 `npx vitest run -c vitest.ui.config.mts` 화면 전체 — 실패 이름이 위 4파일과 무관한 것만 남았는지(다른 레인이 고치는 실패 이름은 REPORT 에 원문). 요약 줄 원문을 REPORT 에. 옛 시험 대비 새 시험 개수·단언 수(expect 줄 수)를 파일별로 표로 REPORT 에(줄지 않아야 한다).

## 금지
- 옛 시험을 삭제·skip·todo 로 두거나 단언 수를 줄이는 것.
- src/hooks/usePurchaseOrders.ts:22-63, src/hooks/useShadowTracker.ts:35-80, src/hooks/production/fetchProductionData.ts:13-124, src/components/trade/TradeUpload.tsx:97-155 수정(훅·컴포넌트는 옳다).
- 새 시험에서 지점 조건(branch_uid·x-branch-id)이 있어도 통과하도록 기대값을 느슨하게 하는 것.
- owns 밖 파일 수정.
