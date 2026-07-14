import { NextRequest, NextResponse } from 'next/server';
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

    // 2. 소속 직원 전체 개인 모드로 강등 (Admin SDK batch)
    const usersSnap = await db.collection('Users').where('company_code', '==', companyCode).get();
    
    // Admin SDK는 batch 500개 제한
    const chunks = [];
    const allDocs = usersSnap.docs;
    for (let i = 0; i < allDocs.length; i += 450) {
      chunks.push(allDocs.slice(i, i + 450));
    }

    for (const chunk of chunks) {
      const batch = db.batch();
      chunk.forEach(userDoc => {
        batch.update(userDoc.ref, {
          company_code: null,
          company_name: null,
          role: 'personal',
          planType: 'PERSONAL',
          permission_level: 0
        });
      });
      await batch.commit();
    }

    return NextResponse.json({ success: true });

  } catch (error: any) {
    console.error('company delete error:', error);
    return NextResponse.json({ error: error.message || '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
