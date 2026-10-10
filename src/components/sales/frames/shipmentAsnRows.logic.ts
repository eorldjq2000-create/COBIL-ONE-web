export const ASN_SHIPPED_STATUSES = ['SHIPPED', 'PARTIAL_SHIPPED', 'DELIVERED'];

export function toMs(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') {
    return Number.isFinite(v) && v > 0 ? v : null;
  }
  if (v instanceof Date) {
    const ms = v.getTime();
    return !isNaN(ms) && ms > 0 ? ms : null;
  }
  if (typeof v === 'object') {
    const obj = v as Record<string, unknown>;
    if (typeof obj._seconds === 'number' && Number.isFinite(obj._seconds) && obj._seconds > 0) {
      return obj._seconds * 1000;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds) && obj.seconds > 0) {
      return obj.seconds * 1000;
    }
  }
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (!trimmed) return null;
    const parsed = Date.parse(trimmed);
    return !isNaN(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export type AsnCell =
  | { kind: 'NONE' }
  | { kind: 'PARTNER_SETUP' }
  | { kind: 'PARTNER_PAUSED' }
  | { kind: 'SEND'; partnerId: string; docId: string | null }
  | { kind: 'RESUME_PORTAL'; partnerId: string; docId: string | null }
  | { kind: 'SENDING' }
  | { kind: 'SENT'; at: number | null }
  | { kind: 'FAILED'; giveUp: boolean };

export function asnCellFor(ediInfo: any, partner: any | null, canShip: boolean): AsnCell {
  if (!partner) return { kind: 'NONE' };

  const partnerId: string = partner.id || partner.partner_id || '';
  const status: string | undefined = ediInfo?.status;
  const docId: string | null = ediInfo?.doc_id ?? null;

  let cell: AsnCell;

  if (!status || status === 'GENERATED') {
    cell = canShip ? { kind: 'SEND', partnerId, docId } : { kind: 'NONE' };
  } else if (status === 'PORTAL_EXPORTED') {
    cell = canShip ? { kind: 'RESUME_PORTAL', partnerId, docId } : { kind: 'NONE' };
  } else if (status === 'SENDING') {
    cell = { kind: 'SENDING' };
  } else if (status === 'SENT') {
    cell = { kind: 'SENT', at: toMs(ediInfo?.at) };
  } else if (status === 'FAILED') {
    cell = { kind: 'FAILED', giveUp: false };
  } else if (status === 'GIVE_UP') {
    cell = { kind: 'FAILED', giveUp: true };
  } else {
    cell = { kind: 'NONE' };
  }

  if (cell.kind === 'SEND' || cell.kind === 'RESUME_PORTAL') {
    const pStatus = partner.status;
    if (pStatus === 'SETUP') return { kind: 'PARTNER_SETUP' };
    if (pStatus === 'PAUSED') return { kind: 'PARTNER_PAUSED' };
    if (pStatus !== 'TEST' && pStatus !== 'LIVE') return { kind: 'NONE' };
  }

  return cell;
}

export interface ShipmentAsnRow {
  id: string;
  shipment_no: string;
  client_name: string;
  tracking_number: string;
  carrier_label: string;
  shipped_at_ms: number | null;
  item_names: Record<string, string>;
  partner: {
    partner_id: string;
    transport: string;
    status: string;
    client_name: string;
  } | null;
  asn: AsnCell;
}

export function buildShipmentAsnRows(
  shipments: any[],
  partners: any[],
  canShip: boolean
): ShipmentAsnRow[] {
  if (!Array.isArray(shipments)) return [];
  const safePartners = Array.isArray(partners) ? partners : [];

  const filtered = shipments.filter(
    (s) => s && ASN_SHIPPED_STATUSES.includes(s.status)
  );

  return filtered.map((s) => {
    const sClientId = typeof s.client_id === 'string' ? s.client_id.trim() : '';
    const matchedPartner = sClientId
      ? safePartners.find((p) => {
          if (!p || p.archived_at) return false;
          const pClientId = typeof p.client_id === 'string' ? p.client_id.trim() : '';
          return pClientId !== '' && pClientId === sClientId;
        })
      : null;

    const partner = matchedPartner
      ? {
          partner_id: matchedPartner.id || matchedPartner.partner_id || '',
          transport: matchedPartner.transport || '',
          status: matchedPartner.status || '',
          client_name: matchedPartner.client_name || s.client_name || '',
        }
      : null;

    const carrierLabel = s.carrier_code || s.carrier_name || '';

    const itemNames: Record<string, string> = {};
    if (Array.isArray(s.items)) {
      for (const itm of s.items) {
        if (!itm) continue;
        const itmId = String(itm.item_id || itm.id || '');
        if (itmId) {
          itemNames[itmId] = String(itm.item_name || itm.name || itmId);
        }
      }
    }

    const shippedAtMs = toMs(s.shipped_at ?? s.created_at);
    const ediData = s.edi_856 ?? null;
    const asn = asnCellFor(ediData, partner, canShip);

    return {
      id: String(s.id || ''),
      shipment_no: String(s.shipment_no || s.id || ''),
      client_name: String(s.client_name || ''),
      tracking_number: String(s.tracking_number || ''),
      carrier_label: String(carrierLabel),
      shipped_at_ms: shippedAtMs,
      item_names: itemNames,
      partner,
      asn,
    };
  });
}

export function asnCellLabel(cell: AsnCell, t: (k: string) => string): string {
  switch (cell.kind) {
    case 'NONE':
      return '';
    case 'PARTNER_SETUP':
      return t('EDI 구축 중');
    case 'PARTNER_PAUSED':
      return t('EDI 일시 중지');
    case 'SEND':
      return t('ASN 보내기');
    case 'RESUME_PORTAL':
      return t('포털 입력 대기');
    case 'SENDING':
      return t('ASN 보내는 중');
    case 'SENT':
      return t('ASN 전송됨');
    case 'FAILED':
      return cell.giveUp ? t('ASN 자동 재시도 중단') : t('ASN 실패');
    default:
      return '';
  }
}
