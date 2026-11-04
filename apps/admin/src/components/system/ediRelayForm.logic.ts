import { validateEdiRelayUrl, UrlReason } from '@/lib/ediRelayPolicy';

export interface ServerRelayConfig {
  enabled: boolean;
  hasUrl: boolean;
  hasSecret: boolean;
}

export function fromServer(data: any): ServerRelayConfig {
  return {
    enabled: data?.edi_relay_enabled === true,
    hasUrl: data?.edi_relay_url?.hasValue === true,
    hasSecret: data?.edi_relay_hmac_secret?.hasValue === true,
  };
}

export interface RelayForm {
  enabled: boolean;
  urlInput: string;
  secretInput: string;
}

export function buildRelayPayload(
  form: RelayForm,
  server: ServerRelayConfig
): { payload: Record<string, unknown>; changed: string[] } {
  const payload: Record<string, unknown> = { docId: 'global_apis' };
  const changed: string[] = [];

  if (form.enabled !== server.enabled) {
    payload.edi_relay_enabled = form.enabled;
    changed.push('edi_relay_enabled');
  }

  const trimmedUrl = form.urlInput.trim();
  if (trimmedUrl !== '') {
    payload.edi_relay_url = trimmedUrl;
    changed.push('edi_relay_url');
  }

  const trimmedSecret = form.secretInput.trim();
  if (trimmedSecret !== '') {
    payload.edi_relay_hmac_secret = trimmedSecret;
    changed.push('edi_relay_hmac_secret');
  }

  return { payload, changed };
}

export function enableBlockedReason(
  form: RelayForm,
  server: ServerRelayConfig
): string | null {
  if (!form.enabled) return null;
  const noUrl = !server.hasUrl && form.urlInput.trim() === '';
  const noSecret = !server.hasSecret && form.secretInput.trim() === '';
  if (noUrl || noSecret) {
    return '주소와 서명 비밀값을 먼저 입력하세요';
  }
  return null;
}

export function urlProblemText(urlInput: string): string | null {
  if (!urlInput || urlInput.trim() === '') return null;
  const res = validateEdiRelayUrl(urlInput);
  if (res.ok) return null;

  switch (res.reason) {
    case 'NOT_HTTPS':
      return 'https 주소만 쓸 수 있습니다';
    case 'IP_LITERAL':
      return 'IP 주소는 쓸 수 없습니다(도메인 사용)';
    case 'LOCAL_HOST':
    case 'SINGLE_LABEL':
    case 'PRIVATE_SUFFIX':
      return '내부망·사설 주소는 쓸 수 없습니다';
    case 'USERINFO':
      return '주소에 계정 정보를 넣을 수 없습니다';
    case 'QUERY_OR_HASH':
      return '? 또는 # 뒤 내용은 쓸 수 없습니다';
    case 'TOO_LONG':
    case 'PARSE':
    case 'NOT_STRING':
    default:
      return '주소 형식이 올바르지 않습니다';
  }
}

export function canSaveRelay(
  form: RelayForm,
  server: ServerRelayConfig,
  isSuperAdmin: boolean,
  saving: boolean
): boolean {
  if (!isSuperAdmin || saving) return false;
  const { changed } = buildRelayPayload(form, server);
  if (changed.length === 0) return false;
  if (urlProblemText(form.urlInput) !== null) return false;
  if (form.secretInput.trim().length > 512) return false;
  if (enableBlockedReason(form, server) !== null) return false;
  return true;
}

export function relayErrorText(code: string, detail: string): string {
  switch (code) {
    case 'AUTH_FORBIDDEN':
      return '최고 관리자만 바꿀 수 있습니다';
    case 'INVALID_EDI_RELAY_URL': {
      switch (detail as UrlReason) {
        case 'NOT_HTTPS':
          return 'https 주소만 쓸 수 있습니다';
        case 'IP_LITERAL':
          return 'IP 주소는 쓸 수 없습니다(도메인 사용)';
        case 'LOCAL_HOST':
        case 'SINGLE_LABEL':
        case 'PRIVATE_SUFFIX':
          return '내부망·사설 주소는 쓸 수 없습니다';
        case 'USERINFO':
          return '주소에 계정 정보를 넣을 수 없습니다';
        case 'QUERY_OR_HASH':
          return '? 또는 # 뒤 내용은 쓸 수 없습니다';
        case 'TOO_LONG':
        case 'PARSE':
        case 'NOT_STRING':
        default:
          return '주소 형식이 올바르지 않습니다';
      }
    }
    case 'INVALID_EDI_RELAY_ENABLED':
      return '사용 여부 값이 올바르지 않습니다';
    case 'INVALID_EDI_RELAY_SECRET':
      return '서명 비밀값은 1~512자로 입력하세요';
    case 'RATE_LIMIT_EXCEEDED':
      return '잠시 뒤 다시 시도하세요';
    case 'AUTH_MISSING':
    case 'AUTH_INVALID':
      return '다시 로그인하세요';
    default:
      return '저장하지 못했습니다';
  }
}
