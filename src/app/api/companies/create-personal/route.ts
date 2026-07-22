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
    const now = new Date();

    const companyRef = getAdminDb().collection('Companies').doc(uid);
    const companySnap = await companyRef.get();
    
    const trialEndsAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();
    
    if (!companySnap.exists) {
      await companyRef.set({
        company_code: uid,
        company_name: "개인용 창고",
        master_uid: uid,
        planType: "TRIAL",
        subscriptionStatus: "TRIAL",
        trial_ends_at: trialEndsAt,
        maxStaff: 50,
        maxLists: 50,
        created_at: now
      });
    }

    const userRef = getAdminDb().collection('Users').doc(uid);
    const userSnap = await userRef.get();

    await userRef.set({
      uid: uid,
      email: decodedToken.email || userSnap.data()?.email,
      company_code: uid,
      company_name: "개인용 창고",
      role: "personal",
      planType: "TRIAL",
      permission_level: 99,
      rank: "대표",
      user_name: userSnap.data()?.user_name || decodedToken.name || decodedToken.email?.split('@')[0] || "사용자",
      subscriptionStatus: "TRIAL",
      trial_ends_at: trialEndsAt,
      maxStaff: 50,
      maxLists: 50,
      joined_at: now
    }, { merge: true });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Create personal workspace error:', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
