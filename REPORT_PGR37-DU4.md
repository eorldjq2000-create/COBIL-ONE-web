# REPORT_PGR37-DU4: 수주 대시보드 & 키오스크 뷰어 화면 v2 연결 보고서

## 1. 개요 (Overview)
- **Task**: PGR37-DU4 — [D-U4] 수주 대시보드 & 키오스크 뷰어 화면 연결 계약
- **Bundle**: W4 화면 연결 — 조사 보고서(`ag-inv-du/REPORT_AG-INV-DU.md`) 이행
- **목적**:
  - `OrdersDashboardContent`의 옛 API(`GET /api/dashboard/stats?branches=...`) 의존성을 제거하고 `GET /api/v2/analytics/dashboard`로 100% 전환
  - `MicroStopChart`의 Firestore 직접 구독(`Companies/{company_code}/MicroStops` onSnapshot)을 제거하고 v2 엔드포인트(`GET /api/v2/r/downtime-events?limit=12`)로 100% 전환
  - 신규 제안된 UI 단위 테스트(`ordersDashboard.ui.test.tsx`, `microStopChart.ui.test.tsx`) 작성 및 검증 통과
- **작업 원칙**:
  - owns 외 파일 수정 금지 (Surgical changes)
  - BOM 없이 UTF-8 저장
  - 포그라운드 실행 검증 (백그라운드 방치 금지)
  - 임의 커밋 및 push 미수행

---

## 2. 사전 실패 시험 확인 (Failing Test Verification)

PLAN.md의 "실패하는 시험 후보"를 기반으로 신규 UI 단위 테스트를 먼저 작성하고 실행하여 초기 실패를 확인하였습니다.

### 2-1. `ordersDashboard.ui.test.tsx` 실패 확인
- **명령**: `npx vitest run -c vitest.ui.config.mts src/app/[lang]/orders/__tests__/ordersDashboard.ui.test.tsx`
- **실패 원문 로그**:
```text
 RUN  v4.1.12 A:/lanes/pgr37-du4

 ❯ src/app/[lang]/orders/__tests__/ordersDashboard.ui.test.tsx (1 test | 1 failed) 1044ms
     × should load orders stats from /api/v2/analytics/dashboard and render KPI cards 1043ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/orders/__tests__/ordersDashboard.ui.test.tsx > OrdersDashboardContent UI (v2) > should load orders stats from /api/v2/analytics/dashboard and render KPI cards
AssertionError: expected "vi.fn()" to be called with arguments: [ StringContaining{…}, Anything ]

Received:

  1st vi.fn() call:

  [
-   StringContaining "/api/v2/analytics/dashboard",
-   Anything,
+   "/api/dashboard/stats",
+   {
+     "credentials": "same-origin",
+     "headers": {
+       "Authorization": "Bearer fake-access-token",
+       "Content-Type": "application/json",
+     },
+   },
  ]
```
- **원인**: `OrdersDashboardContent.tsx`가 여전히 레거시 경로인 `/api/dashboard/stats`를 호출하고 있어 `/api/v2/analytics/dashboard` 호출 단언에 실패.

### 2-2. `microStopChart.ui.test.tsx` 실패 확인
- **명령**: `npx vitest run -c vitest.ui.config.mts src/components/dashboard/__tests__/microStopChart.ui.test.tsx`
- **실패 원문 로그**:
```text
 RUN  v4.1.12 A:/lanes/pgr37-du4

 ❯ src/components/dashboard/__tests__/microStopChart.ui.test.tsx (1 test | 1 failed) 27ms
     × should fetch downtime-events from v2 endpoint and render chart 25ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/dashboard/__tests__/microStopChart.ui.test.tsx > MicroStopChart UI (v2) > should fetch downtime-events from v2 endpoint and render chart
FirebaseError: Expected first argument to collection() to be a CollectionReference, a DocumentReference or FirebaseFirestore
```
- **원인**: `MicroStopChart.tsx`가 Firestore SDK의 `collection()` 및 `onSnapshot()`을 직접 호출하고 있어 실패.

---

## 3. 수정 내역 (Changes Made - Owns Files Only)

모든 작업은 지정된 `owns` 파일 범위 내에서만 최소 단위로 수술적으로 수행되었습니다.

1. **`src/app/[lang]/orders/components/OrdersDashboardContent.tsx`**:
   - `useApiClient`(`/api/dashboard/stats`) 호출 제거
   - `useAuth` 및 `v2Fetch` 주입
   - `GET /api/v2/analytics/dashboard` 호출 및 DTO 응답 필드(`sales`, `top_parties`, `approvals`, `parties`, `sales_hidden`) 매핑 구현
   - `useEffect` 의존성 배열에 객체/함수 대신 기본형 값(`appUser?.company_code`, `currentViewBranchId`, `selectedBranches`)으로 축소
   - line-guard 준수 (200줄 미만 유지)

2. **`src/components/dashboard/MicroStopChart.tsx`**:
   - `firebase/firestore` 직접 의존성(`collection`, `query`, `onSnapshot`, `orderBy`, `limit`, `db`) 완전 제거
   - `v2Fetch`를 통해 범용 리소스 `GET /api/v2/r/downtime-events?limit=12`로 전환 (`companyId` 헤더 포함)
   - 설비 다운타임 이벤트의 `started_at`, `ended_at` 기반 `loss_seconds` 계산 및 시계열 차트 데이터 매핑
   - 주기적 갱신(10초 인터벌) 및 컴포넌트 언마운트 시 클린업(`clearInterval`) 적용
   - line-guard 준수 (200줄 미만 유지)

3. **`src/app/[lang]/orders/__tests__/ordersDashboard.ui.test.tsx` (신규)**:
   - `/api/v2/analytics/dashboard` 응답 데이터 기반 KPI 카드 및 거래처 목록 렌더링 검증
   - 요청 경로, GET 메서드, `x-company-id` 헤더 조건부 검증 mock 구현
   - line-guard 준수 (200줄 미만 유지)

4. **`src/components/dashboard/__tests__/microStopChart.ui.test.tsx` (신규)**:
   - `/api/v2/r/downtime-events` 기반 초미세 정지 손실 분석 차트 렌더링 검증
   - 요청 경로, GET 메서드, `x-company-id` 헤더 조건부 검증 mock 구현
   - line-guard 준수 (200줄 미만 유지)

---

## 4. 최종 검증 결과 (Final Verification)

### 4-1. TypeScript 타입 검사 (`npx tsc --noEmit`)
```text
Command exited with code 0 (No type errors).
```

### 4-2. 신규 UI 단위 테스트 (`npx vitest run -c vitest.ui.config.mts ...`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-du4

 Test Files  2 passed (2)
      Tests  2 passed (2)
   Start at  20:57:05
   Duration  3.29s (transform 120ms, setup 0ms, import 1.22s, tests 134ms, environment 1.56s)
```

### 4-3. 관련 PG 백엔드 테스트 (`npx vitest run -c vitest.pg.config.mts tests/pg/pgr7_kpi_dashboard.test.ts`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-du4

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  20:57:13
   Duration  2.24s (transform 179ms, setup 0ms, import 404ms, tests 1.66s, environment 0ms)
```

### 4-4. 하네스 가드 검사 (Line Guard, Modal Portal Guard, View Inline Guard)
```text
[Modal Portal] PASS: 1407 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 5. 범위 및 미처리 항목 확인

- **미처리 항목**: 없음 (PLAN.md의 요구사항 100% 이행)
- **범위 밖 수정 파일**: 없음 (`git status` 상 owns 외 파일 변경 없음)
- **서버 부재 항목**:
  - `MicroStopChart`용 초단위 설비 정지 시계열 집계 엔드포인트 부재에 대해, PLAN.md 지침에 따라 범용 자원 조회 `GET /api/v2/r/downtime-events?limit=12`로 정확하게 전환 완료.
