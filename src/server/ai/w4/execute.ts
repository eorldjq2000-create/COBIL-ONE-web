import type { PoolClient } from 'pg';
import { safeFetch } from '@/server/outbound';
import { HttpError } from '@/server/http/errors';
import type { ExecuteAiInput, ExecuteAiOutput } from './types';
import { getEffectiveAiPolicy, assertAiExecutionAllowed } from './policy';
import { redactPrompt, containsProhibitedRawPii } from './redact';
import { recordAiUsage } from './usage';
import { lockAndAssertTokens, debitAiTokens } from './tokens';

function sanitizeOutput(text: string): string {
  return text.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
}

export async function executeAi(
  client: PoolClient,
  companyId: string,
  memberId: string,
  input: ExecuteAiInput,
  idempotencyKey: string,
  options?: { endpointUrl?: string; branchId?: string | null }
): Promise<ExecuteAiOutput> {
  const policy = await getEffectiveAiPolicy(client, companyId);
  assertAiExecutionAllowed(policy, input.purpose, input.model);

  if (containsProhibitedRawPii(input.prompt)) {
    throw new HttpError(
      400,
      'PROHIBITED_PII_IN_PROMPT',
      '주민등록번호 또는 계좌번호가 포함되어 외부 전송이 차단되었습니다'
    );
  }

  const { sanitizedPrompt, redactionSummary } = redactPrompt(input.prompt);

  const tokenCost = await lockAndAssertTokens(client, companyId);

  const insertInteraction = await client.query(
    `INSERT INTO app.ai_interaction (
       company_id, policy_id, purpose, model,
       redaction_summary, status, occurred_at
     ) VALUES (
       $1, $2, $3, $4, $5, 'REDACTED', clock_timestamp()
     ) RETURNING id`,
    [
      companyId,
      policy!.id,
      input.purpose,
      input.model,
      JSON.stringify(redactionSummary),
    ]
  );
  const interactionId = insertInteraction.rows[0].id;

  const endpoint =
    options?.endpointUrl ||
    process.env.AI_GATEWAY_URL ||
    'http://127.0.0.1:8080/v1/chat/completions';

  let rawResponseBody = '';
  let responseData: any = null;

  try {
    const res = await safeFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: input.model,
        messages: [{ role: 'user', content: sanitizedPrompt }],
      }),
      timeoutMs: 15000,
    });

    if (!res.ok) {
      throw new HttpError(res.status, 'AI_GATEWAY_ERROR', 'AI 게이트웨이 요청에 실패했습니다');
    }

    rawResponseBody = await res.text();
    try {
      responseData = JSON.parse(rawResponseBody);
    } catch {
      responseData = { text: rawResponseBody };
    }
  } catch (err: any) {
    await client.query(
      `UPDATE app.ai_interaction SET status = 'FAILED', updated_at = clock_timestamp() WHERE id = $1`,
      [interactionId]
    );
    throw err;
  }

  const rawContent =
    responseData?.choices?.[0]?.message?.content ||
    responseData?.text ||
    responseData?.content ||
    '';
  const cleanContent = sanitizeOutput(rawContent);

  const inputTokens = Number(responseData?.usage?.input ?? responseData?.usage?.prompt_tokens ?? 0);
  const outputTokens = Number(responseData?.usage?.output ?? responseData?.usage?.completion_tokens ?? 0);
  const costKrw = Math.round((inputTokens * 0.1) + (outputTokens * 0.2));

  await client.query(
    `UPDATE app.ai_interaction SET status = 'COMPLETED', updated_at = clock_timestamp() WHERE id = $1`,
    [interactionId]
  );

  await debitAiTokens(client, companyId, memberId, interactionId, tokenCost);

  await recordAiUsage(client, companyId, {
    interactionId,
    model: input.model,
    inputTokens,
    outputTokens,
    costKrw,
    idempotencyKey,
  });

  return {
    interaction_id: interactionId,
    model: input.model,
    content: cleanContent,
    status: 'COMPLETED',
    usage: {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      cost_krw: costKrw,
    },
  };
}
