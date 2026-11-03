import React, { useState } from 'react';
import { CheckCircle, XCircle, Clock, FileText, Lock, ShieldAlert } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { isDocumentAccessible, canUserOverrideRetentionLock } from '@/lib/retentionAccess';
import EditDraftJournalModal from './EditDraftJournalModal';
import JournalAuditOverrideModal from './JournalAuditOverrideModal';
import JournalReceiptDetailRow from './JournalReceiptDetailRow';

interface JournalEntriesTableProps {
  entries: any[];
  onStatusChange: (id: string, status: string) => void;
  onViewImage: (url: string) => void;
  authToken?: string;
  appUser?: any;
}

export default function JournalEntriesTable({ entries, onStatusChange, onViewImage, authToken = '', appUser }: JournalEntriesTableProps) {
  const { t } = useLanguage();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [unlockedIds, setUnlockedIds] = useState<Record<string, boolean>>({});
  const [editEntry, setEditEntry] = useState<any | null>(null);

  // Audit Override Modal State
  const [auditModalEntryId, setAuditModalEntryId] = useState<string | null>(null);

  const canOverride = canUserOverrideRetentionLock(appUser);

  return (
    <div className="overflow-x-auto border border-gray-200 dark:border-neutral-700 rounded-xl">
      {/* 감사대응 예외열람 팝업 모달 */}
      {auditModalEntryId && (
        <JournalAuditOverrideModal
          auditModalEntryId={auditModalEntryId}
          onClose={() => setAuditModalEntryId(null)}
          onUnlocked={(id) => { setUnlockedIds(prev => ({ ...prev, [id]: true })); setAuditModalEntryId(null); }}
        />
      )}

      <table className="w-full text-sm text-left">
        <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-700 dark:text-gray-300 font-semibold border-b border-gray-200 dark:border-neutral-700">
          <tr>
            <th className="px-4 py-3">{t('일자')}</th>
            <th className="px-4 py-3">{t('적요 / 거래처')}</th>
            <th className="px-4 py-3 text-right">{t('총금액')}</th>
            <th className="px-4 py-3 text-center">{t('상태')}</th>
            <th className="px-4 py-3 text-center">{t('영수증')}</th>
            <th className="px-4 py-3 text-center">{t('관리')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
          {entries.length === 0 ? (
            <tr>
              <td colSpan={6} className="px-4 py-12 text-center text-gray-400">
                {t('등록된 일반전표가 없습니다.')}
              </td>
            </tr>
          ) : entries.map(entry => {
            const documentDate = entry.date || entry.created_at || '';
            const extensionMonths = Number(entry.extension_months || 0);
            const isUnlockedByAudit = !!unlockedIds[entry.id];
            const isAccessible = isDocumentAccessible({
              documentDate,
              extensionMonthsPurchased: extensionMonths,
              isAdminOverride: isUnlockedByAudit,
            });

            return (
              <React.Fragment key={entry.id}>
                <tr className={`hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition ${!isAccessible ? 'bg-amber-50/20 dark:bg-amber-950/10' : ''}`}>
                  <td className="px-4 py-3 font-mono text-gray-500">
                    <div className="flex items-center gap-1.5">
                      {!isAccessible && <Lock className="w-4 h-4 text-amber-500 shrink-0" />}
                      {entry.date}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className={`font-medium text-gray-900 dark:text-white ${!isAccessible ? 'filter blur-[3px] select-none pointer-events-none' : ''}`}>
                      {entry.description}
                    </div>
                    <div className={`text-xs text-gray-400 ${!isAccessible ? 'filter blur-[3px] select-none pointer-events-none' : ''}`}>
                      {entry.client_name}
                    </div>
                    {!isAccessible && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                        {t('보관기간(5년) 경과 - 연장 또는 예외열람 필요')}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-gray-900 dark:text-white">
                    {!isAccessible ? (
                      <span className="text-amber-500 text-xs font-mono font-bold">🔒 {t('보관잠금')}</span>
                    ) : (!entry.total_amount || entry.total_amount === 0) ? (
                      <span className="text-red-500 font-bold text-xs">{t('입력 필요')}</span>
                    ) : (
                      `${entry.total_amount.toLocaleString()} ${t('원')}`
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {(entry.status === 'APPROVED' || entry.status === 'POSTED') && <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-emerald-700 bg-emerald-100 rounded-full"><CheckCircle className="w-3 h-3"/> {t('승인됨')}</span>}
                    {entry.status === 'REJECTED' && <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-red-700 bg-red-100 rounded-full"><XCircle className="w-3 h-3"/> {t('반려됨')}</span>}
                    {entry.status === 'PENDING' && <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-amber-700 bg-amber-100 rounded-full"><Clock className="w-3 h-3"/> {t('대기중')}</span>}
                    {entry.status === 'DRAFT' && <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-amber-700 bg-amber-100 rounded-full"><Clock className="w-3 h-3"/> {t('승인 대기')}</span>}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {!isAccessible ? (
                      canOverride ? (
                        <button
                          onClick={() => setAuditModalEntryId(entry.id)}
                          className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center justify-center gap-1 w-full"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          {t('예외열람')}
                        </button>
                      ) : (
                        <span className="text-xs text-neutral-400 flex items-center justify-center gap-1">
                          <Lock className="w-3.5 h-3.5" />
                          {t('잠김')}
                        </span>
                      )
                    ) : (entry.receipt_key || entry.r2_object_key) && (
                      <button 
                        onClick={() => setExpandedId(expandedId === entry.id ? null : entry.id)}
                        className="text-xs font-medium text-blue-600 hover:underline flex items-center justify-center gap-1 w-full"
                      >
                        <FileText className="w-4 h-4" />
                        {expandedId === entry.id ? t('접기') : t('보기')}
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center space-x-2">
                    {entry.status === 'DRAFT' && <button onClick={() => setEditEntry(entry)} className="text-xs font-medium text-blue-600 hover:underline">{t('수정')}</button>}
                    <button onClick={() => onStatusChange(entry.id, 'APPROVED')} className="text-xs font-medium text-emerald-600 hover:underline">{t('승인')}</button>
                    <button onClick={() => onStatusChange(entry.id, 'REJECTED')} className="text-xs font-medium text-red-600 hover:underline">{t('반려')}</button>
                  </td>
                </tr>
                {/* 아코디언 영수증 영역 */}
                {expandedId === entry.id && (entry.receipt_key || entry.r2_object_key) && isAccessible && (
                  <JournalReceiptDetailRow entry={entry} authToken={authToken} onViewImage={onViewImage} />
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
      {editEntry && <EditDraftJournalModal isOpen={!!editEntry} entry={editEntry} onClose={() => setEditEntry(null)} onSaved={() => setEditEntry(null)} />}
    </div>
  );
}
