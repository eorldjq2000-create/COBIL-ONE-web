# PGR38-ID3 작업 완료 보고서

## 1. 개요 및 변경 목적
- **목적**: 구매/발주/수주/반품 핵심 거래 멱등키 및 상태 초기화 보호 (PGR38-ID3).
- **상세**:
  - 쓰기 요청(POST)에 고정 멱등키(`idemRef`)를 주입하여 네트워크 재시도 및 중복 클릭 시 서버에서 중복 처리를 차단하고, 요청 실패 시 동일 키를 재전송하며 성공 시에만 키를 초기화하도록 개선.
  - `t` 번역 함수 및 `appUser` 객체 전체 참조 의존성으로 인해 렌더링 시마다 불필요하게 훅이 재실행되거나 API가 재호출되는 결함을 방지 (`tRef` 패턴 적용 및 원시 필드 의존성 분리).
- **작업 범위 (`owns`)**:
  - `src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts`
  - `src/components/sales/useSalesOrderImport.ts`
  - `src/hooks/sales/useSalesOrderActions.ts`
  - `src/hooks/sales/useSalesReturns.ts`
  - `src/hooks/usePurchaseOrders.parts.ts`
  - `src/hooks/usePurchaseOrders.ts`
  - `src/hooks/useReturnProcessor.ts`
  - `src/hooks/useSalesOrders.ts`
  - `src/hooks/approval-dashboard/approvalActions.test.ts`
  - `src/hooks/useOrdersBranchScope.test.ts`
  - `src/lib/v2/__tests__/idem_b3.ui.test.tsx`
  - `REPORT_PGR38-ID3.md`

---

## 2. 사전 실패 시험 결과 (TDD 증적)
구현 전 `src/lib/v2/__tests__/idem_b3.ui.test.tsx`를 선행 작성하고 실행하여 실패를 확인했습니다.

```
 FAIL  src/lib/v2/__tests__/idem_b3.ui.test.tsx > PGR38-ID3: Idempotency Key & Dependency Protection > usePurchaseOrderFormLogic: (a) 실패 후 재시도 시 Idempotency-Key 유지, (b) 성공 후 새 키, (c) 키 비어있지 않음
AssertionError: expected '3b7ed252-47f8-4d8c-81f6-99810d5b6a7c' to be '2896a685-1341-45aa-9693-637c39ed35e5' // Object.is equality

Expected: "2896a685-1341-45aa-9693-637c39ed35e5"
Received: "3b7ed252-47f8-4d8c-81f6-99810d5b6a7c"

 ❯ src/lib/v2/__tests__/idem_b3.ui.test.tsx:95:18
     93|
     94|     // (a) 첫 호출이 실패한 뒤 다시 누르면 두 요청의 Idempotency-Key 가 같다
     95|     expect(key2).toBe(key1);

 FAIL  src/lib/v2/__tests__/idem_b3.ui.test.tsx > PGR38-ID3: Idempotency Key & Dependency Protection > useSalesOrderActions: (a) 실패 후 재시도 시 Idempotency-Key 유지, (b) 성공 후 새 키
AssertionError: expected 'f73ec29f-ec1c-47a3-9216-2e088520ddc2' to be 'ff864bf3-1418-472b-8528-e40756b326be' // Object.is equality

Expected: "ff864bf3-1418-472b-8528-e40756b326be"
Received: "f73ec29f-ec1c-47a3-9216-2e088520ddc2"

 ❯ src/lib/v2/__tests__/idem_b3.ui.test.tsx:155:18
    153|
    154|     // (a) 실패 후 재시도 시 키 일치
    155|     expect(key2).toBe(key1);

 FAIL  src/lib/v2/__tests__/idem_b3.ui.test.tsx > PGR38-ID3: Idempotency Key & Dependency Protection > usePurchaseOrderFormLogic: (d) 같은 props(appUser)로 다시 렌더해도 조회 fetch 호출 수가 늘지 않는다
AssertionError: expected 2 to be 1 // Object.is equality

- Expected
+ Received

- 1
+ 2

 ❯ src/lib/v2/__tests__/idem_b3.ui.test.tsx:199:29
    197|
    198|     // 의존성이 [appUser] 객체 통째로 되어 있으면 2로 증가하여 실패함
    199|     expect(staffFetchCount).toBe(1);

Test Files  1 failed (1)
     Tests  3 failed (3)
```

---

## 3. 고친 호출부 및 훅 목록 (파일:줄 | 전 | 후)

| 파일:줄 (실제) | 작업 항목 및 엔드포인트 | 변경 전 | 변경 후 |
|---|---|---|---|
| `src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts:153` | `POST /api/v2/d/purchase-orders` | `crypto.randomUUID()` 매 호출마다 새 키 생성, `apiFetch` 사용 | `v2Fetch` + `idemRef` 적용 (sig 일치 시 기존 키 재사용, 성공 시만 null 초기화, fallback 연동) |
| `src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts:44` | 직원 목록 조회 `useEffect` | 의존성 `[appUser]` 객체 참조로 매 리렌더 시마다 re-fetch | `[userCompanyCode, userCompanyId, userUid, userRank, userBranch, userRole]` 원시값 의존성으로 격리 |
| `src/hooks/sales/useSalesOrderActions.ts:43` | `POST /api/v2/sales-orders` | `crypto.randomUUID()` 매 호출마다 새 키 생성 | `v2Fetch` + `createIdemRef` 적용 (재시도 시 동일 키 보존, 성공 시 초기화) |
| `src/hooks/sales/useSalesOrderActions.ts:79` | `POST /api/v2/r/sales-orders/${id}/cancel` | 멱등키 미전송 | `v2Fetch` + `cancelIdemRef` 고정 멱등키 전송 |
| `src/hooks/sales/useSalesReturns.ts:95` | `POST /api/v2/sales/returns` | 매번 새 키 또는 파라미터 전달 누락 | `v2Fetch` + `idemRef` 적용 (sig 기반 고정 키 재사용 및 성공 시 초기화) |
| `src/hooks/usePurchaseOrders.parts.ts:45` | `POST /api/v2/purchasing/orders/${encodeURIComponent(orderId)}/close` | 멱등키 미전송 | `idempotencyKey?: string` 수신하여 `Idempotency-Key` 헤더 전송 |
| `src/hooks/usePurchaseOrders.parts.ts:63` | `POST /api/v2/purchasing/orders/${encodeURIComponent(orderId)}/cancel` | 멱등키 미전송 | `idempotencyKey?: string` 수신하여 `Idempotency-Key` 헤더 전송 |
| `src/hooks/usePurchaseOrders.parts.ts:114` | `POST /api/v2/purchasing/matches` | 멱등키 미전송 | `idempotencyKey?: string` 수신하여 `Idempotency-Key` 헤더 전송 |
| `src/hooks/usePurchaseOrders.ts:91` | `POST /api/v2/d/purchase-orders` | 멱등키 미전송 | `v2Fetch` + `createIdemRef` 고정 멱등키 전송 |
| `src/hooks/usePurchaseOrders.ts:121` | `POST /api/v2/engines/approval/act` | 멱등키 미전송 | `v2Fetch` + `approvalIdemRef` 고정 멱등키 전송 |
| `src/hooks/usePurchaseOrders.ts:149` | `closePO` 호출부 | 멱등키 없이 `requestClosePO` 호출 | `closeIdemRef`로 sig 검사 및 키 생성하여 `requestClosePO`에 전달, 성공 시 초기화 |
| `src/hooks/usePurchaseOrders.ts:157` | `markPOPaid` 호출부 | 멱등키 없이 `requestMarkPOPaid` 호출 | `paidIdemRef`로 sig 검사 및 키 생성하여 `requestMarkPOPaid`에 전달, 성공 시 초기화 |
| `src/hooks/useReturnProcessor.ts:63` | `POST /api/v2/sales/returns/${encodeURIComponent(returnId)}/act` | `v2Mutate`에 멱등키 헤더 미전송 (기본 새 키) | `actIdemRef`로 sig 검사 및 고정 멱등키 전송, 성공 시 null 초기화 |
| `src/hooks/useReturnProcessor.ts:98` | `POST /api/v2/sales/returns` | `v2Mutate`에 멱등키 헤더 미전송 (기본 새 키) | `createIdemRef`로 sig 검사 및 고정 멱등키 전송, 성공 시 null 초기화 |
| `src/hooks/useSalesOrders.ts:119` | `POST /api/v2/sales-orders` | `v2Mutate`에 멱등키 헤더 미전송 (기본 새 키) | `createIdemRef`로 sig 검사 및 고정 멱등키 전송, 성공 시 null 초기화 |
| `src/components/sales/useSalesOrderImport.ts:87` | `runPreview` `useCallback` | 의존성 `[file, apiFetch, t]` | `tRef.current` 사용 및 의존성 `[file, apiFetch]` 로 `t` 제거 |
| `src/components/sales/useSalesOrderImport.ts:129` | `runCommit` `useCallback` | 의존성 `[file, idempotencyKey, apiFetch, t]` | `tRef.current` 사용 및 의존성 `[file, idempotencyKey, apiFetch]` 로 `t` 제거 |
| `src/components/sales/useSalesOrderImport.ts:136` | `downloadErrors` `useCallback` | 의존성 `[errors, t]` | `generateErrorCsv(errors, tRef.current)` 호출 및 의존성 `[errors]` 로 `t` 제거 |

---

## 4. 시험 파일별 expect 수 전후

| 시험 파일 | 변경 전 expect 수 | 변경 후 expect 수 | 비고 |
|---|---|---|---|
| `src/lib/v2/__tests__/idem_b3.ui.test.tsx` | 0 (신규 생성) | 16 | (a) 실패 후 재시도 키 일치, (b) 성공 후 새 키 생성, (c) 키 비어있지 않음, (d) 의존성 안정화 검증 |
| `src/hooks/approval-dashboard/approvalActions.test.ts` | 37 | 37 | 단언 완화/삭제 없이 기존 37개 단언 100% 통과 유지 |
| `src/hooks/useOrdersBranchScope.test.ts` | 15 | 15 | 단언 완화/삭제 없이 기존 15개 단언 100% 통과 유지 |

---

## 5. 포그라운드 검증 결과 원문

### 1) TypeScript 타입체크 (`npx tsc --noEmit`)
```
npx tsc --noEmit
Exit code: 0 (에러 0건)
```

### 2) 단위 테스트 실행 (`approvalActions.test.ts`, `useOrdersBranchScope.test.ts`)
```
Test Files  2 passed (2)
     Tests  16 passed (16)
  Duration  943ms
Exit code: 0
```

### 3) 신규 멱등키/의존성 UI 테스트 (`idem_b3.ui.test.tsx`)
```
Test Files  1 passed (1)
     Tests  3 passed (3)
  Duration  1.63s
Exit code: 0
```

### 4) 관련 UI 테스트 (`PurchaseOrderForm.v2.ui.test.tsx`)
```
Test Files  1 passed (1)
     Tests  1 passed (1)
  Duration  1.59s
Exit code: 0
```

### 5) 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`:
  ```
  [Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  Exit code: 0
  ```
- `node scripts/harness/view-inline-guard.mjs`:
  ```
  PASS view-inline guard: 0 violations found
  Exit code: 0
  ```
- `node scripts/harness/line-guard.mjs`:
  ```
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  Exit code: 0
  ```

---

## 6. 라인 수 규격 준수 확인 (전 파일 200줄 미만)
- `src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts`: 186줄 (< 200)
- `src/components/sales/useSalesOrderImport.ts`: 162줄 (< 200)
- `src/hooks/sales/useSalesOrderActions.ts`: 105줄 (< 200)
- `src/hooks/sales/useSalesReturns.ts`: 120줄 (< 200)
- `src/hooks/usePurchaseOrders.parts.ts`: 140줄 (< 200)
- `src/hooks/usePurchaseOrders.ts`: 170줄 (< 200)
- `src/hooks/useReturnProcessor.ts`: 127줄 (< 200)
- `src/hooks/useSalesOrders.ts`: 184줄 (< 200)
- `src/lib/v2/__tests__/idem_b3.ui.test.tsx`: 162줄 (< 200)
