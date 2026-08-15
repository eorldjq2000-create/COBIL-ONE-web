import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";

export async function exportPayrollsData(
  cc: string,
  m: number,
  setIsExporting: (val: string | null) => void
) {
  setIsExporting("payroll");
  try {
    const XLSX = await import("xlsx");
    const targetMonth = `${new Date().getFullYear()}-${String(m).padStart(2, "0")}`;
    const snap = await getDocs(collection(db, "Companies", cc, "Payrolls"));
    const data = snap.docs.map((doc) => doc.data()).filter((d: any) => d.month === targetMonth);
    if (data.length === 0) {
      toast.error(`${m}월 급여대장 데이터가 존재하지 않습니다.`);
      return;
    }
    const formatted = data.map((d: any) => ({
      "귀속월": d.month || "",
      "사원명": d.employee_name || "",
      "기본급": d.base_salary || 0,
      "식대": d.meal_allowance || 0,
      "자가운전보조": d.vehicle_allowance || 0,
      "상여금": d.bonus || 0,
      "소득세": d.income_tax || 0,
      "국민연금": d.national_pension || 0,
      "건강보험": d.health_insurance || 0,
      "고용보험": d.employment_insurance || 0,
      "실지급액": d.net_pay || 0,
    }));
    const ws = XLSX.utils.json_to_sheet(formatted);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "급여대장");
    XLSX.writeFile(wb, `[인사백업]_급여대장_${targetMonth}.xlsx`);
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
  setIsExporting("attendance");
  try {
    const XLSX = await import("xlsx");
    const snap = await getDocs(collection(db, "Companies", cc, "Attendance"));
    const data = snap.docs.map((doc) => doc.data()).filter((d: any) => {
      if (!d.date) return false;
      return parseInt(d.date.split("-")[1]) === m;
    });
    if (data.length === 0) {
      toast.error(`${m}월 근태기록 데이터가 존재하지 않습니다.`);
      return;
    }
    const formatted = data.map((d: any) => ({
      "일자": d.date || "",
      "사원명": d.employee_name || "",
      "출근시간": d.clock_in || "",
      "퇴근시간": d.clock_out || "",
      "근무상태": d.status || "출근",
      "비고": d.memo || "",
    }));
    const ws = XLSX.utils.json_to_sheet(formatted);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "근태기록");
    XLSX.writeFile(wb, `[인사백업]_근태기록_${m}월.xlsx`);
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
  setIsExporting("leave");
  try {
    const XLSX = await import("xlsx");
    const snap = await getDocs(collection(db, "Companies", cc, "LeaveRequests"));
    const data = snap.docs.map((doc) => doc.data());
    if (data.length === 0) {
      toast.error("휴가신청 내역 데이터가 존재하지 않습니다.");
      return;
    }
    const formatted = data.map((d: any) => ({
      "기안자": d.employee_name || "",
      "휴가종류": d.leave_type || "",
      "시작일": d.start_date || "",
      "종료일": d.end_date || "",
      "사용시간/일수": d.duration || "",
      "결재상태": d.status || "대기",
      "사유": d.reason || "",
    }));
    const ws = XLSX.utils.json_to_sheet(formatted);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "휴가신청");
    XLSX.writeFile(wb, `[인사백업]_휴가신청내역.xlsx`);
    toast.success("휴가신청내역 다운로드 완료!");
  } catch (e) {
    console.error(e);
    toast.error("휴가신청내역 조회에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}
