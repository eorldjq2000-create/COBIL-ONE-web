import { RankWeight, RankType } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { StaffUser, WorkType } from "./types";

export async function approveStaffAction(apiFetch: any, uid: string, name: string) {
  try {
    const res = await apiFetch("/api/companies/approve-staff", {
      method: "POST",
      body: JSON.stringify({ targetUid: uid })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "승인 처리에 실패했습니다.");
    toast.success(`${name} 직원의 가입 승인이 완료되었습니다.`);
  } catch (error: any) {
    toast.error(error.message || "승인 처리에 실패했습니다.");
  }
}

export async function revokeStaffAction(callApi: any, uid: string, name: string) {
  if (!confirm(`'${name}' 직원의 접근 권한을 해제하시겠습니까?`)) return;
  try {
    await callApi("/api/companies/staff-update", { action: "revoke", targetUid: uid, payload: {} });
    toast.success("직원의 접근 권한이 해제되었습니다.");
  } catch (error: any) {
    toast.error(error.message || "권한 해제에 실패했습니다.");
  }
}

export async function toggleApproveAction(callApi: any, user: StaffUser) {
  try {
    await callApi("/api/hr/staff", {
      targetUid: user.uid,
      updates: { is_approved: !user.is_approved }
    });
    toast.success(user.is_approved ? "승인 취소 처리 완료" : "직원 승인 완료");
  } catch (e) {
    console.error(e);
    toast.error("상태 변경 실패");
  }
}

export async function changeWorkTypeAction(callApi: any, user: StaffUser, type: WorkType) {
  try {
    await callApi("/api/hr/staff", {
      targetUid: user.uid,
      updates: { work_type: type }
    });
    toast.success(`"${user.user_name}"님의 근무형태가 [${type}]로 수정되었습니다.`);
  } catch (e) {
    console.error(e);
    toast.error("근무형태 변경 실패");
  }
}

export async function changeRankAction(callApi: any, user: StaffUser, rank: string, appUser: any) {
  const myRank = (appUser?.rank as RankType) || "사원";
  const myRankWeight = RankWeight[myRank] ?? 10;
  const isMasterUser = appUser?.role === 'master';
  if (!isMasterUser && myRankWeight <= (RankWeight[rank as RankType] || 1)) {
    toast.error("본인과 같거나 높은 직급으로는 승급 변경 권한이 없습니다.");
    return;
  }
  try {
    await callApi("/api/hr/staff", {
      targetUid: user.uid,
      updates: { rank }
    });
    toast.success(`"${user.user_name}"님의 직급이 [${rank}]로 수정되었습니다.`);
  } catch (e) {
    console.error(e);
    toast.error("직급 변경 실패");
  }
}

export async function changeEmployeeIdAction(callApi: any, user: StaffUser, employee_id: string) {
  try {
    await callApi("/api/hr/staff", {
      targetUid: user.uid,
      updates: { employee_id }
    });
    toast.success(`"${user.user_name}"님의 사번이 저장되었습니다.`);
  } catch (e: any) {
    console.error(e);
    toast.error(e.message || "사번 변경 실패");
  }
}
