import { adminDb } from '@/lib/firebaseAdmin';
import { toKstDateTimeString } from '@/lib/kst';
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

const ALLOWED_PROFILE_FIELDS = [
  'business_reg_no',
  'insurance_site_no',
  'employer_name',
  'company_name',
  'phone',
] as const;

export async function getHrFilingProfile(company_code: string) {
  const profileRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('HrFilingProfile')
    .doc('main');
  const snap = await profileRef.get();
  if (!snap.exists) return null;
  const data = snap.data() || {};
  const projected: Record<string, any> = {};
  for (const field of ALLOWED_PROFILE_FIELDS) {
    if (data[field] !== undefined) {
      projected[field] = data[field];
    }
  }
  if (data.updated_at !== undefined) projected.updated_at = data.updated_at;
  if (data.updated_by !== undefined) projected.updated_by = data.updated_by;
  return projected;
}

export async function updateHrFilingProfile(
  company_code: string,
  body: any,
  operator_uid: string,
  _userData?: any
) {
  const profileRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('HrFilingProfile')
    .doc('main');

  const profileData: Record<string, any> = {
    updated_at: toKstDateTimeString(),
    updated_by: operator_uid,
  };
  for (const field of ALLOWED_PROFILE_FIELDS) {
    if (body && body[field] !== undefined) {
      profileData[field] = body[field];
    }
  }

  await profileRef.set(profileData, { merge: true });
  return profileData;
}
