import { HttpError } from '@/server/http/errors';

export interface SpecItem {
  id?: string;
  sequence_no: number;
  characteristic: string;
  lower_limit: number | string | null;
  upper_limit: number | string | null;
}

export interface SamplingPlan {
  sample_size: number;
  accept_number?: number;
}

export interface ItemSummary {
  sequence_no: number;
  characteristic: string;
  n: number;
  ng: number;
  min: number | null;
  max: number | null;
  mean: number | null;
}

export interface ItemResult {
  spec_item_id?: string;
  sequence_no: number;
  measured_value: number | null;
  text_value: string;
  passed: boolean;
}

export interface InspectionJudgment {
  status: 'PASSED' | 'FAILED';
  defect_count: number;
  sample_size: number;
  accept_number: number;
  item_summary: ItemSummary[];
  item_results: ItemResult[];
}

export function judgeInspection(
  items: SpecItem[],
  samplingPlan: unknown,
  samples: Array<Record<string, unknown>>
): InspectionJudgment {
  if (!items || items.length === 0) {
    throw new HttpError(409, 'SPEC_HAS_NO_ITEMS', '기준서에 검사 항목이 없습니다');
  }

  const plan = (samplingPlan ?? {}) as Partial<SamplingPlan>;
  const sampleSize = plan.sample_size;
  if (typeof sampleSize !== 'number' || !Number.isInteger(sampleSize) || sampleSize <= 0) {
    throw new HttpError(409, 'SPEC_SAMPLING_PLAN_INVALID', '기준서 시료 수가 유효하지 않습니다');
  }

  const acceptNumber = plan.accept_number ?? 0;
  if (typeof acceptNumber !== 'number' || !Number.isInteger(acceptNumber) || acceptNumber < 0) {
    throw new HttpError(409, 'SPEC_SAMPLING_PLAN_INVALID', '기준서 합격 판정 수가 유효하지 않습니다');
  }

  if (!Array.isArray(samples) || samples.length !== sampleSize) {
    throw new HttpError(400, 'SAMPLE_SIZE_MISMATCH', '시료 수가 기준서와 일치하지 않습니다');
  }

  const expectedKeys = new Set(items.map((it) => String(it.sequence_no)));
  const itemMap = new Map(items.map((it) => [String(it.sequence_no), it]));

  const itemNgCounts = new Map<string, number>();
  const itemValues = new Map<string, number[]>();
  const itemOkCounts = new Map<string, number>();

  for (const it of items) {
    const key = String(it.sequence_no);
    itemNgCounts.set(key, 0);
    itemValues.set(key, []);
    itemOkCounts.set(key, 0);
  }

  let defectCount = 0;

  for (const sample of samples) {
    if (!sample || typeof sample !== 'object') {
      throw new HttpError(400, 'INVALID_MEASUREMENT', '시료 데이터가 유효한 객체가 아닙니다');
    }

    const sampleKeys = Object.keys(sample);
    if (sampleKeys.length !== expectedKeys.size) {
      throw new HttpError(400, 'INVALID_MEASUREMENT', '시료 항목 수가 기준서와 일치하지 않습니다');
    }

    let isSampleDefective = false;

    for (const key of expectedKeys) {
      if (!Object.prototype.hasOwnProperty.call(sample, key)) {
        throw new HttpError(400, 'INVALID_MEASUREMENT', `누락된 시료 항목 키: ${key}`);
      }

      const it = itemMap.get(key)!;
      const val = sample[key];
      const isNumeric = it.lower_limit != null || it.upper_limit != null;

      let itemNg = false;

      if (isNumeric) {
        if (typeof val !== 'number' || !Number.isFinite(val)) {
          throw new HttpError(400, 'INVALID_MEASUREMENT', `수치 항목(${it.characteristic})의 값이 유한한 숫자가 아닙니다`);
        }
        itemValues.get(key)!.push(val);

        const lower = it.lower_limit != null ? Number(it.lower_limit) : null;
        const upper = it.upper_limit != null ? Number(it.upper_limit) : null;

        if (lower != null && val < lower) itemNg = true;
        if (upper != null && val > upper) itemNg = true;
      } else {
        if (val !== 'OK' && val !== 'NG') {
          throw new HttpError(400, 'INVALID_MEASUREMENT', `합부 항목(${it.characteristic})의 값은 'OK' 또는 'NG'여야 합니다`);
        }
        if (val === 'NG') itemNg = true;
      }

      if (itemNg) {
        itemNgCounts.set(key, itemNgCounts.get(key)! + 1);
        isSampleDefective = true;
      } else {
        itemOkCounts.set(key, itemOkCounts.get(key)! + 1);
      }
    }

    if (isSampleDefective) {
      defectCount++;
    }
  }

  const status: 'PASSED' | 'FAILED' = defectCount > acceptNumber ? 'FAILED' : 'PASSED';

  const item_summary: ItemSummary[] = [];
  const item_results: ItemResult[] = [];

  for (const it of items) {
    const key = String(it.sequence_no);
    const n = sampleSize;
    const ng = itemNgCounts.get(key)!;
    const ok = itemOkCounts.get(key)!;
    const isNumeric = it.lower_limit != null || it.upper_limit != null;

    let min: number | null = null;
    let max: number | null = null;
    let mean: number | null = null;

    if (isNumeric) {
      const vals = itemValues.get(key)!;
      min = Math.min(...vals);
      max = Math.max(...vals);
      const sum = vals.reduce((acc, curr) => acc + curr, 0);
      mean = Number((sum / n).toFixed(6));
    }

    item_summary.push({
      sequence_no: it.sequence_no,
      characteristic: it.characteristic,
      n,
      ng,
      min,
      max,
      mean,
    });

    item_results.push({
      spec_item_id: it.id,
      sequence_no: it.sequence_no,
      measured_value: mean,
      text_value: `OK ${ok}/NG ${ng}`,
      passed: ng === 0,
    });
  }

  return {
    status,
    defect_count: defectCount,
    sample_size: sampleSize,
    accept_number: acceptNumber,
    item_summary,
    item_results,
  };
}
