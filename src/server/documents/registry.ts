import { z } from 'zod';
import { getResource } from '../resources';
import { quoteIdent } from '../resources/sql';
import type { DocumentDef, RegisteredDocument } from './types';

const registry = new Map<string, RegisteredDocument>();
const SERVER_COLUMNS = new Set([
  'id', 'company_id', 'branch_id', 'tax_unit_id', 'created_at', 'created_by',
  'updated_at', 'updated_by', 'cancelled_at', 'cancelled_by', 'cancel_reason',
  'row_version', 'document_no', 'status',
]);

export function registerDocuments(defs: DocumentDef[]): void {
  for (const def of defs) {
    if (!/^[a-z][a-z0-9-]{1,60}$/.test(def.name)) {
      throw new Error(`올바르지 않은 문서 이름입니다: ${def.name}`);
    }
    if (registry.has(def.name)) throw new Error(`이미 등록된 문서 이름입니다: ${def.name}`);
    const header = getResource(def.header);
    if (!header) throw new Error(`등록되지 않은 머리글 자원입니다: ${def.header}`);
    [header.table, header.statusColumn ?? 'status', def.lineTable, def.lineFk,
      ...(def.lineNoColumn ? [def.lineNoColumn] : [])].forEach(quoteIdent);
    if (SERVER_COLUMNS.has(def.lineFk) ||
        (def.lineNoColumn && (SERVER_COLUMNS.has(def.lineNoColumn) || def.lineNoColumn === def.lineFk))) {
      throw new Error('부모 FK와 행 번호 열은 서버 공통 열과 달라야 합니다');
    }
    if (!(def.lineSchema instanceof z.ZodObject) ||
        !(def.lineSchema._def.catchall instanceof z.ZodNever)) {
      throw new Error('행 스키마는 strict ZodObject여야 합니다');
    }
    for (const column of Object.keys(def.lineSchema.shape)) {
      quoteIdent(column);
      if (SERVER_COLUMNS.has(column) || column === def.lineFk || column === def.lineNoColumn) {
        throw new Error(`행 스키마에 서버 공급 열을 등록할 수 없습니다: ${column}`);
      }
    }
    const minLines = def.minLines ?? 1;
    const maxLines = def.maxLines ?? 500;
    if (!Number.isSafeInteger(minLines) || !Number.isSafeInteger(maxLines) ||
        minLines < 0 || maxLines < minLines) {
      throw new Error('올바르지 않은 행 수 범위입니다');
    }
    if (!def.editableStatus.trim() || !def.confirmTo.trim() || def.editableStatus === def.confirmTo) {
      throw new Error('편집 상태와 확정 상태는 서로 다른 값이어야 합니다');
    }
    for (const total of def.totals ?? []) {
      quoteIdent(total.headerColumn);
      quoteIdent(total.lineColumn);
      if (total.lineExpr !== 'sum') throw new Error('지원하지 않는 합계 연산입니다');
    }
    registry.set(def.name, { ...def, minLines, maxLines });
  }
}

export function getDocument(name: string): RegisteredDocument | null {
  return registry.get(name) ?? null;
}

export function getAllDocuments(): RegisteredDocument[] {
  return [...registry.values()];
}

export function clearRegistry(): void {
  registry.clear();
}
