import { auth } from "@/lib/firebase";
import { toast } from "sonner";

export const importFromExcel = async (
  e: React.ChangeEvent<HTMLInputElement>,
  listId: string,
  folderId: string,
  company_code: string | null,
  folderType: "GENERAL" | "CONSUMABLE" = "GENERAL"
) => {
  const file = e.target.files?.[0];
  if (!file) return;

  // Reset input value so same file can be uploaded again if needed
  e.target.value = "";

  try {
    toast.info("엑셀 데이터를 처리하는 중입니다...");

    const formData = new FormData();
    formData.append("file", file);
    formData.append("listId", listId);
    formData.append("folderId", folderId);
    formData.append("folderType", folderType);

    const headers: Record<string, string> = {};
    if (auth?.currentUser) {
      const token = await auth.currentUser.getIdToken();
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
    }

    const response = await fetch("/api/inventory/excel-import", {
      method: "POST",
      headers,
      body: formData,
    });

    const resData = await response.json();

    if (!response.ok) {
      throw new Error(resData.error || `서버 에러 (${response.status})`);
    }

    const countNew = resData.countNew || 0;
    const countUpdate = resData.countUpdate || 0;
    const totalProcessed = countNew + countUpdate;

    if (totalProcessed > 0) {
      toast.success(
        `총 ${totalProcessed}건 처리 완료! (신규: ${countNew}건, 기존 수량합산: ${countUpdate}건)`
      );
    } else {
      toast.error("유효한 자재 데이터(자재명)를 찾을 수 없습니다.");
    }
  } catch (error: any) {
    console.error("Excel Import Error:", error);
    toast.error(error.message || "엑셀 업로드 중 오류가 발생했습니다. 양식을 확인해주세요.");
  }
};
