import { normalizeSalesOrder } from '@/lib/sales/salesAggregation';
import { toKstDateString } from '@/lib/kst';

export type AgingBucketKey = 'CURRENT' | '1_30' | '31_60' | '61_90' | 'OVER_90' | 'UNKNOWN';

export interface AgingBucketItem {
  key: AgingBucketKey;
  label: string;
  period: string;
  amount: number;
  allowanceRate: number;
  allowanceAmount: number;
}

export interface ArAgingOrderItem {
  orderId: string;
  clientName: string;
  originalAmount: number;
  remainingBalance: number;
  dueDate: string | null;
  overdueDays: number | null;
  bucketKey: AgingBucketKey;
}

export interface ArAgingResult {
  buckets: AgingBucketItem[];
  orders: ArAgingOrderItem[];
  totalAr: number;
  targetAllowance: number;
}

function extractDateString(val: any): string | null {
  if (!val) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    // ISO 시각 문자열(T 포함)은 toKstDateString으로 KST 날짜 변환
    if (trimmed.includes('T')) {
      const d = new Date(trimmed);
      return !isNaN(d.getTime()) ? toKstDateString(d) : null;
    }
    // YYYY-MM-DD로 시작하는 문자열은 그대로 10자리 추출
    if (trimmed.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
    const d = new Date(trimmed);
    return !isNaN(d.getTime()) ? toKstDateString(d) : null;
  }
  if (val && typeof val.toDate === 'function') {
    try {
      const d = val.toDate();
      return d instanceof Date && !isNaN(d.getTime()) ? toKstDateString(d) : null;
    } catch {}
  }
  if (val && typeof val.seconds === 'number') {
    const d = new Date(val.seconds * 1000);
    return !isNaN(d.getTime()) ? toKstDateString(d) : null;
  }
  if (val instanceof Date && !isNaN(val.getTime())) {
    return toKstDateString(val);
  }
  return null;
}

export function computeArAging(orders: any[] = [], collections: any[] = [], todayKstInput?: string): ArAgingResult {
  const todayKst = todayKstInput || toKstDateString();

  // 1. 거래처별 수금 합계 집계
  const collectionsByClient: Record<string, number> = {};
  for (const c of collections) {
    const rawClient = c?.client_name ?? c?.client;
    const clientName = typeof rawClient === 'string' && rawClient.trim().length > 0 ? rawClient.trim() : '기타';
    const amount = Number(c?.amount ?? c?.total_amount ?? 0);
    if (Number.isFinite(amount) && amount > 0) collectionsByClient[clientName] = (collectionsByClient[clientName] || 0) + amount;
  }

  // 2. 주문 정규화 및 거래처별 분류 (유효하지 않거나 제외 상태 주문 제거)
  interface OrderMeta { orderId: string; clientName: string; amount: number; dueDateStr: string | null; idx: number; }
  const clientOrdersMap: Record<string, OrderMeta[]> = {};

  orders.forEach((order, index) => {
    const norm = normalizeSalesOrder(order);
    if (!norm.isEligible || norm.amount <= 0) return;
    const dueDateStr = extractDateString(order?.due_date) || extractDateString(order?.delivery_date) ||
      extractDateString(order?.order_date) || extractDateString(order?.date) || extractDateString(order?.created_at);
    const orderId = String(order?.id || order?._id || `order_${index}`);
    if (!clientOrdersMap[norm.clientName]) clientOrdersMap[norm.clientName] = [];
    clientOrdersMap[norm.clientName].push({ orderId, clientName: norm.clientName, amount: norm.amount, dueDateStr, idx: index });
  });

  // 3. 거래처별 선입선출(FIFO) 차감: 오래된 만기부터 소진
  const uncollectedOrders: ArAgingOrderItem[] = [];
  for (const [clientName, clientOrders] of Object.entries(clientOrdersMap)) {
    clientOrders.sort((a, b) => {
      if (a.dueDateStr && b.dueDateStr) return a.dueDateStr !== b.dueDateStr ? a.dueDateStr.localeCompare(b.dueDateStr) : a.idx - b.idx;
      if (a.dueDateStr && !b.dueDateStr) return -1;
      if (!a.dueDateStr && b.dueDateStr) return 1;
      return a.idx - b.idx;
    });

    let remainingCollection = collectionsByClient[clientName] || 0;
    for (const item of clientOrders) {
      let balance = item.amount;
      if (remainingCollection > 0) {
        if (remainingCollection >= balance) { remainingCollection -= balance; balance = 0; }
        else { balance -= remainingCollection; remainingCollection = 0; }
      }

      if (balance > 0) {
        let overdueDays: number | null = null;
        let bucketKey: AgingBucketKey = 'UNKNOWN';
        if (item.dueDateStr) {
          const todayDate = new Date(`${todayKst}T00:00:00Z`);
          const dueDate = new Date(`${item.dueDateStr}T00:00:00Z`);
          overdueDays = Math.round((todayDate.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
          if (overdueDays <= 0) bucketKey = 'CURRENT';
          else if (overdueDays <= 30) bucketKey = '1_30';
          else if (overdueDays <= 60) bucketKey = '31_60';
          else if (overdueDays <= 90) bucketKey = '61_90';
          else bucketKey = 'OVER_90';
        }
        uncollectedOrders.push({
          orderId: item.orderId,
          clientName: item.clientName,
          originalAmount: item.amount,
          remainingBalance: balance,
          dueDate: item.dueDateStr,
          overdueDays,
          bucketKey,
        });
      }
    }
  }

  // 4. 구간별 집계 (6개 구간)
  const buckets: AgingBucketItem[] = [
    { key: 'CURRENT', label: '기한 내', period: '정상 (기한 내)', amount: 0, allowanceRate: 0.01, allowanceAmount: 0 },
    { key: '1_30', label: '1~30일', period: '1~30일 연체', amount: 0, allowanceRate: 0.05, allowanceAmount: 0 },
    { key: '31_60', label: '31~60일', period: '31~60일 연체', amount: 0, allowanceRate: 0.20, allowanceAmount: 0 },
    { key: '61_90', label: '61~90일', period: '61~90일 연체', amount: 0, allowanceRate: 0.50, allowanceAmount: 0 },
    { key: 'OVER_90', label: '90일 초과', period: '90일 초과 (악성)', amount: 0, allowanceRate: 1.00, allowanceAmount: 0 },
    { key: 'UNKNOWN', label: '만기 미상', period: '만기 미상', amount: 0, allowanceRate: 0.05, allowanceAmount: 0 },
  ];
  const bMap = Object.fromEntries(buckets.map(b => [b.key, b]));
  for (const ord of uncollectedOrders) bMap[ord.bucketKey].amount += ord.remainingBalance;

  let rawTotalAllowance = 0;
  let totalAr = 0;
  for (const b of buckets) {
    b.allowanceAmount = Math.round(b.amount * b.allowanceRate);
    rawTotalAllowance += b.amount * b.allowanceRate;
    totalAr += b.amount;
  }

  return { buckets, orders: uncollectedOrders, totalAr, targetAllowance: Math.round(rawTotalAllowance) };
}
