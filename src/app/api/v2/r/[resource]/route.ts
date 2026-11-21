import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse, HttpError } from '@/server/http/errors';
import { getResource } from '@/server/resources';
import { buildList, buildInsert } from '@/server/resources/sql';
import { toResponseRow, toResponseRows } from '@/server/resources/redact';
import { todayKst } from '@/server/time/kstDate';
import { nextDocumentNo } from '@/server/db/documentNo';
import { recordAccessIfPersonal } from '@/server/audit/recordAccess';

const RESOURCE_NAME_REGEX = /^[a-z][a-z0-9-]{1,60}$/;

export async function GET(
  req: Request,
  context: { params: Promise<{ resource: string }> }
) {
  const params = await context.params;
  const resource = params?.resource;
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

  return defineRoute({
    method: 'GET',
    action: 'read',
    readOnly: true,
    requireMfa: Boolean(def.requireMfa),
    resourceType: def.resourceType,
    handler: async (ctx) => {
      const url = new URL(ctx.req.url);
      const allowedKeys = new Set([
        'offset',
        'limit',
        'include_cancelled',
        ...(def.filters || []),
      ]);
      for (const key of url.searchParams.keys()) {
        if (!allowedKeys.has(key)) {
          throw new HttpError(
            400,
            'FILTER_NOT_ALLOWED',
            `허용되지 않은 필터입니다: ${key}`
          );
        }
      }

      const rawOffset = url.searchParams.get('offset');
      const offset = rawOffset !== null ? Number(rawOffset) : 0;
      if (!Number.isSafeInteger(offset) || offset < 0) {
        throw new HttpError(
          400,
          'BAD_REQUEST',
          'offset은 0 이상의 정수여야 합니다'
        );
      }

      const rawLimit = url.searchParams.get('limit');
      const limit = rawLimit !== null ? Number(rawLimit) : 50;
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200) {
        throw new HttpError(
          400,
          'BAD_REQUEST',
          'limit은 1 이상 200 이하의 정수여야 합니다'
        );
      }

      const includeCancelled =
        url.searchParams.get('include_cancelled') === 'true';

      const filters: Record<string, string> = {};
      for (const filterKey of def.filters || []) {
        const val = url.searchParams.get(filterKey);
        if (val !== null) {
          filters[filterKey] = val;
        }
      }

      const { text, values } = buildList(def, filters, offset, limit, {
        includeCancelled,
      });
      const res = await ctx.client.query(text, values);
      await recordAccessIfPersonal(
        ctx.client,
        def.table,
        def.resourceType,
        'LIST',
        null
      );
      return {
        rows: toResponseRows(def, res.rows),
        offset,
        limit,
      };
    },
  })(req, context);
}

export async function POST(
  req: Request,
  context: { params: Promise<{ resource: string }> }
) {
  const params = await context.params;
  const resource = params?.resource;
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
  if (def.createBlocked) {
    return formatErrorResponse(405, 'CREATE_NOT_ALLOWED', def.createBlocked);
  }

  return defineRoute({
    method: 'POST',
    action: 'create',
    resourceType: def.resourceType,
    requireMfa: Boolean(def.requireMfa),
    schema: def.createSchema,
    successStatus: 201,
    handler: async (ctx) => {
      let data: Record<string, any> = { ...ctx.input };
      if (def.beforeInsert) {
        data = await def.beforeInsert(data);
      }
      if (def.selfMemberColumn) {
        data[def.selfMemberColumn] = ctx.memberId;
      }
      if (def.documentType) {
        const docDate =
          def.docDateColumn && data[def.docDateColumn]
            ? data[def.docDateColumn]
            : todayKst();
        data.document_no = await nextDocumentNo(
          ctx.client,
          def.documentType as any,
          null,
          docDate
        );
      }
      const statusCol = def.statusColumn || 'status';
      if (def.initialStatus && data[statusCol] === undefined) {
        data[statusCol] = def.initialStatus;
      }

      const cols = Object.keys(data);
      const { text } = buildInsert(def, cols);
      const values = [
        ctx.memberId,
        ctx.branchId,
        ...cols.map((c) => data[c]),
      ];
      const res = await ctx.client.query(text, values);
      return toResponseRow(def, res.rows[0]);
    },
  })(req, context);
}
