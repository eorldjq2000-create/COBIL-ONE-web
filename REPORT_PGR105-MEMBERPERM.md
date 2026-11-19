# REPORT_PGR105-MEMBERPERM

## 수정·생성 파일 (`owns` 범위 내)

- `src/contexts/auth/types.ts`: `UserPermissions`에 `canWritePurchase?: boolean;`, `canWriteLogistics?: boolean;` 추가 (+2줄)
- `src/lib/v2/profilePermissions.ts`: `resources` 표 정정(`sales_quotation`, `work_order` 제거, `permission`, `evaluation`, `canWritePurchase`, `canWriteLogistics`), `writeKeys` 갱신, `summarizeGrants` 추출 (+11/-3줄 등)
- `src/lib/v2/profilePermissions.test.ts`: `sales_quotation` 및 `canWritePurchase` 판정 테스트 2건 추가 (+22줄)
- `src/server/members/permissionPlan.ts`: 신규 생성 — `moduleResourceTypes`, `planGrants` 구현 (80줄)
- `src/server/members/permissionPlan.test.ts`: 신규 생성 — P1~P9 단위 테스트 9건 (117줄)
- `src/server/members/permissions.ts`: 신규 생성 — `isCompanyOwner`, `guardMemberChange`, `getMemberPermissions`, `putMemberPermissions` 구현 (159줄)
- `src/app/api/v2/members/[memberId]/permissions/route.ts`: 신규 생성 — `GET/PUT /api/v2/members/[memberId]/permissions` (33줄)
- `src/server/modules/routeModuleMap.ts`: `members: 'C',` 1줄 추가 (+1줄)
- `tests/pg/pgr105_member_permissions.test.ts`: 신규 생성 — M1~M10 PG 통합 테스트 11건 (241줄)
- `src/server/members/access.ts`: 신규 생성 — `memberAccessSchema`, `setMemberAccess` 구현 (57줄)
- `src/app/api/v2/members/[memberId]/access/route.ts`: 신규 생성 — `POST /api/v2/members/[memberId]/access` (19줄)
- `tests/pg/pgr106_member_access.test.ts`: 신규 생성 — A1~A8 PG 통합 테스트 8건 (241줄)

## verify 실행 결과 (모두 exit 0)

- `npx tsc --noEmit -p .`: exit 0
- `npx vitest run src/lib/v2/profilePermissions.test.ts src/lib/authz src/server/members src/server/modules`: exit 0 (6 files, 62 tests passed)
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr105_member_permissions.test.ts tests/pg/pgr106_member_access.test.ts tests/pg/pgr104_manage_permission_revoke.test.ts tests/pg/can.test.ts`: exit 0 (4 files, 34 tests passed)
- `node scripts/harness/line-guard.mjs`: exit 0 (`200줄 초과 파일 개수: 0 (기준선: 0)`)
- `node scripts/harness/route-params-guard.mjs`: exit 0 (`58 violations across 290 dynamic routes (within baseline 58)`)
- `node scripts/harness/error-leak-guard.mjs`: exit 0 (`94 (기준선: 94)`)
- `node scripts/harness/kst-guard.mjs`: exit 0 (`A=70, B=1, C=1`)
- `npm run lint`: exit 0 (`[lint-flat] errors=0 warnings=217 max=220`)
