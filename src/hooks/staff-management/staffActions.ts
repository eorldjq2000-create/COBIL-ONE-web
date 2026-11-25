import { RankWeight, RankType } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { v2Fetch } from "@/lib/v2/client";
import { StaffUser, WorkType } from "./types";

function extractErrorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "error" in data) {
    const err = (data as { error?: unknown }).error;
    if (typeof err === "string" && err) return err;
    if (err && typeof err === "object" && "message" in err && typeof (err as { message?: unknown }).message === "string") {
      return (err as { message: string }).message;
    }
  }
  return fallback;
}

export async function approveStaffAction(
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>,
  uid: string,
  name: string,
) {
  try {
    const res = await apiFetch("/api/v2/hr/employees", {
      method: "POST",
      body: JSON.stringify({
        action: "create",
        employee: {
          employee_no: uid,
          name,
          hired_on: new Date().toISOString().slice(0, 10),
        },
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(extractErrorMessage(data, "승인 처리에 실패했습니다."));
    toast.success(`${name} 직원의 가입 승인이 완료되었습니다.`);
  } catch (error: unknown) {
    toast.error(error instanceof Error && error.message ? error.message : "승인 처리에 실패했습니다.");
  }
}

export async function revokeStaffAction(
  callApi: (url: string, body: unknown) => Promise<unknown>,
  uid: string,
  name: string,
) {
  if (!confirm(`'${name}' 직원의 접근 권한을 해제하시겠습니까?`)) return;
  try {
    await callApi(`/api/v2/members/${encodeURIComponent(uid)}/access`, {
      method: "POST",
      body: {
        action: "REVOKE_APPROVAL",
        reason: "권한 해제",
      },
    });
    toast.success("직원의 접근 권한이 해제되었습니다.");
  } catch (error: unknown) {
    toast.error(error instanceof Error && error.message ? error.message : "권한 해제에 실패했습니다.");
  }
}

export async function toggleApproveAction(
  callApi: (url: string, body: unknown) => Promise<unknown>,
  user: StaffUser,
) {
  try {
    if (user.member_id) {
      await callApi(`/api/v2/members/${encodeURIComponent(user.member_id)}/access`, {
        method: "POST",
        body: {
          action: user.is_approved ? "SUSPEND" : "RESUME",
          reason: user.is_approved ? "승인 취소" : "직원 승인",
        },
      });
    } else if (!user.is_approved) {
      await callApi(`/api/v2/r/employees/${encodeURIComponent(user.uid)}/transition`, {
        method: "POST",
        body: { from: "ONBOARDING", to: "ACTIVE" },
      });
    } else {
      toast.error("멤버 계정이 연결되지 않은 직원은 승인 취소할 수 없습니다.");
      return;
    }
    toast.success(user.is_approved ? "승인 취소 처리 완료" : "직원 승인 완료");
  } catch (e) {
    console.error(e);
    toast.error("상태 변경 실패");
  }
}

export async function changeWorkTypeAction(
  _callApi: unknown,
  user: StaffUser,
  type: WorkType,
  companyId?: string,
) {
  try {
    await v2Fetch(`/api/v2/hr/employees/${encodeURIComponent(user.uid)}/profile`, {
      method: "PATCH",
      companyId,
      body: JSON.stringify({ work_type: type }),
    });
    toast.success(`"${user.user_name}"님의 근무형태가 [${type}]로 수정되었습니다.`);
  } catch (e) {
    console.error(e);
    toast.error("근무형태 변경 실패");
  }
}

export async function changeRankAction(
  _callApi: unknown,
  user: StaffUser,
  rank: string,
  appUser: { rank?: string | null; role?: string | null } | null | undefined,
  companyId?: string,
) {
  const myRank = (appUser?.rank as RankType) || "사원";
  const myRankWeight = RankWeight[myRank] ?? 10;
  const isMasterUser = appUser?.role === "master";
  if (!isMasterUser && myRankWeight <= (RankWeight[rank as RankType] || 1)) {
    toast.error("본인과 같거나 높은 직급으로는 승급 변경 권한이 없습니다.");
    return;
  }
  try {
    await v2Fetch(`/api/v2/hr/employees/${encodeURIComponent(user.uid)}/profile`, {
      method: "PATCH",
      companyId,
      body: JSON.stringify({ rank }),
    });
    toast.success(`"${user.user_name}"님의 직급이 [${rank}]로 수정되었습니다.`);
  } catch (e) {
    console.error(e);
    toast.error("직급 변경 실패");
  }
}

export async function changeEmployeeIdAction(
  callApi: (url: string, body: unknown) => Promise<unknown>,
  user: StaffUser,
  employee_id: string,
) {
  try {
    await callApi(`/api/v2/r/employees/${encodeURIComponent(user.uid)}`, {
      method: "PATCH",
      body: {
        employee_no: employee_id,
        row_version: user.row_version ?? 1,
      },
    });
    toast.success(`"${user.user_name}"님의 사번이 저장되었습니다.`);
  } catch (e: unknown) {
    console.error(e);
    toast.error(e instanceof Error && e.message ? e.message : "사번 변경 실패");
  }
}
