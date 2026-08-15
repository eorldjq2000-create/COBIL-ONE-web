"use client";

import React from "react";
import { FolderOpen, Package, ArrowRightLeft, Layers } from "lucide-react";

interface BomCardProps {
  bom: any;
  warehouses: any[];
  isExpanded: boolean;
  onToggleExpand: () => void;
  onOpenMoveModal: () => void;
}

export function BomCard({
  bom,
  warehouses,
  isExpanded,
  onToggleExpand,
  onOpenMoveModal,
}: BomCardProps) {
  const warehouseLabel = bom.warehouse_ids?.includes("ALL")
    ? "전체 공용"
    : bom.warehouse_ids?.length > 1
    ? `${warehouses.find((w) => w.id === bom.warehouse_ids[0])?.name || "창고"} 외 ${bom.warehouse_ids.length - 1}곳`
    : bom.warehouse_name || "미지정";

  const materialsWarehouseLabel = bom.warehouse_ids?.includes("ALL")
    ? "전체 공용"
    : bom.warehouse_ids?.length > 0
    ? warehouses
        .filter((w) => bom.warehouse_ids.includes(w.id))
        .map((w) => w.name)
        .join(", ")
    : "소속 창고 미지정";

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden shadow-sm hover:shadow transition-shadow group">
      <div className="p-4 flex items-start justify-between">
        <div 
          className="flex items-start gap-3 cursor-pointer flex-1"
          onClick={onToggleExpand}
        >
          <div className="p-2 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-500 rounded-lg">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <p className="font-bold text-gray-900 dark:text-white text-lg">{bom.product_name}</p>
            <div className="flex items-center gap-2 mt-1 text-xs text-gray-500">
              <span className="bg-gray-100 dark:bg-neutral-800 px-2 py-0.5 rounded text-gray-600 font-medium max-w-[200px] truncate" title={bom.warehouse_name}>
                {warehouseLabel}
              </span>
              <span>{bom.product_code}</span>
              <span>· 자재 {bom.materials?.length || 0}종</span>
            </div>
          </div>
        </div>
        
        {/* 폴더 이동 버튼 */}
        <button 
          onClick={(e) => { 
            e.stopPropagation();
            onOpenMoveModal();
          }}
          className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors relative group/btn"
          title="다른 창고로 이동"
        >
          <ArrowRightLeft className="w-5 h-5" />
        </button>
      </div>

      {isExpanded && (
        <div className="border-t border-gray-100 dark:border-neutral-800 p-4 bg-gray-50/50 dark:bg-neutral-800/30">
          <div className="flex justify-between items-start sm:items-center flex-col sm:flex-row gap-2 mb-3">
            <p className="text-xs font-semibold text-gray-500 uppercase flex items-center gap-1">
              <Layers className="w-3 h-3"/> 투입 자재 목록 (1{bom.unit} 기준)
            </p>
            <div className="text-xs text-indigo-500/80 dark:text-indigo-400/80 flex items-center gap-1 flex-wrap text-right">
              <FolderOpen className="w-3 h-3" />
              {materialsWarehouseLabel}
            </div>
          </div>
          <div className="space-y-2">
            {bom.materials?.map((m: any, i: number) => (
              <div key={i} className="flex justify-between items-center text-sm p-2 bg-white dark:bg-neutral-800 rounded border border-gray-100 dark:border-neutral-700">
                <span className="text-gray-700 dark:text-gray-300 font-medium">{m.name}</span>
                <span className="font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 px-2 py-0.5 rounded">{m.qty} {m.unit}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
