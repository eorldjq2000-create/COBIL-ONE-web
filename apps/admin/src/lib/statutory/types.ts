export type StatutoryKind =
  | 'nps'
  | 'nhis'
  | 'ei'
  | 'ica'
  | 'min_wage'
  | 'income_tax_table'
  | 'year_end';

export interface StatutoryVersionDoc<T = any> {
  effective_from: string;
  payload: T;
  source_url?: string;
  published_by: string;
  published_at: string;
  sha256: string;
}

export interface StatutoryPreviewItem {
  salary: number;
  currentDeduction: number;
  proposedDeduction: number;
  diff: number;
  breakdown: {
    nationalPension: { current: number; proposed: number; diff: number };
    healthInsurance: { current: number; proposed: number; diff: number };
    longTermCare: { current: number; proposed: number; diff: number };
    employmentInsurance: { current: number; proposed: number; diff: number };
    incomeTax: { current: number; proposed: number; diff: number };
    localTax: { current: number; proposed: number; diff: number };
  };
}
