import { adminDb } from '@/lib/firebaseAdmin';
import { toKstDateTimeString } from '@/lib/kst';
import { docBranchUid } from '@/lib/branch/docBranch';
import type { InsuranceFilingState } from '@/lib/hr/insurance/types';

const STATE_RANK: Record<string, number> = {
  DRAFT: 1,
  EXPORTED: 2,
  FILED: 3,
};

export async function updateInsuranceFilingState(
  company_code: string,
  id: string,
  newState: InsuranceFilingState
): Promise<{ success?: boolean; id?: string; filing_state?: string; error?: string; statusCode?: number }> {
  if (!id || !newState) {
    return { error: 'id와 filing_state는 필수입니다.', statusCode: 400 };
  }
  if (!STATE_RANK[newState]) {
    return { error: '유효한 filing_state(DRAFT, EXPORTED, FILED)가 필요합니다.', statusCode: 400 };
  }

  const eventRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('InsuranceEvents')
    .doc(id);

  const snap = await eventRef.get();
  if (!snap.exists) {
    return { error: '이벤트를 찾을 수 없습니다.', statusCode: 404 };
  }

  const currentData = snap.data();
  const currentState = currentData?.filing_state || 'DRAFT';

  if ((STATE_RANK[newState] ?? 0) < (STATE_RANK[currentState] ?? 0)) {
    return {
      error: '신고 상태를 이전 단계로 되돌릴 수 없습니다.',
      statusCode: 409,
    };
  }

  const updatePayload: Record<string, any> = {
    filing_state: newState,
  };
  if (newState === 'EXPORTED' && !currentData?.exported_at) {
    updatePayload.exported_at = toKstDateTimeString();
  }

  await eventRef.update(updatePayload);
  return { success: true, id, filing_state: newState };
}

export async function getHrFilingProfile(company_code: string) {
  const profileRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('HrFilingProfile')
    .doc('main');
  const snap = await profileRef.get();
  return snap.exists ? snap.data() : null;
}

export async function updateHrFilingProfile(
  company_code: string,
  body: any,
  operator_uid: string,
  userData: any
) {
  const profileRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('HrFilingProfile')
    .doc('main');

  const profileData = {
    ...body,
    updated_at: toKstDateTimeString(),
    updated_by: operator_uid,
    branch_uid: docBranchUid({ actor: userData }),
  };

  await profileRef.set(profileData, { merge: true });
  return profileData;
}
