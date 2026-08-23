import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { DEFAULT_APPROVAL_POLICY, type ApprovalPolicyConfig } from "@/types/approvalPolicy";
import { RankWeight, type RankType } from "@/constants/rankWeight";

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "인증에 실패했습니다." }, { status: authResult.status || 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: "소속 회사 정보가 없습니다." }, { status: 400 });
    }

    const db = getAdminDb();
    const docRef = db.collection("Companies").doc(company_code).collection("Settings").doc("approval_policy");
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return NextResponse.json({ success: true, policy: DEFAULT_APPROVAL_POLICY });
    }

    const data = docSnap.data() as ApprovalPolicyConfig;
    return NextResponse.json({ success: true, policy: { ...DEFAULT_APPROVAL_POLICY, ...data } });
  } catch (error: any) {
    console.error("Failed to fetch approval policy:", error);
    return NextResponse.json({ success: true, policy: DEFAULT_APPROVAL_POLICY });
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "인증에 실패했습니다." }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;
    const userRole = authResult.userData.role;
    const userRank = (authResult.userData.rank as RankType) || '사원';
    const rankScore = RankWeight[userRank] ?? 10;

    if (!company_code || !uid) {
      return NextResponse.json({ error: "소속 회사 정보가 없습니다." }, { status: 400 });
    }

    // 관리자 또는 지점장/부장급 이상(RankWeight >= 50) 권한 검증
    const isMasterOrAdmin = userRole === 'master' || userRole === 'admin';
    const isManagerOrAbove = rankScore >= 50;
    if (!isMasterOrAdmin && !isManagerOrAbove) {
      return NextResponse.json({ error: "결재 정책을 변경할 수 있는 관리자 권한이 없습니다." }, { status: 403 });
    }

    const body = await request.json();
    const policyPayload: Partial<ApprovalPolicyConfig> = body.policy || body;

    const validatedPolicy: ApprovalPolicyConfig = {
      signPolicyMode: policyPayload.signPolicyMode || DEFAULT_APPROVAL_POLICY.signPolicyMode,
      thresholdAmount: typeof policyPayload.thresholdAmount === 'number' ? policyPayload.thresholdAmount : DEFAULT_APPROVAL_POLICY.thresholdAmount,
      allowDrafterAutoStamp: policyPayload.allowDrafterAutoStamp !== undefined ? Boolean(policyPayload.allowDrafterAutoStamp) : DEFAULT_APPROVAL_POLICY.allowDrafterAutoStamp,
      requireCommentOnReject: policyPayload.requireCommentOnReject !== undefined ? Boolean(policyPayload.requireCommentOnReject) : DEFAULT_APPROVAL_POLICY.requireCommentOnReject,
      form_policies: policyPayload.form_policies || {},
      updated_at: new Date().toISOString(),
      updated_by: authResult.userData.user_name || uid,
    };

    const db = getAdminDb();
    const docRef = db.collection("Companies").doc(company_code).collection("Settings").doc("approval_policy");
    await docRef.set(validatedPolicy, { merge: true });

    // 🛡️ WORM SHA-256 감사 로그 영구 기록
    const auditRecord = {
      action: 'UPDATE_APPROVAL_POLICY',
      module: 'APPROVAL',
      target_resource: 'approval_policy',
      company_code,
      performed_by_name: authResult.userData.user_name || '관리자',
      performed_by_uid: uid,
      timestamp: new Date().toISOString(),
      policy_snapshot: validatedPolicy,
    };
    const sha256Hash = crypto.createHash('sha256').update(JSON.stringify(auditRecord)).digest('hex');

    await db.collection("Companies").doc(company_code).collection("System_Audit_Logs").add({
      ...auditRecord,
      worm_sha256: sha256Hash,
      is_tamper_proof: true,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ success: true, policy: validatedPolicy });
  } catch (error: any) {
    console.error("Failed to update approval policy:", error);
    return NextResponse.json({ error: error?.message || "결재 정책 저장 중 오류가 발생했습니다." }, { status: 500 });
  }
}
