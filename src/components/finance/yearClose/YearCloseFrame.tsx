'use client';

import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/utils/permissions';
import { useYearClose } from './useYearClose';
import { YearCloseHeader } from './YearCloseHeader';
import { YearCloseChecklistCard } from './YearCloseChecklistCard';
import { YearClosePreviewCard } from './YearClosePreviewCard';
import { YearCloseCompletedCard } from './YearCloseCompletedCard';
import { YearCloseComparisonTable } from './YearCloseComparisonTable';
import { YearCloseReopenModal } from './YearCloseReopenModal';

export default function YearCloseFrame() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const canView = hasPermission(appUser, 'canViewFinance', appUser?.companyDefaultWriteRank);

  const {
    year,
    setYear,
    statusData,
    isLoading,
    isActing,
    error,
    isMaster,
    isMasterOrAdmin,
    isBranchUser,
    fetchStatus,
    handleStartClosing,
    handleExecuteClose,
    handleReopen,
    comparisonRows,
  } = useYearClose();

  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);
  const [showComparison, setShowComparison] = useState(true);

  if (!canView) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-neutral-200 bg-white p-6 text-sm text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900">
        <p>{t('재무 조회 권한이 없습니다 (canViewFinance).')}</p>
      </div>
    );
  }

  const status = statusData?.status || 'OPEN';

  return (
    <div className="space-y-6">
      <YearCloseHeader
        year={year}
        onYearChange={setYear}
        status={status}
        isLoading={isLoading}
        onRefresh={fetchStatus}
        isBranchUser={isBranchUser}
        isMasterOrAdmin={isMasterOrAdmin}
      />

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {status === 'OPEN' && (
        <YearCloseChecklistCard
          checklist={statusData?.checklist}
          isLoading={isLoading}
          isActing={isActing}
          canStart={Boolean(statusData?.checklist?.can_start)}
          onStartClosing={handleStartClosing}
          isMasterOrAdmin={isMasterOrAdmin}
          isBranchUser={isBranchUser}
        />
      )}

      {status === 'CLOSING' && (
        <YearClosePreviewCard
          preview={statusData?.preview}
          year={year}
          isLoading={isLoading}
          isActing={isActing}
          onCancel={fetchStatus}
          onExecuteClose={handleExecuteClose}
          isMasterOrAdmin={isMasterOrAdmin}
          isBranchUser={isBranchUser}
        />
      )}

      {status === 'CLOSED' && (
        <div className="space-y-6">
          <YearCloseCompletedCard
            year={year}
            doc={statusData?.doc}
            isMaster={isMaster}
            onOpenReopenModal={() => setIsReopenModalOpen(true)}
            showComparison={showComparison}
            onToggleComparison={() => setShowComparison((prev) => !prev)}
          />

          {showComparison && (
            <YearCloseComparisonTable rows={comparisonRows} year={year} />
          )}
        </div>
      )}

      <YearCloseReopenModal
        isOpen={isReopenModalOpen}
        onClose={() => setIsReopenModalOpen(false)}
        year={year}
        onConfirmReopen={handleReopen}
        isActing={isActing}
      />
    </div>
  );
}
