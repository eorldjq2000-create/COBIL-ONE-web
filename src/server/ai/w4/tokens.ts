import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';

// 호출당 10토큰: 레거시 AI_ADVANCED 기준. 단가는 사장님 결정 대기(토큰 가격 결정 G).
export const AI_TOKENS_PER_CALL = 10;

export async function lockAndAssertTokens(client: PoolClient, companyId: string): Promise<void> {
  // ponytail: 회사 단위 잠금이 AI 응답(최대 15초) 동안 유지돼 같은 회사 AI 호출은 줄을 선다. 동시 처리량이 문제되면 token_hold 선점 방식으로 바꾼다.
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('ai_token:' || $1::text, 0))`, [companyId]);
  const tokenRes = await client.query(
    `SELECT
       COALESCE((SELECT SUM(amount) FROM app.token_ledger WHERE company_id = $1 AND cancelled_at IS NULL), 0)
       - COALESCE((SELECT SUM(amount) FROM app.token_hold WHERE company_id = $1 AND status = 'HELD' AND cancelled_at IS NULL), 0) AS balance`,
    [companyId]
  );
  if (Number(tokenRes.rows[0]?.balance ?? 0) < AI_TOKENS_PER_CALL) {
    throw new HttpError(402, 'INSUFFICIENT_TOKENS', 'AI 토큰 잔액이 부족합니다');
  }
}

export async function debitAiTokens(
  client: PoolClient,
  companyId: string,
  memberId: string,
  interactionId: string
): Promise<void> {
  await client.query(
    `INSERT INTO app.token_ledger (company_id, created_by, event_type, amount, source_type, source_id, idempotency_key) VALUES ($1, $2, 'AI_USAGE', $3, 'ai_interaction', $4, $5) ON CONFLICT (company_id, idempotency_key) DO NOTHING`,
    [companyId, memberId, -AI_TOKENS_PER_CALL, interactionId, 'ai_interaction:' + interactionId]
  );
}
