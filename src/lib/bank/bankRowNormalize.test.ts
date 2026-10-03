import { describe, it, expect } from 'vitest';
import { normalizeBankRow, parseBankDate, parseBankAmount } from './bankRowNormalize';

describe('bankRowNormalize 단위 테스트', () => {
  describe('날짜 파싱 (5형식 + 윤달/달력 검증)', () => {
    it('형식 1: Date 객체 정상 정규화', () => {
      const d = new Date(Date.UTC(2026, 7, 4));
      const res = parseBankDate(d);
      expect(res.valid).toBe(true);
      expect(res.date_ymd).toBe('2026-08-04');
    });

    it('형식 2: 엑셀 일련번호 정상 정규화', () => {
      // 46238 은 2026-08-04
      const res = parseBankDate(46238);
      expect(res.valid).toBe(true);
      expect(res.date_ymd).toBe('2026-08-04');
    });

    it('형식 3: YYYY.MM.DD 점(dot) 구분자 정규화', () => {
      const res = parseBankDate('2026.08.04');
      expect(res.valid).toBe(true);
      expect(res.date_ymd).toBe('2026-08-04');
    });

    it('형식 4: YYYYMMDD 8자리 연속 숫자 정규화', () => {
      const res = parseBankDate('20260804');
      expect(res.valid).toBe(true);
      expect(res.date_ymd).toBe('2026-08-04');
    });

    it('형식 5: YYYY-MM-DD HH:mm 시분초 포함 정규화', () => {
      const res = parseBankDate('2026-08-04 15:30');
      expect(res.valid).toBe(true);
      expect(res.date_ymd).toBe('2026-08-04');
      expect(res.displayDate).toBe('2026-08-04 15:30');
    });

    it('2026-02-31 달력에 없는 날짜는 오류로 판정', () => {
      const res = parseBankDate('2026-02-31');
      expect(res.valid).toBe(false);
      expect(res.date_ymd).toBe('');
    });

    it('2026-02-29 평년 2월 29일은 오류로 판정', () => {
      const res = parseBankDate('2026-02-29');
      expect(res.valid).toBe(false);
    });

    it('2024-02-29 윤년 2월 29일은 정상', () => {
      const res = parseBankDate('2024-02-29');
      expect(res.valid).toBe(true);
      expect(res.date_ymd).toBe('2024-02-29');
    });
  });

  describe('금액 파싱 (쉼표·원·₩·괄호 음수)', () => {
    it('"1,200,000원" 형태를 안전 정수 1200000 으로 파싱', () => {
      const res = parseBankAmount('1,200,000원');
      expect(res.isValid).toBe(true);
      expect(res.value).toBe(1200000);
    });

    it('"(5,000)" 괄호 음수를 -5000 으로 파싱', () => {
      const res = parseBankAmount('(5,000)');
      expect(res.isValid).toBe(true);
      expect(res.value).toBe(-5000);
    });

    it('"₩50,000" 원화 기호를 50000 으로 파싱', () => {
      const res = parseBankAmount('₩50,000');
      expect(res.isValid).toBe(true);
      expect(res.value).toBe(50000);
    });

    it('비정상 문자열 "abc" 는 isValid: false', () => {
      const res = parseBankAmount('abc');
      expect(res.isValid).toBe(false);
    });
  });

  describe('normalizeBankRow 행 단위 정규화 및 오류 분리', () => {
    it('입출금 정상 행: 입금 정상 판정 및 해시 생성', () => {
      const fpMap = new Map<string, number>();
      const res = normalizeBankRow('110-123', {
        '거래일시': '2026-08-04',
        '적요': '매출 입금',
        '입금액': '1,200,000원',
        '출금액': 0,
      }, 2, fpMap);

      expect(res.valid).toBe(true);
      expect(res.row?.amount).toBe(1200000);
      expect(res.row?.type).toBe('DEPOSIT');
      expect(res.row?.date_ymd).toBe('2026-08-04');
      expect(res.row?.seq).toBe(1);
      expect(res.row?.id).toContain('_1');
      expect(res.row?.id).not.toContain('/');
    });

    it('입출금 정상 행: 괄호 음수 출금액 "(5,000)" 출금 판정', () => {
      const fpMap = new Map<string, number>();
      const res = normalizeBankRow('110-123', {
        '거래일시': '2026-08-04',
        '적요': '카페 결제',
        '출금액': '(5,000)',
      }, 2, fpMap);

      expect(res.valid).toBe(true);
      expect(res.row?.amount).toBe(5000);
      expect(res.row?.type).toBe('WITHDRAWAL');
    });

    it('입금·출금 둘 다 양수인 경우 오류 행으로 분리', () => {
      const fpMap = new Map<string, number>();
      const res = normalizeBankRow('110-123', {
        '거래일시': '2026-08-04',
        '적요': '이상 거래',
        '입금액': 5000,
        '출금액': 3000,
      }, 2, fpMap);

      expect(res.valid).toBe(false);
      expect(res.reason).toContain('동시에 양수');
    });

    it('입금·출금 둘 다 비어 있는 경우 오류 행으로 분리', () => {
      const fpMap = new Map<string, number>();
      const res = normalizeBankRow('110-123', {
        '거래일시': '2026-08-04',
        '적요': '빈 행',
        '입금액': '',
        '출금액': '',
      }, 2, fpMap);

      expect(res.valid).toBe(false);
      expect(res.reason).toContain('모두 비어');
    });

    it('적요에 슬래시(/)가 있어도 행 id 에 슬래시가 들어가지 않음', () => {
      const fpMap = new Map<string, number>();
      const res = normalizeBankRow('110/999', {
        '거래일시': '2026-08-04',
        '적요': '급여/상여/수당',
        '입금액': 1000000,
      }, 2, fpMap);

      expect(res.valid).toBe(true);
      expect(res.row?.id).not.toContain('/');
    });

    it('같은 파일 내 동일 지문 2건 → 순번 _1, _2 부여', () => {
      const fpMap = new Map<string, number>();
      const rowData = { '거래일시': '2026-08-04', '적요': '동일 거래', '입금액': 50000 };

      const res1 = normalizeBankRow('ACC-01', rowData, 2, fpMap);
      const res2 = normalizeBankRow('ACC-01', rowData, 3, fpMap);

      expect(res1.valid).toBe(true);
      expect(res2.valid).toBe(true);
      expect(res1.row?.seq).toBe(1);
      expect(res2.row?.seq).toBe(2);
      expect(res1.row?.id).toBe(res2.row?.id.replace(/_2$/, '_1'));
      expect(res1.row?.id).not.toBe(res2.row?.id);
    });
  });
});
