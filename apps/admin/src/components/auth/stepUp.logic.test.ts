import { describe, it, expect, vi } from 'vitest';
import {
  validateStepUpCode,
  isStepUpRequired,
  stepUpMessage,
  runReauth,
  runVerify,
  StepUpErrorCode,
} from './stepUp.logic';

describe('stepUp.logic functions', () => {
  it('validateStepUpCode accepts only six-digit TOTP codes', () => {
    expect(validateStepUpCode('123456')).toEqual({ ok: true, code: '123456' });
    expect(validateStepUpCode('  654321  ')).toEqual({ ok: true, code: '654321' });
    expect(validateStepUpCode('12345')).toEqual({ ok: false });
    expect(validateStepUpCode('1234567')).toEqual({ ok: false });
    expect(validateStepUpCode('backup-code-123')).toEqual({ ok: false });
    expect(validateStepUpCode('')).toEqual({ ok: false });
    expect(validateStepUpCode('   ')).toEqual({ ok: false });
    expect(validateStepUpCode('a'.repeat(65))).toEqual({ ok: false });
    expect(validateStepUpCode(null as any)).toEqual({ ok: false });
  });

  it('isStepUpRequired accurately matches status 403 and STEP_UP_REQUIRED prefix', () => {
    expect(isStepUpRequired(403, { error: 'STEP_UP_REQUIRED: Need reauth' })).toBe(true);
    expect(isStepUpRequired(403, { error: 'OTHER_ERROR: Failed' })).toBe(false);
    expect(isStepUpRequired(401, { error: 'STEP_UP_REQUIRED: Need reauth' })).toBe(false);
    expect(isStepUpRequired(403, { error: 'PREFIX: STEP_UP_REQUIRED' })).toBe(false);
    expect(isStepUpRequired(403, { error: { message: 'STEP_UP_REQUIRED' } })).toBe(false);
    expect(isStepUpRequired(403, null)).toBe(false);
  });

  it('runReauth handles empty password, error on reauth, and token refresh order', async () => {
    const reauth = vi.fn().mockResolvedValue(undefined);
    const refreshToken = vi.fn().mockResolvedValue(undefined);

    // Empty password
    const r1 = await runReauth({ reauth, refreshToken }, '   ');
    expect(r1).toEqual({ ok: false, code: 'EMPTY_PASSWORD' });
    expect(reauth).not.toHaveBeenCalled();
    expect(refreshToken).not.toHaveBeenCalled();

    // Reauth throws
    reauth.mockRejectedValueOnce(new Error('Wrong password'));
    const r2 = await runReauth({ reauth, refreshToken }, 'password123');
    expect(r2).toEqual({ ok: false, code: 'REAUTH_FAILED' });
    expect(reauth).toHaveBeenCalledTimes(1);
    expect(refreshToken).not.toHaveBeenCalled();

    // Success
    reauth.mockResolvedValueOnce(undefined);
    const r3 = await runReauth({ reauth, refreshToken }, 'password123');
    expect(r3).toEqual({ ok: true });
    expect(refreshToken).toHaveBeenCalledTimes(1);
  });

  it('runVerify tests validation failure, status mapping, and refreshToken trigger', async () => {
    const verify = vi.fn();
    const refreshToken = vi.fn().mockResolvedValue(undefined);

    // Invalid code formatting: verify not called
    const r1 = await runVerify({ verify, refreshToken }, '12345');
    expect(r1).toEqual({ ok: false, code: 'INVALID_CODE' });
    expect(verify).not.toHaveBeenCalled();

    // 429 LOCKED
    verify.mockResolvedValueOnce({ status: 429, refreshToken: false });
    const r2 = await runVerify({ verify, refreshToken }, '123456');
    expect(r2).toEqual({ ok: false, code: 'LOCKED' });

    // 400 INVALID_CODE
    verify.mockResolvedValueOnce({ status: 400, refreshToken: false });
    const r3 = await runVerify({ verify, refreshToken }, '123456');
    expect(r3).toEqual({ ok: false, code: 'INVALID_CODE' });

    // 500 VERIFY_FAILED
    verify.mockResolvedValueOnce({ status: 500, refreshToken: false });
    const r4 = await runVerify({ verify, refreshToken }, '123456');
    expect(r4).toEqual({ ok: false, code: 'VERIFY_FAILED' });

    // 200 with refreshToken: false -> token not refreshed
    verify.mockResolvedValueOnce({ status: 200, refreshToken: false, aal: 'aal2', verifiedAt: Date.now() / 1000 });
    const r5 = await runVerify({ verify, refreshToken }, '123456');
    expect(r5).toEqual({ ok: true });
    expect(refreshToken).not.toHaveBeenCalled();

    // 200 with refreshToken: true -> token refreshed
    verify.mockResolvedValueOnce({ status: 200, refreshToken: true, aal: 'aal2', verifiedAt: Date.now() / 1000 });
    const r6 = await runVerify({ verify, refreshToken }, '123456');
    expect(r6).toEqual({ ok: true });
    expect(refreshToken).toHaveBeenCalledTimes(1);
  });

  it('rejects success flags without a fresh signed AAL2 verification time', async () => {
    for (const payload of [
      { status: 200, refreshToken: false },
      { status: 200, refreshToken: true, aal: 'aal1', verifiedAt: Date.now() / 1000 },
      { status: 200, refreshToken: true, aal: 'aal2', verifiedAt: Date.now() / 1000 - 301 },
      { status: 200, refreshToken: true, aal: 'aal2', verifiedAt: Date.now() / 1000 + 61 },
    ]) {
      const refreshToken = vi.fn();
      expect(await runVerify({ verify: async () => payload, refreshToken }, '123456')).toEqual({ ok: false, code: 'VERIFY_FAILED' });
      expect(refreshToken).not.toHaveBeenCalled();
    }
  });

  it('stepUpMessage provides distinct, non-empty Korean messages for all 5 error codes', () => {
    const codes: StepUpErrorCode[] = [
      'EMPTY_PASSWORD',
      'REAUTH_FAILED',
      'INVALID_CODE',
      'LOCKED',
      'VERIFY_FAILED',
    ];
    const messages = codes.map((c) => stepUpMessage(c));
    for (const msg of messages) {
      expect(typeof msg).toBe('string');
      expect(msg.length).toBeGreaterThan(0);
    }
    const unique = new Set(messages);
    expect(unique.size).toBe(5);
  });
});
