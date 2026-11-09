import type { PoolClient } from 'pg';
import { getPool } from '../../../../src/server/db/pool';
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
    client = await getPool().connect();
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
