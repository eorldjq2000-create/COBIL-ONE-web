import { describe, expect, it, vi } from 'vitest';
import {
  fetchDocumentProfileCached,
  resetDocumentProfileCacheForTest,
} from '@/components/documents/DocumentCompanyHeader';
import {
  resolveClientBizNo,
  parseDeliveryDateKst,
} from './DeliveryNoteModal';
import {
  lineKeysOf,
  parseLineQty,
  matchScan,
  applyInspect,
  isInspectionComplete,
  type ShipmentLineLike,
} from './shipmentScan.logic';

describe('shipmentScan.logic', () => {
  describe('lineKeysOf - READY vs SHIPPED 양쪽 스키마', () => {
    it('READY 스키마: lines[].item_key 목록을 추출한다', () => {
      const readyShipment = {
        status: 'READY',
        lines: [{ item_key: 'KEY-A' }, { item_key: 'KEY-B' }],
      };
      expect(lineKeysOf(readyShipment)).toEqual(['KEY-A', 'KEY-B']);
    });

    it('SHIPPED 스키마: items[] 의 inventory_item_id 또는 item_id 를 추출한다', () => {
      const shippedShipment = {
        status: 'SHIPPED',
        items: [{ inventory_item_id: 'INV-1' }, { item_id: 'IT-2' }],
      };
      expect(lineKeysOf(shippedShipment)).toEqual(['INV-1', 'IT-2']);
    });

    it('빈 출하건이거나 품목이 없으면 빈 배열을 반환한다', () => {
      expect(lineKeysOf(null)).toEqual([]);
      expect(lineKeysOf({})).toEqual([]);
    });
  });

  describe('parseLineQty - qty 문자열 "3"·"0"·"-1"·소수·없음', () => {
    it('유효한 정수 문자열 "3" 및 숫자 3은 정상 파싱한다', () => {
      expect(parseLineQty('3')).toBe(3);
      expect(parseLineQty(3)).toBe(3);
      expect(parseLineQty(undefined, '5')).toBe(5);
    });

    it('"0", "-1", 음수, 소수, 없음은 1로 대체하지 않고 null(INVALID_QTY)을 반환한다', () => {
      expect(parseLineQty('0')).toBeNull();
      expect(parseLineQty(0)).toBeNull();
      expect(parseLineQty('-1')).toBeNull();
      expect(parseLineQty(-1)).toBeNull();
      expect(parseLineQty('2.5')).toBeNull();
      expect(parseLineQty(2.5)).toBeNull();
      expect(parseLineQty(undefined)).toBeNull();
      expect(parseLineQty(null)).toBeNull();
      expect(parseLineQty('')).toBeNull();
      expect(parseLineQty('abc')).toBeNull();
    });
  });

  describe('matchScan - 정확 일치만, 부분 문자열 불일치, 대소문자 SKU, 중복 줄', () => {
    const lines: ShipmentLineLike[] = [
      { item_id: 'doc-1', sku_code: 'SKU-ABC', qty: 2 },
      { item_id: 'doc-2', sku_code: 'SKU-XYZ', qty: 1 },
    ];

    it('부분 문자열("a")은 일치하지 않고 NOT_IN_SHIPMENT를 반환한다', () => {
      const res = matchScan('a', lines);
      expect(res.status).toBe('NOT_IN_SHIPMENT');
    });

    it('대소문자 SKU ("sku-abc")는 정확 일치한다', () => {
      const res = matchScan('sku-abc', lines);
      expect(res.status).toBe('MATCH');
      expect(res.line?.sku_code).toBe('SKU-ABC');
    });

    it('doc id 일치 ("doc-2")는 정상 매칭된다', () => {
      const res = matchScan({ id: 'doc-2' }, lines);
      expect(res.status).toBe('MATCH');
      expect(res.line?.item_id).toBe('doc-2');
    });

    it('출하 목록에 없는 품목은 NOT_IN_SHIPMENT를 반환한다', () => {
      const res = matchScan('SKU-OTHER', lines);
      expect(res.status).toBe('NOT_IN_SHIPMENT');
    });

    it('같은 품목 두 줄이 있으면 AMBIGUOUS를 반환한다', () => {
      const dupLines: ShipmentLineLike[] = [
        { item_key: 'K1', sku_code: 'DUP-1', qty: 2 },
        { item_key: 'K2', sku_code: 'DUP-1', qty: 3 },
      ];
      const res = matchScan('DUP-1', dupLines);
      expect(res.status).toBe('AMBIGUOUS');
      expect(res.lines.length).toBe(2);
    });

    it('AMBIGUOUS 해석 결과가 들어오면 AMBIGUOUS를 반환한다', () => {
      const res = matchScan({ status: 'AMBIGUOUS' }, lines);
      expect(res.status).toBe('AMBIGUOUS');
    });
  });

  describe('applyInspect & isInspectionComplete', () => {
    const lines: ShipmentLineLike[] = [
      { item_id: 'doc-1', sku_code: 'SKU-A', qty: 2 },
      { item_id: 'doc-2', sku_code: 'SKU-B', qty: '1' },
    ];

    it('정상 스캔 시 OK를 반환하고 counts를 증가시킨다', () => {
      const counts: Record<string, number> = {};
      const match = matchScan('SKU-A', lines);
      const status = applyInspect(counts, lines, match);
      expect(status).toBe('OK');
      expect(counts['doc-1']).toBe(1);
    });

    it('수량 초과 스캔 시 OVER를 반환한다', () => {
      const counts: Record<string, number> = { 'doc-1': 2 };
      const match = matchScan('SKU-A', lines);
      const status = applyInspect(counts, lines, match);
      expect(status).toBe('OVER');
      expect(counts['doc-1']).toBe(2);
    });

    it('목록 외 스캔 시 NOT_IN_SHIPMENT를 반환한다', () => {
      const counts: Record<string, number> = {};
      const match = matchScan('UNKNOWN', lines);
      expect(applyInspect(counts, lines, match)).toBe('NOT_IN_SHIPMENT');
    });

    it('수량이 비정상인 줄은 INVALID_QTY를 반환한다', () => {
      const badLines: ShipmentLineLike[] = [{ item_id: 'bad-1', sku_code: 'BAD', qty: '0' }];
      const counts: Record<string, number> = {};
      const match = matchScan('BAD', badLines);
      expect(applyInspect(counts, badLines, match)).toBe('INVALID_QTY');
    });

    it('isInspectionComplete: 모든 품목의 수량을 충족했을 때만 true', () => {
      const counts: Record<string, number> = { 'doc-1': 2, 'doc-2': 1 };
      expect(isInspectionComplete(counts, lines)).toBe(true);

      const partialCounts: Record<string, number> = { 'doc-1': 1, 'doc-2': 1 };
      expect(isInspectionComplete(partialCounts, lines)).toBe(false);
    });
  });

  describe('DeliveryNoteModal v2 profile & KST date alignment', () => {
    it('DeliveryNoteModal 열람 시 옛 /api/companies/profile 호출이 차단되고 v2 프로필 정보가 바인딩된다', async () => {
      resetDocumentProfileCacheForTest();
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          profile: {
            company: { name: '주식회사 코빌', code: '1234567890' },
            settings: { company_logo: 'https://example.com/logo.png', stamp_url: 'https://example.com/seal.png' },
          },
        }),
      });
      vi.stubGlobal('fetch', fetchMock);
      try {
        const res = await fetchDocumentProfileCached();
        expect(fetchMock).not.toHaveBeenCalledWith('/api/companies/profile');
        expect(fetchMock).toHaveBeenCalledWith('/api/v2/me');
        expect(res?.company_name).toBe('주식회사 코빌');
        expect(res?.biz_no).toBe('1234567890');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('KST 납품일자 및 고객 사업자등록번호 파싱 정합성', () => {
      expect(resolveClientBizNo({ client_biz_no: '123-45-67890' })).toBe('123-45-67890');
      expect(resolveClientBizNo({ client: { biz_no: '987-65-43210' } })).toBe('987-65-43210');
      expect(parseDeliveryDateKst('2026-11-09T20:00:00Z')).toBe('2026-11-10');
    });
  });
});
