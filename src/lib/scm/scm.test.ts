import { describe, expect, it } from 'vitest';
import { evaluateSupplierCreditRisk } from './supplierCreditGuard';
import { generateEdi856AsnText } from './edi856';

describe('scm/supplierCreditGuard', () => {
  it('blocks orders and triggers critical alarm for closed businesses (폐업자)', () => {
    const res = evaluateSupplierCreditRisk(
      { vendorId: 'V-001', vendorName: 'Acme Corp', bizNo: '123-45-67890', orderAmount: 5000000 },
      { b_stt: '폐업자', valid: true }
    );

    expect(res.isAllowed).toBe(false);
    expect(res.riskLevel).toBe('CRITICAL');
    expect(res.alarmPayload).toBeDefined();
    expect(res.alarmPayload?.b_stt).toBe('폐업자');
    expect(res.statusText).toContain('폐업자');
  });

  it('allows orders with warning alarm for suspended businesses (휴업자)', () => {
    const res = evaluateSupplierCreditRisk(
      { vendorId: 'V-002', vendorName: 'Beta Corp', bizNo: '234-56-78901', orderAmount: 2000000 },
      { b_stt: '휴업자', valid: true }
    );

    expect(res.isAllowed).toBe(false);
    expect(res.riskLevel).toBe('WARNING');
    expect(res.alarmPayload).toBeDefined();
    expect(res.alarmPayload?.riskLevel).toBe('WARNING');
  });

  it('allows normal active businesses (계속사업자) without alarm payload', () => {
    const res = evaluateSupplierCreditRisk(
      { vendorId: 'V-003', vendorName: 'Gamma Corp', bizNo: '345-67-89012', orderAmount: 1000000 },
      { b_stt: '계속사업자', valid: true }
    );

    expect(res.isAllowed).toBe(true);
    expect(res.riskLevel).toBe('SAFE');
    expect(res.alarmPayload).toBeUndefined();
  });
});

describe('scm/edi856', () => {
  it('generates standard ANSI X12 856 ASN EDI transaction text', () => {
    const header = {
      asn_number: 'ASN10001',
      ship_date: '2026-08-18',
      carrier_code: 'CJGLS',
      tracking_number: '6543210987',
      sender_code: 'COBILONE',
      receiver_code: 'HYUNDAI_MOBIS',
    };

    const items = [
      {
        line_number: 1,
        item_code: 'PART-001',
        item_name: 'Engine Valve',
        lot_number: 'LOT-2026-08',
        shipped_qty: 500,
        unit_price: 1500,
      },
    ];

    const edi = generateEdi856AsnText(header, items);

    expect(edi).toContain('ISA*00*');
    expect(edi).toContain('GS*SH*COBILONE*HYUNDAI_MOBIS');
    expect(edi).toContain('ST*856*0001~');
    expect(edi).toContain('BSN*00*ASN10001*20260818');
    expect(edi).toContain('TD5**2*CJGLS****6543210987~');
    expect(edi).toContain('LIN*1*BP*PART-001*LT*LOT-2026-08~');
    expect(edi).toContain('SN1**500*EA~');
    expect(edi).toContain('SE*');
  });
});
