"use client";

import React from "react";
import { Plus, X } from "lucide-react";
import { BomFormType } from "@/hooks/useProduction";
import ModalPortal from '@/components/common/ModalPortal';

interface BomFormModalProps {
  showBomForm: boolean;
  setShowBomForm: (v: boolean) => void;
  warehouses: any[];
  bomForm: BomFormType;
  setBomForm: React.Dispatch<React.SetStateAction<BomFormType>>;
  handleBomAdd: (e: React.FormEvent) => void;
}

export function BomFormModal({
  showBomForm,
  setShowBomForm,
  warehouses,
  bomForm,
  setBomForm,
  handleBomAdd,
}: BomFormModalProps) {
  if (!showBomForm) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b bg-gray-50/50 dark:bg-neutral-800/30 border-gray-100 dark:border-neutral-800">
          <h2 className="font-bold text-lg flex items-center gap-2">
            <Plus className="w-5 h-5 text-indigo-500" /> 신규 BOM 레시피 설계
          </h2>
          <button
            onClick={() => setShowBomForm(false)}
            className="p-1 hover:bg-gray-200 dark:hover:bg-neutral-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>
        <form onSubmit={handleBomAdd} className="p-5 space-y-4 overflow-y-auto flex-1">
          <div>
            <span className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5 block">
              이 BOM 레시피를 사용할 창고 선택 * (다중 선택 가능)
            </span>
            <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto p-2 bg-gray-50 dark:bg-neutral-950 border border-gray-200 dark:border-neutral-800 rounded-xl">
              <label className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${bomForm.warehouse_ids.includes('ALL') ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-gray-200 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800'}`}>
                <input
                  type="checkbox"
                  className="w-4 h-4 text-indigo-600 rounded"
                  checked={bomForm.warehouse_ids.includes('ALL')}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setBomForm((f) => ({ ...f, warehouse_ids: ['ALL'] }));
                    } else {
                      setBomForm((f) => ({ ...f, warehouse_ids: [] }));
                    }
                  }}
                />
                <span className="font-bold text-xs text-gray-800 dark:text-white">전체 공용</span>
              </label>
              {warehouses.map((w) => (
                <label key={w.id} className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${bomForm.warehouse_ids.includes(w.id) ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-gray-200 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800'}`}>
                  <input
                    type="checkbox"
                    className="w-4 h-4 text-indigo-600 rounded"
                    checked={bomForm.warehouse_ids.includes(w.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setBomForm((f) => ({ ...f, warehouse_ids: [...f.warehouse_ids.filter((id) => id !== 'ALL'), w.id] }));
                      } else {
                        setBomForm((f) => ({ ...f, warehouse_ids: f.warehouse_ids.filter((id) => id !== w.id) }));
                      }
                    }}
                  />
                  <span className="text-xs text-gray-700 dark:text-gray-300 truncate">{w.name}</span>
                </label>
              ))}
            </div>
            {bomForm.warehouse_ids.length === 0 && (
              <p className="text-xs text-red-500 mt-1">* 1개 이상의 창고를 선택하거나 전체 공용을 선택하세요.</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="bom-product-name-input" className="text-sm font-bold text-gray-700 dark:text-gray-300">제품명 *</label>
              <input
                id="bom-product-name-input"
                required
                value={bomForm.product_name}
                onChange={(e) => setBomForm((f) => ({ ...f, product_name: e.target.value }))}
                className="w-full mt-1.5 px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none"
                placeholder="예: 스마트 의자 A형"
              />
            </div>
            <div>
              <label htmlFor="bom-product-code-input" className="text-sm font-bold text-gray-700 dark:text-gray-300">제품 코드</label>
              <input
                id="bom-product-code-input"
                value={bomForm.product_code}
                onChange={(e) => setBomForm((f) => ({ ...f, product_code: e.target.value }))}
                className="w-full mt-1.5 px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none"
                placeholder="예: CHAIR-A001"
              />
            </div>
          </div>
          <div className="bg-gray-50 dark:bg-neutral-800/50 p-4 rounded-xl border border-gray-100 dark:border-neutral-800">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-bold text-gray-700 dark:text-gray-300">투입 자재 (1개 생산 기준)</span>
              <button
                type="button"
                onClick={() => setBomForm((f) => ({ ...f, materials: [...f.materials, { name: '', qty: '', unit: 'kg' }] }))}
                className="text-xs text-indigo-600 font-bold bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg flex items-center gap-1 transition-colors"
              >
                <Plus className="w-3 h-3" />자재 열 추가
              </button>
            </div>
            <div className="space-y-2">
              {bomForm.materials.map((m, i) => (
                <div key={i} className="flex gap-2 items-center bg-white dark:bg-neutral-900 p-2 rounded-lg border border-gray-200 dark:border-neutral-700 shadow-sm">
                  <input
                    placeholder="자재명 (정확히 입력)"
                    value={m.name}
                    onChange={(e) => {
                      const ms = [...bomForm.materials];
                      ms[i].name = e.target.value;
                      setBomForm((f) => ({ ...f, materials: ms }));
                    }}
                    className="flex-1 px-3 py-2 border-none rounded text-sm bg-transparent focus:ring-1 focus:ring-indigo-500 outline-none"
                  />
                  <div className="w-px h-6 bg-gray-200"></div>
                  <input
                    placeholder="수량"
                    type="number"
                    step="0.01"
                    value={m.qty}
                    onChange={(e) => {
                      const ms = [...bomForm.materials];
                      ms[i].qty = e.target.value;
                      setBomForm((f) => ({ ...f, materials: ms }));
                    }}
                    className="w-20 px-3 py-2 border-none rounded text-sm bg-transparent text-right font-medium focus:ring-1 focus:ring-indigo-500 outline-none"
                  />
                  <select
                    value={m.unit}
                    onChange={(e) => {
                      const ms = [...bomForm.materials];
                      ms[i].unit = e.target.value;
                      setBomForm((f) => ({ ...f, materials: ms }));
                    }}
                    className="w-20 px-2 py-2 border-none rounded text-sm bg-transparent font-medium text-gray-500 focus:ring-1 focus:ring-indigo-500 outline-none cursor-pointer"
                  >
                    {['kg', 'g', 'L', 'mL', '개', 'm', 'EA'].map((u) => <option key={u}>{u}</option>)}
                  </select>
                  {bomForm.materials.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setBomForm((f) => ({ ...f, materials: f.materials.filter((_, j) => j !== i) }))}
                      className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-md transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={() => setShowBomForm(false)}
              className="flex-1 py-3 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 transition-colors"
            >
              취소
            </button>
            <button
              type="submit"
              className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md transition-all active:scale-[0.98]"
            >
              BOM 등록 확정
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
