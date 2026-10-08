"use client";

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Lock } from 'lucide-react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import JournalEntryForm from '@/components/finance/JournalEntryForm';
import MobileERPWrapper from '@/components/mobile/MobileERPWrapper';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { useJournalApi } from '@/hooks/finance/journal/useJournalApi';
import { useJournalEntries } from '@/hooks/finance/useJournalEntries';
import { filterJournalEntries } from './filterJournalEntries';
import { JournalBulkConfirmButton } from './JournalBulkConfirmButton';
import { JournalEntriesTable } from './JournalEntriesTable';
import { JournalEntryToolbar } from './JournalEntryToolbar';
import { JournalFilterBar } from './JournalFilterBar';
import type { JournalEntry, JournalFilters } from './types';
import { useJournalExcelUpload } from './useJournalExcelUpload';
import { useJournalOcrScan } from './useJournalOcrScan';
import { toKstDateString } from '@/lib/kst';
import { hasPermission } from '@/utils/permissions';

export function JournalEntriesContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { apiEntries, isLoadingApi, loadEntries, uploadJournalEntries, runOcrScan, handleStatusChange } = useJournalEntries();
  const [showForm, setShowForm] = useState(false);
  const [filteredEntries, setFilteredEntries] = useState<JournalEntry[]>([]);
  const [onlyDraft, setOnlyDraft] = useState(false);
  const [startDate, setStartDate] = useState(toKstDateString());
  const [endDate, setEndDate] = useState(toKstDateString());
  const [isRecentWeek, setIsRecentWeek] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [sortOrder, setSortOrder] = useState<JournalFilters['sortOrder']>('desc');
  const [monthInput, setMonthInput] = useState('');
  const searchParams = useSearchParams();
  const highlightId = searchParams.get('highlight');
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const today = toKstDateString();
  const excelUpload = useJournalExcelUpload({ uploadJournalEntries });
  const ocr = useJournalOcrScan({ runOcrScan });
  const hasCustomPermission = hasPermission(appUser, 'canViewFinance');

  useEffect(() => { if (appUser?.company_code) loadEntries(); }, [appUser?.company_code]);
  useEffect(() => { if (highlightId) { setHighlightedId(highlightId); setStartDate(''); setEndDate(''); setIsRecentWeek(false); setMonthInput(''); } }, [highlightId]);
  useEffect(() => {
    if (!highlightedId || filteredEntries.length === 0) return;
    const timer = setTimeout(() => document.getElementById(`journal-row-${highlightedId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
    return () => clearTimeout(timer);
  }, [highlightedId, filteredEntries]);
  useEffect(() => setFilteredEntries(filterJournalEntries(apiEntries, { startDate, endDate, isRecentWeek, keyword, monthInput, sortOrder }, today) as JournalEntry[]), [apiEntries, startDate, endDate, isRecentWeek, keyword, monthInput, sortOrder, today]);

  const handleMonthChange = (monthValue: string) => {
    setMonthInput(monthValue);
    setIsRecentWeek(false);
    if (!monthValue) { setStartDate(today); setEndDate(today); return; }
    const [year, month] = monthValue.split('-').map(Number);
    const toLocalDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    setStartDate(toLocalDate(new Date(year, month - 1, 1)));
    setEndDate(toLocalDate(new Date(year, month, 0)));
  };
  const handleRecentWeekChange = (checked: boolean) => { setIsRecentWeek(checked); if (checked) setMonthInput(''); else { setStartDate(today); setEndDate(today); } };
  const handleSetToday = () => { setIsRecentWeek(false); setMonthInput(''); setStartDate(today); setEndDate(today); };
  const handleFormSuccess = () => { setShowForm(false); ocr.clearOcrData(); loadEntries(); };
  const handleFormCancel = () => { setShowForm(false); ocr.clearOcrData(); };
  const openManualForm = () => { ocr.openManualForm(); setShowForm(true); };

  const apiFetch = useApiClient();
  const { handleReverse } = useJournalApi({
    company_code: appUser?.company_code ?? undefined,
    apiFetch,
  });

  const handleConfirm = async (id: string) => {
    const ok = await handleStatusChange(id, 'POSTED');
    if (ok) await loadEntries();
  };

  const handleReject = async (id: string, reason: string) => {
    const ok = await handleStatusChange(id, 'REJECTED', reason);
    if (ok) await loadEntries();
  };

  const handleReverseEntry = async (id: string, reason: string) => {
    const ok = await handleReverse(id, reason);
    if (ok) await loadEntries();
  };

  const displayEntries = onlyDraft
    ? filteredEntries.filter((e) => e.status === 'DRAFT' || e.status === 'PENDING')
    : filteredEntries;

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('이 메뉴를 열람할 권한이 부여되지 않았습니다.')}<br />
          {t('최고관리자 또는 부서장에게 권한 설정을 요청하세요.')}
        </p>
      </div>
    );
  }

  return (
    <MobileERPWrapper title={t('mod.finance')}>
      <SubscriptionGuard moduleId="finance">
        <div className="p-4 sm:p-8 max-w-7xl mx-auto">
          <JournalEntryToolbar
            aiTokenBalance={appUser?.ai_token_balance}
            isFormOpen={showForm}
            t={t}
            onExcelUpload={excelUpload}
            onOcrFileChange={(event) => ocr.handleOcrFileChange(event, () => setShowForm(true))}
            onOpenManualForm={openManualForm}
          />
          {showForm ? (
            <div className="mb-8">
              <JournalEntryForm
                ocrFile={ocr.ocrFile}
                initialData={ocr.ocrInitialData}
                onSuccess={handleFormSuccess}
                onCancel={handleFormCancel}
              />
            </div>
          ) : (
            <>
              <JournalFilterBar
                endDate={endDate}
                isRecentWeek={isRecentWeek}
                keyword={keyword}
                monthInput={monthInput}
                onKeywordChange={setKeyword}
                onMonthChange={handleMonthChange}
                onRecentWeekChange={handleRecentWeekChange}
                onSetToday={handleSetToday}
                onSortOrderToggle={() => setSortOrder((previous) => (previous === 'desc' ? 'asc' : 'desc'))}
                sortOrder={sortOrder}
                startDate={startDate}
                t={t}
                today={today}
              />
              <div className="flex items-center justify-between my-3 px-1">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300">
                  <input
                    type="checkbox"
                    checked={onlyDraft}
                    onChange={(e) => setOnlyDraft(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 dark:border-neutral-700 dark:bg-neutral-800"
                  />
                  <span>{t('승인 대기만')}</span>
                </label>
                <JournalBulkConfirmButton entries={displayEntries} visible={onlyDraft} onDone={loadEntries} />
              </div>
              <JournalEntriesTable
                entries={displayEntries}
                isLoading={isLoadingApi}
                highlightedId={highlightedId}
                t={t}
                onConfirm={handleConfirm}
                onReject={handleReject}
                onReverse={handleReverseEntry}
              />
            </>
          )}
        </div>
      </SubscriptionGuard>
    </MobileERPWrapper>
  );
}
