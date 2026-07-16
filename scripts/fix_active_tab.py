import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\sales\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

content = content.replace("activeTab === 'order'", "tab === 'sales'")

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Fixed TS error in sales page")
