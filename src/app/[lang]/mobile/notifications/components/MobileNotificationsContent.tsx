'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import CollaborationV2Provider from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';
import { useNotificationInbox } from '@/components/alarm-center/useNotificationInbox';
import { formatKstDateTime } from '@/lib/kst';

function NotificationsContent() {
  const { t } = useLanguage();
  const router = useRouter();
  const inbox = useNotificationInbox();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const visible = unreadOnly ? inbox.notifications.filter(row => !row.is_read) : inbox.notifications;
  return <main className="max-w-3xl mx-auto p-5 space-y-4">
    <header className="flex gap-4 items-center">
      <button onClick={() => router.back()}>{t('뒤로')}</button><h1>{t('알림 센터')}</h1>
      <button disabled={inbox.saving || !inbox.notifications.some(row => !row.is_read)} onClick={() => void inbox.readAll()}>{t('모두 읽음')}</button>
    </header>
    <V2LoadState loading={inbox.loading} error={inbox.error} retry={inbox.refetch} />
    {inbox.actionError && <p role="alert">{t('일부 알림을 처리하지 못했습니다. 다시 시도하세요.')}</p>}
    <label><input type="checkbox" checked={unreadOnly} onChange={event => setUnreadOnly(event.target.checked)} />{t('읽지 않음')}</label>
    <ul className="space-y-3">{visible.map(row => <li key={row.id} className="border rounded-xl p-4">
      <button disabled={inbox.saving} onClick={() => void inbox.readOne(row.id)} className="w-full text-left">
        <strong>{row.title}</strong><p>{row.body}</p>
        <time>{formatKstDateTime(row.occurred_at, 'locale')}</time><span>{row.is_read ? t('읽음') : t('읽지 않음')}</span>
      </button>
    </li>)}</ul>
    {!inbox.loading && !inbox.error && visible.length === 0 && <p>{t('새로운 알림이 없습니다')}</p>}
    <p>{t('알림 상세 화면 이동은 준비 중입니다.')}</p>
  </main>;
}
export default function MobileNotificationsContent() {
  return <CollaborationV2Provider><NotificationsContent /></CollaborationV2Provider>;
}
