import { getAdminDb, getAdminApp } from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { buildSeed } from '../../../scripts/e2e/seed/buildSeed';
import { writeSeed } from '../../../scripts/e2e/seed/writeSeed';

export function isDemoCompany(companyCode: string, companyDoc?: Record<string, unknown> | null): boolean {
  if (!companyCode || typeof companyCode !== 'string' || !companyCode.startsWith('DEMO-')) return false;
  if (companyDoc !== undefined && companyDoc !== null) {
    return companyDoc.isDemoMode === true;
  }
  return true;
}

export async function assertIsDemoCompany(companyCode: string, db: any): Promise<Record<string, unknown>> {
  if (!companyCode || typeof companyCode !== 'string' || !companyCode.startsWith('DEMO-')) {
    throw new Error(`CRITICAL_SAFETY_VIOLATION: ${companyCode} is not a DEMO- company! Action aborted.`);
  }
  const snap = await db.collection('Companies').doc(companyCode).get();
  if (!snap || !snap.exists) {
    throw new Error(`DEMO_COMPANY_NOT_FOUND: Company ${companyCode} does not exist`);
  }
  const data = (typeof snap.data === 'function' ? snap.data() : snap.data) || {};
  if (data.isDemoMode !== true) {
    throw new Error(`CRITICAL_SAFETY_VIOLATION: ${companyCode} does not have isDemoMode === true! Action aborted.`);
  }
  return data;
}

export function generateDemoCompanyCode(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand4 = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `DEMO-${yy}${mm}${dd}-${rand4}`;
}

export async function createDemoCompany(
  options?: { template?: string; label?: string; adminUid?: string },
  deps?: { db?: any; auth?: any }
) {
  const db = deps?.db || getAdminDb();
  const auth = deps?.auth || getAuth(getAdminApp());
  const companyCode = generateDemoCompanyCode();
  const seed = buildSeed({ companyCode, isDemoMode: true });

  if (options?.label) {
    seed.company.company_name = options.label;
  }

  await writeSeed({ companyCode, isDemoMode: true }, { db, auth });

  const accounts = seed.users.slice(0, 3).map((u) => ({
    uid: u.uid,
    email: u.email,
    role: u.role,
    user_name: u.user_name,
    tempPassword: u.password,
  }));

  return {
    company_code: companyCode,
    companyCode,
    companyName: seed.company.company_name,
    accounts,
    expiresAt: seed.company.demo_expires_at,
  };
}

export async function resetDemoCompany(
  companyCode: string,
  deps?: { db?: any; auth?: any }
) {
  if (!companyCode || typeof companyCode !== 'string' || !companyCode.startsWith('DEMO-')) {
    throw new Error(`CRITICAL_SAFETY_VIOLATION: ${companyCode} is not a DEMO- company! Action aborted.`);
  }

  const db = deps?.db || getAdminDb();
  await assertIsDemoCompany(companyCode, db);

  const auth = deps?.auth || (typeof getAdminApp === 'function' ? getAuth(getAdminApp()) : undefined);
  const companyRef = db.collection('Companies').doc(companyCode);

  if (typeof companyRef.listCollections === 'function' && typeof db.recursiveDelete === 'function') {
    const subcollections = await companyRef.listCollections();
    for (const subRef of subcollections) {
      await db.recursiveDelete(subRef);
    }
  } else {
    const knownSubs = [
      'Branches', 'Lists', 'Items', 'InventoryLots', 'Clients',
      'ProductionBoms', 'Production_Routings', 'Accounts', 'Employees',
      'Settings', 'SalesOrders'
    ];
    for (const name of knownSubs) {
      const colRef = companyRef.collection(name);
      if (typeof colRef.get === 'function') {
        const snap = await colRef.limit(500).get();
        if (snap && snap.docs && snap.docs.length > 0) {
          const batch = db.batch();
          snap.docs.forEach((d: any) => batch.delete(d.ref));
          await batch.commit();
        }
      }
    }
  }

  await writeSeed({ companyCode, isDemoMode: true }, { db, auth });
  return { success: true, companyCode };
}

export async function purgeExpiredDemoCompanies(dbArg?: any, now: Date = new Date()) {
  const db = dbArg || getAdminDb();
  const snap = await db.collection('Companies').where('isDemoMode', '==', true).get();
  let count = 0;
  const purgedCodes: string[] = [];

  for (const doc of snap.docs) {
    const data = (typeof doc.data === 'function' ? doc.data() : doc.data) || {};
    const companyCode = doc.id;

    if (!companyCode.startsWith('DEMO-') || data.isDemoMode !== true) {
      continue;
    }

    const expiresAt = data.demo_expires_at ? new Date(data.demo_expires_at).getTime() : 0;
    if (expiresAt > 0 && now.getTime() >= expiresAt) {
      if (typeof db.recursiveDelete === 'function' && typeof doc.ref?.listCollections === 'function') {
        const subcollections = await doc.ref.listCollections();
        for (const sub of subcollections) {
          await db.recursiveDelete(sub);
        }
      }
      await doc.ref.set({
        company_code: companyCode,
        isDemoMode: true,
        status: 'PURGED',
        purged_at: now,
      }, { merge: true });
      count++;
      purgedCodes.push(companyCode);
    }
  }

  return { count, purgedCodes };
}
