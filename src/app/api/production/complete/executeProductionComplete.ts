import { Transaction, FieldValue } from 'firebase-admin/firestore';
import { resolveYield } from './productionYield';
import { matchInventoryItem } from '@/lib/production/matchInventoryItem';
import { createStockTxBuffer, applyStockChangeInTx } from '@/lib/inventory/applyStockChange';
import { toKstDateString } from '@/lib/kst';
import { docBranchUid, resolveActorBranchUid } from '@/lib/branch/docBranch';
import { processMaterials, attachMaterialsLots } from './aggregateMaterials';
import { withLotMismatchMark } from '@/lib/inventory/lots/lotMismatch';
import {
  prepareProductionLotInbound,
  writeProductionLotInbound,
  buildProductInboundLotArgs,
} from './productionLotInbound';
import type { ProductionOrderData, InventoryDocItem, ExecuteProductionCompleteParams } from './executeProductionComplete.parts';

export type { ExecuteProductionCompleteParams, ProductionOrderData };

export async function executeProductionComplete({
  db, targetCompanyCode, orderId, idempotencyKey, orderData, whId, verifiedUid, good_qty, defect_qty, actorBranchUid, material_lots, product_lots, actorRole
}: ExecuteProductionCompleteParams & { material_lots?: any[]; product_lots?: any[]; actorRole?: string }): Promise<{ lots_created?: any[]; lot_unassigned_inbound?: boolean }> {
  const companyRef = db.collection('Companies').doc(targetCompanyCode);
  const idempotencyRef = companyRef.collection('IdempotentKeys').doc(idempotencyKey);
  const orderRef = companyRef.collection('ProductionOrders').doc(orderId);

  const actorBranch = actorBranchUid ?? await resolveActorBranchUid(db, targetCompanyCode, verifiedUid);
  const mismatchCtx = { db, cc: targetCompanyCode, listId: whId, itemId: '' };
  let prodResult: { lots_created?: any[]; lot_unassigned_inbound?: boolean } = {};

  await withLotMismatchMark(async () => {
  await db.runTransaction(async (transaction: Transaction) => {
    // 1. 모든 읽기(Read) 작업 선행
    const keyDoc = await transaction.get(idempotencyRef);
    if (keyDoc.exists) throw new Error("ALREADY_PROCESSED");

    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists) throw new Error("VALIDATION_ERROR: 해당 생산지시를 찾을 수 없습니다.");
    const freshOrder = (orderSnap.data() || orderData) as ProductionOrderData;

    if (freshOrder.status === 'COMPLETED') throw new Error("ALREADY_COMPLETED");

    const branchUid = docBranchUid({ source: freshOrder, actor: actorBranch });

    const effectiveQty = freshOrder.planned_qty ?? freshOrder.target_qty ?? freshOrder.quantity;
    if (effectiveQty == null || isNaN(Number(effectiveQty)) || Number(effectiveQty) <= 0) {
      throw new Error("VALIDATION_ERROR: 생산 수량이 유효하지 않거나 누락되었습니다.");
    }
    const finalQty = Number(effectiveQty);
    const productName = String(freshOrder.product_name || freshOrder.item_name || '').trim();
    if (!productName) throw new Error("VALIDATION_ERROR: 생산 제품명이 누락되었습니다.");

    const { good: goodQty, defect: defectQty } = resolveYield({
      planned: finalQty, good: good_qty, defect: defect_qty,
    });

    const targetWhId = freshOrder.warehouse_id || whId;
    if (!targetWhId) throw new Error("VALIDATION_ERROR: 작업 창고가 지정되지 않았습니다.");
    const targetWhName = freshOrder.warehouse_name || orderData.warehouse_name || '';

    const rawMats = freshOrder.required_materials ?? freshOrder.materials;
    if (!rawMats || !Array.isArray(rawMats)) {
      throw new Error("VALIDATION_ERROR: 투입 자재 목록 정보가 올바르지 않습니다.");
    }

    const invQuery = companyRef.collection('Lists').doc(targetWhId).collection('Items');
    const invSnap = await transaction.get(invQuery);
    const inventoryDocs: InventoryDocItem[] = invSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    const aggregated = processMaterials({
      rawMats, inventoryDocs, targetWhId, targetWhName, materialLots: material_lots,
    });
    await attachMaterialsLots(transaction, db, targetCompanyCode, targetWhId, aggregated);

    const prdCode = typeof freshOrder.product_code === 'string' ? freshOrder.product_code : '';
    const prdSku = typeof freshOrder.sku_code === 'string' ? freshOrder.sku_code : prdCode;
    const productInvItem = matchInventoryItem(
      inventoryDocs, { sku_code: prdSku.trim() || undefined, name: productName }, { allowNotFound: true }
    );
    if (productInvItem && aggregated.some(agg => agg.invItem.id === productInvItem.id)) {
      throw new Error('VALIDATION_ERROR: 완제품과 자재가 같은 품목입니다.');
    }
    const prodLotPrep = await prepareProductionLotInbound(transaction, db, {
      company_code: targetCompanyCode, warehouseId: targetWhId, itemId: productInvItem?.id,
      itemSnapshot: productInvItem, goodQty, lots: product_lots, inboundId: orderId,
    }, mismatchCtx, prodResult);
    const dateStr = toKstDateString();

    // 2. 모든 쓰기 작업 실행 (읽기 완료 후)
    const stockBuffer = createStockTxBuffer();
    for (const agg of aggregated) {
      mismatchCtx.itemId = agg.invItem.id;
      const prev = agg.invItem.quantity || 0;
      const totalDec = agg.totalDecrease;
      const itemRef = companyRef.collection('Lists').doc(targetWhId).collection('Items').doc(agg.invItem.id);
      const firstRow = agg.rows[0];
      const hasSingleRow = agg.rows.length === 1;

      const chg = applyStockChangeInTx(transaction, stockBuffer, {
        itemRef: itemRef as any,
        item: agg.invItem,
        prevQty: prev,
        nextQty: prev - totalDec,
        itemExtra: { updated_at: FieldValue.serverTimestamp() },
        lotPurpose: 'PRODUCTION_INPUT', lotPlan: agg.lotPlan, lotCtx: agg.lotCtx,
        actor: { uid: verifiedUid, role: actorRole || 'staff' },
        itRef: hasSingleRow ? companyRef.collection('Inventory_Transactions').doc() : undefined,
        itDoc: hasSingleRow ? {
          company_code: targetCompanyCode, type: 'OUT', sub_type: '생산출고',
          item_id: agg.invItem.id, item_name: agg.invItem.item_name || '',
          warehouse_id: targetWhId, warehouse_name: targetWhName,
          quantity: firstRow.decreaseQty, date: dateStr,
          created_at: FieldValue.serverTimestamp(), created_by: verifiedUid,
          note: `[${productName}] 생산 출고`, branch_uid: branchUid,
        } : undefined,
      });

      if (!hasSingleRow) {
        for (let i = 0; i < agg.rows.length; i++) {
          const row = agg.rows[i];
          const isLast = i === agg.rows.length - 1;
          const txRef = companyRef.collection('Inventory_Transactions').doc();
          transaction.set(txRef, {
            company_code: targetCompanyCode, type: 'OUT', sub_type: '생산출고',
            item_id: agg.invItem.id, item_name: agg.invItem.item_name || '',
            warehouse_id: targetWhId, warehouse_name: targetWhName,
            quantity: row.decreaseQty, date: dateStr,
            created_at: FieldValue.serverTimestamp(), created_by: verifiedUid,
            note: `[${productName}] 생산 출고`,
            ...(isLast ? chg.txPatch : {}), branch_uid: branchUid,
          });
        }
      }
    }

    if (goodQty > 0) {
      if (productInvItem) {
        const pRef = companyRef.collection('Lists').doc(targetWhId).collection('Items').doc(productInvItem.id);
        const prevP = productInvItem.quantity || 0;
        const txRef = companyRef.collection('Inventory_Transactions').doc();
        applyStockChangeInTx(transaction, stockBuffer, {
          itemRef: pRef as any,
          item: productInvItem,
          prevQty: prevP,
          nextQty: prevP + goodQty,
          inbound: { qty: goodQty, unitCost: null },
          fallbackName: productName,
          itemExtra: { updated_at: FieldValue.serverTimestamp() },
          itRef: txRef,
          itDoc: {
            company_code: targetCompanyCode, type: 'IN', sub_type: '생산입고',
            item_id: productInvItem.id, item_name: productInvItem.item_name || productName,
            warehouse_id: targetWhId, warehouse_name: targetWhName,
            quantity: goodQty, date: dateStr,
            created_at: FieldValue.serverTimestamp(), created_by: verifiedUid,
            note: '생산 완료 입고', branch_uid: branchUid,
          },
          ...buildProductInboundLotArgs(prodLotPrep),
        });
        writeProductionLotInbound(transaction, companyRef, prodLotPrep, {
          company_code: targetCompanyCode, warehouseId: targetWhId, itemId: productInvItem.id,
          itemName: productInvItem.item_name || productName, inboundId: orderId, branch_uid: branchUid, uid: verifiedUid,
        });
      } else {
        const newInvRef = companyRef.collection('Lists').doc(targetWhId).collection('Items').doc();
        const txRef = companyRef.collection('Inventory_Transactions').doc();
        applyStockChangeInTx(transaction, stockBuffer, {
          mode: 'create',
          itemRef: newInvRef as any,
          prevQty: 0,
          nextQty: goodQty,
          fallbackName: productName,
          itemExtra: {
            company_code: targetCompanyCode, item_name: productName,
            warehouse_id: targetWhId, warehouse_name: targetWhName,
            ...(prdSku.trim() ? { sku_code: prdSku.trim() } : {}),
            created_at: FieldValue.serverTimestamp(), created_by: verifiedUid,
            updated_at: FieldValue.serverTimestamp(),
          },
          itRef: txRef,
          itDoc: {
            company_code: targetCompanyCode, type: 'IN', sub_type: '생산입고',
            item_id: newInvRef.id, item_name: productName,
            warehouse_id: targetWhId, warehouse_name: targetWhName,
            quantity: goodQty, date: dateStr,
            created_at: FieldValue.serverTimestamp(), created_by: verifiedUid,
            note: '생산 완료 입고 (신규 생성)', branch_uid: branchUid,
          },
        });
      }
    }

    transaction.update(orderRef, {
      status: 'COMPLETED', good_qty: goodQty, defect_qty: defectQty,
      completed_at: FieldValue.serverTimestamp(), completed_by: verifiedUid, updated_at: FieldValue.serverTimestamp(),
    });
    transaction.set(idempotencyRef, { processedAt: new Date().toISOString(), path: '/api/production/complete', method: 'POST' });
  });
  }, mismatchCtx);
  return prodResult;
}
