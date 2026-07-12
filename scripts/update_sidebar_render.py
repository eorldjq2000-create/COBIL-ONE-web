import re

file_path = r"c:\Users\황령산PC-04\안티그래비티 폴더\MY-DB\src\components\Sidebar.tsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Make sure we have the right icons
if "FolderPlus" not in content:
    content = content.replace("FolderTree,", "FolderTree, FolderPlus,")

# Add folder creation state and handler
if "isCreateFolderModalOpen" not in content:
    folder_state = """
  const [isCreateFolderModalOpen, setIsCreateFolderModalOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return
    const companyCode = appUser?.company_code
    if (!companyCode) return
    try {
      await addDoc(collection(db, "Companies", companyCode, "Inventory_Folders"), {
        folder_name: newFolderName.trim(),
        order: folders.length,
        created_at: serverTimestamp()
      })
      toast.success("새 폴더가 추가되었습니다.")
      setNewFolderName("")
      setIsCreateFolderModalOpen(false)
      setIsListsExpanded(true)
    } catch (error) {
      console.error(error)
      toast.error("폴더 생성 실패")
    }
  }
"""
    content = content.replace("const handleCreateList = async", folder_state + "\n  const handleCreateList = async")

# Add folder creation modal
if "새 폴더 추가하기" not in content:
    folder_modal = """
      {/* 새 폴더 추가 모달 */}
      {isCreateFolderModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[100] p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-sm overflow-hidden shadow-xl">
            <div className="p-6">
              <h3 className="text-lg font-bold mb-4">새 폴더 추가하기</h3>
              <input autoFocus type="text" value={newFolderName} onChange={e => setNewFolderName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleCreateFolder()}
                className="w-full px-4 py-3 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm" placeholder="폴더명 입력" />
              <div className="flex gap-2 mt-4">
                <button onClick={() => setIsCreateFolderModalOpen(false)} className="flex-1 py-2.5 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm font-medium">취소</button>
                <button onClick={handleCreateFolder} className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-medium">저장하기</button>
              </div>
            </div>
          </div>
        </div>
      )}
"""
    content = content.replace("{/* 창고 이름 수정 모달 */}", folder_modal + "\n      {/* 창고 이름 수정 모달 */}")

# Replace rendering logic
old_render_start = """                {isListsExpanded && ("""
old_render_end = """                    <NavItem href="/branch-transfer" icon={FolderTree} pathname={pathname} onClose={onClose} label="창고 재고이동" />"""

pattern = re.compile(re.escape(old_render_start) + r".*?" + re.escape(old_render_end), re.DOTALL)

new_render = """                {isListsExpanded && (
                  <div className="mt-1 ml-6 pl-4 border-l border-neutral-200 dark:border-neutral-800 space-y-1">
                    <DragDropContext onDragEnd={onDragEnd}>
                      {(() => {
                        const canViewAllBranches = appUser?.role === 'master' || appUser?.custom_permissions?.canViewAllBranches === true;
                        const userBranch = appUser?.branch || '본사';
                        const filteredLists = lists.filter(list => {
                          if (canViewAllBranches) return true;
                          if (list.branch_id === userBranch) return true;
                          if (userBranch === '본사' && !list.branch_id) return true;
                          return false;
                        });

                        const canManage = appUser?.role === 'master' || appUser?.custom_permissions?.canManageWarehouse;

                        const renderList = (list: any, index: number) => (
                          <Draggable key={list.list_id} draggableId={list.list_id} index={index} isDragDisabled={!canManage}>
                            {(provided) => (
                              <div ref={provided.innerRef} {...provided.draggableProps} {...provided.dragHandleProps} className="group relative flex items-center">
                                {editingListId === list.list_id ? (
                                  <div className="flex items-center gap-1 w-full px-2 py-1">
                                    <input autoFocus type="text" value={editingListName} onChange={e => setEditingListName(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSaveListName(list.list_id)} className="flex-1 min-w-0 p-1 text-sm bg-white dark:bg-neutral-950 border border-blue-500 rounded focus:outline-none" />
                                    <button onClick={() => handleSaveListName(list.list_id)} className="p-1 text-blue-600 hover:bg-blue-100 rounded"><Save className="w-4 h-4" /></button>
                                    <button onClick={() => setEditingListId(null)} className="p-1 text-neutral-500 hover:bg-neutral-200 rounded"><X className="w-4 h-4" /></button>
                                  </div>
                                ) : (
                                  <>
                                    <Link href={`/lists/${list.list_id}`} onClick={() => onClose()} className={`flex-1 min-w-0 flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${pathname === `/lists/${list.list_id}` ? "bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400" : "text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"}`}>
                                      <FolderTree className="w-4 h-4 shrink-0" />
                                      <span className="truncate pr-8 block w-full" title={list.list_name}>{list.list_name}</span>
                                    </Link>
                                    {hasListPermission && (
                                      <div className="absolute right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity bg-white dark:bg-neutral-900 shadow-sm rounded-md border border-neutral-200 dark:border-neutral-700">
                                        <button onClick={(e) => { e.preventDefault(); setEditingList(list); setEditingListForm({ name: list.list_name, branch_id: list.branch_id || "" }); }} className="p-1 text-neutral-400 hover:text-blue-600"><Edit2 className="w-3.5 h-3.5" /></button>
                                        <button onClick={(e) => { e.preventDefault(); handleDeleteList(list.list_id, list.list_name); }} className="p-1 text-neutral-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                          </Draggable>
                        );

                        return (
                          <>
                            {folders.map(folder => {
                              const folderLists = filteredLists.filter(l => l.parent_folder_id === folder.id).sort((a,b) => (a.order||0)-(b.order||0));
                              return (
                                <div key={folder.id} className="mb-2">
                                  <div className="flex items-center gap-2 px-2 py-1.5 text-xs font-bold text-neutral-400">
                                    <ChevronDown className="w-3 h-3" />
                                    <span>{folder.folder_name}</span>
                                  </div>
                                  <Droppable droppableId={folder.id} type="LIST">
                                    {(provided, snapshot) => (
                                      <div ref={provided.innerRef} {...provided.droppableProps} className={`min-h-[10px] pl-2 ${snapshot.isDraggingOver ? 'bg-blue-50/50 dark:bg-blue-900/10 rounded-lg' : ''}`}>
                                        {folderLists.map((list, index) => renderList(list, index))}
                                        {provided.placeholder}
                                      </div>
                                    )}
                                  </Droppable>
                                </div>
                              );
                            })}
                            
                            <div className="mt-2 mb-1">
                              <div className="flex items-center gap-2 px-2 py-1.5 text-xs font-bold text-neutral-400">
                                <span>미지정 창고</span>
                              </div>
                              <Droppable droppableId="unassigned" type="LIST">
                                {(provided, snapshot) => {
                                  const unassignedLists = filteredLists.filter(l => !l.parent_folder_id).sort((a,b) => (a.order||0)-(b.order||0));
                                  return (
                                    <div ref={provided.innerRef} {...provided.droppableProps} className={`min-h-[10px] pl-2 ${snapshot.isDraggingOver ? 'bg-blue-50/50 dark:bg-blue-900/10 rounded-lg' : ''}`}>
                                      {unassignedLists.map((list, index) => renderList(list, index))}
                                      {provided.placeholder}
                                    </div>
                                  );
                                }}
                              </Droppable>
                            </div>
                          </>
                        );
                      })()}
                    </DragDropContext>
                  </div>
                )}

                  <NavItem href="/branch-transfer" icon={FolderTree} pathname={pathname} onClose={onClose} label="창고 재고이동" />"""

content = pattern.sub(new_render, content)

# Change the Plus button to include FolderPlus
button_replace = """<button 
                        onClick={() => setIsCreateModalOpen(true)}
                        className="absolute right-3 p-1.5 rounded-lg bg-white dark:bg-neutral-800 shadow-sm border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-blue-600 dark:hover:text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity z-10"
                        title="새 창고 만들기"
                      >
                        <Plus className="w-4 h-4" />
                      </button>"""

button_new = """<div className="absolute right-3 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-10">
                        <button onClick={() => setIsCreateFolderModalOpen(true)} className="p-1.5 rounded-lg bg-white dark:bg-neutral-800 shadow-sm border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-blue-600 dark:hover:text-blue-400" title="새 폴더 만들기">
                          <FolderPlus className="w-4 h-4" />
                        </button>
                        <button onClick={() => setIsCreateModalOpen(true)} className="p-1.5 rounded-lg bg-white dark:bg-neutral-800 shadow-sm border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-blue-600 dark:hover:text-blue-400" title="새 창고 만들기">
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>"""

content = content.replace(button_replace, button_new)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Updated Sidebar.tsx rendering for DnD.")
