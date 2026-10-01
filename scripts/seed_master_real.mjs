import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

async function seedReal() {
  console.log("🚀 Real Firebase Admin Seeding Start...");

  const privateKey = process.env.FIREBASE_PRIVATE_KEY 
    ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
    : undefined;

  const serviceAccount = {
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "my-db-e82f3",
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: privateKey
  };

  let app;
  if (!getApps().length) {
    app = initializeApp({
      credential: cert(serviceAccount)
    });
  } else {
    app = getApp();
  }

  const auth = getAuth(app);
  const db = getFirestore(app);

  const email = "cobil@cobil.com";
  const password = process.env.TEST_MASTER_PASSWORD;
  if (!password) {
    console.error('TEST_MASTER_PASSWORD 환경변수가 필요합니다');
    process.exit(1);
  }
  const role = "master";
  const companyCode = "COBIL_CORP";
  const userName = "최고관리자";

  let userRecord;
  try {
    userRecord = await auth.getUserByEmail(email);
    console.log(`ℹ️ 기존 사용자 발견 (UID: ${userRecord.uid}), 비밀번호 및 권한 업데이트...`);
    await auth.updateUser(userRecord.uid, {
      password: password,
      displayName: userName
    });
  } catch (e) {
    console.log(`✨ 신규 사용자 Firebase Auth에 생성 진행...`);
    userRecord = await auth.createUser({
      email: email,
      password: password,
      displayName: userName,
      emailVerified: true
    });
  }

  const uid = userRecord.uid;

  await auth.setCustomUserClaims(uid, {
    role: role,
    companyCode: companyCode
  });

  const userData = {
    uid: uid,
    email: email,
    user_name: userName,
    role: role,
    company_code: companyCode,
    rank: "대표이사",
    branch: "본사",
    is_approved: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    custom_permissions: {
      canViewHR: true,
      canViewFinance: true,
      canViewSCM: true,
      canManageSystem: true
    }
  };

  await Promise.all([
    db.collection("AppUsers").doc(uid).set(userData, { merge: true }),
    db.collection("Users").doc(uid).set(userData, { merge: true }),
    db.collection("Companies").doc(companyCode).set({
      company_code: companyCode,
      company_name: "코빌원 본사",
      master_uid: uid,
      plan_type: "PRO_BUSINESS",
      max_staff_limit: 50,
      ai_token_balance: 10000
    }, { merge: true })
  ]);

  console.log("==========================================");
  console.log("🎉 [100% 성공] cobil@cobil.com 최고 관리자 계정이 Firebase Auth 및 Firestore DB에 완전 등록되었습니다!");
  console.log("📧 이메일: cobil@cobil.com");
  console.log(`🔑 비밀번호: ${password}`);
  console.log("👑 권한: master (전사 최고 관리자)");
  console.log("==========================================");
}

seedReal().catch(console.error);
