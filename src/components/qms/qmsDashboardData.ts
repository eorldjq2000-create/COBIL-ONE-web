/**
 * QMS Dashboard data parsing and disposition request helpers
 */

export interface DispositionRequestBody {
  ncrId: string;
  disposition: {
    disposition_type: string;
    rework_qty?: number;
    reason?: string;
  };
}

export interface DispositionRequest {
  url: string;
  method: 'PATCH';
  body: DispositionRequestBody;
}

/**
 * Safely extracts items array from QMS API responses ({ success: true, items: [...] })
 */
export function parseQmsList(data: unknown): unknown[] {
  if (typeof data === 'object' && data !== null && 'items' in data) {
    const items = (data as { items: unknown }).items;
    if (Array.isArray(items)) {
      return items;
    }
  }
  return [];
}

/**
 * Builds the PATCH request payload for NCR disposition
 */
export function buildDispositionRequest(
  ncrId: string,
  action: string,
  quantity?: number,
  reason?: string
): DispositionRequest {
  const dispositionType = action ? action.toUpperCase() : action;

  return {
    url: '/api/qms/ncrs',
    method: 'PATCH',
    body: {
      ncrId,
      disposition: {
        disposition_type: dispositionType,
        rework_qty: quantity,
        reason,
      },
    },
  };
}
