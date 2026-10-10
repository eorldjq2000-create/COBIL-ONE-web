import { describe, it, expect } from 'vitest';
import {
  DRIVER_LINK_REISSUE_DAILY_LIMIT,
  driverLinkBaseUrl,
  buildDriverLinkUrl,
  buildDriverSmsBody,
  buildDriverLinkDoc,
  buildRevokeLinkFields,
  reissueQuota,
} from './driverLinkDoc';

describe('driverLinkDoc pure utilities', () => {
  it('buildDriverLinkDoc 키 집합이 정확히 일치하고 금지 키가 없음', () => {
    const doc = buildDriverLinkDoc({
      linkId: 'link_123',
      cc: 'cobil',
      sheetId: 'sheet_456',
      driverName: '홍길동',
      driverPhone: '01012345678',
      tokenHash: 'hash_abc',
      expiresAt: 1700000000000,
      uid: 'u_admin',
      nowMs: 1699990000000,
    });

    const expectedKeys = [
      'id', 'company_code', 'sheet_id', 'driver_name', 'driver_phone',
      'token_hash', 'token_consumed_at', 'pre_epoch', 'pre_issued',
      'pre_alerted', 'state', 'expires_at', 'undo_until', 'rework_shipment_id',
      'issued_at', 'issued_by', 'revoked_at', 'revoked_by', 'revoked_reason',
      'otp_state', 'otp_attempt_id', 'otp_hash', 'otp_created_at',
      'otp_expires_at', 'otp_sends', 'otp_send_day', 'otp_last_sent_at',
      'otp_failed_attempts', 'otp_fail_count', 'session_hash',
      'session_started_at', 'first_access_at', 'last_access_at', 'last_ip',
    ].sort();

    const actualKeys = Object.keys(doc).sort();
    expect(actualKeys).toEqual(expectedKeys);

    const forbiddenKeys = ['pre_hash', 'pre_expires_at', 'pre_replacements', 'token', 'secret'];
    for (const fk of forbiddenKeys) {
      expect(doc).not.toHaveProperty(fk);
    }
  });

  it('buildRevokeLinkFields 필드 11개 정확 및 pre_epoch 검증', () => {
    const res1 = buildRevokeLinkFields({
      reason: 'REISSUE',
      uid: 'u_1',
      nowMs: 1600000000,
      preEpoch: 0,
    });

    expect(Object.keys(res1).sort()).toEqual([
      'otp_expires_at', 'otp_hash', 'otp_state', 'pre_epoch',
      'revoked_at', 'revoked_by', 'revoked_reason', 'rework_shipment_id',
      'session_hash', 'state', 'undo_until',
    ].sort());
    expect(res1.pre_epoch).toBe(1);

    const res2 = buildRevokeLinkFields({
      reason: 'CANCEL',
      uid: 'u_1',
      nowMs: 1600000000,
      preEpoch: 4,
    });
    expect(res2.pre_epoch).toBe(5);

    expect(() => buildRevokeLinkFields({ reason: 'EXPIRED', uid: 'u_1', nowMs: 1600000000, preEpoch: 1.5 })).toThrow('LINK_PRE_EPOCH_INVALID');
    expect(() => buildRevokeLinkFields({ reason: 'EXPIRED', uid: 'u_1', nowMs: 1600000000, preEpoch: '2' as any })).toThrow('LINK_PRE_EPOCH_INVALID');
    expect(() => buildRevokeLinkFields({ reason: 'EXPIRED', uid: 'u_1', nowMs: 1600000000, preEpoch: undefined as any })).toThrow('LINK_PRE_EPOCH_INVALID');
  });

  it('driverLinkBaseUrl 변형 테스트', () => {
    expect(driverLinkBaseUrl(undefined)).toBe('https://cobilone.cobil.kr');
    expect(driverLinkBaseUrl('')).toBe('https://cobilone.cobil.kr');
    expect(driverLinkBaseUrl('   ')).toBe('https://cobilone.cobil.kr');
    expect(driverLinkBaseUrl('ftp://x')).toBe('https://cobilone.cobil.kr');
    expect(driverLinkBaseUrl('https://a.test/')).toBe('https://a.test');
    expect(driverLinkBaseUrl('https://a.test///')).toBe('https://a.test');
    expect(driverLinkBaseUrl(' http://localhost:3000 ')).toBe('http://localhost:3000');
  });

  it('buildDriverLinkUrl 정확한 문자열 조합', () => {
    expect(buildDriverLinkUrl('https://example.com', 'tok123')).toBe('https://example.com/driver/enter#t=tok123');
  });

  it('buildDriverSmsBody: 문자열 일치, 21자 절삭, 줄바꿈 처리, 빈 이름 예외', () => {
    const normal = buildDriverSmsBody({
      companyName: '코빌물류',
      date: '2026-10-10',
      stopCount: 5,
      url: 'https://cobilone.cobil.kr/driver/enter#t=abc',
    });
    expect(normal).toBe('[코빌물류] 2026-10-10 배송 5곳 배차표: https://cobilone.cobil.kr/driver/enter#t=abc');

    const longName = buildDriverSmsBody({
      companyName: '가나다라마바사아자차카타파하가나다라마바사', // 21자
      date: '2026-10-10',
      stopCount: 1,
      url: 'https://example.com',
    });
    expect(longName).toContain('[가나다라마바사아자차카타파하가나다라마바]');

    const newlineName = buildDriverSmsBody({
      companyName: '코빌\n\t물류',
      date: '2026-10-10',
      stopCount: 2,
      url: 'https://example.com',
    });
    expect(newlineName).toContain('[코빌  물류]');

    expect(() => buildDriverSmsBody({ companyName: '', date: '2026-10-10', stopCount: 1, url: 'x' })).toThrow('COMPANY_NAME_REQUIRED');
    expect(() => buildDriverSmsBody({ companyName: '   \n  ', date: '2026-10-10', stopCount: 1, url: 'x' })).toThrow('COMPANY_NAME_REQUIRED');
  });

  it('reissueQuota 일일 재발급 한도 판정', () => {
    expect(DRIVER_LINK_REISSUE_DAILY_LIMIT).toBe(10);

    // 같은 날 9번째 -> count 10 허용
    const q9 = reissueQuota({ link_reissue_day: '2026-10-10', link_reissue_count: 9 }, '2026-10-10');
    expect(q9).toEqual({ allowed: true, day: '2026-10-10', count: 10 });

    // 10번째 상태에서 재발급 시도 -> 거부 (count 유지 10)
    const q10 = reissueQuota({ link_reissue_day: '2026-10-10', link_reissue_count: 10 }, '2026-10-10');
    expect(q10).toEqual({ allowed: false, day: '2026-10-10', count: 10 });

    // day 가 어제 -> count 0에서 1로 시작
    const qYesterday = reissueQuota({ link_reissue_day: '2026-10-09', link_reissue_count: 10 }, '2026-10-10');
    expect(qYesterday).toEqual({ allowed: true, day: '2026-10-10', count: 1 });

    // link_reissue_* 없는 초기 상태 -> count 1
    const qInitial = reissueQuota({}, '2026-10-10');
    expect(qInitial).toEqual({ allowed: true, day: '2026-10-10', count: 1 });

    // KST 자정 경계
    const qCross = reissueQuota({ link_reissue_day: '2026-10-10', link_reissue_count: 10 }, '2026-10-11');
    expect(qCross).toEqual({ allowed: true, day: '2026-10-11', count: 1 });
  });
});
