'use client';

import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { EdiPartner } from './ediPartner.logic';
import { outboundMessageFor, type EdiDocumentItem } from './ediOutbound.logic';

interface EdiFailedTableProps {
  documents: EdiDocumentItem[];
  partners: EdiPartner[];
  onSelectDoc: (id: string) => void;
  onSend?: (id: string) => Promise<any>;
  isActionLoading?: boolean;
}

export default function EdiFailedTable({
  documents,
  partners,
  onSelectDoc,
  onSend,
  isActionLoading,
}: EdiFailedTableProps) {
  const { t } = useLanguage();
  const partnerMap = new Map(partners.map((p) => [p.partner_id, p.client_name || p.sender_id]));

  if (documents.length === 0) {
    return (
      <div className="p-16 text-center rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400 mb-3">
          <AlertCircle className="w-6 h-6" />
        </div>
        <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
          {t('실패한 전송이 없습니다')}
        </p>
      </div>
    );
  }

  const getReason = (doc: EdiDocumentItem) => {
    if (doc.status === 'PARSE_FAILED') {
      const subCode = doc.errors?.[0]?.code;
      return subCode ? outboundMessageFor(subCode) : t('EDI 문서 구문 분석에 실패했습니다');
    }
    if (doc.last_error_code) return outboundMessageFor(doc.last_error_code);
    if (doc.status === 'GIVE_UP') return t('자동 재시도를 멈췄습니다. 원문을 받아 거래처에 직접 전달하세요');
    return t('실패');
  };

  const getDocType = (doc: EdiDocumentItem) => {
    if (doc.doc_type === 'EDI_856' || doc.direction === 'OUT') return t('출하 통보 (ASN)');
    return t('발주서 (850)');
  };

  return (
    <div className="w-full">
      {/* 모바일 카드 뷰 */}
      <div className="block sm:hidden space-y-3">
        {documents.map((doc) => {
          const partnerName = partnerMap.get(doc.partner_id) || doc.partner_id;
          const docType = getDocType(doc);
          const reason = getReason(doc);
          const canResend = (doc.direction === 'OUT' || doc.doc_type === 'EDI_856') &&
            (doc.status === 'FAILED' || doc.status === 'GENERATED');

          return (
            <div
              key={doc.doc_id}
              onClick={() => onSelectDoc(doc.doc_id)}
              className="min-h-[44px] p-4 rounded-xl border border-rose-200 dark:border-rose-900/40 bg-white dark:bg-zinc-900 shadow-sm hover:border-rose-400 cursor-pointer transition flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">{docType}</span>
                <span className="text-xs text-zinc-500">{partnerName}</span>
              </div>
              <p className="text-xs text-rose-600 dark:text-rose-400 break-words">{reason}</p>
              {canResend && onSend && (
                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    disabled={isActionLoading}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSend(doc.doc_id);
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isActionLoading ? 'animate-spin' : ''}`} />
                    {t('다시 보내기')}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 데스크톱 테이블 뷰 */}
      <div className="hidden sm:block overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-800/50 text-zinc-500 dark:text-zinc-400 text-xs border-b border-zinc-200 dark:border-zinc-800">
            <tr>
              <th className="px-4 py-3 font-medium">{t('문서 종류')}</th>
              <th className="px-4 py-3 font-medium">{t('거래처')}</th>
              <th className="px-4 py-3 font-medium">{t('원인')}</th>
              <th className="px-4 py-3 font-medium text-right">{t('작업')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
            {documents.map((doc) => {
              const partnerName = partnerMap.get(doc.partner_id) || doc.partner_id;
              const docType = getDocType(doc);
              const reason = getReason(doc);
              const canResend = (doc.direction === 'OUT' || doc.doc_type === 'EDI_856') &&
                (doc.status === 'FAILED' || doc.status === 'GENERATED');

              return (
                <tr
                  key={doc.doc_id}
                  onClick={() => onSelectDoc(doc.doc_id)}
                  className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer transition min-h-[44px]"
                >
                  <td className="px-4 py-3.5 font-semibold text-zinc-900 dark:text-zinc-100">{docType}</td>
                  <td className="px-4 py-3.5 text-zinc-600 dark:text-zinc-300">{partnerName}</td>
                  <td className="px-4 py-3.5 text-xs text-rose-600 dark:text-rose-400 max-w-md">{reason}</td>
                  <td className="px-4 py-3.5 text-right">
                    {canResend && onSend && (
                      <button
                        type="button"
                        disabled={isActionLoading}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSend(doc.doc_id);
                        }}
                        className="min-h-[44px] px-3.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isActionLoading ? 'animate-spin' : ''}`} />
                        {t('다시 보내기')}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
