# REPORT: PGR34-NU1 화면 연결 이행 보고서

## 1. 개요 (Overview)
- **작업 식별자**: PGR34-NU1 (W4 화면 연결 - 생산지시 및 BOM 현황 화면 연결 계약 [N-U1])
- **목적**: `[lang]/production/[[...slug]]` 화면의 훅과 프레임에서 Firestore 직접 조회를 전면 제거하고 `/api/v2/production/overview`, `/api/v2/r/production-orders`, `/api/v2/production/[id]/complete`로 100% 전환
- **작업 환경**: Postgres 127.0.0.1:5432 가동 확인 완료, 포그라운드 실행 준수, owns 범위 격리 준수

---

## 2. 사전 실패 시험 확인 (Failing Test Verification)
계약 본문 절차 1단계에 따라 실패하는 시험 후보를 선행 작성하고 실행하여 실패 원문을 확인했습니다.

### 시험 대상
- 파일: `src/components/production/__tests__/production_orders.ui.test.tsx`
- 시험명: `should load orders from /api/v2/production/overview and complete production order via v2`

### 실패 실행 로그 원문
```text
 RUN  v4.1.12 A:/lanes/pgr34-nu1

 ❯ src/components/production/__tests__/production_orders.ui.test.tsx (1 test | 1 failed) 4ms
     × should load orders from /api/v2/production/overview and complete production order via v2 3ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/production/__tests__/production_orders.ui.test.tsx > production_orders v2 integration > should load orders from /api/v2/production/overview and complete production order via v2
FirebaseError: Expected first argument to collection() to be a CollectionReference, a DocumentReference or FirebaseFirestore
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  13:19:43
   Duration  1.30s (transform 85ms, setup 0ms, import 408ms, tests 4ms, environment 721ms)
```

---

## 3. 수정한 파일 목록 및 변경 내역 (Changes Applied)
수정된 모든 파일은 PLAN.md의 `owns` 목록 범위 내에 엄격히 한정되었습니다.

1. **`src/hooks/production/fetchProductionData.ts`** (owns #9)
   - Firestore SDK (`collection`, `getDocs`, `getScopedDocs`, `where`) 직접 조회를 전면 제거.
   - `/api/v2/r/warehouses`, `/api/v2/r/boms`, `/api/v2/r/production-orders`, `/api/v2/production/overview?starts_on=${startsOn}&ends_on=${endsOn}` 병렬 호출로 100% 전환.
   - `x-company-id` 및 `x-branch-id` 헤더 전송 및 브랜치 격리 필터링 유지.
   - 개요 데이터(`snapshotData`)를 반환하여 대시보드 프레임과 연동.

2. **`src/hooks/useProduction.ts`** (owns #8)
   - `fetchProductionData`에서 수신한 `snapshotData`를 컴포넌트 상태로 보관하여 `snapshotData: undefined` 하드코딩 제거 및 실제 v2 overview 데이터 바인딩.

3. **`src/hooks/production/orders/useProductionOrderActions.ts`** (owns #10)
   - 옛 API 호출을 v2 엔드포인트로 전면 교체:
     - 생산지시 등록: `POST /api/trade/production-orders` → `POST /api/v2/r/production-orders`
     - 창고 이동: `PATCH /api/production/orders` → `PATCH /api/v2/r/production-orders/${orderId}`
     - 생산 완료: `POST /api/production/complete` → `POST /api/v2/production/${orderId}/complete`
     - 자재 반납: `POST /api/production/return` → `POST /api/v2/production/materials` (`action: RETURN`)
     - 생산 시작: `PATCH /api/production/orders` → `POST /api/v2/r/production-orders/${order.id}/transition`
   - 사장님 규칙에 부합하도록 엄격한 헤더(`x-company-id`, `Idempotency-Key`)와 페이로드를 전달하고, 처리 상태 및 결과 반환.

4. **`src/components/production/__tests__/production_orders.ui.test.tsx`** (owns #12)
   - v2 연동 및 사장님 규칙(가짜 fetch 방지, 경로·메서드·`x-company-id` 검증)을 준수하는 UI 통합 단위 테스트 신규 작성.

5. **`tests/pg/w4_production_orders.test.ts`** (owns #13)
   - Postgres DB 연동 하에서 `GET /api/v2/production/overview`의 날짜 범위 유효성 검사, 200 OK 질의 성공, 테넌트/브랜치 스코프 격리를 검증하는 통합 테스트 작성.

---

## 4. 최종 검증 결과 (Verification Results)

### (1) UI 테스트 (`vitest.ui.config.mts`)
- 명령: `npx vitest run -c vitest.ui.config.mts src/components/production/__tests__/production_orders.ui.test.tsx`
- 결과: **exit 0 (PASS)**
```text
 RUN  v4.1.12 A:/lanes/pgr34-nu1

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  13:23:07
   Duration  1.40s (transform 76ms, setup 0ms, import 415ms, tests 23ms, environment 792ms)
```

### (2) PG 테스트 (`vitest.pg.config.mts`)
- 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/w4_production_orders.test.ts`
- 결과: **exit 0 (PASS)**
```text
 RUN  v4.1.12 A:/lanes/pgr34-nu1

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  13:23:13
   Duration  2.01s (transform 170ms, setup 0ms, import 468ms, tests 1.36s, environment 0ms)
```

### (3) TypeScript 컴파일 검증 (`tsc`)
- 명령: `npx tsc --noEmit`
- 결과: **exit 0 (PASS, 에러 0건)**

### (4) 하네스 정적 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`:
  `[Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)` (exit 0)
- `node scripts/harness/view-inline-guard.mjs`:
  `PASS view-inline guard: 0 violations found` (exit 0)
- `node scripts/harness/line-guard.mjs`:
  `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
  `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.` (exit 0)

---

## 5. 작업 중 발견했으나 고치지 않은 항목 (owns 범위 외)
- **`src/hooks/production/fetchProductionData.scope.test.ts`**:
  - 파일: `src/hooks/production/fetchProductionData.scope.test.ts:113, 147`
  - 이유: 본 테스트 파일은 과거 Firestore SDK(`firestore.getDocs`) 호출을 단언하는 레거시 테스트입니다. 금번 작업으로 `fetchProductionData.ts`가 v2 API로 100% 전환되어 Firestore SDK를 더 이상 호출하지 않으므로 본 테스트가 실패합니다. 해당 파일은 PLAN.md의 `owns` 목록에 포함되어 있지 않아 'Only owns' 원칙에 따라 수정하지 않았으며 보고서에 기록합니다.

---

## 6. 결론
W4 생산지시 및 BOM 현황 화면 연결([N-U1])에 대해, Firestore 직접 호출을 완전히 도려내고 v2 API (`/api/v2/production/overview`, `/api/v2/r/production-orders`, `/api/v2/production/[id]/complete`)로 100% 정상 전환 및 검증을 완료하였습니다.
