import { describe, expect, it } from 'vitest';
import { evaluateSupplierCreditRisk } from './supplierCreditGuard';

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
