import { describe, it, expect, vi } from 'vitest';
import { sendSms, validateSmsMessage, type SmsMessage } from './sendSms';

describe('validateSmsMessage', () => {
  const validMsg: SmsMessage = {
    to: '01012345678',
    body: '테스트 문자',
    idempotencyKey: 'test_key_1',
  };

  it('정상 메시지는 null 반환', () => {
    expect(validateSmsMessage(validMsg)).toBeNull();
    expect(validateSmsMessage({ ...validMsg, to: '0111234567' })).toBeNull();
  });

  it('변형 번호 -> TARGET 오류', () => {
    const invalidNumbers = ['', '02012345678', '+821012345678', '010-1234-5678', '0101234'];
    for (const num of invalidNumbers) {
      expect(validateSmsMessage({ ...validMsg, to: num })).toBe('SMS_INVALID_TARGET');
    }
  });

  it('본문 빈 값 / 2001자 -> MESSAGE 오류', () => {
    expect(validateSmsMessage({ ...validMsg, body: '' })).toBe('SMS_INVALID_MESSAGE');
    expect(validateSmsMessage({ ...validMsg, body: 'a'.repeat(2001) })).toBe('SMS_INVALID_MESSAGE');
    expect(validateSmsMessage({ ...validMsg, body: 'a'.repeat(2000) })).toBeNull();
  });

  it('키 슬래시 포함 / 201자 -> MESSAGE 오류', () => {
    expect(validateSmsMessage({ ...validMsg, idempotencyKey: 'a/b' })).toBe('SMS_INVALID_MESSAGE');
    expect(validateSmsMessage({ ...validMsg, idempotencyKey: 'k'.repeat(201) })).toBe('SMS_INVALID_MESSAGE');
    expect(validateSmsMessage({ ...validMsg, idempotencyKey: 'k'.repeat(200) })).toBeNull();
  });
});

describe('sendSms', () => {
  const validMsg: SmsMessage = {
    to: '01012345678',
    body: '비밀번호 재설정 링크',
    idempotencyKey: 'test_key_1',
  };

  it('mode="off" -> SMS_PROVIDER_OFF 및 공급자 호출 0', async () => {
    const provider = vi.fn().mockResolvedValue({ ok: true });
    const res = await sendSms(validMsg, { mode: 'off', provider });
    expect(res).toEqual({ ok: false, code: 'SMS_PROVIDER_OFF' });
    expect(provider).not.toHaveBeenCalled();
  });

  it('mock + 공급자 -> 호출 1회 및 인자 그대로 전달', async () => {
    const provider = vi.fn().mockResolvedValue({ ok: true });
    const res = await sendSms(validMsg, { mode: 'mock', provider });
    expect(res).toEqual({ ok: true });
    expect(provider).toHaveBeenCalledTimes(1);
    expect(provider).toHaveBeenCalledWith(validMsg);
  });

  it('변형 번호 -> 공급자 호출 0', async () => {
    const provider = vi.fn().mockResolvedValue({ ok: true });
    const res = await sendSms({ ...validMsg, to: '010-1234-5678' }, { mode: 'mock', provider });
    expect(res).toEqual({ ok: false, code: 'SMS_INVALID_TARGET' });
    expect(provider).not.toHaveBeenCalled();
  });

  it('공급자 {ok:false} 및 예외 -> SMS_SEND_FAILED (콘솔에 본문 없음)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failProvider = vi.fn().mockResolvedValue({ ok: false });
    const throwProvider = vi.fn().mockRejectedValue(new Error('Network failure'));

    const res1 = await sendSms(validMsg, { mode: 'mock', provider: failProvider });
    expect(res1).toEqual({ ok: false, code: 'SMS_SEND_FAILED' });

    const res2 = await sendSms(validMsg, { mode: 'mock', provider: throwProvider });
    expect(res2).toEqual({ ok: false, code: 'SMS_SEND_FAILED' });

    for (const call of errSpy.mock.calls) {
      const flat = call.map((c) => String(c)).join(' ');
      expect(flat).not.toContain(validMsg.body);
    }
    errSpy.mockRestore();
  });

  it('공급자 시간초과 -> SMS_TIMEOUT', async () => {
    const hangingProvider = vi.fn().mockImplementation(() => new Promise(() => {}));
    const res = await sendSms(validMsg, { mode: 'mock', provider: hangingProvider, timeoutMs: 20 });
    expect(res).toEqual({ ok: false, code: 'SMS_TIMEOUT' });
  });

  it('기본 공급자: console.info 인자에 본문 및 전체 번호 없음', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const res = await sendSms(validMsg, { mode: 'mock' });
    expect(res).toEqual({ ok: true });
    expect(infoSpy).toHaveBeenCalled();
    for (const call of infoSpy.mock.calls) {
      const flat = call.map((c) => String(c)).join(' ');
      expect(flat).not.toContain(validMsg.body);
      expect(flat).not.toContain(validMsg.to);
    }
    infoSpy.mockRestore();
  });
});
