import { describe, it, expect } from 'vitest';
import { parseLcCreate, parseLcPatch, assertLcDates, lcRequestHash } from './lcInput';
import { TradeDocError } from './tradeDocModel';

const baseValid = {
  lc_number: 'LC-001', issuing_bank: 'Bank of Seoul', applicant: 'Corp A', beneficiary: 'Corp B',
  port_of_loading: 'Busan', port_of_discharge: 'Los Angeles',
  latest_shipment_date: '2026-11-01', expiry_date: '2026-11-15', amount: '100000.00', currency: 'usd',
};

describe('lcInput', () => {
  it('parses minimal valid input with defaults applied and all fields', () => {
    const res = parseLcCreate(baseValid);
    expect(res.lc_number).toBe('LC-001');
    expect(res.presentation_days).toBe(21);
    expect(res.tolerance_pct).toBe(0);
    expect(res.bank_holidays).toEqual([]);
    expect(res.memo).toBe('');
    expect(res.client_id).toBeNull();
    expect(res.partial_shipment).toBeNull();
    expect(res.max_weight_kg).toBeNull();
    expect(res.currency).toBe('USD');
    expect(res.port_of_loading.locode).toBe('KRPUS');

    const full = parseLcCreate({
      ...baseValid, presentation_days: 15, tolerance_pct: 5, bank_holidays: ['2026-11-05'],
      memo: 'memo test', client_id: 'cli-123', partial_shipment: 'ALLOWED', max_weight_kg: 500,
    });
    expect(full.presentation_days).toBe(15);
    expect(full.tolerance_pct).toBe(5);
    expect(full.partial_shipment).toBe('ALLOWED');
  });

  it('validates lc_number rules and boundaries', () => {
    expect(parseLcCreate({ ...baseValid, lc_number: ' lc-001 ' }).lc_number).toBe('LC-001');
    expect(parseLcCreate({ ...baseValid, lc_number: 'LC/2026/001' }).lc_number).toBe('LC/2026/001');
    expect(parseLcCreate({ ...baseValid, lc_number: 'A'.repeat(34) }).lc_number).toBe('A'.repeat(34));
    expect(parseLcCreate({ ...baseValid, lc_number: 'A'.repeat(35) }).lc_number).toBe('A'.repeat(35));
    for (const bad of ['', '-A', 'A B', '../x', 'LC%2F1', '가나', 123, 'A'.repeat(36)]) {
      expect(() => parseLcCreate({ ...baseValid, lc_number: bad })).toThrow(TradeDocError);
    }
  });

  it('validates port names and aliases', () => {
    expect(parseLcCreate({ ...baseValid, port_of_loading: 'KRPUS' }).port_of_loading.locode).toBe('KRPUS');
    expect(parseLcCreate({ ...baseValid, port_of_loading: 'Nowhere Port' }).port_of_loading.locode).toBeNull();
    for (const bad of ['KRP', '', 'A'.repeat(101)]) {
      expect(() => parseLcCreate({ ...baseValid, port_of_loading: bad })).toThrow(TradeDocError);
    }
  });

  it('validates dates and comparison', () => {
    for (const bad of ['2026-02-30', '2026/10/01', '2026-1-1', 20261001]) {
      expect(() => parseLcCreate({ ...baseValid, latest_shipment_date: bad })).toThrow(TradeDocError);
    }
    expect(() => parseLcCreate({ ...baseValid, latest_shipment_date: '2026-11-20', expiry_date: '2026-11-15' })).toThrow(TradeDocError);
    expect(parseLcCreate({ ...baseValid, latest_shipment_date: '2026-11-15', expiry_date: '2026-11-15' })).toBeDefined();
    expect(() => assertLcDates({ latest_shipment_date: '2026-11-20', expiry_date: '2026-11-15' })).toThrow(TradeDocError);
  });

  it('validates presentation_days and max_weight_kg', () => {
    expect(parseLcCreate({ ...baseValid, presentation_days: 1 }).presentation_days).toBe(1);
    expect(parseLcCreate({ ...baseValid, presentation_days: 60 }).presentation_days).toBe(60);
    for (const bad of [0, 61, 21.5, '21']) {
      expect(() => parseLcCreate({ ...baseValid, presentation_days: bad })).toThrow(TradeDocError);
    }
    expect(parseLcCreate({ ...baseValid, max_weight_kg: 0.001 }).max_weight_kg).toBe(0.001);
    expect(parseLcCreate({ ...baseValid, max_weight_kg: 1e9 }).max_weight_kg).toBe(1e9);
    for (const bad of [0, -1, 1e9 + 1, '5']) {
      expect(() => parseLcCreate({ ...baseValid, max_weight_kg: bad })).toThrow(TradeDocError);
    }
  });

  it('validates amount and currency', () => {
    expect(parseLcCreate({ ...baseValid, amount: '1000' }).amount).toBe('1000');
    expect(parseLcCreate({ ...baseValid, amount: '1000.5' }).amount).toBe('1000.5');
    expect(parseLcCreate({ ...baseValid, amount: '1000.50' }).amount).toBe('1000.50');
    expect(parseLcCreate({ ...baseValid, amount: 1500.5 }).amount).toBe('1500.5');
    for (const bad of ['0', '0.00', '-1', '1,000', '1e3', '100.123', '0123', '1'.repeat(16), '']) {
      expect(() => parseLcCreate({ ...baseValid, amount: bad })).toThrow(TradeDocError);
    }
    expect(parseLcCreate({ ...baseValid, currency: 'usd' }).currency).toBe('USD');
    for (const bad of ['US', 'USDD', 'US$', '12A']) {
      expect(() => parseLcCreate({ ...baseValid, currency: bad })).toThrow(TradeDocError);
    }
  });

  it('validates tolerance_pct, partial_shipment, bank_holidays, memo, client_id', () => {
    expect(parseLcCreate({ ...baseValid, tolerance_pct: 0 }).tolerance_pct).toBe(0);
    expect(parseLcCreate({ ...baseValid, tolerance_pct: 10 }).tolerance_pct).toBe(10);
    expect(parseLcCreate({ ...baseValid, tolerance_pct: 9.99 }).tolerance_pct).toBe(9.99);
    for (const bad of [10.01, 5.555, -0.01, '5']) {
      expect(() => parseLcCreate({ ...baseValid, tolerance_pct: bad })).toThrow(TradeDocError);
    }
    expect(parseLcCreate({ ...baseValid, partial_shipment: 'PROHIBITED' }).partial_shipment).toBe('PROHIBITED');
    for (const bad of ['MAYBE', 'prohibited']) {
      expect(() => parseLcCreate({ ...baseValid, partial_shipment: bad })).toThrow(TradeDocError);
    }
    const holidays = ['2026-12-25', '2026-01-01', '2026-01-01'];
    expect(parseLcCreate({ ...baseValid, bank_holidays: holidays }).bank_holidays).toEqual(['2026-01-01', '2026-12-25']);
    const sixty = Array.from({ length: 60 }, (_, i) => `2026-01-${String(i % 28 + 1).padStart(2, '0')}`);
    expect(parseLcCreate({ ...baseValid, bank_holidays: sixty }).bank_holidays.length).toBeLessThanOrEqual(60);
    expect(() => parseLcCreate({ ...baseValid, bank_holidays: Array.from({ length: 61 }, () => '2026-01-01') })).toThrow(TradeDocError);
    expect(() => parseLcCreate({ ...baseValid, bank_holidays: ['bad-date'] })).toThrow(TradeDocError);

    expect(parseLcCreate({ ...baseValid, client_id: 'cli_01' }).client_id).toBe('cli_01');
    expect(parseLcCreate({ ...baseValid, memo: 'A'.repeat(500) }).memo.length).toBe(500);
    expect(() => parseLcCreate({ ...baseValid, memo: 'A'.repeat(501) })).toThrow(TradeDocError);
    for (const bad of ['<script>', '<b>hello</b>', 'bad\x00char']) {
      expect(() => parseLcCreate({ ...baseValid, issuing_bank: bad })).toThrow(TradeDocError);
    }
  });

  it('handles unknown keys, ignored branch keys, and invalid bodies', () => {
    expect(() => parseLcCreate({ ...baseValid, foo: 'bar' })).toThrow(TradeDocError);
    expect(() => parseLcCreate({ ...baseValid, company_code: 'COMP' })).toThrow(TradeDocError);
    const withBranch = parseLcCreate({ ...baseValid, branch_uid: 'B1', branch_id: 'B2' });
    expect((withBranch as any).branch_uid).toBeUndefined();
    expect((withBranch as any).branch_id).toBeUndefined();
    for (const bad of [[], null, 'str', 123]) {
      expect(() => parseLcCreate(bad)).toThrow(TradeDocError);
    }
  });

  it('validates parseLcPatch properly', () => {
    const patched = parseLcPatch({ rev: 2, amount: '2000' });
    expect(patched.rev).toBe(2);
    expect(patched.patch.amount).toBe('2000');
    expect(() => parseLcPatch({ rev: 1, lc_number: 'LC-NEW' })).toThrow(TradeDocError);
    expect(() => parseLcPatch({ rev: 1 })).toThrow(TradeDocError);
    expect(() => parseLcPatch({ rev: 0, amount: '2000' })).toThrow(TradeDocError);
    expect(() => parseLcPatch({ rev: '1', amount: '2000' })).toThrow(TradeDocError);
    expect(() => parseLcPatch({ rev: 1, issuing_bank: '' })).toThrow(TradeDocError);
  });

  it('verifies lcRequestHash and error redaction', () => {
    const a = parseLcCreate(baseValid);
    const b = parseLcCreate({ ...baseValid });
    expect(lcRequestHash(a)).toBe(lcRequestHash(b));

    const diff = parseLcCreate({ ...baseValid, amount: '100000.01' });
    expect(lcRequestHash(a)).not.toBe(lcRequestHash(diff));

    const lower = parseLcCreate({ ...baseValid, lc_number: 'lc-001' });
    expect(lcRequestHash(a)).toBe(lcRequestHash(lower));

    try {
      parseLcCreate({ ...baseValid, issuing_bank: 'SECRET_PASS_<b>' });
    } catch (err: any) {
      expect(err.message).not.toContain('SECRET_PASS');
      expect(err.detail).toEqual({ field: 'issuing_bank' });
    }
  });
});
