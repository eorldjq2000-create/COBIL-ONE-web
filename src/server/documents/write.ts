import type { RouteContext } from '../http/types';
import type { ResourceDef } from '../resources';
import { buildInsert, quoteIdent } from '../resources/sql';
import { nextDocumentNo, type DocumentType } from '../db/documentNo';
import { todayKst } from '../time/kstDate';
import type { RegisteredDocument } from './types';
import { documentResponse, lockHeader, updateHeader, type Row, type VersionInput } from './shared';

export type CreateInput = { header: Row; lines: Row[] };
export type ReplaceInput = VersionInput & { lines: Row[] };

async function insertLines(
  ctx: RouteContext, def: RegisteredDocument, resource: ResourceDef, header: Row, lines: Row[]
): Promise<Row[]> {
  const inserted: Row[] = [];
  for (const [index, line] of lines.entries()) {
    const data: Row = {
      ...line, [def.lineFk]: header.id, tax_unit_id: header.tax_unit_id ?? null,
      ...(def.lineNoColumn ? { [def.lineNoColumn]: index + 1 } : {}),
    };
    const columns = Object.keys(data);
    const { text } = buildInsert({ ...resource, table: def.lineTable }, columns);
    const result = await ctx.client.query(text, [
      ctx.memberId, header.branch_id ?? null, ...columns.map((column) => data[column]),
    ]);
    inserted.push(result.rows[0]);
  }
  return inserted;
}

export async function createDocument(
  ctx: RouteContext<CreateInput>, def: RegisteredDocument, resource: ResourceDef
) {
  let data = { ...ctx.input.header };
  if (resource.beforeInsert) data = await resource.beforeInsert(data);
  if (resource.documentType) {
    const date = resource.docDateColumn && data[resource.docDateColumn]
      ? data[resource.docDateColumn] : todayKst();
    data.document_no = await nextDocumentNo(ctx.client, resource.documentType as DocumentType, null, date);
  }
  // 묶음 생성은 항상 편집 상태로 시작하며 상태는 요청 본문에서 받지 않는다.
  data[resource.statusColumn ?? 'status'] = def.editableStatus;
  const columns = Object.keys(data);
  const { text } = buildInsert(resource, columns);
  const result = await ctx.client.query(text, [
    ctx.memberId, ctx.branchId ?? null, ...columns.map((column) => data[column]),
  ]);
  const header = result.rows[0];
  const lines = await insertLines(ctx, def, resource, header, ctx.input.lines);
  return documentResponse(def, resource, header, lines);
}

export async function replaceDocumentLines(
  ctx: RouteContext<ReplaceInput>, def: RegisteredDocument, resource: ResourceDef, id: string
) {
  const current = await lockHeader(ctx, def, resource, id);
  // 이 DELETE는 잠근 DRAFT 문서의 행만 대상으로 하고, 실패하면 같은 트랜잭션에서 롤백된다.
  await ctx.client.query(
    `DELETE FROM app.${quoteIdent(def.lineTable)} WHERE ${quoteIdent(def.lineFk)} = $1 AND "company_id" = $2`,
    [id, ctx.companyId]
  );
  const lines = await insertLines(ctx, def, resource, current, ctx.input.lines);
  const header = await updateHeader(ctx, resource, id);
  return documentResponse(def, resource, header, lines);
}
