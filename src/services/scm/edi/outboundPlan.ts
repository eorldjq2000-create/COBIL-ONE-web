import crypto from 'crypto';
import {
  buildAsn856,
  ShipmentInput,
  PartnerInput,
  ShipmentItem,
  ShipmentLot,
} from '@/lib/scm/edi/x12Asn856';
import type { EdiItemMapEntry } from '@/lib/scm/edi/linkLines';

export interface PlanAsnLine {
  line_no: number;
  item_id: string;
  partner_sku: string;
  qty: number;
  lots: ShipmentLot[];
}

export interface PlanAsnResult {
  lines: PlanAsnLine[];
  missing: string[];
  can_generate: boolean;
  plan_hash: string;
}

export interface PlanAsnOptions {
  nowMs?: number;
}

export function toShipmentInput(shipment: any): ShipmentInput {
  const items: ShipmentItem[] = (Array.isArray(shipment?.items) ? shipment.items : []).map(
    (it: any) => {
      const lots: ShipmentLot[] = Array.isArray(it?.lots)
        ? it.lots.map((l: any) => ({
            lot_number: String(l?.lot_number || l?.lot_no || '').trim(),
            qty: Number(l?.qty ?? l?.quantity ?? 0),
          }))
        : [];
      return {
        item_id: String(it?.item_id || it?.id || '').trim(),
        item_name: it?.item_name ? String(it.item_name).trim() : undefined,
        qty: Number(it?.qty ?? it?.quantity ?? 0),
        uom: it?.uom ? String(it.uom).trim() : 'EA',
        lots: lots.length > 0 ? lots : undefined,
      };
    }
  );

  return {
    id: shipment?.id ? String(shipment.id) : undefined,
    shipment_no: shipment?.shipment_no ? String(shipment.shipment_no).trim() : undefined,
    sales_order_id: shipment?.sales_order_id ? String(shipment.sales_order_id) : undefined,
    sales_order_no: shipment?.sales_order_no ? String(shipment.sales_order_no).trim() : undefined,
    carrier_code: shipment?.carrier_code ? String(shipment.carrier_code).trim() : undefined,
    tracking_number: shipment?.tracking_number ? String(shipment.tracking_number).trim() : undefined,
    shipped_at: shipment?.shipped_at,
    ship_date: shipment?.ship_date ? String(shipment.ship_date).trim() : undefined,
    items,
  };
}

export function toPartnerInput(partner: any): PartnerInput {
  return {
    sender_id: String(partner?.sender_id || '').trim(),
    receiver_id: String(partner?.receiver_id || '').trim(),
    status: partner?.status || 'SETUP',
    require_lot: Boolean(partner?.require_lot),
    carrier_map: partner?.carrier_map || {},
    mapping: partner?.mapping,
  };
}

export function resolvePartnerSku(itemId: string, itemMapEntries: EdiItemMapEntry[] | any): string | null {
  if (!itemMapEntries || !itemId) return null;
  if (itemMapEntries instanceof Map) {
    const val = itemMapEntries.get(itemId);
    if (!val) return null;
    if (typeof val === 'string') return val;
    return val.active === false ? null : val.partner_sku || null;
  }
  if (Array.isArray(itemMapEntries)) {
    const entry = itemMapEntries.find((x: any) => x.item_id === itemId);
    if (!entry || entry.active === false) return null;
    return entry.partner_sku || null;
  }
  const entry = itemMapEntries[itemId];
  if (!entry) return null;
  if (typeof entry === 'string') return entry;
  return entry.active === false ? null : entry.partner_sku || null;
}

export function computePlanHash(
  shipmentInput: ShipmentInput,
  partner: any,
  lines: PlanAsnLine[]
): string {
  const normLines = lines.map((l) => ({
    line_no: l.line_no,
    item_id: l.item_id,
    partner_sku: l.partner_sku,
    qty: l.qty,
    lots: l.lots.map((lot) => ({ lot_number: lot.lot_number, qty: lot.qty })),
  }));

  const payload = {
    carrier_code: shipmentInput.carrier_code || '',
    tracking_number: (shipmentInput.tracking_number || '').replace(/[\s-]/g, ''),
    ship_date: shipmentInput.ship_date || shipmentInput.shipped_at || '',
    lines: normLines,
    mapping_version: partner?.mapping_version || 1,
    require_lot: Boolean(partner?.require_lot),
    carrier_map: partner?.carrier_map || {},
  };

  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function planAsn(
  shipment: any,
  partner: any,
  itemMapEntries: EdiItemMapEntry[] | any,
  options?: PlanAsnOptions
): PlanAsnResult {
  const shipmentInput = toShipmentInput(shipment);
  const partnerInput = toPartnerInput(partner);
  const nowMs = options?.nowMs ?? 0;

  const lines: PlanAsnLine[] = shipmentInput.items.map((it, idx) => ({
    line_no: idx + 1,
    item_id: it.item_id,
    partner_sku: resolvePartnerSku(it.item_id, itemMapEntries) || '',
    qty: it.qty,
    lots: it.lots || [],
  }));

  const buildRes = buildAsn856(shipmentInput, partnerInput, itemMapEntries, {
    controlNumbers: { isa: 0, gs: 0, st: 0 },
    nowMs,
  });

  const missing = buildRes.missing || [];
  const can_generate = Boolean(buildRes.ok && missing.length === 0);
  const plan_hash = computePlanHash(shipmentInput, partner, lines);

  return {
    lines,
    missing,
    can_generate,
    plan_hash,
  };
}
