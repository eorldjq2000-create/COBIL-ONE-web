import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { matchInventoryItem } from '@/lib/production/matchInventoryItem';
import { stockChangeFor } from '@/lib/inventory/stockChangeFor';

interface ReturnMaterialItem {
  name: string;
  qty: number;
  returned_at?: string;
  returned_by?: string;
}

interface RawMaterial {
  name?: string;
  raw_material_name?: string;
  item_name?: string;
  required_qty?: number;
  required_quantity?: number;
  qty?: number;
  sku_code?: string;
  raw_material_id?: string;
}

const ReturnItemSchema = z.object({
  name: z.string().min(1, '자재명이 누락되었습니다.'),
  qty: z.number().positive('반납 수량은 0보다 커야 합니다.'),
});

const ReturnBodySchema = z.object({
  orderId: z.string().min(1, '지시서 ID가 누락되었습니다.'),
  items: z.array(ReturnItemSchema).min(1, '반납할 자재 항목이 필요합니다.'),
});

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData || !authResult.uid) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(uid, company_code, 'canWriteProduction', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '생산/MES 쓰기 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = ReturnBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid parameters' }, { status: 400 });
    }
    const { orderId, items } = parsed.data;

    const companyRef = adminDb.collection('Companies').doc(company_code);
    const orderRef = companyRef.collection('ProductionOrders').doc(orderId);

    await adminDb.runTransaction(async (transaction) => {
      // 1. 모든 읽기 작업 선행
      const orderSnap = await transaction.get(orderRef);
      if (!orderSnap.exists) {
        throw new Error('NOT_FOUND: 해당 생산지시를 찾을 수 없습니다.');
      }
      const orderData = orderSnap.data() || {};

      if (orderData.status !== 'IN_PROGRESS' && orderData.status !== 'COMPLETED') {
        throw new Error('VALIDATION_ERROR: 진행중 또는 완료된 생산지시만 자재 반납이 가능합니다.');
      }

      const whId = orderData.warehouse_id;
      if (!whId) {
        throw new Error('VALIDATION_ERROR: 창고가 지정되지 않은 생산지시입니다.');
      }
      const whName = orderData.warehouse_name || '';

      const rawMats = (orderData.required_materials ?? orderData.materials ?? []) as RawMaterial[];
      const existingReturns = (orderData.returned_materials ?? []) as ReturnMaterialItem[];

      for (const item of items) {
        const reqMat = rawMats.find(rm => (rm.name || rm.raw_material_name || rm.item_name) === item.name);
        const reqQty = Number(reqMat?.required_qty ?? reqMat?.required_quantity ?? reqMat?.qty ?? 0);
        const prevReturned = existingReturns
          .filter(rm => rm.name === item.name)
          .reduce((sum, rm) => sum + Number(rm.qty || 0), 0);
        if (prevReturned + item.qty > reqQty) {
          throw new Error(
            `VALIDATION_ERROR: [${item.name}] 반납 합계(${prevReturned + item.qty})가 소요량(${reqQty})을 초과합니다.`
          );
        }
      }

      const itemsColRef = companyRef.collection('Lists').doc(whId).collection('Items');
      const invSnap = await transaction.get(itemsColRef);
      interface ReturnInvDoc {
        id: string; ref: FirebaseFirestore.DocumentReference;
        item_name?: string; sku_code?: string; quantity?: number; raw: Record<string, unknown>;
      }
      const inventoryDocs: ReturnInvDoc[] = invSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id, ref: d.ref, raw: data,
          item_name: typeof data.item_name === 'string' ? data.item_name : undefined,
          sku_code: typeof data.sku_code === 'string' ? data.sku_code : undefined,
          quantity: typeof data.quantity === 'number' ? data.quantity : undefined,
        };
      });

      // 2. 모든 쓰기 작업 실행
      const dateStr = new Date().toISOString().split('T')[0];
      const nowIso = new Date().toISOString();

      for (const item of items) {
        const reqMat = rawMats.find(rm => (rm.name || rm.raw_material_name || rm.item_name) === item.name);
        const matSku = reqMat?.sku_code || (
          reqMat?.raw_material_id && reqMat.raw_material_id !== item.name ? reqMat.raw_material_id : undefined
        );
        const invDoc = matchInventoryItem(inventoryDocs, { sku_code: matSku, name: item.name }, { allowNotFound: true });
        const prevQ = Number(invDoc?.quantity) || 0, chg = stockChangeFor(invDoc?.raw, prevQ, prevQ + item.qty, { qty: item.qty, unitCost: null }, item.name);
        let itemId: string;
        if (invDoc) {
          itemId = invDoc.id;
          transaction.update(invDoc.ref as FirebaseFirestore.DocumentReference, {
            quantity: prevQ + item.qty,
            ...chg.itemPatch,
            updated_at: FieldValue.serverTimestamp(),
          });
        } else {
          const newDocRef = itemsColRef.doc();
          itemId = newDocRef.id;
          transaction.set(newDocRef, {
            item_name: item.name,
            quantity: item.qty, status: chg.itemPatch.status,
            warehouse_id: whId,
            warehouse_name: whName,
            company_code,
            ...(matSku ? { sku_code: matSku } : {}),
            created_at: FieldValue.serverTimestamp(),
            updated_at: FieldValue.serverTimestamp(),
          });
        }

        const txRef = companyRef.collection('Inventory_Transactions').doc();
        transaction.set(txRef, {
          company_code,
          type: 'IN',
          sub_type: '자재반납',
          reason_code: 'RETURN',
          memo: '생산 자재 반납',
          order_id: orderId,
          item_id: itemId,
          item_name: item.name,
          warehouse_id: whId,
          warehouse_name: whName,
          quantity: item.qty,
          date: dateStr,
          created_at: FieldValue.serverTimestamp(),
          created_by: uid,
          ...chg.txPatch,
          note: `생산 자재 반납 (${orderId})`,
        });
      }

      const newReturnedMaterials: ReturnMaterialItem[] = [
        ...existingReturns,
        ...items.map(it => ({
          name: it.name,
          qty: it.qty,
          returned_at: nowIso,
          returned_by: uid,
        })),
      ];

      transaction.update(orderRef, {
        returned_materials: newReturnedMaterials,
        updated_at: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({ success: true, message: '자재가 성공적으로 반납되었습니다.' });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Server error';
    if (errorMsg.startsWith('VALIDATION_ERROR:')) {
      return NextResponse.json({ error: errorMsg.replace('VALIDATION_ERROR: ', '') }, { status: 400 });
    }
    if (errorMsg.startsWith('NOT_FOUND:')) {
      return NextResponse.json({ error: errorMsg.replace('NOT_FOUND: ', '') }, { status: 404 });
    }
    return apiError(err, '자재 반납 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
