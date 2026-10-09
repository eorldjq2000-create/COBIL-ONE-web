import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { applyPackFieldsUpdate, InvalidPackFieldsError } from '@/lib/inventory/packUnit';
import { assertAvailable } from '@/lib/inventory/availableQty';
import { resolveActorBranchUid } from '@/lib/branch/docBranch';
import { handleItemLocationUpdate } from './itemLocation';
import { createStockTxBuffer, applyStockChangeInTx } from '@/lib/inventory/applyStockChange';
import { readLotOutCtx, lotPlanFromBody, assertLotsAllowed } from '@/lib/inventory/lots/wireLotOut';
import { withLotMismatchMark } from '@/lib/inventory/lots/lotMismatch';
import { parseUnitWeight } from '@/lib/inventory/unitWeight';

export { InvalidPackFieldsError };

export const EDITABLE_ITEM_FIELDS = [
  'item_name', 'sku_code', 'unit', 'quantity', 'price', 'safety_stock', 'max_stock', 'spec',
  'location', 'location_id', 'item_type', 'expiration_date', 'target_client', 'status',
  'folder_id', 'pack_unit', 'pack_size', 'lead_time_days', 'moq', 'units_per_pallet', 'unit_weight_kg',
] as const;

export interface UpdateInventoryItemParams {
  adminDb: Firestore;
  company_code: string;
  listId: string;
  itemId: string;
  updateData: Record<string, unknown>;
  uid: string;
  userName: string;
  actorBranchUid?: string;
  actor?: any;
  lots?: any;
  lot_unassigned_qty?: any;
}

export class FieldNotEditableError extends Error {
  readonly status = 400; readonly code = 'FIELD_NOT_EDITABLE'; readonly field: string;
  constructor(field: string) { super(`FIELD_NOT_EDITABLE: ${field}`); this.name = 'FieldNotEditableError'; this.field = field; }
}
export class InvalidPlanningFieldError extends Error {
  readonly status = 400; readonly code = 'INVALID_PLANNING_FIELD';
  constructor(message = '유효하지 않은 계획 필드 값입니다.') { super(message); this.name = 'InvalidPlanningFieldError'; }
}
export class InvalidQuantityError extends Error {
  readonly status = 400; readonly code = 'INVALID_QUANTITY';
  constructor(message = '유효하지 않은 수량입니다.') { super(message); this.name = 'InvalidQuantityError'; }
}
export class ItemNotFoundError extends Error {
  readonly status = 404; readonly code = 'NOT_FOUND';
  constructor(message = '품목을 찾을 수 없습니다.') { super(message); this.name = 'ItemNotFoundError'; }
}

export async function updateInventoryItem(params: UpdateInventoryItemParams) {
  const { adminDb, company_code, listId, itemId, updateData, uid, userName } = params;

  for (const key of Object.keys(updateData)) {
    if (!(EDITABLE_ITEM_FIELDS as readonly string[]).includes(key)) throw new FieldNotEditableError(key);
  }
  if ('unit_weight_kg' in updateData) updateData.unit_weight_kg = parseUnitWeight(updateData.unit_weight_kg);

  const rawLots = params.lots;
  const rawUnassigned = params.lot_unassigned_qty;
  const lotPlan = lotPlanFromBody(rawLots, rawUnassigned !== undefined ? { lot_unassigned_qty: rawUnassigned } : undefined);

  const validateInt = (v: unknown, min: number, max: number, label: string) => {
    const n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v);
    if (typeof v === 'boolean' || !Number.isInteger(n) || n < min || n > max) {
      throw new InvalidPlanningFieldError(`${label}은(는) ${min}~${max.toLocaleString()} 사이의 정수여야 합니다.`);
    }
    return n;
  };
  if ('lead_time_days' in updateData) updateData.lead_time_days = validateInt(updateData.lead_time_days, 0, 365, '리드타임');
  if ('moq' in updateData) updateData.moq = validateInt(updateData.moq, 1, 1000000, '최소 발주량');
  if ('units_per_pallet' in updateData) updateData.units_per_pallet = validateInt(updateData.units_per_pallet, 1, 1000000, '팔레트당 적재 수량');
  const docRef = adminDb.collection('Companies').doc(company_code).collection('Lists').doc(listId).collection('Items').doc(itemId);
  const branchUid = params.actorBranchUid ?? (await resolveActorBranchUid(adminDb, company_code, uid));

  const mismatchCtx = { db: adminDb, cc: company_code, listId, itemId };
  await withLotMismatchMark(async () => {
    await adminDb.runTransaction(async (transaction) => {
      const stockBuffer = createStockTxBuffer();
      const snap = await transaction.get(docRef);
      if (!snap.exists) throw new ItemNotFoundError();
      const currentData = (snap.data() || {}) as Record<string, unknown>;
      if (currentData.is_deleted === true) throw new ItemNotFoundError('삭제된 품목입니다.');
      assertLotsAllowed(currentData, rawLots);

      const updatePayload: Record<string, unknown> = {};

      await handleItemLocationUpdate(
        transaction, adminDb, company_code, listId, updateData, updatePayload,
        params.actor ?? (branchUid ? { branch_uid: branchUid } : undefined)
      );

      let newQty = 0;
      const hasQtyChange = 'quantity' in updateData;
      const currentQty = Number(currentData.quantity ?? 0);

      if (hasQtyChange) {
        const parsedQty = Number(updateData.quantity);
        if (isNaN(parsedQty) || parsedQty < 0 || !Number.isFinite(parsedQty)) {
          throw new InvalidQuantityError('수량은 0 이상의 숫자여야 합니다.');
        }
        newQty = parsedQty;
        const qcHold = Number(currentData.qc_hold_qty ?? 0);
        if (newQty < qcHold) {
          const itemLabel = typeof updateData.item_name === 'string' ? updateData.item_name : (currentData.item_name as string) || itemId;
          assertAvailable(currentData, currentQty > newQty ? currentQty - newQty : 1, itemLabel);
        }
      }

      const isReduction = hasQtyChange && newQty < currentQty;
      const lotCtx = isReduction ? await readLotOutCtx(transaction, adminDb, company_code, listId, itemId, currentData) : undefined;

      const hasSafetyChange = 'safety_stock' in updateData;
      let finalSafety: number | undefined;
      if (hasSafetyChange) {
        const parsedSafety = Number(updateData.safety_stock);
        finalSafety = isNaN(parsedSafety) ? 10 : parsedSafety;
        updatePayload.safety_stock = finalSafety;
      } else if (currentData.safety_stock !== undefined) {
        const parsed = Number(currentData.safety_stock);
        finalSafety = isNaN(parsed) ? 10 : parsed;
      } else {
        finalSafety = 10;
      }

      if ('price' in updateData) {
        const parsedPrice = Number(updateData.price);
        if (!isNaN(parsedPrice) && Number.isFinite(parsedPrice)) {
          const currentPrice = currentData.price !== undefined ? Number(currentData.price) : undefined;
          if (parsedPrice !== currentPrice) {
            const rawHistory = Array.isArray(currentData.price_history) ? currentData.price_history : [];
            const history = [...rawHistory];
            history.push({
              prev_price: currentPrice !== undefined && !isNaN(currentPrice) ? currentPrice : null,
              price: parsedPrice, changed_at: Timestamp.now(), changed_by: uid,
            });
            if (history.length > 20) history.splice(0, history.length - 20);
            updatePayload.price_history = history;
          }
          updatePayload.price = parsedPrice;
        }
      }

      applyPackFieldsUpdate(updateData, updatePayload);

      for (const [key, val] of Object.entries(updateData)) {
        if (
          key === 'quantity' || key === 'price' || key === 'status' || key === 'safety_stock' ||
          key === 'pack_unit' || key === 'pack_size' || key === 'location_id' ||
          key === 'lots' || key === 'lot_unassigned_qty' ||
          (key === 'location' && typeof updateData.location_id === 'string' && updateData.location_id.trim() !== '')
        ) continue;
        updatePayload[key] = val;
      }

      updatePayload.updated_at = FieldValue.serverTimestamp();

      if (hasQtyChange || hasSafetyChange) {
        const finalQty = hasQtyChange ? newQty : currentQty;
        const isQtyDiff = hasQtyChange && newQty !== currentQty;
        const diff = Math.abs(newQty - currentQty);
        const txType = newQty > currentQty ? 'IN' : 'OUT';
        const txRef = isQtyDiff ? adminDb.collection('Companies').doc(company_code).collection('Inventory_Transactions').doc() : undefined;
        const itemName = typeof updateData.item_name === 'string' && updateData.item_name
          ? updateData.item_name : (typeof currentData.item_name === 'string' ? currentData.item_name : '');

        const itDoc = isQtyDiff ? {
          company_code, item_id: itemId, item_name: itemName, list_id: listId, type: txType,
          quantity: diff, previous_quantity: currentQty, new_quantity: newQty,
          created_at: FieldValue.serverTimestamp(), created_by: uid, user_name: userName,
          memo: '목록에서 직접 수정', reason_code: 'MANUAL_EDIT', branch_uid: branchUid,
        } : undefined;

        applyStockChangeInTx(transaction, stockBuffer, {
          itemRef: docRef,
          item: { ...currentData, safety_stock: finalSafety, item_name: itemName },
          prevQty: currentQty,
          nextQty: finalQty,
          fallbackName: itemName,
          itemExtra: updatePayload,
          itRef: txRef,
          itDoc,
          noAlarm: true,
          omitQuantity: !hasQtyChange,
          ...(isReduction ? {
            lotPurpose: 'ITEM_EDIT',
            lotPlan,
            lotCtx,
            actor: { uid, role: params.actor?.role || 'staff' },
          } : {}),
        });
      } else {
        transaction.update(docRef, updatePayload);
      }
    });
  }, mismatchCtx);
}
