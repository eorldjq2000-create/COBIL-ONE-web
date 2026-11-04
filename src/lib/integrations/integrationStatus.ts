export type IntegrationState = 'CONNECTED' | 'MANUAL' | 'NOT_CONNECTED' | 'PREPARING';

export interface IntegrationRow {
  id: string;
  state: IntegrationState;
  detail: string;
  parcel?: {
    tracking_provider: 'taekbae' | 'sweettracker' | null;
    approved_contracts: number;
  };
}

export interface BuildIntegrationRowsInput {
  trackingConfigured: boolean;
  dhlKey: boolean;
  fedexKey: boolean;
  codefCardEnabled: boolean;
  codefCardConnected: boolean;
  vatProvider: string | null;
  backupBucketConfigured: boolean;
  taxInvoiceProvider?: 'live' | 'test' | 'mock' | null;
  publicApiEnabled?: boolean;
  webhookEnabled?: boolean;
  planPaid?: boolean;
  activeApiKeys?: number;
  activeEndpoints?: number;
  webhookFailing?: boolean;
  webhookKeyConfigured?: boolean;
  ediRelayEnabled?: boolean;
  ediSftpPartners?: number;
  parcel?: {
    trackingProvider: 'taekbae' | 'sweettracker' | null;
    approvedContracts: number;
  };
  bankAutoEnabled?: boolean;
  bankConnected?: boolean;
  bankAccountCount?: number;
  hometaxConnected?: boolean;
  hometaxConfigured?: boolean;
  hometaxCertRegistered?: boolean;
}

function taxInvoiceRow(mode: BuildIntegrationRowsInput['taxInvoiceProvider']): IntegrationRow {
  if (mode === 'live') return { id: 'tax_invoice', state: 'CONNECTED', detail: '팝빌 자동 발행 연결됨' };
  if (mode === 'test') return { id: 'tax_invoice', state: 'CONNECTED', detail: '팝빌 시험 모드 — 국세청 미전송' };
  if (mode === 'mock') return { id: 'tax_invoice', state: 'MANUAL', detail: '모의 발행만 가능 — 국세청 미전송' };
  return { id: 'tax_invoice', state: 'MANUAL', detail: '대장 등록 — 국세청 미전송, 자동 발행 준비 중' };
}

function ediRow(relayEnabled?: boolean, sftpPartners?: number): IntegrationRow {
  if (!relayEnabled) return { id: 'edi', state: 'MANUAL', detail: '포털 양식' };
  const partners = typeof sftpPartners === 'number' ? sftpPartners : 0;
  if (partners >= 1) return { id: 'edi', state: 'CONNECTED', detail: '중계 서버 자동 전송' };
  return { id: 'edi', state: 'NOT_CONNECTED', detail: '거래처 등록 필요' };
}

function bankRow(bankAutoEnabled?: boolean, bankConnected?: boolean, bankAccountCount?: number): IntegrationRow {
  const count = typeof bankAccountCount === 'number' ? bankAccountCount : (bankConnected ? 1 : 0);
  if (bankConnected && count >= 1) {
    return { id: 'bank', state: 'CONNECTED', detail: '자동 수집' };
  }
  if (bankAutoEnabled) {
    return { id: 'bank', state: 'NOT_CONNECTED', detail: '계좌 연결 필요' };
  }
  return { id: 'bank', state: 'MANUAL', detail: '엑셀 업로드' };
}

function hometaxRow(hometaxConnected?: boolean, hometaxConfigured?: boolean, hometaxCertRegistered?: boolean): IntegrationRow {
  const isConnected = Boolean(hometaxConnected || (hometaxConfigured && hometaxCertRegistered));
  if (isConnected) {
    return { id: 'hometax', state: 'CONNECTED', detail: '팝빌 홈택스 수집' };
  }
  if (hometaxConfigured && hometaxCertRegistered === false) {
    return { id: 'hometax', state: 'NOT_CONNECTED', detail: '인증서 등록 필요' };
  }
  return { id: 'hometax', state: 'MANUAL', detail: '합계표 엑셀 업로드' };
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

  const publicApiEnabled = Boolean(input.publicApiEnabled);
  const webhookEnabled = Boolean(input.webhookEnabled);
  const planPaid = Boolean(input.planPaid);
  const activeApiKeys = typeof input.activeApiKeys === 'number' ? input.activeApiKeys : 0;
  const activeEndpoints = typeof input.activeEndpoints === 'number' ? input.activeEndpoints : 0;
  const webhookFailing = Boolean(input.webhookFailing);
  const webhookKeyConfigured = Boolean(input.webhookKeyConfigured);

  let publicApiState: IntegrationState = 'CONNECTED';
  let publicApiDetail = 'API 키 사용 중';
  if (!publicApiEnabled) {
    publicApiState = 'PREPARING';
    publicApiDetail = '개발 중 — REST API 릴리즈 예정';
  } else if (!planPaid) {
    publicApiState = 'NOT_CONNECTED';
    publicApiDetail = '유료 요금제에서 사용 가능';
  } else if (activeApiKeys <= 0) {
    publicApiState = 'NOT_CONNECTED';
    publicApiDetail = 'API 키 발급 필요';
  }

  let webhookState: IntegrationState = 'CONNECTED';
  let webhookDetail = '엔드포인트 연결됨';
  if (!webhookEnabled) {
    webhookState = 'PREPARING';
    webhookDetail = '개발 중 — 파트너사 연동 준비 중';
  } else if (!planPaid) {
    webhookState = 'NOT_CONNECTED';
    webhookDetail = '유료 요금제에서 사용 가능';
  } else if (!webhookKeyConfigured) {
    webhookState = 'NOT_CONNECTED';
    webhookDetail = '운영자 설정 필요';
  } else if (activeEndpoints <= 0) {
    webhookState = 'NOT_CONNECTED';
    webhookDetail = '엔드포인트 등록 필요';
  } else if (webhookFailing) {
    webhookState = 'NOT_CONNECTED';
    webhookDetail = '전송 실패 — 확인 필요';
  }

  return [
    {
      id: 'parcel',
      state: trackingConfigured ? 'CONNECTED' : 'NOT_CONNECTED',
      detail: trackingConfigured ? '글로벌 API 키 연결됨' : '운영자 설정 필요',
      ...(input.parcel
        ? {
            parcel: {
              tracking_provider: input.parcel.trackingProvider,
              approved_contracts: input.parcel.approvedContracts,
            },
          }
        : {}),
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
    taxInvoiceRow(input.taxInvoiceProvider),
    hometaxRow(input.hometaxConnected, input.hometaxConfigured, input.hometaxCertRegistered),
    bankRow(input.bankAutoEnabled, input.bankConnected, input.bankAccountCount),
    ediRow(input.ediRelayEnabled, input.ediSftpPartners),
    {
      id: 'webhook',
      state: webhookState,
      detail: webhookDetail,
    },
    {
      id: 'public_api',
      state: publicApiState,
      detail: publicApiDetail,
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
