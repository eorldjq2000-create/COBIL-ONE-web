"use client"

import { useState } from 'react'
import type { ChangeEvent } from 'react'
import type { Client } from '@/hooks/useClientsContent'
import { PortalClientModal } from './clients/portal/PortalClientModal'
import { Building2, Plus, X } from 'lucide-react'
import Pagination from '@/components/common/Pagination'
import { useLanguage } from '@/contexts/LanguageContext'
import { useClientsContent } from '@/hooks/useClientsContent'
import { useApiClient } from '@/lib/apiClient'
import { toast } from 'sonner'
import { ClientAccessNotice } from './clients/ClientAccessNotice'
import { ClientAddForm } from './clients/ClientAddForm'
import { ClientsFilterBar } from './clients/ClientsFilterBar'
import { ClientsTable } from './clients/ClientsTable'

export default function ClientsContent() {
  const { t } = useLanguage()
  const apiFetch = useApiClient()
  const clients = useClientsContent()
  const [portalClient, setPortalClient] = useState<Client | null>(null)
  const {
    appUser, planLimits, hasCustomPermission, searchTerm, setSearchTerm, isAdding, isSubmitting, sortColumn, sortDirection,
    handleSort, ocrPreview, newName, setNewName, newContact, setNewContact, newEmail, setNewEmail, newWarehouseIds,
    setNewWarehouseIds, editingId, setEditingId, editName, setEditName, editContact, setEditContact, editEmail, setEditEmail,
    editWarehouseIds, setEditWarehouseIds, warehouses, selectedWarehouseFilter, setSelectedWarehouseFilter, handleAddClient,
    handleToggleAdding, handleDeleteClient, startEdit, saveEdit, pagination,
  } = clients

  const handleOcrFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    ocrPreview.createPreview(file)
    toast.loading('명함을 스캔하는 중입니다...', { id: 'ocr-loading' })
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('companyCode', appUser?.company_code || '')
      const response = await apiFetch('/api/crm/ocr/business-card', { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: formData })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || 'OCR failed')
      if (payload.data?.client_name) setNewName(payload.data.client_name)
      if (payload.data?.contact) setNewContact(payload.data.contact)
      if (payload.data?.email) setNewEmail(payload.data.email)
      toast.success('명함 스캔이 완료되었습니다.', { id: 'ocr-loading' })
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : '명함 스캔 중 오류가 발생했습니다.', { id: 'ocr-loading' })
    } finally {
      event.target.value = ''
    }
  }

  if (!appUser) return null
  if (!planLimits.canUseClients || !hasCustomPermission) return <ClientAccessNotice hasCustomPermission={hasCustomPermission} t={t} />

  return <main className="w-full h-full overflow-y-auto custom-scrollbar p-6 md:p-8 animate-in fade-in duration-500"><div className="max-w-5xl mx-auto space-y-6 min-h-full"><header className="flex flex-col md:flex-row md:items-end justify-between gap-4"><div><h1 className="text-3xl font-black tracking-tight text-neutral-900 dark:text-white flex items-center gap-3"><Building2 className="w-8 h-8 text-blue-500" />{t('거래처 관리')}</h1><p className="text-neutral-500 dark:text-neutral-400 mt-2 font-medium">{t('발주 및 입출고에 사용할 거래처(공급사, 고객사 등) 목록을 관리합니다.')}</p></div><button onClick={handleToggleAdding} className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold transition-all active:scale-95 shadow-sm shadow-blue-600/20">{isAdding ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}{isAdding ? t('취소') : t('새 거래처 등록')}</button></header>{isAdding && <ClientAddForm t={t} isSubmitting={isSubmitting} newName={newName} newContact={newContact} newEmail={newEmail} newWarehouseIds={newWarehouseIds} warehouses={warehouses} ocrPreview={ocrPreview} onSubmit={handleAddClient} onCancel={handleToggleAdding} onNameChange={setNewName} onContactChange={setNewContact} onEmailChange={setNewEmail} onWarehouseIdsChange={setNewWarehouseIds} onOcrFileChange={handleOcrFileChange} onBusinessVerified={(status) => status.valid ? toast.success(`국세청 검증 완료 (${status.b_stt})`) : toast.warning(`사업자 검증 주의: ${status.b_stt}`)} />}{/* 검색 결과만 테이블과 페이지네이션에 전달하여 기존 필터·정렬·페이지네이션 순서를 보존합니다. */}<section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm"><ClientsFilterBar t={t} searchTerm={searchTerm} selectedWarehouseFilter={selectedWarehouseFilter} warehouses={warehouses} onSearchChange={setSearchTerm} onWarehouseFilterChange={setSelectedWarehouseFilter} /><ClientsTable t={t} clients={pagination.paginatedData} warehouses={warehouses} sortColumn={sortColumn} sortDirection={sortDirection} editingId={editingId} editName={editName} editContact={editContact} editEmail={editEmail} editWarehouseIds={editWarehouseIds} onSort={handleSort} onStartEdit={startEdit} onSaveEdit={saveEdit} onCancelEdit={() => setEditingId(null)} onDelete={(client) => handleDeleteClient(client.id, client.client_name)} onEditNameChange={setEditName} onEditContactChange={setEditContact} onEditEmailChange={setEditEmail} onEditWarehouseIdsChange={setEditWarehouseIds} onOpenPortal={setPortalClient} /><Pagination currentPage={pagination.currentPage} totalPages={pagination.totalPages} onPageChange={pagination.setCurrentPage} totalCount={pagination.totalCount} itemsPerPage={pagination.itemsPerPage} /></section></div>{portalClient && <PortalClientModal client={portalClient} onClose={() => setPortalClient(null)} />}</main>
}
