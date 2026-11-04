// 서버 전용 — 화면 import 금지. 공급자 열기(키 복호화 포함, 네트워크 없음)
import { buildTaxProvider, type BuildTaxProviderDeps, type ProviderFactoryError } from '../providerFactory.server';
import { makeCreatePopbill } from '../popbillProvider';
import type { FlowMode, FlowProvider, TaxDb } from './types';

export type TaxProviderGate =
  | { ok: true; mode: FlowMode; provider: FlowProvider }
  | { ok: false; reason: ProviderFactoryError };

export async function openTaxProvider(
  db: TaxDb,
  env: Record<string, string | undefined> = process.env,
  createPopbill?: BuildTaxProviderDeps['createPopbill']
): Promise<TaxProviderGate> {
  const factory = createPopbill ?? makeCreatePopbill({ fetch: (url, init) => fetch(url, init), nowMs: () => Date.now() });
  const built = await buildTaxProvider({ db, env, createPopbill: factory });
  if (!built.ok) return { ok: false, reason: built.code };
  return { ok: true, mode: built.mode, provider: built.provider as FlowProvider };
}

/** 연동 상태 — 비밀값 없이 모드만. 키가 없거나 복호화가 안 되면 null */
export async function taxProviderMode(
  db: TaxDb,
  env: Record<string, string | undefined> = process.env
): Promise<FlowMode | null> {
  try {
    const gate = await openTaxProvider(db, env, () => ({}) as never);
    return gate.ok ? gate.mode : null;
  } catch {
    return null;
  }
}
