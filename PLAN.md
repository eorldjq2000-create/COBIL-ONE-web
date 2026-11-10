---
intent: "PGR37-DU8 — 조사 보고서(ag-inv-du/REPORT_AG-INV-DU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/mobile/dashboard/page.tsx"
  - "src/app/[lang]/mobile/dashboard/components/MobileDashboardContent.tsx"
  - "src/app/[lang]/mobile/dashboard/components/MobileFinanceKpiCards.tsx"
  - "src/components/mobile/MobileAttendanceWidget.tsx"
  - "src/components/mobile/modals/MobileClockInModal.tsx"
  - "src/hooks/useClockInGps.ts"
  - "src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx"
  - "tests/pg/w4_d_u8_mobile_dashboard.test.ts"
  - "tests/e2e/e2e-7-mobile/mobile-375.spec.ts"
  - "tests/pg/pgr7_kpi_dashboard.test.ts"
  - "REPORT_PGR37-DU8.md"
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

### 묶음 8: D-U8 — 모바일 대시보드 & 모바일 퀵 액션 연결 계약 (6개 파일)
- **intent**: 모바일 대시보드의 출퇴근/간이지출/재고조정 퀵 액션 모달과 Firestore 직접 조회를 v2로 전환
- **owns**:
  - `src/app/[lang]/mobile/dashboard/page.tsx`
  - `src/app/[lang]/mobile/dashboard/components/MobileDashboardContent.tsx`
  - `src/app/[lang]/mobile/dashboard/components/MobileFinanceKpiCards.tsx`
  - `src/components/mobile/MobileAttendanceWidget.tsx`
  - `src/components/mobile/modals/MobileClockInModal.tsx`
  - `src/hooks/useClockInGps.ts`
  - `src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx` (신규 제안)
  - `tests/pg/w4_d_u8_mobile_dashboard.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should clock in via /api/v2/engines/attendance/run with Idempotency-Key header`
  - 단언:
    - `expect(clockInRes.status).toBe(200)`
    - `expect(clockInHeaders['Idempotency-Key']).toBeDefined()`
- **서버가 "없음"이라 막히는 항목**:
  - 모바일 간이지출용 정책 조회 API 및 전용 영수증 업로드 세션 연동.
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - 출퇴근 확인 버튼 (`MobileClockInModal.tsx:75` -> `useClockInGps.ts:26`): `POST /api/hr/attendance`, **Idempotency-Key 헤더 없음 (누락)**.
  - 재고 입출고 확인 버튼 (`MobileStockInOutModal.tsx:61` -> `useStockInOutTransaction.ts:11`): `POST /api/inventory/stock-adjust`, **Idempotency-Key 헤더 없음 (누락)**.
  - 간이지출 제출 버튼 (`MobileQuickExpenseModal.tsx:57` -> `useQuickExpenseSubmit.ts:68`): `POST /api/finance/quick-expense`, 바디에만 `idempotency_key`를 실어 보냄 (`:59`), **HTTP 헤더 Idempotency-Key는 누락**.
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `tests/e2e/e2e-7-mobile/mobile-375.spec.ts`
  - `tests/pg/pgr7_kpi_dashboard.test.ts`


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/mobile/dashboard` | `src/app/[lang]/mobile/dashboard/components/MobileDashboardContent.tsx` | **Firestore 직접** · `Users/{uid}` getDoc (`:48`)<br>**Firestore 직접** · `Companies/{cc}/ProductionOrders` getDocs (`:56`)<br>훅 호출 · `useFinanceDashboard` (`:26`) | 전용: `GET /api/v2/analytics/dashboard` (`src/app/api/v2/analytics/dashboard/route.ts:4`) | 퀵 액션 모달 오픈 트리거 | 레거시의존 |
  | `[lang]/mobile/dashboard` | `src/components/mobile/MobileAttendanceWidget.tsx` | **Firestore 직접** · `Companies/{cc}/Attendance` getDocs (`src/components/mobile/MobileAttendanceWidget.tsx:45`)<br>훅 호출 · `useClockInGps` (`:24`) | 전용: `/api/v2/engines/attendance/route.ts:4`<br>범용: `/api/v2/r/attendance-events` | 출퇴근 모달 오픈 | 레거시의존 |
  | `[lang]/mobile/dashboard` | `src/hooks/useClockInGps.ts` | **Firestore 직접** · `Companies/{cc}/Branches` getDocs (`src/hooks/useClockInGps.ts:13`)<br>**옛 API** · `POST /api/hr/attendance` (`:26`) | 전용: `POST /api/v2/engines/attendance/run` (`src/app/api/v2/engines/attendance/run/route.ts:5`)<br>범용: `POST /api/v2/r/attendance-events` | 모바일 GPS 출퇴근 등록: `executeClockIn` → 옛 `POST /api/hr/attendance` | 레거시의존 |
  | `[lang]/mobile/dashboard` | `src/components/mobile/modals/MobileClockInModal.tsx` | 훅 호출 · `useClockInGps` (`src/components/mobile/modals/MobileClockInModal.tsx:28`) | 전용: `POST /api/v2/engines/attendance/run` | 출퇴근 확인 클릭: `handleClockIn` | 레거시의존 |
