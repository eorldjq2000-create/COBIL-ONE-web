import { describe, it, expect } from 'vitest';
import {
  hashOtp, evaluateOtpSend, evaluateOtpResult, evaluateOtpAttempt,
  DriverLinkOtpState, OTP_CODE_VALID_MS,
} from './driverOtp';

describe('driverOtp', () => {
  const secret = 'test-driver-secret';
  const baseMs = Date.parse('2026-10-09T10:00:00.000Z');

  it('hashOtp: HMAC-SHA256 생성', () => {
    const h1 = hashOtp(secret, '123456');
    const h2 = hashOtp(secret, '123456');
    const h3 = hashOtp(secret, '654321');
    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  describe('evaluateOtpSend', () => {
    it('기본 허용 및 카운터 증가', () => {
      const res = evaluateOtpSend({}, { count: 0 }, baseMs);
      expect(res.allowed).toBe(true);
      if (res.allowed) {
        expect(res.nextLinkState.otp_state).toBe('PENDING');
        expect(res.nextLinkState.otp_sends).toBe(1);
        expect(res.phoneIncrement).toBe(1);
      }
    });

    it('유효 번호 있을 때 send → ALREADY_SENT', () => {
      const link: DriverLinkOtpState = { otp_state: 'SENT', otp_hash: 'some-hash', otp_expires_at: baseMs + 60000 };
      const res = evaluateOtpSend(link, null, baseMs);
      expect(res.allowed).toBe(false);
      if (!res.allowed) expect(res.decision).toBe('ALREADY_SENT');
    });

    it('60초 재요청 제한 (TOO_SOON)', () => {
      const res = evaluateOtpSend({ otp_last_sent_at: baseMs - 30000 }, null, baseMs);
      expect(res.allowed).toBe(false);
      if (!res.allowed) expect(res.decision).toBe('TOO_SOON');
    });

    it('하루 6번째 발송 거부 (LINK_DAILY_LIMIT)', () => {
      const res = evaluateOtpSend({ otp_send_day: '2026-10-09', otp_sends: 5 }, null, baseMs);
      expect(res.allowed).toBe(false);
      if (!res.allowed) expect(res.decision).toBe('LINK_DAILY_LIMIT');
    });

    it('어제 5회 + 오늘 첫 발송 허용 및 카운터 1 리셋', () => {
      const res = evaluateOtpSend({ otp_send_day: '2026-10-08', otp_sends: 5 }, null, baseMs);
      expect(res.allowed).toBe(true);
      if (res.allowed) {
        expect(res.nextLinkState.otp_sends).toBe(1);
        expect(res.nextLinkState.otp_send_day).toBe('2026-10-09');
      }
    });

    it('KST 자정 경계 (14:59:59.999Z vs 15:00:00.000Z)', () => {
      const t1 = Date.parse('2026-10-09T14:59:59.999Z'); // KST 2026-10-09
      const t2 = Date.parse('2026-10-09T15:00:00.000Z'); // KST 2026-10-10
      const link: DriverLinkOtpState = { otp_send_day: '2026-10-09', otp_sends: 5 };
      expect(evaluateOtpSend(link, null, t1).allowed).toBe(false);
      const res2 = evaluateOtpSend(link, null, t2);
      expect(res2.allowed).toBe(true);
      if (res2.allowed) expect(res2.nextLinkState.otp_send_day).toBe('2026-10-10');
    });

    it('전화번호 카운터 11번째 거부 (PHONE_DAILY_LIMIT)', () => {
      const res = evaluateOtpSend({}, { count: 10, day: '2026-10-09' }, baseMs);
      expect(res.allowed).toBe(false);
      if (!res.allowed) expect(res.decision).toBe('PHONE_DAILY_LIMIT');
    });

    it('PENDING 29초 → OTP_SENDING, 31초 → 새 발급 허용', () => {
      const res29 = evaluateOtpSend({ otp_state: 'PENDING', otp_created_at: baseMs - 29000 }, null, baseMs);
      expect(res29.allowed).toBe(false);
      if (!res29.allowed) expect(res29.decision).toBe('OTP_SENDING');

      const res31 = evaluateOtpSend({ otp_state: 'PENDING', otp_created_at: baseMs - 31000 }, null, baseMs);
      expect(res31.allowed).toBe(true);
    });
  });

  describe('evaluateOtpResult', () => {
    it('SENT 만료 = 성공 시각 + 5분', () => {
      const res = evaluateOtpResult({ otp_attempt_id: 'att-1' }, 'att-1', 'SENT', baseMs, 'hash-1');
      expect(res.updated).toBe(true);
      if (res.updated) {
        expect(res.nextLinkState.otp_state).toBe('SENT');
        expect(res.nextLinkState.otp_expires_at).toBe(baseMs + OTP_CODE_VALID_MS);
      }
    });

    it('FAILED 시 해시 null, 카운트 원복 및 즉시 재요청 허용', () => {
      const link: DriverLinkOtpState = { otp_attempt_id: 'att-1', otp_sends: 2, otp_send_day: '2026-10-09', otp_last_sent_at: baseMs };
      const res = evaluateOtpResult(link, 'att-1', 'FAILED', baseMs);
      expect(res.updated).toBe(true);
      if (res.updated) {
        expect(res.nextLinkState.otp_state).toBe('FAILED');
        expect(res.nextLinkState.otp_sends).toBe(1);
        expect(res.nextLinkState.otp_last_sent_at).toBeNull();
        expect(res.phoneDecrement).toBe(-1);
      }
    });

    it('다른 attemptId 결과 쓰기 0 (STALE)', () => {
      const res = evaluateOtpResult({ otp_attempt_id: 'att-1' }, 'att-2', 'SENT', baseMs);
      expect(res.updated).toBe(false);
      if (!res.updated) expect(res.reason).toBe('STALE');
    });
  });

  describe('evaluateOtpAttempt', () => {
    const baseLink: DriverLinkOtpState = { otp_state: 'SENT', otp_hash: 'hash-abc', otp_expires_at: baseMs + 300000, pre_epoch: 2 };

    it('맞음 → token_consumed_at = nowMs, pre_epoch + 1', () => {
      const res = evaluateOtpAttempt(baseLink, true, baseMs);
      expect(res.success).toBe(true);
      if (res.success) {
        expect(res.nextLinkState.token_consumed_at).toBe(baseMs);
        expect(res.nextLinkState.pre_epoch).toBe(3);
      }
    });

    it('PENDING 상태에서 verify → OTP_NOT_SENT', () => {
      const res = evaluateOtpAttempt({ ...baseLink, otp_state: 'PENDING' }, true, baseMs);
      expect(res.success).toBe(false);
      if (!res.success) expect(res.reason).toBe('OTP_NOT_SENT');
    });

    it('만료 후 맞는 번호 입력 → EXPIRED 거부', () => {
      const res = evaluateOtpAttempt(baseLink, true, baseMs + 300001);
      expect(res.success).toBe(false);
      if (!res.success) expect(res.reason).toBe('EXPIRED');
    });

    it('틀림 4회 후 5회째 맞음 통과', () => {
      let link = { ...baseLink, otp_failed_attempts: 0 };
      for (let i = 1; i <= 4; i++) {
        const attempt = evaluateOtpAttempt(link, false, baseMs);
        expect(attempt.success).toBe(false);
        if (!attempt.success) expect(attempt.reason).toBe('WRONG_CODE');
        link = { ...link, ...attempt.nextLinkState };
      }
      expect(link.otp_failed_attempts).toBe(4);
      const pass = evaluateOtpAttempt(link, true, baseMs);
      expect(pass.success).toBe(true);
    });

    it('5회째 틀림 → 코드 무효 (CODE_INVALIDATED)', () => {
      const res = evaluateOtpAttempt({ ...baseLink, otp_failed_attempts: 4 }, false, baseMs);
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.reason).toBe('CODE_INVALIDATED');
        expect(res.nextLinkState?.otp_hash).toBeNull();
      }
    });

    it('누적 10회 실패 → LOCKED', () => {
      const res = evaluateOtpAttempt({ ...baseLink, otp_fail_count: 9 }, false, baseMs);
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.reason).toBe('LOCKED');
        expect(res.nextLinkState?.state).toBe('LOCKED');
      }
    });
  });
});
