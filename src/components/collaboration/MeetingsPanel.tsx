'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useCollaborationV2 } from './CollaborationV2Provider';
import V2LoadState from './V2LoadState';

interface MeetingRow { id: string; title: string; status: string; minutes: string | null }
const titleSchema = z.string().trim().min(1).max(2000);

export default function MeetingsPanel() {
  const { t, lang } = useLanguage();
  const statusLabels = new Map([
    ["SCHEDULED", t("SCHEDULED")],
    ["IN_PROGRESS", t("IN_PROGRESS")],
    ["FINALIZED", t("FINALIZED")],
    ["CANCELLED", t("CANCELLED")],
  ]);
  const scope = useCollaborationV2();
  const list = useV2List<MeetingRow>('meetings', { limit: 200 }, { ...scope.context, enabled: scope.ready });
  const write = useV2Mutation('meetings', scope.context);
  const realtimeError = useV2Realtime(scope.ready ? scope.context.companyId : null, ['meeting'], list.refetch);
  const [title, setTitle] = useState('');
  const [failed, setFailed] = useState(false);
  const createKeyRef = useRef(crypto.randomUUID());

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = titleSchema.safeParse(title);
    if (!value.success || !scope.ready || write.loading) return;
    setFailed(false);
    try {
      await write.mutate(
        { title: value.data, calendar_event_id: null, minutes: null },
        { headers: { 'Idempotency-Key': createKeyRef.current } }
      );
      createKeyRef.current = crypto.randomUUID();
      setTitle('');
      await list.refetch();
    } catch { setFailed(true); }
  };
  return <section className="border-t pt-4 space-y-3">
    <h2>{t('회의 목록')}</h2>
    <V2LoadState loading={list.loading} error={scope.error || list.error || realtimeError} retry={list.refetch} />
    <form onSubmit={submit} className="flex gap-3">
      <label>{t('회의 제목')}<input required maxLength={2000} value={title} onChange={event => setTitle(event.target.value)} className="border p-2" /></label>
      <button disabled={!scope.ready || write.loading || !title.trim()}>{t('회의 등록')}</button>
    </form>
    {failed && <p role="alert">{t('회의 등록에 실패했습니다.')}</p>}
    <ul>{(list.data ?? []).map(meeting => <li key={meeting.id}>
      <Link href={`/${lang}/meetings/${meeting.id}`}>{meeting.title}</Link> <span>{statusLabels.get(meeting.status) ?? t('상태 확인 필요')}</span>
    </li>)}</ul>
  </section>;
}
