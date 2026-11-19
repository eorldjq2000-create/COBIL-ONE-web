'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import ModalPortal from '@/components/common/ModalPortal';
import { v2Mutate } from '@/lib/v2/client';
import { X, CheckCircle2 } from 'lucide-react';
import type { EhsReviewItem } from '@/lib/ehs/types';

interface ReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit?: (data: any) => Promise<void>;
  onSave?: (data: any) => Promise<void>;
  onSign?: (reviewId: string, data: any) => Promise<void>;
  initialData?: EhsReviewItem | null;
  isExecutive?: boolean;
}

export default function ReviewModal({
  isOpen, onClose, onSubmit, onSave, onSign, initialData, isExecutive,
}: ReviewModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [targetPeriod, setTargetPeriod] = useState(initialData?.target_period || '2026 하반기');
  const [reviewDate, setReviewDate] = useState(initialData?.review_date || '');
  const [summary, setSummary] = useState(initialData?.summary || '');
  const [budgetAmount, setBudgetAmount] = useState(initialData?.budget_executed_amount || 0);
  const [voucherDate, setVoucherDate] = useState(initialData?.accounting_voucher_date || '');
  const [signStatement, setSignStatement] = useState(
    initialData?.signature?.statement || '본인은 안전보건 관리체계 이행 상태를 확인하고 서명합니다.'
  );
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetPeriod.trim() || !reviewDate || !summary.trim()) {
      alert(t('필수 항목을 모두 입력해주세요.'));
      return;
    }
    setSubmitting(true);
    try {
      const sourceId = (initialData as any)?.source_id || (initialData?.id ? initialData.id : crypto.randomUUID());
      const reviewedAt = reviewDate ? new Date(reviewDate).toISOString() : new Date().toISOString();
      await v2Mutate(initialData?.id ? `/api/v2/r/ehs-reviews/${initialData.id}` : '/api/v2/r/ehs-reviews', {
        method: initialData?.id ? 'PATCH' : 'POST',
        companyId: appUser?.company_code || undefined,
        body: JSON.stringify(initialData?.id
          ? { reviewed_at: reviewedAt, conclusion: summary }
          : { source_type: 'EHS_SEMI_ANNUAL', source_id: sourceId, reviewed_at: reviewedAt, conclusion: summary }),
      });
      const payload = { target_period: targetPeriod, review_date: reviewDate, summary, budget_executed_amount: Number(budgetAmount), accounting_voucher_date: voucherDate || undefined };
      if (onSubmit) await onSubmit(payload);
      if (onSave) await onSave(payload);
      onClose();
    } catch {
      alert(t('저장 중 오류가 발생했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSign = async () => {
    if (!initialData?.id) return;
    setSubmitting(true);
    try {
      const reviewedAt = new Date().toISOString();
      await v2Mutate(`/api/v2/r/ehs-reviews/${initialData.id}`, {
        method: 'PATCH',
        companyId: appUser?.company_code || undefined,
        body: JSON.stringify({ reviewed_at: reviewedAt, conclusion: `${summary}\n[SIGNED] ${signStatement}`, row_version: (initialData as any)?.row_version }),
      });
      if (onSign) {
        await onSign(initialData.id, {
          statement: signStatement,
          budget_executed_amount: Number(budgetAmount),
          accounting_voucher_date: voucherDate || undefined,
        });
      }
      onClose();
    } catch {
      alert(t('서명 중 오류가 발생했습니다. (마감 월 또는 권한 확인)'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
        <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
          <div className="flex items-center justify-between pb-4 border-b border-border">
            <h3 className="text-lg font-semibold text-foreground">{initialData ? t('반기 점검 상세 및 서명') : t('신규 반기 점검 작성')}</h3>
            <button type="button" onClick={onClose} className="rounded-lg p-1 text-muted-foreground hover:bg-muted" aria-label={t('닫기')}>
              <X className="w-5 h-5" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('대상 반기')}</label>
                <input type="text" value={targetPeriod} onChange={(e) => setTargetPeriod(e.target.value)} placeholder={t('2026 하반기')} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" required />
              </div>
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('점검일자')}</label>
                <input type="date" value={reviewDate} onChange={(e) => setReviewDate(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" required />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('점검 총평 및 이행 요약')}</label>
              <textarea value={summary} onChange={(e) => setSummary(e.target.value)} placeholder={t('중대재해처벌법 제4조 이행 점검 내용')} rows={3} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('안전예산 집행액 (원)')}</label>
                <input type="number" min={0} value={budgetAmount} onChange={(e) => setBudgetAmount(Number(e.target.value))} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" />
              </div>
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('회계 전표 일자')}</label>
                <input type="date" value={voucherDate} onChange={(e) => setVoucherDate(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" />
              </div>
            </div>
            {initialData && initialData.status !== 'SIGNED' && isExecutive && (
              <div className="p-3 bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 rounded-xl space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-900 dark:text-purple-300">
                  <CheckCircle2 className="w-4 h-4 text-purple-600" />
                  <span>{t('경영책임자 확인 서명')}</span>
                </div>
                <input type="text" value={signStatement} onChange={(e) => setSignStatement(e.target.value)} className="w-full px-3 py-1.5 text-xs rounded-lg border border-purple-200 bg-background" />
                <button type="button" onClick={handleSign} disabled={submitting} className="w-full py-2 text-xs font-medium rounded-lg bg-purple-600 text-white hover:bg-purple-700 shadow-sm">
                  {submitting ? t('서명 진행중...') : t('경영책임자 최종 서명 완료')}
                </button>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-4 border-t border-border">
              <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-border bg-muted/50 hover:bg-muted">{t('취소')}</button>
              {!initialData && (
                <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90">{submitting ? t('저장 중...') : t('저장')}</button>
              )}
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
