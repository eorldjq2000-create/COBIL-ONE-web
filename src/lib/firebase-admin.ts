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
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  let privateKey: string | undefined = undefined;

  if (rawPrivateKey) {
    // 1. Base64 디코딩 지원 (Vercel 개행문자 손상 방지용)
    if (!rawPrivateKey.includes('BEGIN PRIVATE KEY') && rawPrivateKey.length > 20) {
      try {
        const decoded = Buffer.from(rawPrivateKey, 'base64').toString('utf8');
        if (decoded.includes('BEGIN PRIVATE KEY')) {
          privateKey = decoded;
        }
      } catch (e) {
        // Fallthrough
      }
    }

    if (!privateKey) {
      // 2. 표준 \\n 및 감싸진 큰따옴표 제거 파싱
      privateKey = rawPrivateKey.replace(/\\n/g, "\n").replace(/^"(.*)"$/, "$1");
    }
  }

  // 진단 및 가드: 환경변수 누락 사유 명시 로그
  if (!privateKey || privateKey.includes('YOUR-PRIVATE-KEY')) {
    console.warn('[FIREBASE_ADMIN_WARN] FIREBASE_PRIVATE_KEY 환경변수가 없거나 기본값입니다. Dummy App으로 초기화합니다.');
    return initializeApp({
      projectId: projectId || 'demo-project',
      credential: dummyCredential
    });
  }

  if (!clientEmail) {
    console.warn('[FIREBASE_ADMIN_WARN] FIREBASE_CLIENT_EMAIL 환경변수가 누락되었습니다. Dummy App으로 초기화합니다.');
    return initializeApp({
      projectId: projectId || 'demo-project',
      credential: dummyCredential
    });
  }

  try {
    let serviceAccount;
    if (privateKey.startsWith('{')) {
      serviceAccount = JSON.parse(privateKey);
    } else {
      serviceAccount = {
        projectId: projectId,
        clientEmail: clientEmail,
        privateKey: privateKey,
      };
    }

    return initializeApp({
      credential: cert(serviceAccount),
    });
  } catch (error) {
    console.error('[FIREBASE_ADMIN_FATAL] Firebase Admin 초기화 실패:', error);
    return initializeApp({
      projectId: projectId || 'demo-project',
      credential: dummyCredential
    });
  }
}

export const adminApp = getAdminApp();
export const isDummyAdmin = adminApp.options.projectId === 'demo-project';

export const getAdminDb = () => getFirestore(adminApp);
export const adminDb = getFirestore(adminApp);
export const adminStorage = getStorage(adminApp);
