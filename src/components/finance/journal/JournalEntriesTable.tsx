import React, { useState } from 'react';
import { CheckCircle, XCircle, Clock, FileText, Lock, ShieldAlert } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';
import { isDocumentAccessible, canUserOverrideRetentionLock } from '@/lib/retentionAccess';
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'sonner';
import EditDraftJournalModal from './EditDraftJournalModal';

interface JournalEntriesTableProps {
  entries: any[];
  onStatusChange: (id: string, status: string) => void;
  onViewImage: (url: string) => void;
  authToken?: string;
  appUser?: any;
}

export default function JournalEntriesTable({ entries, onStatusChange, onViewImage, authToken = '', appUser }: JournalEntriesTableProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [unlockedIds, setUnlockedIds] = useState<Record<string, boolean>>({});
  const [editEntry, setEditEntry] = useState<any | null>(null);

  // Audit Override Modal State
  const [auditModalEntryId, setAuditModalEntryId] = useState<string | null>(null);
  const [auditReason, setAuditReason] = useState('');
  const [isSubmittingAudit, setIsSubmittingAudit] = useState(false);

  const canOverride = canUserOverrideRetentionLock(appUser);

  const handleAuditOverrideSubmit = async () => {
    if (!auditModalEntryId || !auditReason.trim()) {
      toast.error(t('열람 사유를 입력해주세요.'));
      return;
    }
    setIsSubmittingAudit(true);
    try {
      const res = await apiFetch('/api/audit/retention-override', {
        method: 'POST',
        body: JSON.stringify({
          targetModule: 'JOURNAL_ENTRY',
          targetId: auditModalEntryId,
          audit_access_reason: auditReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '열람 예외 승인 실패');

      toast.success(t('감사대응 예외열람 승인 및 WORM 기록 완료'));
      setUnlockedIds(prev => ({ ...prev, [auditModalEntryId]: true }));
      setAuditModalEntryId(null);
      setAuditReason('');
    } catch (err: any) {
      toast.error(err.message || t('예외열람 처리 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmittingAudit(false);
    }
  };

  return (
    <div className="overflow-x-auto border border-gray-200 dark:border-neutral-700 rounded-xl">
      {/* 감사대응 예외열람 팝업 모달 */}
      {auditModalEntryId && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-lg">
              <ShieldAlert className="w-6 h-6" />
              {t('감사/세무조사 예외열람 승인')}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t('보관기간(5년)이 경과하여 잠긴 문서입니다. 관리자 권한으로 예외열람 시 사유를 입력해야 하며, 이 작업은 법적 증명용 WORM 감사로그에 영구 기록됩니다.')}
            </p>
            <div>
              <label htmlFor="journalentriestable-input-101" className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">{t('열람 사유 (필수)')}</label>
              <textarea id="journalentriestable-input-101" 
                rows={3}
                value={auditReason}
                onChange={e => setAuditReason(e.target.value)}
                placeholder={t('예: 2026년 국세청 세무조사 증빙 제출 요청건')}
                className="w-full p-3 text-sm border rounded-xl dark:bg-neutral-800 dark:border-neutral-700 text-gray-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => { setAuditModalEntryId(null); setAuditReason(''); }}
                className="px-4 py-2 text-xs font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg"
              >
                {t('취소')}
              </button>
              <button
                disabled={isSubmittingAudit}
                onClick={handleAuditOverrideSubmit}
                className="px-4 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition disabled:opacity-50"
              >
                {isSubmittingAudit ? t('기록 중...') : t('예외열람 및 WORM 기록')}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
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
                  <tr className="bg-gray-50/50 dark:bg-neutral-800/30">
                    <td colSpan={6} className="px-4 py-6 border-b border-gray-200 dark:border-neutral-700">
                      <div className="max-w-2xl mx-auto flex flex-col md:flex-row gap-6 items-start">
                        <div className="w-full md:w-1/2 flex flex-col gap-3">
                          <button 
                            onClick={() => onViewImage(`/api/finance/journal/receipt-proxy?key=${entry.receipt_key || entry.r2_object_key}&token=${authToken}`)}
                            className="px-4 py-3 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-700 rounded-xl shadow-sm text-sm font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-800 transition flex items-center justify-center gap-2"
                          >
                            <FileText className="w-5 h-5 text-blue-500" />
                            {t('📄 영수증 이미지 보기')}
                          </button>
                          
                          {(entry.raw_ocr_text ?? entry.ocr_raw_text) && (
                            <div className="p-3 bg-slate-900 text-slate-200 rounded-xl text-xs font-mono overflow-x-auto max-h-48 whitespace-pre-wrap shadow-inner">
                              <div className="text-slate-400 font-bold mb-2 border-b border-slate-700 pb-2 flex items-center gap-2">
                                🤖 {t('AI OCR 추출 원문 (Raw Text)')}
                              </div>
                              {entry.raw_ocr_text ?? entry.ocr_raw_text}
                            </div>
                          )}
                        </div>
                        <div className="w-full md:w-1/2 space-y-3">
                          <h4 className="font-bold text-gray-900 dark:text-white border-b pb-2">{t('전표 차변/대변 내역')}</h4>
                          <table className="w-full text-xs text-left">
                            <thead>
                              <tr className="text-gray-500">
                                <th className="pb-2">{t('계정과목')}</th>
                                <th className="pb-2 text-right">{t('차변')}</th>
                                <th className="pb-2 text-right">{t('대변')}</th>
                              </tr>
                            </thead>
                            <tbody className="font-mono">
                              {entry.lines?.map((line: any, idx: number) => (
                                <tr key={idx}>
                                  <td className="py-1">[{line.account_code}]</td>
                                  <td className="py-1 text-right text-blue-600">{line.debit > 0 ? line.debit.toLocaleString() : ''}</td>
                                  <td className="py-1 text-right text-red-600">{line.credit > 0 ? line.credit.toLocaleString() : ''}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <div className="pt-4 mt-4 border-t text-xs text-gray-400">
                            <p>{t('승인번호:')} {entry.approval_no || '-'}</p>
                            <p>{t('보관만료일:')} {entry.expires_at ? new Date(entry.expires_at).toLocaleDateString(undefined, { timeZone: 'Asia/Seoul' }) : '-'}</p>
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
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

