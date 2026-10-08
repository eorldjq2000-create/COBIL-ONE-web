import { formatKstDateTime } from '@/lib/kst';
import type { ViewKey } from '@/utils/permissions/viewPermissions';

export type ExportEntity = 'items' | 'clients' | 'sales-orders' | 'purchase-orders' | 'journal-entries';

export interface ExportColumn {
  key: string;
  header: string;
  fallbackKeys?: string[];
  isDate?: boolean;
}

export interface ExportSpec {
  collection: string;
  viewKey: ViewKey;
  columns: ExportColumn[];
}

export const EXPORT_SPECS: Record<ExportEntity, ExportSpec> = {
  items: {
    collection: 'Items',
    viewKey: 'canViewWarehouse',
    columns: [
      { key: 'list_name', header: '목록', fallbackKeys: ['name', 'title'] },
      { key: 'sku_code', header: '품목코드' },
      { key: 'item_name', header: '품목명' },
      { key: 'spec', header: '규격' },
      { key: 'unit', header: '단위' },
      { key: 'quantity', header: '재고수량' },
      { key: 'safety_stock', header: '안전재고' },
      { key: 'price', header: '단가' },
      { key: 'status', header: '상태' },
      { key: 'location', header: '보관위치' },
      { key: 'item_type', header: '품목구분' },
      { key: 'expiration_date', header: '유효기간' },
      { key: 'created_at', header: '등록일시', isDate: true },
    ],
  },
  clients: {
    collection: 'Clients',
    viewKey: 'canViewSales',
    columns: [
      { key: 'client_name', header: '거래처명' },
      { key: 'business_number', header: '사업자등록번호', fallbackKeys: ['biz_no'] },
      { key: 'contact', header: '담당자연락처' },
      { key: 'email', header: '이메일' },
      { key: 'credit_limit', header: '신용여신한도' },
      { key: 'created_at', header: '등록일시', isDate: true },
    ],
  },
  'sales-orders': {
    collection: 'SalesOrders',
    viewKey: 'canViewSales',
    columns: [
      { key: 'order_number', header: '수주번호' },
      { key: 'client_name', header: '거래처명' },
      { key: 'status', header: '상태' },
      { key: 'delivery_date', header: '납기일자' },
      { key: 'supply_amount', header: '공급가액' },
      { key: 'vat', header: '부가세액' },
      { key: 'total_amount', header: '합계금액' },
      { key: 'memo', header: '메모' },
      { key: 'created_at', header: '등록일시', isDate: true },
    ],
  },
  'purchase-orders': {
    collection: 'PurchaseOrders',
    viewKey: 'canViewWarehouse',
    columns: [
      { key: 'po_number', header: '발주번호' },
      { key: 'supplier_name', header: '공급사명', fallbackKeys: ['vendor_name'] },
      { key: 'expected_date', header: '납기요청일', fallbackKeys: ['request_date'] },
      { key: 'total_amount', header: '발주총액' },
      { key: 'status', header: '상태' },
      { key: 'created_at', header: '등록일시', isDate: true },
    ],
  },
  'journal-entries': {
    collection: 'JournalEntries',
    viewKey: 'canViewFinance',
    columns: [
      { key: 'date', header: '전표일자' },
      { key: 'type', header: '구분' },
      { key: 'description', header: '적요' },
      { key: 'total_amount', header: '총금액' },
      { key: 'supply_amount', header: '공급가액' },
      { key: 'tax_amount', header: '세액' },
      { key: 'status', header: '상태' },
      { key: 'client_name', header: '거래처명' },
      { key: 'project_name', header: '프로젝트명' },
      { key: 'category', header: '카테고리' },
      { key: 'created_at', header: '등록일시', isDate: true },
    ],
  },
};

export const SENSITIVE_KEY_REGEX = /(?:password|secret|account_number|account_no|resident_id|rrn|card_number|token|salt|uid_list)/i;

function extractValue(col: ExportColumn, data: Record<string, unknown>): string | number | null {
  if (col.key.startsWith('_') || SENSITIVE_KEY_REGEX.test(col.key)) {
    return null;
  }

  let val: unknown = data[col.key];
  if ((val === undefined || val === null || val === '') && col.fallbackKeys) {
    for (const fb of col.fallbackKeys) {
      if (!fb.startsWith('_') && !SENSITIVE_KEY_REGEX.test(fb)) {
        const candidate = data[fb];
        if (candidate !== undefined && candidate !== null && candidate !== '') {
          val = candidate;
          break;
        }
      }
    }
  }

  if (val === undefined || val === null) {
    return null;
  }

  if (col.isDate || val instanceof Date || (typeof val === 'object' && ('toDate' in (val as any) || 'seconds' in (val as any)))) {
    const formatted = formatKstDateTime(val as any);
    return formatted || null;
  }

  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }

  if (typeof val === 'boolean') {
    return val ? 'Y' : 'N';
  }

  return String(val);
}

export function toRows(
  entity: ExportEntity,
  docs: { id: string; data: Record<string, unknown> }[]
): (string | number | null)[][] {
  const spec = EXPORT_SPECS[entity];
  if (!spec) return [];

  const headers = spec.columns.map((c) => c.header);
  const rows: (string | number | null)[][] = [headers];

  for (const doc of docs) {
    const data = doc.data || {};
    const row = spec.columns.map((col) => extractValue(col, data));
    rows.push(row);
  }

  return rows;
}

export function toCsv(rows: (string | number | null)[][]): string {
  const bom = '\uFEFF';
  const csvLines = rows.map((row) =>
    row
      .map((cell) => {
        if (cell === null || cell === undefined) {
          return '';
        }
        let str = String(cell);
        if (typeof cell === 'string' && /^[=+\-@]/.test(cell)) {
          str = `'${cell}`;
        }
        if (/[",\r\n]/.test(str)) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      })
      .join(',')
  );

  return bom + csvLines.join('\r\n') + '\r\n';
}
