'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import type { PartyRow, ProjectRow } from './projectV2Types';

interface Props {
  projects: ProjectRow[]; parties: PartyRow[]; loading: boolean; statusFilter: string; searchQuery: string;
  onSelectProject: (id: string) => void; onChangeStatusFilter: (status: string) => void;
  onChangeSearchQuery: (search: string) => void; onOpenCreateModal: () => void;
}
export default function ProjectList(props: Props) {
  const { t } = useLanguage();
  return <section className="space-y-4">
    <label>{t('프로젝트 검색')}<input value={props.searchQuery} onChange={event => props.onChangeSearchQuery(event.target.value)} className="border p-2" /></label>
    <label>{t('프로젝트 상태')}<select value={props.statusFilter} onChange={event => props.onChangeStatusFilter(event.target.value)} className="border p-2">
      {['ALL', 'PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'].map(status => <option key={status} value={status}>{t(status)}</option>)}
    </select></label>
    <button onClick={props.onOpenCreateModal}>{t('새 프로젝트')}</button>
    {!props.loading && props.projects.length === 0 && <p>{t('등록된 프로젝트가 없습니다.')}</p>}
    <ul className="space-y-2">{props.projects.map(project => <li key={project.id} className="rounded-xl border p-4">
      <button onClick={() => props.onSelectProject(project.id)}>{project.project_code} · {project.name}</button>
      <p>{project.party_id ? props.parties.find(party => party.id === project.party_id)?.legal_name ?? t('이름 확인 필요') : t('거래처 미지정')}</p>
      <p>{project.starts_on} ~ {project.ends_on ?? t('종료일 미지정')} · {t(project.status)}</p>
    </li>)}</ul>
  </section>;
}
