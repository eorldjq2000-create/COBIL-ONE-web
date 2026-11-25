import { RankWeight } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { StaffUser, BranchTransfer } from "./types";

const TRANSFER_V2_PENDING_MESSAGE = "인사이동 v2 API가 아직 준비되지 않았습니다 (BRANCH_TRANSFER_V2_REQUIRED).";

export async function requestTransferAction(
  showTransferModal: StaffUser | null,
  targetBranch: string,
  appUser: { company_code?: string | null; rank?: string | null; role?: string | null } | null | undefined,
  _callApi: (url: string, body: object) => Promise<unknown>,
) {
  if (!showTransferModal || !targetBranch || !appUser?.company_code) return;
  const userRank = appUser.rank || "사원";
  const isDirectorOrAbove =
    (RankWeight[userRank as keyof typeof RankWeight] ?? 10) >= RankWeight["이사"] ||
    appUser.role === "master";

  const promptMessage = isDirectorOrAbove
    ? `'${showTransferModal.user_name}'님을 즉시 '${targetBranch}'(으)로 발령하겠습니까?\n(기존 권한은 기본값으로 리셋됩니다)`
    : `'${showTransferModal.user_name}'님의 '${targetBranch}' 인사이동을 요청하시겠습니까?`;
  if (!confirm(promptMessage)) return;

  toast.error(TRANSFER_V2_PENDING_MESSAGE);
}

export async function acceptTransferAction(
  transfer: BranchTransfer,
  company_code: string | undefined,
  _callApi: (url: string, body: object) => Promise<unknown>,
) {
  if (!confirm(`'${transfer.staff_name}'님의 인사이동 발령을 승인(수락)하시겠습니까?`) || !company_code) return;
  toast.error(TRANSFER_V2_PENDING_MESSAGE);
}

export async function rejectTransferAction(
  _transfer: BranchTransfer,
  company_code: string | undefined,
  _callApi: (url: string, body: object) => Promise<unknown>,
) {
  if (!confirm("발령 요청을 거절하시겠습니까?") || !company_code) return;
  toast.error(TRANSFER_V2_PENDING_MESSAGE);
}

export async function changeBranchImmediateAction(
  user: StaffUser,
  targetBranch: string,
  _callApi: (url: string, body: object) => Promise<unknown>,
) {
  if (!confirm(`"${user.user_name}"님을 즉시 "${targetBranch}"(으)로 발령하겠습니까?\n(기존 권한은 기본값으로 리셋됩니다)`)) return;
  toast.error(TRANSFER_V2_PENDING_MESSAGE);
}
