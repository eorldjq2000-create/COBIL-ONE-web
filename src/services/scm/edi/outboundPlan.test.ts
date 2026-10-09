import { describe, it, expect } from 'vitest';
import { planAsn } from './outboundPlan';

describe('outboundPlan', () => {
  const validPartner = {
    sender_id: 'SENDER01',
    receiver_id: 'RECEIVER01',
    status: 'LIVE',
    require_lot: false,
    carrier_map: { CJ: 'CJGL', EPOST: 'POST' },
    mapping_version: 1,
  };

  const validShipment = {
    id: 'SH-100',
    shipment_no: 'SHP-20261010-001',
    sales_order_no: 'SO-20261010-001',
    carrier_code: 'CJ',
    tracking_number: '1234-5678-90',
    ship_date: '2026-10-10',
    items: [
      { item_id: 'IT-A', item_name: 'Item A', qty: 10, uom: 'EA' },
    ],
  };

  const itemMapEntries = [
    { item_id: 'IT-A', partner_sku: 'PART-SKU-A', active: true },
  ];

  it('generates valid plan with can_generate true and deterministic plan_hash', () => {
    const plan1 = planAsn(validShipment, validPartner, itemMapEntries, { nowMs: 1000 });
    const plan2 = planAsn(validShipment, validPartner, itemMapEntries, { nowMs: 1000 });

    expect(plan1.can_generate).toBe(true);
    expect(plan1.missing).toEqual([]);
    expect(plan1.lines).toHaveLength(1);
    expect(plan1.lines[0]).toEqual({
      line_no: 1,
      item_id: 'IT-A',
      partner_sku: 'PART-SKU-A',
      qty: 10,
      lots: [],
    });
    expect(plan1.plan_hash).toBe(plan2.plan_hash);
  });

  it('detects missing tracking number', () => {
    const noTracking = { ...validShipment, tracking_number: '' };
    const plan = planAsn(noTracking, validPartner, itemMapEntries);
    expect(plan.can_generate).toBe(false);
    expect(plan.missing).toContain('TRACKING_MISSING');
  });

  it('detects unmapped carrier', () => {
    const unmappedCarrier = { ...validShipment, carrier_code: 'UNKNOWN_CARRIER' };
    const plan = planAsn(unmappedCarrier, validPartner, itemMapEntries);
    expect(plan.can_generate).toBe(false);
    expect(plan.missing).toContain('CARRIER_UNMAPPED');
  });

  it('detects unmapped item or inactive mapping', () => {
    const unmappedItem = { ...validShipment, items: [{ item_id: 'IT-UNKNOWN', qty: 5 }] };
    const plan = planAsn(unmappedItem, validPartner, itemMapEntries);
    expect(plan.can_generate).toBe(false);
    expect(plan.missing).toContain('ITEM_UNMAPPED');

    const inactiveMap = [{ item_id: 'IT-A', partner_sku: 'PART-A', active: false }];
    const planInactive = planAsn(validShipment, validPartner, inactiveMap);
    expect(planInactive.can_generate).toBe(false);
    expect(planInactive.missing).toContain('ITEM_UNMAPPED');
  });

  it('validates LOT when partner requires LOT', () => {
    const lotPartner = { ...validPartner, require_lot: true };
    const noLotShipment = { ...validShipment, items: [{ item_id: 'IT-A', qty: 10 }] };
    const planNoLot = planAsn(noLotShipment, lotPartner, itemMapEntries);
    expect(planNoLot.can_generate).toBe(false);
    expect(planNoLot.missing).toContain('LOT_MISSING');

    const mismatchLotShipment = {
      ...validShipment,
      items: [{ item_id: 'IT-A', qty: 10, lots: [{ lot_number: 'LOT1', qty: 8 }] }],
    };
    const planMismatch = planAsn(mismatchLotShipment, lotPartner, itemMapEntries);
    expect(planMismatch.can_generate).toBe(false);
    expect(planMismatch.missing).toContain('LOT_QTY_MISMATCH');

    const validLotShipment = {
      ...validShipment,
      items: [
        {
          item_id: 'IT-A',
          qty: 10,
          lots: [
            { lot_number: 'L1', qty: 4 },
            { lot_number: 'L2', qty: 6 },
          ],
        },
      ],
    };
    const planValidLot = planAsn(validLotShipment, lotPartner, itemMapEntries);
    expect(planValidLot.can_generate).toBe(true);
    expect(planValidLot.missing).toEqual([]);
    expect(planValidLot.lines[0].lots).toHaveLength(2);
  });

  it('detects NO_LINES when shipment items array is empty', () => {
    const emptyShipment = { ...validShipment, items: [] };
    const plan = planAsn(emptyShipment, validPartner, itemMapEntries);
    expect(plan.can_generate).toBe(false);
    expect(plan.missing).toContain('NO_LINES');
  });

  it('alters plan_hash when shipment data or mapping changes', () => {
    const basePlan = planAsn(validShipment, validPartner, itemMapEntries);

    const changedItemMap = [{ item_id: 'IT-A', partner_sku: 'PART-NEW', active: true }];
    const planNewSku = planAsn(validShipment, validPartner, changedItemMap);
    expect(planNewSku.plan_hash).not.toBe(basePlan.plan_hash);

    const changedTracking = { ...validShipment, tracking_number: '9999-9999' };
    const planNewTrk = planAsn(changedTracking, validPartner, itemMapEntries);
    expect(planNewTrk.plan_hash).not.toBe(basePlan.plan_hash);
  });
});
