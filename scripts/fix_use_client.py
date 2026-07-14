import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\finance\journal-entries\page.tsx"

if os.path.exists(file_path):
    with open(file_path, "r", encoding="utf-8") as f:
        content = f.read()

    # Move 'use client'; to the very top
    if '"use client";' in content:
        content = content.replace('"use client";', '')
        content = '"use client";\n' + content.strip()
    
    with open(file_path, "w", encoding="utf-8") as f:
        f.write(content)

print("Fixed use client in finance/journal-entries/page.tsx")
