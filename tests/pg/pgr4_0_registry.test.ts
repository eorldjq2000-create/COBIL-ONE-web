import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  clearRegistry, getAllDocuments, getDocument, registerDocuments,
} from '../../src/server/documents/registry';
import { getDocument as getDefaultDocument } from '../../src/server/documents';
import type { DocumentDef } from '../../src/server/documents/types';

const definition: DocumentDef = {
  name: 'test-documents', header: 'items',
  lineTable: 'purchase_order_line', lineFk: 'purchase_order_id',
  lineNoColumn: 'line_no',
  lineSchema: z.object({ item_id: z.string().uuid() }).strict(),
  editableStatus: 'DRAFT', confirmTo: 'ACTIVE',
};

describe('PGR4-0: 문서 등록 계약', () => {
  beforeEach(() => clearRegistry());

  it('등록·조회·기본 행 수와 중복 이름 거부', () => {
    registerDocuments([definition]);
    expect(getDocument(definition.name)).toMatchObject({ minLines: 1, maxLines: 500 });
    expect(getAllDocuments()).toHaveLength(1);
    expect(getDocument('missing')).toBeNull();
    expect(() => registerDocuments([definition])).toThrow(/이미 등록된/);
  });

  it('발주 견본 한 개와 서버 공급 열을 뺀 strict 스키마', () => {
    const sample = getDefaultDocument('purchase-orders');
    expect(sample).toMatchObject({
      header: 'purchase-orders', lineTable: 'purchase_order_line',
      lineFk: 'purchase_order_id', editableStatus: 'DRAFT', confirmTo: 'ISSUED',
      minLines: 1, maxLines: 500,
    });
    expect(getAllDocuments()).toHaveLength(1);
    const row = { item_id: crypto.randomUUID(), quantity: '1', unit_price: '1' };
    expect(sample!.lineSchema.safeParse(row).success).toBe(true);
    expect(sample!.lineSchema.safeParse({ ...row, purchase_order_id: crypto.randomUUID() }).success).toBe(false);
  });

  it.each(['', 'Invalid', 'ab%2Ccd', 'ab_cd', 'ab;drop'])('문서 이름 %s 거부', (name) => {
    expect(() => registerDocuments([{ ...definition, name }])).toThrow();
  });

  it('미등록 머리글·SQL 식별자·잘못된 경계값 거부', () => {
    expect(() => registerDocuments([{ ...definition, header: 'missing' }])).toThrow();
    expect(() => registerDocuments([{ ...definition, lineTable: 'line;delete' }])).toThrow();
    expect(() => registerDocuments([{ ...definition, lineFk: 'parent.id' }])).toThrow();
    expect(() => registerDocuments([{ ...definition, minLines: -1 }])).toThrow();
    expect(() => registerDocuments([{ ...definition, minLines: 3, maxLines: 2 }])).toThrow();
    expect(() => registerDocuments([{ ...definition, maxLines: 1.5 }])).toThrow();
  });

  it.each([
    'id', 'company_id', 'purchase_order_id', 'line_no', 'branch_id', 'tax_unit_id',
    'created_at', 'created_by', 'updated_by', 'row_version', 'cancelled_at',
  ])('행 스키마의 서버 공급 열 %s 등록 거부', (column) => {
    const lineSchema = z.object({ [column]: z.string() }).strict();
    expect(() => registerDocuments([{ ...definition, lineSchema }])).toThrow();
  });

  it('알 수 없는 열을 버리거나 허용하는 스키마는 등록 거부', () => {
    expect(() => registerDocuments([{ ...definition, lineSchema: z.object({}) }])).toThrow();
    expect(() => registerDocuments([{ ...definition, lineSchema: z.object({}).passthrough() }])).toThrow();
  });
});
