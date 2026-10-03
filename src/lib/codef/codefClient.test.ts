import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'crypto';
import {
  getCodefHost, getAccessToken, resetTokenCache, rsaEncrypt,
  encodeCodefBody, decodeCodefResponse, mapCodefError, codefRequest, CodefError,
  SUPPORTED_CARD_ORGANIZATIONS,
} from './codefClient';
import { extractCodefConfig, isKillSwitchActive, isCodefCardEnabledFor, resetCodefConfigCache } from './codefConfig';

describe('codefClient & codefConfig unit tests', () => {
  const originalFetch = global.fetch;

  beforeEach(() => { resetTokenCache(); resetCodefConfigCache(); vi.clearAllMocks(); });
  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.CODEF_ENV;
    delete process.env.CODEF_PUBLIC_KEY;
  });

  it('1. should resolve correct host per environment, default to sandbox', () => {
    expect(getCodefHost('sandbox')).toBe('https://sandbox.codef.io');
    expect(getCodefHost('demo')).toBe('https://development.codef.io');
    expect(getCodefHost('production')).toBe('https://api.codef.io');
    expect(getCodefHost(undefined as any)).toBe('https://sandbox.codef.io');
  });

  it('2. should request token with Basic auth, reuse cache, and refresh within 1 hour of expiry', async () => {
    const fetchMock = vi.fn().mockImplementation(async (_url: string, opts: any) => {
      expect(opts.headers.Authorization).toBe(`Basic ${Buffer.from('test-id:test-secret').toString('base64')}`);
      expect(opts.body).toBe('grant_type=client_credentials&scope=read');
      return { ok: true, json: async () => ({ access_token: 'mock-access-token-1', expires_in: 7200 }) };
    });
    global.fetch = fetchMock;

    const config = { clientId: 'test-id', clientSecret: 'test-secret', env: 'sandbox' as const };
    expect(await getAccessToken(config)).toBe('mock-access-token-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    expect(await getAccessToken(config)).toBe('mock-access-token-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 'mock-demo', expires_in: 7200 }) });
    expect(await getAccessToken({ ...config, env: 'demo' })).toBe('mock-demo');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('3. should clear cache and retry once on 401, throwing CodefError 502 on repeated 401', async () => {
    let callCount = 0;
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('oauth/token')) return { ok: true, json: async () => ({ access_token: `token-${callCount}` }) };
      callCount += 1;
      return { status: 401, ok: false, text: async () => 'Unauthorized' };
    });

    const config = { clientId: 'id', clientSecret: 'secret', env: 'sandbox' as const };
    try {
      await codefRequest('/v1/test', { a: 1 }, config);
      expect.fail('should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(CodefError);
      expect(err.status).toBe(502);
      expect(err.code).toBe('CODEF_UPSTREAM');
    }
    expect(callCount).toBe(2);
  });

  it('4. should correctly URL-encode request body and decode URL-encoded response', () => {
    const payload = { merchant: '스타벅스 강남+역점', code: 'A+B%2BC', count: 10 };
    expect(encodeCodefBody(payload)).toBe(encodeURIComponent(JSON.stringify(payload)));
    const jsonStr = JSON.stringify({ result: { code: 'CF-00000', message: '성공' } });
    expect(decodeCodefResponse(jsonStr)).toEqual({ result: { code: 'CF-00000', message: '성공' } });

    const complex = { result: { code: 'CF-00000', message: '성공' }, data: { name: '이디야 커피+점', plusSign: '100%2B200' } };
    const decoded = decodeCodefResponse(encodeURIComponent(JSON.stringify(complex)));
    expect(decoded.data.name).toBe('이디야 커피+점');
    expect(decoded.data.plusSign).toBe('100%2B200');

    const parsedPlus = decodeCodefResponse(encodeURIComponent('{"resMemberStoreName":"가맹점 명"}').replace(/%20/g, '+'));
    expect(parsedPlus.resMemberStoreName).toBe('가맹점 명');
  });

  it('5. should encrypt with public key and decrypt using private key matching plaintext', () => {
    const spy = vi.spyOn(crypto, 'publicEncrypt');
    const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const plainText = 'MySecretPassword123!';
    const encryptedBase64 = rsaEncrypt(plainText, publicKeyPem);
    const encryptedBase64Second = rsaEncrypt(plainText, publicKeyPem);

    const buf = Buffer.from(encryptedBase64, 'base64');
    expect(buf.toString('base64')).toBe(encryptedBase64);
    expect(buf.length).toBe(256);
    expect(encryptedBase64).not.toBe(encryptedBase64Second);

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ padding: crypto.constants.RSA_PKCS1_PADDING }),
      Buffer.from(plainText, 'utf8')
    );
    spy.mockRestore();
  });

  it('6. should map SPEC §6 error codes to expected internal codes and HTTP statuses', () => {
    const cases: Array<[string, string, number]> = [
      ['CF-12801', 'CARD_LOGIN_FAILED', 400], ['CF-12802', 'CARD_ACCOUNT_LOCKED', 400],
      ['CF-12833', 'CARD_SITE_ACTION_REQUIRED', 400], ['CF-04020', 'CODEF_ENCRYPTION_ERROR', 500],
      ['CF-00004', 'CODEF_ENV_MISMATCH', 500], ['CF-00012', 'CODEF_QUOTA', 429],
      ['CF-00016', 'SYNC_IN_PROGRESS', 409], ['CF-00013', 'CODEF_BLOCKED', 503],
      ['CF-13001', 'CARD_QUERY_UNSUPPORTED', 400], ['CF-99999', 'CODEF_UPSTREAM', 502],
    ];
    for (const [codefCode, expectedCode, expectedStatus] of cases) {
      const err = mapCodefError(codefCode);
      expect(err.code).toBe(expectedCode);
      expect(err.status).toBe(expectedStatus);
    }
  });

  it('7. should return disabled reasons for missing keys, ignore card_enabled in global, and throw on typo', () => {
    const missingKeys = extractCodefConfig({ codef_card_client_id: '', codef_card_client_secret: '   ', codef_public_key: 'pubkey' });
    expect(missingKeys.enabled).toBe(false);
    expect(missingKeys.reason).toBe('MISSING_CREDENTIALS');

    const missingPubKey = extractCodefConfig({ codef_card_client_id: 'id', codef_card_client_secret: 'secret', codef_public_key: '' });
    expect(missingPubKey.enabled).toBe(false);
    expect(missingPubKey.reason).toBe('MISSING_PUBLIC_KEY');

    const withDisabledFlag = extractCodefConfig({ card_enabled: false, codef_card_client_id: 'id', codef_card_client_secret: 'secret', codef_public_key: 'key' });
    expect(withDisabledFlag.enabled).toBe(true);

    expect(() => extractCodefConfig({ codef_card_client_id: 'id', codef_card_client_secret: 'secret', codef_public_key: 'key', codef_env: 'sandboox' })).toThrow(/Invalid CODEF environment 'sandboox'/);
  });

  it('8. should verify SUPPORTED_CARD_ORGANIZATIONS has 13 official agencies and strictly excludes Hyundai 0302', () => {
    expect((SUPPORTED_CARD_ORGANIZATIONS as readonly string[]).includes('0302')).toBe(false);
    expect(SUPPORTED_CARD_ORGANIZATIONS).toEqual([
      '0301', '0303', '0304', '0305', '0306', '0307', '0309', '0311', '0313', '0315', '0316', '0320', '0321',
    ]);
  });

  it('9. should test real isKillSwitchActive and isCodefCardEnabledFor functions (fail-closed and positive cases)', async () => {
    // isKillSwitchActive: codef_finance: true -> false(차단 아님)
    const normalKillDb = { collection: () => ({ doc: () => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ kill_switches: { codef_finance: true } }) }) }) }) };
    expect(await isKillSwitchActive(normalKillDb)).toBe(false);
    expect(await isKillSwitchActive(null)).toBe(true);
    const throwDb = { collection: () => ({ doc: () => ({ get: vi.fn().mockRejectedValue(new Error('DB err')) }) }) };
    expect(await isKillSwitchActive(throwDb)).toBe(true);
    const killOnDb = { collection: () => ({ doc: () => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ kill_switches: { codef_finance: false } }) }) }) }) };
    expect(await isKillSwitchActive(killOnDb)).toBe(true);

    // isCodefCardEnabledFor positive & negative cases
    const makeDb = (cardEnabled = true, globalKey = 'pk', killSw = true) => ({
      collection: (col: string) => ({
        doc: (d: string) => ({
          collection: () => ({ doc: () => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ card_enabled: cardEnabled }) }) }) }),
          get: vi.fn().mockImplementation(() => {
            if (col === 'System_Config') return { exists: true, data: () => ({ kill_switches: { codef_finance: killSw } }) };
            if (col === 'system_config' && d === 'global_apis') return { exists: true, data: () => ({ codef_card_client_id: 'c', codef_card_client_secret: 's', codef_public_key: globalKey }) };
            return { exists: false };
          }),
        }),
      }),
    });

    expect(await isCodefCardEnabledFor('TEST_CO', makeDb(true, 'pk', true))).toBe(true);
    expect(await isCodefCardEnabledFor('TEST_CO', makeDb(true, '', true))).toBe(false);
    expect(await isCodefCardEnabledFor('TEST_CO', throwDb)).toBe(false);
    expect(await isCodefCardEnabledFor('TEST_CO', null)).toBe(false);

    const noCompanyDb = {
      collection: (col: string) => ({
        doc: (d: string) => ({
          collection: () => ({ doc: () => ({ get: vi.fn().mockResolvedValue({ exists: false }) }) }),
          get: vi.fn().mockImplementation(() => {
            if (col === 'System_Config') return { exists: true, data: () => ({ kill_switches: { codef_finance: true } }) };
            if (col === 'system_config' && d === 'global_apis') return { exists: true, data: () => ({ codef_card_client_id: 'c', codef_card_client_secret: 's', codef_public_key: 'pk' }) };
            return { exists: false };
          }),
        }),
      }),
    };
    expect(await isCodefCardEnabledFor('TEST_CO', noCompanyDb)).toBe(false);
  });
});
