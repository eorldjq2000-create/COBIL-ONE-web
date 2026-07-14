import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\components\Sidebar.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Make sure DropResult is imported
if "import { DragDropContext, Droppable, Draggable, DropResult }" not in content:
    content = content.replace(
        "import { DragDropContext, Droppable, Draggable }",
        "import { DragDropContext, Droppable, Draggable, DropResult }"
    )
    content = content.replace(
        "import { DragDropContext, Droppable, Draggable }",
        "import { DragDropContext, Droppable, Draggable, DropResult }"
    )

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

tx_file = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\app\transactions\page.tsx"
with open(tx_file, "r", encoding="utf-8") as f:
    content = f.read()

if "getDocs" not in content[:500]:
    content = content.replace("orderBy, onSnapshot", "orderBy, onSnapshot, getDocs")
    with open(tx_file, "w", encoding="utf-8") as f:
        f.write(content)

print("Fixed the remaining import errors")
