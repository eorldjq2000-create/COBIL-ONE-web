import { FieldValue } from 'firebase-admin/firestore';
import { docBranchUid } from '@/lib/branch/docBranch';
import { logAuditAction } from '@/utils/auditLogger';
import { generateSubcontractOrderNo } from '@/lib/production/subcontract/subcontractNumber';
import { assertCanCancelOrder } from '@/lib/production/subcontract/subcontractInvariants';
import { getOrCreateSubcontractorWarehouse } from './warehouseHelper';
import type { SubcontractOrder, SubcontractMaterial } from '@/lib/production/subcontract/types';

export interface CreateSubcontractOrderInput {
  subcontractor_id: string;
  subcontractor_name: string;
  process_name: string;
  item_id: string;
  item_name: string;
  sku_code: string;
  qty: number;
  unit_price: number;
  source_warehouse_id: string;
  dest_warehouse_id?: string;
  production_order_id?: string | null;
  due_date: string;
  materials: Array<{
    item_id: string;
    item_name: string;
    sku_code: string;
    qty_per_unit: number;
  }>;
}

export async function createSubcontractOrder(
  db: any,
  company_code: string,
  input: CreateSubcontractOrderInput,
  actor: { uid: string; name?: string; rank?: string; userData?: any }
): Promise<SubcontractOrder> {
  const companyRef = db.collection('Companies').doc(company_code);
  const warehouseId = await getOrCreateSubcontractorWarehouse(
    db,
    company_code,
    input.subcontractor_id,
    input.subcontractor_name,
    actor.userData
  );

  const orderRef = companyRef.collection('SubcontractOrders').doc();
  const orderNo = generateSubcontractOrderNo(orderRef.id);
  const branchUid = docBranchUid({ actor: actor.userData });

  const materials: SubcontractMaterial[] = input.materials.map((m) => ({
    item_id: m.item_id,
    item_name: m.item_name,
    sku_code: m.sku_code,
    qty_per_unit: Number(m.qty_per_unit),
    issued_qty: 0,
    consumed_qty: 0,
    loss_qty: 0,
  }));

  const orderData: Record<string, any> = {
    id: orderRef.id,
    no: orderNo,
    subcontractor_id: input.subcontractor_id,
    subcontractor_name: input.subcontractor_name,
    warehouse_id: warehouseId,
    source_warehouse_id: input.source_warehouse_id,
    dest_warehouse_id: input.dest_warehouse_id || input.source_warehouse_id,
    production_order_id: input.production_order_id || null,
    process_name: input.process_name,
    item_id: input.item_id,
    item_name: input.item_name,
    sku_code: input.sku_code,
    qty: Number(input.qty),
    received_qty: 0,
    defect_qty: 0,
    unit_price: Number(input.unit_price),
    total_price: Math.floor(Number(input.qty) * Number(input.unit_price)),
    settled_amount: 0,
    materials,
    status: 'DRAFT',
    due_date: input.due_date,
    branch_uid: branchUid,
    created_at: FieldValue.serverTimestamp(),
    created_by: actor.uid,
    updated_at: FieldValue.serverTimestamp(),
  };

  await orderRef.set(orderData);

  // 거래처에 is_subcontractor: true 플래그 부여
  try {
    await companyRef.collection('Clients').doc(input.subcontractor_id).update({
      is_subcontractor: true,
      subcontractor_warehouse_id: warehouseId,
      updated_at: FieldValue.serverTimestamp(),
    });
  } catch {
    // Clients 문서 업데이트 실패 시 무시(공급사이거나 별도 컬렉션일 수 있음)
  }

  try {
    logAuditAction({ set: (ref: any, d: any) => ref.set(d) }, db, {
      company_code,
      branchCode: branchUid,
      uid: actor.uid,
      name: actor.name || '담당자',
      rank: actor.rank || '사원',
      module: 'production',
      action: 'CREATE',
      documentId: orderRef.id,
      afterData: orderData,
    });
  } catch {
    // 감사로그 실패 시 예외 무시
  }

  return orderData as SubcontractOrder;
}

export async function getSubcontractOrder(
  db: any,
  company_code: string,
  orderId: string
): Promise<SubcontractOrder | null> {
  const doc = await db.collection('Companies').doc(company_code).collection('SubcontractOrders').doc(orderId).get();
  if (!doc.exists) return null;
  return { id: doc.id, ...doc.data() } as SubcontractOrder;
}

export async function listSubcontractOrders(
  db: any,
  company_code: string,
  statusFilter?: string
): Promise<SubcontractOrder[]> {
  let q = db.collection('Companies').doc(company_code).collection('SubcontractOrders');
  if (statusFilter && statusFilter !== 'ALL') {
    q = q.where('status', '==', statusFilter);
  }
  const snap = await q.limit(100).get();
  const list = snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
  return list.sort((a: any, b: any) => {
    const timeA = a.created_at?.toMillis ? a.created_at.toMillis() : 0;
    const timeB = b.created_at?.toMillis ? b.created_at.toMillis() : 0;
    return timeB - timeA;
  });
}

export async function cancelSubcontractOrder(
  db: any,
  company_code: string,
  orderId: string,
  actor: { uid: string; name?: string; rank?: string }
): Promise<SubcontractOrder> {
  const orderRef = db.collection('Companies').doc(company_code).collection('SubcontractOrders').doc(orderId);
  const snap = await orderRef.get();
  if (!snap.exists) {
    throw new Error('외주 발주서를 찾을 수 없습니다.');
  }
  const order = snap.data() as SubcontractOrder;
  assertCanCancelOrder(order);

  await orderRef.update({
    status: 'CANCELLED',
    updated_at: FieldValue.serverTimestamp(),
    cancelled_at: FieldValue.serverTimestamp(),
    cancelled_by: actor.uid,
  });

  return { ...order, status: 'CANCELLED' };
}
