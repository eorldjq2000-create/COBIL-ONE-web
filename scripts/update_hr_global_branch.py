import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\hr\page.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# 1. Update useAuth
content = content.replace(
    "const { appUser } = useAuth();",
    "const { appUser, currentViewBranchId, setCurrentViewBranchId } = useAuth();"
)

# 2. Replace branchFilter state
content = content.replace(
    "const [branchFilter, setBranchFilter] = useState('');",
    "const branchFilter = currentViewBranchId || '';\n  const setBranchFilter = (val: string) => setCurrentViewBranchId(val || null);"
)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Updated hr/page.tsx to use global branch selection")
