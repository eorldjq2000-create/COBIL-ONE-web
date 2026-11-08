'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMeetingRoom } from '@/hooks/useMeetingRoom';
import type { Meeting } from '@/hooks/meetingRoom/types';
import V2LoadState from '@/components/collaboration/V2LoadState';
import UnavailableFeature from '@/components/collaboration/UnavailableFeature';

function MeetingEditor({ meeting, saving, onSave }: {
  meeting: Meeting; saving: boolean; onSave: (title: string, minutes: string) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [title, setTitle] = useState(meeting.title);
  const [minutes, setMinutes] = useState(meeting.minutes ?? '');
  const [result, setResult] = useState<'saved' | 'failed' | null>(null);
  const finalized = meeting.status === 'FINALIZED';
  return <form onSubmit={async event => {
    event.preventDefault();
    setResult(await onSave(title, minutes) ? 'saved' : 'failed');
  }} className="space-y-3">
    <label className="block">{t('회의 제목')}<input required maxLength={2000} disabled={finalized || saving}
      value={title} onChange={event => setTitle(event.target.value)} className="block w-full border p-2" /></label>
    <label className="block">{t('회의록')}<textarea maxLength={2000} disabled={finalized || saving}
      value={minutes} onChange={event => setMinutes(event.target.value)} className="block w-full border p-2" rows={8} /></label>
    <button disabled={finalized || saving || !title.trim()}>{t('회의록 저장')}</button>
    {finalized && <p>{t('확정된 회의는 수정할 수 없습니다.')}</p>}
    {result && <p role={result === 'failed' ? 'alert' : 'status'}>{result === 'saved' ? t('저장되었습니다.') : t('저장에 실패했습니다.')}</p>}
  </form>;
}

export default function MeetingRoomContent({ meetingId }: { meetingId: string }) {
  const { t, lang } = useLanguage();
  const statusLabels = new Map([
    ["SCHEDULED", t("SCHEDULED")],
    ["IN_PROGRESS", t("IN_PROGRESS")],
    ["FINALIZED", t("FINALIZED")],
    ["CANCELLED", t("CANCELLED")],
  ]);
  const room = useMeetingRoom(meetingId);
  const [failed, setFailed] = useState(false);
  const meeting = room.meeting;
  return <main className="max-w-4xl mx-auto p-6 space-y-5">
    <Link href={'/' + lang + '/meetings'}>{t('회의 목록')}</Link>
    <V2LoadState loading={room.isLoading} error={room.error} retry={room.refetch} />
    {meeting && <>
      <h1>{meeting.title}</h1><p>{statusLabels.get(meeting.status) ?? t('상태 확인 필요')}</p>
      <MeetingEditor key={meeting.id + ':' + meeting.row_version} meeting={meeting} saving={room.saving} onSave={room.saveMinutes} />
      {meeting.status === 'SCHEDULED' && <button disabled={room.saving} onClick={async () => setFailed(!await room.startMeeting())}>{t('회의 시작')}</button>}
      <button disabled={room.saving || meeting.status !== 'IN_PROGRESS'} onClick={async () => setFailed(!await room.endMeeting())}>{t('회의 확정')}</button>
      {failed && <p role="alert">{t('회의 상태 변경에 실패했습니다.')}</p>}
    </>}
    <UnavailableFeature title={t("회의 채팅·이미지 스트리밍")} />
    <UnavailableFeature title={t("AI 회의 요약")} />
    <UnavailableFeature title={t("접속자 표시")} />
  </main>;
}
