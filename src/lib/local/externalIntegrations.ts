export const EXTERNAL_INTEGRATION_IDS = [
  'ai_assistant',
  'codef_hometax',
  'codef_bank',
  'popbill_tax_invoice',
] as const;

export type ExternalIntegrationId = (typeof EXTERNAL_INTEGRATION_IDS)[number];

export type IntegrationGateStatus = 'LOCKED' | 'BYOK_REQUIRED' | 'BYOK_INVALID' | 'READY';

export type ExternalIntegrationErrorCode =
  | 'EXTERNAL_INTEGRATION_LOCKED'
  | 'BYOK_KEY_REQUIRED'
  | 'BYOK_KEY_INVALID';

export interface LocalIntegrationsConfig {
  enabledIntegrations?: Partial<Record<ExternalIntegrationId, boolean>>;
  apiKeys?: Partial<Record<ExternalIntegrationId, string>>;
}

export interface ExternalIntegrationState {
  id: ExternalIntegrationId;
  label: string;
  provider: string;
  status: IntegrationGateStatus;
  requiresByok: true;
  message: string;
  maskedKey?: string;
}

export class ExternalIntegrationError extends Error {
  public readonly code: ExternalIntegrationErrorCode;
  public readonly integrationId: ExternalIntegrationId;

  constructor(
    code: ExternalIntegrationErrorCode,
    integrationId: ExternalIntegrationId,
    message: string
  ) {
    super(message);
    this.name = 'ExternalIntegrationError';
    this.code = code;
    this.integrationId = integrationId;
  }
}

interface IntegrationMeta {
  label: string;
  provider: string;
  keyPattern: RegExp;
}

const INTEGRATION_CATALOG: Record<ExternalIntegrationId, IntegrationMeta> = {
  ai_assistant: {
    label: 'AI 어시스턴트',
    provider: 'OpenAI / Anthropic (BYOK)',
    keyPattern: /^[A-Za-z0-9._:-]{12,256}$/,
  },
  codef_hometax: {
    label: '국세청 홈택스 연동',
    provider: 'CODEF (BYOK)',
    keyPattern: /^[A-Za-z0-9._:-]{12,256}$/,
  },
  codef_bank: {
    label: '은행 계좌 자동 조회',
    provider: 'CODEF (BYOK)',
    keyPattern: /^[A-Za-z0-9._:-]{12,256}$/,
  },
  popbill_tax_invoice: {
    label: '전자세금계산서 발행',
    provider: 'Popbill (BYOK)',
    keyPattern: /^[A-Za-z0-9._:-]{12,256}$/,
  },
};

function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 8) return '****';
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-4)}`;
}

export function getIntegrationStatus(
  id: ExternalIntegrationId,
  config?: LocalIntegrationsConfig
): ExternalIntegrationState {
  const meta = INTEGRATION_CATALOG[id];
  const isEnabled = config?.enabledIntegrations?.[id] === true;

  if (!isEnabled) {
    return {
      id,
      label: meta.label,
      provider: meta.provider,
      status: 'LOCKED',
      requiresByok: true,
      message: `${meta.label} 연동은 Local v1.0에서 잠금 상태입니다. 추후 업데이트 후 고객 API 키(BYOK)를 연결해 사용할 수 있습니다.`,
    };
  }

  const rawKey = config?.apiKeys?.[id]?.trim() ?? '';
  if (!rawKey) {
    return {
      id,
      label: meta.label,
      provider: meta.provider,
      status: 'BYOK_REQUIRED',
      requiresByok: true,
      message: `${meta.label} 연동을 사용하려면 고객 API 키(BYOK)를 입력해야 합니다.`,
    };
  }

  if (!meta.keyPattern.test(rawKey)) {
    return {
      id,
      label: meta.label,
      provider: meta.provider,
      status: 'BYOK_INVALID',
      requiresByok: true,
      message: `${meta.label} API 키 형식이 올바르지 않습니다.`,
    };
  }

  return {
    id,
    label: meta.label,
    provider: meta.provider,
    status: 'READY',
    requiresByok: true,
    message: `${meta.label} 연동이 준비되었습니다.`,
    maskedKey: maskApiKey(rawKey),
  };
}

export function listExternalIntegrations(
  config?: LocalIntegrationsConfig
): ExternalIntegrationState[] {
  return EXTERNAL_INTEGRATION_IDS.map((id) => getIntegrationStatus(id, config));
}

export function assertIntegrationReady(
  id: ExternalIntegrationId,
  config?: LocalIntegrationsConfig
): ExternalIntegrationState {
  const state = getIntegrationStatus(id, config);
  if (state.status === 'LOCKED') {
    throw new ExternalIntegrationError('EXTERNAL_INTEGRATION_LOCKED', id, state.message);
  }
  if (state.status === 'BYOK_REQUIRED') {
    throw new ExternalIntegrationError('BYOK_KEY_REQUIRED', id, state.message);
  }
  if (state.status === 'BYOK_INVALID') {
    throw new ExternalIntegrationError('BYOK_KEY_INVALID', id, state.message);
  }
  return state;
}
