import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";
import { loadExcelJsEngine } from "@/lib/excel/excelEngine";

export async function exportExpensesData(
  cc: string,
  setIsExporting: (val: string | null) => void
) {
  setIsExporting("expenses");
  try {
    const snap = await getDocs(collection(db, "Companies", cc, "Expenses"));
    const expenses = snap.docs.map((doc) => {
      const d = doc.data();
      return [
        doc.id,
        d.date || "",
        d.category === "FIXED" ? "고정비" : "변동비",
        d.name || "",
        d.amount || 0,
        d.memo || "",
        d.branch_id || "본사/공용",
      ];
    });
    if (expenses.length === 0) {
      toast.error("다운로드할 세무/지출 내역이 없습니다.");
      return;
    }
    const ExcelJS = await loadExcelJsEngine("excel-load-expenses");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("세무지출내역");
    const headers = ["전표 ID", "지출일자", "구분", "항목명", "지출금액", "비고", "지점 ID"];
    worksheet.addRow(headers);
    worksheet.addRows(expenses);

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `[세무백업]_지출내역_${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);

    toast.success("세무/지출 백업 엑셀 다운로드 완료!");
  } catch (e) {
    console.error(e);
    toast.error("세무 데이터 로드에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}

export async function exportJournalEntriesData(
  cc: string,
  startM: number,
  endM: number,
  setIsExporting: (val: string | null) => void
) {
  setIsExporting("journal");
  try {
    interface JournalEntryItem {
      id: string;
      date?: string;
      debitAccount?: string;
      debitAmount?: number;
      creditAccount?: string;
      creditAmount?: number;
      description?: string;
      created_at?: { seconds?: number; toDate?: () => Date };
    }

    const snap = await getDocs(collection(db, "Companies", cc, "JournalEntries"));
    const filtered = snap.docs
      .map((doc) => ({ id: doc.id, ...(doc.data() as object) } as JournalEntryItem))
      .filter((e) => {
        if (!e.date) return false;
        const m = parseInt(e.date.split("-")[1]);
        return m >= startM && m <= endM;
      });
    if (filtered.length === 0) {
      toast.error(`${startM}월부터 ${endM}월 사이의 전표 데이터가 존재하지 않습니다.`);
      return;
    }
    const formatted = filtered.map((e) => [
      e.date || "",
      e.debitAccount || "",
      e.debitAmount || 0,
      e.creditAccount || "",
      e.creditAmount || 0,
      e.description || "",
      e.created_at
        ? (e.created_at.toDate ? e.created_at.toDate().toLocaleString() : (e.created_at.seconds ? new Date(e.created_at.seconds * 1000).toLocaleString() : ""))
        : "",
    ]);
    const ExcelJS = await loadExcelJsEngine("excel-load-journal");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("일반전표");
    const headers = ["전표 일자", "차변 계정", "차변 금액", "대변 계정", "대변 금액", "적요/설명", "등록 일시"];
    worksheet.addRow(headers);
    worksheet.addRows(formatted);

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `[전표백업]_${startM}월_${endM}월_일반전표.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);

    toast.success(`${startM}월 ~ ${endM}월 일반전표 내역 다운로드 완료!`);
  } catch (e) {
    console.error(e);
    toast.error("전표 데이터 수급에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}
