import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { toast } from "sonner";
import { loadExcelJsEngine } from "@/lib/excel/excelEngine";
import { downloadWorkbook } from "@/lib/excel/downloadWorkbook";
import { getScopedDocs } from "@/lib/branch/clientScope";

export async function exportProductionOrdersData(
  cc: string,
  setIsExporting: (val: string | null) => void
) {
  if (isLocalInstallMode() || !db) {
    toast.info("로컬 백업은 설정 > 백업 관리에서 내려받을 수 있습니다.");
    return;
  }
  setIsExporting("production");
  try {
    interface ProductionOrderItem {
      instruction_number?: string;
      product_name?: string;
      target_quantity?: number;
      completed_quantity?: number;
      start_date?: string;
      status?: string;
      memo?: string;
    }

    const snap = await getScopedDocs(collection(db, "Companies", cc, "ProductionOrders"));
    const data = snap.docs.map((doc) => doc.data() as ProductionOrderItem);
    if (data.length === 0) {
      toast.error("생산지시 데이터가 존재하지 않습니다.");
      return;
    }
    const headers = [
      "지시 번호",
      "생산 제품",
      "목표 수량",
      "완료 수량",
      "시작 예정일",
      "지시 상태",
      "비고",
    ];
    const rows = data.map((d) => [
      d.instruction_number || "",
      d.product_name || "",
      d.target_quantity || 0,
      d.completed_quantity || 0,
      d.start_date || "",
      d.status || "대기",
      d.memo || "",
    ]);

    const ExcelJS = await loadExcelJsEngine("excel-export-prod");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("생산지시");
    worksheet.addRow(headers);
    worksheet.addRows(rows);

    await downloadWorkbook(workbook, `[생산백업]_생산지시현황.xlsx`);
    toast.success("생산지시현황 다운로드 완료!");
  } catch (e) {
    console.error(e);
    toast.error("생산 데이터 조회에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}

export async function exportBOMData(
  cc: string,
  setIsExporting: (val: string | null) => void
) {
  if (isLocalInstallMode() || !db) {
    toast.info("로컬 백업은 설정 > 백업 관리에서 내려받을 수 있습니다.");
    return;
  }
  setIsExporting("bom");
  try {
    interface BomItem {
      parent_item_name?: string;
      child_item_name?: string;
      dosage?: number;
      unit?: string;
      level?: number;
      memo?: string;
    }

    const snap = await getScopedDocs(collection(db, "Companies", cc, "BOM"));
    const data = snap.docs.map((doc) => doc.data() as BomItem);
    if (data.length === 0) {
      toast.error("BOM 데이터가 존재하지 않습니다.");
      return;
    }
    const headers = ["모품목명", "자품목명", "소요량", "단위", "BOM 레벨", "메모"];
    const rows = data.map((d) => [
      d.parent_item_name || "",
      d.child_item_name || "",
      d.dosage || 0,
      d.unit || "개",
      d.level || 1,
      d.memo || "",
    ]);

    const ExcelJS = await loadExcelJsEngine("excel-export-bom");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("BOM목록");
    worksheet.addRow(headers);
    worksheet.addRows(rows);

    await downloadWorkbook(workbook, `[생산백업]_BOM목록.xlsx`);
    toast.success("BOM 목록 다운로드 완료!");
  } catch (e) {
    console.error(e);
    toast.error("BOM 데이터 조회에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}
