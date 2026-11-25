import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import {
  DEFAULT_LOCAL_BACKUP_SETTINGS,
  localBackupSettingsSchema,
  verifyBackupTargetSafety,
} from '@/server/backup/localBackupConfig';

const SETTING_KEY = 'local_backup_settings';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'company_setting',
  readOnly: true,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId } = ctx;
    const res = await client.query<{ value: unknown }>(
      `SELECT value FROM app.company_setting
       WHERE company_id = $1 AND setting_key = $2
         AND cancelled_at IS NULL AND effective_from <= clock_timestamp()
         AND (effective_to IS NULL OR effective_to > clock_timestamp())
       ORDER BY effective_from DESC, id DESC LIMIT 1`,
      [companyId, SETTING_KEY],
    );
    const parsed = res.rows[0]?.value
      ? localBackupSettingsSchema.safeParse(res.rows[0].value)
      : null;
    return {
      settings: parsed?.success ? parsed.data : DEFAULT_LOCAL_BACKUP_SETTINGS,
    };
  },
});

export const PUT = defineRoute({
  method: 'PUT',
  action: 'manage',
  resourceType: 'company_setting',
  requireMfa: true,
  schema: localBackupSettingsSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    let validated;
    try {
      validated = await verifyBackupTargetSafety(input);
    } catch {
      throw new HttpError(400, 'INVALID_BACKUP_TARGET', '유효하지 않은 백업 저장 위치 설정입니다');
    }

    const existing = await client.query<{ id: string }>(
      `SELECT id FROM app.company_setting
       WHERE company_id = $1 AND setting_key = $2 AND cancelled_at IS NULL`,
      [companyId, SETTING_KEY],
    );
    for (const row of existing.rows) {
      await client.query(
        `SELECT app.manage_company_setting('CANCEL', $1::uuid, $2::text, '{}'::jsonb, $3::uuid)`,
        [companyId, SETTING_KEY, row.id],
      );
    }

    await client.query(
      `SELECT app.manage_company_setting('SET', $1::uuid, $2::text, $3::jsonb)`,
      [companyId, SETTING_KEY, JSON.stringify(validated)],
    );

    return { settings: validated };
  },
});
