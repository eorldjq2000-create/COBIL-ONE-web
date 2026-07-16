import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\components\Sidebar.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Fix companyCode error in useEffect
content = content.replace(
    "if (!companyCode) return;\n    \n    const branchesRef",
    "const companyCode = appUser?.company_code;\n    if (!companyCode) return;\n    \n    const branchesRef"
)

# Add UserPermissions to imports
if "UserPermissions" not in content[:1000]:  # roughly where imports are
    content = content.replace(
        'import { useAuth, RankWeight } from "@/contexts/AuthContext"',
        'import { useAuth, RankWeight, UserPermissions } from "@/contexts/AuthContext"'
    )
    # Just in case they are imported separately
    if "UserPermissions" not in content[:1000]:
        content = content.replace(
            'import { useAuth } from "@/contexts/AuthContext"',
            'import { useAuth, UserPermissions } from "@/contexts/AuthContext"'
        )

# Make sure DropResult is imported
if "DropResult" not in content[:1000]:
    content = content.replace(
        "import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd'",
        "import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd'"
    )

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Fixed Sidebar.tsx TypeScript errors.")
