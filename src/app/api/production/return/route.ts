import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { FieldValue } from 'firebase-admin/firestore';
import { toKstDateString } from '@/lib/kst';
import { docBranchUid } from '@/lib/branch/docBranch';
import { validateReturnLimits, aggregateReturns } from './aggregateReturns';
import { createStockTxBuffer, applyStockChangeInTx } from '@/lib/inventory/applyStockChange';
import { ReturnBodySchema, type ReturnMaterialItem, type RawMaterial, type ReturnInvDoc } from './route.parts';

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

      const branchUid = docBranchUid({ source: orderData, actor: authResult.userData });

      const whId = orderData.warehouse_id;
      if (!whId) {
        throw new Error('VALIDATION_ERROR: 창고가 지정되지 않은 생산지시입니다.');
      }
      const whName = orderData.warehouse_name || '';

      const rawMats = (orderData.required_materials ?? orderData.materials ?? []) as RawMaterial[];
      const existingReturns = (orderData.returned_materials ?? []) as ReturnMaterialItem[];

      validateReturnLimits({ items, rawMats, existingReturns });

      const itemsColRef = companyRef.collection('Lists').doc(whId).collection('Items');
      const invSnap = await transaction.get(itemsColRef);
      const inventoryDocs: ReturnInvDoc[] = invSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id, ref: d.ref, raw: data,
          item_name: typeof data.item_name === 'string' ? data.item_name : undefined,
          sku_code: typeof data.sku_code === 'string' ? data.sku_code : undefined,
          quantity: typeof data.quantity === 'number' ? data.quantity : undefined,
        };
      });

      const aggregated = aggregateReturns({
        items,
        rawMats,
        inventoryDocs,
      });

      // 2. 모든 쓰기 작업 실행
      const dateStr = toKstDateString();
      const nowIso = new Date().toISOString();

      const stockBuffer = createStockTxBuffer();
      for (const m of aggregated.matched) {
        const prevQ = Number(m.invDoc.quantity) || 0;
        const firstRow = m.rows[0];
        const hasSingleRow = m.rows.length === 1;
        const chg = applyStockChangeInTx(transaction, stockBuffer, {
          itemRef: m.invDoc.ref as any,
          item: m.invDoc.raw,
          prevQty: prevQ,
          nextQty: prevQ + m.totalQty,
          inbound: { qty: m.totalQty, unitCost: null },
          fallbackName: firstRow.name,
          itemExtra: { updated_at: FieldValue.serverTimestamp() },
          itRef: hasSingleRow ? companyRef.collection('Inventory_Transactions').doc() : undefined,
          itDoc: hasSingleRow ? {
            company_code, type: 'IN', sub_type: '자재반납', reason_code: 'RETURN', memo: '생산 자재 반납',
            order_id: orderId, item_id: m.invDoc.id, item_name: firstRow.name,
            warehouse_id: whId, warehouse_name: whName, quantity: firstRow.qty, date: dateStr,
            created_at: FieldValue.serverTimestamp(), created_by: uid, note: `생산 자재 반납 (${orderId})`, branch_uid: branchUid,
          } : undefined,
        });

        if (!hasSingleRow) {
          for (const row of m.rows) {
            const txRef = companyRef.collection('Inventory_Transactions').doc();
            transaction.set(txRef, {
              company_code, type: 'IN', sub_type: '자재반납', reason_code: 'RETURN', memo: '생산 자재 반납',
              order_id: orderId, item_id: m.invDoc.id, item_name: row.name,
              warehouse_id: whId, warehouse_name: whName, quantity: row.qty, date: dateStr,
              created_at: FieldValue.serverTimestamp(), created_by: uid, ...chg.txPatch,
              note: `생산 자재 반납 (${orderId})`, branch_uid: branchUid,
            });
          }
        }
      }

      for (const u of aggregated.unmatched) {
        const newDocRef = itemsColRef.doc();
        const itemId = newDocRef.id;
        const firstRow = u.rows[0];
        const hasSingleRow = u.rows.length === 1;
        const chg = applyStockChangeInTx(transaction, stockBuffer, {
          mode: 'create',
          itemRef: newDocRef as any,
          prevQty: 0,
          nextQty: u.totalQty,
          inbound: { qty: u.totalQty, unitCost: null },
          fallbackName: u.name,
          itemExtra: {
            item_name: u.name, warehouse_id: whId, warehouse_name: whName, company_code,
            ...(u.matSku ? { sku_code: u.matSku } : {}),
            created_at: FieldValue.serverTimestamp(), updated_at: FieldValue.serverTimestamp(),
          },
          itRef: hasSingleRow ? companyRef.collection('Inventory_Transactions').doc() : undefined,
          itDoc: hasSingleRow ? {
            company_code, type: 'IN', sub_type: '자재반납', reason_code: 'RETURN', memo: '생산 자재 반납',
            order_id: orderId, item_id: itemId, item_name: firstRow.name,
            warehouse_id: whId, warehouse_name: whName, quantity: firstRow.qty, date: dateStr,
            created_at: FieldValue.serverTimestamp(), created_by: uid, note: `생산 자재 반납 (${orderId})`, branch_uid: branchUid,
          } : undefined,
        });

        if (!hasSingleRow) {
          for (const row of u.rows) {
            const txRef = companyRef.collection('Inventory_Transactions').doc();
            transaction.set(txRef, {
              company_code, type: 'IN', sub_type: '자재반납', reason_code: 'RETURN', memo: '생산 자재 반납',
              order_id: orderId, item_id: itemId, item_name: row.name,
              warehouse_id: whId, warehouse_name: whName, quantity: row.qty, date: dateStr,
              created_at: FieldValue.serverTimestamp(), created_by: uid, ...chg.txPatch,
              note: `생산 자재 반납 (${orderId})`, branch_uid: branchUid,
            });
          }
        }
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
