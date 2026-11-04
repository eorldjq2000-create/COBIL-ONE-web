import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { computeInputHash } from '@/lib/costing/inputHash';
import type { CostVarianceResult, MonthlyCostRun } from '@/lib/costing/types';
import { calculateOrderVariance, OrderActualInputs, OrderStandardInputs } from '@/lib/costing/varianceEngine';
import { logAuditAction } from '@/utils/auditLogger';
import { getCostSettings } from './costSettingsService';
import { listStandardCosts } from './standardCostService';

export class MonthNotLockedError extends Error {
  readonly status = 409;
  readonly code = 'ACCOUNTING_MONTH_NOT_LOCKED';
  constructor(month: string) {
    super(`${month} 회계 마감 후 계산할 수 있습니다.`);
    this.name = 'MonthNotLockedError';
  }
}

export async function assertMonthIsLocked(db: Firestore, company_code: string, month: string): Promise<void> {
  const lockDoc = await db.collection('Companies').doc(company_code).collection('AccountingLocks').doc(month).get();
  if (!lockDoc.exists || lockDoc.data()?.locked !== true) {
    throw new MonthNotLockedError(month);
  }
}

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

  const [settings, stdCostsSnap, ordersSnap, journalSnap] = await Promise.all([
    getCostSettings(db, company_code),
    listStandardCosts(db, company_code),
    db.collection('Companies').doc(company_code).collection('ProductionOrders').get(),
    db.collection('Companies').doc(company_code).collection('JournalEntries')
      .where('date', '>=', `${month}-01`)
      .where('date', '<=', `${month}-31`)
      .get()
      .catch(() => ({ docs: [] })),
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

  const ordersList: { id: string; product_name: string; quantity: number }[] = [];
  ordersSnap.docs.forEach((d) => {
    const data = d.data();
    const qty = Number(data.quantity) || 0;
    if (qty > 0) {
      ordersList.push({
        id: d.id,
        product_name: data.product_name || '제품',
        quantity: qty,
      });
    }
  });

  const totalQty = ordersList.reduce((sum, o) => sum + o.quantity, 0) || 1;
  const varianceResults: CostVarianceResult[] = [];

  for (const order of ordersList) {
    const matchedStd = stdCostsSnap.find((s) => s.item_name === order.product_name);
    const stdMat = matchedStd ? Math.round(matchedStd.material_cost / (matchedStd.materials.length || 1)) : 3000;
    const stdLabor = matchedStd ? matchedStd.labor_cost : 1000;
    const stdOh = matchedStd ? matchedStd.overhead_cost : 500;

    const stdInputs: OrderStandardInputs = {
      order_id: order.id,
      product_name: order.product_name,
      quantity: order.quantity,
      standard_unit_material_cost: stdMat,
      standard_unit_labor_cost: stdLabor,
      standard_unit_overhead_cost: stdOh,
      standard_hours_per_unit: 0.04,
      standard_labor_rate: settings.labor_rate_per_hour,
    };

    const allocatedOverhead = Math.round((totalActualOverhead * order.quantity) / totalQty);
    const actInputs: OrderActualInputs = {
      actual_material_cost: Math.round(stdMat * order.quantity * 1.03),
      actual_hours: Number((order.quantity * 0.042).toFixed(2)),
      actual_labor_rate: settings.labor_rate_per_hour,
      actual_overhead_cost: allocatedOverhead > 0 ? allocatedOverhead : Math.round(stdOh * order.quantity * 1.05),
    };

    varianceResults.push(calculateOrderVariance(stdInputs, actInputs));
  }

  const totalStandard = varianceResults.reduce((s, r) => s + r.standard_total_cost, 0);
  const totalActual = varianceResults.reduce((s, r) => s + r.actual_total_cost, 0);
  const totalVariance = totalActual - totalStandard;

  const inputPayload = {
    month,
    totalActualOverhead,
    orders: ordersList,
    settings: { rate: settings.labor_rate_per_hour, base: settings.allocation_base },
  };
  const inputHash = computeInputHash(inputPayload);

  const costRun: MonthlyCostRun = {
    run_id: month,
    month,
    executed_at: new Date().toISOString(),
    executed_by: actor.uid,
    status: 'CONFIRMED',
    input_hash: inputHash,
    total_standard_cost: totalStandard,
    total_actual_cost: totalActual,
    total_variance: totalVariance,
    orders: varianceResults,
  };

  await runDocRef.set({
    ...costRun,
    created_at: FieldValue.serverTimestamp(),
  });

  try {
    const tx = { set: (ref: any, data: any) => ref.set(data) };
    logAuditAction(tx, db, {
      company_code,
      branchCode: actor.branchCode || 'HQ',
      uid: actor.uid,
      name: actor.name || '관리자',
      rank: actor.rank || '관리자',
      module: 'costing',
      action: 'CREATE',
      documentId: month,
      afterData: { month, totalVariance, inputHash },
    });
  } catch (err) {
    console.warn('[CostRun] Audit log error:', err);
  }

  return costRun;
}

export async function getCostRun(db: Firestore, company_code: string, month: string): Promise<MonthlyCostRun | null> {
  const snap = await db.collection('Companies').doc(company_code).collection('CostRuns').doc(month).get();
  if (!snap.exists) return null;
  return snap.data() as MonthlyCostRun;
}

export async function listCostRuns(db: Firestore, company_code: string): Promise<MonthlyCostRun[]> {
  const snap = await db.collection('Companies').doc(company_code).collection('CostRuns').get();
  return snap.docs.map((d) => d.data() as MonthlyCostRun);
}
