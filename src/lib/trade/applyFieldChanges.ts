import { TradeDocError } from '@/lib/trade/tradeDocModel';
import {
  ReviewDocType,
  isBulkEligible,
  isEmptyValue,
  humanEvidence,
} from '@/lib/trade/tradeReviewRules';
import { ParsedChange } from '@/lib/trade/fieldsPatchInput';
import { StoredField } from '@/services/trade/tradeFieldStore';
import { validateTradeFields } from '@/lib/trade/validateTradeFields';

export interface HistoryEntry {
  field: string;
  from: string;
  to: string;
  by: string;
  at: number;
}

export function historyText(v: unknown): string {
  if (typeof v === 'string') return v.slice(0, 200);
  if (v === null || v === undefined) return '';
  return JSON.stringify(v).slice(0, 200);
}

function makeDefaultField(): StoredField {
  return {
    value: null, evidence_text: '', page: null, status: 'UNCERTAIN', reason: 'EMPTY_VALUE',
    normalized: null, source: 'human', candidates: [], override_reason: null,
    reviewed_by: null, reviewed_at: null, reviewed_via: null,
  };
}

export function applyFieldChanges(a: {
  docType: ReviewDocType;
  fields: Record<string, StoredField>;
  history: HistoryEntry[];
  changes: ParsedChange[];
  bulk: boolean;
  uid: string;
  nowMs: number;
  today: string;
}): { fields: Record<string, StoredField>; history: HistoryEntry[] } {
  const nextFields: Record<string, StoredField> = JSON.parse(JSON.stringify(a.fields));
  const nextHistory: HistoryEntry[] = JSON.parse(JSON.stringify(a.history));
  const editSet = new Set<string>();

  // 1단계 edit
  for (const change of a.changes) {
    if (change.kind !== 'edit') continue;
    const name = change.field;
    if (!nextFields[name]) {
      nextFields[name] = makeDefaultField();
    }
    const current = nextFields[name];
    const prevValue = current.value;

    current.value = change.value;
    current.source = 'human';
    current.candidates = [];
    current.override_reason = null;
    current.reviewed_by = a.uid;
    current.reviewed_at = a.nowMs;
    current.reviewed_via = 'edit';

    const fromStr = historyText(prevValue);
    const toStr = historyText(change.value);
    if (fromStr !== toStr) {
      nextHistory.push({ field: name, from: fromStr, to: toStr, by: a.uid, at: a.nowMs });
    }
    editSet.add(name);
  }

  // 재검증
  if (editSet.size > 0) {
    const P = new Set(['issue_date', 'on_board_date', 'currency', 'total_amount', 'lines']);
    const hasOverlapWithP = Array.from(editSet).some((f) => P.has(f));
    const validationKeys = new Set(editSet);

    if (hasOverlapWithP) {
      for (const p of P) {
        if (nextFields[p] && !isEmptyValue(nextFields[p].value)) {
          validationKeys.add(p);
        }
      }
    }

    const validationInput: Record<string, { value: unknown; evidence_text: string; page?: number }> = {};
    const trustMap: Record<string, number> = {};

    for (const k of validationKeys) {
      const f = nextFields[k];
      validationInput[k] = {
        value: f.value,
        evidence_text: humanEvidence(f.value),
        page: f.page === null ? undefined : f.page,
      };
      trustMap[k] = 1;
    }

    const valResults = validateTradeFields(a.docType as any, validationInput, {
      today: a.today,
      trust: trustMap,
    });

    for (const k of editSet) {
      const res = valResults[k];
      if (res) {
        nextFields[k].status = res.status;
        nextFields[k].reason = res.reason ?? null;
        nextFields[k].normalized = res.normalized ?? null;
      }
    }

    for (const k of validationKeys) {
      if (editSet.has(k)) continue;
      const res = valResults[k];
      const f = nextFields[k];
      if (res && res.status === 'FAILED_CHECK' && f.status !== 'FAILED_CHECK') {
        f.status = 'FAILED_CHECK';
        f.reason = res.reason ?? null;
        f.reviewed_by = null;
        f.reviewed_at = null;
        f.reviewed_via = null;
        f.override_reason = null;
      }
    }
  }

  // 2단계 confirm / override
  for (const change of a.changes) {
    if (change.kind === 'edit') continue;
    const name = change.field;
    const f = nextFields[name];

    if (change.kind === 'confirm') {
      if (!f) {
        throw new TradeDocError('VALUE_INVALID', null, { field: name, reason: 'FIELD_MISSING' });
      }
      if (f.status === 'FAILED_CHECK') {
        throw new TradeDocError('VALUE_INVALID', null, { field: name, reason: 'NEEDS_EDIT_OR_OVERRIDE' });
      }
      if (f.status === 'UNCERTAIN' && f.candidates.length > 0) {
        throw new TradeDocError('VALUE_INVALID', null, { field: name, reason: 'PICK_CANDIDATE' });
      }

      f.status = 'OK';
      if (typeof f.reviewed_at !== 'number') {
        f.reviewed_by = a.uid;
        f.reviewed_at = a.nowMs;
        f.reviewed_via = 'single';
      }
    } else if (change.kind === 'override') {
      if (!f || f.status !== 'FAILED_CHECK' || f.reason === 'MISSING') {
        throw new TradeDocError('VALUE_INVALID', null, { field: name, reason: 'NOT_OVERRIDABLE' });
      }
      f.override_reason = change.override_reason;
      f.reviewed_by = a.uid;
      f.reviewed_at = a.nowMs;
      f.reviewed_via = 'single';
    }
  }

  // 3단계 bulk
  if (a.bulk) {
    for (const [name, f] of Object.entries(nextFields)) {
      if (f.status === 'OK' && typeof f.reviewed_at !== 'number' && isBulkEligible(a.docType, name)) {
        f.reviewed_by = a.uid;
        f.reviewed_at = a.nowMs;
        f.reviewed_via = 'bulk';
      }
    }
  }

  // Undefined check & sanitization
  for (const f of Object.values(nextFields)) {
    f.reason = f.reason ?? null;
    f.normalized = f.normalized ?? null;
    f.override_reason = f.override_reason ?? null;
    f.reviewed_by = f.reviewed_by ?? null;
    f.reviewed_at = f.reviewed_at ?? null;
    f.reviewed_via = f.reviewed_via ?? null;
    f.page = f.page ?? null;
    f.value = f.value ?? null;
  }

  return {
    fields: nextFields,
    history: nextHistory.slice(-200),
  };
}
