import { getAdminDb } from '@/lib/firebase-admin';
import { toEpochMs } from '@/lib/subscription/trialRule';
import type { StepId, CompanyDataLike } from './steps';

export async function detectWarehouse(company_code: string): Promise<boolean> {
  const db = getAdminDb();
  const snap = await db
    .collection('Companies')
    .doc(company_code)
    .collection('Inventory_Lists')
    .where('is_deleted', '==', false)
    .limit(1)
    .get();
  return !snap.empty;
}

export async function detectItems(company_code: string): Promise<boolean> {
  const db = getAdminDb();
  const whSnap = await db
    .collection('Companies')
    .doc(company_code)
    .collection('Inventory_Lists')
    .where('is_deleted', '==', false)
    .get();

  if (whSnap.empty) return false;

  for (const whDoc of whSnap.docs) {
    const itemSnap = await db
      .collection('Companies')
      .doc(company_code)
      .collection('Lists')
      .doc(whDoc.id)
      .collection('Items')
      .limit(1)
      .get();
    if (!itemSnap.empty) return true;
  }
  return false;
}

export async function detectClients(company_code: string): Promise<boolean> {
  const db = getAdminDb();
  const snap = await db.collection('Companies').doc(company_code).collection('Clients').limit(1).get();
  return !snap.empty;
}

export async function detectOrders(company_code: string): Promise<boolean> {
  const db = getAdminDb();
  const snap = await db.collection('Companies').doc(company_code).collection('SalesOrders').limit(1).get();
  return !snap.empty;
}

export async function detectBom(company_code: string): Promise<boolean> {
  const db = getAdminDb();
  const snap = await db.collection('Companies').doc(company_code).collection('BOM').limit(1).get();
  return !snap.empty;
}

export async function detectOpening(company_code: string): Promise<boolean> {
  const db = getAdminDb();
  const snap = await db
    .collection('Companies')
    .doc(company_code)
    .collection('JournalEntries')
    .where('source', '==', 'OPENING')
    .limit(5)
    .get();

  for (const doc of snap.docs) {
    const data = doc.data();
    if (!data?.reversed_by) return true;
  }
  return false;
}

export async function detectStaff(company_code: string, nowMs: number): Promise<boolean> {
  const db = getAdminDb();
  const invitesSnap = await db
    .collection('Companies')
    .doc(company_code)
    .collection('StaffInvites')
    .where('status', '==', 'PENDING')
    .limit(10)
    .get();

  for (const doc of invitesSnap.docs) {
    const data = doc.data();
    const exp = toEpochMs(data?.expires_at ?? data?.expiresAt);
    if (exp === null || exp > nowMs) return true;
  }

  const usersSnap = await db.collection('Users').where('company_code', '==', company_code).limit(10).get();

  for (const doc of usersSnap.docs) {
    const data = doc.data();
    if (data?.is_approved === true && data?.role !== 'master') return true;
  }

  return false;
}

export async function detectApproval(company_code: string): Promise<boolean> {
  const db = getAdminDb();
  const snap = await db.collection('Companies').doc(company_code).collection('ApprovalForms').limit(1).get();
  return !snap.empty;
}

export async function runStepDetector(
  stepId: StepId,
  company_code: string,
  company: CompanyDataLike,
  nowMs: number
): Promise<boolean> {
  switch (stepId) {
    case 'profile':
      return Boolean(company.document_profile && Object.keys(company.document_profile).length > 0);
    case 'warehouse':
      return detectWarehouse(company_code);
    case 'items':
      return detectItems(company_code);
    case 'clients':
      return detectClients(company_code);
    case 'orders':
      return detectOrders(company_code);
    case 'bom':
      return detectBom(company_code);
    case 'opening':
      return detectOpening(company_code);
    case 'staff':
      return detectStaff(company_code, nowMs);
    case 'approval':
      return detectApproval(company_code);
    default:
      return false;
  }
}

export async function runAllDetectors(
  company_code: string,
  company: CompanyDataLike,
  stepIds: StepId[],
  nowMs = Date.now()
): Promise<Record<StepId, boolean | 'unknown'>> {
  const results: Partial<Record<StepId, boolean | 'unknown'>> = {};

  await Promise.all(
    stepIds.map(async (id) => {
      try {
        const val = await runStepDetector(id, company_code, company, nowMs);
        results[id] = val;
      } catch (err) {
        console.error(`[onboarding-detect] Error detecting step "${id}":`, err);
        results[id] = 'unknown';
      }
    })
  );

  return results as Record<StepId, boolean | 'unknown'>;
}
