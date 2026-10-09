import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { Firestore, DocumentReference } from 'firebase-admin/firestore';
import { createStockTxBuffer, applyStockChangeInTx, type StockTxWriter } from '@/lib/inventory/applyStockChange';
import { buildCreatedItemPayload, validateItemCreate } from '@/services/inventory/itemCreate';
import { resolveActorBranchUid } from '@/lib/branch/docBranch';
import { matchLocationByCode } from './itemLocation';
import { isLotItem } from '@/lib/inventory/lots/lotGuard';

export interface ValidatedImportRow {
  row: number; values: Record<string, unknown>; raw: Record<string, unknown>; errors: string[];
}
export interface ExistingInventoryItem {
  id: string; item_name?: string; sku_code?: string; quantity: number; safety_stock: number; price?: number;
  price_history?: Array<{ prev_price: number | null; price: number; changed_at: unknown; changed_by: string }>;
  lot_tracked?: boolean; is_food?: boolean; lot_assigned_qty?: number; lot_counter_mismatch?: boolean;
}
export interface CommitImportParams {
  db: Firestore; company_code: string; listId: string; folderId: string; folderType: string;
  uid: string; userName: string; rows: ValidatedImportRow[]; existingItems: ExistingInventoryItem[]; actorBranchUid?: string;
}
export interface CommitImportResult {
  mode: 'commit'; success: boolean; countNew: number; countUpdate: number; totalProcessed: number;
  failedRows: Array<{ row: number; errors: string[]; raw: Record<string, unknown> }>;
}

const BATCH_CHUNK_SIZE = 200;
function toNum(v: unknown, fallback: number): number {
  if (v === undefined || v === null || v === '') return fallback;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export async function executeExcelImportCommit(params: CommitImportParams): Promise<CommitImportResult> {
  const { db, company_code, listId, folderId, folderType, uid, userName, rows, existingItems } = params;
  const actorBranch = params.actorBranchUid ?? (await resolveActorBranchUid(db, company_code, uid));
  const targetFolderId = folderId === 'all' ? 'unassigned' : (folderId || 'unassigned');
  const itemsRef = db.collection('Companies').doc(company_code).collection('Lists').doc(listId).collection('Items');
  const txRef = db.collection('Companies').doc(company_code).collection('Inventory_Transactions');

  let activeLocations: Array<{ id: string; code: string; code_norm?: string; is_active?: boolean; warehouse_id?: string }> = [];
  try {
    const locSnap = await db.collection('Companies').doc(company_code).collection('Locations')
      .where('warehouse_id', '==', listId).get();
    activeLocations = locSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
  } catch {
    activeLocations = [];
  }

  const stockBuffer = createStockTxBuffer();
  const failedRows: CommitImportResult['failedRows'] = [];
  const operations: Array<
    | { type: 'set'; ref: DocumentReference; data: Record<string, unknown> }
    | { type: 'update'; ref: DocumentReference; data: Record<string, unknown> }
  > = [];
  const opWriter: StockTxWriter = {
    update: (ref, data) => operations.push({ type: 'update', ref, data }),
    set: (ref, data) => operations.push({ type: 'set', ref, data }),
  };
  let countNew = 0;
  let countUpdate = 0;

  for (const item of rows) {
    if (item.errors.length > 0) {
      failedRows.push({ row: item.row, errors: item.errors, raw: item.raw });
      continue;
    }
    const { values } = item;
    const itemName = String(values.item_name || '').trim();
    if (!itemName) {
      failedRows.push({ row: item.row, errors: ['품목명 없음'], raw: item.raw });
      continue;
    }
    const skuCode = values.sku_code !== undefined ? String(values.sku_code).trim() : '';
    const match = existingItems.find((i) => i.item_name === itemName && (i.sku_code || '').trim() === skuCode);

    if (match) {
      const prevQty = toNum(match.quantity, 0);
      const addQty = values.quantity !== undefined ? toNum(values.quantity, 0) : 0;
      if (addQty < 0 && isLotItem(match)) {
        failedRows.push({ row: item.row, errors: ['LOT_EXCEL_NEGATIVE'], raw: item.raw });
        continue;
      }
      const newQty = prevQty + addQty;
      const prevSafety = toNum(match.safety_stock, 10);
      const newSafety = values.safety_stock !== undefined ? toNum(values.safety_stock, prevSafety) : prevSafety;

      const updateData: Record<string, unknown> = {
        safety_stock: newSafety, updated_at: FieldValue.serverTimestamp(),
      };
      for (const k of ['spec', 'location', 'item_type', 'unit', 'pack_unit', 'pack_size', 'target_client', 'units_per_pallet']) {
        if (values[k] !== undefined) updateData[k] = values[k];
      }
      if (values.location !== undefined) {
        const matched = matchLocationByCode(activeLocations, values.location, listId);
        if (matched) updateData.location_id = matched.id;
      }
      if (folderType === 'CONSUMABLE' && values.expiration_date !== undefined) {
        updateData.expiration_date = values.expiration_date;
      }
      if (values.price !== undefined) {
        const newPrice = toNum(values.price, 0);
        const currPrice = match.price !== undefined ? toNum(match.price, 0) : undefined;
        if (currPrice === undefined || newPrice !== currPrice) {
          const rawHistory = Array.isArray(match.price_history) ? match.price_history : [];
          const history = [...rawHistory];
          history.push({
            prev_price: currPrice !== undefined ? currPrice : null, price: newPrice,
            changed_at: Timestamp.now(), changed_by: uid,
          });
          if (history.length > 20) history.splice(0, history.length - 20);
          updateData.price_history = history;
          match.price_history = history;
        }
        updateData.price = newPrice;
        match.price = newPrice;
      }

      applyStockChangeInTx(opWriter, stockBuffer, {
        mode: 'update',
        itemRef: itemsRef.doc(match.id),
        item: { safety_stock: newSafety, item_name: itemName },
        prevQty,
        nextQty: newQty,
        fallbackName: itemName,
        itemExtra: updateData,
        noAlarm: true,
        ...(addQty > 0 ? {
          itRef: txRef.doc(),
          itDoc: {
            company_code, item_id: match.id, item_name: itemName, list_id: listId, type: 'IN',
            quantity: addQty, previous_quantity: prevQty, new_quantity: newQty,
            created_at: FieldValue.serverTimestamp(), created_by: uid, user_name: userName,
            memo: '엑셀 일괄 등록', reason_code: 'RECEIPT', branch_uid: actorBranch,
          },
        } : {}),
      });
      match.quantity = newQty;
      match.safety_stock = newSafety;
      countUpdate++;
    } else {
      const initQty = values.quantity !== undefined ? toNum(values.quantity, 0) : 0;
      const initSafety = values.safety_stock !== undefined ? toNum(values.safety_stock, 10) : 10;
      const initPrice = values.price !== undefined ? toNum(values.price, 0) : 0;

      const itemCreateData: Record<string, unknown> = {
        item_name: itemName, sku_code: skuCode, spec: String(values.spec || '').trim(),
        location: String(values.location || '').trim(), item_type: String(values.item_type || '원자재').trim(),
        quantity: initQty, unit: String(values.unit || '개').trim(), safety_stock: initSafety, price: initPrice,
      };
      const matched = matchLocationByCode(activeLocations, values.location, listId);
      if (matched) itemCreateData.location_id = matched.id;
      if (folderType === 'CONSUMABLE' && values.expiration_date) itemCreateData.expiration_date = values.expiration_date;
      for (const k of ['max_stock', 'pack_unit', 'pack_size', 'target_client', 'units_per_pallet']) {
        if (values[k] !== undefined) itemCreateData[k] = values[k];
      }

      const validated = validateItemCreate(itemCreateData);
      const payload = buildCreatedItemPayload(itemCreateData, validated, { company_code, folder_id: targetFolderId });
      payload.updated_at = FieldValue.serverTimestamp();

      const newDocRef = itemsRef.doc();
      applyStockChangeInTx(opWriter, stockBuffer, {
        mode: 'create',
        itemRef: newDocRef,
        item: { safety_stock: initSafety, item_name: itemName },
        prevQty: 0,
        nextQty: initQty,
        fallbackName: itemName,
        itemExtra: payload,
        noAlarm: true,
        ...(initQty > 0 ? {
          itRef: txRef.doc(),
          itDoc: {
            company_code, item_id: newDocRef.id, item_name: itemName, list_id: listId, type: 'IN',
            quantity: initQty, previous_quantity: 0, new_quantity: initQty,
            created_at: FieldValue.serverTimestamp(), created_by: uid, user_name: userName,
            memo: '엑셀 일괄 등록', reason_code: 'RECEIPT', branch_uid: actorBranch,
          },
        } : {}),
      });
      existingItems.push({ id: newDocRef.id, item_name: itemName, sku_code: skuCode, quantity: initQty, safety_stock: initSafety, price: initPrice });
      countNew++;
    }
  }

  for (let i = 0; i < operations.length; i += BATCH_CHUNK_SIZE) {
    const chunk = operations.slice(i, i + BATCH_CHUNK_SIZE);
    const batch = db.batch();
    for (const op of chunk) {
      if (op.type === 'set') batch.set(op.ref, op.data);
      else batch.update(op.ref, op.data);
    }
    await batch.commit();
  }

  return { mode: 'commit', success: true, countNew, countUpdate, totalProcessed: countNew + countUpdate, failedRows };
}
