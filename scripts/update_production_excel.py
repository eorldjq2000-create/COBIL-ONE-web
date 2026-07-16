import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\production\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Add import for excelUtils
if "parseExcelFile" not in content:
    content = content.replace(
        "import * as XLSX from 'xlsx';",
        "import * as XLSX from 'xlsx';\nimport { parseExcelFile, downloadModuleExcelTemplate } from '@/lib/excelUtils';"
    )

if "writeBatch" not in content:
    content = content.replace(
        "import { collection, query, where, orderBy, getDocs, addDoc, updateDoc, doc, serverTimestamp, runTransaction } from 'firebase/firestore';",
        "import { collection, query, where, orderBy, getDocs, addDoc, updateDoc, doc, serverTimestamp, runTransaction, writeBatch } from 'firebase/firestore';"
    )

# Add Upload Icon
if "Upload" not in content:
    content = content.replace("Download, Building2 }", "Download, Building2, Upload }")

# Add handleProductionExcelUpload function
if "handleProductionExcelUpload" not in content:
    upload_fn = """
  const handleProductionExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
        const product_name = String(row['제품명'] || row['product_name'] || '').trim();
        const quantity = Number(row['계획수량'] || row['quantity']) || 0;
        const warehouse_id = String(row['창고아이디'] || row['warehouse_id'] || '').trim();
        const status = String(row['상태'] || row['status'] || 'PLANNED').trim();

        if (product_name && quantity > 0) {
          const docRef = doc(collection(db, 'Companies', cc, 'ProductionOrders'));
          batch.set(docRef, {
            product_name,
            product_code: '', // 기본값
            warehouse_id,
            warehouse_name: warehouse_id === 'ALL' ? '전체 공용' : '',
            unit: '개',
            quantity,
            status,
            materials: [],
            created_by: appUser!.uid,
            creator_name: appUser!.user_name || '관리자',
            created_at: serverTimestamp()
          });
          successCount++;
        }
      });
      
      if (successCount > 0) {
        await batch.commit();
        toast.success(`총 ${successCount}건의 데이터가 업로드되었습니다.`);
        loadOrders();
      } else {
        toast.error("유효한 데이터(제품명, 계획수량)를 찾을 수 없습니다.");
      }
    } catch (err) {
      console.error(err);
      toast.error("엑셀 파일 파싱 중 오류가 발생했습니다.");
    }
  };
"""
    # Insert just before downloadOrdersExcel function
    content = content.replace("  // 엑셀 다운로드 함수", upload_fn + "\n  // 엑셀 다운로드 함수")


header_buttons = """
            <button onClick={() => downloadModuleExcelTemplate('PRODUCTION')} className="flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg text-sm font-medium transition-colors">
              <Download className="w-4 h-4" /> 양식
            </button>
            <label className="flex items-center gap-2 px-4 py-2 border border-indigo-300 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 cursor-pointer rounded-lg text-sm font-medium transition-colors">
              <Upload className="w-4 h-4" /> 업로드
              <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleProductionExcelUpload} />
            </label>
"""

# Replace the Excel buttons in the Header (production page only shows it when tab === 'orders')
if "엑셀 다운로드" in content:
    content = re.sub(
        r'<button onClick=\{downloadOrdersExcel\}[^>]*>.*?엑셀 다운로드.*?</button>',
        header_buttons.strip().replace('\n', ' '),
        content,
        flags=re.DOTALL
    )

# Write changes
with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)
print("Updated production/page.tsx")
