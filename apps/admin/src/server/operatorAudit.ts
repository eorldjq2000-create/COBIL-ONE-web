import type { PoolClient } from 'pg';
import { getPool } from '../../../../src/server/db/pool';
import { resolveIdentity } from '../../../../src/server/auth/resolveIdentity';
import { UUID, type OperatorSession } from './operatorAuth';

/** 객체 동일성을 검사한다. 사용자 입력의 uid=system은 신뢰하지 않는다. */
export const SYSTEM_ACTOR = Object.freeze({ uid: 'system', email: null });

export async function recordOperatorAudit(
  client: PoolClient, operatorId: string, companyId: string | null, action: string, succeeded: boolean,
): Promise<boolean> {
  if (!UUID.test(operatorId) || (companyId !== null && !UUID.test(companyId)) || !/^[A-Z][A-Z0-9_]{0,79}$/.test(action)) return false;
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
  // 시스템 실행기는 별도 DB 역할/함수 통합 전까지 닫는다. cobil_app에 시스템 권한을 주지 않는다.
  if (session === SYSTEM_ACTOR || !UUID.test(session?.uid || '')) return false;
  let client: PoolClient | undefined;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');
    const identity = await resolveIdentity(client, session.uid);
    if (identity.operator?.status !== 'ACTIVE') {
      await client.query('ROLLBACK');
      return false;
    }
    const companyId = details?.companyId ?? details?.company_id ?? null;
    const succeeded = details?.succeeded !== false && details?.success !== false && !action.endsWith('_FAIL');
    const recorded = await recordOperatorAudit(client, identity.operator.id, companyId, action, succeeded);
    await client.query(recorded ? 'COMMIT' : 'ROLLBACK');
    return recorded;
  } catch {
    await client?.query('ROLLBACK').catch(() => {});
    return false;
  } finally {
    client?.release();
  }
}
