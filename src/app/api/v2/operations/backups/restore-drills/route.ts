import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { resolveIdentity } from '@/server/auth/resolveIdentity';
import { assertBackupObjectKeyOwnership, runRestoreDrill } from '@/server/backup/restoreService';
import { validateRestoreDatabaseUrl } from '@/server/backup/pgConnection';
import { assertSafeBackupDirectory, localBackupSettingsSchema } from '@/server/backup/localBackupConfig';

const TriggerRestoreDrillSchema = z.object({
  object_key: z.string().min(1),
  target_database_url: z.string().url(),
  backup_run_id: z.string().uuid().optional(),
});

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'restore_drill',
  readOnly: true,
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
      [companyId],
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
    const { client, companyId, memberId, authUser, input } = ctx;
    const identity = await resolveIdentity(client, authUser.id);
    const isOperator = identity.operator?.status === 'ACTIVE';
    const singleCompanyLocal =
      process.env.BACKUP_SINGLE_COMPANY_MODE === 'true' ||
      process.env.COBIL_LOCAL_MODE === 'true';

    if (!isOperator && !singleCompanyLocal) {
      throw new HttpError(
        403,
        'OPERATOR_REQUIRED',
        '복구 훈련은 플랫폼 운영자 또는 단일 회사 로컬 모드에서만 실행할 수 있습니다',
      );
    }

    try {
      assertBackupObjectKeyOwnership(input.object_key, companyId);
    } catch {
      throw new HttpError(403, 'FORBIDDEN', '해당 회사의 백업 객체만 복구 훈련할 수 있습니다');
    }

    try {
      validateRestoreDatabaseUrl(input.target_database_url);
    } catch {
      throw new HttpError(400, 'INVALID_RESTORE_TARGET', '허용되지 않은 복구 대상 데이터베이스 주소입니다');
    }

    if (input.backup_run_id) {
      const runRes = await client.query<{ object_key: string | null }>(
        `SELECT object_key FROM app.backup_run
         WHERE id = $1 AND company_id = $2 AND cancelled_at IS NULL`,
        [input.backup_run_id, companyId],
      );
      if (runRes.rows.length === 0 || (runRes.rows[0].object_key && runRes.rows[0].object_key !== input.object_key)) {
        throw new HttpError(403, 'FORBIDDEN', '지정한 백업 실행 기록과 객체 키가 일치하지 않습니다');
      }
    }

    let storageDir: string | undefined;
    const settingRes = await client.query<{ value: unknown }>(
      `SELECT value FROM app.company_setting
       WHERE company_id = $1 AND setting_key = 'local_backup_settings'
         AND cancelled_at IS NULL AND effective_from <= clock_timestamp()
         AND (effective_to IS NULL OR effective_to > clock_timestamp())
       ORDER BY effective_from DESC, id DESC LIMIT 1`,
      [companyId],
    );
    if (settingRes.rows[0]?.value) {
      const parsed = localBackupSettingsSchema.safeParse(settingRes.rows[0].value);
      if (parsed.success && parsed.data.enabled && parsed.data.target_type !== 'GOOGLE_DRIVE' && parsed.data.directory_path) {
        storageDir = await assertSafeBackupDirectory(parsed.data.directory_path);
      }
    }

    const result = await runRestoreDrill({
      companyId,
      objectKey: input.object_key,
      targetDatabaseUrl: input.target_database_url,
      backupRunId: input.backup_run_id,
      storageDir,
      drilledBy: memberId,
    });
    return { restore_drill: result };
  },
});
