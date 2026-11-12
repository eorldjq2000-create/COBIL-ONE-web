# PGR77-MODSRV 완료 보고서

## 1. 작업 개요
- **목적**: PGR77-MODSRV: PGR65D 서버 후속 2건 + PGR76 검수 흠 1건 묶음
  1. `me/flags` 가 읽기 전용 상태(`readOnly`)를 반환하여 결제 정지 회사의 '조회만 가능' 띠가 쓰기 403 차단 전 화면 진입 시점부터 노출되도록 개선
  2. `rights` 응답에 `planVersionId`를 포함시켜 모듈 구매 시 불필요한 구독 행 재조회를 방지 (하위 호환 유지)
  3. 결제 확인 창에서 취소 후 수량·모듈 재시도 시 이전 멱등 키 재사용으로 인한 409 거절을 방지하기 위해 confirm 취소 시 `attemptKeyRef.current = null` 초기화

---

## 2. §0 선행 실패 증적 (TDD Red)
구현 전 §0 명세에 따라 테스트를 작성/수정하고 실행하여 모두 의도대로 실패함을 확인했습니다.

### (1) `tests/pg/w4_c_integration.test.ts` (F1, F2, F3)
- **F1 / F2 (`읽기 전용 모듈이 있으면 readOnly true, 늘 켜짐 모듈만이면 false`)**:
  - `AssertionError: expected undefined to be false`
  - 구현 전 `readFeatureFlags` 응답에 `readOnly` 필드가 없어 `undefined` 반환으로 실패.
- **F3 (`toEqual` 단언에 `readOnly: false` 추가)**:
  - `AssertionError: expected { flags: { ... }, status: 'configured', ... } to deeply equal { ... "readOnly": false }`
  - 두 갈래(`configured`, `absent`) 모두 `readOnly: false` 기대값 불일치로 실패.

### (2) `tests/pg/w4_b_rights.test.ts` (P1)
- **P1 (시험 1 `expect(rights.subscription?.planVersionId).toBe(planId)` 추가)**:
  - `AssertionError: expected undefined to be 'ad9ac26c-bcd0-4cb5-abfa-5922b19e8437'`
  - `readProfileSubscription` 쿼리 및 반환 객체에 `planVersionId`가 없어 `undefined`로 실패.

### (3) `src/components/common/__tests__/moduleAccessNotice.ui.test.tsx` (N2)
- **N2 (`N2 me/flags readOnly 이면 이벤트 없이도 띠를 보인다`)**:
  - `TestingLibraryElementError: Unable to find an element by: [data-testid="module-read-only-banner"]`
  - `ModuleAccessNotice`가 `useFeatureFlags().readOnly`를 구독하지 않아 초기 렌더 시 띠가 렌더되지 않아 실패.

### (4) `src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts` (M1, M2)
- **M1 (`H10 rights 에 planVersionId 가 있으면 구독 행을 조회하지 않는다`)**:
  - `AssertionError: expected [ '/api/v2/r/subscriptions/sub-1', '/api/v2/billing/payments/prepare', ... ] to deeply equal [ '/api/v2/billing/payments/prepare', ... ]`
  - `sub.planVersionId` 존재 여부를 검사하지 않고 무조건 `/api/v2/r/subscriptions/sub-1`을 조회하여 실패.
- **M2 (`H11 확인 취소 뒤 재시도는 새 멱등 키`)**:
  - `AssertionError: expected 'ea876e88-107a-415d-92eb-53d47cab945e' not to be 'ea876e88-107a-415d-92eb-53d47cab945e'`
  - confirm 취소 시 키가 초기화되지 않아 재시도 시 동일한 멱등 키가 재사용되어 실패.

### (5) `src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts` (K1)
- **K1 (T3 끝에 `expect(attemptKeyRef.current).toBeNull()` 추가)**:
  - `AssertionError: expected 'k1' to be null`
  - confirm 취소 시 `attemptKeyRef.current`가 `null`로 초기화되지 않아 실패.

---

## 3. 변경 파일 및 줄 (Surgical Changes)

1. `src/server/auth/readFeatureFlags.ts`:
   - `:11-15`: `app.company_feature_module`에서 늘 켜짐 5개('C', 'B', 'Z', 'X', 'AD')를 제외하고 `access_mode = 'READ_ONLY'`인 모듈 존재 여부 쿼리 추가 (`const readOnly = ro.rows[0]?.read_only === true;`).
   - `:20`, `:25`: `absent` 및 `configured` 두 반환 객체 모두에 `readOnly` 필드 추가.
2. `src/contexts/FeatureFlagContext.tsx`:
   - `:14`: `FeatureFlagState`에 `readOnly?: boolean;` 추가.
   - `:27`: `defaultState`에 `readOnly: false` 추가.
   - `:42`: `responseSchema`에 `readOnly: z.boolean().optional()` 추가.
   - `:67`, `:73`: 컴포넌트 내부 state 타입 및 초기값에 `readOnly: boolean / false` 추가.
   - `:98`: 성공 setState에 `readOnly: result.readOnly === true` 반영.
   - `:108`: 실패 setState에 `readOnly: false` 반영.
   - `:135`: useMemo 반환값에 `readOnly: isReady && state.readOnly` 반영.
3. `src/components/common/ModuleAccessNotice.tsx`:
   - `:6`: `import { useFeatureFlags } from '@/contexts/FeatureFlagContext';` 주입.
   - `:11`: `const { readOnly: flagReadOnly } = useFeatureFlags();` 조회.
   - `:37`: `if (!readOnly && !flagReadOnly) return null;` 조건 확장. (기존 이벤트 토스트 및 화면 렌더 로직 완전 보존)
4. `src/lib/v2/profile.ts`:
   - `:18`: `subscriptionSchema`에 `planVersionId: z.uuid().optional(),` 추가.
5. `src/server/billing/profile.ts`:
   - `:14`: `SELECT` 쿼리에 `s.plan_version_id` 컬럼 추가.
   - `:76`: 반환 객체에 `planVersionId: row.plan_version_id` 매핑.
6. `src/lib/subscription/modulePurchaseView.ts`:
   - `:5`: `RightsView['subscription']` 인터페이스에 `planVersionId?: unknown;` 추가.
7. `src/app/[lang]/settings/billing/components/v2ModulePurchase.ts`:
   - `:63-71`: `typeof sub.planVersionId === 'string'`이면 캐시된 값 사용, 없을 때만 `v2Fetch`로 구독 행 조회하도록 분기.
   - `:98`: `if (!window.confirm(confirmMsg)) { a.attemptKeyRef.current = null; return; }`로 취소 시 멱등 키 초기화.
8. `src/app/[lang]/settings/billing/components/v2TokenPurchase.ts`:
   - `:57`: `if (!window.confirm(confirmMsg)) { a.attemptKeyRef.current = null; return; }`로 취소 시 멱등 키 초기화.
9. `tests/pg/w4_c_integration.test.ts`:
   - `:29`, `:36`: `readOnly: false` 기대값 추가.
   - `:40-62`: F1 / F2 검증 신규 it 추가.
10. `tests/pg/w4_b_rights.test.ts`:
    - `:66`: P1 `expect(rights.subscription?.planVersionId).toBe(planId);` 단언 추가.
11. `src/components/common/__tests__/moduleAccessNotice.ui.test.tsx`:
    - `:7-10`: `FeatureFlagContext` mock 주입 (`flagState.readOnly`).
    - `:84-93`: N2 검증 신규 it 추가.
12. `src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts`:
    - `:166-176`: M1 (`H10 rights 에 planVersionId 가 있으면 구독 행을 조회하지 않는다`) 신규 it 추가.
    - `:178-186`: M2 (`H11 확인 취소 뒤 재시도는 새 멱등 키`) 신규 it 추가.
13. `src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts`:
    - `:70`: K1 `expect(attemptKeyRef.current).toBeNull();` 단언 추가.

---

## 4. 파일별 줄 수 검증 (전체 200줄 이하)

| 파일 경로 | 줄 수 (Lines) | 판정 (<= 200) |
|---|---|---|
| `src/server/auth/readFeatureFlags.ts` | 26 | PASS |
| `tests/pg/w4_c_integration.test.ts` | 84 | PASS |
| `src/contexts/FeatureFlagContext.tsx` | 155 | PASS |
| `src/components/common/ModuleAccessNotice.tsx` | 51 | PASS |
| `src/components/common/__tests__/moduleAccessNotice.ui.test.tsx` | 94 | PASS |
| `src/server/billing/profile.ts` | 84 | PASS |
| `src/lib/v2/profile.ts` | 48 | PASS |
| `tests/pg/w4_b_rights.test.ts` | 170 | PASS |
| `src/lib/subscription/modulePurchaseView.ts` | 53 | PASS |
| `src/app/[lang]/settings/billing/components/v2ModulePurchase.ts` | 133 | PASS |
| `src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts` | 186 | PASS |
| `src/app/[lang]/settings/billing/components/v2TokenPurchase.ts` | 110 | PASS |
| `src/app/[lang]/settings/billing/components/v2TokenPurchase.test.ts` | 150 | PASS |

---

## 5. Verify 검증 결과 (전체 exit code 0)

1. `npm run check-i18n`: **PASS (exit 0)**
   - `0 dot-notation translation keys missing.`
   - `Hardcoded Korean JSX count (403) within ratchet limit (466).`
   - `All i18n checks passed cleanly!`
2. `npx tsc --noEmit -p .`: **PASS (exit 0)**
3. `npm run typecheck:strict`: **PASS (exit 0)**
4. `npx vitest run src/components/common/__tests__/moduleAccessNotice.ui.test.tsx src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx src/components/common/__tests__/w4_shared.ui.test.tsx "src/app/[lang]/settings/billing" src/components/auth/__tests__/AuthProvider.ui.test.tsx`: **PASS (exit 0)**
   - 6 test files, 40 passed (40)
5. `npx vitest run -c vitest.ui.config.mts src/components/common/__tests__/moduleAccessNotice.ui.test.tsx`: **PASS (exit 0)**
   - 1 test file, 4 passed (4)
6. `npx vitest run -c vitest.pg.config.mts tests/pg/w4_c_integration.test.ts tests/pg/wl4_modules.test.ts tests/pg/w4_b_rights.test.ts tests/pg/w4_b_http.test.ts tests/pg/me_profile.test.ts tests/pg/pgr65b_module_gate.test.ts`: **PASS (exit 0)**
   - 6 test files, 50 passed (50)
7. `node scripts/harness/line-guard.mjs`: **PASS (exit 0)**
   - 200줄 초과 파일 개수: 0 (기준선: 0)
8. `node scripts/harness/modal-portal-guard.mjs`: **PASS (exit 0)**
   - 1443 files scanned, 0 unportaled modal elements
9. `node scripts/harness/view-inline-guard.mjs`: **PASS (exit 0)**
   - 0 violations found
10. `node scripts/harness/error-leak-guard.mjs`: **PASS (exit 0)**
    - 에러 원문 노출 매치 건수: 94 (기준선: 94)
11. `npm run lint`: **PASS (exit 0)**
    - errors=0 warnings=220 max=220
