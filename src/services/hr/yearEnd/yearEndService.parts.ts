import { adminDb } from '@/lib/firebaseAdmin';
import { toKstDateString, toKstDateTimeString } from '@/lib/kst';
import { isPayrollMonthLocked } from '@/services/hr/payrollJournal.parts';
import { containsResidentNumber } from '@/services/hr/insurance/insuranceValidation';
import { buildReceiptData } from '@/lib/hr/yearEnd/receiptData.logic';
import { buildStatementRows } from '@/lib/hr/yearEnd/statementRows.logic';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export { containsResidentNumber };

export function validateYearBody(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return null;
  }
  const currentKstYear = Number(toKstDateString().slice(0, 4));
  if (value < 2020 || value > currentKstYear) {
    return null;
  }
  return value;
}

export function parseYearParam(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  if (!/^\d{4}$/.test(str)) return null;
  const num = Number(str);
  return validateYearBody(num);
}

export async function checkEmployeeInCompany(
  company_code: string,
  uid: string
): Promise<{ ok: boolean; userData?: any }> {
  if (!uid || typeof uid !== 'string') {
    return { ok: false };
  }
  const userDoc = await adminDb.collection('Users').doc(uid).get();
  if (!userDoc.exists || userDoc.data()?.company_code !== company_code) {
    return { ok: false };
  }
  return { ok: true, userData: userDoc.data() };
}

export async function checkMonthsLocked(
  company_code: string,
  months: string[]
): Promise<{ allLocked: boolean; unlockedMonths: string[] }> {
  const unlockedMonths: string[] = [];
  for (const m of months) {
    const locked = await isPayrollMonthLocked(adminDb, company_code, m);
    if (!locked) {
      unlockedMonths.push(m);
    }
  }
  return {
    allLocked: unlockedMonths.length === 0,
    unlockedMonths,
  };
}

export async function confirmSettlement(
  company_code: string,
  year: number,
  uid: string,
  body: any,
  operator_uid: string
) {
  if (validateYearBody(year) === null) {
    return { error: '유효한 연도가 아닙니다.', statusCode: 400 };
  }
  if (!uid || typeof uid !== 'string') {
    return { error: 'uid는 필수입니다.', statusCode: 400 };
  }
  if (body?.state !== 'CONFIRMED') {
    return { error: 'DRAFT에서 CONFIRMED 상태로만 변경할 수 있습니다.', statusCode: 409 };
  }

  const settleRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('YearEndSettlements')
    .doc(`${year}_${uid}`);

  const snap = await settleRef.get();
  if (!snap.exists) {
    return { error: '정산 내역을 찾을 수 없습니다.', statusCode: 404 };
  }
  const existing = snap.data();
  if (existing?.state === 'CONFIRMED') {
    return { error: '이미 확정된 정산 내역입니다.', statusCode: 409 };
  }

  if (existing?.verified === false && body?.acknowledgeUnverified !== true) {
    return {
      error: '미검증 세액표에 대한 확인(acknowledgeUnverified: true)이 필요합니다.',
      statusCode: 400,
    };
  }

  const updateData = {
    state: 'CONFIRMED' as const,
    confirmed_at: toKstDateTimeString(),
    confirmed_by: operator_uid,
    acknowledge_unverified: true,
    updated_at: toKstDateTimeString(),
  };

  await settleRef.update(updateData);

  try {
    await logWORMEvent({
      company_code,
      operator_uid,
      actionType: 'UPDATE',
      targetModule: 'YearEnd',
      targetId: `${year}_${uid}`,
      reason: '연말정산 확정',
      after_state: { count: 1, year, type: 'CONFIRM' },
    });
  } catch (err) {
    console.error('[WORM] YearEnd confirm log failed:', err);
  }

  return { success: true, settlement: { ...existing, ...updateData } };
}

export async function getDocumentData(
  company_code: string,
  year: number,
  kind: string,
  uid?: string | null
) {
  if (validateYearBody(year) === null) {
    return { error: '유효한 연도가 아닙니다.', statusCode: 400 };
  }
  if (kind !== 'receipt' && kind !== 'statement') {
    return { error: 'kind는 receipt 또는 statement여야 합니다.', statusCode: 400 };
  }

  const compSnap = await adminDb.collection('Companies').doc(company_code).get();
  const compData = compSnap.exists ? compSnap.data() : {};

  if (kind === 'receipt') {
    if (!uid) {
      return { error: '영수증 조회에는 uid가 필요합니다.', statusCode: 400 };
    }
    const snap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('YearEndSettlements')
      .doc(`${year}_${uid}`)
      .get();

    if (!snap.exists) {
      return { error: '정산 내역을 찾을 수 없습니다.', statusCode: 404 };
    }
    const settleData = snap.data();
    const receipt = buildReceiptData({
      ...settleData,
      company_name: compData?.name || compData?.company_name,
      business_reg_no: compData?.business_number || compData?.business_reg_no,
    });
    return { success: true, receipt };
  }

  let settlements: any[] = [];
  if (uid) {
    const snap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('YearEndSettlements')
      .doc(`${year}_${uid}`)
      .get();
    if (snap.exists) {
      settlements = [snap.data()];
    }
  } else {
    const snap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('YearEndSettlements')
      .where('year', '==', year)
      .get();
    settlements = snap.docs.map((d: any) => d.data());
  }

  const statement = buildStatementRows(settlements, { verified: false });
  return { success: true, statement };
}
