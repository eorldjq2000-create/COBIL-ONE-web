import { RankType } from '@/constants/rankWeight';
import { availableOf } from '@/lib/inventory/availableQty';
import {
  err,
  validateOrderBranchPermission,
  parseAndValidateOrderItems,
  resolveRequestedItems,
  calculateShipmentOrderItems,
} from './executeShipment.parts';
import { checkShipmentIdempotency } from './shipmentIdempotency';
import { NormalizedShipmentLine } from './shipmentLines';
import { docBranchUid, actorBranchUid, resolveActorBranchUid } from '@/lib/branch/docBranch';
import { buildInstructSavedLines, type InstructLineInput } from './shipmentInstructLots';

export interface ExecuteShipmentInstructParams {
  company_code: string;
  salesOrderId: string;
  warehouseId: string;
  lines: InstructLineInput[];
  key: string;
  requestHash: string;
  uid: string;
  userRole: string;
  userBranch: string;
  callerRank: RankType | string;
  carrierName?: string;
  trackingNumber?: string;
  memo?: string;
  userData?: any;
}

export interface ShipmentInstructResult {
  shipmentId: string;
  status: string;
  stockWarnings: Array<{ item_key: string; available: number; requested: number }>;
  idempotent?: boolean;
}

export async function executeShipmentInstruct(
  db: any,
  params: ExecuteShipmentInstructParams
): Promise<ShipmentInstructResult> {
  const {
    company_code,
    salesOrderId,
    warehouseId,
    lines,
    key,
    requestHash,
    uid,
    userRole,
    userBranch,
    callerRank,
    carrierName,
    trackingNumber,
    memo,
    userData,
  } = params;

  const actorBranch = userData
    ? actorBranchUid(userData)
    : (userBranch ? actorBranchUid(userBranch) : await resolveActorBranchUid(db, company_code, uid));

  const shipmentRef = db.collection('Companies').doc(company_code).collection('Shipments').doc(`INS_${key}`);
  const salesOrderRef = db.collection('Companies').doc(company_code).collection('SalesOrders').doc(salesOrderId);
  const whItemsRef = db.collection('Companies').doc(company_code).collection('Lists').doc(warehouseId).collection('Items');

  return await db.runTransaction(async (tx: any) => {
    // 1. 멱등성 검사 (읽기)
    const idemResult = await checkShipmentIdempotency(tx, shipmentRef, key, requestHash);
    if (idemResult) {
      return {
        idempotent: true,
        shipmentId: idemResult.shipmentId,
        status: 'READY',
        stockWarnings: [],
      };
    }

    // 2. 수주 문서 조회 (읽기)
    const soSnap = await tx.get(salesOrderRef);
    if (!soSnap.exists) {
      throw err('해당 수주 건을 찾을 수 없습니다.', 404, 'NOT_FOUND');
    }
    const soData = soSnap.data() || {};
    const soStatus = soData.status;
    if (['CANCELED', 'CANCELLED', 'REJECTED'].includes(soStatus)) {
      throw err('취소 또는 거부된 수주 건입니다.', 409, 'ORDER_CANCELED');
    }
    if (['PENDING', 'PENDING_PRICE_APPROVAL'].includes(soStatus)) {
      throw err('승인되지 않은 수주 건입니다.', 409, 'ORDER_NOT_APPROVED');
    }

    // 지점 권한 검사
    validateOrderBranchPermission(soData, userBranch, userRole, callerRank);

    // 품목 파싱 및 잔여 수량 초과 검사 (읽기)
    const itemsSubSnap = await tx.get(salesOrderRef.collection('Items'));
    const { currentOrderItems } = parseAndValidateOrderItems(soData, itemsSubSnap);
    const requestedItems = resolveRequestedItems(currentOrderItems, lines);
    calculateShipmentOrderItems(currentOrderItems, requestedItems);

    // 3. 재고 가용성 확인 (읽기 전용 계산)
    const stockWarnings: Array<{ item_key: string; available: number; requested: number }> = [];
    const itemDocIds = new Map<string, string>();
    for (const line of lines) {
      const lk = String(line.item_key ?? '').trim();
      const req = requestedItems.find((r: any) => {
        const oi = currentOrderItems[r.matchedIdx];
        return (
          lk === String(r.item_id) ||
          lk === String(r.item_name) ||
          (oi && (lk === String(oi.docId) || lk === String(oi.item_id) || lk === String(r.matchedIdx)))
        );
      });
      const requestedQty = req ? Number(req.qty) : Number(line.qty);
      const targetId = (req?.item_id ? String(req.item_id).trim() : '') || lk;
      const targetName = req?.item_name || '';

      let whDocSnap: any = null;
      if (targetId) {
        const snap = await tx.get(whItemsRef.doc(targetId));
        if (snap.exists) {
          whDocSnap = snap;
        } else {
          const qSnap = await tx.get(whItemsRef.where('sku_code', '==', targetId).limit(1));
          if (!qSnap.empty) {
            whDocSnap = qSnap.docs[0];
          }
        }
      }
      if (!whDocSnap && targetName) {
        const nameSnap = await tx.get(whItemsRef.where('item_name', '==', targetName).limit(1));
        if (!nameSnap.empty) {
          whDocSnap = nameSnap.docs[0];
        }
      }

      if (whDocSnap?.id) itemDocIds.set(lk, whDocSnap.id);

      const whData = whDocSnap?.exists !== false && whDocSnap
        ? (typeof whDocSnap.data === 'function' ? whDocSnap.data() : whDocSnap.data)
        : null;
      const available = whData ? availableOf(whData) : 0;
      if (available < requestedQty) {
        stockWarnings.push({ item_key: lk, available, requested: requestedQty });
      }
    }

    // 4. 쓰기는 Shipments 1건만 수행
    const now = new Date();
    const branchUid = docBranchUid({ actor: actorBranch, source: soData });
    const shipmentData = {
      status: 'READY',
      status_history: [{ status: 'READY', at: now, by: uid }],
      sales_order_id: salesOrderId,
      sales_order_no: soData.sales_order_no ?? soData.order_number ?? '',
      warehouse_id: warehouseId,
      lines: buildInstructSavedLines(lines, itemDocIds),
      carrier_name: carrierName ?? '',
      tracking_number: trackingNumber ?? '',
      memo: memo ?? '',
      created_at: now,
      created_by: uid,
      company_code,
      request_hash: requestHash,
      branch_id: soData.branch_id ?? '',
      branch_uid: branchUid,
    };

    tx.set(shipmentRef, shipmentData);

    return {
      shipmentId: shipmentRef.id,
      status: 'READY',
      stockWarnings,
    };
  });
}
