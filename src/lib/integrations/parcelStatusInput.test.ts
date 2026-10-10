import { describe, expect, it } from 'vitest';
import {
  resolveTrackingProvider,
  isApprovedActiveContract,
  countApprovedContracts,
} from './parcelStatusInput';
import { selectAdapter, type WaybillAdapter, type GlobalApisConfig } from '@/lib/logistics/waybill/adapter';
import { buildIntegrationRows } from './integrationStatus';

describe('parcelStatusInput', () => {
  const dummyApiAdapter: WaybillAdapter = {
    mode: 'api',
    track: async () => ({
      status: 'DELIVERED',
    }),
  };

  const testCases: Array<{ name: string; doc: unknown; expected: 'taekbae' | 'sweettracker' | null }> = [
    { name: 'null input', doc: null, expected: null },
    { name: 'array input', doc: [], expected: null },
    { name: 'string input', doc: 'invalid', expected: null },
    { name: 'tracking_enabled false', doc: { tracking_enabled: false, tracking_api_key: 'key' }, expected: null },
    { name: "tracking_enabled string 'true'", doc: { tracking_enabled: 'true', tracking_api_key: 'key' }, expected: null },
    { name: 'tracking_enabled missing', doc: { tracking_api_key: 'key' }, expected: null },
    { name: 'taekbae key valid', doc: { tracking_enabled: true, tracking_api_key: 'api-key-1' }, expected: 'taekbae' },
    { name: 'taekbae key whitespace only', doc: { tracking_enabled: true, tracking_api_key: '   ' }, expected: null },
    { name: 'taekbae apiKey fallback', doc: { tracking_enabled: true, apiKey: 'fallback-key' }, expected: 'taekbae' },
    {
      name: 'sweettracker valid',
      doc: { tracking_enabled: true, tracking_provider: 'sweettracker', sweettracker_api_key: 'sweet-1' },
      expected: 'sweettracker',
    },
    {
      name: 'sweettracker missing sweet key but has taekbae key',
      doc: { tracking_enabled: true, tracking_provider: 'sweettracker', tracking_api_key: 'taekbae-key' },
      expected: null,
    },
    {
      name: 'unknown provider uses taekbae rules',
      doc: { tracking_enabled: true, tracking_provider: 'x', tracking_api_key: 'taekbae-key' },
      expected: 'taekbae',
    },
  ];

  it('resolveTrackingProvider matches table and matches selectAdapter exactly', () => {
    for (const tc of testCases) {
      const res = resolveTrackingProvider(tc.doc);
      expect(res).toBe(tc.expected);

      const adapter = selectAdapter(tc.doc as GlobalApisConfig, dummyApiAdapter);
      const isAdapterApi = adapter.mode === 'api';
      expect(res !== null).toBe(isAdapterApi);
    }
  });

  it('isApprovedActiveContract validates active true and approval APPROVED strictly', () => {
    expect(isApprovedActiveContract({ active: true, approval: 'APPROVED' })).toBe(true);

    expect(isApprovedActiveContract({ active: 'true', approval: 'APPROVED' })).toBe(false);
    expect(isApprovedActiveContract({ active: true, approval: 'approved' })).toBe(false);
    expect(isApprovedActiveContract({ active: 1, approval: 'APPROVED' })).toBe(false);
    expect(isApprovedActiveContract({ active: false, approval: 'APPROVED' })).toBe(false);
    expect(isApprovedActiveContract({ active: true, approval: 'PENDING' })).toBe(false);
    expect(isApprovedActiveContract(null)).toBe(false);
    expect(isApprovedActiveContract('string')).toBe(false);
    expect(isApprovedActiveContract(123)).toBe(false);
    expect(isApprovedActiveContract([])).toBe(false);
  });

  it('countApprovedContracts counts correctly across mixed contract docs', () => {
    const docs = [
      { active: true, approval: 'APPROVED' },
      { active: false, approval: 'APPROVED' },
      { active: true, approval: 'PENDING' },
      { active: true, approval: 'REJECTED' },
      { active: true, approval: 'APPROVED' },
    ];
    expect(countApprovedContracts(docs)).toBe(2);
    expect(countApprovedContracts(null as any)).toBe(0);
  });

  it('buildIntegrationRows handles parcel input conditionally', () => {
    const baseInput = {
      trackingConfigured: true,
      dhlKey: true,
      fedexKey: false,
      codefCardEnabled: true,
      codefCardConnected: true,
      vatProvider: null,
      backupBucketConfigured: true,
    };

    const rowsWithout = buildIntegrationRows(baseInput);
    const parcelWithout = rowsWithout.find((r) => r.id === 'parcel')!;
    expect(Object.keys(parcelWithout)).toEqual(['id', 'state', 'detail']);
    expect(parcelWithout.state).toBe('CONNECTED');

    const rowsWith = buildIntegrationRows({
      ...baseInput,
      parcel: { trackingProvider: 'sweettracker', approvedContracts: 3 },
    });
    const parcelWith = rowsWith.find((r) => r.id === 'parcel')!;
    expect(parcelWith.state).toBe('CONNECTED');
    expect(parcelWith.detail).toBe('글로벌 API 키 연결됨');
    expect(parcelWith.parcel).toEqual({
      tracking_provider: 'sweettracker',
      approved_contracts: 3,
    });

    const otherRows = rowsWith.filter((r) => r.id !== 'parcel');
    for (const r of otherRows) {
      expect((r as any).parcel).toBeUndefined();
    }
  });
});
