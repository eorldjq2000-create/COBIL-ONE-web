---
intent: "PGR37-DU1 — 조사 보고서(ag-inv-du/REPORT_AG-INV-DU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/(dashboard)/analytics/page.tsx"
  - "src/app/[lang]/(dashboard)/analytics/components/AnalyticsContent.tsx"
  - "src/app/[lang]/(dashboard)/analytics/AnalyticsAreaChart.tsx"
  - "src/app/[lang]/(dashboard)/analytics/useAnalyticsData.ts"
  - "src/app/[lang]/(dashboard)/analytics/__tests__/analytics.ui.test.tsx"
  - "tests/pg/w4_d_u1_analytics.test.ts"
  - "src/app/api/v2/analytics/overview/route.ts"
  - "src/app/[lang]/(dashboard)/analytics/useAnalyticsData.test.ts"
  - "src/lib/ai/financialPredictor.test.ts"
  - "tests/pg/w4_d_analytics.test.ts"
  - "tests/pg/pgr7_kpi_overview.test.ts"
  - "tests/e2e/w4/d-server.spec.ts"
  - "REPORT_PGR37-DU1.md"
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

### 묶음 1: D-U1 — 경영 분석 & BEP 예측 화면 연결 계약 (4개 파일)
- **intent**: AI 경영 예측 대시보드를 옛 `/api/analytics/overview`에서 `GET /api/v2/analytics/overview`로 전환
- **owns**:
  - `src/app/[lang]/(dashboard)/analytics/page.tsx`
  - `src/app/[lang]/(dashboard)/analytics/components/AnalyticsContent.tsx`
  - `src/app/[lang]/(dashboard)/analytics/AnalyticsAreaChart.tsx`
  - `src/app/[lang]/(dashboard)/analytics/useAnalyticsData.ts`
  - `src/app/[lang]/(dashboard)/analytics/__tests__/analytics.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_d_u1_analytics.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should fetch analytics overview from /api/v2/analytics/overview and render BEP cards`
  - 단언:
    - `expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/api/v2/analytics/overview'), expect.anything())`
    - `expect(screen.getByText('AI 경영 예측 & 원가 분석 대시보드')).toBeDefined()`
    - `expect(screen.getByText('당월 누적 매출')).toBeDefined()`
- **서버가 "없음"이라 막히는 항목**:
  - 없음 (`src/app/api/v2/analytics/overview/route.ts` 구현 완료).
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - 쓰기 버튼 없음 (N/A).
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `src/app/[lang]/(dashboard)/analytics/useAnalyticsData.test.ts` (맵핑 로직 및 옛 `/api/analytics/overview` 정적 단언이 걸려 있어 파일 수정 시 함께 갱신 필요)
  - `src/lib/ai/financialPredictor.test.ts`
  - `tests/pg/w4_d_analytics.test.ts`
  - `tests/pg/pgr7_kpi_overview.test.ts`
  - `tests/e2e/w4/d-server.spec.ts`


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/(dashboard)/analytics` | `src/app/[lang]/(dashboard)/analytics/components/AnalyticsContent.tsx` | 훅 호출 · `src/app/[lang]/(dashboard)/analytics/useAnalyticsData.ts:16` | 전용: `/api/v2/analytics/overview` (`src/app/api/v2/analytics/overview/route.ts:4`) | 쓰기 없음 (조회 전용) | 레거시의존 |
  | `[lang]/(dashboard)/analytics` | `src/app/[lang]/(dashboard)/analytics/useAnalyticsData.ts` | **옛 API** · `GET /api/analytics/overview` (`src/app/[lang]/(dashboard)/analytics/useAnalyticsData.ts:92`)<br>**Firestore 직접** · `FeatureFlagContext.tsx:56` (isDemoMode) | 전용: `GET /api/v2/analytics/overview` (`src/app/api/v2/analytics/overview/route.ts:4`)<br>범용: `/api/v2/r/sales-orders` (`src/app/api/v2/r/[resource]/route.ts:11`) | 쓰기 없음 | 레거시의존 |
  | `[lang]/ai-governance` | `src/app/[lang]/ai-governance/components/AiGovernanceContent.tsx` | **옛 API** · `GET /api/ai/usage` (`src/app/[lang]/ai-governance/components/AiGovernanceContent.tsx:38`) | 전용: `GET /api/v2/ai/usage` (`src/app/api/v2/ai/usage/route.ts:5`)<br>범용: `/api/v2/r/ai-usage-ledgers` (**readOnly**), `/api/v2/r/ai-interactions` | 쓰기 없음 (조회 전용) | 레거시의존 |
  | `[lang]/analytics/bi` | `src/app/[lang]/analytics/bi/components/BiContent.tsx` | **옛 API** · `GET /api/analytics/bi` (`src/app/[lang]/analytics/bi/components/BiContent.tsx:36`)<br>**Firestore 직접** · `FeatureFlagContext.tsx:56` (isDemoMode) | 전용: `GET /api/v2/analytics/products` (`src/app/api/v2/analytics/products/route.ts:4`)<br>`GET /api/v2/analytics/abc` (`src/app/api/v2/analytics/abc/route.ts:4`) | ① 발주 추천 발송: 옛 `POST /api/analytics/bi` (`action: DISPATCH_PURCHASE_RECOMMENDATION`, `:81`) → 대응 v2: `POST /api/v2/purchasing/requisitions/from-shortage` 또는 `/api/v2/r/purchase-recommendation-queues` | 레거시의존 |
  | `[lang]/dashboard` | `src/app/[lang]/dashboard/components/DashboardContent.tsx` | **옛 Firebase Auth** · `auth.signOut()` (`src/app/[lang]/dashboard/components/DashboardContent.tsx:7, 61`)<br>훅 호출 · `useMydbDashboard` (`:40`) | 전용: `/api/v2/analytics/dashboard` (`src/app/api/v2/analytics/dashboard/route.ts:4`)<br>세션: `/api/v2/me` | 로그아웃(Supabase Auth 전환 필요) 및 탭 전환 상태 관리 | 레거시의존 |
  | `[lang]/dashboard` | `src/hooks/mydb-dashboard/useDashboardLists.ts` | **Firestore 직접** · `Companies/{company_code}/Inventory_Lists` onSnapshot (`src/hooks/mydb-dashboard/useDashboardLists.ts:27`) | 범용: `GET /api/v2/r/warehouses` (`src/app/api/v2/r/[resource]/route.ts:11`) | 쓰기 없음 | 레거시의존 |
  | `[lang]/dashboard` | `src/hooks/mydb-dashboard/useDashboardInventorySignals.ts` | **Firestore 직접** · `Items` collectionGroup onSnapshot (`src/hooks/mydb-dashboard/useDashboardInventorySignals.ts:50`) | 범용: `GET /api/v2/r/stock-balances` (**readOnly**), `GET /api/v2/r/items` (`src/app/api/v2/r/[resource]/route.ts:11`) | 쓰기 없음 | 레거시의존 |
  | `[lang]/dashboard` | `src/hooks/mydb-dashboard/useDashboardInventoryTable.ts` | **Firestore 직접** · `Companies/{company_code}/Lists/{id}/Items` getDocs (`src/hooks/mydb-dashboard/useDashboardInventoryTable.ts:63`) | 범용: `GET /api/v2/r/items`<br>백업: `/api/v2/exports` (`src/app/api/v2/exports/route.ts:5`) | 쓰기 없음 (클라이언트 ExcelJS 다운로드) | 레거시의존 |
  | `[lang]/dashboard` | `src/components/DashboardCalendar.tsx` | 훅 호출 · `useCompanyEvents` (`src/hooks/useCompanyEvents.ts:34`) | 범용: `GET /api/v2/r/calendar-events` (`src/app/api/v2/r/[resource]/route.ts:11`) | 캘린더 일정 저장/삭제: `POST /api/v2/r/calendar-events` (`useV2Mutation`) | **완료 (v2 단독)** |
  | `[lang]/dashboard` | `src/components/dashboard/custom/useCustomDashboardData.ts` | **Firestore 직접** · `Users/{uid}` getDoc (`:59`), `setDoc` (`:168`)<br>**Firestore 직접** · `Companies/{cc}/SalesOrders` (`:69`)<br>**Firestore 직접** · `Companies/{cc}/PurchaseOrders` (`:70`)<br>**Firestore 직접** · `Companies/{cc}/ProductionOrders` (`:78`)<br>**Firestore 직접** · `Companies/{cc}/Users` (`:130`)<br>옛 API · `/api/qms/inspections`, `/api/qms/ncrs` (`:110`)<br>옛 API · `/api/production/oee/records` (`:138`) | 전용: `/api/v2/analytics/dashboard` (`src/app/api/v2/analytics/dashboard/route.ts:4`)<br>위젯 설정: `/api/v2/me`<br>범용: `/api/v2/r/sales-orders`, `/api/v2/r/purchase-orders`, `/api/v2/r/employees` | 위젯 표시 설정 저장: `updateWidgetVisibility` (`:161`) → Firestore 직접 setDoc (`:168`) → 대응 v2: `PATCH /api/v2/me` | 레거시의존 |
  | `[lang]/dashboard` | `src/components/dashboard/AiSearchTab.tsx` | **Firestore 직접** · `Companies/{company_code}/Branches` getDocs (`src/components/dashboard/AiSearchTab.tsx:46`)<br>훅 호출 · `useAiSearchSubmit` (`:43`) | 전용: `POST /api/v2/ai/execute` (`src/app/api/v2/ai/execute/route.ts:5`)<br>지점: `/api/v2/r/branches` | AI 질문 제출 및 엑셀 드롭 분석 | 레거시의존 |
  | `[lang]/dashboard` | `src/components/dashboard/ai-search/useAiSearchSubmit.ts` | **옛 API** · `POST /api/ai/scrape` (`src/components/dashboard/ai-search/useAiSearchSubmit.ts:40`)<br>**옛 API** · `POST /api/ai/advanced` (`:64`) | 전용: `POST /api/v2/ai/execute` (`src/app/api/v2/ai/execute/route.ts:5`) | 지능형 AI 답변 스트리밍 요청: `POST /api/ai/advanced` → 대응 v2: `POST /api/v2/ai/execute` | 레거시의존 |
  | `[lang]/dashboard` | `src/components/dashboard/LocalAiResultView.tsx` | **옛 API** · `POST /api/ai/feedback` (`src/components/dashboard/LocalAiResultView.tsx:39`) | 범용: `POST /api/v2/r/ai-feedbacks` (`src/app/api/v2/r/[resource]/route.ts:101`) | AI 답변 피드백 저장: `handleFeedback` → 옛 `POST /api/ai/feedback` | 레거시의존 |
  | `[lang]/dashboard` | `src/hooks/useExcelUploader.ts` | **옛 API** · `POST /api/dashboard/excel-upload` (`src/hooks/useExcelUploader.ts:80`)<br>**Firestore 직접** · `Companies/{cc}/Users` (`:88`) | 전용: `POST /api/v2/imports` (`src/app/api/v2/imports/route.ts:5`) | 엑셀 파싱 데이터 일괄 등록: `uploadToFirebase` → 옛 `POST /api/dashboard/excel-upload` | 레거시의존 |
  | `[lang]/dashboard/viewer` | `src/components/dashboard/MicroStopChart.tsx` | **Firestore 직접** · `Companies/{company_code}/MicroStops` onSnapshot (`src/components/dashboard/MicroStopChart.tsx:21`) | 범용: `GET /api/v2/r/downtime-events` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>전용: `/api/v2/analytics/dashboard` | 쓰기 없음 (설비 미세 정지 실시간 차트) | 레거시의존 |
  | `[lang]/mobile/dashboard` | `src/app/[lang]/mobile/dashboard/components/MobileDashboardContent.tsx` | **Firestore 직접** · `Users/{uid}` getDoc (`:48`)<br>**Firestore 직접** · `Companies/{cc}/ProductionOrders` getDocs (`:56`)<br>훅 호출 · `useFinanceDashboard` (`:26`) | 전용: `GET /api/v2/analytics/dashboard` (`src/app/api/v2/analytics/dashboard/route.ts:4`) | 퀵 액션 모달 오픈 트리거 | 레거시의존 |
  | `[lang]/mobile/dashboard` | `src/hooks/useFinanceDashboard.ts` | **Firestore 직접** · `SalesOrders`, `PurchaseOrders`, `Expenses`, `FinancialRecords` onSnapshot (`src/hooks/useFinanceDashboard.ts:47-90`) | 전용: `GET /api/v2/analytics/dashboard` (`src/app/api/v2/analytics/dashboard/route.ts:4`) | 쓰기 없음 | 레거시의존 |
  | `[lang]/mobile/dashboard` | `src/components/mobile/MobileAttendanceWidget.tsx` | **Firestore 직접** · `Companies/{cc}/Attendance` getDocs (`src/components/mobile/MobileAttendanceWidget.tsx:45`)<br>훅 호출 · `useClockInGps` (`:24`) | 전용: `/api/v2/engines/attendance/route.ts:4`<br>범용: `/api/v2/r/attendance-events` | 출퇴근 모달 오픈 | 레거시의존 |
  | `[lang]/mobile/dashboard` | `src/hooks/useClockInGps.ts` | **Firestore 직접** · `Companies/{cc}/Branches` getDocs (`src/hooks/useClockInGps.ts:13`)<br>**옛 API** · `POST /api/hr/attendance` (`:26`) | 전용: `POST /api/v2/engines/attendance/run` (`src/app/api/v2/engines/attendance/run/route.ts:5`)<br>범용: `POST /api/v2/r/attendance-events` | 모바일 GPS 출퇴근 등록: `executeClockIn` → 옛 `POST /api/hr/attendance` | 레거시의존 |
  | `[lang]/mobile/dashboard` | `src/components/mobile/modals/MobileQuickExpenseModal.tsx` | **옛 API** · `GET /api/finance/budget/policy` (`src/components/mobile/modals/MobileQuickExpenseModal.tsx:35`)<br>훅 호출 · `useQuickExpenseSubmit` (`:7`) | 전용: `/api/v2/engines/budget/route.ts:5`<br>범용: `/api/v2/r/expense-claims` | 간이 경비 제출: `submitExpenseDraft` | 레거시의존 |
  | `[lang]/mobile/dashboard` | `src/hooks/useQuickExpenseSubmit.ts` | **옛 API** · `POST /api/finance/quick-expense` (`src/hooks/useQuickExpenseSubmit.ts:68`) | 범용: `POST /api/v2/r/expense-claims` (`src/app/api/v2/r/[resource]/route.ts:101`) 또는 F 도메인 경비 API | 간이 경비 등록: 옛 `POST /api/finance/quick-expense` | 레거시의존 |
  | `[lang]/orders` | `src/app/[lang]/orders/components/OrdersDashboardContent.tsx` | **옛 API** · `GET /api/dashboard/stats?branches=...` (`src/app/[lang]/orders/components/OrdersDashboardContent.tsx:42`) | 전용: `GET /api/v2/analytics/dashboard` (`src/app/api/v2/analytics/dashboard/route.ts:4`)<br>범용: `/api/v2/r/sales-orders` | 쓰기 없음 (조회 및 링크 이동 전용) | 레거시의존 |
  | `ai/advanced/route.ts` | `useAiSearchSubmit.ts:64` 호출; Gemini/LLM API 스트리밍 호출 및 Firestore 토큰 차감 | `POST /api/v2/ai/execute` (`src/app/api/v2/ai/execute/route.ts:5`) | **v2 엔드포인트 구현 완료** (`executeAi` 모듈). 클라이언트 훅 호출 전환 필요. |
  | `ai/feedback/route.ts` | `LocalAiResultView.tsx:39` 호출; Firestore `AiFeedbacks` 문서 생성 | `POST /api/v2/r/ai-feedbacks` (`src/app/api/v2/r/[resource]/route.ts:101`) 또는 `POST /api/v2/ai/interactions/[id]/feedback` | 범용 자원 라우트로 대체 가능. |
  | `ai/scrape/route.ts` | `useAiSearchSubmit.ts:40` 호출; 외부 URL 웹 스크래핑 및 마크다운 변환 | 대응 v2: **없음** (서버 내부 안전 외부 송신 경계 또는 RAG 내부 처리) | 외부 fetch를 브라우저 요청 대신 서버 사이드 RAG 파이프라인으로 캡슐화 필요. |
