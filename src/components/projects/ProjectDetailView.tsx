'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import type { ProjectRow, ProjectTaskRow, PartyRow } from './projectV2Types';
import { projectTransitions } from './projectV2Types';
import ProjectTaskForm from './ProjectTaskForm';
import UnavailableFeature from '@/components/collaboration/UnavailableFeature';

interface Props {
  project: ProjectRow; tasks: ProjectTaskRow[]; parties: PartyRow[]; loading: boolean;
  onBack: () => void; onOpenStatusModal: () => void; onTaskCreated: () => Promise<unknown>;
}
export default function ProjectDetailView({ project, tasks, parties, loading, onBack, onOpenStatusModal, onTaskCreated }: Props) {
  const { t } = useLanguage();
  return <section className="space-y-4">
    <button onClick={onBack}>{t('목록으로')}</button>
    <h2>{project.project_code} · {project.name}</h2>
    <p>{project.party_id ? parties.find(party => party.id === project.party_id)?.legal_name ?? t('이름 확인 필요') : t('거래처 미지정')}</p>
    <p>{project.starts_on} ~ {project.ends_on ?? t('종료일 미지정')}</p>
    <button disabled={!projectTransitions[project.status]?.length} onClick={onOpenStatusModal}>{t('프로젝트 상태 변경')}</button>
    <h3>{t('프로젝트 업무')}</h3>
    {loading && <p role="status">{t('불러오는 중...')}</p>}
    <ul>{tasks.map(task => <li key={task.id}>{task.title} · {task.due_date ?? t('마감일 미지정')}
      {task.planned_minutes !== null && <> · {task.planned_minutes}{t('분')}</>}
    </li>)}</ul>
    <ProjectTaskForm projectId={project.id} onCreated={onTaskCreated} />
    <UnavailableFeature title={t("예산·손익·마일스톤·변경 이력")} />
  </section>;
}
