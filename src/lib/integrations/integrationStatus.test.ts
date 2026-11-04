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

  it('handles bank 3 combinations correctly (§BANK-2 3갈래 상태)', () => {
    // 1) 기본 또는 미설정 -> MANUAL ("엑셀 업로드")
    const r1 = buildIntegrationRows(baseInput).find((r) => r.id === 'bank');
    expect(r1?.state).toBe('MANUAL');
    expect(r1?.detail).toBe('엑셀 업로드');

    // 2) 기능 켜짐 + 미연결 또는 계좌 0건 -> NOT_CONNECTED ("계좌 연결 필요")
    const r2 = buildIntegrationRows({
      ...baseInput,
      bankAutoEnabled: true,
      bankConnected: false,
      bankAccountCount: 0,
    }).find((r) => r.id === 'bank');
    expect(r2?.state).toBe('NOT_CONNECTED');
    expect(r2?.detail).toBe('계좌 연결 필요');

    // 3) 키/연결 + 계좌 >= 1 -> CONNECTED ("자동 수집")
    const r3 = buildIntegrationRows({
      ...baseInput,
      bankAutoEnabled: true,
      bankConnected: true,
      bankAccountCount: 2,
    }).find((r) => r.id === 'bank');
    expect(r3?.state).toBe('CONNECTED');
    expect(r3?.detail).toBe('자동 수집');
  });

  it('handles hometax combinations correctly (§HTAX-2)', () => {
    // 1) 기본 -> MANUAL ("합계표 엑셀 업로드")
    const r1 = buildIntegrationRows(baseInput).find((r) => r.id === 'hometax');
    expect(r1?.state).toBe('MANUAL');
    expect(r1?.detail).toBe('합계표 엑셀 업로드');

    // 2) 설정됨 + 인증서 미등록 -> NOT_CONNECTED ("인증서 등록 필요")
    const r2 = buildIntegrationRows({
      ...baseInput,
      hometaxConfigured: true,
      hometaxCertRegistered: false,
    }).find((r) => r.id === 'hometax');
    expect(r2?.state).toBe('NOT_CONNECTED');
    expect(r2?.detail).toBe('인증서 등록 필요');

    // 3) 팝빌 키 + 인증서 등록됨 -> CONNECTED ("팝빌 홈택스 수집")
    const r3 = buildIntegrationRows({
      ...baseInput,
      hometaxConnected: true,
    }).find((r) => r.id === 'hometax');
    expect(r3?.state).toBe('CONNECTED');
    expect(r3?.detail).toBe('팝빌 홈택스 수집');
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
    const r1 = buildIntegrationRows({
      ...baseInput,
      ediRelayEnabled: false,
      ediSftpPartners: 2,
    }).find((r) => r.id === 'edi');
    expect(r1?.state).toBe('MANUAL');
    expect(r1?.detail).toBe('포털 양식');

    const r2 = buildIntegrationRows({
      ...baseInput,
      ediRelayEnabled: true,
      ediSftpPartners: 1,
    }).find((r) => r.id === 'edi');
    expect(r2?.state).toBe('CONNECTED');
    expect(r2?.detail).toBe('중계 서버 자동 전송');

    const r3 = buildIntegrationRows({
      ...baseInput,
      ediRelayEnabled: true,
      ediSftpPartners: 0,
    }).find((r) => r.id === 'edi');
    expect(r3?.state).toBe('NOT_CONNECTED');
    expect(r3?.detail).toBe('거래처 등록 필요');
  });
});
