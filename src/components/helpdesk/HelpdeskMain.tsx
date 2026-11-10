'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import CollaborationV2Provider, { useCollaborationV2 } from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import HelpdeskIntakeModal from './HelpdeskIntakeModal';
import HelpdeskDetailModal from './HelpdeskDetailModal';
import type { HelpdeskTicketRow, HelpdeskFaqRow, TicketCreate } from './helpdeskV2Types';

function HelpdeskContent() {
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
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const list = useV2List<HelpdeskTicketRow>('helpdesk-tickets',
    { limit: 200, filters: { status: status === '' ? undefined : status } }, { ...scope.context, enabled: scope.ready });
  const faqs = useV2List<HelpdeskFaqRow>('helpdesk-faqs', { limit: 200 }, { ...scope.context, enabled: scope.ready });
  const write = useV2Mutation('helpdesk-tickets', scope.context);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [intake, setIntake] = useState(false);
  const refresh = async () => { await Promise.all([list.refetch(), faqs.refetch()]); };
  const realtimeError = useV2Realtime(scope.ready ? scope.context.companyId : null, ['helpdesk_ticket', 'helpdesk_faq'], refresh);
  const selected = list.data?.find(row => row.id === selectedId) ?? null;
  const create = async (input: TicketCreate, idempotencyKey?: string) => {
    if (!scope.ready) throw new Error('MISSING_SCOPE');
    await write.mutate(input, { headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined });
    await list.refetch();
  };
  const filtered = (list.data ?? []).filter(row => row.subject.toLowerCase().includes(search.trim().toLowerCase()));
  return <main className="max-w-6xl mx-auto p-6 space-y-4">
    <h1 className="text-xl font-bold">{t('사내 헬프데스크')}</h1>
    <V2LoadState loading={list.loading} error={list.error || faqs.error || realtimeError} retry={refresh} />
    <p>{t('조회된 티켓')}: {(list.data ?? []).length}</p>
    <div className="flex gap-3">
      <label>{t('티켓 검색')}<input value={search} onChange={event => setSearch(event.target.value)} className="border p-2" /></label>
      <label>{t('티켓 상태')}<select value={status} onChange={event => { setStatus(event.target.value); setSelectedId(null); }} className="border p-2">
        <option value="">{t('전체')}</option>
        {['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map(value => <option key={value} value={value}>{statusLabels.get(value) ?? t('상태 확인 필요')}</option>)}
      </select></label>
      <button onClick={() => setIntake(true)}>{t('새 티켓')}</button>
    </div>
    <ul className="space-y-2">{filtered.map(row => <li key={row.id} className="border rounded p-3">
      <button onClick={() => setSelectedId(row.id)}>{row.ticket_no} · {row.subject}</button> <span>{statusLabels.get(row.status) ?? t('상태 확인 필요')} · {t(row.priority)}</span>
    </li>)}</ul>
    <section><h2>{t('자주 묻는 질문')}</h2>{(faqs.data ?? []).map(faq =>
      <details key={faq.id}><summary>{faq.question}</summary><p>{faq.answer}</p></details>)}</section>
    <p>{t('분류·담당자 배정·비용 정산·만족도 평가는 준비 중입니다.')}</p>
    <HelpdeskIntakeModal isOpen={intake} onClose={() => setIntake(false)} onSubmit={create} />
    <HelpdeskDetailModal key={selectedId} ticket={selected} isOpen={Boolean(selected)} onClose={() => setSelectedId(null)} onChanged={list.refetch} />
  </main>;
}
export default function HelpdeskMain() {
  return <CollaborationV2Provider><HelpdeskContent /></CollaborationV2Provider>;
}
