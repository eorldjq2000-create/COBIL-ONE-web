import os

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\hr\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Remove the duplicated import on line 13
old_import = "import { doc, getDoc, setDoc } from 'firebase/firestore';"
content = content.replace(old_import, "import { getDoc } from 'firebase/firestore';")

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Fixed duplicate imports")
