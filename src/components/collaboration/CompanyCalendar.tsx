'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCompanyEvents } from '@/hooks/useCompanyEvents';
import V2LoadState from './V2LoadState';
import MeetingsPanel from './MeetingsPanel';

export default function CompanyCalendar() {
  const { t } = useLanguage();
  const calendar = useCompanyEvents();
  const [title, setTitle] = useState('');
  const [starts, setStarts] = useState('');
  const [ends, setEnds] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(false);
    const success = await calendar.saveEvent({
      eventId: editing, title, startDate: starts, endDate: ends, description: '', color: '',
    });
    if (success) { setTitle(''); setEditing(null); setSaved(true); }
  };
  return <section className="rounded-xl border p-4 space-y-4">
    <h2>{t('전사 공개 일정')}</h2>
    <V2LoadState loading={calendar.loadingEvents} error={calendar.error} retry={calendar.refetch} />
    <form onSubmit={submit} className="flex flex-wrap gap-3">
      <label>{t('일정 제목')}<input required maxLength={2000} value={title} onChange={event => setTitle(event.target.value)} className="border p-2" /></label>
      <label>{t('시작일')}<input required type="date" value={starts} onChange={event => setStarts(event.target.value)} className="border p-2" /></label>
      <label>{t('종료일')}<input required type="date" min={starts} value={ends} onChange={event => setEnds(event.target.value)} className="border p-2" /></label>
      <button disabled={calendar.saving || calendar.loadingEvents || Boolean(calendar.error)}>{editing ? t('일정 수정') : t('일정 등록')}</button>
      {editing && <button type="button" onClick={() => { setEditing(null); setTitle(''); }}>{t('수정 취소')}</button>}
    </form>
    {saved && <p role="status">{t('일정이 저장되었습니다.')}</p>}
    <p>{t('상세 내용·색상·화상회의 자동 연결은 준비 중입니다.')}</p>
    <ul className="space-y-3">{calendar.events.map(event => {
      const row = calendar.rows.find(item => item.id === event.id);
      return <li key={event.id} className="border rounded p-3">
        <strong>{event.title}</strong> <span>{event.date} ~ {event.end_date}</span>
        <button type="button" disabled={calendar.saving || row?.status !== 'TENTATIVE'} onClick={() => {
          setEditing(event.id); setTitle(event.title); setStarts(event.date); setEnds(event.end_date ?? event.date);
        }}>{t('수정')}</button>
        <button type="button" disabled={calendar.saving} onClick={() => void calendar.deleteEvent(event.id)}>{t('일정 삭제')}</button>
      </li>;
    })}</ul>
    <MeetingsPanel />
  </section>;
}
