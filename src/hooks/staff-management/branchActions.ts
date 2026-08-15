import { toast } from "sonner";

export async function addBranchAction(apiFetch: any, company_code: string | undefined, branchName: string) {
  if (!branchName.trim() || !company_code) return;
  try {
    const res = await apiFetch("/api/companies/branches", {
      method: "POST",
      body: JSON.stringify({ action: "create", company_code, branchName })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    toast.success("새 지점이 추가되고 인증코드가 발급되었습니다.");
  } catch (error: any) {
    toast.error(error.message || "지점 추가 실패");
  }
}

export async function renameBranchAction(apiFetch: any, company_code: string | undefined, oldName: string, newName: string) {
  if (!newName.trim() || !company_code) return;
  try {
    const res = await apiFetch("/api/companies/branches", {
      method: "POST",
      body: JSON.stringify({ action: "rename", company_code, oldBranchName: oldName, newBranchName: newName })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    toast.success(`'${oldName}' → '${newName}' 지점명이 성공적으로 변경되었습니다.`);
  } catch (error: any) {
    toast.error(error.message || "이름 변경 실패");
  }
}

export async function deleteBranchAction(apiFetch: any, company_code: string | undefined, branchCodes: Record<string, string>, branch: string) {
  if (!confirm(`'${branch}' 지점을 삭제하시겠습니까?`) || !company_code) return;
  try {
    const codeToDelete = branchCodes[branch];
    const res = await apiFetch("/api/companies/branches", {
      method: "POST",
      body: JSON.stringify({ action: "delete", company_code, branchName: branch, branchCodeToDelete: codeToDelete })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    toast.success(`'${branch}' 지점이 삭제되었습니다.`);
  } catch (error: any) {
    toast.error(error.message || "지점 삭제 실패");
  }
}
