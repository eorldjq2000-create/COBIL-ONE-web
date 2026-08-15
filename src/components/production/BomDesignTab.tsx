"use client";

import React from 'react';
import { Search, FolderOpen, Plus } from "lucide-react";
import { BomFormType } from "@/hooks/useProduction";
import { BomCard } from "./bom/BomCard";
import { BomFormModal } from "./bom/BomFormModal";
import { BomMoveModal } from "./bom/BomMoveModal";

interface BomDesignTabProps {
  boms: any[];
  warehouses: any[];
  loading: boolean;
  bomSearchQuery: string;
  setBomSearchQuery: (v: string) => void;
  activeBomWarehouseTab: string;
  setActiveBomWarehouseTab: (v: string) => void;
  filteredBoms: any[];
  expandedBom: string | null;
  setExpandedBom: (v: string | null) => void;
  showBomForm: boolean;
  setShowBomForm: (v: boolean) => void;
  bomForm: BomFormType;
  setBomForm: React.Dispatch<React.SetStateAction<BomFormType>>;
  handleBomAdd: (e: React.FormEvent) => void;
  showMoveModal: { id: string; warehouse_ids: string[] } | null;
  setShowMoveModal: (v: any) => void;
  moveModalSelectedIds: string[];
  setMoveModalSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  handleBomMove: (bomId: string, warehouseIds: string[]) => void;
}

export default function BomDesignTab({
  warehouses,
  loading,
  bomSearchQuery,
  setBomSearchQuery,
  activeBomWarehouseTab,
  setActiveBomWarehouseTab,
  filteredBoms,
  expandedBom,
  setExpandedBom,
  showBomForm,
  setShowBomForm,
  bomForm,
  setBomForm,
  handleBomAdd,
  showMoveModal,
  setShowMoveModal,
  moveModalSelectedIds,
  setMoveModalSelectedIds,
  handleBomMove,
}: BomDesignTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:row justify-between gap-4 sm:flex-row">
        <div className="relative w-full sm:w-64">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search className="h-4 w-4 text-gray-400" />
          </div>
          <input
            type="text"
            placeholder="제품명 / 코드 검색"
            value={bomSearchQuery}
            onChange={(e) => setBomSearchQuery(e.target.value)}
            className="pl-10 w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-white dark:bg-neutral-900 focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow"
          />
        </div>
        <button
          onClick={() => setShowBomForm(true)}
          className="sm:ml-auto px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center gap-1.5 transition-all shadow-md active:scale-[0.98]"
        >
          <Plus className="w-4 h-4" /> 신규 BOM 등록
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setActiveBomWarehouseTab('all')}
          className={`flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium transition-colors whitespace-nowrap ${activeBomWarehouseTab === 'all' ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30' : 'border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-neutral-700 dark:text-gray-300'}`}
        >
          <FolderOpen className="w-4 h-4" /> 전체 보기
        </button>
        {warehouses.map((w) => (
          <button
            key={w.id}
            onClick={() => setActiveBomWarehouseTab(w.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium transition-colors whitespace-nowrap ${activeBomWarehouseTab === w.id ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30' : 'border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-neutral-700 dark:text-gray-300'}`}
          >
            <FolderOpen className="w-4 h-4" /> {w.name}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-gray-400">불러오는 중...</div>
      ) : filteredBoms.length === 0 ? (
        <div className="py-12 text-center text-gray-400 bg-white dark:bg-neutral-900 rounded-xl border border-dashed border-gray-300">
          이 폴더(창고)에는 아직 등록된 BOM이 없습니다.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredBoms.map((bom) => (
            <BomCard
              key={bom.id}
              bom={bom}
              warehouses={warehouses}
              isExpanded={expandedBom === bom.id}
              onToggleExpand={() => setExpandedBom(expandedBom === bom.id ? null : bom.id)}
              onOpenMoveModal={() => {
                const ids = bom.warehouse_ids || [];
                setShowMoveModal({ id: bom.id, warehouse_ids: ids });
                setMoveModalSelectedIds(ids);
              }}
            />
          ))}
        </div>
      )}

      <BomFormModal
        showBomForm={showBomForm}
        setShowBomForm={setShowBomForm}
        warehouses={warehouses}
        bomForm={bomForm}
        setBomForm={setBomForm}
        handleBomAdd={handleBomAdd}
      />

      <BomMoveModal
        showMoveModal={showMoveModal}
        setShowMoveModal={setShowMoveModal}
        warehouses={warehouses}
        moveModalSelectedIds={moveModalSelectedIds}
        setMoveModalSelectedIds={setMoveModalSelectedIds}
        handleBomMove={handleBomMove}
      />
    </div>
  );
}
