import { DEFAULT_EDI_MAPPING, type EdiMapping, type PortalColumn } from '@/lib/scm/edi/ediMapping';

export interface PortalSourceOption {
  source: string;
  label: string;
}

export const PORTAL_SOURCES: readonly PortalSourceOption[] = Object.freeze([
  { source: 'po_number', label: '발주번호' },
  { source: 'partner_sku', label: '품목코드' },
  { source: 'item_name', label: '품명' },
  { source: 'qty', label: '수량' },
  { source: 'uom', label: '단위' },
  { source: 'unit_price', label: '단가' },
  { source: 'delivery_date', label: '납기일' },
  { source: 'line_no', label: '행번호' },
  { source: 'item_id', label: '품목ID' },
  { source: 'lots', label: 'LOT 목록' },
]);

const ALLOWED_SOURCES = new Set(PORTAL_SOURCES.map((s) => s.source));

export function moveColumn(
  cols: PortalColumn[],
  index: number,
  dir: 'UP' | 'DOWN' | 'up' | 'down'
): PortalColumn[] {
  const result = [...cols];
  const isUp = dir === 'UP' || dir === 'up';
  const targetIndex = isUp ? index - 1 : index + 1;

  if (index < 0 || index >= cols.length || targetIndex < 0 || targetIndex >= cols.length) {
    return result;
  }

  const [moved] = result.splice(index, 1);
  result.splice(targetIndex, 0, moved);
  return result;
}

export function addColumn(cols: PortalColumn[], col?: PortalColumn): PortalColumn[] {
  const newCol: PortalColumn = col || {
    header: '',
    source: PORTAL_SOURCES[0].source,
  };
  return [...cols, newCol];
}

export function removeColumn(cols: PortalColumn[], index: number): PortalColumn[] {
  if (index < 0 || index >= cols.length) return [...cols];
  const result = [...cols];
  result.splice(index, 1);
  return result;
}

export function validatePortalColumns(cols: PortalColumn[]): { valid: boolean; error?: string } {
  if (!Array.isArray(cols) || cols.length === 0) {
    return { valid: false, error: '포털 양식 칸은 최소 1개 이상이어야 합니다' };
  }
  if (cols.length > 30) {
    return { valid: false, error: '포털 양식 칸은 최대 30개까지 설정할 수 있습니다' };
  }

  const seenHeaders = new Set<string>();

  for (const c of cols) {
    const header = (c.header || '').trim();
    if (!header || header.length > 40) {
      return { valid: false, error: '칸 머리글은 1자 이상 40자 이내여야 합니다' };
    }
    if (seenHeaders.has(header)) {
      return { valid: false, error: `중복된 칸 머리글이 있습니다: ${header}` };
    }
    seenHeaders.add(header);

    if (!ALLOWED_SOURCES.has(c.source)) {
      return { valid: false, error: `지원하지 않는 원천입니다: ${c.source}` };
    }
  }

  return { valid: true };
}

export function buildMappingPatch(
  partner: { rev: number; mapping?: unknown },
  cols: PortalColumn[]
): { rev: number; mapping: EdiMapping } {
  const baseMapping: EdiMapping = (partner?.mapping && typeof partner.mapping === 'object')
    ? { ...DEFAULT_EDI_MAPPING, ...(partner.mapping as Partial<EdiMapping>) }
    : { ...DEFAULT_EDI_MAPPING };

  const validPortalCols: PortalColumn[] = cols.map((c) => ({
    header: c.header.trim(),
    source: c.source.trim(),
  }));

  const cleanedMapping: EdiMapping = {
    isa_sender_qualifier: baseMapping.isa_sender_qualifier || 'ZZ',
    isa_receiver_qualifier: baseMapping.isa_receiver_qualifier || 'ZZ',
    isa_version: baseMapping.isa_version || '00401',
    gs_version: baseMapping.gs_version || '004010',
    lin_item_qualifier: baseMapping.lin_item_qualifier || 'BP',
    hl_pack: Boolean(baseMapping.hl_pack),
    po_number_segment: baseMapping.po_number_segment || 'BEG',
    po_number_element: baseMapping.po_number_element || 3,
    delivery_date_qualifier: baseMapping.delivery_date_qualifier || '002',
    unit_of_measure_element: baseMapping.unit_of_measure_element || 'PO103',
    ...(baseMapping.path_out_test ? { path_out_test: baseMapping.path_out_test } : {}),
    portal_columns: validPortalCols,
  };

  return {
    rev: partner.rev,
    mapping: cleanedMapping,
  };
}

export interface CarrierMapEntry {
  key: string;
  value: string;
}

export function validateCarrierMap(
  entries: CarrierMapEntry[]
): { valid: boolean; error?: string } {
  if (!Array.isArray(entries)) {
    return { valid: false, error: '운송사 코드 형식이 올바르지 않습니다' };
  }
  if (entries.length > 50) {
    return { valid: false, error: '운송사 코드는 최대 50개까지 등록할 수 있습니다' };
  }

  const seenKeys = new Set<string>();

  for (const item of entries) {
    const k = (item.key || '').trim();
    const v = (item.value || '').trim();
    if (!k || k.length > 20) {
      return { valid: false, error: '우리 운송사 코드는 1자 이상 20자 이내여야 합니다' };
    }
    if (!v || v.length > 20) {
      return { valid: false, error: '거래처 운송사 코드는 1자 이상 20자 이내여야 합니다' };
    }
    if (seenKeys.has(k)) {
      return { valid: false, error: `중복된 운송사 코드가 있습니다: ${k}` };
    }
    seenKeys.add(k);
  }

  return { valid: true };
}

export function buildCarrierPatch(
  partner: { rev: number },
  entries: CarrierMapEntry[]
): { rev: number; carrier_map: Record<string, string> } {
  const map: Record<string, string> = {};
  for (const item of entries) {
    const k = item.key.trim();
    const v = item.value.trim();
    if (k && v) {
      map[k] = v;
    }
  }
  return {
    rev: partner.rev,
    carrier_map: map,
  };
}
