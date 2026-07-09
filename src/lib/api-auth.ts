import { NextRequest } from 'next/server';
import { getAdminDb, getAdminAuth } from './firebase-admin';

export async function verifyUser(request: NextRequest) {
  try {
    const pk = process.env.FIREBASE_PRIVATE_KEY;
    if (!pk || pk.includes('YOUR-PRIVATE-KEY')) {
      return { error: 'Vercel 환경 변수에 FIREBASE_PRIVATE_KEY가 없거나 올바르지 않습니다.', status: 401 };
    }
    const pid = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!pid) {
      return { error: 'Vercel 환경 변수에 FIREBASE_PROJECT_ID가 없습니다.', status: 401 };
    }
    if (!process.env.FIREBASE_CLIENT_EMAIL) {
      return { error: 'Vercel 환경 변수에 FIREBASE_CLIENT_EMAIL이 없습니다.', status: 401 };
    }
    
    const authHeader = request.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return { error: 'Unauthorized', status: 401 };
    }

    const token = authHeader.split('Bearer ')[1];
    const decodedToken = await getAdminAuth().verifyIdToken(token);
    const uid = decodedToken.uid;

    const userDoc = await getAdminDb().collection('Users').doc(uid).get();
    if (!userDoc.exists) {
      return { error: 'User not found', status: 404 };
    }

    const userData = userDoc.data();

    return { uid, userData, status: 200 };
  } catch (error: any) {
    console.error('User verification error:', error);
    return { error: `Firebase 인증 에러: ${error.message || '알 수 없는 서버 에러'}`, status: 401 };
  }
}
