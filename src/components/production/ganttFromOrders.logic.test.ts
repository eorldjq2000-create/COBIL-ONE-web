import { describe, it, expect } from 'vitest';
import { ordersToGanttTasks } from './ganttFromOrders.logic';

describe('ordersToGanttTasks', () => {
  const TODAY = '2026-10-09'; // 창 = 10-06 ~ 10-29 (24일)

  it('created_at Timestamp 모양 ({ toDate: () => Date })과 문자열 둘 다 처리', () => {
    const orders = [
      {
        id: 'ord-ts',
        created_at: { toDate: () => new Date('2026-10-09T00:00:00Z') },
        planned_date: '2026-10-11',
      },
      {
        id: 'ord-str',
        created_at: '2026-10-10',
        planned_date: '2026-10-12',
      },
    ];
    const tasks = ordersToGanttTasks(orders, TODAY);
    expect(tasks).toHaveLength(2);
    expect(tasks[0].id).toBe('ord-ts');
    expect(tasks[0].startDay).toBe(4); // 10-06이 1일차이므로 10-09는 4일차
    expect(tasks[0].durationDays).toBe(3); // 10-09 ~ 10-11 = 3일
    expect(tasks[1].id).toBe('ord-str');
    expect(tasks[1].startDay).toBe(5); // 10-10은 5일차
    expect(tasks[1].durationDays).toBe(3); // 10-10 ~ 10-12 = 3일
  });

  it('목표일 없음 → 하루짜리', () => {
    const orders = [
      {
        id: 'ord-single-day',
        created_at: '2026-10-10',
      },
    ];
    const tasks = ordersToGanttTasks(orders, TODAY);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].startDay).toBe(5);
    expect(tasks[0].durationDays).toBe(1);
  });

  it('창 앞에서 시작해 걸치는 지시는 startDay 1 로 잘림', () => {
    const orders = [
      {
        id: 'ord-clipped-front',
        created_at: '2026-10-01',
        planned_date: '2026-10-10',
      },
    ];
    const tasks = ordersToGanttTasks(orders, TODAY);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].startDay).toBe(1);
    expect(tasks[0].durationDays).toBe(5); // 10-06 ~ 10-10 = 5일
  });

  it('창 밖 지시 제외', () => {
    const orders = [
      {
        id: 'ord-before-window',
        created_at: '2026-09-20',
        planned_date: '2026-10-05',
      },
      {
        id: 'ord-after-window',
        created_at: '2026-10-30',
        planned_date: '2026-11-05',
      },
      {
        id: 'ord-inside-window',
        created_at: '2026-10-15',
        planned_date: '2026-10-16',
      },
    ];
    const tasks = ordersToGanttTasks(orders, TODAY);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].id).toBe('ord-inside-window');
  });

  it('지난 목표일 미완료 → DELAYED', () => {
    const orders = [
      {
        id: 'ord-delayed',
        created_at: '2026-10-06',
        planned_date: '2026-10-08',
        status: 'IN_PROGRESS',
      },
    ];
    const tasks = ordersToGanttTasks(orders, TODAY);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].status).toBe('DELAYED');
  });

  it('완료 → 100', () => {
    const orders = [
      {
        id: 'ord-completed',
        created_at: '2026-10-06',
        planned_date: '2026-10-08',
        status: 'COMPLETED',
        good_qty: 0,
        planned_qty: 100,
      },
    ];
    const tasks = ordersToGanttTasks(orders, TODAY);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].status).toBe('COMPLETED');
    expect(tasks[0].progress).toBe(100);
  });

  it('양품 30·계획 120 → 25', () => {
    const orders = [
      {
        id: 'ord-progress-calc',
        created_at: '2026-10-09',
        planned_date: '2026-10-15',
        status: 'IN_PROGRESS',
        good_qty: 30,
        planned_qty: 120,
      },
    ];
    const tasks = ordersToGanttTasks(orders, TODAY);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].progress).toBe(25);
  });

  it('분모 0 → 0', () => {
    const orders = [
      {
        id: 'ord-zero-denom',
        created_at: '2026-10-09',
        planned_date: '2026-10-15',
        status: 'IN_PROGRESS',
        good_qty: 10,
        planned_qty: 0,
      },
    ];
    const tasks = ordersToGanttTasks(orders, TODAY);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].progress).toBe(0);
  });

  it('created_at·목표일 둘 다 없음 제외', () => {
    const orders = [
      {
        id: 'ord-missing-dates',
        status: 'IN_PROGRESS',
      },
    ];
    const tasks = ordersToGanttTasks(orders, TODAY);
    expect(tasks).toHaveLength(0);
  });

  it('13개 → 12개', () => {
    const orders = Array.from({ length: 13 }, (_, i) => ({
      id: `ord-${String(i + 1).padStart(2, '0')}`,
      created_at: '2026-10-09',
      planned_date: '2026-10-15',
    }));
    const tasks = ordersToGanttTasks(orders, TODAY, 24, 12);
    expect(tasks).toHaveLength(12);
    expect(tasks[0].id).toBe('ord-01');
    expect(tasks[11].id).toBe('ord-12');
  });

  it('한국 시간 경계: created_at 2026-10-08T15:30:00Z (한국 10-09 00:30) → 10-09 기준 startDay 4', () => {
    const orders = [
      {
        id: 'ord-kst-boundary',
        created_at: '2026-10-08T15:30:00Z',
        planned_date: '2026-10-10',
      },
    ];
    const tasks = ordersToGanttTasks(orders, TODAY);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].startDay).toBe(4);
    expect(tasks[0].durationDays).toBe(2);
  });
});
