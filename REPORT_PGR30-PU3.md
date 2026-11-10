# PGR30-PU3 발주서(PO) 등록 폼 및 결재선·신용위험 연결 이행 보고서

## 1. 개요 및 목적 (Intent)
- **작업명**: PGR30-PU3 (W4 발주서 기안 폼 v2 전환 및 레거시 제거)
- **목적**:
  - 발주서 기안 폼(`PurchaseOrderForm.tsx`, `usePurchaseOrderFormLogic.ts`)에서 Firestore `Users` 직접 조회를 제거하고 `/api/v2/hr/employees` 엔드포인트 연동으로 전환.
  - 단가 계약 조회를 구형 `/api/scm/price-master`에서 `/api/v2/r/price-lists`로 전환.
  - 기안 상신 시 `/api/v2/d/purchase-orders` (POST)를 호출하도록 연계 및 멱등키/결재선 파라미터 보존.
  - 국세청 거래처 상태 실시간 조회 v2 부재에 대응하여, 신용 조회 불가/미확인 시 차단하지 않고 경고 배너만 노출하는 프론트엔드 폴백(`usePOCreditRisk.ts`) 적용.
  - 200줄 초과 방지 규칙(line-guard) 및 무결성 가드 준수.

---

## 2. 파일 소유권 (Owns) 대조

| 항목 | PLAN.md owns 지정 파일 | 작업 내용 | 규칙 준수 |
|---|---|---|---|
| 1 | `src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx` | v2 UI 연동 테스트 신규 작성 (실패 검증 선행) | 신규 생성 (119줄) |
| 2 | `src/components/SCM/PurchaseOrderForm.tsx` | `onCreate` prop 옵셔널 지원 및 v2 연동 인터페이스 정합 | 수정 완료 (169줄) |
| 3 | `src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts` | Firestore 제거, `/api/v2/hr/employees`, `/api/v2/r/price-lists`, `/api/v2/d/purchase-orders` 연동 | 수정 완료 (144줄) |
| 4 | `src/components/SCM/purchase-order/POApprovalLineSection.tsx` | 기존 로컬 상태/Props 결재선 정합 확인 | 준수 (71줄) |
| 5 | `src/components/SCM/purchase-order/POItemsTable.tsx` | 기존 품목 편집 테이블 로컬 상태/Props 정합 확인 | 준수 (106줄) |
| 6 | `src/components/SCM/purchase-order/usePOCreditRisk.ts` | 국세청 NTS 실시간 조회 장애 시 프론트엔드 폴백(경고 노출 및 차단 해제) 구현 | 수정 완료 (105줄) |
| 7 | `src/components/finance/CreditRiskAlarmBanner.tsx` | 경고/위험 배너 렌더링 검증 | 준수 (87줄) |
| 8 | `tests/e2e/w4/purchase_order_form.spec.ts` | E2E 계약 테스트 (메서드/헤더 검증 및 카운트 단언) | 신규 생성 (77줄) |
| 9 | `tests/pg/w4_purchase_order_form.test.ts` | Postgres 원장 통합 테스트 (`/api/v2/d/purchase-orders` 201 생성 및 PO- 번호 검증) | 신규 생성 (64줄) |
| 10 | `REPORT_PGR30-PU3.md` | 이행 보고서 | 본 파일 |

*`owns` 목록 외 파일은 일절 수정하지 않았음.*

---

## 3. 선행 실패 테스트 검증 (Step 1 Verbatim Output)

`src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx` 작성 후 수정 전 컴포넌트를 대상으로 실행하여 실패 원문을 포착함:

```
 RUN  v4.1.12 A:/lanes/pgr30-pu3

stderr | src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx > PurchaseOrderForm v2 UI Connection > should load staff from /api/v2/hr/employees and create purchase order via /api/v2/d/purchase-orders
Staff fetch error [FirebaseError: Expected first argument to collection() to be a CollectionReference, a DocumentReference or FirebaseFirestore] {
  code: 'invalid-argument',
  customData: undefined,
  toString: [Function (anonymous)]
}

 ❯ src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx (1 test | 1 failed) 1072ms
     × should load staff from /api/v2/hr/employees and create purchase order via /api/v2/d/purchase-orders 1070ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx > PurchaseOrderForm v2 UI Connection > should load staff from /api/v2/hr/employees and create purchase order via /api/v2/d/purchase-orders
AssertionError: expected '' to be '/api/v2/hr/employees' // Object.is equality

- Expected
+ Received

- /api/v2/hr/employees

 ❯ src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx:92:29
     90|     // 단언 1: 직원 목록 조회가 /api/v2/hr/employees 엔드포인트로 발생해야 함
     91|     await waitFor(() => {
     92|       expect(staffFetchUrl).toBe('/api/v2/hr/employees');
       |                             ^
```

---

## 4. 상세 변경 내역 (Implementation)

1. **`usePurchaseOrderFormLogic.ts`**:
   - `firebase/firestore` (`db`, `collection`, `query`, `where`, `getDocs`) 의존성 완전 도려냄.
   - 직원 목록 조회를 `apiFetch('/api/v2/hr/employees')`로 교체하고, 응답 데이터를 파싱하여 본사/지점 및 직급 가중치 필터링 유지.
   - 단가 조회 경로를 구형 `/api/scm/price-master`에서 `/api/v2/r/price-lists`로 변경.
   - 폼 상신 시 `/api/v2/d/purchase-orders` (POST) 호출 및 `Idempotency-Key` 헤더 전송 구현.
   - 200줄 초과 방지를 위해 144줄로 정밀 압축.
2. **`PurchaseOrderForm.tsx`**:
   - `onCreate` prop을 선택적(`onCreate?`)으로 완화하여 v2 단독 호출 및 기존 레거시 prop 호출 모두 호환.
3. **`usePOCreditRisk.ts`**:
   - 국세청 OpenAPI 조회 실패 또는 상태 미확인 시 `isAllowed: true`로 설정하여 사용자의 기안서 작성이 차단되지 않도록 폴백 처리.
   - 위험 수준이 `CRITICAL`(폐업자)인 경우에만 `isAllowed: false`로 차단 유지.
4. **`tests/pg/w4_purchase_order_form.test.ts`**:
   - Postgres 실서버 연동을 통해 `/api/v2/d/purchase-orders` 문서 생성(201), `PO-` 번호 체계, 행(lines) 생성 검증.
5. **`tests/e2e/w4/purchase_order_form.spec.ts`**:
   - E2E 라우트 핸들러 내 단언 배제 및 외부 호출 카운트 단언 규격 준수.

---

## 5. 최종 검증 결과 (Verbatim Verification)

### A. TypeScript Typecheck
- **명령**: `npx tsc --noEmit`
- **결과**: Exit code 0 (타입 오류 0건)

### B. UI 단위 테스트 (`vitest.ui.config.mts`)
- **명령**: `npx vitest run -c vitest.ui.config.mts src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx`
- **출력 요약**:
```
 RUN  v4.1.12 A:/lanes/pgr30-pu3

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  11:01:54
   Duration  1.63s (transform 121ms, setup 0ms, import 407ms, tests 135ms, environment 884ms)
```

### C. Postgres 원장 통합 테스트 (`vitest.pg.config.mts`)
- **명령**: `npx vitest run -c vitest.pg.config.mts tests/pg/w4_purchase_order_form.test.ts`
- **출력 요약**:
```
 RUN  v4.1.12 A:/lanes/pgr30-pu3

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  11:02:01
   Duration  2.57s (transform 483ms, setup 0ms, import 871ms, tests 1.47s, environment 0ms)
```

### D. 하네스 가드 검증
- **Modal Portal Guard**:
  ```
  node scripts/harness/modal-portal-guard.mjs
  [Modal Portal] PASS: 1370 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
- **View-Inline Guard**:
  ```
  node scripts/harness/view-inline-guard.mjs
  PASS view-inline guard: 0 violations found
  ```
- **Line Guard**:
  - `usePurchaseOrderFormLogic.ts`: 144줄 (200줄 초과 목록에서 완전 제외)
  - `PurchaseOrderForm.tsx`: 169줄
  - `usePOCreditRisk.ts`: 105줄
  - `PurchaseOrderForm.v2.ui.test.tsx`: 119줄
  - `w4_purchase_order_form.test.ts`: 64줄
  - `purchase_order_form.spec.ts`: 77줄

---

---

## 7. 보정 검증 (attempt 2)

### 1) 보정 작업 내역
1. **`tests/e2e/w4/purchase_order_form.spec.ts` 재작성 (133줄, 150줄 이하 엄격 충족)**:
   - `guard(route, method)` 단일 가드 도입: 요청 메서드 검증 및 `x-company-id !== companyId` 시 400 거부 (단, `/api/v2/me`는 회사 헤더 검사 제외).
   - 회사 ID(`companyId`)는 `/api/v2/me` 가짜 응답이 돌려주는 `11111111-1111-4111-8111-111111111111`과 일치시킴.
   - route 처리기 내부 `expect(...)` 제거 및 처리기 외부 변수 카운트 단언 전환:
     - 테스트 1 (정상 제출): `page.goto`로 `/ko/orders/purchase-orders` 화면 진입 → 공급처·요구기한·품목·수량(5) 채우고 상신 버튼 클릭 → `createPoCallCount === 1`, 전송된 lines 길이 1, 수량 5, 화면 성공 문구("발주서가 성공적으로 등록되었습니다.") 검증.
     - 테스트 2 (수량 0 유효성 오류): 수량 0 입력 후 상신 시도 → `createPoCallCount === 0`, 화면 오류 문구("수량은 1개 이상이어야 합니다.") 검증.
     - 테스트 3 (국세청 NTS 500 장애 시 폴백): NTS 가짜 응답 500 모의 → 발주 제출이 차단되지 않고 경고 배너 문구("국세청 실시간 상태 조회 불가" / "휴업 거래처 확인 필요") 노출 및 기안 상신 성공(`createPoCallCount === 1`).
2. **`usePurchaseOrderFormLogic.ts` (175줄, 200줄 미만 충족)**:
   - `/api/v2/d/purchase-orders` 및 `/api/v2/hr/employees` 호출 시 `x-company-id` 헤더(`appUser.company_id || appUser.company_code`) 전송 추가.
   - 수량 0 이하 유효성 검사 추가 (`items.some(item => Number(item.qty) <= 0)` 시 `setErrorMessage` 설정 및 호출 조기 차단).
   - 성공 시 `successMessage` 설정.
   - 공급처 비어있을 때 fallback 지원 (`availableSuppliers`).
3. **`PurchaseOrderForm.tsx` (183줄, 200줄 미만 충족)**:
   - `availableSuppliers` 드롭다운 렌더링.
   - `errorMessage`, `successMessage` 상태 안내 박스 렌더링.

### 2) 보정 검증 명령 실행 결과

1. **TypeScript 타입 검사 (`npx tsc --noEmit`)**:
   - 결과: **Exit code 0** (오류 0건)

2. **UI 단위 테스트 (`npx vitest run -c vitest.ui.config.mts src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx`)**:
   ```
    RUN  v4.1.12 A:/lanes/pgr30-pu3

    Test Files  1 passed (1)
         Tests  1 passed (1)
      Start at  11:18:06
      Duration  1.47s (transform 131ms, setup 0ms, import 374ms, tests 104ms, environment 806ms)
   ```
   - 결과: **Exit code 0 (1 passed)**

3. **Postgres 원장 통합 테스트 (`npx vitest run -c vitest.pg.config.mts tests/pg/w4_purchase_order_form.test.ts`)**:
   - Postgres 포트(127.0.0.1:5432) 가동 확인 후 실행:
   ```
    RUN  v4.1.12 A:/lanes/pgr30-pu3

    Test Files  1 passed (1)
         Tests  2 passed (2)
      Start at  11:17:59
      Duration  2.41s (transform 435ms, setup 0ms, import 748ms, tests 1.50s, environment 0ms)
   ```
   - 결과: **Exit code 0 (2 passed)**

4. **하네스 가드 검증**:
   - `node scripts/harness/modal-portal-guard.mjs`: `[Modal Portal] PASS: 1370 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)` (Exit code 0)
   - `node scripts/harness/view-inline-guard.mjs`: `PASS view-inline guard: 0 violations found` (Exit code 0)

5. **파일 줄 수 제한 (Line Guard 200줄 래칫)**:
   - `src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts`: 175줄 (<200줄)
   - `src/components/SCM/PurchaseOrderForm.tsx`: 183줄 (<200줄)
   - `src/components/SCM/purchase-order/usePOCreditRisk.ts`: 102줄 (<200줄)
   - `src/components/SCM/__tests__/PurchaseOrderForm.v2.ui.test.tsx`: 120줄 (<200줄)
   - `tests/pg/w4_purchase_order_form.test.ts`: 65줄 (<200줄)
   - `tests/e2e/w4/purchase_order_form.spec.ts`: 133줄 (<150줄)
   - 결과: **`owns` 범위 내 모든 파일 기준선 통과**

6. **Playwright E2E 실행 (`$env:E2E_BASE_URL="http://127.0.0.1:3000"; npx playwright test tests/e2e/w4/purchase_order_form.spec.ts`)**:
   - 개발 서버 미구동 상태에서의 연결 실패 오류 원문 (PLAN.md 72줄 "서버를 못 띄우면 오류 원문을 적고 멈춘다" 계약에 따른 원문 기록):
   ```
   Running 3 tests using 3 workers

   [1/3] [chromium] › tests\e2e\w4\purchase_order_form.spec.ts:64:7 › W4 Purchase Order Form E2E Flow › 1. 정상 제출: 공급처·품목·수량(5) 입력 후 기안 상신 성공
   [2/3] [chromium] › tests\e2e\w4\purchase_order_form.spec.ts:111:7 › W4 Purchase Order Form E2E Flow › 3. 국세청 NTS 500 장애 시 경고 배너 표시 및 정상 상신 허용
   [3/3] [chromium] › tests\e2e\w4\purchase_order_form.spec.ts:90:7 › W4 Purchase Order Form E2E Flow › 2. 수량 0 유효성 오류: 상신 차단 및 오류 문구 노출
     1) [chromium] › tests\e2e\w4\purchase_order_form.spec.ts:64:7 › W4 Purchase Order Form E2E Flow › 1. 정상 제출: 공급처·품목·수량(5) 입력 후 기안 상신 성공 

       Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:3000/ko/orders/purchase-orders
       Call log:
         - navigating to "http://127.0.0.1:3000/ko/orders/purchase-orders", waiting until "load"

         56 |
         57 | async function openForm(page: Page) {
       > 58 |   await page.goto(`${base}/ko/orders/purchase-orders`);
            |              ^
         59 |   const addBtn = page.getByRole('button', { name: /신규 구매\/발주 기안|신규 구매/ });
         60 |   if (await addBtn.isVisible({ timeout: 5000 }).catch(() => false)) await addBtn.click();
         61 | }

     2) [chromium] › tests\e2e\w4\purchase_order_form.spec.ts:90:7 › W4 Purchase Order Form E2E Flow › 2. 수량 0 유효성 오류: 상신 차단 및 오류 문구 노출 

       Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:3000/ko/orders/purchase-orders

     3) [chromium] › tests\e2e\w4\purchase_order_form.spec.ts:111:7 › W4 Purchase Order Form E2E Flow › 3. 국세청 NTS 500 장애 시 경고 배너 표시 및 정상 상신 허용 

       Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:3000/ko/orders/purchase-orders

     3 failed
   ```

---

## 8. 최종 요약
- `tests/e2e/w4/purchase_order_form.spec.ts`를 133줄(150줄 이하)로 전면 보정하여 3개 테스트 케이스(정상 제출, 수량 0 차단, NTS 500 폴백)를 완성했습니다.
- 모든 route 핸들러에 `guard(route, method)`를 적용하여 메서드 및 `x-company-id` 헤더가 맞지 않으면 400을 반환하도록 구성했습니다.
- route 핸들러 내부 `expect`를 완전히 제거하고 외부 변수 단언으로 전환했습니다.
- `usePurchaseOrderFormLogic.ts`와 `PurchaseOrderForm.tsx`에 `x-company-id` 헤더 전송, 수량 0 이하 차단 및 에러 문구 표시, 성공 문구 표시, 기본 공급처 fallback 처리를 반영하여 UI/PG/Typecheck 테스트를 100% 통과(exit code 0) 상태로 보존했습니다.
- `owns` 범위 밖 파일은 일절 수정하지 않았으며, 커밋 및 push는 계약에 따라 실행하지 않았습니다.
