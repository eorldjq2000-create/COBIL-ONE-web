import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\components\Sidebar.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Add Drag and Drop imports
if "@hello-pangea/dnd" not in content:
    content = content.replace(
        "import Link from 'next/link'",
        "import Link from 'next/link'\nimport { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd'"
    )

# Add Folders state
if "const [folders" not in content:
    content = content.replace(
        "const [lists, setLists] = useState<InventoryList[]>([])",
        "const [lists, setLists] = useState<any[]>([])\n  const [folders, setFolders] = useState<any[]>([])"
    )

# Add Folders onSnapshot
folders_fetch = """
    // 폴더 실시간 연동
    const foldersRef = collection(db, "Companies", companyCode, "Inventory_Folders");
    const unsubscribeFolders = onSnapshot(foldersRef, (snapshot) => {
      const foldersData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })).sort((a: any, b: any) => (a.order || 0) - (b.order || 0));
      setFolders(foldersData);
    });
"""
if "Inventory_Folders" not in content:
    # insert inside the useEffect for lists
    content = content.replace(
        "const unsubscribeLists = onSnapshot(listsQuery, (snapshot) => {",
        folders_fetch + "\n    const unsubscribeLists = onSnapshot(listsQuery, (snapshot) => {"
    )
    content = content.replace(
        "return () => unsubscribeLists()",
        "return () => {\n      unsubscribeLists();\n      unsubscribeFolders();\n    }"
    )

# Add onDragEnd function
drag_end_fn = """
  const onDragEnd = async (result: DropResult) => {
    if (!result.destination) return;
    const { source, destination, draggableId } = result;
    
    // 권한 확인: 마스터이거나 창고 관리 권한이 있어야 가능
    const canManage = appUser?.role === 'master' || appUser?.custom_permissions?.canManageWarehouse;
    if (!canManage) {
      toast.error("창고 순서를 변경할 권한이 없습니다.");
      return;
    }

    const companyCode = appUser?.company_code;
    if (!companyCode) return;

    if (source.droppableId === destination.droppableId && source.index === destination.index) {
      return; // 변경 없음
    }

    try {
      const listRef = doc(db, "Companies", companyCode, "Inventory_Lists", draggableId);
      const newFolderId = destination.droppableId === "unassigned" ? null : destination.droppableId;
      
      await updateDoc(listRef, {
        parent_folder_id: newFolderId,
        order: destination.index
      });
      // 낙관적 업데이트 생략, onSnapshot으로 자동 갱신됨
    } catch (error) {
      console.error(error);
      toast.error("순서 변경 실패");
    }
  };
"""
if "const onDragEnd" not in content:
    content = content.replace(
        "const handleLogout = async () => {",
        drag_end_fn + "\n  const handleLogout = async () => {"
    )

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Updated Sidebar.tsx with DnD state and functions.")
