import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';

// 기본값. 운영자 설정 token_cost.ai_execute 가 있으면 그 값
export const AI_TOKENS_PER_CALL = 10;

export async function getAiTokenCost(client: PoolClient): Promise<number> {
  const res = await client.query(`SELECT app.platform_setting_get('token_cost.ai_execute') AS v`);
  const v = res.rows[0]?.v;
  if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 1000) {
    return v;
  }
  return AI_TOKENS_PER_CALL;
}

export async function lockAndAssertTokens(client: PoolClient, companyId: string): Promise<number> {
  // ponytail: 회사 단위 잠금이 AI 응답(최대 15초) 동안 유지돼 같은 회사 AI 호출은 줄을 선다. 동시 처리량이 문제되면 token_hold 선점 방식으로 바꾼다.
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('ai_token:' || $1::text, 0))`, [companyId]);
  const cost = await getAiTokenCost(client);
  const tokenRes = await client.query(
    `SELECT
       COALESCE((SELECT SUM(amount) FROM app.token_ledger WHERE company_id = $1 AND cancelled_at IS NULL), 0)
       - COALESCE((SELECT SUM(amount) FROM app.token_hold WHERE company_id = $1 AND status = 'HELD' AND cancelled_at IS NULL), 0) AS balance`,
    [companyId]
  );
  if (Number(tokenRes.rows[0]?.balance ?? 0) < cost) {
    throw new HttpError(402, 'INSUFFICIENT_TOKENS', 'AI 토큰 잔액이 부족합니다');
  }
  return cost;
}

export async function debitAiTokens(
  client: PoolClient,
  companyId: string,
  memberId: string,
  interactionId: string,
  cost: number
): Promise<void> {
  await client.query(
    `INSERT INTO app.token_ledger (company_id, created_by, event_type, amount, source_type, source_id, idempotency_key) VALUES ($1, $2, 'AI_USAGE', $3, 'ai_interaction', $4, $5) ON CONFLICT (company_id, idempotency_key) DO NOTHING`,
    [companyId, memberId, -cost, interactionId, 'ai_interaction:' + interactionId]
  );
}
