import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isIntegrationEnabled, isLocalInstallMode } from '../localMode';
import ApprovalAiBriefingCard, { requestApprovalAiSummary } from '@/components/approval/ApprovalAiBriefingCard';
import { VatCollectTriggerCard } from '@/components/finance/vat/VatCollectTriggerCard';
import { AutoTranslateBadge } from '@/components/common/AutoTranslateBadge';
import { OcrDocumentScannerModal } from '@/components/common/OcrDocumentScannerModal';
import SubscriptionSection from '@/components/settings/SubscriptionSection';
import BillingPageContent from '@/app/[lang]/settings/billing/components/BillingPageContent';
import { AutoPayStatus } from '@/components/billing/AutoPayStatus';
import { PriceChangeBanner } from '@/components/billing/PriceChangeBanner';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, formatCurrency: (v: number | string) => String(v), routeLang: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', company_code: 'c1', role: 'master' } }),
}));

vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({ isAutoPayReady: true, isAutoScrapingReady: false }),
}));

vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn(),
  useApiClient: () => vi.fn(),
}));

const ROOT = path.resolve(__dirname, '../../../..');
const LEGACY_API_PATTERN =
  /\/api\/(inventory\/orders\/requests|scm\/price-master|trade\/rfqs|inventory\/stock-adjust|production\/bom)\b/;

const CUTOVER_FILES = [
  { rel: 'src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx', v2: '/api/v2/r/purchase-requisitions' },
  { rel: 'src/app/[lang]/orders/purchase-orders/components/PriceContractsPanel.tsx', v2: '/api/v2/r/price-rules' },
  { rel: 'src/app/[lang]/orders/purchase-orders/components/useRfqs.ts', v2: '/api/v2/purchasing/rfqs' },
  { rel: 'src/hooks/useStockInOutTransaction.ts', v2: '/api/v2/r/stock-movements' },
  { rel: 'src/hooks/production/useBomManagement.ts', v2: '/api/v2/r/boms' },
];

describe('localModeAndCutover', () => {
  const origPub = process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE;
  const origSrv = process.env.COBIL_LOCAL_MODE;

  afterEach(() => {
    if (origPub === undefined) delete process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE;
    else process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE = origPub;
    if (origSrv === undefined) delete process.env.COBIL_LOCAL_MODE;
    else process.env.COBIL_LOCAL_MODE = origSrv;
  });

  it('isLocalInstallMode() defaults to false and respects env flags', () => {
    delete process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE;
    delete process.env.COBIL_LOCAL_MODE;
    expect(isLocalInstallMode()).toBe(false);
    expect(isIntegrationEnabled('ai_assistant')).toBe(true);

    process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE = 'true';
    expect(isLocalInstallMode()).toBe(true);
    expect(isIntegrationEnabled('ai_assistant')).toBe(false);
    expect(isIntegrationEnabled('popbill_tax_invoice')).toBe(false);

    delete process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE;
    process.env.COBIL_LOCAL_MODE = 'true';
    expect(isLocalInstallMode()).toBe(true);
  });

  it('removes legacy endpoints and wires v2 endpoints in all 5 cutover files', () => {
    for (const entry of CUTOVER_FILES) {
      const content = fs.readFileSync(path.join(ROOT, entry.rel), 'utf8');
      expect(content).not.toMatch(LEGACY_API_PATTERN);
      expect(content).toContain(entry.v2);
    }
  });

  it('short-circuits external paid integrations and renders firstLaunchLocked in local mode', async () => {
    process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE = 'true';
    const mockFetch = vi.fn();
    const res = await requestApprovalAiSummary({ content: 'test', apiFetchFn: mockFetch });
    expect(res.success).toBe(false);
    expect(res.errorMessage).toBe('local.integrations.firstLaunchLocked');
    expect(mockFetch).not.toHaveBeenCalled();

    const approvalHtml = renderToStaticMarkup(React.createElement(ApprovalAiBriefingCard, { docTitle: 'Doc' }));
    const vatHtml = renderToStaticMarkup(React.createElement(VatCollectTriggerCard, { quarter: '2026Q1', isApiConnected: true }));
    const translateHtml = renderToStaticMarkup(React.createElement(AutoTranslateBadge, { text: '안녕' }));
    const ocrHtml = renderToStaticMarkup(React.createElement(OcrDocumentScannerModal, {}));
    for (const html of [approvalHtml, vatHtml, translateHtml, ocrHtml]) {
      expect(html).toContain('local.integrations.firstLaunchLocked');
    }
  });

  it('hides SaaS billing / auto-pay and links to /local-tools in local mode', () => {
    process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE = 'true';
    const subHtml = renderToStaticMarkup(
      React.createElement(SubscriptionSection, { appUser: { uid: 'u1', role: 'master' }, scheduledPlan: null, router: { push: vi.fn() } })
    );
    const billingHtml = renderToStaticMarkup(React.createElement(BillingPageContent));
    expect(subHtml).toContain('local.license.title');
    expect(subHtml).toContain('/ko/local-tools');
    expect(billingHtml).toContain('local.license.title');
    expect(billingHtml).toContain('/ko/local-tools');
    expect(renderToStaticMarkup(React.createElement(AutoPayStatus, {}))).toBe('');
    expect(renderToStaticMarkup(React.createElement(PriceChangeBanner, { appUser: { uid: 'u1' } }))).toBe('');
  });

  it('gates module & company limit checks cleanly in local mode', () => {
    const modSrc = fs.readFileSync(path.join(ROOT, 'src/hooks/useModuleGuard.ts'), 'utf8');
    const limitSrc = fs.readFileSync(path.join(ROOT, 'src/hooks/useCompanyLimitCheck.ts'), 'utf8');
    expect(modSrc).toContain('isLocalInstallMode()');
    expect(limitSrc).toContain('isLocalInstallMode()');
  });
});
