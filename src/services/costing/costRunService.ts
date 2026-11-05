import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { computeInputHash } from '@/lib/costing/inputHash';
import type { CostVarianceResult, MonthlyCostRun } from '@/lib/costing/types';
import { calculateOrderVariance, OrderActualInputs, OrderStandardInputs } from '@/lib/costing/varianceEngine';
import { logAuditAction } from '@/utils/auditLogger';
import { getCostSettings } from './costSettingsService';
import { listStandardCosts } from './standardCostService';
import { assertMonthIsLocked, extractOrderMonth, getKstMonthBounds } from './costRunService.parts';

export { MonthNotLockedError, assertMonthIsLocked, getCostRun, listCostRuns, getKstMonthBounds } from './costRunService.parts';

export async function executeMonthlyCostRun(
  db: Firestore,
  company_code: string,
  month: string,
  actor: { uid: string; name?: string; rank?: string; branchCode?: string }
): Promise<MonthlyCostRun> {
  await assertMonthIsLocked(db, company_code, month);

  const runDocRef = db.collection('Companies').doc(company_code).collection('CostRuns').doc(month);
  const existingSnap = await runDocRef.get();
  if (existingSnap.exists && existingSnap.data()?.status === 'CONFIRMED') {
    return existingSnap.data() as MonthlyCostRun;
  }

  const { startKst, endKst } = getKstMonthBounds(month);

  const [settings, stdCostsSnap, ordersSnap, journalSnap, completedOrdersSnap] = await Promise.all([
    getCostSettings(db, company_code),
    listStandardCosts(db, company_code),
    db.collection('Companies').doc(company_code).collection('ProductionOrders')
      .where('completed_at', '>=', startKst)
      .where('completed_at', '<', endKst)
      .get(),
    db.collection('Companies').doc(company_code).collection('JournalEntries')
      .where('date', '>=', `${month}-01`)
      .where('date', '<=', `${month}-31`)
      .get(),
    db.collection('Companies').doc(company_code).collection('ProductionOrders')
      .where('status', '==', 'COMPLETED')
      .get(),
  ]);

  let totalActualOverhead = 0;
  journalSnap.docs.forEach((doc) => {
    const data = doc.data();
    if (Array.isArray(data.lines)) {
      data.lines.forEach((line: { account_code?: string; debit?: number }) => {
        if (line.account_code && settings.overhead_accounts.includes(line.account_code)) {
          totalActualOverhead += Number(line.debit) || 0;
        }
      });
    }
  });

  const varianceResults: CostVarianceResult[] = [];
  const excludedOrders: Array<{ order_id: string; product_name: string; quantity: number; reason: string }> = [];
  const validOrders: Array<{ id: string; product_name: string; quantity: number }> = [];

  // 1. 범위 쿼리로 잡히지 않는 completed_at 누락 완료 지시 검출
  for (const d of completedOrdersSnap.docs) {
    const data = d.data();
    if (!data.completed_at) {
      excludedOrders.push({
        order_id: d.id,
        product_name: data.product_name || '제품',
        quantity: Number(data.quantity) || 0,
        reason: 'MISSING_COMPLETED_AT',
      });
    }
  }

  const targetMonthOrders = ordersSnap.docs.filter((d) => extractOrderMonth(d.data()) === month);

  // 2. 날짜 불명 지시 검출
  for (const d of ordersSnap.docs) {
    const data = d.data();
    if (!extractOrderMonth(data)) {
      excludedOrders.push({
        order_id: d.id,
        product_name: data.product_name || '제품',
        quantity: Number(data.quantity) || 0,
        reason: 'UNKNOWN_COMPLETION_DATE',
      });
    }
  }

  const totalProductionQty = targetMonthOrders.reduce((sum, d) => sum + (Number(d.data()?.quantity) || 0), 0) || 1;

  for (const d of targetMonthOrders) {
    const data = d.data();
    const qty = Number(data.quantity) || 0;
    const productName = data.product_name || '제품';

    if (qty <= 0) {
      excludedOrders.push({ order_id: d.id, product_name: productName, quantity: qty, reason: 'ZERO_QUANTITY' });
      continue;
    }

    if (totalActualOverhead <= 0) {
      excludedOrders.push({ order_id: d.id, product_name: productName, quantity: qty, reason: 'MISSING_OVERHEAD' });
      continue;
    }

    const matchedStd = stdCostsSnap.find(
      (s) => s.item_name === productName || (data.product_id && s.item_id === data.product_id)
    );

    if (!matchedStd) {
      excludedOrders.push({ order_id: d.id, product_name: productName, quantity: qty, reason: 'MISSING_STANDARD_COST' });
      continue;
    }

    const hasActualMaterial = typeof data.actual_material_cost === 'number';
    const hasActualHours = typeof data.actual_hours === 'number';

    if (!hasActualMaterial || !hasActualHours) {
      excludedOrders.push({ order_id: d.id, product_name: productName, quantity: qty, reason: 'MISSING_ACTUAL_DATA' });
      continue;
    }

    const effectiveLaborRate =
      typeof data.actual_labor_rate === 'number'
        ? data.actual_labor_rate
        : settings.labor_rate_per_hour;

    if (!effectiveLaborRate || effectiveLaborRate <= 0) {
      excludedOrders.push({ order_id: d.id, product_name: productName, quantity: qty, reason: 'MISSING_LABOR_RATE' });
      continue;
    }

    validOrders.push({ id: d.id, product_name: productName, quantity: qty });
  }

  for (const order of validOrders) {
    const docData = targetMonthOrders.find((d) => d.id === order.id)?.data() || {};
    const matchedStd = stdCostsSnap.find(
      (s) => s.item_name === order.product_name || (docData.product_id && s.item_id === docData.product_id)
    )!;

    const stdHours = matchedStd.routings?.reduce((sum, r) => sum + (Number(r.standard_hours) || 0), 0) || 0;

    const stdInputs: OrderStandardInputs = {
      order_id: order.id,
      product_name: order.product_name,
      quantity: order.quantity,
      standard_unit_material_cost: matchedStd.material_cost,
      standard_unit_labor_cost: matchedStd.labor_cost,
      standard_unit_overhead_cost: matchedStd.overhead_cost,
      standard_hours_per_unit: stdHours,
      standard_labor_rate: settings.labor_rate_per_hour,
    };

    const allocatedOverhead = Math.round((totalActualOverhead * order.quantity) / totalProductionQty);
    const actInputs: OrderActualInputs = {
      actual_material_cost: Number(docData.actual_material_cost),
      actual_hours: Number(docData.actual_hours),
      actual_labor_rate: docData.actual_labor_rate !== undefined ? Number(docData.actual_labor_rate) : settings.labor_rate_per_hour,
      actual_overhead_cost: allocatedOverhead > 0 ? allocatedOverhead : (Number(docData.actual_overhead_cost) || 0),
    };

    varianceResults.push(calculateOrderVariance(stdInputs, actInputs));
  }

  const totalStandard = varianceResults.reduce((s, r) => s + r.standard_total_cost, 0);
  const totalActual = varianceResults.reduce((s, r) => s + r.actual_total_cost, 0);
  const totalVariance = totalActual - totalStandard;

  const inputPayload = {
    month, totalActualOverhead, orders: validOrders, excluded: excludedOrders,
    settings: { rate: settings.labor_rate_per_hour, base: settings.allocation_base },
  };
  const inputHash = computeInputHash(inputPayload);

  const isConfirmed = excludedOrders.length === 0 && varianceResults.length > 0;
  const costRun = {
    run_id: month, month, executed_at: new Date().toISOString(), executed_by: actor.uid,
    status: isConfirmed ? ('CONFIRMED' as const) : ('DRAFT' as const),
    input_hash: inputHash, total_standard_cost: totalStandard, total_actual_cost: totalActual,
    total_variance: totalVariance, orders: varianceResults, excluded: excludedOrders,
    excluded_orders: excludedOrders, excluded_count: excludedOrders.length,
  };

  await runDocRef.set({ ...costRun, created_at: FieldValue.serverTimestamp() });

  try {
    const tx = { set: (ref: any, data: any) => ref.set(data) };
    logAuditAction(tx, db, {
      company_code, branchCode: actor.branchCode || 'HQ', uid: actor.uid,
      name: actor.name || '관리자', rank: actor.rank || '관리자',
      module: 'costing', action: 'CREATE', documentId: month,
      afterData: { month, totalVariance, inputHash, status: costRun.status },
    });
  } catch (err) {
    console.warn('[CostRun] Audit log error:', err);
  }

  return costRun as unknown as MonthlyCostRun;
}
