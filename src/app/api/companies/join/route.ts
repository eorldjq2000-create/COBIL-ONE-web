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
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }
    
    const uid = decodedToken.uid;
    const body = await req.json();
    const { companyCode } = body;

    if (!companyCode || typeof companyCode !== 'string') {
      return NextResponse.json({ error: '유효하지 않은 회사 코드입니다.' }, { status: 400 });
    }

    const cleanCompanyCode = companyCode.trim().toUpperCase();

    // 1. Verify company exists
    const companyRef = getAdminDb().collection('Companies').doc(cleanCompanyCode);
    const companySnap = await companyRef.get();

    if (!companySnap.exists) {
      return NextResponse.json({ error: '유효하지 않은 회사 코드입니다.' }, { status: 404 });
    }

    const companyData = companySnap.data();

    // 2. Update user document (Server-side bypasses firestore.rules)
    const userRef = getAdminDb().collection('Users').doc(uid);
    const userSnap = await userRef.get();
    
    const now = new Date();
    
    // We assume the user doc already exists from signup, but we merge just in case
    await userRef.set({
      uid: uid,
      email: decodedToken.email || userSnap.data()?.email,
      company_code: cleanCompanyCode,
      company_name: companyData?.company_name || null,
      role: 'staff',
      joined_at: now,
      user_name: userSnap.data()?.user_name || decodedToken.name || decodedToken.email?.split('@')[0] || '직원',
      permission_level: 1,
      planType: companyData?.planType || 'COMPANY_5'
    }, { merge: true });

    return NextResponse.json({ success: true, companyName: companyData?.company_name });
  } catch (error: any) {
    console.error('Join company error:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
