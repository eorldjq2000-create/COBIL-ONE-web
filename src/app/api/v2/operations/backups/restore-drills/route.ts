import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { runRestoreDrill } from '@/server/backup/restoreService';

const TriggerRestoreDrillSchema = z.object({
  object_key: z.string().min(1),
  target_database_url: z.string().url(),
  backup_run_id: z.string().uuid().optional(),
});

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'restore_drill',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId } = ctx;
    const res = await client.query(
      `SELECT id, company_id, backup_run_id, target_environment, status,
              restored_row_count, elapsed_seconds, drilled_at, drilled_by, verification_report
       FROM app.restore_drill
       WHERE company_id = $1
       ORDER BY drilled_at DESC
       LIMIT 50`,
      [companyId]
    );
    return { restore_drills: res.rows };
  },
});

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'restore_drill',
  requireMfa: true,
  schema: TriggerRestoreDrillSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { companyId, memberId, input } = ctx;
    const result = await runRestoreDrill({
      companyId,
      objectKey: input.object_key,
      targetDatabaseUrl: input.target_database_url,
      backupRunId: input.backup_run_id,
      drilledBy: memberId,
    });
    return { restore_drill: result };
  },
});
