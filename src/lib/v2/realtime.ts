import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { getAccessToken } from './auth';
import { V2Error } from './errors';
import { getSupabaseClient } from './supabase';

export interface CompanyChange { resource_type: string; resource_id: string; event_version: number }
interface Listener { change: (change: CompanyChange) => void; error?: (error: Error) => void }
interface Subscription {
  client: SupabaseClient;
  channel?: RealtimeChannel;
  listeners: Set<Listener>;
  seen: Set<string>;
  active: boolean;
}

const subscriptions = new Map<string, Subscription>();
const retiring = new Map<string, Promise<unknown>>();

function readChange(payload: unknown): CompanyChange | null {
  if (!payload || typeof payload !== 'object') return null;
  const { resource_type, resource_id, event_version } = payload as Partial<CompanyChange>;
  if (typeof resource_type !== 'string' || !resource_type.trim() || typeof resource_id !== 'string' || !resource_id.trim()) return null;
  if (typeof event_version !== 'number' || !Number.isSafeInteger(event_version) || event_version < 1) return null;
  return { resource_type, resource_id, event_version };
}

function reportError(sub: Subscription, error: Error): void {
  if (!sub.active) return;
  for (const listener of sub.listeners) listener.error?.(error);
}

async function start(companyId: string, sub: Subscription): Promise<void> {
  try {
    await retiring.get(companyId);
    const token = await getAccessToken();
    if (!sub.active) return;
    if (!token?.trim()) throw new V2Error('UNAUTHENTICATED');
    await sub.client.realtime.setAuth(token);
    if (!sub.active) return;
    sub.channel = sub.client.channel(`company:${companyId}`, { config: { private: true } });
    sub.channel.on('broadcast', { event: 'change' }, ({ payload }) => {
      if (!sub.active) return;
      const change = readChange(payload);
      if (!change) return;
      const key = JSON.stringify([change.resource_type, change.resource_id, change.event_version]);
      if (sub.seen.has(key)) return;
      sub.seen.add(key);
      for (const listener of sub.listeners) listener.change(change);
    }).subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reportError(sub, new V2Error(503, 'REALTIME_UNAVAILABLE'));
    });
  } catch {
    reportError(sub, new V2Error(503, 'REALTIME_UNAVAILABLE'));
  }
}

export function subscribeCompanyChanges(
  companyId: string,
  onChange: (change: CompanyChange) => void,
  onError?: (error: Error) => void,
): () => void {
  if (!companyId.trim()) return () => {};
  let sub = subscriptions.get(companyId);
  if (!sub) {
    sub = { client: getSupabaseClient(), listeners: new Set(), seen: new Set(), active: true };
    subscriptions.set(companyId, sub);
    void start(companyId, sub);
  }
  const listener: Listener = { change: onChange, error: onError };
  sub.listeners.add(listener);
  const current = sub;
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    current.listeners.delete(listener);
    if (current.listeners.size > 0) return;
    current.active = false;
    current.seen.clear();
    subscriptions.delete(companyId);
    if (current.channel) {
      const removal = current.client.removeChannel(current.channel).catch(() => undefined);
      retiring.set(companyId, removal);
      void removal.then(() => { if (retiring.get(companyId) === removal) retiring.delete(companyId); });
    }
  };
}
