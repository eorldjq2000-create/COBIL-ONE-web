import React, { useState } from 'react';
import { CheckCircle2, FileText } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatKstDate } from '@/lib/kst';
import { SubmitSalesReturnResponse } from '@/hooks/sales/useSalesReturns';
import AmendedTaxInvoiceGuide from '@/components/finance/AmendedTaxInvoiceGuide';
import { Shipment } from './types';

interface SalesReturnResultProps {
  result: SubmitSalesReturnResponse;
  shipment: Shipment;
  onClose: () => void;
  onSuccess?: () => void;
}

export function SalesReturnResult({
  result,
  shipment,
  onClose,
  onSuccess,
}: SalesReturnResultProps) {
  const { t, formatCurrency } = useLanguage();
  const [showGuide, setShowGuide] = useState(false);

  const originalShipDate = formatKstDate(shipment.shipped_at || shipment.created_at);

  return (
    <div className="space-y-4 py-2">
      <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 text-emerald-800 dark:text-emerald-300">
        <div className="flex items-center gap-2 font-bold text-sm mb-1">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{t('반품이 성공적으로 처리되었습니다')}</span>
        </div>
        <p className="font-mono text-xs text-emerald-700 dark:text-emerald-400">{result.returnNo}</p>
      </div>

      <div className="space-y-2 border border-slate-100 dark:border-slate-800 rounded-xl p-3.5 text-slate-600 dark:text-slate-300">
        {[
          [t('거래처 미수금 차감'), <strong key="a" className="text-red-500 font-mono">-{formatCurrency(result.total_amount)}</strong>],
          [t('재고 복귀'), result.restocked ? t('재고 복귀 완료') : t('재고에 넣지 않음(불량/미지정)')],
          [t('회계 반품 전표'), result.journalCreated ? t('생성됨') : t('생성 안 됨')],
        ].map(([k, v], i) => (
          <div key={i} className="flex justify-between">
            <span>{k}</span>
            {v}
          </div>
        ))}
      </div>

      {result.journalCreated && (
        <div
          className="p-3.5 bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200
            dark:border-blue-900 rounded-xl text-blue-900 dark:text-blue-200
            space-y-2 text-[11px] leading-relaxed"
        >
          <div className="flex items-start gap-2">
            <FileText className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                {t(
                  '수정세금계산서는 별도 발급이 필요합니다 — 작성일: 환입일, 비고: 당초 세금계산서 작성일, 금액: 음(-)의 표시 (부가가치세법 시행령 제70조제1항제1호)'
                )}
              </p>
              {originalShipDate && (
                <p className="text-[10px] text-blue-700 dark:text-blue-300 font-mono">
                  {t('당초 출하일')}: {originalShipDate}
                </p>
              )}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowGuide(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{t('수정세금계산서 발급 안내')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showGuide && (
        <AmendedTaxInvoiceGuide
          isOpen={showGuide}
          initialReason="RETURN"
          initialOriginalWriteDate={originalShipDate || undefined}
          initialEventDate={result.returned_at || undefined}
          initialSupplyDelta={result.supply_amount || result.total_amount}
          onClose={() => setShowGuide(false)}
        />
      )}

      <div className="flex justify-end pt-2">
        <button
          onClick={() => {
            onSuccess?.();
            onClose();
          }}
          className="px-5 py-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-bold"
        >
          {t('확인')}
        </button>
      </div>
    </div>
  );
}
