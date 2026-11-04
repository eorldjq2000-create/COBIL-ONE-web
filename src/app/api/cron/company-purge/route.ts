import { withCronRun } from '@/lib/cron/withCronRun';
import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb, getAdminApp } from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { purgePortalForCompany } from '@/lib/portal/portalPurge';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { purgeExpiredDemoCompanies } from '@/lib/demo/demoCompanyService';
import {
  COMPANY_TOMBSTONE_FIELDS,
  RETAINED_COMPANY_SUBCOLLECTIONS,
  USER_TOMBSTONE_FIELDS,
  isDue,
  purgeAfterFrom,
  subcollectionsToDelete,
  tombstone,
} from '@/lib/retention/purgePolicy';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function parseDateValue(val: unknown): Date | null {
  if (val instanceof Date) return val;
  if (typeof (val as { toDate?: unknown })?.toDate === 'function') {
    try {
      return (val as { toDate: () => Date }).toDate();
    } catch {
      return null;
    }
  }
  if (
    typeof val === 'object' &&
    val !== null &&
    'seconds' in val &&
    typeof (val as { seconds: unknown }).seconds === 'number'
  ) {
    return new Date((val as { seconds: number }).seconds * 1000);
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

async function handleGet(request: Request | NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const db = getAdminDb();
    const now = new Date();
    let companiesPurged = 0;
    let usersPurged = 0;

    const companiesSnap = await db.collection('Companies').where('status', '==', 'DELETED').get();
    let targetCompanyDoc: FirebaseFirestore.DocumentSnapshot | null = null;

    for (const doc of companiesSnap.docs) {
      const data = doc.data() || {};
      if (data.status === 'PURGED') continue;
      if (isDue(data.purge_after, now)) {
        targetCompanyDoc = doc;
        break;
      }
    }

    if (targetCompanyDoc) {
      const companyRef = targetCompanyDoc.ref;
      const companyData = targetCompanyDoc.data() || {};
      const companyId = targetCompanyDoc.id;

      const subcollections = await companyRef.listCollections();
      const subNames = subcollections.map((c) => c.id);
      const toDeleteNames = subcollectionsToDelete(subNames);

      for (const subRef of subcollections) {
        if (toDeleteNames.includes(subRef.id)) {
          await db.recursiveDelete(subRef);
        }
      }

      await db.collection('WebhookConfigs').doc(companyId).delete();
      const keysSnap = await db.collection('PublicApiKeys').where('company_code', '==', companyId).get();
      for (const keyDoc of keysSnap.docs) {
        await keyDoc.ref.delete();
      }

      await purgePortalForCompany(db, getAuth(getAdminApp()), companyId);

      const purgedCompanyData = {
        ...tombstone(companyData, COMPANY_TOMBSTONE_FIELDS),
        status: 'PURGED',
        purged_at: now,
        retained: [...RETAINED_COMPANY_SUBCOLLECTIONS],
      };
      await companyRef.set(purgedCompanyData);
      companiesPurged = 1;

      try {
        await logWORMEvent({
          company_code: companyId,
          operator_uid: 'system',
          actionType: 'DELETE',
          targetModule: 'COMPANY_PURGED',
          targetId: companyId,
          reason: 'COMPANY_PURGED',
          changesAfter: { deleted_collections: toDeleteNames },
        });
      } catch (auditErr) {
        console.error('[company-purge] WORM audit log failed:', auditErr);
      }
    }

    const usersSnap = await db.collection('Users').where('status', '==', 'WITHDRAWN').limit(500).get();

    for (const userDoc of usersSnap.docs) {
      const uData = userDoc.data() || {};
      if (uData.status === 'PURGED') continue;

      const withdrawnDate = parseDateValue(uData.withdrawn_at);
      if (!withdrawnDate) continue;

      const userPurgeDue = purgeAfterFrom(withdrawnDate);
      if (!isDue(userPurgeDue, now)) continue;

      const purgedUserData = {
        ...tombstone(uData, USER_TOMBSTONE_FIELDS),
        status: 'PURGED',
        purged_at: now,
      };
      await userDoc.ref.set(purgedUserData);
      usersPurged++;
    }

    let demoCompaniesPurged = 0;
    try {
      const demoResult = await purgeExpiredDemoCompanies(db, now);
      demoCompaniesPurged = demoResult.count;
    } catch (demoErr) {
      console.error('[company-purge] Demo purge failed:', demoErr);
    }

    return NextResponse.json({ success: true, companiesPurged, usersPurged, demoCompaniesPurged });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export const GET = withCronRun('company-purge', handleGet);
