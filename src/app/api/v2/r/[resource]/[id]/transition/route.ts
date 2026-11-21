import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse, HttpError } from '@/server/http/errors';
import { getResource } from '@/server/resources';
import { buildTransition, quoteIdent } from '@/server/resources/sql';
import { toResponseRow } from '@/server/resources/redact';

const RESOURCE_NAME_REGEX = /^[a-z][a-z0-9-]{1,60}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const APPROVE_STATUSES = [
  'APPROVED',
  'POSTED',
  'ISSUED',
  'FINALIZED',
  'CLOSED',
];

const TransitionSchema = z
  .object({
    from: z.string().min(1),
    to: z.string().min(1),
  })
  .strict();

export async function POST(
  req: Request,
  context: { params: Promise<{ resource: string; id: string }> }
) {
  const params = await context.params;
  const { resource, id } = params || {};
  if (!resource || !RESOURCE_NAME_REGEX.test(resource)) {
    return formatErrorResponse(
      404,
      'RESOURCE_NOT_FOUND',
      '등록되지 않은 자원입니다'
    );
  }
  const def = getResource(resource);
  if (!def) {
    return formatErrorResponse(
      404,
      'RESOURCE_NOT_FOUND',
      '등록되지 않은 자원입니다'
    );
  }
  if (def.readOnly) {
    return formatErrorResponse(
      405,
      'READ_ONLY_RESOURCE',
      '읽기 전용 자원입니다'
    );
  }
  if (!id || !UUID_REGEX.test(id)) {
    return formatErrorResponse(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  }

  const body = await req
    .clone()
    .json()
    .catch(() => ({}));
  const action =
    body?.to && APPROVE_STATUSES.includes(body.to) ? 'approve' : 'update';

  return defineRoute({
    method: 'POST',
    action,
    resourceType: def.resourceType,
    requireMfa: Boolean(def.requireMfa),
    schema: TransitionSchema,
    successStatus: 200,
    beforeTx: def.beforeTransitionTx ? (c) => def.beforeTransitionTx!(c, id) : undefined,
    handler: async (ctx) => {
      const transitions = def.transitions || {};
      const allowedNext = transitions[ctx.input.from];
      if (!allowedNext || !allowedNext.includes(ctx.input.to)) {
        throw new HttpError(
          400,
          'TRANSITION_NOT_ALLOWED',
          '허용되지 않는 상태 전이입니다'
        );
      }

      const { text } = buildTransition(def);
      const values = [ctx.input.to, ctx.memberId, id, ctx.input.from];
      const res = await ctx.client.query(text, values);
      if (res.rows.length === 0) {
        const statusCol = def.statusColumn || 'status';
        const checkRes = await ctx.client.query(
          `SELECT id, ${quoteIdent(statusCol)} FROM app.${quoteIdent(
            def.table
          )} WHERE "id" = $1`,
          [id]
        );
        if (checkRes.rows.length === 0) {
          throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
        }
        throw new HttpError(
          409,
          'INVALID_STATE',
          '현재 상태와 일치하지 않습니다'
        );
      }
      if (def.afterTransition) {
        await def.afterTransition(ctx, res.rows[0], ctx.input.from, ctx.input.to);
      }
      return toResponseRow(def, res.rows[0]);
    },
  })(req, context);
}
