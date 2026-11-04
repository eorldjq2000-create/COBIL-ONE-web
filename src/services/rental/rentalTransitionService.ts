import type { Firestore } from 'firebase-admin/firestore';
import type { AppUserData } from '@/lib/api-auth';
import type { RentalContract, RentalStatus, ContractKind } from '@/lib/rental/types';
import { assertValidRentalTransition } from '@/lib/rental/rentalTransitions';
import { getContractCollectionName } from './rentalCommon';
import { toKstDateTimeString } from '@/lib/kst';
import { logAuditAction } from '@/utils/auditLogger';

export interface TransitionInput {
  contractId: string;
  kind: ContractKind;
  newStatus: RentalStatus;
  note?: string;
  settlementNotes?: string;
}

export async function transitionRentalContract(
  db: Firestore,
  company_code: string,
  uid: string,
  userData: AppUserData,
  input: TransitionInput
): Promise<RentalContract> {
  const colName = getContractCollectionName(input.kind);
  const contractRef = db.collection('Companies').doc(company_code).collection(colName).doc(input.contractId);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(contractRef);
    if (!snap.exists) {
      throw new Error('CONTRACT_NOT_FOUND');
    }

    const current = snap.data() as Omit<RentalContract, 'id'>;
    const currentStatus = current.status;

    assertValidRentalTransition(currentStatus, input.newStatus);

    const nowKst = toKstDateTimeString();
    const updateData: Record<string, any> = {
      status: input.newStatus,
      updated_at: nowKst,
      updated_by: uid,
    };

    if (input.settlementNotes) {
      updateData.settlement_notes = input.settlementNotes;
    }

    tx.update(contractRef, updateData);

    // 회수 시 자산 상태 복귀 (SPEC 명시)
    if (input.newStatus === 'RETURNED' && current.asset_id) {
      const fixedAssetRef = db.collection('Companies').doc(company_code).collection('FixedAssets').doc(current.asset_id);
      const faSnap = await tx.get(fixedAssetRef);
      if (faSnap.exists) {
        tx.update(fixedAssetRef, {
          rental_status: 'AVAILABLE',
          updated_at: nowKst,
        });
      }
    } else if (input.newStatus === 'ACTIVE' && current.asset_id) {
      const fixedAssetRef = db.collection('Companies').doc(company_code).collection('FixedAssets').doc(current.asset_id);
      const faSnap = await tx.get(fixedAssetRef);
      if (faSnap.exists) {
        tx.update(fixedAssetRef, {
          rental_status: 'RENTED',
          updated_at: nowKst,
        });
      }
    }

    // Append-only 이력 기록
    const histRef = contractRef.collection('History').doc();
    tx.set(histRef, {
      contract_id: input.contractId,
      action: 'STATUS_CHANGE',
      from_status: currentStatus,
      to_status: input.newStatus,
      note: input.note || `상태 변경: ${currentStatus} -> ${input.newStatus}`,
      performed_by: userData.name || userData.user_name || uid,
      performed_at: nowKst,
    });

    logAuditAction(tx, db, {
      company_code,
      branchCode: userData.branch_code || 'HQ',
      uid,
      name: userData.name || userData.user_name || '관리자',
      rank: userData.position_name || userData.rank || '사원',
      module: colName,
      action: 'UPDATE',
      documentId: input.contractId,
      beforeData: { status: currentStatus },
      afterData: { status: input.newStatus },
    });

    return {
      id: input.contractId,
      ...current,
      ...updateData,
    } as RentalContract;
  });
}
