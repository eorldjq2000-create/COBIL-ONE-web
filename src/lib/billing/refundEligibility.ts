import { kstEndOfDayAfter } from '@/lib/kst';
import { loadUsageSince } from './usageQuery';
import { Firestore } from 'firebase-admin/firestore';

export type RefundRule = 'UNUSED_7D' | 'CONSUMER_WITHDRAWAL_7D' | 'WINDOW_PASSED' | 'USED';

export interface RefundDecision {
  rule: RefundRule;
  evidence?: string[];
}

export function getRefundWindowEnd(from: Date): Date {
  return kstEndOfDayAfter(from, { days: 7 });
}

export async function judgeUnused(
  db: Firestore,
  company_code: string,
  from: Date,
  chargeKind: string,
  addedModules: string[] = []
): Promise<{ unused: boolean; evidence: string[] }> {
  const usage = await loadUsageSince(db, company_code, from);
  const evidence: string[] = [];

  const isMidTerm = chargeKind === 'MID_TERM';

  for (const w of usage.writes) {
    if (isMidTerm) {
      if (w.module && addedModules.includes(w.module)) {
        evidence.push(`WRITE:${w.module}:${w.at?.toISOString()}`);
      }
    } else {
      evidence.push(`WRITE:${w.module || w.path}:${w.at?.toISOString()}`);
    }
  }

  if (!isMidTerm) {
    for (const d of usage.downloads) {
      evidence.push(`DOWNLOAD:${d.module || d.path}:${d.at?.toISOString()}`);
    }
    if (usage.aiCalls > 0) {
      evidence.push(`AI_CALLS:${usage.aiCalls}`);
    }
  }

  return { unused: evidence.length === 0, evidence };
}

export function decideRefund(
  buyerType: string,
  now: Date,
  windowEnd: Date,
  unused: boolean
): RefundDecision {
  if (now > windowEnd) {
    return { rule: 'WINDOW_PASSED' };
  }
  
  if (buyerType === 'CONSUMER') {
    return { rule: 'CONSUMER_WITHDRAWAL_7D' };
  }

  if (unused) {
    return { rule: 'UNUSED_7D' };
  }

  return { rule: 'USED' };
}
