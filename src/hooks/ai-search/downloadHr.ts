import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { toast } from "sonner";
import { loadExcelJsEngine } from "@/lib/excel/excelEngine";
import { logPiiDownload } from "@/lib/audit/accessBeacon";

export async function exportPayrollsData(
  cc: string,
  m: number,
  setIsExporting: (val: string | null) => void
) {
  if (isLocalInstallMode() || !db) {
    toast.info("로컬 백업은 설정 > 백업 관리에서 내려받을 수 있습니다.");
    return;
  }
  setIsExporting("payroll");
  try {
    interface PayrollItem {
      month?: string;
      employee_name?: string;
      base_salary?: number;
      meal_allowance?: number;
      vehicle_allowance?: number;
      bonus?: number;
      income_tax?: number;
      national_pension?: number;
      health_insurance?: number;
      employment_insurance?: number;
      net_pay?: number;
    }

    const targetMonth = `${new Date().getFullYear()}-${String(m).padStart(2, "0")}`;
    const snap = await getDocs(collection(db, "Companies", cc, "Payrolls"));
    const data = snap.docs.map((doc) => doc.data() as PayrollItem).filter((d) => d.month === targetMonth);
    if (data.length === 0) {
      toast.error(`${m}월 급여대장 데이터가 존재하지 않습니다.`);
      return;
    }
    const targetUids = snap.docs.map((d) => (d.data() as any).employee_uid).filter(Boolean).slice(0, 50);
    if (!(await logPiiDownload('dl.ai-payroll', { ids: targetUids, count: data.length }))) return;

    const formatted = data.map((d) => [
      d.month || "",
      d.employee_name || "",
      d.base_salary || 0,
      d.meal_allowance || 0,
      d.vehicle_allowance || 0,
      d.bonus || 0,
      d.income_tax || 0,
      d.national_pension || 0,
      d.health_insurance || 0,
      d.employment_insurance || 0,
      d.net_pay || 0,
    ]);
    const ExcelJS = await loadExcelJsEngine("excel-load-payrolls");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("급여대장");
    const headers = ["귀속월", "사원명", "기본급", "식대", "자가운전보조", "상여금", "소득세", "국민연금", "건강보험", "고용보험", "실지급액"];
    worksheet.addRow(headers);
    worksheet.addRows(formatted);

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `[인사백업]_급여대장_${targetMonth}.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);

    toast.success(`${m}월 급여대장 다운로드 완료!`);
  } catch (e) {
    console.error(e);
    toast.error("급여 데이터 조회에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}

export async function exportAttendanceData(
  cc: string,
  m: number,
  setIsExporting: (val: string | null) => void
) {
  if (isLocalInstallMode() || !db) {
    toast.info("로컬 백업은 설정 > 백업 관리에서 내려받을 수 있습니다.");
    return;
  }
  setIsExporting("attendance");
  try {
    interface AttendanceItem {
      date?: string;
      employee_name?: string;
      clock_in?: string;
      clock_out?: string;
      status?: string;
      memo?: string;
    }

    const snap = await getDocs(collection(db, "Companies", cc, "Attendance"));
    const data = snap.docs.map((doc) => doc.data() as AttendanceItem).filter((d) => {
      if (!d.date) return false;
      return parseInt(d.date.split("-")[1]) === m;
    });
    if (data.length === 0) {
      toast.error(`${m}월 근태기록 데이터가 존재하지 않습니다.`);
      return;
    }
    const targetUids = snap.docs.map((d) => (d.data() as any).uid).filter(Boolean).slice(0, 50);
    if (!(await logPiiDownload('dl.ai-attendance', { ids: targetUids, count: data.length }))) return;

    const formatted = data.map((d) => [
      d.date || "",
      d.employee_name || "",
      d.clock_in || "",
      d.clock_out || "",
      d.status || "출근",
      d.memo || "",
    ]);
    const ExcelJS = await loadExcelJsEngine("excel-load-attendance");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("근태기록");
    const headers = ["일자", "사원명", "출근시간", "퇴근시간", "근무상태", "비고"];
    worksheet.addRow(headers);
    worksheet.addRows(formatted);

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `[인사백업]_근태기록_${m}월.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);

    toast.success(`${m}월 근태기록 다운로드 완료!`);
  } catch (e) {
    console.error(e);
    toast.error("근태기록 조회에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}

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
