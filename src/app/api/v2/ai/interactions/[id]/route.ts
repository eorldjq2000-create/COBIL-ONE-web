import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { aiFeedbackCreateSchema } from '@/server/ai/w4/schemas';

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  action: 'read',
  resourceType: 'ai_interaction',
  handler: async (ctx) => {
    const { client, companyId, params } = ctx;
    const interactionId = params.id;

    const res = await client.query(
      `SELECT
         id, company_id, policy_id, purpose, model,
         status, redaction_summary, occurred_at, created_at
       FROM app.ai_interaction
       WHERE id = $1 AND company_id = $2 AND cancelled_at IS NULL`,
      [interactionId, companyId]
    );

    if (res.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '상호작용 내역을 찾을 수 없습니다');
    }

    return res.rows[0];
  },
});

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'ai_feedback',
  schema: aiFeedbackCreateSchema.omit({ interaction_id: true }),
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const interactionId = params.id;

    const checkRes = await client.query(
      `SELECT id FROM app.ai_interaction WHERE id = $1 AND company_id = $2 AND cancelled_at IS NULL`,
      [interactionId, companyId]
    );
    if (checkRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '피드백 대상 상호작용이 존재하지 않습니다');
    }

    const ins = await client.query(
      `INSERT INTO app.ai_feedback (
         company_id, interaction_id, member_id, rating, comment
       ) VALUES ($1, $2, $3, $4, $5)
       RETURNING id, interaction_id, member_id, rating, comment, created_at`,
      [companyId, interactionId, memberId, input.rating ?? null, input.comment ?? null]
    );

    return ins.rows[0];
  },
});
