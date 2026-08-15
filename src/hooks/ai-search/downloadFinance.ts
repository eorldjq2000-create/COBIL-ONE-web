import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";

export async function exportExpensesData(
  cc: string,
  setIsExporting: (val: string | null) => void
) {
  setIsExporting("expenses");
  try {
    const XLSX = await import("xlsx");
    const snap = await getDocs(collection(db, "Companies", cc, "Expenses"));
    const expenses = snap.docs.map((doc) => {
      const d = doc.data();
      return {
        "전표 ID": doc.id,
        "지출일자": d.date || "",
        "구분": d.category === "FIXED" ? "고정비" : "변동비",
        "항목명": d.name || "",
        "지출금액": d.amount || 0,
        "비고": d.memo || "",
        "지점 ID": d.branch_id || "본사/공용",
      };
    });
    if (expenses.length === 0) {
      toast.error("다운로드할 세무/지출 내역이 없습니다.");
      return;
    }
    const ws = XLSX.utils.json_to_sheet(expenses);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "세무지출내역");
    XLSX.writeFile(wb, `[세무백업]_지출내역_${new Date().toISOString().slice(0, 10)}.xlsx`);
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
    const XLSX = await import("xlsx");
    const snap = await getDocs(collection(db, "Companies", cc, "JournalEntries"));
    const filtered = snap.docs
      .map((doc) => ({ id: doc.id, ...(doc.data() as any) }))
      .filter((e: any) => {
        if (!e.date) return false;
        const m = parseInt(e.date.split("-")[1]);
        return m >= startM && m <= endM;
      });
    if (filtered.length === 0) {
      toast.error(`${startM}월부터 ${endM}월 사이의 전표 데이터가 존재하지 않습니다.`);
      return;
    }
    const formatted = filtered.map((e: any) => ({
      "전표 일자": e.date || "",
      "차변 계정": e.debitAccount || "",
      "차변 금액": e.debitAmount || 0,
      "대변 계정": e.creditAccount || "",
      "대변 금액": e.creditAmount || 0,
      "적요/설명": e.description || "",
      "등록 일시": e.created_at
        ? new Date(e.created_at.seconds * 1000).toLocaleString()
        : "",
    }));
    const ws = XLSX.utils.json_to_sheet(formatted);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "일반전표");
    XLSX.writeFile(wb, `[전표백업]_${startM}월_${endM}월_일반전표.xlsx`);
    toast.success(`${startM}월 ~ ${endM}월 일반전표 내역 다운로드 완료!`);
  } catch (e) {
    console.error(e);
    toast.error("전표 데이터 수급에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}
