import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { toast } from "sonner";
import { loadExcelJsEngine } from "@/lib/excel/excelEngine";
import { logPiiDownload } from "@/lib/audit/accessBeacon";

export async function exportLeavesData(
  cc: string,
  setIsExporting: (val: string | null) => void
) {
  if (isLocalInstallMode() || !db) {
    toast.info("로컬 백업은 설정 > 백업 관리에서 내려받을 수 있습니다.");
    return;
  }
  setIsExporting("leave");
  try {
    interface LeaveItem {
      employee_name?: string;
      leave_type?: string;
      start_date?: string;
      end_date?: string;
      duration?: string;
      status?: string;
      reason?: string;
    }

    const snap = await getDocs(collection(db, "Companies", cc, "LeaveRequests"));
    const data = snap.docs.map((doc) => doc.data() as LeaveItem);
    if (data.length === 0) {
      toast.error("휴가신청 내역 데이터가 존재하지 않습니다.");
      return;
    }
    const targetUids = snap.docs.map((d) => (d.data() as any).uid).filter(Boolean).slice(0, 50);
    if (!(await logPiiDownload('dl.ai-leave', { ids: targetUids, count: data.length }))) return;

    const formatted = data.map((d) => [
      d.employee_name || "",
      d.leave_type || "",
      d.start_date || "",
      d.end_date || "",
      d.duration || "",
      d.status || "대기",
      d.reason || "",
    ]);
    const ExcelJS = await loadExcelJsEngine("excel-load-leaves");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("휴가신청");
    const headers = ["기안자", "휴가종류", "시작일", "종료일", "사용시간/일수", "결재상태", "사유"];
    worksheet.addRow(headers);
    worksheet.addRows(formatted);

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `[인사백업]_휴가신청내역.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);

    toast.success("휴가신청내역 다운로드 완료!");
  } catch (e) {
    console.error(e);
    toast.error("휴가신청내역 조회에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}
