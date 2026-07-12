import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\hr\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

bad_block = """                                      <td className="px-4 py-2 flex items-center justify-center gap-2">
                                        {canViewAllPayroll
                                        <button onClick={() => { setSelectedPayroll(p); setShowPayStubViewer(true); }} className="px-2 py-1 bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 rounded text-xs font-medium transition">명세서</button>
                                          ? <button onClick={() => handleTogglePaid(p.id, p.status)} className={`px-2 py-0.5 rounded-full text-[11px] font-semibold hover:opacity-80 transition ${p.status === 'PAID' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500 border border-gray-200'}`}>{p.status === 'PAID' ? '지급완료' : '미지급'}</button>"""

fixed_block = """                                      <td className="px-4 py-2 flex items-center justify-center gap-2">
                                        <button onClick={() => { setSelectedPayroll(p); setShowPayStubViewer(true); }} className="px-2 py-1 bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 rounded text-xs font-medium transition">명세서</button>
                                        {canViewAllPayroll
                                          ? <button onClick={() => handleTogglePaid(p.id, p.status)} className={`px-2 py-0.5 rounded-full text-[11px] font-semibold hover:opacity-80 transition ${p.status === 'PAID' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500 border border-gray-200'}`}>{p.status === 'PAID' ? '지급완료' : '미지급'}</button>"""

if bad_block in content:
    content = content.replace(bad_block, fixed_block)
    with open(file_path, "w", encoding="utf-8") as f:
        f.write(content)
    print("Fixed syntax error")
else:
    print("Bad block not found, check exactly what it looks like.")
    # let's try a more robust replacement
    
    # remove the misplaced button
    btn_str = '                                        <button onClick={() => { setSelectedPayroll(p); setShowPayStubViewer(true); }} className="px-2 py-1 bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 rounded text-xs font-medium transition">명세서</button>\n'
    content = content.replace(btn_str, '')
    
    # insert it in the right place
    target = "{canViewAllPayroll\n"
    if target in content:
        content = content.replace(target, btn_str + "                                        " + target)
        with open(file_path, "w", encoding="utf-8") as f:
            f.write(content)
        print("Fixed syntax error (fallback)")
