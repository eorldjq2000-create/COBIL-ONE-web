import { describe, expect, it } from 'vitest';
import {
  mapScanResultToAction,
  shouldIgnoreDuplicateScan,
  updateDebounceState,
  sortAmbiguousItems,
  SCAN_DEBOUNCE_MS,
  type DebounceState,
} from './scanFlow.logic';
import type { ScanResolveItem, ScanResolveStatus } from '@/lib/barcode/resolveScan';

describe('scanFlow.logic', () => {
  describe('mapScanResultToAction', () => {
    it('각 응답 상태를 적절한 화면 액션으로 매핑한다', () => {
      expect(mapScanResultToAction({ status: 'FOUND' })).toBe('pick');
      expect(mapScanResultToAction({ status: 'AMBIGUOUS' })).toBe('select');
      expect(mapScanResultToAction({ status: 'NOT_FOUND' })).toBe('register');
      expect(mapScanResultToAction({ status: 'INVALID' })).toBe('reject');
      expect(mapScanResultToAction({ status: 'OTHER' as ScanResolveStatus })).toBe('reject');
      expect(mapScanResultToAction(null)).toBe('reject');
    });
  });

  describe('shouldIgnoreDuplicateScan (디바운스 1.5초, 시계 주입)', () => {
    it('동일 바코드 1.5초 미만 재스캔 시 무시(true), 1.5초 이상 경과 시 허용(false)', () => {
      const baseTime = 10000;
      const state: DebounceState = { lastCode: 'SKU-1', lastScanTime: baseTime };

      // 0ms, 500ms, 1499ms 경과 -> 무시
      expect(shouldIgnoreDuplicateScan('SKU-1', state, baseTime)).toBe(true);
      expect(shouldIgnoreDuplicateScan('SKU-1', state, baseTime + 500)).toBe(true);
      expect(shouldIgnoreDuplicateScan('SKU-1', state, baseTime + 1499)).toBe(true);

      // 정확히 1500ms, 1501ms 경과 -> 허용
      expect(shouldIgnoreDuplicateScan('SKU-1', state, baseTime + SCAN_DEBOUNCE_MS)).toBe(false);
      expect(shouldIgnoreDuplicateScan('SKU-1', state, baseTime + 2000)).toBe(false);
    });

    it('다른 바코드 스캔 시 1.5초 미만이어도 허용', () => {
      const state: DebounceState = { lastCode: 'SKU-1', lastScanTime: 10000 };
      expect(shouldIgnoreDuplicateScan('SKU-2', state, 10100)).toBe(false);
    });

    it('빈 코드 입력 시 무시하지 않음', () => {
      const state: DebounceState = { lastCode: 'SKU-1', lastScanTime: 10000 };
      expect(shouldIgnoreDuplicateScan('', state, 10100)).toBe(false);
    });

    it('updateDebounceState 로 최신 상태 갱신', () => {
      const next = updateDebounceState('SKU-2', 12345);
      expect(next).toEqual({ lastCode: 'SKU-2', lastScanTime: 12345 });
    });
  });

  describe('sortAmbiguousItems (AMBIGUOUS 선택지 정렬: 요청 창고 우선)', () => {
    const sampleItems: ScanResolveItem[] = [
      { id: '1', listId: 'WH-OTHER-A', listName: '기타A', sku_code: 'SKU-1', item_name: '상품', quantity: 1 },
      { id: '2', listId: 'WH-TARGET', listName: '요청창고', sku_code: 'SKU-1', item_name: '상품', quantity: 2 },
      { id: '3', listId: 'WH-OTHER-B', listName: '기타B', sku_code: 'SKU-1', item_name: '상품', quantity: 3 },
    ];

    it('requestedListId 가 주어지면 해당 창고 품목이 최우선 정렬됨', () => {
      const sorted = sortAmbiguousItems(sampleItems, 'WH-TARGET');
      expect(sorted[0].listId).toBe('WH-TARGET');
      expect(sorted.map((i) => i.id)).toEqual(['2', '1', '3']);
    });

    it('requestedListId 가 없거나 빈 문자열이면 기존 순서 유지', () => {
      expect(sortAmbiguousItems(sampleItems)).toEqual(sampleItems);
      expect(sortAmbiguousItems(sampleItems, '')).toEqual(sampleItems);
    });

    it('빈 배열이나 1개 이하 품목도 안전하게 처리', () => {
      expect(sortAmbiguousItems([], 'WH-TARGET')).toEqual([]);
      expect(sortAmbiguousItems([sampleItems[0]], 'WH-TARGET')).toEqual([sampleItems[0]]);
    });
  });
});
