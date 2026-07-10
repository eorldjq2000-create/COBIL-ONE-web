"use client"

import { useEffect, useState, use } from "react"
import { collection, query, onSnapshot, orderBy, addDoc, serverTimestamp, doc, getDoc, updateDoc, deleteDoc, where, getDocs, writeBatch } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { ArrowLeft, Plus, Upload, Download, ScanBarcode, FolderClosed, LayoutGrid, Edit2, Trash2, Save, X, AlertTriangle } from "lucide-react"
import Link from "next/link"
import { toast } from "sonner"
import ItemTable from "@/components/ItemTable"
import dynamic from "next/dynamic"
import { exportToExcel, importFromExcel, downloadExcelTemplate } from "@/lib/excelUtils"
import { useAuth } from "@/contexts/AuthContext"
import { getPlanLimits } from "@/lib/planLimits"

const BarcodeScannerModal = dynamic(() => import("@/components/BarcodeScannerModal"), { ssr: false })

interface Folder {
  folder_id: string
  list_id: string
  folder_name: string
  folder_type?: "GENERAL" | "CONSUMABLE"
}

export default function ListDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const unwrappedParams = use(params)
  const list_id = unwrappedParams.id
  const { appUser } = useAuth()
  const companyCode = appUser?.company_code
  const { canUseScanner, canUseExcel } = getPlanLimits(appUser?.planType)
  
  const [listName, setListName] = useState("Loading...")
  const [folders, setFolders] = useState<Folder[]>([])
  const [selectedFolderId, setSelectedFolderId] = useState<string>("all")
  const [isScannerOpen, setIsScannerOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState("")
  const [newFolderType, setNewFolderType] = useState<"GENERAL" | "CONSUMABLE">("GENERAL")
  const [isAddingFolder, setIsAddingFolder] = useState(false)
  const [draggedOverFolderId, setDraggedOverFolderId] = useState<string | null>(null)

  const [editingFolderId, setEditingFolderId] = useState<string | null>(null)
  const [editingFolderName, setEditingFolderName] = useState("")

  const [deletingFolder, setDeletingFolder] = useState<Folder | null>(null)
  const [deleteOption, setDeleteOption] = useState<"KEEP_ITEMS" | "DELETE_ITEMS">("KEEP_ITEMS")

  // Fetch List Name & Folders
  useEffect(() => {
    if (!db) {
      toast.error("Firebase 환경변수가 설정되지 않았습니다.")
      setListName("환경변수 오류")
      return
    }

    if (!companyCode) return

    // Get List Name
    const fetchList = async () => {
      try {
        const listRef = doc(db, "Companies", companyCode, "Inventory_Lists", list_id)
        const listSnap = await getDoc(listRef)
        if (listSnap.exists()) {
          setListName(listSnap.data().list_name)
        } else {
          setListName("알 수 없는 목록")
        }
      } catch (err) {
        console.warn("오프라인 창고 정보 로드 실패:", err)
        setListName("임시 오프라인 창고")
      }
    }
    fetchList()

    // Listen to Folders
    const foldersRef = collection(db, "Companies", companyCode, "Lists", list_id, "Folders")
    const unsubscribeFolders = onSnapshot(query(foldersRef, orderBy("folder_name")), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ folder_id: doc.id, ...doc.data() })) as Folder[]
      setFolders(data)
    }, (error) => {
      console.error(error)
      toast.error("폴더를 불러오는 중 오류가 발생했습니다.")
    })

    return () => unsubscribeFolders()
  }, [list_id, companyCode])

  const handleAddFolder = async () => {
    if (!newFolderName.trim() || !companyCode) return
    try {
      await addDoc(collection(db, "Companies", companyCode, "Lists", list_id, "Folders"), {
        list_id: list_id,
        folder_name: newFolderName.trim(),
        folder_type: newFolderType
      })
      setNewFolderName("")
      setNewFolderType("GENERAL")
      setIsAddingFolder(false)
      toast.success("폴더가 추가되었습니다.")
    } catch (e) {
      toast.error("폴더 추가 실패")
    }
  }

  const handleDrop = async (e: React.DragEvent, targetFolderId: string) => {
    e.preventDefault()
    setDraggedOverFolderId(null)
    if (!companyCode) return
    
    let dragData;
    try {
      const dataStr = e.dataTransfer.getData("application/json");
      if (dataStr) {
        dragData = JSON.parse(dataStr);
      } else {
        const textData = e.dataTransfer.getData("text/plain");
        if (!textData) return;
        dragData = { ids: textData.split(","), type: "GENERAL" };
      }
    } catch (err) {
      return;
    }

    if (!dragData || !dragData.ids || dragData.ids.length === 0) return;

    if (selectedFolderId === targetFolderId) return

    let targetType = "GENERAL";
    if (targetFolderId !== "all") {
      const targetFolder = folders.find(f => f.folder_id === targetFolderId);
      if (targetFolder) {
        targetType = targetFolder.folder_type || "GENERAL";
      }
    }

    if (dragData.type === "MIXED") {
      toast.error("일반 자재와 소모품을 섞어서 이동할 수 없습니다.");
      return;
    }

    if (targetFolderId !== "all" && dragData.type !== targetType) {
      toast.error(
        dragData.type === "CONSUMABLE" 
        ? "유통기한이 있는 소모품은 일반 자재 폴더로 이동할 수 없습니다." 
        : "일반 자재는 소모품 폴더로 이동할 수 없습니다."
      );
      return;
    }

    const actualFolderId = targetFolderId === "all" ? "unassigned" : targetFolderId
    
    try {
      const itemIds = dragData.ids;
      if (itemIds.length === 1) {
        const itemRef = doc(db, "Companies", companyCode, "Lists", list_id, "Items", itemIds[0])
        await updateDoc(itemRef, { folder_id: actualFolderId })
      } else {
        const batch = writeBatch(db)
        itemIds.forEach((id: string) => {
          const itemRef = doc(db, "Companies", companyCode, "Lists", list_id, "Items", id)
          batch.update(itemRef, { folder_id: actualFolderId })
        })
        await batch.commit()
      }
      toast.success(itemIds.length > 1 ? `${itemIds.length}개의 자재를 성공적으로 이동했습니다.` : "자재를 성공적으로 이동했습니다.")
    } catch (err) {
      console.error(err)
      toast.error("자재 이동에 실패했습니다.")
    }
  }

  const handleSaveFolderName = async (folderId: string) => {
    if (!editingFolderName.trim() || !companyCode) return
    try {
      await updateDoc(doc(db, "Companies", companyCode, "Lists", list_id, "Folders", folderId), {
        folder_name: editingFolderName.trim()
      })
      setEditingFolderId(null)
      toast.success("폴더 이름이 변경되었습니다.")
    } catch (e) {
      toast.error("이름 변경 실패")
    }
  }

  const handleDeleteFolder = async () => {
    if (!deletingFolder || !companyCode) return
    try {
      const itemsRef = collection(db, "Companies", companyCode, "Lists", list_id, "Items")
      const q = query(itemsRef, where("folder_id", "==", deletingFolder.folder_id))
      const snapshot = await getDocs(q)
      
      const batch = writeBatch(db)
      
      if (deleteOption === "DELETE_ITEMS") {
        snapshot.docs.forEach(docSnap => {
          batch.delete(docSnap.ref)
        })
      } else {
        snapshot.docs.forEach(docSnap => {
          batch.update(docSnap.ref, { folder_id: "unassigned" })
        })
      }
      
      await batch.commit()
      await deleteDoc(doc(db, "Companies", companyCode, "Lists", list_id, "Folders", deletingFolder.folder_id))
      
      if (selectedFolderId === deletingFolder.folder_id) {
        setSelectedFolderId("all")
      }
      setDeletingFolder(null)
      toast.success("폴더가 삭제되었습니다.")
    } catch (e) {
      console.error(e)
      toast.error("폴더 삭제 실패")
    }
  }

  const generalFolders = folders.filter(f => !f.folder_type || f.folder_type === "GENERAL")
  const consumableFolders = folders.filter(f => f.folder_type === "CONSUMABLE")

  const renderFolderItem = (folder: Folder) => (
    <div 
      key={folder.folder_id} 
      className={`group flex items-center justify-between w-full p-2 rounded-xl transition-all border ${
        selectedFolderId === folder.folder_id 
          ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-800/50 shadow-sm' 
          : draggedOverFolderId === folder.folder_id
            ? 'bg-blue-100 dark:bg-blue-900/50 border-blue-400 dark:border-blue-500 border-dashed border-2'
            : 'hover:bg-neutral-100 dark:hover:bg-neutral-800/50 border-transparent'
      }`}
    >
      {editingFolderId === folder.folder_id ? (
        <div className="flex items-center gap-2 w-full px-2">
          <input 
            autoFocus
            type="text" 
            value={editingFolderName}
            onChange={e => setEditingFolderName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSaveFolderName(folder.folder_id)}
            className="flex-1 min-w-0 p-1.5 text-sm bg-white dark:bg-neutral-950 border border-blue-500 rounded focus:outline-none"
          />
          <button onClick={() => handleSaveFolderName(folder.folder_id)} className="p-1.5 text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded transition-colors">
            <Save className="w-4 h-4" />
          </button>
          <button onClick={() => setEditingFolderId(null)} className="p-1.5 text-neutral-500 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <>
          <button 
            className="flex items-center gap-3 flex-1 text-left truncate px-2 py-1"
            onClick={() => setSelectedFolderId(folder.folder_id)}
            onDragOver={(e) => { e.preventDefault(); setDraggedOverFolderId(folder.folder_id); }}
            onDragLeave={() => setDraggedOverFolderId(null)}
            onDrop={(e) => handleDrop(e, folder.folder_id)}
          >
            <FolderClosed className={`w-5 h-5 shrink-0 ${selectedFolderId === folder.folder_id ? 'text-blue-600 dark:text-blue-400' : 'text-neutral-500 dark:text-neutral-400'}`} />
            <span className={`truncate font-medium ${selectedFolderId === folder.folder_id ? 'text-blue-700 dark:text-blue-400' : 'text-neutral-600 dark:text-neutral-400'}`}>
              {folder.folder_name}
            </span>
          </button>
          <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" style={{ opacity: selectedFolderId === folder.folder_id ? 1 : undefined }}>
            <button 
              onClick={() => { setEditingFolderId(folder.folder_id); setEditingFolderName(folder.folder_name); }} 
              className="p-1.5 text-neutral-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-md transition-colors"
              title="수정"
            >
              <Edit2 className="w-4 h-4" />
            </button>
            <button 
              onClick={() => setDeletingFolder(folder)} 
              className="p-1.5 text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"
              title="삭제"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </>
      )}
    </div>
  )

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 flex flex-col min-h-screen md:h-screen md:overflow-hidden">
      
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
        <div className="flex items-center gap-4">
          <Link href="/">
            <button className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors shrink-0">
              <ArrowLeft className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
            </button>
          </Link>
          <div className="min-w-0">
            <h1 className="text-xl md:text-2xl font-bold text-neutral-900 dark:text-white truncate">
              {listName}
            </h1>
            <p className="text-xs md:text-sm text-neutral-500 dark:text-neutral-400">재고 관리 상세</p>
          </div>
        </div>
        
        <div className="flex flex-wrap items-center gap-2">
          <button 
            onClick={() => {
              if (!canUseScanner) {
                toast.error("스마트 스캐너 기능은 프로 요금제 이상에서 제공됩니다. 요금제를 업그레이드해주세요.")
                return
              }
              setIsScannerOpen(true)
            }}
            className="flex items-center justify-center gap-2 px-3 py-2 md:px-4 md:py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-medium rounded-lg hover:bg-neutral-800 dark:hover:bg-neutral-200 transition-colors shadow-sm text-sm md:text-base flex-1 md:flex-none whitespace-nowrap"
          >
            <ScanBarcode className="w-4 h-4 md:w-5 md:h-5" />
            <span>바코드 스캔</span>
          </button>
          
          <label 
            className="flex items-center justify-center gap-2 px-3 py-2 md:px-4 md:py-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors cursor-pointer border border-neutral-200 dark:border-neutral-700 text-sm md:text-base flex-1 md:flex-none"
            onClick={(e) => {
              if (!canUseExcel) {
                e.preventDefault()
                toast.error("엑셀 업로드 기능은 베이직 요금제 이상에서 제공됩니다.")
              }
            }}
          >
            <Upload className="w-4 h-4 md:w-5 md:h-5 shrink-0" />
            <span className="hidden md:inline whitespace-nowrap">엑셀 업로드</span>
            <input type="file" accept=".xlsx, .xls" className="hidden" disabled={!canUseExcel} onChange={(e) => {
              const fType = selectedFolderId === "all" ? "GENERAL" : (folders.find(f => f.folder_id === selectedFolderId)?.folder_type || "GENERAL");
              importFromExcel(e, list_id, selectedFolderId, appUser?.company_code || null, fType);
            }} />
          </label>

          <button 
            onClick={() => {
              if (!canUseExcel) {
                toast.error("업로드 양식 다운로드는 베이직 요금제 이상에서 제공됩니다.")
                return
              }
              const fType = selectedFolderId === "all" ? "GENERAL" : (folders.find(f => f.folder_id === selectedFolderId)?.folder_type || "GENERAL");
              downloadExcelTemplate(fType);
            }}
            className="flex items-center justify-center gap-2 px-3 py-2 md:px-4 md:py-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors border border-neutral-200 dark:border-neutral-700 text-sm md:text-base flex-1 md:flex-none"
            title="업로드 양식 다운로드"
          >
            <Download className="w-4 h-4 md:w-5 md:h-5 shrink-0" />
            <span className="hidden md:inline whitespace-nowrap">업로드 양식</span>
          </button>
          
          <button 
            onClick={() => {
              if (!canUseExcel) {
                toast.error("엑셀 다운로드 기능은 베이직 요금제 이상에서 제공됩니다.")
                return
              }
              const fName = selectedFolderId === "all" ? "전체자재" : (folders.find(f => f.folder_id === selectedFolderId)?.folder_name || "자재");
              const fType = selectedFolderId === "all" ? "GENERAL" : (folders.find(f => f.folder_id === selectedFolderId)?.folder_type || "GENERAL");
              exportToExcel(list_id, selectedFolderId, fName, fType, appUser?.company_code || null);
            }}
            className="flex items-center justify-center gap-2 px-3 py-2 md:px-4 md:py-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors border border-neutral-200 dark:border-neutral-700 text-sm md:text-base flex-1 md:flex-none"
            title="엑셀 다운로드"
          >
            <Download className="w-4 h-4 md:w-5 md:h-5 shrink-0" />
            <span className="hidden md:inline whitespace-nowrap">엑셀 다운로드</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex flex-col md:flex-row gap-6 mt-6 flex-1 min-h-0">
        
        {/* Sidebar / Folder Navigation */}
        <aside className="w-full md:w-64 flex flex-row md:flex-col gap-2 shrink-0 overflow-x-auto md:overflow-y-auto pb-2 md:pr-2 md:pb-20 no-scrollbar items-center md:items-stretch">
          <button 
            onClick={() => setSelectedFolderId("all")}
            onDragOver={(e) => { e.preventDefault(); setDraggedOverFolderId("all"); }}
            onDragLeave={() => setDraggedOverFolderId(null)}
            onDrop={(e) => handleDrop(e, "all")}
            className={`flex items-center gap-2 md:gap-3 px-4 py-2 md:px-3 md:py-3 rounded-full md:rounded-xl transition-all shrink-0 md:w-full ${
              selectedFolderId === "all" 
                ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 font-bold border border-blue-200 dark:border-blue-800/50 shadow-sm' 
                : draggedOverFolderId === "all"
                  ? 'bg-blue-100 dark:bg-blue-900/50 border-2 border-dashed border-blue-400 dark:border-blue-500 text-blue-700 dark:text-blue-300'
                  : 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 md:bg-transparent md:border-transparent hover:bg-neutral-100 dark:hover:bg-neutral-800/50 text-neutral-600 dark:text-neutral-400 font-medium'
            }`}
          >
            <LayoutGrid className="w-4 h-4 md:w-5 md:h-5 shrink-0" />
            <span className="whitespace-nowrap text-sm md:text-base">전체 자재 보기</span>
          </button>

          <div className="hidden md:block my-2 border-t border-neutral-200 dark:border-neutral-800"></div>

          <div className="flex flex-row md:flex-col gap-2 md:gap-4 md:space-y-4 shrink-0">
            <div className="flex flex-row md:flex-col gap-2 md:gap-0 items-center md:items-stretch">
              <div className="hidden md:flex text-xs font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider pl-3 mb-2 items-center justify-between">
                일반 자재
                <span className="bg-neutral-100 dark:bg-neutral-800 text-neutral-500 px-2 py-0.5 rounded-full text-[10px]">{generalFolders.length}</span>
              </div>
              <div className="flex flex-row md:flex-col gap-2 md:gap-1 md:space-y-1">
                {generalFolders.map(folder => (
                  <div key={folder.folder_id} className="shrink-0 md:w-full min-w-[120px] md:min-w-0">
                    {renderFolderItem(folder)}
                  </div>
                ))}
                {generalFolders.length === 0 && (
                  <div className="hidden md:block px-3 py-2 text-sm text-neutral-400 dark:text-neutral-500 italic">폴더가 없습니다.</div>
                )}
              </div>
            </div>

            <div className="flex flex-row md:flex-col gap-2 md:gap-0 items-center md:items-stretch">
              <div className="hidden md:flex text-xs font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider pl-3 mb-2 items-center justify-between">
                소모품 (유통기한)
                <span className="bg-neutral-100 dark:bg-neutral-800 text-neutral-500 px-2 py-0.5 rounded-full text-[10px]">{consumableFolders.length}</span>
              </div>
              <div className="flex flex-row md:flex-col gap-2 md:gap-1 md:space-y-1">
                {consumableFolders.map(folder => (
                  <div key={folder.folder_id} className="shrink-0 md:w-full min-w-[120px] md:min-w-0">
                    {renderFolderItem(folder)}
                  </div>
                ))}
                {consumableFolders.length === 0 && (
                  <div className="hidden md:block px-3 py-2 text-sm text-neutral-400 dark:text-neutral-500 italic">폴더가 없습니다.</div>
                )}
              </div>
            </div>
            
            {isAddingFolder ? (
              <div className="flex flex-col gap-2 p-3 mt-0 md:mt-2 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 shrink-0 w-[200px] md:w-full">
                <input 
                  autoFocus
                  type="text" 
                  value={newFolderName}
                  onChange={e => setNewFolderName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleAddFolder()}
                  placeholder="폴더 이름..."
                  className="w-full p-2 text-sm bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-blue-500"
                />
                <select 
                  value={newFolderType}
                  onChange={e => setNewFolderType(e.target.value as "GENERAL" | "CONSUMABLE")}
                  className="w-full p-2 text-sm bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-blue-500 appearance-none"
                >
                  <option value="GENERAL">일반 자재</option>
                  <option value="CONSUMABLE">소모품</option>
                </select>
                <div className="flex gap-2">
                  <button onClick={() => setIsAddingFolder(false)} className="flex-1 p-2 text-sm text-neutral-600 bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 rounded-lg hover:bg-neutral-300 dark:hover:bg-neutral-700">취소</button>
                  <button onClick={handleAddFolder} className="flex-1 p-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700 font-medium">추가</button>
                </div>
              </div>
            ) : (
              <button 
                onClick={() => setIsAddingFolder(true)}
                className="flex items-center justify-center md:justify-start gap-2 md:gap-3 px-4 py-2 md:p-3 mt-0 md:mt-2 rounded-full md:rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors shrink-0"
              >
                <Plus className="w-4 h-4 md:w-5 md:h-5" />
                <span className="whitespace-nowrap text-sm md:text-base">새 폴더 추가</span>
              </button>
            )}
          </div>
        </aside>

        {/* Data Table */}
        <section className="flex-1 flex flex-col min-w-0 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
          <ItemTable 
            listId={list_id} 
            folderId={selectedFolderId} 
            folderType={selectedFolderId === "all" ? "GENERAL" : (folders.find(f => f.folder_id === selectedFolderId)?.folder_type || "GENERAL")}
            folders={folders}
          />
        </section>

      </div>

      {isScannerOpen && (
        <BarcodeScannerModal 
          onClose={() => setIsScannerOpen(false)} 
          listId={list_id} 
        />
      )}

      {deletingFolder && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95">
            <div className="p-6">
              <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-500 rounded-full flex items-center justify-center mb-4">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-bold text-neutral-900 dark:text-white mb-2">폴더 삭제</h3>
              <p className="text-neutral-600 dark:text-neutral-400 mb-6">
                <strong className="text-red-500">{deletingFolder.folder_name}</strong> 폴더를 삭제합니다.<br />
                폴더 안에 있는 자재들은 어떻게 처리할까요?
              </p>
              
              <div className="space-y-3 mb-6">
                <label className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors ${deleteOption === 'KEEP_ITEMS' ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800/50'}`}>
                  <input 
                    type="radio" 
                    name="deleteOption" 
                    value="KEEP_ITEMS" 
                    checked={deleteOption === 'KEEP_ITEMS'} 
                    onChange={() => setDeleteOption("KEEP_ITEMS")}
                    className="mt-1 w-4 h-4 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <div className={`font-bold ${deleteOption === 'KEEP_ITEMS' ? 'text-blue-900 dark:text-blue-400' : 'text-neutral-900 dark:text-white'}`}>폴더만 삭제 (추천)</div>
                    <div className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">폴더 안에 있던 자재들은 삭제되지 않고 '전체 자재 보기'로 이동됩니다.</div>
                  </div>
                </label>
                
                <label className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors ${deleteOption === 'DELETE_ITEMS' ? 'border-red-500 bg-red-50 dark:bg-red-900/20' : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800/50'}`}>
                  <input 
                    type="radio" 
                    name="deleteOption" 
                    value="DELETE_ITEMS" 
                    checked={deleteOption === 'DELETE_ITEMS'} 
                    onChange={() => setDeleteOption("DELETE_ITEMS")}
                    className="mt-1 w-4 h-4 text-red-600 focus:ring-red-500"
                  />
                  <div>
                    <div className={`font-bold ${deleteOption === 'DELETE_ITEMS' ? 'text-red-900 dark:text-red-400' : 'text-neutral-900 dark:text-white'}`}>폴더와 자재 모두 삭제</div>
                    <div className="text-sm text-red-500/80 dark:text-red-400/80 mt-1">폴더 안에 있던 모든 자재 데이터가 함께 영구 삭제됩니다. 복구할 수 없습니다.</div>
                  </div>
                </label>
              </div>

              <div className="flex gap-3">
                <button 
                  onClick={() => setDeletingFolder(null)}
                  className="flex-1 py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
                >
                  취소
                </button>
                <button 
                  onClick={handleDeleteFolder}
                  className="flex-1 py-3 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl transition-colors shadow-lg shadow-red-500/30"
                >
                  삭제 실행
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
