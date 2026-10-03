import { getAqlSampleSize } from './aqlSamplingTable';
import type {
  QmsSpec,
  QmsJudgeResult,
  QmsItemSummary,
} from './qmsSpecTypes';

export class QmsJudgeError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, status = 400, details?: Record<string, unknown>) {
    super(message);
    this.name = 'QmsJudgeError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function judgeBySpec(
  spec: QmsSpec,
  samples: Array<Record<string, unknown>>,
  lotSize: number
): QmsJudgeResult {
  if (
    typeof lotSize !== 'number' ||
    !Number.isInteger(lotSize) ||
    lotSize < 1 ||
    !Number.isFinite(lotSize)
  ) {
    throw new QmsJudgeError('INVALID_INPUT', '로트 크기는 1 이상의 정수여야 합니다.', 400);
  }

  const aqlLevel = spec.aql_level || 'II';
  const aqlVal = spec.aql_value || 2.5;
  const aqlRes = getAqlSampleSize(lotSize, aqlLevel, aqlVal);
  const recommended = lotSize === 1 ? 1 : aqlRes.sampleSize;

  if (recommended > 500) {
    throw new QmsJudgeError('SAMPLE_TOO_LARGE', '시료 크기가 500개를 초과할 수 없습니다.', 400);
  }

  if (!Array.isArray(samples) || samples.length !== recommended) {
    throw new QmsJudgeError(
      'SAMPLE_SIZE_MISMATCH',
      `시료 수가 일치하지 않습니다. (요청: ${samples?.length ?? 0}, 권장: ${recommended})`,
      400,
      { expected: recommended, actual: samples?.length ?? 0 }
    );
  }

  const validItemKeys = new Set(spec.items.map((it) => String(it.item_no)));
  const itemNgCounts = new Map<number, number>();
  const itemValues = new Map<number, number[]>();

  spec.items.forEach((it) => {
    itemNgCounts.set(it.item_no, 0);
    if (it.type === 'NUMERIC') {
      itemValues.set(it.item_no, []);
    }
  });

  let defectiveSampleCount = 0;

  for (let rowIndex = 0; rowIndex < samples.length; rowIndex++) {
    const row = samples[rowIndex];
    if (!row || typeof row !== 'object') {
      throw new QmsJudgeError(
        'INVALID_MEASUREMENT',
        `시료 ${rowIndex + 1}행 데이터가 올바르지 않습니다.`,
        400,
        { row: rowIndex + 1 }
      );
    }

    const rowKeys = Object.keys(row);
    for (const key of rowKeys) {
      if (!validItemKeys.has(key)) {
        throw new QmsJudgeError(
          'INVALID_MEASUREMENT',
          `시료 ${rowIndex + 1}행에 정의되지 않은 항목(#${key})이 포함되어 있습니다.`,
          400,
          { row: rowIndex + 1, item_no: key }
        );
      }
    }

    let isRowDefective = false;

    for (const specItem of spec.items) {
      const key = String(specItem.item_no);
      if (!(key in row)) {
        throw new QmsJudgeError(
          'INVALID_MEASUREMENT',
          `시료 ${rowIndex + 1}행의 #${specItem.item_no}(${specItem.name}) 측정값이 누락되었습니다.`,
          400,
          { row: rowIndex + 1, item_no: specItem.item_no }
        );
      }

      const val = row[key];

      if (specItem.type === 'NUMERIC') {
        if (typeof val !== 'number' || !Number.isFinite(val)) {
          throw new QmsJudgeError(
            'INVALID_MEASUREMENT',
            `시료 ${rowIndex + 1}행의 #${specItem.item_no} 수치 측정값이 올바르지 않습니다.`,
            400,
            { row: rowIndex + 1, item_no: specItem.item_no }
          );
        }

        itemValues.get(specItem.item_no)?.push(val);

        let itemNg = false;
        if (typeof specItem.lower === 'number' && val < specItem.lower) {
          itemNg = true;
        }
        if (typeof specItem.upper === 'number' && val > specItem.upper) {
          itemNg = true;
        }

        if (itemNg) {
          itemNgCounts.set(specItem.item_no, (itemNgCounts.get(specItem.item_no) || 0) + 1);
          isRowDefective = true;
        }
      } else if (specItem.type === 'PASS_FAIL') {
        if (val !== 'OK' && val !== 'NG') {
          throw new QmsJudgeError(
            'INVALID_MEASUREMENT',
            `시료 ${rowIndex + 1}행의 #${specItem.item_no} 합/부 판정은 'OK' 또는 'NG'여야 합니다.`,
            400,
            { row: rowIndex + 1, item_no: specItem.item_no }
          );
        }

        if (val === 'NG') {
          itemNgCounts.set(specItem.item_no, (itemNgCounts.get(specItem.item_no) || 0) + 1);
          isRowDefective = true;
        }
      }
    }

    if (isRowDefective) {
      defectiveSampleCount++;
    }
  }

  const itemSummary: QmsItemSummary[] = spec.items.map((specItem) => {
    const ng = itemNgCounts.get(specItem.item_no) || 0;
    const vals = itemValues.get(specItem.item_no) || [];
    let min: number | null = null;
    let max: number | null = null;
    let mean: number | null = null;

    if (specItem.type === 'NUMERIC' && vals.length > 0) {
      min = Math.min(...vals);
      max = Math.max(...vals);
      const sum = vals.reduce((acc, curr) => acc + curr, 0);
      mean = Math.round((sum / vals.length) * 1000) / 1000;
    }

    return {
      item_no: specItem.item_no,
      name: specItem.name,
      unit: (specItem.unit ? specItem.unit : null) as any,
      lower: (typeof specItem.lower === 'number' ? specItem.lower : null) as any,
      upper: (typeof specItem.upper === 'number' ? specItem.upper : null) as any,
      n: recommended,
      ng,
      min, max, mean,
      judgment: ng === 0 ? 'PASS' : 'FAIL',
    };
  });

  const criticalFailed = spec.items.some((it) => it.critical && (itemNgCounts.get(it.item_no) || 0) > 0);
  const judgment: 'PASS' | 'FAIL' = (criticalFailed || defectiveSampleCount > aqlRes.acceptNumber) ? 'FAIL' : 'PASS';

  return {
    defect_count: defectiveSampleCount,
    item_summary: itemSummary,
    judgment,
    effective_judgment: judgment,
    status: judgment === 'FAIL' ? 'NCR_TRIGGERED' : 'COMPLETED',
    recommended_sample_size: recommended,
    accept_number: aqlRes.acceptNumber,
    reject_number: aqlRes.rejectNumber,
    code_letter: aqlRes.codeLetter,
  };
}
