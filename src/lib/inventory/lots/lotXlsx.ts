import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { checkRateLimit } from '@/lib/rateLimit';
import { toKstDateString, toKstDateTimeString } from '@/lib/kst';

export function parseFormat(raw: string | null | undefined): 'json' | 'xlsx' | null {
  if (raw === null || raw === undefined) return 'json';
  if (raw === 'xlsx') return 'xlsx';
  return null;
}

export async function lotExportLimit(uid: string): Promise<NextResponse | null> {
  const result = await checkRateLimit(`lot-export:${uid}`, 5, 600);
  if (!result.success) {
    return NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429 });
  }
  return null;
}

export interface SheetDefinition {
  name: string;
  header: string[];
  rows: (string | number | null)[][];
}

export async function xlsxResponse(
  base: 'lot-list' | 'lot-trace' | 'lot-by-client' | 'lot-report',
  nowMs: number,
  sheets: SheetDefinition[]
): Promise<NextResponse> {
  const workbook = new ExcelJS.Workbook();
  for (const s of sheets) {
    const ws = workbook.addWorksheet(s.name);
    ws.addRow(s.header);
    for (const r of s.rows) {
      ws.addRow(r);
    }
  }

  const ymd = toKstDateString(new Date(nowMs)).replace(/-/g, '');
  const buffer = await workbook.xlsx.writeBuffer();

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${base}-${ymd}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}

const LOT_STATUS_LABELS: Record<string, string> = {
  OK: '정상',
  HELD: '보류',
  INSPECTION: '검사 대기',
  EXPIRED: '기한 지남',
};

export function listSheets(payload: any): SheetDefinition[] {
  const header = ['품목', '창고', 'LOT 번호', '소비기한', '잔량', '보류', '상태'];
  const rows: (string | number | null)[][] = [];
  const whName = payload?.warehouse?.name ?? payload?.warehouse?.id ?? '';
  const legacyLots = payload?.legacy_lots || [];

  for (const item of payload?.items || []) {
    const itemName = item?.item_name ?? '';
    for (const lot of item?.lots || []) {
      const st = LOT_STATUS_LABELS[lot?.status] || (lot?.status ?? '');
      const rem = typeof lot?.remaining === 'number' ? lot.remaining : 0;
      const hold = typeof lot?.hold_qty === 'number' ? lot.hold_qty : 0;
      rows.push([itemName, whName, lot?.lot_number ?? '', lot?.expiration_date ?? '', rem, hold, st]);
    }

    if ((item?.unassigned ?? 0) > 0) {
      const unassignedStatus = item?.is_food ? '식품·소비기한 미확인' : '미지정';
      rows.push([itemName, whName, '(LOT 미지정)', '', item.unassigned, '', unassignedStatus]);
    }

    const itemLegacy = legacyLots.filter((l: any) => l.item_id === item?.item_id);
    for (const leg of itemLegacy) {
      const qty = typeof leg.quantity === 'number' ? leg.quantity : '';
      rows.push([itemName, whName, leg.lot_number ?? '', leg.expiration_date ?? '', qty, '', '옛 LOT(잔량 미확인)']);
    }
  }

  if (payload?.next_cursor) {
    rows.push(['※ 이 파일은 품목 50개까지입니다(다음 페이지 있음)']);
  }

  return [{ name: '재고 LOT', header, rows }];
}

const TIMELINE_TYPE_LABELS: Record<string, string> = {
  IN: '입고',
  OUT: '출고',
  OUT_DIRECT: '직접 출고',
  RELEASE_OUT: '반출',
  RETRO_OUT: '사후 배정',
  AUTO_OUT: '자동 차감',
  ASSIGN: 'LOT 부여',
  MIGRATE: '이관',
  ADJUST: '조정',
  AUTO_OUT_FIX: '정정',
  RECONCILE: '대사',
};

export function traceSheets(payload: any): SheetDefinition[] {
  const historyRows: (string | number | null)[][] = [];
  for (const t of payload?.timeline || []) {
    const dt = t?.at_ms ? toKstDateTimeString(new Date(t.at_ms)) : (t?.kst_date ?? '');
    let kind = TIMELINE_TYPE_LABELS[t?.type] || (t?.type ?? '');
    if (t?.type === 'AUTO_OUT' && t?.unresolved === true) {
      kind = `${kind}(확인 전)`;
    }
    const dir = typeof t?.direction === 'number' ? t.direction : 0;
    const qty = typeof t?.qty === 'number' ? t.qty : 0;
    const finalQty = dir === 0 ? qty : dir * qty;
    historyRows.push([
      dt,
      kind,
      finalQty,
      t?.shipment_no ?? '',
      t?.client_name ?? '',
      t?.by_name ?? '',
      t?.reason ?? '',
    ]);
  }

  const clientRows: (string | number | null)[][] = [];
  for (const c of payload?.clients || []) {
    clientRows.push([c?.client_name ?? '', typeof c?.qty === 'number' ? c.qty : 0, c?.last_kst_date ?? '']);
  }

  const unassignedRows: (string | number | null)[][] = [];
  for (const u of payload?.possible_unassigned || []) {
    const dt = u?.at_ms ? toKstDateTimeString(new Date(u.at_ms)) : (u?.kst_date ?? '');
    const rem = typeof u?.open_qty === 'number' ? u.open_qty : (typeof u?.qty === 'number' ? u.qty : 0);
    unassignedRows.push([dt, u?.shipment_no ?? '', u?.item_name ?? '', u?.client_name ?? '', rem]);
  }

  return [
    {
      name: '이력',
      header: ['일시(KST)', '종류', '수량', '출하번호', '거래처', '담당', '비고'],
      rows: historyRows,
    },
    {
      name: '받은 거래처',
      header: ['거래처', '수량', '마지막 출하'],
      rows: clientRows,
    },
    {
      name: '미지정 출하 후보',
      header: ['일시(KST)', '출하번호', '품목', '거래처', '남은 수량'],
      rows: unassignedRows,
    },
  ];
}

export function byClientSheets(payload: any): SheetDefinition[] {
  const header = ['출하일', '출하번호', '품목', 'LOT 번호', '수량', '소비기한', '구분'];
  const rows: (string | number | null)[][] = [];

  for (const r of payload?.rows || []) {
    const qty = typeof r?.qty === 'number' ? r.qty : 0;
    rows.push([r?.kst_date ?? '', r?.shipment_no ?? '', r?.item_name ?? '', r?.lot_number ?? '', qty, r?.expiration_date ?? '', '출고']);
  }

  for (const u of payload?.unassigned || []) {
    const qty = typeof u?.qty === 'number' ? u.qty : 0;
    rows.push([u?.kst_date ?? '', u?.shipment_no ?? '', u?.item_name ?? '', '', qty, '', '미지정']);
  }

  return [{ name: '거래처 LOT', header, rows }];
}
