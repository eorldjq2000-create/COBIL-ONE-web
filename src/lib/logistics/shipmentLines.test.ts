import { describe, it, expect } from 'vitest';
import {
  validateAndNormalizeShipmentLines,
  ShipmentLinesValidationError,
} from './shipmentLines';

describe('validateAndNormalizeShipmentLines', () => {
  describe('중복 품목 400', () => {
    it('lines 에 중복된 item_key 가 전달되면 400 에러를 던진다', () => {
      const lines = [
        { item_key: 'ITEM-1', qty: 2 },
        { item_key: 'ITEM-1', qty: 3 },
      ];
      expect(() => validateAndNormalizeShipmentLines(lines)).toThrowError(
        ShipmentLinesValidationError
      );
      try {
        validateAndNormalizeShipmentLines(lines);
      } catch (err: any) {
        expect(err.status).toBe(400);
        expect(err.message).toBe('같은 품목이 중복으로 요청되었습니다.');
      }
    });

    it('items 에 중복된 item_id/docId 가 전달되면 400 에러를 던진다', () => {
      const items = [
        { item_id: 'ITEM-A', qty: 1 },
        { item_id: 'ITEM-A', qty: 2 },
      ];
      try {
        validateAndNormalizeShipmentLines(null, items);
        expect.unreachable('Should throw error');
      } catch (err: any) {
        expect(err.status).toBe(400);
        expect(err.message).toBe('같은 품목이 중복으로 요청되었습니다.');
      }
    });
  });

  describe('qty 0·음수·소수 400', () => {
    it('lines 의 qty 가 0 일 때 400 에러를 던진다', () => {
      const lines = [{ item_key: 'ITEM-1', qty: 0 }];
      expect(() => validateAndNormalizeShipmentLines(lines)).toThrow(
        '출하 수량은 1 이상의 정수여야 합니다.'
      );
      try {
        validateAndNormalizeShipmentLines(lines);
      } catch (err: any) {
        expect(err.status).toBe(400);
      }
    });

    it('lines 의 qty 가 음수일 때 400 에러를 던진다', () => {
      const lines = [{ item_key: 'ITEM-1', qty: -5 }];
      try {
        validateAndNormalizeShipmentLines(lines);
      } catch (err: any) {
        expect(err.status).toBe(400);
        expect(err.message).toBe('출하 수량은 1 이상의 정수여야 합니다.');
      }
    });

    it('lines 의 qty 가 소수(실수)일 때 400 에러를 던진다', () => {
      const lines = [{ item_key: 'ITEM-1', qty: 2.5 }];
      try {
        validateAndNormalizeShipmentLines(lines);
      } catch (err: any) {
        expect(err.status).toBe(400);
        expect(err.message).toBe('출하 수량은 1 이상의 정수여야 합니다.');
      }
    });

    it('items 의 qty 가 0/음수/소수일 때 400 에러를 던진다', () => {
      expect(() => validateAndNormalizeShipmentLines(null, [{ item_id: 'ITEM-1', qty: 0 }])).toThrow(
        '출하 수량은 1 이상의 정수여야 합니다.'
      );
      expect(() => validateAndNormalizeShipmentLines(null, [{ item_id: 'ITEM-1', qty: -1 }])).toThrow(
        '출하 수량은 1 이상의 정수여야 합니다.'
      );
      expect(() => validateAndNormalizeShipmentLines(null, [{ item_id: 'ITEM-1', qty: 3.14 }])).toThrow(
        '출하 수량은 1 이상의 정수여야 합니다.'
      );
    });
  });

  describe('lines·items 둘 다 없음', () => {
    it('lines 와 items 가 모두 undefined 일 때 에러 없이 null 을 반환한다', () => {
      const result = validateAndNormalizeShipmentLines(undefined, undefined);
      expect(result).toBeNull();
    });

    it('lines 가 null 이고 items 가 빈 배열일 때 에러 없이 null 을 반환한다', () => {
      const result = validateAndNormalizeShipmentLines(null, []);
      expect(result).toBeNull();
    });
  });

  describe('정상 정규화 결과', () => {
    it('lines 로부터 정상적인 품목 목록을 정규화한다', () => {
      const lines = [
        { item_key: 'ITEM-1', qty: 2 },
        { item_key: 'ITEM-2', qty: 10 },
      ];
      const result = validateAndNormalizeShipmentLines(lines);
      expect(result).toEqual([
        { item_key: 'ITEM-1', qty: 2 },
        { item_key: 'ITEM-2', qty: 10 },
      ]);
    });

    it('items 로부터 정상적인 품목 목록을 정규화한다', () => {
      const items = [
        { item_id: 'ITEM-A', qty: 3 },
        { item_id: 'ITEM-B', qty: 7 },
      ];
      const result = validateAndNormalizeShipmentLines(null, items);
      expect(result).toEqual([
        { item_key: 'ITEM-A', qty: 3 },
        { item_key: 'ITEM-B', qty: 7 },
      ]);
    });

    it('lines 가 빈 배열이면 400 에러를 던진다', () => {
      expect(() => validateAndNormalizeShipmentLines([])).toThrow(
        '출하할 품목이 선택되지 않았습니다.'
      );
    });
  });
});
