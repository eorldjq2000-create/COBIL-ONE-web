export const EDI_SWEEP_ACTOR = 'system:edi-sweep';
export const EDI_SWEEP_LEASE_BUDGET_MS = 8000;
export const EDI_SWEEP_RAW_BUDGET_MS = 8000;
export const EDI_FETCH_BUDGET_MS = 35000;
export const EDI_FETCH_MIN_START_MS = 9000;
export const EDI_FETCH_MAX_FILES = 10;
export const EDI_SWEEP_LEASE_BATCH = 50;
export const EDI_SWEEP_RAW_BATCH = 100;
export const EDI_FETCH_PARTNER_LIMIT = 200;

export interface SweepStepResult {
  step: 'lease' | 'raw' | 'fetch';
  ok: boolean;
  processed: number;
  skipped: number;
  code?: string;
  fetched?: number;
  created?: number;
  duplicate?: number;
  failed?: number;
  remaining?: boolean;
}

export function companyCodeOf(
  ref: any,
  collectionId: 'EdiDocuments' | 'EdiPartners'
): string | null {
  if (
    ref?.parent?.id === collectionId &&
    ref?.parent?.parent?.parent?.id === 'Companies' &&
    typeof ref?.parent?.parent?.id === 'string' &&
    ref.parent.parent.id.length > 0
  ) {
    return ref.parent.parent.id;
  }
  return null;
}
