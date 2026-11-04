import { describe, it, expect } from 'vitest';
import {
  PARCEL_CONFIG_FIELDS,
  PARCEL_PUBLIC_FIELDS,
  PARCEL_SECRET_FIELDS,
  touchesParcelConfig,
  validateParcelConfig,
} from './parcelConfigPolicy';

describe('parcelConfigPolicy', () => {
  describe('constants & touchesParcelConfig', () => {
    it('1: constants should match expected specifications', () => {
      expect(PARCEL_CONFIG_FIELDS).toHaveLength(5);
      expect(PARCEL_PUBLIC_FIELDS).toEqual(['tracking_provider', 'parcel_mode']);
      expect(PARCEL_SECRET_FIELDS).toEqual([
        'sweettracker_api_key',
        'goodsflow_api_key',
        'epost_service_key',
      ]);
    });

    it('2: touchesParcelConfig detects parcel fields in payload or clearFields', () => {
      expect(touchesParcelConfig({ tracking_provider: 'taekbae' })).toBe(true);
      expect(touchesParcelConfig({ sweettracker_api_key: 'test-value-1' })).toBe(true);
      expect(touchesParcelConfig({ other_key: 'value' })).toBe(false);
      expect(touchesParcelConfig({}, ['sweettracker_api_key'])).toBe(true);
      expect(touchesParcelConfig({}, ['other_field'])).toBe(false);
      expect(touchesParcelConfig(null, null)).toBe(false);
    });
  });

  describe('validateParcelConfig - provider & mode validations', () => {
    it('3: rejects invalid tracking_provider', () => {
      const res = validateParcelConfig({ tracking_provider: 'invalid_provider' });
      expect(res).toEqual({ ok: false, code: 'INVALID_TRACKING_PROVIDER' });
    });

    it('4: accepts valid tracking_provider (taekbae, sweettracker with key)', () => {
      expect(validateParcelConfig({ tracking_provider: 'taekbae' })).toEqual({ ok: true });
      expect(
        validateParcelConfig({
          tracking_provider: 'sweettracker',
          sweettracker_api_key: 'test-value-1',
        })
      ).toEqual({ ok: true });
    });

    it('5: rejects invalid parcel_mode', () => {
      const res = validateParcelConfig({ parcel_mode: 'staging' });
      expect(res).toEqual({ ok: false, code: 'INVALID_PARCEL_MODE' });
    });

    it('6: accepts valid parcel_mode (test, live)', () => {
      expect(validateParcelConfig({ parcel_mode: 'test' })).toEqual({ ok: true });
      expect(validateParcelConfig({ parcel_mode: 'live' })).toEqual({ ok: true });
    });
  });

  describe('validateParcelConfig - secret keys & sweettracker requirement', () => {
    it('7: validates secret keys format and passes empty strings', () => {
      expect(
        validateParcelConfig({
          sweettracker_api_key: '',
          goodsflow_api_key: '',
          epost_service_key: '',
        })
      ).toEqual({ ok: true });

      expect(
        validateParcelConfig({
          goodsflow_api_key: 'a'.repeat(513),
        })
      ).toEqual({ ok: false, code: 'INVALID_PARCEL_KEY' });

      expect(
        validateParcelConfig({
          goodsflow_api_key: 12345 as any,
        })
      ).toEqual({ ok: false, code: 'INVALID_PARCEL_KEY' });

      expect(
        validateParcelConfig({
          goodsflow_api_key: { __masked: true },
        })
      ).toEqual({ ok: true });
    });

    it('8: rejects sweettracker without key in both payload and current', () => {
      const res = validateParcelConfig({ tracking_provider: 'sweettracker' }, {});
      expect(res).toEqual({ ok: false, code: 'PARCEL_KEY_REQUIRED' });
    });

    it('9: accepts sweettracker if current document already has a key', () => {
      const res = validateParcelConfig(
        { tracking_provider: 'sweettracker' },
        { sweettracker_api_key: 'test-value-1' }
      );
      expect(res).toEqual({ ok: true });
    });

    it('10: rejects sweettracker if key is cleared via clearFields', () => {
      const res = validateParcelConfig(
        { tracking_provider: 'sweettracker' },
        { sweettracker_api_key: 'test-value-1' },
        ['sweettracker_api_key']
      );
      expect(res).toEqual({ ok: false, code: 'PARCEL_KEY_REQUIRED' });
    });

    it('11: rejects when effective provider is sweettracker in current and clearFields removes key', () => {
      const res = validateParcelConfig(
        {},
        { tracking_provider: 'sweettracker', sweettracker_api_key: 'test-value-1' },
        ['sweettracker_api_key']
      );
      expect(res).toEqual({ ok: false, code: 'PARCEL_KEY_REQUIRED' });
    });
  });
});
