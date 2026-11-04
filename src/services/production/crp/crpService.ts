import type { Firestore } from 'firebase-admin/firestore';
import { loadByBucket } from '@/lib/production/crp/crpEngine';
import {
  CrpBucketType,
  CrpPlanItem,
  CrpRoutingStep,
  WorkCenterCapacityInput,
  CrpRunSnapshot,
  CrpSettings,
} from '@/lib/production/crp/types';

export const DEFAULT_CRP_SETTINGS: CrpSettings = {
  default_utilization_rate: 85,
  default_daily_hours: 8,
  workcenter_equipments: {},
};

export async function fetchCrpInputData(db: Firestore, company_code: string) {
  const companyRef = db.collection('Companies').doc(company_code);

  const [mpsSnap, ordersSnap, routingsSnap, equipmentsSnap, settingsSnap] = await Promise.all([
    companyRef.collection('MpsPlans').where('status', '==', 'CONFIRMED').limit(500).get(),
    companyRef.collection('ProductionOrders').limit(500).get(),
    companyRef.collection('Routings').limit(500).get(),
    companyRef.collection('Equipments').limit(500).get(),
    companyRef.collection('CrpSettings').doc('default').get(),
  ]);

  const plans: CrpPlanItem[] = [];

  // 1. MPS 확정분
  for (const doc of mpsSnap.docs) {
    const d = doc.data();
    plans.push({
      id: doc.id,
      item_code: d.item_code || '',
      item_name: d.item_name || d.product_name || '',
      product_name: d.product_name || d.item_name || '',
      quantity: Number(d.scheduled_qty || d.quantity) || 0,
      scheduled_date: d.scheduled_date || d.due_date || new Date().toISOString().slice(0, 10),
      status: d.status,
    });
  }

  // 2. 미완료 생산지시 (IN_PROGRESS, PLANNED, PENDING 등)
  for (const doc of ordersSnap.docs) {
    const d = doc.data();
    if (d.status === 'COMPLETED' || d.status === 'CANCELED') continue;
    plans.push({
      id: doc.id,
      item_code: d.product_code || d.canonical_code || '',
      item_name: d.product_name || '',
      product_name: d.product_name || '',
      quantity: Number(d.quantity) || 0,
      scheduled_date: d.due_date || d.scheduled_date || new Date().toISOString().slice(0, 10),
      status: d.status,
    });
  }

  // 3. 라우팅
  const routings: CrpRoutingStep[] = routingsSnap.docs.map((doc) => {
    const d = doc.data();
    return {
      item: d.item || d.product_name || d.product_code || '',
      stationName: d.stationName || d.station_name || d.workcenter || '기본공정',
      stepNumber: d.stepNumber ?? d.step_number,
      standard_hours: d.standard_hours !== undefined ? Number(d.standard_hours) : undefined,
    };
  });

  // 4. 설비 및 작업장 집계
  const capacities: Record<string, WorkCenterCapacityInput> = {};
  for (const doc of equipmentsSnap.docs) {
    const d = doc.data();
    const wc = d.workcenter || d.station_name || d.stationName || d.line_name || '기본공정';
    if (!capacities[wc]) {
      capacities[wc] = {
        workcenter: wc,
        equipment_count: 0,
        daily_hours: 8,
      };
    }
    capacities[wc].equipment_count += 1;
  }

  const savedSettings: CrpSettings = settingsSnap.exists
    ? (settingsSnap.data() as CrpSettings)
    : DEFAULT_CRP_SETTINGS;

  return { plans, routings, capacities, savedSettings };
}

export async function executeCrpCalculation(
  db: Firestore,
  company_code: string,
  params: {
    startDate: string;
    endDate: string;
    bucketType?: CrpBucketType;
    utilizationRate?: number;
    uid: string;
  }
): Promise<CrpRunSnapshot> {
  const { plans, routings, capacities, savedSettings } = await fetchCrpInputData(db, company_code);

  const effectiveUtilRate = params.utilizationRate ?? savedSettings.default_utilization_rate ?? 85;
  const result = loadByBucket(plans, routings, capacities, {
    startDate: params.startDate,
    endDate: params.endDate,
    bucketType: params.bucketType || 'WEEK',
    utilizationRate: effectiveUtilRate,
  });

  const runId = `crp-run-${Date.now().toString(36)}`;
  const snapshot: CrpRunSnapshot = {
    id: runId,
    start_date: params.startDate,
    end_date: params.endDate,
    created_at: new Date().toISOString(),
    created_by: params.uid,
    ...result,
  };

  const companyRef = db.collection('Companies').doc(company_code);
  await companyRef.collection('CrpRuns').doc(runId).set(snapshot);

  return snapshot;
}

export async function saveCrpSettings(
  db: Firestore,
  company_code: string,
  settings: Partial<CrpSettings>
): Promise<CrpSettings> {
  const companyRef = db.collection('Companies').doc(company_code);
  const settingsRef = companyRef.collection('CrpSettings').doc('default');

  const existingSnap = await settingsRef.get();
  const current: CrpSettings = existingSnap.exists
    ? (existingSnap.data() as CrpSettings)
    : DEFAULT_CRP_SETTINGS;

  const updated: CrpSettings = {
    ...current,
    ...settings,
  };

  await settingsRef.set(updated, { merge: true });
  return updated;
}
