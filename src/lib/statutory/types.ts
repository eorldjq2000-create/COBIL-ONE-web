export type StatutoryKind =
  | 'nps'
  | 'nhis'
  | 'ei'
  | 'ica'
  | 'min_wage'
  | 'income_tax_table'
  | 'year_end';

export interface StatutoryVersionDoc<T = any> {
  effective_from: string; // YYYY-MM-DD
  payload: T;
  source_url?: string;
  published_by: string;
  published_at: string;
  sha256: string;
}

export interface NpsPayload {
  pensionRate: number;
  pensionCap: number;
  pensionFloor: number;
  employerRate?: number;
}

export interface NhisPayload {
  healthRate: number;
  longTermCareRate: number;
  employerHealthRate?: number;
  employerLtcRate?: number;
}

export interface EiPayload {
  workerRate: number;
  employerUnemploymentRate: number;
  employerStabilizationRate: number;
  employerTotalRate?: number;
}

export interface IcaPayload {
  defaultRate?: number | null;
  industryRates?: Record<string, number>;
}

export interface MinWagePayload {
  hourlyWage: number;
}

export interface IncomeTaxTablePayload {
  storageUrl?: string;
  base10mRow?: number[];
  tableRows?: [number, number, number[]][];
}

export interface StatutoryCacheEntry {
  data: any;
  cachedAt: number;
}
