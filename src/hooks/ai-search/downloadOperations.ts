import { collection, getDocs, limit, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { toast } from "sonner";
import { loadExcelJsEngine } from "@/lib/excel/excelEngine";
import { downloadWorkbook } from "@/lib/excel/downloadWorkbook";
import { getScopedDocs } from "@/lib/branch/clientScope";

export { exportProductionOrdersData, exportBOMData } from "./downloadProductionAndBom";

export async function exportSalesOrdersData(
  cc: string,
  setIsExporting: (val: string | null) => void
) {
  if (isLocalInstallMode() || !db) {
    toast.info("로컬 백업은 설정 > 백업 관리에서 내려받을 수 있습니다.");
    return;
  }
  setIsExporting("sales");
  try {
    const [salesSnap, ordersSnap] = await Promise.all([
      getScopedDocs(query(collection(db, "Companies", cc, "SalesOrders"), limit(100)), { limit: 100 }),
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
    if (salesSnap.docs.length >= 100) toast.info("최대 100건만 내려받았습니다.");
    toast.success("수발주현황 다운로드 완료!");
  } catch (e) {
    console.error(e);
    toast.error("영업 데이터 조회에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}

export async function exportClientsData(
  cc: string,
  setIsExporting: (val: string | null) => void
) {
  if (isLocalInstallMode() || !db) {
    toast.info("로컬 백업은 설정 > 백업 관리에서 내려받을 수 있습니다.");
    return;
  }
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

    const snap = await getDocs(query(collection(db, "Companies", cc, "Clients"), limit(100)));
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
    if (snap.docs.length >= 100) toast.info("최대 100건만 내려받았습니다.");
    toast.success("거래처 목록 다운로드 완료!");
  } catch (e) {
    console.error(e);
    toast.error("거래처 데이터 조회에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}
