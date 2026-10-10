import { TradeAdapterError, TradeDocType } from './tradeAdapterTypes';

export interface FieldSpec {
  name: string;
  kind: 'string' | 'string[]' | 'lines';
  required: boolean;
}

export const LINE_SHAPES = {
  INVOICE: ['description', 'qty', 'unit_price', 'amount'] as const,
  PACKING: ['description', 'packages', 'net_kg', 'gross_kg'] as const,
} as const;

export const TRADE_FIELD_SPECS: Record<TradeDocType, FieldSpec[]> = {
  BL: [
    { name: 'bl_number', kind: 'string', required: true },
    { name: 'shipper', kind: 'string', required: true },
    { name: 'consignee', kind: 'string', required: true },
    { name: 'notify_party', kind: 'string', required: false },
    { name: 'vessel', kind: 'string', required: true },
    { name: 'voyage', kind: 'string', required: false },
    { name: 'port_of_loading', kind: 'string', required: true },
    { name: 'port_of_discharge', kind: 'string', required: true },
    { name: 'on_board_date', kind: 'string', required: true },
    { name: 'issue_date', kind: 'string', required: false },
    { name: 'container_numbers', kind: 'string[]', required: true },
    { name: 'packages_total', kind: 'string', required: true },
    { name: 'package_unit', kind: 'string', required: false },
    { name: 'gross_weight_kg', kind: 'string', required: true },
    { name: 'measurement_cbm', kind: 'string', required: false },
  ],
  INVOICE: [
    { name: 'invoice_number', kind: 'string', required: true },
    { name: 'invoice_date', kind: 'string', required: true },
    { name: 'seller', kind: 'string', required: true },
    { name: 'buyer', kind: 'string', required: true },
    { name: 'lc_number', kind: 'string', required: false },
    { name: 'currency', kind: 'string', required: true },
    { name: 'total_amount', kind: 'string', required: true },
    { name: 'lines', kind: 'lines', required: false },
  ],
  PACKING: [
    { name: 'packing_number', kind: 'string', required: false },
    { name: 'packages_total', kind: 'string', required: true },
    { name: 'gross_weight_kg', kind: 'string', required: true },
    { name: 'net_weight_kg', kind: 'string', required: false },
    { name: 'lines', kind: 'lines', required: false },
  ],
};

export function allowedFieldNames(docType: TradeDocType): string[] {
  return TRADE_FIELD_SPECS[docType].map((spec) => spec.name);
}

function getValueSchema(
  spec: FieldSpec,
  docType: TradeDocType
): Record<string, unknown> {
  if (spec.kind === 'string') {
    return { type: 'string' };
  }
  if (spec.kind === 'string[]') {
    return { type: 'array', items: { type: 'string' }, maxItems: 50 };
  }
  const lineCols = LINE_SHAPES[docType as 'INVOICE' | 'PACKING'];
  const itemProps: Record<string, unknown> = {};
  for (const col of lineCols) {
    itemProps[col] = { type: 'string' };
  }
  return {
    type: 'array',
    items: {
      type: 'object',
      properties: itemProps,
      required: [...lineCols],
    },
    maxItems: 100,
  };
}

export function buildExtractSchema(docType: TradeDocType): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  for (const spec of TRADE_FIELD_SPECS[docType]) {
    properties[spec.name] = {
      type: 'object',
      properties: {
        value: getValueSchema(spec, docType),
        evidence_text: { type: 'string', maxLength: 120 },
        page: { type: 'integer', minimum: 1 },
      },
      required: ['value', 'evidence_text', 'page'],
    };
  }
  properties.page_count = { type: 'integer', minimum: 1 };

  return {
    type: 'object',
    properties,
    required: [...allowedFieldNames(docType), 'page_count'],
  };
}

export function buildFlatSchema(
  docType: TradeDocType,
  names: string[]
): Record<string, unknown> {
  if (!names || names.length === 0) {
    throw new TradeAdapterError('RETRY_FAILED');
  }
  if (new Set(names).size !== names.length) {
    throw new TradeAdapterError('RETRY_FAILED');
  }

  const specMap = new Map(TRADE_FIELD_SPECS[docType].map((s) => [s.name, s]));
  const properties: Record<string, unknown> = {};

  for (const fieldName of names) {
    const spec = specMap.get(fieldName);
    if (!spec) {
      throw new TradeAdapterError('RETRY_FAILED');
    }
    properties[fieldName] = getValueSchema(spec, docType);
  }

  return {
    type: 'object',
    properties,
    required: [...names],
    additionalProperties: false,
  };
}

export function buildClassifySchema(): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      doc_type: {
        type: 'string',
        enum: ['BL', 'INVOICE', 'PACKING', 'UNKNOWN'],
      },
    },
    required: ['doc_type'],
  };
}
