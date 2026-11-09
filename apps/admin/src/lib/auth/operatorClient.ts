'use client';

import type { OperatorProfile } from '../../server/operatorAuth';

export type { OperatorProfile };
export interface OperatorCompany { id: string; code: string; name: string; status: string }
export class OperatorClientError extends Error {
  constructor(public readonly status: number, public readonly code: string) { super(code); }
}
const listeners = new Set<() => void>();
const requests = new Set<AbortController>();
let revision = 0;
let profileFlight: Promise<OperatorProfile> | null = null;
let refreshFlight: Promise<OperatorProfile> | null = null;
let signedOut = false;

export function invalidateOperatorRequests() {
  revision++;
  for (const controller of requests) controller.abort();
  requests.clear();
  profileFlight = null;
  refreshFlight = null;
}
export function subscribeOperator(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function emit() { for (const listener of listeners) listener(); }

export async function operatorRequest<T = any>(path: string, init?: RequestInit): Promise<T> {
  if (!/^\/api\/(v2\/operator\/(me|context)(\?.*)?|admin\/mfa\/(status|setup|enroll|verify)|auth\/logout)$/.test(path)) throw new OperatorClientError(400, 'INVALID_REQUEST');
  const generation = revision;
  const controller = new AbortController();
  requests.add(controller);
  const abort = () => controller.abort();
  init?.signal?.addEventListener('abort', abort, { once: true });
  if (init?.signal?.aborted) controller.abort();
  try {
    const response = await fetch(path, { ...init, cache: 'no-store', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...init?.headers }, signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    if (generation !== revision || controller.signal.aborted) throw new DOMException('Stale operator request', 'AbortError');
    if (!response.ok) throw new OperatorClientError(response.status, typeof data.code === 'string' ? data.code : 'REQUEST_FAILED');
    return data;
  } finally {
    requests.delete(controller);
    init?.signal?.removeEventListener('abort', abort);
  }
}

function profile(data: any): OperatorProfile {
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (!uuid.test(data?.authUserId) || !uuid.test(data?.operatorId) || data.status !== 'ACTIVE' ||
      !['aal1', 'aal2'].includes(data.aal) || data.operatorMfaOk !== (data.aal === 'aal2') ||
      !(data.displayName === null || typeof data.displayName === 'string')) throw new OperatorClientError(503, 'AUTH_UNAVAILABLE');
  return { authUserId: data.authUserId, operatorId: data.operatorId, displayName: data.displayName,
    status: 'ACTIVE', aal: data.aal, operatorMfaOk: data.operatorMfaOk };
}

export function refreshOperatorSession() {
  if (signedOut) return Promise.reject(new OperatorClientError(401, 'AUTH_MISSING'));
  if (!refreshFlight) {
    const pending = operatorRequest('/api/v2/operator/me', { method: 'POST', body: JSON.stringify({ action: 'refresh' }) }).then(profile);
    refreshFlight = pending;
    void pending.finally(() => { if (refreshFlight === pending) refreshFlight = null; }).catch(() => {});
  }
  return refreshFlight;
}

export function getOperatorProfile() {
  if (signedOut) return Promise.reject(new OperatorClientError(401, 'AUTH_MISSING'));
  if (!profileFlight) {
    const pending = operatorRequest('/api/v2/operator/me').catch((error) => {
      if (error instanceof OperatorClientError && error.status === 401) return refreshOperatorSession();
      throw error;
    }).then(profile);
    profileFlight = pending;
    void pending.finally(() => { if (profileFlight === pending) profileFlight = null; }).catch(() => {});
  }
  return profileFlight;
}

export async function signInOperator(email: string, password: string) {
  invalidateOperatorRequests();
  const result = profile(await operatorRequest('/api/v2/operator/me', {
    method: 'POST', body: JSON.stringify({ action: 'signin', email, password }),
  }));
  signedOut = false;
  emit();
  return result;
}

export async function reauthenticateOperator(password: string, signal?: AbortSignal) {
  return profile(await operatorRequest('/api/v2/operator/me', {
    method: 'POST', signal, body: JSON.stringify({ action: 'reauth', password }),
  }));
}

export async function logoutOperator() {
  signedOut = true;
  invalidateOperatorRequests();
  window.dispatchEvent(new Event('operator-logout'));
  try { await operatorRequest('/api/auth/logout', { method: 'POST', body: '{}' }); }
  finally { emit(); }
}
