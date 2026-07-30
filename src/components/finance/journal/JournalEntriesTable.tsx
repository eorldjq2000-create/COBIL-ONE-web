import React, { useState } from 'react';
import { CheckCircle, XCircle, Clock, FileText, ZoomIn } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

interface JournalEntriesTableProps {
  entries: any[];
  onStatusChange: (id: string, status: string) => void;
  onViewImage: (url: string) => void;
  authToken?: string;
}

export default function JournalEntriesTable({ entries, onStatusChange, onViewImage, authToken = '' }: JournalEntriesTableProps) {
  const { t, formatCurrency } = useLanguage();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="overflow-x-auto border border-gray-200 dark:border-neutral-700 rounded-xl">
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
          ) : entries.map(entry => (
            <React.Fragment key={entry.id}>
              <tr className="hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition">
                <td className="px-4 py-3 font-mono text-gray-500">{entry.date}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900 dark:text-white">{entry.description}</div>
                  <div className="text-xs text-gray-400">{entry.client_name}</div>
                </td>
                <td className="px-4 py-3 text-right font-bold text-gray-900 dark:text-white">
                  {(!entry.total_amount || entry.total_amount === 0) 
                    ? <span className="text-red-500 font-bold text-xs">{t('입력 필요')}</span> 
                    : `${entry.total_amount.toLocaleString()} ${t('원')}`}
                </td>
                <td className="px-4 py-3 text-center">
                  {entry.status === 'APPROVED' && <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-emerald-700 bg-emerald-100 rounded-full"><CheckCircle className="w-3 h-3"/> {t('승인됨')}</span>}
                  {entry.status === 'REJECTED' && <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-red-700 bg-red-100 rounded-full"><XCircle className="w-3 h-3"/> {t('반려됨')}</span>}
                  {entry.status === 'PENDING' && <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-amber-700 bg-amber-100 rounded-full"><Clock className="w-3 h-3"/> {t('대기중')}</span>}
                </td>
                <td className="px-4 py-3 text-center">
                  {(entry.receipt_key || entry.r2_object_key) && (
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
                  <button onClick={() => onStatusChange(entry.id, 'APPROVED')} className="text-xs font-medium text-emerald-600 hover:underline">{t('승인')}</button>
                  <button onClick={() => onStatusChange(entry.id, 'REJECTED')} className="text-xs font-medium text-red-600 hover:underline">{t('반려')}</button>
                </td>
              </tr>
              {/* 아코디언 영수증 영역 */}
              {expandedId === entry.id && (entry.receipt_key || entry.r2_object_key) && (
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
                        
                        {entry.ocr_raw_text && (
                          <div className="p-3 bg-slate-900 text-slate-200 rounded-xl text-xs font-mono overflow-x-auto max-h-48 whitespace-pre-wrap shadow-inner">
                            <div className="text-slate-400 font-bold mb-2 border-b border-slate-700 pb-2 flex items-center gap-2">
                              🤖 {t('AI OCR 추출 원문 (Raw Text)')}
                            </div>
                            {entry.ocr_raw_text}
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
                          <p>{t('보관만료일:')} {entry.expires_at ? new Date(entry.expires_at).toLocaleDateString() : '-'}</p>
                        </div>
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
