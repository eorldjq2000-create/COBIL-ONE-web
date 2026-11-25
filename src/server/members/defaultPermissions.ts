import { getPool } from '@/server/db/pool';
import { HttpError } from '@/server/http/errors';

export interface DefaultPermissionGrant {
  action: 'read';
  resource_type: string;
  scope_type: 'COMPANY';
}

export interface Queryable {
  query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<{ rows: T[] }>;
}

export type MemberAccessAction = 'SUSPEND' | 'RESUME' | 'REVOKE_APPROVAL';

const EXCLUDED_HR_OR_ADMIN_RE =
  /(hr|payroll|pay_component|withholding|year_end|insurance|severance|leave|attendance|shift_|evaluation|employee|employment_contract|resignation|candidate|application|job_posting|education|staff|member|membership|permission|company_setting|role_grade|download_log|backup|restore|impersonation|audit_event|access_log)/i;

const GENERAL_READ_RESOURCES = [
  'notification_inbox',
  'message',
  'message_thread',
  'board',
  'board_post',
  'calendar_event',
  'collaboration_task',
  'doc_folder',
  'doc_document',
  'helpdesk_ticket',
  'helpdesk_faq',
  'file_object',
  'exchange_rate',
  'item',
  'uom',
  'org_unit',
  'warehouse',
  'stock_balance',
  'party',
  'sales_order',
  'sales_quotation',
  'purchase_order',
  'production_order',
  'bom',
  'shipment',
  'approval_instance',
] as const;

export function isExcludedHrOrAdminResource(resourceType: string): boolean {
  const normalized = resourceType.trim().toLowerCase();
  if (!normalized || normalized === '*') return true;
  return EXCLUDED_HR_OR_ADMIN_RE.test(normalized);
}

export function getDefaultMemberGrants(): DefaultPermissionGrant[] {
  return GENERAL_READ_RESOURCES
    .filter((resource) => !isExcludedHrOrAdminResource(resource))
    .map((resource_type) => ({
      action: 'read' as const,
      resource_type,
      scope_type: 'COMPANY' as const,
    }));
}

export async function applyDefaultMemberPermissions(
  companyId: string,
  memberId: string,
  db: Queryable = getPool(),
): Promise<number> {
  const resourceTypes = getDefaultMemberGrants().map((grant) => grant.resource_type);
  if (resourceTypes.length === 0) return 0;

  const res = await db.query<{ granted_count: number }>(
    'SELECT app.grant_default_member_permissions($1::uuid, $2::uuid, $3::text[]) AS granted_count',
    [companyId, memberId, resourceTypes],
  );
  return Number(res.rows[0]?.granted_count ?? 0);
}

export function resolveAccessTransition(
  currentStatus: string,
  action: MemberAccessAction,
): { nextStatus: 'SUSPENDED' | 'ACTIVE'; apiAction: 'SUSPEND' | 'RESUME'; recoverable: true; deleted: false } {
  if (action === 'SUSPEND' || action === 'REVOKE_APPROVAL') {
    if (currentStatus !== 'ACTIVE') {
      throw new HttpError(409, 'INVALID_STATE', '활성 상태의 직원만 접근을 정지(복구 가능)할 수 있습니다');
    }
    return { nextStatus: 'SUSPENDED', apiAction: 'SUSPEND', recoverable: true, deleted: false };
  }
  if (currentStatus !== 'SUSPENDED') {
    throw new HttpError(409, 'INVALID_STATE', '정지 상태의 직원만 접근을 복구할 수 있습니다');
  }
  return { nextStatus: 'ACTIVE', apiAction: 'RESUME', recoverable: true, deleted: false };
}
