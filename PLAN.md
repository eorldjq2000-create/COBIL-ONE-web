---
intent: "PGR37-DU6 — 조사 보고서(ag-inv-du/REPORT_AG-INV-DU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/dashboard/components/DashboardContent.tsx"
  - "src/hooks/useMydbDashboard.ts"
  - "src/hooks/mydb-dashboard/useDashboardLists.ts"
  - "src/hooks/mydb-dashboard/useDashboardInventorySignals.ts"
  - "src/hooks/mydb-dashboard/useDashboardInventoryTable.ts"
  - "src/app/[lang]/dashboard/components/__tests__/DashboardContent.ui.test.tsx"
  - "src/hooks/mydb-dashboard/__tests__/dashboardLists.v2.test.ts"
  - "src/hooks/mydb-dashboard/dashboardInventory.logic.test.ts"
  - "REPORT_PGR37-DU6.md"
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

### 묶음 6: D-U6 — 메인 대시보드 재고/지표 탭 & 실시간 신호 연결 계약 (5개 파일)
- **intent**: 메인 대시보드의 `Inventory_Lists` onSnapshot, `Items` collectionGroup을 v2 자원 라우트로 전환하고 클라이언트 엑셀 백업을 `/api/v2/exports`로 교체
- **owns**:
  - `src/app/[lang]/dashboard/components/DashboardContent.tsx`
  - `src/hooks/useMydbDashboard.ts`
  - `src/hooks/mydb-dashboard/useDashboardLists.ts`
  - `src/hooks/mydb-dashboard/useDashboardInventorySignals.ts`
  - `src/hooks/mydb-dashboard/useDashboardInventoryTable.ts`
  - `src/app/[lang]/dashboard/components/__tests__/DashboardContent.ui.test.tsx` (기존 시험 보강)
  - `src/hooks/mydb-dashboard/__tests__/dashboardLists.v2.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should load warehouses from /api/v2/r/warehouses and items from /api/v2/r/stock-balances`
  - 단언:
    - `expect(mockFetch).toHaveBeenCalledWith('/api/v2/r/warehouses', expect.anything())`
    - `expect(mockFetch).toHaveBeenCalledWith('/api/v2/r/stock-balances', expect.anything())`
- **서버가 "없음"이라 막히는 항목**:
  - 없음 (범용 `/api/v2/r/warehouses` 및 `/api/v2/r/stock-balances` 구현 완료).
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - 백업 다운로드 버튼 (`useDashboardInventoryTable.ts:53`): 쓰기 없는 클라이언트 ExcelJS 엑셀 생성.
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `src/app/[lang]/dashboard/components/__tests__/DashboardContent.ui.test.tsx`
  - `src/hooks/mydb-dashboard/dashboardInventory.logic.test.ts`


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/dashboard` | `src/app/[lang]/dashboard/components/DashboardContent.tsx` | **옛 Firebase Auth** · `auth.signOut()` (`src/app/[lang]/dashboard/components/DashboardContent.tsx:7, 61`)<br>훅 호출 · `useMydbDashboard` (`:40`) | 전용: `/api/v2/analytics/dashboard` (`src/app/api/v2/analytics/dashboard/route.ts:4`)<br>세션: `/api/v2/me` | 로그아웃(Supabase Auth 전환 필요) 및 탭 전환 상태 관리 | 레거시의존 |
  | `[lang]/dashboard` | `src/hooks/mydb-dashboard/useDashboardLists.ts` | **Firestore 직접** · `Companies/{company_code}/Inventory_Lists` onSnapshot (`src/hooks/mydb-dashboard/useDashboardLists.ts:27`) | 범용: `GET /api/v2/r/warehouses` (`src/app/api/v2/r/[resource]/route.ts:11`) | 쓰기 없음 | 레거시의존 |
  | `[lang]/dashboard` | `src/hooks/mydb-dashboard/useDashboardInventorySignals.ts` | **Firestore 직접** · `Items` collectionGroup onSnapshot (`src/hooks/mydb-dashboard/useDashboardInventorySignals.ts:50`) | 범용: `GET /api/v2/r/stock-balances` (**readOnly**), `GET /api/v2/r/items` (`src/app/api/v2/r/[resource]/route.ts:11`) | 쓰기 없음 | 레거시의존 |
  | `[lang]/dashboard` | `src/hooks/mydb-dashboard/useDashboardInventoryTable.ts` | **Firestore 직접** · `Companies/{company_code}/Lists/{id}/Items` getDocs (`src/hooks/mydb-dashboard/useDashboardInventoryTable.ts:63`) | 범용: `GET /api/v2/r/items`<br>백업: `/api/v2/exports` (`src/app/api/v2/exports/route.ts:5`) | 쓰기 없음 (클라이언트 ExcelJS 다운로드) | 레거시의존 |
  | `[lang]/mobile/dashboard` | `src/app/[lang]/mobile/dashboard/components/MobileDashboardContent.tsx` | **Firestore 직접** · `Users/{uid}` getDoc (`:48`)<br>**Firestore 직접** · `Companies/{cc}/ProductionOrders` getDocs (`:56`)<br>훅 호출 · `useFinanceDashboard` (`:26`) | 전용: `GET /api/v2/analytics/dashboard` (`src/app/api/v2/analytics/dashboard/route.ts:4`) | 퀵 액션 모달 오픈 트리거 | 레거시의존 |
  | `[lang]/orders` | `src/app/[lang]/orders/components/OrdersDashboardContent.tsx` | **옛 API** · `GET /api/dashboard/stats?branches=...` (`src/app/[lang]/orders/components/OrdersDashboardContent.tsx:42`) | 전용: `GET /api/v2/analytics/dashboard` (`src/app/api/v2/analytics/dashboard/route.ts:4`)<br>범용: `/api/v2/r/sales-orders` | 쓰기 없음 (조회 및 링크 이동 전용) | 레거시의존 |
  | `dashboard/stats/route.ts` | `OrdersDashboardContent.tsx:42` 호출; 수주/거래처/결재 종합 통계 | `GET /api/v2/analytics/dashboard` (`src/app/api/v2/analytics/dashboard/route.ts:4`) | **v2 엔드포인트 구현 완료** (`getDashboardAnalytics` 모듈). `OrdersDashboardContent` DTO 매핑 전환 필요. |
