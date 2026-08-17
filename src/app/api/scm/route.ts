import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { cookies } from "next/headers";
import { handleScmAction } from "@/services/scm/scm.service";
import { checkWritePermission } from "@/utils/permissions";
import type { UserPermissions } from "@/contexts/AuthContext";

function normalizeAction(action: string): string {
  const actionMap: Record<string, string> = {
    'RESOLVE_CLAIM': 'RESOLVE_QUALITY_CLAIM',
    'RESOLVE_QUALITY_CLAIM': 'RESOLVE_QUALITY_CLAIM',
  };
  return actionMap[action] || action;
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    let token = authHeader?.startsWith("Bearer ") ? authHeader.split("Bearer ")[1] : undefined;
    if (!token) {
      const cookieStore = await cookies();
      token = cookieStore.get("cobil_auth_token")?.value || cookieStore.get("session")?.value || cookieStore.get("session_token")?.value;
    }

    if (!token) {
      return NextResponse.json({ error: "Unauthorized: Session token missing" }, { status: 401 });
    }

    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const adminDb = getAdminDb();

    // 1. JWT 토큰 uid 기반 사용자 조회 및 회사 식별
    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const userData = userDoc.data()!;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    // Backend Double RBAC Guard
    const userRole = userData.role || "staff";
    const permissions = userData.custom_permissions || {};
    if (userRole !== "admin" && userRole !== "master" && permissions.canViewOrders === false) {
      return NextResponse.json({ error: "Access Denied: Insufficient SCM privileges." }, { status: 403 });
    }

    const body = await request.json();
    const rawAction = body?.action;
    const payload = body?.payload || body;

    if (!rawAction) {
      return NextResponse.json({ error: "Action is required" }, { status: 400 });
    }

    const action = normalizeAction(rawAction);

    const SENSITIVE_ACTION_PERMISSIONS: Record<string, keyof UserPermissions> = {
      CREATE_WORKORDER: 'canWriteProduction',
      CFO_RESOLVE_AUDIT: 'canWriteFinance',
    };

    const requiredPermission = SENSITIVE_ACTION_PERMISSIONS[action];
    if (requiredPermission && userRole !== 'master' && userRole !== 'admin') {
      const canProceed = await checkWritePermission(uid, company_code, requiredPermission, adminDb);
      if (!canProceed) {
        return NextResponse.json({ error: `이 작업을 수행할 권한이 없습니다. (필요 권한: ${requiredPermission})` }, { status: 403 });
      }
    }

    // [FaaS RLS 가드레일]: 요청 페이로드에 타 테넌트의 회사코드가 인입되거나 접근 시 차단
    if (payload?.company_code && payload.company_code !== company_code) {
      return NextResponse.json({ error: "Access Denied: Tenant Isolation Mismatch" }, { status: 403 });
    }

    const companyRef = adminDb.collection("Companies").doc(company_code);

    // [멱등성 가드레일]: idempotency_key를 단기 캐시(IdempotentKeys) 컬렉션에서 대조
    if (payload?.idempotency_key) {
      const ikeyRef = companyRef.collection("IdempotentKeys").doc(payload.idempotency_key);
      const ikeySnap = await ikeyRef.get();
      if (ikeySnap.exists) {
        return NextResponse.json({ success: true, bypassed: true });
      }
      await ikeyRef.set({
        created_at: new Date().toISOString(),
        ttl: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      });
    }

    // 2. SCM 액션 분기 (scm.service.ts 서비스에 액션들이 이미 완전 분리되어 있음)
    const handled = await handleScmAction(action, payload, companyRef, adminDb, uid, company_code);
    if (handled) return handled;

    return NextResponse.json({ error: "Unsupported SCM action" }, { status: 400 });

  } catch (error: any) {
    console.error("[SECURITY_LOG] SCM Gate error:", error);
    return NextResponse.json({ error: error.message || "Internal Server Error (Code: 500-A)" }, { status: 500 });
  }
}
