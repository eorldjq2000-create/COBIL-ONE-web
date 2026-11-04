export function formatWon(amount?: number | null): string {
  const num = typeof amount === 'number' && !isNaN(amount) ? amount : 0;
  return `${new Intl.NumberFormat('ko-KR').format(num)} 원`;
}

export function formatSignedWon(amount?: number | null): string {
  const num = typeof amount === 'number' && !isNaN(amount) ? amount : 0;
  const prefix = num > 0 ? '+' : '';
  return `${prefix}${new Intl.NumberFormat('ko-KR').format(num)} 원`;
}

export function formatPercent(rate?: number | null): string {
  const num = typeof rate === 'number' && !isNaN(rate) ? rate : 0;
  return `${num}%`;
}

export function buildWireframeSummary(params: {
  project_code: string;
  project_name: string;
  budget: number;
  budget_execution_rate: number;
  profit: number;
}): string {
  const { project_code, project_name, budget, budget_execution_rate, profit } = params;
  return `${project_code} ${project_name} · 예산 ${formatWon(budget)} · 투입 ${formatPercent(budget_execution_rate)} · 손익 ${formatSignedWon(profit)}`;
}
