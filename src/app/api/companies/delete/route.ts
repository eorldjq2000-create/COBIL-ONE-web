import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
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
    // 1. 회사 문서를 DELETED로 표시
    await db.collection('Companies').doc(company_code).update({
      status: 'DELETED',
      deleted_at: new Date()
    });

    const bulkWriter = db.bulkWriter();

    // 2. 백그라운드 삭제 작업 등록
    Promise.resolve().then(async () => {
      try {
        // 소속 직원 전체 개인 모드로 강등
        const usersSnap = await db.collection('Users').where('company_code', '==', company_code).get();
        usersSnap.docs.forEach(userDoc => {
          bulkWriter.update(userDoc.ref, {
            company_code: null,
            company_name: null,
            role: 'personal',
            // eslint-disable-next-line no-restricted-syntax -- Users 문서의 기존 planType 필드(클라이언트 및 AuthContext에서 읽음)
            planType: 'PERSONAL',
            permission_level: 0
          });
        });

        // Companies/{company_code} 이하의 모든 하위 컬렉션 O(N) 병렬 삭제
        const companyRef = db.collection('Companies').doc(company_code);
        await db.recursiveDelete(companyRef, bulkWriter);

        await bulkWriter.close();
        console.log(`[BACKGROUND TASK] Company ${company_code} deleted successfully.`);
      } catch (error) {
        console.error(`[BACKGROUND TASK] Error deleting company ${company_code}:`, error);
      }
    });

    return NextResponse.json({ success: true, message: '폐업 처리가 시작되었습니다. 백그라운드에서 모든 데이터가 영구 삭제됩니다.' });

  } catch (error: any) {
    return apiError(error);
  }
}
