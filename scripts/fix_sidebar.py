import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\components\Sidebar.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Add useStates
if "const [editingListId" not in content:
    content = content.replace(
        "const [isWarehouseExpanded, setIsWarehouseExpanded] = useState(false)",
        "const [isWarehouseExpanded, setIsWarehouseExpanded] = useState(false)\n  const [editingListId, setEditingListId] = useState<string | null>(null)\n  const [editingListName, setEditingListName] = useState('')"
    )

# Add handleSaveListName function
if "const handleSaveListName" not in content:
    save_logic = """
  const handleSaveListName = async (listId: string) => {
    if (!editingListName.trim()) return;
    try {
      const companyCode = appUser?.company_code;
      if (!companyCode) return;
      await updateDoc(doc(db, "Companies", companyCode, "Inventory_Lists", listId), {
        list_name: editingListName.trim()
      });
      setEditingListId(null);
      toast.success("창고 이름이 변경되었습니다.");
    } catch (err) {
      console.error(err);
      toast.error("창고 이름 변경 실패");
    }
  }
"""
    content = content.replace(
        "const handleLogout = async () => {",
        save_logic.strip() + "\n\n  const handleLogout = async () => {"
    )

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)
print("Updated Sidebar.tsx")
