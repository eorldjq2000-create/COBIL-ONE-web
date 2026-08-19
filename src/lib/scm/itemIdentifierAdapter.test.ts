import { describe, it, expect } from 'vitest';
import { normalizeItemIdentifier, normalizeLotIdentifier } from './itemIdentifierAdapter';

describe('itemIdentifierAdapter - Cross-module ID normalization', () => {
  it('생산 마스터 형식(matCode)을 표준 형식으로 정규화한다', () => {
    const raw = {
      matCode: 'PROD-BOLT-01',
      matName: '고장력 볼트 M10',
      unit: 'EA',
      spec: 'M10x50',
    };

    const res = normalizeItemIdentifier(raw);
    expect(res.canonicalCode).toBe('PROD-BOLT-01');
    expect(res.matCode).toBe('PROD-BOLT-01');
    expect(res.skuCode).toBe('PROD-BOLT-01');
    expect(res.itemName).toBe('고장력 볼트 M10');
    expect(res.unit).toBe('EA');
    expect(res.spec).toBe('M10x50');
  });

  it('창고 SKU 형식(sku_code)을 표준 형식으로 정규화한다', () => {
    const raw = {
      sku_code: 'WH-ITEM-999',
      itemName: '포장용 완충재',
    };

    const res = normalizeItemIdentifier(raw);
    expect(res.canonicalCode).toBe('WH-ITEM-999');
    expect(res.skuCode).toBe('WH-ITEM-999');
    expect(res.itemName).toBe('포장용 완충재');
  });

  it('빈 객체나 유효하지 않은 입력 시 안전한 기본값을 반환한다', () => {
    const res = normalizeItemIdentifier(null);
    expect(res.canonicalCode).toBe('UNKNOWN');
    expect(res.itemName).toBe('미지정 품목');
  });

  it('LOT 식별자(lot_id vs lot_number)를 표준 규격으로 매핑한다', () => {
    const rawLot = {
      lot_id: 'LOT_DOC_123',
      lot_number: 'LOT-202608-A',
      expiration_date: '2027-12-31',
    };

    const res = normalizeLotIdentifier(rawLot);
    expect(res.canonicalLotId).toBe('LOT_DOC_123');
    expect(res.lotNumber).toBe('LOT-202608-A');
    expect(res.expirationDate).toBe('2027-12-31');
  });
});
