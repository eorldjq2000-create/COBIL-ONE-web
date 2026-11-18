import { portalFetch, portalPageUrl } from './portalApi';
import type {
  PortalShipmentsResponse,
  PortalDeliveryNoteView,
  PortalInvoicesResponse,
  PortalLedgerResponse,
} from './types';

export async function fetchPortalShipments(page = 0): Promise<PortalShipmentsResponse> {
  return portalFetch<PortalShipmentsResponse>(portalPageUrl('/api/v2/portal/shipments', page));
}

export async function fetchPortalDeliveryNote(id: string): Promise<PortalDeliveryNoteView> {
  return portalFetch<PortalDeliveryNoteView>(`/api/v2/portal/shipments/${encodeURIComponent(id)}/delivery-note`);
}

export async function fetchPortalInvoices(page = 0): Promise<PortalInvoicesResponse> {
  return portalFetch<PortalInvoicesResponse>(portalPageUrl('/api/v2/portal/invoices', page));
}

export async function fetchPortalLedger(from?: string, to?: string): Promise<PortalLedgerResponse> {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const q = params.toString();
  const url = q ? `/api/v2/portal/ledger?${q}` : '/api/v2/portal/ledger';
  return portalFetch<PortalLedgerResponse>(url);
}
