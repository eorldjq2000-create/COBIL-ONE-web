import { collection, query, where, getDocs, orderBy } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { toast } from "sonner";
import { loadExcelJsEngine } from "./excelEngine";

export const exportToExcel = async (
  listId: string, 
  folderId: string, 
  folderName: string, 
  folderType: "GENERAL" | "CONSUMABLE" = "GENERAL",
  company_code: string | null = null
) => {
  try {
    if (isLocalInstallMode() || !company_code || !db) {
      toast.error("회사 코드가 필요합니다.");
      return;
    }
    let q;
    const itemsRef = collection(db, "Companies", company_code, "Lists", listId, "Items");
    if (folderId === "all") {
      q = query(itemsRef, orderBy("item_name"));
    } else {
      q = query(itemsRef, where("folder_id", "==", folderId), orderBy("item_name"));
    }

    const snapshot = await getDocs(q);
    if (snapshot.empty) {
      toast.error("다운로드할 데이터가 없습니다.");
      return;
    }

    const ExcelJS = await loadExcelJsEngine("excel-load");
    const workbook = new ExcelJS.Workbook();
    const safeName = folderName.replace(/[\[\]\*\\\?\/\:]/g, "").substring(0, 31) || "Sheet1";
    const worksheet = workbook.addWorksheet(safeName);

    const headerNames = ['자재명', '바코드(SKU)'];
    if (folderType === "CONSUMABLE") headerNames.push('유통기한');
    headerNames.push('상태', '수량', '단위', '안전재고', '단가');

    const headerRow = worksheet.addRow(headerNames);
    headerRow.eachCell((cell: any) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F81BD' } };
      cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    const safeNum = (val: any) => {
      if (typeof val === 'string' && val.trim() !== '') {
        const num = Number(val);
        if (!isNaN(num) && String(num) === val.trim()) return num;
      }
      return val || "";
    };

    const listItems: any[] = [];
    snapshot.forEach(docSnap => {
      const data = docSnap.data() as any;
      const rowData = [
        safeNum(data.item_name),
        safeNum(data.sku_code)
      ];
      if (folderType === "CONSUMABLE") rowData.push(data.expiration_date || "");
      rowData.push(
        data.status || "",
        Number(data.quantity) || 0,
        data.unit || "개",
        Number(data.safety_stock) || 0,
        Number(data.price) || 0
      );
      listItems.push(rowData);
    });

    worksheet.addRows(listItems);

    worksheet.eachRow((row: any, rowNumber: number) => {
      if (rowNumber > 1) {
        row.eachCell((cell: any) => {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        });
      }
    });

    worksheet.autoFilter = `A1:${String.fromCharCode(64 + headerNames.length)}${listItems.length + 1}`;

    const cols = [{ width: 25 }, { width: 15 }];
    if (folderType === "CONSUMABLE") cols.push({ width: 15 });
    cols.push({ width: 10 }, { width: 10 }, { width: 10 }, { width: 15 }, { width: 15 });
    worksheet.columns = cols;

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${folderName}_재고목록.xlsx`;
    anchor.click();
    window.URL.revokeObjectURL(url);

    toast.success("엑셀 다운로드 완료!");
  } catch (error: any) {
    console.error("Excel Export Error:", error);
    if (error.message && error.message.includes("FAILED_PRECONDITION")) {
      toast.error("데이터베이스 색인(Index)이 필요합니다. 화면 아래 자재 목록을 확인해주세요.");
    } else {
      toast.error("엑셀 다운로드 중 오류가 발생했습니다.");
    }
  }
};
