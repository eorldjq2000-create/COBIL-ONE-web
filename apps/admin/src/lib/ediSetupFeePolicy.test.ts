import { describe, it, expect } from 'vitest';
import {
  FEE_STATES,
  isFeeState,
  checkFeeTransition,
  companyCodeOf,
  toSetupFeeRow,
  FeeState,
} from './ediSetupFeePolicy';

describe('ediSetupFeePolicy', () => {
  it('isFeeState handles valid and invalid values', () => {
    expect(isFeeState('UNBILLED')).toBe(true);
    expect(isFeeState('BILLED')).toBe(true);
    expect(isFeeState('PAID')).toBe(true);
    expect(isFeeState('paid')).toBe(false);
    expect(isFeeState('')).toBe(false);
    expect(isFeeState(null)).toBe(false);
    expect(isFeeState(123)).toBe(false);
  });

  it('checkFeeTransition tests all 9 combinations for LIVE and non-LIVE', () => {
    const states: FeeState[] = ['UNBILLED', 'BILLED', 'PAID'];

    for (const from of states) {
      for (const to of states) {
        for (const partnerStatus of ['LIVE', 'SETUP', 'TEST', 'PAUSED']) {
          const res = checkFeeTransition(from, to, partnerStatus);
          if (from === to) {
            expect(res).toEqual({ ok: true, kind: 'NOOP' });
          } else if (from === 'UNBILLED' && to === 'BILLED') {
            expect(res).toEqual({ ok: true, kind: 'FORWARD' });
          } else if (from === 'BILLED' && to === 'PAID') {
            expect(res).toEqual({ ok: true, kind: 'FORWARD' });
          } else if (from === 'BILLED' && to === 'UNBILLED') {
            expect(res).toEqual({ ok: true, kind: 'ROLLBACK' });
          } else if (from === 'PAID' && to === 'BILLED') {
            if (partnerStatus === 'LIVE') {
              expect(res).toEqual({ ok: false, code: 'PARTNER_LIVE' });
            } else {
              expect(res).toEqual({ ok: true, kind: 'ROLLBACK' });
            }
          } else {
            expect(res).toEqual({ ok: false, code: 'INVALID_FEE_TRANSITION' });
          }
        }
      }
    }
  });

  it('companyCodeOf parses Firestore ref path accurately', () => {
    const validRef = {
      id: 'partner1',
      parent: {
        id: 'EdiPartners',
        parent: {
          id: 'company123',
          parent: {
            id: 'Companies',
          },
        },
      },
    };
    expect(companyCodeOf(validRef)).toBe('company123');

    expect(companyCodeOf(null)).toBeNull();
    expect(companyCodeOf({})).toBeNull();
    expect(companyCodeOf({ parent: { id: 'Other' } })).toBeNull();
    expect(companyCodeOf({ parent: { id: 'EdiPartners', parent: { id: 'c1', parent: { id: 'Other' } } } })).toBeNull();
  });

  it('toSetupFeeRow prevents secret leakage and handles invalid state', () => {
    const rawData = {
      client_name: 'Client A',
      transport: 'SFTP',
      status: 'SETUP',
      sftp: { host: 'sftp.example.com', pass: 'secret-pass' },
      counters: { doc_count: 5 },
      van: { id: 'van1' },
      mapping: { rule: 'xyz' },
      setup_fee: {
        state: 'UNBILLED',
        note: 'Initial setup note',
        changed_at: 1700000000000,
        changed_by: 'admin_1',
      },
    };

    const row = toSetupFeeRow('CC1', 'Company 1', 'P1', rawData);
    expect(row).not.toBeNull();
    expect(row).toEqual({
      company_code: 'CC1',
      company_name: 'Company 1',
      partner_id: 'P1',
      client_name: 'Client A',
      transport: 'SFTP',
      status: 'SETUP',
      setup_fee: {
        state: 'UNBILLED',
        note: 'Initial setup note',
        changed_at: 1700000000000,
        changed_by: 'admin_1',
      },
    });

    const jsonStr = JSON.stringify(row);
    expect(jsonStr).not.toContain('sftp');
    expect(jsonStr).not.toContain('secret-pass');
    expect(jsonStr).not.toContain('counters');
    expect(jsonStr).not.toContain('van');
    expect(jsonStr).not.toContain('mapping');

    // Invalid fee state returns null (no row created)
    expect(toSetupFeeRow('CC1', 'C1', 'P1', { setup_fee: { state: 'INVALID' } })).toBeNull();
    expect(toSetupFeeRow('CC1', 'C1', 'P1', {})).toBeNull();
    expect(toSetupFeeRow('CC1', 'C1', 'P1', null)).toBeNull();
  });
});
