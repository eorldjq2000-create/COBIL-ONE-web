import { adminDb } from '@/lib/firebaseAdmin';
import { toKstDateTimeString } from '@/lib/kst';
import { docBranchUid } from '@/lib/branch/docBranch';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { isValidDateString } from '@/lib/hr/insurance/eventRules.logic';
import type {
  InsuranceStatus,
  InsuranceEvent,
} from '@/lib/hr/insurance/types';

export {
  updateInsuranceFilingState,
  getHrFilingProfile,
  updateHrFilingProfile,
} from './insuranceService.parts';

export async function getInsuranceStatuses(
  company_code: string
): Promise<InsuranceStatus[]> {
  const colRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('InsuranceStatuses');
  const snap = await colRef.get();
  return snap.docs.map((d: any) => d.data() as InsuranceStatus);
}

export async function updateInsuranceStatus(
  company_code: string,
  body: any,
  operator_uid: string,
  userData: any
): Promise<{ success?: boolean; status?: any; error?: string; statusCode?: number }> {
  const targetUid = String(body.uid || '').trim();
  if (!targetUid) {
    return { error: 'uid는 필수입니다.', statusCode: 400 };
  }

  const userDoc = await adminDb.collection('Users').doc(targetUid).get();
  if (!userDoc.exists || userDoc.data()?.company_code !== company_code) {
    return { error: '해당 회사 소속 직원이 아닙니다.', statusCode: 404 };
  }

  const statusRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('InsuranceStatuses')
    .doc(targetUid);

  const beforeSnap = await statusRef.get();
  const beforeData = beforeSnap.exists ? beforeSnap.data() : null;

  const updatedData: InsuranceStatus = {
    uid: targetUid,
    employee_name:
      body.employee_name ?? beforeData?.employee_name ?? userDoc.data()?.name ?? '',
    work_type:
      body.work_type ?? beforeData?.work_type ?? userDoc.data()?.work_type ?? '',
    coverage: body.coverage ??
      beforeData?.coverage ?? {
        pension: true,
        health: true,
        employment: true,
        industrial: true,
      },
    acquired_at:
      body.acquired_at !== undefined
        ? body.acquired_at
        : (beforeData?.acquired_at ?? null),
    lost_at:
      body.lost_at !== undefined
        ? body.lost_at
        : (beforeData?.lost_at ?? null),
    standard_monthly_income:
      body.standard_monthly_income !== undefined
        ? body.standard_monthly_income
        : (beforeData?.standard_monthly_income ?? null),
    state: body.state ?? beforeData?.state ?? 'ACTIVE',
    updated_at: toKstDateTimeString(),
    updated_by: operator_uid,
    branch_uid: docBranchUid({
      source: {
        branch_uid:
          body.branch_uid ??
          beforeData?.branch_uid ??
          userDoc.data()?.branch_uid,
      },
      actor: userData,
    }),
  };

  await statusRef.set(updatedData, { merge: true });

  try {
    await logWORMEvent({
      company_code,
      operator_uid,
      actionType: beforeData ? 'UPDATE' : 'CREATE',
      targetModule: 'InsuranceStatuses',
      targetId: targetUid,
      reason: '4대보험 상태 및 보수월액 수정',
      before_state: beforeData,
      after_state: updatedData,
    });
  } catch (wormErr) {
    console.error('[WORM] InsuranceStatuses log failed:', wormErr);
  }

  return { success: true, status: updatedData };
}

export async function getInsuranceEvents(
  company_code: string,
  filingState?: string
): Promise<InsuranceEvent[]> {
  const colRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('InsuranceEvents');

  let query: any = colRef;
  if (filingState) {
    query = query.where('filing_state', '==', filingState);
  }
  const snap = await query.get();
  return snap.docs.map((d: any) => d.data() as InsuranceEvent);
}

export async function createInsuranceEvent(
  company_code: string,
  body: any,
  _operator_uid: string,
  userData: any
): Promise<{ success?: boolean; id?: string; duplicated?: boolean; error?: string; statusCode?: number }> {
  const targetUid = String(body.uid || '').trim();
  if (!targetUid) {
    return { error: 'uid는 필수입니다.', statusCode: 400 };
  }
  if (!body.type || (body.type !== 'ACQUIRE' && body.type !== 'LOSE')) {
    return { error: '유효한 이벤트 유형(ACQUIRE 또는 LOSE)이 필요합니다.', statusCode: 400 };
  }
  const eventDate = String(body.event_date || '').trim();
  if (!isValidDateString(eventDate)) {
    return { error: '유효한 YYYY-MM-DD 날짜가 필요합니다.', statusCode: 400 };
  }

  const userDoc = await adminDb.collection('Users').doc(targetUid).get();
  if (!userDoc.exists || userDoc.data()?.company_code !== company_code) {
    return { error: '해당 회사 소속 직원이 아닙니다.', statusCode: 404 };
  }

  const id = `${body.type}_${targetUid}_${eventDate}`;
  const eventRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('InsuranceEvents')
    .doc(id);

  const eventData: InsuranceEvent = {
    id,
    type: body.type,
    uid: targetUid,
    employee_name: body.employee_name ?? userDoc.data()?.name ?? '',
    event_date: eventDate,
    reason_code: body.reason_code ?? '',
    source: body.source ?? 'MANUAL',
    filing_state: 'DRAFT',
    layoutVerified: false,
    branch_uid: docBranchUid({
      source: {
        branch_uid: body.branch_uid ?? userDoc.data()?.branch_uid,
      },
      actor: userData,
    }),
    created_at: toKstDateTimeString(),
  };

  try {
    await eventRef.create(eventData);
    return { success: true, id, duplicated: false };
  } catch (err: any) {
    const msg = String(err?.message || '');
    const isAlreadyExists =
      err?.code === 6 ||
      err?.code === 'already-exists' ||
      msg.includes('ALREADY_EXISTS') ||
      msg.includes('already exists');
    if (isAlreadyExists) {
      return { success: true, id, duplicated: true };
    }
    throw err;
  }
}
