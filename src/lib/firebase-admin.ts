import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

export function getAdminApp() {
  if (getApps().length > 0) {
    return getApp();
  }

  const dummyCredential = {
    getAccessToken: () => Promise.resolve({ access_token: 'fake-token', expires_in: 3600 })
  };

  const rawPrivateKey = process.env.FIREBASE_PRIVATE_KEY;
  const privateKey = rawPrivateKey
    ? rawPrivateKey.replace(/\\n/g, "\n").replace(/^"(.*)"$/, "$1")
    : undefined;

  if (!privateKey || privateKey.includes('YOUR-PRIVATE-KEY')) {
    console.warn('FIREBASE_PRIVATE_KEY is missing or invalid. Initializing dummy app.');
    return initializeApp({ 
      projectId: 'demo-project',
      credential: dummyCredential
    });
  }


    return initializeApp({
      credential: cert(serviceAccount),
    });
  } catch (error) {
    console.error('Fatal Firebase Admin initialization error:', error);
    return initializeApp({ 
      projectId: 'demo-project',
      credential: dummyCredential
    });
  }
}

import { getStorage } from 'firebase-admin/storage';

export const adminApp = getAdminApp();
export const getAdminDb = () => getFirestore(adminApp);
export const adminDb = getFirestore(adminApp);
export const adminStorage = getStorage(adminApp);
