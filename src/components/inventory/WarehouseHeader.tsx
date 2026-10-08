"use client"

import React from 'react'
import Link from 'next/link'
import { ArrowLeft, ScanBarcode, Upload, Download, Printer, MapPin } from 'lucide-react'
import { toast } from 'sonner'
import { exportToExcel, importFromExcel, downloadExcelTemplate } from '@/lib/excelUtils'
import { useLanguage } from "@/contexts/LanguageContext";
import PrintOptionModal from "@/components/dashboard/PrintOptionModal";
import InventoryImportModal from "@/components/inventory/import/InventoryImportModal";
import LocationManagerModal from "@/components/warehouse/locations/LocationManagerModal";
import { hasPermission } from "@/utils/permissions/clientPermissions";

import type { AppUser } from "@/contexts/AuthContext";

interface WarehouseFolder {
  folder_id: string;
  folder_name?: string;
  folder_type?: "GENERAL" | "CONSUMABLE" | string;
}

interface WarehouseHeaderProps {
  listName: string
  listId: string
  selectedFolderId: string
  folders: WarehouseFolder[]
  appUser: AppUser | null
  canUseScanner: boolean
  canUseExcel: boolean
  setIsScannerOpen: (v: boolean) => void
}

export default function WarehouseHeader({
  listName,
  listId,
  selectedFolderId,
  folders,
  appUser,
  canUseScanner,
  canUseExcel,
  setIsScannerOpen
}: WarehouseHeaderProps) {
  const { t } = useLanguage();
  const [isLocationModalOpen, setIsLocationModalOpen] = React.useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = React.useState(false);
  const [printSelectedList, setPrintSelectedList] = React.useState(listId);
  const [isImportModalOpen, setIsImportModalOpen] = React.useState(false);
  const [selectedImportFile, setSelectedImportFile] = React.useState<File | null>(null);
  const canManageWarehouse = hasPermission(appUser, 'canManageWarehouse');

  return (
    <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
      <div className="flex items-center gap-4">
        <Link href="/warehouse">
          <button className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors shrink-0">
            <ArrowLeft className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
          </button>
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl md:text-2xl font-bold text-neutral-900 dark:text-white truncate">
            {listName}
          </h1>
          <p className="text-xs md:text-sm text-neutral-500 dark:text-neutral-400">{t('재고 관리 상세')}</p>
        </div>
      </div>
      
      <div className="flex flex-wrap items-center gap-2">
        {canManageWarehouse && (
          <button 
            onClick={() => setIsLocationModalOpen(true)}
            className="flex items-center justify-center gap-2 px-3 py-2 md:px-4 md:py-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors border border-neutral-200 dark:border-neutral-700 text-sm md:text-base flex-1 md:flex-none"
            title={t('보관위치 관리')}
          >
            <MapPin className="w-4 h-4 md:w-5 md:h-5 shrink-0 text-blue-500" />
            <span className="hidden md:inline whitespace-nowrap">{t('보관위치 관리')}</span>
          </button>
        )}

        <button 
          onClick={() => setIsPrintModalOpen(true)}
          className="flex items-center justify-center gap-2 px-3 py-2 md:px-4 md:py-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors border border-neutral-200 dark:border-neutral-700 text-sm md:text-base flex-1 md:flex-none"
          title={t('자재대장 인쇄')}
        >
          <Printer className="w-4 h-4 md:w-5 md:h-5 shrink-0 text-blue-500" />
          <span className="hidden md:inline whitespace-nowrap">{t('자재대장 인쇄')}</span>
        </button>

        <button 
          onClick={() => {
            if (!canUseScanner) {
              toast.error("스마트 스캐너 기능은 프로 요금제 이상에서 제공됩니다. 요금제를 업그레이드해주세요.")
              return
            }
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
              toast.error(t('오프라인 상태에서는 실시간 카메라 스캐너를 사용할 수 없습니다. 인터넷 연결을 확인해 주세요.'));
              return;
            }
            setIsScannerOpen(true)
          }}
          className="flex items-center justify-center gap-2 px-3 py-2 md:px-4 md:py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-medium rounded-lg hover:bg-neutral-800 dark:hover:bg-neutral-200 transition-colors shadow-sm text-sm md:text-base flex-1 md:flex-none whitespace-nowrap"
        >
          <ScanBarcode className="w-4 h-4 md:w-5 md:h-5" />
          <span>{t('바코드 스캔')}</span>
        </button>
        
        <label 
          className="flex items-center justify-center gap-2 px-3 py-2 md:px-4 md:py-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors cursor-pointer border border-neutral-200 dark:border-neutral-700 text-sm md:text-base flex-1"
          onClick={(e) => {
            if (!canUseExcel) {
              e.preventDefault();
              toast.error(t("엑셀 업로드 기능은 베이직 요금제 이상에서 제공됩니다."));
            }
          }}
        >
          <Upload className="w-4 h-4 md:w-5 md:h-5 shrink-0" />
          <span className="hidden md:inline whitespace-nowrap">{t('엑셀 업로드')}</span>
          <input
            type="file"
            accept=".xlsx, .xls"
            className="hidden"
            disabled={!canUseExcel}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                setSelectedImportFile(file);
                setIsImportModalOpen(true);
                e.target.value = '';
              }
            }}
          />
        </label>

        <button 
          onClick={() => {
            if (!canUseExcel) {
              toast.error("업로드 양식 다운로드는 베이직 요금제 이상에서 제공됩니다.")
              return
            }
            const rawType = selectedFolderId === "all" ? "GENERAL" : (folders.find(f => f.folder_id === selectedFolderId)?.folder_type || "GENERAL")
            const fType: "GENERAL" | "CONSUMABLE" = rawType === "CONSUMABLE" ? "CONSUMABLE" : "GENERAL"
            downloadExcelTemplate(fType)
          }}
          className="flex items-center justify-center gap-2 px-3 py-2 md:px-4 md:py-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors border border-neutral-200 dark:border-neutral-700 text-sm md:text-base flex-1 md:flex-none"
          title={t('업로드 양식 다운로드')}
        >
          <Download className="w-4 h-4 md:w-5 md:h-5 shrink-0" />
          <span className="hidden md:inline whitespace-nowrap">{t('업로드 양식')}</span>
        </button>
        
        <button 
          onClick={() => {
            if (!canUseExcel) {
              toast.error("엑셀 다운로드 기능은 베이직 요금제 이상에서 제공됩니다.")
              return
            }
            const fName = selectedFolderId === "all" ? "전체자재" : (folders.find(f => f.folder_id === selectedFolderId)?.folder_name || "자재")
            const rawType = selectedFolderId === "all" ? "GENERAL" : (folders.find(f => f.folder_id === selectedFolderId)?.folder_type || "GENERAL")
            const fType: "GENERAL" | "CONSUMABLE" = rawType === "CONSUMABLE" ? "CONSUMABLE" : "GENERAL"
            exportToExcel(listId, selectedFolderId, fName, fType, appUser?.company_code || null)
          }}
          className="flex items-center justify-center gap-2 px-3 py-2 md:px-4 md:py-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors border border-neutral-200 dark:border-neutral-700 text-sm md:text-base flex-1 md:flex-none"
          title={t('엑셀 다운로드')}
        >
          <Download className="w-4 h-4 md:w-5 md:h-5 shrink-0" />
          <span className="hidden md:inline whitespace-nowrap">{t('엑셀 다운로드')}</span>
        </button>
      </div>

      <PrintOptionModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        printSelectedList={printSelectedList}
        setPrintSelectedList={setPrintSelectedList}
        lists={[{ list_id: listId, list_name: listName }]}
        handlePrint={() => { setIsPrintModalOpen(false); window.print(); }}
      />

      <InventoryImportModal
        isOpen={isImportModalOpen}
        onClose={() => { setIsImportModalOpen(false); setSelectedImportFile(null); }}
        listId={listId}
        folderId={selectedFolderId}
        folderType={selectedFolderId === 'all' ? 'GENERAL' : (folders.find((f) => f.folder_id === selectedFolderId)?.folder_type === 'CONSUMABLE' ? 'CONSUMABLE' : 'GENERAL')}
        initialFile={selectedImportFile}
      />

      <LocationManagerModal
        isOpen={isLocationModalOpen}
        onClose={() => setIsLocationModalOpen(false)}
        warehouseId={listId}
        warehouseName={listName}
      />
    </header>
  )
}
