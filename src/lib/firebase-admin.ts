import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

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

  try {
    let serviceAccount;
    if (privateKey.startsWith('{')) {
      serviceAccount = JSON.parse(privateKey);
    } else {
      serviceAccount = {
        projectId: process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: privateKey,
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

export const adminApp = getAdminApp();
export const isDummyAdmin = adminApp.options.projectId === 'demo-project';

export const getAdminDb = () => getFirestore(adminApp);
export const adminDb = getFirestore(adminApp);
export const adminStorage = getStorage(adminApp);


