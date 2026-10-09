/**
 * lotSettings.ts
 * LOT 관리·식품 품목 지정 켜기 서비스 (LOT-1 / §11 L2)
 */

import { FieldValue } from 'firebase-admin/firestore';
import { FOOD_LOT_READY } from '@/lib/inventory/lots/foodReady';
import { isLotItem } from '@/lib/inventory/lots/lotGuard';
import { logAuditAction } from '@/utils/auditLogger';

export interface EnableLotSettingsPayload {
  list_id: string;
  item_id: string;
  lot_tracked?: boolean;
  is_food?: boolean;
}

export interface EnableLotSettingsResult {
  updated: number;
  legacy_open: number;
}

export async function enableLotSettings(
  db: any,
  actor: any,
  payload: EnableLotSettingsPayload
): Promise<EnableLotSettingsResult> {
  const { list_id, item_id } = payload;
  let { lot_tracked, is_food } = payload;

  if (lot_tracked === false && is_food === true) {
    const err: any = new Error('FOOD_REQUIRES_LOT');
    err.status = 400; err.code = 'FOOD_REQUIRES_LOT';
    throw err;
  }

  if (lot_tracked === false) {
    const err: any = new Error('CANNOT_TURN_OFF_VIA_PATCH');
    err.status = 400; err.code = 'CANNOT_TURN_OFF_VIA_PATCH';
    throw err;
  }

  if (is_food === true) {
    lot_tracked = true;
  }

  if (lot_tracked === true && is_food === undefined) {
    const err: any = new Error('IS_FOOD_REQUIRED');
    err.status = 400; err.code = 'IS_FOOD_REQUIRED';
    throw err;
  }

  if (is_food === true && !FOOD_LOT_READY) {
    const err: any = new Error('FOOD_NOT_READY');
    err.status = 400; err.code = 'FOOD_NOT_READY';
    throw err;
  }

  const cc = actor.company_code;

  return await db.runTransaction(async (t: any) => {
    // 1. 읽기: 타겟 품목
    const targetRef = db.collection('Companies').doc(cc).collection('Lists').doc(list_id).collection('Items').doc(item_id);
    const targetSnap = await t.get(targetRef);
    if (!targetSnap.exists) {
      const err: any = new Error('ITEM_NOT_FOUND');
      err.status = 404; err.code = 'ITEM_NOT_FOUND';
      throw err;
    }

    const targetData = targetSnap.data() || {};
    if (targetData.is_food === true && is_food === false) {
      const err: any = new Error('CANNOT_TURN_OFF_FOOD_VIA_PATCH');
      err.status = 400; err.code = 'CANNOT_TURN_OFF_FOOD_VIA_PATCH';
      throw err;
    }

    // 2. 읽기: 동일 품목코드(sku_code) 창고 품목들
    const itemsToProcess: Array<{ ref: any; data: any; listId: string; id: string }> = [];
    const skuCode = targetData.sku_code;

    if (skuCode) {
      const listsSnap = await t.get(db.collection('Companies').doc(cc).collection('Lists'));
      for (const listDoc of listsSnap.docs || []) {
        const q = db.collection('Companies').doc(cc).collection('Lists').doc(listDoc.id).collection('Items').where('sku_code', '==', skuCode);
        const itemSnaps = await t.get(q);
        for (const itDoc of itemSnaps.docs || []) {
          itemsToProcess.push({ ref: itDoc.ref, data: itDoc.data() || {}, listId: listDoc.id, id: itDoc.id });
        }
      }
    } else {
      itemsToProcess.push({ ref: targetRef, data: targetData, listId: list_id, id: item_id });
    }

    if (itemsToProcess.length > 500) {
      const err: any = new Error('TOO_MANY_WAREHOUSES');
      err.status = 400; err.code = 'TOO_MANY_WAREHOUSES';
      throw err;
    }

    // 3. 읽기: 각 품목의 InventoryLots (legacy 및 V2)
    const lotReadResults: Array<{ item: any; legacyCount: number; sigma: number; isExistingLotItem: boolean }> = [];

    for (const item of itemsToProcess) {
      const isExisting = isLotItem(item.data);
      let legacyCount = 0;
      let sigma = 0;

      if (!isExisting) {
        const lotsQ = db.collection('Companies').doc(cc).collection('InventoryLots')
          .where('warehouse_id', '==', item.listId)
          .where('inventory_item_id', '==', item.id);
        const lotsSnap = await t.get(lotsQ);

        for (const lDoc of lotsSnap.docs || []) {
          const lData = lDoc.data() || {};
          if (lData.lot_scheme === 'V2') {
            sigma += Math.max(0, Number(lData.lot_remaining_qty ?? 0));
          } else {
            legacyCount++;
          }
        }
      }

      lotReadResults.push({ item, legacyCount, sigma, isExistingLotItem: isExisting });
    }

    // 4. 검증: 새 품목 중 Σ > quantity 인 품목이 하나라도 있으면 전체 409
    for (const res of lotReadResults) {
      if (!res.isExistingLotItem) {
        const qty = Number(res.item.data.quantity ?? 0);
        if (res.sigma > qty) {
          const err: any = new Error('LOT_RECONCILE_REQUIRED');
          err.status = 409; err.code = 'LOT_RECONCILE_REQUIRED';
          throw err;
        }
      }
    }

    // 5. 쓰기: 트랜잭션 쓰기 단계
    let totalLegacyOpen = 0;
    for (const res of lotReadResults) {
      if (res.isExistingLotItem) {
        // 이미 LOT 품목: lot_tracked 와 is_food 만 수정 (lot_assigned_qty, lot_legacy_open, lot_counter_mismatch 미수정)
        t.update(res.item.ref, {
          lot_tracked: true,
          is_food: is_food ?? targetData.is_food ?? false,
          updated_at: FieldValue.serverTimestamp(),
        });
      } else {
        // 새 LOT 품목: 백필 수행, lot_counter_mismatch 는 쓰지 않음
        totalLegacyOpen += res.legacyCount;
        t.update(res.item.ref, {
          lot_tracked: true,
          is_food: is_food ?? false,
          lot_legacy_open: res.legacyCount,
          lot_assigned_qty: res.sigma,
          updated_at: FieldValue.serverTimestamp(),
        });
      }
    }

    logAuditAction(t, db, {
      company_code: cc,
      branchCode: actor.branch_code || 'HQ',
      uid: actor.uid,
      name: actor.name || actor.userName || '관리자',
      rank: actor.rank || '사원',
      module: 'LotSettings',
      action: 'UPDATE',
      documentId: item_id,
      beforeData: null,
      afterData: { lot_tracked: true, is_food },
    });

    return {
      updated: itemsToProcess.length,
      legacy_open: totalLegacyOpen,
    };
  });
}
