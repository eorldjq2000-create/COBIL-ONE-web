import type { PoolClient } from 'pg';
import { PERSONAL_DATA_TABLES } from './personalDataTables';

export async function recordAccessIfPersonal(
  client: PoolClient,
  table: string,
  resourceType: string,
  accessType: 'READ' | 'LIST',
  resourceId: string | null
): Promise<void> {
  if (!PERSONAL_DATA_TABLES.has(table)) {
    return;
  }
  await client.query('SELECT app.record_access($1, $2, $3)', [
    accessType,
    resourceType,
    resourceId,
  ]);
}
