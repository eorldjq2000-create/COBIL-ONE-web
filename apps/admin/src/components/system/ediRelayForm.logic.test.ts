import { describe, it, expect } from 'vitest';
import {
  fromServer,
  buildRelayPayload,
  enableBlockedReason,
  urlProblemText,
  canSaveRelay,
  relayErrorText,
} from './ediRelayForm.logic';

describe('ediRelayForm.logic', () => {
  const emptyServer = { enabled: false, hasUrl: false, hasSecret: false };

  it('fromServer correctly maps server response with masking', () => {
    expect(fromServer({})).toEqual(emptyServer);
    expect(
      fromServer({
        edi_relay_enabled: true,
        edi_relay_url: { __masked: true, hasValue: true },
        edi_relay_hmac_secret: { __masked: true, hasValue: false },
      })
    ).toEqual({ enabled: true, hasUrl: true, hasSecret: false });
  });

  it('buildRelayPayload covers: no change, url only, whitespace secret, all three', () => {
    // No change
    expect(buildRelayPayload({ enabled: false, urlInput: '', secretInput: '' }, emptyServer)).toEqual({
      payload: { docId: 'global_apis' },
      changed: [],
    });

    // URL only
    expect(
      buildRelayPayload({ enabled: false, urlInput: 'https://relay.example.com', secretInput: '' }, emptyServer)
    ).toEqual({
      payload: { docId: 'global_apis', edi_relay_url: 'https://relay.example.com' },
      changed: ['edi_relay_url'],
    });

    // Whitespace secret only -> no change
    expect(
      buildRelayPayload({ enabled: false, urlInput: '', secretInput: '   ' }, emptyServer)
    ).toEqual({
      payload: { docId: 'global_apis' },
      changed: [],
    });

    // All three
    expect(
      buildRelayPayload(
        { enabled: true, urlInput: 'https://relay.example.com', secretInput: 'sec-val' },
        emptyServer
      )
    ).toEqual({
      payload: {
        docId: 'global_apis',
        edi_relay_enabled: true,
        edi_relay_url: 'https://relay.example.com',
        edi_relay_hmac_secret: 'sec-val',
      },
      changed: ['edi_relay_enabled', 'edi_relay_url', 'edi_relay_hmac_secret'],
    });
  });

  it('enableBlockedReason checks 4 combinations', () => {
    // 1. Not enabled -> null
    expect(enableBlockedReason({ enabled: false, urlInput: '', secretInput: '' }, emptyServer)).toBeNull();

    // 2. Enabled, both missing -> error
    expect(enableBlockedReason({ enabled: true, urlInput: '', secretInput: '' }, emptyServer)).toBe(
      '주소와 서명 비밀값을 먼저 입력하세요'
    );

    // 3. Enabled, hasUrl on server but secret missing -> error
    expect(
      enableBlockedReason({ enabled: true, urlInput: '', secretInput: '' }, { enabled: false, hasUrl: true, hasSecret: false })
    ).toBe('주소와 서명 비밀값을 먼저 입력하세요');

    // 4. Enabled, hasUrl and hasSecret -> null
    expect(
      enableBlockedReason({ enabled: true, urlInput: '', secretInput: '' }, { enabled: false, hasUrl: true, hasSecret: true })
    ).toBeNull();
  });

  it('urlProblemText tests rejected variants and valid URL', () => {
    expect(urlProblemText('')).toBeNull();
    expect(urlProblemText('   ')).toBeNull();
    expect(urlProblemText('https://edi-relay.example.com')).toBeNull();

    expect(urlProblemText('http://relay.example.com')).toBe('https 주소만 쓸 수 있습니다');
    expect(urlProblemText('https://127.0.0.1')).toBe('IP 주소는 쓸 수 없습니다(도메인 사용)');
    expect(urlProblemText('https://192.168.1.1')).toBe('IP 주소는 쓸 수 없습니다(도메인 사용)');
    expect(urlProblemText('https://[::1]')).toBe('IP 주소는 쓸 수 없습니다(도메인 사용)');
    expect(urlProblemText('https://localhost')).toBe('내부망·사설 주소는 쓸 수 없습니다');
    expect(urlProblemText('https://relay.local')).toBe('내부망·사설 주소는 쓸 수 없습니다');
    expect(urlProblemText('https://relay')).toBe('내부망·사설 주소는 쓸 수 없습니다');
    expect(urlProblemText('https://user:pw@relay.example.com')).toBe('주소에 계정 정보를 넣을 수 없습니다');
    expect(urlProblemText('https://relay.example.com?query=1')).toBe('? 또는 # 뒤 내용은 쓸 수 없습니다');
    expect(urlProblemText('https://relay.example.com#hash')).toBe('? 또는 # 뒤 내용은 쓸 수 없습니다');
    expect(urlProblemText('not-a-url')).toBe('주소 형식이 올바르지 않습니다');
  });

  it('canSaveRelay truth table', () => {
    const validForm = { enabled: false, urlInput: 'https://relay.example.com', secretInput: 'sec' };
    expect(canSaveRelay(validForm, emptyServer, true, false)).toBe(true);

    // Not superAdmin
    expect(canSaveRelay(validForm, emptyServer, false, false)).toBe(false);

    // Saving
    expect(canSaveRelay(validForm, emptyServer, true, true)).toBe(false);

    // No change
    expect(canSaveRelay({ enabled: false, urlInput: '', secretInput: '' }, emptyServer, true, false)).toBe(false);

    // URL problem
    expect(canSaveRelay({ enabled: false, urlInput: 'http://relay.com', secretInput: '' }, emptyServer, true, false)).toBe(false);

    // Secret too long
    expect(canSaveRelay({ enabled: false, urlInput: '', secretInput: 'a'.repeat(513) }, emptyServer, true, false)).toBe(false);

    // Enabled blocked
    expect(canSaveRelay({ enabled: true, urlInput: 'https://relay.com', secretInput: '' }, emptyServer, true, false)).toBe(false);
  });

  it('relayErrorText handles all codes and details', () => {
    expect(relayErrorText('AUTH_FORBIDDEN', '')).toBe('최고 관리자만 바꿀 수 있습니다');
    expect(relayErrorText('INVALID_EDI_RELAY_URL', 'NOT_HTTPS')).toBe('https 주소만 쓸 수 있습니다');
    expect(relayErrorText('INVALID_EDI_RELAY_URL', 'IP_LITERAL')).toBe('IP 주소는 쓸 수 없습니다(도메인 사용)');
    expect(relayErrorText('INVALID_EDI_RELAY_URL', 'LOCAL_HOST')).toBe('내부망·사설 주소는 쓸 수 없습니다');
    expect(relayErrorText('INVALID_EDI_RELAY_URL', 'USERINFO')).toBe('주소에 계정 정보를 넣을 수 없습니다');
    expect(relayErrorText('INVALID_EDI_RELAY_URL', 'QUERY_OR_HASH')).toBe('? 또는 # 뒤 내용은 쓸 수 없습니다');
    expect(relayErrorText('INVALID_EDI_RELAY_URL', 'PARSE')).toBe('주소 형식이 올바르지 않습니다');
    expect(relayErrorText('INVALID_EDI_RELAY_ENABLED', '')).toBe('사용 여부 값이 올바르지 않습니다');
    expect(relayErrorText('INVALID_EDI_RELAY_SECRET', '')).toBe('서명 비밀값은 1~512자로 입력하세요');
    expect(relayErrorText('RATE_LIMIT_EXCEEDED', '')).toBe('잠시 뒤 다시 시도하세요');
    expect(relayErrorText('AUTH_MISSING', '')).toBe('다시 로그인하세요');
    expect(relayErrorText('AUTH_INVALID', '')).toBe('다시 로그인하세요');
    expect(relayErrorText('UNKNOWN', '')).toBe('저장하지 못했습니다');
  });
});
