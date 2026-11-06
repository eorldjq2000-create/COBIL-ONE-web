import type { RouteContext } from '../http/types';
import { HttpError } from '../http/errors';
import type { ResourceDef } from '../resources';
import { quoteIdent } from '../resources/sql';
import type { RegisteredDocument } from './types';
import {
  documentResponse, lockHeader, readLines, updateHeader, type VersionInput,
} from './shared';

export async function confirmDocument(
  ctx: RouteContext<VersionInput>, def: RegisteredDocument, resource: ResourceDef, id: string
) {
  const current = await lockHeader(ctx, def, resource, id);
  const lines = await readLines(ctx, def, id);
  if (lines.length < def.minLines || lines.length > def.maxLines) {
    throw new HttpError(409, 'LINE_COUNT_INVALID', '확정에 필요한 행 수가 올바르지 않습니다');
  }
  if (def.totals?.length) {
    const sums = def.totals.map((total) =>
      `COALESCE(SUM(${quoteIdent(total.lineColumn)}), 0)::text AS ${quoteIdent(total.headerColumn)}`
    );
    const result = await ctx.client.query(
      `SELECT ${sums.join(', ')} FROM app.${quoteIdent(def.lineTable)}
       WHERE ${quoteIdent(def.lineFk)} = $1 AND "company_id" = $2 AND "cancelled_at" IS NULL`,
      [id, ctx.companyId]
    );
    for (const total of def.totals) {
      const headerTotal = String(current[total.headerColumn]);
      const lineTotal = String(result.rows[0][total.headerColumn]);
      if (!/^-?\d+$/.test(headerTotal) || !/^-?\d+$/.test(lineTotal) ||
          BigInt(headerTotal).toString() !== BigInt(lineTotal).toString()) {
        throw new HttpError(409, 'TOTAL_MISMATCH', '머리글 금액과 행 합계가 일치하지 않습니다');
      }
    }
  }
  const header = await updateHeader(ctx, resource, id, {
    [resource.statusColumn ?? 'status']: def.confirmTo,
  });
  return documentResponse(def, resource, header, lines);
}
