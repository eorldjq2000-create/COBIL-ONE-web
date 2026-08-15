import { DocumentData, QueryDocumentSnapshot } from "firebase/firestore";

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

export function mapSalesOrderDoc(d: QueryDocumentSnapshot<DocumentData> | { id: string; data: () => any }): SalesOrder {
  const data = d.data();
  return {
    id: d.id,
    order_number: data.order_number || `SO-${d.id.substring(0, 8)}`,
    client_id: data.client_id || "",
    client_name: data.client_name || "",
    estimate_id: data.estimate_id || null,
    estimate_number: data.estimate_number || null,
    total_amount: data.total_amount ?? 0,
    delivery_date: data.delivery_date || "",
    status: data.status || "PENDING",
    created_at: data.created_at?.toDate ? data.created_at.toDate().toISOString() : (typeof data.created_at === 'string' ? data.created_at : new Date().toISOString()),
    memo: data.memo || ""
  };
}
