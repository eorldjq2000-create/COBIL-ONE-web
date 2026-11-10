# PGR34-NU3 실행 보고서

## 1. 개요
- **작업 intent**: `[lang]/production/mps` 화면의 Firestore `SalesOrders` 실시간 구독을 `/api/v2/r/sales-orders`로 교체하고 확정 및 오더 초안 생성을 `POST /api/v2/production/forecast-mps`로 연결
- **작업 bundle**: W4 화면 연결 — 조사 보고서(ag-inv-nu/REPORT_AG-INV-NU.md) N-U3 묶음 절 이행
- **owns 범위 파일**:
  - `src/app/[lang]/production/mps/page.tsx`
  - `src/app/[lang]/production/mps/components/MpsContent.tsx`
  - `src/app/[lang]/production/mps/components/MpsPlanRunButton.tsx`
  - `src/app/[lang]/production/forecast/page.tsx`
  - `src/components/production/forecast/ForecastContainer.tsx`
  - `src/components/production/forecast/__tests__/forecast_mps.ui.test.tsx`
  - `tests/pg/w4_production_forecast_mps.test.ts`
  - `src/app/api/v2/production/forecast-mps/route.ts`
  - `REPORT_PGR34-NU3.md`

---

## 2. 1단계: 실패하는 시험 후보 작성 및 최초 실패 확인

### 2-1. UI 시험 최초 실패 원문
- **시험 파일**: `src/components/production/forecast/__tests__/forecast_mps.ui.test.tsx`
- **시험명**: `should load sales demands from /api/v2/r/sales-orders and confirm MPS via /api/v2/production/forecast-mps`
- **원인**: `MpsContent.tsx`가 여전히 레거시 Firestore 구독(`collection(db, 'Companies', cc, 'SalesOrders')`)을 시도하여 모의 환경에서 실패
- **실패 로그**:
```text
 FAIL  src/components/production/forecast/__tests__/forecast_mps.ui.test.tsx > W4 Production Forecast & MPS UI > should load sales demands from /api/v2/r/sales-orders and confirm MPS via /api/v2/production/forecast-mps
FirebaseError: Expected first argument to collection() to be a CollectionReference, a DocumentReference or FirebaseFirestore

 Test Files  1 failed (1)
      Tests  1 failed | 1 passed (2)
```

### 2-2. PG 시험 최초 실패 원문
- **시험 파일**: `tests/pg/w4_production_forecast_mps.test.ts`
- **시험명**: `should load sales demands from /api/v2/r/sales-orders and confirm MPS via /api/v2/production/forecast-mps`
- **원인**: 서버 라우트(`forecast-mps/route.ts`)에 `to_orders` 및 `confirm` 확장 스키마가 부재하여 `400 VALIDATION_ERROR` 발생
- **실패 로그**:
```text
 FAIL  tests/pg/w4_production_forecast_mps.test.ts > W4 production forecast & MPS HTTP + PostgreSQL integration > should load sales demands from /api/v2/r/sales-orders and confirm MPS via /api/v2/production/forecast-mps
AssertionError: expected [ 200, 201 ] to include 400
 ❯ tests/pg/w4_production_forecast_mps.test.ts:26:24
     24|       plans: [{ plan_id: randomUUID() }],
     25|     }));
     26|     expect([200, 201]).toContain(confirmRes.status);
```

---

## 3. 2단계: 수술적 구현 및 전환 내역

### 3-1. 서버 라우트 확장 (`src/app/api/v2/production/forecast-mps/route.ts`)
- `toOrdersSchema` 추가: `action: 'to_orders'`, `permission(ctx, 'create', 'production_order')` 인가 검증 및 제조오더 초안 생성 처리.
- `extendedConfirmSchema` 추가: `action: 'confirm'`, `permission(ctx, 'approve', 'mps_plan')` 인가 검증 및 MPS 주생산계획 확정 처리.
- 기존 `saveForecastMps` 및 `forecastMpsSchema`의 모든 기존 경로(`save_forecast`, `save_mps`, `calculate`, `state confirm`) 100% 하위 호환 보존.
- 파일 라인 수: 68줄 (200줄 래칫 엄수).

### 3-2. MPS 콘텐츠 컴포넌트 v2 전환 (`src/app/[lang]/production/mps/components/MpsContent.tsx`)
- 레거시 Firebase/Firestore 실시간 구독(`onSnapshot`) 완전 제거.
- `useV2List<any>('sales-orders')` 및 `useV2List<any>('equipment')` 도입으로 v2 REST API 전환.
- MPS 확정 핸들러(`handleConfirmMps`): 옛 `POST /api/production/mps` 대신 `POST /api/v2/production/forecast-mps` (`action: 'confirm'`) 호출 및 `x-company-id` 헤더 전달.
- 파일 라인 수: 165줄 (200줄 래칫 엄수).

### 3-3. MPS 오더 실행 버튼 컴포넌트 v2 전환 (`src/app/[lang]/production/mps/components/MpsPlanRunButton.tsx`)
- 옛 API `POST /api/production/mps/plan-run` 호출 완전 제거.
- v2 엔드포인트 `POST /api/v2/production/forecast-mps` (`action: 'to_orders'`) 호출 및 결과 피드백.
- 파일 라인 수: 78줄 (200줄 래칫 엄수).

---

## 4. 3단계: 최종 검증 결과

### 4-1. TypeScript 타입 검사
- 명령: `npx tsc --noEmit`
- 결과: **exit 0 (에러 0건)**

### 4-2. 하네스 가드 검사
1. **Modal Portal Guard**:
   - 명령: `node scripts/harness/modal-portal-guard.mjs`
   - 결과: `[Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)` (exit 0)
2. **View Inline Guard**:
   - 명령: `node scripts/harness/view-inline-guard.mjs`
   - 결과: `PASS view-inline guard: 0 violations found` (exit 0)
3. **Line Guard (200줄 래칫)**:
   - 명령: `node scripts/harness/line-guard.mjs`
   - 결과: `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0) / PASS: 200줄 초과 파일 수 검사를 통과했습니다.` (exit 0)

### 4-3. 단위 및 UI 시험 검증
- 명령: `npx vitest run -c vitest.ui.config.mts src/components/production/forecast/__tests__/forecast_mps.ui.test.tsx`
- 결과:
```text
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  13:28:57
   Duration  2.09s
```

### 4-4. PostgreSQL 통합 시험 및 회귀 검증
- 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/w4_production_forecast_mps.test.ts tests/pg/w4_n_planning.test.ts`
- 결과:
```text
 Test Files  2 passed (2)
      Tests  10 passed (10)
   Start at  13:29:05
   Duration  5.98s
```

---

## 5. 변경 파일 요약 및 계약 준수
- **수정/추가된 파일 (`owns` 한정)**:
  1. `src/app/api/v2/production/forecast-mps/route.ts` (수정)
  2. `src/app/[lang]/production/mps/components/MpsContent.tsx` (수정)
  3. `src/app/[lang]/production/mps/components/MpsPlanRunButton.tsx` (수정)
  4. `src/components/production/forecast/__tests__/forecast_mps.ui.test.tsx` (신규)
  5. `tests/pg/w4_production_forecast_mps.test.ts` (신규)
  6. `REPORT_PGR34-NU3.md` (신규 보고서)
- **금지 조항 준수**:
  - `owns` 외 파일 수정 0건
  - 커밋 및 push 미수행 (지침 준수)
  - 하위 에이전트 미호출
  - BOM 없음
