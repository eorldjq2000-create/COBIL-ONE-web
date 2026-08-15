import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";

export async function exportWarehouseData(
  cc: string,
  listId: string,
  listName: string,
  setIsExporting: (val: string | null) => void
) {
  setIsExporting(listId);
  try {
    const XLSX = await import("xlsx");
    const snap = await getDocs(collection(db, "Companies", cc, "Lists", listId, "Items"));
    const items = snap.docs.map((doc) => {
      const d = doc.data();
      return {
        "자재 ID": doc.id,
        "자재명": d.item_name || "",
        "현재고": d.quantity || 0,
        "안전재고": d.safety_stock || 0,
        "단위": d.unit || "개",
        "위치/구역": d.location || "",
        "최종수정": d.updated_at ? new Date(d.updated_at.seconds * 1000).toLocaleString() : "",
      };
    });
    if (items.length === 0) {
      toast.error(`"${listName}" 창고에 자재 데이터가 없습니다.`);
      return;
    }
    const ws = XLSX.utils.json_to_sheet(items);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "자재목록");
    XLSX.writeFile(wb, `[자재백업]_${listName}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success(`"${listName}" 자재 내역 엑셀 다운로드 완료!`);
  } catch (e) {
    console.error(e);
    toast.error("자재 데이터 로드에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}

export async function exportAllWarehousesData(
  cc: string,
  targetLists: any[],
  setIsExporting: (val: string | null) => void
) {
  if (targetLists.length === 0) return;
  setIsExporting("all_warehouses");
  try {
    const XLSX = await import("xlsx");
    const workbook = XLSX.utils.book_new();
    for (const l of targetLists) {
      const snap = await getDocs(collection(db, "Companies", cc, "Lists", l.list_id, "Items"));
      const items = snap.docs.map((doc) => {
        const d = doc.data();
        return {
          "자재 ID": doc.id,
          "자재명": d.item_name || "",
          "현재고": d.quantity || 0,
          "안전재고": d.safety_stock || 0,
          "단위": d.unit || "개",
          "위치/구역": d.location || "",
          "최종수정": d.updated_at ? new Date(d.updated_at.seconds * 1000).toLocaleString() : "",
        };
      });
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.json_to_sheet(items.length > 0 ? items : [{ "자재 ID": "데이터 없음" }]),
        l.list_name.slice(0, 30)
      );
    }
    XLSX.writeFile(workbook, `[전체창고통합백업]_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success("전체 창고 자재 내역 통합 엑셀 다운로드 완료!");
  } catch (e) {
    console.error(e);
    toast.error("통합 자재 데이터 로드에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}
