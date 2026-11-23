import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, txt, ymd, opt, nul, upd, int2, posBig, num } from './master2_zod';

const uomCreate = z
  .object({ code: txt(), name: txt(), dimension: txt(), precision_scale: opt(int2()) })
  .strict();

const uomConvCreate = z
  .object({ from_uom_id: uuid(), to_uom_id: uuid(), numerator: posBig(), denominator: posBig() })
  .strict();

const templateCreate = z
  .object({ code: txt(), name: txt(), item_type: txt() })
  .strict();

const barcodeCreate = z
  .object({ item_id: uuid(), barcode: txt(), valid_from: ymd(), valid_to: nul(ymd()) })
  .strict();

const priceListCreate = z
  .object({
    code: txt(),
    name: txt(),
    currency_code: z.string().regex(/^[A-Z]{3}$/, 'ISO 통화코드 3자리 대문자'),
    valid_from: ymd(),
    valid_to: nul(ymd()),
  })
  .strict();

const priceRuleCreate = z
  .object({
    price_list_id: uuid(),
    item_id: uuid(),
    party_id: nul(uuid()),
    min_quantity: opt(num(20, 6)),
    unit_price: num(20, 4, true),
    valid_from: ymd(),
    valid_to: nul(ymd()),
  })
  .strict();

const taxCodeCreate = z
  .object({
    code: txt(),
    name: txt(),
    rate: num(9, 6),
    deductible: opt(z.boolean()),
    valid_from: ymd(),
    valid_to: nul(ymd()),
    source: txt(),
  })
  .strict();

// parties·items 는 PGR3-0(master.ts)이 등록했으므로 하위·인접 테이블만 둔다.
export const master2ItemResources: ResourceDef[] = [
  {
    name: 'uoms',
    table: 'uom',
    resourceType: 'uom',
    createSchema: uomCreate,
    updateSchema: upd(uomCreate, 'code'),
    listColumns: ['code', 'name', 'dimension', 'precision_scale', 'created_at'],
    filters: ['code'],
    cancellable: true,
  },
  {
    name: 'uom-conversions',
    table: 'uom_conversion',
    resourceType: 'uom_conversion',
    createSchema: uomConvCreate,
    updateSchema: upd(uomConvCreate, 'from_uom_id', 'to_uom_id'),
    listColumns: ['from_uom_id', 'to_uom_id', 'numerator', 'denominator', 'created_at'],
    filters: ['from_uom_id', 'to_uom_id'],
    cancellable: true,
  },
  {
    name: 'item-templates',
    table: 'item_template',
    resourceType: 'item_template',
    createSchema: templateCreate,
    updateSchema: upd(templateCreate, 'code'),
    listColumns: ['code', 'name', 'item_type', 'status', 'created_at'],
    filters: ['code', 'status'],
    cancellable: true,
  },
  {
    name: 'item-barcodes',
    table: 'item_barcode',
    resourceType: 'item_barcode',
    createSchema: barcodeCreate,
    updateSchema: upd(barcodeCreate, 'item_id', 'barcode'),
    listColumns: ['item_id', 'barcode', 'valid_from', 'valid_to', 'created_at'],
    filters: ['item_id', 'barcode', 'valid_from'],
    cancellable: true,
  },
  {
    name: 'price-lists',
    table: 'price_list',
    resourceType: 'price_list',
    createSchema: priceListCreate,
    updateSchema: upd(priceListCreate, 'code', 'currency_code', 'valid_from'),
    listColumns: ['code', 'name', 'currency_code', 'status', 'valid_from', 'valid_to', 'created_at'],
    filters: ['code', 'status', 'valid_from'],
    initialStatus: 'DRAFT',
    transitions: { DRAFT: ['ACTIVE'], ACTIVE: ['EXPIRED'] },
    editableStatuses: ['DRAFT'],
    cancellable: true,
  },
  {
    name: 'price-rules',
    table: 'price_rule',
    resourceType: 'price_rule',
    createSchema: priceRuleCreate,
    updateSchema: upd(priceRuleCreate, 'price_list_id', 'item_id'),
    listColumns: [
      'price_list_id',
      'item_id',
      'party_id',
      'min_quantity',
      'unit_price',
      'valid_from',
      'valid_to',
      'created_at',
    ],
    filters: ['price_list_id', 'item_id', 'party_id', 'valid_from'],
    cancellable: true,
  },
  {
    name: 'tax-codes',
    table: 'tax_code',
    resourceType: 'tax_code',
    createSchema: taxCodeCreate,
    updateSchema: upd(taxCodeCreate, 'code', 'valid_from'),
    listColumns: ['code', 'name', 'rate', 'deductible', 'valid_from', 'valid_to', 'source', 'created_at'],
    filters: ['code', 'valid_from'],
    cancellable: true,
  },
];
