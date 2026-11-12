'use client';

import React from 'react';
import Link from 'next/link';
import { FileText, Printer, X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { BUSINESS_INFO } from '@/lib/legal/businessInfo';
import { formatKstDateTime, formatKstDate } from '@/lib/kst';

export const TERMS_VERSION = 'v2.0 (2026-10-06)';

interface PaymentConfirmationDocProps {
  payment: any;
  onClose: () => void;
  formatCurrency: (val: number) => string;
  t: (key: string) => string;
}

export function PaymentConfirmationDoc({
  payment,
  onClose,
  formatCurrency,
  t,
}: PaymentConfirmationDocProps) {
  if (!payment) return null;

  const paidAt = payment.paid_at || payment.created_at;
  const isBusiness = payment.buyer_type === 'BUSINESS';
  const amount = Number(payment.amount_krw ?? payment.amount ?? 0);
  const supplyPrice = Math.round(amount / 1.1);
  const vat = amount - supplyPrice;

  const handlePrint = () => {
    window.print();
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 print-root flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
        <div className="bg-white dark:bg-neutral-900 w-full max-w-2xl rounded-3xl p-6 sm:p-8 border border-neutral-200 dark:border-neutral-800 shadow-2xl space-y-6 my-8 max-h-[90vh] overflow-y-auto">
          <div className="flex justify-between items-center border-b border-neutral-200 dark:border-neutral-800 pb-4">
            <h3 className="text-xl font-bold flex items-center gap-2 text-neutral-900 dark:text-white">
              <FileText className="w-6 h-6 text-blue-600" />
              {t('결제 확인서 (계약내용 서면)')}
            </h3>
            <div className="flex items-center gap-2">
              <button
                onClick={handlePrint}
                className="p-2 text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                title={t('인쇄')}
              >
                <Printer className="w-5 h-5" />
              </button>
              <button
                onClick={onClose}
                className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="space-y-6 text-xs sm:text-sm">
            {/* 1. 공급자 정보 */}
            <div className="p-4 bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-neutral-200/60 dark:border-neutral-800/60 space-y-1.5">
              <h4 className="font-bold text-neutral-900 dark:text-white mb-2">{t('공급자 정보')}</h4>
              <div className="grid grid-cols-2 gap-2 text-neutral-600 dark:text-neutral-400">
                <p><span>{t('상호명:')}</span> <strong className="text-neutral-800 dark:text-neutral-200">{BUSINESS_INFO.companyName}</strong></p>
                <p><span>{t('대표자명:')}</span> <strong className="text-neutral-800 dark:text-neutral-200">{BUSINESS_INFO.ceoName}</strong></p>
                <p><span>{t('사업자등록번호:')}</span> <span className="font-mono">{BUSINESS_INFO.businessNumber}</span></p>
                <p><span>{t('통신판매업신고:')}</span> <span>{BUSINESS_INFO.mailOrderReportNumber}</span></p>
                <p className="col-span-2"><span>{t('주소:')}</span> <span>{BUSINESS_INFO.address}</span></p>
                <p className="col-span-2"><span>{t('고객센터:')}</span> <span>{BUSINESS_INFO.customerCenter.phone} | {BUSINESS_INFO.customerCenter.email}</span></p>
              </div>
            </div>

            {/* 2. 결제 및 주문 정보 */}
            <div className="space-y-2 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4">
              <h4 className="font-bold text-neutral-900 dark:text-white mb-2">{t('결제 및 서비스 정보')}</h4>
              <div className="space-y-1.5 text-neutral-700 dark:text-neutral-300">
                <div className="flex justify-between"><span className="text-neutral-500">{t('결제 번호')}</span><span className="font-mono text-xs">{payment.payment_id || payment.id}</span></div>
                <div className="flex justify-between"><span className="text-neutral-500">{t('주문명 / 플랜')}</span><span className="font-semibold">{payment.plan_type || payment.order_name || t('기능 모듈 통합')}</span></div>
                <div className="flex justify-between"><span className="text-neutral-500">{t('구매자 유형')}</span><span>{isBusiness ? `${t('사업자')} (${payment.buyer_brn || '-'})` : t('개인 / 소비자')}</span></div>
                <div className="flex justify-between"><span className="text-neutral-500">{t('결제 승인일시')}</span><span>{formatKstDateTime(paidAt, 'locale')}</span></div>
                {payment.period_start && payment.subscription_end_date && (
                  <div className="flex justify-between">
                    <span className="text-neutral-500">{t('이용 기간')}</span>
                    <span>{formatKstDate(payment.period_start, 'dots')} ~ {formatKstDate(payment.subscription_end_date, 'dots')}</span>
                  </div>
                )}
                <div className="flex justify-between"><span className="text-neutral-500">{t('결제 수단')}</span><span>{payment.pay_method === 'SERVICE_CREDITS' ? t('크레딧 100% 차감') : t('신용/체크카드')}</span></div>
                <div className="flex justify-between border-t border-neutral-100 dark:border-neutral-800 pt-2"><span className="text-neutral-500">{t('공급 가액')}</span><span>{formatCurrency(supplyPrice)}</span></div>
                <div className="flex justify-between"><span className="text-neutral-500">{t('부가가치세 (VAT)')}</span><span>{formatCurrency(vat)}</span></div>
                <div className="flex justify-between text-base font-extrabold text-blue-600 dark:text-blue-400 border-t border-neutral-100 dark:border-neutral-800 pt-2">
                  <span>{t('최종 결제 금액')}</span><span>{formatCurrency(amount)}</span>
                </div>
              </div>
            </div>

            {/* 3. 청약철회 및 환불 정책 요약 */}
            <div className="p-4 bg-blue-50/50 dark:bg-blue-900/10 rounded-2xl border border-blue-100 dark:border-blue-900/30 space-y-2">
              <h4 className="font-bold text-neutral-900 dark:text-white">{t('청약철회 및 환불 정책 안내')}</h4>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                {isBusiness
                  ? t('사업자 회원은 결제일로부터 7일 이내이고 데이터 생성·수정·삭제, 내려받기, AI 호출 기록이 없는 경우에 한해 전액 환불이 가능합니다. 그 밖에는 당월 요금을 환불하지 않으며 해지 시 익월부터 결제되지 않습니다.')
                  : t('개인 소비자는 결제일(갱신은 새 이용 기간 시작일)부터 7일 이내에 청약철회가 가능하며 3영업일 이내에 전액 환불됩니다. 7일 경과 후에는 당월 요금이 환불되지 않으며 해지 시 익월부터 청구되지 않습니다.')}
              </p>
              <div className="flex items-center gap-3 text-xs pt-1">
                <span className="text-neutral-500">{t('적용 약관 버전:')} {TERMS_VERSION}</span>
                <Link href="/terms" target="_blank" className="text-blue-600 dark:text-blue-400 underline">{t('이용약관')}</Link>
                <Link href="/refund" target="_blank" className="text-blue-600 dark:text-blue-400 underline">{t('환불정책')}</Link>
              </div>
            </div>

            {/* 4. 분쟁 처리 안내 */}
            <div className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              <p>{t('분쟁 해결: 전자상거래 등에서의 소비자보호에 관한 법률에 따라 본 거래에 관한 불만이나 분쟁은 고객센터(010-9275-9991) 또는 전자거래분쟁조정위원회를 통해 접수 및 처리될 수 있습니다.')}</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-full py-3 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 font-bold rounded-xl transition-colors text-sm"
          >
            {t('닫기')}
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}
