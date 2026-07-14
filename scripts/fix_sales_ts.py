import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\sales\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Add writeBatch to imports
if "writeBatch" not in content[:500] and "import " in content[:500]:
    content = content.replace(
        "doc, serverTimestamp, onSnapshot\n} from 'firebase/firestore';",
        "doc, serverTimestamp, onSnapshot, writeBatch\n} from 'firebase/firestore';"
    )

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Fixed writeBatch import in sales/page.tsx")
