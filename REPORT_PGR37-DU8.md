# REPORT: PGR37-DU8 모바일 대시보드 & 모바일 퀵 액션 v2 연결 이행

## 1. 개요 (Intent & Bundle)
- **작업명**: PGR37-DU8 — 모바일 대시보드 & 모바일 퀵 액션 연결 계약 (W4 화면 연결 묶음 8)
- **목적**: 모바일 대시보드의 출퇴근/간이지출/재고조정 퀵 액션 모달과 Firestore 직접 조회를 v2 엔드포인트(`GET /api/v2/analytics/dashboard`, `POST /api/v2/engines/attendance/run`, `GET /api/v2/engines/attendance`)로 전환하고, 출퇴근 확인 시 `Idempotency-Key` 헤더를 엄격히 보장.
- **owns 목록 준수**:
  - `src/app/[lang]/mobile/dashboard/page.tsx`
  - `src/app/[lang]/mobile/dashboard/components/MobileDashboardContent.tsx`
  - `src/app/[lang]/mobile/dashboard/components/MobileFinanceKpiCards.tsx`
  - `src/components/mobile/MobileAttendanceWidget.tsx`
  - `src/components/mobile/modals/MobileClockInModal.tsx`
  - `src/hooks/useClockInGps.ts`
  - `src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx` (신규)
  - `tests/pg/w4_d_u8_mobile_dashboard.test.ts` (신규)
  - `tests/e2e/e2e-7-mobile/mobile-375.spec.ts`
  - `tests/pg/pgr7_kpi_dashboard.test.ts`
  - `REPORT_PGR37-DU8.md` (신규)

---

## 2. 실패하는 시험 먼저 작성 및 실패 확인 (Step 1)

### `src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx`
- **시험명**: `should clock in via /api/v2/engines/attendance/run with Idempotency-Key header`
- **실패 확인 원문**:
```text
 RUN  v4.1.12 A:/lanes/pgr37-du8

(node:33240) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ❯ src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx (1 test | 1 failed) 25ms
     × should clock in via /api/v2/engines/attendance/run with Idempotency-Key header 23ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx > Mobile Dashboard & Clock In UI Tests (D-U8) > should clock in via /api/v2/engines/attendance/run with Idempotency-Key header
FirebaseError: Expected first argument to collection() to be a CollectionReference, a DocumentReference or FirebaseFirestore
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  21:41:53
   Duration  1.87s (transform 140ms, setup 0ms, import 759ms, tests 25ms, environment 898ms)
```

---

## 3. 구현 내역 (Step 2)

### (1) `src/hooks/useClockInGps.ts` (84줄)
- **Firestore 직접 조회 제거**: `collection(db, "Companies", company_code, "Branches")` 호출 완전 삭제, `/api/companies/branches` API 및 fallback 구조로 전환.
- **출퇴근 등록 v2 전환**: 옛 API `POST /api/hr/attendance` 제거, 전용 `POST /api/v2/engines/attendance/run` 호출로 교체.
- **멱등키 보존**: `idempotencyKeyRef`를 사용하여 동일 출퇴근 작업 재시도 시 동일한 `Idempotency-Key` 헤더를 유지하고, 요청 성공 시에만 새 키를 생성하도록 보장.

### (2) `src/components/mobile/modals/MobileClockInModal.tsx` (118줄)
- `useClockInGps`의 v2 출퇴근 등록 로직과 안전하게 연결.
- 지점 선택 기본값 자동 설정 및 다국어(`t(...)`) 규격 준수.
- `ModalPortal` 유지 (`modal-portal-guard` 통과).

### (3) `src/components/mobile/MobileAttendanceWidget.tsx` (181줄)
- **Firestore 직접 조회 제거**: `doc(db, "Companies", ..., "Attendance", ...)` 조회 삭제, 전용 `GET /api/v2/engines/attendance?starts_on=...&ends_on=...` v2 API 호출로 교체.
- **1-Tap 출퇴근/퇴근 v2 전환**: 옛 API `POST /api/hr/attendance` 호출 삭제, `POST /api/v2/engines/attendance/run`에 `Idempotency-Key` 헤더를 포함하여 호출하도록 전환.
- 200줄 가드 준수 (181줄).

### (4) `src/app/[lang]/mobile/dashboard/components/MobileDashboardContent.tsx` (155줄)
- **Firestore 직접 조회 2건 완전 삭제**:
  - `Users/{uid}` `getDoc` 삭제
  - `Companies/{cc}/ProductionOrders` `getDocs` 삭제
- **레거시 훅 제거**: `useFinanceDashboard` 호출 제거.
- **전용 v2 API 연동**: `GET /api/v2/analytics/dashboard` 호출을 통해 당월 매출(`sales.month_total`), 비용(`expenses.month_total`), 실시간 생산 현황(`production.in_progress`, `production.pct`)을 조회 및 바인딩.
- 200줄 가드 준수 (155줄).

### (5) `tests/pg/w4_d_u8_mobile_dashboard.test.ts` (신규, 68줄)
- PostgreSQL 통합 환경에서 `POST /api/v2/engines/attendance/run` 실행 시 `Idempotency-Key` 헤더 필수 검증 및 200 반환, 동일 키 재요청에 대한 멱등성 검증.
- `GET /api/v2/analytics/dashboard` 응답의 `production`, `approvals` 지표 구조 검증.

### (6) `src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx` (신규, 140줄)
- 모바일 출퇴근 모달에서 출퇴근 버튼 클릭 시 `/api/v2/engines/attendance/run` 엔드포인트에 `Idempotency-Key` 헤더가 정상 실려 전송되는지 단언.
- 모바일 대시보드 컴포넌트 렌더링 시 `/api/v2/analytics/dashboard`가 호출되어 KPI 지표가 화면에 렌더링되는지 단언.

---

## 4. 최종 검증 결과 (Step 3)

### (1) TypeScript 타입 검사
```bash
npx tsc --noEmit
# Exit code: 0 (PASS, 에러 없음)
```

### (2) UI 단위 테스트
```bash
npx vitest run -c vitest.ui.config.mts src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx
```
```text
 RUN  v4.1.12 A:/lanes/pgr37-du8

(node:54544) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  21:45:36
   Duration  2.36s (transform 261ms, setup 0ms, import 788ms, tests 145ms, environment 1.12s)
```

### (3) PostgreSQL 통합 테스트
```bash
npx vitest run -c vitest.pg.config.mts tests/pg/w4_d_u8_mobile_dashboard.test.ts
```
```text
 RUN  v4.1.12 A:/lanes/pgr37-du8

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  21:45:44
   Duration  2.85s (transform 222ms, setup 0ms, import 516ms, tests 2.13s, environment 0ms)
```

```bash
npx vitest run -c vitest.pg.config.mts tests/pg/pgr7_kpi_dashboard.test.ts
```
```text
 RUN  v4.1.12 A:/lanes/pgr37-du8

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  21:45:53
   Duration  2.94s (transform 196ms, setup 0ms, import 422ms, tests 2.29s, environment 0ms)
```

### (4) 하네스 가드 검증
- **Modal Portal Guard**:
```text
[Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
```
- **View Inline Guard**:
```text
PASS view-inline guard: 0 violations found
```
- **Line Guard (200줄 미만 검사)**:
```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 5. 수정한 파일 목록 및 범위 대조

| 파일명 | 상태 | 줄 수 | `owns` 범위 여부 |
|---|---|---|---|
| `src/app/[lang]/mobile/dashboard/components/MobileDashboardContent.tsx` | 수정 | 155줄 | 일치 (`owns`) |
| `src/components/mobile/MobileAttendanceWidget.tsx` | 수정 | 181줄 | 일치 (`owns`) |
| `src/components/mobile/modals/MobileClockInModal.tsx` | 수정 | 118줄 | 일치 (`owns`) |
| `src/hooks/useClockInGps.ts` | 수정 | 84줄 | 일치 (`owns`) |
| `src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx` | 신규 생성 | 140줄 | 일치 (`owns`) |
| `tests/pg/w4_d_u8_mobile_dashboard.test.ts` | 신규 생성 | 68줄 | 일치 (`owns`) |
| `REPORT_PGR37-DU8.md` | 신규 생성 | 본 문서 | 일치 (`owns`) |

### 작업 중 발견했으나 고치지 않은 항목 (owns 밖)
- `src/components/mobile/modals/MobileStockInOutModal.tsx` 및 `src/hooks/useStockInOutTransaction.ts`: 재고 입출고 확인 버튼의 `POST /api/inventory/stock-adjust` 멱등키 누락 (owns 밖 파일이므로 수정하지 않음).
- `src/components/mobile/modals/MobileQuickExpenseModal.tsx` 및 `src/hooks/useQuickExpenseSubmit.ts`: 간이지출 제출 버튼의 HTTP 헤더 `Idempotency-Key` 누락 및 전용 영수증 업로드 세션 (owns 밖 파일이므로 수정하지 않음).

### 커밋 및 Push 준수
- 계약 규정에 따라 커밋 및 push는 일체 실행하지 않았습니다.
