import { describe, it, expect } from 'vitest';
import { buildIntegrationRows } from './integrationStatus';

describe('buildIntegrationRows', () => {
  const baseInput = {
    trackingConfigured: false,
    dhlKey: false,
    fedexKey: false,
    codefCardEnabled: false,
    codefCardConnected: false,
    vatProvider: null,
    backupBucketConfigured: false,
  };

  it('returns 12 rows with default/all false inputs', () => {
    const rows = buildIntegrationRows(baseInput);

    expect(rows).toHaveLength(12);
    expect(rows.map((r) => r.id)).toEqual([
      'parcel',
      'dhl',
      'fedex',
      'codef_card',
      'tax_invoice',
      'hometax',
      'bank',
      'edi',
      'webhook',
      'public_api',
      'export',
      'backup',
    ]);
  });

  it('tax_invoice is ALWAYS MANUAL regardless of vatProvider', () => {
    const rowsWithProvider = buildIntegrationRows({
      ...baseInput,
      vatProvider: 'POPBILL',
    });

    const taxRow = rowsWithProvider.find((r) => r.id === 'tax_invoice');
    expect(taxRow?.state).toBe('MANUAL');
  });

  it('handles codef_card 3 combinations correctly', () => {
    const r1 = buildIntegrationRows(baseInput).find((r) => r.id === 'codef_card');
    expect(r1?.state).toBe('NOT_CONNECTED');
    expect(r1?.detail).toBe('회사 설정에서 켜기');

    const r2 = buildIntegrationRows({
      ...baseInput,
      codefCardEnabled: true,
      codefCardConnected: false,
    }).find((r) => r.id === 'codef_card');
    expect(r2?.state).toBe('NOT_CONNECTED');
    expect(r2?.detail).toBe('카드사 연결 필요');

    const r3 = buildIntegrationRows({
      ...baseInput,
      codefCardEnabled: true,
      codefCardConnected: true,
    }).find((r) => r.id === 'codef_card');
    expect(r3?.state).toBe('CONNECTED');
    expect(r3?.detail).toBe('CODEF 카드사 연동됨');
  });

  it('handles backup bucket 2 combinations correctly', () => {
    const r1 = buildIntegrationRows(baseInput).find((r) => r.id === 'backup');
    expect(r1?.state).toBe('NOT_CONNECTED');
    expect(r1?.detail).toBe('운영자 설정 필요');

    const r2 = buildIntegrationRows({
      ...baseInput,
      backupBucketConfigured: true,
    }).find((r) => r.id === 'backup');
    expect(r2?.state).toBe('CONNECTED');
    expect(r2?.detail).toBe('자동 스냅샷 백업 켜짐');
  });

  it('handles EDI 3 combinations correctly (§EDI-1)', () => {
    // 1) relay disabled (or omitted) -> MANUAL ("포털 양식")
    const r1 = buildIntegrationRows({
      ...baseInput,
      ediRelayEnabled: false,
      ediSftpPartners: 2,
    }).find((r) => r.id === 'edi');
    expect(r1?.state).toBe('MANUAL');
    expect(r1?.detail).toBe('포털 양식');

    const rDefault = buildIntegrationRows(baseInput).find((r) => r.id === 'edi');
    expect(rDefault?.state).toBe('MANUAL');
    expect(rDefault?.detail).toBe('포털 양식');

    // 2) relay enabled & active SFTP partners >= 1 -> CONNECTED ("중계 서버 자동 전송")
    const r2 = buildIntegrationRows({
      ...baseInput,
      ediRelayEnabled: true,
      ediSftpPartners: 1,
    }).find((r) => r.id === 'edi');
    expect(r2?.state).toBe('CONNECTED');
    expect(r2?.detail).toBe('중계 서버 자동 전송');

    // 3) relay enabled & active SFTP partners === 0 -> NOT_CONNECTED ("거래처 등록 필요")
    const r3 = buildIntegrationRows({
      ...baseInput,
      ediRelayEnabled: true,
      ediSftpPartners: 0,
    }).find((r) => r.id === 'edi');
    expect(r3?.state).toBe('NOT_CONNECTED');
    expect(r3?.detail).toBe('거래처 등록 필요');
  });
});
