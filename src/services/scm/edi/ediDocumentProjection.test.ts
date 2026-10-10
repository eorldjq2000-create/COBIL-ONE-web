import { describe, it, expect } from 'vitest';
import { projectEdiDocument } from './ediDocumentProjection';

describe('projectEdiDocument', () => {
  it('projects all extended fields with correct mapping', () => {
    const raw = {
      id: 'DOC_856_001',
      partner_id: 'P_001',
      client_id: 'C_001',
      direction: 'OUT',
      doc_type: '856',
      status: 'SENT',
      po_number: 'PO123',
      control_no: { isa: '000000001' },
      parsed: { lines: [] },
      errors: null,
      resent_variants: ['VAR_1'],
      source: 'MANUAL',
      branch_uid: 'BR_01',
      raw_expires_at: 1000,
      raw_purged_at: 2000,
      created_at: 100,
      created_by: 'U_1',
      updated_at: 200,
      reject_reason: 'TEST_REJECT',
      attempts: 3,
      last_error: { code: 'RELAY_SEND_FAILED', message: 'Sensitive internal error message' },
      shipment_id: 'SHIP_01',
      shipment_no: 'SN-001',
      sales_order_id: 'SO_01',
      sent_at: 300,
      sent_via: 'SFTP',
      mock: true,
      exported_at: 400,
      raw_purge_type: 'MANUAL',
      mock_receipt: { sha256: 'abc' },
      lease_until: 9999,
      secret: 'forbidden_secret',
    };

    const projected = projectEdiDocument(raw);

    expect(projected.doc_id).toBe('DOC_856_001');
    expect(projected.partner_id).toBe('P_001');
    expect(projected.client_id).toBe('C_001');
    expect(projected.direction).toBe('OUT');
    expect(projected.doc_type).toBe('856');
    expect(projected.status).toBe('SENT');
    expect(projected.po_number).toBe('PO123');
    expect(projected.control_no).toEqual({ isa: '000000001' });
    expect(projected.parsed).toEqual({ lines: [] });
    expect(projected.errors).toBeNull();
    expect(projected.resent_variants).toEqual(['VAR_1']);
    expect(projected.source).toBe('MANUAL');
    expect(projected.branch_uid).toBe('BR_01');
    expect(projected.raw_expires_at).toBe(1000);
    expect(projected.raw_purged_at).toBe(2000);
    expect(projected.created_at).toBe(100);
    expect(projected.created_by).toBe('U_1');
    expect(projected.updated_at).toBe(200);
    expect(projected.reject_reason).toBe('TEST_REJECT');
    expect(projected.attempts).toBe(3);
    expect(projected.last_error_code).toBe('RELAY_SEND_FAILED');
    expect(projected.shipment_id).toBe('SHIP_01');
    expect(projected.shipment_no).toBe('SN-001');
    expect(projected.sales_order_id).toBe('SO_01');
    expect(projected.sent_at).toBe(300);
    expect(projected.sent_via).toBe('SFTP');
    expect(projected.mock).toBe(true);
    expect(projected.exported_at).toBe(400);
    expect(projected.raw_purge_type).toBe('MANUAL');

    // Sensitive / unallowed fields should not be exposed
    expect((projected as any).last_error).toBeUndefined();
    expect((projected as any).message).toBeUndefined();
    expect((projected as any).mock_receipt).toBeUndefined();
    expect((projected as any).lease_until).toBeUndefined();
    expect((projected as any).secret).toBeUndefined();
  });

  it('handles null and missing fields without returning any undefined', () => {
    const rawEmpty = {};
    const projected = projectEdiDocument(rawEmpty);

    expect(projected.doc_id).toBeNull();
    expect(projected.partner_id).toBeNull();
    expect(projected.client_id).toBeNull();
    expect(projected.direction).toBeNull();
    expect(projected.doc_type).toBeNull();
    expect(projected.status).toBeNull();
    expect(projected.po_number).toBeNull();
    expect(projected.control_no).toBeNull();
    expect(projected.parsed).toBeNull();
    expect(projected.errors).toBeNull();
    expect(projected.resent_variants).toEqual([]);
    expect(projected.source).toBeNull();
    expect(projected.branch_uid).toBeNull();
    expect(projected.raw_expires_at).toBeNull();
    expect(projected.raw_purged_at).toBeNull();
    expect(projected.created_at).toBeNull();
    expect(projected.created_by).toBeNull();
    expect(projected.updated_at).toBeNull();
    expect(projected.reject_reason).toBeNull();
    expect(projected.attempts).toBe(0);
    expect(projected.last_error_code).toBeNull();
    expect(projected.shipment_id).toBeNull();
    expect(projected.shipment_no).toBeNull();
    expect(projected.sales_order_id).toBeNull();
    expect(projected.sent_at).toBeNull();
    expect(projected.sent_via).toBeNull();
    expect(projected.mock).toBe(false);
    expect(projected.exported_at).toBeNull();
    expect(projected.raw_purge_type).toBeNull();

    // Verify 0 undefined fields
    const undefinedKeys = Object.entries(projected)
      .filter(([, v]) => v === undefined)
      .map(([k]) => k);
    expect(undefinedKeys).toHaveLength(0);
  });
});
