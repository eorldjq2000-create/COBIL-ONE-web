import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import type { CostSettings } from '@/lib/costing/types';
import { logAuditAction } from '@/utils/auditLogger';

export const DEFAULT_COST_SETTINGS: CostSettings = {
  labor_rate_per_hour: 25000,
  overhead_accounts: ['511', '512'],
  allocation_base: 'LABOR_HOURS',
  overhead_rate_per_hour: 5000,
};

export async function getCostSettings(db: Firestore, company_code: string): Promise<CostSettings> {
  const docRef = db.collection('Companies').doc(company_code).collection('CostSettings').doc('default');
  const snap = await docRef.get();
  if (!snap.exists) {
    return { ...DEFAULT_COST_SETTINGS };
  }
  const data = snap.data() as Partial<CostSettings>;
  return {
    labor_rate_per_hour: Number(data.labor_rate_per_hour) || DEFAULT_COST_SETTINGS.labor_rate_per_hour,
    overhead_accounts: Array.isArray(data.overhead_accounts) && data.overhead_accounts.length > 0
      ? data.overhead_accounts
      : DEFAULT_COST_SETTINGS.overhead_accounts,
    allocation_base: data.allocation_base || DEFAULT_COST_SETTINGS.allocation_base,
    overhead_rate_per_hour: typeof data.overhead_rate_per_hour === 'number'
      ? data.overhead_rate_per_hour
      : DEFAULT_COST_SETTINGS.overhead_rate_per_hour,
    updated_at: data.updated_at,
    updated_by: data.updated_by,
  };
}

export async function saveCostSettings(
  db: Firestore,
  company_code: string,
  settings: Partial<CostSettings>,
  actor: { uid: string; name?: string; rank?: string; branchCode?: string }
): Promise<CostSettings> {
  const docRef = db.collection('Companies').doc(company_code).collection('CostSettings').doc('default');
  const prevSnap = await docRef.get();
  const prevData = prevSnap.exists ? prevSnap.data() : DEFAULT_COST_SETTINGS;

  const nextSettings: CostSettings = {
    labor_rate_per_hour: typeof settings.labor_rate_per_hour === 'number'
      ? settings.labor_rate_per_hour
      : DEFAULT_COST_SETTINGS.labor_rate_per_hour,
    overhead_accounts: Array.isArray(settings.overhead_accounts)
      ? settings.overhead_accounts
      : DEFAULT_COST_SETTINGS.overhead_accounts,
    allocation_base: settings.allocation_base || DEFAULT_COST_SETTINGS.allocation_base,
    overhead_rate_per_hour: typeof settings.overhead_rate_per_hour === 'number'
      ? settings.overhead_rate_per_hour
      : DEFAULT_COST_SETTINGS.overhead_rate_per_hour,
    updated_at: new Date().toISOString(),
    updated_by: actor.uid,
  };

  await docRef.set({
    ...nextSettings,
    updated_at: FieldValue.serverTimestamp(),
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
      action: 'UPDATE',
      documentId: 'default',
      beforeData: prevData,
      afterData: nextSettings,
    });
  } catch (err) {
    console.warn('[CostSettings] Audit log error:', err);
  }

  return nextSettings;
}
