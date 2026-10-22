import type { SheetDefinition } from './lotXlsx';

function sanitizeFormula(val: unknown): unknown {
  if (typeof val === 'string' && val.length > 0) {
    const first = val[0];
    if (first === '=' || first === '+' || first === '@') {
      return `'${val}`;
    }
  }
  return val;
}

export function reportSheets(payload: any): SheetDefinition[] {
  const ratioPercent = typeof payload?.ratio === 'number'
    ? Number((payload.ratio * 100).toFixed(2))
    : 0;

  const prevRatioPercent = typeof payload?.prev_month_ratio === 'number'
    ? Number((payload.prev_month_ratio * 100).toFixed(2))
    : 0;

  const summaryRows: (string | number | null)[][] = [
    ['월', payload?.month ?? ''],
    ['지정 출고 수량', payload?.assigned_qty ?? 0],
    ['미지정 출고 수량', payload?.unassigned_qty ?? 0],
    ['미지정 비율(%)', ratioPercent],
    ['미해결 미지정', payload?.unresolved_qty ?? 0],
    ['사후 배정', payload?.retro_qty ?? 0],
    ['추적 불가 종결', payload?.unknown_closed_qty ?? 0],
    ['자동 차감 수량', payload?.auto_out_qty ?? 0],
    ['자동 차감 미확인', payload?.auto_out_unconfirmed ?? 0],
    ['전월 미지정 비율(%)', prevRatioPercent],
  ];

  const itemRows: (string | number | null)[][] = [];
  for (const item of payload?.by_item || []) {
    const rawName = item?.item_name ?? item?.item_id ?? '';
    const safeName = sanitizeFormula(rawName) as string;
    itemRows.push([
      safeName,
      item?.unassigned_qty ?? 0,
      item?.unresolved_qty ?? 0,
      item?.count ?? 0,
    ]);
  }

  const userRows: (string | number | null)[][] = [];
  for (const user of payload?.by_user || []) {
    const rawName = user?.user_name ?? user?.user_id ?? '';
    const safeName = sanitizeFormula(rawName) as string;
    userRows.push([
      safeName,
      user?.unassigned_qty ?? 0,
      user?.count ?? 0,
    ]);
  }

  return [
    {
      name: '요약',
      header: ['항목', '값'],
      rows: summaryRows,
    },
    {
      name: '품목별',
      header: ['품목명', '미지정 수량', '미해결 수량', '건수'],
      rows: itemRows,
    },
    {
      name: '담당자별',
      header: ['담당자', '미지정 수량', '건수'],
      rows: userRows,
    },
  ];
}
