'use client';

import React, { use, useState, useMemo, useEffect, useCallback } from 'react';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { hasPermission } from '@/utils/permissions/clientPermissions';
import { deriveAccess } from '@/components/trade/tradeDocList.logic';
import { actions, summaryCounts, blockerText, detailErrorText } from '@/components/trade/tradeDocDetail.logic';
import { isYmd } from '@/components/trade/tradeDetailRequests';
import { useTradeDoc } from '@/components/trade/useTradeDoc';
import { useTradeDocPanels } from '@/components/trade/useTradeDocPanels';
import TradeDocHeader from '@/components/trade/TradeDocHeader';
import ReviewSplit from '@/components/trade/ReviewSplit';
import FieldPanel from '@/components/trade/FieldPanel';
import LcCheckTable from '@/components/trade/LcCheckTable';

function TradeDocDetailContent({ id }: { id: string }) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const router = useLocalizedRouter();

  const access = useMemo(() => deriveAccess({
    role: appUser?.role,
    canWriteSales: hasPermission(appUser, 'canWriteSales'),
    canManageWarehouse: hasPermission(appUser, 'canManageWarehouse'),
    canViewSales: hasPermission(appUser, 'canViewSales'),
  }), [appUser]);

  const role = appUser?.role ?? undefined;
  const tradeDoc = useTradeDoc(id, access, role);
  const panels = useTradeDocPanels(tradeDoc.doc, access);

  const [page, setPage] = useState(1);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [withOthers, setWithOthers] = useState(true);
  const [presentationDate, setPresentationDate] = useState('');

  const goBack = useCallback(() => router.push('/orders/trade-docs'), [router]);

  useEffect(() => {
    if (tradeDoc.deleted) router.push('/orders/trade-docs');
  }, [tradeDoc.deleted, router]);

  const doc = tradeDoc.doc;
  const act = useMemo(() => (doc ? actions(doc, access, role) : null), [doc, access, role]);
  const counts = useMemo(() => (doc ? summaryCounts(doc) : null), [doc]);
  const blockerTexts = useMemo(
    () => (tradeDoc.blockers ? tradeDoc.blockers.map((b) => blockerText(b, t)) : []),
    [tradeDoc.blockers, t]
  );

  const handleFocusField = useCallback((name: string) => {
    setFocusedField(name);
    const f = doc?.fields[name];
    if (f && typeof f.page === 'number') setPage(f.page);
  }, [doc]);

  const handleConfirm = useCallback(async () => {
    const pDate = presentationDate.trim();
    await tradeDoc.confirm({
      presentationDate: pDate && isYmd(pDate) ? pDate : undefined,
      docRefs: panels.lcState.docRefs && panels.lcState.docRefs.length > 0 ? panels.lcState.docRefs : undefined,
    });
  }, [presentationDate, panels.lcState.docRefs, tradeDoc]);

  if (tradeDoc.status === 'loading') {
    return (
      <div className="container mx-auto px-4 py-8 max-w-7xl animate-pulse space-y-4">
        <div className="h-8 bg-neutral-200 rounded w-1/4" />
        <div className="h-24 bg-neutral-100 rounded" />
        <div className="h-96 bg-neutral-100 rounded" />
      </div>
    );
  }

  if (tradeDoc.status === 'notFound' || tradeDoc.status === 'closed') {
    const msg = tradeDoc.status === 'notFound' ? t('서류를 찾을 수 없습니다') : t('무역 서류 인식은 준비 중입니다.');
    return (
      <div className="container mx-auto px-4 py-16 max-w-lg text-center space-y-4">
        <p className="text-neutral-700 font-semibold">{msg}</p>
        <button type="button" onClick={goBack} className="px-4 py-2 bg-neutral-800 text-white rounded text-sm min-h-[44px]">
          {t('목록으로')}
        </button>
      </div>
    );
  }

  if (tradeDoc.status === 'error' || !doc || !act || !counts) {
    return (
      <div className="container mx-auto px-4 py-16 max-w-lg text-center space-y-4">
        <div className="p-4 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
          {detailErrorText(tradeDoc.errorCode, t)}
        </div>
        <div className="flex justify-center gap-2">
          <button type="button" onClick={tradeDoc.reload} className="px-4 py-2 bg-primary-600 text-white rounded text-sm min-h-[44px]">
            {t('다시 시도')}
          </button>
          <button type="button" onClick={goBack} className="px-4 py-2 border rounded text-sm min-h-[44px]">
            {t('목록으로')}
          </button>
        </div>
      </div>
    );
  }

  if (doc.status === 'UPLOADED' || doc.status === 'UPLOADING' || doc.status === 'EXTRACTING' || doc.status === 'RETRYING') {
    return (
      <div className="container mx-auto px-4 py-12 max-w-2xl">
        <div className="p-6 bg-white dark:bg-neutral-950 border border-neutral-200 rounded-xl space-y-4">
          <p className="text-sm text-neutral-700">{t('아직 읽는 중이거나 읽기 전입니다. 목록에서 읽기를 시작하세요')}</p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={goBack} className="px-3 py-1.5 border rounded text-xs min-h-[44px]">{t('목록으로')}</button>
            {act.remove && (
              <button type="button" disabled={tradeDoc.busy} onClick={tradeDoc.remove} className="px-3 py-1.5 bg-red-600 text-white rounded text-xs min-h-[44px]">{t('삭제')}</button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (doc.status === 'FAILED') {
    return (
      <div className="container mx-auto px-4 py-12 max-w-2xl">
        <div className="p-6 bg-white dark:bg-neutral-950 border border-red-200 rounded-xl space-y-4">
          <p className="text-sm font-semibold text-red-700">{t('읽지 못한 서류입니다')}</p>
          {doc.error?.code && <p className="text-xs text-neutral-600">{detailErrorText(doc.error.code, t)}</p>}
          <div className="flex items-center gap-2">
            <button type="button" onClick={goBack} className="px-3 py-1.5 border rounded text-xs min-h-[44px]">{t('목록으로')}</button>
            {act.remove && (
              <button type="button" disabled={tradeDoc.busy} onClick={tradeDoc.remove} className="px-3 py-1.5 bg-red-600 text-white rounded text-xs min-h-[44px]">{t('삭제')}</button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (doc.status === 'VOID') {
    return (
      <div className="container mx-auto px-4 py-12 max-w-2xl">
        <div className="p-6 bg-white dark:bg-neutral-950 border border-neutral-200 rounded-xl space-y-4">
          <p className="text-sm font-semibold text-neutral-800">{t('취소된 서류입니다')}</p>
          <p className="text-xs text-neutral-600">{t('사유')}: <span className="font-mono">{doc.void_reason ?? '—'}</span></p>
          <button type="button" onClick={goBack} className="px-3 py-1.5 border rounded text-xs min-h-[44px]">{t('목록으로')}</button>
        </div>
      </div>
    );
  }

  const pError = Boolean(presentationDate.trim() && !isYmd(presentationDate.trim()));
  const lcNode = act.lcPanel ? (
    <LcCheckTable
      t={t} state={panels.lcState} lcNumber={panels.lcNumber ?? t('신용장')} otherDocs={panels.lcDocs}
      withOthers={withOthers} onWithOthers={setWithOthers}
      presentationDate={presentationDate} onPresentationDate={setPresentationDate} presentationError={pError}
      canSave={access.sw && doc.status === 'CONFIRMED' && panels.lcState.status === 'ready'}
      onRun={() => panels.runLcCheck({ presentationDate, withOthers })}
      onSave={() => panels.saveLcCheck({ presentationDate, withOthers })}
    />
  ) : null;

  return (
    <div className="container mx-auto px-4 py-6 max-w-7xl space-y-6">
      <TradeDocHeader
        t={t} doc={doc} counts={counts} actions={act} busy={tradeDoc.busy} blockerTexts={blockerTexts}
        onConfirm={handleConfirm} onRemove={tradeDoc.remove} onVoid={tradeDoc.voidDoc}
        onTracking={panels.loadTracking} trackingState={panels.tracking} onBack={goBack}
      />
      <ReviewSplit
        t={t} doc={doc} filesState={panels.files} onLoadFile={panels.loadFile}
        page={page} onPage={setPage} lcPanel={act.lcPanel} lcTable={lcNode}
      >
        <FieldPanel
          t={t} doc={doc} canEdit={act.edit && !tradeDoc.busy} busy={tradeDoc.busy}
          onEdit={tradeDoc.editField} onConfirm={tradeDoc.confirmField}
          onOverride={tradeDoc.overrideField} onBulk={tradeDoc.bulkConfirm}
          focusedField={focusedField} onFocusField={handleFocusField}
        />
      </ReviewSplit>
      {act.lcPanel && <div className="hidden lg:block">{lcNode}</div>}
    </div>
  );
}

export default function TradeDocDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <SubscriptionGuard feature="trade">
      <TradeDocDetailContent id={id} />
    </SubscriptionGuard>
  );
}
