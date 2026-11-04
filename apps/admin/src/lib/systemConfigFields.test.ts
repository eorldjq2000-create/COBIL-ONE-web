import { describe, it, expect } from 'vitest';
import { NON_SECRET, maskConfigData } from './systemConfigFields';

describe('systemConfigFields', () => {
  it('checks NON_SECRET inclusion and exclusion', () => {
    expect(NON_SECRET.has('edi_relay_enabled')).toBe(true);
    expect(NON_SECRET.has('tracking_enabled')).toBe(true);
    expect(NON_SECRET.has('edi_relay_url')).toBe(false);
    expect(NON_SECRET.has('edi_relay_hmac_secret')).toBe(false);
  });

  it('masks secret string with value', () => {
    const masked = maskConfigData({
      secret_key: 'some-secret-string',
      edi_relay_url: 'some-url',
    });
    expect(masked.secret_key).toEqual({ __masked: true, hasValue: true });
    expect(masked.edi_relay_url).toEqual({ __masked: true, hasValue: true });
  });

  it('masks secret empty string with hasValue false', () => {
    const masked = maskConfigData({
      secret_key: '',
      whitespace_key: '   ',
    });
    expect(masked.secret_key).toEqual({ __masked: true, hasValue: false });
    expect(masked.whitespace_key).toEqual({ __masked: true, hasValue: false });
  });

  it('masks array with count and hasValue', () => {
    const masked = maskConfigData({
      secret_array: ['item1', 'item2'],
      empty_array: [],
    });
    expect(masked.secret_array).toEqual({ __masked: true, hasValue: true, count: 2 });
    expect(masked.empty_array).toEqual({ __masked: true, hasValue: false, count: 0 });
  });

  it('keeps non-secret fields in plaintext', () => {
    const masked = maskConfigData({
      edi_relay_enabled: true,
      tracking_enabled: false,
    });
    expect(masked.edi_relay_enabled).toBe(true);
    expect(masked.tracking_enabled).toBe(false);
  });
});
