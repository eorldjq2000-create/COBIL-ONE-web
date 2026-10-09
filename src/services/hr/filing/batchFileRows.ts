import crypto from 'crypto';
import type { FilingFormDef } from '@/lib/hr/filing/forms';
import type { BatchSourcesResult } from './batchDataLoader';
import { buildFilingRowsForForm } from '@/lib/hr/filing/buildRows';
import { buildWageTotalRows } from '@/lib/hr/filing/wageTotalRows';
import { buildDailyWorkRows } from '@/lib/hr/filing/dailyWorkRows';

export interface BatchLikeLine {
  uid: string;
  employee_name?: string;
  event_id?: string;
  supplement?: Record<string, unknown>;
  excluded?: boolean;
}

export interface BatchLike {
  lines: BatchLikeLine[];
  period?: string | null;
}

function buildWithholdingRows(
  form: FilingFormDef,
  settlements: Array<Record<string, unknown>>,
  supplements: Record<string, Record<string, unknown>>,
  excludedSet: Set<string>
): Array<Record<string, unknown>> {
  const results: Array<Record<string, unknown>> = [];
  let seq = 1;
  for (const s of settlements) {
    const uid = String(s.uid ?? '');
    if (excludedSet.has(uid)) continue;

    const supp = supplements[uid] ?? {};
    const annual = (s.annual as Record<string, unknown>) ?? {};
    const computed = (s.computed as Record<string, unknown>) ?? {};

    const row: Record<string, unknown> = { uid };
    for (const col of form.columns) {
      const k = col.key;
      if (col.source === 'RRN' || k === 'resident_no') {
        row[k] = '';
      } else if (supp[k] !== undefined) {
        row[k] = supp[k];
      } else if (k === 'index') {
        row[k] = seq;
      } else if (k === 'employee_name') {
        row[k] = s.employee_name ?? '';
      } else if (k === 'period_label') {
        row[k] = s.period_label ?? s.months_worked ?? '';
      } else if (k === 'gross_pay') {
        row[k] = annual.gross ?? s.gross_pay ?? 0;
      } else if (k === 'non_taxable') {
        row[k] = annual.non_taxable ?? s.non_taxable ?? 0;
      } else if (k === 'taxable_pay') {
        row[k] = annual.taxable ?? s.taxable_pay ?? 0;
      } else if (k === 'insurance_total') {
        row[k] = computed.insurance_total ?? s.insurance_total ?? 0;
      } else if (k === 'income_tax') {
        row[k] = computed.income_tax ?? s.income_tax ?? 0;
      } else if (k === 'local_tax') {
        row[k] = computed.local_tax ?? s.local_tax ?? 0;
      } else if (k === 'net_settlement') {
        row[k] = computed.net_tax ?? s.net_settlement ?? 0;
      } else {
        row[k] = s[k] ?? '';
      }
    }
    results.push(row);
    seq += 1;
  }
  return results;
}

export function buildRowsForBatch(
  form: FilingFormDef,
  batch: BatchLike,
  sources: BatchSourcesResult
): Array<Record<string, unknown>> {
  const excludedSet = new Set<string>();
  const supplements: Record<string, Record<string, unknown>> = {};

  for (const line of batch.lines) {
    if (line.excluded) {
      excludedSet.add(line.uid);
    }
    if (line.supplement) {
      supplements[line.uid] = line.supplement;
    }
  }

  if (form.kind === 'ACQ' || form.kind === 'LOSE') {
    return buildFilingRowsForForm(form, {
      events: sources.events ?? [],
      statuses: sources.statuses,
      profile: sources.profile ?? ({} as never),
      supplements,
      excludedUids: excludedSet,
    });
  }

  if (form.kind === 'WAGE_TOTAL') {
    return buildWageTotalRows(form, {
      aggregates: sources.aggregates ?? [],
      period: batch.period ?? '',
      supplements,
      excludedUids: excludedSet,
    });
  }

  if (form.kind === 'DAILY_WORK') {
    return buildDailyWorkRows(form, {
      workers: sources.workers ?? [],
      period: batch.period ?? '',
      supplements,
      excludedUids: excludedSet,
    });
  }

  if (form.kind === 'WITHHOLDING_STATEMENT') {
    return buildWithholdingRows(form, sources.settlements ?? [], supplements, excludedSet);
  }

  return [];
}

export function injectRrn(
  rows: Array<Record<string, unknown>>,
  rrnByUid: Record<string, string>
): Array<Record<string, unknown>> {
  return rows.map((row) => {
    const copy = { ...row };
    const rawRrn = rrnByUid[String(row.uid ?? '')];
    const cleanedRrn = rawRrn ? rawRrn.replace(/-/g, '').trim() : '';

    for (const key of Object.keys(copy)) {
      if (key === 'resident_no' || key === 'rrn') {
        copy[key] = cleanedRrn;
      }
    }
    return copy;
  });
}

export function nonPiiPayloadHash(
  form: FilingFormDef,
  rows: Array<Record<string, unknown>>
): string {
  const rrnKeys = new Set(
    form.columns
      .filter((c) => c.source === 'RRN' || c.key === 'resident_no' || c.key === 'rrn')
      .map((c) => c.key)
  );

  const normalizedRows = rows.map((row) =>
    form.columns.map((col) => {
      if (rrnKeys.has(col.key)) {
        return '';
      }
      const val = row[col.key];
      return val === undefined || val === null ? '' : String(val);
    })
  );

  const payload = JSON.stringify({
    form_id: form.id,
    form_version: form.version,
    rows: normalizedRows,
  });

  return crypto.createHash('sha256').update(payload).digest('hex');
}
