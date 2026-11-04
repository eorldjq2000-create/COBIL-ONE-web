import type { Firestore } from 'firebase-admin/firestore';

// MY-DB src/lib/billing/seatTypes.ts 와 같은 목록 (코드 공유 금지 — 복사)
export const SEAT_MODULE_IDS = ['core', 'scm', 'production', 'sales', 'finance', 'hr', 'approval', 'qms'] as const;
export const DEFAULT_SEAT_INCLUDED = 5;
export const MAX_EXTRA_SEATS = 500;

type Rec = Record<string, unknown>;
export type SeatUsage = Record<string, number>;

export function seatIncludedKey(moduleId: string): string {
  return `seatIncluded${moduleId.charAt(0).toUpperCase()}${moduleId.slice(1)}`;
}

export function includedOf(pricing: Rec | undefined, moduleId: string): number {
  const raw = pricing?.[seatIncludedKey(moduleId)];
  return typeof raw === 'number' ? raw : DEFAULT_SEAT_INCLUDED;
}

/** 회사 문서에서 구독 중(ACTIVE/TRIAL) 모듈 id 목록 */
export function subscribedModules(company: Rec | undefined): string[] {
  const mods = (company?.activeModules || {}) as Record<string, { status?: string } | undefined>;
  return SEAT_MODULE_IDS.filter((id) => mods[id]?.status === 'ACTIVE' || mods[id]?.status === 'TRIAL');
}

export function extraOf(company: Rec | undefined, moduleId: string): number {
  const seats = company?.moduleSeats as Record<string, { extra?: unknown } | undefined> | undefined;
  return Number(seats?.[moduleId]?.extra || 0);
}

export function toEpochMs(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string') {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  const o = v as { toMillis?: () => number; toDate?: () => Date; seconds?: number; _seconds?: number };
  if (typeof o.toMillis === 'function') return o.toMillis();
  if (typeof o.toDate === 'function') return o.toDate().getTime();
  const sec = o.seconds ?? o._seconds;
  return typeof sec === 'number' ? sec * 1000 : null;
}

/**
 * 모듈별 사용 좌석 = 탈퇴 아닌 사용자(moduleAccess 배열에 포함, 배열이 아니면 구독 모듈 전부)
 * + 유효 대기 초대(module_access 배열에 포함, 배열이 아니면 구독 모듈 전부).
 */
export function tallyUsage(users: Rec[], invites: Rec[], subscribed: string[], nowMs: number = Date.now()): SeatUsage {
  const used: SeatUsage = {};
  for (const m of SEAT_MODULE_IDS) used[m] = 0;
  const add = (access: unknown) => {
    for (const m of Array.isArray(access) ? access : subscribed) if (typeof m === 'string' && m in used) used[m]++;
  };
  for (const u of users) {
    if (u.status === 'WITHDRAWN' || u.is_withdrawn === true) continue;
    add(u.moduleAccess);
  }
  for (const inv of invites) {
    if (inv.status !== 'PENDING') continue;
    const exp = toEpochMs(inv.expires_at ?? inv.expiresAt);
    if (exp !== null && exp <= nowMs) continue;
    add(inv.module_access);
  }
  return used;
}

/** 회사 Users(등호 조회 1개) + StaffInvites(PENDING, 회사 하위 컬렉션) → 모듈별 사용. 새 복합 인덱스 불필요. */
export async function loadSeatUsage(db: Firestore, code: string, subscribed: string[], nowMs: number = Date.now()): Promise<SeatUsage> {
  const [users, invites] = await Promise.all([
    db.collection('Users').where('company_code', '==', code).get(),
    db.collection('Companies').doc(code).collection('StaffInvites').where('status', '==', 'PENDING').get(),
  ]);
  return tallyUsage(users.docs.map((d) => d.data()), invites.docs.map((d) => d.data()), subscribed, nowMs);
}

export type SeatFail = { status: number; body: Rec };
export type SeatPlan = { updates: Rec } | { fail: SeatFail };

const fail = (status: number, body: Rec): SeatPlan => ({ fail: { status, body } });

/**
 * update-subscription 의 moduleSeats 본문 검증 + 쓰기 필드 계획. 쓰기는 하지 않는다(호출부가 batch).
 * 정원(포함+extra) < 사용 이면서 extra 를 줄이는 요청은 409.
 */
export async function planSeatUpdate(db: Firestore, code: string, requested: unknown, bodyModules: unknown): Promise<SeatPlan> {
  if (requested === undefined || requested === null) return { updates: {} };
  if (typeof requested !== 'object' || Array.isArray(requested)) return fail(400, { error: 'INVALID_MODULE_SEATS' });
  const entries = Object.entries(requested as Rec);
  if (entries.length === 0) return { updates: {} };
  if (!code) return fail(400, { error: 'NO_COMPANY' });

  const companySnap = await db.collection('Companies').doc(code).get();
  if (!companySnap.exists) return fail(404, { error: 'Company not found' });
  const company = companySnap.data() as Rec | undefined;
  const subscribed = bodyModules && typeof bodyModules === 'object'
    ? SEAT_MODULE_IDS.filter((id) => Boolean((bodyModules as Rec)[id]))
    : subscribedModules(company);

  const wanted: Record<string, number> = {};
  for (const [m, v] of entries) {
    const extra = (v as { extra?: unknown } | null)?.extra;
    if (!(subscribed as string[]).includes(m)) return fail(400, { error: 'MODULE_NOT_SUBSCRIBED', module: m });
    if (typeof extra !== 'number' || !Number.isInteger(extra) || extra < 0 || extra > MAX_EXTRA_SEATS) {
      return fail(400, { error: 'INVALID_EXTRA', module: m });
    }
    wanted[m] = extra;
  }

  const pricingSnap = await db.collection('SystemConfig').doc('Pricing').get();
  const pricing = pricingSnap.exists ? (pricingSnap.data() as Rec) : {};
  const used = await loadSeatUsage(db, code, subscribed as string[]);
  const updates: Rec = {};
  for (const [m, extra] of Object.entries(wanted)) {
    const limit = includedOf(pricing, m) + extra;
    if (extra < extraOf(company, m) && limit < used[m]) return fail(409, { error: 'SEAT_BELOW_ASSIGNED', module: m, limit, used: used[m] });
    updates[`moduleSeats.${m}`] = { extra, extraUnitPrice: 0, pricingVersion: 'ADMIN' };
  }
  return { updates };
}
