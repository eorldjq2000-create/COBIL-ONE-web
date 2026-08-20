"use client";

import { FileSpreadsheet } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import type { InventoryList } from "@/hooks/mydb-dashboard/types";

interface DownloadTriggers {
  warehouse: { list_id?: string; list_name?: string } | boolean | null;
  allWarehouses: boolean;
  tax: boolean;
  journal: { startMonth: number; endMonth: number } | null;
  payroll: { month: number } | null;
  attendance: { month: number } | null;
  leave: boolean;
  sales: boolean;
  production: boolean;
  bom: boolean;
  client: boolean;
}

export interface QuickActionWarehouseList {
  id?: string;
  list_id?: string;
  list_name?: string;
  branch_id?: string;
}

interface AiDownloadQuickActionProps {
  downloadTriggers: DownloadTriggers;
  viewableLists: QuickActionWarehouseList[];
  isExporting: string | null;
  hasPermission: (type: string) => boolean;
  onDownloadWarehouse: (listId: string, listName: string) => void;
  onDownloadAllWarehouses: (lists: QuickActionWarehouseList[]) => void;
  onDownloadExpenses: () => void;
  onDownloadJournalEntries: (startM: number, endM: number) => void;
  onDownloadPayrolls: (m: number) => void;
  onDownloadAttendance: (m: number) => void;
  onDownloadLeaves: () => void;
  onDownloadSalesOrders: () => void;
  onDownloadProductionOrders: () => void;
  onDownloadBOM: () => void;
  onDownloadClients: () => void;
}

export default function AiDownloadQuickAction({
  downloadTriggers,
  viewableLists,
  isExporting,
  hasPermission,
  onDownloadWarehouse,
  onDownloadAllWarehouses,
  onDownloadExpenses,
  onDownloadJournalEntries,
  onDownloadPayrolls,
  onDownloadAttendance,
  onDownloadLeaves,
  onDownloadSalesOrders,
  onDownloadProductionOrders,
  onDownloadBOM,
  onDownloadClients,
}: AiDownloadQuickActionProps) {
    const { t } = useLanguage();
  return (
    <div className="w-full mt-2 p-4 rounded-xl border border-blue-500/20 bg-blue-50/30 dark:bg-blue-950/20 backdrop-blur-md flex flex-col sm:flex-row justify-between items-center gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center shrink-0">
          <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
        </div>
        <div className="min-w-0">
          <h4 className="text-xs font-bold text-neutral-800 dark:text-neutral-200">{t('데이터 백업/다운로드 퀵 액션')}</h4>
          <p className="text-[10px] text-neutral-400 dark:text-neutral-500 truncate mt-0.5">{t('권한 등급에 부합하는 자료의 다운로드를 지원합니다.')}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 w-full sm:w-auto shrink-0 justify-end">

        {/* 창고 자재 (권한 보유 시) */}
        {(downloadTriggers.warehouse || downloadTriggers.allWarehouses) && hasPermission("warehouse") && (
          <>
            {viewableLists.length > 1 && (
              <button onClick={() => onDownloadAllWarehouses(viewableLists)} disabled={isExporting !== null}
                className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-1.5 text-[10px] font-extrabold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-neutral-400 rounded-lg shadow-md transition-all ring-2 ring-blue-400/30">
                {isExporting === "all_warehouses" ? "통합 생성중..." : "📥 [통합] 전체 창고 받기"}
              </button>
            )}
            {viewableLists.map(l => (
              <button key={l.list_id || l.id} onClick={() => onDownloadWarehouse(l.list_id || l.id || '', l.list_name || '')} disabled={isExporting !== null}
                className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all">
                {isExporting === l.list_id ? "생성중..." : `📥 ${l.list_name} 받기`}
              </button>
            ))}
          </>
        )}

        {/* 세무/지출 (회계 권한) */}
        {downloadTriggers.tax && hasPermission("finance") && (
          <button onClick={onDownloadExpenses} disabled={isExporting !== null}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-pink-600 hover:bg-pink-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all">
            {isExporting === "expenses" ? "생성중..." : "📥 세무내역 받기"}
          </button>
        )}

        {/* 기간 전표 (회계 권한) */}
        {downloadTriggers.journal && hasPermission("finance") && (
          <button onClick={() => onDownloadJournalEntries(downloadTriggers.journal!.startMonth, downloadTriggers.journal!.endMonth)} disabled={isExporting !== null}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all">
            {isExporting === "journal" ? "생성중..." : `📥 ${downloadTriggers.journal.startMonth}월~${downloadTriggers.journal.endMonth}월 전표 받기`}
          </button>
        )}

        {/* 급여대장 (극비 권한만) */}
        {downloadTriggers.payroll && hasPermission("payroll") && (
          <button onClick={() => onDownloadPayrolls(downloadTriggers.payroll!.month)} disabled={isExporting !== null}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-violet-600 hover:bg-violet-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all">
            {isExporting === "payroll" ? "생성중..." : `📥 ${downloadTriggers.payroll.month}월 급여대장 받기`}
          </button>
        )}

        {/* 근태기록 (인사 권한) */}
        {downloadTriggers.attendance && hasPermission("hr") && (
          <button onClick={() => onDownloadAttendance(downloadTriggers.attendance!.month)} disabled={isExporting !== null}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-cyan-600 hover:bg-cyan-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all">
            {isExporting === "attendance" ? "생성중..." : `📥 ${downloadTriggers.attendance.month}월 근태기록 받기`}
          </button>
        )}

        {/* 휴가신청 (인사 권한) */}
        {downloadTriggers.leave && hasPermission("hr") && (
          <button onClick={onDownloadLeaves} disabled={isExporting !== null}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all">
            {isExporting === "leave" ? "생성중..." : "📥 휴가신청내역 받기"}
          </button>
        )}

        {/* 수발주 (영업 권한) */}
        {downloadTriggers.sales && hasPermission("sales") && (
          <button onClick={onDownloadSalesOrders} disabled={isExporting !== null}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all">
            {isExporting === "sales" ? "생성중..." : "📥 수발주현황 받기"}
          </button>
        )}

        {/* 생산지시 (생산 권한) */}
        {downloadTriggers.production && hasPermission("production") && (
          <button onClick={onDownloadProductionOrders} disabled={isExporting !== null}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-teal-600 hover:bg-teal-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all">
            {isExporting === "production" ? "생성중..." : "📥 생산지시 받기"}
          </button>
        )}

        {/* BOM (생산 권한) */}
        {downloadTriggers.bom && hasPermission("production") && (
          <button onClick={onDownloadBOM} disabled={isExporting !== null}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all">
            {isExporting === "bom" ? "생성중..." : "📥 BOM 목록 받기"}
          </button>
        )}

        {/* 거래처 (거래처 권한) */}
        {downloadTriggers.client && hasPermission("client") && (
          <button onClick={onDownloadClients} disabled={isExporting !== null}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-gray-700 hover:bg-gray-800 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all">
            {isExporting === "client" ? "생성중..." : "📥 거래처 목록 받기"}
          </button>
        )}

      </div>
    </div>
  );
}
