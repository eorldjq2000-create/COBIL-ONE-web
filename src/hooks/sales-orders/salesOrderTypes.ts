export interface Client {
  id: string;
  client_name: string;
}

export interface Estimate {
  id: string;
  estimate_number: string;
  client_id: string;
  client_name: string;
  total_amount: number;
}

export interface SalesOrder {
  id: string;
  order_number: string;
  client_id: string;
  client_name: string;
  estimate_id: string | null;
  estimate_number: string | null;
  total_amount: number;
  delivery_date: string;
  status: "PENDING" | "SHIPPED" | "CANCELLED";
  created_at: string;
  memo?: string;
}

export interface OrderItem {
  item_name: string;
  qty: number;
  unit_price: number;
}

export function mapV2SalesOrderStatus(status: unknown): SalesOrder['status'] {
  if (status === 'FULFILLED') return 'SHIPPED';
  if (status === 'CANCELLED') return 'CANCELLED';
  return 'PENDING';
}

export function mapV2SalesOrderRow(row: any, clientNames: ReadonlyMap<string, string>): SalesOrder {
  const partyId = row.party_id ? String(row.party_id) : '';
  return {
    id: String(row.id),
    order_number: row.document_no || `SO-${String(row.id).substring(0, 8)}`,
    client_id: partyId,
    client_name: clientNames.get(partyId) || row.party_name || row.recipient_name || '',
    estimate_id: row.quotation_id || null,
    estimate_number: null,
    total_amount: Number(row.total_amount_krw ?? row.total_amount ?? 0),
    delivery_date: row.delivery_due_date || '',
    status: mapV2SalesOrderStatus(row.status),
    created_at: row.created_at || row.order_date || '',
    memo: row.memo || '',
  };
}
