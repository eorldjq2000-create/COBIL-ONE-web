import { auth } from '@/lib/firebase';
import { getPortalErrorMessage } from './errorMap';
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
  PortalOrderDetailView,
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

export async function portalFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers || {});
  if (!headers.has('Content-Type') && options?.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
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
  body: PortalPasswordRequest,
  idempotencyKey?: string
): Promise<PortalPasswordResponse> {
  const headers: Record<string, string> = {};
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  return portalFetch<PortalPasswordResponse>('/api/portal/auth/password', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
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
  const url = cursor ? `/api/portal/orders?cursor=${encodeURIComponent(cursor)}` : '/api/portal/orders';
  return portalFetch<PortalOrdersResponse>(url);
}

export async function fetchPortalOrderDetail(id: string): Promise<PortalOrderDetailView> {
  return portalFetch<PortalOrderDetailView>(`/api/portal/orders/${encodeURIComponent(id)}`);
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
