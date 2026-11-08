'use client';

import React from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import type { MemberOption } from '@/hooks/useCollaborationTasks';

interface TaskModalProps {
  isOpen: boolean; onClose: () => void; onSubmit: (event: React.FormEvent) => void;
  newTitle: string; setNewTitle: (value: string) => void;
  newAssignee: string; setNewAssignee: (value: string) => void;
  newDueDate: string; setNewDueDate: (value: string) => void;
  newBranchId?: string; setNewBranchId?: (value: string) => void;
  branches?: { id: string; name: string }[]; members?: MemberOption[]; isSubmitting: boolean;
}
export default function TaskModal(props: TaskModalProps) {
  const { t } = useLanguage();
  if (!props.isOpen) return null;
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={t('신규 팀 Task 등록')}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <form onSubmit={props.onSubmit} className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 p-6 space-y-4">
      <h2>{t('신규 팀 Task 등록')}</h2>
      <label className="block">{t('Task 업무 제목')}
        <input required maxLength={2000} value={props.newTitle} onChange={event => props.setNewTitle(event.target.value)} className="w-full border p-2" />
      </label>
      <label className="block">{t('담당자')}
        <select value={props.newAssignee} onChange={event => props.setNewAssignee(event.target.value)} className="w-full border p-2">
          <option value="">{t('미지정')}</option>
          {(props.members ?? []).filter(member => member.member_id).map(member =>
            <option key={member.member_id} value={member.member_id!}>{member.name}</option>)}
        </select>
      </label>
      <label className="block">{t('마감 일자')}
        <input type="date" value={props.newDueDate} onChange={event => props.setNewDueDate(event.target.value)} className="w-full border p-2" />
      </label>
      <p>{t('개별 담당 지점 선택은 준비 중입니다.')}</p>
      <button type="button" onClick={props.onClose}>{t('취소')}</button>
      <button type="submit" disabled={props.isSubmitting || !props.newTitle.trim()}>{t('등록하기')}</button>
    </form>
  </div></ModalPortal>;
}
