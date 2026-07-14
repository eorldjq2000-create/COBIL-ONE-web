import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\sales\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Add import for excelUtils
if "parseExcelFile" not in content:
    content = content.replace(
        "import * as XLSX from 'xlsx';",
        "import * as XLSX from 'xlsx';\nimport { parseExcelFile, downloadModuleExcelTemplate } from '@/lib/excelUtils';"
    )

# Add Upload Icon
if "Upload" not in content:
    content = content.replace("Camera, Download, FileText }", "Camera, Download, FileText, Upload }")

# Add handleSalesExcelUpload function inside SalesContent
if "handleSalesExcelUpload" not in content:
    upload_fn = """
  const handleSalesExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      const data = await parseExcelFile(e);
      if (!data || data.length === 0) {
        toast.error("업로드할 데이터가 없습니다.");
        return;
      }
      
      let successCount = 0;
      const cc = appUser!.company_code;
      const batch = writeBatch(db);
      
      data.forEach((row) => {
        const type = String(row['구분'] || row['type'] || 'SALE').trim();
        const client = String(row['거래처명'] || row['client'] || '').trim();
        const title = String(row['주문명'] || row['title'] || '').trim();
        const amount = Number(row['금액'] || row['amount']) || 0;
        const status = String(row['상태'] || row['status'] || 'PENDING').trim();
        const memo = String(row['메모'] || row['memo'] || '').trim();

        if (client && title && amount > 0) {
          const docRef = doc(collection(db, 'Companies', cc, 'SalesOrders'));
          batch.set(docRef, {
            type,
            client,
            title,
            amount,
            status,
            memo,
            branch_id: appUser!.branch || '본사',
            created_by: appUser!.uid,
            creator_name: appUser!.user_name || '관리자',
            created_at: serverTimestamp(),
            source: 'EXCEL'
          });
          successCount++;
        }
      });
      
      if (successCount > 0) {
        await batch.commit();
        toast.success(`총 ${successCount}건의 데이터가 성공적으로 업로드되었습니다.`);
        loadSalesOrders();
      } else {
        toast.error("유효한 데이터(거래처명, 주문명, 금액)를 찾을 수 없습니다.");
      }
    } catch (err) {
      console.error(err);
      toast.error("엑셀 파일 파싱 중 오류가 발생했습니다.");
    }
  };
"""
    # Insert just before loadSalesOrders function or handleSalesStatusChange
    content = content.replace("  const handleSalesStatusChange", upload_fn + "\n  const handleSalesStatusChange")


# Replace the Excel buttons in the Header
header_buttons = """
            <button onClick={() => downloadModuleExcelTemplate('SALES')} className="flex items-center gap-2 px-3 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg text-sm font-medium transition-colors">
              <Download className="w-4 h-4" /> 양식
            </button>
            <label className="flex items-center gap-2 px-3 py-2 border border-indigo-300 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 cursor-pointer rounded-lg text-sm font-medium transition-colors">
              <Upload className="w-4 h-4" /> 업로드
              <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleSalesExcelUpload} />
            </label>
"""

# The existing buttons in sales header:
# <button onClick={downloadExcel} className="flex items-center gap-2 px-3 py-2 border border-green-600 text-green-600 hover:bg-green-50 rounded-lg text-sm font-medium transition-colors">
#   <Download className="w-4 h-4" /> 엑셀 다운로드
# </button>

if "엑셀 다운로드" in content:
    content = re.sub(
        r'<button[^>]*onClick=\{downloadExcel\}[^>]*>.*?엑셀 다운로드.*?</button>',
        header_buttons.strip().replace('\n', ' '),
        content,
        flags=re.DOTALL
    )

# Write changes
with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)
print("Updated sales/page.tsx")
