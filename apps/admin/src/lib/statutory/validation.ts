import { z } from 'zod';
import type { StatutoryKind } from './types';

export const StatutoryKindEnum = z.enum([
  'nps',
  'nhis',
  'ei',
  'ica',
  'min_wage',
  'income_tax_table',
  'year_end',
]);

const NpsPayloadSchema = z.object({
  pensionRate: z.number().min(0).max(0.2),
  pensionCap: z.number().positive(),
  pensionFloor: z.number().positive(),
  employerRate: z.number().min(0).max(0.2).optional(),
}).refine((data) => data.pensionCap > data.pensionFloor, {
  message: '국민연금 상한액은 하한액보다 커야 합니다.',
});

const NhisPayloadSchema = z.object({
  healthRate: z.number().min(0).max(0.2),
  longTermCareRate: z.number().min(0).max(0.5),
  employerHealthRate: z.number().min(0).max(0.2).optional(),
  employerLtcRate: z.number().min(0).max(0.5).optional(),
});

const EiPayloadSchema = z.object({
  workerRate: z.number().min(0).max(0.2),
  employerUnemploymentRate: z.number().min(0).max(0.2),
  employerStabilizationRate: z.number().min(0).max(0.2),
  employerTotalRate: z.number().min(0).max(0.2).optional(),
});

const IcaPayloadSchema = z.object({
  defaultRate: z.number().min(0).max(0.2).nullable().optional(),
  industryRates: z.record(z.string(), z.number()).optional(),
});

const MinWagePayloadSchema = z.object({
  hourlyWage: z.number().min(1000).max(500000),
});

const IncomeTaxTablePayloadSchema = z.object({
  storageUrl: z.string().optional(),
  base10mRow: z.array(z.number()).optional(),
  tableRows: z
    .array(z.tuple([z.number(), z.number(), z.array(z.number())]))
    .optional(),
}).refine(
  (data) => {
    if (!data.tableRows || data.tableRows.length === 0) return true;
    for (let i = 1; i < data.tableRows.length; i++) {
      if (data.tableRows[i][0] < data.tableRows[i - 1][0]) {
        return false;
      }
    }
    return true;
  },
  { message: '간이세액표 구간은 단조 증가해야 합니다.' }
);

const YearEndPayloadSchema = z.object({
  brackets: z.array(
    z.object({
      min: z.number(),
      max: z.number().nullable(),
      rate: z.number().min(0).max(1),
      progressiveDeduction: z.number(),
    })
  ).min(1),
  personalDeductionPerHead: z.number().positive(),
  standardTaxCredit: z.number().min(0),
  localTaxRate: z.number().min(0).max(0.5),
});

export const StatutoryDraftSchema = z.object({
  kind: StatutoryKindEnum,
  effective_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, {
    message: '적용 시작일은 YYYY-MM-DD 형식이어야 합니다.',
  }),
  source_url: z.string().max(500).optional(),
  payload: z.any(),
});

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  data?: {
    kind: StatutoryKind;
    effective_from: string;
    source_url?: string;
    payload: any;
  };
}

export function validateStatutoryDraft(body: unknown): ValidationResult {
  const baseResult = StatutoryDraftSchema.safeParse(body);
  if (!baseResult.success) {
    const errors = baseResult.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    return { valid: false, errors };
  }

  const { kind, payload } = baseResult.data;
  let payloadResult: { success: boolean; data?: any; error?: any };

  switch (kind) {
    case 'nps':
      payloadResult = NpsPayloadSchema.safeParse(payload);
      break;
    case 'nhis':
      payloadResult = NhisPayloadSchema.safeParse(payload);
      break;
    case 'ei':
      payloadResult = EiPayloadSchema.safeParse(payload);
      break;
    case 'ica':
      payloadResult = IcaPayloadSchema.safeParse(payload);
      break;
    case 'min_wage':
      payloadResult = MinWagePayloadSchema.safeParse(payload);
      break;
    case 'income_tax_table':
      payloadResult = IncomeTaxTablePayloadSchema.safeParse(payload);
      break;
    case 'year_end':
      payloadResult = YearEndPayloadSchema.safeParse(payload);
      break;
    default:
      return { valid: false, errors: ['지원되지 않는 요율 구분입니다.'] };
  }

  if (!payloadResult.success) {
    const errors = payloadResult.error.issues.map((i) => `payload.${i.path.join('.')}: ${i.message}`);
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    data: {
      kind,
      effective_from: baseResult.data.effective_from,
      source_url: baseResult.data.source_url,
      payload: payloadResult.data,
    },
  };
}
