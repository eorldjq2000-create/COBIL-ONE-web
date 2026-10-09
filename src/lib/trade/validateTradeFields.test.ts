import { describe, it, expect } from 'vitest';
import { validateTradeFields } from './validateTradeFields';

describe('validateTradeFields', () => {
  it('handles evidence check: whitespace/case insensitive match, missing evidence, missing value', () => {
    // 1. Evidence has value with case and space differences -> OK
    const res1 = validateTradeFields('BL', {
      bl_number: { value: 'HDMU1234567', evidence_text: 'B/L No: hdmu 1234567 onboard' },
    });
    expect(res1.bl_number.status).toBe('OK');

    // 2. Missing evidence -> UNCERTAIN
    const res2 = validateTradeFields('BL', {
      bl_number: { value: 'HDMU1234567', evidence_text: '' },
    });
    expect(res2.bl_number.status).toBe('UNCERTAIN');
    expect(res2.bl_number.reason).toBe('MISSING_EVIDENCE');

    // 3. Evidence does not contain value -> UNCERTAIN
    const res3 = validateTradeFields('BL', {
      bl_number: { value: 'HDMU1234567', evidence_text: 'B/L No: OTHER999999' },
    });
    expect(res3.bl_number.status).toBe('UNCERTAIN');
    expect(res3.bl_number.reason).toBe('VALUE_NOT_IN_EVIDENCE');
  });

  it('marks required fields as FAILED_CHECK if omitted or empty', () => {
    const res = validateTradeFields('BL', {
      bl_number: { value: 'HDMU1234567', evidence_text: 'HDMU1234567' },
    });
    // Missing required fields (e.g. shipper, consignee, port_of_loading, etc.)
    expect(res.shipper.status).toBe('FAILED_CHECK');
    expect(res.consignee.status).toBe('FAILED_CHECK');
    expect(res.port_of_loading.status).toBe('FAILED_CHECK');
  });

  it('applies field trust: 0.94 -> UNCERTAIN, 0.96 -> OK', () => {
    const fields = {
      bl_number: { value: 'HDMU1234567', evidence_text: 'HDMU1234567' },
      vessel: { value: 'EVER GIVEN', evidence_text: 'Vessel: EVER GIVEN' },
    };

    // Trust map: bl_number = 0.94 (< 0.95 -> UNCERTAIN), vessel = 0.96 (>= 0.95 -> OK)
    const trust = {
      bl_number: 0.94,
      vessel: 0.96,
    };

    const res = validateTradeFields('BL', fields, { trust });
    expect(res.bl_number.status).toBe('UNCERTAIN');
    expect(res.bl_number.reason).toBe('LOW_FIELD_TRUST');
    expect(res.vessel.status).toBe('OK');
  });

  it('validates container numbers array in BL', () => {
    // Valid container number
    const resValid = validateTradeFields('BL', {
      container_numbers: { value: ['CSQU3054383'], evidence_text: 'Container: CSQU 305438 3' },
    });
    expect(resValid.container_numbers.status).toBe('OK');
    expect(resValid.container_numbers.normalized).toEqual(['CSQU3054383']);

    // Invalid container check digit
    const resInvalid = validateTradeFields('BL', {
      container_numbers: { value: ['CSQU3054384'], evidence_text: 'CSQU3054384' },
    });
    expect(resInvalid.container_numbers.status).toBe('FAILED_CHECK');
  });

  it('detects issue_date after on_board_date', () => {
    const res = validateTradeFields('BL', {
      issue_date: { value: '2026-10-15', evidence_text: '2026-10-15' },
      on_board_date: { value: '2026-10-09', evidence_text: '2026-10-09' },
    });
    expect(res.issue_date.status).toBe('FAILED_CHECK');
    expect(res.issue_date.reason).toBe('ISSUE_DATE_AFTER_ON_BOARD_DATE');
  });

  it('validates invoice amounts against lines', () => {
    const res = validateTradeFields('INVOICE', {
      currency: { value: 'USD', evidence_text: 'USD' },
      total_amount: { value: '150.00', evidence_text: '150.00' },
      lines: {
        value: [{ amount: '50.00' }, { amount: '100.00' }],
        evidence_text: 'lines evidence',
      },
    });
    expect(res.total_amount.status).toBe('OK');
    expect(res.total_amount.normalized).toBe(150);
  });
});
