import type { PoolClient } from 'pg';
import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { summarizeGrants } from '@/lib/v2/profilePermissions';
import { planGrants } from './permissionPlan';

export const memberPermissionsSchema = z.object({
  canViewClients: z.boolean().optional(),
  canViewOrders: z.boolean().optional(),
  canApproveOrders: z.boolean().optional(),
  canViewTransactions: z.boolean().optional(),
  canViewFinance: z.boolean().optional(),
  canViewSales: z.boolean().optional(),
  canViewProduction: z.boolean().optional(),
  canViewLogistics: z.boolean().optional(),
  canViewHR: z.boolean().optional(),
  canViewApproval: z.boolean().optional(),
  canWriteFinance: z.boolean().optional(),
  canWriteSales: z.boolean().optional(),
  canWritePurchase: z.boolean().optional(),
  canWriteLogistics: z.boolean().optional(),
  canWriteProduction: z.boolean().optional(),
  canWriteHR: z.boolean().optional(),
  canManagePermissions: z.boolean().optional(),
  canViewAllPayroll: z.boolean().optional(),
  canViewEvaluations: z.boolean().optional(),
  payrollAlertEnabled: z.boolean().optional(),
  canViewAllBranches: z.boolean().optional(),
  canViewAllBranchFinance: z.boolean().optional(),
  canManageWarehouse: z.boolean().optional(),
  canViewWarehouse: z.boolean().optional(),
  receiveStockAlerts: z.boolean().optional(),
  canManageSettings: z.boolean().optional(),
  canManageEmployeeId: z.boolean().optional(),
}).strict();

export type MemberPermissionsInput = z.infer<typeof memberPermissionsSchema>;
export const memberIdSchema = z.uuid();

export async function isCompanyOwner(
  client: PoolClient,
  companyId: string,
  memberId: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM app.permission_grant
     WHERE company_id = $1 AND member_id = $2
       AND action = '*' AND resource_type = '*' AND scope_type = 'COMPANY'
       AND cancelled_at IS NULL
       AND valid_from <= clock_timestamp()
       AND (valid_to IS NULL OR valid_to > clock_timestamp())
     LIMIT 1`,
    [companyId, memberId],
  );
  return (rowCount ?? 0) > 0;
}

export async function guardMemberChange(
  client: PoolClient,
  companyId: string,
  actorId: string,
  rawTargetId: string,
): Promise<{ targetId: string; membershipId: string; membershipStatus: string; validTo: string | null }> {
  const parsed = memberIdSchema.safeParse(rawTargetId);
  if (!parsed.success) {
    throw new HttpError(400, 'VALIDATION_ERROR', '직원 ID가 올바르지 않습니다');
  }
  const targetId = parsed.data;
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('member-access:' || $1::text, 0))`, [companyId]);
  if (!(await isCompanyOwner(client, companyId, actorId))) {
    throw new HttpError(403, 'OWNER_REQUIRED', '회사 대표 계정만 직원 권한을 바꿀 수 있습니다');
  }
  if (targetId === actorId) {
    throw new HttpError(409, 'SELF_FORBIDDEN', '자기 자신의 권한은 바꿀 수 없습니다');
  }
  const { rows } = await client.query<{ id: string; status: string; valid_to: string | null }>(
    `SELECT id, status, valid_to FROM app.membership WHERE company_id = $1 AND member_id = $2`,
    [companyId, targetId],
  );
  if (rows.length === 0) {
    throw new HttpError(404, 'MEMBER_NOT_FOUND', '직원을 찾을 수 없습니다');
  }
  if (await isCompanyOwner(client, companyId, targetId)) {
    throw new HttpError(409, 'OWNER_TARGET', '회사 대표 계정의 권한은 바꿀 수 없습니다');
  }
  return { targetId, membershipId: rows[0].id, membershipStatus: rows[0].status, validTo: rows[0].valid_to };
}

type GrantRow = { id: string; action: string; resource_type: string };

async function currentGrants(client: PoolClient, companyId: string, targetId: string): Promise<GrantRow[]> {
  const { rows } = await client.query<GrantRow>(
    `SELECT id, action, resource_type FROM app.permission_grant
     WHERE company_id = $1 AND member_id = $2
       AND scope_type = 'COMPANY' AND scope_id IS NULL
       AND cancelled_at IS NULL
       AND valid_from <= clock_timestamp()
       AND (valid_to IS NULL OR valid_to > clock_timestamp())
     ORDER BY resource_type, action, id`,
    [companyId, targetId],
  );
  return rows;
}

function formatPermissionsResponse(targetId: string, membershipStatus: string, rows: GrantRow[]) {
  return {
    member_id: targetId,
    membership_status: membershipStatus,
    grants: rows.map((r) => ({ id: r.id, action: r.action, resource_type: r.resource_type })),
    permissions: summarizeGrants(
      rows.map((r) => ({ action: r.action, resource: r.resource_type, scope: 'COMPANY' as const, scopeId: null })),
    ),
  };
}

export async function getMemberPermissions(
  client: PoolClient,
  companyId: string,
  actorId: string,
  rawTargetId: string,
) {
  const parsed = memberIdSchema.safeParse(rawTargetId);
  if (!parsed.success) {
    throw new HttpError(400, 'VALIDATION_ERROR', '직원 ID가 올바르지 않습니다');
  }
  const targetId = parsed.data;
  if (!(await isCompanyOwner(client, companyId, actorId))) {
    throw new HttpError(403, 'OWNER_REQUIRED', '회사 대표 계정만 직원 권한을 바꿀 수 있습니다');
  }
  const { rows: memberships } = await client.query<{ id: string; status: string }>(
    `SELECT id, status FROM app.membership WHERE company_id = $1 AND member_id = $2`,
    [companyId, targetId],
  );
  if (memberships.length === 0) {
    throw new HttpError(404, 'MEMBER_NOT_FOUND', '직원을 찾을 수 없습니다');
  }
  const rows = await currentGrants(client, companyId, targetId);
  return formatPermissionsResponse(targetId, memberships[0].status, rows);
}

export async function putMemberPermissions(
  client: PoolClient,
  companyId: string,
  actorId: string,
  rawTargetId: string,
  input: MemberPermissionsInput,
) {
  if (input.canManagePermissions === true || input.canManageSettings === true) {
    throw new HttpError(400, 'OWNER_ONLY_PERMISSION', '권한 관리·회사 설정은 대표 계정만 가질 수 있습니다');
  }
  const { targetId, membershipStatus } = await guardMemberChange(client, companyId, actorId, rawTargetId);
  if (membershipStatus !== 'ACTIVE') {
    throw new HttpError(409, 'MEMBER_NOT_ACTIVE', '활성 직원만 권한을 바꿀 수 있습니다');
  }
  const desired = new Map(planGrants(input).map((g) => [`${g.action}|${g.resource_type}`, g]));
  const existing = await currentGrants(client, companyId, targetId);
  const seen = new Set<string>();
  let revoked = 0;
  let granted = 0;

  for (const row of existing) {
    const key = `${row.action}|${row.resource_type}`;
    if (!desired.has(key) || seen.has(key)) {
      await client.query(
        `SELECT app.manage_permission('REVOKE', $1, $2, $3, $4, 'COMPANY', NULL, $5)`,
        [companyId, targetId, row.action, row.resource_type, row.id],
      );
      revoked += 1;
    } else {
      seen.add(key);
    }
  }

  for (const [key, grant] of desired.entries()) {
    if (!seen.has(key)) {
      await client.query(
        `SELECT app.manage_permission('GRANT', $1, $2, $3, $4, 'COMPANY', NULL, NULL)`,
        [companyId, targetId, grant.action, grant.resource_type],
      );
      granted += 1;
    }
  }

  const updatedRows = await currentGrants(client, companyId, targetId);
  return {
    ...formatPermissionsResponse(targetId, membershipStatus, updatedRows),
    granted,
    revoked,
  };
}
