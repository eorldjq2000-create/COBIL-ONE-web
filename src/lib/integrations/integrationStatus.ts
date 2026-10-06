export type IntegrationState = 'CONNECTED' | 'MANUAL' | 'NOT_CONNECTED' | 'PREPARING';

export interface IntegrationRow {
  id: string;
  state: IntegrationState;
  detail: string;
}

export interface BuildIntegrationRowsInput {
  trackingConfigured: boolean;
  dhlKey: boolean;
  fedexKey: boolean;
  codefCardEnabled: boolean;
  codefCardConnected: boolean;
  vatProvider: string | null;
  backupBucketConfigured: boolean;
}

export function buildIntegrationRows(input: BuildIntegrationRowsInput): IntegrationRow[] {
  const {
    trackingConfigured,
    dhlKey,
    fedexKey,
    codefCardEnabled,
    codefCardConnected,
    backupBucketConfigured,
  } = input;

  return [
    {
      id: 'parcel',
      state: trackingConfigured ? 'CONNECTED' : 'NOT_CONNECTED',
      detail: trackingConfigured ? '글로벌 API 키 연결됨' : '운영자 설정 필요',
    },
    {
      id: 'dhl',
      state: dhlKey ? 'CONNECTED' : 'NOT_CONNECTED',
      detail: dhlKey ? '회사 API 키 연결됨' : 'API 키 등록 필요',
    },
    {
      id: 'fedex',
      state: fedexKey ? 'CONNECTED' : 'NOT_CONNECTED',
      detail: fedexKey ? '회사 API 키 연결됨' : 'API 키 등록 필요',
    },
    {
      id: 'codef_card',
      state: codefCardEnabled && codefCardConnected ? 'CONNECTED' : 'NOT_CONNECTED',
      detail: codefCardEnabled && codefCardConnected
        ? 'CODEF 카드사 연동됨'
        : codefCardEnabled
        ? '카드사 연결 필요'
        : '회사 설정에서 켜기',
    },
    {
      id: 'tax_invoice',
      state: 'MANUAL',
      detail: '대장 등록 — 국세청 미전송, 자동 발행 준비 중',
    },
    {
      id: 'hometax',
      state: 'MANUAL',
      detail: '합계표 엑셀 업로드',
    },
    {
      id: 'bank',
      state: 'MANUAL',
      detail: '엑셀 업로드',
    },
    {
      id: 'edi856',
      state: 'MANUAL',
      detail: '파일 다운로드 — 자동 전송 준비 중',
    },
    {
      id: 'webhook',
      state: 'PREPARING',
      detail: '개발 중 — 파트너사 연동 준비 중',
    },
    {
      id: 'public_api',
      state: 'PREPARING',
      detail: '개발 중 — REST API 릴리즈 예정',
    },
    {
      id: 'export',
      state: 'CONNECTED',
      detail: '설정 > 데이터 내보내기',
    },
    {
      id: 'backup',
      state: backupBucketConfigured ? 'CONNECTED' : 'NOT_CONNECTED',
      detail: backupBucketConfigured ? '자동 스냅샷 백업 켜짐' : '운영자 설정 필요',
    },
  ];
}
