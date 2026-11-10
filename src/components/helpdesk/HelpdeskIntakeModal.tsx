'use client';

import { useState, useRef } from 'react';
import { z } from 'zod';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCollaborationV2, v2Uuid } from '@/components/collaboration/CollaborationV2Provider';
import type { TicketCreate } from './helpdeskV2Types';

const inputSchema = z.object({
  ticket_no: z.string().trim().min(1).max(100), requester_id: v2Uuid,
  subject: z.string().trim().min(1).max(2000), priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']),
  content: z.string().trim().min(1).max(10000), sla_due_at: z.null(),
}).strict();
interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (input: TicketCreate, idempotencyKey?: string) => Promise<void>;
}

export default function HelpdeskIntakeModal({ isOpen, onClose, onSubmit }: Props) {
  const { t } = useLanguage();
  const statusLabels = new Map([
    ["LOW", t("LOW")],
    ["NORMAL", t("NORMAL")],
    ["HIGH", t("HIGH")],
    ["URGENT", t("URGENT")],
  ]);
  const scope = useCollaborationV2();
  const [number, setNumber] = useState('');
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [priority, setPriority] = useState('NORMAL');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const intakeKeyRef = useRef<string | null>(null);
  if (!isOpen) return null;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!scope.ready || saving) return;
    const input = inputSchema.safeParse({
      ticket_no: number, requester_id: scope.memberId, subject, content, priority, sla_due_at: null,
    });
    if (!input.success) { setFailed(true); return; }
    setSaving(true); setFailed(false);
    if (!intakeKeyRef.current) intakeKeyRef.current = crypto.randomUUID();
    try {
      await onSubmit(input.data, intakeKeyRef.current);
      intakeKeyRef.current = null;
      setNumber(''); setSubject(''); setContent(''); onClose();
    } catch { setFailed(true); }
    finally { setSaving(false); }
  };
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={t('새 티켓')}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <form onSubmit={submit} className="bg-white dark:bg-neutral-900 rounded-xl p-6 space-y-3 w-full max-w-lg">
      <h2>{t('새 헬프데스크 티켓 등록')}</h2>
      <label className="block">{t('티켓 번호')}<input required maxLength={100} value={number} onChange={event => setNumber(event.target.value)} className="block w-full border p-2" /></label>
      <label className="block">{t('제목')}<input required maxLength={2000} value={subject} onChange={event => setSubject(event.target.value)} className="block w-full border p-2" /></label>
      <label className="block">{t('상세 내용')}<textarea required maxLength={10000} value={content} onChange={event => setContent(event.target.value)} className="block w-full border p-2" /></label>
      <label className="block">{t('우선순위')}<select value={priority} onChange={event => setPriority(event.target.value)} className="border p-2">
        {['LOW', 'NORMAL', 'HIGH', 'URGENT'].map(value => <option key={value} value={value}>{statusLabels.get(value) ?? t('상태 확인 필요')}</option>)}
      </select></label>
      <p>{t('요청 분류와 자동 SLA 계산은 준비 중입니다.')}</p>
      {failed && <p role="alert">{t('티켓 등록에 실패했습니다. 입력값을 확인하세요.')}</p>}
      <button type="button" onClick={onClose} disabled={saving}>{t('취소')}</button>
      <button disabled={!scope.ready || saving || !number.trim() || !subject.trim() || !content.trim()}>{t('요청 등록')}</button>
    </form>
  </div></ModalPortal>;
}
