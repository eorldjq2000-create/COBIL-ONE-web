import { describe, it, expect } from 'vitest';
import {
  isPopbillFieldName,
  findPopbillFields,
  validateCredentialsBody,
  needsStepUp,
  checkLiveTransition,
  normalizeMode,
  toStatusView,
  POPBILL_FIELDS,
  GLOBAL_APIS,
  WEBHOOK_GATE_RESULT,
} from './popbillConfig';

describe('popbillConfig Helpers', () => {
  it('constants match requirements', () => {
    expect(POPBILL_FIELDS.linkId).toBe('popbill_id');
    expect(POPBILL_FIELDS.secretEnc).toBe('popbill_auth_key_enc');
    expect(POPBILL_FIELDS.legacySecret).toBe('popbill_auth_key');
    expect(GLOBAL_APIS.collection).toBe('system_config');
    expect(GLOBAL_APIS.doc).toBe('global_apis');
    expect(WEBHOOK_GATE_RESULT).toBe('NONE');
  });

  it('isPopbillFieldName correctly checks prefix and formatting', () => {
    expect(isPopbillFieldName('popbill_id')).toBe(true);
    expect(isPopbillFieldName('POPBILL_ID')).toBe(true);
    expect(isPopbillFieldName('  popbill_x  ')).toBe(true);
    expect(isPopbillFieldName('popbill_')).toBe(true);

    expect(isPopbillFieldName('popbill')).toBe(false);
    expect(isPopbillFieldName('xpopbill_id')).toBe(false);
    expect(isPopbillFieldName('')).toBe(false);
    expect(isPopbillFieldName(123)).toBe(false);
    expect(isPopbillFieldName(null)).toBe(false);
    expect(isPopbillFieldName(undefined)).toBe(false);
  });

  it('findPopbillFields extracts distinct fields and ignores docId and clearFields key', () => {
    const payload = {
      docId: 'popbill_test',
      clearFields: ['popbill_unused'],
      popbill_id: 'sample',
      POPBILL_MODE: 'test',
      other_field: 123,
    };
    const clearFields = ['popbill_auth_key', 'popbill_id', 'other_clear'];
    const res = findPopbillFields(payload, clearFields);
    expect(res.sort()).toEqual(['POPBILL_MODE', 'popbill_auth_key', 'popbill_id'].sort());
  });

  it('validateCredentialsBody validates link_id, secret_key, mode, confirm_live and rejects unknown keys', () => {
    // Normal combinations
    expect(validateCredentialsBody({ link_id: 'link123' })).toEqual({
      ok: true,
      data: { link_id: 'link123', confirm_live: false },
    });
    expect(validateCredentialsBody({ secret_key: 'a'.repeat(16) })).toEqual({
      ok: true,
      data: { secret_key: 'a'.repeat(16), confirm_live: false },
    });
    expect(validateCredentialsBody({ mode: 'live', confirm_live: true })).toEqual({
      ok: true,
      data: { mode: 'live', confirm_live: true },
    });

    // Rejections
    expect(validateCredentialsBody({})).toEqual({ ok: false });
    expect(validateCredentialsBody({ confirm_live: true })).toEqual({ ok: false });
    expect(validateCredentialsBody({ link_id: 'a', unknown: 1 })).toEqual({ ok: false });
    expect(validateCredentialsBody(null)).toEqual({ ok: false });
    expect(validateCredentialsBody([])).toEqual({ ok: false });
    expect(validateCredentialsBody('body')).toEqual({ ok: false });
    expect(validateCredentialsBody({ link_id: 'a', confirm_live: 'true' as any })).toEqual({ ok: false });

    // link_id validation: 0, 1, 64, 65, korean, space
    expect(validateCredentialsBody({ link_id: '' })).toEqual({ ok: false });
    expect(validateCredentialsBody({ link_id: 'a' })).toEqual({ ok: true, data: { link_id: 'a', confirm_live: false } });
    expect(validateCredentialsBody({ link_id: 'a'.repeat(64) })).toEqual({ ok: true, data: { link_id: 'a'.repeat(64), confirm_live: false } });
    expect(validateCredentialsBody({ link_id: 'a'.repeat(65) })).toEqual({ ok: false });
    expect(validateCredentialsBody({ link_id: '한글id' })).toEqual({ ok: false });
    expect(validateCredentialsBody({ link_id: 'id with space' })).toEqual({ ok: false });

    // secret_key validation: 15, 16, 128, 129, space, korean
    expect(validateCredentialsBody({ secret_key: 's'.repeat(15) })).toEqual({ ok: false });
    expect(validateCredentialsBody({ secret_key: 's'.repeat(16) })).toEqual({ ok: true, data: { secret_key: 's'.repeat(16), confirm_live: false } });
    expect(validateCredentialsBody({ secret_key: 's'.repeat(128) })).toEqual({ ok: true, data: { secret_key: 's'.repeat(128), confirm_live: false } });
    expect(validateCredentialsBody({ secret_key: 's'.repeat(129) })).toEqual({ ok: false });
    expect(validateCredentialsBody({ secret_key: 's'.repeat(16) + ' space' })).toEqual({ ok: false });
    expect(validateCredentialsBody({ secret_key: 's'.repeat(16) + '한글' })).toEqual({ ok: false });

    // mode validation
    expect(validateCredentialsBody({ mode: 'TEST' as any })).toEqual({ ok: false });
    expect(validateCredentialsBody({ mode: 'prod' as any })).toEqual({ ok: false });
    expect(validateCredentialsBody({ mode: 1 as any })).toEqual({ ok: false });
  });

  it('needsStepUp detects presence of link_id, secret_key, or mode', () => {
    expect(needsStepUp({})).toBe(false);
    expect(needsStepUp({ link_id: 'abc' })).toBe(true);
    expect(needsStepUp({ secret_key: 'xyz' })).toBe(true);
    expect(needsStepUp({ mode: 'test' })).toBe(true);
  });

  it('checkLiveTransition enforces confirm_live and keys requirements', () => {
    expect(checkLiveTransition({ mode: 'test' }, {})).toBeNull();
    expect(checkLiveTransition({ mode: 'live', confirm_live: false }, {})).toBe('LIVE_CONFIRM_REQUIRED');
    expect(checkLiveTransition({ mode: 'live' }, {})).toBe('LIVE_CONFIRM_REQUIRED');

    // Missing keys
    expect(checkLiveTransition({ mode: 'live', confirm_live: true, link_id: 'link' }, {})).toBe('LIVE_REQUIRES_KEYS');
    expect(checkLiveTransition({ mode: 'live', confirm_live: true, secret_key: 's'.repeat(16) }, {})).toBe('LIVE_REQUIRES_KEYS');

    // Keys provided in body
    expect(checkLiveTransition({ mode: 'live', confirm_live: true, link_id: 'link', secret_key: 's'.repeat(16) }, {})).toBeNull();

    // Keys present in current doc
    const current = { popbill_id: 'exist_id', popbill_auth_key_enc: 'exist_enc' };
    expect(checkLiveTransition({ mode: 'live', confirm_live: true }, current)).toBeNull();
    expect(checkLiveTransition({ mode: 'live', confirm_live: true, link_id: 'new_id' }, current)).toBeNull();
  });

  it('normalizeMode and toStatusView produce safe, clean status object', () => {
    expect(normalizeMode('live')).toBe('live');
    expect(normalizeMode('test')).toBe('test');
    expect(normalizeMode('unknown')).toBe('test');
    expect(normalizeMode(undefined)).toBe('test');

    const emptyView = toStatusView(undefined);
    expect(emptyView).toEqual({
      has_link_id: false,
      has_secret: false,
      mode: 'test',
      webhook_enabled: false,
    });
    expect(Object.keys(emptyView).sort()).toEqual(['has_link_id', 'has_secret', 'mode', 'webhook_enabled'].sort());

    const filledView = toStatusView({
      popbill_id: 'my_id',
      popbill_auth_key_enc: 'enc_secret',
      popbill_mode: 'live',
      popbill_webhook_enabled: true,
      popbill_auth_key: 'legacy_plain_should_not_leak',
    });
    expect(filledView).toEqual({
      has_link_id: true,
      has_secret: true,
      mode: 'live',
      webhook_enabled: true,
    });
    expect(Object.keys(filledView).sort()).toEqual(['has_link_id', 'has_secret', 'mode', 'webhook_enabled'].sort());
  });
});
