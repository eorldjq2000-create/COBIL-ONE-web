import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\hr\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    lines = f.readlines()

new_lines = []
i = 0
while i < len(lines):
    line = lines[i]
    if "p.status === 'PAID'" in line and "handleTogglePaid" in line:
        # We need to insert the 명세서 button before the handleTogglePaid button
        indent = line[:len(line) - len(line.lstrip())]
        
        # We replace the previous line `<td className="px-4 py-2 text-center">`
        # with `<td className="px-4 py-2 flex items-center justify-center gap-2">`
        # Wait, the previous line might be `<td className="px-4 py-2 text-center">`
        if i > 0 and '<td className="px-4 py-2 text-center">' in lines[i-1]:
            new_lines[i-1] = lines[i-1].replace('<td className="px-4 py-2 text-center">', '<td className="px-4 py-2 flex items-center justify-center gap-2">')
            
        명세서_btn = indent + '<button onClick={() => { setSelectedPayroll(p); setShowPayStubViewer(true); }} className="px-2 py-1 bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 rounded text-xs font-medium transition">명세서</button>\n'
        new_lines.append(명세서_btn)
        new_lines.append(line)
    else:
        new_lines.append(line)
    i += 1

with open(file_path, "w", encoding="utf-8") as f:
    f.writelines(new_lines)

print("Inserted PayStub button")
