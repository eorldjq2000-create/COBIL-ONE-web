import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";

export async function exportSalesOrdersData(
  cc: string,
  setIsExporting: (val: string | null) => void
) {
  setIsExporting("sales");
  try {
    const XLSX = await import("xlsx");
    const [salesSnap, ordersSnap] = await Promise.all([
      getDocs(collection(db, "Companies", cc, "SalesOrders")),
      getDocs(collection(db, "Companies", cc, "Orders")),
    ]);
    const merged = [
      ...salesSnap.docs.map((doc) => ({ type: "수주", ...(doc.data() as any) })),
      ...ordersSnap.docs.map((doc) => ({ type: "발주", ...(doc.data() as any) })),
    ];
    if (merged.length === 0) {
      toast.error("주문서/수발주 데이터가 존재하지 않습니다.");
      return;
    }
    const formatted = merged.map((d: any) => ({
      "구분": d.type,
      "주문번호": d.order_number || d.id || "",
      "거래처명": d.client_name || "",
      "일자": d.date || d.order_date || "",
      "자재명": d.item_name || "",
      "수량": d.quantity || 0,
      "단가": d.price || 0,
      "합계금액": d.total_amount || (d.quantity || 0) * (d.price || 0),
      "상태": d.status || "대기",
    }));
    const ws = XLSX.utils.json_to_sheet(formatted);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "수발주현황");
    XLSX.writeFile(wb, `[영업백업]_주문_수발주현황.xlsx`);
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
    const XLSX = await import("xlsx");
    const snap = await getDocs(collection(db, "Companies", cc, "ProductionOrders"));
    const data = snap.docs.map((doc) => doc.data());
    if (data.length === 0) {
      toast.error("생산지시 데이터가 존재하지 않습니다.");
      return;
    }
    const formatted = data.map((d: any) => ({
      "지시 번호": d.instruction_number || "",
      "생산 제품": d.product_name || "",
      "목표 수량": d.target_quantity || 0,
      "완료 수량": d.completed_quantity || 0,
      "시작 예정일": d.start_date || "",
      "지시 상태": d.status || "대기",
      "비고": d.memo || "",
    }));
    const ws = XLSX.utils.json_to_sheet(formatted);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "생산지시");
    XLSX.writeFile(wb, `[생산백업]_생산지시현황.xlsx`);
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
    const XLSX = await import("xlsx");
    const snap = await getDocs(collection(db, "Companies", cc, "BOM"));
    const data = snap.docs.map((doc) => doc.data());
    if (data.length === 0) {
      toast.error("BOM 데이터가 존재하지 않습니다.");
      return;
    }
    const formatted = data.map((d: any) => ({
      "모품목명": d.parent_item_name || "",
      "자품목명": d.child_item_name || "",
      "소요량": d.dosage || 0,
      "단위": d.unit || "개",
      "BOM 레벨": d.level || 1,
      "메모": d.memo || "",
    }));
    const ws = XLSX.utils.json_to_sheet(formatted);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "BOM목록");
    XLSX.writeFile(wb, `[생산백업]_BOM목록.xlsx`);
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
    const XLSX = await import("xlsx");
    const snap = await getDocs(collection(db, "Companies", cc, "Clients"));
    const data = snap.docs.map((doc) => doc.data());
    if (data.length === 0) {
      toast.error("거래처 데이터가 존재하지 않습니다.");
      return;
    }
    const formatted = data.map((d: any) => ({
      "거래처 코드": d.client_code || "",
      "거래처명": d.client_name || "",
      "대표자명": d.ceo_name || "",
      "사업자번호": d.business_number || "",
      "연락처": d.phone || "",
      "주소": d.address || "",
      "구분": d.type || "영업/매출",
    }));
    const ws = XLSX.utils.json_to_sheet(formatted);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "거래처목록");
    XLSX.writeFile(wb, `[마스터백업]_거래처목록.xlsx`);
    toast.success("거래처 목록 다운로드 완료!");
  } catch (e) {
    console.error(e);
    toast.error("거래처 데이터 조회에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}
