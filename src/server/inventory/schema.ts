import { z } from 'zod';

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식');

export const ReceiptLineSchema = z
  .object({
    purchase_order_line_id: z.string().uuid().nullish(),
    item_id: z.string().uuid(),
    location_id: z.string().uuid(),
    received_quantity: z.number().positive(),
    accepted_quantity: z.number().nonnegative(),
    rejected_quantity: z.number().nonnegative().default(0),
    rejection_reason: z.string().trim().max(500).nullish(),
    lot_no: z.string().trim().max(100).nullish(),
    lot_id: z.string().uuid().nullish(),
    manufactured_on: ymd.nullish(),
    expires_on: ymd.nullish(),
    serial_numbers: z.array(z.string().trim().min(1).max(100)).nullish(),
    unit_price: z.number().nonnegative().optional().default(0),
  })
  .strict()
  .refine(
    (data) => data.accepted_quantity + data.rejected_quantity <= data.received_quantity,
    { message: '합격 및 불합격 수량의 합은 검수 수량을 초과할 수 없습니다' }
  );

export const StockReceiptSchema = z.union([
  // 신규 다중 라인 / 발주 검수 입고
  z
    .object({
      purchase_order_id: z.string().uuid().nullish(),
      movement_date: ymd.optional(),
      lines: z.array(ReceiptLineSchema).min(1),
    })
    .strict(),
  // 기존 단일 품목 직접 입고 하위 호환
  z
    .object({
      item_id: z.string().uuid(),
      to_location_id: z.string().uuid(),
      quantity: z.number().positive(),
      unit_price: z.number().nonnegative().optional().default(0),
      movement_date: ymd.optional(),
    })
    .strict(),
]);

export const MovementSchema = z
  .object({
    item_id: z.string().uuid(),
    from_location_id: z.string().uuid().nullish(),
    to_location_id: z.string().uuid().nullish(),
    quantity: z.number().positive(),
    unit_price: z.number().nonnegative().optional().default(0),
    movement_date: ymd.optional(),
    movement_type: z.enum(['RECEIPT', 'ISSUE', 'TRANSFER', 'ADJUSTMENT', 'COUNT_DIFF']),
    source_type: z.string().trim().min(1).max(50).default('MANUAL'),
    source_id: z.string().uuid().optional(),
    lot_id: z.string().uuid().nullish(),
    serial_id: z.string().uuid().nullish(),
    notes: z.string().max(500).optional(),
  })
  .strict()
  .refine(
    (data) => data.from_location_id || data.to_location_id,
    { message: '출고 위치 또는 입고 위치 중 하나는 필수입니다' }
  )
  .refine(
    (data) => !data.from_location_id || !data.to_location_id || data.from_location_id !== data.to_location_id,
    { message: '출고 위치와 입고 위치가 같을 수 없습니다' }
  );

export const CountLinesSaveSchema = z
  .object({
    lines: z
      .array(
        z
          .object({
            item_id: z.string().uuid(),
            location_id: z.string().uuid(),
            lot_id: z.string().uuid().nullish(),
            counted_quantity: z.number().nonnegative(),
          })
          .strict()
      )
      .min(1),
  })
  .strict();

export const CountSubmitSchema = z.object({}).strict();

export const CountPostSchema = z
  .object({
    approval_instance_id: z.string().uuid().nullish(),
    idempotency_key: z.string().nullish(),
  })
  .strict();

export const MasterActionSchema = z
  .object({
    action: z.enum([
      'DEACTIVATE_ITEM',
      'DEACTIVATE_PARTY',
      'CHECK_UOM_CONVERSION',
      'BATCH_UPDATE_LOCATIONS',
    ]),
    item_id: z.string().uuid().optional(),
    party_id: z.string().uuid().optional(),
    uom_conversion: z
      .object({
        from_uom_id: z.string().uuid(),
        to_uom_id: z.string().uuid(),
        quantity: z.number().positive(),
      })
      .strict()
      .optional(),
    locations: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            name: z.string().min(1).max(200).optional(),
            location_type: z
              .enum(['INTERNAL', 'TRANSIT', 'QC', 'SUBCONTRACT', 'CUSTOMER', 'SCRAP'])
              .optional(),
          })
          .strict()
      )
      .optional(),
  })
  .strict();

export const SummaryQuerySchema = z
  .object({
    warehouse_id: z.string().uuid().optional(),
    item_id: z.string().uuid().optional(),
    type: z.enum(['warehouse', 'shorts', 'serials']).optional(),
  })
  .strict();
