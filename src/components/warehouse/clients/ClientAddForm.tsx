import type { ChangeEvent, FormEventHandler } from 'react'
import { HelpCircle, ScanText } from 'lucide-react'
import { BusinessCheckInput } from '@/components/common/BusinessCheckInput'
import { ClientOcrPreview } from './ClientOcrPreview'
import { toggleClientWarehouseSelection, type ClientWarehouse } from './types'

interface ClientOcrPreviewState {
  previewUrl: string | null
  fileType: 'image' | 'pdf' | null
  zoomLevel: number
  rotation: number
  createPreview: (file: File) => void
  handleZoomIn: () => void
  handleZoomOut: () => void
  handleRotate: () => void
}

interface ClientAddFormProps {
  t: (key: string) => string
  isSubmitting: boolean
  newName: string
  newContact: string
  newEmail: string
  newWarehouseIds: string[]
  warehouses: ClientWarehouse[]
  ocrPreview: ClientOcrPreviewState
  onSubmit: FormEventHandler<HTMLFormElement>
  onCancel: () => void
  onNameChange: (value: string) => void
  onContactChange: (value: string) => void
  onEmailChange: (value: string) => void
  onWarehouseIdsChange: (ids: string[]) => void
  onOcrFileChange: (event: ChangeEvent<HTMLInputElement>) => void
  onBusinessVerified: (status: { b_stt: string; valid: boolean }) => void
}

export function ClientAddForm({
  t, isSubmitting, newName, newContact, newEmail, newWarehouseIds, warehouses, ocrPreview, onSubmit, onCancel,
  onNameChange, onContactChange, onEmailChange, onWarehouseIdsChange, onOcrFileChange, onBusinessVerified,
}: ClientAddFormProps) {
  const { previewUrl, fileType, zoomLevel, rotation, handleZoomIn, handleZoomOut, handleRotate } = ocrPreview
  const hasPreview = Boolean(previewUrl)

  return (
    <form onSubmit={onSubmit} className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm animate-in slide-in-from-top-4 duration-300">
      <div className="flex items-center justify-between mb-4"><h3 className="font-bold text-neutral-900 dark:text-white">{t('새 거래처 정보 입력')}</h3><div className="flex items-center gap-1"><label htmlFor="clientaddform-function-clientinput-1" className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-lg text-sm font-bold flex items-center gap-2 cursor-pointer transition-colors shadow-sm"><ScanText className="w-4 h-4" />{t('명함 스캔 (OCR)')}<input type="file" accept="image/*" capture="environment" className="hidden" onChange={onOcrFileChange} /></label><div className="group relative"><HelpCircle className="w-4 h-4 text-neutral-400 cursor-help" /><div className="absolute right-0 top-full mt-2 w-48 bg-neutral-900 text-white text-xs p-2 rounded-lg opacity-0 group-hover:opacity-100 transition pointer-events-none z-10 text-center font-normal">{t('단순 스캔 및 텍스트 분석은 1회당 10코인이 차감됩니다. (이미지 미저장)')}</div></div></div></div>
      <div className={`flex flex-col ${hasPreview ? 'md:flex-row gap-6' : ''}`}>
        {previewUrl && <ClientOcrPreview previewUrl={previewUrl} fileType={fileType} zoomLevel={zoomLevel} rotation={rotation} onZoomIn={handleZoomIn} onZoomOut={handleZoomOut} onRotate={handleRotate} />}
        <div className={`w-full ${hasPreview ? 'md:w-[70%]' : ''}`}>
          <div className="mb-4"><BusinessCheckInput onVerified={onBusinessVerified} /></div>
          <div className="grid md:grid-cols-3 gap-4 mb-4">
            <ClientInput label={t('회사명 *')} value={newName} required onChange={onNameChange} placeholder={t('예: 대한물류')} />
            <ClientInput label={t('연락처')} value={newContact} onChange={onContactChange} placeholder={t('예: 02-1234-5678')} />
            <ClientInput label={t('이메일')} value={newEmail} type="email" onChange={onEmailChange} placeholder={t('예: contact@company.com')} />
          </div>
          <WarehouseSelector t={t} warehouseIds={newWarehouseIds} warehouses={warehouses} onChange={onWarehouseIdsChange} />
          <div className="flex justify-end gap-2"><button type="button" onClick={onCancel} className="px-4 py-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl font-medium transition-colors">{t('취소')}</button><button type="submit" disabled={isSubmitting} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold transition-all shadow-sm shadow-blue-600/20">{isSubmitting ? t('저장 중...') : t('저장하기')}</button></div>
        </div>
      </div>
    </form>
  )
}

function ClientInput({ id, label, value, type = 'text', required, placeholder, onChange }: { id?: string; label: string; value: string; type?: string; required?: boolean; placeholder: string; onChange: (value: string) => void }) {
  const inputId = id || `client-input-${label.replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <div>
      <label htmlFor={inputId} className="block text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-1">{label}</label>
      <input id={inputId} type={type} required={required} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow" />
    </div>
  );
}

function WarehouseSelector({ t, warehouseIds, warehouses, onChange }: { t: (key: string) => string; warehouseIds: string[]; warehouses: ClientWarehouse[]; onChange: (ids: string[]) => void }) {
  return (
    <div className="mb-6">
      <span className="block text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-2">{t('소속 창고 지정 (중복 선택 가능)')}</span>
      <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-1">
        <label className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${warehouseIds.includes('ALL') ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-950'}`}>
          <input type="checkbox" checked={warehouseIds.includes('ALL')} onChange={(event) => { if (event.target.checked) onChange(['ALL']) }} className="rounded border-neutral-300 text-blue-600 focus:ring-blue-500" />
          <span className="text-sm font-bold text-neutral-900 dark:text-white">{t('전체 공용 (모든 창고)')}</span>
        </label>
        {warehouses.map((warehouse) => (
          <label key={warehouse.id} className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${warehouseIds.includes(warehouse.id) ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-950'}`}>
            <input type="checkbox" checked={warehouseIds.includes(warehouse.id)} onChange={(event) => onChange(toggleClientWarehouseSelection(warehouseIds, warehouse.id, event.target.checked))} className="rounded border-neutral-300 text-blue-600 focus:ring-blue-500" />
            <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">{warehouse.name}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
