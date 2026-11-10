'use client';

import React, { useState } from 'react';
import { ArrowLeft, Send, Download, CheckCircle, Trash2, AlertTriangle, Info, FileSpreadsheet } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { formatKstDateTime } from '@/lib/kst';
import type { EdiPartner } from './ediPartner.logic';
import { outboundStatusBadge, outboundMessageFor, rawPurgeMessage, actionsForDocument, sendResultMessage, formatControlNo, type EdiDocumentItem } from './ediOutbound.logic';
import EdiRawDeleteDialog from './EdiRawDeleteDialog';

interface EdiDocumentDetailProps {
  doc: EdiDocumentItem;
  partner?: EdiPartner | null;
  onBack: () => void;
  onSend: (id: string) => Promise<any>;
  onPortalExport: (id: string, format: 'xlsx' | 'csv') => Promise<any>;
  onPortalDone: (id: string) => Promise<any>;
  onDownloadRaw: (id: string) => Promise<any>;
  onDeleteRaw: (id: string, reason: string) => Promise<any>;
  isActionLoading?: boolean;
}

export default function EdiDocumentDetail({
  doc, partner, onBack, onSend, onPortalExport, onPortalDone, onDownloadRaw, onDeleteRaw, isActionLoading,
}: EdiDocumentDetailProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const actions = actionsForDocument(doc, appUser, partner);
  const badge = outboundStatusBadge(doc.status);
  const partnerName = partner?.client_name || doc.partner_id;
  const isAsn = doc.direction === 'OUT' || doc.doc_type === 'EDI_856';
  const displayTitle = isAsn ? `ASN ${doc.shipment_no || doc.doc_id}` : `PO ${doc.po_number || doc.doc_id}`;

  const handleSend = async () => {
    const res = await onSend(doc.doc_id);
    if (res) setToastMsg(sendResultMessage(res.body || res));
  };

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button" onClick={onBack} aria-label={t('뒤로가기')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">{displayTitle}</h1>
              {doc.mock && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700">
                  {t('시험 전송')}
                </span>
              )}
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badge.colorClass}`}>{badge.label}</span>
            </div>
            <p className="text-xs text-zinc-500 mt-1">{partnerName}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {actions.send.enabled && (
            <button
              type="button" onClick={handleSend} disabled={isActionLoading}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <Send className="w-4 h-4" />{t('다시 보내기')}
            </button>
          )}
          {actions.portalExport.enabled && (
            <>
              <button
                type="button" onClick={() => onPortalExport(doc.doc_id, 'xlsx')} disabled={isActionLoading}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-semibold flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition disabled:opacity-50"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />{t('포털 양식 받기 (Excel)')}
              </button>
              <button
                type="button" onClick={() => onPortalExport(doc.doc_id, 'csv')} disabled={isActionLoading}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-semibold flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition disabled:opacity-50"
              >
                <Download className="w-4 h-4" />{t('포털 양식 받기 (CSV)')}
              </button>
            </>
          )}
          {actions.portalDone.enabled && (
            <button
              type="button" onClick={() => onPortalDone(doc.doc_id)} disabled={isActionLoading}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <CheckCircle className="w-4 h-4" />{t('입력 완료로 표시')}
            </button>
          )}
          {actions.downloadRaw.enabled && (
            <button
              type="button" onClick={() => onDownloadRaw(doc.doc_id)} disabled={isActionLoading}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-semibold flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition disabled:opacity-50"
            >
              <Download className="w-4 h-4" />{t('원문 받기')}
            </button>
          )}
          {actions.deleteRaw.enabled && (
            <button
              type="button" onClick={() => setIsDeleteDialogOpen(true)} disabled={isActionLoading}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" />{t('원문 삭제')}
            </button>
          )}
        </div>
      </div>

      {toastMsg && (
        <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 text-xs flex items-center justify-between gap-2">
          <span>{toastMsg}</span>
          <button type="button" onClick={() => setToastMsg(null)} className="min-h-[44px] min-w-[44px] flex items-center justify-center font-bold">×</button>
        </div>
      )}

      {doc.status === 'GIVE_UP' && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{t('자동 재시도를 멈췄습니다. 원문을 받아 거래처에 직접 전달하세요')}</span>
        </div>
      )}

      {doc.raw_purged_at && (
        <div className="p-4 rounded-xl bg-zinc-100 dark:bg-zinc-800/60 border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs flex items-center gap-2">
          <Info className="w-4 h-4 shrink-0 text-zinc-500" />
          <span>{doc.raw_purge_type === 'MANUAL' ? t('원문을 삭제했습니다') : t('원문 보관 기간이 지나 삭제되었습니다')}</span>
        </div>
      )}

      <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm">
        <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mb-4">{t('문서 정보')}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div><span className="text-zinc-400 block mb-1">{t('문서 종류')}</span><span className="font-semibold text-zinc-800 dark:text-zinc-200">{isAsn ? t('출하 통보 (ASN)') : t('발주서 (850)')}</span></div>
          <div><span className="text-zinc-400 block mb-1">{t('상태')}</span><span className="font-semibold text-zinc-800 dark:text-zinc-200">{badge.label}</span></div>
          <div><span className="text-zinc-400 block mb-1">{t('시도 횟수')}</span><span className="font-semibold text-zinc-800 dark:text-zinc-200">{doc.attempts ?? 0}{t('회')}</span></div>
          <div><span className="text-zinc-400 block mb-1">{t('제어번호')}</span><span className="font-mono text-zinc-800 dark:text-zinc-200">{formatControlNo(doc.control_no)}</span></div>
          <div><span className="text-zinc-400 block mb-1">{t('전송 시각')}</span><span className="text-zinc-800 dark:text-zinc-200">{formatKstDateTime(doc.sent_at || doc.created_at) || '-'}</span></div>
          <div><span className="text-zinc-400 block mb-1">{t('전송 방식')}</span><span className="text-zinc-800 dark:text-zinc-200">{doc.sent_via || partner?.transport || '-'}</span></div>
          {doc.last_error_code && (
            <div className="sm:col-span-2 lg:col-span-3">
              <span className="text-zinc-400 block mb-1">{t('마지막 오류')}</span>
              <span className="text-rose-600 dark:text-rose-400 font-semibold">{outboundMessageFor(doc.last_error_code)}</span>
            </div>
          )}
        </div>
      </div>

      <EdiRawDeleteDialog
        isOpen={isDeleteDialogOpen} onClose={() => setIsDeleteDialogOpen(false)}
        onDelete={async (reason) => {
          const res = await onDeleteRaw(doc.doc_id, reason);
          if (res?.ok !== false) setIsDeleteDialogOpen(false);
          return res;
        }}
        isActionLoading={isActionLoading}
      />
    </div>
  );
}
