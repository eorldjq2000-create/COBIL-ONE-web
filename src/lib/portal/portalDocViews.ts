import { formatKstDate } from '@/lib/kst';
import { portalTrackingUrl } from './trackingUrl';
import type { LedgerEntry } from '@/lib/sales/receivableLedger';

export interface PortalShipmentSummaryView {
  id?: string;
  shipment_no: string;
  order_number?: string;
  created_at: string;
  status: string;
  carrier_name: string;
  tracking_number: string;
  tracking_url?: string;
  delivered_at?: string;
}

export interface PortalDeliveryNoteItemView {
  item_name: string;
  spec?: string;
  qty: number;
  unit_price: number;
  amount: number;
}

export interface PortalDeliveryNoteSellerView {
  company_name: string;
  biz_no?: string;
  ceo_name?: string;
  address?: string;
  phone?: string;
}

export interface PortalDeliveryNoteClientView {
  client_id: string;
  client_name: string;
}

export interface PortalDeliveryNoteView {
  id: string;
  shipment_no: string;
  shipped_at: string;
  seller: PortalDeliveryNoteSellerView;
  client: PortalDeliveryNoteClientView;
  items: PortalDeliveryNoteItemView[];
  total_amount: number;
}

export interface PortalInvoiceSummaryView {
  id?: string;
  date: string;
  supply_amount: number;
  tax_amount: number;
  total: number;
  status: string;
  app_no: string;
}

export interface PortalLedgerEntryView {
  date: string;
  type: 'SALE' | 'COLLECTION' | 'RETURN';
  amount: number;
  balance: number;
  ref_no?: string;
}

export function toPortalShipmentSummaryView(
  raw: Record<string, unknown>,
  id?: string
): PortalShipmentSummaryView {
  const carrierName = String(raw.carrier_name || raw.carrier || '');
  const trackingNumber = String(raw.tracking_number || '');
  const trackingUrl = portalTrackingUrl(carrierName, trackingNumber);

  const view: PortalShipmentSummaryView = {
    ...(raw.id || id ? { id: String(raw.id || id) } : {}),
    shipment_no: String(raw.shipment_no || raw.shipment_number || raw.tracking_number || raw.id || id || ''),
    created_at: formatKstDate(raw.created_at as any),
    status: String(raw.status || ''),
    carrier_name: carrierName,
    tracking_number: trackingNumber,
  };

  const orderNumber = raw.order_number || raw.order_no;
  if (orderNumber) {
    view.order_number = String(orderNumber);
  }

  if (trackingUrl) {
    view.tracking_url = trackingUrl;
  }

  if (raw.delivered_at) {
    const formattedDelivered = formatKstDate(raw.delivered_at as any);
    if (formattedDelivered) {
      view.delivered_at = formattedDelivered;
    }
  }

  return view;
}

export function toPortalDeliveryNoteView(params: {
  shipment: Record<string, unknown> & { id?: string };
  sellerProfile?: Record<string, unknown>;
  client: { client_id: string; client_name: string };
}): PortalDeliveryNoteView {
  const profile = params.sellerProfile || {};
  const seller: PortalDeliveryNoteSellerView = {
    company_name: String(profile.company_name || ''),
  };
  if (profile.biz_no) seller.biz_no = String(profile.biz_no);
  if (profile.ceo_name) seller.ceo_name = String(profile.ceo_name);
  if (profile.address) seller.address = String(profile.address);
  if (profile.phone) seller.phone = String(profile.phone);

  const rawItems = Array.isArray(params.shipment.items) ? params.shipment.items : [];
  const items: PortalDeliveryNoteItemView[] = rawItems.map(item => {
    const rawItem = (item || {}) as Record<string, unknown>;
    const qty = Number(rawItem.qty ?? rawItem.quantity ?? 0) || 0;
    const unitPrice = Number(rawItem.unit_price ?? rawItem.price ?? 0) || 0;
    const calcAmount = qty * unitPrice;
    const amount = rawItem.amount !== undefined && rawItem.amount !== null
      ? (Number(rawItem.amount) || 0)
      : calcAmount;

    const itemView: PortalDeliveryNoteItemView = {
      item_name: String(rawItem.item_name || rawItem.name || ''),
      qty,
      unit_price: unitPrice,
      amount,
    };
    if (rawItem.spec) itemView.spec = String(rawItem.spec);
    return itemView;
  });

  const totalAmount = items.reduce((sum, it) => sum + it.amount, 0);
  const shippedAt = formatKstDate((params.shipment.shipped_at || params.shipment.created_at) as any);

  return {
    id: String(params.shipment.id || ''),
    shipment_no: String(params.shipment.shipment_no || params.shipment.tracking_number || params.shipment.id || ''),
    shipped_at: shippedAt,
    seller,
    client: {
      client_id: params.client.client_id,
      client_name: params.client.client_name,
    },
    items,
    total_amount: totalAmount,
  };
}

export function toPortalInvoiceSummaryView(
  raw: Record<string, unknown>,
  id?: string
): PortalInvoiceSummaryView {
  const supplyAmount = Number(raw.supply_amount ?? 0) || 0;
  const taxAmount = Number(raw.tax_amount ?? 0) || 0;
  const total = Number(raw.total ?? (supplyAmount + taxAmount)) || 0;
  const dateStr = raw.date ? String(raw.date).slice(0, 10) : formatKstDate(raw.created_at as any);

  return {
    ...(raw.id || id ? { id: String(raw.id || id) } : {}),
    date: dateStr,
    supply_amount: supplyAmount,
    tax_amount: taxAmount,
    total,
    status: String(raw.status || ''),
    app_no: String(raw.app_no || raw.approval_no || ''),
  };
}

export function toPortalLedgerEntryView(entry: LedgerEntry): PortalLedgerEntryView {
  const dateStr = entry.occurred_at ? entry.occurred_at.slice(0, 10) : '';
  const result: PortalLedgerEntryView = {
    date: dateStr,
    type: entry.type,
    amount: entry.amount,
    balance: entry.balance,
  };
  if (entry.ref_id) {
    result.ref_no = String(entry.ref_id);
  }
  return result;
}
