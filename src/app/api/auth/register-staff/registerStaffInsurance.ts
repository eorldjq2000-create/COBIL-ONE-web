import type { Firestore } from 'firebase-admin/firestore';
import { emitInsuranceEvent } from '@/services/hr/insurance/emitInsuranceEvent';

export interface EmitRegisterAcquireParams {
  cc: string;
  uid: string;
  name: string;
  date?: string | null;
  branchUid?: string | null;
}

export async function emitRegisterAcquire(
  db: Firestore | any,
  params: EmitRegisterAcquireParams
): Promise<void> {
  try {
    await emitInsuranceEvent(db, {
      type: 'ACQUIRE',
      cc: params.cc,
      uid: params.uid,
      name: params.name,
      date: params.date,
      source: 'REGISTER_STAFF',
      actor: { uid: params.uid, branch_uid: params.branchUid ?? null },
    });
  } catch {
    // 절대 throw 하지 않음 (emitInsuranceEvent가 이미 내부 방어함)
  }
}
