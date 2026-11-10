import { auth } from '@/lib/firebase';
import { changePassword } from '@/lib/v2/auth';
import { getPortalErrorMessage } from './errorMap';
import { portalOrderStage } from '../portalOrderStage';
import type {
  PortalLoginRequest,
  PortalLoginResponse,
  PortalPasswordRequest,
  PortalPasswordResponse,
  PortalMeResponse,
  PortalPatchMeRequest,
  PortalPatchMeResponse,
  PortalSummaryResponse,
  PortalOrdersResponse,
  PortalOrderSummaryView,
  PortalOrderDetailView,
  PortalOrderStage,
  PortalShipmentsResponse,
  PortalDeliveryNoteView,
  PortalInvoicesResponse,
  PortalLedgerResponse,
  PortalApiErrorBody,
} from './types';

export class PortalApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly userMessage: string;

  constructor(status: number, code: string, message?: string) {
    const userMessage = getPortalErrorMessage(code);
    super(message || userMessage);
    this.name = 'PortalApiClientError';
    this.status = status;
    this.code = code;
    this.userMessage = userMessage;
  }
}

export async function getPortalAuthToken(): Promise<string | null> {
  const currentUser = auth?.currentUser;
  if (!currentUser) return null;
  return currentUser.getIdToken();
}

let testPortalCompanyId: string | null = null;
export function setPortalCompanyIdForTest(companyId: string | null): void {
  testPortalCompanyId = companyId;
}

export async function portalFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers || {});
  if (!headers.has('Content-Type') && options?.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }

  if (!headers.has('x-company-id') && testPortalCompanyId) {
    headers.set('x-company-id', testPortalCompanyId);
  }

  if (!headers.has('Authorization')) {
    const token = await getPortalAuthToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  headers.forEach((value, key) => {
    (headers as any)[key] = value;
  });
  if (options?.headers && typeof options.headers === 'object' && !(options.headers instanceof Headers) && !Array.isArray(options.headers)) {
    for (const [k, v] of Object.entries(options.headers)) {
      if (typeof v === 'string') {
        headers.set(k, v);
        (headers as any)[k] = v;
      }
    }
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let errBody: PortalApiErrorBody = {};
    try {
      errBody = await res.json();
    } catch {
      errBody = {};
    }
    const code = errBody.code || errBody.error || (res.status === 401 ? 'SESSION_EXPIRED' : 'INTERNAL_SERVER_ERROR');
    throw new PortalApiClientError(res.status, code, errBody.message);
  }

  return res.json() as Promise<T>;
}

export async function portalLogin(body: PortalLoginRequest): Promise<PortalLoginResponse> {
  return portalFetch<PortalLoginResponse>('/api/portal/auth/login', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function portalLogout(): Promise<{ ok: boolean }> {
  return portalFetch<{ ok: boolean }>('/api/portal/auth/logout', {
    method: 'POST',
  });
}

export async function portalChangePassword(
  body: PortalPasswordRequest
): Promise<{ ok: boolean }> {
  await changePassword(body.current_password, body.new_password);
  return { ok: true };
}

export async function fetchPortalMe(): Promise<PortalMeResponse> {
  return portalFetch<PortalMeResponse>('/api/portal/me');
}

export async function patchPortalMe(
  body: PortalPatchMeRequest,
  idempotencyKey?: string
): Promise<PortalPatchMeResponse> {
  const headers: Record<string, string> = {};
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  return portalFetch<PortalPatchMeResponse>('/api/v2/portal/me', {
    method: 'PATCH',
    headers,
    body: JSON.stringify(body),
  });
}

export async function fetchPortalSummary(): Promise<PortalSummaryResponse> {
  return portalFetch<PortalSummaryResponse>('/api/portal/summary');
}

export async function fetchPortalOrders(cursor?: string): Promise<PortalOrdersResponse> {
  const url = cursor ? `/api/v2/portal/orders?cursor=${encodeURIComponent(cursor)}` : '/api/v2/portal/orders';
  const data = await portalFetch<any>(url);
  const rawList = Array.isArray(data?.orders)
    ? data.orders
    : (Array.isArray(data?.rows) ? data.rows : (Array.isArray(data) ? data : []));

  const orders: PortalOrderSummaryView[] = rawList.map((row: any) => ({
    id: String(row.id || ''),
    order_number: String(row.order_number || row.document_no || row.order_no || row.id || ''),
    created_at: String(row.created_at || row.order_date || ''),
    total_amount: Number(row.total_amount ?? row.total_amount_krw ?? 0),
    stage: (row.stage as PortalOrderStage) || portalOrderStage({ status: row.status }, row.shipments),
    item_count: typeof row.item_count === 'number'
      ? row.item_count
      : (Array.isArray(row.items) ? row.items.length : (Array.isArray(row.lines) ? row.lines.length : 0)),
  }));

  return { orders, next_cursor: data?.next_cursor };
}

export async function fetchPortalOrderDetail(id: string): Promise<PortalOrderDetailView> {
  const data = await portalFetch<any>(`/api/v2/portal/orders/${encodeURIComponent(id)}`);
  const rawItems = Array.isArray(data?.items) ? data.items : (Array.isArray(data?.lines) ? data.lines : []);
  const rawShipments = Array.isArray(data?.shipments) ? data.shipments : [];

  return {
    id: String(data?.id || id),
    order_number: String(data?.order_number || data?.document_no || data?.order_no || data?.id || id),
    created_at: String(data?.created_at || data?.order_date || ''),
    total_amount: Number(data?.total_amount ?? data?.total_amount_krw ?? 0),
    stage: (data?.stage as PortalOrderStage) || portalOrderStage({ status: data?.status }, rawShipments),
    items: rawItems.map((item: any) => ({
      item_name: String(item.item_name || item.name || item.item_id || ''),
      spec: String(item.spec || item.specification || ''),
      qty: Number(item.qty ?? item.quantity ?? 0),
      unit_price: Number(item.unit_price ?? item.unit_price_krw ?? 0),
      amount: Number(item.amount ?? item.supply_amount_krw ?? (Number(item.qty ?? item.quantity ?? 0) * Number(item.unit_price ?? item.unit_price_krw ?? 0))),
      shipped_qty: Number(item.shipped_qty ?? item.delivered_qty ?? 0),
    })),
    shipments: rawShipments.map((s: any) => ({
      shipment_no: String(s.shipment_no || s.document_no || s.tracking_no || s.id || ''),
      status: String(s.status || ''),
      created_at: String(s.created_at || s.shipped_at || ''),
    })),
  };
}

export async function fetchPortalShipments(cursor?: string): Promise<PortalShipmentsResponse> {
  const url = cursor ? `/api/portal/shipments?cursor=${encodeURIComponent(cursor)}` : '/api/portal/shipments';
  return portalFetch<PortalShipmentsResponse>(url);
}

export async function fetchPortalDeliveryNote(id: string): Promise<PortalDeliveryNoteView> {
  return portalFetch<PortalDeliveryNoteView>(`/api/portal/shipments/${encodeURIComponent(id)}/delivery-note`);
}

export async function fetchPortalInvoices(cursor?: string): Promise<PortalInvoicesResponse> {
  const url = cursor ? `/api/portal/invoices?cursor=${encodeURIComponent(cursor)}` : '/api/portal/invoices';
  return portalFetch<PortalInvoicesResponse>(url);
}

export async function fetchPortalLedger(from?: string, to?: string): Promise<PortalLedgerResponse> {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const q = params.toString();
  const url = q ? `/api/v2/portal/ledger?${q}` : '/api/v2/portal/ledger';
  return portalFetch<PortalLedgerResponse>(url);
}
