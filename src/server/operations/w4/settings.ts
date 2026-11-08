import type { Client } from 'pg';
import { HttpError } from '../../http/errors';
import { ALLOWED_SETTING_KEYS, AllowedSettingKey, SettingEntry } from './types';

export async function listCompanySettings(
  client: Client,
  companyId: string
): Promise<SettingEntry[]> {
  const res = await client.query<{
    id: string;
    setting_key: string;
    value: unknown;
    effective_from: Date;
    effective_to: Date | null;
  }>(
    `SELECT id, setting_key, value, effective_from, effective_to
     FROM app.company_setting
     WHERE company_id = $1
       AND setting_key = ANY($2::text[])
       AND (effective_to IS NULL OR effective_to > clock_timestamp())
     ORDER BY setting_key ASC, effective_from DESC`,
    [companyId, ALLOWED_SETTING_KEYS as unknown as string[]]
  );

  return res.rows.map((row) => ({
    id: row.id,
    setting_key: row.setting_key as AllowedSettingKey,
    value: row.value,
    effective_from: row.effective_from.toISOString(),
    effective_to: row.effective_to ? row.effective_to.toISOString() : null,
  }));
}

export async function setCompanySetting(
  client: Client,
  companyId: string,
  key: AllowedSettingKey,
  value: unknown,
  effectiveFrom?: string
): Promise<SettingEntry> {
  if (!ALLOWED_SETTING_KEYS.includes(key)) {
    throw new HttpError(400, 'DISALLOWED_SETTING_KEY', '허용되지 않은 설정 키입니다');
  }

  // 비밀값이나 자격증명 문자열의 자유 JSON 저장 방지
  const serialized = JSON.stringify(value ?? '');
  if (
    /secret|private_key|token|password|credential/i.test(serialized) &&
    typeof value === 'object'
  ) {
    throw new HttpError(400, 'SENSITIVE_VALUE_DISALLOWED', '비밀값이나 토큰은 설정에 직접 저장할 수 없습니다');
  }

  const effectiveDate = effectiveFrom ? new Date(effectiveFrom) : new Date();

  // 기존 유효 설정의 effective_to 만료 처리
  await client.query(
    `UPDATE app.company_setting
     SET effective_to = $3, updated_at = clock_timestamp()
     WHERE company_id = $1 AND setting_key = $2 AND (effective_to IS NULL OR effective_to > $3)`,
    [companyId, key, effectiveDate]
  );

  const res = await client.query<{
    id: string;
    setting_key: string;
    value: unknown;
    effective_from: Date;
    effective_to: Date | null;
  }>(
    `INSERT INTO app.company_setting (
       company_id, setting_key, value, effective_from
     ) VALUES ($1, $2, $3, $4)
     RETURNING id, setting_key, value, effective_from, effective_to`,
    [companyId, key, JSON.stringify(value), effectiveDate]
  );

  const row = res.rows[0];
  return {
    id: row.id,
    setting_key: row.setting_key as AllowedSettingKey,
    value: row.value,
    effective_from: row.effective_from.toISOString(),
    effective_to: row.effective_to ? row.effective_to.toISOString() : null,
  };
}
