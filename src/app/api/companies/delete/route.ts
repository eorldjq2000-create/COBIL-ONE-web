import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { purgeAfterFrom } from '@/lib/retention/purgePolicy';
import { verifyUser } from '@/lib/api-auth';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const myData = auth.userData;

    // 대표(master)만 폐업 가능
    if (myData.role !== 'master') {
      return NextResponse.json({ error: '대표만 회사를 폐업할 수 있습니다.' }, { status: 403 });
    }

    const company_code = myData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '소속 회사가 없습니다.' }, { status: 400 });
    }

    const db = getAdminDb();
    const now = new Date();
    const purgeAfter = purgeAfterFrom(now);

    // 1. 회사 문서를 DELETED 및 purge_after로 표시
    // cron/company-purge 가 파기(유예 90일)
    await db.collection('Companies').doc(company_code).update({
      status: 'DELETED',
      deleted_at: now,
      purge_after: purgeAfter
    });

    // 2. 소속 직원 전체 개인 모드로 즉시 전환 (await, 500개 단위 batch 분할)
    const usersSnap = await db.collection('Users').where('company_code', '==', company_code).get();
    const userDocs = usersSnap.docs;
    const CHUNK_SIZE = 500;
    for (let i = 0; i < userDocs.length; i += CHUNK_SIZE) {
      const batch = db.batch();
      const chunk = userDocs.slice(i, i + CHUNK_SIZE);
      chunk.forEach(userDoc => {
        batch.update(userDoc.ref, {
          company_code: null,
          company_name: null,
          role: 'personal',
          // eslint-disable-next-line no-restricted-syntax -- Users 문서의 기존 planType 필드(클라이언트 및 AuthContext에서 읽음)
          planType: 'PERSONAL',
          permission_level: 1,
          rank: '사원',
          custom_permissions: {},
          moduleAccess: {},
          dept_ids: [],
          branch: null,
          branch_id: null
        });
      });
      await batch.commit();
    }

    return NextResponse.json({ success: true, message: '폐업 처리되었습니다. 30일 동안 데이터가 보존되며 이후 영구 삭제됩니다.' });

  } catch (error: any) {
    return apiError(error);
  }
}
