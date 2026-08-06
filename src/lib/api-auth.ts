import { NextRequest } from 'next/server';
import { getAdminDb } from './firebase-admin';
import { verifyFirebaseIdToken } from './verify-firebase-token';

export async function verifyUser(request: NextRequest) {
  try {
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) {
      return { error: 'Vercel 환경 변수에 FIREBASE_PROJECT_ID가 없습니다.', status: 401 };
    }
    
    let token: string | undefined;
    const authHeader = request.headers.get('Authorization');
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.split('Bearer ')[1];
    } else {
      token = request.cookies?.get('session_token')?.value;
    }

    if (!token) {
      return { error: 'Unauthorized: Session token missing', status: 401 };
    }
    const decodedToken = await verifyFirebaseIdToken(token, projectId);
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
