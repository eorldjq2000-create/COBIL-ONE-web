import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';

// 기본값. 운영자 설정 token_cost.ai_execute 가 있으면 그 값
export const AI_TOKENS_PER_CALL = 10;
export const FEATURE_TOKEN_DEFAULTS = { ai_execute: AI_TOKENS_PER_CALL, ocr_business_card: 10 } as const;
export type TokenFeature = keyof typeof FEATURE_TOKEN_DEFAULTS;

export async function getFeatureTokenCost(client: PoolClient, feature: TokenFeature): Promise<number> {
  const res = await client.query(`SELECT app.platform_setting_get($1) AS v`, ['token_cost.' + feature]);
  const v = res.rows[0]?.v;
  if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 1000) {
    return v;
  }
  return FEATURE_TOKEN_DEFAULTS[feature];
}

export async function lockAndAssertFeatureTokens(
  client: PoolClient,
  companyId: string,
  feature: TokenFeature
): Promise<number> {
  // ponytail: 회사 단위 잠금이 AI/OCR 응답 동안 유지돼 같은 회사 호출은 줄을 선다. 동시 처리량이 문제되면 token_hold 선점 방식으로 바꾼다.
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('ai_token:' || $1::text, 0))`, [companyId]);
  const cost = await getFeatureTokenCost(client, feature);
  const tokenRes = await client.query(
    `SELECT
       COALESCE((SELECT SUM(amount) FROM app.token_ledger WHERE company_id = $1 AND cancelled_at IS NULL), 0)
       - COALESCE((SELECT SUM(amount) FROM app.token_hold WHERE company_id = $1 AND status = 'HELD' AND cancelled_at IS NULL), 0) AS balance`,
    [companyId]
  );
  if (Number(tokenRes.rows[0]?.balance ?? 0) < cost) {
    const message = feature === 'ai_execute' ? 'AI 토큰 잔액이 부족합니다' : '토큰 잔액이 부족합니다';
    throw new HttpError(402, 'INSUFFICIENT_TOKENS', message);
  }
  return cost;
}

export async function debitFeatureTokens(
  client: PoolClient,
  p: {
    companyId: string;
    memberId: string;
    eventType: string;
    sourceType: string;
    sourceId: string;
    idempotencyKey: string;
    cost: number;
  }
): Promise<void> {
  await client.query(
    `INSERT INTO app.token_ledger (company_id, created_by, event_type, amount, source_type, source_id, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (company_id, idempotency_key) DO NOTHING`,
    [p.companyId, p.memberId, p.eventType, -p.cost, p.sourceType, p.sourceId, p.idempotencyKey]
  );
}

export async function getAiTokenCost(client: PoolClient): Promise<number> {
  return getFeatureTokenCost(client, 'ai_execute');
}

export async function lockAndAssertTokens(client: PoolClient, companyId: string): Promise<number> {
  return lockAndAssertFeatureTokens(client, companyId, 'ai_execute');
}

export async function debitAiTokens(
  client: PoolClient,
  companyId: string,
  memberId: string,
  interactionId: string,
  cost: number
): Promise<void> {
  return debitFeatureTokens(client, {
    companyId,
    memberId,
    eventType: 'AI_USAGE',
    sourceType: 'ai_interaction',
    sourceId: interactionId,
    idempotencyKey: 'ai_interaction:' + interactionId,
    cost,
  });
}
