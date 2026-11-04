import type { StatutoryKind, StatutoryPreviewItem } from './types';

const SAMPLE_SALARIES = [2500000, 3000000, 4000000, 7000000, 10000000];

// 2026 기본 번들 요율 상수
const BASE_NPS = { rate: 0.0475, cap: 6370000, floor: 400000 };
const BASE_NHIS = { healthRate: 0.03595, ltcRate: 0.1314 };
const BASE_EI = { workerRate: 0.009 };

function calcItemDeductions(salary: number, rates: {
  npsRate: number;
  npsCap: number;
  npsFloor: number;
  healthRate: number;
  ltcRate: number;
  eiRate: number;
}) {
  const pSalary = Math.min(rates.npsCap, Math.max(rates.npsFloor, salary));
  const pension = Math.floor(Number((pSalary * rates.npsRate).toFixed(6)) / 10) * 10;
  const health = Math.floor(Number((salary * rates.healthRate).toFixed(6)) / 10) * 10;
  const ltc = Math.floor(Number((health * rates.ltcRate).toFixed(6)) / 10) * 10;
  const ei = Math.floor(Number((salary * rates.eiRate).toFixed(6)) / 10) * 10;

  // 단순화된 과세 급여 근로소득세 추정 (1인 기본)
  let incomeTax = 0;
  if (salary <= 3000000) incomeTax = Math.floor((salary * 0.024) / 10) * 10;
  else if (salary <= 5000000) incomeTax = Math.floor((salary * 0.045) / 10) * 10;
  else incomeTax = Math.floor((salary * 0.08) / 10) * 10;

  const localTax = Math.floor((incomeTax * 0.1) / 10) * 10;
  const total = pension + health + ltc + ei + incomeTax + localTax;

  return {
    total,
    pension,
    health,
    ltc,
    ei,
    incomeTax,
    localTax,
  };
}

export function generateStatutoryPreview(
  kind: StatutoryKind,
  newPayload: any
): StatutoryPreviewItem[] {
  const currentRates = {
    npsRate: BASE_NPS.rate,
    npsCap: BASE_NPS.cap,
    npsFloor: BASE_NPS.floor,
    healthRate: BASE_NHIS.healthRate,
    ltcRate: BASE_NHIS.ltcRate,
    eiRate: BASE_EI.workerRate,
  };

  const proposedRates = { ...currentRates };

  if (kind === 'nps' && newPayload) {
    if (typeof newPayload.pensionRate === 'number') proposedRates.npsRate = newPayload.pensionRate;
    if (typeof newPayload.pensionCap === 'number') proposedRates.npsCap = newPayload.pensionCap;
    if (typeof newPayload.pensionFloor === 'number') proposedRates.npsFloor = newPayload.pensionFloor;
  } else if (kind === 'nhis' && newPayload) {
    if (typeof newPayload.healthRate === 'number') proposedRates.healthRate = newPayload.healthRate;
    if (typeof newPayload.longTermCareRate === 'number') proposedRates.ltcRate = newPayload.longTermCareRate;
  } else if (kind === 'ei' && newPayload) {
    if (typeof newPayload.workerRate === 'number') proposedRates.eiRate = newPayload.workerRate;
  }

  return SAMPLE_SALARIES.map((salary) => {
    const cur = calcItemDeductions(salary, currentRates);
    const prop = calcItemDeductions(salary, proposedRates);

    return {
      salary,
      currentDeduction: cur.total,
      proposedDeduction: prop.total,
      diff: prop.total - cur.total,
      breakdown: {
        nationalPension: { current: cur.pension, proposed: prop.pension, diff: prop.pension - cur.pension },
        healthInsurance: { current: cur.health, proposed: prop.health, diff: prop.health - cur.health },
        longTermCare: { current: cur.ltc, proposed: prop.ltc, diff: prop.ltc - cur.ltc },
        employmentInsurance: { current: cur.ei, proposed: prop.ei, diff: prop.ei - cur.ei },
        incomeTax: { current: cur.incomeTax, proposed: prop.incomeTax, diff: prop.incomeTax - cur.incomeTax },
        localTax: { current: cur.localTax, proposed: prop.localTax, diff: prop.localTax - cur.localTax },
      },
    };
  });
}
