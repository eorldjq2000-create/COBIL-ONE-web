import re

file = r'c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\sales\page.tsx'

with open(file, 'r', encoding='utf-8') as f:
    content = f.read()

old = '''        {/* Header */}
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold flex items-center gap-2 text-gray-900 dark:text-white">
            <CreditCard className="text-indigo-500" /> 영업 & 구매 사이클
          </h1>
          {tab === 'sales' && canWrite && (
            <button onClick={() => setShowForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">
              <Plus className="w-4 h-4" /> 주문 등록
            </button>
          )}
        </div>'''

new = '''        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h1 className="text-2xl font-bold flex items-center gap-2 text-gray-900 dark:text-white">
            <CreditCard className="text-indigo-500" /> 영업 & 구매 사이클
          </h1>
          <div className="flex items-center gap-2">
            {tab === 'sales' && (
              <>
                <button onClick={downloadSalesExcel} className="flex items-center gap-2 px-3 py-2 border border-green-600 text-green-600 hover:bg-green-50 rounded-lg text-sm font-medium transition-colors">
                  <Download className="w-4 h-4" /> 엑셀
                </button>
                <button onClick={() => setShowOcrModal(true)} className="flex items-center gap-2 px-3 py-2 border border-orange-500 text-orange-500 hover:bg-orange-50 rounded-lg text-sm font-medium transition-colors">
                  <Camera className="w-4 h-4" /> 영수증 OCR
                </button>
              </>
            )}
            {tab === 'sales' && canWrite && (
              <button onClick={() => setShowForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">
                <Plus className="w-4 h-4" /> 주문 등록
              </button>
            )}
          </div>
        </div>'''

if old in content:
    content = content.replace(old, new)
    with open(file, 'w', encoding='utf-8') as f:
        f.write(content)
    print('SUCCESS: Header replaced')
else:
    print('ERROR: Old content not found')
    # 디버그용: 검색해서 근처 내용 출력
    idx = content.find('Header')
    if idx >= 0:
        print(repr(content[idx-5:idx+400]))
