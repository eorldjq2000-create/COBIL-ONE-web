import type { W4ModuleId } from './catalog';

const BY_MODULE: Record<W4ModuleId, readonly string[]> = {
  I: [
    'parties', 'items', 'uoms', 'uom-conversions', 'item-templates', 'item-barcodes',
    'party-sites', 'party-contacts', 'party-bank-accounts', 'party-roles', 'stock-movements',
    'stock-movement-allocations', 'stock-balances', 'inventory-valuation-layers', 'abc-xyz-analyses',
    'warehouses', 'stock-locations', 'inventory-lots', 'inventory-serials', 'inventory-reservations',
    'inventory-counts', 'inventory-count-lines',
  ],
  C: ['departments'],
  S: [
    'crm-leads', 'crm-activities', 'crm-opportunities', 'crm-stage-histories', 'price-lists',
    'price-rules', 'sales-targets', 'sales-quotations', 'sales-quotation-lines', 'sales-contracts',
    'sample-requests', 'sales-orders', 'sales-order-lines', 'sales-fulfillment-links', 'sales-returns',
    'sales-return-lines',
  ],
  P: [
    'purchase-recommendation-queues', 'purchase-requisitions', 'purchase-requisition-lines',
    'request-for-quotes', 'supplier-quotes', 'purchase-orders', 'purchase-order-lines',
    'goods-receipts', 'goods-receipt-lines', 'purchase-matches',
  ],
  L: [
    'carriers', 'vehicles', 'drivers', 'shipments', 'shipment-lines', 'dispatch-sheets',
    'freight-costs', 'parcel-contracts', 'parcel-issues',
  ],
  T: [
    'trade-documents', 'letter-of-credits', 'import-shipments', 'customs-declarations',
    'landed-costs', 'landed-cost-allocations', 'edi-partners', 'edi-item-maps', 'edi-documents',
    'edi-acknowledgements',
  ],
  N: [
    'subcontract-orders', 'subcontract-order-lines', 'subcontract-material-issues',
    'subcontract-receipts', 'subcontract-settlements', 'engineering-change-orders', 'eco-impacts',
    'drawing-revisions', 'equipment', 'toolings', 'maintenance-plans', 'maintenance-work-orders',
    'downtime-events', 'maintenance-costs', 'demand-forecasts', 'forecast-buckets', 'mps-plans',
    'mps-items', 'mrp-runs', 'mrp-requirements', 'crp-runs', 'crp-loads', 'production-orders',
    'production-operations', 'production-materials', 'production-outputs', 'wip-events', 'cost-runs',
    'cost-components', 'boms', 'bom-components', 'routings', 'routing-operations',
  ],
  Q: [
    'quality-holds', 'calibrations', 'quality-certificates', 'quality-claims', 'quality-specs',
    'quality-spec-items', 'quality-inspections', 'quality-results', 'nonconformances', 'capas',
    'ehs-incidents', 'ehs-risks', 'ehs-inspections', 'ehs-reviews', 'ehs-actions', 'warranty-contracts',
    'service-tickets', 'service-visits', 'service-part-usages', 'service-charges',
  ],
  F: [
    'bank-accounts', 'bank-transactions', 'bank-reconciliations', 'fixed-assets',
    'depreciation-schedules', 'asset-events', 'budgets', 'budget-lines', 'budget-commitments',
    'cash-flow-plans', 'cash-flow-items', 'expense-claims', 'expense-lines', 'corporate-cards',
    'card-transactions', 'card-claims', 'fiscal-years', 'accounting-periods', 'module-closing-locks',
    'accounts', 'accounting-dimensions', 'journal-entries', 'journal-lines', 'open-items',
    'open-item-allocations', 'exchange-rate-snapshots', 'tax-invoices', 'tax-invoice-lines',
    'tax-transmission-attempts', 'vat-returns', 'vat-return-lines', 'tax-codes',
  ],
  H: [
    'insurance-profiles', 'insurance-events', 'insurance-ledgers', 'withholding-filings',
    'year-end-settlements', 'pay-components', 'payroll-runs', 'payroll-results', 'payroll-result-lines',
    'employees', 'employment-contracts', 'attendance-events', 'attendance-days', 'leave-requests',
    'leave-ledgers', 'evaluation-cycles', 'evaluations', 'job-postings', 'candidates', 'applications',
    'statutory-educations', 'education-registrations', 'education-records', 'resignations',
    'severance-pays', 'download-logs', 'shift-patterns', 'shift-assignments', 'leave-policies',
  ],
  A: [
    'approval-definitions', 'approval-definition-steps', 'approval-instances',
    'approval-step-instances', 'approval-actions', 'approval-delegations',
  ],
  G: [
    'boards', 'board-posts', 'calendar-events', 'calendar-participants', 'meetings',
    'message-threads', 'messages', 'message-reads', 'collaboration-tasks', 'doc-folders',
    'doc-documents', 'doc-versions', 'helpdesk-tickets', 'helpdesk-comments', 'helpdesk-assignments',
    'helpdesk-faqs', 'rental-assets', 'rental-contracts', 'rental-billing-schedules',
    'rental-invoice-links', 'rental-deposits', 'projects', 'project-members', 'project-tasks', 'timesheets',
  ],
  Z: ['notification-inboxes', 'device-tokens', 'system-notices', 'privacy-requests', 'support-access'],
  D: ['ai-policies', 'ai-interactions', 'ai-feedbacks', 'ai-usage-ledgers'],
  B: [
    'billing-accounts', 'plan-versions', 'subscriptions', 'entitlements', 'seat-assignments',
    'subscription-invoices', 'payments', 'refunds', 'token-ledgers', 'coupons', 'coupon-redemptions',
    'token-holds', 'token-refund-requests',
  ],
  U: ['portal-principals', 'portal-invites', 'portal-document-accesses'],
  X: [],
  AD: [],
};

const map: Record<string, W4ModuleId> = {};
for (const [modId, names] of Object.entries(BY_MODULE) as [W4ModuleId, readonly string[]][]) {
  for (const name of names) {
    if (map[name]) {
      throw new Error('리소스 모듈 중복: ' + name);
    }
    map[name] = modId;
  }
}

export const RESOURCE_MODULES: Readonly<Record<string, W4ModuleId>> = Object.freeze(map);
