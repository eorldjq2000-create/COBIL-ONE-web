"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';
import Link from 'next/link';
import { ArrowLeft, Download, Ban, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { toKstDateString } from '@/lib/kst';
import { contractDisplayState, type ContractTargetSummary } from '@/lib/sales/contracts/contractDisplay';
import { exportElementToPdf } from '@/lib/pdf/exportElementToPdf';
import { canTerminate, pdfFileName, formatTemplate, type SalesContractRow } from './contractScreens.logic';
import type { PartyRow } from '@/app/[lang]/orders/estimates/components/v2QuotationModel';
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
  const { appUser, currentViewBranchId } = useAuth();
  const printRef = useRef<HTMLDivElement>(null);
  const [contract, setContract] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [isTerminateOpen, setIsTerminateOpen] = useState<boolean>(false);
  const todayKst = toKstDateString();

  const company_code = appUser?.company_code;

  const fetchDetail = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const reqContext = {
        companyId: company_code ? company_code : undefined,
        branchId: currentViewBranchId,
      };
      const [contractData, partiesData] = await Promise.all([
        v2Fetch<SalesContractRow>(`/api/v2/r/sales-contracts/${contractId}`, reqContext),
        v2Fetch<{ rows: PartyRow[] }>('/api/v2/r/parties?limit=100', reqContext).catch(() => ({ rows: [] })),
      ]);
      let quotationNo: string | undefined;
      if (contractData.quotation_id) {
        try {
          const qData = await v2Fetch<{ document_no?: string }>(`/api/v2/r/sales-quotations/${contractData.quotation_id}`, reqContext);
          quotationNo = qData?.document_no;
        } catch {
          quotationNo = undefined;
        }
      }
      const party = partiesData.rows.find(p => p.id === contractData.party_id);
      setContract({
        id: contractData.id,
        contract_no: contractData.document_no,
        party_id: contractData.party_id,
        quotation_id: contractData.quotation_id,
        quotation_no: quotationNo,
        client: { name: party?.legal_name || party?.trade_name || t('거래처 확인 필요') },
        valid_from: contractData.starts_on,
        valid_to: contractData.ends_on || '',
        status: contractData.status,
        lines: [],
      });
    } catch { setError(t('contract.screen.error_load')); } finally { setLoading(false); }
  }, [contractId, company_code, currentViewBranchId]);

  useEffect(() => { void fetchDetail(); }, [fetchDetail]);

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

  const getStateLabel = (st: string) => {
    if (st === 'SCHEDULED') return t('contract.screen.state.SCHEDULED');
    if (st === 'ACTIVE_RUNNING') return t('contract.screen.state.ACTIVE_RUNNING');
    if (st === 'EXPIRING') return t('contract.screen.state.EXPIRING');
    if (st === 'EXPIRED') return t('contract.screen.state.EXPIRED');
    if (st === 'TERMINATED') return t('contract.screen.state.TERMINATED');
    return st || t('준비 중');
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
            <p className="text-xs text-neutral-500 mt-0.5">{contract.client?.name} · {contract.valid_from} ~ {contract.valid_to || t('미지정')}</p>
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

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 md:p-6 shadow-sm space-y-4 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <span className="font-bold text-neutral-400 block mb-1">{t('contract.screen.client_info')}</span>
            <div className="font-semibold text-neutral-900 dark:text-neutral-100">{contract.client?.name}</div>
          </div>
          <div>
            <span className="font-bold text-neutral-400 block mb-1">{t('contract.screen.period_info')}</span>
            <div className="font-mono font-semibold text-neutral-900 dark:text-neutral-100">{contract.valid_from} ~ {contract.valid_to || t('미지정')} <span className="ml-2 text-neutral-500 font-sans">({display.days_left >= 0 ? formatTemplate(t('contract.screen.days_format'), { days: display.days_left }) : t('준비 중')})</span></div>
          </div>
        </div>

        {contract.quotation_id && (
          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center gap-2">
            <span className="font-bold text-neutral-400">{t('contract.screen.source_quote')}:</span>
            <Link href={`/${lang}/orders/quotations`} className="text-blue-600 hover:text-blue-700 dark:text-blue-400 font-mono font-bold flex items-center gap-1">{contract.quotation_no || t('견적 보기')}<ExternalLink className="w-3.5 h-3.5" /></Link>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-800 text-[11px]">
          <div><span className="font-bold text-neutral-500">{t('contract.screen.terms_payment')}: </span><span className="text-neutral-700 dark:text-neutral-300">{t('준비 중')}</span></div>
          <div><span className="font-bold text-neutral-500">{t('contract.screen.terms_delivery')}: </span><span className="text-neutral-700 dark:text-neutral-300">{t('준비 중')}</span></div>
          <div><span className="font-bold text-neutral-500">{t('contract.screen.terms_special')}: </span><span className="text-neutral-700 dark:text-neutral-300">{t('준비 중')}</span></div>
        </div>

        <ContractSignedField contractId={contract.id} initialSignedOn={contract.signed_on} canWrite={canWrite} onSuccess={(val) => setContract({ ...contract, signed_on: val })} />
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 md:p-6 shadow-sm space-y-4">
        <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{t('contract.convert.section_items')}</h2>
        <div className="p-8 text-center text-xs text-neutral-400 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-dashed border-neutral-200 dark:border-neutral-700">
          {t('계약 품목 상세(sales-contract-lines) 연동은 준비 중입니다.')}
        </div>
      </div>

      <SalesContractPrint ref={printRef} contract={contract} />
      <TerminateDialog isOpen={isTerminateOpen} onClose={() => setIsTerminateOpen(false)} contract={contract} onTerminated={() => { toast.success(t('contract.screen.tab_terminated')); void fetchDetail(); }} onRefresh={fetchDetail} />
    </div>
  );
}
