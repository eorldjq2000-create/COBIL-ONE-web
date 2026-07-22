import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export async function GET() {
  const email = "cobil@cobil.com";
  const password = "123456789!";
  const role = "master";
  const companyCode = "COBIL_CORP";
  const userName = "최고관리자";

  try {
    let app;
    if (!getApps().length) {
      app = initializeApp();
    } else {
      app = getApp();
    }
    const adminAuth = getAuth(app);
    const adminDb = getAdminDb();

    let userRecord;
    try {
      userRecord = await adminAuth.getUserByEmail(email);
      await adminAuth.updateUser(userRecord.uid, {
        password: password,
        displayName: userName
      });
    } catch (e) {
      userRecord = await adminAuth.createUser({
        email: email,
        password: password,
        displayName: userName,
        emailVerified: true
      });
    }

    const uid = userRecord.uid;

    await adminAuth.setCustomUserClaims(uid, {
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
      adminDb.collection("AppUsers").doc(uid).set(userData, { merge: true }),
      adminDb.collection("Users").doc(uid).set(userData, { merge: true }),
      adminDb.collection("Companies").doc(companyCode).set({
        company_code: companyCode,
        company_name: "코빌원 본사",
        master_uid: uid,
        plan_type: "PRO_BUSINESS",
        max_staff_limit: 50,
        ai_token_balance: 10000
      }, { merge: true })
    ]);

    return NextResponse.json({
      success: true,
      message: "최고 관리자 계정이 성공적으로 생성되었습니다.",
      email: email,
      password: password,
      role: role
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
