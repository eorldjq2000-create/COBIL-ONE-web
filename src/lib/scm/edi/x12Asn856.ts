import { buildEnvelope, EnvelopeControlNumbers, validateX12Envelope } from './x12Envelope';
import { EdiMapping, DEFAULT_EDI_MAPPING } from './ediMapping';

export interface ShipmentLot { lot_number: string; qty: number; }
export interface ShipmentItem { item_id: string; item_name?: string; qty: number; uom?: string; lots?: ShipmentLot[]; }
export interface ShipmentInput {
  id?: string; shipment_no?: string; sales_order_id?: string; sales_order_no?: string;
  carrier_code?: string; tracking_number?: string; shipped_at?: string | number | Date; ship_date?: string;
  items: ShipmentItem[];
}
export interface PartnerInput {
  sender_id: string; receiver_id: string; status: 'SETUP' | 'TEST' | 'LIVE' | 'PAUSED';
  require_lot?: boolean; carrier_map?: Record<string, string>; mapping?: EdiMapping;
}
export interface BuildAsn856Options {
  controlNumbers: EnvelopeControlNumbers; nowMs?: number; usageIndicator?: 'P' | 'T'; itemMap?: any;
}
export interface BuildAsn856Result {
  ok: boolean;
  ediText?: string;
  controlNumbers?: { isa: string; gs: string; st: string };
  segmentCount?: number;
  missing?: string[];
}

const KST_OFFSET_MS = 32400000;

function formatKstYmd(input: string | number | Date): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input)) return input.slice(0, 10).replace(/-/g, '');
  const d = new Date(input);
  if (isNaN(d.getTime())) return '';
  const kst = new Date(d.getTime() + KST_OFFSET_MS);
  return `${kst.getUTCFullYear()}${String(kst.getUTCMonth() + 1).padStart(2, '0')}${String(kst.getUTCDate()).padStart(2, '0')}`;
}

function resolveItemSku(itemId: string, itemMap: any): string | null {
  if (!itemMap || !itemId) return null;
  const val = itemMap instanceof Map ? itemMap.get(itemId) : Array.isArray(itemMap) ? itemMap.find((x) => x.item_id === itemId) : itemMap[itemId];
  if (!val) return null;
  if (typeof val === 'string') return val;
  return val.active === false ? null : val.partner_sku || null;
}

export function buildAsn856(
  shipment: ShipmentInput,
  partner: PartnerInput,
  mappingOrItemMap?: EdiMapping | any,
  options?: BuildAsn856Options
): BuildAsn856Result {
  const missing: string[] = [];
  const mapping: EdiMapping = mappingOrItemMap && 'lin_item_qualifier' in mappingOrItemMap ? mappingOrItemMap : partner.mapping || DEFAULT_EDI_MAPPING;
  const itemMap = options?.itemMap || (mappingOrItemMap && !('lin_item_qualifier' in mappingOrItemMap) ? mappingOrItemMap : null);

  if (!shipment.items || shipment.items.length === 0) missing.push('NO_LINES');
  const rawTracking = shipment.tracking_number;
  const cleanTracking = (rawTracking || '').replace(/[\s-]/g, '');
  if (!rawTracking || typeof rawTracking !== 'string' || cleanTracking.length === 0) missing.push('TRACKING_MISSING');

  if (!shipment.carrier_code || shipment.carrier_code.trim().length === 0) missing.push('CARRIER_MISSING');
  else if (!partner.carrier_map || !partner.carrier_map[shipment.carrier_code]) missing.push('CARRIER_UNMAPPED');

  const rawDate = shipment.shipped_at || shipment.ship_date;
  const shipDateYmd = rawDate ? formatKstYmd(rawDate) : '';
  if (!shipDateYmd) missing.push('SHIP_DATE_MISSING');

  if (partner.sender_id.trim().length > 15 || partner.receiver_id.trim().length > 15) missing.push('ID_TOO_LONG');

  const checkChars = [partner.sender_id, partner.receiver_id, shipment.shipment_no || '', cleanTracking, shipment.carrier_code || ''];
  if (shipment.items) {
    shipment.items.forEach((item) => {
      checkChars.push(item.item_name || '', item.item_id);
      if (typeof item.qty !== 'number' || !Number.isInteger(item.qty) || item.qty <= 0) {
        if (!missing.includes('QTY_INVALID')) missing.push('QTY_INVALID');
      }
      const sku = resolveItemSku(item.item_id, itemMap);
      if (!sku && !missing.includes('ITEM_UNMAPPED')) missing.push('ITEM_UNMAPPED');
      if (sku) checkChars.push(sku);

      if (partner.require_lot) {
        if (!item.lots || item.lots.length === 0 || item.lots.some((l) => !l.lot_number?.trim())) {
          if (!missing.includes('LOT_MISSING')) missing.push('LOT_MISSING');
        } else {
          const lotSum = item.lots.reduce((acc, l) => acc + (l.qty || 0), 0);
          if (lotSum !== item.qty && !missing.includes('LOT_QTY_MISMATCH')) missing.push('LOT_QTY_MISMATCH');
          item.lots.forEach((l) => checkChars.push(l.lot_number));
        }
      }
    });
  }

  if (checkChars.some((v) => /[*~>^]/.test(v)) && !missing.includes('INVALID_CHAR')) missing.push('INVALID_CHAR');
  if (missing.length > 0) return { ok: false, missing };

  const controlNumbers = options?.controlNumbers || { isa: 1, gs: 1, st: 1 };
  const carrierScac = partner.carrier_map![shipment.carrier_code!];
  const shipmentNo = shipment.shipment_no || shipment.id || 'ASN001';
  const nowMs = options?.nowMs ?? 0;
  const kstNow = new Date(nowMs + KST_OFFSET_MS);
  const timeHHMM = `${String(kstNow.getUTCHours()).padStart(2, '0')}${String(kstNow.getUTCMinutes()).padStart(2, '0')}`;

  const bodySegments: string[] = [
    `BSN*00*${shipmentNo}*${shipDateYmd}*${timeHHMM}`, `DTM*011*${shipDateYmd}`, `HL*1**S`,
    `TD5**2*${carrierScac}****${cleanTracking}`, `HL*2*1*O`,
    `PRF*${shipment.sales_order_no || shipment.sales_order_id || shipmentNo}`,
  ];

  let hlId = 3;
  const linQual = mapping.lin_item_qualifier || 'BP';
  shipment.items.forEach((item, idx) => {
    const sku = resolveItemSku(item.item_id, itemMap)!;
    const uom = item.uom || 'EA';
    if (item.lots && item.lots.length > 0) {
      item.lots.forEach((lot) => {
        bodySegments.push(`HL*${hlId}*2*I`, `LIN*${idx + 1}*${linQual}*${sku}*LT*${lot.lot_number}`, `SN1**${lot.qty}*${uom}`);
        hlId++;
      });
    } else {
      bodySegments.push(`HL*${hlId}*2*I`, `LIN*${idx + 1}*${linQual}*${sku}`, `SN1**${item.qty}*${uom}`);
      hlId++;
    }
  });

  const ediText = buildEnvelope({
    senderId: partner.sender_id, receiverId: partner.receiver_id,
    senderQualifier: mapping.isa_sender_qualifier, receiverQualifier: mapping.isa_receiver_qualifier,
    usageIndicator: options?.usageIndicator || (partner.status === 'TEST' ? 'T' : 'P'),
    controlNumbers, functionalId: 'SH', txType: '856', bodySegments, nowMs,
    isaVersion: mapping.isa_version, gsVersion: mapping.gs_version,
  });

  const validation = validateX12Envelope(ediText);
  if (!validation.ok) return { ok: false, missing: ['CONTROL_MISMATCH'] };

  return {
    ok: true, ediText,
    controlNumbers: { isa: String(controlNumbers.isa).padStart(9, '0'), gs: String(controlNumbers.gs), st: String(controlNumbers.st).padStart(4, '0') },
    segmentCount: validation.segmentCount || 0,
  };
}
