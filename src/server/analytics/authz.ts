import type { PoolClient } from 'pg';
import { can, type PermissionGrant } from '../authz/can';

export interface AnalyticsAuthz {
  canSales: boolean;
  canFinance: boolean;
  isBranchUser: boolean;
  expensesHidden: boolean;
  salesHidden: boolean;
}

export async function checkAnalyticsAuthz(
  client: PoolClient,
  companyId: string,
  memberId: string,
  branchId?: string | null
): Promise<AnalyticsAuthz> {
  const grantsRes = await client.query(
    `SELECT * FROM app.permission_grant
     WHERE company_id = $1 AND member_id = $2
       AND cancelled_at IS NULL
       AND valid_from <= clock_timestamp()
       AND (valid_to IS NULL OR valid_to > clock_timestamp())`,
    [companyId, memberId]
  );
  const grants = grantsRes.rows as PermissionGrant[];

  const canSales = can(
    { id: memberId, companyId, branchId },
    'read',
    { type: 'sales_order', companyId, branchId },
    grants
  );

  const hasCompanyFinance = can(
    { id: memberId, companyId, branchId: null },
    'read',
    { type: 'journal_entry', companyId, branchId: null },
    grants
  );

  const isBranchUser = Boolean(branchId);
  const expensesHidden = !hasCompanyFinance || isBranchUser;
  const salesHidden = !canSales;

  return {
    canSales,
    canFinance: hasCompanyFinance,
    isBranchUser,
    expensesHidden,
    salesHidden,
  };
}
