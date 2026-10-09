import { describe, it, expect } from 'vitest';
import fieldTrustJson from './fieldTrust.json';
import { validateTradeFields } from './validateTradeFields';
import { normalizeTradeDate, validateDateSequence } from './tradeDates';
import { parseWeightKg, validateInvoiceAmount } from './tradeAmounts';
import { guardExtractResponse } from './extractResponseGuard';

describe('review2.test.ts — Attempt 2 Adversarial Review Tests', () => {
  const today = '2026-10-10';

  it('1. imports actual fieldTrust.json and verifies every single field starts as UNCERTAIN (accuracy 0)', () => {
    const fieldsBL: Record<string, { value: unknown; evidence_text: string }> = {
      bl_number: { value: 'HDMU1234567', evidence_text: 'HDMU1234567' },
      shipper: { value: 'ACME CORP', evidence_text: 'ACME CORP' },
      consignee: { value: 'GLOBAL BUYER', evidence_text: 'GLOBAL BUYER' },
      vessel: { value: 'EVER GIVEN', evidence_text: 'EVER GIVEN' },
      port_of_loading: { value: 'KRPUS', evidence_text: 'KRPUS' },
      port_of_discharge: { value: 'USLAX', evidence_text: 'USLAX' },
      on_board_date: { value: '2026-10-09', evidence_text: '2026-10-09' },
      container_numbers: { value: ['CSQU3054383'], evidence_text: 'CSQU3054383' },
      packages_total: { value: '100', evidence_text: '100' },
      gross_weight_kg: { value: '1000 KGS', evidence_text: '1000 KGS' },
    };

    const res = validateTradeFields('BL', fieldsBL, { today, trust: fieldTrustJson });
    for (const [key, fieldRes] of Object.entries(res)) {
      expect(fieldRes.status, `field ${key} must be UNCERTAIN with initial fieldTrust.json`).toBe('UNCERTAIN');
    }
  });

  it('2. treats missing trust or unlisted fields as accuracy 0 (UNCERTAIN)', () => {
    const fields = {
      vessel: { value: 'EVER GIVEN', evidence_text: 'EVER GIVEN' },
    };
    const resNoTrust = validateTradeFields('BL', fields, { today, trust: {} });
    expect(resNoTrust.vessel.status).toBe('UNCERTAIN');
    expect(resNoTrust.vessel.reason).toBe('LOW_FIELD_TRUST');
  });

  it('3. rejects empty or whitespace-only values (UNCERTAIN for non-required, FAILED_CHECK MISSING for required)', () => {
    const resBL = validateTradeFields('BL', {
      bl_number: { value: '   ', evidence_text: 'B/L' },
      notify_party: { value: '', evidence_text: 'Notify' },
    }, { today, trust: { bl_number: 1, notify_party: 1 } });

    expect(resBL.bl_number.status).toBe('FAILED_CHECK');
    expect(resBL.bl_number.reason).toBe('MISSING');
    expect(resBL.notify_party.status).toBe('UNCERTAIN');
  });

  it('4. checks token boundaries for evidence inclusion: "1" vs "120 CTNS" fails, "120" passes', () => {
    const resFail = validateTradeFields('PACKING', {
      packages_total: { value: '1', evidence_text: '120 CTNS' },
    }, { today, trust: { packages_total: 1 } });
    expect(resFail.packages_total.status).toBe('UNCERTAIN');
    expect(resFail.packages_total.reason).toBe('VALUE_NOT_IN_EVIDENCE');

    const resPass = validateTradeFields('PACKING', {
      packages_total: { value: '120', evidence_text: '120 CTNS' },
    }, { today, trust: { packages_total: 1 } });
    expect(resPass.packages_total.status).toBe('OK');
  });

  it('5. validates date sequence: issue 2026-10-01, on_board 2026-10-05 is FAILED_CHECK, reverse is OK', () => {
    // issue < on_board -> FAILED_CHECK
    expect(validateDateSequence('2026-10-01', '2026-10-05', { today })).toBe(false);
    const resSeqFail = validateTradeFields('BL', {
      issue_date: { value: '2026-10-01', evidence_text: '2026-10-01' },
      on_board_date: { value: '2026-10-05', evidence_text: '2026-10-05' },
    }, { today, trust: { issue_date: 1, on_board_date: 1 } });
    expect(resSeqFail.issue_date.status).toBe('FAILED_CHECK');

    // issue >= on_board -> OK
    expect(validateDateSequence('2026-10-05', '2026-10-01', { today })).toBe(true);
    const resSeqOk = validateTradeFields('BL', {
      issue_date: { value: '2026-10-05', evidence_text: '2026-10-05' },
      on_board_date: { value: '2026-10-01', evidence_text: '2026-10-01' },
    }, { today, trust: { issue_date: 1, on_board_date: 1 } });
    expect(resSeqOk.issue_date.status).toBe('OK');
  });

  it('6. validates future date limits: today+31 is OK, today+32 is FAILED_CHECK', () => {
    // today = 2026-10-10 -> +31 days = 2026-11-10 (OK), +32 days = 2026-11-11 (FAIL)
    const res31 = normalizeTradeDate('2026-11-10', { today });
    expect(res31.status).toBe('OK');

    const res32 = normalizeTradeDate('2026-11-11', { today });
    expect(res32.status).toBe('FAILED_CHECK');
    expect(res32.reason).toBe('EXCEEDS_31_DAYS_FUTURE');
  });

  it('7. marks non-whitelisted units and European comma formats as UNCERTAIN', () => {
    expect(parseWeightKg('20 MT').status).toBe('UNCERTAIN');
    expect(parseWeightKg('5 TONS').status).toBe('UNCERTAIN');
    expect(parseWeightKg('500 G').status).toBe('UNCERTAIN');
    expect(parseWeightKg('12.345,6 KGS').status).toBe('UNCERTAIN');
  });

  it('8. rejects empty or zero invoice total amount as FAILED_CHECK', () => {
    expect(validateInvoiceAmount('USD', '').status).toBe('FAILED_CHECK');
    expect(validateInvoiceAmount('USD', '   ').status).toBe('FAILED_CHECK');
    expect(validateInvoiceAmount('USD', '0').status).toBe('FAILED_CHECK');
    expect(validateInvoiceAmount('USD', '0.00').status).toBe('FAILED_CHECK');
  });

  it('9. rejects payloads exceeding 256KB (260KB string or object) with FAILED', () => {
    const koreanStr = '한'.repeat(90 * 1024); // 90KB * 3 bytes = 270KB
    expect(guardExtractResponse(koreanStr, { allowedFields: ['bl_number'] }).ok).toBe(false);

    const bigObj = { fields: { bl_number: { value: 'a'.repeat(260 * 1024) } } };
    expect(guardExtractResponse(bigObj, { allowedFields: ['bl_number'] }).ok).toBe(false);
  });

  it('10. handles deeply nested brackets "[" without throwing exceptions', () => {
    const deeplyNested = '['.repeat(100000);
    const res = guardExtractResponse(deeplyNested, { allowedFields: ['bl_number'] });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toBe('EXTRACT_FAILED');
  });


  it('11. rejects nesting depth 5 with FAILED (max allowed depth <= 4)', () => {
    let deep: any = { value: 'val' };
    for (let i = 0; i < 4; i++) deep = { child: deep };
    const res = guardExtractResponse({ fields: { item: deep } }, { allowedFields: ['item'] });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('DEPTH_LIMIT_EXCEEDED');
  });

  it('12. rejects unknown keys outside schema with FAILED', () => {
    const raw = { fields: { bl_number: { value: 'HDMU123' }, evil_key: { value: 'bad' } } };
    const res = guardExtractResponse(raw, { allowedFields: ['bl_number'] });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('UNKNOWN_KEY_evil_key');
  });

  it('13. rejects values longer than 500 characters with FAILED', () => {
    const raw = { fields: { bl_number: { value: 'X'.repeat(501) } } };
    const res = guardExtractResponse(raw, { allowedFields: ['bl_number'] });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('VALUE_TOO_LONG');
  });

  it('14. sanitizes unclosed HTML tags so that no "<" remains', () => {
    const raw = {
      fields: {
        shipper: {
          value: '<img src=x onerror=alert(1)',
          evidence_text: 'Shipper: <img src=x onerror=alert(1)',
        },
      },
    };
    const res = guardExtractResponse(raw, { allowedFields: ['shipper'] });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.fields.shipper.value).not.toContain('<');
      expect(res.data.fields.shipper.evidence_text).not.toContain('<');
    }
  });
});
