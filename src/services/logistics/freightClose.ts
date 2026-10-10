import { parseMonth, currentKstMonth } from '@/lib/logistics/freightMonth';
import { summarizeFreight } from '@/lib/logistics/freightSummary';
import { logAuditAction } from '@/utils/auditLogger';
import { toEpochMs } from '@/lib/subscription/trialRule';

const err = (msg: string, status: number, code?: string) =>
  Object.assign(new Error(msg), { status, code });

export async function closeFreightMonth(
  db: any,
  cc: string,
  month: unknown,
  actor: { uid: string; userData: any },
  deps?: { now?: Date }
) {
  const cleanMonth = parseMonth(month);
  if (!cleanMonth) throw err('달 형식이 올바르지 않습니다 (YYYY-MM).', 400, 'INVALID_MONTH');

  const now = deps?.now ?? new Date();
  if (cleanMonth > currentKstMonth(now)) {
    throw err('미래 달은 마감할 수 없습니다.', 400, 'MONTH_IN_FUTURE');
  }

  return await db.runTransaction(async (tx: any) => {
    const closeRef = db.collection('Companies').doc(cc).collection('FreightMonthCloses').doc(cleanMonth);
    const closeSnap = await tx.get(closeRef);
    if (closeSnap.exists) throw err('해당 월의 운임이 이미 마감되었습니다.', 409, 'ALREADY_CLOSED');

    const costQuery = db
      .collection('Companies')
      .doc(cc)
      .collection('FreightCosts')
      .where('settle_month', '==', cleanMonth)
      .limit(5000);
    const costSnap = await tx.get(costQuery);
    if (costSnap.docs.length >= 5000) {
      throw err('운임 장부 건수가 너무 많아 마감할 수 없습니다 (최대 5,000건).', 422, 'LEDGER_TOO_LARGE');
    }

    const costs = costSnap.docs.map((d: any) => d.data());
    const { rows, total } = summarizeFreight(costs);

    const totalsSnapshot = rows.map((r) => ({
      type: r.type,
      vendor: r.vendor,
      count: r.count,
      ledger_sum: r.ledger_sum,
      billed_sum: r.billed_sum,
    }));

    const uData = actor.userData;
    const branchCode = uData && uData.branch_code ? uData.branch_code : 'HQ';
    const auditName = uData && (uData.name || uData.user_name) ? (uData.name || uData.user_name) : '관리자';
    const auditRank = uData && uData.position_name ? uData.position_name : '사원';

    tx.create(closeRef, {
      month: cleanMonth,
      closed_at: now,
      closed_by: actor.uid,
      closed_by_name: auditName,
      unconfirmed: total.unconfirmed,
      totals_snapshot: totalsSnapshot,
    });

    logAuditAction(tx, db, {
      company_code: cc,
      branchCode,
      uid: actor.uid,
      name: auditName,
      rank: auditRank,
      module: 'Freight',
      action: 'CREATE',
      documentId: cleanMonth,
      beforeData: {},
      afterData: { month: cleanMonth, unconfirmed: total.unconfirmed, count: total.count },
    });

    return {
      closed: true,
      month: cleanMonth,
      unconfirmed: total.unconfirmed,
      closed_at: now.getTime(),
      totals_snapshot: totalsSnapshot,
    };
  });
}

export async function reopenFreightMonth(
  db: any,
  cc: string,
  month: unknown,
  input: unknown,
  actor: { uid: string; userData: any },
  deps?: { now?: Date }
) {
  const cleanMonth = parseMonth(month);
  if (!cleanMonth) throw err('달 형식이 올바르지 않습니다 (YYYY-MM).', 400, 'INVALID_MONTH');

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw err('입력 형식이 올바르지 않습니다.', 400, 'INVALID_BODY');
  }
  if (Object.prototype.hasOwnProperty.call(input, '__proto__')) {
    throw err('알 수 없는 필드입니다.', 400, 'UNKNOWN_FIELD');
  }
  const keys = Object.keys(input);
  for (const k of keys) {
    if (k !== 'reason') throw err('알 수 없는 필드입니다.', 400, 'UNKNOWN_FIELD');
  }
  if (!keys.includes('reason') || typeof (input as any).reason !== 'string') {
    throw err('해제 사유를 입력해주세요.', 400, 'REASON_REQUIRED');
  }

  const trimmedReason = (input as any).reason.trim();
  if (trimmedReason.length < 1 || trimmedReason.length > 200) {
    throw err('해제 사유를 1~200자로 입력해주세요.', 400, 'REASON_REQUIRED');
  }

  return await db.runTransaction(async (tx: any) => {
    const closeRef = db.collection('Companies').doc(cc).collection('FreightMonthCloses').doc(cleanMonth);
    const closeSnap = await tx.get(closeRef);
    if (!closeSnap.exists) throw err('마감되지 않은 달입니다.', 404, 'NOT_CLOSED');

    const closeData = closeSnap.data();
    tx.delete(closeRef);

    const uData = actor.userData;
    const branchCode = uData && uData.branch_code ? uData.branch_code : 'HQ';
    const auditName = uData && (uData.name || uData.user_name) ? (uData.name || uData.user_name) : '관리자';
    const auditRank = uData && uData.position_name ? uData.position_name : '사원';

    logAuditAction(tx, db, {
      company_code: cc,
      branchCode,
      uid: actor.uid,
      name: auditName,
      rank: auditRank,
      module: 'Freight',
      action: 'DELETE',
      documentId: cleanMonth,
      beforeData: {
        closed_at: toEpochMs(closeData?.closed_at) ?? 0,
        closed_by: closeData?.closed_by ?? '',
      },
      afterData: { reason: trimmedReason },
    });

    return { reopened: true, month: cleanMonth };
  });
}
