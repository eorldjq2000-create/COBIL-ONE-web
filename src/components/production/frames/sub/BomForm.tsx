"use client"

import React from 'react'
import { Plus, X, ArrowRightLeft } from "lucide-react"
import { BomFormType } from "@/hooks/useProduction"
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';
import { useMasterItems } from '@/hooks/useMasterItems';
import BomMaterialPicker from './BomMaterialPicker';

interface BomFormProps {
  showBomForm: boolean
  setShowBomForm: (v: boolean) => void
  bomForm: BomFormType
  setBomForm: React.Dispatch<React.SetStateAction<BomFormType>>
  handleBomAdd: (e: React.FormEvent) => void
  warehouses: any[]
  showMoveModal: { id: string, warehouse_ids: string[] } | null
  setShowMoveModal: (v: any) => void
  moveModalSelectedIds: string[]
  setMoveModalSelectedIds: React.Dispatch<React.SetStateAction<string[]>>
  handleBomMove: (bomId: string, warehouseIds: string[]) => void
}

export default function BomForm({
  showBomForm,
  setShowBomForm,
  bomForm,
  setBomForm,
  handleBomAdd,
  warehouses,
  showMoveModal,
  setShowMoveModal,
  moveModalSelectedIds,
  setMoveModalSelectedIds,
  handleBomMove
}: BomFormProps) {
  const { t } = useLanguage();
  const { items: masterItems } = useMasterItems();
  const [isSubmitting, setIsSubmitting] = React.useState(false)

  const onSubmit = async (e: React.FormEvent) => {
    if (isSubmitting) return
    setIsSubmitting(true)
    try {
      await handleBomAdd(e)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      {/* BOM 등록 모달 */}
      {showBomForm && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b bg-gray-50/50 dark:bg-neutral-800/30 border-gray-100 dark:border-neutral-800">
              <h2 className="font-bold text-lg flex items-center gap-2"><Plus className="w-5 h-5 text-indigo-500"/> {t('신규 BOM 레시피 설계')}</h2>
              <button onClick={() => setShowBomForm(false)} className="p-1 hover:bg-gray-200 dark:hover:bg-neutral-800 rounded-lg transition-colors"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <form onSubmit={onSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
              <div>
                <span className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5 block">{t('사용할 창고 선택 * (다중 선택 가능)')}</span>
                <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto p-2 bg-gray-50 dark:bg-neutral-950 border border-gray-200 dark:border-neutral-800 rounded-xl">
                  <label className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${bomForm.warehouse_ids.includes('ALL') ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-gray-200 dark:border-neutral-700 hover:bg-gray-50'}`}>
                    <input type="checkbox" className="w-4 h-4 text-indigo-600 rounded" checked={bomForm.warehouse_ids.includes('ALL')}
                      onChange={(e) => setBomForm(f => ({ ...f, warehouse_ids: e.target.checked ? ['ALL'] : [] }))} />
                    <span className="font-bold text-xs text-gray-800 dark:text-white">{t('전체 공용')}</span>
                  </label>
                  {warehouses.map(w => (
                    <label key={w.id} className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${bomForm.warehouse_ids.includes(w.id) ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-gray-200 dark:border-neutral-700 hover:bg-gray-50'}`}>
                      <input type="checkbox" className="w-4 h-4 text-indigo-600 rounded" checked={bomForm.warehouse_ids.includes(w.id)}
                        onChange={(e) => setBomForm(f => ({ ...f, warehouse_ids: e.target.checked ? [...f.warehouse_ids.filter(id => id !== 'ALL'), w.id] : f.warehouse_ids.filter(id => id !== w.id) }))} />
                      <span className="text-xs text-gray-700 dark:text-gray-300 truncate">{w.name}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="bomform-product-name" className="text-sm font-bold text-gray-700 dark:text-gray-300">{t('제품명 *')}</label>
                  <input id="bomform-product-name" required value={bomForm.product_name} onChange={e => setBomForm(f => ({ ...f, product_name: e.target.value }))} className="w-full mt-1.5 px-3 py-2.5 border border-gray-300 rounded-xl text-sm outline-none" />
                </div>
                <div>
                  <label htmlFor="bomform-product-code" className="text-sm font-bold text-gray-700 dark:text-gray-300">{t('제품 코드')}</label>
                  <input id="bomform-product-code" value={bomForm.product_code} onChange={e => setBomForm(f => ({ ...f, product_code: e.target.value }))} className="w-full mt-1.5 px-3 py-2.5 border border-gray-300 rounded-xl text-sm outline-none" />
                </div>
              </div>
              <div className="bg-gray-50 dark:bg-neutral-800/50 p-4 rounded-xl border border-gray-100 dark:border-neutral-800">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-bold text-gray-700 dark:text-gray-300">{t('투입 자재 (1개 생산 기준)')}</span>
                  <button type="button" onClick={() => setBomForm(f => ({ ...f, materials: [...f.materials, { name: '', qty: '', unit: '개' }] }))} className="text-xs text-indigo-600 font-bold bg-indigo-50 px-3 py-1.5 rounded-lg flex items-center gap-1">{t('열 추가')}</button>
                </div>
                <div className="space-y-2">
                  {bomForm.materials.map((m, i) => (
                    <div key={i} className="flex gap-2 items-center bg-white p-2 rounded-lg border border-gray-200">
                      <BomMaterialPicker
                        name={m.name}
                        sku_code={m.sku_code}
                        unit={m.unit}
                        items={masterItems}
                        onSelect={(sel) => {
                          const ms = [...bomForm.materials];
                          ms[i].name = sel.name;
                          ms[i].sku_code = sel.sku_code;
                          if (sel.unit) ms[i].unit = sel.unit;
                          setBomForm((f) => ({ ...f, materials: ms }));
                        }}
                        onChangeName={(newName) => {
                          const ms = [...bomForm.materials];
                          ms[i].name = newName;
                          ms[i].sku_code = undefined;
                          setBomForm((f) => ({ ...f, materials: ms }));
                        }}
                      />
                      <input placeholder={t('수량')} type="number" step="0.01" value={m.qty} onChange={e => { const ms = [...bomForm.materials]; ms[i].qty = e.target.value; setBomForm(f => ({ ...f, materials: ms })) }} className="w-20 px-3 py-2 border-none rounded text-sm text-right font-medium outline-none bg-transparent" />
                      <select value={m.unit} onChange={e => { const ms = [...bomForm.materials]; ms[i].unit = e.target.value; setBomForm(f => ({ ...f, materials: ms })) }} className="w-20 px-2 py-2 border-none rounded text-sm font-medium outline-none cursor-pointer bg-transparent">
                        {['개', 'BOX', 'kg', 'g', 'L', 'ml', 'm', 'cm', 'set'].map(u => <option key={u} value={u}>{u}</option>)}
                      </select>
                      {bomForm.materials.length > 1 && <button type="button" onClick={() => setBomForm(f => ({ ...f, materials: f.materials.filter((_, j) => j !== i) }))} className="p-1.5 text-gray-400 hover:text-red-500 rounded-md"><X className="w-4 h-4" /></button>}
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex gap-3 pt-4">
                <button type="button" onClick={() => setShowBomForm(false)} className="flex-1 py-3 border rounded-xl text-sm font-bold text-gray-600">{t('취소')}</button>
                <button type="submit" disabled={isSubmitting} className="flex-1 py-3 bg-indigo-600 disabled:opacity-50 text-white rounded-xl text-sm font-bold shadow-md cursor-pointer">{isSubmitting ? t('처리 중...') : t('BOM 등록 확정')}</button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* BOM 창고 이동 모달 */}
      {showMoveModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-sm border border-gray-200 overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b bg-gray-50/50">
              <h2 className="font-bold text-base flex items-center gap-2"><ArrowRightLeft className="w-4 h-4 text-indigo-500" /> {t('대상 창고 설정')}</h2>
              <button onClick={() => setShowMoveModal(null)} className="p-1 hover:bg-gray-200 rounded-lg"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="space-y-1.5 max-h-48 overflow-y-auto p-2 bg-gray-50 border rounded-xl">
                <label className="flex items-center gap-2 p-2 hover:bg-gray-100 rounded cursor-pointer">
                  <input type="checkbox" className="w-4 h-4 text-indigo-600 rounded" checked={moveModalSelectedIds.includes('ALL')} onChange={(e) => setMoveModalSelectedIds(e.target.checked ? ['ALL'] : [])} />
                  <span className="text-xs font-bold text-gray-800">{t('전체 공용')}</span>
                </label>
                {warehouses.map(w => (
                  <label key={w.id} className="flex items-center gap-2 p-2 hover:bg-gray-100 rounded cursor-pointer">
                    <input type="checkbox" className="w-4 h-4 text-indigo-600 rounded" checked={moveModalSelectedIds.includes(w.id)}
                      onChange={(e) => setMoveModalSelectedIds(prev => e.target.checked ? [...prev.filter(id => id !== 'ALL'), w.id] : prev.filter(id => id !== w.id))} />
                    <span className="text-xs text-gray-700">{w.name}</span>
                  </label>
                ))}
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => setShowMoveModal(null)} className="flex-1 py-2.5 border rounded-xl text-xs font-bold text-gray-600">{t('취소')}</button>
                <button onClick={() => handleBomMove(showMoveModal.id, moveModalSelectedIds)} className="flex-1 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold">{t('저장')}</button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </>
  )
}
