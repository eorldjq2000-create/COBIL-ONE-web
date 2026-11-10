'use client';

import React, { useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { ArrowLeft, Download, CheckCircle, XCircle, AlertTriangle, RotateCcw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import ModalPortal from '@/components/common/ModalPortal';
import { canConfirmEdi, canDownloadRaw } from './ediAccess.logic';
import { canConfirm, draftTotals, statusBadge, type EdiDocumentItem } from './ediInbox.logic';
import EdiDraftLines from './EdiDraftLines';

interface EdiInboundDraftProps {
  doc: EdiDocumentItem;
  onBack: () => void;
  onRelink: (id: string) => Promise<any>;
  onConfirm: (id: string) => Promise<any>;
  onReject: (id: string, reason: string) => Promise<any>;
  onReopen: (id: string) => Promise<any>;
  onDownloadRaw: (id: string) => Promise<any>;
  isActionLoading: boolean;
}

export default function EdiInboundDraft({
  doc, onBack, onRelink, onConfirm, onReject, onReopen, onDownloadRaw, isActionLoading,
}: EdiInboundDraftProps) {
  const router = useRouter();
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const canConfirmPerm = canConfirmEdi(appUser);
  const canDownloadPerm = canDownloadRaw(appUser);

  const [isRejectOpen, setIsRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [isConfirmedSuccess, setIsConfirmedSuccess] = useState(false);

  const badge = statusBadge(doc.status, doc.unmapped_count);
  const total = draftTotals(doc.parsed?.lines);
  const unmappedCount = doc.unmapped_count ?? (doc.parsed?.lines?.filter((l) => l.match === 'UNMAPPED' || !l.item_id).length || 0);
  const isConfirmEnabled = canConfirm(doc) && canConfirmPerm && !isActionLoading;

  const handleConfirmOrder = async () => {
    const res = await onConfirm(doc.doc_id);
    if (res.ok) setIsConfirmedSuccess(true);
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = rejectReason.trim();
    if (trimmed.length < 1 || trimmed.length > 200) {
      setRejectError(t('반려 사유를 입력하세요 (1~200자)'));
      return;
    }
    const res = await onReject(doc.doc_id, trimmed);
    if (res.ok) setIsRejectOpen(false);
  };

  return (
    <div className="w-full space-y-6 pb-28 md:pb-12">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center gap-1.5 transition"
        >
          <ArrowLeft className="w-4 h-4" />{t('목록')}
        </button>
        <span className={`text-xs px-3 py-1 rounded-full font-medium border ${badge.colorClass}`}>
          {badge.label} <span className="font-mono text-[11px] ml-1">{doc.status}</span>
        </span>
      </div>

      {isConfirmedSuccess && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-3 shadow">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <CheckCircle className="w-5 h-5 text-emerald-600" />
            <span>{t('수주가 만들어졌습니다')}</span>
          </div>
          <button
            type="button"
            onClick={() => router.push(`/${lang}/orders/sales-orders`)}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow transition"
          >
            {t('수주 목록 보기')}
          </button>
        </div>
      )}

      <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
        <div><span className="block text-xs text-zinc-400 mb-1">{t('발주번호')}</span><span className="font-semibold text-zinc-900 dark:text-zinc-100 font-mono">{doc.po_number || doc.doc_id}</span></div>
        <div><span className="block text-xs text-zinc-400 mb-1">{t('발주일')}</span><span className="text-zinc-800 dark:text-zinc-200">{doc.parsed?.po_date || '-'}</span></div>
        <div><span className="block text-xs text-zinc-400 mb-1">{t('납기')}</span><span className="text-zinc-800 dark:text-zinc-200">{doc.parsed?.delivery_date || '-'}</span></div>
        <div><span className="block text-xs text-zinc-400 mb-1">{t('배송지')}</span><span className="text-zinc-800 dark:text-zinc-200">{doc.parsed?.ship_to?.name || doc.parsed?.ship_to?.code || '-'}</span></div>
      </div>

      {doc.status === 'REJECTED' && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-sm flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <XCircle className="w-5 h-5 text-rose-500 shrink-0" />
            <span><strong>{t('반려 사유')}:</strong> {doc.reject_reason || '-'}</span>
          </div>
          {canConfirmPerm && (
            <button
              type="button"
              disabled={isActionLoading}
              onClick={() => onReopen(doc.doc_id)}
              className="min-h-[44px] px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />{t('다시 열기')}
            </button>
          )}
        </div>
      )}

      {unmappedCount > 0 && doc.status !== 'REJECTED' && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-sm flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
          <span>{t('연결 안 된 줄이 있습니다. 품목을 연결해야 수주를 확정할 수 있습니다.')} ({t('연결 안 된 줄')} {unmappedCount})</span>
        </div>
      )}

      <EdiDraftLines lines={doc.parsed?.lines || []} partnerId={doc.partner_id} onRelink={() => onRelink(doc.doc_id)} />

      <div className="flex justify-end p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 text-sm">
        <span className="text-zinc-600 dark:text-zinc-400 mr-3">{t('공급가 합계')}:</span>
        <span className="font-bold font-mono text-base text-zinc-900 dark:text-zinc-100">{formatCurrency(total)}</span>
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/90 dark:bg-zinc-900/90 backdrop-blur border-t border-zinc-200 dark:border-zinc-800 p-3 md:p-4 shadow-lg flex items-center justify-end gap-3">
        {canDownloadPerm && (
          <button
            type="button"
            disabled={isActionLoading}
            onClick={() => onDownloadRaw(doc.doc_id)}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 transition"
          >
            <Download className="w-4 h-4" />{t('원문 받기')}
          </button>
        )}
        {doc.status !== 'REJECTED' && doc.status !== 'CONFIRMED' && canConfirmPerm && (
          <button
            type="button"
            disabled={isActionLoading}
            onClick={() => setIsRejectOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-sm font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 transition"
          >
            {t('반려')}
          </button>
        )}
        {doc.status !== 'REJECTED' && doc.status !== 'CONFIRMED' && (
          <button
            type="button"
            disabled={!isConfirmEnabled}
            onClick={handleConfirmOrder}
            className="min-h-[44px] px-6 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 transition"
          >
            <CheckCircle className="w-4 h-4" />{isActionLoading ? t('확정 중…') : t('수주 확정')}
          </button>
        )}
      </div>

      {isRejectOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="relative w-full max-w-sm rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-2xl">
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 mb-3">{t('반려 사유')}</h3>
              {rejectError && <p className="text-xs text-red-500 mb-2">{rejectError}</p>}
              <form onSubmit={handleRejectSubmit} className="space-y-4">
                <textarea
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder={t('반려 사유를 입력하세요 (1~200자)')}
                  className="w-full p-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => { setIsRejectOpen(false); setRejectError(null); }} className="min-h-[44px] px-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-600 dark:text-zinc-300">{t('닫기')}</button>
                  <button type="submit" disabled={isActionLoading} className="min-h-[44px] px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition">{t('반려')}</button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
