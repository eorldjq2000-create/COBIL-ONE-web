import { NextRequest } from 'next/server';
import { getAdminDb, getAdminAuth, adminInitError } from './firebase-admin';

export async function verifyUser(request: NextRequest) {
  try {
    const authHeader = request.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return { error: 'Unauthorized', status: 401 };
    }

    const token = authHeader.split('Bearer ')[1];
    const decodedToken = await adminAuth.verifyIdToken(token);
    const uid = decodedToken.uid;

    const userDoc = await adminDb.collection('Users').doc(uid).get();
    if (!userDoc.exists) {
      return { error: 'User not found', status: 404 };
    }

    const userData = userDoc.data();

    return { uid, userData, status: 200 };
  } catch (error: any) {
    console.error('User verification error:', error);
    if (adminInitError) {
      return { error: `서버 초기화 에러: ${adminInitError}`, status: 401 };
    }
    return { error: `인증 오류: ${error.message || '서버 에러'}`, status: 401 };
  }
}
