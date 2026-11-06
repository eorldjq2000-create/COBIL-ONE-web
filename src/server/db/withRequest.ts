import { PoolClient } from 'pg';
import { getPool } from './pool';
import { RequestContext } from './types';

export async function withRequest<T>(
  ctx: RequestContext,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'SELECT app.begin_request($1::uuid, $2::uuid, $3::uuid)',
      [ctx.user_id, ctx.companyId, ctx.branchId || null]
    );
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback failure if connection was lost
    }
    throw error;
  } finally {
    client.release();
  }
}
