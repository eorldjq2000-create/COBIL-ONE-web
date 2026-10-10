import { describe, expect, it } from 'vitest';
import fieldTrust from '../fieldTrust.json';
import { guardExtractResponse } from '../extractResponseGuard';
import {
  allowedFieldNames,
  buildClassifySchema,
  buildExtractSchema,
  buildFlatSchema,
  TRADE_FIELD_SPECS,
} from './tradeFieldSpecs';
import { TradeAdapterError } from './tradeAdapterTypes';

describe('tradeFieldSpecs', () => {
  it('종류별 칸 이름 집합이 fieldTrust.json 의 fields[종류] 키 집합과 정확히 일치해야 한다', () => {
    const docTypes = ['BL', 'INVOICE', 'PACKING'] as const;
    for (const dt of docTypes) {
      const specNames = allowedFieldNames(dt).sort();
      const trustNames = Object.keys(fieldTrust.fields[dt]).sort();
      expect(specNames).toEqual(trustNames);
    }
  });

  it('필수 칸 집합이 설계 3-3 의 요구사항과 일치해야 한다 (BL 10, INVOICE 6, PACKING 2)', () => {
    const requiredBL = TRADE_FIELD_SPECS.BL.filter((s) => s.required).map((s) => s.name).sort();
    const expectedBL = [
      'bl_number',
      'shipper',
      'consignee',
      'vessel',
      'port_of_loading',
      'port_of_discharge',
      'on_board_date',
      'container_numbers',
      'packages_total',
      'gross_weight_kg',
    ].sort();
    expect(requiredBL).toEqual(expectedBL);
    expect(requiredBL).toHaveLength(10);

    const requiredInvoice = TRADE_FIELD_SPECS.INVOICE.filter((s) => s.required).map((s) => s.name).sort();
    const expectedInvoice = [
      'invoice_number',
      'invoice_date',
      'seller',
      'buyer',
      'currency',
      'total_amount',
    ].sort();
    expect(requiredInvoice).toEqual(expectedInvoice);
    expect(requiredInvoice).toHaveLength(6);

    const requiredPacking = TRADE_FIELD_SPECS.PACKING.filter((s) => s.required).map((s) => s.name).sort();
    const expectedPacking = ['packages_total', 'gross_weight_kg'].sort();
    expect(requiredPacking).toEqual(expectedPacking);
    expect(requiredPacking).toHaveLength(2);
  });

  it('buildExtractSchema 루트에 fields 키가 없고 required 에 모든 칸과 page_count 가 포함된다', () => {
    const schema = buildExtractSchema('BL') as any;
    expect(schema.properties.fields).toBeUndefined();
    expect(schema.required).toContain('page_count');
    const blFields = allowedFieldNames('BL');
    for (const f of blFields) {
      expect(schema.required).toContain(f);
      expect(schema.properties[f].required).toEqual(['value', 'evidence_text', 'page']);
      expect(schema.properties[f].properties.evidence_text.maxLength).toBe(120);
    }
  });

  it('guardExtractResponse 와의 맞물림 검증: 평평한 모양 줄 100개 통과, 줄 101개 초과, 래퍼 모양 DEPTH_LIMIT_EXCEEDED', () => {
    const allowed = allowedFieldNames('INVOICE');
    const makeInvoiceResponse = (lineCount: number) => {
      const lines = Array.from({ length: lineCount }, (_, i) => ({
        description: `Item ${i}`,
        qty: '10',
        unit_price: '5',
        amount: '50',
      }));
      return {
        invoice_number: { value: 'INV-001', evidence_text: 'INV-001', page: 1 },
        invoice_date: { value: '2026-10-10', evidence_text: '2026-10-10', page: 1 },
        seller: { value: 'Alpha', evidence_text: 'Alpha', page: 1 },
        buyer: { value: 'Beta', evidence_text: 'Beta', page: 1 },
        currency: { value: 'USD', evidence_text: 'USD', page: 1 },
        total_amount: { value: '500', evidence_text: '500', page: 1 },
        lines: { value: lines, evidence_text: 'Lines', page: 1 },
        page_count: 1,
      };
    };

    const res100 = guardExtractResponse(JSON.stringify(makeInvoiceResponse(100)), { allowedFields: allowed });
    expect(res100.ok).toBe(true);

    const res101 = guardExtractResponse(JSON.stringify(makeInvoiceResponse(101)), { allowedFields: allowed });
    expect(res101.ok).toBe(false);
    if (!res101.ok) {
      expect(res101.reason).toBe('LINES_LIMIT_EXCEEDED');
    }

    const wrappedResponse = {
      fields: {
        lines: {
          value: [{ description: 'Item 0', qty: '1', unit_price: '1', amount: '1' }],
        },
      },
    };
    const resWrapped = guardExtractResponse(JSON.stringify(wrappedResponse), { allowedFields: allowed });
    expect(resWrapped.ok).toBe(false);
    if (!resWrapped.ok) {
      expect(resWrapped.reason).toBe('DEPTH_LIMIT_EXCEEDED');
    }
  });

  it('buildFlatSchema 입력 검증: 없는 이름, 빈 배열, 중복 이름 시 RETRY_FAILED 예외 발생', () => {
    expect(() => buildFlatSchema('BL', [])).toThrow(TradeAdapterError);
    expect(() => buildFlatSchema('BL', ['not_exist_field'])).toThrow(TradeAdapterError);
    expect(() => buildFlatSchema('BL', ['bl_number', 'bl_number'])).toThrow(TradeAdapterError);

    try {
      buildFlatSchema('BL', []);
    } catch (err) {
      expect((err as TradeAdapterError).code).toBe('RETRY_FAILED');
    }

    const normal = buildFlatSchema('BL', ['bl_number', 'vessel']) as any;
    expect(normal.type).toBe('object');
    expect(normal.additionalProperties).toBe(false);
    expect(normal.required).toEqual(['bl_number', 'vessel']);
    expect(Object.keys(normal.properties)).toEqual(['bl_number', 'vessel']);
  });

  it('buildClassifySchema 검증', () => {
    const schema = buildClassifySchema() as any;
    expect(schema.type).toBe('object');
    expect(schema.required).toEqual(['doc_type']);
    expect(schema.properties.doc_type.enum).toEqual(['BL', 'INVOICE', 'PACKING', 'UNKNOWN']);
  });
});
