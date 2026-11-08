import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app';
import type { App } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import type { Storage } from 'firebase-admin/storage';

export function getAdminApp() {
  if (getApps().length > 0) {
    return getApp();
  }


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
      // 2. 표준 \n 및 감싸진 큰따옴표 제거 파싱
      privateKey = rawPrivateKey.replace(/\\n/g, "\n").replace(/^"(.*)"$/, "$1");
    }
  }

  // 진단 및 가드: 환경변수 누락 사유 명시 및 예외 발생
  if (!privateKey || privateKey.includes('YOUR-PRIVATE-KEY')) {
    throw new Error('[FIREBASE_ADMIN_FATAL] FIREBASE_PRIVATE_KEY 환경변수가 누락되었거나 기본값입니다.');
  }

  if (!clientEmail) {
    throw new Error('[FIREBASE_ADMIN_FATAL] FIREBASE_CLIENT_EMAIL 환경변수가 누락되었습니다.');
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
  } catch (error: any) {
    console.error('[FIREBASE_ADMIN_FATAL] Firebase Admin 초기화 실패:', error);
    throw new Error(`[FIREBASE_ADMIN_FATAL] Firebase Admin 초기화 오류: ${error?.message || error}`);
  }
}

function createLazyProxy<T extends object>(initializer: () => T): T {
  let target: T | null = null;
  const getTarget = () => {
    if (!target) {
      target = initializer();
    }
    return target;
  };

  return new Proxy({} as T, {
    get(_dummy, prop, receiver) {
      const real = getTarget();
      const val = Reflect.get(real, prop, receiver);
      if (typeof val === 'function') {
        return val.bind(real);
      }
      return val;
    },
    set(_dummy, prop, value, receiver) {
      return Reflect.set(getTarget(), prop, value, receiver);
    },
    has(_dummy, prop) {
      return Reflect.has(getTarget(), prop);
    },
    getPrototypeOf() {
      return Reflect.getPrototypeOf(getTarget());
    },
    getOwnPropertyDescriptor(_dummy, prop) {
      return Reflect.getOwnPropertyDescriptor(getTarget(), prop);
    },
    ownKeys() {
      return Reflect.ownKeys(getTarget());
    },
  });
}

export const adminApp = createLazyProxy<App>(() => getAdminApp());
export const isDummyAdmin = false;

export const getAdminDb = () => getFirestore(getAdminApp());
export const adminDb = createLazyProxy<Firestore>(() => getAdminDb());
export const adminStorage = createLazyProxy<Storage>(() => getStorage(getAdminApp()));

export function getBackupBucket() {
  const bucketName = process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!bucketName) {
    throw new Error('[FIREBASE_STORAGE_FATAL] FIREBASE_STORAGE_BUCKET 또는 NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET 환경변수가 누락되었습니다.');
  }
  return adminStorage.bucket(bucketName);
}


