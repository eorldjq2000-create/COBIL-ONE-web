import ExcelJS from 'exceljs';
import type {
  BooleanNumber,
  CellValueType,
  HorizontalAlign,
  ICellData,
  IColumnData,
  IStyleData,
  IWorkbookData,
  IWorksheetData,
  LocaleType,
  VerticalAlign,
} from '@univerjs/core';

const PX_PER_CHAR = 8;
const TRUE_NUM = 1 as BooleanNumber;
const T_STR = 1 as CellValueType;
const T_NUM = 2 as CellValueType;
const T_BOOL = 3 as CellValueType;

const H_UNIVER: Record<string, HorizontalAlign> = {
  left: 1 as HorizontalAlign, center: 2 as HorizontalAlign, centerContinuous: 2 as HorizontalAlign,
  right: 3 as HorizontalAlign, justify: 4 as HorizontalAlign, distributed: 6 as HorizontalAlign,
};
const H_EXCEL: Record<number, ExcelJS.Alignment['horizontal']> = {
  1: 'left', 2: 'center', 3: 'right', 4: 'justify', 5: 'justify', 6: 'distributed',
};
const V_UNIVER: Record<string, VerticalAlign> = {
  top: 1 as VerticalAlign, middle: 2 as VerticalAlign, bottom: 3 as VerticalAlign,
};
const V_EXCEL: Record<number, ExcelJS.Alignment['vertical']> = {
  1: 'top', 2: 'middle', 3: 'bottom',
};

function colorHex(value: string | null | undefined | void, toArgb: boolean): string | undefined {
  if (!value) return undefined;
  const c = value.replace(/^#/, '').trim().toUpperCase();
  if (toArgb) return c.length === 6 ? `FF${c}` : c.length === 8 ? c : undefined;
  return c.length === 8 ? `#${c.slice(2)}` : c.length === 6 ? `#${c}` : undefined;
}

function extractStyle(cell: ExcelJS.Cell): IStyleData | null {
  const s: IStyleData = {};
  const { font, fill, alignment, numFmt } = cell;
  if (font) {
    if (font.bold) s.bl = TRUE_NUM;
    if (font.italic) s.it = TRUE_NUM;
    if (typeof font.size === 'number') s.fs = font.size;
    if (font.name) s.ff = font.name;
    const fg = colorHex(font.color?.argb, false);
    if (fg) s.cl = { rgb: fg };
  }
  if (fill?.type === 'pattern') {
    const bg = colorHex(fill.fgColor?.argb, false);
    if (bg) s.bg = { rgb: bg };
  }
  if (alignment?.horizontal && H_UNIVER[alignment.horizontal] !== undefined) s.ht = H_UNIVER[alignment.horizontal];
  if (alignment?.vertical && V_UNIVER[alignment.vertical] !== undefined) s.vt = V_UNIVER[alignment.vertical];
  if (typeof numFmt === 'string' && numFmt && numFmt !== 'General') s.n = { pattern: numFmt };
  return Object.keys(s).length > 0 ? s : null;
}

function extractCell(cell: ExcelJS.Cell, styleId?: string): ICellData | null {
  const val = cell.value;
  if (val === null || val === undefined) return styleId ? { s: styleId } : null;
  const base: ICellData = styleId ? { s: styleId } : {};
  if (typeof val === 'object' && !(val instanceof Date)) {
    if ('formula' in val && typeof val.formula === 'string') {
      base.f = val.formula.startsWith('=') ? val.formula : `=${val.formula}`;
      if (typeof val.result === 'number' || typeof val.result === 'string' || typeof val.result === 'boolean') {
        base.v = val.result;
      }
      return base;
    }
    if ('richText' in val && Array.isArray(val.richText)) {
      return { ...base, v: val.richText.map((p) => p.text).join(''), t: T_STR };
    }
    if ('text' in val && typeof val.text === 'string') return { ...base, v: val.text, t: T_STR };
    if ('error' in val) return { ...base, v: val.error, t: T_STR };
  }
  if (val instanceof Date) return { ...base, v: val.toISOString(), t: T_STR };
  if (typeof val === 'number') return { ...base, v: val, t: T_NUM };
  if (typeof val === 'boolean') return { ...base, v: val, t: T_BOOL };
  return { ...base, v: String(val), t: T_STR };
}

export async function xlsxBufferToUniverSnapshot(
  input: Buffer | Uint8Array | ArrayBuffer,
  options?: { id?: string; name?: string }
): Promise<IWorkbookData> {
  const wb = new ExcelJS.Workbook();
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input instanceof ArrayBuffer ? new Uint8Array(input) : input);
  if (buf.byteLength > 0) await wb.xlsx.load(buf as unknown as Parameters<typeof wb.xlsx.load>[0]);
  if (wb.worksheets.length === 0) wb.addWorksheet('Sheet1');

  const styles: Record<string, IStyleData> = {};
  const styleIds = new Map<string, string>();
  let styleSeq = 0;
  const registerStyle = (style: IStyleData | null): string | undefined => {
    if (!style) return undefined;
    const key = JSON.stringify(style);
    const hit = styleIds.get(key);
    if (hit) return hit;
    const id = `s_${++styleSeq}`;
    styles[id] = style;
    styleIds.set(key, id);
    return id;
  };

  const sheetOrder: string[] = [];
  const sheets: Record<string, Partial<IWorksheetData>> = {};
  wb.worksheets.forEach((ws, idx) => {
    const sheetId = `sheet_${idx + 1}`;
    sheetOrder.push(sheetId);
    const cellData: Record<number, Record<number, ICellData>> = {};
    ws.eachRow({ includeEmpty: false }, (row, rNum) => {
      row.eachCell({ includeEmpty: false }, (cell, cNum) => {
        const parsed = extractCell(cell, registerStyle(extractStyle(cell)));
        if (parsed) (cellData[rNum - 1] ??= {})[cNum - 1] = parsed;
      });
    });
    const columnData: Record<number, Partial<IColumnData>> = {};
    (ws.columns ?? []).forEach((col, cIdx) => {
      if (typeof col?.width === 'number' && col.width > 0) columnData[cIdx] = { w: Math.round(col.width * PX_PER_CHAR) };
    });
    sheets[sheetId] = {
      id: sheetId, name: ws.name,
      rowCount: Math.max(ws.rowCount + 20, 100), columnCount: Math.max(ws.columnCount + 10, 26),
      cellData, columnData,
    };
  });

  return {
    id: options?.id ?? 'workbook-local', name: options?.name ?? 'Workbook',
    appVersion: '1.6.1', locale: 'koKR' as LocaleType, styles, sheetOrder, sheets,
  };
}

function applyStyle(cell: ExcelJS.Cell, style: IStyleData): void {
  const font: Partial<ExcelJS.Font> = {};
  if (style.bl === TRUE_NUM) font.bold = true;
  if (style.it === TRUE_NUM) font.italic = true;
  if (typeof style.fs === 'number') font.size = style.fs;
  if (style.ff) font.name = style.ff;
  const fg = colorHex(style.cl?.rgb, true);
  if (fg) font.color = { argb: fg };
  if (Object.keys(font).length > 0) cell.font = font;

  const bg = colorHex(style.bg?.rgb, true);
  if (bg) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };

  const align: Partial<ExcelJS.Alignment> = {};
  if (style.ht != null && H_EXCEL[style.ht]) align.horizontal = H_EXCEL[style.ht];
  if (style.vt != null && V_EXCEL[style.vt]) align.vertical = V_EXCEL[style.vt];
  if (Object.keys(align).length > 0) cell.alignment = align;
  if (style.n?.pattern) cell.numFmt = style.n.pattern;
}

export async function univerSnapshotToXlsxBuffer(snapshot: Partial<IWorkbookData>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const styles = snapshot.styles ?? {};
  const sheetsMap = snapshot.sheets ?? {};
  const order = snapshot.sheetOrder?.length ? snapshot.sheetOrder : Object.keys(sheetsMap);
  if (order.length === 0) wb.addWorksheet('Sheet1');

  for (const sheetId of order) {
    const sheet = sheetsMap[sheetId];
    if (!sheet) continue;
    const ws = wb.addWorksheet((sheet.name || sheetId).replace(/[[\]:*?/\\]/g, '_').slice(0, 31) || 'Sheet');
    const colEntries = Object.entries((sheet.columnData ?? {}) as Record<string, Partial<IColumnData>>);
    for (const [cKey, cInfo] of colEntries) {
      const c = Number(cKey);
      if (Number.isInteger(c) && c >= 0 && typeof cInfo?.w === 'number') {
        ws.getColumn(c + 1).width = Math.max(2, Math.round((cInfo.w / PX_PER_CHAR) * 100) / 100);
      }
    }
    const rowEntries = Object.entries((sheet.cellData ?? {}) as Record<string, Record<string, ICellData>>);
    for (const [rKey, rowMap] of rowEntries) {
      const r = Number(rKey);
      if (!Number.isInteger(r) || r < 0 || !rowMap) continue;
      for (const [cKey, cellData] of Object.entries(rowMap)) {
        const c = Number(cKey);
        if (!Number.isInteger(c) || c < 0 || !cellData) continue;
        const xlCell = ws.getCell(r + 1, c + 1);
        if (cellData.f) {
          const formula = cellData.f.startsWith('=') ? cellData.f.slice(1) : cellData.f;
          xlCell.value = cellData.v != null ? { formula, result: cellData.v } : { formula };
        } else if (cellData.v != null) {
          xlCell.value = cellData.v;
        }
        const resolved = typeof cellData.s === 'string' ? styles[cellData.s] : cellData.s;
        if (resolved) applyStyle(xlCell, resolved);
      }
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
