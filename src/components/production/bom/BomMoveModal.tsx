"use client";

import React from "react";
import { ArrowRightLeft, X } from "lucide-react";
import ModalPortal from '@/components/common/ModalPortal';

interface BomMoveModalProps {
  showMoveModal: { id: string; warehouse_ids: string[] } | null;
  setShowMoveModal: (v: any) => void;
  warehouses: any[];
  moveModalSelectedIds: string[];
  setMoveModalSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  handleBomMove: (bomId: string, warehouseIds: string[]) => void;
}

export function BomMoveModal({
  showMoveModal,
  setShowMoveModal,
  warehouses,
  moveModalSelectedIds,
  setMoveModalSelectedIds,
  handleBomMove,
}: BomMoveModalProps) {
  if (!showMoveModal) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b bg-gray-50/50 dark:bg-neutral-800/30 border-gray-100 dark:border-neutral-800">
          <h2 className="font-bold text-base flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-indigo-500" /> BOM 사용 창고 변경
          </h2>
          <button onClick={() => setShowMoveModal(null)} className="p-1 hover:bg-gray-200 rounded-lg transition-colors">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-xs text-gray-500">이 BOM을 사용하거나 소속시킬 대상 창고를 설정하세요.</p>
          <div className="space-y-1.5 max-h-48 overflow-y-auto p-2 bg-gray-50 dark:bg-neutral-950 border rounded-xl">
            <label className="flex items-center gap-2 p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded cursor-pointer">
              <input
                type="checkbox"
                className="w-4 h-4 text-indigo-600 rounded"
                checked={moveModalSelectedIds.includes('ALL')}
                onChange={(e) => {
                  if (e.target.checked) setMoveModalSelectedIds(['ALL']);
                  else setMoveModalSelectedIds([]);
                }}
              />
              <span className="text-xs font-bold text-gray-800 dark:text-white">전체 공용</span>
            </label>
            {warehouses.map((w) => (
              <label key={w.id} className="flex items-center gap-2 p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 text-indigo-600 rounded"
                  checked={moveModalSelectedIds.includes(w.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setMoveModalSelectedIds((prev) => [...prev.filter((id) => id !== 'ALL'), w.id]);
                    } else {
                      setMoveModalSelectedIds((prev) => prev.filter((id) => id !== w.id));
                    }
                  }}
                />
                <span className="text-xs text-gray-700 dark:text-gray-300">{w.name}</span>
              </label>
            ))}
          </div>
          <div className="flex gap-2 pt-2">
            <button
              onClick={() => setShowMoveModal(null)}
              className="flex-1 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-50 transition-colors"
            >
              취소
            </button>
            <button
              onClick={() => handleBomMove(showMoveModal.id, moveModalSelectedIds)}
              className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md"
            >
              변경 사항 저장
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
