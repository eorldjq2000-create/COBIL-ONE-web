import { getAdminDb } from '@/lib/firebase-admin';
import { buildSeed } from '../../../scripts/e2e/seed/buildSeed';
import { writeSeed } from '../../../scripts/e2e/seed/writeSeed';
import { generateRandomPassword, generateRandomTotpSecret } from '../../../scripts/e2e/seed/demoCredentials';
import { getSafeAuth, purgeExpiredDemoCompanies } from './demoCompanyPurge';

export { purgeExpiredDemoCompanies };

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
  const auth = getSafeAuth(deps?.auth);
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

  const auth = getSafeAuth(deps?.auth);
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

export async function resetDemoCredentials(
  companyCode: string,
  deps?: { db?: any; auth?: any }
) {
  if (!companyCode || typeof companyCode !== 'string' || !companyCode.startsWith('DEMO-')) {
    throw new Error(`CRITICAL_SAFETY_VIOLATION: ${companyCode} is not a DEMO- company! Action aborted.`);
  }

  const db = deps?.db || getAdminDb();
  await assertIsDemoCompany(companyCode, db);

  const auth = getSafeAuth(deps?.auth);
  const usersCol = db.collection('Users');
  const snap = await usersCol.where('company_code', '==', companyCode).get();

  const credentials: Array<{
    uid: string;
    email?: string;
    user_name?: string;
    role?: string;
    password: string;
    totp_secret: string;
  }> = [];

  const docs = snap && Array.isArray(snap.docs) ? snap.docs : [];
  for (const doc of docs) {
    const data = (typeof doc.data === 'function' ? doc.data() : doc.data) || {};
    const password = generateRandomPassword();
    const totpSecret = generateRandomTotpSecret();

    if (auth && typeof auth.updateUser === 'function') {
      try {
        await auth.updateUser(doc.id, { password });
      } catch (authErr: any) {
        if (authErr?.code === 'auth/user-not-found' && typeof auth.createUser === 'function') {
          await auth.createUser({
            uid: doc.id,
            email: data.email,
            password,
            displayName: data.user_name,
            emailVerified: true,
          });
        }
      }
    }

    if (typeof doc.ref?.update === 'function') {
      await doc.ref.update({
        mfa_secret: totpSecret,
        mfa_enabled: true,
      });
    }

    credentials.push({
      uid: doc.id,
      email: data.email,
      user_name: data.user_name,
      role: data.role,
      password,
      totp_secret: totpSecret,
    });
  }

  return credentials;
}
