'use client';

import { useState, useRef } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useCollaborationV2 } from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';
import HelpdeskCommentSection from './HelpdeskCommentSection';
import type { HelpdeskCommentRow, HelpdeskTicketRow } from './helpdeskV2Types';

interface Props {
  ticket: HelpdeskTicketRow | null; isOpen: boolean; onClose: () => void; onChanged: () => Promise<unknown>;
}
const transitions: Record<string, string> = {
  OPEN: 'ASSIGNED', ASSIGNED: 'IN_PROGRESS', IN_PROGRESS: 'RESOLVED', RESOLVED: 'CLOSED',
};
export default function HelpdeskDetailModal({ ticket, isOpen, onClose, onChanged }: Props) {
  const { t } = useLanguage();
  const statusLabels = new Map([
    ["OPEN", t("OPEN")],
    ["ASSIGNED", t("ASSIGNED")],
    ["IN_PROGRESS", t("IN_PROGRESS")],
    ["RESOLVED", t("RESOLVED")],
    ["CLOSED", t("CLOSED")],
    ['CANCELLED', t('CANCELLED')],
  ]);
  const scope = useCollaborationV2();
  const comments = useV2List<HelpdeskCommentRow>('helpdesk-comments',
    { filters: { ticket_id: ticket?.id }, limit: 200 }, { ...scope.context, enabled: scope.ready && isOpen && Boolean(ticket) });
  const write = useV2Mutation('helpdesk-comments', scope.context);
  const statusWrite = useV2Mutation('helpdesk-tickets', scope.context);
  const [failed, setFailed] = useState(false);
  const transitionKeyRef = useRef<string | null>(null);
  const commentKeyRef = useRef<string | null>(null);
  const lastCommentKeyRef = useRef<string>('');
  const realtimeError = useV2Realtime(scope.ready && isOpen ? scope.context.companyId : null, ['helpdesk_comment'], comments.refetch);
  if (!isOpen || !ticket) return null;
  const addComment = async (body: string, internal: boolean) => {
    if (ticket.status === 'CLOSED' || !scope.memberId) throw new Error('COMMENTS_DISABLED');
    const payloadSignature = `${body}::${internal}`;
    if (!commentKeyRef.current || lastCommentKeyRef.current !== payloadSignature) {
      commentKeyRef.current = crypto.randomUUID();
      lastCommentKeyRef.current = payloadSignature;
    }
    try {
      await write.mutate(
        { ticket_id: ticket.id, author_id: scope.memberId, body, is_internal: internal },
        { headers: { 'Idempotency-Key': commentKeyRef.current } }
      );
      commentKeyRef.current = null;
      lastCommentKeyRef.current = '';
      await comments.refetch();
    } catch (e) {
      throw e;
    }
  };
  const next = transitions[ticket.status];
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={ticket.subject}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <div className="bg-white dark:bg-neutral-900 rounded-xl p-6 space-y-4 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
      <h2>{ticket.subject}</h2><p>{ticket.ticket_no} · {statusLabels.get(ticket.status) ?? t('상태 확인 필요')}</p>
      <p className="whitespace-pre-wrap">{ticket.content}</p>
      <p>{t('분류·담당자 배정·만족도·정산은 준비 중입니다.')}</p>
      {next && <button disabled={statusWrite.loading} onClick={async () => {
        setFailed(false);
        if (!transitionKeyRef.current) transitionKeyRef.current = crypto.randomUUID();
        try {
          await statusWrite.mutate(
            { from: ticket.status, to: next },
            { id: ticket.id, action: 'transition', headers: { 'Idempotency-Key': transitionKeyRef.current } }
          );
          transitionKeyRef.current = null;
          await onChanged();
        } catch { setFailed(true); }
      }}>{t('상태 변경')}: {statusLabels.get(next) ?? t('상태 확인 필요')}</button>}
      {failed && <p role="alert">{t('상태 변경에 실패했습니다.')}</p>}
      <V2LoadState error={comments.error || realtimeError} loading={comments.loading} retry={comments.refetch} />
      <HelpdeskCommentSection comments={comments.data ?? []} disabled={ticket.status === 'CLOSED' || write.loading} onAddComment={addComment} />
      <button type="button" onClick={onClose}>{t('닫기')}</button>
    </div>
  </div></ModalPortal>;
}
