import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\lib\excelUtils.ts"

new_code = """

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
    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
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
"""

with open(file_path, "a", encoding="utf-8") as f:
    f.write(new_code)
print("Appended new functions to excelUtils.ts")
