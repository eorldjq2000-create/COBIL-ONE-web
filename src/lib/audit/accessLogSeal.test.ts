import { beforeEach, describe, expect, it, vi } from 'vitest';

const worm = vi.hoisted(() => ({ logWORMEvent: vi.fn() }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: worm.logWORMEvent }));

import {
  ANOMALY_THRESHOLDS, digestDay, findAnomalies, purgeBefore, purgeExpired, sealDay, sealRecent, stableStringify, verifyDay,
} from './accessLogSeal';
import { kstDateStringAfterDays } from '@/lib/kst';

/** 경로 → 데이터 맵으로 동작하는 최소 Firestore 흉내 (문서 ID 범위 질의·배치 삭제만 지원) */
function makeDb(initial: Record<string, any> = {}) {
  const store = new Map<string, any>(Object.entries(initial));
  const ref = (path: string): any => ({
    path,
    id: path.split('/').pop(),
    collection: (n: string) => col(`${path}/${n}`),
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
    create: async (d: any) => {
      if (store.has(path)) throw new Error('ALREADY_EXISTS');
      store.set(path, d);
    },
  });
  const col = (path: string, filters: Array<(id: string) => boolean> = [], lim = Infinity): any => ({
    doc: (id: string) => ref(`${path}/${id}`),
    where: (_f: unknown, op: string, v: string) =>
      col(path, [...filters, (id) => (op === '>=' ? id >= v : id < v)], lim),
    limit: (n: number) => col(path, filters, n),
    get: async () => {
      const ids = [...store.keys()]
        .filter((k) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/'))
        .map((k) => k.slice(path.length + 1))
        .filter((id) => filters.every((f) => f(id)))
        .sort()
        .slice(0, lim);
      return { empty: ids.length === 0, docs: ids.map((id) => ({ id, data: () => store.get(`${path}/${id}`), ref: ref(`${path}/${id}`) })) };
    },
  });
  const db: any = {
    collection: (n: string) => col(n),
    batch: () => {
      const ops: string[] = [];
      return { delete: (r: any) => ops.push(r.path), commit: async () => ops.forEach((p) => store.delete(p)) };
    },
    runTransaction: async (cb: (tx: any) => Promise<any>) => {
      const txMock = {
        get: async (target: any) => target.get(),
        create: async (r: any, d: any) => {
          if (store.has(r.path)) throw new Error('ALREADY_EXISTS');
          store.set(r.path, d);
        },
        set: async (r: any, d: any) => { store.set(r.path, d); },
        delete: async (r: any) => { store.delete(r.path); },
      };
      return await cb(txMock);
    },
  };
  return { db, store };
}

const L = (day: string, uid: string) => `Companies/c1/AccessLogs/${day}_${uid}`;
const ev = (t: number, extra: Record<string, unknown> = {}) => ({ t, k: 'API', p: '/api/hr/staff', ip: '1.2.3.4', r: 'OK', i: 'x', ...extra });
const kstMs = (day: string, hh: number, mm: number) => Date.parse(`${day}T00:00:00+09:00`) + (hh * 60 + mm) * 60000;

describe('accessLogSeal', () => {
  beforeEach(() => vi.clearAllMocks());
  beforeEach(() => worm.logWORMEvent.mockResolvedValue({ logId: 'w1', wormHash: 'h' }));

  it('키 순서·Timestamp 표현이 달라도 같은 digest, 문서 1개를 바꾸면 다른 digest', () => {
    const ts = { toMillis: () => 1000 };
    const a = [{ id: 'D_u1', data: { uid: 'u1', last_at: ts, events: [{ t: 1, k: 'API' }] } }];
    const b = [{ id: 'D_u1', data: { events: [{ k: 'API', t: 1 }], last_at: new Date(1000), uid: 'u1' } }];
    expect(digestDay(a).digest).toBe(digestDay(b).digest);
    expect(stableStringify({ b: 1, a: undefined })).toBe('{"b":1}');
    const c = [{ id: 'D_u1', data: { uid: 'u1', last_at: ts, events: [{ t: 2, k: 'API' }] } }];
    expect(digestDay(c).digest).not.toBe(digestDay(a).digest);
    expect(digestDay([]).docs).toBe(0);
  });

  it('봉인 후 OK, 문서 변경 시 TAMPERED, 봉인 없으면 UNSEALED', async () => {
    const day = '2026-10-01';
    const { db, store } = makeDb({ [L(day, 'u1')]: { uid: 'u1', events: [ev(1)] } });
    expect(await verifyDay(db, 'c1', day)).toBe('UNSEALED');
    await sealDay(db, 'c1', day);
    expect(await verifyDay(db, 'c1', day)).toBe('OK');
    store.set(L(day, 'u1'), { uid: 'u1', events: [ev(2)] });
    expect(await verifyDay(db, 'c1', day)).toBe('TAMPERED');
    expect(worm.logWORMEvent).toHaveBeenCalledWith(expect.objectContaining({ actionType: 'ACCESS_LOG_SEAL', targetId: day }));
  });

  it('버킷 0개 날도 7일 모두 봉인하고, 이미 봉인된 날은 다시 봉인하지 않는다', async () => {
    const now = new Date('2026-10-06T00:00:00Z');
    const { db, store } = makeDb();
    const first = await sealRecent(db, 'c1', now);
    expect(first).toHaveLength(7);
    expect(first.every((s) => s.docs === 0)).toBe(true);
    expect(store.has(`Companies/c1/AccessLogSeals/${kstDateStringAfterDays(-1, now)}`)).toBe(true);
    worm.logWORMEvent.mockClear();
    expect(await sealRecent(db, 'c1', now)).toHaveLength(0);
    expect(worm.logWORMEvent).not.toHaveBeenCalled();
  });

  it('730일 경계: 729일·730일(기준일 당일) 보존, 731일 삭제', async () => {
    const now = new Date('2026-10-06T00:00:00Z');
    const d = (n: number) => kstDateStringAfterDays(-n, now);
    const { db, store } = makeDb({
      [L(d(729), 'u1')]: { uid: 'u1' }, [L(d(730), 'u1')]: { uid: 'u1' },
      [L(d(731), 'u1')]: { uid: 'u1' }, [`${L(d(731), 'u2')}_h09`]: { uid: 'u2', overflow: true },
      [L(d(0), 'u1')]: { uid: 'u1' }, [L(d(1), 'u1')]: { uid: 'u1' },
    });
    expect(await purgeExpired(db, 'c1', now)).toBe(2);
    expect([...store.keys()].sort()).toEqual([L(d(0), 'u1'), L(d(1), 'u1'), L(d(729), 'u1'), L(d(730), 'u1')].sort());
  });

  it('어제·오늘을 지우는 cutoff 는 삭제 0건', async () => {
    const { db, store } = makeDb({ [L(kstDateStringAfterDays(-1), 'u1')]: { uid: 'u1' } });
    expect(await purgeBefore(db, 'c1', kstDateStringAfterDays(0))).toBe(0);
    expect(store.size).toBe(1);
  });
});

describe('findAnomalies', () => {
  const wed = '2026-10-07';
  const run = (events: any[], extra: Record<string, unknown> = {}) =>
    findAnomalies([{ date: wed, status: 'OK', docs: [{ id: `${wed}_u1`, data: { uid: 'u1', events, ...extra } }] }], '2026-12-31');
  const types = (a: Array<{ type: string }>) => a.map((x) => x.type);

  it('업무시간 외 경계: 21:59 아님 / 22:00 해당 / 06:59 해당 / 07:00 아님', () => {
    expect(types(run([ev(kstMs(wed, 21, 59))]))).not.toContain('OFF_HOURS');
    expect(types(run([ev(kstMs(wed, 22, 0))]))).toContain('OFF_HOURS');
    expect(types(run([ev(kstMs(wed, 6, 59))]))).toContain('OFF_HOURS');
    expect(types(run([ev(kstMs(wed, 7, 0))]))).not.toContain('OFF_HOURS');
    expect(types(run([ev(kstMs('2026-10-10', 12, 0))]))).toContain('OFF_HOURS');
  });

  it('500건 아님 / 501건 해당, 정보주체 1,000명 초과, 거부 5회, 다운로드, overflow', () => {
    const n = (c: number) => Array.from({ length: c }, (_, i) => ev(kstMs(wed, 10, 0) + i));
    expect(types(run(n(ANOMALY_THRESHOLDS.maxEventsPerDay)))).not.toContain('HEAVY_ACCESS');
    expect(types(run(n(501)))).toContain('HEAVY_ACCESS');
    const ids = Array.from({ length: 1001 }, (_, i) => `s${i}`);
    expect(types(run([ev(kstMs(wed, 10, 0), { s: ids.slice(0, 50) }), ...Array.from({ length: 20 }, () => ev(kstMs(wed, 10, 1), { s: ids.slice(0, 50) }))]))).toContain('HEAVY_ACCESS');
    const denied = (c: number) => Array.from({ length: c }, () => ev(kstMs(wed, 10, 0), { r: 'MFA_REQUIRED' }));
    expect(types(run(denied(4)))).not.toContain('DENIED_REPEAT');
    expect(types(run(denied(5)))).toContain('DENIED_REPEAT');
    expect(types(run([ev(kstMs(wed, 10, 0), { k: 'DOWNLOAD' })]))).toContain('DOWNLOAD');
    expect(types(run([ev(kstMs(wed, 10, 0))], { overflow: true }))).toContain('OVERFLOW');
  });

  it('봉인 불일치·미봉인·영업일 기록 0건은 SEAL_ISSUE, 주말 0건·오늘은 제외', () => {
    const d = (date: string, status: any) => ({ date, status, docs: [] as any[] });
    const a = findAnomalies([d(wed, 'TAMPERED'), d('2026-10-10', 'OK'), d('2026-10-08', 'UNSEALED')], '2026-10-08');
    expect(a.map((x) => `${x.date}:${x.detail}`)).toEqual([`${wed}:TAMPERED`, `${wed}:NO_RECORDS`]);
  });
});
