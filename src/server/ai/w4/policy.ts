import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import type { AiPolicy } from './types';

export async function getEffectiveAiPolicy(
  client: PoolClient,
  companyId: string
): Promise<AiPolicy | null> {
  const res = await client.query(
    `SELECT
       id, company_id, version_no, opted_in, save_prompt,
       allowed_purposes, allowed_models, training_allowed,
       interaction_retention_days, valid_from, valid_to
     FROM app.ai_policy
     WHERE company_id = $1
       AND cancelled_at IS NULL
     ORDER BY version_no DESC, created_at DESC
     LIMIT 1`,
    [companyId]
  );
  if (res.rows.length === 0) return null;
  return res.rows[0] as AiPolicy;
}

export function assertAiExecutionAllowed(
  policy: AiPolicy | null,
  purpose: string,
  model: string
): void {
  if (!policy || !policy.opted_in) {
    throw new HttpError(403, 'AI_OPT_OUT', 'AI 서비스 사용 동의가 필요합니다');
  }

  const now = Date.now();
  if (policy.valid_to) {
    const validToMs = new Date(policy.valid_to).getTime();
    if (validToMs <= now) {
      throw new HttpError(403, 'AI_POLICY_EXPIRED', 'AI 서비스 이용 동의가 만료되었습니다');
    }
  }

  if (policy.valid_from) {
    const validFromMs = new Date(policy.valid_from).getTime();
    if (validFromMs > now) {
      throw new HttpError(403, 'AI_POLICY_NOT_YET_VALID', 'AI 정책의 유효 기간 이전입니다');
    }
  }

  if (policy.training_allowed !== false) {
    throw new HttpError(403, 'AI_TRAINING_FORBIDDEN', 'AI 학습 허용 정책은 금지되어 있습니다');
  }

  if (policy.allowed_purposes && policy.allowed_purposes.length > 0) {
    if (!policy.allowed_purposes.includes(purpose)) {
      throw new HttpError(403, 'AI_PURPOSE_NOT_ALLOWED', `허용되지 않은 AI 이용 목적입니다: ${purpose}`);
    }
  }

  if (policy.allowed_models && policy.allowed_models.length > 0) {
    if (!policy.allowed_models.includes(model)) {
      throw new HttpError(403, 'AI_MODEL_NOT_ALLOWED', `허용되지 않은 AI 모델입니다: ${model}`);
    }
  }
}

export async function upsertAiPolicy(
  client: PoolClient,
  companyId: string,
  data: Partial<AiPolicy> & { version_no: number }
): Promise<AiPolicy> {
  if ((data as any).training_allowed === true) {
    throw new HttpError(400, 'BAD_REQUEST', 'training_allowed=false 규격을 준수해야 합니다');
  }

  const res = await client.query(
    `INSERT INTO app.ai_policy (
       company_id, version_no, opted_in, save_prompt,
       allowed_purposes, allowed_models, training_allowed,
       interaction_retention_days, valid_from, valid_to
     ) VALUES (
       $1, $2, coalesce($3, false), coalesce($4, false),
       coalesce($5, ARRAY[]::text[]), coalesce($6, ARRAY[]::text[]), false,
       coalesce($7, 30), coalesce($8, clock_timestamp()), $9
     )
     ON CONFLICT (company_id, version_no) DO UPDATE SET
       opted_in = excluded.opted_in,
       save_prompt = excluded.save_prompt,
       allowed_purposes = excluded.allowed_purposes,
       allowed_models = excluded.allowed_models,
       interaction_retention_days = excluded.interaction_retention_days,
       valid_to = excluded.valid_to,
       updated_at = clock_timestamp()
     RETURNING *`,
    [
      companyId,
      data.version_no,
      data.opted_in,
      data.save_prompt,
      data.allowed_purposes,
      data.allowed_models,
      data.interaction_retention_days,
      data.valid_from,
      data.valid_to,
    ]
  );
  return res.rows[0] as AiPolicy;
}
