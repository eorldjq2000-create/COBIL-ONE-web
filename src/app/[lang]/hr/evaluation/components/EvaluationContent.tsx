'use client';

import { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useHrEvaluations } from '@/hooks/hr/useHrEvaluations';

export default function EvaluationContent() {
  const { t } = useLanguage();
  const hr = useHrEvaluations();
  const [id, setId] = useState('');
  const [achievement, setAchievement] = useState('');
  const [competency, setCompetency] = useState('');
  const [failed, setFailed] = useState(false);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!achievement.trim() || !competency.trim()) return;
    setFailed(false);
    try {
      await hr.saveEvaluation(id, { achievementScore: Number(achievement), competencyScore: Number(competency) });
      setId('');
    } catch { setFailed(true); }
  };
  return <main className="p-6 space-y-4">
    <h1>{t('인사 평가')}</h1>
    {(hr.error || failed) && <p role="alert">{t('평가 처리에 실패했습니다. 새로고침 후 다시 시도하세요.')}</p>}
    {hr.loading && <p role="status">{t('불러오는 중...')}</p>}
    <ul>{hr.items.map(item => <li key={item.id} className="p-3 border-b">
      <span>{hr.employees.find(employee => employee.id === item.employee_id)?.name ?? t('직원 정보 없음')}</span>
      {' · '}{hr.cycles.find(cycle => cycle.id === item.cycle_id)?.name ?? t('평가기간 정보 없음')}
      {' · '}{t('업적')}: {item.achievement_score ?? t('미평가')}
      {' · '}{t('역량')}: {item.competency_score ?? t('미평가')}
      {' · '}{t('등급')}: {item.grade ?? t('미확정')}
      <button type="button" disabled={item.status !== 'DRAFT' || hr.saving} className="min-h-[44px] px-3 border rounded"
        onClick={() => { setId(item.id); setAchievement(item.achievement_score ?? ''); setCompetency(item.competency_score ?? ''); }}>
        {t('평가 입력')}
      </button>
    </li>)}</ul>
    {id && <form onSubmit={save} className="grid gap-3 max-w-md">
      <label>{t('업적 점수')}<input required type="number" min="0" max="50" step="0.01"
        value={achievement} onChange={event => setAchievement(event.target.value)} /></label>
      <label>{t('역량 점수')}<input required type="number" min="0" max="50" step="0.01"
        value={competency} onChange={event => setCompetency(event.target.value)} /></label>
      <button disabled={hr.saving || !achievement.trim() || !competency.trim()} className="min-h-[44px] border rounded">{t('평가 반영')}</button>
    </form>}
  </main>;
}
