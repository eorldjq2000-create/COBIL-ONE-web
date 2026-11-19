---
intent: 회사 주인이 직원 권한(화면의 기능별 켜고 끄기)을 v2 에 저장·조회하고 직원 접근을 정지·재개할 수 있게 서버를 만든다 — 지금은 초대된 직원이 권한 0건이라 v2 화면을 쓸 수 없다
risk: high
base: 5e5aea82
owns:
  - src/contexts/auth/types.ts
  - src/lib/v2/profilePermissions.ts
  - src/lib/v2/profilePermissions.test.ts
  - src/server/members/permissionPlan.ts
  - src/server/members/permissionPlan.test.ts
  - src/server/members/permissions.ts
  - src/app/api/v2/members/[memberId]/permissions/route.ts
  - src/server/modules/routeModuleMap.ts
  - tests/pg/pgr105_member_permissions.test.ts
  - src/server/members/access.ts
  - src/app/api/v2/members/[memberId]/access/route.ts
  - tests/pg/pgr106_member_access.test.ts
  - REPORT_PGR105-MEMBERPERM.md
owns_source: "클로드 설계(A:/lanes/_drafts/PGR103-STAFFPERM/DESIGN_DRAFT.md 의 권한 키 계산 규칙과 1·2차 적대 검수 반영 절) + Sonnet 전수 조사 2건(화면 표 자원 이름 대조, 서버 권한 검사 쌍 전수). 새 서버 파일 4개, 새 라우트 2개(권한·접근), 라우트 모듈 표 1줄, 화면 권한 타입·요약 표 정정, 각 시험."
tests_checked:
  - "UserPermissions 키를 전수로 쓰는 곳: src/lib/v2/profilePermissions.ts:5 (Record<Exclude<keyof UserPermissions,'allowedBranches'>> — 새 키 2개를 표에 넣어야 tsc 통과). 그 밖의 keyof UserPermissions 사용처(src/components/PermissionGuard.tsx:11, src/components/common/RoleGuard.tsx:12, src/app/[lang]/dashboard/components/dashboardTypes.ts:9, src/app/api/scm/route.ts:65, src/app/api/sync/universal/route.ts:67, src/app/api/hr/staff/effective-permissions/route.ts:50, src/app/api/hr/departments/createUpdateDept.ts:26)는 선택 키 추가에 영향 없음 — tsc 로 확인. routeModuleMap 을 쓰는 시험 src/server/modules/routeModuleMap.test.ts·routeModuleMap.registered.test.ts·moduleGate.test.ts 는 verify 에 넣는다."
verify: npx tsc --noEmit -p . && npx vitest run src/lib/v2/profilePermissions.test.ts src/lib/authz src/server/members src/server/modules && npx vitest run -c vitest.pg.config.mts tests/pg/pgr105_member_permissions.test.ts tests/pg/pgr106_member_access.test.ts tests/pg/pgr104_manage_permission_revoke.test.ts tests/pg/can.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/route-params-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR105-MEMBERPERM — 직원 권한 저장·조회 서버 (v2)

## 확정 사실

- 초대 수락(db/migrations/0008_member_invite.sql:107-119)은 member·membership 만 만들고 권한(permission_grant)은 0건이다. 회사 생성자만 `*`/`*`/COMPANY 를 받는다(db/migrations/0034_w4_foundation.sql:131).
- 권한 쓰기는 DB 함수 `app.manage_permission('GRANT'|'REVOKE', company, member, action, resource_type, scope_type, scope_id, grant_id)` 로만 된다(cobil_app 은 permission_grant SELECT 만, 0001_init.sql:4307-4309). PGR104 가 REVOKE 를 고쳤다(db/migrations/0068_manage_permission_revoke_fix.sql: member_id·미취소 확인, 취소자·사유 기록, 없으면 예외 '회수할 권한이 없습니다').
- 권한 행위 포함 규칙은 PGR104 의 `grantActionCovers`(src/lib/authz/actionMatches.ts): `*`·admin=전부, manage=manage·read·write·create·update·delete·set·cancel (approve·submit·reopen·grant·revoke 는 따로 줘야 한다).
- 모듈별 자원 URL 이름 표: src/server/modules/resourceModuleMap.ts:3-80 (`RESOURCE_MODULES` 이름→모듈). URL 이름 → resourceType: `getResource(name)?.resourceType` (src/server/resources/index.ts:39).
- 모듈 표 밖에서 권한 검사에 쓰이는 자원(조사): budget_snapshot(F, src/server/engines/budget/loadBudget.ts:84), exchange_rate(F, src/app/api/v2/exchange-rates/route.ts:13), inventory_valuation_run(I, src/app/api/v2/engines/valuation/run/route.ts:9), stock_receipt(I, src/app/api/v2/stock-receipts/route.ts:8), ocr_extraction_log(S, src/app/api/v2/crm/ocr/business-card/route.ts:8).
- 표준 밖 행위: reopen accounting_period(src/server/finance/w4/period.ts:50), submit inventory_count·purchase_order(src/server/engines/approval/submit.ts:19, act.ts:46).
- 결재함·결재 처리는 approve approval_instance 를 요구하고(src/server/engines/approval/inbox.ts:10, act.ts:64) 담당자 본인만 처리한다(inbox.ts 쿼리의 assignee_id=$2, decision.ts:91). 그래서 approve approval_instance 는 모든 직원 기본 묶음에 넣어도 남의 결재를 처리할 수 없다.
- 회사 주인 판정은 이 계약에서 새로 만드는 `isCompanyOwner`(아래 3번) 하나로 한다.
- 라우트는 `/api/v2/<첫 경로>` 를 모듈 표(src/server/modules/routeModuleMap.ts:25-60 근처, 예 `invites: 'C'`)로 찾는다. 표에 없으면 모듈 검사에서 막힌다(src/server/modules/assertRouteModules.ts:18).
- 화면 요약 표(src/lib/v2/profilePermissions.ts:5-23)의 실재하지 않는 이름: quotation(실제 sales_quotation), work_order(없음), permission·permission_grant(없음, 실제 membership), performance_evaluation(실제 evaluation).

## 할 일 (이 순서대로)

### 1. 실패하는 시험 먼저 — 새 파일 `src/server/members/permissionPlan.test.ts`

`import { planGrants, moduleResourceTypes } from './permissionPlan';` 결과를 `const keys = new Set(planGrants(input).map(g => \`${g.action}|${g.resource_type}\`))` 로 바꿔 단언한다.

- P1 `'아무 키도 안 켜면 부여할 권한이 없다'`: `planGrants({})` → 길이 0.
- P2 `'영업 조회는 영업 모듈 읽기·기준정보 읽기·기본 묶음을 준다'`: `{ canViewSales: true }` → keys 에 `read|sales_quotation`, `read|sales_order`, `read|ocr_extraction_log`, `read|item`, `read|org_unit`, `read|notification_inbox`, `create|file_object`, `approve|approval_instance` 있음. `manage|sales_order`, `read|payroll_run`, `read|journal_entry` 없음.
- P3 `'인사 조회는 급여·평가를 빼고 준다'`: `{ canViewHR: true }` → `read|employee`, `read|attendance_day`, `read|leave_request` 있음. `read|payroll_result`, `read|payroll_run`, `read|year_end_settlement`, `read|evaluation`, `read|evaluation_cycle`, `manage|employee` 없음.
- P4 `'인사 쓰기와 전사 급여를 같이 켜면 급여 관리·승인을 준다'`: `{ canWriteHR: true, canViewAllPayroll: true }` → `manage|payroll_result`, `approve|payroll_run`, `manage|org_unit`, `approve|attendance_day` 있음. `{ canWriteHR: true }` 만이면 `manage|payroll_result` 없음.
- P5 `'회계 쓰기는 재개·예산 스냅샷 승인을 포함한다'`: `{ canWriteFinance: true }` → `reopen|accounting_period`, `approve|budget_snapshot`, `manage|journal_entry`, `approve|journal_entry`, `manage|exchange_rate` 있음.
- P6 `'창고 관리는 실사 확정·상신과 품목 관리를 주지만 부서 관리는 주지 않는다'`: `{ canManageWarehouse: true }` → `approve|inventory_count`, `submit|inventory_count`, `manage|item`, `manage|stock_receipt` 있음. `manage|org_unit` 없음.
- P7 `'구매 쓰기는 구매 모듈 관리와 발주 상신을 준다'`: `{ canWritePurchase: true }` → `manage|goods_receipt`, `manage|purchase_order`, `submit|purchase_order` 있음.
- P8 `'모듈 자원 목록은 비어 있지 않고 undefined 가 없다'`: `['I','S','P','L','T','N','Q','F','H','A']` 각각 `moduleResourceTypes(id).length > 0`, 모든 원소 `typeof === 'string'`. `moduleResourceTypes('S')` 에 `'sales_quotation'`·`'ocr_extraction_log'` 포함.
- P9 `'모든 키를 켜도 와일드카드·위임 권한은 만들지 않는다'`: canManagePermissions·canManageSettings 를 뺀 모든 키 true → 어떤 원소도 action 이 `*`·`admin`·`grant`·`revoke` 가 아니고 resource_type 이 `*`·`membership`·`company_setting` 이 아니다.

### 2. 새 파일 `src/server/members/permissionPlan.ts` (아래 그대로)

```ts
import type { UserPermissions } from '@/contexts/auth/types';
import type { W4ModuleId } from '@/server/modules/catalog';
import { RESOURCE_MODULES } from '@/server/modules/resourceModuleMap';
import { getResource } from '@/server/resources';

export type PlannedGrant = { action: string; resource_type: string };
export type StaffPermissionInput = Omit<UserPermissions, 'allowedBranches'>;

// 모듈 표(resourceModuleMap) 밖에서 권한 검사에 쓰이는 자원
const EXTRA: Partial<Record<W4ModuleId, readonly string[]>> = {
  F: ['budget_snapshot', 'exchange_rate'],
  I: ['inventory_valuation_run', 'stock_receipt'],
  S: ['ocr_extraction_log'],
};
const PAYROLL = ['payroll_run', 'payroll_result', 'payroll_result_line', 'pay_component', 'insurance_profile',
  'insurance_event', 'insurance_ledger', 'withholding_filing', 'year_end_settlement', 'payroll_severance_pay'];
const EVALUATION = ['evaluation', 'evaluation_cycle'];
const CLIENTS = ['party', 'party_site', 'party_contact', 'party_role', 'party_bank_account'];
const MASTER = ['item', 'uom', 'uom_conversion', 'item_template', 'item_barcode', 'org_unit'];
const WAREHOUSE = ['warehouse', 'stock_location', 'stock_balance', 'stock_movement', 'stock_movement_allocation',
  'inventory_lot', 'inventory_serial', 'inventory_reservation', 'inventory_count', 'inventory_count_line',
  'inventory_valuation_layer', 'inventory_valuation_run', 'stock_receipt', 'abc_xyz_analysis'];
// 키가 하나라도 켜진 직원 모두에게 주는 본인 업무 묶음(결재 처리는 담당자 본인만 된다: engines/approval/decision.ts)
const SELF_BASE: readonly PlannedGrant[] = [
  { action: 'read', resource_type: 'notification_inbox' }, { action: 'read', resource_type: 'message' },
  { action: 'create', resource_type: 'file_object' }, { action: 'read', resource_type: 'file_object' },
  { action: 'create', resource_type: 'helpdesk_ticket' }, { action: 'read', resource_type: 'helpdesk_ticket' },
  { action: 'read', resource_type: 'exchange_rate' }, { action: 'approve', resource_type: 'approval_instance' },
];

export function moduleResourceTypes(mod: W4ModuleId): string[] {
  const types = Object.entries(RESOURCE_MODULES)
    .filter(([, owner]) => owner === mod)
    .map(([name]) => getResource(name)?.resourceType)
    .filter((type): type is string => typeof type === 'string');
  return [...new Set([...types, ...(EXTRA[mod] ?? [])])].sort();
}

export function planGrants(p: StaffPermissionInput): PlannedGrant[] {
  const out = new Map<string, PlannedGrant>();
  const add = (actions: readonly string[], types: readonly string[]) => {
    for (const action of actions) for (const resource_type of types) out.set(`${action}|${resource_type}`, { action, resource_type });
  };
  const mods = (...ids: W4ModuleId[]) => ids.flatMap(moduleResourceTypes);
  const hrBase = mods('H').filter(type => !PAYROLL.includes(type) && !EVALUATION.includes(type));
  if (p.canViewSales) add(['read'], mods('S'));
  if (p.canWriteSales) add(['manage'], [...mods('S'), ...CLIENTS]);
  if (p.canViewOrders) add(['read'], mods('S', 'P'));
  if (p.canApproveOrders) add(['approve'], ['sales_order', 'purchase_order', 'purchase_requisition']);
  if (p.canWritePurchase) { add(['manage'], mods('P')); add(['submit'], ['purchase_order']); }
  if (p.canWriteLogistics) add(['manage'], mods('L', 'T'));
  if (p.canViewClients) add(['read'], CLIENTS);
  if (p.canViewTransactions) add(['read'], ['stock_movement', 'journal_entry']);
  if (p.canViewFinance) add(['read'], mods('F'));
  if (p.canWriteFinance) { add(['manage', 'approve'], mods('F')); add(['reopen'], ['accounting_period']); }
  if (p.canViewProduction) add(['read'], mods('N', 'Q'));
  if (p.canWriteProduction) add(['manage', 'approve'], mods('N', 'Q'));
  if (p.canViewLogistics) add(['read'], mods('L', 'T'));
  if (p.canViewHR) add(['read'], hrBase);
  if (p.canWriteHR) add(['manage', 'approve'], [...hrBase, 'org_unit']);
  if (p.canViewAllPayroll || p.payrollAlertEnabled) add(['read'], PAYROLL);
  if (p.canWriteHR && p.canViewAllPayroll) add(['manage', 'approve'], PAYROLL);
  if (p.canViewEvaluations) add(['read'], EVALUATION);
  if (p.canWriteHR && p.canViewEvaluations) add(['manage', 'approve'], EVALUATION);
  if (p.canViewApproval) add(['read'], mods('A'));
  if (p.canViewWarehouse) add(['read'], WAREHOUSE);
  if (p.receiveStockAlerts) add(['read'], ['stock_balance', 'stock_movement']);
  if (p.canManageWarehouse) {
    add(['manage'], [...WAREHOUSE, ...MASTER.filter(type => type !== 'org_unit')]);
    add(['approve', 'submit'], ['inventory_count']);
  }
  if (p.canManageEmployeeId) add(['manage'], ['employee']);
  if (out.size > 0) {
    add(['read'], MASTER);
    for (const grant of SELF_BASE) out.set(`${grant.action}|${grant.resource_type}`, grant);
  }
  return [...out.values()].sort((a, b) =>
    a.resource_type === b.resource_type ? a.action.localeCompare(b.action) : a.resource_type.localeCompare(b.resource_type));
}
```

### 3. 새 파일 `src/server/members/permissions.ts` — 조회·저장 서비스

```ts
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { summarizeGrants } from '@/lib/v2/profilePermissions';
import { planGrants } from './permissionPlan';
```

- 입력 스키마 `export const memberPermissionsSchema = z.object({ ...키마다 z.boolean().optional() }).strict()`. 키 목록은 UserPermissions 에서 allowedBranches 를 뺀 전부 + 새 키 canWritePurchase·canWriteLogistics(아래 5번). 한 키씩 손으로 적는다.
- `export const memberIdSchema = z.uuid();`
- `export async function isCompanyOwner(client: PoolClient, companyId: string, memberId: string): Promise<boolean>`:
  `SELECT 1 FROM app.permission_grant WHERE company_id=$1 AND member_id=$2 AND action='*' AND resource_type='*' AND scope_type='COMPANY' AND cancelled_at IS NULL AND valid_from <= clock_timestamp() AND (valid_to IS NULL OR valid_to > clock_timestamp()) LIMIT 1` → 행이 있으면 true.
- 공통 앞부분 `async function guard(client, companyId, actorId, rawTargetId)`(내보내지 않음), 순서 그대로:
  1. `const parsed = memberIdSchema.safeParse(rawTargetId)` 실패 → `HttpError(400, 'VALIDATION_ERROR', '직원 ID가 올바르지 않습니다')`.
  2. `SELECT pg_advisory_xact_lock(hashtextextended('member-access:' || $1::text, 0))` [companyId] (src/server/hr/w4/schema.ts:53 과 같은 방식).
  3. `isCompanyOwner(client, companyId, actorId)` false → `HttpError(403, 'OWNER_REQUIRED', '회사 대표 계정만 직원 권한을 바꿀 수 있습니다')`.
  4. 대상 === actorId → `HttpError(409, 'SELF_FORBIDDEN', '자기 자신의 권한은 바꿀 수 없습니다')`.
  5. `SELECT id, status, valid_to FROM app.membership WHERE company_id=$1 AND member_id=$2` 0행 → `HttpError(404, 'MEMBER_NOT_FOUND', '직원을 찾을 수 없습니다')`.
  6. `isCompanyOwner(client, companyId, 대상)` true → `HttpError(409, 'OWNER_TARGET', '회사 대표 계정의 권한은 바꿀 수 없습니다')`.
  7. 돌려줌 `{ targetId, membershipStatus }`.
- 현재 행 읽기 `async function currentGrants(client, companyId, targetId)`: `SELECT id, action, resource_type FROM app.permission_grant WHERE company_id=$1 AND member_id=$2 AND scope_type='COMPANY' AND scope_id IS NULL AND cancelled_at IS NULL AND valid_from <= clock_timestamp() AND (valid_to IS NULL OR valid_to > clock_timestamp()) ORDER BY resource_type, action, id`.
- **`FOR UPDATE` 를 어떤 쿼리에도 쓰지 않는다**: cobil_app 은 membership·permission_grant 를 SELECT 만 할 수 있어(db/migrations/0001_init.sql:4307-4309) `FOR UPDATE` 는 권한 오류(42501)가 난다. 같은 회사의 변경은 2단계 advisory lock 으로 직렬화된다.
- `export async function getMemberPermissions(client, companyId, actorId, rawTargetId)`: guard 를 쓰지 않는다(잠금·자기 자신·대표 대상 금지는 쓰기에만). 순서: memberIdSchema 검사(400) → isCompanyOwner(actorId) false 면 403 OWNER_REQUIRED → `SELECT id, status FROM app.membership WHERE company_id=$1 AND member_id=$2` 0행 404 MEMBER_NOT_FOUND → currentGrants → `{ member_id, membership_status, grants: rows.map(r => ({ id, action, resource_type })), permissions: summarizeGrants(rows.map(r => ({ action: r.action, resource: r.resource_type, scope: 'COMPANY' as const, scopeId: null }))) }`.
- `export async function putMemberPermissions(client, companyId, actorId, rawTargetId, input)`:
  1. `input.canManagePermissions === true || input.canManageSettings === true` → `HttpError(400, 'OWNER_ONLY_PERMISSION', '권한 관리·회사 설정은 대표 계정만 가질 수 있습니다')` (guard 보다 먼저).
  2. guard. `membershipStatus !== 'ACTIVE'` → `HttpError(409, 'MEMBER_NOT_ACTIVE', '활성 직원만 권한을 바꿀 수 있습니다')`.
  3. `const desired = new Map(planGrants(input).map(g => [\`${g.action}|${g.resource_type}\`, g]))`.
  4. currentGrants 를 돌며 키(`action|resource_type`)가 desired 에 없거나 같은 키를 이미 본 행이면 회수: `SELECT app.manage_permission('REVOKE', $1, $2, $3, $4, 'COMPANY', NULL, $5)` [companyId, targetId, action, resource_type, id]. 본 키는 Set 에 넣는다.
  5. desired 중 본 키에 없는 것만 부여: `SELECT app.manage_permission('GRANT', $1, $2, $3, $4, 'COMPANY', NULL, NULL)` [companyId, targetId, action, resource_type].
  6. 응답은 getMemberPermissions 와 같은 모양을 다시 읽어 만들고(currentGrants 재조회) `granted`·`revoked` 건수를 더한다.

### 4. 새 라우트 `src/app/api/v2/members/[memberId]/permissions/route.ts`

src/app/api/v2/invites/[id]/revoke/route.ts 와 같은 모양(내부 `const x = defineRoute(...)` + `export async function GET/PUT(req: Request, { params }: { params: Promise<{ memberId: string }> })` 에서 `await params` 후 넘김)으로 쓴다. `export const runtime = 'nodejs';`

- GET: `defineRoute({ method: 'GET', readOnly: true, action: 'read', resourceType: 'membership', requireMfa: true, handler: ({ client, companyId, memberId, params }) => getMemberPermissions(client, companyId, memberId, params.memberId) })`.
- PUT: `defineRoute({ method: 'PUT', action: 'manage', resourceType: 'membership', requireMfa: true, schema: memberPermissionsSchema, successStatus: 200, handler: ({ client, companyId, memberId, params, input }) => putMemberPermissions(client, companyId, memberId, params.memberId, input) })`.

### 5. 화면 권한 타입·요약 표

- `src/contexts/auth/types.ts` UserPermissions 에 `canWriteSales?: boolean;` 줄 바로 아래 두 줄 추가: `canWritePurchase?: boolean;` `canWriteLogistics?: boolean;`.
- `src/lib/v2/profilePermissions.ts` `resources` 표:
  - canViewSales·canWriteSales 의 `'quotation'` → `'sales_quotation'`.
  - canViewProduction·canWriteProduction 의 `'work_order'` 를 지운다.
  - canManagePermissions → `['permission']`(planGrants 가 permission 을 절대 주지 않으므로 `*` 자원을 가진 대표 계정만 true — membership 관리자에게 권한 화면이 보이지 않게).
  - canViewEvaluations → `['evaluation']`.
  - 새 행 `canWritePurchase: ['purchase_order', 'purchase_requisition', 'goods_receipt'], canWriteLogistics: ['shipment', 'dispatch_sheet', 'import_shipment'],`.
  - `writeKeys` 에 'canWritePurchase', 'canWriteLogistics' 추가.
- 같은 파일에 `export function summarizeGrants(grants: ProfilePermission[], companyWideGrants: ProfilePermission[] = grants): UserPermissions` 를 만들고, `summarizePermissions` 의 for 루프(:38-43)를 이 함수로 옮긴다. 루프의 `grants` 계산(wideKeys 이면 COMPANY 만)은 그대로 둔다. `summarizePermissions(profile)` 는 `const result = summarizeGrants(profile.permissions); result.allowedBranches = ...; return result;` 로 바꾼다(결과는 이전과 같아야 한다 — 기존 시험 그대로 통과).
- `src/lib/v2/profilePermissions.test.ts` 맨 끝에 시험 2개:
  - `'견적 조회 권한은 sales_quotation 으로 판정한다'`: permissions `[{ resource: 'sales_quotation', action: 'read', scope: 'COMPANY', scopeId: null }]` → `canViewSales: true`. 같은 것을 resource `'quotation'` 으로 주면 `canViewSales: false`.
  - `'구매 쓰기 키는 발주 manage 로 켜진다'`: `[{ resource: 'purchase_order', action: 'manage', scope: 'COMPANY', scopeId: null }]` → `canWritePurchase: true, canWriteLogistics: false`.

### 6. 라우트 모듈 표

`src/server/modules/routeModuleMap.ts` 의 `me: 'C',` 줄 바로 위에 `members: 'C',` 한 줄.

### 7. pg 시험 `tests/pg/pgr105_member_permissions.test.ts`

준비는 tests/pg/pgr44_access_log_review.test.ts:1-40 과 같게 `initTestDb('pgr105mp')`, `createTestToken(userId, { aal: 'aal2' })`, `makeReq`, `adminConfig`. 라우트는 `import { GET, PUT } from '../../src/app/api/v2/members/[memberId]/permissions/route';` 로 부르고 두 번째 인자 `{ params: Promise.resolve({ memberId }) }`. **모든** makeReq 에 `companyId: env.seed.companyAId` 를 준다(없으면 defineRoute.ts:36-37 이 400). 쓰기 요청은 `idemKey: crypto.randomUUID()`. 대상은 `env.readOnlyMemberId`(ACTIVE, party read 1건 보유), 주인은 `env.seed.userAId`/`memberAId`.

- M1 `'주인이 영업·거래처 조회를 켜면 grant 가 생기고 계획에 있는 기존 party read 는 유지된다'`: PUT body `{ canViewSales: true, canViewClients: true }` → 200, body.permissions.canViewSales true, body.granted > 0. 관리자 접속으로 `SELECT count(*) FROM app.permission_grant WHERE member_id=$1 AND action='read' AND resource_type='sales_quotation' AND cancelled_at IS NULL` = 1. `party read` 행(fixture pgr3_0_fixture.ts:124-129 가 넣은 것)은 canViewClients 계획에 read|party 가 있으므로 cancelled_at 이 null 그대로.
- M2 `'같은 요청을 다시 보내면 부여·회수가 0건이다'`: 새 idemKey 로 같은 body → granted 0, revoked 0.
- M3 `'키를 끄면 그 권한이 회수된다'`: body `{}` → 200, revoked > 0, 관리자 접속으로 그 회원의 미취소 COMPANY grant 0건, 취소된 행의 cancelled_by = memberAId, cancel_reason '권한 회수'.
- M4 `'주인이 아닌 회원은 membership manage 가 있어도 403 OWNER_REQUIRED'`: 관리자 접속으로 env.seed.memberNoPermId 에게 `('manage','membership','COMPANY')` grant 를 넣고, env.seed.userNoPermId 토큰으로 PUT → 403, `body.error.code === 'OWNER_REQUIRED'`(오류 응답 모양 src/server/http/errors.ts:13-22). 대상 grant 수 변화 0.
- M5 `'자기 자신은 409 SELF_FORBIDDEN'`: 주인 토큰, memberId = env.seed.memberAId → 409, `body.error.code === 'SELF_FORBIDDEN'`.
- M6 `'권한 관리 키를 켜면 400 OWNER_ONLY_PERMISSION'`: body `{ canManagePermissions: true }` → 400, `body.error.code === 'OWNER_ONLY_PERMISSION'`, grant 변화 0.
- M7 `'정의에 없는 키는 400'`: body `{ canFly: true }` → 400.
- M8 `'다른 회사 직원은 404'`: memberId = env.seed.memberBId → 404, `body.error.code === 'MEMBER_NOT_FOUND'`.
- M9b `'대표 계정은 자기 권한도 GET 으로 볼 수 있다'`: 주인 토큰 GET memberId = memberAId → 200, `permissions.canManagePermissions === true`.
- M9 `'GET 은 현재 grant 와 요약을 돌려준다'`: body `{ canViewSales: true }` PUT 뒤 GET → 200, `grants.length > 0`, `permissions.canViewSales === true`, `membership_status === 'ACTIVE'`.
- M10 `'MFA 없는 토큰은 거부된다'`: `createTestToken(userAId, { aal: 'aal1' })` 로 PUT → 403, `body.error.code === 'MFA_REQUIRED'`(src/server/auth/requireAal2.ts:6), grant 변화 0.

### 7-2. (묶음) 직원 접근 정지·재개 — `POST /api/v2/members/[memberId]/access`

확정 사실:
- 요청마다 member·membership ACTIVE 를 다시 본다(src/server/http/defineRoute.ts:80-90) → membership 을 SUSPENDED 로 바꾸면 다음 요청부터 그 직원은 403.
- `app.manage_membership('UPDATE', member, company, org_unit, status, valid_from, valid_to, membership_id)`(db/migrations/0002_hardening.sql:73-114)는 `status`·`valid_to` 를 받은 값으로 덮어쓰고 `member_id` 는 보지 않는다 → membership_id 는 guard 가 `member_id` 로 찾은 것만 넘기고, valid_to 는 읽은 값을 그대로 넘긴다. membership.status 허용값 INVITED/ACTIVE/SUSPENDED/ENDED(0001_init.sql:179).
- 결재 위임(approval_delegation, 0001_init.sql:2353-2363)은 `status='ACTIVE' AND cancelled_at IS NULL` 로 유효를 판정한다(src/server/engines/approval/inbox.ts 쿼리). 일반 자원 취소처럼 cancelled_at·cancelled_by·cancel_reason 으로 취소한다(_record_template 검사 제약 0001_init.sql:136-137 때문에 셋을 같이 채운다).

(a) `src/server/members/permissions.ts` 의 guard 를 `export async function guardMemberChange(...)` 로 내보내고, 5단계 SELECT(이미 id, status, valid_to 를 읽는다, FOR UPDATE 없음)로 `{ targetId, membershipId, membershipStatus, validTo }` 를 돌려준다(3번 putMemberPermissions 동작은 그대로).

(b) 새 파일 `src/server/members/access.ts`
- `export const memberAccessSchema = z.object({ action: z.enum(['SUSPEND', 'RESUME']), reason: z.string().trim().min(1).max(200) }).strict();`
- `export async function setMemberAccess(client: PoolClient, companyId: string, actorId: string, rawTargetId: string, input: z.infer<typeof memberAccessSchema>)`:
  1. `const g = await guardMemberChange(client, companyId, actorId, rawTargetId)`.
  2. SUSPEND 인데 `g.membershipStatus !== 'ACTIVE'`, 또는 RESUME 인데 `!== 'SUSPENDED'` → `HttpError(409, 'INVALID_STATE', '지금 상태에서는 할 수 없는 요청입니다')`.
  3. `const next = input.action === 'SUSPEND' ? 'SUSPENDED' : 'ACTIVE'`; `SELECT app.manage_membership('UPDATE', $1, $2, NULL, $3, NULL, $4, $5)` [g.targetId, companyId, next, g.validTo, g.membershipId].
  4. SUSPEND 일 때만: `UPDATE app.approval_delegation SET cancelled_at=clock_timestamp(), cancelled_by=$3, cancel_reason=$4 WHERE company_id=$1 AND (delegator_id=$2 OR delegate_id=$2) AND status='ACTIVE' AND cancelled_at IS NULL` [companyId, g.targetId, actorId, '직원 접근 정지: ' + input.reason] → rowCount 를 cancelled_delegations 로. RESUME 이면 0(취소된 위임은 되살리지 않는다).
  5. `SELECT count(*)::int AS n FROM app.approval_step_instance WHERE company_id=$1 AND assignee_id=$2 AND status='ACTIVE'` → pending_steps.
  6. 응답 `{ member_id: g.targetId, membership_id: g.membershipId, status: next, cancelled_delegations, pending_steps }`.

(c) 새 라우트 `src/app/api/v2/members/[memberId]/access/route.ts` — 4번과 같은 모양. `defineRoute({ method: 'POST', action: 'manage', resourceType: 'membership', requireMfa: true, schema: memberAccessSchema, successStatus: 200, handler: ({ client, companyId, memberId, params, input }) => setMemberAccess(client, companyId, memberId, params.memberId, input) })`.

(d) 새 pg 시험 `tests/pg/pgr106_member_access.test.ts` — 7번과 같은 준비(`initTestDb('pgr106ac')`). 정지 대상은 env.readOnlyMemberId / 토큰 env.readOnlyUserAuthId. 직원 쪽 확인 요청은 `import { GET as resourceGet } from '../../src/app/api/v2/r/[resource]/route'` 를 `{ params: Promise.resolve({ resource: 'parties' }) }` 로 부른다(tests/pg/branch_scope_pen.test.ts:311 과 같은 방식).
- 준비 단계에서 관리자 접속으로 위임 1건: `INSERT INTO app.approval_delegation (id, company_id, delegator_id, delegate_id, starts_at, ends_at, status) VALUES ($1, companyA, readOnlyMemberId, memberAId, clock_timestamp() - interval '1 hour', clock_timestamp() + interval '1 day', 'ACTIVE')`.
- A1 `'정지 전에는 직원이 거래처를 읽고, 정지하면 403 이고 위임이 취소된다'`: 직원 토큰 parties GET → 200. 주인 토큰 POST `{ action: 'SUSPEND', reason: '퇴사 예정' }` → 200, `status === 'SUSPENDED'`, `cancelled_delegations === 1`, `typeof pending_steps === 'number'`. 직원 토큰 parties GET → 403. 관리자 접속으로 위임 행 cancelled_at not null, cancelled_by = memberAId, cancel_reason = '직원 접근 정지: 퇴사 예정'.
- A2 `'이미 정지된 직원을 다시 정지하면 409 INVALID_STATE'`.
- A3 `'재개하면 직원이 다시 읽을 수 있다'`: `{ action: 'RESUME', reason: '복귀' }` → 200 `status === 'ACTIVE'`, `cancelled_delegations === 0`. 직원 parties GET → 200. 위임 행은 취소된 그대로.
- A4 `'사유가 비면 400'`: `{ action: 'SUSPEND', reason: '  ' }` → 400, membership 상태 변화 없음(관리자 접속으로 ACTIVE 확인).
- A5 `'자기 자신은 409 SELF_FORBIDDEN'`: 주인 토큰, memberId = env.seed.memberAId.
- A6 `'주인이 아닌 membership 관리자는 403 OWNER_REQUIRED'`: 관리자 접속으로 env.seed.memberNoPermId 에 `('manage','membership','COMPANY')` grant → env.seed.userNoPermId 토큰으로 readOnlyMember SUSPEND → 403, `body.error.code === 'OWNER_REQUIRED'`, readOnlyMember membership 은 ACTIVE 그대로.
- A7 `'다른 대표 계정은 정지할 수 없다'`: 관리자 접속으로 memberNoPermId 에 `('*','*','COMPANY')` grant → 주인(userAId) 토큰으로 memberNoPermId SUSPEND → 409, `body.error.code === 'OWNER_TARGET'`.
- A8 `'MFA 없는 토큰은 403 MFA_REQUIRED'`.

### 8. verify 를 포그라운드로 돌리고 통과하면 커밋

커밋 메시지 `PGR105-MEMBERPERM: 직원 권한 v2 저장·조회와 접근 정지·재개 서버(대표 계정 전용)`. REPORT_PGR105-MEMBERPERM.md 에 파일별 바꾼 줄과 verify 끝 10줄.

## 금지

- db/migrations/** 를 고치거나 새로 만들지 않는다(필요한 DB 수정은 PGR104 의 0068 에 있다).
- src/server/authz/can.ts:85, src/lib/authz/actionMatches.ts, src/server/http/defineRoute.ts:94-100 을 고치지 않는다.
- permission_grant 에 직접 INSERT/UPDATE 하지 않는다(cobil_app 은 SELECT 만 가능, db/migrations/0001_init.sql:4307-4309). 쓰기는 `app.manage_permission` 만 쓴다.
- planGrants 에 action `*`·`admin`·`grant`·`revoke`, resource `*`·`membership`·`company_setting`·`permission` 을 넣지 않는다.
- isCompanyOwner 검사를 라우트 action 권한 검사로 대신하지 않는다(manage membership 보유자도 주인이 아니면 403 이어야 한다 — M4).
- src/server/modules/resourceModuleMap.ts 를 고치지 않는다(모듈 게이트용 표다). 모듈 밖 자원은 permissionPlan 의 EXTRA 로만.
- 화면(src/components/**, src/hooks/**)은 이번에 고치지 않는다. 화면 연결은 다음 계약이다.
- 기존 시험 단언을 지우거나 기대값을 바꾸지 않는다. it.skip·it.todo 금지. pg 시험이 환경 때문에 못 돌면 고친 척하지 말고 REPORT 에 오류 원문을 적고 멈춘다.
