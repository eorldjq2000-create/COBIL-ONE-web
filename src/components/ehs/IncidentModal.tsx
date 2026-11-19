'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import ModalPortal from '@/components/common/ModalPortal';
import { v2Mutate } from '@/lib/v2/client';
import { X } from 'lucide-react';
import type { IncidentEhsItem } from '@/lib/ehs/types';

interface IncidentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit?: (data: any) => Promise<void>;
  onSave?: (data: any) => Promise<void>;
  initialData?: IncidentEhsItem | null;
}

export default function IncidentModal({ isOpen, onClose, onSubmit, onSave, initialData }: IncidentModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [title, setTitle] = useState(initialData?.title || '');
  const [incidentDate, setIncidentDate] = useState(initialData?.incident_date || '');
  const [incidentType, setIncidentType] = useState(initialData?.incident_type || 'NEAR_MISS');
  const [location, setLocation] = useState(initialData?.location || '');
  const [description, setDescription] = useState(initialData?.description || '');
  const [immediateAction, setImmediateAction] = useState(initialData?.immediate_action || '');
  const [rootCause, setRootCause] = useState(initialData?.root_cause || '');
  const [recurrencePrevention, setRecurrencePrevention] = useState(initialData?.recurrence_prevention || '');
  const [status, setStatus] = useState(initialData?.status || 'REPORTED');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !incidentDate || !location.trim() || !description.trim()) {
      alert(t('필수 항목을 모두 입력해주세요.'));
      return;
    }
    setSubmitting(true);
    try {
      const incidentNo = (initialData as any)?.incident_no || `INC-${Date.now()}`;
      const occurredAt = incidentDate ? new Date(incidentDate).toISOString() : new Date().toISOString();
      await v2Mutate(initialData?.id ? `/api/v2/r/ehs-incidents/${initialData.id}` : '/api/v2/r/ehs-incidents', {
        method: initialData?.id ? 'PATCH' : 'POST',
        companyId: appUser?.company_code || undefined,
        body: JSON.stringify(initialData?.id
          ? { equipment_id: null, occurred_at: occurredAt, severity: incidentType, description: `${title}: ${description}`, row_version: (initialData as any)?.row_version }
          : { incident_no: incidentNo, equipment_id: null, occurred_at: occurredAt, severity: incidentType, description: `${title}: ${description}` }),
      });
      const payload = {
        incident_no: incidentNo, title, incident_date: incidentDate, incident_type: incidentType,
        location, description, immediate_action: immediateAction, root_cause: rootCause,
        recurrence_prevention: recurrencePrevention, status,
      };
      if (onSubmit) await onSubmit(payload);
      if (onSave) await onSave(payload);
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
        <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
          <div className="flex items-center justify-between pb-4 border-b border-border">
            <h3 className="text-lg font-semibold text-foreground">
              {initialData ? t('사고 보고 수정') : t('신규 사고/아차사고 보고')}
            </h3>
            <button type="button" onClick={onClose} className="rounded-lg p-1 text-muted-foreground hover:bg-muted" aria-label={t('닫기')}>
              <X className="w-5 h-5" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('사고명')}</label>
              <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('사고 요약 제목')} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('발생일시')}</label>
                <input type="datetime-local" value={incidentDate} onChange={(e) => setIncidentDate(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" required />
              </div>
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('사고구분')}</label>
                <select value={incidentType} onChange={(e) => setIncidentType(e.target.value as any)} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background">
                  <option value="NEAR_MISS">{t('아차사고')}</option>
                  <option value="MINOR">{t('경미사고')}</option>
                  <option value="SERIOUS">{t('중상사고')}</option>
                  <option value="FATAL">{t('중대재해')}</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('발생장소')}</label>
              <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder={t('구체적 발생 위치')} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" required />
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('사고경위')}</label>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t('사고 발생 경위 및 상황')} rows={3} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" required />
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('응급조치/초기대응')}</label>
              <textarea value={immediateAction} onChange={(e) => setImmediateAction(e.target.value)} placeholder={t('발생 직후 취한 긴급 조치')} rows={2} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" />
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('재발방지대책')}</label>
              <textarea value={recurrencePrevention} onChange={(e) => setRecurrencePrevention(e.target.value)} placeholder={t('유사 사고 재발 방지 대책')} rows={2} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" />
            </div>
            <div className="flex justify-end gap-2 pt-4 border-t border-border">
              <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-border bg-muted/50 hover:bg-muted">{t('취소')}</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90">{submitting ? t('저장 중...') : t('저장')}</button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
