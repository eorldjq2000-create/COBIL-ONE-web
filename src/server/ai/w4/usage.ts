import type { PoolClient } from 'pg';
import type { AiUsageSummary } from './types';

export interface UsageRecordInput {
  interactionId?: string | null;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costKrw: number;
  idempotencyKey: string;
}

export async function recordAiUsage(
  client: PoolClient,
  companyId: string,
  input: UsageRecordInput
): Promise<any> {
  const res = await client.query(
    `INSERT INTO app.ai_usage_ledger (
       company_id, interaction_id, model, input_tokens, output_tokens,
       cost_krw, occurred_at, idempotency_key
     ) VALUES (
       $1, $2, $3, $4, $5, $6, clock_timestamp(), $7
     )
     ON CONFLICT (company_id, idempotency_key) DO NOTHING
     RETURNING *`,
    [
      companyId,
      input.interactionId ?? null,
      input.model,
      input.inputTokens,
      input.outputTokens,
      input.costKrw,
      input.idempotencyKey,
    ]
  );

  if (res.rows.length > 0) {
    return res.rows[0];
  }

  const existing = await client.query(
    `SELECT * FROM app.ai_usage_ledger WHERE company_id = $1 AND idempotency_key = $2`,
    [companyId, input.idempotencyKey]
  );
  return existing.rows[0];
}

export async function getAiUsageSummary(
  client: PoolClient,
  companyId: string,
  startDate?: string | null,
  endDate?: string | null,
  model?: string | null
): Promise<AiUsageSummary> {
  const conditions = ['company_id = $1', 'cancelled_at IS NULL'];
  const params: any[] = [companyId];
  let pIdx = 2;

  if (startDate) {
    conditions.push(`occurred_at >= $${pIdx}`);
    params.push(startDate);
    pIdx++;
  }
  if (endDate) {
    conditions.push(`occurred_at <= $${pIdx}`);
    params.push(endDate);
    pIdx++;
  }
  if (model) {
    conditions.push(`model = $${pIdx}`);
    params.push(model);
    pIdx++;
  }

  const whereClause = conditions.join(' AND ');

  const totalRes = await client.query(
    `SELECT
       count(*)::int AS total_requests,
       coalesce(sum(input_tokens), 0)::text AS total_input_tokens,
       coalesce(sum(output_tokens), 0)::text AS total_output_tokens,
       coalesce(sum(cost_krw), 0)::text AS total_cost_krw
     FROM app.ai_usage_ledger
     WHERE ${whereClause}`,
    params
  );

  const modelRes = await client.query(
    `SELECT
       model,
       count(*)::int AS requests,
       coalesce(sum(input_tokens), 0)::text AS input_tokens,
       coalesce(sum(output_tokens), 0)::text AS output_tokens,
       coalesce(sum(cost_krw), 0)::text AS cost_krw
     FROM app.ai_usage_ledger
     WHERE ${whereClause}
     GROUP BY model`,
    params
  );

  const byModel: AiUsageSummary['by_model'] = {};
  for (const row of modelRes.rows) {
    byModel[row.model] = {
      requests: row.requests,
      input_tokens: row.input_tokens,
      output_tokens: row.output_tokens,
      cost_krw: row.cost_krw,
    };
  }

  const totals = totalRes.rows[0] || {
    total_requests: 0,
    total_input_tokens: '0',
    total_output_tokens: '0',
    total_cost_krw: '0',
  };

  return {
    total_requests: totals.total_requests,
    total_input_tokens: totals.total_input_tokens,
    total_output_tokens: totals.total_output_tokens,
    total_cost_krw: totals.total_cost_krw,
    by_model: byModel,
  };
}
