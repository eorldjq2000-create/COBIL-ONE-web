/**
 * QMS Dashboard data parsing and request builders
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

export interface InspectionFormData {
  inspection_type?: string;
  item_code: string;
  item_name?: string;
  lot_number?: string;
  lot_size: number | string;
  sample_size?: number | string;
  defect_count?: number | string;
  notes?: string;
}

export interface InspectionRequestBody {
  inspection_type: string;
  item: {
    matCode: string;
    itemName: string;
  };
  lot: {
    lot_number: string;
  };
  lot_size: number;
  sample_size: number;
  defect_count: number;
  notes: string;
}

export interface InspectionRequest {
  url: string;
  method: 'POST';
  body: InspectionRequestBody;
}

export interface ReleaseHoldRequestBody {
  lot_id: string;
  hold_id: string;
  action: 'RELEASE';
}

export interface ReleaseHoldRequest {
  url: string;
  method: 'POST';
  body: ReleaseHoldRequestBody;
}

/**
 * Safely extracts items array from QMS API responses ({ items / rows / data })
 */
export function parseQmsList(data: unknown): unknown[] {
  if (typeof data !== 'object' || data === null) {
    return [];
  }
  const obj = data as Record<string, unknown>;
  if (Array.isArray(obj.items)) {
    return obj.items;
  }
  if (Array.isArray(obj.rows)) {
    return obj.rows;
  }
  if (Array.isArray(obj.data)) {
    return obj.data;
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
    url: '/api/v2/r/nonconformances',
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

/**
 * Builds the POST request payload for inspection registration with mandatory lot_size (positive integer >= 1)
 */
export function buildInspectionRequest(formData: InspectionFormData): InspectionRequest {
  const lotSizeNum = Number(formData.lot_size);
  if (!Number.isInteger(lotSizeNum) || lotSizeNum < 1) {
    throw new Error('로트 크기(lot_size)는 1 이상의 정수여야 합니다.');
  }

  return {
    url: '/api/v2/r/quality-inspections',
    method: 'POST',
    body: {
      inspection_type: formData.inspection_type || 'INCOMING',
      item: {
        matCode: formData.item_code,
        itemName: formData.item_name || formData.item_code,
      },
      lot: {
        lot_number: formData.lot_number || 'LOT-DEFAULT',
      },
      lot_size: lotSizeNum,
      sample_size: formData.sample_size !== undefined ? Number(formData.sample_size) : 50,
      defect_count: formData.defect_count !== undefined ? Number(formData.defect_count) : 0,
      notes: formData.notes || '',
    },
  };
}

/**
 * Builds the POST request payload for lot hold release with required hold_id
 */
export function buildReleaseHoldRequest(lotId: string, holdId: string): ReleaseHoldRequest {
  if (!lotId || !holdId) {
    throw new Error('lot_id와 hold_id는 필수 항목입니다.');
  }

  return {
    url: '/api/v2/r/quality-holds',
    method: 'POST',
    body: {
      lot_id: lotId,
      hold_id: holdId,
      action: 'RELEASE',
    },
  };
}
