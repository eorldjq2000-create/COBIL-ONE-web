import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { RankType } from '@/constants/rankWeight';
import { getShipmentStatus } from '@/lib/logistics/shipmentStatus';
import { err, validateOrderBranchPermission } from '@/lib/logistics/executeShipment.parts';

export interface DeliverShipmentInput {
  uid: string;
  actor?: {
    uid?: string;
    role?: string;
    branch?: string;
    rank?: RankType | string;
    [key: string]: unknown;
  };
  userRole?: string;
  userBranch?: string;
  callerRank?: RankType | string;
  now?: Date;
  nowMs?: number;
  skipBranchValidation?: boolean;
}

export interface DeliverShipmentResult {
  status: 'DELIVERED';
  success?: boolean;
  idempotent?: boolean;
}

/**
 * 출하 문서 배송완료 트랜잭션 공용 처리 함수.
 * - SHIPPED, PARTIAL_SHIPPED → DELIVERED 전이
 * - 이미 DELIVERED인 경우 멱등 반환 ({ idempotent: true, status: 'DELIVERED' }, 쓰기 0)
 * - READY, CANCELED → 409 INVALID_STATUS
 * - return_status === 'FULL' → 409 ALREADY_FULLY_RETURNED
 * - 미존재 → 404 NOT_FOUND
 */
export async function deliverShipmentInTx(
  tx: Transaction | any,
  db: Firestore | FirebaseFirestore.Firestore | any,
  company_code: string,
  shipmentId: string,
  input: DeliverShipmentInput
): Promise<DeliverShipmentResult> {
  const shipmentRef = db.collection('Companies').doc(company_code).collection('Shipments').doc(shipmentId);

  // 1. 읽기 단계
  const shipSnap = await tx.get(shipmentRef);
  if (!shipSnap.exists) {
    throw err('출하 문서를 찾을 수 없습니다.', 404, 'NOT_FOUND');
  }
  const shipData = (typeof shipSnap.data === 'function' ? shipSnap.data() : shipSnap.data) || {};

  // 2. 권한 및 상태 검증
  const userRole = input.userRole ?? input.actor?.role ?? 'user';
  const userBranch = input.userBranch ?? input.actor?.branch ?? '';
  const callerRank = (input.callerRank ?? input.actor?.rank ?? '사원') as RankType;
  const uid = input.uid ?? input.actor?.uid ?? '';

  if (input.skipBranchValidation !== true) {
    validateOrderBranchPermission(shipData, userBranch, userRole, callerRank);
  }

  const status = getShipmentStatus(shipData);
  if (status === 'DELIVERED') {
    return { idempotent: true, status: 'DELIVERED' };
  }

  if (['READY', 'CANCELED'].includes(status)) {
    throw err(`현재 상태(${status})에서는 배송 완료 처리를 할 수 없습니다.`, 409, 'INVALID_STATUS');
  }

  if (shipData.return_status === 'FULL') {
    throw err('이미 전량 반품된 출하 건입니다.', 409, 'ALREADY_FULLY_RETURNED');
  }

  if (!['SHIPPED', 'PARTIAL_SHIPPED'].includes(status)) {
    throw err(`배송 완료로 전이할 수 없는 상태입니다: ${status}`, 409, 'INVALID_STATUS');
  }

  // 3. 쓰기 단계
  const now = input.now ?? (input.nowMs ? new Date(input.nowMs) : new Date());
  const existingHistory = Array.isArray(shipData.status_history) ? shipData.status_history : [];
  const updatedHistory = [...existingHistory, { status: 'DELIVERED', at: now, by: uid }];

  tx.set(
    shipmentRef,
    {
      status: 'DELIVERED',
      delivered_at: now,
      delivered_by: uid,
      status_history: updatedHistory,
    },
    { merge: true }
  );

  return { success: true, status: 'DELIVERED' };
}
