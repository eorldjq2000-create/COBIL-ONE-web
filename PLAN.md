---
intent: "PGR107-STAFFSCREEN: 직원 관리 화면의 권한 저장이 v2 직원 자원 PATCH(custom_permissions 필드가 서버 스키마에 없음, src/server/resources/domains/hr_approval_hr1.ts:9-41)와 옛 Firestore 경로로만 가서 실제 권한(permission_grant)이 바뀌지 않는다. PGR105 가 만든 GET/PUT /api/v2/members/[memberId]/permissions 를 화면에 연결해, 로그인 계정이 있는 직원(member_id 있음)은 모달을 열면 서버 권한을 읽고 저장하면 서버 권한을 바꾼다. member_id 가 없는 직원은 지금 동작 그대로"
risk: high
base: d5b89eac
bundle: "작업목록 16번(화면 권한 요약과 서버 판정 불일치, profilePermissions.ts 2줄)을 §5 로 묶음"
owns:
  - src/hooks/staff-management/memberPermissionsApi.ts
  - src/hooks/staff-management/memberPermissionsApi.test.ts
  - src/hooks/staff-management/types.ts
  - src/hooks/useStaffManagement.ts
  - src/components/staff/edit-modal/WritePermTab.tsx
  - src/components/staff/EffectivePermissionModal.tsx
  - src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx
  - src/lib/v2/profilePermissions.ts
  - src/lib/v2/profilePermissions.test.ts
  - REPORT_PGR107-STAFFSCREEN.md
owns_source: "클로드 조사(Sonnet 화면 연결 조사 A:/lanes/_rv/survey_pgr107_screen.md + 클로드 재확인, rebuild/pgr35-all). 새 모듈 1개와 시험, 직원 타입, 직원 관리 훅, 쓰기 권한 탭, 실효 권한 모달, 새 화면 시험, 보고서."
tests_checked:
  - "useStaffManagement 를 쓰는 시험: src/components/staff/__tests__/staffManagement.ui.test.tsx(직원 행에 member_id 없음 → 옛 경로 그대로라 결과 불변), src/components/approval/__tests__/w4ApprovalDelegations.ui.test.tsx:31-33(훅 통째 가짜). 둘 다 verify 에 넣는다. EffectivePermissionModal·WritePermTab 전용 시험은 없다(grep EffectivePermissionModal|WritePermTab src --include=*.test.tsx 0건)"
verify: npx tsc --noEmit -p . && npx vitest run src/hooks/staff-management src/lib/v2/profilePermissions.test.ts src/lib/authWiring.companies.test.ts tests/shell/tenantAuth.test.ts && node scripts/harness/test-collection-guard.mjs && npx vitest run -c vitest.pg.config.mts tests/pg/pgr105_member_permissions.test.ts && npx vitest run -c vitest.ui.config.mts src/components/staff src/components/approval/__tests__/w4ApprovalDelegations.ui.test.tsx && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run lint
attempt: 1
open:
  - "지점 허용(allowedBranches, BranchesPermTab)은 v2 에 저장할 곳이 없다(옛 경로는 Firebase 토큰만 받아 v2 로그인에서는 401, src/lib/api-auth.ts:49-56). member_id 직원은 이번 계약 뒤에도 지점 허용이 저장되지 않는다 — 지점 이전 작업에서 처리"
  - "대표가 아닌 이사 이상도 권한·실효권한 버튼이 보인다(StaffRowActions.tsx:52-68). 이번 계약은 서버 403 OWNER_REQUIRED 를 분명한 문구로 보여 주기만 하고 버튼 숨김은 하지 않는다(대표 판정 화면 값이 생긴 뒤 별도)"
  - "화면의 '직급 기준' 선택지(ModulesPermTab.tsx:89, WritePermTab 'default')는 서버 권한 모델에 대응값이 없다(서버는 부여/미부여뿐). 이번 계약은 true 만 보내고 문구는 바꾸지 않는다. 문구·기본 권한은 사장님 결정 대기"
---

# PGR107-STAFFSCREEN — 직원 권한 화면을 서버 권한에 연결

## 0. 할 일 순서
1. **실패하는 시험 먼저**: §4 의 시험 두 파일을 먼저 쓰고 `npx vitest run src/hooks/staff-management/memberPermissionsApi.test.ts` 가 실패(모듈 없음)하는 것을 확인한다.
2. §1 → §2 → §3 순서로 구현한다.
3. verify 를 포그라운드로 돌려 exit 0 을 확인한다.
4. `REPORT_PGR107-STAFFSCREEN.md` 에 바꾼 파일:줄, verify 마지막 30줄, 남은 막음 표(없으면 "없음")를 적는다.
5. 커밋 한 번: `PGR107-STAFFSCREEN: 직원 권한 화면을 서버 권한 API 에 연결`. `--no-verify` 금지.

## 확정 사실(클로드 조사, 다시 조사하지 마라)
- 서버 GET `/api/v2/members/{memberId}/permissions` 응답: `{ member_id, membership_status, grants: [{id, action, resource_type}], permissions: UserPermissions 모양 불리언 }`. PUT 은 같은 모양 + `granted`·`revoked` 숫자. PUT 본문은 키마다 `boolean` 선택값인 strict 객체라 **모르는 키가 하나라도 있으면 400**, `canManagePermissions`·`canManageSettings` 가 true 면 400 `OWNER_ONLY_PERMISSION`. 둘 다 `x-company-id`(회사 UUID) 필수, MFA 필수(PGR105 PLAN §3·§4).
- `v2Fetch`(src/lib/v2/client.ts:47)는 `{ companyId, signal, method, body }` 를 받고 JSON 을 돌려준다. 실패하면 `V2Error`(src/lib/v2/errors.ts:1-15)를 던지고 `message` 는 서버 `error.message`(errors.ts:17-25)다. 쓰기 요청에는 Idempotency-Key 를 스스로 붙인다.
- 훅의 회사 값은 `(me?.currentCompanyId ?? appUser?.company_id) ?? undefined`(src/hooks/useStaffManagement.ts:77 과 같은 식).
- 직원 목록은 `v2Fetch('/api/v2/r/employees?limit=200', { companyId })`(useStaffManagement.ts:78)로 읽고, 행에 `member_id`(uuid 또는 null)가 있다(hr_approval_hr1.ts:9,:36). 지금 변환(useStaffManagement.ts:79-95 부근 map)은 member_id 를 버린다.
- `employees.custom_permissions` 는 v2 서버 스키마에 없다. 지금 저장(useStaffManagement.ts:115-140 `handleSavePermissions`)은 PATCH 가 실패하면 `callApi('/api/hr/staff', …)`(옛 경로)로 간다. `allowedBranches`(BranchesPermTab)는 이 옛 경로에만 저장된다. 그런데 옛 경로 `/api/hr/staff` 는 Firebase ID 토큰만 검증하고(src/lib/api-auth.ts:49-56) v2 화면은 Supabase 토큰을 보내므로 v2 로그인에서는 401 이다 → **member_id 직원에게 옛 경로를 부르면 서버 저장이 성공해도 화면이 '저장 실패'를 띄운다**. 그래서 member_id 직원은 옛 경로를 부르지 않는다.
- useStaffManagement.ts 는 지금 197줄이고 line-guard 는 200줄 초과 파일 0개 기준선이다 → 훅에는 줄을 늘리지 말고 로직은 새 모듈에 둔다.

## 1. 새 모듈 `src/hooks/staff-management/memberPermissionsApi.ts`
`"use client";` 없이 쓴다(훅 하나를 포함하므로 React import 는 한다).

```ts
import { useEffect } from "react";
import type { Dispatch, SetStateAction } from "react";
import { toast } from "sonner";
import { v2Fetch } from "@/lib/v2/client";
import { V2Error } from "@/lib/v2/errors";
import type { UserPermissions } from "@/contexts/AuthContext";
import type { StaffUser } from "./types";

export const MEMBER_PERMISSION_KEYS = [
  "canViewClients", "canViewOrders", "canApproveOrders", "canViewTransactions", "canViewFinance",
  "canViewSales", "canViewProduction", "canViewLogistics", "canViewHR", "canViewApproval",
  "canWriteFinance", "canWriteSales", "canWritePurchase", "canWriteLogistics", "canWriteProduction",
  "canWriteHR", "canViewAllPayroll", "canViewEvaluations", "canViewAllBranches",
  "canViewAllBranchFinance", "canManageWarehouse", "canViewWarehouse", "canManageEmployeeId",
] as const;
```
(`canManagePermissions`·`canManageSettings`·`allowedBranches` 는 일부러 뺀다 — 서버가 대표 전용으로 막거나 스키마에 없다.)

- `export function toMemberPermissionPayload(perms: Record<string, unknown> | null | undefined): Record<string, true>`: `MEMBER_PERMISSION_KEYS` 를 돌며 `perms?.[key] === true` 인 키만 `true` 로 담아 돌려준다. false·undefined·모르는 키는 넣지 않는다.
- `export function memberPermissionsPath(memberId: string): string` → `` `/api/v2/members/${encodeURIComponent(memberId)}/permissions` ``.
- `export async function saveMemberPermissions(memberId: string, companyId: string | undefined, perms: Record<string, unknown>)`: `return v2Fetch(memberPermissionsPath(memberId), { method: "PUT", companyId, body: JSON.stringify(toMemberPermissionPayload(perms)) });`
- `export async function saveLegacyCustomPermissions(apiFetch, callApi, user: StaffUser, perms: UserPermissions)`: **지금 useStaffManagement.ts 의 PATCH + 실패 시 callApi('/api/hr/staff') 블록(:119-131)을 한 글자도 바꾸지 않고 옮긴다**(url·본문·row_version 식 그대로). apiFetch·callApi 타입은 훅에서 쓰는 그대로(`ReturnType<typeof useApiClient>`, `(url: string, body: any) => Promise<any>`).
- `export function permissionSaveErrorMessage(e: unknown): string` → `e instanceof Error && e.message ? \`저장 실패: ${e.message}\` : "저장 실패"`.
- `export function useMemberPermissionsLoader(user: StaffUser | null, companyId: string | undefined, setPerms: Dispatch<SetStateAction<UserPermissions>>)`:
  ```ts
  useEffect(() => {
    const base: UserPermissions = { ...(user?.custom_permissions ?? {}) };
    setPerms(base);
    if (!user?.member_id) return;
    const controller = new AbortController();
    v2Fetch<{ permissions?: Record<string, unknown> }>(memberPermissionsPath(user.member_id), { companyId, signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setPerms(toMemberPermissionPayload(data?.permissions) as UserPermissions);
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        const code = e instanceof V2Error ? e.code : "";
        if (code === "MFA_REQUIRED") return; // 2단계 인증 창이 따로 뜬다(client.ts 이벤트)
        if (code === "OWNER_REQUIRED") { toast.error("직원 권한은 회사 대표 계정만 보고 바꿀 수 있습니다"); return; }
        toast.error(e instanceof Error && e.message ? `현재 권한을 불러오지 못했습니다: ${e.message}` : "현재 권한을 불러오지 못했습니다");
      });
    return () => controller.abort();
  }, [user, companyId, setPerms]);
  ```

## 2. 직원 타입·훅
### 2-1. `src/hooks/staff-management/types.ts` StaffUser(:5-19)
`employee_id?: string;` 아래에 두 줄 추가: `member_id?: string | null;` `row_version?: number;`

### 2-2. `src/hooks/useStaffManagement.ts`
- import 에 `import { useMemberPermissionsLoader, saveMemberPermissions, saveLegacyCustomPermissions, permissionSaveErrorMessage } from "./staff-management/memberPermissionsApi";` 추가.
- :23-25 의 `useEffect(() => { setCustomPermissions({ ...(selectedPermissionsUser?.custom_permissions ?? {}) }); }, [selectedPermissionsUser]);` 세 줄을 `useMemberPermissionsLoader(selectedPermissionsUser, (me?.currentCompanyId ?? appUser?.company_id) ?? undefined, setCustomPermissions);` 한 줄로 바꾼다.
- loadEmployees map(:79-95 부근)의 `row_version: d.row_version,` 바로 위에 `member_id: d.member_id ?? null,` 추가.
- `handleSavePermissions` 의 `try` 안 PATCH·폴백 블록(`const res = await apiFetch(...)` 부터 `if (!res.ok) { ... }` 끝까지)을 아래 두 줄로 바꾼다:
  ```ts
  if (selectedPermissionsUser.member_id) await saveMemberPermissions(selectedPermissionsUser.member_id, (me?.currentCompanyId ?? appUser?.company_id) ?? undefined, customPermissions as Record<string, unknown>);
  else await saveLegacyCustomPermissions(apiFetch, callApi, selectedPermissionsUser, customPermissions);
  ```
  (member_id 직원은 서버 PUT 성공만으로 저장 성공이다. 옛 경로는 member_id 없는 직원만 지금처럼 탄다.)
- `catch (e)` 의 `toast.error("저장 실패");` → `toast.error(permissionSaveErrorMessage(e));`. `console.error(e);` 와 finally 는 그대로.
- 끝나고 `wc -l src/hooks/useStaffManagement.ts` 가 200 이하여야 한다.

## 3. 화면 두 곳
### 3-1. `src/components/staff/edit-modal/WritePermTab.tsx` WRITE_MODULES(:5-11)
`{ key: "canWriteSales", label: "영업/수주" },` 바로 아래에 두 줄:
`{ key: "canWritePurchase",   label: "구매/발주" },`
`{ key: "canWriteLogistics",  label: "물류/출하" },`
다른 줄·렌더(:58 map)는 손대지 않는다.

### 3-2. `src/components/staff/EffectivePermissionModal.tsx`
- MODULE_LABELS(:14-20)에 `canWritePurchase: "구매/발주"`, `canWriteLogistics: "물류/출하"` 추가.
- SOURCE_LABELS(:22-29)에 `server_grant: "부여된 권한"` 추가.
- useEffect(:44-65): `user.member_id` 가 있으면 `apiFetch` 대신 `v2Fetch<{ permissions?: Record<string, unknown> }>(memberPermissionsPath(user.member_id), { companyId, signal })` 를 쓰고, 결과를 `Object.keys(MODULE_LABELS).map(moduleKey => ({ moduleKey, allowed: data.permissions?.[moduleKey] === true, source: 'server_grant' }))` 로 `setPermissions` 한다. 실패 문구는 `err.message || "실효 권한을 불러오지 못했습니다."`. AbortController 로 정리 함수에서 abort, abort 뒤에는 setState 하지 않는다. companyId 는 `useAuth()` 에서 `(me?.currentCompanyId ?? appUser?.company_id) ?? undefined`.
- `user.member_id` 가 없으면 지금 코드(:48 apiFetch 옛 경로)를 그대로 탄다.
- import: `v2Fetch` from "@/lib/v2/client", `useAuth` from "@/contexts/AuthContext", `memberPermissionsPath` from "@/hooks/staff-management/memberPermissionsApi".

## 4. 시험
### 4-1. `src/hooks/staff-management/memberPermissionsApi.test.ts` (기본 vitest, node)
`vi.mock('@/lib/v2/client', () => ({ v2Fetch: vi.fn() }))`, `vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))`.
- P1 `'참인 아는 키만 보낸다'`: `toMemberPermissionPayload({ canViewSales: true, canWriteFinance: false, canViewHR: undefined, allowedBranches: ['a'], canManagePermissions: true, canManageSettings: true, junkKey: true, canWritePurchase: true })` `toEqual({ canViewSales: true, canWritePurchase: true })`.
- P2 `'null 이면 빈 객체'`: `toMemberPermissionPayload(null)` `toEqual({})`.
- P3 `'경로는 회원 id 를 인코딩한다'`: `memberPermissionsPath('a/b')` `toBe('/api/v2/members/a%2Fb/permissions')`.
- P4 `'저장은 PUT 과 회사 id 를 보낸다'`: `saveMemberPermissions('m1', 'c1', { canViewSales: true, canViewHR: false })` 뒤 `v2Fetch` 가 `('/api/v2/members/m1/permissions', { method: 'PUT', companyId: 'c1', body: JSON.stringify({ canViewSales: true }) })` 로 1회 불렸다.
- P5 `'오류 문구'`: `permissionSaveErrorMessage(new Error('회사 대표 계정만 직원 권한을 바꿀 수 있습니다'))` `toBe('저장 실패: 회사 대표 계정만 직원 권한을 바꿀 수 있습니다')`, `permissionSaveErrorMessage('x')` `toBe('저장 실패')`.

### 4-2. `src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx` (ui 설정, jsdom)
`renderHook(() => useStaffManagement())`. 가짜:
- `@/contexts/AuthContext`: `useAuth: () => ({ appUser: { uid: 'u-admin', company_code: 'COMP_A', company_id: CID }, me: { currentCompanyId: CID } })`, `RankWeight: { 대표: 100, 사원: 10 }`. `CID = '11111111-1111-4111-8111-111111111111'`. **useAuth 가 매 렌더 새 객체를 돌려주면 effect 가 반복되니 객체는 모듈 상수로 만들어 같은 참조를 돌려준다.**
- `@/lib/v2/client`: `v2Fetch: vi.fn()` — 경로별로: `/api/v2/r/employees` → `{ rows: [ROW] }`, `/api/v2/members/` GET(method 없음) → `{ permissions: { canViewSales: true, canViewHR: false } }`, PUT → `{ permissions: {}, granted: 1, revoked: 0 }`.
- `@/lib/apiClient`: `useApiClient: () => apiFetch`(모듈 상수 `vi.fn(async () => new Response(JSON.stringify({ profile: { branches: [] } }), { status: 200 }))`).
- `sonner`, `@/lib/audit/accessBeacon`(`logPiiView: vi.fn()`), 그리고 staffManagement.ui.test.tsx:15-31 의 `@/lib/firebase`·`firebase/firestore` 가짜를 같은 모양으로.
- `ROW = { id: 'emp-1', name: '홍길동', status: 'ACTIVE', member_id: MID, row_version: 3 }`, `MID = '22222222-2222-4222-8222-222222222222'`.

시험(각각 `beforeEach` 에서 mock 초기화):
- H1 `'로그인 계정이 있는 직원을 고르면 서버 권한을 읽어 참인 키만 보인다'`: `waitFor(staff.length === 1)` → `act(() => setSelectedPermissionsUser(staff[0]))` → `waitFor` 로 `v2Fetch` 가 `('/api/v2/members/' + MID + '/permissions', expect.objectContaining({ companyId: CID }))` 로 불렸고 `result.current.customPermissions` `toEqual({ canViewSales: true })`.
- H2 `'로그인 계정이 있는 직원은 서버 PUT 만으로 저장 성공이고 옛 경로를 부르지 않는다'`: H1 상태에서 `await act(() => handleSavePermissions())` → `v2Fetch` PUT 호출 인자 `('/api/v2/members/' + MID + '/permissions', { method: 'PUT', companyId: CID, body: JSON.stringify({ canViewSales: true }) })`, `apiFetch` 의 `/api/v2/r/employees/emp-1` 호출 0회·`/api/hr/staff` 호출 0회, `toast.success` 1회, `toast.error` 0회, `selectedPermissionsUser` null.
- H3 `'서버 저장이 거부되면 서버 문구를 보이고 옛 경로를 타지 않는다'`: PUT 이 `new V2Error(403, 'OWNER_REQUIRED', '회사 대표 계정만 직원 권한을 바꿀 수 있습니다')` 로 reject(V2Error 는 `@/lib/v2/errors` 에서 실물 import) → `toast.error` 가 `'저장 실패: 회사 대표 계정만 직원 권한을 바꿀 수 있습니다'` 로 불렸고, `apiFetch` 의 `/api/v2/r/employees/emp-1` 호출 0회, `toast.success` 0회, `selectedPermissionsUser` 그대로(not null).
- H4 `'member_id 가 없는 직원은 서버 권한 API 를 부르지 않는다'`: ROW 에서 member_id 를 null 로 한 목록 → 고르고 저장 → `v2Fetch` 의 호출 중 경로에 `/api/v2/members/` 가 든 것 0건, `apiFetch` PATCH 1회, `customPermissions` 는 행의 custom_permissions(없으면 `{}`).
- H5 `'권한 읽기가 2단계 인증 요구로 막히면 토스트를 띄우지 않는다'`: members GET 이 `new V2Error(403, 'MFA_REQUIRED', 'x')` 로 reject → 고른 뒤 `waitFor` 로 GET 호출 확인, `toast.error` 0회.
- H6 `'대표가 아니면 권한 읽기에서 대표 전용 문구를 보인다'`: members GET 이 `new V2Error(403, 'OWNER_REQUIRED', '회사 대표 계정만 직원 권한을 바꿀 수 있습니다')` 로 reject → `toast.error` 가 `'직원 권한은 회사 대표 계정만 보고 바꿀 수 있습니다'` 로 1회.

## 5. 화면 권한 요약을 서버 판정에 맞춘다(작업목록 16번)
- 지금 `src/lib/v2/profilePermissions.ts:47-48`: 주문 승인 키는 `['approve','manage','admin']`, 쓰기 키는 `['create','update','write','manage','admin']` 중 하나만 덮여도 참이다. 그런데 `grantActionCovers`(src/lib/authz/actionMatches.ts:4-11)는 manage 가 approve 를 덮지 않고, 서버 쓰기는 update(또는 manage·admin·*)를 요구한다 → manage 만 가진 직원에게 승인 버튼이, create·write 만 가진 직원에게 쓰기 버튼이 켜지지만 서버는 403 이다.
- :47-48 의 두 줄을 아래 세 줄로 바꾼다(다른 줄은 그대로).

```ts
    const actions = key === 'canApproveOrders' ? ['approve']
      : key === 'canManagePermissions' ? ['admin']
      : writeKeys.has(key) ? ['update'] : ['read'];
```

  (grantActionCovers 는 '*'·admin 이면 모든 행위를, manage 면 update 를 덮으므로 대표·관리자·manage 보유자는 그대로 참이다. 권한 관리는 DB 가 admin 이상만 받는다 — PGR110.)
- `src/lib/v2/profilePermissions.test.ts` 의 describe 끝(마지막 `it('구매 쓰기 키는 발주 manage 로 켜진다'` 블록 뒤)에 시험 3개를 더한다. 기존 시험은 한 줄도 바꾸지 않는다. profile 은 기존 시험처럼 `companyProfileSchema.parse({ ...base, permissions: [...] })` 로 만든다.
  - S1 `'manage 만으로는 주문 승인이 켜지지 않는다'`: `[{ resource: 'sales_order', action: 'manage', scope: 'COMPANY', scopeId: null }]` → `canApproveOrders` false, `canWriteSales` true.
  - S2 `'create·write 만으로는 쓰기가 켜지지 않는다'`: `[{ resource: 'sales_order', action: 'create', scope: 'COMPANY', scopeId: null }, { resource: 'journal_entry', action: 'write', scope: 'COMPANY', scopeId: null }]` → `canWriteSales` false, `canWriteFinance` false.
  - S3 `'권한 관리는 admin 이상만'`: `[{ resource: 'permission', action: 'manage', scope: 'COMPANY', scopeId: null }]` → `canManagePermissions` false; `[{ resource: 'permission', action: 'admin', scope: 'COMPANY', scopeId: null }]` → `canManagePermissions` true.
- §0 의 1번(실패하는 시험 먼저)에서 S1·S2·S3 도 먼저 써서 실패를 확인한다.

## 금지
- `src/hooks/useStaffManagement.ts` 의 다른 함수(loadBranches·loadEmployees 의 다른 필드·직원 액션들) 변경 금지. 줄 수를 맞추려고 다른 코드를 지우거나 한 줄로 뭉개지 마라(200줄은 §1 로 옮기는 것으로 맞춘다).
- 옛 경로(`/api/hr/staff` = useStaffManagement.ts:126-129 부근, `/api/hr/staff/effective-permissions` = EffectivePermissionModal.tsx:48) 호출 코드 삭제 금지 — member_id 없는 직원은 지금처럼 그쪽을 탄다(회귀 금지). member_id 직원에게 옛 경로를 추가로 부르지도 마라(401 로 '저장 실패'가 뜬다).
- PUT 본문에 `canManagePermissions`·`canManageSettings`·`allowedBranches`·false 값을 넣지 마라(서버가 strict 400·대표 전용 400, PGR105 §3).
- profilePermissions.ts 의 :47-48 밖(자원 표 :6-27, writeKeys :28-32, isCompanyMaster :60-62) 변경 금지.
- 서버 파일(src/server/**, src/app/api/**)·ModulesPermTab.tsx·BranchesPermTab.tsx·StaffEditModal.tsx 수정 금지. 문구 '직급 기준' 변경 금지(사장님 결정 대기).
- 기존 시험(staffManagement.ui.test.tsx, w4ApprovalDelegations.ui.test.tsx)의 단언 삭제·완화·skip 금지.
- `--no-verify` 금지. BOM 없이 저장. 기준 줄: useStaffManagement.ts:23-25(effect), WritePermTab.tsx:5-11(목록).
