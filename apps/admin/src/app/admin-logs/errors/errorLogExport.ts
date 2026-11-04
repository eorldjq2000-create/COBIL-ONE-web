import { formatKstDateTime, formatKstDate } from "@/lib/kst";
import { ErrorLog } from "./errorLogTypes";

export function exportErrorLogsCsv(logs: ErrorLog[]): void {
  if (logs.length === 0) return;

  const headers = ["Error Message", "URL", "Count", "Company Code", "User ID", "IP", "User Agent", "First Seen", "Last Seen"];
  const rows = logs.map(l => {
    const compCode = l['companyCode'] || l.company_code || "-";
    return [
      `"${(l.message || "").replace(/"/g, '""')}"`,
      `"${(l.url || "").replace(/"/g, '""')}"`,
      l.count || 1,
      compCode,
      l.userId || "-",
      l.ip || "-",
      `"${(l.userAgent || "").replace(/"/g, '""')}"`,
      formatKstDateTime(l.createdAt, 'locale') || "-",
      formatKstDateTime(l.lastSeenAt, 'locale') || "-"
    ];
  });

  const csvContent = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", `error_logs_${formatKstDate(new Date())}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
