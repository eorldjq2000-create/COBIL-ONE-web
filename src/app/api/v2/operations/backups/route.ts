import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { resolveIdentity } from '@/server/auth/resolveIdentity';
import { runBackup } from '@/server/backup/backupService';
import { assertSafeBackupDirectory, localBackupSettingsSchema } from '@/server/backup/localBackupConfig';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'backup_run',
  readOnly: true,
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
      [companyId],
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
    const { client, companyId, authUser } = ctx;
    const identity = await resolveIdentity(client, authUser.id);
    const isOperator = identity.operator?.status === 'ACTIVE';
    const singleCompanyLocal =
      process.env.BACKUP_SINGLE_COMPANY_MODE === 'true' ||
      process.env.COBIL_LOCAL_MODE === 'true';

    if (!isOperator && !singleCompanyLocal) {
      throw new HttpError(
        403,
        'OPERATOR_REQUIRED',
        '전체 데이터베이스 백업은 플랫폼 운영자 또는 단일 회사 로컬 모드에서만 실행할 수 있습니다',
      );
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

    const result = await runBackup({
      companyId,
      backupType: 'MANUAL',
      operatorAuthorized: isOperator,
      storageDir,
      metadata: { trigger: 'api_manual_trigger' },
    });
    return { backup: result };
  },
});
