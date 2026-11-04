import { SampleRequest } from './types';
import { isSampleOverdue } from './deadline';

export interface SampleSummaryMetrics {
  totalCount: number;
  requestedCount: number;
  shippedCount: number;
  returnedCount: number;
  closedCount: number;
  acceptedCount: number;
  rejectedCount: number;
  overdueCount: number;
  acceptanceRate: number;
  totalCost: number;
}

export function calculateSampleTotalCost(items: Array<{ qty: number; unit_cost?: number }>): number {
  if (!Array.isArray(items)) return 0;
  return items.reduce((sum, item) => {
    const qty = Math.max(0, Number(item.qty) || 0);
    const unitCost = Math.max(0, Number(item.unit_cost) || 0);
    return sum + qty * unitCost;
  }, 0);
}

export function summarizeSampleMetrics(
  samples: SampleRequest[],
  refDate: Date = new Date()
): SampleSummaryMetrics {
  if (!Array.isArray(samples)) {
    return {
      totalCount: 0,
      requestedCount: 0,
      shippedCount: 0,
      returnedCount: 0,
      closedCount: 0,
      acceptedCount: 0,
      rejectedCount: 0,
      overdueCount: 0,
      acceptanceRate: 0,
      totalCost: 0,
    };
  }

  let requestedCount = 0;
  let shippedCount = 0;
  let returnedCount = 0;
  let closedCount = 0;
  let acceptedCount = 0;
  let rejectedCount = 0;
  let overdueCount = 0;
  let totalCost = 0;

  for (const s of samples) {
    if (s.status === 'REQUESTED') requestedCount++;
    else if (s.status === 'SHIPPED') {
      shippedCount++;
      if (s.due_date && isSampleOverdue(s.due_date, refDate)) {
        overdueCount++;
      }
    } else if (s.status === 'RETURNED') returnedCount++;
    else if (s.status === 'CLOSED') closedCount++;

    if (s.result === 'ACCEPTED') acceptedCount++;
    else if (s.result === 'REJECTED') rejectedCount++;

    totalCost += Number(s.total_cost) || calculateSampleTotalCost(s.items || []);
  }

  const finishedDecisions = acceptedCount + rejectedCount;
  const acceptanceRate = finishedDecisions > 0 ? Math.round((acceptedCount / finishedDecisions) * 100) : 0;

  return {
    totalCount: samples.length,
    requestedCount,
    shippedCount,
    returnedCount,
    closedCount,
    acceptedCount,
    rejectedCount,
    overdueCount,
    acceptanceRate,
    totalCost,
  };
}
