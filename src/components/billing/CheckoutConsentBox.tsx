'use client';

import React from 'react';
import { validateBrnChecksum } from '@/lib/billing/buyerType';

export const CONSUMER_REFUND_NOTICE =
  '개인 이용자는 결제일(갱신은 새 이용 기간 시작일)부터 7일 이내에 청약을 철회할 수 있고 3영업일 이내에 환불됩니다. 7일이 지나면 당월 요금은 환불하지 않으며, 해지하면 다음 결제부터 청구되지 않습니다.';

export const BUSINESS_REFUND_NOTICE =
  '결제일부터 7일 이내이고 그 기간에 데이터 생성·수정·삭제, 내려받기, AI 호출 기록이 없으면 전액 환불합니다. 그 밖에는 당월 요금을 환불하지 않으며, 해지하면 다음 결제부터 청구되지 않습니다.';

export interface BuyerInfo {
  is_business: boolean;
  brn?: string;
}

export interface CheckoutConsent {
  agreed: boolean;
  buyer: BuyerInfo;
}

export interface CheckoutConsentBoxProps {
  consent: CheckoutConsent;
  onChange: (consent: CheckoutConsent) => void;
  userRole?: string | null;
  t: (key: string) => string;
}

export function CheckoutConsentBox({
  consent,
  onChange,
  userRole,
  t,
}: CheckoutConsentBoxProps) {
  const isMaster = userRole === 'master';
  const isBusiness = Boolean(consent.buyer?.is_business);
  const brn = consent.buyer?.brn || '';
  const cleanBrn = brn.replace(/[^0-9]/g, '');
  const isBrnValid = validateBrnChecksum(cleanBrn);
  const canAgree = !isBusiness || isBrnValid;

  const handleToggleBusiness = (checked: boolean) => {
    if (checked) {
      const valid = validateBrnChecksum(cleanBrn);
      onChange({
        agreed: valid ? consent.agreed : false,
        buyer: { is_business: true, brn },
      });
    } else {
      onChange({
        agreed: consent.agreed,
        buyer: { is_business: false },
      });
    }
  };

  const handleBrnChange = (val: string) => {
    const raw = val.replace(/[^0-9]/g, '').slice(0, 10);
    const valid = validateBrnChecksum(raw);
    onChange({
      agreed: valid ? consent.agreed : false,
      buyer: { is_business: true, brn: raw },
    });
  };

  const handleToggleAgree = (checked: boolean) => {
    if (!canAgree) {
      onChange({ ...consent, agreed: false });
      return;
    }
    onChange({
      ...consent,
      agreed: checked,
    });
  };

  const activeNotice = isBusiness ? BUSINESS_REFUND_NOTICE : CONSUMER_REFUND_NOTICE;

  return (
    <div className="mb-6 p-4 bg-red-50/50 dark:bg-red-900/10 rounded-xl border border-red-100 dark:border-red-900/30 space-y-3">
      {isMaster && (
        <div className="pb-3 border-b border-red-100 dark:border-red-900/30 space-y-2">
          <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold text-neutral-800 dark:text-neutral-200">
            <input
              type="checkbox"
              className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
              checked={isBusiness}
              onChange={(e) => handleToggleBusiness(e.target.checked)}
            />
            <span>{t('사업자이며 사업 목적으로 구매합니다')}</span>
          </label>
          {isBusiness && (
            <div className="pl-6 space-y-1">
              <input
                type="text"
                placeholder={t('사업자등록번호 10자리 (- 제외)')}
                value={brn}
                onChange={(e) => handleBrnChange(e.target.value)}
                maxLength={10}
                className="w-full text-xs p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {brn.length > 0 && !isBrnValid && (
                <p className="text-xs text-red-500">
                  {t('유효한 사업자등록번호 10자리를 입력해 주세요.')}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed bg-white/60 dark:bg-neutral-950/40 p-2.5 rounded-lg border border-neutral-200/50 dark:border-neutral-800/50">
        <p className="font-medium text-neutral-800 dark:text-neutral-200 mb-1">
          {isBusiness ? t('사업자 환불 정책:') : t('소비자 청약철회 및 환불 정책:')}
        </p>
        <p className="whitespace-pre-line">
          {isBusiness
            ? t('결제일부터 7일 이내이고 그 기간에 데이터 생성·수정·삭제, 내려받기, AI 호출 기록이 없으면 전액 환불합니다. 그 밖에는 당월 요금을 환불하지 않으며, 해지하면 다음 결제부터 청구되지 않습니다.')
            : t('개인 이용자는 결제일(갱신은 새 이용 기간 시작일)부터 7일 이내에 청약을 철회할 수 있고 3영업일 이내에 환불됩니다. 7일이 지나면 당월 요금은 환불하지 않으며, 해지하면 다음 결제부터 청구되지 않습니다.')}
        </p>
      </div>

      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          className="mt-1 w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 shrink-0"
          checked={consent.agreed}
          disabled={!canAgree}
          onChange={(e) => handleToggleAgree(e.target.checked)}
        />
        <span className="text-sm text-neutral-700 dark:text-neutral-300 leading-tight">
          {t('[필수] 위 환불 정책 및 결제 조건에 동의합니다.')}
        </span>
      </label>
    </div>
  );
}
