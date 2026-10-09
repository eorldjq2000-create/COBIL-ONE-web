import { z } from 'zod';

export const PortalColumnSchema = z
  .object({
    header: z.string().min(1, 'Header must not be empty'),
    source: z.string().min(1, 'Source must not be empty'),
  })
  .strict();

export type PortalColumn = z.infer<typeof PortalColumnSchema>;

export const EdiMappingSchema = z
  .object({
    isa_sender_qualifier: z.string().length(2).default('ZZ'),
    isa_receiver_qualifier: z.string().length(2).default('ZZ'),
    isa_version: z.string().default('00401'),
    gs_version: z.string().default('004010'),
    lin_item_qualifier: z.enum(['BP', 'VP', 'IN']).default('BP'),
    hl_pack: z.boolean().default(false),
    po_number_segment: z.string().default('BEG'),
    po_number_element: z.number().int().positive().default(3),
    delivery_date_qualifier: z.string().default('002'),
    unit_of_measure_element: z.string().default('PO103'),
    path_out_test: z.string().optional(),
    portal_columns: z.array(PortalColumnSchema).default([]),
  })
  .strict();

export type EdiMapping = z.infer<typeof EdiMappingSchema>;

export const DEFAULT_EDI_MAPPING: EdiMapping = Object.freeze({
  isa_sender_qualifier: 'ZZ',
  isa_receiver_qualifier: 'ZZ',
  isa_version: '00401',
  gs_version: '004010',
  lin_item_qualifier: 'BP',
  hl_pack: false,
  po_number_segment: 'BEG',
  po_number_element: 3,
  delivery_date_qualifier: '002',
  unit_of_measure_element: 'PO103',
  portal_columns: [
    { header: '발주번호', source: 'po_number' },
    { header: '품목코드', source: 'partner_sku' },
    { header: '품명', source: 'item_name' },
    { header: '수량', source: 'qty' },
    { header: '단위', source: 'uom' },
    { header: '단가', source: 'unit_price' },
    { header: '납기일', source: 'delivery_date' },
  ],
});

export function resolveEdiMapping(
  format: 'X12_004010' | 'CUSTOM',
  customMapping?: unknown
): EdiMapping {
  if (format === 'X12_004010' || !customMapping) {
    return DEFAULT_EDI_MAPPING;
  }
  const parsed = EdiMappingSchema.parse(customMapping);
  return {
    ...DEFAULT_EDI_MAPPING,
    ...parsed,
    portal_columns:
      parsed.portal_columns && parsed.portal_columns.length > 0
        ? parsed.portal_columns
        : DEFAULT_EDI_MAPPING.portal_columns,
  };
}
