import { NextRequest } from 'next/server';
import { adminAuth, adminDb } from './firebase-admin';

export async function verifyAdmin(request: NextRequest) {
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
    if (userData?.role !== 'admin') {
      return { error: 'Forbidden: Admin access required', status: 403 };
    }

    return { uid, userData, status: 200 };
  } catch (error) {
    console.error('Admin verification error:', error);
    return { error: 'Invalid token or server error', status: 401 };
  }
}
