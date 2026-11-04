import { describe, it, expect } from 'vitest';
import {
  touchesEdiRelay,
  validateEdiRelayUrl,
  validateEdiRelayConfig,
} from './ediRelayPolicy';

describe('ediRelayPolicy', () => {
  it('touchesEdiRelay detects keys and clearFields', () => {
    expect(touchesEdiRelay({ edi_relay_enabled: true })).toBe(true);
    expect(touchesEdiRelay({ edi_relay_url: 'https://example.com' })).toBe(true);
    expect(touchesEdiRelay({ edi_relay_hmac_secret: 'x' })).toBe(true);
    expect(touchesEdiRelay({ edi_relay_url: { __masked: true } })).toBe(true);
    expect(touchesEdiRelay({}, ['edi_relay_url'])).toBe(true);
    expect(touchesEdiRelay({ docId: 'global_apis', clearFields: ['tracking_enabled'] })).toBe(false);
    expect(touchesEdiRelay({ tracking_enabled: true })).toBe(false);
  });

  it('validateEdiRelayUrl rejects disallowed variations with correct reason', () => {
    expect(validateEdiRelayUrl(123)).toEqual({ ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'NOT_STRING' });
    expect(validateEdiRelayUrl('https://example.com/' + 'a'.repeat(2048))).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'TOO_LONG',
    });
    expect(validateEdiRelayUrl('//relay.example.com')).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'PARSE',
    });
    expect(validateEdiRelayUrl('http://relay.example.com')).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'NOT_HTTPS',
    });
    expect(validateEdiRelayUrl('ftp://x.com')).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'NOT_HTTPS',
    });
    expect(validateEdiRelayUrl('javascript:alert(1)')).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'NOT_HTTPS',
    });
    expect(validateEdiRelayUrl('https://user:pw@relay.example.com')).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'USERINFO',
    });
    expect(validateEdiRelayUrl('https://relay.example.com/?a=1')).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'QUERY_OR_HASH',
    });
    expect(validateEdiRelayUrl('https://relay.example.com#x')).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'QUERY_OR_HASH',
    });
    for (const ip of [
      'https://127.0.0.1', 'https://10.0.0.5', 'https://192.168.1.1',
      'https://172.16.0.1', 'https://169.254.169.254', 'https://[::1]',
      'https://[fd00::1]', 'https://2130706433', 'https://0x7f.1', 'https://0177.0.0.1',
    ]) {
      expect(validateEdiRelayUrl(ip)).toEqual({ ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'IP_LITERAL' });
    }
    expect(validateEdiRelayUrl('https://localhost')).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'LOCAL_HOST',
    });
    expect(validateEdiRelayUrl('https://a.localhost')).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'LOCAL_HOST',
    });
    expect(validateEdiRelayUrl('https://relay')).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'SINGLE_LABEL',
    });
    expect(validateEdiRelayUrl('https://relay.local')).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'PRIVATE_SUFFIX',
    });
    expect(validateEdiRelayUrl('https://relay.internal')).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'PRIVATE_SUFFIX',
    });
  });

  it('validateEdiRelayUrl allows valid URLs', () => {
    expect(validateEdiRelayUrl('https://edi-relay.example.com')).toEqual({ ok: true });
    expect(validateEdiRelayUrl('HTTPS://Relay.Example.COM:8443/v1')).toEqual({ ok: true });
    expect(validateEdiRelayUrl('https://relay.example.com.')).toEqual({ ok: true });
  });

  it('validateEdiRelayConfig validates fields and edge cases', () => {
    expect(validateEdiRelayConfig({ edi_relay_enabled: 'true' })).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_ENABLED',
    });
    expect(validateEdiRelayConfig({ edi_relay_enabled: 1 })).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_ENABLED',
    });
    expect(validateEdiRelayConfig({ edi_relay_enabled: null })).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_ENABLED',
    });

    expect(validateEdiRelayConfig({ edi_relay_url: { __masked: true } })).toEqual({ ok: true });
    expect(validateEdiRelayConfig({ edi_relay_url: '   ' })).toEqual({ ok: true });

    expect(validateEdiRelayConfig({ edi_relay_hmac_secret: 'a'.repeat(513) })).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_SECRET',
    });
    expect(validateEdiRelayConfig({ edi_relay_hmac_secret: null })).toEqual({
      ok: false, code: 'INVALID_EDI_RELAY_SECRET',
    });
    expect(validateEdiRelayConfig({ edi_relay_hmac_secret: { __masked: true } })).toEqual({ ok: true });
    expect(validateEdiRelayConfig({ edi_relay_hmac_secret: '   ' })).toEqual({ ok: true });
    expect(validateEdiRelayConfig({ edi_relay_hmac_secret: 'a' })).toEqual({ ok: true });
    expect(validateEdiRelayConfig({ edi_relay_hmac_secret: 'a'.repeat(512) })).toEqual({ ok: true });
  });
});
