"use client"

import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { db, auth } from "@/lib/firebase"
import { collection, query, where, onSnapshot, serverTimestamp, doc } from "firebase/firestore"
import { toast } from "sonner"
import { Building2, Plus, Search, Trash2, Edit2, X, Check, ArrowUp, ArrowDown, ScanText, HelpCircle, ZoomIn, ZoomOut, RotateCw } from "lucide-react"
import { getPlanLimits } from "@/lib/planLimits"
import Link from "next/link"
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from "@/contexts/LanguageContext";
import { useOcrPreview } from "@/hooks/useOcrPreview";

interface Client {
  id: string
  client_name: string
  contact: string
  email: string
  company_code: string
  warehouse_ids?: string[]
}

export default function ClientsContent() {
  const { t } = useLanguage();
  const { appUser, currentViewBranchId } = useAuth()
  const [clients, setClients] = useState<Client[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [isAdding, setIsAdding] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  
  const [sortColumn, setSortColumn] = useState<"client_name" | "contact" | "email">("client_name")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")
  
  const { previewUrl, fileType, zoomLevel, rotation, createPreview, clearPreview, handleZoomIn, handleZoomOut, handleRotate } = useOcrPreview()

  // New Client State
  const [newName, setNewName] = useState("")
  const [newContact, setNewContact] = useState("")
  const [newEmail, setNewEmail] = useState("")
  const [newWarehouseIds, setNewWarehouseIds] = useState<string[]>(['ALL'])

  // Edit State
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState("")
  const [editContact, setEditContact] = useState("")
  const [editEmail, setEditEmail] = useState("")
  const [editWarehouseIds, setEditWarehouseIds] = useState<string[]>([])
  
  // Warehouses & Filtering
  const [warehouses, setWarehouses] = useState<{id: string, name: string}[]>([])
  const [selectedWarehouseFilter, setSelectedWarehouseFilter] = useState<string>("ALL")

  const planLimits = getPlanLimits(appUser)
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewClients !== false;

  useEffect(() => {
    if (!appUser?.company_code) return
    const companyCode = appUser.company_code

    const q = query(
      collection(db, "Companies", companyCode, "Clients")
    )

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Client[]
      
      // Sort alphabetically by name
      data.sort((a, b) => a.client_name.localeCompare(b.client_name))
      setClients(data)
    })
    
    // Fetch Warehouses
    const listsQuery = query(collection(db, "Companies", companyCode, "Inventory_Lists"), where("is_deleted", "==", false))
    const unsubLists = onSnapshot(listsQuery, snap => {
      let fetched = snap.docs.map(doc => {
        const data = doc.data()
        const b = data.branch_id || "공통"
        return { 
          id: doc.id, 
          name: `[${b}] ${data.list_name || "이름 없음"}`,
          branch_id: b
        }
      })
      
      const isMaster = appUser?.rank === "대표" || appUser?.role === "master";
      const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ";
      
      if (!isMaster || !isHQView) {
        const filterBranch = isMaster ? currentViewBranchId : (appUser?.branch || "공통");
        fetched = fetched.filter(list => 
          list.branch_id === "공통" || list.branch_id === filterBranch
        );
      }
      
      const getPriority = (branchId: string) => {
        if (branchId === '공통' || branchId === '공용') return 1;
        if (branchId === '본사' || branchId === 'HQ') return 2;
        return 3;
      };

      fetched.sort((a, b) => {
        const pA = getPriority(a.branch_id);
        const pB = getPriority(b.branch_id);
        if (pA !== pB) return pA - pB;
        if (pA === 3 && a.branch_id !== b.branch_id) {
          return a.branch_id.localeCompare(b.branch_id);
        }
        const aName = a.name.split('] ')[1] || a.name;
        const bName = b.name.split('] ')[1] || b.name;
        return aName.localeCompare(bName);
      });
      setWarehouses(fetched)
    })

    return () => {
      unsubscribe()
      unsubLists()
    }
  }, [appUser?.company_code, appUser?.rank, appUser?.role, appUser?.branch, currentViewBranchId])

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault()
    const companyCode = appUser?.company_code
    if (!newName.trim() || !companyCode) return
    if (isSubmitting) return
    setIsSubmitting(true)

    try {
      const token = await auth.currentUser?.getIdToken()
      if (!token) throw new Error("로그인이 필요합니다.")

      const res = await fetch("/api/scm/clients", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          client_name: newName.trim(),
          contact: newContact.trim(),
          email: newEmail.trim(),
          warehouse_ids: newWarehouseIds
        })
      })

      if (!res.ok) throw new Error("API 오류")
      toast.success("거래처가 추가되었습니다.")
      setIsAdding(false)
      setNewName("")
      setNewContact("")
      setNewEmail("")
      setNewWarehouseIds(['ALL'])
      clearPreview()
    } catch (error) {
      console.error(error)
      toast.error("거래처 추가에 실패했습니다.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleToggleAdding = () => {
    if (isAdding) clearPreview();
    setIsAdding(!isAdding);
  }

  const handleDeleteClient = async (id: string, name: string) => {
    if (!confirm(`${name} 거래처를 삭제하시겠습니까?`)) return
    const companyCode = appUser?.company_code
    if (!companyCode) return
    try {
      const token = await auth.currentUser?.getIdToken()
      if (!token) throw new Error("로그인이 필요합니다.")

      const res = await fetch(`/api/scm/clients/${id}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`
        }
      })

      if (!res.ok) throw new Error("API 오류")
      toast.success("삭제되었습니다.")
    } catch (error) {
      console.error(error)
      toast.error("삭제에 실패했습니다.")
    }
  }

  const startEdit = (client: Client) => {
    setEditingId(client.id)
    setEditName(client.client_name)
    setEditContact(client.contact || "")
    setEditEmail(client.email || "")
    setEditWarehouseIds(client.warehouse_ids || ['ALL'])
  }

  const saveEdit = async (id: string) => {
    if (!editName.trim()) return
    const companyCode = appUser?.company_code
    if (!companyCode) return
    if (isSubmitting) return
    setIsSubmitting(true)
    try {
      const token = await auth.currentUser?.getIdToken()
      if (!token) throw new Error("로그인이 필요합니다.")

      const res = await fetch(`/api/scm/clients/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          client_name: editName.trim(),
          contact: editContact.trim(),
          email: editEmail.trim(),
          warehouse_ids: editWarehouseIds
        })
      })

      if (!res.ok) throw new Error("API 오류")
      toast.success("거래처 정보가 수정되었습니다.")
      setEditingId(null)
    } catch (error) {
      console.error(error)
      toast.error("수정에 실패했습니다.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const filteredClients = clients.filter(c => {
    let matchesWarehouse = false;
    if (selectedWarehouseFilter === "ALL") {
      matchesWarehouse = true;
    } else if (selectedWarehouseFilter === "SHARED") {
      matchesWarehouse = (c.warehouse_ids || ['ALL']).includes('ALL');
    } else {
      matchesWarehouse = (c.warehouse_ids || ['ALL']).includes('ALL') || (c.warehouse_ids || []).includes(selectedWarehouseFilter);
    }

    const matchesSearch = c.client_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          c.contact?.includes(searchTerm) ||
                          c.email?.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesWarehouse && matchesSearch;
  })

  const sortedClients = [...filteredClients].sort((a, b) => {
    const aVal = a[sortColumn] || ""
    const bVal = b[sortColumn] || ""
    if (sortDirection === "asc") return aVal.localeCompare(bVal)
    return bVal.localeCompare(aVal)
  })

  const { paginatedData, currentPage, totalPages, totalCount, itemsPerPage, setCurrentPage, resetPage } = usePagination(sortedClients, 20)

  useEffect(() => {
    resetPage()
  }, [searchTerm, selectedWarehouseFilter, sortColumn, sortDirection, resetPage])


  const handleSort = (column: "client_name" | "contact" | "email") => {
    if (sortColumn === column) {
      setSortDirection(prev => prev === "asc" ? "desc" : "asc")
    } else {
      setSortColumn(column)
      setSortDirection("asc")
    }
  }

  const SortIcon = ({ column }: { column: "client_name" | "contact" | "email" }) => {
    if (sortColumn !== column) return null
    return sortDirection === "asc" ? <ArrowUp className="w-4 h-4 inline-block ml-1" /> : <ArrowDown className="w-4 h-4 inline-block ml-1" />
  }

  if (!appUser) return null
  if (!planLimits.canUseClients || !hasCustomPermission) {
    return (
      <main className="w-full h-full overflow-y-auto custom-scrollbar p-6 md:p-8 animate-in fade-in duration-500">
        <div className="max-w-5xl mx-auto space-y-6 min-h-full">
        <div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center">
          <div className="bg-neutral-100 dark:bg-neutral-800 rounded-full p-6 mb-6">
            <Building2 className="w-12 h-12 text-neutral-400" />
          </div>
          <h2 className="text-2xl font-bold mb-4">{!hasCustomPermission ? "접근 권한이 없습니다" : "베이직 플랜 기능입니다"}</h2>
          <p className="text-neutral-500 mb-8 max-w-md">
            {!hasCustomPermission 
              ? "이 메뉴에 접근할 수 있는 권한이 없습니다. 관리자에게 문의하세요." 
              : "거래처 관리 기능은 베이직 플랜 이상에서 사용할 수 있습니다. 더 많은 기능을 이용하시려면 요금제를 업그레이드 해주세요."}
          </p>
          {!hasCustomPermission ? (
            <Link 
              href="/dashboard"
              className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-6 py-3 rounded-xl transition-colors"
            >
              {t('대시보드로 돌아가기')}</Link>
          ) : (
            <Link 
              href="/billing"
              className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-6 py-3 rounded-xl transition-colors"
            >
              {t('요금제 업그레이드')}</Link>
          )}
        </div>
        </div>
      </main>
    )
  }

  return (
    <main className="w-full h-full overflow-y-auto custom-scrollbar p-6 md:p-8 animate-in fade-in duration-500">
      <div className="max-w-5xl mx-auto space-y-6 min-h-full">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-neutral-900 dark:text-white flex items-center gap-3">
            <Building2 className="w-8 h-8 text-blue-500" />
            {t('거래처 관리')}</h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-2 font-medium">
            {t('발주 및 입출고에 사용할 거래처(공급사, 고객사 등) 목록을 관리합니다.')}</p>
        </div>
        <button
          onClick={handleToggleAdding}
          className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold transition-all active:scale-95 shadow-sm shadow-blue-600/20"
        >
          {isAdding ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
          {isAdding ? t('취소') : t('새 거래처 등록')}
        </button>
      </header>

      {isAdding && (
        <form onSubmit={handleAddClient} className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm animate-in slide-in-from-top-4 duration-300">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-neutral-900 dark:text-white">{t('새 거래처 정보 입력')}</h3>
            <div className="flex items-center gap-1">
              <label className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-lg text-sm font-bold flex items-center gap-2 cursor-pointer transition-colors shadow-sm">
                <ScanText className="w-4 h-4" />
                {t('명함 스캔 (OCR)')}
                <input 
                  type="file" 
                  accept="image/*" 
                  capture="environment" 
                  className="hidden" 
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    
                    createPreview(file);
                    
                    const loadingToast = toast.loading('명함을 스캔하는 중입니다...', { id: 'ocr-loading' });
                    try {
                      const token = await auth.currentUser?.getIdToken();
                      const formData = new FormData();
                      formData.append('file', file);
                      formData.append('companyCode', appUser?.company_code || '');
                      const res = await fetch('/api/crm/ocr/business-card', {
                        method: 'POST',
                        headers: {
                          'Authorization': `Bearer ${token}`,
                          'Idempotency-Key': crypto.randomUUID()
                        },
                        body: formData
                      });
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.error || 'OCR failed');
                      if (data.data?.client_name) setNewName(data.data.client_name);
                      if (data.data?.contact) setNewContact(data.data.contact);
                      if (data.data?.email) setNewEmail(data.data.email);
                      toast.success('명함 스캔이 완료되었습니다.', { id: 'ocr-loading' });
                    } catch (err: any) {
                      console.error(err);
                      toast.error(err.message || '명함 스캔 중 오류가 발생했습니다.', { id: 'ocr-loading' });
                    } finally {
                      if (e.target) e.target.value = '';
                    }
                  }} 
                />
              </label>
              <div className="group relative">
                <HelpCircle className="w-4 h-4 text-neutral-400 cursor-help" />
                <div className="absolute right-0 top-full mt-2 w-48 bg-neutral-900 text-white text-xs p-2 rounded-lg opacity-0 group-hover:opacity-100 transition pointer-events-none z-10 text-center font-normal">
                  {t('단순 스캔 및 텍스트 분석은 1회당 10코인이 차감됩니다. (이미지 미저장)')}
                </div>
              </div>
            </div>
          </div>
          
          <div className={`flex flex-col ${previewUrl ? 'md:flex-row gap-6' : ''}`}>
            {previewUrl && (
              <div className="w-full md:w-[30%] flex flex-col gap-2 max-h-[250px] md:max-h-[400px] rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-950 relative overflow-hidden group">
                <div className="absolute top-2 right-2 z-10 flex items-center gap-1 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-sm p-1 rounded-lg shadow-sm opacity-0 group-hover:opacity-100 transition-opacity">
                  <button type="button" onClick={handleZoomIn} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-neutral-600 dark:text-neutral-300"><ZoomIn className="w-4 h-4" /></button>
                  <button type="button" onClick={handleZoomOut} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-neutral-600 dark:text-neutral-300"><ZoomOut className="w-4 h-4" /></button>
                  <button type="button" onClick={handleRotate} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md text-neutral-600 dark:text-neutral-300"><RotateCw className="w-4 h-4" /></button>
                </div>
                <div className="w-full h-full overflow-auto flex items-center justify-center custom-scrollbar">
                  {fileType === 'pdf' ? (
                    <iframe src={previewUrl} className="w-full h-[400px] border-0" />
                  ) : (
                    <img 
                      src={previewUrl} 
                      alt="Preview" 
                      style={{ transform: `scale(${zoomLevel}) rotate(${rotation}deg)`, transformOrigin: 'center' }} 
                      className="max-w-none transition-transform duration-200"
                    />
                  )}
                </div>
              </div>
            )}
            
            <div className={`w-full ${previewUrl ? 'md:w-[70%]' : ''}`}>
              <div className="grid md:grid-cols-3 gap-4 mb-4">
                <div>
                  <label className="block text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-1">{t('회사명 *')}</label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={t('예: 대한물류')}
                    className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-1">{t('연락처')}</label>
                  <input
                    type="text"
                    value={newContact}
                    onChange={(e) => setNewContact(e.target.value)}
                    placeholder={t('예: 02-1234-5678')}
                    className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-1">{t('이메일')}</label>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder={t('예: contact@company.com')}
                    className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
                  />
                </div>
              </div>
              <div className="mb-6">
            <label className="block text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-2">{t('소속 창고 지정 (중복 선택 가능)')}</label>
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-1">
              <label className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${newWarehouseIds.includes('ALL') ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-950'}`}>
                <input type="checkbox" className="w-4 h-4 text-blue-600 rounded" 
                  checked={newWarehouseIds.includes('ALL')}
                  onChange={(e) => {
                     if (e.target.checked) setNewWarehouseIds(['ALL']);
                     else setNewWarehouseIds([]);
                  }}
                />
                <span className="font-bold text-sm text-neutral-800 dark:text-white">{t('전체 공용')}</span>
              </label>
              {warehouses.map(w => (
                <label key={w.id} className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${newWarehouseIds.includes(w.id) ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-950'}`}>
                  <input type="checkbox" className="w-4 h-4 text-blue-600 rounded"
                    checked={newWarehouseIds.includes(w.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setNewWarehouseIds(prev => [...prev.filter(id => id !== 'ALL'), w.id]);
                      } else {
                        setNewWarehouseIds(prev => prev.filter(id => id !== w.id));
                      }
                    }}
                  />
                  <span className="text-sm text-neutral-700 dark:text-neutral-300">{w.name}</span>
                </label>
              ))}
            </div>
              {newWarehouseIds.length === 0 && <p className="text-xs text-red-500 mt-1">{t('* 1개 이상의 창고를 선택하거나 전체 공용을 선택하세요.')}</p>}
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button type="button" onClick={handleToggleAdding} className="px-5 py-2.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 font-bold rounded-xl hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors">
                {t('취소')}</button>
              <button type="submit" disabled={isSubmitting} className="px-5 py-2.5 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-bold rounded-xl hover:bg-neutral-800 dark:hover:bg-neutral-100 transition-colors disabled:opacity-50">
                {isSubmitting ? "등록 중..." : t('등록하기')}</button>
            </div>
          </div>
          </div>
        </form>
      )}

      {/* Warehouse Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
        <button
          onClick={() => setSelectedWarehouseFilter("ALL")}
          className={`px-4 py-2 rounded-lg text-sm font-bold whitespace-nowrap transition-colors ${selectedWarehouseFilter === "ALL" ? "bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 shadow-sm" : "bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800"}`}
        >
          {t('전체 보기')}</button>
        <button
          onClick={() => setSelectedWarehouseFilter("SHARED")}
          className={`px-4 py-2 rounded-lg text-sm font-bold whitespace-nowrap transition-colors ${selectedWarehouseFilter === "SHARED" ? "bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 shadow-sm" : "bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800"}`}
        >
          {t('공용 거래처')}</button>
        {warehouses.map(w => (
          <button
            key={w.id}
            onClick={() => setSelectedWarehouseFilter(w.id)}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${selectedWarehouseFilter === w.id ? "bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 shadow-sm" : "bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800"}`}
          >
            {w.name}
          </button>
        ))}
      </div>

      {/* Search & List */}
      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-800">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <input
              type="text"
              placeholder={t('거래처 이름, 연락처 검색...')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow text-sm"
            />
          </div>
        </div>

        {/* PC Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-neutral-50 dark:bg-neutral-950/50 text-neutral-500 dark:text-neutral-400">
              <tr>
                <th className="px-6 py-3 font-semibold cursor-pointer select-none hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors" onClick={() => handleSort("client_name")}>
                  {t('회사명')}<SortIcon column="client_name" />
                </th>
                <th className="px-6 py-3 font-semibold cursor-pointer select-none hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors" onClick={() => handleSort("contact")}>
                  {t('연락처')}<SortIcon column="contact" />
                </th>
                <th className="px-6 py-3 font-semibold cursor-pointer select-none hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors" onClick={() => handleSort("email")}>
                  {t('이메일')}<SortIcon column="email" />
                </th>
                <th className="px-6 py-3 font-semibold text-right">{t('관리')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {sortedClients.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-neutral-500">
                    {t('등록된 거래처가 없습니다.')}</td>
                </tr>
              ) : (
                paginatedData.map(client => (
                  <tr key={client.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 group transition-colors">
                    <td className="px-6 py-3">
                      {editingId === client.id ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full p-1.5 border border-neutral-300 dark:border-neutral-700 rounded bg-white dark:bg-neutral-950 focus:outline-none focus:border-blue-500"
                          />
                          <div className="flex flex-wrap gap-1 mt-1 p-1 max-h-32 overflow-y-auto bg-neutral-50 dark:bg-neutral-950 rounded border border-neutral-200 dark:border-neutral-800">
                            <label className="flex items-center gap-1.5 px-2 py-1 rounded border cursor-pointer hover:bg-white dark:hover:bg-neutral-900">
                              <input type="checkbox" className="w-3 h-3 text-blue-600 rounded" 
                                checked={editWarehouseIds.includes('ALL')}
                                onChange={(e) => {
                                  if (e.target.checked) setEditWarehouseIds(['ALL']);
                                  else setEditWarehouseIds([]);
                                }}
                              />
                              <span className="font-bold text-[11px]">{t('전체 공용')}</span>
                            </label>
                            {warehouses.map(w => (
                              <label key={w.id} className="flex items-center gap-1.5 px-2 py-1 rounded border cursor-pointer hover:bg-white dark:hover:bg-neutral-900">
                                <input type="checkbox" className="w-3 h-3 text-blue-600 rounded"
                                  checked={editWarehouseIds.includes(w.id)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setEditWarehouseIds(prev => [...prev.filter(id => id !== 'ALL'), w.id]);
                                    } else {
                                      setEditWarehouseIds(prev => prev.filter(id => id !== w.id));
                                    }
                                  }}
                                />
                                <span className="text-[11px] truncate max-w-[80px]" title={w.name}>{w.name}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1">
                          <span className="font-bold text-neutral-900 dark:text-white">{client.client_name}</span>
                          <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-1.5 py-0.5 rounded w-fit">
                            {(!client.warehouse_ids || client.warehouse_ids.includes('ALL')) ? '전체 공용' : 
                              (client.warehouse_ids.length > 0 ? 
                                `${warehouses.find(w => w.id === client.warehouse_ids![0])?.name || '알 수 없음'}${client.warehouse_ids.length > 1 ? ` 외 ${client.warehouse_ids.length - 1}곳` : ''}` 
                                : '소속 미지정')}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-3">
                      {editingId === client.id ? (
                        <input
                          type="text"
                          value={editContact}
                          onChange={(e) => setEditContact(e.target.value)}
                          className="w-full p-1.5 border border-neutral-300 dark:border-neutral-700 rounded bg-white dark:bg-neutral-950 focus:outline-none focus:border-blue-500"
                        />
                      ) : (
                        <span className="text-neutral-600 dark:text-neutral-400">{client.contact || "-"}</span>
                      )}
                    </td>
                    <td className="px-6 py-3">
                      {editingId === client.id ? (
                        <input
                          type="email"
                          value={editEmail}
                          onChange={(e) => setEditEmail(e.target.value)}
                          className="w-full p-1.5 border border-neutral-300 dark:border-neutral-700 rounded bg-white dark:bg-neutral-950 focus:outline-none focus:border-blue-500"
                        />
                      ) : (
                        <span className="text-neutral-600 dark:text-neutral-400">{client.email || "-"}</span>
                      )}
                    </td>
                    <td className="px-6 py-3 text-right">
                      {editingId === client.id ? (
                        <div className="flex items-center justify-end gap-2">
                          <button onClick={() => saveEdit(client.id)} className="p-1.5 text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 rounded-lg">
                            <Check className="w-4 h-4" />
                          </button>
                          <button onClick={() => setEditingId(null)} className="p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg">
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button onClick={() => startEdit(client)} className="p-1.5 text-neutral-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-neutral-800 rounded-lg">
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleDeleteClient(client.id, client.client_name)} className="p-1.5 text-neutral-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-neutral-800 rounded-lg">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card View */}
        <div className="block md:hidden p-4 space-y-3">
          {sortedClients.length === 0 ? (
            <div className="py-8 text-center text-neutral-500">
              {t('등록된 거래처가 없습니다.')}</div>
          ) : (
            paginatedData.map(client => (
              <div key={`mobile-${client.id}`} className="bg-white dark:bg-neutral-950 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col gap-3">
                {editingId === client.id ? (
                  <div className="flex flex-col gap-2">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder={t('회사명')}
                      className="w-full p-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 focus:outline-none focus:border-blue-500 text-sm"
                    />
                    <div className="flex flex-wrap gap-1 p-2 bg-neutral-50 dark:bg-neutral-950 rounded-lg border border-neutral-200 dark:border-neutral-800">
                      <span className="w-full text-xs font-medium text-neutral-500 mb-1">{t('소속 창고 선택')}</span>
                      <label className="flex items-center gap-1.5 px-2 py-1 rounded border cursor-pointer bg-white dark:bg-neutral-900">
                        <input type="checkbox" className="w-3 h-3 text-blue-600 rounded" 
                          checked={editWarehouseIds.includes('ALL')}
                          onChange={(e) => {
                            if (e.target.checked) setEditWarehouseIds(['ALL']);
                            else setEditWarehouseIds([]);
                          }}
                        />
                        <span className="font-bold text-xs">{t('전체 공용')}</span>
                      </label>
                      {warehouses.map(w => (
                        <label key={w.id} className="flex items-center gap-1.5 px-2 py-1 rounded border cursor-pointer bg-white dark:bg-neutral-900">
                          <input type="checkbox" className="w-3 h-3 text-blue-600 rounded"
                            checked={editWarehouseIds.includes(w.id)}
                            onChange={(e) => {
                              if (e.target.checked) setEditWarehouseIds(prev => [...prev.filter(id => id !== 'ALL'), w.id]);
                              else setEditWarehouseIds(prev => prev.filter(id => id !== w.id));
                            }}
                          />
                          <span className="text-xs truncate max-w-[80px]">{w.name}</span>
                        </label>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={editContact}
                      onChange={(e) => setEditContact(e.target.value)}
                      placeholder={t('연락처')}
                      className="w-full p-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 focus:outline-none focus:border-blue-500 text-sm"
                    />
                    <input
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      placeholder={t('이메일')}
                      className="w-full p-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 focus:outline-none focus:border-blue-500 text-sm"
                    />
                    <div className="flex justify-end gap-2 mt-2">
                      <button onClick={() => setEditingId(null)} className="px-3 py-1.5 text-sm text-neutral-600 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 dark:text-neutral-300 rounded-lg">
                        {t('취소')}</button>
                      <button onClick={() => saveEdit(client.id)} className="px-3 py-1.5 text-sm text-white bg-blue-600 hover:bg-blue-700 rounded-lg font-medium">
                        {t('저장')}</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="font-bold text-lg text-neutral-900 dark:text-white">{client.client_name}</h3>
                        <span className="inline-block mt-1 text-[10px] font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-1.5 py-0.5 rounded">
                          {(!client.warehouse_ids || client.warehouse_ids.includes('ALL')) ? '전체 공용' : 
                            (client.warehouse_ids.length > 0 ? 
                              `${warehouses.find(w => w.id === client.warehouse_ids![0])?.name || '알 수 없음'}${client.warehouse_ids.length > 1 ? ` 외 ${client.warehouse_ids.length - 1}곳` : ''}` 
                              : '소속 미지정')}
                        </span>
                      </div>
                      <div className="flex gap-1">
                        <button onClick={() => startEdit(client)} className="p-2 text-neutral-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-colors">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleDeleteClient(client.id, client.client_name)} className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 text-sm bg-neutral-50 dark:bg-neutral-900/50 p-3 rounded-lg border border-neutral-100 dark:border-neutral-800">
                      <div className="flex items-center gap-2">
                        <span className="text-neutral-500 font-medium w-12">{t('연락처')}</span>
                        <span className="text-neutral-700 dark:text-neutral-300">{client.contact || "-"}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-neutral-500 font-medium w-12">{t('이메일')}</span>
                        <span className="text-neutral-700 dark:text-neutral-300 truncate">{client.email || "-"}</span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
        </div>
      </div>
      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalCount={totalCount}
        itemsPerPage={itemsPerPage}
        onPageChange={setCurrentPage}
      />
      {/* Spacer for bottom scroll padding */}
      <div className="h-[200px] shrink-0 w-full" />
    </main>
  )
}
