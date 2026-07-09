import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

export let adminInitError: string | null = null;

export function getAdminApp() {
  if (getApps().length > 0) {
    return getApp();
  }

  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (!privateKey || privateKey.includes('YOUR-PRIVATE-KEY')) {
    adminInitError = 'FIREBASE_PRIVATE_KEY is missing or invalid';
    // 빌드 타임 에러 방지를 위한 더미 앱 초기화 (실행 시에는 API 로직에서 에러 발생)
    return initializeApp({ projectId: 'demo-project' });
  }

  try {
    return initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: privateKey.replace(/\\n/g, '\n'),
      }),
    });
  } catch (error: any) {
    console.error('Firebase Admin initialization error (using dummy app instead):', error);
    adminInitError = `Firebase Init Error: ${error.message}`;
    return initializeApp({ projectId: 'demo-project' });
  }
}

export const adminApp = getAdminApp();
export const getAdminDb = () => getFirestore(adminApp);
export const getAdminAuth = () => getAuth(adminApp);
