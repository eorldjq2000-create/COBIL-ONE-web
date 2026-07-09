import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

export function getAdminApp() {
  if (getApps().length > 0) {
    return getApp();
  }

  const pkString = process.env.FIREBASE_PRIVATE_KEY;
  if (!pkString || pkString.includes('YOUR-PRIVATE-KEY')) {
    // Return a dummy app safely by providing a dummy credential
    console.warn('FIREBASE_PRIVATE_KEY is missing or invalid. Initializing dummy app.');
    return initializeApp({ 
      projectId: 'demo-project',
      credential: cert({
        projectId: 'demo-project',
        clientEmail: 'demo@demo.com',
        privateKey: '-----BEGIN PRIVATE KEY-----\\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC9...\\n-----END PRIVATE KEY-----'
      })
    });
  }

  try {
    // The user's Vercel env var is actually a full JSON string!
    let serviceAccount;
    if (pkString.startsWith('{')) {
      serviceAccount = JSON.parse(pkString);
    } else {
      serviceAccount = {
        projectId: process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: pkString.replace(/\\n/g, '\n'),
      };
    }

    return initializeApp({
      credential: cert(serviceAccount),
    });
  } catch (error) {
    console.error('Fatal Firebase Admin initialization error:', error);
    // Safe dummy fallback to prevent module crash
    return initializeApp({ 
      projectId: 'demo-project',
      credential: cert({
        projectId: 'demo-project',
        clientEmail: 'demo@demo.com',
        privateKey: '-----BEGIN PRIVATE KEY-----\\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC9...\\n-----END PRIVATE KEY-----'
      })
    });
  }
}

export const adminApp = getAdminApp();
export const getAdminDb = () => getFirestore(adminApp);
export const getAdminAuth = () => getAuth(adminApp);
