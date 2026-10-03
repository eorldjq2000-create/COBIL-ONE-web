import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { handleScmAction } from "@/services/scm/scm.service";
import { checkWritePermission } from "@/utils/permissions";
import type { UserPermissions } from "@/contexts/AuthContext";
import { SCM_ACTION_MODULES, checkCompanyModules } from "@/lib/subscription/apiModuleGate";

function normalizeAction(action: string): string {
  const actionMap: Record<string, string> = {
    'RESOLVE_CLAIM': 'RESOLVE_QUALITY_CLAIM',
    'RESOLVE_QUALITY_CLAIM': 'RESOLVE_QUALITY_CLAIM',
  };
  return actionMap[action] || action;
}

export async function POST(request: NextRequest) {
  let ikeyRef: { delete: () => Promise<unknown> } | null = null;
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const uid = auth.uid;
    const userData = auth.userData;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const adminDb = getAdminDb();

    const body = await request.json();
    const rawAction = body?.action;
    const payload = body?.payload || body;

    if (!rawAction) {
      return NextResponse.json({ error: "Action is required" }, { status: 400 });
    }

    const action = normalizeAction(rawAction);

    const actionModules = SCM_ACTION_MODULES[action];
    if (!actionModules) {
      return NextResponse.json({ error: "Unsupported SCM action" }, { status: 400 });
    }
    const isSubscribed = await checkCompanyModules(company_code, actionModules, userData.role);
    if (!isSubscribed) {
      return NextResponse.json({ error: "MODULE_NOT_SUBSCRIBED" }, { status: 403 });
    }

    // Backend Double RBAC Guard: 창고(기본 모듈) 작업은 입구 차단 예외
    const userRole = userData.role || "staff";
    const permissions = (userData.custom_permissions || {}) as UserPermissions;
    const isWarehouseAction = action === 'AUDIT_INVENTORY' || action === 'PROCESS_RETURN' || action === 'INBOUND_CHECK' || action === 'CFO_RESOLVE_AUDIT';

    const hasBlockedPerm = permissions.canViewLogistics === false || permissions.canViewOrders === false;
    if (!isWarehouseAction && userRole !== "admin" && userRole !== "master" && hasBlockedPerm) {
      return NextResponse.json({ error: "Access Denied: Insufficient SCM privileges." }, { status: 403 });
    }

    const SENSITIVE_ACTION_PERMISSIONS: Record<string, keyof UserPermissions> = {
      CREATE_WORKORDER: 'canWriteProduction',
      CFO_RESOLVE_AUDIT: 'canWriteFinance',
      INBOUND_CHECK: 'canManageWarehouse',
      PROCESS_RETURN: 'canManageWarehouse',
      AUDIT_INVENTORY: 'canManageWarehouse',
      CLOSE_PO: 'canManageWarehouse',
      MARK_PO_PAID: 'canWriteFinance',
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
    if (payload?.idempotency_key !== undefined) {
      const ikey = payload.idempotency_key;
      if (typeof ikey !== 'string' || ikey.length < 1 || ikey.length > 128 || ikey.includes('/')) {
        return NextResponse.json({ error: "Invalid idempotency_key" }, { status: 400 });
      }
      const docRef = companyRef.collection("IdempotentKeys").doc(ikey);
      try {
        await docRef.create({
          created_at: new Date().toISOString(),
          ttl: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
        });
        ikeyRef = docRef;
      } catch (err: unknown) {
        const errObj = err as { code?: unknown; message?: unknown };
        const code = errObj?.code;
        const msg = typeof errObj?.message === 'string' ? errObj.message : '';
        const isAlreadyExists = code === 6 || code === 'ALREADY_EXISTS' ||
          (typeof code === 'string' && code.toUpperCase().includes('ALREADY_EXISTS')) ||
          msg.includes('ALREADY_EXISTS');
        if (isAlreadyExists) {
          return NextResponse.json({ success: true, bypassed: true });
        }
        return NextResponse.json({ error: "Idempotency key check failed" }, { status: 500 });
      }
    }

    // 2. SCM 액션 분기 (scm.service.ts 서비스에 액션들이 이미 완전 분리되어 있음)
    const handled = await handleScmAction(action, payload, companyRef, adminDb, uid, company_code, userData.role);
    if (ikeyRef && (!handled || handled.status >= 400)) {
      try {
        await ikeyRef.delete();
      } catch {
        // ignore delete failure
      }
    }
    if (handled) return handled;

    return NextResponse.json({ error: "Unsupported SCM action" }, { status: 400 });

  } catch (error: unknown) {
    if (ikeyRef) {
      try {
        await ikeyRef.delete();
      } catch {
        // ignore delete failure
      }
    }
    const err = error as { status?: unknown; statusCode?: unknown; message?: unknown };
    const rawStatus = err?.status ?? err?.statusCode;
    const isValidStatus = typeof rawStatus === 'number' && Number.isInteger(rawStatus)
      && rawStatus >= 400 && rawStatus <= 599;
    if (isValidStatus) {
      const msg = typeof err?.message === 'string' ? err.message : '요청 처리 실패';
      return NextResponse.json({ error: msg }, { status: rawStatus });
    }
    return NextResponse.json({ error: '서버 내부 오류가 발생했습니다.' }, { status: 500 });
  }
}
