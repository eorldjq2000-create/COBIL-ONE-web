import type { W4ModuleId } from './catalog';
import { RESOURCE_MODULES } from './resourceModuleMap';
import { getDocument } from '@/server/documents';
import { getResource } from '@/server/resources';

export const ROUTE_PREFIX_MODULES: Readonly<Record<string, W4ModuleId>> = Object.freeze({
  ai: 'D',
  analytics: 'D',
  billing: 'B',
  crm: 'S',
  cron: 'X',
  'destruction-jobs': 'Z',
  documents: 'Z',
  'edit-locks': 'Z',
  edi: 'T',
  'engines/approval': 'A',
  'engines/attendance': 'H',
  'engines/payroll': 'H',
  'engines/bankrec': 'F',
  'engines/budget': 'F',
  'engines/depreciation': 'F',
  'engines/vat': 'F',
  'engines/withholding': 'F',
  'engines/openitem': 'F',
  'engines/valuation': 'F',
  'engines/mrp': 'N',
  'engines/crp': 'N',
  'engines/costing': 'N',
  'exchange-rates': 'F',
  files: 'Z',
  finance: 'F',
  groupware: 'G',
  hr: 'H',
  impersonation: 'C',
  inventory: 'I',
  invites: 'C',
  'journal-entries': 'F',
  ledger: 'F',
  'legal-holds': 'Z',
  'local-ai': 'D',
  'local-auth': 'C',
  logistics: 'L',
  members: 'C',
  me: 'C',
  onboarding: 'C',
  operations: 'Z',
  portal: 'U',
  production: 'N',
  purchasing: 'P',
  qms: 'Q',
  recruiting: 'H',
  sales: 'S',
  'sales-orders': 'S',
  service: 'Q',
  settings: 'C',
  shipments: 'L',
  'stock-receipts': 'I',
  trade: 'T',
});

export const IMPORT_TARGET_MODULES: Readonly<Record<string, W4ModuleId>> = Object.freeze({
  party: 'I',
  item: 'I',
  journal_entry: 'F',
});

export const EXPORT_TABLE_MODULES: Readonly<Record<string, W4ModuleId>> = Object.freeze({
  party: 'I',
  item: 'I',
  sales_order: 'S',
  shipment: 'L',
  journal_entry: 'F',
  journal_line: 'F',
  stock_balance: 'I',
});

export type RouteModuleResolution =
  | { kind: 'modules'; ids: string[] }
  | { kind: 'import_job'; jobId: string }
  | { kind: 'unmapped' };

export function resolveRouteModules(args: {
  declared?: string;
  pathname: string;
  input?: unknown;
}): RouteModuleResolution {
  if (typeof args.declared === 'string' && args.declared.trim().length > 0) {
    return { kind: 'modules', ids: [args.declared] };
  }

  if (!args.pathname.startsWith('/api/v2/')) {
    return { kind: 'unmapped' };
  }

  const segs = args.pathname.slice('/api/v2/'.length).split('/').filter(Boolean);
  if (segs.length === 0) {
    return { kind: 'unmapped' };
  }

  if (segs[0] === 'r') {
    const name = segs[1];
    const mod = name ? (RESOURCE_MODULES[name] ?? getResource(name)?.module) : undefined;
    return mod ? { kind: 'modules', ids: [mod] } : { kind: 'unmapped' };
  }

  if (segs[0] === 'd') {
    const doc = segs[1] ? getDocument(segs[1]) : null;
    const mod = doc?.header ? RESOURCE_MODULES[doc.header] : undefined;
    return mod ? { kind: 'modules', ids: [mod] } : { kind: 'unmapped' };
  }

  if (segs[0] === 'imports') {
    if (segs.length === 1) {
      const targetType = (args.input as any)?.target_type;
      if (typeof targetType === 'string' && targetType in IMPORT_TARGET_MODULES) {
        return { kind: 'modules', ids: [IMPORT_TARGET_MODULES[targetType]] };
      }
      return { kind: 'unmapped' };
    }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segs[1])) {
      return { kind: 'import_job', jobId: segs[1] };
    }
    return { kind: 'modules', ids: ['C'] };
  }

  if (segs[0] === 'import-presets') {
    const targetType = (args.input as any)?.target_type;
    if (targetType !== undefined && targetType !== null) {
      if (typeof targetType === 'string' && targetType in IMPORT_TARGET_MODULES) {
        return { kind: 'modules', ids: [IMPORT_TARGET_MODULES[targetType]] };
      }
      return { kind: 'unmapped' };
    }
    return { kind: 'modules', ids: ['Z'] };
  }

  if (segs[0] === 'exports') {
    if (segs.length === 1) {
      const tables = (args.input as any)?.scope?.tables;
      if (!Array.isArray(tables)) return { kind: 'unmapped' };
      const ids: string[] = [];
      for (const t of tables) {
        const mod = EXPORT_TABLE_MODULES[t];
        if (!mod) return { kind: 'unmapped' };
        if (!ids.includes(mod)) ids.push(mod);
      }
      return { kind: 'modules', ids };
    }
    return { kind: 'modules', ids: ['Z'] };
  }

  const twoSeg = segs.slice(0, 2).join('/');
  if (twoSeg in ROUTE_PREFIX_MODULES) {
    return { kind: 'modules', ids: [ROUTE_PREFIX_MODULES[twoSeg]] };
  }

  const oneSeg = segs[0];
  if (oneSeg in ROUTE_PREFIX_MODULES) {
    return { kind: 'modules', ids: [ROUTE_PREFIX_MODULES[oneSeg]] };
  }

  return { kind: 'unmapped' };
}
