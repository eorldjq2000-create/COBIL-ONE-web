// CAPA 단계 전이 + 8D 갱신 트랜잭션 본문 (route.ts 에서 분리, 읽기→쓰기 순서 그대로)
import { assertTransition } from '@/lib/state-machines/assertTransition';
import type { Sanitized8D } from './capaEightD';

export interface CapaTransitionInput {
  docRef: FirebaseFirestore.DocumentReference;
  nextStage: any;
  effectiveness_verified: unknown;
  sanitized8D: Sanitized8D;
  uid: string;
  user_name?: string;
}

export async function runCapaTransition(
  adminDb: FirebaseFirestore.Firestore,
  input: CapaTransitionInput,
): Promise<Record<string, any>> {
  const { docRef, nextStage, effectiveness_verified, sanitized8D, uid, user_name } = input;
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists) {
      throw new Error('Target CAPA document not found');
    }

    const currentData = snap.data()!;
    const currentStage = currentData.stage || 'ISSUED';

    if (nextStage) {
      assertTransition('QMS_CAPA', currentStage, nextStage);
    }

    const patchFields: Record<string, any> = {
      updated_by: uid,
      updated_by_name: user_name || '담당자',
      updated_at: new Date().toISOString(),
    };

    if (nextStage) {
      patchFields.stage = nextStage;
    }

    if (typeof effectiveness_verified === 'boolean') {
      patchFields.effectiveness_verified = effectiveness_verified;
    }

    Object.keys(sanitized8D).forEach((k) => {
      patchFields[k] = sanitized8D[k];
    });

    tx.update(docRef, patchFields);

    return {
      ...currentData,
      ...patchFields,
    };
  });
}
