import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { toast } from "sonner";
import { loadExcelJsEngine } from "@/lib/excel/excelEngine";

import type ExcelJS from "exceljs";

async function saveExcelFile(workbook: ExcelJS.Workbook, fileName: string) {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  window.URL.revokeObjectURL(url);
}

export async function exportWarehouseData(
  cc: string,
  listId: string,
  listName: string,
  setIsExporting: (val: string | null) => void
) {
  if (isLocalInstallMode() || !db) {
    toast.info("로컬 백업은 설정 > 백업 관리에서 내려받을 수 있습니다.");
    return;
  }
  setIsExporting(listId);
  try {
    const snap = await getDocs(collection(db, "Companies", cc, "Lists", listId, "Items"));
    if (snap.empty) {
      toast.error(`"${listName}" 창고에 자재 데이터가 없습니다.`);
      return;
    }
    const headers = [
      "자재 ID",
      "자재명",
      "현재고",
      "안전재고",
      "단위",
      "위치/구역",
      "최종수정",
    ];
    const rows = snap.docs.map((doc) => {
      const d = doc.data();
      return [
        doc.id,
        d.item_name || "",
        d.quantity ?? 0,
        d.safety_stock ?? 0,
        d.unit || "개",
        d.location || "-",
        d.updated_at ? (d.updated_at.toDate ? d.updated_at.toDate().toLocaleString(undefined, { timeZone: 'Asia/Seoul' }) : String(d.updated_at)) : "-",
      ];
    });

    const ExcelJS = await loadExcelJsEngine("excel-export-wh");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet(listName.slice(0, 30));
    worksheet.addRow(headers);
    rows.forEach((r) => worksheet.addRow(r));

    await saveExcelFile(workbook, `${listName}_자재목록.xlsx`);
    toast.success(`"${listName}" 자재 데이터 다운로드 완료!`);
  } catch (e) {
    console.error(e);
    toast.error("자재 데이터 로드에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}

export async function exportAllWarehousesData(
  cc: string,
  targetLists: { id?: string; list_id?: string; list_name?: string }[],
  setIsExporting: (val: string | null) => void
) {
  if (isLocalInstallMode() || !db || targetLists.length === 0) return;
  setIsExporting("all_warehouses");
  try {
    const ExcelJS = await loadExcelJsEngine("excel-export-all-wh");
    const workbook = new ExcelJS.Workbook();
    for (const l of targetLists) {
      const targetId = l.list_id || l.id || "";
      const snap = await getDocs(collection(db, "Companies", cc, "Lists", targetId, "Items"));
      const sheetName = (l.list_name || "Sheet").slice(0, 30);
      const worksheet = workbook.addWorksheet(sheetName);

      if (snap.empty) {
        worksheet.addRow(["자재 ID"]);
        worksheet.addRow(["데이터 없음"]);
      } else {
        const headers = [
          "자재 ID",
          "자재명",
          "현재고",
          "안전재고",
          "단위",
          "위치/구역",
          "최종수정",
        ];
        const rows = snap.docs.map((doc) => {
          const d = doc.data();
          return [
            doc.id,
            d.item_name || "",
            d.quantity || 0,
            d.safety_stock || 0,
            d.unit || "개",
            d.location || "",
            d.updated_at ? new Date(d.updated_at.seconds * 1000).toLocaleString(undefined, { timeZone: 'Asia/Seoul' }) : "",
          ];
        });
        worksheet.addRow(headers);
        worksheet.addRows(rows);
      }
    }
    await saveExcelFile(
      workbook,
      `[전체창고통합백업]_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
    toast.success("전체 창고 자재 내역 통합 엑셀 다운로드 완료!");
  } catch (e) {
    console.error(e);
    toast.error("통합 자재 데이터 로드에 실패했습니다.");
  } finally {
    setIsExporting(null);
  }
}
