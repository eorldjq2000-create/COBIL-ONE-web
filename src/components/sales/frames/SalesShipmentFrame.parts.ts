export type ApiFetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  code: string | null;
}

export const SHIPMENTS_URL = '/api/logistics/shipments';
export const EDI_PARTNERS_URL = '/api/scm/edi/partners';
export const ASN_PREVIEW_URL = '/api/scm/edi/outbound/preview';
export const ASN_GENERATE_URL = '/api/scm/edi/outbound';

async function parseResponse<T>(res: Response): Promise<ApiResult<T>> {
  try {
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      return { ok: true, status: res.status, data: body as T, code: null };
    }
    const code = body.code ?? body.error ?? 'INTERNAL_ERROR';
    return { ok: false, status: res.status, data: null, code: String(code) };
  } catch {
    return { ok: false, status: res.status, data: null, code: 'INTERNAL_ERROR' };
  }
}

export async function fetchShipments(apiFetch: ApiFetch): Promise<ApiResult<{ shipments: any[] }>> {
  try {
    const res = await apiFetch(SHIPMENTS_URL);
    return await parseResponse<{ shipments: any[] }>(res);
  } catch {
    return { ok: false, status: 0, data: null, code: 'NETWORK_ERROR' };
  }
}

export async function fetchEdiPartners(apiFetch: ApiFetch): Promise<ApiResult<{ partners: any[] }>> {
  try {
    const res = await apiFetch(EDI_PARTNERS_URL);
    return await parseResponse<{ partners: any[] }>(res);
  } catch {
    return { ok: false, status: 0, data: null, code: 'NETWORK_ERROR' };
  }
}

export async function requestAsnPreview(apiFetch: ApiFetch, shipmentId: string): Promise<ApiResult<any>> {
  try {
    const res = await apiFetch(ASN_PREVIEW_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipment_id: shipmentId }),
    });
    return await parseResponse<any>(res);
  } catch {
    return { ok: false, status: 0, data: null, code: 'NETWORK_ERROR' };
  }
}

export async function requestAsnGenerate(
  apiFetch: ApiFetch,
  args: { shipmentId: string; planHash: string; idemKey: string }
): Promise<ApiResult<any>> {
  try {
    const res = await apiFetch(ASN_GENERATE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': args.idemKey,
      },
      body: JSON.stringify({
        shipment_id: args.shipmentId,
        plan_hash: args.planHash,
      }),
    });
    return await parseResponse<any>(res);
  } catch {
    return { ok: false, status: 0, data: null, code: 'NETWORK_ERROR' };
  }
}
