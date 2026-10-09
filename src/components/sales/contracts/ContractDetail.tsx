"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import Link from 'next/link';
import { ArrowLeft, Download, Ban, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { toKstDateString } from '@/lib/kst';
import { contractDisplayState, type ContractTargetSummary } from '@/lib/sales/contracts/contractDisplay';
import { exportElementToPdf } from '@/lib/pdf/exportElementToPdf';
import { canTerminate, priceStatusLabelKey, terminateResultKey, pdfFileName, formatTemplate } from './contractScreens.logic';
import ContractSignedField from './ContractSignedField';
import TerminateDialog from './TerminateDialog';
import SalesContractPrint from './SalesContractPrint';

export interface ContractDetailProps {
  contractId: string;
  lang: string;
  canWrite?: boolean;
  onBack: () => void;
}

export default function ContractDetail({ contractId, lang, canWrite = true, onBack }: ContractDetailProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const printRef = useRef<HTMLDivElement>(null);
  const [contract, setContract] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [isTerminateOpen, setIsTerminateOpen] = useState<boolean>(false);
  const todayKst = toKstDateString();

  const fetchDetail = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch(`/api/sales/contracts/${contractId}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || t('contract.screen.not_found')); return; }
      setContract(data.contract || data);
    } catch { setError(t('contract.screen.error_load')); } finally { setLoading(false); }
  };

  useEffect(() => { fetchDetail(); }, [contractId]);

  if (loading) {
    return <div className="space-y-4 animate-pulse p-4"><div className="h-8 w-40 bg-neutral-200 dark:bg-neutral-800 rounded-xl" /><div className="h-64 bg-neutral-100 dark:bg-neutral-800 rounded-3xl" /></div>;
  }
  if (error || !contract) {
    return (
      <div className="p-12 text-center bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl">
        <p className="text-sm font-bold text-red-600 mb-4">{error || t('contract.screen.not_found')}</p>
        <button type="button" onClick={onBack} className="px-4 py-2 text-xs font-bold rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-800 transition">{t('contract.screen.btn_list')}</button>
      </div>
    );
  }

  const display = contractDisplayState(contract as ContractTargetSummary, todayKst);
  const terminationAllowed = canTerminate({ ...contract, display_state: display.state }, todayKst);
  const isTerminated = contract.status === 'TERMINATED' || Boolean(contract.terminated_on);
  const numFmt = new Intl.NumberFormat('ko-KR');

  const getStateLabel = (st: string) => {
    if (st === 'SCHEDULED') return t('contract.screen.state.SCHEDULED');
    if (st === 'ACTIVE_RUNNING') return t('contract.screen.state.ACTIVE_RUNNING');
    if (st === 'EXPIRING') return t('contract.screen.state.EXPIRING');
    if (st === 'EXPIRED') return t('contract.screen.state.EXPIRED');
    if (st === 'TERMINATED') return t('contract.screen.state.TERMINATED');
    return '';
  };
  const getActionLabel = (act: string) => {
    if (act === 'SHORTEN') return t('contract.screen.action.SHORTEN');
    if (act === 'DELETE') return t('contract.screen.action.DELETE');
    if (act === 'MISSING') return t('contract.screen.action.MISSING');
    if (act === 'ALREADY_ENDED') return t('contract.screen.action.ALREADY_ENDED');
    return t('contract.screen.action.UNKNOWN');
  };

  const handleExportPdf = async () => {
    if (!printRef.current) return;
    try {
      setIsExportingPdf(true);
      await exportElementToPdf(printRef.current, pdfFileName(contract));
    } catch { toast.error(t('contract.screen.toast_pdf_fail')); } finally { setIsExportingPdf(false); }
  };

  return (
    <div className="space-y-6 pb-20 md:pb-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 transition"><ArrowLeft className="w-4 h-4" /></button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl md:text-2xl font-black font-mono text-neutral-900 dark:text-neutral-100">{contract.contract_no}</h1>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${isTerminated ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' : display.state === 'EXPIRING' ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'}`}>{getStateLabel(display.state)}</span>
            </div>
            <p className="text-xs text-neutral-500 mt-0.5">{contract.client?.name} · {contract.valid_from} ~ {contract.valid_to}</p>
          </div>
        </div>
        <div className="fixed md:static bottom-0 left-0 right-0 p-3 md:p-0 bg-white/90 md:bg-transparent backdrop-blur border-t md:border-none border-neutral-200 dark:border-neutral-800 z-30 flex items-center justify-end gap-2">
          <button type="button" disabled={isExportingPdf} onClick={handleExportPdf} className="flex-1 md:flex-initial px-4 py-2.5 text-xs font-bold rounded-xl border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 transition flex items-center justify-center gap-1.5">
            <Download className="w-4 h-4" />{isExportingPdf ? t('contract.screen.btn_pdf_generating') : t('contract.screen.btn_pdf')}
          </button>
          {canWrite && terminationAllowed && (
            <button type="button" onClick={() => setIsTerminateOpen(true)} className="flex-1 md:flex-initial px-4 py-2.5 text-xs font-bold rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 transition flex items-center justify-center gap-1.5">
              <Ban className="w-4 h-4" />{t('contract.screen.btn_terminate')}
            </button>
          )}
        </div>
      </div>

      {isTerminated && (
        <div className="p-4 bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700 rounded-2xl text-xs text-neutral-700 dark:text-neutral-300 font-semibold">
          {formatTemplate(t('contract.screen.terminated_banner'), { date: contract.terminated_on || '', reason: contract.terminate_reason || '-' })}
        </div>
      )}

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 md:p-6 shadow-sm space-y-4 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <span className="font-bold text-neutral-400 block mb-1">{t('contract.screen.client_info')}</span>
            <div className="font-semibold text-neutral-900 dark:text-neutral-100">{contract.client?.name} {contract.client?.biz_no ? `· ${contract.client.biz_no}` : ''} {contract.client?.ceo ? `· ${contract.client.ceo}` : ''}</div>
          </div>
          <div>
            <span className="font-bold text-neutral-400 block mb-1">{t('contract.screen.period_info')}</span>
            <div className="font-mono font-semibold text-neutral-900 dark:text-neutral-100">{contract.valid_from} ~ {contract.valid_to} <span className="ml-2 text-neutral-500 font-sans">({formatTemplate(t('contract.screen.days_format'), { days: display.days_left })})</span></div>
          </div>
        </div>

        {contract.quotation_no && (
          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center gap-2">
            <span className="font-bold text-neutral-400">{t('contract.screen.source_quote')}:</span>
            <Link href={`/${lang}/orders/quotations`} className="text-blue-600 hover:text-blue-700 dark:text-blue-400 font-mono font-bold flex items-center gap-1">{contract.quotation_no}<ExternalLink className="w-3.5 h-3.5" /></Link>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-800 text-[11px]">
          <div><span className="font-bold text-neutral-500">{t('contract.screen.terms_payment')}: </span><span className="text-neutral-700 dark:text-neutral-300">{contract.payment_terms || t('contract.screen.empty_terms')}</span></div>
          <div><span className="font-bold text-neutral-500">{t('contract.screen.terms_delivery')}: </span><span className="text-neutral-700 dark:text-neutral-300">{contract.delivery_terms || t('contract.screen.empty_terms')}</span></div>
          <div><span className="font-bold text-neutral-500">{t('contract.screen.terms_special')}: </span><span className="text-neutral-700 dark:text-neutral-300">{contract.special_terms || t('contract.screen.empty_terms')}</span></div>
        </div>

        <ContractSignedField contractId={contract.id} initialSignedOn={contract.signed_on} lastRecordedBy={contract.signed_recorded_by} lastRecordedAt={contract.signed_recorded_at} canWrite={canWrite} onSuccess={(val) => setContract({ ...contract, signed_on: val })} />
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 md:p-6 shadow-sm space-y-4">
        <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{t('contract.convert.section_items')}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 font-bold">
              <tr>
                <th className="py-2.5 px-3 w-10 text-center">{t('contract.screen.table_no')}</th>
                <th className="py-2.5 px-3">{t('contract.screen.table_item_spec')}</th>
                <th className="py-2.5 px-3 text-right">{t('contract.screen.table_unit_price')}</th>
                <th className="py-2.5 px-3 text-right">{t('contract.screen.table_price_status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {(contract.lines || []).map((line: any) => (
                <tr key={line.line_no} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/40">
                  <td className="py-3 px-3 text-center text-neutral-400 font-mono">{line.line_no}</td>
                  <td className="py-3 px-3"><div className="font-semibold text-neutral-900 dark:text-neutral-100">{line.item_name}</div>{line.spec && <div className="text-[11px] text-neutral-400">{line.spec}</div>}</td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-neutral-900 dark:text-neutral-100">{numFmt.format(line.unit_price)}{t('contract.convert.currency_unit')}</td>
                  <td className="py-3 px-3 text-right">
                    {isTerminated && line.action ? (
                      <span className="font-semibold text-neutral-500">{t('contract.screen.terminated_line_prefix')}{getActionLabel(line.action)}</span>
                    ) : line.price_status === 'MISSING' ? (
                      <div className="inline-flex flex-col items-end">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">{t('contract.screen.price_status.MISSING')}</span>
                        <span className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">{t('contract.screen.price_status.MISSING_DESC')}</span>
                      </div>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300">{line.resumed_by_contract ? t('contract.screen.price_status.RESUMED_NOTE') : t('contract.screen.price_status.OK')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {display.state === 'EXPIRING' && (
          <div className="p-3 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-2xl flex items-center justify-between text-xs text-blue-700 dark:text-blue-300">
            <span>{t('contract.screen.extension_notice')}</span>
            <Link href={`/${lang}/orders/quotations`} className="font-bold underline ml-2 shrink-0">{t('contract.screen.btn_goto_quotes')}</Link>
          </div>
        )}
      </div>

      <SalesContractPrint ref={printRef} contract={contract} />
      <TerminateDialog isOpen={isTerminateOpen} onClose={() => setIsTerminateOpen(false)} contract={contract} onTerminated={() => { toast.success(t('contract.screen.tab_terminated')); fetchDetail(); }} onRefresh={fetchDetail} />
    </div>
  );
}
