'use client';

import type { FilingForm } from '@/app/[lang]/hr/insurances/filing/filingEditor.logic';
import type { FilingAgency, FilingBatchKind } from '@/app/[lang]/hr/insurances/filing/filingBatch.logic';

export interface BatchLineItem {
  uid: string; employee_name?: string; event_id?: string;
  supplement?: Record<string, unknown>; excluded?: boolean;
}
export interface FilingBatchDetail {
  id: string; kind: FilingBatchKind; agency: FilingAgency; period?: string | null;
  version: number; status: string; lines: BatchLineItem[];
  form_id?: string; form_verified_at_create?: boolean; created_at: string;
}
export interface ValidationErrorItem { row: number; uid: string; field: string; code: string; }
export interface ValidationResult {
  rows?: number; errors: ValidationErrorItem[]; warnings: ValidationErrorItem[];
  form?: { id: string; verified: boolean };
}

export function useFilingBatchEditor(_batchId: string | null) {
  const unavailable = (..._args: unknown[]) => { throw new Error('신고 묶음 편집 준비 중 · 자원 보강이 필요합니다.'); };
  return { batch: null as FilingBatchDetail | null, form: null as FilingForm | null,
    validation: null as ValidationResult | null, saving: false, savedAt: null as string | null,
    conflict: false, error: '신고 묶음 편집 준비 중 · 자원 보강이 필요합니다.',
    edit: unavailable, toggleExclude: unavailable, addTargets: async (_ids: string[]) => unavailable(),
    reload: async () => unavailable() };
}
