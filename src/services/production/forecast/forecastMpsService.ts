import type { Firestore } from 'firebase-admin/firestore';

export interface DraftProposalItem {
  itemId: string;
  itemName: string;
  month: string; // YYYY-MM
  qty: number;
}

export interface DraftProposalResult {
  success: boolean;
  count: number;
  createdPlanIds: string[];
}

export async function createMpsDraftsFromForecast(
  db: Firestore,
  company_code: string,
  items: DraftProposalItem[],
  uid: string
): Promise<DraftProposalResult> {
  const validItems = items.filter((it) => it.itemId && Number(it.qty) > 0);
  if (validItems.length === 0) {
    return { success: true, count: 0, createdPlanIds: [] };
  }

  const companyRef = db.collection('Companies').doc(company_code);
  const mpsCol = companyRef.collection('MpsPlans');
  const batch = db.batch();
  const nowIso = new Date().toISOString();
  const createdPlanIds: string[] = [];

  for (const item of validItems) {
    const cleanMonth = item.month.replace('-', '');
    const planId = `draft-fcst-${item.itemId}-${cleanMonth}-${Date.now().toString(36)}`;
    const planRef = mpsCol.doc(planId);

    const scheduledDate = `${item.month}-01`;
    batch.set(planRef, {
      plan_id: planId,
      item_code: item.itemId,
      item_name: item.itemName,
      scheduled_qty: Number(item.qty),
      scheduled_date: scheduledDate,
      // 상태는 엄격하게 'DRAFT'로만 생성 (자동 확정 0건 유지 원칙)
      status: 'DRAFT',
      source: 'DEMAND_FORECAST',
      created_by: uid,
      created_at: nowIso,
      updated_at: nowIso,
    });

    createdPlanIds.push(planId);
  }

  await batch.commit();

  return {
    success: true,
    count: createdPlanIds.length,
    createdPlanIds,
  };
}
