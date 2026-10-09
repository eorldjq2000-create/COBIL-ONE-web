import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { getFormById, type FilingFormDef } from '@/lib/hr/filing/forms';
import { buildFilingRowsForForm } from '@/lib/hr/filing/buildRows';
import { buildWageTotalRows } from '@/lib/hr/filing/wageTotalRows';
import { buildDailyWorkRows } from '@/lib/hr/filing/dailyWorkRows';
import { validateFiling } from '@/lib/hr/filing/validateFiling';
import { loadBatchSources } from './batchDataLoader';
import type { BatchActor } from '@/lib/hr/filing/batchInput';

export interface BatchValidateResult {
  status: number;
  data?: {
    rows: Array<{ uid: string; name: string }>;
    errors: Array<{ row: number; uid: string; field: string; code: string }>;
    warnings: Array<{ row: number; uid: string; field: string; code: string }>;
    form: { id: string; verified: boolean };
  };
  error?: string;
  code?: string;
}

function buildWithholdingRows(form: FilingFormDef, settlements: any[], batch: any): any[] {
  const lines: any[] = batch && batch.lines ? batch.lines : [];
  const excludedSet = new Set(lines.filter((l) => l.excluded).map((l) => l.uid));
  const suppMap = new Map(lines.map((l) => [l.uid, l.supplement || {}]));
  const results: any[] = [];

  for (const s of settlements) {
    if (excludedSet.has(s.uid)) continue;
    const supp = (suppMap.get(s.uid) || {}) as Record<string, unknown>;
    const row: Record<string, any> = { uid: s.uid, employee_name: s.employee_name || '' };
    for (const col of form.columns) {
      const k = col.key;
      if (col.source === 'RRN' || k === 'resident_no') {
        row[k] = '';
      } else if (supp[k] !== undefined) {
        row[k] = supp[k];
      } else if (k === 'employee_name') {
        row[k] = s.employee_name || '';
      } else if (k === 'gross_pay') {
        const annualGross = s.annual ? s.annual.gross : undefined;
        const compGross = s.computed ? s.computed.gross_pay : undefined;
        row[k] = annualGross ?? compGross ?? 0;
      } else if (k === 'non_taxable') {
        const annualNonTax = s.annual ? s.annual.non_taxable : undefined;
        const compNonTax = s.computed ? s.computed.non_taxable : undefined;
        row[k] = annualNonTax ?? compNonTax ?? 0;
      } else if (k === 'taxable_pay') {
        const annualTaxable = s.annual ? s.annual.taxable : undefined;
        const compTaxable = s.computed ? s.computed.taxable_pay : undefined;
        row[k] = annualTaxable ?? compTaxable ?? 0;
      } else if (k === 'insurance_total') {
        const annualIns = s.annual ? s.annual.insurance_total : undefined;
        const compIns = s.computed ? s.computed.insurance_total : undefined;
        row[k] = annualIns ?? compIns ?? 0;
      } else if (k === 'income_tax') {
        const compCalc = s.computed ? s.computed.calculated_tax : undefined;
        const compInc = s.computed ? s.computed.income_tax : undefined;
        row[k] = compCalc ?? compInc ?? 0;
      } else if (k === 'local_tax') {
        row[k] = s.computed ? (s.computed.local_tax ?? 0) : 0;
      } else if (k === 'net_settlement') {
        const compNet = s.computed ? s.computed.net_tax : undefined;
        const compSettle = s.computed ? s.computed.net_settlement : undefined;
        row[k] = compNet ?? compSettle ?? 0;
      } else {
        row[k] = s[k] ?? '';
      }
    }
    results.push(row);
  }
  return results;
}

export async function validateBatch(
  db: Firestore | FirebaseFirestore.Firestore,
  actor: BatchActor,
  id: string,
  nowMs = Date.now()
): Promise<BatchValidateResult> {
  const cc = actor.company_code;
  const batchRef = db.collection('Companies').doc(cc).collection('FilingBatches').doc(id);
  const snap = await batchRef.get();

  if (!snap.exists) {
    return { error: '신고 묶음을 찾을 수 없습니다.', code: 'BATCH_NOT_FOUND', status: 404 };
  }

  const data = snap.data() as Record<string, any>;
  const branchSwitchOn = await readBranchSwitch(db, cc);

  if (!canSeeDoc(actor.userData as never, branchSwitchOn, data, actor.uid)) {
    return { error: '신고 묶음을 찾을 수 없습니다.', code: 'BATCH_NOT_FOUND', status: 404 };
  }

  if (data.status === 'DISCARDED') {
    return { error: '폐기된 신고 묶음입니다.', code: 'INVALID_STATUS', status: 409 };
  }

  const form = getFormById(data.form_id);
  if (!form) {
    return { error: '해당 서식을 찾을 수 없습니다.', code: 'FORM_NOT_FOUND', status: 409 };
  }

  const sources = await loadBatchSources(db, cc, data, form);
  const lines: any[] = data.lines || [];
  const excludedUids = lines.filter((l) => l.excluded).map((l) => l.uid);
  const supplements = Object.fromEntries(lines.map((l) => [l.uid, l.supplement || {}]));

  let rows: any[] = [];
  if (data.kind === 'ACQ' || data.kind === 'LOSE') {
    rows = buildFilingRowsForForm(form, {
      events: sources.events || [],
      statuses: sources.statuses || [],
      profile: sources.profile || ({} as any),
      supplements,
      excludedUids,
    });
  } else if (data.kind === 'WAGE_TOTAL') {
    rows = buildWageTotalRows(form, {
      aggregates: sources.aggregates || [],
      period: data.period,
      supplements,
      excludedUids,
    });
  } else if (data.kind === 'DAILY_WORK') {
    rows = buildDailyWorkRows(form, {
      workers: sources.workers || [],
      period: data.period,
      supplements,
      excludedUids,
    });
  } else if (data.kind === 'WITHHOLDING_STATEMENT') {
    rows = buildWithholdingRows(form, sources.settlements || [], data);
  }

  const valRes = validateFiling(form, rows, { skipRrn: true, nowMs });
  const rowCount = rows.length;
  const errorCount = valRes.errors.length;
  const warningCount = valRes.warnings.length;

  if (data.row_count !== rowCount || data.error_count !== errorCount || data.warning_count !== warningCount) {
    await batchRef.update({
      row_count: rowCount,
      error_count: errorCount,
      warning_count: warningCount,
      updated_at: new Date(nowMs).toISOString(),
      updated_by: actor.uid,
    });
  }

  return {
    status: 200,
    data: {
      rows: rows.map((r) => ({ uid: String(r.uid || ''), name: String(r.employee_name || '') })),
      errors: valRes.errors.map((e) => ({ row: e.row, uid: e.uid, field: e.field, code: e.code })),
      warnings: valRes.warnings.map((w) => ({ row: w.row, uid: w.uid, field: w.field, code: w.code })),
      form: { id: form.id, verified: form.verified },
    },
  };
}
