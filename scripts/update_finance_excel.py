import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\finance\journal-entries\page.tsx"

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
    content = content.replace("Printer }", "Printer, Upload }")

# Add handleFinanceExcelUpload function
if "handleFinanceExcelUpload" not in content:
    upload_fn = """
  const handleFinanceExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      const data = await parseExcelFile(e);
      if (!data || data.length === 0) {
        toast.error("업로드할 데이터가 없습니다.");
        return;
      }
      
      // 날짜 + 적요 단위로 그룹핑 (동일 전표로 인식)
      const entryGroups: Record<string, { date: string, description: string, lines: any[], client_name: string }> = {};
      
      data.forEach((row) => {
        const date = String(row['날짜'] || row['date'] || '').trim();
        const description = String(row['적요'] || row['description'] || '').trim();
        const account_name = String(row['계정과목'] || row['account_name'] || '').trim();
        const debit = Number(row['차변금액'] || row['debit']) || 0;
        const credit = Number(row['대변금액'] || row['credit']) || 0;
        const client_name = String(row['거래처'] || row['client_name'] || '').trim();

        if (date && description && account_name && (debit > 0 || credit > 0)) {
          const key = `${date}_${description}`;
          if (!entryGroups[key]) {
            entryGroups[key] = { date, description, lines: [], client_name };
          }
          entryGroups[key].lines.push({ account_name, debit, credit });
          // 만약 거래처 정보가 추가로 발견되면 병합
          if (client_name && !entryGroups[key].client_name) {
            entryGroups[key].client_name = client_name;
          }
        }
      });
      
      const validEntries: any[] = [];
      let errorCount = 0;

      Object.values(entryGroups).forEach(group => {
        const totalDebit = group.lines.reduce((s, l) => s + l.debit, 0);
        const totalCredit = group.lines.reduce((s, l) => s + l.credit, 0);
        if (totalDebit === totalCredit && totalDebit > 0) {
          validEntries.push(group);
        } else {
          errorCount++;
        }
      });

      if (errorCount > 0) {
        toast.warning(`${errorCount}건의 전표는 차대변 합계 불일치 또는 금액 누락으로 제외되었습니다.`);
      }

      if (validEntries.length > 0) {
        toast.loading("데이터를 업로드하는 중입니다...", { id: "finance-upload" });
        const res = await fetch('/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validEntries)
        });
        const result = await res.json();
        toast.dismiss("finance-upload");
        if (result.success) {
          toast.success(`총 ${validEntries.length}건의 전표가 업로드되었습니다.`);
          fetchEntries();
        } else {
          toast.error(result.error || "업로드 실패");
        }
      } else {
        toast.error("유효한 전표 데이터(차대변 일치)를 찾을 수 없습니다.");
      }
    } catch (err) {
      console.error(err);
      toast.error("엑셀 파일 파싱 중 오류가 발생했습니다.");
    }
  };
"""
    # Insert before downloadExcel function
    content = content.replace("  // 엑셀 다운로드", upload_fn + "\n  // 엑셀 다운로드")


header_buttons = """
            <button onClick={() => downloadModuleExcelTemplate('FINANCE')} className="px-3 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium rounded-lg flex items-center gap-2">
              <Download className="w-4 h-4" /> 양식
            </button>
            <label className="px-3 py-2 border border-indigo-300 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 cursor-pointer font-medium rounded-lg flex items-center gap-2 transition-colors">
              <Upload className="w-4 h-4" /> 업로드
              <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleFinanceExcelUpload} />
            </label>
"""

if "엑셀" in content and "프린트" in content:
    content = re.sub(
        r'<button onClick=\{downloadExcel\}[^>]*>.*?</button>',
        header_buttons.strip().replace('\n', ' '),
        content,
        flags=re.DOTALL
    )

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)
print("Updated finance/journal-entries/page.tsx")
