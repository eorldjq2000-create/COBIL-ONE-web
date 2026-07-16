import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 대시보드\MY-DB\src\components\Sidebar.tsx"
# wait, the workspace path is c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB
file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\components\Sidebar.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Make sure DropResult is imported
if "import { DragDropContext, Droppable, Draggable, DropResult }" not in content:
    content = content.replace(
        "import { DragDropContext, Droppable, Draggable }",
        "import { DragDropContext, Droppable, Draggable, DropResult }"
    )

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Fixed DropResult in Sidebar.tsx")
