'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { hasPermission } from '@/utils/permissions/clientPermissions';
import { deriveAccess } from '@/components/trade/tradeDocList.logic';
import { useTradeDoc } from '@/components/trade/useTradeDoc';
import TradeV2Provider from '@/components/trade/TradeV2Provider';

function TradeDocDetailContent({ id }: { id: string }) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const router = useLocalizedRouter();

  const access = deriveAccess({
    role: appUser?.role,
    canWriteSales: hasPermission(appUser, 'canWriteSales'),
    canManageWarehouse: hasPermission(appUser, 'canManageWarehouse'),
    canViewSales: hasPermission(appUser, 'canViewSales'),
  });

  const { doc, status, errorCode, busy, deleted, remove, reload } = useTradeDoc(id, access, appUser?.role ?? undefined);

  const goBack = useCallback(() => router.push('/orders/trade-docs'), [router]);

  useEffect(() => {
    if (deleted) router.push('/orders/trade-docs');
  }, [deleted, router]);

  if (status === 'loading') {
    return (
      <div className="container mx-auto px-4 py-8 max-w-7xl animate-pulse space-y-4">
        <div className="h-8 bg-neutral-200 rounded w-1/4" />
        <div className="h-24 bg-neutral-100 rounded" />
      </div>
    );
  }

  if (status === 'notFound') {
    return (
      <div className="container mx-auto px-4 py-16 max-w-lg text-center space-y-4">
        <p className="text-neutral-700 font-semibold">{t('서류를 찾을 수 없습니다')}</p>
        <button type="button" onClick={goBack} className="px-4 py-2 bg-neutral-800 text-white rounded text-sm min-h-[44px]">
          {t('목록으로')}
        </button>
      </div>
    );
  }

  if (status === 'closed') {
    return (
      <div className="container mx-auto px-4 py-16 max-w-lg text-center space-y-4">
        <p className="text-neutral-700 font-semibold">{t('무역 서류를 조회할 권한이 없습니다.')}</p>
        <button type="button" onClick={goBack} className="px-4 py-2 border rounded text-sm min-h-[44px]">
          {t('목록으로')}
        </button>
      </div>
    );
  }

  if (status === 'error' || !doc) {
    return (
      <div className="container mx-auto px-4 py-16 max-w-lg text-center space-y-4">
        <div className="p-4 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
          {errorCode ? `${t('오류 코드')}: ${errorCode}` : t('처리 중 오류가 발생했습니다')}
        </div>
        <div className="flex justify-center gap-2">
          <button type="button" onClick={reload} className="px-4 py-2 bg-primary-600 text-white rounded text-sm min-h-[44px]">
            {t('다시 시도')}
          </button>
          <button type="button" onClick={goBack} className="px-4 py-2 border rounded text-sm min-h-[44px]">
            {t('목록으로')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-6 max-w-4xl space-y-6">
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-xl font-bold">{t('무역 서류 상세')}</h1>
          <p className="text-sm text-neutral-500 font-mono">{doc.document_no}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={goBack} className="px-3 py-1.5 border rounded text-sm min-h-[44px]">
            {t('목록으로')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove()}
            className="px-3 py-1.5 bg-red-600 text-white rounded text-sm min-h-[44px] hover:bg-red-700 disabled:opacity-50"
          >
            {t('삭제')}
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-950 border rounded-lg p-5 space-y-4">
        <h2 className="font-semibold text-base">{t('기본 정보')}</h2>
        <dl className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-neutral-500">{t('서류 번호')}</dt>
            <dd className="font-mono font-medium">{doc.document_no}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">{t('무역 구분')}</dt>
            <dd className="font-medium">{doc.trade_type}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">{t('서류 종류')}</dt>
            <dd className="font-medium">{doc.document_type}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">{t('상태')}</dt>
            <dd className="font-medium">{doc.status}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">{t('파일 ID')}</dt>
            <dd className="font-mono">{doc.file_object_id ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">{t('등록일')}</dt>
            <dd>{doc.created_at ? String(doc.created_at) : '—'}</dd>
          </div>
        </dl>
      </div>

      <div className="p-4 bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm text-neutral-600 dark:text-neutral-400">
        <p className="font-medium">{t('필드 심사는 준비 중입니다.')}</p>
        <p className="text-xs text-neutral-500 mt-1">{t('추출된 필드 검증 및 OCR 데이터 심사 기능은 추후 제공될 예정입니다.')}</p>
      </div>
    </div>
  );
}

export default function TradeDocDetailPage({ params }: { params: Promise<{ id: string }> | { id: string } }) {
  const [resolvedId, setResolvedId] = useState<string | null>(() => {
    if ('id' in params && typeof params.id === 'string') return params.id;
    return null;
  });

  useEffect(() => {
    if ('then' in params && typeof (params as Promise<{ id: string }>).then === 'function') {
      void (params as Promise<{ id: string }>).then((p) => setResolvedId(p.id));
    } else if ('id' in params) {
      setResolvedId((params as { id: string }).id);
    }
  }, [params]);

  if (!resolvedId) {
    return <div role="status">Loading...</div>;
  }

  return (
    <SubscriptionGuard feature="trade">
      <TradeV2Provider>
        <TradeDocDetailContent id={resolvedId} />
      </TradeV2Provider>
    </SubscriptionGuard>
  );
}
