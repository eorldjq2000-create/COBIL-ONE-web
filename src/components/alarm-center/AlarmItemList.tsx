'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { formatKstDateTime } from '@/lib/kst';
import { useAlarmCenter } from './useAlarmCenter';
import { useV2List } from '@/hooks/v2/useV2List';
import { useCollaborationV2 } from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';

export interface Alarm {
  id: string; type: string; message: string; tx_id?: string; item_id?: string;
  is_read: boolean; created_at: string; raw_dlq?: Record<string, unknown> | null;
}
interface Props {
  alarms: Alarm[]; onReadAlarm: (alarm: Alarm) => void; onDismissAlarm: (event: React.MouseEvent, alarm: Alarm) => void;
}
interface SystemNoticeRow {
  id: string; title: string; body: string; severity: string; starts_at: string; ends_at: string | null; status: string;
}
export default function AlarmItemList(_props: Props) {
  const { t } = useLanguage();
  const state = useAlarmCenter();
  const scope = useCollaborationV2();
  const notices = useV2List<SystemNoticeRow>('system-notices', { limit: 200, filters: { status: 'ACTIVE' } },
    { ...scope.context, enabled: scope.ready && state.hasPermission });
  const now = new Date().toISOString();
  const activeNotices = (notices.data ?? []).filter(row => row.starts_at <= now && (!row.ends_at || row.ends_at > now));
  return <section className="space-y-3">
    <V2LoadState loading={state.loading} error={state.error || notices.error} retry={state.refetch} />
    {state.actionError && <p role="alert">{t('일부 알림을 처리하지 못했습니다. 다시 시도하세요.')}</p>}
    <button disabled={state.saving || !state.notifications.some(row => !row.is_read)} onClick={() => void state.readAll()}>{t('모두 읽음')}</button>
    <ul className="space-y-3">{state.hasPermission && state.notifications.map(row => <li key={row.id} className="border rounded p-3">
      <button disabled={state.saving} onClick={() => void state.readOne(row.id)}>
        <strong>{row.title}</strong><p>{row.body}</p><time>{formatKstDateTime(row.occurred_at, 'locale')}</time>
      </button>
      <button disabled={state.saving} onClick={() => void state.dismiss(row.id)} aria-label={t('알람 지우기')}>{t('알람 지우기')}</button>
    </li>)}</ul>
    {activeNotices.map(row => <article key={row.id} className="border rounded p-3"><strong>{row.title}</strong><p>{row.body}</p><span>{t(row.severity)}</span></article>)}
    <p>{t('재고 경보·동기화 실패 내역은 준비 중입니다.')}</p>
  </section>;
}
