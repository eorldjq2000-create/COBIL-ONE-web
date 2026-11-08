import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  normalizeRrn,
  formatMasked,
  checkRrn,
  canSubmit,
  buildFileBody,
  serverErrorsToRows,
  parseFilename,
} from './rrnEntry.logic';

describe('rrnEntry.logic pure functions', () => {
  it('validates synthetic RRN with correct checksum', () => {
    // 900101-1234568: Checksum calculation yields check digit 8
    const validSynthetic = '9001011234568';
    const res = checkRrn(validSynthetic);
    expect(res.ok).toBe(true);
    expect(res.level).toBeNull();
    expect(res.code).toBeNull();
  });

  it('returns warning when checksum does not match', () => {
    // Checksum mismatch (last digit 0 instead of 8)
    const mismatch = '9001011234560';
    const res = checkRrn(mismatch);
    expect(res.ok).toBe(true);
    expect(res.level).toBe('warning');
    expect(res.code).toBe('CHECKSUM_MISMATCH');
    expect(res.message).toBe('2020년 10월 이후 발급 번호면 정상일 수 있음');
  });

  it('rejects 12-digit and 14-digit strings', () => {
    expect(checkRrn('900101123456').level).toBe('error');
    expect(checkRrn('900101123456').code).toBe('INVALID_LENGTH');

    expect(checkRrn('90010112345678').level).toBe('error');
    expect(checkRrn('90010112345678').code).toBe('INVALID_LENGTH');
  });

  it('rejects non-numeric characters', () => {
    expect(checkRrn('900101123456a').level).toBe('error');
    expect(checkRrn('900101123456a').code).toBe('INVALID_LENGTH');
  });

  it('rejects invalid birth date such as February 30', () => {
    const res = checkRrn('9002301234567');
    expect(res.ok).toBe(false);
    expect(res.level).toBe('error');
    expect(res.code).toBe('INVALID_BIRTHDATE');
  });

  it('rejects future birth dates', () => {
    // 2099-01-01 (gender 3 -> century 2000)
    const futureRrn = '9901013234567';
    const res = checkRrn(futureRrn);
    expect(res.ok).toBe(false);
    expect(res.level).toBe('error');
    expect(res.code).toBe('FUTURE_DATE');
  });

  it('handles foreigner century digits 5 to 8 correctly', () => {
    // 5 & 6 -> 1900s
    expect(checkRrn('9001015234567').code).not.toBe('INVALID_GENDER_DIGIT');
    expect(checkRrn('9001016234567').code).not.toBe('INVALID_GENDER_DIGIT');

    // 7 & 8 -> 2000s (born 2005)
    expect(checkRrn('0501017234567').code).not.toBe('INVALID_GENDER_DIGIT');
    expect(checkRrn('0501018234567').code).not.toBe('INVALID_GENDER_DIGIT');

    // 0 & 9 are invalid gender digits in modern registration
    expect(checkRrn('9001010234567').code).toBe('INVALID_GENDER_DIGIT');
    expect(checkRrn('9001019234567').code).toBe('INVALID_GENDER_DIGIT');
  });

  it('canSubmit returns true only when all non-excluded rows have valid/warning RRNs', () => {
    const rows = [
      { uid: 'u1', excluded: false },
      { uid: 'u2', excluded: true },
      { uid: 'u3', excluded: false },
    ];
    const values = {
      u1: '9001011234568',
      u3: '9001011234560', // warning is allowed
    };
    expect(canSubmit(rows, values)).toBe(true);

    // Missing an active row
    expect(canSubmit(rows, { u1: '9001011234568' })).toBe(false);

    // An active row has error
    expect(canSubmit(rows, { ...values, u1: '123' })).toBe(false);
  });

  it('buildFileBody constructs clean payload without omitted targets', () => {
    const rows = [
      { uid: 'u1', excluded: false },
      { uid: 'u2', excluded: true },
    ];
    const values = {
      u1: '900101-1234568',
      u2: '900101-1234569',
      u3: '900101-1234560',
    };
    const body = buildFileBody(values, rows);
    expect(body.rrn).toEqual({
      u1: '9001011234568',
    });
  });

  it('serverErrorsToRows strips values and formats row/field info (값 0)', () => {
    const serverErrors = [
      { uid: 'u2', field: '주민등록번호', code: 'INVALID_FORMAT', value: '900101-1234568' },
    ];
    const lines = [
      { uid: 'u1', excluded: false },
      { uid: 'u2', excluded: false },
    ];
    const rowErrors = serverErrorsToRows(serverErrors, lines);
    expect(rowErrors.length).toBe(1);
    expect(rowErrors[0].row).toBe(2);
    expect(rowErrors[0].field).toBe('주민등록번호');
    expect(rowErrors[0].code).toBe('INVALID_FORMAT');
    expect((rowErrors[0] as unknown as { value?: unknown }).value).toBeUndefined();
  });

  it('parseFilename correctly handles RFC 5987 and fallback', () => {
    expect(parseFilename("attachment; filename*=UTF-8''%EC%8B%A0%EA%B3%A0%ED%8C%8C%EC%9D%BC.xlsx")).toBe('신고파일.xlsx');
    expect(parseFilename('attachment; filename="filing.xlsx"')).toBe('filing.xlsx');
    expect(parseFilename(null)).toBe('filing.dat');
    expect(parseFilename('')).toBe('filing.dat');
  });

  it('formatMasked masks characters correctly', () => {
    expect(formatMasked('9001011234568', false)).toBe('900101-1******');
    expect(formatMasked('9001011234568', true)).toBe('900101-1234568');
    expect(formatMasked('900101')).toBe('900101');
    expect(formatMasked('9001011')).toBe('900101-1');
  });
});

describe('Source code integrity assertions for RRN handling', () => {
  const dir = path.resolve(process.cwd(), 'src/app/[lang]/hr/insurances/filing');
  const files = ['RrnEntryDialog.tsx', 'RrnEntryRow.tsx', 'rrnEntry.logic.ts', 'FileDonePanel.tsx'];

  it('contains zero storage, output, and leak APIs (verify grep rule)', () => {
    const leakPattern = /localStorage|sessionStorage|indexedDB|document\.cookie|console\.|navigator\.clipboard|searchParams|router\.push\([^)]*rrn/i;

    for (const file of files) {
      const content = fs.readFileSync(path.join(dir, file), 'utf8');
      const match = content.match(leakPattern);
      expect(match, `Forbidden API "${match?.[0]}" found in ${file}`).toBeNull();
    }
  });

  it('RrnEntryDialog in pending state has no RRN input state, inputs, or apiFetch', () => {
    const dialogContent = fs.readFileSync(path.join(dir, 'RrnEntryDialog.tsx'), 'utf8');
    expect(dialogContent).not.toMatch(/useState/);
    expect(dialogContent).not.toMatch(/<input/i);
    expect(dialogContent).not.toMatch(/apiFetch/i);
    expect(dialogContent).not.toMatch(/fetch\(/i);
  });
});
