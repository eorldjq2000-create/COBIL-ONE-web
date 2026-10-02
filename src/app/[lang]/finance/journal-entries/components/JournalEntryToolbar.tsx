import { useState, type ChangeEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, Download, Plus, ScanText, Upload, Info, Settings, CalendarCheck, Coins } from 'lucide-react'
import { downloadModuleExcelTemplate } from '@/lib/excelUtils'
import { useAuth } from '@/contexts/AuthContext'
import { hasPermission } from '@/utils/permissions'
import { PostingModeSetting } from './PostingModeSetting'
import { MonthLockModal } from './MonthLockModal'
import { OpeningBalanceModal } from './OpeningBalanceModal'

const OUTLINE_BTN = [
  'px-3 py-2 border border-neutral-300 dark:border-neutral-700 font-medium rounded-lg',
  'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800',
  'flex items-center gap-2 transition-colors',
].join(' ')

interface JournalEntryToolbarProps {
  aiTokenBalance?: number
  isFormOpen: boolean
  t: (key: string) => string
  onExcelUpload: (event: ChangeEvent<HTMLInputElement>) => void
  onOcrFileChange: (event: ChangeEvent<HTMLInputElement>) => void
  onOpenManualForm: () => void
}

export function JournalEntryToolbar({
  aiTokenBalance,
  isFormOpen,
  t,
  onExcelUpload,
  onOcrFileChange,
  onOpenManualForm,
}: JournalEntryToolbarProps) {
  const [isSettingOpen, setIsSettingOpen] = useState(false);
  const [isMonthLockOpen, setIsMonthLockOpen] = useState(false);
  const [isOpeningBalanceOpen, setIsOpeningBalanceOpen] = useState(false);
  const { appUser } = useAuth();
  const canConfigure = hasPermission(appUser, 'canWriteFinance');
  const isMasterOrAdmin = appUser?.role === 'master' || appUser?.role === 'admin';

  return (
    <>
      <div className="flex items-center gap-4 mb-6">
        <Link
          href="/finance"
          className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition"
        >
          <ArrowLeft className="w-6 h-6 text-gray-500" />
        </Link>
        <h1 className="text-3xl font-bold flex-1 text-gray-900 dark:text-white">
          {t('일반전표 관리')}
        </h1>
        <div className="flex items-center gap-2 no-print">
          {isMasterOrAdmin && (
            <button
              type="button"
              onClick={() => setIsOpeningBalanceOpen(true)}
              className={OUTLINE_BTN}
            >
              <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              {t('기초잔액')}
            </button>
          )}
          {canConfigure && (
            <>
              <button
                type="button"
                onClick={() => setIsMonthLockOpen(true)}
                className={OUTLINE_BTN}
              >
                <CalendarCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                {t('월 마감')}
              </button>
              <button
                type="button"
                onClick={() => setIsSettingOpen(true)}
                className={OUTLINE_BTN}
              >
                <Settings className="w-4 h-4" />
                {t('전표 반영 설정')}
              </button>
            </>
          )}
          <button
            onClick={() => downloadModuleExcelTemplate('FINANCE')}
            className="px-3 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium rounded-lg flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            {t('양식')}
          </button>
          <label className="px-3 py-2 border border-indigo-300 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 cursor-pointer font-medium rounded-lg flex items-center gap-2 transition-colors">
            <Upload className="w-4 h-4" />
            {t('업로드')}
            <input type="file" accept=".xlsx, .xls" className="hidden" onChange={onExcelUpload} />
          </label>
          <button
            onClick={() => window.print()}
            className="px-3 py-2 border border-gray-400 text-gray-600 hover:bg-gray-50 font-medium rounded-lg flex items-center gap-2"
          >
            {t('프린트')}
          </button>
          <div className="flex items-center gap-2">
            <div className="flex flex-col items-end mr-2">
              <span className="text-[10px] text-gray-500 font-bold uppercase">{t('잔여 토큰')}</span>
              <span className="text-sm font-black text-amber-500">
                {aiTokenBalance?.toLocaleString() || 0}
              </span>
            </div>
            <label className="px-4 py-2 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-lg text-sm font-bold flex items-center gap-2 cursor-pointer transition-colors shadow-sm">
              <ScanText className="w-4 h-4" />
              {t('영수증 스캔 (OCR)')}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={onOcrFileChange}
              />
            </label>
            <div className="group relative">
              <Info className="w-4 h-4 text-gray-400 cursor-help" />
              <div className="absolute right-0 top-full mt-2 w-64 p-2 bg-gray-900 text-white text-xs rounded-lg opacity-0 group-hover:opacity-100 transition pointer-events-none z-10 shadow-lg">
                {t('영수증을 스캔하면 AI가 금액, 상호명 등을 추출합니다. (10 토큰 차감)')}
              </div>
            </div>
          </div>
          {!isFormOpen && (
            <button
              onClick={onOpenManualForm}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg flex items-center gap-2 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              {t('전표 등록')}
            </button>
          )}
        </div>
      </div>
      <PostingModeSetting isOpen={isSettingOpen} onClose={() => setIsSettingOpen(false)} />
      <MonthLockModal isOpen={isMonthLockOpen} onClose={() => setIsMonthLockOpen(false)} />
      <OpeningBalanceModal isOpen={isOpeningBalanceOpen} onClose={() => setIsOpeningBalanceOpen(false)} />
    </>
  );
}
