import { toast } from "sonner";

const BRANCH_V2_PENDING_MESSAGE = "지점 관리 v2 API가 아직 준비되지 않았습니다 (BRANCH_V2_REQUIRED).";

export async function addBranchAction(
  _apiFetch: unknown,
  company_code: string | undefined,
  branchName: string,
) {
  if (!branchName.trim() || !company_code) return;
  toast.error(BRANCH_V2_PENDING_MESSAGE);
}

export async function renameBranchAction(
  _apiFetch: unknown,
  company_code: string | undefined,
  _oldName: string,
  newName: string,
) {
  if (!newName.trim() || !company_code) return;
  toast.error(BRANCH_V2_PENDING_MESSAGE);
}

export async function deleteBranchAction(
  _apiFetch: unknown,
  company_code: string | undefined,
  branch: string,
) {
  if (!confirm(`'${branch}' 지점을 삭제하시겠습니까?`) || !company_code) return;
  toast.error(BRANCH_V2_PENDING_MESSAGE);
}

export async function fetchBranchCodes(
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>,
): Promise<Record<string, string>> {
  const res = await apiFetch("/api/v2/me");
  if (!res.ok) return {};
  const data = (await res.json().catch(() => null)) as {
    profile?: { branches?: Array<{ name?: string; code?: string }> };
  } | null;
  const map: Record<string, string> = {};
  for (const branch of data?.profile?.branches ?? []) {
    if (branch?.name && branch?.code) {
      map[branch.name] = branch.code;
    }
  }
  return map;
}
