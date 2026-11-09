import { defineRoute } from '@/server/http/defineRoute';
import { runBackup } from '@/server/backup/backupService';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'backup_run',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId } = ctx;
    const res = await client.query(
      `SELECT id, company_id, backup_type, status, object_key,
              size_bytes, started_at, completed_at
       FROM app.backup_run
       WHERE company_id = $1
       ORDER BY started_at DESC
       LIMIT 50`,
      [companyId]
    );
    return { backups: res.rows };
  },
});

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'backup_run',
  requireMfa: true,
  successStatus: 201,
  handler: async (ctx) => {
    const { companyId } = ctx;
    const result = await runBackup({
      companyId,
      backupType: 'MANUAL',
      metadata: { trigger: 'api_manual_trigger' },
    });
    return { backup: result };
  },
});
