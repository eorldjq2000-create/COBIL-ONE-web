import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from './auth';
import { setRequestCompany } from './requestCompany';
import { V2Error, v2Fetch, v2List, v2Mutate } from './client';
import { fakeAuth, jsonResponse } from './__tests__/fixtures';

describe('v2 client requests', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset().mockImplementation(async () => jsonResponse());
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { setRequestCompany(null); restoreAuth(); vi.unstubAllGlobals(); });

  it('attaches the token and explicit company/branch headers without mutating caller headers', async () => {
    const headers = new Headers({ 'x-custom': 'kept', authorization: 'obsolete' });
    await v2Fetch('/api/v2/r/items', { headers, companyId: 'company-a', branchId: 'branch-a' });
    const sent = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(sent.get('authorization')).toBe('Bearer fake-access-token');
    expect(sent.get('x-company-id')).toBe('company-a');
    expect(sent.get('x-branch-id')).toBe('branch-a');
    expect(sent.get('x-custom')).toBe('kept');
    expect(headers.get('authorization')).toBe('obsolete');
  });

  it.each([null, '', '   '])('makes no request for missing token %j', async (token) => {
    setAuthProviderForTest(fakeAuth(token).provider);
    await expect(v2Fetch('/api/v2/r/items')).rejects.toMatchObject({
      name: 'V2Error', code: 'UNAUTHENTICATED', status: 401,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('adds an idempotency key to %s', async (method) => {
    await v2Fetch('/api/v2/r/items', { method, body: '{}' });
    const sent = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(sent.get('idempotency-key')).toMatch(/^[0-9a-f-]{36}$/i);
    expect(sent.get('content-type')).toBe('application/json');
  });

  it('does not add an idempotency key to GET', async () => {
    await v2Fetch('/api/v2/r/items');
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).has('idempotency-key')).toBe(false);
  });

  it('keeps a caller-supplied key case-insensitively', async () => {
    await v2Fetch('/api/v2/r/items', { method: 'post', headers: { 'iDEMPOTENCY-kEY': 'caller-key' } });
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('idempotency-key')).toBe('caller-key');
  });

  it('reuses one key and body when retrying a failed write', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 503)).mockResolvedValueOnce(jsonResponse({ id: 'saved' }, 201));
    const result = await v2Mutate('/api/v2/r/items', { method: 'POST', body: '{"name":"test"}' }, { retries: 1 });
    expect(result).toEqual({ id: 'saved' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const keys = fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get('idempotency-key'));
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/i);
    expect(keys[1]).toBe(keys[0]);
    expect(fetchMock.mock.calls.map(([, init]) => init?.body)).toEqual(['{"name":"test"}', '{"name":"test"}']);
  });

  it('retries network failure with the caller key and does not retry forbidden writes', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(jsonResponse());
    await v2Mutate('/api/v2/r/items', { method: 'POST', headers: { 'Idempotency-Key': 'stable' } }, { retries: 1 });
    expect(fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get('idempotency-key'))).toEqual(['stable', 'stable']);
    fetchMock.mockClear().mockResolvedValue(jsonResponse({ error: { code: 'FORBIDDEN' } }, 403));
    await expect(v2Mutate('/api/v2/r/items', { method: 'POST' })).rejects.toBeInstanceOf(V2Error);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([[0, 1], [500, 200], [3.7, 3], [NaN, 50]])('clamps limit %s to %i and encodes filters', async (limit, expected) => {
    await v2List('employment-contracts', { limit, offset: 4, filters: { contract_type: '정규직,%2C &+', status: null } });
    const url = new URL(String(fetchMock.mock.calls[0][0]), 'http://localhost');
    expect(url.pathname).toBe('/api/v2/r/employment-contracts');
    expect(url.searchParams.get('limit')).toBe(String(expected));
    expect(url.searchParams.get('offset')).toBe('4');
    expect(url.searchParams.get('contract_type')).toBe('정규직,%2C &+');
    expect(url.searchParams.has('status')).toBe(false);
  });

  it('rejects paths outside the v2 API before sending credentials', async () => {
    await expect(v2Fetch('https://outside.example.test/api/v2/r/items')).rejects.toMatchObject({ code: 'INVALID_PATH' });
    await expect(v2Fetch('/api/v2/../../outside')).rejects.toMatchObject({ code: 'INVALID_PATH' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('V1: 저장 후 v2Fetch(\'/api/v2/x\', {}) -> 보낸 헤더 x-company-id 가 U', async () => {
    const U = '11111111-1111-4111-8111-111111111111';
    setRequestCompany({ id: U, code: 'CO_A' });
    await v2Fetch('/api/v2/x', {});
    const sent = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(sent.get('x-company-id')).toBe(U);
  });

  it('V2: companyId: \'CO_A\' -> U', async () => {
    const U = '11111111-1111-4111-8111-111111111111';
    setRequestCompany({ id: U, code: 'CO_A' });
    await v2Fetch('/api/v2/x', { companyId: 'CO_A' });
    const sent = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(sent.get('x-company-id')).toBe(U);
  });
});
