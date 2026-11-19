# REPORT_PGR109-COMPANYHDR2

## 1. 구현 전 실패 시험 출력 (§1)

- `src/lib/v2/requestCompany.test.ts` (C6):
  - `FAIL src/lib/v2/requestCompany.test.ts > requestCompany > C6: 회사 헤더가 필요한 라우트는 제외하지 않는다`
  - `AssertionError: expected null to be '11111111-1111-4111-8111-111111111111'` (`src/lib/v2/requestCompany.test.ts:70`)
- `src/components/auth/__tests__/AuthProvider.ui.test.tsx` (H1, H3):
  - `FAIL ... > 다른 사용자로 로그인하면 /me 응답 전에 이전 회사 헤더를 비운다`
    - `AssertionError: expected 'c0000000-0000-4000-a000-000000000001' to be null`
  - `FAIL ... > 늦게 실패한 옛 /me 재조회는 새 회사 헤더를 지우지 않는다`
    - `AssertionError: expected null to be 'c0000000-0000-4000-a000-000000000001'`

## 2. 바꾼 줄 (§2)

- `src/contexts/auth/useAuthState.ts`:
  - 34줄: `if (companyId) setRequestCompany(null);` → `if (companyId || !preserve) setRequestCompany(null);`
  - 71줄: `setRequestCompany(null);` → `if (generation.current === version) setRequestCompany(null);`
- `src/lib/v2/requestCompany.ts`:
  - `EXCLUDED` 아래에 `COMPANY_SCOPED` 정규식 배열(6개 경로: `/api/v2/portal/invites`, `/api/v2/portal/invites/[^/]+/revoke`, `/api/v2/portal/settings`, `/api/v2/invites`, `/api/v2/invites/[^/]+/revoke`, `/api/v2/me/flags`) 추가 및 `excluded()` 초반에 `if (COMPANY_SCOPED.some((pattern) => pattern.test(path))) return false;` 추가.
- `src/lib/v2/requestCompany.test.ts`:
  - C3 `excluded` 배열에서 `'/api/v2/me/flags',` 제거 및 C6 추가.
- `src/components/auth/__tests__/AuthProvider.ui.test.tsx`:
  - `resolveCompanyHeader` import 추가 및 H1, H2, H3 추가.

## 3. 명세 변경

- `src/lib/v2/requestCompany.test.ts` C3의 `excluded` 목록에서 `'/api/v2/me/flags'`를 제거하고 C6의 회사 헤더 필수 포함 목록(`COMPANY_SCOPED`)으로 이동함.
  - 이유: `src/app/api/v2/me/flags/route.ts:15-17`이 `x-company-id`를 UUID로만 받으므로(`FeatureFlagContext.tsx:88` 호출 시 보정 필요).

## 4. verify 결과 (§3)

- `npx vitest run src/lib/v2/requestCompany.test.ts src/lib/v2/client.test.ts src/lib/v2/authFetch.test.ts src/lib/apiClient.test.ts src/contexts`: exit 0 (7 files, 59 passed)
- `npm run test:ui -- src/components/auth/__tests__/AuthProvider.ui.test.tsx src/components/layout/__tests__/AppRootShellMfaI18n.ui.test.tsx src/components/common/__tests__/moduleAccessNotice.ui.test.tsx`: exit 0 (3 files, 17 passed)
- `npx tsc --noEmit -p .`: exit 0
- `node scripts/harness/line-guard.mjs`: exit 0 (200줄 초과 0/0)
- `node scripts/harness/test-collection-guard.mjs`: exit 0 (미수집 4/4)
- `node scripts/harness/modal-portal-guard.mjs`: exit 0 (1445 files scanned, 0 unportaled)
- `node scripts/harness/view-inline-guard.mjs`: exit 0 (0 violations)
- `npm run lint`: exit 0 (errors=0, warnings=217, max=220)
