import { ExtractedField } from '@/lib/trade/adapters/tradeAdapterTypes';
import { ValidatedFieldResult } from '@/lib/trade/validateTradeFields';

export interface StoredField {
  value: unknown;
  evidence_text: string;
  page: number | null;
  status: 'OK' | 'UNCERTAIN' | 'FAILED_CHECK';
  reason: string | null;
  normalized: unknown;
  source: 'gemini' | 'upstage' | 'gemini+upstage' | 'human';
  candidates: string[];
  override_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: number | null;
  reviewed_via: 'single' | 'bulk' | 'edit' | null;
}

export function buildStoredFields(
  extracted: Record<string, ExtractedField>,
  validated: Record<string, ValidatedFieldResult>
): Record<string, StoredField> {
  const stored: Record<string, StoredField> = {};

  for (const [name, res] of Object.entries(validated)) {
    const ext = extracted[name];
    const pageVal = ext?.page;
    const page = typeof pageVal === 'number' && Number.isFinite(pageVal) ? pageVal : null;

    stored[name] = {
      value: res.value === undefined ? null : res.value,
      evidence_text: ext?.evidence_text ?? '',
      page,
      status: res.status,
      reason: res.reason === undefined ? null : res.reason,
      normalized: res.normalized === undefined ? null : res.normalized,
      source: 'gemini',
      candidates: [],
      override_reason: null,
      reviewed_by: null,
      reviewed_at: null,
      reviewed_via: null,
    };
  }

  return stored;
}

export function summarizeFields(
  f: Record<string, StoredField>
): { ok: number; uncertain: number; failed_check: number } {
  let ok = 0;
  let uncertain = 0;
  let failed_check = 0;

  for (const item of Object.values(f)) {
    if (item.status === 'OK') ok += 1;
    else if (item.status === 'UNCERTAIN') uncertain += 1;
    else if (item.status === 'FAILED_CHECK') failed_check += 1;
  }

  return { ok, uncertain, failed_check };
}

export function pickRetryTargets(f: Record<string, StoredField>): string[] {
  const targets: string[] = [];
  for (const [name, field] of Object.entries(f)) {
    if (field.status !== 'OK' && field.reason !== 'LOW_FIELD_TRUST') {
      targets.push(name);
    }
  }
  targets.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return targets;
}

export function toCandidateStrings(c: unknown[] | undefined): string[] {
  if (!Array.isArray(c)) return [];
  return c.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)));
}
