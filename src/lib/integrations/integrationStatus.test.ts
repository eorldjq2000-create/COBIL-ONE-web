import { describe, it, expect } from 'vitest';
import { buildIntegrationRows } from './integrationStatus';

describe('buildIntegrationRows', () => {
  it('returns 12 rows with default/all false inputs', () => {
    const rows = buildIntegrationRows({
      trackingConfigured: false,
      dhlKey: false,
      fedexKey: false,
      codefCardEnabled: false,
      codefCardConnected: false,
      vatProvider: null,
      backupBucketConfigured: false,
    });

    expect(rows).toHaveLength(12);
    expect(rows.map((r) => r.id)).toEqual([
      'parcel',
      'dhl',
      'fedex',
      'codef_card',
      'tax_invoice',
      'hometax',
      'bank',
      'edi856',
      'webhook',
      'public_api',
      'export',
      'backup',
    ]);
  });

  it('tax_invoice is ALWAYS MANUAL regardless of vatProvider', () => {
    const rowsWithProvider = buildIntegrationRows({
      trackingConfigured: false,
      dhlKey: false,
      fedexKey: false,
      codefCardEnabled: false,
      codefCardConnected: false,
      vatProvider: 'POPBILL',
      backupBucketConfigured: false,
    });

    const taxRow = rowsWithProvider.find((r) => r.id === 'tax_invoice');
    expect(taxRow?.state).toBe('MANUAL');
  });

  it('handles codef_card 3 combinations correctly', () => {
    // 1) disabled -> NOT_CONNECTED ("회사 설정에서 켜기")
    const r1 = buildIntegrationRows({
      trackingConfigured: false,
      dhlKey: false,
      fedexKey: false,
      codefCardEnabled: false,
      codefCardConnected: false,
      vatProvider: null,
      backupBucketConfigured: false,
    }).find((r) => r.id === 'codef_card');
    expect(r1?.state).toBe('NOT_CONNECTED');
    expect(r1?.detail).toBe('회사 설정에서 켜기');

    // 2) enabled & not connected -> NOT_CONNECTED ("카드사 연결 필요")
    const r2 = buildIntegrationRows({
      trackingConfigured: false,
      dhlKey: false,
      fedexKey: false,
      codefCardEnabled: true,
      codefCardConnected: false,
      vatProvider: null,
      backupBucketConfigured: false,
    }).find((r) => r.id === 'codef_card');
    expect(r2?.state).toBe('NOT_CONNECTED');
    expect(r2?.detail).toBe('카드사 연결 필요');

    // 3) enabled & connected -> CONNECTED ("CODEF 카드사 연동됨")
    const r3 = buildIntegrationRows({
      trackingConfigured: false,
      dhlKey: false,
      fedexKey: false,
      codefCardEnabled: true,
      codefCardConnected: true,
      vatProvider: null,
      backupBucketConfigured: false,
    }).find((r) => r.id === 'codef_card');
    expect(r3?.state).toBe('CONNECTED');
    expect(r3?.detail).toBe('CODEF 카드사 연동됨');
  });

  it('handles backup bucket 2 combinations correctly', () => {
    // 1) unconfigured -> NOT_CONNECTED
    const r1 = buildIntegrationRows({
      trackingConfigured: false,
      dhlKey: false,
      fedexKey: false,
      codefCardEnabled: false,
      codefCardConnected: false,
      vatProvider: null,
      backupBucketConfigured: false,
    }).find((r) => r.id === 'backup');
    expect(r1?.state).toBe('NOT_CONNECTED');
    expect(r1?.detail).toBe('운영자 설정 필요');

    // 2) configured -> CONNECTED
    const r2 = buildIntegrationRows({
      trackingConfigured: false,
      dhlKey: false,
      fedexKey: false,
      codefCardEnabled: false,
      codefCardConnected: false,
      vatProvider: null,
      backupBucketConfigured: true,
    }).find((r) => r.id === 'backup');
    expect(r2?.state).toBe('CONNECTED');
    expect(r2?.detail).toBe('자동 스냅샷 백업 켜짐');
  });
});
