import { describe, it, expect } from 'vitest';
import {
  importRowMessage,
  importSummary,
  commitErrorAction,
  validateSku,
  filterRows,
  itemLabel,
  IMPORT_ROW_MESSAGES,
} from './ediItemMap.logic';
import ko from '@/locales/ko.json';
import en from '@/locales/en.json';
import ja from '@/locales/ja.json';
import zh from '@/locales/zh.json';

describe('ediItemMap.logic', () => {
  describe('importRowMessage', () => {
    it('모든 사유 문구를 정확히 반환한다', () => {
      expect(importRowMessage('DUP_IN_FILE')).toBe('파일 안에서 중복');
      expect(importRowMessage('ITEM_NOT_FOUND')).toBe('우리 품목이 없습니다');
      expect(importRowMessage('EMPTY')).toBe('빈 칸이 있습니다');
      expect(importRowMessage('INVALID_SKU')).toBe('거래처 품번 형식이 맞지 않습니다');
      expect(importRowMessage(undefined, 'MULTIPLE_WAREHOUSES')).toBe('여러 창고에 같은 품목코드 — 첫 품목으로 연결');
      expect(importRowMessage('MULTIPLE_WAREHOUSES')).toBe('여러 창고에 같은 품목코드 — 첫 품목으로 연결');
      expect(importRowMessage('UNKNOWN')).toBe('');
    });
  });

  describe('importSummary', () => {
    it('요약 수량을 정확히 집계한다', () => {
      const preview = {
        rows: [
          { partner_sku: 'S1', sku_code: 'C1', uom: 'EA', status: 'NEW' as const },
          { partner_sku: 'S2', sku_code: 'C2', uom: 'EA', status: 'NEW' as const },
          { partner_sku: 'S3', sku_code: 'C3', uom: 'EA', status: 'UPDATE' as const },
          { partner_sku: 'S4', sku_code: 'C4', uom: 'EA', status: 'ERROR' as const },
          { partner_sku: 'S5', sku_code: 'C5', uom: 'EA', status: 'ERROR' as const },
        ],
        total: 5,
        valid_count: 3,
        error_count: 2,
      };

      const summary = importSummary(preview);
      expect(summary.newCount).toBe(2);
      expect(summary.updateCount).toBe(1);
      expect(summary.errorCount).toBe(2);
      expect(summary.applyCount).toBe(3);
    });

    it('빈 미리보기 데이터도 안전하게 처리한다', () => {
      expect(importSummary(null)).toEqual({ newCount: 0, updateCount: 0, errorCount: 0, applyCount: 0 });
      expect(importSummary({ rows: [] })).toEqual({ newCount: 0, updateCount: 0, errorCount: 0, applyCount: 0 });
    });
  });

  describe('commitErrorAction', () => {
    it('IMPORT_IN_PROGRESS 코드를 재시도 안내로 변환한다', () => {
      const res = commitErrorAction('IMPORT_IN_PROGRESS');
      expect(res.message).toBe('같은 파일을 반영하는 중입니다. 잠시 뒤 [다시 반영]');
      expect(res.retrySameKey).toBe(true);
      expect(res.resetToPreview).toBeUndefined();
    });

    it('IDEMPOTENCY_KEY_REUSED 코드를 미리보기 재수행 안내로 변환한다', () => {
      const res = commitErrorAction('IDEMPOTENCY_KEY_REUSED');
      expect(res.message).toBe('미리보기한 파일과 반영하려는 파일이 다릅니다. 파일을 다시 올려 미리보기부터 하세요');
      expect(res.resetToPreview).toBe(true);
      expect(res.retrySameKey).toBeUndefined();
    });

    it('ITEMMAP_LIMIT 및 기본 오류를 처리한다', () => {
      const limit = commitErrorAction('ITEMMAP_LIMIT');
      expect(limit.message).toBe('품목 대응표는 최대 5,000개까지 등록할 수 있습니다');
      const unknown = commitErrorAction('OTHER');
      expect(unknown.message).toContain('OTHER');
    });
  });

  describe('validateSku 경계 조건', () => {
    it('정상 길이와 경계값을 검증한다', () => {
      expect(validateSku('SKU-100')).toBe(true);
      expect(validateSku('A'.repeat(48))).toBe(true);
      expect(validateSku('A'.repeat(49))).toBe(false);
      expect(validateSku('')).toBe(false);
      expect(validateSku('   ')).toBe(false);
      expect(validateSku(null)).toBe(false);
    });

    it('각 금지 문자(~, *, |, ^)를 거부한다', () => {
      expect(validateSku('SKU~1')).toBe(false);
      expect(validateSku('SKU*1')).toBe(false);
      expect(validateSku('SKU|1')).toBe(false);
      expect(validateSku('SKU^1')).toBe(false);
    });

    it('제어문자(0x00~0x1F, 0x7F)를 거부한다', () => {
      expect(validateSku('SKU\x00')).toBe(false);
      expect(validateSku('SKU\x09')).toBe(false);
      expect(validateSku('SKU\x1F')).toBe(false);
      expect(validateSku('SKU\x7F')).toBe(false);
    });
  });

  describe('filterRows & itemLabel', () => {
    const rows = [
      { partner_sku: 'PARTNER-A', sku_code: 'CODE-01', item_name: '부품 알파' },
      { partner_sku: 'PARTNER-B', sku_code: 'CODE-02', item_name: '부품 베타' },
    ];

    it('검색어로 행을 필터링한다', () => {
      expect(filterRows(rows, '').length).toBe(2);
      expect(filterRows(rows, 'alpha').length).toBe(0);
      expect(filterRows(rows, 'PARTNER-A').length).toBe(1);
      expect(filterRows(rows, '02').length).toBe(1);
      expect(filterRows(rows, '알파').length).toBe(1);
    });

    it('itemLabel 형식을 검증한다', () => {
      expect(itemLabel({ item_name: '부품 알파', sku_code: 'CODE-01' })).toBe('부품 알파 (CODE-01)');
      expect(itemLabel({ item_name: '부품만' })).toBe('부품만');
      expect(itemLabel({ sku_code: '코드만' })).toBe('코드만');
      expect(itemLabel(null)).toBe('');
    });
  });

  describe('한국어 상수 4개 로케일 키 존재', () => {
    it('importRowMessage 문구가 4개 로케일 파일에 모두 존재한다', () => {
      const keys = Object.values(IMPORT_ROW_MESSAGES);
      for (const k of keys) {
        expect(ko).toHaveProperty(k);
        expect(en).toHaveProperty(k);
        expect(ja).toHaveProperty(k);
        expect(zh).toHaveProperty(k);
      }
    });

    it('commitErrorAction 문구가 4개 로케일 파일에 모두 존재한다', () => {
      const keys = [
        '같은 파일을 반영하는 중입니다. 잠시 뒤 [다시 반영]',
        '미리보기한 파일과 반영하려는 파일이 다릅니다. 파일을 다시 올려 미리보기부터 하세요',
        '품목 대응표는 최대 5,000개까지 등록할 수 있습니다',
      ];
      for (const k of keys) {
        expect(ko).toHaveProperty(k);
        expect(en).toHaveProperty(k);
        expect(ja).toHaveProperty(k);
        expect(zh).toHaveProperty(k);
      }
    });
  });
});
