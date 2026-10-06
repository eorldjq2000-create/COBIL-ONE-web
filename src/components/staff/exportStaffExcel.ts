import { StaffUser } from "@/hooks/useStaffManagement";
import { toast } from "sonner";
import { logPiiDownload } from "@/lib/audit/accessBeacon";

export async function exportStaffToExcel(staff: StaffUser[], filterMarketingOnly = false) {
  const targetStaff = filterMarketingOnly ? staff.filter((s) => s.marketing_consent) : staff;
  if (!(await logPiiDownload('dl.staff', { ids: targetStaff.map((s) => s.uid).slice(0, 50), count: targetStaff.length }))) return;

  const BOM = "\uFEFF";
  const headers = ["이름", "이메일", "지점", "직급", "근무형태", "승인여부", "마케팅동의", "동의일시"];

  const rows = targetStaff.map((s) => {
    let consentDateStr = "-";
    if (s.marketing_consent_date) {
      if (s.marketing_consent_date.toDate) {
        consentDateStr = s.marketing_consent_date.toDate().toISOString().split("T")[0];
      } else if (typeof s.marketing_consent_date === "string") {
        consentDateStr = s.marketing_consent_date.split("T")[0];
      }
    }
    return [
      s.user_name,
      s.email,
      s.branch || "본사",
      s.rank || "사원",
      s.work_type || "근무자",
      s.is_approved ? "승인됨" : "대기중",
      s.marketing_consent ? "동의" : "미동의",
      consentDateStr,
    ];
  });

  const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob([BOM + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const filenamePrefix = filterMarketingOnly ? "코빌원_마케팅_동의자_명단" : "코빌원_전체_임직원_목록";
  link.download = `${filenamePrefix}_${new Date().toISOString().split("T")[0]}.csv`;
  link.click();
  URL.revokeObjectURL(url);
  toast.success(
    filterMarketingOnly
      ? "마케팅 동의자 명단이 다운로드되었습니다."
      : "임직원 데이터가 다운로드되었습니다."
  );
}
