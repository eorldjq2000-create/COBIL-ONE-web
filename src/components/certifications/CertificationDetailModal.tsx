"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { X } from 'lucide-react';
import { CertificationStatusBadge, UrgencyBadge } from './CertificationStatusBadge';
import { CertificationTransitionActions } from './CertificationTransitionActions';
import { CertificationHistoryTimeline } from './CertificationHistoryTimeline';
import { formatWireframeHeader } from '@/lib/qms/certifications/urgency';
import type { CertificationWithUrgency, CertificationHistory, CertificationStatus } from './types';

interface CertificationDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  cert: CertificationWithUrgency | null;
  onRefresh: () => void;
}

export function CertificationDetailModal({
  isOpen,
  onClose,
  cert,
  onRefresh,
}: CertificationDetailModalProps) {
  const { t } = useLanguage();
  const [history, setHistory] = useState<CertificationHistory[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [transitioning, setTransitioning] = useState(false);

  useEffect(() => {
    if (!isOpen || !cert) return;
    setLoadingHistory(true);
    fetch(`/api/qms/certifications/${cert.id}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.history) {
          setHistory(data.history);
        }
      })
      .finally(() => setLoadingHistory(false));
  }, [isOpen, cert]);

  if (!isOpen || !cert) return null;

  const wireframeHeader = formatWireframeHeader(
    cert.type,
    cert.body,
    cert.expires,
    cert.surveillance_dates
  );

  const handleTransition = async (nextStatus: CertificationStatus) => {
    setTransitioning(true);
    try {
      const res = await fetch(`/api/qms/certifications/${cert.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          next_status: nextStatus,
          reason: t('상태 변경'),
        }),
      });
      if (res.ok) {
        onRefresh();
        onClose();
      }
    } finally {
      setTransitioning(false);
    }
  };

  const formattedCost = new Intl.NumberFormat('ko-KR').format(cert.cost_won || 0);

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl w-full max-w-2xl p-6 shadow-xl max-h-[90vh] flex flex-col">
          <div className="flex items-start justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
            <div>
              <div className="flex items-center gap-2">
                <CertificationStatusBadge status={cert.status} />
                <UrgencyBadge
                  urgency={cert.urgencyInfo?.urgency}
                  daysUntilExpires={cert.urgencyInfo?.daysUntilExpires}
                  daysUntilSurveillance={cert.urgencyInfo?.daysUntilSurveillance}
                />
              </div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-white mt-1">
                {cert.name}
              </h3>
              <p className="text-xs font-mono text-neutral-500 mt-0.5">{wireframeHeader}</p>
            </div>
            <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-600">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto py-4 space-y-4 text-xs">
            {/* 기본 상세 정보 그리드 */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-lg">
              <div>
                <span className="text-neutral-400 block">{t('인증번호')}</span>
                <span className="font-semibold">{cert.cert_no}</span>
              </div>
              <div>
                <span className="text-neutral-400 block">{t('인증기관')}</span>
                <span className="font-semibold">{cert.body}</span>
              </div>
              <div>
                <span className="text-neutral-400 block">{t('유효기간')}</span>
                <span>{cert.issued} ~ {cert.expires}</span>
              </div>
              <div>
                <span className="text-neutral-400 block">{t('비용')}</span>
                <span className="font-semibold">{formattedCost} {t('원')}</span>
              </div>
              <div>
                <span className="text-neutral-400 block">{t('다음 사후심사')}</span>
                <span className="font-semibold">
                  {cert.urgencyInfo?.nextSurveillanceDate
                    ? `${cert.urgencyInfo.nextSurveillanceDate} (D-${cert.urgencyInfo.daysUntilSurveillance})`
                    : t('없음')}
                </span>
              </div>
              <div>
                <span className="text-neutral-400 block">{t('지점')}</span>
                <span>{cert.branch_uid || t('전사 공통')}</span>
              </div>
            </div>

            <CertificationTransitionActions
              status={cert.status}
              transitioning={transitioning}
              onTransition={handleTransition}
            />

            <CertificationHistoryTimeline history={history} loading={loadingHistory} />
          </div>

          <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs rounded border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300"
            >
              {t('닫기')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
