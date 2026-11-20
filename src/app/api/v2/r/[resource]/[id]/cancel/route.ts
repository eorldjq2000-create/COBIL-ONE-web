import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse, HttpError } from '@/server/http/errors';
import { getResource } from '@/server/resources';
import { buildCancel, quoteIdent } from '@/server/resources/sql';
import { toResponseRow } from '@/server/resources/redact';

const RESOURCE_NAME_REGEX = /^[a-z][a-z0-9-]{1,60}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CancelSchema = z
  .object({
    reason: z.string().trim().min(1).max(500),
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
  if (!def.cancellable) {
    return formatErrorResponse(
      405,
      'METHOD_NOT_ALLOWED',
      '취소할 수 없는 자원입니다'
    );
  }
  if (!id || !UUID_REGEX.test(id)) {
    return formatErrorResponse(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  }

  return defineRoute({
    method: 'POST',
    action: 'cancel',
    resourceType: def.resourceType,
    requireMfa: Boolean(def.requireMfa),
    schema: CancelSchema,
    successStatus: 200,
    handler: async (ctx) => {
      if (def.selfMemberColumn) {
        const ownerRes = await ctx.client.query(
          `SELECT ${quoteIdent(def.selfMemberColumn)} AS owner FROM app.${quoteIdent(def.table)} WHERE "id" = $1`,
          [id]
        );
        if (ownerRes.rows.length > 0 && ownerRes.rows[0].owner !== ctx.memberId) {
          throw new HttpError(403, 'NOT_OWNER', '본인이 만든 항목만 취소할 수 있습니다');
        }
      }
      if (def.beforeCancel) await def.beforeCancel(ctx, id);
      const { text } = buildCancel(def);
      const values: unknown[] = [ctx.memberId, ctx.input.reason, id];
      if (def.cancelStatuses?.length) values.push([...def.cancelStatuses]);
      const res = await ctx.client.query(text, values);
      if (res.rows.length === 0) {
        const checkRes = await ctx.client.query(
          `SELECT id, cancelled_at FROM app.${quoteIdent(
            def.table
          )} WHERE "id" = $1`,
          [id]
        );
        if (checkRes.rows.length === 0) {
          throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
        }
        if (checkRes.rows[0].cancelled_at !== null) {
          throw new HttpError(
            409,
            'ALREADY_CANCELLED',
            '이미 취소된 자원입니다'
          );
        }
        throw new HttpError(409, 'CONFLICT', '취소할 수 없는 상태입니다');
      }
      return toResponseRow(def, res.rows[0]);
    },
  })(req, context);
}
