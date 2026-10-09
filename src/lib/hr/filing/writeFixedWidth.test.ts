import iconv from 'iconv-lite';
import { describe, it, expect } from 'vitest';
import type { FilingFormDef } from './forms/types';
import { writeFilingFixedWidth } from './writeFixedWidth';

const mockFixedCrlfForm: FilingFormDef = {
  id: 'TEST_FIXED_CRLF',
  agency: 'NTS',
  kind: 'WITHHOLDING_STATEMENT',
  validFromYear: 2026,
  validToYear: 9999,
  version: '2026-v1',
  output: {
    type: 'fixed',
    encoding: 'EUC-KR',
    recordLength: 30,
    lineEnd: 'CRLF',
  },
  columns: [
    { key: 'name', header: '성명', type: 'text', bytes: 10, required: true, source: 'EMPLOYEE' },
    { key: 'rrn', header: '식별번호', type: 'digits', bytes: 8, required: true, source: 'RRN' },
    { key: 'date', header: '지급일', type: 'date8', bytes: 8, required: true, source: 'EVENT' },
    { key: 'amt', header: '지급액', type: 'amount', bytes: 4, required: true, source: 'PAYROLL' },
  ],
  supplementFields: [],
  submit_guide: [],
  source: 'INTERNAL_STANDARD',
  verified: false,
};

describe('writeFilingFixedWidth', () => {
  it('EUC-KR, recordLength 30, CRLF/LF 모든 레코드 바이트 길이 = 30 및 iconv 왕복 검증', () => {
    const rows = [
      { name: '홍길동', rrn: '12345678', date: '20261010', amt: '50' },
      { name: '이순신', rrn: '87654321', date: '20261011', amt: 100 },
    ];

    // CRLF 검증
    const bufCrlf = writeFilingFixedWidth(mockFixedCrlfForm, rows);
    // 레코드 2개 + CRLF 2개 = (30 + 2) * 2 = 64 bytes
    expect(bufCrlf.length).toBe(64);

    const crlfRecords = [bufCrlf.subarray(0, 30), bufCrlf.subarray(32, 62)];
    for (const rec of crlfRecords) {
      expect(rec.length).toBe(30);
    }
    expect(bufCrlf.subarray(30, 32).toString('ascii')).toBe('\r\n');
    expect(bufCrlf.subarray(62, 64).toString('ascii')).toBe('\r\n');

    // 한글 2바이트 및 왼쪽 0 채움, 왕복 디코딩
    const rec1Decoded = iconv.decode(crlfRecords[0], 'euc-kr');
    expect(rec1Decoded.slice(0, 3)).toBe('홍길동');
    expect(rec1Decoded.slice(3, 7)).toBe('    '); // 6바이트(3글자) + 4바이트 공백 = 10바이트
    expect(rec1Decoded.slice(7, 15)).toBe('12345678');
    expect(rec1Decoded.slice(15, 23)).toBe('20261010');
    expect(rec1Decoded.slice(23, 27)).toBe('0050'); // amt 4바이트 왼쪽 0 채움

    // 참고용 문구 없음 확인
    expect(iconv.decode(bufCrlf, 'euc-kr')).not.toContain('참고용');

    // LF 검증
    const mockFixedLfForm: FilingFormDef = {
      ...mockFixedCrlfForm,
      output: {
        type: 'fixed',
        encoding: 'EUC-KR',
        recordLength: 30,
        lineEnd: 'LF',
      },
    };
    const bufLf = writeFilingFixedWidth(mockFixedLfForm, rows);
    expect(bufLf.length).toBe(62); // (30 + 1) * 2 = 62 bytes
    expect(bufLf.subarray(30, 31).toString('ascii')).toBe('\n');
    expect(bufLf.subarray(61, 62).toString('ascii')).toBe('\n');
  });

  it('NFD 입력도 NFC 로 정규화되어 동일한 EUC-KR 바이트 생성', () => {
    const nfcName = '홍길동';
    const nfdName = nfcName.normalize('NFD');
    expect(nfdName).not.toBe(nfcName);

    const bufNfc = writeFilingFixedWidth(mockFixedCrlfForm, [
      { name: nfcName, rrn: '12345678', date: '20261010', amt: '1' },
    ]);
    const bufNfd = writeFilingFixedWidth(mockFixedCrlfForm, [
      { name: nfdName, rrn: '12345678', date: '20261010', amt: '1' },
    ]);

    expect(bufNfd.equals(bufNfc)).toBe(true);
  });

  it('칸 바이트 초과 시 FIXED_WIDTH_OVERFLOW 예외 발생 및 행 값 0회 노출', () => {
    const sensitiveValue = '비밀값12345678901234567890';
    const overflowRows = [{ name: sensitiveValue, rrn: '1234', date: '20261010', amt: '1' }];

    try {
      writeFilingFixedWidth(mockFixedCrlfForm, overflowRows);
      expect.unreachable('예외가 발생해야 합니다.');
    } catch (e: any) {
      expect(e.message).toContain('FIXED_WIDTH_OVERFLOW');
      expect(e.message).toContain('line 1');
      expect(e.message).toContain('name');
      expect(e.message).not.toContain(sensitiveValue);
      expect(e.message).not.toContain('1234');
    }
  });

  it('EUC-KR 표현 불가 글자(👍) 입력 시 CHARSET 예외 발생 및 행 값 0회 노출', () => {
    const secretEmoji = '홍👍길동';
    const charsetRows = [{ name: secretEmoji, rrn: '1234', date: '20261010', amt: '1' }];

    try {
      writeFilingFixedWidth(mockFixedCrlfForm, charsetRows);
      expect.unreachable('예외가 발생해야 합니다.');
    } catch (e: any) {
      expect(e.message).toContain('CHARSET');
      expect(e.message).toContain('line 1');
      expect(e.message).toContain('name');
      expect(e.message).not.toContain(secretEmoji);
      expect(e.message).not.toContain('👍');
    }
  });

  it('xlsx 서식 정의 전달 시 FORM_NOT_FIXED 예외 발생', () => {
    const xlsxForm: FilingFormDef = {
      ...mockFixedCrlfForm,
      output: { type: 'xlsx', sheetName: 'Sheet1', headerRows: 1 },
    };
    expect(() => writeFilingFixedWidth(xlsxForm, [])).toThrow('FORM_NOT_FIXED');
  });

  it('레코드 길이 불일치 시 RECORD_LENGTH_MISMATCH 예외 발생', () => {
    const badForm: FilingFormDef = {
      ...mockFixedCrlfForm,
      output: {
        type: 'fixed',
        encoding: 'EUC-KR',
        recordLength: 50,
        lineEnd: 'CRLF',
      },
    };
    expect(() =>
      writeFilingFixedWidth(badForm, [{ name: 'A', rrn: '1', date: '20261010', amt: '1' }])
    ).toThrow('RECORD_LENGTH_MISMATCH');
  });
});
