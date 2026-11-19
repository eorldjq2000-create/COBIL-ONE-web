'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import ModalPortal from '@/components/common/ModalPortal';
import { v2Mutate } from '@/lib/v2/client';
import { X, Plus, Trash2 } from 'lucide-react';
import type { SafetyInspectionItem, InspectionChecklistItem } from '@/lib/ehs/types';

interface InspectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit?: (data: any) => Promise<void>;
  onSave?: (data: any) => Promise<void>;
  initialData?: SafetyInspectionItem | null;
}

export default function InspectionModal({ isOpen, onClose, onSubmit, onSave, initialData }: InspectionModalProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [title, setTitle] = useState(initialData?.title || '');
  const [inspectionDate, setInspectionDate] = useState(initialData?.inspection_date || '');
  const [inspectionType, setInspectionType] = useState(initialData?.inspection_type || 'REGULAR');
  const [targetArea, setTargetArea] = useState(initialData?.target_area || '');
  const [result, setResult] = useState(initialData?.result || 'PASS');
  const [actionNote, setActionNote] = useState(initialData?.action_required_note || '');
  const [checklist, setChecklist] = useState<InspectionChecklistItem[]>(
    initialData?.checklist || [
      { id: '1', item: '소방시설 및 비상탈출로 확보 상태', pass: true },
      { id: '2', item: '개인보호구 착용 및 보관 상태', pass: true },
      { id: '3', item: '전기 배선 접지 및 누전차단기 정상 동작', pass: true },
    ]
  );
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleToggleCheck = (id: string) => {
    setChecklist((prev) => prev.map((c) => (c.id === id ? { ...c, pass: !c.pass } : c)));
  };
  const handleAddItem = () => {
    setChecklist((prev) => [...prev, { id: String(Date.now()), item: '', pass: true }]);
  };
  const handleRemoveItem = (id: string) => {
    setChecklist((prev) => prev.filter((c) => c.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !inspectionDate || !targetArea.trim()) {
      alert(t('필수 항목을 모두 입력해주세요.'));
      return;
    }
    setSubmitting(true);
    try {
      const inspectionNo = (initialData as any)?.inspection_no || `INSP-${Date.now()}`;
      const payloadResult = { title, inspection_type: inspectionType, target_area: targetArea, checklist, result, action_required_note: actionNote };
      await v2Mutate(initialData?.id ? `/api/v2/r/ehs-inspections/${initialData.id}` : '/api/v2/r/ehs-inspections', {
        method: initialData?.id ? 'PATCH' : 'POST',
        companyId: appUser?.company_code || undefined,
        body: JSON.stringify(initialData?.id
          ? { inspected_on: inspectionDate, equipment_id: null, result: payloadResult, row_version: (initialData as any)?.row_version }
          : { inspection_no: inspectionNo, inspected_on: inspectionDate, equipment_id: null, result: payloadResult }),
      });
      const payload = { inspection_no: inspectionNo, title, inspection_date: inspectionDate, inspection_type: inspectionType, target_area: targetArea, checklist, result, action_required_note: actionNote };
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
              {initialData ? t('안전점검 수정') : t('신규 안전점검 등록')}
            </h3>
            <button type="button" onClick={onClose} className="rounded-lg p-1 text-muted-foreground hover:bg-muted" aria-label={t('닫기')}>
              <X className="w-5 h-5" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('점검명')}</label>
              <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('정기 안전점검')} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('점검일자')}</label>
                <input type="date" value={inspectionDate} onChange={(e) => setInspectionDate(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" required />
              </div>
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('점검구분')}</label>
                <select value={inspectionType} onChange={(e) => setInspectionType(e.target.value as any)} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background">
                  <option value="REGULAR">{t('정기점검')}</option>
                  <option value="SPECIAL">{t('특별점검')}</option>
                  <option value="DAILY">{t('일상점검')}</option>
                  <option value="SEASONAL">{t('계절점검')}</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('점검구역/대상')}</label>
              <input type="text" value={targetArea} onChange={(e) => setTargetArea(e.target.value)} placeholder={t('1공장 생산라인 전체')} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" required />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-foreground">{t('체크리스트 항목')}</label>
                <button type="button" onClick={handleAddItem} className="text-xs text-primary flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /><span>{t('항목 추가')}</span>
                </button>
              </div>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {checklist.map((c, idx) => (
                  <div key={c.id} className="flex items-center gap-2 text-xs bg-muted/40 p-2 rounded-lg">
                    <input type="checkbox" checked={c.pass} onChange={() => handleToggleCheck(c.id)} className="rounded border-input text-primary" />
                    <input
                      type="text" value={c.item}
                      onChange={(e) => setChecklist((prev) => prev.map((item, i) => (i === idx ? { ...item, item: e.target.value } : item)))}
                      placeholder={t('점검 내용')} className="flex-1 px-2 py-1 bg-background border border-input rounded text-xs" required
                    />
                    <button type="button" onClick={() => handleRemoveItem(c.id)} className="text-muted-foreground hover:text-red-500">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">{t('점검 결과')}</label>
              <select value={result} onChange={(e) => setResult(e.target.value as any)} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background">
                <option value="PASS">{t('양호 (PASS)')}</option>
                <option value="ACTION_NEEDED">{t('시정조치 필요')}</option>
                <option value="FAIL">{t('불합격')}</option>
              </select>
            </div>
            {result !== 'PASS' && (
              <div>
                <label className="block text-xs font-medium text-foreground mb-1">{t('지적사항 및 조치요구')}</label>
                <textarea value={actionNote} onChange={(e) => setActionNote(e.target.value)} placeholder={t('시정 요구사항을 구체적으로 기재하세요')} rows={2} className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background" />
              </div>
            )}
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
