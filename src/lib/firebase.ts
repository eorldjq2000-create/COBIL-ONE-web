import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getFirestore, enableMultiTabIndexedDbPersistence, connectFirestoreEmulator, type Firestore } from "firebase/firestore";
import { getAuth, connectAuthEmulator, type Auth } from "firebase/auth";
import { getStorage, connectStorageEmulator, type FirebaseStorage } from "firebase/storage";

export function shouldConnectEmulators(
  env: { NEXT_PUBLIC_USE_EMULATORS?: string; NODE_ENV?: string },
  hostname?: string | null
): boolean {
  if (env.NEXT_PUBLIC_USE_EMULATORS !== '1') return false;
  if (env.NODE_ENV === 'production') return false;
  return hostname === '127.0.0.1' || hostname === 'localhost';
}

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || (process.env.NEXT_PUBLIC_USE_EMULATORS === '1' ? 'fake-emulator-key' : undefined),
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || (process.env.NEXT_PUBLIC_USE_EMULATORS === '1' ? 'demo-cobil-e2e' : undefined),
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

let app = undefined as unknown as FirebaseApp;
let db = undefined as unknown as Firestore;
let auth = undefined as unknown as Auth;
let storage = undefined as unknown as FirebaseStorage;
let emulatorsConnected = false;

if (firebaseConfig.apiKey) {
  app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
  db = getFirestore(app);
  auth = getAuth(app);
  storage = getStorage(app);

  if (typeof window !== "undefined") {
    const envConfig = {
      NEXT_PUBLIC_USE_EMULATORS: process.env.NEXT_PUBLIC_USE_EMULATORS,
      NODE_ENV: process.env.NODE_ENV,
    };
    if (!emulatorsConnected && shouldConnectEmulators(envConfig, window.location.hostname)) {
      emulatorsConnected = true;
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectFirestoreEmulator(db, '127.0.0.1', 8080);
      connectStorageEmulator(storage, '127.0.0.1', 9199);
    }

    enableMultiTabIndexedDbPersistence(db).catch((err) => {
      if (err.code === 'failed-precondition') {
        console.warn("다중 탭 문제로 오프라인 모드를 활성화할 수 없습니다.");
      } else if (err.code === 'unimplemented') {
        console.warn("현재 브라우저는 오프라인 모드를 지원하지 않습니다.");
      }
    });
  }
}

export { app, db, auth, storage };
