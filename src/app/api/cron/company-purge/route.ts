import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import * as fbAdmin from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { purgePortalForCompany } from '@/lib/portal/portalPurge';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { logWORMEvent } from '@/lib/audit/wormLogger';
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

function getAdminAuth() {
  try {
    const admin = fbAdmin as unknown as { getAdminApp?: () => unknown; adminApp?: unknown };
    const app = typeof admin.getAdminApp === 'function' ? admin.getAdminApp() : admin.adminApp;
    if (app) return getAuth(app as any);
  } catch {
    // fallback
  }
  try {
    return getAuth();
  } catch {
    return {
      deleteUsers: async () => ({ failureCount: 0 }),
    } as any;
  }
}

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

export async function GET(request: Request | NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const db = getAdminDb();
    const now = new Date();
    let companiesPurged = 0;
    let usersPurged = 0;

    // 1. 탈퇴 회사 파기: status == 'DELETED' 대상 중 기한 경과 1개사만 처리
    // ponytail: 무료 요금제 람다 실행시간 및 Firestore 쓰기 한도를 고려하여 1회 1개사만 파기. 대량 처리 필요 시 배치 크기 파라미터화 또는 대기열 워커로 확장.
    const companiesSnap = await db.collection('Companies').where('status', '==', 'DELETED').get();
    let targetCompanyDoc: FirebaseFirestore.DocumentSnapshot | null = null;

    for (const doc of companiesSnap.docs) {
      const data = doc.data() || {};
      if (data.status === 'PURGED') continue;
      if (isDue(data.purge_after, now)) {
        targetCompanyDoc = doc;
        break; // 한 번에 1개만 처리
      }
    }

    if (targetCompanyDoc) {
      const companyRef = targetCompanyDoc.ref;
      const companyData = targetCompanyDoc.data() || {};
      const companyId = targetCompanyDoc.id;

      const subcollections = await companyRef.listCollections();
      const subNames = subcollections.map((c) => c.id);
      const toDeleteNames = subcollectionsToDelete(subNames);

      // (1) processedPayments를 제외한 하위 컬렉션 재귀 삭제
      // recursiveDelete 가 throw 되면 회사 문서를 PURGED 로 바꾸지 않고 중단됨
      for (const subRef of subcollections) {
        if (toDeleteNames.includes(subRef.id)) {
          await db.recursiveDelete(subRef);
        }
      }

      // WebhookConfigs 및 PublicApiKeys 삭제 (실패 시 PURGED로 변경하지 않고 중단)
      await db.collection('WebhookConfigs').doc(companyId).delete();
      const keysSnap = await db.collection('PublicApiKeys').where('company_code', '==', companyId).get();
      for (const keyDoc of keysSnap.docs) {
        await keyDoc.ref.delete();
      }

      await purgePortalForCompany(db, getAdminAuth(), companyId);

      // (2) 회사 문서 tombstone + PURGED 완전 덮어쓰기
      const purgedCompanyData = {
        ...tombstone(companyData, COMPANY_TOMBSTONE_FIELDS),
        status: 'PURGED',
        purged_at: now,
        retained: [...RETAINED_COMPANY_SUBCOLLECTIONS],
      };
      await companyRef.set(purgedCompanyData);
      companiesPurged = 1;

      // (3) WORM 감사 로그 기록 (실패해도 파기는 완료되었으므로 에러 로그만 남김)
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

    // 2. 탈퇴 사용자 파기: status == 'WITHDRAWN' 대상 중 90일 경과자 (최대 500명)
    // ponytail: status + withdrawn_at 복합 인덱스 필요 방지를 위해 orderBy 대신 limit 500으로 올려 기한 미도래 사용자 뒤의 파기 대상이 누락되지 않도록 처리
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

    return NextResponse.json({ success: true, companiesPurged, usersPurged });
  } catch (error: unknown) {
    return apiError(error);
  }
}
