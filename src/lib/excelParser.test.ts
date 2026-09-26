import { describe, it, expect } from 'vitest';
import { parseTaxInvoiceExcelRow, parseCardExcelRow } from './excelParser';

describe('excelParser - 영세율·면세 부가세 및 공제여부 검증', () => {
  describe('parseTaxInvoiceExcelRow', () => {
    it('세액이 숫자 0일 때 0 그대로 보존된다 (영세율/면세)', () => {
      const row = {
        공급가액: 100000,
        거래처명: '영세율 거래처',
        세액: 0,
        구분: '매출',
      };
      const result = parseTaxInvoiceExcelRow(row);
      expect(result).not.toBeNull();
      expect(result?.supply_amount).toBe(100000);
      expect(result?.tax_amount).toBe(0);
    });

    it('세액이 문자열 "0"일 때 0 그대로 보존된다', () => {
      const row = {
        공급가액: 50000,
        거래처명: '면세 농산물',
        세액: '0',
        구분: '매입',
      };
      const result = parseTaxInvoiceExcelRow(row);
      expect(result).not.toBeNull();
      expect(result?.supply_amount).toBe(50000);
      expect(result?.tax_amount).toBe(0);
    });

    it('세액이 빈칸(undefined 또는 빈 문자열)일 때만 공급가액의 10%로 추정된다', () => {
      const row1 = {
        공급가액: 100000,
        거래처명: '일반 과세 거래처',
        세액: undefined,
        구분: '매출',
      };
      const result1 = parseTaxInvoiceExcelRow(row1);
      expect(result1).not.toBeNull();
      expect(result1?.tax_amount).toBe(10000);

      const row2 = {
        공급가액: 200000,
        거래처명: '일반 과세 거래처 2',
        세액: '',
        구분: '매출',
      };
      const result2 = parseTaxInvoiceExcelRow(row2);
      expect(result2).not.toBeNull();
      expect(result2?.tax_amount).toBe(20000);
    });

    it('구분 열이 없으면 type_explicit false 이고 type 은 기본값(매입)이다', () => {
      const row = {
        공급가액: 100000,
        거래처명: '일반 거래처',
        세액: 10000,
      };
      const result = parseTaxInvoiceExcelRow(row);
      expect(result).not.toBeNull();
      expect(result?.type_explicit).toBe(false);
      expect(result?.type).toBe('매입');
    });

    it('구분 열이 명시되어 있으면 type_explicit true 이다', () => {
      const res1 = parseTaxInvoiceExcelRow({ 공급가액: 100000, 거래처명: '거래처1', 세액: 10000, 구분: '매입' });
      expect(res1?.type_explicit).toBe(true);
      expect(res1?.type).toBe('매입');

      const res2 = parseTaxInvoiceExcelRow({ 공급가액: 100000, 거래처명: '거래처2', 세액: 10000, 구분: '매출' });
      expect(res2?.type_explicit).toBe(true);
      expect(res2?.type).toBe('매출');
    });

    it('날짜 값이 Date 객체이면 예외 없이 date가 YYYY-MM-DD 형식으로 변환된다', () => {
      // 2026-09-27T00:00:00Z -> KST 기준 2026-09-27
      const dateObj = new Date('2026-09-27T00:00:00Z');
      const res = parseTaxInvoiceExcelRow({
        공급가액: 100000,
        거래처명: '거래처3',
        작성일자: dateObj,
        세액: 10000,
        구분: '매입',
      });
      expect(res).not.toBeNull();
      expect(res?.date).toBe('2026-09-27');
      expect(res?.hash).toBe('TAX_2026-09-27_100000_거래처3');
    });

    it('Date.UTC 날짜 셀은 KST 변환 없이 UTC 날짜 그대로 YYYY-MM-DD 로 추출된다', () => {
      const dateObj = new Date(Date.UTC(2026, 8, 1));
      const res = parseTaxInvoiceExcelRow({
        공급가액: 100000,
        거래처명: '거래처_UTC',
        작성일자: dateObj,
        세액: 10000,
        구분: '매입',
      });
      expect(res).not.toBeNull();
      expect(res?.date).toBe('2026-09-01');
    });

    it('구분이 빈 문자열이고 유형이 매출이면 매출 및 type_explicit true 이다', () => {
      const res = parseTaxInvoiceExcelRow({
        공급가액: 200000,
        거래처명: '거래처4',
        구분: '',
        유형: '매출',
        세액: 20000,
      });
      expect(res).not.toBeNull();
      expect(res?.type).toBe('매출');
      expect(res?.type_explicit).toBe(true);
    });
  });

  describe('parseCardExcelRow', () => {
    it('카드 부가세가 숫자 0이면 0 그대로 보존된다', () => {
      const row = {
        승인금액: 30000,
        공급가액: 30000,
        부가세: 0,
        가맹점명: '면세 마트',
      };
      const result = parseCardExcelRow(row);
      expect(result).not.toBeNull();
      expect(result?.amount).toBe(30000);
      expect(result?.supply_value).toBe(30000);
      expect(result?.tax_value).toBe(0);
    });

    it('카드 부가세가 문자열 "0"이면 0 그대로 보존된다', () => {
      const row = {
        승인금액: 15000,
        공급가액: 15000,
        부가세: '0',
        가맹점명: '면세 서점',
      };
      const result = parseCardExcelRow(row);
      expect(result).not.toBeNull();
      expect(result?.tax_value).toBe(0);
    });

    it('카드 거래 공제 여부는 원본 컬럼이 있으면 해당 값을 보존한다', () => {
      const row = {
        승인금액: 50000,
        가맹점명: '불공제 카페',
        공제여부: '불공제',
      };
      const result = parseCardExcelRow(row);
      expect(result).not.toBeNull();
      expect(result?.deductibleStatus).toBe('NON_DEDUCTIBLE');
    });

    it('카드 거래 공제 여부 컬럼이 없으면 기본값(DEDUCTIBLE)을 사용한다', () => {
      const row = {
        승인금액: 50000,
        가맹점명: '일반 식당',
      };
      const result = parseCardExcelRow(row);
      expect(result).not.toBeNull();
      expect(result?.deductibleStatus).toBe('DEDUCTIBLE');
    });
  });
});
