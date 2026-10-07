import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { loadMrpInput } from '@/lib/mrp/mrpDataLoader';
import { explodeBOM } from '@/lib/mrp/bomExplosionEngine';
import { computeRunId, saveMrpRun } from '@/lib/mrp/mrpRunStore';
import { normalizeItemIdentifier } from '@/lib/scm/itemIdentifierAdapter';
import { kstDateStringAfterDays } from '@/lib/kst';
import { docBranchUid, resolveActorBranchUid } from '@/lib/branch/docBranch';

export type MpsPlanRunStatus =
  | 'CREATED'
  | 'ALREADY_RUN'
  | 'NOT_FOUND'
  | 'NOT_CONFIRMED'
  | 'NO_BOM';

export interface MpsPlanRunResultItem {
  planId: string;
  status: MpsPlanRunStatus;
  productionOrderId?: string;
  mrpRunId?: string;
  unresolvedVendorCount?: number;
}

export async function executeMpsPlanRun(
  db: Firestore,
  company_code: string,
  planIds: string[],
  uid: string
): Promise<MpsPlanRunResultItem[]> {
  const companyRef = db.collection('Companies').doc(company_code);
  const actorBranch = await resolveActorBranchUid(db, company_code, uid);
  const results: MpsPlanRunResultItem[] = [];

  for (const planId of planIds) {
    const planRef = companyRef.collection('MpsPlans').doc(planId);
    const planSnap = await planRef.get();

    if (!planSnap.exists) {
      results.push({ planId, status: 'NOT_FOUND' });
      continue;
    }

    const plan = planSnap.data() as Record<string, any>;
    if (plan.company_code && plan.company_code !== company_code) {
      results.push({ planId, status: 'NOT_FOUND' });
      continue;
    }

    if (plan.status !== 'CONFIRMED') {
      results.push({ planId, status: 'NOT_CONFIRMED' });
      continue;
    }

    const productionOrderId = `mpsplan-${planId}`;
    if (plan.production_order_id) {
      results.push({ planId, status: 'ALREADY_RUN', productionOrderId: plan.production_order_id });
      continue;
    }

    const orderRef = companyRef.collection('ProductionOrders').doc(productionOrderId);
    const orderSnap = await orderRef.get();
    if (orderSnap.exists) {
      results.push({ planId, status: 'ALREADY_RUN', productionOrderId });
      continue;
    }

    const item_code = String(plan.item_code || '').trim();
    const scheduled_qty = Number(plan.scheduled_qty) || 0;
    const scheduled_date = String(plan.scheduled_date || '').trim() || kstDateStringAfterDays(14);

    const loaderResult = await loadMrpInput(db, company_code, {
      productKey: item_code,
      qty: scheduled_qty,
    });

    if (!loaderResult.root) {
      results.push({ planId, status: 'NO_BOM' });
      continue;
    }

    const exploded = explodeBOM([loaderResult.root], scheduled_qty, scheduled_date);
    const mrpRunId = computeRunId(item_code, scheduled_qty, scheduled_date);

    await saveMrpRun(db, company_code, mrpRunId, {
      source: { type: 'MPS', planIds: [planId] } as any,
      productId: item_code,
      qty: scheduled_qty,
      dueDate: scheduled_date,
      materials: exploded.materials,
      totalEstimatedCost: exploded.totalEstimatedCost,
      flags: loaderResult.flags,
      cycleItems: exploded.cycleItems,
      createdBy: uid,
    });

    const unresolvedVendorCount = loaderResult.flags?.unresolvedVendorItems?.length ?? 0;

    let bomData: Record<string, any> | null = null;
    const bomSnap = await companyRef.collection('BOM').doc(item_code).get();
    if (bomSnap.exists) {
      bomData = bomSnap.data() as Record<string, any>;
    } else {
      const qSnap = await companyRef.collection('BOM').where('product_code', '==', item_code).limit(1).get();
      if (!qSnap.empty) {
        bomData = qSnap.docs[0].data() as Record<string, any>;
      } else {
        const qSnapId = await companyRef.collection('BOM').where('product_id', '==', item_code).limit(1).get();
        if (!qSnapId.empty) bomData = qSnapId.docs[0].data() as Record<string, any>;
      }
    }

    const productName = bomData?.product_name || loaderResult.root.itemName || item_code;
    const productCode = bomData?.product_code || bomData?.product_id || loaderResult.root.itemId || item_code;
    const warehouseId = (Array.isArray(bomData?.warehouse_ids) && bomData.warehouse_ids.length > 0)
      ? String(bomData.warehouse_ids[0])
      : '';

    const canonical = normalizeItemIdentifier({
      product_name: productName,
      product_code: productCode,
      item_code,
      sku_code: productCode,
    });

    let materials: Array<{ name: string; sku_code: string; unit: string; required_qty: number }> = [];
    if (bomData && Array.isArray(bomData.materials) && bomData.materials.length > 0) {
      materials = bomData.materials.map((m: any) => ({
        name: String(m.name || m.item_name || '').trim(),
        sku_code: String(m.sku_code || m.raw_material_id || m.itemId || '').trim(),
        unit: String(m.unit || '개').trim(),
        required_qty: (Number(m.qty ?? m.required_qty ?? 1) || 1) * scheduled_qty,
      }));
    } else if (loaderResult.root.children && loaderResult.root.children.length > 0) {
      materials = loaderResult.root.children.map((ch) => ({
        name: ch.itemName,
        sku_code: ch.itemId,
        unit: '개',
        required_qty: (ch.qtyPerParent || 1) * scheduled_qty,
      }));
    }

    const orderPayload = {
      canonical_code: canonical.canonicalCode,
      mat_code: canonical.matCode,
      sku_code: canonical.skuCode,
      product_name: productName,
      product_code: productCode,
      warehouse_id: warehouseId,
      quantity: scheduled_qty,
      status: 'PLANNED',
      materials,
      source: 'MPS',
      mps_plan_id: planId,
      mrp_run_id: mrpRunId,
      created_by: uid,
      created_at: FieldValue.serverTimestamp(),
      branch_uid: docBranchUid({ actor: actorBranch, source: plan }),
    };

    try {
      await orderRef.create(orderPayload);
    } catch (err: any) {
      if (err?.code === 6 || err?.message?.includes('ALREADY_EXISTS') || err?.message?.includes('already exists')) {
        results.push({ planId, status: 'ALREADY_RUN', productionOrderId });
        continue;
      }
      throw err;
    }

    await planRef.update({
      mrp_run_id: mrpRunId,
      production_order_id: productionOrderId,
      status: 'ORDER_DRAFTED',
    });

    results.push({
      planId,
      status: 'CREATED',
      productionOrderId,
      mrpRunId,
      unresolvedVendorCount,
    });
  }

  return results;
}
