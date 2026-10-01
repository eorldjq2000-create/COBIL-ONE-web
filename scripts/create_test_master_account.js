/**
 * 최고 관리자 (Master) 테스트 계정 생성 및 Firestore 권한 세팅 스크립트
 * 이메일: cobil@cobil.com
 * 비밀번호: TEST_MASTER_PASSWORD 환경변수
 * 역할: master (전사 최고 관리자)
 */
const { getAdminDb, getAdminAuth } = require('../src/lib/firebase-admin');

async function createMasterAccount() {
  const email = "cobil@cobil.com";
  const password = process.env.TEST_MASTER_PASSWORD;
  if (!password) {
    console.error('TEST_MASTER_PASSWORD 환경변수가 필요합니다');
    process.exit(1);
  }
  const role = "master";
  const company_code = "COBIL_CORP";
  const userName = "최고관리자";

  console.log(`🚀 최고 관리자 계정 생성 시작: ${email}`);

  try {
    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();

    let userRecord;
    try {
      userRecord = await adminAuth.getUserByEmail(email);
      console.log(`ℹ️ 기존 사용자 발견 (UID: ${userRecord.uid}), 비밀번호 업데이트...`);
      await adminAuth.updateUser(userRecord.uid, {
        password: password,
        displayName: userName
      });
    } catch (e) {
      console.log(`✨ 신규 사용자 생성 진행...`);
      userRecord = await adminAuth.createUser({
        email: email,
        password: password,
        displayName: userName,
        emailVerified: true
      });
    }

    const uid = userRecord.uid;

    // Custom User Claims 설정 (Firebase Auth Token에 role=master 주입)
    await adminAuth.setCustomUserClaims(uid, {
      role: role,
      company_code: company_code
    });

    // Firestore AppUsers 및 Users 문서 갱신
    const userData = {
      uid: uid,
      email: email,
      user_name: userName,
      role: role,
      company_code: company_code,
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
      adminDb.collection("AppUsers").doc(uid).set(userData, { merge: true }),
      adminDb.collection("Users").doc(uid).set(userData, { merge: true }),
      adminDb.collection("Companies").doc(company_code).set({
        company_code: company_code,
        company_name: "코빌원 본사",
        master_uid: uid,
        plan_type: "PRO_BUSINESS",
        max_staff_limit: 50,
        ai_token_balance: 10000
      }, { merge: true })
    ]);

    console.log(`✅ [성공] 최고 관리자 계정이 성공적으로 생성/업데이트되었습니다!`);
    console.log(`📧 이메일: ${email}`);
    console.log(`🔑 비밀번호: ${password}`);
    console.log(`👑 역할 (Role): ${role} (전사 최고 권한)`);
  } catch (err) {
    console.error("❌ 계정 생성 에러:", err);
  }
}

createMasterAccount();
