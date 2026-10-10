/**
 * P-12 포털 API 요청 조립 및 응답 파싱 (순수)
 */

import type {
  PortalUserListResult,
  PortalUserListItem,
  PortalInviteListItem,
} from '@/services/portal/portalUserList';
import type { CreatePortalInviteResult } from '@/services/portal/portalInvite';

export type { PortalUserListResult, PortalUserListItem, PortalInviteListItem, CreatePortalInviteResult };

export interface RequestSpec {
  url: string;
  init: {
    method: 'GET' | 'POST' | 'PUT';
    headers?: Record<string, string>;
    body?: string;
  };
}

export function buildListRequest(clientId: string): RequestSpec {
  return {
    url: `/api/sales/portal-users?client_id=${encodeURIComponent(clientId)}`,
    init: { method: 'GET' },
  };
}

export function buildInviteRequest(
  input: { clientId: string; email: string; name: string },
  idemKey: string
): RequestSpec {
  return {
    url: '/api/sales/portal-users/invite',
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify({
        client_id: input.clientId,
        email: input.email,
        name: input.name,
      }),
    },
  };
}

export function buildResendRequest(inviteId: string, idemKey: string): RequestSpec {
  return {
    url: `/api/sales/portal-invites/${encodeURIComponent(inviteId)}/resend`,
    init: {
      method: 'POST',
      headers: {
        'Idempotency-Key': idemKey,
      },
    },
  };
}

export function buildRevokeRequest(inviteId: string, idemKey: string): RequestSpec {
  return {
    url: `/api/sales/portal-invites/${encodeURIComponent(inviteId)}/revoke`,
    init: {
      method: 'POST',
      headers: {
        'Idempotency-Key': idemKey,
      },
    },
  };
}

export function buildResetLinkRequest(uid: string, idemKey: string): RequestSpec {
  return {
    url: `/api/sales/portal-users/${encodeURIComponent(uid)}/reset-link`,
    init: {
      method: 'POST',
      headers: {
        'Idempotency-Key': idemKey,
      },
    },
  };
}

export function buildDisableRequest(uid: string, reason: string): RequestSpec {
  return {
    url: `/api/sales/portal-users/${encodeURIComponent(uid)}/disable`,
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ reason }),
    },
  };
}

export function buildSettingsRequest(showLedger: boolean): RequestSpec {
  return {
    url: '/api/sales/portal-settings',
    init: {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ show_ledger: showLedger }),
    },
  };
}

export function buildLogsRequest(clientId: string, cursor?: string): RequestSpec {
  let url = `/api/sales/portal-access-logs?client_id=${encodeURIComponent(clientId)}`;
  if (cursor) {
    url += `&cursor=${encodeURIComponent(cursor)}`;
  }
  return {
    url,
    init: { method: 'GET' },
  };
}

export function parseErrorCode(json: unknown): string | undefined {
  if (json && typeof json === 'object') {
    const o = json as Record<string, unknown>;
    if (typeof o.code === 'string') {
      return o.code;
    }
  }
  return void 0;
}

export interface ParsedLinkResult {
  ok: true;
  link: string;
  code: string;
  expiresAt: number;
  mailSubject: string;
  mailBody: string;
}

export function parseLinkResult(json: unknown): ParsedLinkResult | { ok: false } {
  if (!json || typeof json !== 'object') {
    return { ok: false };
  }
  const r = json as Record<string, unknown>;
  const mail = r.mail && typeof r.mail === 'object' ? (r.mail as Record<string, unknown>) : null;

  if (
    typeof r.link === 'string' &&
    typeof r.code === 'string' &&
    typeof r.expires_at === 'number' &&
    Number.isFinite(r.expires_at) &&
    mail &&
    typeof mail.subject === 'string' &&
    typeof mail.body === 'string'
  ) {
    return {
      ok: true,
      link: r.link,
      code: r.code,
      expiresAt: r.expires_at,
      mailSubject: mail.subject,
      mailBody: mail.body,
    };
  }

  return { ok: false };
}
