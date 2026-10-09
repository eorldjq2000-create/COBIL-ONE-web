import { describe, expect, it } from 'vitest';
import iconv from 'iconv-lite';
import {
  amountInRange,
  eucKrByteLength,
  hasControlChar,
  isEucKrRepresentable,
  isFormulaLike,
  isValidBusinessSiteNo,
  isValidDate8,
  isValidMonthlyWage,
  isValidWorkDays,
  isValidWorkHours,
} from './validateRules';

describe('validateRules (§10-2, D21)', () => {
  describe('isFormulaLike', () => {
    it('수식 시작 기호(=, +, -, @)로 시작하면 true', () => {
      expect(isFormulaLike('=SUM(A1)')).toBe(true);
      expect(isFormulaLike('+12345')).toBe(true);
      expect(isFormulaLike('-abc')).toBe(true);
      expect(isFormulaLike('@command')).toBe(true);
    });

    it('앞쪽에 공백, 탭, 제어문자가 있어도 이를 제거한 뒤 수식 기호면 true', () => {
      expect(isFormulaLike('   =SUM(A1)')).toBe(true);
      expect(isFormulaLike('\t+100')).toBe(true);
      expect(isFormulaLike('\x00\r\n@TEST')).toBe(true);
      expect(isFormulaLike('\u202A-500')).toBe(true);
    });

    it('일반 텍스트 및 숫자는 false', () => {
      expect(isFormulaLike('홍길동')).toBe(false);
      expect(isFormulaLike('12345')).toBe(false);
      expect(isFormulaLike('')).toBe(false);
      expect(isFormulaLike(null)).toBe(false);
    });
  });

  describe('hasControlChar', () => {
    it('NUL, CR, LF, 탭, DEL 등 제어문자 감지', () => {
      expect(hasControlChar('hello\x00world')).toBe(true);
      expect(hasControlChar('hello\rworld')).toBe(true);
      expect(hasControlChar('hello\nworld')).toBe(true);
      expect(hasControlChar('hello\tworld')).toBe(true);
      expect(hasControlChar('hello\x7Fworld')).toBe(true);
    });

    it('RTL 및 방향 제어문자(U+202E 등) 감지', () => {
      expect(hasControlChar('text\u202Ehidden')).toBe(true);
      expect(hasControlChar('text\u2066dir')).toBe(true);
    });

    it('일반 텍스트는 false', () => {
      expect(hasControlChar('정상 문자열 1234 !@#')).toBe(false);
      expect(hasControlChar('')).toBe(false);
    });
  });

  describe('eucKrByteLength & isEucKrRepresentable', () => {
    it('한글 2바이트, 영숫자 1바이트 계산', () => {
      expect(eucKrByteLength('abc')).toBe(3);
      expect(eucKrByteLength('가나다')).toBe(6);
      expect(eucKrByteLength('가a')).toBe(3);
    });

    it('NFC/NFD 두 형태의 한글 바이트 길이가 같음', () => {
      const nfc = '한글이름'.normalize('NFC');
      const nfd = '한글이름'.normalize('NFD');
      expect(eucKrByteLength(nfd)).toBe(eucKrByteLength(nfc));
      expect(eucKrByteLength(nfd)).toBe(8);
    });

    it('EUC-KR 표현 불가 문자(이모지 등)는 false', () => {
      expect(isEucKrRepresentable('👍')).toBe(false);
      expect(isEucKrRepresentable('홍길동')).toBe(true);
    });

    it('뷁, 똠은 iconv 결과로 판정해 단언', () => {
      const bwelkExpected =
        iconv.decode(iconv.encode('뷁', 'euc-kr'), 'euc-kr') === '뷁';
      expect(isEucKrRepresentable('뷁')).toBe(bwelkExpected);

      const ttomExpected =
        iconv.decode(iconv.encode('똠', 'euc-kr'), 'euc-kr') === '똠';
      expect(isEucKrRepresentable('똠')).toBe(ttomExpected);
    });
  });

  describe('isValidDate8', () => {
    it('YYYYMMDD 및 YYYY-MM-DD 정상 통과', () => {
      expect(isValidDate8('2026-03-01')).toBe(true);
      expect(isValidDate8('20260301')).toBe(true);
      expect(isValidDate8('2024-02-29')).toBe(true); // 윤년
    });

    it('달력상 불가능한 날짜 및 형식 오류는 false', () => {
      expect(isValidDate8('2026-02-30')).toBe(false);
      expect(isValidDate8('20260230')).toBe(false);
      expect(isValidDate8('2026-13-01')).toBe(false);
      expect(isValidDate8('invalid')).toBe(false);
      expect(isValidDate8('2026-3-1')).toBe(false);
    });
  });

  describe('amountInRange', () => {
    it('0 이상 10억 미만 정수 정상 통과', () => {
      expect(amountInRange(0)).toBe(true);
      expect(amountInRange(500000)).toBe(true);
      expect(amountInRange(999999999)).toBe(true);
      expect(amountInRange('1000000')).toBe(true);
    });

    it('음수, 10억 이상, 소수점 포함 금액은 false', () => {
      expect(amountInRange(-1)).toBe(false);
      expect(amountInRange(1000000000)).toBe(false);
      expect(amountInRange(100.5)).toBe(false);
      expect(amountInRange('abc')).toBe(false);
    });
  });

  describe('D21 보충 칸 범위 검증', () => {
    it('work_days: 1~31 정수만 통과 (0, 32, 음수 실패)', () => {
      expect(isValidWorkDays(1)).toBe(true);
      expect(isValidWorkDays(31)).toBe(true);
      expect(isValidWorkDays(15)).toBe(true);
      expect(isValidWorkDays(0)).toBe(false);
      expect(isValidWorkDays(32)).toBe(false);
      expect(isValidWorkDays(-5)).toBe(false);
      expect(isValidWorkDays(15.5)).toBe(false);
    });

    it('work_hours: 0~744 소수 1자리까지 통과 (음수, 745, 소수 2자리 실패)', () => {
      expect(isValidWorkHours(0)).toBe(true);
      expect(isValidWorkHours(744)).toBe(true);
      expect(isValidWorkHours(40.5)).toBe(true);
      expect(isValidWorkHours(745)).toBe(false);
      expect(isValidWorkHours(-1)).toBe(false);
      expect(isValidWorkHours(40.55)).toBe(false); // 소수 2자리
    });

    it('monthly_wage: 0 이상 정수만 통과 (음수, 소수점 실패)', () => {
      expect(isValidMonthlyWage(0)).toBe(true);
      expect(isValidMonthlyWage(2500000)).toBe(true);
      expect(isValidMonthlyWage(-1)).toBe(false);
      expect(isValidMonthlyWage(100.5)).toBe(false);
    });
  });

  describe('isValidBusinessSiteNo', () => {
    it('11자리 숫자 통과, 하이픈/공백 정규화', () => {
      expect(isValidBusinessSiteNo('12081475210')).toBe(true);
      expect(isValidBusinessSiteNo('120-81-47521-0')).toBe(true);
      expect(isValidBusinessSiteNo('1208147521')).toBe(false); // 10자리
      expect(isValidBusinessSiteNo('120814752100')).toBe(false); // 12자리
      expect(isValidBusinessSiteNo('1208147521A')).toBe(false);
    });
  });
});
