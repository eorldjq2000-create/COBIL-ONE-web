import { parsePackFields } from '@/lib/inventory/packUnit';

export const IMPORT_FIELDS = [
  'item_name', 'sku_code', 'spec', 'location', 'item_type', 'expiration_date',
  'quantity', 'safety_stock', 'price', 'max_stock', 'unit', 'pack_unit', 'pack_size', 'target_client', 'units_per_pallet',
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

export interface ImportFieldMeta {
  key: ImportField;
  label: string;
  required?: boolean;
  numeric?: boolean;
  aliases: string[];
}

export const IMPORT_FIELD_DEFINITIONS: Record<ImportField, ImportFieldMeta> = {
  item_name: { key: 'item_name', label: '자재명', required: true, aliases: ['자재명', 'item_name', '품목명', '자재', '품목', 'name'] },
  sku_code: { key: 'sku_code', label: '바코드(SKU)', aliases: ['바코드(sku)', '바코드', 'sku_code', 'sku', '품번', '자재코드'] },
  spec: { key: 'spec', label: '규격', aliases: ['규격', 'spec', '사양'] },
  location: { key: 'location', label: '보관위치', aliases: ['보관위치', '위치', 'location', '창고위치', '로케이션', '위치코드', 'location_code'] },
  item_type: { key: 'item_type', label: '품목구분', aliases: ['품목구분', '자재유형', '구분', 'item_type', '유형', '분류'] },
  expiration_date: { key: 'expiration_date', label: '유통기한', aliases: ['유통기한', 'expiration_date', '만료일'] },
  quantity: { key: 'quantity', label: '수량', numeric: true, aliases: ['수량', 'quantity', 'qty', '재고수량', '입고수량'] },
  safety_stock: { key: 'safety_stock', label: '안전재고', numeric: true, aliases: ['안전재고', 'safety_stock', '적정재고'] },
  price: { key: 'price', label: '단가', numeric: true, aliases: ['단가', 'price', '입고단가', '구매단가'] },
  max_stock: { key: 'max_stock', label: '최대재고', numeric: true, aliases: ['최대재고', 'max_stock'] },
  unit: { key: 'unit', label: '단위', aliases: ['단위', 'unit'] },
  pack_unit: { key: 'pack_unit', label: '포장단위', aliases: ['포장단위', 'pack_unit'] },
  pack_size: { key: 'pack_size', label: '입수량', numeric: true, aliases: ['입수량', 'pack_size'] },
  target_client: { key: 'target_client', label: '거래처', aliases: ['거래처', 'target_client', 'client', '공급업체'] },
  units_per_pallet: { key: 'units_per_pallet', label: '팔레트적재수량', numeric: true, aliases: ['팔레트적재수량', '팔레트당수량', 'units_per_pallet'] },
};

function normalizeHeader(str: string): string {
  return str.trim().toLowerCase().replace(/\s+/g, '');
}

export function autoMap(headers: string[]): Record<string, ImportField | null> {
  const result: Record<string, ImportField | null> = {};
  const assigned = new Set<ImportField>();

  for (const header of headers) {
    const norm = normalizeHeader(header);
    let matchedField: ImportField | null = null;
    for (const field of IMPORT_FIELDS) {
      if (assigned.has(field)) continue;
      if (IMPORT_FIELD_DEFINITIONS[field].aliases.some((a) => normalizeHeader(a) === norm)) {
        matchedField = field;
        break;
      }
    }
    if (matchedField) {
      assigned.add(matchedField);
      result[header] = matchedField;
    } else {
      result[header] = null;
    }
  }
  return result;
}

const NUMERIC_LABELS: Record<string, string> = {
  quantity: '수량', safety_stock: '안전재고', price: '단가', max_stock: '최대재고', units_per_pallet: '팔레트적재수량',
};

export function validateRow(
  raw: Record<string, unknown>,
  mapping: Record<string, string | null>,
  folderType?: string
): { values: Record<string, unknown>; errors: string[] } {
  const values: Record<string, unknown> = {};
  const errors: string[] = [];
  const mapped: Record<string, unknown> = {};

  for (const [header, fieldKey] of Object.entries(mapping)) {
    if (fieldKey && header in raw) {
      const val = raw[header];
      if (val !== undefined && val !== null && val !== '') mapped[fieldKey] = val;
    }
  }

  const rawName = mapped.item_name !== undefined ? String(mapped.item_name).trim() : '';
  if (!rawName) errors.push('품목명 없음');
  else values.item_name = rawName;

  for (const f of ['sku_code', 'spec', 'location', 'item_type', 'unit', 'target_client']) {
    if (mapped[f] !== undefined) values[f] = String(mapped[f]).trim();
  }

  for (const f of ['quantity', 'safety_stock', 'price', 'max_stock', 'units_per_pallet'] as const) {
    if (mapped[f] !== undefined) {
      const val = mapped[f];
      const label = NUMERIC_LABELS[f] || f;
      if (typeof val === 'string' && val.trim() === '') continue;
      const num = typeof val === 'number' ? val : Number(val);
      if (isNaN(num) || !Number.isFinite(num)) errors.push(`숫자 아님: ${label}`);
      else if (num < 0) errors.push(`음수 불가: ${label}`);
      else values[f] = num;
    }
  }

  if (mapped.pack_unit !== undefined || mapped.pack_size !== undefined) {
    const packRes = parsePackFields({ pack_unit: mapped.pack_unit, pack_size: mapped.pack_size });
    if (packRes && 'error' in packRes) errors.push(`pack 오류: ${packRes.error}`);
    else if (packRes) {
      values.pack_unit = packRes.pack_unit;
      values.pack_size = packRes.pack_size;
    }
  }

  if (mapped.expiration_date !== undefined) {
    const expStr = mapped.expiration_date instanceof Date
      ? mapped.expiration_date.toISOString().split('T')[0]
      : String(mapped.expiration_date).trim();
    if (folderType === 'CONSUMABLE' && expStr) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expStr)) errors.push('유통기한 형식 오류: YYYY-MM-DD 형식이어야 합니다.');
      else values.expiration_date = expStr;
    } else if (expStr) values.expiration_date = expStr;
  }

  return { values, errors };
}
