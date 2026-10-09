import type { FilingFormDef } from './forms/types';
import type { InsuranceEvent, InsuranceStatus } from '../insurance/types';
import type { HrFilingProfile } from '../insurance/filingColumns';
import { buildFilingRow } from '../insurance/filingRows.logic';

export interface BuildFilingRowsOptions {
  events: InsuranceEvent[];
  statuses?: Record<string, InsuranceStatus> | Map<string, InsuranceStatus> | InsuranceStatus[];
  profile: HrFilingProfile;
  supplements?: Record<string, Record<string, unknown>>;
  excludedUids?: Set<string> | string[];
}

export function buildFilingRowsForForm(
  form: FilingFormDef,
  options: BuildFilingRowsOptions
): Array<Record<string, any>> {
  const excludedSet = new Set(options.excludedUids ?? []);
  const statusMap = new Map<string, InsuranceStatus>();

  if (Array.isArray(options.statuses)) {
    for (const s of options.statuses) {
      if (s?.uid) statusMap.set(s.uid, s);
    }
  } else if (options.statuses instanceof Map) {
    for (const [k, v] of options.statuses.entries()) {
      statusMap.set(k, v);
    }
  } else if (options.statuses && typeof options.statuses === 'object') {
    for (const [k, v] of Object.entries(options.statuses)) {
      statusMap.set(k, v);
    }
  }

  const results: Array<Record<string, any>> = [];

  for (const event of options.events) {
    if (excludedSet.has(event.uid)) {
      continue;
    }

    const status = statusMap.get(event.uid) ?? null;
    const baseRow = buildFilingRow({
      event,
      status,
      profile: options.profile,
    }) as Record<string, any>;

    const supp = options.supplements?.[event.uid] ?? {};
    const row: Record<string, any> = {
      uid: event.uid,
      eventId: event.id,
    };

    for (const col of form.columns) {
      const key = col.key;
      if (col.source === 'RRN' || key === 'resident_no') {
        row[key] = '';
      } else if (supp[key] !== undefined) {
        row[key] = supp[key];
      } else if (baseRow[key] !== undefined) {
        row[key] = baseRow[key];
      } else {
        row[key] = '';
      }
    }

    results.push(row);
  }

  return results;
}
