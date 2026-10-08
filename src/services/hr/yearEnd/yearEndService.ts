import { adminDb } from '@/lib/firebaseAdmin';
import { toKstDateTimeString } from '@/lib/kst';
import { docBranchUid } from '@/lib/branch/docBranch';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { validateDeductionInput } from '@/lib/hr/yearEnd/deductionInput.logic';
import {
  checkEmployeeInCompany,
  containsResidentNumber,
  validateYearBody,
} from './yearEndService.parts';

export {
  confirmSettlement,
  getDocumentData,
  parseYearParam,
  validateYearBody,
  containsResidentNumber,
} from './yearEndService.parts';

export { runYearEndSettlement } from './yearEndRun.parts';

export async function getDeductionInput(company_code: string, year: number, uid: string) {
  const snap = await adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('YearEndDeductionInputs')
    .doc(`${year}_${uid}`)
    .get();

  if (!snap.exists) {
    return { success: true, input: null };
  }
  return { success: true, input: snap.data() };
}

export async function saveDeductionInput(
  company_code: string,
  year: number,
  targetUid: string,
  body: unknown,
  operator_uid: string,
  userData?: any
) {
  if (validateYearBody(year) === null) {
    return { error: '유효한 연도가 아닙니다.', statusCode: 400 };
  }
  if (containsResidentNumber(body)) {
    return { error: '주민등록번호 형태의 입력은 허용되지 않습니다.', statusCode: 400 };
  }
  const empCheck = await checkEmployeeInCompany(company_code, targetUid);
  if (!empCheck.ok) {
    return { error: '해당 회사 소속 직원이 아닙니다.', statusCode: 404 };
  }

  const settleSnap = await adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('YearEndSettlements')
    .doc(`${year}_${targetUid}`)
    .get();

  if (settleSnap.exists && settleSnap.data()?.state === 'CONFIRMED') {
    return { error: '이미 확정된 연말정산입니다.', statusCode: 409 };
  }

  const valResult = validateDeductionInput(body);
  if (!valResult.valid || !valResult.data) {
    return { error: valResult.errors.join('; '), statusCode: 400 };
  }

  const inputDoc = {
    year,
    uid: targetUid,
    dependents_count: valResult.data.dependents_count,
    children_8_20: valResult.data.children_8_20 ?? 0,
    version: '2026.1-draft',
    entered_by: operator_uid,
    updated_at: toKstDateTimeString(),
    branch_uid: docBranchUid({ source: empCheck.userData, actor: userData }),
  };

  await adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('YearEndDeductionInputs')
    .doc(`${year}_${targetUid}`)
    .set(inputDoc, { merge: true });

  try {
    await logWORMEvent({
      company_code,
      operator_uid,
      actionType: 'UPDATE',
      targetModule: 'YearEnd',
      targetId: `${year}_${targetUid}`,
      reason: '공제 입력 저장',
      after_state: { count: 1, year, type: 'INPUTS' },
    });
  } catch (err) {
    console.error('[WORM] YearEndDeductionInputs log failed:', err);
  }

  return { success: true, input: inputDoc };
}

export async function getSettlements(company_code: string, year: number) {
  if (validateYearBody(year) === null) {
    return { error: '유효한 연도가 아닙니다.', statusCode: 400 };
  }
  const snap = await adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('YearEndSettlements')
    .where('year', '==', year)
    .get();

  const items = snap.docs.map((d: any) => d.data());
  return { success: true, items };
}
