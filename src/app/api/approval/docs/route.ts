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

const DOCS_LIMIT = 1000;

interface TimestampLike {
  toMillis: () => number;
}

function isTimestampLike(obj: unknown): obj is TimestampLike {
  return typeof obj === "object" && obj !== null && "toMillis" in obj;
}

function parseCreatedAtMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === "number") return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (isTimestampLike(val)) return val.toMillis();
  if (val instanceof Date) return val.getTime();
  if (typeof val === "string") {
    const parsed = Date.parse(val);
    return isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function serializeTimestamps(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (isTimestampLike(val)) return val.toMillis();
  if (val instanceof Date) return val.getTime();
  if (Array.isArray(val)) return val.map(serializeTimestamps);
  if (typeof val === "object") {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      result[k] = serializeTimestamps(v);
    }
    return result;
  }
  return val;
}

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

    const appQueries = [
      approvalsRef.where("status", "==", "PENDING").limit(DOCS_LIMIT).get(),
      approvalsRef.where("created_at", ">=", startTs).where("created_at", "<=", endTs).limit(DOCS_LIMIT).get(),
    ];
    const leaveQueries = hrAllowed
      ? [
          leavesRef.where("status", "==", "PENDING").limit(DOCS_LIMIT).get(),
          leavesRef.where("created_at", ">=", startTs).where("created_at", "<=", endTs).limit(DOCS_LIMIT).get(),
        ]
      : [];

    const [appSnaps, leaveSnaps] = await Promise.all([
      Promise.all(appQueries),
      Promise.all(leaveQueries),
    ]);

    const pendAppSnap = appSnaps[0];
    const monthAppSnap = appSnaps[1];
    const pendLeaveSnap = leaveSnaps[0];
    const monthLeaveSnap = leaveSnaps[1];

    const allSnaps = [...appSnaps, ...leaveSnaps];
    const truncated = allSnaps.some((s) => s.size >= DOCS_LIMIT);

    const uniqueApprovals = new Map<string, Record<string, unknown>>();
    [...pendAppSnap.docs, ...monthAppSnap.docs].forEach((d) => {
      uniqueApprovals.set(d.id, { id: d.id, ...d.data() });
    });

    const uniqueLeaves = new Map<string, Record<string, unknown>>();
    if (hrAllowed && pendLeaveSnap && monthLeaveSnap) {
      [...pendLeaveSnap.docs, ...monthLeaveSnap.docs].forEach((d) => {
        uniqueLeaves.set(d.id, { id: d.id, ...d.data() });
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

    const visibleApprovals = Array.from(uniqueApprovals.values())
      .filter((doc) => canSeeApproval(viewer, doc as ApprovalDocLike))
      .map((doc) => {
        const raw = serializeTimestamps(doc) as Record<string, unknown>;
        return {
          _originalCollection: "Approvals",
          ...raw,
          id: doc.id,
          created_at: parseCreatedAtMillis(doc.created_at),
        };
      });

    const visibleLeaves = Array.from(uniqueLeaves.values())
      .filter((doc) => canSeeLeave(viewer, doc as ApprovalDocLike))
      .map((data) => {
        const raw = serializeTimestamps(data) as Record<string, unknown>;
        return {
          id: data.id,
          _originalCollection: "LeaveRequests",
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

    return NextResponse.json(truncated ? { docs: combined, truncated } : { docs: combined }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
