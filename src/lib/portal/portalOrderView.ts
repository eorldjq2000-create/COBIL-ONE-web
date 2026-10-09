import { formatKstDate } from '@/lib/kst';
import { portalOrderStage, PortalOrderStage, PortalShipmentStageInput } from './portalOrderStage';

export interface PortalOrderItemView {
  item_name: string;
  spec: string;
  qty: number;
  unit_price: number;
  amount: number;
  shipped_qty: number;
}

export interface PortalOrderShipmentView {
  shipment_no: string;
  status: string;
  created_at: string;
}

export interface PortalOrderSummaryView {
  id: string;
  order_number: string;
  created_at: string;
  total_amount: number;
  stage: PortalOrderStage;
  item_count: number;
}

export interface PortalOrderDetailView {
  id: string;
  order_number: string;
  created_at: string;
  total_amount: number;
  stage: PortalOrderStage;
  items: PortalOrderItemView[];
  shipments: PortalOrderShipmentView[];
}

export function toPortalOrderItemView(raw: Record<string, unknown>): PortalOrderItemView {
  const qty = Number(raw.qty ?? raw.quantity ?? 0);
  const unitPrice = Number(raw.unit_price ?? raw.price ?? 0);
  const calculatedAmount = qty * unitPrice;
  const rawAmount = raw.amount !== undefined && raw.amount !== null ? Number(raw.amount) : calculatedAmount;
  const shippedQty = Number(raw.shipped_qty ?? raw.delivered_qty ?? 0);

  return {
    item_name: String(raw.item_name || raw.name || ''),
    spec: String(raw.spec || raw.specification || ''),
    qty: isNaN(qty) ? 0 : qty,
    unit_price: isNaN(unitPrice) ? 0 : unitPrice,
    amount: isNaN(rawAmount) ? 0 : rawAmount,
    shipped_qty: isNaN(shippedQty) ? 0 : shippedQty,
  };
}

export function toPortalOrderShipmentView(raw: Record<string, unknown>): PortalOrderShipmentView {
  const rawDate = raw.created_at;
  const formattedDate = formatKstDate(rawDate as any);

  return {
    shipment_no: String(raw.shipment_no || raw.shipment_number || raw.tracking_number || raw.id || ''),
    status: String(raw.status || ''),
    created_at: formattedDate,
  };
}

export function toPortalOrderSummaryView(
  order: Record<string, unknown> & { id: string },
  shipments?: PortalShipmentStageInput[] | null
): PortalOrderSummaryView {
  const rawItems = Array.isArray(order.items) ? order.items : [];
  const itemCount = typeof order.item_count === 'number'
    ? order.item_count
    : rawItems.length;

  return {
    id: String(order.id),
    order_number: String(order.order_number || order.order_no || ''),
    created_at: formatKstDate(order.created_at as any),
    total_amount: Number(order.total_amount ?? order.totalAmount ?? 0) || 0,
    stage: portalOrderStage(order, shipments),
    item_count: itemCount,
  };
}

export function toPortalOrderDetailView(
  order: Record<string, unknown> & { id: string },
  fallbackSubItems?: Array<Record<string, unknown>>,
  shipments?: Array<Record<string, unknown>>
): PortalOrderDetailView {
  const rawOrderItems = Array.isArray(order.items) && order.items.length > 0
    ? order.items
    : (fallbackSubItems || []);

  const items = rawOrderItems.map(item => toPortalOrderItemView(item as Record<string, unknown>));
  const mappedShipments = (shipments || []).map(s => toPortalOrderShipmentView(s));

  return {
    id: String(order.id),
    order_number: String(order.order_number || order.order_no || ''),
    created_at: formatKstDate(order.created_at as any),
    total_amount: Number(order.total_amount ?? order.totalAmount ?? 0) || 0,
    stage: portalOrderStage(order, shipments),
    items,
    shipments: mappedShipments,
  };
}
