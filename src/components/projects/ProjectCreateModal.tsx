'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import type { CreateProjectInput } from '@/lib/projects/projectSchema';
import { getKstToday } from '@/lib/projects/projectDeadline';
import ProjectCreateMilestonesSection, { MilestoneDraft } from './ProjectCreateMilestonesSection';

interface ProjectCreateModalProps {
  onClose: () => void;
  onSubmit: (data: CreateProjectInput) => Promise<boolean>;
}

export default function ProjectCreateModal({ onClose, onSubmit }: ProjectCreateModalProps) {
  const { t } = useLanguage();
  const today = getKstToday();

  const [projectName, setProjectName] = useState('');
  const [clientName, setClientName] = useState('');
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [budget, setBudget] = useState<number>(0);
  const [milestones, setMilestones] = useState<MilestoneDraft[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleMilestoneChange = (idx: number, field: 'name' | 'target_date', value: string) => {
    const updated = [...milestones];
    updated[idx][field] = value;
    setMilestones(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectName.trim() || !clientName.trim()) {
      setErrorMsg(t('필수 항목을 모두 입력해 주세요.'));
      return;
    }
    setIsSubmitting(true);
    setErrorMsg(null);

    const validMilestones = milestones
      .filter((m) => m.name.trim())
      .map((m, idx) => ({
        id: `ms_init_${idx}`,
        name: m.name.trim(),
        target_date: m.target_date || end,
        completed: false,
      }));

    const success = await onSubmit({
      project_name: projectName.trim(),
      client_id: `client_${Date.now()}`,
      client_name: clientName.trim(),
      start,
      end,
      budget: Number(budget) || 0,
      order_ids: [],
      milestones: validMilestones,
    });

    setIsSubmitting(false);
    if (!success) {
      setErrorMsg(t('프로젝트 생성에 실패했습니다.'));
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-lg p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
            <h3 className="text-base font-bold text-neutral-900 dark:text-white">
              {t('새 프로젝트 생성')}
            </h3>
            <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 text-xs rounded-xl bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block text-neutral-600 dark:text-neutral-400 mb-1">{t('프로젝트명')} *</label>
              <input
                type="text"
                required
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder={t('예: 스마트팩토리 구축')}
                className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-neutral-600 dark:text-neutral-400 mb-1">{t('고객사명')} *</label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder={t('예: 삼성전자')}
                className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-neutral-600 dark:text-neutral-400 mb-1">{t('시작일')}</label>
                <input
                  type="date"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-neutral-600 dark:text-neutral-400 mb-1">{t('종료일')}</label>
                <input
                  type="date"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-neutral-600 dark:text-neutral-400 mb-1">{t('예산(원)')}</label>
              <input
                type="number"
                min={0}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white font-mono"
              />
            </div>

            <ProjectCreateMilestonesSection
              milestones={milestones}
              onAdd={() => setMilestones([...milestones, { name: '', target_date: end }])}
              onRemove={(idx) => setMilestones(milestones.filter((_, i) => i !== idx))}
              onChange={handleMilestoneChange}
            />

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-neutral-100 dark:border-neutral-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                {t('취소')}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? t('생성 중...') : t('생성')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
