import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";
import { loadExcelJsEngine } from "@/lib/excel/excelEngine";
import { downloadWorkbook } from "@/lib/excel/downloadWorkbook";

export async function exportSalesOrdersData(
  cc: string,
  setIsExporting: (val: string | null) => void
) {
  setIsExporting("sales");
  try {
    const [salesSnap, ordersSnap] = await Promise.all([
      getDocs(collection(db, "Companies", cc, "SalesOrders")),
      getDocs(collection(db, "Companies", cc, "Orders")),
    ]);
    interface SalesMergedItem {
      type: string;
      id?: string;
      order_number?: string;
      client_name?: string;
      date?: string;
      order_date?: string;
      item_name?: string;
      quantity?: number;
      price?: number;
      total_amount?: number;
      status?: string;
    }

    const merged: SalesMergedItem[] = [
      ...salesSnap.docs.map((doc) => ({ type: "수주", id: doc.id, ...(doc.data() as object) } as SalesMergedItem)),
      ...ordersSnap.docs.map((doc) => ({ type: "발주", id: doc.id, ...(doc.data() as object) } as SalesMergedItem)),
    ];
    if (merged.length === 0) {
      toast.error("주문서/수발주 데이터가 존재하지 않습니다.");
      return;
    }
    const headers = [
      "구분",
      "주문번호",
      "거래처명",
      "일자",
      "자재명",
      "수량",
      "단가",
      "합계금액",
      "상태",
    ];
    const rows = merged.map((d) => [
      d.type,
      d.order_number || d.id || "",
      d.client_name || "",
      d.date || d.order_date || "",
      d.item_name || "",
      d.quantity || 0,
      d.price || 0,
      d.total_amount || (d.quantity || 0) * (d.price || 0),
      d.status || "대기",
    ]);

    const ExcelJS = await loadExcelJsEngine("excel-export-sales");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("수발주현황");
    worksheet.addRow(headers);
    worksheet.addRows(rows);

    await downloadWorkbook(workbook, `[영업백업]_주문_수발주현황.xlsx`);
    toast.success("수발주현황 다운로드 완료!");
  } catch (e) {
    console.error(e);
    toast.error("영업 데이터 조회에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}

export async function exportProductionOrdersData(
  cc: string,
  setIsExporting: (val: string | null) => void
) {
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

    const snap = await getDocs(collection(db, "Companies", cc, "ProductionOrders"));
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

    const snap = await getDocs(collection(db, "Companies", cc, "BOM"));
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

export async function exportClientsData(
  cc: string,
  setIsExporting: (val: string | null) => void
) {
  setIsExporting("client");
  try {
    interface ClientItem {
      client_code?: string;
      client_name?: string;
      ceo_name?: string;
      business_number?: string;
      phone?: string;
      address?: string;
      type?: string;
    }

    const snap = await getDocs(collection(db, "Companies", cc, "Clients"));
    const data = snap.docs.map((doc) => doc.data() as ClientItem);
    if (data.length === 0) {
      toast.error("거래처 데이터가 존재하지 않습니다.");
      return;
    }
    const headers = [
      "거래처 코드",
      "거래처명",
      "대표자명",
      "사업자번호",
      "연락처",
      "주소",
      "구분",
    ];
    const rows = data.map((d) => [
      d.client_code || "",
      d.client_name || "",
      d.ceo_name || "",
      d.business_number || "",
      d.phone || "",
      d.address || "",
      d.type || "영업/매출",
    ]);

    const ExcelJS = await loadExcelJsEngine("excel-export-clients");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("거래처목록");
    worksheet.addRow(headers);
    worksheet.addRows(rows);

    await downloadWorkbook(workbook, `[마스터백업]_거래처목록.xlsx`);
    toast.success("거래처 목록 다운로드 완료!");
  } catch (e) {
    console.error(e);
    toast.error("거래처 데이터 조회에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}
