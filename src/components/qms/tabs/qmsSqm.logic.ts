export interface SqmSummary {
  gradeCounts: {
    A: number;
    B: number;
    C: number;
    D: number;
  };
  A: number;
  B: number;
  C: number;
  D: number;
  orderBlockCount: number;
  totalSuppliers: number;
}

export function gradeTone(grade: string): string {
  switch (grade) {
    case 'A':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800';
    case 'B':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800';
    case 'C':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800';
    case 'D':
      return 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-200 dark:border-rose-800';
    default:
      return 'bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700';
  }
}

export function summarize(
  suppliers: Array<{ qualityGrade?: string; orderBlockRecommended?: boolean }> = []
): SqmSummary {
  const gradeCounts = { A: 0, B: 0, C: 0, D: 0 };
  let orderBlockCount = 0;

  for (const s of suppliers || []) {
    if (s.qualityGrade === 'A') gradeCounts.A++;
    else if (s.qualityGrade === 'B') gradeCounts.B++;
    else if (s.qualityGrade === 'C') gradeCounts.C++;
    else if (s.qualityGrade === 'D') gradeCounts.D++;

    if (s.orderBlockRecommended) {
      orderBlockCount++;
    }
  }

  return {
    gradeCounts,
    A: gradeCounts.A,
    B: gradeCounts.B,
    C: gradeCounts.C,
    D: gradeCounts.D,
    orderBlockCount,
    totalSuppliers: suppliers ? suppliers.length : 0,
  };
}
