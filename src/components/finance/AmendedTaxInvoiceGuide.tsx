"use client";

import React, { useState } from "react";
import { Copy, Check, AlertCircle, ExternalLink, X, FileText } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import { toKstDateString } from "@/lib/kst";
import { computeAmendedTaxInvoice, AmendedTaxInvoiceReason } from "@/lib/finance/amendedTaxInvoice";

export interface AmendedTaxInvoiceGuideProps {
  isOpen?: boolean;
  initialReason?: AmendedTaxInvoiceReason;
  initialOriginalWriteDate?: string;
  initialEventDate?: string;
  initialSupplyDelta?: number;
  initialTaxTypeChanged?: boolean;
  onClose?: () => void;
}

export default function AmendedTaxInvoiceGuide({
  isOpen = true,
  initialReason = "RETURN",
  initialOriginalWriteDate,
  initialEventDate,
  initialSupplyDelta,
  initialTaxTypeChanged = false,
  onClose,
}: AmendedTaxInvoiceGuideProps) {
  const { t, formatCurrency } = useLanguage();
  const todayKst = toKstDateString();

  const [reason, setReason] = useState<AmendedTaxInvoiceReason>(initialReason);
  const [originalWriteDate, setOriginalWriteDate] = useState(initialOriginalWriteDate || todayKst);
  const [eventDate, setEventDate] = useState(initialEventDate || todayKst);
  const [supplyDelta, setSupplyDelta] = useState(initialSupplyDelta !== undefined ? String(initialSupplyDelta) : "0");
  const [taxTypeChanged, setTaxTypeChanged] = useState(initialTaxTypeChanged);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const result = computeAmendedTaxInvoice({
    reason,
    originalWriteDate,
    eventDate,
    supplyDelta: Number(supplyDelta) || 0,
    taxTypeChanged,
  });

  const handleCopy = () => {
    if (!result.ok) return;
    const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const lines = [
      `[${t('수정세금계산서 발급 참고 정보')}]`,
      `${t('사유')}: ${reason === 'RETURN' ? t('1호 환입') : reason === 'CONTRACT_CANCEL' ? t('2호 계약해제') : t('3호 공급가액 증감')}`,
      `${t('작성일')}: ${result.writeDate}`,
      `${t('공급가액')}: ${fmt(result.supplyAmount)}원`,
      `${t('세액')}: ${fmt(result.taxAmount)}원`,
      `${t('합계금액')}: ${fmt(result.totalAmount)}원`,
      `${t('비고')}: ${result.remark || t('(요건 없음)')}`,
      `* ${t('참고용 — 발급 의무와 최종 책임은 공급자(사업자)에게 있습니다. 홈택스에서 발급하세요.')}`,
    ];
    navigator.clipboard.writeText(lines.join("\n"));
    setCopied(true);
    toast.success(t('수정세금계산서 정보가 클립보드에 복사되었습니다.'));
    setTimeout(() => setCopied(false), 2000);
  };

  const content = (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 max-w-lg w-full space-y-4 shadow-xl">
      <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
        <div className="flex items-center gap-2">
          <FileText className="w-5 h-5 text-blue-600" />
          <h3 className="font-bold text-base text-neutral-900 dark:text-neutral-100">{t('수정세금계산서 발급 안내')}</h3>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-400">
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
        <div className="flex items-start gap-1.5 font-semibold">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{t('코빌원은 직접 세금계산서를 발급하지 않습니다.')}</span>
        </div>
        <p className="mt-1 pl-5 text-[11px] text-amber-800 dark:text-amber-300">
          {t('참고용 — 발급 의무와 최종 책임은 공급자(사업자)에게 있습니다. 홈택스에서 발급하세요.')}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="md:col-span-2">
          <label className="block font-semibold text-neutral-500 mb-1">{t('수정 사유')}</label>
          <select value={reason} onChange={e => setReason(e.target.value as AmendedTaxInvoiceReason)} className="w-full p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-xs">
            <option value="RETURN">{t('1호 환입 (반품 등)')}</option>
            <option value="CONTRACT_CANCEL">{t('2호 계약해제')}</option>
            <option value="PRICE_CHANGE">{t('3호 공급가액 증감 (단가/수량 변동)')}</option>
          </select>
        </div>
        <div>
          <label className="block font-semibold text-neutral-500 mb-1">{t('당초 세금계산서 작성일')}</label>
          <input type="date" value={originalWriteDate} onChange={e => setOriginalWriteDate(e.target.value)} className="w-full p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-xs font-mono" />
        </div>
        <div>
          <label className="block font-semibold text-neutral-500 mb-1">
            {reason === "RETURN" ? t('환입일') : reason === "CONTRACT_CANCEL" ? t('계약해제일') : t('증감 사유 발생일')}
          </label>
          <input type="date" value={eventDate} onChange={e => setEventDate(e.target.value)} className="w-full p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-xs font-mono" />
        </div>
        <div className="md:col-span-2">
          <label className="block font-semibold text-neutral-500 mb-1">{t('공급가액 변동분(원)')}</label>
          <input type="number" value={supplyDelta} onChange={e => setSupplyDelta(e.target.value)} className="w-full p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-xs font-mono" />
          <label className="flex items-center gap-1.5 mt-1.5 text-neutral-500 cursor-pointer">
            <input type="checkbox" checked={taxTypeChanged} onChange={e => setTaxTypeChanged(e.target.checked)} />
            <span>{t('과세유형 전환 후 수정 발급 (간이/일반 과세유형 전환)')}</span>
          </label>
        </div>
      </div>

      {result.ok ? (
        <div className="p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs space-y-1.5 font-mono">
          <div className="flex justify-between font-sans text-neutral-500 pb-1 border-b border-neutral-200 dark:border-neutral-700 font-bold">
            <span>{t('수정세금계산서 계산 결과')}</span>
            <span className="text-[10px] text-blue-600 font-normal">{t('부가가치세법 시행령 제70조')}</span>
          </div>
          <div className="flex justify-between"><span className="text-neutral-500">{t('작성일자:')}</span><strong className="text-neutral-900 dark:text-white">{result.writeDate}</strong></div>
          <div className="flex justify-between"><span className="text-neutral-500">{t('비고란:')}</span><span>{result.remark || t('(비움)')}</span></div>
          <div className="flex justify-between"><span className="text-neutral-500">{t('공급가액:')}</span><strong className={result.supplyAmount < 0 ? "text-red-500" : "text-blue-600"}>{formatCurrency(result.supplyAmount)}</strong></div>
          <div className="flex justify-between"><span className="text-neutral-500">{t('세액(10%):')}</span><strong className={result.taxAmount < 0 ? "text-red-500" : "text-blue-600"}>{formatCurrency(result.taxAmount)}</strong></div>
          <div className="flex justify-between pt-1 border-t border-dashed border-neutral-200 dark:border-neutral-700 font-bold">
            <span className="text-neutral-500">{t('합계금액:')}</span><strong>{formatCurrency(result.totalAmount)}</strong>
          </div>
        </div>
      ) : (
        <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl text-xs text-red-700 dark:text-red-300">
          <p className="font-semibold">{t('계산 오류')}: {result.message}</p>
        </div>
      )}

      <div className="flex items-center justify-between pt-2">
        <a href="https://hometax.go.kr" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200">
          <span>{t('홈택스 바로가기')}</span>
          <ExternalLink className="w-3 h-3" />
        </a>
        <div className="flex gap-2">
          {result.ok && (
            <button type="button" onClick={handleCopy} className="px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-neutral-50 dark:hover:bg-neutral-800">
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? t('복사됨') : t('정보 복사')}</span>
            </button>
          )}
          {onClose && (
            <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-bold">
              {t('닫기')}
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return onClose ? (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
        {content}
      </div>
    </ModalPortal>
  ) : content;
}
