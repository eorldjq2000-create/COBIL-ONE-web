import { portalFetch } from './portalApi';
import type {
  PortalShipmentsResponse,
  PortalDeliveryNoteView,
  PortalInvoicesResponse,
  PortalLedgerResponse,
} from './types';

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
