import { NextRequest, NextResponse, unstable_after as after } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const token = authHeader.split('Bearer ')[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '';

    let decoded;
    try {
      decoded = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const db = getAdminDb();
    const myDoc = await db.collection('Users').doc(decoded.uid).get();
    if (!myDoc.exists) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    const myData = myDoc.data()!;

    // 대표(master)만 폐업 가능
    if (myData.role !== 'master') {
      return NextResponse.json({ error: '대표만 회사를 폐업할 수 있습니다.' }, { status: 403 });
    }

    const companyCode = myData.company_code;
    if (!companyCode) {
      return NextResponse.json({ error: '소속 회사가 없습니다.' }, { status: 400 });
    }

    // 1. 회사 문서를 DELETED로 표시
    await db.collection('Companies').doc(companyCode).update({
      status: 'DELETED',
      deleted_at: new Date()
    });

    const bulkWriter = db.bulkWriter();

    // 2. 백그라운드 삭제 작업 등록 (Vercel 함수 종료 후에도 실행 보장)
    after(async () => {
      try {
        // 소속 직원 전체 개인 모드로 강등
        const usersSnap = await db.collection('Users').where('company_code', '==', companyCode).get();
        usersSnap.docs.forEach(userDoc => {
          bulkWriter.update(userDoc.ref, {
            company_code: null,
            company_name: null,
            role: 'personal',
            planType: 'PERSONAL',
            permission_level: 0
          });
        });

        // Companies/{companyCode} 이하의 모든 하위 컬렉션 O(N) 병렬 삭제
        const companyRef = db.collection('Companies').doc(companyCode);
        await db.recursiveDelete(companyRef, bulkWriter);

        await bulkWriter.close();
        console.log(`[BACKGROUND TASK] Company ${companyCode} deleted successfully.`);
      } catch (error) {
        console.error(`[BACKGROUND TASK] Error deleting company ${companyCode}:`, error);
      }
    });

    return NextResponse.json({ success: true, message: '폐업 처리가 시작되었습니다. 백그라운드에서 모든 데이터가 영구 삭제됩니다.' });

  } catch (error: any) {
    console.error('company delete error:', error);
    return NextResponse.json({ error: error.message || '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
