import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\components\Sidebar.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Fix the duplicate branch filters
content = content.replace(
    "branches.filter(b => b.id !== '' && !b.name?.includes('통합 보기') && b.id !== 'HQ')",
    "branches.filter(b => b.id !== '' && !b.name?.includes('통합 보기') && !b.name?.includes('지정 안함') && b.id !== 'HQ')"
)
content = content.replace(
    "branches.filter(b => b.id !== '' && b.name !== '전 지점 통합 보기' && b.id !== 'HQ')",
    "branches.filter(b => b.id !== '' && !b.name?.includes('통합 보기') && !b.name?.includes('지정 안함') && b.id !== 'HQ')"
)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Updated Sidebar.tsx filters.")
