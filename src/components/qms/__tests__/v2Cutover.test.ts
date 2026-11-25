import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi } from 'vitest';
import {
  parseQmsList,
  buildDispositionRequest,
  buildInspectionRequest,
  buildReleaseHoldRequest,
} from '../qmsDashboardData';
import {
  SHIPMENTS_URL,
  EDI_PARTNERS_URL,
  ASN_PREVIEW_URL,
  ASN_GENERATE_URL,
  fetchShipments,
  fetchEdiPartners,
} from '@/components/sales/frames/SalesShipmentFrame.parts';

const ROOT_DIR = path.resolve(__dirname, '../../../..');

const LEGACY_API_REGEX =
  /\/api\/(qms|service\/tickets|logistics\/shipments|scm\/edi|trade\/collections|finance\/bank\/accounts|finance\/budget|finance\/cash-flows|finance\/quick-expense|finance\/fallback)/;

const OWNED_FILES = [
  'src/components/qms/qmsDashboardData.ts',
  'src/hooks/qms/useQmsCoa.ts',
  'src/hooks/qms/useQmsSpecs.ts',
  'src/app/[lang]/service/page.tsx',
  'src/components/sales/frames/SalesShipmentFrame.parts.ts',
  'src/hooks/sales/useSalesCollectionActions.ts',
  'src/components/finance/bank/BankCreateAccountModal.tsx',
  'src/app/[lang]/finance/bank/components/BankContent.tsx',
  'src/components/finance/budget/DepartmentSelect.tsx',
  'src/hooks/useBudgetControl.ts',
  'src/hooks/useTreasuryFlows.ts',
  'src/hooks/useQuickExpenseSubmit.ts',
];

describe('Track H v2 Cutover Guard', () => {
  it.each(OWNED_FILES)('%s contains zero legacy API endpoints', (relPath) => {
    const content = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
    expect(content).not.toMatch(LEGACY_API_REGEX);
  });

  it('qmsDashboardData builders emit v2 endpoints and normalize list shapes', () => {
    expect(parseQmsList({ items: [{ id: 'i1' }] })).toEqual([{ id: 'i1' }]);
    expect(parseQmsList({ rows: [{ id: 'r1' }] })).toEqual([{ id: 'r1' }]);
    expect(parseQmsList({ data: [{ id: 'd1' }] })).toEqual([{ id: 'd1' }]);

    expect(buildDispositionRequest('ncr-1', 'REWORK').url).toBe('/api/v2/r/nonconformances');
    expect(buildInspectionRequest({ item_code: 'MAT-1', lot_size: 10 }).url).toBe(
      '/api/v2/r/quality-inspections'
    );
    expect(buildReleaseHoldRequest('lot-1', 'hold-1').url).toBe('/api/v2/r/quality-holds');
  });

  it('SalesShipmentFrame.parts uses v2 endpoints and normalizes rows payloads', async () => {
    expect(SHIPMENTS_URL.startsWith('/api/v2/')).toBe(true);
    expect(EDI_PARTNERS_URL).toBe('/api/v2/r/edi-partners');
    expect(ASN_PREVIEW_URL).toBe('/api/v2/r/edi-documents');
    expect(ASN_GENERATE_URL).toBe('/api/v2/edi/documents/send');

    const mockShipFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ rows: [{ id: 'ship-1' }] }),
    });
    const shipRes = await fetchShipments(mockShipFetch);
    expect(shipRes.ok).toBe(true);
    expect(shipRes.data).toEqual({ shipments: [{ id: 'ship-1' }] });

    const mockPartnerFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ rows: [{ id: 'partner-1' }] }),
    });
    const partnerRes = await fetchEdiPartners(mockPartnerFetch);
    expect(partnerRes.ok).toBe(true);
    expect(partnerRes.data).toEqual({ partners: [{ id: 'partner-1' }] });
  });
});
