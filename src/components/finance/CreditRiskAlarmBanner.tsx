'use client';

import React from 'react';
import { CreditAlarmPayload, RiskLevel } from '@/lib/scm/supplierCreditGuard';

interface CreditRiskAlarmBannerProps {
  lang?: string;
  alarm: CreditAlarmPayload | null;
  onDismiss?: () => void;
  className?: string;
}

export function CreditRiskAlarmBanner({
  lang = 'ko',
  alarm,
  onDismiss,
  className = '',
}: CreditRiskAlarmBannerProps) {
  if (!alarm) return null;

  const isCritical = alarm.riskLevel === 'CRITICAL';

  const texts = {
    ko: {
      blockedTitle: '🚨 [경보] 휴/폐업 거래처 발주 차단됨',
      warnTitle: '⚠️ [주의] 휴업 거래처 확인 필요',
      vendor: '거래처',
      bizNo: '사업자번호',
      status: '국세청 상태',
      actionNotice: isCritical
        ? '휴/폐업 상태의 거래처에는 신규 구매 발주 및 결제 승인이 전면 제한됩니다.'
        : '휴업 상태의 거래처입니다. 담당자의 사전 원자재 수급 확인 후 진행하십시오.',
      dismiss: '확인 및 닫기',
    },
    en: {
      blockedTitle: '🚨 [ALERT] Inactive/Closed Vendor Blocked',
      warnTitle: '⚠️ [WARNING] Suspended Vendor Check Required',
      vendor: 'Vendor',
      bizNo: 'Reg. No',
      status: 'NTS Status',
      actionNotice: isCritical
        ? 'Purchasing orders & payment approvals are strictly blocked for closed vendors.'
        : 'Vendor is currently suspended. Please re-confirm delivery capacity.',
      dismiss: 'Acknowledge',
    },
  };

  const t = lang === 'en' ? texts.en : texts.ko;

  return (
    <div
      className={`p-4 rounded-xl border backdrop-blur-md shadow-lg transition-all ${
        isCritical
          ? 'bg-rose-950/90 border-rose-700/80 text-rose-100'
          : 'bg-amber-950/90 border-amber-700/80 text-amber-100'
      } ${className}`}
    >
      <div className="flex items-start justify-between">
        <div className="space-y-1">
          <h4 className="text-sm font-bold flex items-center gap-2">
            <span>{isCritical ? '🚨' : '⚠️'}</span>
            <span>{isCritical ? t.blockedTitle : t.warnTitle}</span>
          </h4>
          <p className="text-xs opacity-90">{alarm.message}</p>
        </div>

        {onDismiss && (
          <button
            onClick={onDismiss}
            className="text-xs px-2.5 py-1 bg-black/30 hover:bg-black/50 rounded-lg border border-white/20 transition-colors"
          >
            {t.dismiss}
          </button>
        )}
      </div>

      <div className="mt-3 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] opacity-80">
        <div>
          <span>{t.vendor}: <strong>{alarm.vendorName}</strong></span> |{' '}
          <span>{t.bizNo}: {alarm.bizNo}</span> |{' '}
          <span>{t.status}: <strong className="underline">{alarm.b_stt}</strong></span>
        </div>
        <span className="font-mono text-[10px]">{alarm.timestamp.slice(0, 16).replace('T', ' ')}</span>
      </div>
    </div>
  );
}
