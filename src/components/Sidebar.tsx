"use client"

import { useEffect, useState } from "react"
import { collection, query, onSnapshot, where, addDoc, serverTimestamp, updateDoc, doc } from "firebase/firestore"
import { db, auth } from "@/lib/firebase"
import { signOut } from "firebase/auth"
import { useAuth, RankWeight, UserPermissions } from "@/contexts/AuthContext"
import { getPlanLimits } from "@/lib/planLimits"
import { Home, Users, Settings, LogOut, X, Package, FolderTree, FolderPlus, ChevronDown, ChevronRight, Plus, ClipboardList, Building2, FileCheck, Megaphone, Edit2, Save, Shield, HeadphonesIcon, CreditCard, Smartphone, Lock, MessageSquare, BarChart, HelpCircle, Trash2, Calculator, Box, FileText, Briefcase, Search } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { toast } from "sonner"
import AlarmCenter from "./AlarmCenter"

interface InventoryList {
  list_id: string
  list_name: string
  is_deleted: boolean
}

const NavItem = ({ href, icon: Icon, label, isActive, pathname, onClose, isLocked, onLockClick }: { href: string, icon: any, label: string, isActive?: boolean, pathname: string, onClose: () => void, isLocked?: boolean, onLockClick?: (featureName: string) => void }) => {
  const active = isActive ?? pathname === href

  const handleClick = (e: React.MouseEvent) => {
    if (isLocked) {
      e.preventDefault()
      if (onLockClick) {
        onLockClick(label)
      } else {
        toast.error("해당 요금제에서는 지원하지 않는 기능입니다. 플랜을 업그레이드해주세요.")
      }
      return
    }
    onClose()
  }

  return (
    <Link 
      href={href}
      onClick={handleClick}
      className={`flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-colors ${
        active 
          ? "bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400" 
          : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
      } ${isLocked ? "opacity-50" : ""}`}
    >
      <Icon className="w-5 h-5" />
      <span className="flex-1 whitespace-normal break-keep leading-tight tracking-tight">{label}</span>
      {isLocked && <Lock className="w-4 h-4 text-neutral-400" />}
    </Link>
  )
}

export default function Sidebar({ isOpen, onClose }: { isOpen: boolean, onClose: () => void }) {
  const { appUser, currentViewBranchId, setCurrentViewBranchId } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const [lists, setLists] = useState<any[]>([])
  const [folders, setFolders] = useState<any[]>([])
  const [branches, setBranches] = useState<{id: string, name: string}[]>([])
  const [apiSettings, setApiSettings] = useState<any>(null)

  useEffect(() => {
    if (!appUser?.company_code) return
    const unsub = onSnapshot(doc(db, "Companies", appUser.company_code, "Settings", "APIs"), snap => {
      if (snap.exists()) {
        setApiSettings(snap.data())
      } else {
        setApiSettings(null)
      }
    })
    return () => unsub()
  }, [appUser?.company_code])

  const hasModule = (id: string) => {
    if (appUser?.role === 'admin') return true;
    return appUser?.activeModules?.[id]?.status === 'ACTIVE';
  };

  const hasListPermission = appUser?.role === 'master' || appUser?.role === 'admin' || 
    appUser?.rank === '대표' || appUser?.rank === '이사' || appUser?.rank === '지점장' || appUser?.rank === '부장' || 
    appUser?.custom_permissions?.canManageWarehouse === true;

  // PWA 오프라인 경험 극대화: 전역 사이드바 레벨에서 모든 주요 링크와 창고 목록을 선제 캐싱(Prefetch)
  useEffect(() => {
    if (typeof window !== "undefined") {
      router.prefetch("/dashboard")
      router.prefetch("/transactions")
      router.prefetch("/clients")
      router.prefetch("/meetings")
      router.prefetch("/settings")
      router.prefetch("/board/notice")
      router.prefetch("/support")
      router.prefetch("/system-notices")
    }
  }, [router])

  useEffect(() => {
    if (lists.length > 0 && typeof window !== "undefined") {
      lists.forEach(list => {
        router.prefetch(`/lists/${list.list_id}`)
      })
    }
  }, [lists, router])
  const [globalMenus, setGlobalMenus] = useState<Record<string, boolean>>({})

  useEffect(() => {
    const unsub = onSnapshot(doc(db, "system_config", "menus"), (docSnap) => {
      if (docSnap.exists()) {
        setGlobalMenus(docSnap.data() as Record<string, boolean>)
      }
    })
    return () => unsub()
  }, [])

  const [isWarehouseExpanded, setIsWarehouseExpanded] = useState(false)
  const [editingListId, setEditingListId] = useState<string | null>(null)
  const [editingListName, setEditingListName] = useState('')
  const [isListsExpanded, setIsListsExpanded] = useState(false)
  const [isOrdersExpanded, setIsOrdersExpanded] = useState(false)
  const [expandedErpModule, setExpandedErpModule] = useState<string | null>(null)

  const toggleErpModule = (key: string) =>
    setExpandedErpModule(prev => (prev === key ? null : key))

  // Create List State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [newListName, setNewListName] = useState("")

  const [editingList, setEditingList] = useState<InventoryList | null>(null)
  const [editingListForm, setEditingListForm] = useState({ name: "", branch_id: "" })

  const [upgradeFeature, setUpgradeFeature] = useState<string | null>(null)

  const handleUpdateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingList || !editingListForm.name.trim()) return
    const companyCode = appUser?.company_code
    if (!companyCode) return
    try {
      await updateDoc(doc(db, "Companies", companyCode, "Inventory_Lists", editingList.list_id), {
        list_name: editingListForm.name.trim(),
        branch_id: editingListForm.branch_id || null
      })
      setEditingList(null)
      toast.success("창고 상세 정보가 변경되었습니다.")
    } catch (err) {
      toast.error("창고 상세 변경 실패")
    }
  }

  const handleDeleteList = async (listId: string, listName: string) => {
    if (!confirm(`'${listName}' 창고를 정말 삭제하시겠습니까?\n삭제된 창고는 복구할 수 없습니다.`)) return
    const companyCode = appUser?.company_code
    if (!companyCode) return
    try {
      await updateDoc(doc(db, "Companies", companyCode, "Inventory_Lists", listId), {
        is_deleted: true
      })
      toast.success("창고가 삭제되었습니다.")
    } catch (e) {
      toast.error("창고 삭제 실패")
    }
  }

  useEffect(() => {
    if (!db || !appUser?.company_code) return;
    const companyCode = appUser.company_code;

    const listsQuery = query(
      collection(db, "Companies", companyCode, "Inventory_Lists"), 
      where("is_deleted", "==", false)
    );
    
    const unsubscribe = onSnapshot(listsQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ list_id: doc.id, ...doc.data() })) as InventoryList[];
      data.sort((a, b) => a.list_name.localeCompare(b.list_name));
      
      const isHQAuth = appUser.role === 'master' || appUser.branch === 'HQ' || appUser.branch === '본사' || appUser.custom_permissions?.canViewAllBranches;
      const filteredData = isHQAuth 
        ? data 
        : data.filter(item => item.list_name === appUser.branch);
        
      setLists(filteredData);
    }, (error) => {
      console.error("Sidebar lists load error (auth sync delay):", error);
    });

    return () => unsubscribe();
  }, [appUser?.company_code, appUser?.branch, appUser?.role, appUser?.custom_permissions]);

  // 지점 목록 조회 (본사 권한자용) - 보안 규칙 우회를 위해 API 엔드포인트 호출
  useEffect(() => {
    if (!appUser?.company_code) return;
    const isHQAuth = appUser.role === 'master' || appUser.custom_permissions?.canViewAllBranches;
    if (!isHQAuth) return;

    const loadBranches = async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;
        const res = await fetch("/api/companies/branches", { 
          headers: { "Authorization": "Bearer " + token } 
        });
        if (res.ok) {
          const data = await res.json();
          const branchList = data.branches || [];
          const branchesData = branchList.map((bName) => ({
            id: bName,
            name: bName
          }));
          setBranches(branchesData);
        }
      } catch (err) {
        console.warn("Sidebar branches load error via API:", err);
      }
    };
    loadBranches();
  }, [appUser?.company_code, appUser?.role, appUser?.custom_permissions]);

  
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

  const handleCreateList = async () => {
    if (!newListName.trim()) return
    const companyCode = appUser?.company_code
    if (!companyCode) return

    const { maxLists } = getPlanLimits(appUser?.planType)
    if (lists.length >= maxLists) {
      setUpgradeFeature(`창고 ${maxLists}개 한도 도달`)
      return
    }

    try {
      await addDoc(collection(db, "Companies", companyCode, "Inventory_Lists"), {
        company_code: companyCode,
        list_name: newListName.trim(),
        is_deleted: false,
        created_at: serverTimestamp()
      })
      toast.success("새 창고가 추가되었습니다.")
      setNewListName("")
      setIsCreateModalOpen(false)
      setIsListsExpanded(true)
    } catch (error) {
      console.error(error)
      toast.error("창고 생성에 실패했습니다.")
    }
  }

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

  const handleLogout = async () => {
    await signOut(auth)
    window.location.href = "/"
  }



  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-black/50 backdrop-blur-sm z-40 transition-opacity"
          onClick={onClose}
        />
      )}

      {/* Sidebar Container */}
      <aside className={`
        fixed top-0 left-0 h-screen w-72 bg-white dark:bg-neutral-900 border-r border-neutral-200 dark:border-neutral-800 
        flex flex-col z-50 transition-transform duration-300 ease-in-out
        ${isOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
      `}>
        {/* Mobile Header */}
        <div className="px-6 py-4 flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 shrink-0">
          <Link 
            href={appUser ? "/dashboard" : "/"} 
            className="flex items-center gap-2" 
            onClick={(e) => {
              if (pathname === '/dashboard') {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
              onClose();
            }}
          >
            <img 
              src="/logo.png" 
              alt="COBIL-ONE" 
              className="h-16 object-contain mix-blend-multiply dark:mix-blend-screen dark:invert dark:hue-rotate-180 transition-all" 
            />
          </Link>
          <button 
            onClick={onClose}
            className="md:hidden p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"
          >
            <X className="w-5 h-5 text-neutral-500" />
          </button>
        </div>

        {/* User Info & Alarm Center */}
        <div className="px-6 py-4 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/50 flex justify-between items-center">
          <div className="flex flex-col min-w-0 pr-2">
            {!appUser ? (
              <>
                <div className="text-sm font-bold text-neutral-900 dark:text-white truncate">게스트님</div>
                <div className="text-xs text-neutral-500 truncate">COBIL-ONE 환영합니다!</div>
              </>
            ) : appUser?.role === 'admin' ? (
              <>
                <div className="text-sm font-bold text-neutral-900 dark:text-white truncate">관리자님</div>
                <div className="text-xs text-neutral-500 truncate">시스템 관리자 (admin)</div>
              </>
            ) : (
              <>
                <div className="text-sm font-bold text-neutral-900 dark:text-white truncate">{appUser?.user_name || "사용자"} {appUser?.rank || (appUser?.role === 'master' ? '대표' : '사원')}님</div>
                <div className="text-xs text-neutral-500 truncate">{appUser?.company_name || "회사"} ({appUser?.role})</div>
              </>
            )}
          </div>
          {appUser && <AlarmCenter />}
        </div>

        {/* 본사 권한(전지점 접근) 드롭다운 UI */}
        {appUser && (appUser.role === 'master' || appUser.custom_permissions?.canViewAllBranches) && (
          <div className="px-6 py-3 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/50">
            <label className="block text-xs font-bold text-neutral-500 mb-1">
              데이터 조회 지점 선택
            </label>
            <select
              value={currentViewBranchId || ''}
              onChange={(e) => setCurrentViewBranchId(e.target.value || null)}
              className="w-full text-sm p-1.5 border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">전 지점 통합 보기</option>
              <option value="HQ">본사 (HQ)</option>
              {branches.filter(b => b.id !== '' && !b.name?.includes('통합 보기') && !b.name?.includes('지정 안함') && b.id !== 'HQ').map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-4 space-y-1">
          {/* Smart Search Global Input Button */}
          <div className="px-2 mb-3">
            <button
              onClick={() => {
                const event = new CustomEvent("open-command-palette");
                window.dispatchEvent(event);
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 hover:bg-neutral-100 dark:bg-neutral-950/50 dark:hover:bg-neutral-850 text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-300 transition-all text-xs font-bold shadow-sm"
            >
              <Search className="w-4 h-4 text-neutral-400 shrink-0" />
              <span className="flex-1 text-left">메뉴 및 스마트 AI 검색</span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 border rounded bg-white dark:bg-neutral-900 border-neutral-250 dark:border-neutral-750 text-[9px] font-medium tracking-widest shrink-0 shadow-sm">
                Ctrl+K
              </kbd>
            </button>
          </div>

          <NavItem href="/dashboard" icon={Home} pathname={pathname} onClose={onClose} label="대시보드" isActive={pathname === "/dashboard"} />
          <NavItem href="/analytics" icon={BarChart} pathname={pathname} onClose={onClose} label="고급 통계 대시보드" />
          <NavItem href="/board/notice" icon={Megaphone} pathname={pathname} onClose={onClose} label="공지사항" />
          <NavItem href="/meetings" icon={Users} pathname={pathname} onClose={onClose} label="온라인 회의 (AI 요약)" isActive={pathname.startsWith("/meetings")} />
          
          {/* 창고 관리 통합 메뉴 */}
          <div className="pt-2">
            <div className="flex items-center justify-between px-4 py-3 group">
              <button 
                onClick={() => setIsWarehouseExpanded(!isWarehouseExpanded)}
                className="flex items-center gap-3 font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors w-full"
              >
                <Package className="w-5 h-5 shrink-0" />
                <span className="flex-1 text-left">창고 관리</span>
                {isWarehouseExpanded ? <ChevronDown className="w-4 h-4 ml-1" /> : <ChevronRight className="w-4 h-4 ml-1" />}
              </button>
            </div>
            
            {isWarehouseExpanded && (
              <div className="mt-1 ml-4 pl-4 border-l border-neutral-200 dark:border-neutral-800 space-y-1">
                
                {/* 창고 목록 (서브 아코디언) */}
                <div className="relative flex items-center group">
                  <button 
                    onClick={() => setIsListsExpanded(!isListsExpanded)}
                    className="flex-1 flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-colors text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    <FolderTree className="w-5 h-5" />
                    <span className="flex-1 text-left whitespace-nowrap tracking-tight text-[15px]">창고 목록</span>
                    {isListsExpanded ? <ChevronDown className="w-4 h-4 ml-1" /> : <ChevronRight className="w-4 h-4 ml-1" />}
                  </button>
                  {hasListPermission && (
                    <button 
                      onClick={() => setIsCreateModalOpen(true)}
                      className="absolute right-3 p-1.5 rounded-lg bg-white dark:bg-neutral-800 shadow-sm border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-blue-600 dark:hover:text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity z-10"
                      title="새 창고 추가"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                </div>
                  
                {isListsExpanded && (
                  <div className="mt-1 ml-6 pl-4 border-l border-neutral-200 dark:border-neutral-800 space-y-1">
                    {(() => {
                      const canViewAllBranches = appUser?.role === 'master' || appUser?.custom_permissions?.canViewAllBranches === true;
                      const userBranch = appUser?.branch || '본사';
                      const filteredLists = lists.filter(list => {
                        if (canViewAllBranches) return true;
                        if (list.branch_id === userBranch) return true;
                        // 본사 소속인데 지점 ID가 없는 공용 창고면 표시
                        if (userBranch === '본사' && !list.branch_id) return true;
                        return false;
                      });
                      
                      return filteredLists.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-neutral-400">등록된 창고가 없습니다</div>
                      ) : (
                        filteredLists.map(list => (
                          <div key={list.list_id} className="group relative flex items-center">
                            {editingListId === list.list_id ? (
                              <div className="flex items-center gap-1 w-full px-2 py-1">
                                <input 
                                  autoFocus
                                  type="text" 
                                  value={editingListName}
                                  onChange={e => setEditingListName(e.target.value)}
                                  onKeyDown={e => e.key === 'Enter' && handleSaveListName(list.list_id)}
                                  className="flex-1 min-w-0 p-1 text-sm bg-white dark:bg-neutral-950 border border-blue-500 rounded focus:outline-none"
                                />
                                <button onClick={() => handleSaveListName(list.list_id)} className="p-1 text-blue-600 hover:bg-blue-100 rounded">
                                  <Save className="w-4 h-4" />
                                </button>
                                <button onClick={() => setEditingListId(null)} className="p-1 text-neutral-500 hover:bg-neutral-200 rounded">
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <>
                                <Link
                                  href={`/lists/${list.list_id}`}
                                  onClick={() => onClose()}
                                  className={`flex-1 min-w-0 flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                                    pathname === `/lists/${list.list_id}`
                                      ? "bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400"
                                      : "text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                                  }`}
                                >
                                  <FolderTree className="w-4 h-4 shrink-0" />
                                  <span className="truncate pr-8 block w-full" title={list.list_name}>{list.list_name}</span>
                                </Link>
                                {hasListPermission && (
                                  <div className="absolute right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button 
                                      onClick={(e) => {
                                        e.preventDefault()
                                        setEditingList(list)
                                        setEditingListForm({ name: list.list_name, branch_id: list.branch_id || "" })
                                      }}
                                      className="p-1.5 text-neutral-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-md transition-colors"
                                      title="이름 변경"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button 
                                      onClick={(e) => {
                                        e.preventDefault()
                                        handleDeleteList(list.list_id, list.list_name)
                                      }}
                                      className="p-1.5 text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"
                                      title="창고 삭제"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        ))
                      );
                    })()}
                  </div>
                )}

                  <NavItem href="/branch-transfer" icon={FolderTree} pathname={pathname} onClose={onClose} label="창고 재고이동" />
                  {appUser?.custom_permissions?.canViewTransactions !== false && (
                    <NavItem href="/transactions" icon={ClipboardList} pathname={pathname} onClose={onClose} label="입출고 내역" />
                  )}
              </div>
            )}
          </div>

          {/* ERP 확장 모듈 - 아코디언 서브메뉴 */}
          {(() => {
            const availableErpModules = [
              {
                key: 'finance', label: '스마트 회계 & 자금', icon: Calculator, href: '/finance',
                permissionKey: 'canViewFinance' as keyof UserPermissions,
                children: [
                  { label: '일반전표 관리', href: '/finance/journal-entries' },
                  { label: '총계정원장', href: '/finance/general-ledger' },
                  ...(apiSettings?.tax_invoice_api?.enabled || apiSettings?.card_api?.enabled || apiSettings?.bank_api?.enabled
                    ? [{ label: '금융/세무 통합관리', href: '/finance/tax-finance' }]
                    : [])
                ]
              },
              {
                key: 'sales', label: '영업 & 구매 사이클', icon: Briefcase, href: '/sales',
                permissionKey: 'canViewSales' as keyof UserPermissions,
                children: [
                  { label: '거래처 관리', href: '/clients' },
                  { label: '수주/발주 등록', href: '/sales?tab=sales' },
                  { label: '주문서 현황', href: '/sales?tab=orders' },
                  { label: '발주 결재함', href: '/sales?tab=order-approvals' },
                  { label: '확정 발주 관리', href: '/sales?tab=approved-orders' },
                ]
              },
              {
                key: 'production', label: '생산 & 다단계 BOM', icon: Box, href: '/production',
                permissionKey: 'canViewProduction' as keyof UserPermissions,
                children: [
                  { label: 'BOM 목록', href: '/production?tab=bom' },
                  { label: '생산지시 현황', href: '/production?tab=orders' },
                ]
              },
              {
                key: 'hr', label: '인사 & 급여 관리', icon: Users, href: '/hr',
                permissionKey: 'canViewHR' as keyof UserPermissions,
                children: [
                  { label: '근태 기록', href: '/hr?tab=attendance' },
                  { label: '급여 명세', href: '/hr?tab=payroll' },
                  { label: '휴가 관리', href: '/hr?tab=leave' },
                  { label: '직원 관리', href: '/hr?tab=staff' },
                ]
              },
              {
                key: 'approval', label: '다목적 전자결재', icon: FileText, href: '/approval',
                permissionKey: 'canViewApproval' as keyof UserPermissions,
                children: [
                  { label: '내 결재 문서', href: '/approval?tab=mine' },
                  { label: '결재 대기함', href: '/approval?tab=pending' },
                ]
              },
            ].filter(module => {
              // 1. 글로벌 개발/운영 상태 체크 (글로벌 스위치가 꺼져있으면 개발 중이므로 즉시 숨김)
              const isGloballyEnabled = globalMenus[module.key] !== false;
              if (!isGloballyEnabled) return false;

              // 2. 고객사 구독 상태 체크
              const isTrial = appUser?.subscriptionStatus === 'TRIAL';
              const hasSubscribed = appUser?.activeModules?.[module.key]?.status === 'ACTIVE';
              const hasMasterAccess = isTrial || hasSubscribed;

              if (appUser?.role === 'admin') return true;
              if (appUser?.role === 'master') return hasMasterAccess;
              if (appUser?.role === 'staff') {
                return hasMasterAccess && appUser?.custom_permissions?.[module.permissionKey] !== false;
              }
              return hasMasterAccess;
            });

            if (availableErpModules.length === 0) return null;

            return (
              <div className="pt-4 mt-2 border-t border-neutral-200 dark:border-neutral-800">
                <div className="px-4 py-2 text-xs font-bold text-neutral-400 uppercase tracking-wider">ERP 확장 모듈</div>
                {availableErpModules.map(module => {

              const isLocked = !hasModule(module.key)
              const isExpanded = expandedErpModule === module.key
              const isModuleActive = pathname.startsWith(module.href.split('?')[0])

              return (
                <div key={module.key}>
                  <button
                    onClick={() => {
                      if (isLocked) { setUpgradeFeature(module.label); return; }
                      if (module.children.length === 0) {
                        router.push(module.href);
                        onClose();
                      } else {
                        toggleErpModule(module.key);
                      }
                    }}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-colors ${
                      isModuleActive
                        ? 'bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400'
                        : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    } ${isLocked ? 'opacity-50' : ''}`}
                  >
                    <module.icon className="w-5 h-5 shrink-0" />
                    <span className="flex-1 text-left whitespace-normal break-keep leading-tight tracking-tight text-sm">{module.label}</span>
                    {isLocked
                      ? <Lock className="w-4 h-4 text-neutral-400 shrink-0" />
                      : module.children.length > 0 
                        ? (isExpanded ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />)
                        : null}
                  </button>

                  {!isLocked && isExpanded && (
                    <div className="ml-4 pl-4 border-l border-neutral-200 dark:border-neutral-800 space-y-0.5 mb-1">
                      {module.children.map(child => (
                        <Link
                          key={child.href}
                          href={child.href}
                          onClick={onClose}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                            pathname + '' === child.href.split('?')[0] && !child.href.includes('?')
                              || pathname === child.href
                              ? 'bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400'
                              : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                          }`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-current opacity-50 shrink-0" />
                          {child.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          );
        })()}
          
          <div className="pt-4 mt-4 border-t border-neutral-200 dark:border-neutral-800">
            <NavItem href="/manual" icon={HelpCircle} pathname={pathname} onClose={onClose} label="시스템 도움말" />
            {appUser?.role === 'master' && (
              <NavItem href="/billing" icon={CreditCard} pathname={pathname} onClose={onClose} label="구독 및 결제" />
            )}
            <NavItem href="/support" icon={HeadphonesIcon} pathname={pathname} onClose={onClose} label="고객센터" />
            <NavItem href="/system-notices" icon={Megaphone} pathname={pathname} onClose={onClose} label="시스템 공지" />
            <NavItem href="/settings" icon={Settings} pathname={pathname} onClose={onClose} label="설정" />
          </div>
        </nav>

        {/* Footer Actions */}
        <div className="p-4 border-t border-neutral-200 dark:border-neutral-800">
          <button 
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
          >
            <LogOut className="w-5 h-5" />
            로그아웃
          </button>
        </div>
      </aside>

      {/* 창고 추가 모달 */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl p-6 shadow-xl animate-in zoom-in-95 duration-200 border border-neutral-200 dark:border-neutral-800">
            <h3 className="text-lg font-bold mb-4 text-neutral-900 dark:text-neutral-100">새 창고/목록 추가</h3>
            <input 
              autoFocus
              type="text" 
              placeholder="창고 이름을 입력하세요"
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateList()}
              className="w-full p-3 border border-neutral-300 dark:border-neutral-700 rounded-lg mb-6 bg-transparent text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="flex justify-end gap-2">
              <button 
                onClick={() => setIsCreateModalOpen(false)} 
                className="px-4 py-2 font-medium text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
              >
                취소
              </button>
              <button 
                onClick={handleCreateList} 
                disabled={!newListName.trim()} 
                className="px-4 py-2 font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                추가
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 창고 상세 수정 모달 */}
      {editingList && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-sm border border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center justify-between p-5 border-b border-neutral-100 dark:border-neutral-800">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">창고 상세 수정</h2>
              <button onClick={() => setEditingList(null)}><X className="w-5 h-5 text-neutral-400" /></button>
            </div>
            <form onSubmit={handleUpdateWarehouse} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">창고 이름 *</label>
                <input required type="text" value={editingListForm.name} onChange={e => setEditingListForm({ ...editingListForm, name: e.target.value })}
                  className="w-full px-4 py-3 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm" placeholder="창고명 입력" />
              </div>
              <div>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">소속 지점 지정</label>
                <select value={editingListForm.branch_id} onChange={e => setEditingListForm({ ...editingListForm, branch_id: e.target.value })}
                  className="w-full px-4 py-3 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm">
                  <option value="">본사 (지정 안함)</option>
                  {branches.filter(b => b.id !== '' && !b.name?.includes('통합 보기') && !b.name?.includes('지정 안함') && b.id !== 'HQ').map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-neutral-500">이 창고를 관리할 지점을 할당합니다.</p>
              </div>
              <div className="flex gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800">
                <button type="button" onClick={() => setEditingList(null)} className="flex-1 py-2.5 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm font-medium">취소</button>
                <button type="submit" className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-medium shadow-sm">저장하기</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upgrade Modal */}
      {upgradeFeature && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200 border border-neutral-200 dark:border-neutral-800 relative">
            
            <div className="bg-gradient-to-br from-blue-600 to-indigo-700 p-8 text-center relative overflow-hidden">
              <div className="absolute inset-0 opacity-20 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] mix-blend-overlay"></div>
              <Lock className="w-12 h-12 text-blue-200 mx-auto mb-4" />
              <h3 className="text-xl font-extrabold text-white mb-2 relative z-10">
                {upgradeFeature}
              </h3>
              <p className="text-blue-100 text-sm relative z-10">이 기능은 선택하신 모듈 요금제 전용 기능입니다.</p>
            </div>
            
            <div className="p-6 text-center">
              <p className="text-neutral-600 dark:text-neutral-400 mb-6 leading-relaxed text-sm">
                회사에 필요한 모듈을 결제하시고<br/>
                모든 강력한 기능들을 마음껏 사용해 보세요!
              </p>
              
              <div className="flex flex-col gap-3">
                <Link 
                  href="/billing"
                  onClick={() => { setUpgradeFeature(null); onClose(); }}
                  className="w-full py-3 px-4 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition-colors shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2"
                >
                  <CreditCard className="w-5 h-5" />
                  모듈 결제하기
                </Link>
                <button 
                  onClick={() => setUpgradeFeature(null)} 
                  className="w-full py-3 px-4 text-neutral-500 font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"
                >
                  나중에 하기
                </button>
              </div>
            </div>
            
          </div>
        </div>
      )}
    </>
  )
}
