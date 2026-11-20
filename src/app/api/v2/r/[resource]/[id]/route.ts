import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse, HttpError } from '@/server/http/errors';
import { getResource } from '@/server/resources';
import { buildGet, buildUpdate, quoteIdent } from '@/server/resources/sql';
import { toResponseRow } from '@/server/resources/redact';
import { recordAccessIfPersonal } from '@/server/audit/recordAccess';

const RESOURCE_NAME_REGEX = /^[a-z][a-z0-9-]{1,60}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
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
  if (!id || !UUID_REGEX.test(id)) {
    return formatErrorResponse(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  }

  return defineRoute({
    method: 'GET',
    action: 'read',
    readOnly: true,
    requireMfa: Boolean(def.requireMfa),
    resourceType: def.resourceType,
    handler: async (ctx) => {
      const { text } = buildGet(def);
      const res = await ctx.client.query(text, [id]);
      if (res.rows.length === 0) {
        throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
      }
      await recordAccessIfPersonal(
        ctx.client,
        def.table,
        def.resourceType,
        'READ',
        id
      );
      return toResponseRow(def, res.rows[0]);
    },
  })(req, context);
}

export async function PATCH(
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
  if (!def.updateSchema) {
    return formatErrorResponse(
      405,
      'METHOD_NOT_ALLOWED',
      '수정할 수 없는 자원입니다'
    );
  }
  if (!id || !UUID_REGEX.test(id)) {
    return formatErrorResponse(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
  }

  const patchSchema = def.updateSchema
    .extend({
      row_version: z.union([z.number().int().positive().max(Number.MAX_SAFE_INTEGER), z.string().regex(/^[1-9]\d{0,14}$/).transform(Number)]),
    })
    .strict();

  return defineRoute({
    method: 'PATCH',
    action: 'update',
    resourceType: def.resourceType,
    requireMfa: Boolean(def.requireMfa),
    schema: patchSchema,
    handler: async (ctx) => {
      const checkRes = await ctx.client.query(
        `SELECT * FROM app.${quoteIdent(def.table)} WHERE "id" = $1`,
        [id]
      );
      if (checkRes.rows.length === 0) {
        throw new HttpError(404, 'NOT_FOUND', '자원을 찾을 수 없습니다');
      }
      const currentRow = checkRes.rows[0];
      if (def.selfMemberColumn && currentRow[def.selfMemberColumn] !== ctx.memberId) {
        throw new HttpError(403, 'NOT_OWNER', '본인이 만든 항목만 바꿀 수 있습니다');
      }

      const editableStatuses =
        def.editableStatuses ?? (def.initialStatus ? [def.initialStatus] : []);
      const statusCol = def.statusColumn || 'status';
      if (
        editableStatuses.length > 0 &&
        !editableStatuses.includes(currentRow[statusCol])
      ) {
        throw new HttpError(
          409,
          'NOT_EDITABLE',
          '수정 가능한 상태가 아닙니다'
        );
      }

      if (Number(currentRow.row_version) !== Number(ctx.input.row_version)) {
        throw new HttpError(
          409,
          'VERSION_CONFLICT',
          '버전이 일치하지 않습니다'
        );
      }

      const cols = Object.keys(ctx.input).filter((k) => k !== 'row_version');
      const { text } = buildUpdate(def, cols);
      const values = [
        ...cols.map((c) => ctx.input[c]),
        ctx.memberId,
        id,
        ctx.input.row_version,
      ];
      const res = await ctx.client.query(text, values);
      if (res.rows.length === 0) {
        throw new HttpError(
          409,
          'VERSION_CONFLICT',
          '버전이 일치하지 않습니다'
        );
      }
      return toResponseRow(def, res.rows[0]);
    },
  })(req, context);
}
