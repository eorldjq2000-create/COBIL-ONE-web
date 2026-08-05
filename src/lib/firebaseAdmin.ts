import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getAuth } from 'firebase-admin/auth';

let adminDb: any;
let adminMessaging: any;
let adminAuth: any;

if (!getApps().length) {
  try {
    let serviceAccount;
    const pkString = process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.FIREBASE_PRIVATE_KEY;
    if (pkString) {
      if (pkString.startsWith('{')) {
        serviceAccount = JSON.parse(pkString);
      } else {
        const cleanPk = pkString.trim().replace(/^"|"$/g, '').replace(/\\n/g, '\n');
        serviceAccount = {
          projectId: process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
          privateKey: cleanPk,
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
  adminMessaging = getMessaging();
  adminAuth = getAuth();
} catch (e: any) {
  console.error('Firebase services init error:', e.message);
}

export { adminDb, adminMessaging, adminAuth, adminDb as db, adminAuth as auth };
