import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { apiError } from "@/lib/apiErrorResponse";
import { Timestamp } from "firebase-admin/firestore";
import { checkViewPermission } from "@/utils/permissions/serverPermissions";
import { checkModuleEntitlement } from "@/lib/moduleEntitlement";
import {
  canSeeApproval,
  canSeeLeave,
  type Viewer,
  type ApprovalDocLike,
} from "@/services/approval/approvalDocVisibility";
import {
  parseCreatedAtMillis,
  serializeTimestamps,
  stripSignaturesForSlim,
} from "@/lib/approval/docSerialization";
import { canActOnCurrentStep } from "@/lib/approval/lineHelpers";
import { getActiveDelegatorUids } from "@/lib/approval/activeDelegations";

const DOCS_LIMIT = 1000;

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || "Unauthorized" },
        { status: authResult.status || 401 }
      );
    }

    const { uid, userData } = authResult;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "회사 코드가 없습니다." }, { status: 400 });
    }

    const isMasterOrAdmin = userData.role === "master" || userData.role === "admin";
    if (userData.is_approved === false && !isMasterOrAdmin) {
      return NextResponse.json({ error: "승인 대기 중인 계정입니다." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const month = searchParams.get("month");

    if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json({ error: "유효하지 않은 월 형식입니다." }, { status: 400 });
    }

    const [yearStr, monthStr] = month.split("-");
    const year = Number(yearStr);
    const monthNum = Number(monthStr);
    const lastDay = new Date(year, monthNum, 0).getDate();
    const padLastDay = String(lastDay).padStart(2, "0");
    const startOfMonth = new Date(`${month}-01T00:00:00+09:00`);
    const endOfMonth = new Date(`${month}-${padLastDay}T23:59:59.999+09:00`);
    const startTs = Timestamp.fromDate(startOfMonth);
    const endTs = Timestamp.fromDate(endOfMonth);
    const adminDb = getAdminDb();
    const compRef = adminDb.collection("Companies").doc(company_code);
    const approvalsRef = compRef.collection("Approvals");
    const leavesRef = compRef.collection("LeaveRequests");

    let hrAllowed = false;
    try {
      const hrEnt = await checkModuleEntitlement(company_code, "hr");
      hrAllowed = Boolean(hrEnt?.allowed);
    } catch {
      hrAllowed = false;
    }

    const pendingOnly = searchParams.get("pending") === "1" || searchParams.get("pending_uids") === "1";
    const appQueries = pendingOnly
      ? [approvalsRef.where("pending_uids", "array-contains", uid).limit(DOCS_LIMIT).get(),
         approvalsRef.where("status", "==", "PENDING").limit(DOCS_LIMIT).get()]
      : [approvalsRef.where("status", "==", "PENDING").limit(DOCS_LIMIT).get(),
         approvalsRef.where("created_at", ">=", startTs).where("created_at", "<=", endTs).limit(DOCS_LIMIT).get()];

    const leaveQueries = hrAllowed ? (pendingOnly
      ? [leavesRef.where("pending_uids", "array-contains", uid).limit(DOCS_LIMIT).get(),
         leavesRef.where("status", "==", "PENDING").limit(DOCS_LIMIT).get()]
      : [leavesRef.where("status", "==", "PENDING").limit(DOCS_LIMIT).get(),
         leavesRef.where("created_at", ">=", startTs).where("created_at", "<=", endTs).limit(DOCS_LIMIT).get()]) : [];

    const [appSnaps, leaveSnaps] = await Promise.all([
      Promise.all(appQueries),
      Promise.all(leaveQueries),
    ]);

    const allSnaps = [...appSnaps, ...leaveSnaps];
    const truncated = allSnaps.some((s) => s.size >= DOCS_LIMIT);

    const filterLegacy = (docData: Record<string, unknown>, qIdx: number) => {
      if (!pendingOnly || qIdx === 0) return true;
      if (docData.pending_uids && Array.isArray(docData.pending_uids)) return false;
      return canActOnCurrentStep(docData, uid, userData.rank, userData.role);
    };

    const uniqueApprovals = new Map<string, Record<string, unknown>>();
    appSnaps.forEach((snap, qIdx) => {
      snap.docs.forEach((d) => {
        const data = d.data();
        if (filterLegacy(data, qIdx)) uniqueApprovals.set(d.id, { id: d.id, ...data });
      });
    });

    const uniqueLeaves = new Map<string, Record<string, unknown>>();
    if (hrAllowed && leaveSnaps.length > 0) {
      leaveSnaps.forEach((snap, qIdx) => {
        snap.docs.forEach((d) => {
          const data = d.data();
          if (filterLegacy(data, qIdx)) uniqueLeaves.set(d.id, { id: d.id, ...data });
        });
      });
    }

    const canViewHR = await checkViewPermission(uid, company_code, "canViewHR", adminDb, userData);
    const viewer: Viewer = {
      uid,
      role: typeof userData.role === "string" ? userData.role : undefined,
      rank: typeof userData.rank === "string" ? userData.rank : undefined,
      branch_id: typeof userData.branch_id === "string" ? userData.branch_id : null,
      canViewHR,
    };

    const delegatorUids = await getActiveDelegatorUids(adminDb, company_code, uid);

    const visibleApprovals = Array.from(uniqueApprovals.values())
      .filter((doc) => canSeeApproval(viewer, doc as ApprovalDocLike, delegatorUids))
      .map((doc) => {
        const isProxy =
          delegatorUids.length > 0 &&
          !canSeeApproval(viewer, doc as ApprovalDocLike, []) &&
          canSeeApproval(viewer, doc as ApprovalDocLike, delegatorUids);
        const raw = serializeTimestamps(doc) as Record<string, unknown>;
        return {
          _originalCollection: "Approvals",
          ...raw,
          ...(isProxy ? { proxy_for_current_step: true } : {}),
          id: doc.id,
          created_at: parseCreatedAtMillis(doc.created_at),
        };
      });

    const visibleLeaves = Array.from(uniqueLeaves.values())
      .filter((doc) => canSeeLeave(viewer, doc as ApprovalDocLike, delegatorUids))
      .map((data) => {
        const isProxy =
          delegatorUids.length > 0 &&
          !canSeeLeave(viewer, data as ApprovalDocLike, []) &&
          canSeeLeave(viewer, data as ApprovalDocLike, delegatorUids);
        const raw = serializeTimestamps(data) as Record<string, unknown>;
        return {
          id: data.id,
          _originalCollection: "LeaveRequests",
          ...(isProxy ? { proxy_for_current_step: true } : {}),
          doc_type: "휴가신청서",
          title: `${String(data.employee_name ?? "")} 휴가 신청 (${String(data.type ?? "")})`,
          requester_uid: data.uid,
          requester_name: data.employee_name,
          approver_name: data.approver_name || "대표",
          approval_line: raw.approval_line || [],
          current_step_index:
            typeof data.current_step_index === "number" ? data.current_step_index : 0,
          pending_since: raw.pending_since,
          branch: data.branch,
          amount: null,
          content: `기간: ${String(data.start_date ?? "")} ~ ${String(data.end_date ?? "")}\n사유: ${String(data.reason ?? "")}`,
          status: data.status,
          created_at: parseCreatedAtMillis(data.created_at),
          comments: raw.comments || [],
          leave_type: data.type,
          start_date: data.start_date,
          end_date: data.end_date,
          reason: data.reason,
        };
      });

    const combined = [...visibleApprovals, ...visibleLeaves];
    combined.sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));

    const finalDocs: unknown[] =
      searchParams.get("slim") === "1"
        ? combined.map((d) => stripSignaturesForSlim(d))
        : combined;

    return NextResponse.json(
      truncated ? { docs: finalDocs, truncated } : { docs: finalDocs },
      { status: 200 }
    );
  } catch (error: unknown) {
    return apiError(error);
  }
}
