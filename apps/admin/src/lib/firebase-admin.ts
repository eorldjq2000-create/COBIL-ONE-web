import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

export function getAdminApp() {
  if (getApps().length > 0) {
    return getApp();
  }

  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (!privateKey || privateKey.includes('YOUR-PRIVATE-KEY')) {
    throw new Error('[FIREBASE_ADMIN_ERROR] FIREBASE_PRIVATE_KEY is not configured in environment variables.');
  }

  try {
    return initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: privateKey.replace(/\\n/g, '\n'),
      }),
    });
  } catch (error) {
    console.error('Firebase Admin initialization error:', error);
    throw new Error(`[FIREBASE_ADMIN_ERROR] Failed to initialize Firebase Admin SDK: ${error instanceof Error ? error.message : String(error)}`);
  }
}

let _adminDb: ReturnType<typeof getFirestore> | null = null;

export function getAdminDb() {
  if (!_adminDb) {
    _adminDb = getFirestore(getAdminApp());
  }
  return _adminDb;
}

export const adminDb = new Proxy({} as ReturnType<typeof getFirestore>, {
  get(target, prop) {
    const db = getAdminDb();
    const val = (db as any)[prop];
    if (typeof val === 'function') {
      return val.bind(db);
    }
    return val;
  },
});
