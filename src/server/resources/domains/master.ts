import { z } from 'zod';
import type { ResourceDef } from '../types';

const stockQuantityPattern = /^\d{1,14}(\.\d{1,6})?$/;
const safetyStockQuantity = z.union([
  z.number().min(0).refine((value) => stockQuantityPattern.test(String(value))),
  z.string().regex(stockQuantityPattern),
]);

export const partiesResource: ResourceDef = {
  name: 'parties',
  table: 'party',
  resourceType: 'party',
  createSchema: z
    .object({
      party_code: z.string().trim().min(1).max(50),
      legal_name: z.string().trim().min(1).max(200),
      trade_name: z.string().trim().max(200).optional().nullable(),
      tax_number: z
        .string()
        .trim()
        .regex(/^\d{10}$/, '10자리 숫자여야 합니다')
        .optional()
        .nullable(),
    })
    .strict(),
  updateSchema: z
    .object({
      legal_name: z.string().trim().min(1).max(200).optional(),
      trade_name: z.string().trim().max(200).optional().nullable(),
      tax_number: z
        .string()
        .trim()
        .regex(/^\d{10}$/, '10자리 숫자여야 합니다')
        .optional()
        .nullable(),
    })
    .strict(),
  listColumns: ['party_code', 'legal_name', 'trade_name', 'tax_number'],
  filters: ['party_code', 'status'],
  cancellable: true,
  beforeInsert: (row) => {
    return {
      ...row,
      normalized_name: String(row.legal_name).replace(/\s+/g, '').toLowerCase(),
    };
  },
};

export const itemsResource: ResourceDef = {
  name: 'items',
  table: 'item',
  resourceType: 'item',
  createSchema: z
    .object({
      sku: z.string().trim().min(1).max(64),
      name: z.string().trim().min(1).max(200),
      base_uom_id: z.string().uuid(),
      tracking_type: z.enum(['NONE', 'LOT', 'SERIAL']),
      safety_stock_qty: safetyStockQuantity.optional(),
    })
    .strict(),
  updateSchema: z
    .object({
      name: z.string().trim().min(1).max(200).optional(),
      tracking_type: z.enum(['NONE', 'LOT', 'SERIAL']).optional(),
      safety_stock_qty: safetyStockQuantity.optional(),
    })
    .strict(),
  listColumns: ['sku', 'name', 'base_uom_id', 'safety_stock_qty', 'tracking_type'],
  filters: ['sku', 'status', 'tracking_type'],
  initialStatus: 'DRAFT',
  transitions: {
    DRAFT: ['ACTIVE'],
    ACTIVE: ['DISCONTINUED'],
  },
  editableStatuses: ['DRAFT', 'ACTIVE'],
  cancellable: true,
};

export const masterResources: ResourceDef[] = [
  partiesResource,
  itemsResource,
];
