'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { X } from 'lucide-react';
import type { RiskAssessmentItem } from '@/lib/ehs/types';

interface RiskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void>;
  initialData?: RiskAssessmentItem | null;
}

export default function RiskModal({ isOpen, onClose, onSubmit, initialData }: RiskModalProps) {
  const { t } = useLanguage();
  const [workplace, setWorkplace] = useState(initialData?.workplace || '');
  const [riskFactor, setRiskFactor] = useState(initialData?.risk_factor || '');
  const [severity, setSeverity] = useState(initialData?.severity || 3);
  const [probability, setProbability] = useState(initialData?.probability || 3);
  const [countermeasure, setCountermeasure] = useState(initialData?.countermeasure || '');
  const [countermeasureStatus, setCountermeasureStatus] = useState(initialData?.countermeasure_status || 'PENDING');
  const [actionDueDate, setActionDueDate] = useState(initialData?.action_due_date || '');
  const [reassessmentDate, setReassessmentDate] = useState(initialData?.reassessment_date || '');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workplace.trim() || !riskFactor.trim() || !actionDueDate || !reassessmentDate) {
      alert(t('필수 항목을 모두 입력해주세요.'));
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        workplace,
        risk_factor: riskFactor,
        severity: Number(severity),
        probability: Number(probability),
        countermeasure,
        countermeasure_status: countermeasureStatus,
        action_due_date: actionDueDate,
        reassessment_date: reassessmentDate,
      });
      onClose();
    } catch {
      alert(t('저장 중 오류가 발생했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
        <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl">
          <div className="flex items-center justify-between pb-4 border-b border-border">
            <h3 className="text-lg font-semibold text-foreground">
              {initialData ? t('위험성 평가 수정') : t('신규 위험성 평가 등록')}
            </h3>
            <button type="button" onClick={onClose} className="rounded-lg p-1 text-muted-foreground hover:bg-muted" aria-label={t('닫기')}>
              <X className="w-5 h-5" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('작업장/공정')}</label>
              <input
                type="text"
                value={workplace}
                onChange={(e) => setWorkplace(e.target.value)}
                placeholder={t('작업장 또는 공정명')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('위험요인')}</label>
              <textarea
                value={riskFactor}
                onChange={(e) => setRiskFactor(e.target.value)}
                placeholder={t('구체적 유해·위험요인')}
                rows={2}
                className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('심각도 (1~5)')}</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={severity}
                  onChange={(e) => setSeverity(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('발생빈도 (1~5)')}</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={probability}
                  onChange={(e) => setProbability(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('개선대책')}</label>
              <textarea
                value={countermeasure}
                onChange={(e) => setCountermeasure(e.target.value)}
                placeholder={t('안전대책 및 방호조치')}
                rows={2}
                className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('대책 이행목표일')}</label>
                <input
                  type="date"
                  value={actionDueDate}
                  onChange={(e) => setActionDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('재평가 예정일')}</label>
                <input
                  type="date"
                  value={reassessmentDate}
                  onChange={(e) => setReassessmentDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('대책 이행 상태')}</label>
              <select
                value={countermeasureStatus}
                onChange={(e) => setCountermeasureStatus(e.target.value as any)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background"
              >
                <option value="PENDING">{t('대책 미완료')}</option>
                <option value="IN_PROGRESS">{t('대책 진행중')}</option>
                <option value="COMPLETED">{t('대책 완료')}</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-4 border-t border-border">
              <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-border bg-muted/50 hover:bg-muted">
                {t('취소')}
              </button>
              <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90">
                {submitting ? t('저장 중...') : t('저장')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
