import { describe, expect, it } from 'vitest';
import { buildAsn856, ShipmentInput, PartnerInput } from './x12Asn856';

describe('x12Asn856 segments parity test (E-12, §2-13, §8-16)', () => {
  const validPartner: PartnerInput = {
    sender_id: 'COBIL_SENDER',
    receiver_id: 'BUYER_RCV',
    status: 'LIVE',
    carrier_map: { CJ: 'CJGL', EPOST: 'EPST' },
  };

  const validShipment: ShipmentInput = {
    id: 'SHP-001',
    shipment_no: 'SHP20261010-01',
    sales_order_no: 'SO-1001',
    carrier_code: 'CJ',
    tracking_number: '6800-1234-5678',
    shipped_at: '2026-10-10',
    items: [
      { item_id: 'ITEM-1', item_name: '상품 1', qty: 10, uom: 'EA' },
    ],
  };

  const itemMap = new Map([
    ['ITEM-1', { partner_sku: 'PARTNER-SKU-1' }],
    ['ITEM-2', { partner_sku: 'PARTNER-SKU-2' }],
  ]);

  it('정상 1품목: 모든 주요 세그먼트(ISA, GS, ST, BSN, DTM, TD5, PRF, LIN, SN1, SE)를 포함한다', () => {
    const res = buildAsn856(validShipment, validPartner, itemMap, {
      controlNumbers: { isa: 1, gs: 1, st: 1 },
      nowMs: 1760088600000,
    });

    expect(res.ok).toBe(true);
    expect(res.ediText).toBeDefined();
    const text = res.ediText || '';

    expect(text).toContain('ISA*00*          *00*          *ZZ*COBIL_SENDER   *ZZ*BUYER_RCV      *');
    expect(text).toContain('GS*SH*COBIL_SENDER*BUYER_RCV*');
    expect(text).toContain('ST*856*0001');
    expect(text).toContain('BSN*00*SHP20261010-01*20261010*');
    expect(text).toContain('DTM*011*20261010');
    expect(text).toContain('TD5**2*CJGL****680012345678');
    expect(text).toContain('PRF*SO-1001');
    expect(text).toContain('LIN*1*BP*PARTNER-SKU-1');
    expect(text).toContain('SN1**10*EA');
    expect(text).toContain('SE*11*0001');
  });

  it('2품목: LIN 2번, SN1 5개, 총 14개 세그먼트(SE*14*0001)를 생성한다', () => {
    const twoItemShipment: ShipmentInput = {
      ...validShipment,
      items: [
        { item_id: 'ITEM-1', item_name: '상품 1', qty: 10, uom: 'EA' },
        { item_id: 'ITEM-2', item_name: '상품 2', qty: 5, uom: 'EA' },
      ],
    };

    const res = buildAsn856(twoItemShipment, validPartner, itemMap, {
      controlNumbers: { isa: 1, gs: 1, st: 1 },
      nowMs: 1760088600000,
    });

    expect(res.ok).toBe(true);
    const text = res.ediText || '';

    expect(text).toContain('LIN*2*BP*PARTNER-SKU-2');
    expect(text).toContain('SN1**5*EA');
    expect(text).toContain('SE*14*0001');
  });

  it('변형 입력: 공백/하이픈 송장 정제 및 TD5 끝 680012345678 유지', () => {
    const shipmentSpace: ShipmentInput = {
      ...validShipment,
      tracking_number: '6800 1234 5678',
    };
    const resSpace = buildAsn856(shipmentSpace, validPartner, itemMap, {
      controlNumbers: { isa: 1, gs: 1, st: 1 },
      nowMs: 1760088600000,
    });
    expect(resSpace.ok).toBe(true);
    expect(resSpace.ediText).toContain('TD5**2*CJGL****680012345678');

    const shipmentHyphen: ShipmentInput = {
      ...validShipment,
      tracking_number: '6800-1234-5678',
    };
    const resHyphen = buildAsn856(shipmentHyphen, validPartner, itemMap, {
      controlNumbers: { isa: 1, gs: 1, st: 1 },
      nowMs: 1760088600000,
    });
    expect(resHyphen.ok).toBe(true);
    expect(resHyphen.ediText).toContain('TD5**2*CJGL****680012345678');
  });

  it('변형 입력: 송장에 금지 문자(*) 포함 시 ok: false, INVALID_CHAR 반환 및 ediText 없음', () => {
    const invalidShipment: ShipmentInput = {
      ...validShipment,
      tracking_number: '6800*1234*5678',
    };
    const res = buildAsn856(invalidShipment, validPartner, itemMap, {
      controlNumbers: { isa: 1, gs: 1, st: 1 },
      nowMs: 1760088600000,
    });
    expect(res.ok).toBe(false);
    expect(res.missing).toContain('INVALID_CHAR');
    expect(res.ediText).toBeUndefined();
  });

  it('변형 입력: controlNumbers st: 7 전달 시 ST*856*0007 생성', () => {
    const res = buildAsn856(validShipment, validPartner, itemMap, {
      controlNumbers: { isa: 12, gs: 3, st: 7 },
      nowMs: 1760088600000,
    });
    expect(res.ok).toBe(true);
    expect(res.ediText).toContain('ST*856*0007');
  });
});
