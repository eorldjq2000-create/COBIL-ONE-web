import crypto from 'crypto';

export const FORBIDDEN_CORRECTION_FIELDS = new Set([
  'judgment',
  'status',
  'effective_judgment',
  'concession',
  'defect_count',
  'spec_id',
  'spec_version',
  'samples',
  'item_summary',
]);

export const ALLOWED_CORRECTION_FIELDS = new Set([
  'notes',
  'remarks',
  'inspector_name',
  'warehouse_id',
  'vendor_lot',
  'supplier_id',
  'test_method',
  'environmental_conditions',
  'equipment_id',
]);

export function getKstYearMonth(date = new Date()): string {
  const kstTime = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const y = kstTime.getUTCFullYear();
  const m = String(kstTime.getUTCMonth() + 1).padStart(2, '0');
  return `${y}${m}`;
}

export function generateInspectionNumber(docId: string, date = new Date()): string {
  const ym = getKstYearMonth(date);
  const clean = docId.replace(/^INSP_|^IB_/i, '').replace(/[^A-Za-z0-9]/g, '');
  const suffix = clean.length >= 8 ? clean.slice(0, 8).toUpperCase() : hashString(docId).slice(0, 8).toUpperCase();
  return `INSP-${ym}-${suffix}`;
}

export function validateIdempotencyKey(key: string): boolean {
  if (typeof key !== 'string' || !key.trim()) return false;
  if (key.includes('/') || key.length > 128) return false;
  return /^[A-Za-z0-9._-]+$/.test(key);
}

export function hashString(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function hashRequestBody(body: unknown): string {
  const normalize = (obj: unknown): unknown => {
    if (obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(normalize);
    const sortedKeys = Object.keys(obj as Record<string, unknown>).sort();
    const result: Record<string, unknown> = {};
    sortedKeys.forEach((k) => {
      result[k] = normalize((obj as Record<string, unknown>)[k]);
    });
    return result;
  };
  return crypto.createHash('sha256').update(JSON.stringify(normalize(body))).digest('hex');
}

export function validateLegacyInspectionInput(body: {
  lot_size?: unknown;
  sample_size?: unknown;
  defect_count?: unknown;
  inspection_level?: unknown;
  aql_value?: unknown;
}): { valid: boolean; error?: string } {
  const { lot_size, sample_size, defect_count, inspection_level, aql_value } = body;

  if (lot_size === undefined || lot_size === null || typeof lot_size !== 'number' || !Number.isInteger(lot_size) || lot_size <= 0) {
    return { valid: false, error: '로트 수량(lot_size)은 1 이상의 정수여야 합니다.' };
  }

  const numSample = Number(sample_size);
  if (sample_size !== undefined && (!Number.isInteger(numSample) || numSample <= 0)) {
    return { valid: false, error: '시료 수량(sample_size)은 1 이상의 정수여야 합니다.' };
  }

  if (defect_count === undefined || defect_count === null || typeof defect_count !== 'number' || !Number.isInteger(defect_count) || defect_count < 0) {
    return { valid: false, error: '불량 수량(defect_count)은 0 이상의 정수여야 합니다.' };
  }

  if (numSample && defect_count > numSample) {
    return { valid: false, error: '불량 수량은 시료 수량을 초과할 수 없습니다.' };
  }

  if (inspection_level && !['I', 'II', 'III'].includes(String(inspection_level))) {
    return { valid: false, error: '유효한 검사 수준(I, II, III)이 아닙니다.' };
  }

  if (aql_value && ![1.0, 2.5, 4.0].includes(Number(aql_value))) {
    return { valid: false, error: '유효한 AQL 수치(1.0, 2.5, 4.0)가 아닙니다.' };
  }

  return { valid: true };
}
