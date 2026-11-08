'use client';

import { z } from 'zod';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { cycleSchema, employeeSchema, row, useHrRows } from './useHrRows';

const score = z.string().regex(/^-?\d+(\.\d+)?$/).nullable();
export const evaluationSchema = z.object({
  ...row, cycle_id: z.uuid(), employee_id: z.uuid(), evaluator_id: z.uuid(), status: z.string(),
  achievement_score: score, competency_score: score, evaluator_type: z.string().nullable(),
  self_score: score, manager_score: score, executive_score: score,
  weighted_total_score: score, grade: z.string().nullable(), mbo_status: z.string().nullable(),
});
export type EvaluationItem = z.infer<typeof evaluationSchema>;
export type EvaluatorType = 'PEER' | 'MANAGER' | 'SELF' | 'EXECUTIVE';
export interface SaveEvaluationInput { achievementScore: number; competencyScore: number }
const inputSchema = z.object({ achievementScore: z.number().finite().min(0).max(50),
  competencyScore: z.number().finite().min(0).max(50) }).strict();

export function useHrEvaluations() {
  const query = useHrRows('evaluations', evaluationSchema);
  const employees = useHrRows('employees', employeeSchema);
  const cycles = useHrRows('evaluation-cycles', cycleSchema);
  const mutation = useV2Mutation('evaluations', query.context);
  const saveEvaluation = async (id: string, input: SaveEvaluationInput) => {
    const data = inputSchema.parse(input);
    const item = query.data?.find(item => item.id === id);
    if (!item || item.status !== 'DRAFT' || !query.context.enabled) throw new Error('수정 가능한 평가를 선택하세요.');
    await mutation.mutate({ achievement_score: String(data.achievementScore),
      competency_score: String(data.competencyScore), row_version: item.row_version }, { id, method: 'PATCH' });
    await query.refetch();
  };
  return { items: query.data ?? [], employees: employees.data ?? [], cycles: cycles.data ?? [],
    loading: query.loading || employees.loading || cycles.loading, saving: mutation.loading,
    error: query.error || employees.error || cycles.error, refetch: query.refetch, saveEvaluation };
}
