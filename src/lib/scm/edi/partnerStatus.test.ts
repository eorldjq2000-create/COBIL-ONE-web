import { describe, expect, it } from 'vitest';
import {
  EdiPartnerStatus,
  nextPartnerStatus,
  PartnerAction,
  PartnerStatusTransitionError,
} from './partnerStatus';

describe('partnerStatus - nextPartnerStatus', () => {
  const allStatuses: EdiPartnerStatus[] = ['SETUP', 'TEST', 'LIVE', 'PAUSED'];
  const allActions: PartnerAction[] = ['TO_TEST', 'GO_LIVE', 'PAUSE', 'RESUME'];

  const allowedPairs = new Set([
    'SETUP:TO_TEST',
    'TEST:GO_LIVE',
    'LIVE:PAUSE',
    'PAUSED:RESUME',
    'LIVE:TO_TEST',
    'PAUSED:TO_TEST',
  ]);

  it('exactly 6 allowed transitions and 10 rejected transitions across all 16 pairs', () => {
    let allowedCount = 0;
    let rejectedCount = 0;

    const validCtx = {
      transport: 'PORTAL' as const,
      setup_fee: { state: 'PAID' as const },
      last_test: { ok: true },
    };

    for (const status of allStatuses) {
      for (const action of allActions) {
        const key = `${status}:${action}`;
        if (allowedPairs.has(key)) {
          allowedCount++;
          expect(() => nextPartnerStatus(status, action, validCtx)).not.toThrow();
        } else {
          rejectedCount++;
          expect(() => nextPartnerStatus(status, action, validCtx)).toThrow(
            PartnerStatusTransitionError
          );
          try {
            nextPartnerStatus(status, action, validCtx);
          } catch (err) {
            expect((err as PartnerStatusTransitionError).code).toBe('INVALID_TRANSITION');
            expect((err as PartnerStatusTransitionError).details).toEqual({ from: status, action });
          }
        }
      }
    }

    expect(allowedCount).toBe(6);
    expect(rejectedCount).toBe(10);
  });

  describe('blocking reasons', () => {
    it('blocks TO_TEST when TEST_REQUIRED for SFTP or VAN without test ok', () => {
      expect(() =>
        nextPartnerStatus('SETUP', 'TO_TEST', { transport: 'SFTP', last_test: null })
      ).toThrowError(PartnerStatusTransitionError);

      try {
        nextPartnerStatus('SETUP', 'TO_TEST', { transport: 'SFTP', last_test: { ok: false } });
      } catch (err) {
        expect((err as PartnerStatusTransitionError).code).toBe('TEST_REQUIRED');
      }

      try {
        nextPartnerStatus('SETUP', 'TO_TEST', { transport: 'VAN', last_test: { ok: false } });
      } catch (err) {
        expect((err as PartnerStatusTransitionError).code).toBe('TEST_REQUIRED');
      }

      // PORTAL allows TO_TEST without test
      expect(
        nextPartnerStatus('SETUP', 'TO_TEST', { transport: 'PORTAL', last_test: null })
      ).toBe('TEST');

      // SFTP allows TO_TEST with test ok
      expect(
        nextPartnerStatus('SETUP', 'TO_TEST', { transport: 'SFTP', last_test: { ok: true } })
      ).toBe('TEST');
    });

    it('blocks GO_LIVE when SETUP_FEE_UNPAID', () => {
      const cases = [null, { state: 'UNBILLED' as const }, { state: 'BILLED' as const }];
      for (const setup_fee of cases) {
        try {
          nextPartnerStatus('TEST', 'GO_LIVE', { transport: 'PORTAL', setup_fee });
          expect.unreachable();
        } catch (err) {
          expect((err as PartnerStatusTransitionError).code).toBe('SETUP_FEE_UNPAID');
        }
      }

      expect(
        nextPartnerStatus('TEST', 'GO_LIVE', {
          transport: 'PORTAL',
          setup_fee: { state: 'PAID' },
        })
      ).toBe('LIVE');
    });

    it('blocks GO_LIVE when VAN_NOT_CONNECTED (mock provider)', () => {
      try {
        nextPartnerStatus('TEST', 'GO_LIVE', {
          transport: 'VAN',
          setup_fee: { state: 'PAID' },
          van: { provider: 'MOCK' },
        });
        expect.unreachable();
      } catch (err) {
        expect((err as PartnerStatusTransitionError).code).toBe('VAN_NOT_CONNECTED');
      }

      // Real provider allowed
      expect(
        nextPartnerStatus('TEST', 'GO_LIVE', {
          transport: 'VAN',
          setup_fee: { state: 'PAID' },
          van: { provider: 'KTNET' },
        })
      ).toBe('LIVE');
    });
  });

  describe('partner object argument and lifecycle transitions', () => {
    it('supports partner object as first argument', () => {
      const partner = {
        status: 'LIVE' as const,
        transport: 'PORTAL' as const,
        setup_fee: { state: 'PAID' as const },
      };
      expect(nextPartnerStatus(partner, 'PAUSE')).toBe('PAUSED');
    });

    it('PAUSED can RESUME to LIVE or TO_TEST to TEST', () => {
      expect(
        nextPartnerStatus('PAUSED', 'RESUME', {
          transport: 'PORTAL',
          setup_fee: { state: 'PAID' },
        })
      ).toBe('LIVE');

      expect(
        nextPartnerStatus('PAUSED', 'TO_TEST', {
          transport: 'PORTAL',
        })
      ).toBe('TEST');
    });

    it('LIVE can transition to PAUSED or TEST', () => {
      expect(nextPartnerStatus('LIVE', 'PAUSE', { transport: 'PORTAL' })).toBe('PAUSED');
      expect(
        nextPartnerStatus('LIVE', 'TO_TEST', {
          transport: 'SFTP',
          last_test: { ok: true },
        })
      ).toBe('TEST');
    });
  });
});
