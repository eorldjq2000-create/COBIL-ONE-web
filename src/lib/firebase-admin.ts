import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

export function getAdminApp() {
  if (getApps().length > 0) {
    return getApp();
  }

  const dummyCredential = {
    getAccessToken: () => Promise.resolve({ access_token: 'fake-token', expires_in: 3600 })
  };

  const pkString = process.env.FIREBASE_PRIVATE_KEY;
  if (!pkString || pkString.includes('YOUR-PRIVATE-KEY')) {
    console.warn('FIREBASE_PRIVATE_KEY is missing or invalid. Initializing dummy app.');
    return initializeApp({ 
      projectId: 'demo-project',
      credential: dummyCredential
    });
  }

  try {
    let serviceAccount;
    if (pkString.startsWith('{')) {
      serviceAccount = JSON.parse(pkString);
    } else {
      const formattedKey = pkString.replace(/\\n/g, '\n').replace(/^"(.*)"$/, '$1');
      serviceAccount = {
        projectId: process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: formattedKey,
      };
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
