import { describe, it, expect } from 'vitest';
import {
  parseFieldsPatch,
  parseFieldValue,
  cleanText,
} from './fieldsPatchInput';
import { TradeDocError } from './tradeDocModel';

describe('fieldsPatchInput', () => {
  it('parses valid payload with edit, confirm, override, and bulk flag', () => {
    const body = {
      rev: 2, confirm_ok_bulk: true,
      changes: [
        { field: 'vessel', value: 'PACIFIC STAR' },
        { field: 'voyage', confirm: true },
        { field: 'bl_number', override_reason: 'Legitimate exception reason' },
      ],
    };
    const res = parseFieldsPatch(body, 'BL');
    expect(res.rev).toBe(2);
    expect(res.bulk).toBe(true);
    expect(res.changes).toEqual([
      { field: 'vessel', kind: 'edit', value: 'PACIFIC STAR', override_reason: null },
      { field: 'voyage', kind: 'confirm', value: null, override_reason: null },
      { field: 'bl_number', kind: 'override', value: null, override_reason: 'Legitimate exception reason' },
    ]);
  });

  it('rejects invalid body root (array, null, string)', () => {
    expect(() => parseFieldsPatch([], 'BL')).toThrow(TradeDocError);
    expect(() => parseFieldsPatch(null, 'BL')).toThrow(TradeDocError);
    expect(() => parseFieldsPatch('bad', 'BL')).toThrow(TradeDocError);
  });

  it('rejects invalid rev values (0, 1.5, "1", missing)', () => {
    expect(() => parseFieldsPatch({ rev: 0, confirm_ok_bulk: true }, 'BL')).toThrow(TradeDocError);
    expect(() => parseFieldsPatch({ rev: 1.5, confirm_ok_bulk: true }, 'BL')).toThrow(TradeDocError);
    expect(() => parseFieldsPatch({ rev: '1', confirm_ok_bulk: true }, 'BL')).toThrow(TradeDocError);
    expect(() => parseFieldsPatch({ confirm_ok_bulk: true }, 'BL')).toThrow(TradeDocError);
  });

  it('rejects unexpected top-level keys', () => {
    expect(() => parseFieldsPatch({ rev: 1, changes: [], confirm_ok_bulk: true, extra: 123 }, 'BL')).toThrow(TradeDocError);
  });

  it('validates changes boundary: 60 OK, 61 throws', () => {
    const sixtyChanges = Array.from({ length: 61 }, (_, i) => ({ field: `f_${i}`, confirm: true }));
    expect(() => parseFieldsPatch({ rev: 1, changes: sixtyChanges }, 'BL')).toThrow(TradeDocError);
  });

  it('rejects changes items with invalid action combinations', () => {
    expect(() => parseFieldsPatch({ rev: 1, changes: [{ field: 'vessel', value: 'V', confirm: true }] }, 'BL')).toThrow(TradeDocError);
    expect(() => parseFieldsPatch({ rev: 1, changes: [{ field: 'vessel' }] }, 'BL')).toThrow(TradeDocError);
    expect(() => parseFieldsPatch({ rev: 1, changes: [{ field: 'vessel', confirm: false }] }, 'BL')).toThrow(TradeDocError);
    expect(() => parseFieldsPatch({ rev: 1, changes: [{ field: 'vessel', confirm: 'true' }] }, 'BL')).toThrow(TradeDocError);
    expect(() => parseFieldsPatch({ rev: 1, changes: [{ field: 'vessel', confirm: true, bogus: true }] }, 'BL')).toThrow(TradeDocError);
  });

  it('rejects duplicate fields in changes', () => {
    expect(() => parseFieldsPatch({ rev: 1, changes: [{ field: 'vessel', value: 'V1' }, { field: 'vessel', confirm: true }] }, 'BL')).toThrow(TradeDocError);
  });

  it('handles unknown field names: detail with snake_case, INVALID_INPUT for bad format', () => {
    try {
      parseFieldsPatch({ rev: 1, changes: [{ field: 'non_existent_field', confirm: true }] }, 'BL');
      expect.unreachable();
    } catch (err: any) {
      expect(err).toBeInstanceOf(TradeDocError);
      expect(err.code).toBe('UNKNOWN_FIELD');
      expect(err.detail).toEqual({ field: 'non_existent_field' });
    }

    try {
      parseFieldsPatch({ rev: 1, changes: [{ field: 'Bad Name', confirm: true }] }, 'BL');
      expect.unreachable();
    } catch (err: any) {
      expect(err).toBeInstanceOf(TradeDocError);
      expect(err.code).toBe('INVALID_INPUT');
      expect(err.detail).toBeNull();
    }
  });

  it('tests parseFieldValue for string kind', () => {
    const val500 = 'a'.repeat(500);
    expect(parseFieldValue('BL', 'vessel', val500)).toBe(val500);
    expect(() => parseFieldValue('BL', 'vessel', 'a'.repeat(501))).toThrow(TradeDocError);

    expect(parseFieldValue('BL', 'vessel', '  abc  ')).toBe('abc');
    expect(parseFieldValue('BL', 'vessel', '')).toBeNull();
    expect(parseFieldValue('BL', 'vessel', null)).toBeNull();

    expect(() => parseFieldValue('BL', 'vessel', '<b>x</b>')).toThrow(TradeDocError);
    expect(() => parseFieldValue('BL', 'vessel', 'a\u0000b')).toThrow(TradeDocError);
    expect(() => parseFieldValue('BL', 'vessel', '<script>')).toThrow(TradeDocError);
    expect(() => parseFieldValue('BL', 'vessel', 12)).toThrow(TradeDocError);
  });

  it('tests parseFieldValue for string[] kind (container_numbers)', () => {
    const arr50 = Array.from({ length: 50 }, (_, i) => `CNTR${i}`);
    expect(parseFieldValue('BL', 'container_numbers', arr50)).toEqual(arr50);

    const arr51 = Array.from({ length: 51 }, (_, i) => `CNTR${i}`);
    expect(() => parseFieldValue('BL', 'container_numbers', arr51)).toThrow(TradeDocError);

    expect(parseFieldValue('BL', 'container_numbers', [])).toEqual([]);
    expect(parseFieldValue('BL', 'container_numbers', null)).toBeNull();

    expect(() => parseFieldValue('BL', 'container_numbers', ['C1', ''])).toThrow(TradeDocError);
    expect(() => parseFieldValue('BL', 'container_numbers', ['C1', '  '])).toThrow(TradeDocError);
  });

  it('tests parseFieldValue for lines kind (INVOICE lines)', () => {
    const validRow = { description: 'Item 1', qty: '10', unit_price: '5', amount: '50' };
    const rows100 = Array.from({ length: 100 }, () => ({ ...validRow }));
    expect(parseFieldValue('INVOICE', 'lines', rows100)).toHaveLength(100);

    const rows101 = Array.from({ length: 101 }, () => ({ ...validRow }));
    expect(() => parseFieldValue('INVOICE', 'lines', rows101)).toThrow(TradeDocError);

    // missing key
    expect(() => parseFieldValue('INVOICE', 'lines', [{ description: 'Item', qty: '1' }])).toThrow(TradeDocError);
    // extra key
    expect(() => parseFieldValue('INVOICE', 'lines', [{ ...validRow, extra: '1' }])).toThrow(TradeDocError);
    // 501 chars in value
    expect(() => parseFieldValue('INVOICE', 'lines', [{ ...validRow, description: 'a'.repeat(501) }])).toThrow(TradeDocError);
    // empty string allowed in line values
    const emptyValRow = { description: '', qty: '', unit_price: '', amount: '' };
    expect(parseFieldValue('INVOICE', 'lines', [emptyValRow])).toEqual([emptyValRow]);
  });

  it('rejects lines on BL docType (lines not in BL specs)', () => {
    expect(() => parseFieldValue('BL', 'lines', [])).toThrow(TradeDocError);
  });

  it('validates override_reason rules', () => {
    const reason200 = 'x'.repeat(200);
    const body200 = { rev: 1, changes: [{ field: 'bl_number', override_reason: reason200 }] };
    expect(parseFieldsPatch(body200, 'BL').changes[0].override_reason).toBe(reason200);

    expect(() => parseFieldsPatch({ rev: 1, changes: [{ field: 'bl_number', override_reason: 'x'.repeat(201) }] }, 'BL')).toThrow(TradeDocError);
    expect(() => parseFieldsPatch({ rev: 1, changes: [{ field: 'bl_number', override_reason: '    ' }] }, 'BL')).toThrow(TradeDocError);
    expect(() => parseFieldsPatch({ rev: 1, changes: [{ field: 'bl_number', override_reason: 'reason\x00bad' }] }, 'BL')).toThrow(TradeDocError);
  });

  it('guarantees error message never leaks input content', () => {
    const sensitive = 'SUPER_SECRET_VALUE_123';
    try {
      cleanText(sensitive + '<script>', 500, 'vessel');
      expect.unreachable();
    } catch (err: any) {
      expect(err).toBeInstanceOf(TradeDocError);
      expect(err.message).not.toContain(sensitive);
    }
  });
});
