'use client';

import { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { projectTransitions, type ProjectRow } from './projectV2Types';

interface Props { project: ProjectRow; onClose: () => void; onSubmit: (status: string) => Promise<boolean> }
export default function ProjectStatusModal({ project, onClose, onSubmit }: Props) {
  const { t } = useLanguage();
  const statusLabels = new Map([
    ["PLANNED", t("PLANNED")],
    ["ACTIVE", t("ACTIVE")],
    ["ON_HOLD", t("ON_HOLD")],
    ["COMPLETED", t("COMPLETED")],
    ["CANCELLED", t("CANCELLED")],
  ]);
  const allowed = projectTransitions[project.status] ?? [];
  const [target, setTarget] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={t('프로젝트 상태 변경')}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <form className="bg-white dark:bg-neutral-900 p-6 rounded-xl space-y-3" onSubmit={async event => {
      event.preventDefault();
      if (!allowed.includes(target) || saving) return;
      setSaving(true);
      try { setFailed(!await onSubmit(target)); } finally { setSaving(false); }
    }}>
      <h2>{t('프로젝트 상태 변경')}</h2>
      <label>{t('변경할 상태 선택')}<select value={target} onChange={event => setTarget(event.target.value)} className="border p-2">
        <option value="">{t('선택하세요')}</option>{allowed.map(status => <option key={status} value={status}>{statusLabels.get(status) ?? t('상태 확인 필요')}</option>)}
      </select></label>
      <p>{t('상태 변경 메모는 준비 중입니다.')}</p>
      {failed && <p role="alert">{t('상태 변경에 실패했습니다.')}</p>}
      <button type="button" onClick={onClose}>{t('취소')}</button>
      <button disabled={saving || !target}>{t('상태 변경')}</button>
    </form>
  </div></ModalPortal>;
}
