import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';

let adminDb: any;
let adminAuth: any;
let adminMessaging: any;

if (!getApps().length) {
  try {
    let serviceAccount;
    const pkString = process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.FIREBASE_PRIVATE_KEY;
    if (pkString) {
      if (pkString.startsWith('{')) {
        serviceAccount = JSON.parse(pkString);
      } else {
        serviceAccount = {
          projectId: process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
          privateKey: pkString.replace(/\\n/g, '\n'),
        };
      }
      initializeApp({ credential: cert(serviceAccount) });
    } else {
      initializeApp(); // Fallback to ADC
    }
  } catch (error: any) {
    console.error('Firebase Admin Initialization Error:', error.message);
  }
}

try {
  adminDb = getFirestore();
  adminAuth = getAuth();
  adminMessaging = getMessaging();
} catch (e: any) {
  console.error('Firebase services init error:', e.message);
}

export { adminDb, adminAuth, adminMessaging };
