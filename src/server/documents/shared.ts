import { z } from 'zod';
import type { RouteContext } from '../http/types';
import { HttpError } from '../http/errors';
import { getAllResources, getResource, type ResourceDef } from '../resources';
import { buildUpdate, quoteIdent } from '../resources/sql';
import { toResponseRow } from '../resources/redact';
import { getDocument, type RegisteredDocument } from './index';

export type Row = Record<string, any>;
export type VersionInput = { row_version: number };
export const versionSchema = z.object({
  row_version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
}).strict();

export function resolveDocument(name: string) {
  const document = getDocument(name);
  const header = document && getResource(document.header);
  return document && header ? { document, header } : null;
}

export function validDocumentId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export function linesSchema(def: RegisteredDocument) {
  return z.array(def.lineSchema).min(def.minLines).max(def.maxLines);
}

export async function lockHeader(
  ctx: RouteContext<VersionInput>, def: RegisteredDocument, resource: ResourceDef, id: string
): Promise<Row> {
  const result = await ctx.client.query(
    `SELECT * FROM app.${quoteIdent(resource.table)}
     WHERE "id" = $1 AND "company_id" = $2 FOR UPDATE`,
    [id, ctx.companyId]
  );
  const row = result.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', '문서를 찾을 수 없습니다');
  if (row.cancelled_at || row[resource.statusColumn ?? 'status'] !== def.editableStatus) {
    throw new HttpError(409, 'NOT_EDITABLE', '편집 가능한 문서 상태가 아닙니다');
  }
  if (String(row.row_version) !== String(ctx.input.row_version)) {
    throw new HttpError(409, 'VERSION_CONFLICT', '버전이 일치하지 않습니다');
  }
  return row;
}

export async function updateHeader(
  ctx: RouteContext<VersionInput>, resource: ResourceDef, id: string, changes: Row = {}
): Promise<Row> {
  const columns = Object.keys(changes);
  const { text } = buildUpdate(resource, columns);
  const result = await ctx.client.query(text, [
    ...columns.map((column) => changes[column]), ctx.memberId, id, ctx.input.row_version,
  ]);
  if (!result.rows[0]) throw new HttpError(409, 'VERSION_CONFLICT', '버전이 일치하지 않습니다');
  return result.rows[0];
}

export async function readLines(ctx: RouteContext, def: RegisteredDocument, id: string): Promise<Row[]> {
  const result = await ctx.client.query(
    `SELECT * FROM app.${quoteIdent(def.lineTable)}
     WHERE ${quoteIdent(def.lineFk)} = $1 AND "company_id" = $2 AND "cancelled_at" IS NULL
     ORDER BY ${quoteIdent(def.lineNoColumn ?? 'id')}`,
    [id, ctx.companyId]
  );
  return result.rows;
}

export function documentResponse(def: RegisteredDocument, resource: ResourceDef, header: Row, lines: Row[]) {
  const hiddenColumns = new Set(resource.hiddenColumns ?? []);
  for (const lineResource of getAllResources().filter((item) => item.table === def.lineTable)) {
    for (const column of lineResource.hiddenColumns ?? []) hiddenColumns.add(column);
  }
  const lineResource = { ...resource, hiddenColumns: [...hiddenColumns] };
  return {
    header: toResponseRow(resource, header),
    lines: lines.map((line) => toResponseRow(lineResource, line)),
  };
}
