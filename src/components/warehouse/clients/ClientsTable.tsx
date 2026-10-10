import { ArrowDown, ArrowUp, Ban, Check, Edit2, Link2, Trash2, X } from 'lucide-react'
import { hasPermission } from '@/utils/permissions'
import { canShowPortalButton } from './portal/portalModal.logic'
import { maskPhoneNumber, maskEmail } from '@/lib/security/masking'
import type { Client } from '@/hooks/useClientsContent'
import { toggleClientWarehouseSelection, type ClientWarehouse } from './types'
import { useAuth } from '@/contexts/AuthContext'
import { apiFetch } from '@/lib/apiClient'
import { toast } from 'sonner'

type SortColumn = 'client_name' | 'contact' | 'email'

interface ClientsTableProps {
  t: (key: string) => string
  clients: Client[]
  warehouses: ClientWarehouse[]
  sortColumn: SortColumn
  sortDirection: 'asc' | 'desc'
  editingId: string | null
  editName: string
  editContact: string
  editEmail: string
  editWarehouseIds: string[]
  onSort: (column: SortColumn) => void
  onStartEdit: (client: Client) => void
  onSaveEdit: (clientId: string) => void
  onCancelEdit: () => void
  onDelete: (client: Client) => void
  onOpenPortal: (client: Client) => void
  onEditNameChange: (value: string) => void
  onEditContactChange: (value: string) => void
  onEditEmailChange: (value: string) => void
  onEditWarehouseIdsChange: (ids: string[]) => void
}

export function ClientsTable(props: ClientsTableProps) {
  const { t, clients, warehouses, sortColumn, sortDirection, editingId, editName, editContact, editEmail, editWarehouseIds, onSort, onStartEdit, onSaveEdit, onCancelEdit, onDelete, onEditNameChange, onEditContactChange, onEditEmailChange, onEditWarehouseIdsChange, onOpenPortal } = props
  const { appUser } = useAuth()
  const isMasterOrAdmin = appUser?.role === 'master' || appUser?.role === 'admin'
  const canPortal = canShowPortalButton({ isMasterOrAdmin, canWriteSales: hasPermission(appUser, 'canWriteSales'), canApproveOrders: hasPermission(appUser, 'canApproveOrders') })
  const sortIcon = (column: SortColumn) => sortColumn !== column ? null : sortDirection === 'asc' ? <ArrowUp className="w-4 h-4 inline-block ml-1" /> : <ArrowDown className="w-4 h-4 inline-block ml-1" />

  const handleTogglePoBlock = async (client: Client) => {
    try {
      const willBlock = !client.po_blocked
      let reason: string | null = null
      if (willBlock) {
        const promptRes = window.prompt(t('scm.poBlockReasonPrompt') || '차단 사유를 입력하세요(선택)')
        if (promptRes === null) return
        reason = promptRes.trim() || null
      }
      const res = await apiFetch(`/api/scm/clients/${client.id}/po-block`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blocked: willBlock, reason }),
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData?.error || (t('처리 중 오류가 발생했습니다.') || '처리 중 오류가 발생했습니다.'))
      }
      toast.success(willBlock ? (t('발주가 차단되었습니다.') || '발주가 차단되었습니다.') : (t('발주 차단이 해제되었습니다.') || '발주 차단이 해제되었습니다.'))
    } catch (err: any) {
      toast.error(err?.message || (t('처리 중 오류가 발생했습니다.') || '처리 중 오류가 발생했습니다.'))
    }
  }

  return <div className="overflow-x-auto"><table className="w-full text-left border-collapse"><thead><tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-400 bg-neutral-50/50 dark:bg-neutral-950/50 uppercase tracking-wider"><SortableHeader label={t('거래처명')} column="client_name" icon={sortIcon('client_name')} onSort={onSort} /><SortableHeader label={t('연락처')} column="contact" icon={sortIcon('contact')} onSort={onSort} /><SortableHeader label={t('이메일')} column="email" icon={sortIcon('email')} onSort={onSort} /><th className="p-4">{t('소속 창고')}</th><th className="p-4 text-right">{t('작업')}</th></tr></thead><tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-sm">{clients.length === 0 ? <tr><td colSpan={5} className="p-8 text-center text-neutral-400 font-medium">{t('등록된 거래처가 없거나 검색 결과가 없습니다.')}</td></tr> : clients.map((client) => editingId === client.id ? <EditableClientRow key={client.id} t={t} client={client} warehouses={warehouses} name={editName} contact={editContact} email={editEmail} warehouseIds={editWarehouseIds} onNameChange={onEditNameChange} onContactChange={onEditContactChange} onEmailChange={onEditEmailChange} onWarehouseIdsChange={onEditWarehouseIdsChange} onSave={() => onSaveEdit(client.id)} onCancel={onCancelEdit} /> : <ClientDisplayRow key={client.id} t={t} client={client} warehouses={warehouses} isMasterOrAdmin={isMasterOrAdmin} canPortal={canPortal} onPortal={() => onOpenPortal(client)} onTogglePoBlock={handleTogglePoBlock} onEdit={() => onStartEdit(client)} onDelete={() => onDelete(client)} />)}</tbody></table></div>
}

function SortableHeader({ label, column, icon, onSort }: { label: string; column: SortColumn; icon: React.ReactNode; onSort: (column: SortColumn) => void }) { return <th onClick={() => onSort(column)} className="p-4 cursor-pointer hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors">{label} {icon}</th> }

function EditableClientRow({ t, client, warehouses, name, contact, email, warehouseIds, onNameChange, onContactChange, onEmailChange, onWarehouseIdsChange, onSave, onCancel }: { t: (key: string) => string; client: Client; warehouses: ClientWarehouse[]; name: string; contact: string; email: string; warehouseIds: string[]; onNameChange: (value: string) => void; onContactChange: (value: string) => void; onEmailChange: (value: string) => void; onWarehouseIdsChange: (ids: string[]) => void; onSave: () => void; onCancel: () => void }) {
  return <tr className="bg-blue-50/50 dark:bg-blue-900/10"><td className="p-4"><EditInput value={name} onChange={onNameChange} /></td><td className="p-4"><EditInput value={contact} onChange={onContactChange} /></td><td className="p-4"><EditInput value={email} type="email" onChange={onEmailChange} /></td><td className="p-4"><div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto"><label className="flex items-center gap-1 text-xs bg-white dark:bg-neutral-950 px-2 py-1 rounded border border-neutral-200 dark:border-neutral-800"><input type="checkbox" checked={warehouseIds.includes('ALL')} onChange={(event) => { if (event.target.checked) onWarehouseIdsChange(['ALL']) }} />{t('전체 공용')}</label>{warehouses.map((warehouse) => <label key={warehouse.id} className="flex items-center gap-1 text-xs bg-white dark:bg-neutral-950 px-2 py-1 rounded border border-neutral-200 dark:border-neutral-800"><input type="checkbox" checked={warehouseIds.includes(warehouse.id)} onChange={(event) => onWarehouseIdsChange(toggleClientWarehouseSelection(warehouseIds, warehouse.id, event.target.checked))} />{warehouse.name}</label>)}</div></td><td className="p-4 text-right"><div className="flex items-center justify-end gap-2"><button onClick={onSave} className="p-1.5 text-blue-600 hover:bg-blue-100 rounded-lg transition-colors" title={t('저장')} aria-label={t('저장')}><Check className="w-4 h-4" /></button><button onClick={onCancel} className="p-1.5 text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg transition-colors" title={t('취소')} aria-label={t('취소')}><X className="w-4 h-4" /></button></div></td></tr>
}

function EditInput({ value, type = 'text', onChange }: { value: string; type?: string; onChange: (value: string) => void }) { return <input type={type} value={value} onChange={(event) => onChange(event.target.value)} className="w-full p-2 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm" /> }

function ClientDisplayRow({ t, client, warehouses, isMasterOrAdmin, canPortal, onPortal, onTogglePoBlock, onEdit, onDelete }: { t: (key: string) => string; client: Client; warehouses: ClientWarehouse[]; isMasterOrAdmin: boolean; canPortal: boolean; onPortal: () => void; onTogglePoBlock: (client: Client) => void; onEdit: () => void; onDelete: () => void }) {
  const isShared = (client.warehouse_ids || ['ALL']).includes('ALL')
  return <tr className="hover:bg-neutral-50/50 dark:hover:bg-neutral-950/50 transition-colors"><td className="p-4 font-bold text-neutral-900 dark:text-white flex items-center gap-2 flex-wrap"><span>{client.client_name}</span>{client.po_blocked && <span title={client.po_block_reason || undefined} className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-800">{t('scm.poBlocked') || '발주 차단'}</span>}{client._optimistic && <span className="inline-block w-2 h-2 bg-blue-500 rounded-full animate-ping" title="동기화 중" />}</td><td className="p-4 text-neutral-600 dark:text-neutral-400 font-medium">{client.contact ? maskPhoneNumber(client.contact) : '-'}</td><td className="p-4 text-neutral-600 dark:text-neutral-400 font-medium">{client.email ? maskEmail(client.email) : '-'}</td><td className="p-4 text-neutral-600 dark:text-neutral-400">{isShared ? <span className="px-2.5 py-1 bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 rounded-lg text-xs font-bold border border-blue-200 dark:border-blue-800/50">{t('전체 공용')}</span> : <div className="flex flex-wrap gap-1">{(client.warehouse_ids || []).map((warehouseId) => <span key={warehouseId} className="px-2 py-0.5 bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 rounded text-xs">{warehouses.find((warehouse) => warehouse.id === warehouseId)?.name || warehouseId}</span>)}</div>}</td><td className="p-4 text-right"><div className="flex items-center justify-end gap-1">{canPortal && <button onClick={onPortal} className="p-1.5 text-neutral-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-lg transition-colors" title={t('포털')} aria-label={t('포털')}><Link2 className="w-4 h-4" /></button>}{isMasterOrAdmin && <button onClick={() => onTogglePoBlock(client)} className={`p-1.5 rounded-lg transition-colors ${client.po_blocked ? 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30' : 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30'}`} title={t('scm.poBlockToggle') || '발주 차단/해제'} aria-label={t('scm.poBlockToggle') || '발주 차단/해제'}><Ban className="w-4 h-4" /></button>}<button onClick={onEdit} className="p-1.5 text-neutral-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg transition-colors" title={t('수정')} aria-label={t('수정')}><Edit2 className="w-4 h-4" /></button><button onClick={onDelete} className="p-1.5 text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors" title={t('삭제')} aria-label={t('삭제')}><Trash2 className="w-4 h-4" /></button></div></td></tr>
}
