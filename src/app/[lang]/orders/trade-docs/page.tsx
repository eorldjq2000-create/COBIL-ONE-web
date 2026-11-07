'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { hasPermission } from '@/utils/permissions/clientPermissions';
import { deriveAccess } from '@/components/trade/tradeDocList.logic';
import { useTradeDocList } from '@/components/trade/useTradeDocList';
import { useTradeUpload } from '@/components/trade/useTradeUpload';
import TradeDocList from '@/components/trade/TradeDocList';
import TradeUpload from '@/components/trade/TradeUpload';
import TradeV2Provider from '@/components/trade/TradeV2Provider';

function TradeDocsContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [keyword, setKeyword] = useState('');

  const access = useMemo(() => deriveAccess({
    role: appUser?.role,
    canWriteSales: hasPermission(appUser, 'canWriteSales'),
    canManageWarehouse: hasPermission(appUser, 'canManageWarehouse'),
    canViewSales: hasPermission(appUser, 'canViewSales'),
  }), [appUser]);

  const list = useTradeDocList({ access });
  const upload = useTradeUpload({ access, onChanged: list.reload });

  const handleOpenUpload = useCallback(() => {
    upload.reset();
    setUploadOpen(true);
  }, [upload]);

  const handleCloseUpload = useCallback(() => {
    setUploadOpen(false);
    upload.reset();
    list.reload();
  }, [upload, list]);

  const handleResume = useCallback((id: string) => {
    setUploadOpen(true);
    upload.resume(id);
  }, [upload]);

  const hrefOf = useCallback((id: string) => `/orders/trade-docs/${encodeURIComponent(id)}`, []);

  return (
    <div className="container mx-auto px-4 py-6 max-w-7xl">
      {access.v && list.status !== 'closed' && (
        <div className="flex justify-end mb-2">
          <a href="/orders/trade-docs/lc" className="min-h-[44px] inline-flex items-center px-3 text-sm text-blue-700 hover:underline">
            {t('신용장 관리')}
          </a>
        </div>
      )}
      <TradeDocList
        t={t}
        access={access}
        state={list}
        keyword={keyword}
        onKeyword={setKeyword}
        onTab={list.selectTab}
        onLc={list.selectLc}
        onLoadMore={list.loadMore}
        onReload={list.reload}
        onOpenUpload={handleOpenUpload}
        onResume={handleResume}
        hrefOf={hrefOf}
      />

      {uploadOpen && (
        <TradeUpload
          t={t}
          access={access}
          lcs={list.lcs}
          step={upload.step}
          errorCode={upload.errorCode}
          errorMessage={upload.errorMessage}
          estimate={upload.estimate}
          busy={upload.busy}
          onUpload={upload.upload}
          onStartRead={upload.startRead}
          onClose={handleCloseUpload}
        />
      )}
    </div>
  );
}

export default function TradeDocsPage() {
  return (
    <SubscriptionGuard feature="trade">
      <TradeV2Provider>
        <TradeDocsContent />
      </TradeV2Provider>
    </SubscriptionGuard>
  );
}
