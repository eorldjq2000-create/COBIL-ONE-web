'use client';

import React from 'react';
import { Send, FileText } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatKstDateTime } from '@/lib/kst';
import type { EdiPartner } from './ediPartner.logic';
import { outboundStatusBadge, formatControlNo, type EdiDocumentItem } from './ediOutbound.logic';

interface EdiOutboundTableProps {
  documents: EdiDocumentItem[];
  partners: EdiPartner[];
  onSelectDoc: (id: string) => void;
  isLoading?: boolean;
}

export default function EdiOutboundTable({
  documents,
  partners,
  onSelectDoc,
  isLoading,
}: EdiOutboundTableProps) {
  const { t } = useLanguage();
  const partnerMap = new Map(partners.map((p) => [p.partner_id, p.client_name || p.sender_id]));

  if (!isLoading && documents.length === 0) {
    return (
      <div className="p-16 text-center rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400 mb-3">
          <Send className="w-6 h-6" />
        </div>
        <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
          {t('보낸 ASN 문서가 없습니다')}
        </p>
      </div>
    );
  }

  return (
    <div className="w-full">
      {/* 모바일 카드 뷰 */}
      <div className="block sm:hidden space-y-3">
        {documents.map((doc) => {
          const badge = outboundStatusBadge(doc.status);
          const partnerName = partnerMap.get(doc.partner_id) || doc.partner_id;
          const displayNo = doc.shipment_no || doc.shipment_id || doc.doc_id;
          const timeStr = formatKstDateTime(doc.sent_at || doc.created_at);

          return (
            <div
              key={doc.doc_id}
              onClick={() => onSelectDoc(doc.doc_id)}
              className="min-h-[44px] p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm hover:border-blue-500 cursor-pointer transition flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-zinc-400" />
                  {displayNo}
                </span>
                <div className="flex items-center gap-1.5">
                  {doc.mock && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700">
                      {t('시험 전송')}
                    </span>
                  )}
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${badge.colorClass}`}>
                    {badge.label}
                  </span>
                </div>
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center justify-between gap-2">
                <span>{partnerName}</span>
                <span>{t('제어번호')}: {formatControlNo(doc.control_no)}</span>
              </div>
              <div className="text-xs text-zinc-400 flex items-center justify-between">
                <span>{t('시도 횟수')}: {doc.attempts ?? 0}{t('회')}</span>
                <span>{timeStr || '-'}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 데스크톱 테이블 뷰 */}
      <div className="hidden sm:block overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-800/50 text-zinc-500 dark:text-zinc-400 text-xs border-b border-zinc-200 dark:border-zinc-800">
            <tr>
              <th className="px-4 py-3 font-medium">{t('출하번호')}</th>
              <th className="px-4 py-3 font-medium">{t('거래처')}</th>
              <th className="px-4 py-3 font-medium">{t('제어번호')}</th>
              <th className="px-4 py-3 font-medium">{t('상태')}</th>
              <th className="px-4 py-3 font-medium text-center">{t('시도 횟수')}</th>
              <th className="px-4 py-3 font-medium">{t('전송 시각')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
            {documents.map((doc) => {
              const badge = outboundStatusBadge(doc.status);
              const partnerName = partnerMap.get(doc.partner_id) || doc.partner_id;
              const displayNo = doc.shipment_no || doc.shipment_id || doc.doc_id;
              const timeStr = formatKstDateTime(doc.sent_at || doc.created_at);

              return (
                <tr
                  key={doc.doc_id}
                  onClick={() => onSelectDoc(doc.doc_id)}
                  className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer transition min-h-[44px]"
                >
                  <td className="px-4 py-3.5 font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-zinc-400 shrink-0" />
                    <span>{displayNo}</span>
                  </td>
                  <td className="px-4 py-3.5 text-zinc-600 dark:text-zinc-300">{partnerName}</td>
                  <td className="px-4 py-3.5 text-zinc-500 font-mono text-xs">{formatControlNo(doc.control_no)}</td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-1.5">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badge.colorClass}`}>
                        {badge.label}
                      </span>
                      {doc.mock && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700">
                          {t('시험 전송')}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-center text-xs text-zinc-600 dark:text-zinc-400">
                    {doc.attempts ?? 0}{t('회')}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-zinc-500">{timeStr || '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
