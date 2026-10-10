import { describe, it, expect, vi } from 'vitest';
import { getPartner, listPartners } from './partnerService';
import { statusActions } from '@/components/SCM/edi/ediPartner.logic';

describe('partnerService setup_fee masking', () => {
  const actor = {
    uid: 'u_admin',
    userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'HQ' },
  };

  const rawPartner = {
    id: 'p1',
    client_id: 'c1',
    client_name: 'Client 1',
    transport: 'SFTP',
    status: 'LIVE',
    sender_id: 'S1',
    receiver_id: 'R1',
    format: 'X12_004010',
    archived_at: null,
    setup_fee: {
      amount: 500000,
      state: 'PAID',
      note: '메모',
      changed_by: 'uid-x',
      changed_at: 1,
    },
    rev: 1,
    counters: { isa: 1, gs: 1, st: 1 },
  };

  function buildMockDb() {
    return {
      collection: vi.fn((collName: string) => {
        if (collName === 'Users') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn(async () => ({
                exists: true,
                data: () => ({ company_code: 'COMP_A', role: 'admin' }),
              })),
            })),
          };
        }
        return {
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({
              exists: true,
              data: () => ({ branch_isolation: false }),
            })),
            collection: vi.fn((subName: string) => {
              if (subName === 'Settings') {
                return {
                  doc: vi.fn(() => ({
                    get: vi.fn(async () => ({ exists: true, data: () => ({ branch_switch: false }) })),
                  })),
                };
              }
              if (subName === 'EdiPartners') {
                return {
                  where: vi.fn(() => ({
                    limit: vi.fn(() => ({
                      get: vi.fn(async () => ({
                        docs: [{ id: rawPartner.id, data: () => rawPartner }],
                      })),
                    })),
                  })),
                  doc: vi.fn(() => ({
                    get: vi.fn(async () => ({
                      exists: true,
                      id: rawPartner.id,
                      data: () => rawPartner,
                    })),
                  })),
                };
              }
              return {};
            }),
          })),
        };
      }),
    };
  }

  it('getPartner projects setup_fee without note and changed_by', async () => {
    const db = buildMockDb();
    const res = await getPartner(db, actor, 'p1');
    const partner = res.partner;

    expect(partner.setup_fee).toBeDefined();
    expect(partner.setup_fee.amount).toBe(500000);
    expect(partner.setup_fee.state).toBe('PAID');
    expect('status' in partner.setup_fee).toBe(false);
    expect(partner.setup_fee).not.toHaveProperty('note');
    expect(partner.setup_fee).not.toHaveProperty('changed_by');
    expect(partner.setup_fee).not.toHaveProperty('changed_at');
  });

  it('listPartners projects setup_fee without note and changed_by', async () => {
    const db = buildMockDb();
    const res = await listPartners(db, actor);
    expect(res.partners.length).toBe(1);
    const partner = res.partners[0];

    expect(partner.setup_fee).toBeDefined();
    expect(partner.setup_fee.amount).toBe(500000);
    expect(partner.setup_fee.state).toBe('PAID');
    expect('status' in partner.setup_fee).toBe(false);
    expect(partner.setup_fee).not.toHaveProperty('note');
    expect(partner.setup_fee).not.toHaveProperty('changed_by');
    expect(partner.setup_fee).not.toHaveProperty('changed_at');
  });

  it('ediPartner.logic statusActions recognizes projected setup_fee as PAID', async () => {
    const db = buildMockDb();
    const res = await getPartner(db, actor, 'p1');
    const partner = res.partner;
    const actions = statusActions({ ...partner, status: 'TEST', transport: 'PORTAL' });
    expect(partner.setup_fee.state).toBe('PAID');
    expect(actions.goLive.enabled).toBe(true);
    expect(actions.goLive.reason).toBeUndefined();
  });
});
