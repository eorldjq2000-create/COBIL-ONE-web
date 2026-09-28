import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { RankWeight } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { StaffUser, BranchTransfer } from "./types";

export async function requestTransferAction(
  showTransferModal: StaffUser | null,
  targetBranch: string,
  appUser: any,
  callApi: (url: string, body: object) => Promise<any>
) {
  if (!showTransferModal || !targetBranch || !appUser?.company_code) return;
  const userRank = (appUser.rank as any) || "사원";
  const isDirectorOrAbove = (RankWeight[userRank as keyof typeof RankWeight] ?? 10) >= RankWeight["이사"] || appUser.role === "master";

  if (isDirectorOrAbove) {
    if (!confirm(`'${showTransferModal.user_name}'님을 즉시 '${targetBranch}'(으)로 발령하겠습니까?\n(기존 권한은 기본값으로 리셋됩니다)`)) return;
    try {
      await callApi("/api/companies/staff-update", {
        action: "immediateTransfer",
        targetUid: showTransferModal.uid,
        payload: { toBranch: targetBranch }
      });
      toast.success("지점 발령 및 권한 리셋 완료");
    } catch (error: any) {
      toast.error(error.message || "발령 실패");
    }
    return;
  }

  if (!db) return;
  try {
    await addDoc(collection(db, "Companies", appUser.company_code, "BranchTransfers"), {
      staff_uid: showTransferModal.uid,
      staff_name: showTransferModal.user_name,
      from_branch: appUser.branch || "본사",
      to_branch: targetBranch,
      status: "PENDING",
      requested_at: serverTimestamp(),
      requested_by_name: appUser.user_name,
      requested_by_uid: appUser.uid
    });
    toast.success("인사이동 이동 요청이 전송되었습니다.");
  } catch (error) {
    toast.error("이동 요청 전송 실패");
  }
}

export async function acceptTransferAction(
  transfer: BranchTransfer,
  company_code: string | undefined,
  callApi: (url: string, body: object) => Promise<any>
) {
  if (!confirm(`'${transfer.staff_name}'님의 인사이동 발령을 승인(수락)하시겠습니까?`) || !company_code) return;
  try {
    await callApi("/api/companies/staff-update", {
      action: "acceptTransfer",
      targetUid: transfer.staff_uid,
      payload: { transferId: transfer.id, toBranch: transfer.to_branch, staffUid: transfer.staff_uid }
    });
    toast.success("인사이동 발령 수락 완료");
  } catch (error: any) {
    toast.error(error.message || "처리에 실패했습니다.");
  }
}

export async function rejectTransferAction(
  transfer: BranchTransfer,
  company_code: string | undefined,
  callApi: (url: string, body: object) => Promise<any>
) {
  if (!confirm("발령 요청을 거절하시겠습니까?") || !company_code) return;
  try {
    await callApi("/api/companies/staff-update", {
      action: "rejectTransfer",
      targetUid: transfer.staff_uid,
      payload: { transferId: transfer.id }
    });
    toast.success("발령 요청이 반려되었습니다.");
  } catch (error: any) {
    toast.error(error.message || "처리에 실패했습니다.");
  }
}

export async function changeBranchImmediateAction(
  user: StaffUser,
  targetBranch: string,
  callApi: (url: string, body: object) => Promise<any>
) {
  if (!confirm(`"${user.user_name}"님을 즉시 "${targetBranch}"(으)로 발령하겠습니까?\n(기존 권한은 기본값으로 리셋됩니다)`)) return;
  try {
    await callApi("/api/companies/staff-update", {
      action: "immediateTransfer",
      targetUid: user.uid,
      payload: { toBranch: targetBranch }
    });
    toast.success(`"${user.user_name}"님의 소속 지점이 [${targetBranch}]로 변경되었습니다.`);
  } catch (e: any) {
    console.error(e);
    toast.error(e.message || "지점 변경 실패");
  }
}
