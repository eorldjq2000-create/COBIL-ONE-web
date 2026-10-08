import { GanttTask } from './ProductionGanttChart';
import { toKstDate, toKstDateString } from '@/lib/kst';

export { toKstDateString } from '@/lib/kst';

function parseDateToUtcMs(dateStr: string): number {
  const parts = dateStr.slice(0, 10).split('-').map(Number);
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

function addDaysToDateStr(dateStr: string, days: number): string {
  const ms = parseDateToUtcMs(dateStr) + days * 86400000;
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function diffDays(d2Str: string, d1Str: string): number {
  return Math.round((parseDateToUtcMs(d2Str) - parseDateToUtcMs(d1Str)) / 86400000);
}

function extractDateStr(val: any): string | null {
  if (!val) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
  }
  const d = toKstDate(val);
  return d ? toKstDateString(d) : null;
}

export function ordersToGanttTasks(
  orders: any[],
  todayKst: string,
  totalDays = 24,
  maxRows = 12
): GanttTask[] {
  if (!Array.isArray(orders) || orders.length === 0) {
    return [];
  }

  const windowStartStr = addDaysToDateStr(todayKst, -3);
  const windowEndStr = addDaysToDateStr(windowStartStr, totalDays - 1);

  const collected: Array<{ task: GanttTask; startDateStr: string }> = [];

  for (const order of orders) {
    if (!order) continue;

    const createdDate = toKstDate(order.created_at);
    let startDateStr = createdDate ? toKstDateString(createdDate) : null;
    const dueDateRaw = order.planned_date || order.due_date;
    const dueDateStr = extractDateStr(dueDateRaw);

    if (!startDateStr) {
      startDateStr = dueDateStr;
    }
    if (!startDateStr) {
      continue;
    }

    let endDateStr = dueDateStr || startDateStr;
    if (endDateStr < startDateStr) {
      endDateStr = startDateStr;
    }

    if (endDateStr < windowStartStr || startDateStr > windowEndStr) {
      continue;
    }

    const effectiveStartStr = startDateStr < windowStartStr ? windowStartStr : startDateStr;
    const effectiveEndStr = endDateStr > windowEndStr ? windowEndStr : endDateStr;

    const startDay = diffDays(effectiveStartStr, windowStartStr) + 1;
    const durationDays = Math.max(1, diffDays(effectiveEndStr, effectiveStartStr) + 1);

    const rawStatus = String(order.status || '').toUpperCase();
    let status: GanttTask['status'] = 'PENDING';
    if (rawStatus === 'COMPLETED') {
      status = 'COMPLETED';
    } else if (rawStatus === 'IN_PROGRESS') {
      status = 'IN_PROGRESS';
    } else {
      status = 'PENDING';
    }

    if (status !== 'COMPLETED' && endDateStr < todayKst) {
      status = 'DELAYED';
    }

    let progress = 0;
    if (status === 'COMPLETED') {
      progress = 100;
    } else {
      const goodQty = Number(order.good_qty ?? 0);
      const denom = Number(order.planned_qty ?? order.target_qty ?? order.quantity ?? 0);
      if (denom > 0 && !isNaN(goodQty)) {
        progress = Math.min(100, Math.max(0, Math.round((goodQty / denom) * 100)));
      } else {
        progress = 0;
      }
    }

    const id = String(order.id ?? order.order_number ?? '');
    const name = order.bom_name || order.item_name || '생산지시';
    const processCode = order.order_number || (id ? id.slice(0, 8) : '-');
    const assignedTo = order.created_by_name || '-';

    const task: GanttTask = {
      id,
      name,
      processCode,
      startDay,
      durationDays,
      progress,
      status,
      assignedTo,
    };

    collected.push({ task, startDateStr });
  }

  collected.sort((a, b) => {
    if (a.startDateStr !== b.startDateStr) {
      return a.startDateStr.localeCompare(b.startDateStr);
    }
    return a.task.id.localeCompare(b.task.id);
  });

  return collected.slice(0, maxRows).map(item => item.task);
}
