'use client';

import { useState } from 'react';
import { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { cycleSchema, employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
import { evaluationSchema } from '@/hooks/hr/useHrEvaluations';
import HrPending from '@/components/hr/HrPending';

const stages = {
  SELF_PENDING: { score: 'self_score', next: 'MANAGER_PENDING', label: '자가평가 제출' },
  MANAGER_PENDING: { score: 'manager_score', next: 'EXECUTIVE_PENDING', label: '부서장평가 제출' },
  EXECUTIVE_PENDING: { score: 'executive_score', next: 'COMPLETED', label: '임원 점수 제출' },
} as const;
const scoreSchema = z.string().regex(/^\d{1,3}(\.\d{1,2})?$/).refine(value => Number(value) <= 100);

export default function MboContent() {
  const { t } = useLanguage();
  const messageLabels = new Map([
    ["자가평가 제출", t("자가평가 제출")],
    ["부서장평가 제출", t("부서장평가 제출")],
    ["임원 점수 제출", t("임원 점수 제출")],
  ]);
  const query = useHrRows('evaluations', evaluationSchema);
  const employees = useHrRows('employees', employeeSchema);
  const cycles = useHrRows('evaluation-cycles', cycleSchema);
  const mutation = useV2Mutation('evaluations', query.context);
  const [scores, setScores] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const submit = async (id: string) => {
    setFailed(false);
    try {
      const item = query.data?.find(item => item.id === id);
      if (!item || item.status !== 'DRAFT' || !query.context.enabled) throw new Error('평가를 선택하세요.');
      const stage = stages[item.mbo_status as keyof typeof stages];
      if (!stage) throw new Error('제출할 평가 단계가 없습니다.');
      const value = scoreSchema.parse(scores[id]);
      await mutation.mutate({ [stage.score]: value, mbo_status: stage.next, row_version: item.row_version },
        { id, method: 'PATCH' });
      await query.refetch();
    } catch { setFailed(true); }
  };
  return <main className="p-6 space-y-4">
    <h1>{t('MBO 3단계 평가')}</h1>
    <HrPending title={t("평가 코멘트·자동 등급 산출")} />
    {(query.error || employees.error || cycles.error || failed) &&
      <p role="alert">{t('평가 처리에 실패했습니다. 새로고침 후 다시 시도하세요.')}</p>}
    {query.loading && <p role="status">{t('불러오는 중...')}</p>}
    <ul>{query.data?.filter(item => item.mbo_status !== null).map(item => {
      const stage = stages[item.mbo_status as keyof typeof stages];
      return <li key={item.id} className="p-3 space-y-2 border-b">
        <p>{employees.data?.find(employee => employee.id === item.employee_id)?.name ?? t('직원 정보 없음')}
          {' · '}{cycles.data?.find(cycle => cycle.id === item.cycle_id)?.name ?? t('평가기간 정보 없음')}
          {' · '}{item.mbo_status}</p>
        <p>{t('자가')}: {item.self_score ?? '—'} · {t('부서장')}: {item.manager_score ?? '—'} · {t('임원')}: {item.executive_score ?? '—'}</p>
        <p>{t('가중 점수')}: {item.weighted_total_score ?? t('미확정')} · {t('등급')}: {item.grade ?? t('미확정')}</p>
        {stage && <form onSubmit={event => { event.preventDefault(); void submit(item.id); }}>
          <label>{t('점수 (0~100)')}<input required type="number" min="0" max="100" step="0.01"
            value={scores[item.id] ?? ''} onChange={event => setScores(previous => ({ ...previous, [item.id]: event.target.value }))} /></label>
          <button disabled={mutation.loading || item.status !== 'DRAFT' || !scores[item.id]?.trim()} className="min-h-[44px] px-3 border rounded">{messageLabels.get(stage.label) ?? t('처리 중 오류가 발생했습니다')}</button>
        </form>}
      </li>;
    })}</ul>
  </main>;
}
