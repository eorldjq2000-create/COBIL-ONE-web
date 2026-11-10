'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatKstDateTime } from '@/lib/kst';
import { EdiDocumentItem, statusBadge } from './ediInbox.logic';
import type { EdiPartner } from './ediPartner.logic';

interface EdiInboxTableProps {
  documents: EdiDocumentItem[];
  onSelectDoc: (id: string) => void;
  partners: EdiPartner[];
}

export default function EdiInboxTable({
  documents,
  onSelectDoc,
  partners,
}: EdiInboxTableProps) {
  const { t } = useLanguage();

  const partnerMap = new Map<string, string>();
  partners.forEach((p) => {
    partnerMap.set(p.partner_id, p.client_name || p.sender_id || p.partner_id);
  });

  const getPartnerName = (doc: EdiDocumentItem) => {
    return partnerMap.get(doc.partner_id) || doc.partner_id || '-';
  };

  return (
    <div className="w-full">
      {/* 모바일 375px 카드 뷰 */}
      <div className="md:hidden flex flex-col gap-3">
        {documents.map((doc) => {
          const badge = statusBadge(doc.status, doc.unmapped_count);
          return (
            <div
              key={doc.doc_id}
              role="button"
              tabIndex={0}
              onClick={() => onSelectDoc(doc.doc_id)}
              onKeyDown={(e) => { if (e.key === 'Enter') onSelectDoc(doc.doc_id); }}
              className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm cursor-pointer hover:border-blue-500 transition text-left"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm">
                  {doc.po_number || doc.doc_id}
                </span>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${badge.colorClass}`}>
                  {badge.label} <span className="font-mono text-[10px] ml-0.5">{doc.status}</span>
                </span>
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400 mb-1 flex justify-between">
                <span>{getPartnerName(doc)}</span>
                <span>{doc.parsed?.lines?.length ?? 0}{t('줄 수')}</span>
              </div>
              <div className="text-[11px] text-zinc-400">
                {formatKstDateTime(doc.created_at)}
              </div>
            </div>
          );
        })}
      </div>

      {/* 데스크톱 테이블 뷰 */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 font-medium text-xs">
            <tr>
              <th className="py-3 px-4">{t('발주번호')}</th>
              <th className="py-3 px-4">{t('거래처')}</th>
              <th className="py-3 px-4">{t('받은 시각')}</th>
              <th className="py-3 px-4 text-center">{t('줄 수')}</th>
              <th className="py-3 px-4 text-center">{t('상태')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-700 dark:text-zinc-300">
            {documents.map((doc) => {
              const badge = statusBadge(doc.status, doc.unmapped_count);
              return (
                <tr
                  key={doc.doc_id}
                  onClick={() => onSelectDoc(doc.doc_id)}
                  className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 cursor-pointer transition min-h-[44px]"
                >
                  <td className="py-3 px-4 font-semibold text-zinc-900 dark:text-zinc-100">
                    {doc.po_number || doc.doc_id}
                  </td>
                  <td className="py-3 px-4">{getPartnerName(doc)}</td>
                  <td className="py-3 px-4 text-xs text-zinc-500">
                    {formatKstDateTime(doc.created_at)}
                  </td>
                  <td className="py-3 px-4 text-center">
                    {doc.parsed?.lines?.length ?? 0}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span className={`inline-block text-xs px-2.5 py-0.5 rounded-full font-medium border ${badge.colorClass}`}>
                      {badge.label} <span className="font-mono text-[10px] ml-0.5">{doc.status}</span>
                    </span>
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
