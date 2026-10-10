import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { Timestamp } from 'firebase-admin/firestore';
import {
  canShowPortalButton,
  classifyUserStatus,
  userActions,
  formatKstMdHm,
  formatKstDate,
  remainingDays,
  inviteLabel,
  validateInviteInput,
  validateDisableReason,
  formatCode,
  buildMailto,
  portalErrorText,
  logFlagLabels,
  logAtToMs,
  nameByUid,
} from './portalModal.logic';

describe('portalModal.logic', () => {
  it.each([
    [{ isMasterOrAdmin: true, canWriteSales: false, canApproveOrders: false }, true],
    [{ isMasterOrAdmin: false, canWriteSales: true, canApproveOrders: false }, false],
    [{ isMasterOrAdmin: false, canWriteSales: false, canApproveOrders: true }, false],
    [{ isMasterOrAdmin: false, canWriteSales: true, canApproveOrders: true }, true],
  ])('canShowPortalButton truth table %#', (input, expected) => {
    expect(canShowPortalButton(input)).toBe(expected);
  });

  it('classifyUserStatus & userActions', () => {
    expect(classifyUserStatus('ACTIVE')).toEqual({ kind: 'ACTIVE' });
    expect(classifyUserStatus('DISABLED')).toEqual({ kind: 'DISABLED' });
    expect(classifyUserStatus('인증 기한 지남 — 다시 초대')).toEqual({ kind: 'PENDING_EXPIRED' });
    expect(classifyUserStatus('재설정 메일 인증 대기 — 안 되면 재설정 링크 다시 만들기')).toEqual({ kind: 'PENDING_RESET' });
    const iso = '2026-10-10T06:20:00.000Z';
    expect(classifyUserStatus(`메일 인증 대기 · ${iso} 까지`)).toEqual({ kind: 'PENDING_LEASE', untilMs: Date.parse(iso) });
    for (const invalid of ['메일 인증 대기 · 아무말 까지', '', 'active', ' ACTIVE ']) {
      expect(classifyUserStatus(invalid)).toEqual({ kind: 'UNKNOWN' });
    }

    expect(userActions('ACTIVE')).toEqual({ resetLink: true, disable: true, reinvite: false });
    expect(userActions('PENDING_LEASE')).toEqual({ resetLink: false, disable: true, reinvite: false });
    expect(userActions('PENDING_RESET')).toEqual({ resetLink: true, disable: true, reinvite: false });
    expect(userActions('PENDING_EXPIRED')).toEqual({ resetLink: false, disable: true, reinvite: true });
    expect(userActions('DISABLED')).toEqual({ resetLink: false, disable: false, reinvite: true });
    expect(userActions('UNKNOWN')).toEqual({ resetLink: false, disable: false, reinvite: false });
  });

  it('date and time formatting & remaining days', () => {
    expect(formatKstMdHm(Date.parse('2026-10-09T15:00:00Z'))).toBe('10-10 00:00');
    expect(formatKstMdHm(Date.parse('2026-10-09T14:59:59Z'))).toBe('10-09 23:59');
    expect(formatKstMdHm(Date.parse('2026-12-31T15:00:00Z'))).toBe('01-01 00:00');
    expect(formatKstDate(Date.parse('2026-10-09T15:00:00Z'))).toBe('2026-10-10');

    const now = 100000;
    expect(remainingDays(now + 1, now)).toBe(1);
    expect(remainingDays(now, now)).toBe(0);
    expect(remainingDays(now - 10, now)).toBe(0);
    expect(remainingDays(now + 6.5 * 86_400_000, now)).toBe(7);

    const t = (k: string) => k;
    expect(inviteLabel({ expires_at: now, expired: true }, now, t)).toBe('만료됨');
    expect(inviteLabel({ expires_at: now + 86400000, cooling_until: now + 5000, purpose: 'RESET' }, now, t)).toBe(
      '비밀번호 재설정 · 1일 남음 · 확인 코드 오입력으로 잠시 쉬는 중'
    );
  });

  it('input validations & formatCode & buildMailto', () => {
    expect(validateInviteInput({ email: '   ', name: '홍' })).toEqual({ ok: false, field: 'email', code: 'EMAIL_REQUIRED' });
    expect(validateInviteInput({ email: 'a@b', name: '홍' }).ok).toBe(true);
    expect(validateInviteInput({ email: 'a@@b', name: '홍' })).toEqual({ ok: false, field: 'email', code: 'EMAIL_FORMAT' });
    expect(validateInviteInput({ email: 'a @b.com', name: '홍' })).toEqual({ ok: false, field: 'email', code: 'EMAIL_FORMAT' });
    expect(validateInviteInput({ email: 'a@b.com', name: '  ' })).toEqual({ ok: false, field: 'name', code: 'NAME_REQUIRED' });
    expect(validateInviteInput({ email: 'a@b.com', name: 'a'.repeat(40) }).ok).toBe(true);
    expect(validateInviteInput({ email: 'a@b.com', name: 'a'.repeat(41) })).toEqual({ ok: false, field: 'name', code: 'NAME_TOO_LONG' });
    expect(validateInviteInput({ email: 'a@b.com', name: '👍'.repeat(40) }).ok).toBe(true);
    expect(validateInviteInput({ email: 'a@b.com', name: '👍'.repeat(41) })).toEqual({ ok: false, field: 'name', code: 'NAME_TOO_LONG' });

    expect(validateDisableReason('').ok).toBe(false);
    expect(validateDisableReason(' ').ok).toBe(false);
    expect(validateDisableReason('a').ok).toBe(true);
    expect(validateDisableReason('a'.repeat(200)).ok).toBe(true);
    expect(validateDisableReason('a'.repeat(201)).ok).toBe(false);

    expect(formatCode('482917')).toBe('4 8 2 9 1 7');
    expect(formatCode('12345')).toBe('12345');
    expect(formatCode('48291a')).toBe('48291a');

    expect(buildMailto({ email: 'a+b&c@한글.com', subject: 's', body: 'b', code: '123456' })).toContain('mailto:a%2Bb%26c%40%ED%95%9C%EA%B8%80.com');
    expect(buildMailto({ email: 'a@b.com', subject: '코드 123456', body: '본문', code: '123456' })).toBeNull();
    expect(buildMailto({ email: 'a@b.com', subject: '제목', body: '코드: 123456', code: '123456' })).toBeNull();
  });

  it('errorText, logAtToMs, and Timestamp JSON serialization', () => {
    const t = (k: string) => k;
    const codes = [
      'INVALID_EMAIL', 'EMAIL_NOT_ALLOWED', 'EMAIL_IN_OTHER_PORTAL', 'ALREADY_ACTIVE', 'INVITE_QUOTA',
      'CONFIG_PUBLIC_APP_URL', 'PORTAL_ADMIN_FORBIDDEN', 'PORTAL_SETTINGS_FORBIDDEN', 'PORTAL_ACCESS_LOGS_FORBIDDEN',
      'NOT_FOUND', 'USE_REINVITE', 'INVITE_NOT_PENDING', 'INVITE_ALREADY_USED', 'LINK_NOT_AVAILABLE',
      'INVALID_INPUT', 'INVALID_HEADER', 'INVALID_QUERY', 'INVALID_JSON', 'IDEMPOTENCY_KEY_REUSED',
    ];
    for (const c of codes) {
      expect(portalErrorText(c, t)).not.toBe('처리 중 오류가 발생했습니다');
    }
    expect(portalErrorText('UNKNOWN_ERR', t)).toBe('처리 중 오류가 발생했습니다');
    expect(portalErrorText(undefined, t)).toBe('처리 중 오류가 발생했습니다');

    expect(logAtToMs({ _seconds: 1760000000, _nanoseconds: 500000000 })).toBe(1760000000500);
    expect(logAtToMs(1760000000500)).toBe(1760000000500);
    expect(logAtToMs(null)).toBeNull();
    expect(logAtToMs('2026-10-10')).toBeNull();
    expect(logAtToMs({})).toBeNull();

    // Firestore Timestamp JSON 직렬화 검증 (계약 필수!)
    const ts = Timestamp.fromMillis(1760000000500);
    const serialized = JSON.parse(JSON.stringify(ts));
    expect(logAtToMs(serialized)).toBe(1760000000500);

    expect(logFlagLabels(['SCOPE_MISMATCH', 'UNKNOWN_FLAG', 'FOREIGN_IP'], t)).toEqual(['다른 거래처 조회 시도', '해외 접속']);
    expect(nameByUid([{ uid: 'u1', name: '김' }], 'u1', t)).toBe('김');
    expect(nameByUid([], 'u1', t)).toBe('알 수 없음');
  });

  it('all t() keys in portal/ are present in ko, en, ja, zh without Korean in translations', () => {
    const portalDir = path.resolve(__dirname);
    const files = fs.readdirSync(portalDir).filter((f) => (f.endsWith('.ts') || f.endsWith('.tsx')) && !f.includes('.test.'));
    const keySet = new Set<string>();
    const tRegex = /\bt\(\s*(['"])((?:\\.|(?!\1)[^\\])*?)\1/g;

    for (const file of files) {
      const content = fs.readFileSync(path.join(portalDir, file), 'utf8');
      let match: RegExpExecArray | null;
      while ((match = tRegex.exec(content)) !== null) {
        keySet.add(match[2]);
      }
    }

    const localesDir = path.resolve(__dirname, '../../../../locales');
    const locales = ['ko', 'en', 'ja', 'zh'] as const;
    const dicts: Record<string, Record<string, string>> = {};
    for (const l of locales) {
      const raw = fs.readFileSync(path.join(localesDir, `${l}.json`), 'utf8');
      dicts[l] = JSON.parse(raw);
    }

    const placeholderRegex = /\{[a-zA-Z0-9_]+\}/g;
    for (const key of keySet) {
      for (const l of locales) {
        expect(dicts[l], `Missing key [${key}] in ${l}.json`).toHaveProperty(key);
        const val = dicts[l][key];
        if (l !== 'ko') {
          expect(val, `Korean characters found in ${l}.json for key [${key}]`).not.toMatch(/[가-힣]/);
        }
        const koPlaceholders = (dicts['ko'][key] || '').match(placeholderRegex) || [];
        const curPlaceholders = val.match(placeholderRegex) || [];
        expect(curPlaceholders.sort(), `Placeholders mismatch in ${l}.json for key [${key}]`).toEqual(koPlaceholders.sort());
      }
    }
  });
});
