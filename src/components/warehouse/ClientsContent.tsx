"use client"

import React from "react"
import { Building2, Plus, Search, Trash2, Edit2, X, Check, ArrowUp, ArrowDown, ScanText, HelpCircle, ZoomIn, ZoomOut, RotateCw } from "lucide-react"
import Link from "next/link"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from "@/contexts/LanguageContext";
import { BusinessCheckInput } from "@/components/common/BusinessCheckInput";
import { useClientsContent, Client } from "@/hooks/useClientsContent";
import { toast } from "sonner";
import { useApiClient } from "@/lib/apiClient";

export default function ClientsContent() {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const {
    appUser,
    planLimits,
    hasCustomPermission,
    searchTerm,
    setSearchTerm,
    isAdding,
    isSubmitting,
    sortColumn,
    sortDirection,
    handleSort,
    ocrPreview,
    newName,
    setNewName,
    newContact,
    setNewContact,
    newEmail,
    setNewEmail,
    newWarehouseIds,
    setNewWarehouseIds,
    editingId,
    setEditingId,
    editName,
    setEditName,
    editContact,
    setEditContact,
    editEmail,
    setEditEmail,
    editWarehouseIds,
    setEditWarehouseIds,
    warehouses,
    selectedWarehouseFilter,
    setSelectedWarehouseFilter,
    handleAddClient,
    handleToggleAdding,
    handleDeleteClient,
    startEdit,
    saveEdit,
    pagination,
    sortedClients
  } = useClientsContent()

  const { previewUrl, fileType, zoomLevel, rotation, createPreview, clearPreview, handleZoomIn, handleZoomOut, handleRotate } = ocrPreview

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
                      const formData = new FormData();
                      formData.append('file', file);
                      formData.append('companyCode', appUser?.company_code || '');
                      const res = await apiFetch('/api/crm/ocr/business-card', {
                        method: 'POST',
                        headers: {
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
              <div className="mb-4">
                <BusinessCheckInput
                  onVerified={(status) => {
                    if (status.valid) {
                      toast.success(`국세청 검증 완료 (${status.b_stt})`);
                    } else {
                      toast.warning(`사업자 검증 주의: ${status.b_stt}`);
                    }
                  }}
                />
              </div>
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
                <input
                  type="checkbox"
                  checked={newWarehouseIds.includes('ALL')}
                  onChange={(e) => {
                    if (e.target.checked) setNewWarehouseIds(['ALL'])
                  }}
                  className="rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm font-bold text-neutral-900 dark:text-white">{t('전체 공용 (모든 창고)')}</span>
              </label>
              {warehouses.map(w => (
                <label key={w.id} className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${newWarehouseIds.includes(w.id) ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-950'}`}>
                  <input
                    type="checkbox"
                    checked={newWarehouseIds.includes(w.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        const next = newWarehouseIds.filter(id => id !== 'ALL')
                        setNewWarehouseIds([...next, w.id])
                      } else {
                        const next = newWarehouseIds.filter(id => id !== w.id)
                        setNewWarehouseIds(next.length === 0 ? ['ALL'] : next)
                      }
                    }}
                    className="rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{w.name}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={handleToggleAdding}
              className="px-4 py-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl font-medium transition-colors"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold transition-all shadow-sm shadow-blue-600/20"
            >
              {isSubmitting ? t('저장 중...') : t('저장하기')}
            </button>
          </div>
            </div>
          </div>
        </form>
      )}

      {/* Filter and Table Container */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm">
        {/* Controls */}
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('거래처명, 연락처, 이메일 검색...')}
              className="w-full pl-10 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
            />
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400 shrink-0">{t('창고 필터:')}</span>
            <select
              value={selectedWarehouseFilter}
              onChange={(e) => setSelectedWarehouseFilter(e.target.value)}
              className="w-full sm:w-auto p-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow font-medium"
            >
              <option value="ALL">{t('전체 보기 (모든 창고 거래처)')}</option>
              <option value="SHARED">{t('전체 공용 거래처만')}</option>
              {warehouses.map(w => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-400 bg-neutral-50/50 dark:bg-neutral-950/50 uppercase tracking-wider">
                <th onClick={() => handleSort("client_name")} className="p-4 cursor-pointer hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors">
                  {t('거래처명')} <SortIcon column="client_name" />
                </th>
                <th onClick={() => handleSort("contact")} className="p-4 cursor-pointer hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors">
                  {t('연락처')} <SortIcon column="contact" />
                </th>
                <th onClick={() => handleSort("email")} className="p-4 cursor-pointer hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors">
                  {t('이메일')} <SortIcon column="email" />
                </th>
                <th className="p-4">{t('소속 창고')}</th>
                <th className="p-4 text-right">{t('작업')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-sm">
              {pagination.paginatedData.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-neutral-400 font-medium">
                    {t('등록된 거래처가 없거나 검색 결과가 없습니다.')}</td>
                </tr>
              ) : (
                pagination.paginatedData.map((client) => {
                  const isEditing = editingId === client.id
                  const isShared = (client.warehouse_ids || ['ALL']).includes('ALL')

                  if (isEditing) {
                    return (
                      <tr key={client.id} className="bg-blue-50/50 dark:bg-blue-900/10">
                        <td className="p-4">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full p-2 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm"
                          />
                        </td>
                        <td className="p-4">
                          <input
                            type="text"
                            value={editContact}
                            onChange={(e) => setEditContact(e.target.value)}
                            className="w-full p-2 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm"
                          />
                        </td>
                        <td className="p-4">
                          <input
                            type="email"
                            value={editEmail}
                            onChange={(e) => setEditEmail(e.target.value)}
                            className="w-full p-2 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm"
                          />
                        </td>
                        <td className="p-4">
                          <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                            <label className="flex items-center gap-1 text-xs bg-white dark:bg-neutral-950 px-2 py-1 rounded border border-neutral-200 dark:border-neutral-800">
                              <input
                                type="checkbox"
                                checked={editWarehouseIds.includes('ALL')}
                                onChange={(e) => {
                                  if (e.target.checked) setEditWarehouseIds(['ALL'])
                                }}
                              />
                              {t('전체 공용')}
                            </label>
                            {warehouses.map(w => (
                              <label key={w.id} className="flex items-center gap-1 text-xs bg-white dark:bg-neutral-950 px-2 py-1 rounded border border-neutral-200 dark:border-neutral-800">
                                <input
                                  type="checkbox"
                                  checked={editWarehouseIds.includes(w.id)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      const next = editWarehouseIds.filter(id => id !== 'ALL')
                                      setEditWarehouseIds([...next, w.id])
                                    } else {
                                      const next = editWarehouseIds.filter(id => id !== w.id)
                                      setEditWarehouseIds(next.length === 0 ? ['ALL'] : next)
                                    }
                                  }}
                                />
                                {w.name}
                              </label>
                            ))}
                          </div>
                        </td>
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => saveEdit(client.id)}
                              className="p-1.5 text-blue-600 hover:bg-blue-100 rounded-lg transition-colors"
                              title={t('저장')}
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setEditingId(null)}
                              className="p-1.5 text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg transition-colors"
                              title={t('취소')}
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  }

                  return (
                    <tr key={client.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-950/50 transition-colors">
                      <td className="p-4 font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                        {client.client_name}
                        {client._optimistic && <span className="inline-block w-2 h-2 bg-blue-500 rounded-full animate-ping" title="동기화 중" />}
                      </td>
                      <td className="p-4 text-neutral-600 dark:text-neutral-400 font-medium">{client.contact || "-"}</td>
                      <td className="p-4 text-neutral-600 dark:text-neutral-400 font-medium">{client.email || "-"}</td>
                      <td className="p-4 text-neutral-600 dark:text-neutral-400">
                        {isShared ? (
                          <span className="px-2.5 py-1 bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 rounded-lg text-xs font-bold border border-blue-200 dark:border-blue-800/50">
                            {t('전체 공용')}</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {(client.warehouse_ids || []).map(wId => {
                              const targetW = warehouses.find(w => w.id === wId)
                              return (
                                <span key={wId} className="px-2 py-0.5 bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 rounded text-xs">
                                  {targetW ? targetW.name : wId}
                                </span>
                              )
                            })}
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => startEdit(client)}
                            className="p-1.5 text-neutral-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg transition-colors"
                            title={t('수정')}
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteClient(client.id, client.client_name)}
                            className="p-1.5 text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors"
                            title={t('삭제')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <Pagination
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          onPageChange={pagination.setCurrentPage}
          totalCount={pagination.totalCount}
          itemsPerPage={pagination.itemsPerPage}
        />
      </div>
      </div>
    </main>
  )
}
