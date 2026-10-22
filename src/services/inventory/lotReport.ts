import { toKstDateString } from '@/lib/kst';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';
import type { LotReadCtx } from '@/lib/inventory/lots/lotReadAuth';
import { summarizeLotMonth, LotMonthSummaryResult } from '@/lib/inventory/lots/summarizeLotMonth';

export interface LotReportResult extends LotMonthSummaryResult {
  truncated_types: string[];
}

function getPrevMonth(m: string): string {
  const [yStr, mStr] = m.split('-');
  let y = parseInt(yStr, 10);
  let mon = parseInt(mStr, 10);
  mon -= 1;
  if (mon < 1) {
    mon = 12;
    y -= 1;
  }
  return `${y}-${String(mon).padStart(2, '0')}`;
}

export async function buildLotReport(
  ctx: LotReadCtx,
  rawMonth: string | null
): Promise<LotReportResult> {
  if (ctx.scope !== 'ALL') {
    throw new LotGuardError('REPORT_COMPANY_WIDE_ONLY', 403);
  }

  const currentKstMonth = toKstDateString(new Date(ctx.nowMs)).slice(0, 7);
  let month = rawMonth;
  if (!month) {
    month = currentKstMonth;
  } else {
    if (
      typeof month !== 'string' ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
      month < '2020-01' ||
      month > currentKstMonth
    ) {
      throw new LotGuardError('INVALID_MONTH', 400);
    }
  }

  const prevMonth = getPrevMonth(month);
  const statsRef = ctx.db.collection('Companies').doc(ctx.cc).collection('LotMonthStats').doc(month);
  const prevStatsRef = ctx.db.collection('Companies').doc(ctx.cc).collection('LotMonthStats').doc(prevMonth);

  const [statsSnap, prevStatsSnap] = await Promise.all([statsRef.get(), prevStatsRef.get()]);
  const stats = statsSnap?.exists ? (statsSnap.data() || null) : null;
  const prevStats = prevStatsSnap?.exists ? (prevStatsSnap.data() || null) : null;

  const baseTypes = ['OUT_UNASSIGNED', 'RETRO_OUT', 'UNKNOWN_CLOSE', 'AUTO_OUT'];
  const typesToQuery = stats ? baseTypes : [...baseTypes, 'OUT', 'OUT_DIRECT'];

  const queryPromises = typesToQuery.map(async (t) => {
    const snap = await ctx.db
      .collection('Companies')
      .doc(ctx.cc)
      .collection('LotMovements')
      .where('type', '==', t)
      .where('month', '==', month)
      .limit(2001)
      .get();
    const docs = (snap?.docs || []).map((d: any) => ({ id: d.id, ...(d.data() || {}) }));
    return { type: t, docs };
  });

  const queryResults = await Promise.all(queryPromises);

  const movements: any[] = [];
  const truncated_types: string[] = [];

  for (const { type, docs } of queryResults) {
    if (docs.length > 2000) {
      truncated_types.push(type);
      movements.push(...docs.slice(0, 2000));
    } else {
      movements.push(...docs);
    }
  }

  const summary = summarizeLotMonth({
    month,
    movements,
    stats: stats ?? null,
    prevStats: prevStats ?? null,
  });

  return {
    ...summary,
    truncated_types,
  };
}
