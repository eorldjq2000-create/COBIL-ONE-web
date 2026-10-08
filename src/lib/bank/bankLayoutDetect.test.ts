import { describe, expect, it } from 'vitest';
import {
  normalizeHeader,
  canonicalHeader,
  detectHeaderRow,
  remapRow,
} from './bankLayoutDetect';

describe('bankLayoutDetect', () => {
  describe('normalizeHeader', () => {
    it('괄호 및 괄호 안의 단위 제거', () => {
      expect(normalizeHeader('입금(원)')).toBe('입금');
      expect(normalizeHeader('출금액(원)')).toBe('출금액');
      expect(normalizeHeader('잔액(KRW)')).toBe('잔액');
    });

    it('공백 제거', () => {
      expect(normalizeHeader(' 거래 일시 ')).toBe('거래일시');
      expect(normalizeHeader('맡기신 금액')).toBe('맡기신금액');
    });

    it('특수문자 * 및 : 제거', () => {
      expect(normalizeHeader('거래일자*')).toBe('거래일자');
      expect(normalizeHeader('계좌번호: 123')).toBe('계좌번호123');
      expect(normalizeHeader('입금 (원) * :')).toBe('입금');
    });

    it('null 및 undefined 처리', () => {
      expect(normalizeHeader(null)).toBe('');
      expect(normalizeHeader(undefined)).toBe('');
    });
  });

  describe('canonicalHeader', () => {
    it('거래일시 동의어 전부', () => {
      const synonyms = [
        '거래일시', '거래일자', '거래일', '처리일자', '일자', '날짜', '거래날짜', 'Date', 'date', 'DATE', '거래시간포함일자',
      ];
      synonyms.forEach((s) => expect(canonicalHeader(s)).toBe('거래일시'));
    });

    it('입금액 동의어 전부', () => {
      const synonyms = [
        '입금액', '입금', '맡기신금액', '입금금액', '받으신금액', 'Deposit', 'deposit', 'DEPOSIT', '입금(원)',
      ];
      synonyms.forEach((s) => expect(canonicalHeader(s)).toBe('입금액'));
    });

    it('출금액 동의어 전부', () => {
      const synonyms = [
        '출금액', '출금', '찾으신금액', '출금금액', '지급금액', 'Withdrawal', 'withdrawal', 'WITHDRAWAL', '출금액(원)',
      ];
      synonyms.forEach((s) => expect(canonicalHeader(s)).toBe('출금액'));
    });

    it('거래금액 동의어 전부', () => {
      const synonyms = ['거래금액', '금액', 'Amount', 'amount', 'AMOUNT'];
      synonyms.forEach((s) => expect(canonicalHeader(s)).toBe('거래금액'));
    });

    it('적요 동의어 전부', () => {
      const synonyms = [
        '적요', '내용', '거래내용', '기재내용', '받는분/보낸분', '보낸분/받는분', '의뢰인/수취인', '메모', 'Summary', 'summary',
      ];
      synonyms.forEach((s) => expect(canonicalHeader(s)).toBe('적요'));
    });

    it('잔액, 거래후잔액, 취급점, 구분 등 비표준 열은 null 반환', () => {
      expect(canonicalHeader('잔액')).toBeNull();
      expect(canonicalHeader('거래후잔액')).toBeNull();
      expect(canonicalHeader('취급점')).toBeNull();
      expect(canonicalHeader('구분')).toBeNull();
      expect(canonicalHeader('잔액(원)')).toBeNull();
    });

    it('부분 일치하지 않고 정확히 일치해야 함', () => {
      expect(canonicalHeader('출금잔액')).toBeNull();
      expect(canonicalHeader('입출금')).toBeNull();
      expect(canonicalHeader('거래내역')).toBeNull();
    });
  });

  describe('detectHeaderRow', () => {
    it('1행 머리글 탐지 -> 1 반환', () => {
      const rows = [
        ['거래일시', '적요', '입금액', '출금액', '잔액'],
        ['2026-10-01', '급여', 1000, 0, 1000],
      ];
      expect(detectHeaderRow(rows)).toBe(1);
    });

    it('상단 계좌정보 5줄 후 6행 머리글 탐지 -> 6 반환', () => {
      const rows = [
        ['계좌번호: 123-456-789'],
        ['예금주: 코빌원'],
        ['조회기간: 2026-10-01 ~ 2026-10-08'],
        ['조회구분: 전체'],
        [''],
        ['거래일시', '적요', '기재내용', '찾으신금액', '맡기신금액', '거래후잔액', '취급점'],
        ['2026-10-01', '급여', '코빌원', 0, 3000000, 3000000, '본점'],
      ];
      expect(detectHeaderRow(rows)).toBe(6);
    });

    it('단일 거래금액 형식 헤더 탐지', () => {
      const rows = [['거래일자', '적요', '거래금액']];
      expect(detectHeaderRow(rows)).toBe(1);
    });

    it('머리글 없음 -> null 반환', () => {
      const rows = [
        ['계좌번호: 123-456'],
        ['임의의 텍스트', '데이터'],
      ];
      expect(detectHeaderRow(rows)).toBeNull();
    });

    it('31행째 머리글 -> null 반환 (maxScan 30 초과)', () => {
      const rows: unknown[][] = Array.from({ length: 30 }, () => ['데이터']);
      rows.push(['거래일시', '적요', '입금액', '출금액']);
      expect(detectHeaderRow(rows)).toBeNull();
    });
  });

  describe('remapRow', () => {
    it('동의어를 표준 이름으로 변경', () => {
      const row = {
        거래일자: '2026-10-01',
        맡기신금액: 10000,
        찾으신금액: 0,
      };
      expect(remapRow(row)).toEqual({
        거래일시: '2026-10-01',
        입금액: 10000,
        출금액: 0,
      });
    });

    it('미지 키 유지', () => {
      const row = {
        거래일시: '2026-10-01',
        입금액: 1000,
        출금액: 0,
        거래후잔액: 50000,
        취급점: '강남점',
      };
      expect(remapRow(row)).toEqual({
        거래일시: '2026-10-01',
        입금액: 1000,
        출금액: 0,
        거래후잔액: 50000,
        취급점: '강남점',
      });
    });

    it('중복 표준 이름은 먼저 나온 열 유지', () => {
      const row = {
        적요: '월급',
        기재내용: '보너스',
      };
      expect(remapRow(row)).toEqual({
        적요: '월급',
      });
    });
  });
});
