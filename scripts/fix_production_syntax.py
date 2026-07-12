import sys

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\production\page.tsx"

# Recover encoding
try:
    with open(file_path, "r", encoding="mbcs") as f:
        content = f.read()
except UnicodeDecodeError:
    with open(file_path, "r", encoding="utf-8", errors="replace") as f:
        content = f.read()

# Fix syntax error
content = content.replace("-> {", "=> {")

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Fixed syntax error and recovered encoding in production/page.tsx")
