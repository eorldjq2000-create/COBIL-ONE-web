import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMockFirestore, MockDocumentSnapshot, MockQuerySnapshot } from './tokenTestFirestore';
import { processTokenExpiry } from './tokenExpiry';
import { NotificationTriggerService } from '@/services/notification-trigger.service';

function createTestDb() {
  const db = createMockFirestore();
  (db as any).collectionGroup = (colName: string) => ({
    select: () => ({
      get: async () => {
        const docsMap = (db as any).docs as Map<string, any>;
        const matching: any[] = [];
        for (const [path, data] of docsMap.entries()) {
          if (path.includes(`/${colName}/`)) {
            const parts = path.split('/');
            matching.push(new MockDocumentSnapshot(parts[parts.length - 1], db.doc(path), data, true));
          }
        }
        return new MockQuerySnapshot(matching);
      },
    }),
  });
  return db;
}

describe('tokenExpiry service (SPEC §9 8번)', () => {
  const baseNow = new Date('2026-09-26T00:00:00.000Z');
  let sendNotificationSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    sendNotificationSpy = vi.spyOn(NotificationTriggerService, 'sendNotification').mockResolvedValue(undefined as any);
  });

  it('S7 만료 처리: 만료일 지난 묶음 EXPIRED, 원장 EXPIRE 기록, ai_token_balance 감소', async () => {
    const db = createTestDb();
    db._setDoc('Companies/COMP_A', { ai_token_balance: 100, token_lots_migrated_at: new Date() });
    db._setDoc('Companies/COMP_A/TokenLots/lot_exp', { kind: 'PAID', remaining: 40, granted: 50, paid_won: 50000, status: 'ACTIVE', expires_at: new Date('2026-09-20T00:00:00.000Z') });
    db._setDoc('Companies/COMP_A/TokenLots/lot_alive', { kind: 'BONUS', remaining: 60, granted: 60, paid_won: null, status: 'ACTIVE', expires_at: new Date('2026-12-01T00:00:00.000Z') });

    const res = await processTokenExpiry(db, baseNow);
    expect(res.expired_lots).toBe(1);
    expect(res.expired_tokens).toBe(40);

    const lotExp = db._getDoc('Companies/COMP_A/TokenLots/lot_exp').data();
    expect(lotExp.status).toBe('EXPIRED');
    expect(lotExp.remaining).toBe(0);
    expect(lotExp.expired_tokens).toBe(40);

    const compA = db._getDoc('Companies/COMP_A').data();
    expect(compA.ai_token_balance).toBe(60);

    const txDocs = (db as any).docs as Map<string, any>;
    const ledgerKey = Array.from(txDocs.keys()).find((k) => k.startsWith('Companies/COMP_A/CoinTransactions/'));
    expect(ledgerKey).toBeDefined();
    const ledger = txDocs.get(ledgerKey!);
    expect(ledger.type).toBe('EXPIRE');
    expect(ledger.amount).toBe(-40);
    expect(ledger.balance_after).toBe(60);
    expect(ledger.allocations).toEqual([{ lot_id: 'lot_exp', kind: 'PAID', amount: 40 }]);
  });

  it('S7 만료 30일 안: notice_sent_at 설정 + 알림 1건 발송, 다음 날 재실행 시 0건', async () => {
    const db = createTestDb();
    db._setDoc('Companies/COMP_B', { ai_token_balance: 50 });
    db._setDoc('Companies/COMP_B/TokenLots/lot_soon_paid', {
      kind: 'PAID', remaining: 20, granted: 30, paid_won: 30000, status: 'ACTIVE',
      expires_at: new Date('2026-10-10T14:59:59.999Z'),
    });
    db._setDoc('Companies/COMP_B/TokenLots/lot_soon_bonus', {
      kind: 'BONUS', remaining: 30, granted: 30, paid_won: null, status: 'ACTIVE',
      expires_at: new Date('2026-10-15T14:59:59.999Z'),
    });

    const res1 = await processTokenExpiry(db, baseNow);
    expect(res1.notices).toBe(1);
    expect(sendNotificationSpy).toHaveBeenCalledTimes(1);
    expect(sendNotificationSpy).toHaveBeenCalledWith('COMP_B', expect.objectContaining({
      type: 'WARNING',
      title: '[AI 토큰] 만료 예정',
      message: expect.stringMatching(/유료 20·보너스 30 토큰이 만료됩니다/),
      link: '/settings?tab=ai',
    }));

    const lot1 = db._getDoc('Companies/COMP_B/TokenLots/lot_soon_paid').data();
    expect(lot1.notice_sent_at).toBeDefined();

    // 다음 날 재실행 시 notice_sent_at 존재하여 알림 0건
    const nextDay = new Date(baseNow.getTime() + 24 * 60 * 60 * 1000);
    const res2 = await processTokenExpiry(db, nextDay);
    expect(res2.notices).toBe(0);
    expect(sendNotificationSpy).toHaveBeenCalledTimes(1); // 여전히 1회
  });

  it('S7 INVOICED 회사: 만료 처리와 만료 알림 둘 다 건너뜀 (둘 다 0건)', async () => {
    const db = createTestDb();
    db._setDoc('Companies/COMP_INV', { ai_token_balance: 100, token_contract_mode: 'INVOICED' });
    db._setDoc('Companies/COMP_INV/TokenLots/lot_exp', {
      kind: 'PAID', remaining: 50, granted: 50, paid_won: 50000, status: 'ACTIVE',
      expires_at: new Date('2026-09-01T00:00:00.000Z'),
    });
    db._setDoc('Companies/COMP_INV/TokenLots/lot_soon', {
      kind: 'BONUS', remaining: 50, granted: 50, paid_won: null, status: 'ACTIVE',
      expires_at: new Date('2026-10-05T00:00:00.000Z'),
    });

    const res = await processTokenExpiry(db, baseNow);
    expect(res.expired_lots).toBe(0);
    expect(res.notices).toBe(0);
    expect(sendNotificationSpy).not.toHaveBeenCalled();

    const lotExp = db._getDoc('Companies/COMP_INV/TokenLots/lot_exp').data();
    expect(lotExp.status).toBe('ACTIVE');
    expect(lotExp.remaining).toBe(50);
  });

  it('회사 하나가 예외를 발생시켜도 나머지 회사는 정상 처리되며 run_date 미기록·나머지 필드 기록', async () => {
    const db = createTestDb();
    db._setDoc('Companies/COMP_ERR', { ai_token_balance: 100 });
    db._setDoc('Companies/COMP_ERR/TokenLots/lot_err', {
      kind: 'PAID', remaining: 10, granted: 10, paid_won: 10000, status: 'ACTIVE',
      expires_at: new Date('2026-09-01T00:00:00.000Z'),
    });
    db._setDoc('Companies/COMP_OK', { ai_token_balance: 100 });
    db._setDoc('Companies/COMP_OK/TokenLots/lot_ok', {
      kind: 'PAID', remaining: 20, granted: 20, paid_won: 20000, status: 'ACTIVE',
      expires_at: new Date('2026-09-01T00:00:00.000Z'),
    });

    db.runTransaction = async (updateFn: any) => {
      const t = {
        get: async (ref: any) => {
          if (ref.path === 'Companies/COMP_ERR') throw new Error('DB connection simulated error');
          return ref.get();
        },
        update: vi.fn(),
        set: vi.fn(),
      };
      return updateFn(t);
    };

    const res = await processTokenExpiry(db, baseNow);
    expect(res.companies_failed).toBe(1);
    expect(res.expired_lots).toBe(1); // COMP_OK 처리됨

    const snapshot = db._getDoc('AdminMetrics/token_liability').data();
    expect(snapshot.run_date).toBeUndefined();
    expect(snapshot.paid_lots).toBe(1);
    expect(snapshot.paid_outstanding_tokens).toBe(10);
  });

  it('발행잔액 집계: 환불대기 포함, 보너스 제외, paid_won null 제외', async () => {
    const db = createTestDb();
    db._setDoc('Companies/COMP_L1', { ai_token_balance: 80 });
    db._setDoc('Companies/COMP_L1/TokenLots/lot_paid_act', { kind: 'PAID', remaining: 50, granted: 100, paid_won: 100000, status: 'ACTIVE', expires_at: new Date('2028-01-01T00:00:00.000Z') });
    db._setDoc('Companies/COMP_L1/TokenLots/lot_paid_ref_pending', { kind: 'PAID', remaining: 30, granted: 60, paid_won: 60000, status: 'REFUND_PENDING', expires_at: new Date('2028-01-01T00:00:00.000Z') });
    db._setDoc('Companies/COMP_L1/TokenLots/lot_bonus', { kind: 'BONUS', remaining: 100, granted: 100, paid_won: null, status: 'ACTIVE', expires_at: new Date('2028-01-01T00:00:00.000Z') });
    db._setDoc('Companies/COMP_L1/TokenLots/lot_null_paid', { kind: 'PAID', remaining: 50, granted: 50, paid_won: null, status: 'ACTIVE', expires_at: new Date('2028-01-01T00:00:00.000Z') });

    const res = await processTokenExpiry(db, baseNow);
    expect(res.liability_won).toBe(80000);

    const snapshot = db._getDoc('AdminMetrics/token_liability').data();
    expect(snapshot.paid_outstanding_won).toBe(80000);
    expect(snapshot.paid_outstanding_tokens).toBe(80);
    expect(snapshot.paid_lots).toBe(2);
    expect(snapshot.companies).toBe(1);
    expect(snapshot.run_date).toBe('2026-09-26');
  });

  it('알림이 throw 해도 만료 반영·notice_sent_at 설정', async () => {
    const db = createTestDb();
    sendNotificationSpy.mockRejectedValueOnce(new Error('Notification failure'));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    db._setDoc('Companies/COMP_FAIL_NOTICE', { ai_token_balance: 100 });
    db._setDoc('Companies/COMP_FAIL_NOTICE/TokenLots/lot_exp', {
      kind: 'PAID', remaining: 40, granted: 50, paid_won: 50000, status: 'ACTIVE',
      expires_at: new Date('2026-09-20T00:00:00.000Z'),
    });
    db._setDoc('Companies/COMP_FAIL_NOTICE/TokenLots/lot_soon', {
      kind: 'PAID', remaining: 60, granted: 60, paid_won: 60000, status: 'ACTIVE',
      expires_at: new Date('2026-10-10T00:00:00.000Z'),
    });

    const res = await processTokenExpiry(db, baseNow);
    expect(res.companies_failed).toBe(0);
    expect(res.expired_lots).toBe(1);
    expect(res.expired_tokens).toBe(40);
    expect(db._getDoc('Companies/COMP_FAIL_NOTICE').data().ai_token_balance).toBe(60);
    expect(db._getDoc('Companies/COMP_FAIL_NOTICE/TokenLots/lot_exp').data().status).toBe('EXPIRED');
    expect(db._getDoc('Companies/COMP_FAIL_NOTICE/TokenLots/lot_soon').data().notice_sent_at).toBeDefined();
    expect(warnSpy).toHaveBeenCalled();
  });
});
