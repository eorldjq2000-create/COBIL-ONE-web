// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { setAuthProviderForTest } from './auth';
import { subscribeCompanyChanges } from './realtime';
import { deferred, fakeAuth } from './__tests__/fixtures';

const transport = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock('./supabase', () => ({ getSupabaseClient: () => transport.client }));

describe('v2 company change signals', () => {
  let receive: (message: { payload: unknown }) => void;
  let channel: { on: ReturnType<typeof vi.fn>; subscribe: ReturnType<typeof vi.fn> };
  let restoreAuth: () => void;
  const cleanups: Array<() => void> = [];
  const signal = { resource_type: 'employment_contract', resource_id: 'row-a', event_version: 1 };
  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    channel = {
      on: vi.fn((_type, _filter, handler) => { receive = handler; return channel; }),
      subscribe: vi.fn(() => channel),
    };
    transport.client = {
      channel: vi.fn(() => channel), removeChannel: vi.fn().mockResolvedValue('ok'),
      realtime: { setAuth: vi.fn().mockResolvedValue(undefined) },
    };
  });
  afterEach(() => { cleanups.splice(0).forEach((stop) => stop()); restoreAuth(); });

  async function listen(onChange = vi.fn()) {
    const stop = subscribeCompanyChanges('company-a', onChange);
    cleanups.push(stop);
    await waitFor(() => expect(channel.subscribe).toHaveBeenCalledTimes(1));
    return { onChange, stop };
  }

  it('subscribes to private company:<id> broadcast change with an authenticated token', async () => {
    const { onChange } = await listen();
    expect(transport.client.channel).toHaveBeenCalledExactlyOnceWith('company:company-a', { config: { private: true } });
    expect(channel.on).toHaveBeenCalledWith('broadcast', { event: 'change' }, expect.any(Function));
    expect((transport.client.realtime as { setAuth: unknown }).setAuth).toHaveBeenCalledWith('fake-access-token');
    receive({ payload: signal });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(signal);
  });

  it('deduplicates the exact resource/type/version tuple only', async () => {
    const { onChange } = await listen();
    receive({ payload: signal }); receive({ payload: signal });
    expect(onChange).toHaveBeenCalledTimes(1);
    receive({ payload: { ...signal, resource_id: 'row-b' } });
    expect(onChange).toHaveBeenCalledTimes(2);
    receive({ payload: { ...signal, resource_type: 'employee' } });
    receive({ payload: { ...signal, event_version: 2 } });
    receive({ payload: signal });
    expect(onChange).toHaveBeenCalledTimes(4);
  });

  it('does not forward malformed or sensitive payload fields', async () => {
    const { onChange } = await listen();
    for (const payload of [null, {}, { ...signal, event_version: NaN }, { ...signal, resource_id: '' }]) receive({ payload });
    expect(onChange).not.toHaveBeenCalled();
    receive({ payload: { ...signal, wage_amount: 100, email: 'fake@example.test' } });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(signal);
  });

  it('ignores late messages and removes the channel exactly once after cleanup', async () => {
    const { onChange, stop } = await listen();
    stop(); stop(); receive({ payload: signal });
    expect(onChange).not.toHaveBeenCalled();
    expect(transport.client.removeChannel).toHaveBeenCalledExactlyOnceWith(channel);
  });

  it('keeps a shared subscription alive until the last subscriber leaves', async () => {
    const first = await listen(); const second = await listen();
    first.stop(); receive({ payload: signal });
    expect(first.onChange).not.toHaveBeenCalled();
    expect(second.onChange).toHaveBeenCalledTimes(1);
    expect(transport.client.removeChannel).not.toHaveBeenCalled();
    second.stop();
    expect(transport.client.removeChannel).toHaveBeenCalledTimes(1);
  });

  it('does not subscribe after cleanup while authentication is still pending', async () => {
    const session = deferred<unknown>(); const auth = fakeAuth();
    auth.methods.getSession.mockReturnValueOnce(session.promise);
    setAuthProviderForTest(auth.provider);
    const stop = subscribeCompanyChanges('company-a', vi.fn());
    stop();
    session.resolve({ data: { session: { access_token: 'fake' } }, error: null });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(channel.subscribe).not.toHaveBeenCalled();
  });
});
