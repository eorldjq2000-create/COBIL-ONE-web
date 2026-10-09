import { isModuleAllowed } from '@/lib/subscription/trialRule';
import { toKstDateString } from '@/lib/kst';
import { getKstYearMonth, hashString } from '@/lib/qms/inspectionService';
import { adjustQcHoldInTx } from './qcHoldSync';

export interface QmsInboundPlan {
  qmsSubscribed: boolean;
  itemSpecs: Record<string, { specId: string; version: number } | null>;
}

export async function planQmsInbound(
  adminDb: FirebaseFirestore.Firestore,
  company_code: string,
  rawItems: Array<Record<string, unknown>>
): Promise<QmsInboundPlan | null> {
  let isAllowed = false;
  try {
    const compRef = adminDb.collection('Companies').doc(company_code);
    const compDoc = await compRef.get();
    if (compDoc && compDoc.exists) {
        const companyData = compDoc.data()!;
        const mod = companyData.activeModules?.qms;
        isAllowed = isModuleAllowed({
          subscriptionStatus: companyData.subscriptionStatus,
          trial_ends_at: companyData.trial_ends_at ?? companyData.trialEndsAt,
          created_at: companyData.created_at,
          subscription_end_date: companyData.subscription_end_date ?? companyData.subscriptionEndDate,
          moduleStatus: mod?.status as string | undefined,
        });
      }
  } catch (err: unknown) {
    if ((err as { status?: number })?.status === 503) throw err;
    if (err instanceof TypeError && String((err as any)?.message).includes('not a function')) return null;
    throw Object.assign(new Error('QMS 구독 상태 확인 중 오류가 발생했습니다. (503 Service Unavailable)'), {
      status: 503, code: 'QMS_ENTITLEMENT_CHECK_FAILED',
    });
  }

  if (!isAllowed) {
    return null;
  }

  const companyRef = adminDb.collection('Companies').doc(company_code);
  const specsColl = companyRef.collection('qms_specs');
  const itemSpecs: Record<string, { specId: string; version: number } | null> = {};

  for (const it of rawItems) {
    const goodQty = Number(it.good_qty || 0);
    if (goodQty <= 0) continue;
    const itemId = String(it.item_id);

    const snap = await specsColl.where('match_keys', 'array-contains', itemId).get();
    let activeIncoming = snap.docs.filter((d) => {
      const data = d.data();
      return data.active === true && data.inspection_type === 'INCOMING';
    });

    if (activeIncoming.length === 0) {
      const snapByKey = await specsColl.where('item_key', '==', itemId).get();
      activeIncoming = snapByKey.docs.filter((d) => {
        const data = d.data();
        return data.active === true && data.inspection_type === 'INCOMING';
      });
    }

    if (activeIncoming.length > 1) {
      throw Object.assign(new Error(`동일 품목(${itemId})에 활성 수입검사 기준서가 2건 이상 존재합니다. 관리자 정리가 필요합니다.`), {
        status: 409,
        code: 'MULTIPLE_ACTIVE_SPECS',
      });
    }

    if (activeIncoming.length === 1) {
      const doc = activeIncoming[0];
      itemSpecs[itemId] = {
        specId: doc.id,
        version: Number(doc.data().version || 1),
      };
    } else {
      itemSpecs[itemId] = null;
    }
  }

  return {
    qmsSubscribed: true,
    itemSpecs,
  };
}

export async function verifyQmsInboundInTx(
  transaction: FirebaseFirestore.Transaction,
  companyRef: FirebaseFirestore.DocumentReference,
  plan: QmsInboundPlan | null
): Promise<void> {
  if (!plan || !plan.qmsSubscribed) return;

  for (const itemId of Object.keys(plan.itemSpecs)) {
    const specInfo = plan.itemSpecs[itemId];
    if (specInfo) {
      const specRef = companyRef.collection('qms_specs').doc(specInfo.specId);
      const specSnap = await transaction.get(specRef);
      if (
        !specSnap.exists ||
        specSnap.data()?.active !== true ||
        Number(specSnap.data()?.version || 1) !== specInfo.version
      ) {
        throw Object.assign(new Error('입고 처리 중 검사 기준서가 변경되었습니다. 다시 시도해 주세요.'), {
          status: 409,
          code: 'SPEC_SUPERSEDED_DURING_INBOUND',
        });
      }
    }
  }
}

export function writeQmsInboundInTx(
  transaction: FirebaseFirestore.Transaction,
  companyRef: FirebaseFirestore.DocumentReference,
  plan: QmsInboundPlan | null,
  inboundRef: FirebaseFirestore.DocumentReference,
  poData: Record<string, unknown>,
  rawItems: Array<Record<string, unknown>>,
  uid: string,
  poId?: string,
  whId?: string, v2ByItem?: Record<string, any>, skipLegacyItemIds?: Set<string>
): { qms_pending: number } {
  if (!plan || !plan.qmsSubscribed) {
    return { qms_pending: 0 };
  }

  let pendingCount = 0;
  const nowIso = new Date().toISOString();
  const kstYmd = toKstDateString(new Date()).replace(/-/g, '');
  const ym = getKstYearMonth();
  const cleanInb = inboundRef.id.replace(/^IB_/i, '').replace(/[^A-Za-z0-9]/g, '');
  const inboundHash8 = cleanInb.length >= 8 ? cleanInb.slice(0, 8).toUpperCase() : hashString(inboundRef.id).slice(0, 8).toUpperCase();
  const finalPoId = poId || (poData.id as string) || (poData.order_id as string) || null;
  const finalWhId = whId || (poData.warehouse_id as string) || null;

  for (let idx = 0; idx < rawItems.length; idx++) {
    const item = rawItems[idx];
    const goodQty = Number(item.good_qty || 0);
    if (goodQty <= 0) continue;
    const itemId = String(item.item_id);
    const specInfo = plan.itemSpecs[itemId];

    const hasSpec = Boolean(specInfo);
    if (!hasSpec && skipLegacyItemIds?.has(itemId)) continue;
    const qualityStatus = hasSpec ? 'PENDING_INSPECTION' : 'RELEASED';

    const lotDocNumber = `LOT-${kstYmd}-${inboundHash8}-${idx + 1}`;
    const lotDocId = `LOT_${inboundRef.id}_${idx}`;
    const lotRef = companyRef.collection('InventoryLots').doc(lotDocId);

    transaction.set(lotRef, {
      lot_number: lotDocNumber, sku_code: itemId, item_name: item.item_name || '',
      quantity: goodQty, hold_qty: 0, quality_status: qualityStatus, source: 'INBOUND',
      inbound_id: inboundRef.id, po_id: finalPoId, warehouse_id: finalWhId,
      inventory_list_id: finalWhId, inventory_item_id: String(item.inventory_item_id || item.item_id),
      supplier_id: poData.supplier_id || poData.vendor_id || null, created_by: uid, created_at: nowIso, updated_at: nowIso,
      ...(v2ByItem?.[itemId] || {}),
    });

    if (hasSpec && finalWhId) {
      const itRef = companyRef.collection('Lists').doc(finalWhId).collection('Items').doc(String(item.inventory_item_id || item.item_id));
      adjustQcHoldInTx(transaction, itRef, goodQty, 0);
    }

    if (hasSpec && specInfo) {
      pendingCount++;
      const inspDocId = `INSP_INB_${inboundRef.id}_${idx}`;
      const inspRef = companyRef.collection('qms_inspection_results').doc(inspDocId);
      const inspectionNumber = `INSP-${ym}-${inboundHash8}${idx + 1}`;

      transaction.set(inspRef, {
        inspection_number: inspectionNumber,
        inspection_type: 'INCOMING',
        item: { item_id: itemId, sku_code: itemId, item_name: item.item_name || '' },
        lot: { lot_number: lotDocNumber, supplier_id: poData.supplier_id || poData.vendor_id || null },
        lot_id: lotDocId,
        lot_size: goodQty,
        spec_id: specInfo.specId,
        spec_version: specInfo.version,
        source_inbound_id: inboundRef.id,
        source_po_id: finalPoId,
        warehouse_id: finalWhId,
        status: 'PENDING_INSPECTION',
        judgment: null,
        inspector_id: uid,
        inspector_name: '입고검수연동',
        created_at: nowIso,
      });
    }
  }

  return { qms_pending: pendingCount };
}
