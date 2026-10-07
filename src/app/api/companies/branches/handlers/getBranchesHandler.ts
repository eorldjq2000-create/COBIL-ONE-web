import { NextResponse } from "next/server";
import { Firestore, FieldValue } from "firebase-admin/firestore";
import { checkViewPermission } from "@/utils/permissions/serverPermissions";
import { listActiveBranches } from "@/lib/branch/branchMaster";

interface UserData {
  company_code?: string;
  role?: string;
  rank?: string;
  permission_level?: number;
  custom_permissions?: Record<string, any>;
  [key: string]: any;
}

export async function handleGetBranches(adminDb: Firestore, uid: string, userData: UserData) {
  const company_code = userData.company_code;
  if (!company_code) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 3개 쿼리 동시 실행 (순차 → 병렬)
  const [hrDoc, transfersSnap, usersSnap, branchList] = await Promise.all([
    adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR").get(),
    adminDb.collection("Companies").doc(company_code).collection("BranchTransfers").get(),
    adminDb.collection("Users").where("company_code", "==", company_code).get(),
    listActiveBranches(adminDb, company_code),
  ]);

  // 명시적 HR 권한 검사 (RBAC & Permission Level)
  const isMaster = userData.role === "master";
  const isAdmin = userData.role === "admin";
  const hasHrPermission =
    isMaster ||
    isAdmin ||
    await checkViewPermission(uid, company_code, 'canViewHR', adminDb, userData) ||
    (userData.custom_permissions as Record<string, unknown> | undefined)?.canViewAllPayroll === true;

  const hrData = hrDoc.data() || {};
  const transfers = transfersSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

  // staff: 화이트리스트(Whitelist) 방식의 엄격한 민감 정보 마스킹 적용
  const staff = usersSnap.docs.map(doc => {
    const d = doc.data();
    const isSelf = doc.id === uid;

    // HR 관리자이거나 본인 프로필인 경우: 세부 관리자 화이트리스트 필드 제공
    if (hasHrPermission || isSelf) {
      return {
        uid: doc.id,
        user_name: d.user_name,
        email: d.email,
        role: d.role,
        rank: d.role === "master" ? "대표" : (d.rank || "사원"),
        branch: d.branch,
        branch_uid: d.branch_uid ?? null,
        is_approved: d.is_approved,
        joined_at: d.joined_at,
        custom_permissions: d.custom_permissions
      };
    }

    // 일반 사용자가 타 직원을 조회할 때: 업무용 필수 최소 화이트리스트 필드만 제공 (민감 정보 차단)
    return {
      uid: doc.id,
      user_name: d.user_name,
      branch: d.branch || "본사",
      rank: d.rank || "사원"
    };
  });

  if (hrDoc.exists && hrData.branch_codes !== undefined) {
    try {
      // ponytail: BR2 이관 뒤 제거
      await adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR").update({
        branch_codes: FieldValue.delete()
      });
    } catch {
      // 실패해도 GET 200 유지
    }
  }

  return NextResponse.json({
    branches: hrData.branches || [],
    branch_list: branchList,
    payday: hrData.payday || '',
    transfers: hasHrPermission ? transfers : transfers.filter((t: any) => t.staff_uid === uid),
    staff: staff
  });
}
