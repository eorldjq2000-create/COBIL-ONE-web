import React from 'react';
import { FileText } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

/** 전표 행 아래 펼쳐지는 영수증·OCR 원문·차대변 상세 */
interface Props {
  entry: any;
  authToken: string;
  onViewImage: (url: string) => void;
}

export default function JournalReceiptDetailRow({ entry, authToken, onViewImage }: Props) {
  const { t } = useLanguage();
  return (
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
  );
}
