import { describe, expect, it } from 'vitest';
import { toDocView, toListItem } from './tradeDocView';
import { TradeAccess } from './tradeAccess';

describe('tradeDocView', () => {
  const fullAccess: TradeAccess = { sw: true, w: true, v: true };
  const warehouseOnlyAccess: TradeAccess = { sw: false, w: true, v: false };

  const sampleDoc = {
    doc_type: 'BL',
    status: 'EXTRACTED',
    error: { code: 'PDF_CORRUPT', secret_detail: 'INTERNAL_STACK_LEAK' },
    page_count: 2,
    files: [
      {
        upload_key: 'trade-docs/C/D/up/0',
        r2_key: 'trade-docs/C/D/v1/0.pdf',
        mime: 'application/pdf',
        size_bytes: 1234,
        pages: 2,
        sha256: 'deadbeef'.repeat(8),
      },
    ],
    engine: {
      model_version: 'gemini-1.5-pro',
      retried_fields: ['bl_number'],
      retry_provider: 'gemini',
      internal_token_usage: 999,
    },
    fields: {
      bl_number: { value: 'BL-999', status: 'CONFIRMED' },
      issue_date: { value: '2026-10-10', status: 'UNCERTAIN' },
      shipper: { value: 'ACME', status: 'FAILED_CHECK' },
    },
    history: [{ action: 'upload', at: 1000 }],
    shipment_id: 'ship-1',
    lc_id: 'LC-SECRET-999',
    lc_check: { lc_id: 'LC-SECRET-999', counts: { matched: 1, failed: 0 } },
    confirmed_by: 'u-1',
    confirmed_at: 2000,
    void_reason: null,
    branch_uid: 'br-1',
    created_at: 1000,
    created_by: 'u-1',
    updated_at: 2000,
    rev: 1,
    request_hash: 'SECRET_REQ_HASH_123',
    charge_key: 'SECRET_CHARGE_KEY_456',
    lease_until: 5000,
    attempts: 3,
    unknown_evil_key: 'LEAK_VALUE_789',
  };

  it('toDocView: 허용 키만 복사하고 민감 키/내부 키는 객체 및 JSON 출력에 미포함', () => {
    const view = toDocView('doc-1', sampleDoc, fullAccess);
    const jsonStr = JSON.stringify(view);

    expect(view.id).toBe('doc-1');
    expect(view.doc_type).toBe('BL');
    expect(view.status).toBe('EXTRACTED');
    expect(view.error).toEqual({ code: 'PDF_CORRUPT' });
    expect(view.page_count).toBe(2);
    expect(view.files).toEqual([
      { n: 0, mime: 'application/pdf', size_bytes: 1234, pages: 2 },
    ]);
    expect(view.engine).toEqual({
      model_version: 'gemini-1.5-pro',
      retried_fields: ['bl_number'],
      retry_provider: 'gemini',
    });

    const forbiddenStrings = [
      'SECRET_REQ_HASH_123',
      'SECRET_CHARGE_KEY_456',
      'LEAK_VALUE_789',
      'INTERNAL_STACK_LEAK',
      'deadbeef',
      'trade-docs/C/D/up/0',
      'trade-docs/C/D/v1/0.pdf',
    ];
    for (const s of forbiddenStrings) {
      expect(jsonStr).not.toContain(s);
    }

    expect('request_hash' in view).toBe(false);
    expect('charge_key' in view).toBe(false);
    expect('lease_until' in view).toBe(false);
    expect('attempts' in view).toBe(false);
    expect('unknown_evil_key' in view).toBe(false);
  });

  it('canSeeLcFields 가 거짓이면 lc_id, lc_check, lc_summary 키 및 값이 JSON에 전혀 없음', () => {
    const view = toDocView('doc-1', sampleDoc, warehouseOnlyAccess);
    const listItem = toListItem('doc-1', sampleDoc, warehouseOnlyAccess);

    expect('lc_id' in view).toBe(false);
    expect('lc_check' in view).toBe(false);
    expect('lc_summary' in listItem).toBe(false);

    const viewJson = JSON.stringify(view);
    const listJson = JSON.stringify(listItem);

    expect(viewJson).not.toContain('lc_id');
    expect(viewJson).not.toContain('lc_check');
    expect(viewJson).not.toContain('LC-SECRET-999');

    expect(listJson).not.toContain('lc_id');
    expect(listJson).not.toContain('lc_check');
    expect(listJson).not.toContain('lc_summary');
    expect(listJson).not.toContain('LC-SECRET-999');
  });

  it('canSeeLcFields 가 참(V=true)이면 lc_id, lc_check, lc_summary 포함', () => {
    const view = toDocView('doc-1', sampleDoc, fullAccess);
    const listItem = toListItem('doc-1', sampleDoc, fullAccess);

    expect(view.lc_id).toBe('LC-SECRET-999');
    expect(view.lc_check).toEqual(sampleDoc.lc_check);
    expect(listItem.lc_summary).toEqual({
      lc_id: 'LC-SECRET-999',
      counts: { matched: 1, failed: 0 },
    });
  });

  it('error 에 code 외 키가 있어도 code 만 추출', () => {
    const docWithError = {
      ...sampleDoc,
      error: { code: 'DOC_NOT_FOUND', stack: 'trace...', internal: 123 },
    };
    const view = toDocView('doc-1', docWithError, fullAccess);
    expect(view.error).toEqual({ code: 'DOC_NOT_FOUND' });
  });

  it('toListItem: key_value 3종(BL, INVOICE, PACKING) 및 배열/숫자 비문자열 처리', () => {
    const blDoc = {
      doc_type: 'BL',
      fields: { bl_number: { value: 'BL-123' } },
      created_at: 1000,
    };
    expect(toListItem('d-1', blDoc, fullAccess).key_value).toBe('BL-123');

    const invDoc = {
      doc_type: 'INVOICE',
      fields: { invoice_number: { value: 'INV-456' } },
      created_at: 1000,
    };
    expect(toListItem('d-2', invDoc, fullAccess).key_value).toBe('INV-456');

    const packDoc = {
      doc_type: 'PACKING',
      fields: { packing_number: { value: 'PKG-789' } },
      created_at: 1000,
    };
    expect(toListItem('d-3', packDoc, fullAccess).key_value).toBe('PKG-789');

    const nonStringDoc = {
      doc_type: 'BL',
      fields: { bl_number: { value: [1, 2, 3] } },
      created_at: 1000,
    };
    expect(toListItem('d-4', nonStringDoc, fullAccess).key_value).toBe('');

    const numberDoc = {
      doc_type: 'INVOICE',
      fields: { invoice_number: { value: 12345 } },
      created_at: 1000,
    };
    expect(toListItem('d-5', numberDoc, fullAccess).key_value).toBe('');

    const otherDoc = { doc_type: 'AUTO', fields: {}, created_at: 1000 };
    expect(toListItem('d-6', otherDoc, fullAccess).key_value).toBe('');
  });

  it('uncertain_count 계산: UNCERTAIN 또는 FAILED_CHECK 상태인 칸 수', () => {
    const item = toListItem('d-1', sampleDoc, fullAccess);
    expect(item.uncertain_count).toBe(2);

    const zeroDoc = {
      doc_type: 'BL',
      fields: { f1: { status: 'CONFIRMED' }, f2: { status: 'MATCHED' } },
      created_at: 1000,
    };
    expect(toListItem('d-2', zeroDoc, fullAccess).uncertain_count).toBe(0);
  });
});
