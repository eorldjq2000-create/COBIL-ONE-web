import { collection, query, where, getDocs, orderBy, writeBatch, doc, serverTimestamp } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { toast } from "sonner"

export const exportToExcel = async (
  listId: string, 
  folderId: string, 
  folderName: string, 
  folderType: "GENERAL" | "CONSUMABLE" = "GENERAL",
  company_code: string | null = null
) => {
  try {
    if (!company_code) {
      toast.error("회사 코드가 필요합니다.")
      return
    }
    let q;
    const itemsRef = collection(db, "Companies", company_code, "Lists", listId, "Items")
    if (folderId === "all") {
      q = query(itemsRef, orderBy("item_name"))
    } else {
      q = query(itemsRef, where("folder_id", "==", folderId), orderBy("item_name"))
    }

    const snapshot = await getDocs(q)
    if (snapshot.empty) {
      toast.error("다운로드할 데이터가 없습니다.")
      return
    }

    // Load ExcelJS from CDN
    if (!(window as any).ExcelJS) {
      toast.loading("고급 엑셀 엔진을 불러오는 중입니다...", { id: "excel-load" });
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js";
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("엑셀 엔진 로드 실패"));
        document.head.appendChild(script);
      });
      toast.dismiss("excel-load");
    }

    const ExcelJS = (window as any).ExcelJS;
    if (!ExcelJS) throw new Error("ExcelJS 라이브러리를 찾을 수 없습니다.");

    const workbook = new ExcelJS.Workbook();
    let safeName = folderName.replace(/[\[\]\*\\\?\/\:]/g, "").substring(0, 31) || "Sheet1";
    const worksheet = workbook.addWorksheet(safeName);

    // Columns setup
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

    // Apply consistent left alignment to all data rows
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber > 1) { // Skip header
        row.eachCell((cell) => {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        });
      }
    });

    worksheet.autoFilter = `A1:${String.fromCharCode(64 + headerNames.length)}${listItems.length + 1}`;

    const cols = [{ width: 25 }, { width: 15 }];
    if (folderType === "CONSUMABLE") cols.push({ width: 15 });
    cols.push({ width: 10 }, { width: 10 }, { width: 10 }, { width: 15 }, { width: 15 });
    worksheet.columns = cols;

    // Download the file
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${folderName}_재고목록.xlsx`;
    anchor.click();
    window.URL.revokeObjectURL(url);

    toast.success("엑셀 다운로드 완료!")
  } catch (error: any) {
    console.error("Excel Export Error:", error)
    if (error.message && error.message.includes("FAILED_PRECONDITION")) {
      toast.error("데이터베이스 색인(Index)이 필요합니다. 화면 아래 자재 목록을 확인해주세요.")
    } else {
      toast.error("엑셀 다운로드 중 오류가 발생했습니다.")
    }
  }
}

export const downloadExcelTemplate = async (folderType: "GENERAL" | "CONSUMABLE" = "GENERAL") => {
  try {
    if (!(window as any).ExcelJS) {
      toast.loading("고급 엑셀 엔진을 불러오는 중입니다...", { id: "excel-load" });
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js";
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("엑셀 엔진 로드 실패"));
        document.head.appendChild(script);
      });
      toast.dismiss("excel-load");
    }

    const ExcelJS = (window as any).ExcelJS;
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("업로드양식");

    const headerNames = ['자재명', '바코드(SKU)'];
    if (folderType === "CONSUMABLE") headerNames.push('유통기한');
    headerNames.push('상태', '수량', '단위', '안전재고', '단가');

    const headerRow = worksheet.addRow(headerNames);
    headerRow.eachCell((cell: any) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F81BD' } };
      cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    const cols = [{ width: 25 }, { width: 15 }];
    if (folderType === "CONSUMABLE") cols.push({ width: 15 });
    cols.push({ width: 10 }, { width: 10 }, { width: 10 }, { width: 15 }, { width: 15 });
    worksheet.columns = cols;

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    const typeStr = folderType === "CONSUMABLE" ? "소모품" : "일반자재";
    anchor.download = `${typeStr}_업로드양식.xlsx`;
    anchor.click();
    window.URL.revokeObjectURL(url);
    
  } catch (error) {
    console.error("Excel Template Error:", error);
    toast.error("양식 다운로드 중 오류가 발생했습니다.");
  }
}

export const importFromExcel = async (
  e: React.ChangeEvent<HTMLInputElement>, 
  listId: string, 
  folderId: string, 
  company_code: string | null,
  folderType: "GENERAL" | "CONSUMABLE" = "GENERAL"
) => {
  const file = e.target.files?.[0]
  if (!file) return

  // Reset input value so same file can be uploaded again if needed
  e.target.value = ""

  try {
    toast.info("엑셀 데이터를 처리하는 중입니다...")
    const XLSX = await import("xlsx")
    const data = await file.arrayBuffer()
    const workbook = XLSX.read(data)
    const worksheet = workbook.Sheets[workbook.SheetNames[0]]
    const jsonData = XLSX.utils.sheet_to_json(worksheet) as any[]

    if (jsonData.length === 0) {
      toast.error("엑셀 파일에 데이터가 없습니다.")
      return
    }

    if (!company_code) {
      toast.error("회사 코드가 필요합니다.")
      return
    }
    const itemsRef = collection(db, "Companies", company_code, "Lists", listId, "Items")
    
    // 1. 기존 데이터 모두 불러오기 (중복 검사용)
    const existingSnapshot = await getDocs(itemsRef)
    const existingItems = existingSnapshot.docs.map(doc => ({
      id: doc.id,
      item_name: doc.data().item_name,
      sku_code: doc.data().sku_code,
      quantity: doc.data().quantity || 0,
      safety_stock: doc.data().safety_stock || 10
    }))

    const batch = writeBatch(db)
    let countNew = 0
    let countUpdate = 0
    const targetFolderId = folderId === "all" ? "unassigned" : folderId

    jsonData.forEach((row) => {
      const itemName = String(row["자재명"] || row["item_name"] || "").trim()
      if (!itemName) return // Skip rows without name

      const skuCode = String(row["바코드(SKU)"] || row["바코드"] || row["sku_code"] || "").trim()
      const expirationDate = String(row["유통기한"] || row["expiration_date"] || "").trim()
      const qty = Number(row["수량"] || row["quantity"]) || 0
      const safety = Number(row["안전재고"] || row["safety_stock"]) || 10
      const price = Number(row["단가"] || row["price"]) || 0

      // 중복 체크 로직 (이름과 바코드가 모두 일치하는 항목 찾기)
      const existingMatch = existingItems.find(
        i => i.item_name === itemName && i.sku_code === skuCode
      )

      if (existingMatch) {
        // 기존 아이템 업데이트 (수량 합산)
        const newQty = existingMatch.quantity + qty
        const newSafety = safety // 최신 엑셀의 안전재고 값으로 덮어씀 (또는 유지)
        
        let status = "정상"
        if (newQty === 0) status = "품절"
        else if (newQty < newSafety) status = "부족"

        let updateData: any = {
          quantity: newQty,
          safety_stock: newSafety,
          status: status,
          price: price, // 최신 엑셀 단가 덮어쓰기
          updated_at: serverTimestamp()
        }
        
        if (folderType === "CONSUMABLE" && expirationDate) {
          updateData.expiration_date = expirationDate
        }

        batch.update(doc(itemsRef, existingMatch.id), updateData)
        
        // 메모리 상의 기존 데이터도 업데이트 (엑셀 내에 동일한 항목이 여러 줄 있을 경우를 대비)
        existingMatch.quantity = newQty
        existingMatch.safety_stock = newSafety
        countUpdate++
      } else {
        // 새 아이템 추가
        let status = "정상"
        if (qty === 0) status = "품절"
        else if (qty < safety) status = "부족"

        const newDocRef = doc(itemsRef)
        let insertData: any = {
          company_code: company_code || null,
          folder_id: targetFolderId,
          item_name: itemName,
          sku_code: skuCode,
          quantity: qty,
          unit: String(row["단위"] || row["unit"] || "개"),
          safety_stock: safety,
          price: price,
          status: status,
          updated_at: serverTimestamp()
        }
        
        if (folderType === "CONSUMABLE" && expirationDate) {
          insertData.expiration_date = expirationDate
        }

        batch.set(newDocRef, insertData)

        // 새로 추가된 항목도 메모리에 넣어서 이후 줄에서 중복 처리될 수 있게 함
        existingItems.push({
          id: newDocRef.id,
          item_name: itemName,
          sku_code: skuCode,
          quantity: qty,
          safety_stock: safety
        })
        countNew++
      }
    })

    const totalProcessed = countNew + countUpdate
    if (totalProcessed > 0) {
      await batch.commit()
      toast.success(`총 ${totalProcessed}건 처리 완료! (신규: ${countNew}건, 기존 수량합산: ${countUpdate}건)`)
    } else {
      toast.error("유효한 자재 데이터(자재명)를 찾을 수 없습니다.")
    }
  } catch (error) {
    console.error("Excel Import Error:", error)
    toast.error("엑셀 업로드 중 오류가 발생했습니다. 양식을 확인해주세요.")
  }
}


// ==========================================
// 확장 모듈용 엑셀 업로드/다운로드 유틸리티
// ==========================================

export const parseExcelFile = async (e: React.ChangeEvent<HTMLInputElement>): Promise<any[]> => {
  return new Promise((resolve, reject) => {
    const file = e.target.files?.[0];
    if (!file) {
      reject(new Error("파일이 선택되지 않았습니다."));
      return;
    }
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const XLSX = await import("xlsx");
        const wb = XLSX.read(bstr, { type: "binary" });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws);
        resolve(data);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = (err) => reject(err);
    reader.readAsBinaryString(file);
    
    // 파일 인풋 초기화
    e.target.value = '';
  });
};

export const downloadModuleExcelTemplate = async (moduleType: 'SALES' | 'PRODUCTION' | 'FINANCE') => {
  try {
    // Load ExcelJS from CDN if not present
    if (!(window as any).ExcelJS) {
      toast.loading("엑셀 엔진을 불러오는 중입니다...", { id: "excel-load-tpl" });
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js";
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("엑셀 엔진 로드 실패"));
        document.head.appendChild(script);
      });
      toast.dismiss("excel-load-tpl");
    }

    const ExcelJS = (window as any).ExcelJS;
    if (!ExcelJS) throw new Error("ExcelJS 라이브러리를 찾을 수 없습니다.");

    const workbook = new ExcelJS.Workbook();
    let sheetName = "Sheet1";
    let headers: string[] = [];
    let exampleData: any[] = [];

    if (moduleType === 'SALES') {
      sheetName = "영업_구매_업로드양식";
      headers = ['구분', '거래처명', '주문명', '금액', '상태', '메모'];
      exampleData = [
        ['SALE', 'A물산', 'A물산 7월 수주건', 1500000, 'PENDING', '빠른 배송 요망'],
        ['PURCHASE', 'B전자', 'B전자 부품 발주', 800000, 'APPROVED', '']
      ];
    } else if (moduleType === 'PRODUCTION') {
      sheetName = "생산지시_업로드양식";
      headers = ['제품명', '계획수량', '창고아이디', '상태'];
      exampleData = [
        ['제품A', 100, 'ALL', 'PLANNED'],
        ['제품B', 50, '', 'IN_PROGRESS']
      ];
    } else if (moduleType === 'FINANCE') {
      sheetName = "일반전표_업로드양식";
      headers = ['날짜', '적요', '계정과목', '차변금액', '대변금액', '거래처'];
      exampleData = [
        ['2026-07-12', 'A물산 외상대금 입금', '보통예금', 1500000, 0, 'A물산'],
        ['2026-07-12', 'A물산 외상대금 입금', '외상매출금', 0, 1500000, 'A물산']
      ];
    }

    const worksheet = workbook.addWorksheet(sheetName);
    const headerRow = worksheet.addRow(headers);
    headerRow.eachCell((cell: any) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F81BD' } };
      cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    worksheet.addRows(exampleData);

    worksheet.eachRow((row: any, rowNumber: number) => {
      if (rowNumber > 1) {
        row.eachCell((cell: any) => {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        });
      }
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sheetName}.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    console.error(err);
    toast.error("업로드 양식 다운로드 실패");
  }
};
