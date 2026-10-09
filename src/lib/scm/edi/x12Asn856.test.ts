import { describe, it, expect } from 'vitest';
import { buildAsn856, ShipmentInput, PartnerInput } from './x12Asn856';
import { validateX12Envelope } from './x12Envelope';

describe('x12Asn856 (§2-2, §8-2)', () => {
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

  it('정상 출하 데이터는 856 을 생성하고 validateX12Envelope 를 통과한다', () => {
    const res = buildAsn856(validShipment, validPartner, itemMap, {
      controlNumbers: { isa: 1, gs: 1, st: 1 },
      nowMs: 1760088600000,
    });
    expect(res.ok).toBe(true);
    if (res.ok && res.ediText) {
      expect(validateX12Envelope(res.ediText).ok).toBe(true);
      expect(res.ediText).toContain('HL*1**S');
      expect(res.ediText).toContain('HL*2*1*O');
      expect(res.ediText).toContain('HL*3*2*I');
      expect(res.ediText).toContain('LIN*1*BP*PARTNER-SKU-1');
      expect(res.ediText).toContain('SN1**10*EA');
      expect(res.ediText).toContain('*680012345678'); // 송장 하이픈 정제
    }
  });

  it('missing 코드 11종 각각에 대해 올바르게 생성을 거부한다', () => {
    // 1. NO_LINES
    expect(buildAsn856({ ...validShipment, items: [] }, validPartner, itemMap).missing).toContain('NO_LINES');
    // 2. TRACKING_MISSING
    expect(buildAsn856({ ...validShipment, tracking_number: '' }, validPartner, itemMap).missing).toContain('TRACKING_MISSING');
    // 3. CARRIER_MISSING
    expect(buildAsn856({ ...validShipment, carrier_code: '' }, validPartner, itemMap).missing).toContain('CARRIER_MISSING');
    // 4. CARRIER_UNMAPPED
    expect(buildAsn856({ ...validShipment, carrier_code: 'HANJIN' }, validPartner, itemMap).missing).toContain('CARRIER_UNMAPPED');
    // 5. SHIP_DATE_MISSING
    expect(buildAsn856({ ...validShipment, shipped_at: '' }, validPartner, itemMap).missing).toContain('SHIP_DATE_MISSING');
    // 6. ID_TOO_LONG
    expect(buildAsn856(validShipment, { ...validPartner, sender_id: '1234567890123456' }, itemMap).missing).toContain('ID_TOO_LONG');
    // 7. INVALID_CHAR
    const invalidCharShipment = { ...validShipment, items: [{ item_id: 'ITEM-1', item_name: '상품*위험', qty: 5 }] };
    expect(buildAsn856(invalidCharShipment, validPartner, itemMap).missing).toContain('INVALID_CHAR');
    // 8. QTY_INVALID (0 또는 소수 또는 음수)
    const zeroQtyShipment = { ...validShipment, items: [{ item_id: 'ITEM-1', qty: 0 }] };
    expect(buildAsn856(zeroQtyShipment, validPartner, itemMap).missing).toContain('QTY_INVALID');
    // 9. ITEM_UNMAPPED
    const unmappedShipment = { ...validShipment, items: [{ item_id: 'UNMAPPED_ITEM', qty: 5 }] };
    expect(buildAsn856(unmappedShipment, validPartner, itemMap).missing).toContain('ITEM_UNMAPPED');
    // 10. LOT_MISSING (require_lot 인데 LOT 누락)
    const lotPartner: PartnerInput = { ...validPartner, require_lot: true };
    expect(buildAsn856(validShipment, lotPartner, itemMap).missing).toContain('LOT_MISSING');
    // 11. LOT_QTY_MISMATCH (LOT 수량 합 != 품목 수량)
    const lotMismatchShipment: ShipmentInput = {
      ...validShipment,
      items: [{ item_id: 'ITEM-1', qty: 10, lots: [{ lot_number: 'LOT1', qty: 4 }] }],
    };
    expect(buildAsn856(lotMismatchShipment, lotPartner, itemMap).missing).toContain('LOT_QTY_MISMATCH');
  });

  it('송장에 공백 및 하이픈이 있어도 정제되어 통과한다', () => {
    const shipmentWithDirtyTracking: ShipmentInput = {
      ...validShipment,
      tracking_number: '  6800-1234-5678  ',
    };
    const res = buildAsn856(shipmentWithDirtyTracking, validPartner, itemMap);
    expect(res.ok).toBe(true);
    if (res.ok && res.ediText) expect(res.ediText).toContain('*680012345678');
  });

  it('운송사 코드표가 비어있으면 CARRIER_UNMAPPED 가 발생한다', () => {
    const res = buildAsn856(validShipment, { ...validPartner, carrier_map: {} }, itemMap);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.missing).toContain('CARRIER_UNMAPPED');
  });

  it('LOT 2개로 분할된 줄은 HL 품목 2개로 분기되고 수량 합이 일치한다', () => {
    const lotShipment: ShipmentInput = {
      ...validShipment,
      items: [
        {
          item_id: 'ITEM-1',
          qty: 10,
          lots: [
            { lot_number: 'LOT-A', qty: 6 },
            { lot_number: 'LOT-B', qty: 4 },
          ],
        },
      ],
    };
    const res = buildAsn856(lotShipment, { ...validPartner, require_lot: true }, itemMap);
    expect(res.ok).toBe(true);
    if (res.ok && res.ediText) {
      expect(res.ediText).toContain('HL*3*2*I');
      expect(res.ediText).toContain('LIN*1*BP*PARTNER-SKU-1*LT*LOT-A');
      expect(res.ediText).toContain('SN1**6*EA');
      expect(res.ediText).toContain('HL*4*2*I');
      expect(res.ediText).toContain('LIN*1*BP*PARTNER-SKU-1*LT*LOT-B');
      expect(res.ediText).toContain('SN1**4*EA');
    }
  });

  it('분할 출하 2건에 대해 서로 다른 제어번호가 적용된다', () => {
    const res1 = buildAsn856(validShipment, validPartner, itemMap, {
      controlNumbers: { isa: 1, gs: 1, st: 1 },
    });
    const res2 = buildAsn856(validShipment, validPartner, itemMap, {
      controlNumbers: { isa: 2, gs: 2, st: 2 },
    });
    expect(res1.ok && res2.ok).toBe(true);
    if (res1.ok && res2.ok && res1.ediText && res2.ediText) {
      expect(res1.ediText).toContain('*000000001*0*P*>');
      expect(res2.ediText).toContain('*000000002*0*P*>');
    }
  });

  it('ISA15 는 TEST 일 때 T, LIVE 일 때 P 로 설정된다', () => {
    const testRes = buildAsn856(validShipment, { ...validPartner, status: 'TEST' }, itemMap);
    const liveRes = buildAsn856(validShipment, { ...validPartner, status: 'LIVE' }, itemMap);
    if (testRes.ok && liveRes.ok && testRes.ediText && liveRes.ediText) {
      expect(testRes.ediText).toContain('*0*T*>');
      expect(liveRes.ediText).toContain('*0*P*>');
    }
  });

  it('시각이 KST 기준(UTC 15:30 -> KST 익일 00:30)으로 계산된다', () => {
    // 2026-10-10 15:30:00 UTC -> 2026-10-11 00:30:00 KST
    const utc1530Ms = Date.UTC(2026, 9, 10, 15, 30, 0);
    const res = buildAsn856(validShipment, validPartner, itemMap, {
      controlNumbers: { isa: 1, gs: 1, st: 1 },
      nowMs: utc1530Ms,
    });
    expect(res.ok).toBe(true);
    if (res.ok && res.ediText) {
      expect(res.ediText).toContain('*261011*0030*'); // ISA
      expect(res.ediText).toContain('*20261011*0030*'); // GS
    }
  });
});
