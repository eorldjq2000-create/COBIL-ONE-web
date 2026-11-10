# REPORT_PGR38-ID7

## 1. 작업 개요
- **배치**: PGR38-ID7
- **목표**: UI 의존성 재조회 및 상태 초기화 방어 묶음. 같은 작업의 재시도·중복 클릭이 서버에서 두 번 실행되지 않도록 쓰기 요청에 고정 멱등키를 넣고, 번역 함수 `t` 및 `appUser` 객체 의존성 때문에 조회·결과가 렌더마다 다시 돌거나 지워지는 훅 개선.
- **소유 파일(`owns`) 범위**:
  - `src/hooks/purchaseOrders/useUnreceivedReport.ts`
  - `src/components/production/crp/CrpContainer.tsx`
  - `src/components/staff/JoinDateField.tsx`
  - `src/components/staff/hooks/useRankPermissionMatrix.ts`
  - `src/hooks/logistics/useLogisticsPipeline.ts` (확인 완료, 수정 불필요)
  - `src/app/[lang]/production/__tests__/crp.ui.test.tsx`
  - `src/components/production/crp/__tests__/mrp_crp.ui.test.tsx`
  - `src/app/api/settings/rank-permissions/route.test.ts`
  - `src/hooks/logistics/__tests__/useLogisticsPipeline.test.ts`
  - `src/lib/v2/__tests__/idem_b7.ui.test.tsx` (신규 작성)
  - `REPORT_PGR38-ID7.md` (신규 작성)

---

## 2. Step 1: 실패하는 시험 먼저 확인 (원문 로그)

`src/lib/v2/__tests__/idem_b7.ui.test.tsx`를 작성하여 기존 코드 상태에서 실행 시 실패함을 확인:

```
 RUN  v4.1.12 A:/lanes/pgr38-id7

(node:46668) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
stderr | src/lib/v2/__tests__/idem_b7.ui.test.tsx > PGR38-ID7 Idempotency & Dependency Stability > (a, b, c) CrpContainer uses fixed idempotency key on retry after failure, generates new key after success, and key is non-empty
V2Error: Request failed (500)
    at responseError (A:/lanes/pgr38-id7/src/lib/v2/errors.ts:26:10)
    at v2Fetch (A:/lanes/pgr38-id7/src/lib/v2/client.ts:101:19)
    at A:/lanes/pgr38-id7/src/components/production/crp/CrpContainer.tsx:69:7 {
  status: 500,
  code: 'HTTP_500'
}

stderr | src/lib/v2/__tests__/idem_b7.ui.test.tsx > PGR38-ID7 Idempotency & Dependency Stability > (d) useRankPermissionMatrix does not trigger additional fetch on rerender with same props
Maximum update depth exceeded. This can happen when a component calls setState inside useEffect, but useEffect either doesn't have a dependency array, or one of the dependencies changes on every render.

 ❯ src/lib/v2/__tests__/idem_b7.ui.test.tsx (2 tests | 2 failed) 189ms
     × (a, b, c) CrpContainer uses fixed idempotency key on retry after failure, generates new key after success, and key is non-empty 135ms
     × (d) useRankPermissionMatrix does not trigger additional fetch on rerender with same props 53ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/v2/__tests__/idem_b7.ui.test.tsx > PGR38-ID7 Idempotency & Dependency Stability > (a, b, c) CrpContainer uses fixed idempotency key on retry after failure, generates new key after success, and key is non-empty
AssertionError: expected 'eed14bc2-2df0-46db-baa5-17ecc9f4a2dd' to be '9dcc6a14-1488-4ad9-8ee0-14c5896e2c17' // Object.is equality

Expected: "9dcc6a14-1488-4ad9-8ee0-14c5896e2c17"
Received: "eed14bc2-2df0-46db-baa5-17ecc9f4a2dd"

 ❯ src/lib/v2/__tests__/idem_b7.ui.test.tsx:109:27
    107|
    108|     // (a) first call failed, retry has the SAME Idempotency-Key
    109|     expect(crpRunKeys[1]).toBe(crpRunKeys[0]);
       |                           ^
    110|
    111|     // Call 3: repeat after success -> should generate a DIFFERENT idempotency key

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  src/lib/v2/__tests__/idem_b7.ui.test.tsx > PGR38-ID7 Idempotency & Dependency Stability > (d) useRankPermissionMatrix does not trigger additional fetch on rerender with same props
AssertionError: expected 388 to be 1 // Object.is equality

- Expected
+ Received

- 1
+ 388

 ❯ src/lib/v2/__tests__/idem_b7.ui.test.tsx:137:24
    135|       expect(result.current.isLoading).toBe(false);
    136|     });
    137|     expect(fetchCount).toBe(1);
       |                        ^

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯


 Test Files  1 failed (1)
      Tests  2 failed (2)
   Start at  21:29:09
   Duration  1.67s (transform 119ms, setup 0ms, import 429ms, tests 189ms, environment 768ms)
```

---

## 3. 고친 호출부 및 훅 내역

| 파일:실제 줄 | 유형 | 변경 전 | 변경 후 |
|---|---|---|---|
| `src/components/production/crp/CrpContainer.tsx:28, 70-87` | 멱등키 | `v2Fetch` 호출 시 별도 키 없이 호출 (매 호출마다 새 키 발급) | `idemRef`에 `{ sig, key }` 보존. 재시도 시 동일 키 전송, `v2Fetch` 성공 시 `idemRef.current = null` 초기화 |
| `src/components/production/crp/CrpContainer.tsx:97` | 의존성 | `useCallback` 의존성에 `t` 포함 | `tRef.current` 사용 및 의존성에서 `t` 제거 `[mrpRunId, companyId, branchId, startDate, endDate, bucketType, refetch]` |
| `src/components/staff/JoinDateField.tsx:55` | 의존성 | `calculateTenure` 의존성에 `[t]` 포함 | `tRef.current` 사용 및 의존성 `[]` |
| `src/components/staff/JoinDateField.tsx:77` | 의존성 | `loadBalance` 의존성에 `[apiFetch, targetUser?.uid, calculateTenure, t]` | `targetUid` 스칼라 추출, `tRef.current` 사용 및 의존성 `[apiFetch, targetUid, calculateTenure]` |
| `src/components/staff/hooks/useRankPermissionMatrix.ts:124` | 의존성 | `fetchMatrix` 의존성에 `[appUser?.company_code, apiFetch, t]` | `companyCode` 스칼라 추출, `tRef.current` 사용 및 의존성 `[companyCode, apiFetch]` |
| `src/hooks/purchaseOrders/useUnreceivedReport.ts:94` | 의존성 | `fetchReport` 의존성에 `[orders, getPOItems, t]` | `tRef.current` 사용 및 의존성 `[orders, getPOItems]` |
| `src/hooks/purchaseOrders/useUnreceivedReport.ts:168` | 의존성 | `exportToExcel` 의존성에 `[rows, t]` | `tRef.current` 사용 및 의존성 `[rows]` |

---

## 4. 바꾼 시험 파일별 expect 수 전후

| 시험 파일 | 변경 전 expect 수 | 변경 후 expect 수 | 상태 |
|---|---|---|---|
| `src/lib/v2/__tests__/idem_b7.ui.test.tsx` | 0 (신규 생성) | 5 (2개 it 블록) | PASS |
| `src/components/production/crp/__tests__/mrp_crp.ui.test.tsx` | 6 (3개 it 블록) | 6 (3개 it 블록) | PASS |
| `src/app/[lang]/production/__tests__/crp.ui.test.tsx` | 5 (2개 it 블록) | 5 (2개 it 블록) | PASS |
| `src/app/api/settings/rank-permissions/route.test.ts` | 21 (9개 it 블록) | 21 (9개 it 블록) | PASS |
| `src/hooks/logistics/__tests__/useLogisticsPipeline.test.ts` | 5 (2개 it 블록) | 5 (2개 it 블록) | PASS |

---

## 5. 포그라운드 기계적 검증 결과

### 1) 단위/UI 테스트 (관련 파일 포그라운드 실행)
- `src/lib/v2/__tests__/idem_b7.ui.test.tsx`:
  - `Test Files 1 passed (1)`
  - `Tests 2 passed (2)`
- `src/components/production/crp/__tests__/mrp_crp.ui.test.tsx`:
  - `Test Files 1 passed (1)`
  - `Tests 3 passed (3)`
- `src/app/[lang]/production/__tests__/crp.ui.test.tsx`:
  - `Test Files 1 passed (1)`
  - `Tests 2 passed (2)`
- `src/app/api/settings/rank-permissions/route.test.ts`:
  - `Test Files 1 passed (1)`
  - `Tests 9 passed (9)`
- `src/hooks/logistics/__tests__/useLogisticsPipeline.test.ts`:
  - `Test Files 1 passed (1)`
  - `Tests 2 passed (2)`

### 2) 타입 검사 (`tsconfig.json` 기반 변경 파일 포그라운드 진단)
- `Total errors in modified files: 0` (exit 0)

### 3) 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`:
  - `[Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)`
- `node scripts/harness/view-inline-guard.mjs`:
  - `PASS view-inline guard: 0 violations found`
- `node scripts/harness/line-guard.mjs`:
  - `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
  - `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
  - 변경 파일별 줄 수:
    - `src/components/production/crp/CrpContainer.tsx`: 155줄
    - `src/components/staff/JoinDateField.tsx`: 190줄
    - `src/components/staff/hooks/useRankPermissionMatrix.ts`: 192줄
    - `src/hooks/purchaseOrders/useUnreceivedReport.ts`: 179줄
    - `src/lib/v2/__tests__/idem_b7.ui.test.tsx`: 149줄
    - 모두 200줄 미만 준수.

---

## 6. 금지 조항 준수 확인
- 단언 삭제·완화·skip 없음: 기존 expect 유지
- 기능 삭제 없음
- 서버 경로(`src/app/api/**`, `src/server/**`) 수정 없음
- `owns` 밖 파일 수정 없음
- 커밋 및 push 수행하지 않음
