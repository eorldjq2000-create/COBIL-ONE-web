import type { PoolClient } from 'pg';
import { getAdminPool } from '../../../../src/server/db/adminPool';
import { resolveIdentity } from '../../../../src/server/auth/resolveIdentity';
import { UUID, type OperatorSession } from './operatorAuth';

/** 객체 동일성을 검사한다. 사용자 입력의 uid=system은 신뢰하지 않는다. */
export const SYSTEM_ACTOR = Object.freeze({ uid: 'system', email: null });

export async function recordOperatorAudit(
  client: PoolClient, operatorId: string | null, companyId: string | null, action: string, succeeded: boolean,
): Promise<boolean> {
  if ((operatorId !== null && !UUID.test(operatorId)) || (companyId !== null && !UUID.test(companyId)) || !/^[A-Z][A-Z0-9_]{0,79}$/.test(action)) return false;
  try {
    const result = await client.query<{ recorded: boolean }>(
      'SELECT app.record_operator_audit($1::uuid, $2::uuid, $3::text, $4::boolean) AS recorded',
      [operatorId, companyId, action, succeeded],
    );
    return result.rows[0]?.recorded === true;
  } catch {
    return false;
  }
}

export async function logAuditEvent(
  action: string, session: Pick<OperatorSession, 'uid' | 'email'>, details: Record<string, any>,
): Promise<boolean> {
  const isSystem = session === SYSTEM_ACTOR;
  if (!isSystem && !UUID.test(session?.uid || '')) return false;
  let client: PoolClient | undefined;
  try {
    client = await getAdminPool().connect();
    await client.query('BEGIN');
    let operatorId: string | null = null;
    if (!isSystem) {
      const identity = await resolveIdentity(client, session.uid);
      if (identity.operator?.status !== 'ACTIVE') {
        await client.query('ROLLBACK');
        return false;
      }
      operatorId = identity.operator.id;
    }
    const companyId = details?.companyId ?? details?.company_id ?? null;
    const succeeded = details?.succeeded !== false && details?.success !== false && !action.endsWith('_FAIL');
    const recorded = await recordOperatorAudit(client, operatorId, companyId, action, succeeded);
    await client.query(recorded ? 'COMMIT' : 'ROLLBACK');
    return recorded;
  } catch {
    await client?.query('ROLLBACK').catch(() => {});
    return false;
  } finally {
    client?.release();
  }
}

export interface OperatorAuditRow {
  id: string;
  operator_id: string | null;
  operator_name: string | null;
  company_id: string | null;
  action: string;
  succeeded: boolean;
  target_type: string | null;
  target_id: string | null;
  details: string | null;
  created_at: string;
}

export async function recordOperatorAuditTarget(
  client: PoolClient,
  params: {
    operatorId: string | null;
    companyId: string | null;
    action: string;
    succeeded: boolean;
    targetType?: string | null;
    targetId?: string | null;
    details?: string | null;
  },
): Promise<boolean> {
  const { operatorId, companyId, action, succeeded, targetType, targetId, details } = params;
  if (
    (operatorId !== null && !UUID.test(operatorId)) ||
    (companyId !== null && !UUID.test(companyId)) ||
    !/^[A-Z][A-Z0-9_]{0,79}$/.test(action)
  ) {
    return false;
  }
  if (targetType != null && !/^[a-z][a-z0-9_]{0,39}$/.test(targetType)) {
    return false;
  }
  if (targetId != null && targetId.length > 200) {
    return false;
  }
  if (details != null && details.length > 500) {
    return false;
  }
  try {
    const result = await client.query<{ recorded: boolean }>(
      'SELECT app.record_operator_audit_target($1::uuid, $2::uuid, $3::text, $4::boolean, $5::text, $6::text, $7::text) AS recorded',
      [operatorId, companyId, action, succeeded, targetType ?? null, targetId ?? null, details ?? null],
    );
    return result.rows[0]?.recorded === true;
  } catch {
    return false;
  }
}

export async function searchOperatorAudit(
  client: PoolClient,
  params: {
    authUserId: string;
    before?: string | null;
    beforeId?: string | null;
    limit?: number | null;
    companyId?: string | null;
  },
): Promise<OperatorAuditRow[]> {
  const { authUserId, before, beforeId, limit, companyId } = params;
  if (!UUID.test(authUserId)) return [];
  if (companyId != null && !UUID.test(companyId)) return [];
  if (beforeId != null && !UUID.test(beforeId)) return [];
  try {
    const result = await client.query<OperatorAuditRow>(
      'SELECT id, operator_id, operator_name, company_id, action, succeeded, target_type, target_id, details, created_at FROM app.operator_audit_search($1::uuid, $2::timestamptz, $3::uuid, $4::int, $5::uuid)',
      [authUserId, before ?? null, beforeId ?? null, limit ?? null, companyId ?? null],
    );
    return result.rows;
  } catch {
    return [];
  }
}

