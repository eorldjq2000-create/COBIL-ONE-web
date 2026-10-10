import { describe, it, expect } from 'vitest';
import {
  buildListRequest,
  buildInviteRequest,
  buildResendRequest,
  buildRevokeRequest,
  buildResetLinkRequest,
  buildDisableRequest,
  buildSettingsRequest,
  buildLogsRequest,
  parseErrorCode,
  parseLinkResult,
} from './portalRequests';

describe('portalRequests', () => {
  describe('request builders - 8 types and headers/methods', () => {
    it('buildListRequest: GET, no Idempotency-Key, encoded query', () => {
      const req = buildListRequest('client/테스트 123..');
      expect(req.init.method).toBe('GET');
      expect(req.url).toBe('/api/sales/portal-users?client_id=client%2F%ED%85%8C%EC%8A%A4%ED%8A%B8%20123..');
      expect(req.init.headers).toBeUndefined();
      expect(req.init.body).toBeUndefined();
    });

    it('buildInviteRequest: POST, Idempotency-Key required, exact body keys', () => {
      const idem = 'test-idem-uuid-1';
      const req = buildInviteRequest({ clientId: 'c1', email: 'a@b.com', name: '홍길동' }, idem);
      expect(req.init.method).toBe('POST');
      expect(req.url).toBe('/api/sales/portal-users/invite');
      expect(req.init.headers?.['Idempotency-Key']).toBe(idem);
      expect(req.init.headers?.['Content-Type']).toBe('application/json');
      expect(req.init.body).toBeDefined();
      const parsedBody = JSON.parse(req.init.body!);
      expect(Object.keys(parsedBody).sort()).toEqual(['client_id', 'email', 'name'].sort());
      expect(parsedBody.client_id).toBe('c1');
      expect(parsedBody.email).toBe('a@b.com');
      expect(parsedBody.name).toBe('홍길동');
    });

    it('buildResendRequest: POST, Idempotency-Key required, no body, encoded inviteId', () => {
      const idem = 'test-idem-uuid-2';
      const req = buildResendRequest('inv/초대 123..', idem);
      expect(req.init.method).toBe('POST');
      expect(req.url).toBe('/api/sales/portal-invites/inv%2F%EC%B4%88%EB%8C%80%20123../resend');
      expect(req.init.headers?.['Idempotency-Key']).toBe(idem);
      expect(req.init.body).toBeUndefined();
    });

    it('buildRevokeRequest: POST, Idempotency-Key required, no body, encoded inviteId', () => {
      const idem = 'test-idem-uuid-3';
      const req = buildRevokeRequest('inv/초대 123..', idem);
      expect(req.init.method).toBe('POST');
      expect(req.url).toBe('/api/sales/portal-invites/inv%2F%EC%B4%88%EB%8C%80%20123../revoke');
      expect(req.init.headers?.['Idempotency-Key']).toBe(idem);
      expect(req.init.body).toBeUndefined();
    });

    it('buildResetLinkRequest: POST, Idempotency-Key required, no body, encoded uid', () => {
      const idem = 'test-idem-uuid-4';
      const req = buildResetLinkRequest('user/담당자 123..', idem);
      expect(req.init.method).toBe('POST');
      expect(req.url).toBe('/api/sales/portal-users/user%2F%EB%8B%B4%EB%8B%B9%EC%9E%90%20123../reset-link');
      expect(req.init.headers?.['Idempotency-Key']).toBe(idem);
      expect(req.init.body).toBeUndefined();
    });

    it('buildDisableRequest: POST, no Idempotency-Key, encoded uid, exact body', () => {
      const req = buildDisableRequest('user/담당자 123..', '퇴사 처리');
      expect(req.init.method).toBe('POST');
      expect(req.url).toBe('/api/sales/portal-users/user%2F%EB%8B%B4%EB%8B%B9%EC%9E%90%20123../disable');
      expect(req.init.headers?.['Idempotency-Key']).toBeUndefined();
      expect(req.init.headers?.['Content-Type']).toBe('application/json');
      const parsedBody = JSON.parse(req.init.body!);
      expect(Object.keys(parsedBody)).toEqual(['reason']);
      expect(parsedBody.reason).toBe('퇴사 처리');
    });

    it('buildSettingsRequest: PUT, no Idempotency-Key, exact body', () => {
      const req = buildSettingsRequest(true);
      expect(req.init.method).toBe('PUT');
      expect(req.url).toBe('/api/sales/portal-settings');
      expect(req.init.headers?.['Idempotency-Key']).toBeUndefined();
      expect(req.init.headers?.['Content-Type']).toBe('application/json');
      const parsedBody = JSON.parse(req.init.body!);
      expect(parsedBody).toEqual({ show_ledger: true });
    });

    it('buildLogsRequest: GET, with and without cursor', () => {
      const reqWithout = buildLogsRequest('c1');
      expect(reqWithout.init.method).toBe('GET');
      expect(reqWithout.url).toBe('/api/sales/portal-access-logs?client_id=c1');
      expect(reqWithout.init.headers).toBeUndefined();

      const reqWith = buildLogsRequest('c1', 'cur/123 한글..');
      expect(reqWith.init.method).toBe('GET');
      expect(reqWith.url).toBe('/api/sales/portal-access-logs?client_id=c1&cursor=cur%2F123%20%ED%95%9C%EA%B8%80..');
    });
  });

  describe('parseErrorCode', () => {
    it('returns code when present as string', () => {
      expect(parseErrorCode({ code: 'INVALID_EMAIL' })).toBe('INVALID_EMAIL');
    });

    it('returns undefined for non-objects or invalid code', () => {
      expect(parseErrorCode(null)).toBeUndefined();
      expect(parseErrorCode('string')).toBeUndefined();
      expect(parseErrorCode(['array'])).toBeUndefined();
      expect(parseErrorCode({ code: 123 })).toBeUndefined();
      expect(parseErrorCode({})).toBeUndefined();
    });
  });

  describe('parseLinkResult', () => {
    it('parses valid link result with finite expires_at and mail body', () => {
      const valid = {
        link: 'https://example.com/portal/invite?id=123',
        code: '123456',
        expires_at: 1760000000000,
        mail: { subject: '초대 안내', body: '환영합니다' },
      };
      const result = parseLinkResult(valid);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.link).toBe(valid.link);
        expect(result.code).toBe(valid.code);
        expect(result.expiresAt).toBe(valid.expires_at);
        expect(result.mailSubject).toBe(valid.mail.subject);
        expect(result.mailBody).toBe(valid.mail.body);
      }
    });

    it('returns ok:false on reissue_required or missing code/link', () => {
      const reissue = {
        invite_id: 'inv1',
        expires_at: 1760000000000,
        mail: { subject: '안내' },
        reissue_required: true,
      };
      expect(parseLinkResult(reissue)).toEqual({ ok: false });
    });

    it('returns ok:false if expires_at is not finite number or mail body missing', () => {
      expect(
        parseLinkResult({
          link: 'https://ex.com',
          code: '123',
          expires_at: '1760000000000',
          mail: { subject: 's', body: 'b' },
        })
      ).toEqual({ ok: false });

      expect(
        parseLinkResult({
          link: 'https://ex.com',
          code: '123',
          expires_at: 1760000000000,
          mail: { subject: 's' },
        })
      ).toEqual({ ok: false });

      expect(parseLinkResult(null)).toEqual({ ok: false });
      expect(parseLinkResult(123)).toEqual({ ok: false });
    });
  });
});
