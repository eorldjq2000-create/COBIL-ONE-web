import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { ProductionOrderPayload } from '@/validators/scm.schema';
import { docBranchUid, resolveActorBranchUid } from '@/lib/branch/docBranch';

export class ProductionService {
  /**
   * 생산 지시서 생성 (BOM 하위 품목 연산 및 재고 예약 뼈대)
   */
  static async createOrder(company_code: string, payload: ProductionOrderPayload, uid: string, actorBranch?: string) {
    const db = getFirestore();
    const idempotencyRef = db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(payload.idempotency_key);
    const orderRef = db.collection('Companies').doc(company_code).collection('ProductionOrders').doc();

    const actorBranchUidValue = actorBranch ?? await resolveActorBranchUid(db, company_code, uid);
    const branchUid = docBranchUid({ actor: actorBranchUidValue });

    return await db.runTransaction(async (transaction) => {
      // 1. 멱등성 검증
      const idLogDoc = await transaction.get(idempotencyRef);
      if (idLogDoc.exists) {
        throw new Error('Idempotency collision: Duplicate request detected');
      }

      // 2. BOM 하위 원자재 및 소요량 계산
      const requiredMaterials = payload.bom_items && payload.bom_items.length > 0
        ? payload.bom_items.map((bom: {
            raw_material_id?: string | null;
            raw_material_name?: string;
            name?: string;
            required_quantity?: number;
            qty?: number;
            unit?: string;
            sku_code?: string | null;
          }) => {
            const rawMatName = bom.raw_material_name || bom.name || '';
            const sku = bom.sku_code || (
              bom.raw_material_id && bom.raw_material_id !== rawMatName ? bom.raw_material_id : undefined
            );
            const matItem: {
              name: string;
              required_qty: number;
              unit: string;
              sku_code?: string;
            } = {
              name: rawMatName,
              required_qty: Math.floor((bom.required_quantity || bom.qty || 1) * payload.quantity),
              unit: bom.unit || '개',
            };
            if (sku) {
              matItem.sku_code = sku;
            }
            return matItem;
          })
        : [];

      // 3. 지시서 본체 기록
      const rawPayload = payload as Record<string, unknown>;
      const targetWarehouseId = (typeof rawPayload.warehouse_id === 'string' ? rawPayload.warehouse_id : null) || payload.branch_id;
      const targetBranchId = (typeof rawPayload.user_branch === 'string' ? rawPayload.user_branch : null) || payload.branch_id;

      const orderData = {
        product_id: payload.product_id,
        product_name: payload.product_name,
        branch_id: targetBranchId,
        warehouse_id: targetWarehouseId,
        quantity: Math.floor(payload.quantity),
        planned_qty: Math.floor(payload.quantity),
        due_date: payload.due_date,
        status: "PLANNED",
        required_materials: requiredMaterials,
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
        branch_uid: branchUid
      };

      transaction.set(orderRef, orderData);

      // 4. BOM 하위 원자재 (Allocated Stock 뼈대)
      if (payload.bom_items && payload.bom_items.length > 0) {
        payload.bom_items.forEach(bom => {
          const bomRef = orderRef.collection('BOM_Items').doc();
          const requiredQty = Math.floor(bom.required_quantity * payload.quantity);
          
          transaction.set(bomRef, {
            ...bom,
            required_quantity: requiredQty,
            allocated_quantity: 0 // 향후 WMS 연동 시 재고 예약(Allocate)을 위한 뼈대 필드
          });
        });
      }

      // 4. 멱등성 기록
      transaction.set(idempotencyRef, {
        action: 'CREATE_PRODUCTION_ORDER',
        created_at: FieldValue.serverTimestamp(),
        created_by: uid
      });

      return orderRef.id;
    });
  }
}
