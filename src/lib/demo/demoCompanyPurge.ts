import { getAdminDb, getAdminApp } from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';

export function getSafeAuth(explicitAuth?: any) {
  if (explicitAuth) return explicitAuth;
  try {
    const app = typeof getAdminApp === 'function' ? getAdminApp() : null;
    return app && Object.keys(app).length > 0 ? getAuth(app) : undefined;
  } catch {
    return undefined;
  }
}

export async function purgeExpiredDemoCompanies(
  dbOrDeps?: any,
  nowOrDate: Date = new Date(),
  authArg?: any
) {
  const db = dbOrDeps && (dbOrDeps.db || dbOrDeps.auth) ? (dbOrDeps.db || getAdminDb()) : (dbOrDeps || getAdminDb());
  const auth = getSafeAuth(dbOrDeps && (dbOrDeps.db || dbOrDeps.auth) ? dbOrDeps.auth : authArg);
  const now = nowOrDate instanceof Date ? nowOrDate : new Date();

  const snap = await db.collection('Companies').where('isDemoMode', '==', true).get();
  let count = 0;
  const purgedCodes: string[] = [];

  for (const doc of snap.docs) {
    const data = (typeof doc.data === 'function' ? doc.data() : doc.data) || {};
    const companyCode = doc.id;

    if (!companyCode.startsWith('DEMO-') || data.isDemoMode !== true) {
      continue;
    }

    if (data.demo_expires_at === null || data.demo_expires_at === undefined) {
      continue;
    }

    const expiresAt = new Date(data.demo_expires_at).getTime();
    if (now.getTime() >= expiresAt) {
      // 1. Delete users from Auth and Users collection
      try {
        const usersCol = db.collection('Users');
        if (typeof usersCol?.where === 'function') {
          const usersSnap = await usersCol.where('company_code', '==', companyCode).get();
          if (usersSnap && Array.isArray(usersSnap.docs)) {
            for (const uDoc of usersSnap.docs) {
              if (auth && typeof auth.deleteUser === 'function' && uDoc.id) {
                try {
                  await auth.deleteUser(uDoc.id);
                } catch (authErr: any) {
                  if (authErr?.code !== 'auth/user-not-found') {
                    console.error(`[demo] Failed to delete auth user ${uDoc.id}:`, authErr);
                  }
                }
              }
              if (typeof uDoc.ref?.delete === 'function') {
                await uDoc.ref.delete();
              }
            }
          }
        }
      } catch (usersErr) {
        console.error(`[demo] Error deleting users for ${companyCode}:`, usersErr);
      }

      // 2. Delete subcollections
      if (typeof db.recursiveDelete === 'function' && typeof doc.ref?.listCollections === 'function') {
        const subcollections = await doc.ref.listCollections();
        for (const sub of subcollections) {
          await db.recursiveDelete(sub);
        }
      }

      // 3. Mark company document purged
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
