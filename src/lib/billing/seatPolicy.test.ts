import { describe, it, expect } from 'vitest';
import {
  getSubscriptionState,
  getSeatModules,
  getSeatTable,
  getEffectiveAccess,
  canUseModule,
  tallySeats,
  MODULE_IDS,
} from './seatPolicy';
import type { UserLike, InviteLike } from './seatTypes';

describe('seatPolicy unit tests', () => {
  const dummyPricing = {
    seatIncludedCore: 5,
    seatIncludedScm: 5,
    seatIncludedFinance: 5,
    seatIncludedSales: 5,
    seatIncludedProduction: 5,
    seatIncludedHr: 5,
    seatIncludedApproval: 5,
    seatIncludedQms: 5,
  };

  it('determines trial subscription state correctly', () => {
    const future = new Date(Date.now() + 86400000).toISOString();
    const company = { subscriptionStatus: 'TRIAL', trial_ends_at: future };
    const state = getSubscriptionState(company);
    expect(state).toBe('TRIAL');
    expect(getSeatModules(company)).toEqual([...MODULE_IDS]);
  });

  it('trial company gets all 8 modules, joinCap of 45 (8*5+5), and included 5 per module', () => {
    const future = new Date(Date.now() + 86400000).toISOString();
    const company = { subscriptionStatus: 'TRIAL', trial_ends_at: future, trial_end: future };
    const seatModules = getSeatModules(company);
    expect(seatModules.length).toBe(8);
    expect(seatModules).toEqual([...MODULE_IDS]);

    const table = getSeatTable(company, dummyPricing);
    expect(table.joinCap).toBe(45);
    for (const m of MODULE_IDS) {
      expect(table.modules[m].included).toBe(5);
    }
  });

  it('determines active module subscription state', () => {
    const company = {
      subscriptionStatus: 'ACTIVE',
      activeModules: {
        sales: { status: 'ACTIVE' },
        finance: { status: 'ACTIVE' },
      },
    };
    const state = getSubscriptionState(company);
    expect(state).toBe('ACTIVE');
    expect(getSeatModules(company)).toEqual(['sales', 'finance']);
  });

  it('calculates module capacity from pricing and extra seats', () => {
    const company = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { sales: { status: 'ACTIVE' } },
      moduleSeats: { sales: { extra: 3 } },
    };
    const table = getSeatTable(company, dummyPricing);
    expect(table.modules.sales.included).toBe(5);
    expect(table.modules.sales.extra).toBe(3);
    expect(table.modules.sales.capacity).toBe(8);
    expect(table.joinCap).toBe(13); // 8 + 5 buffer for active
  });

  it('uses default capacity of 5 if pricing doc is empty', () => {
    const company = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { hr: { status: 'ACTIVE' } },
    };
    const table = getSeatTable(company, {});
    expect(table.modules.hr.capacity).toBe(5);
  });

  it('in trial mode, joinCap is 45 and extra seats are ignored', () => {
    const future = new Date(Date.now() + 86400000).toISOString();
    const company = {
      subscriptionStatus: 'TRIAL',
      trial_ends_at: future,
      moduleSeats: { sales: { extra: 10 } },
    };
    const table = getSeatTable(company, dummyPricing);
    expect(table.joinCap).toBe(45);
    expect(table.modules.sales.capacity).toBe(5); // default included 5, extra ignored in trial
  });

  it('tallySeats correctly counts users and pending invites', () => {
    const company = {
      subscriptionStatus: 'ACTIVE',
      seat_assignment_started_at: '2026-10-03',
      activeModules: { sales: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } },
    };
    const users: UserLike[] = [
      { uid: 'u1', moduleAccess: ['sales', 'scm'] },
      { uid: 'u2', moduleAccess: ['sales'] },
      { uid: 'u3', status: 'WITHDRAWN', moduleAccess: ['sales'] },
    ];
    const invites: InviteLike[] = [
      { id: 'i1', status: 'PENDING', module_access: ['sales'] },
      { id: 'i2', status: 'ACCEPTED', module_access: ['sales'] },
    ];
    const tally = tallySeats(users, invites, ['sales', 'scm'], company);
    expect(tally.sales.assigned).toBe(2);
    expect(tally.sales.pending).toBe(1);
    expect(tally.sales.used).toBe(3);
    expect(tally.scm.used).toBe(1);
  });

  it('compatibility mode: grants all subscribed modules before cutoff if no assignment date', () => {
    const company = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { sales: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } },
    };
    const oldUser: UserLike = { uid: 'u1' };
    const newUser: UserLike = { uid: 'u2', moduleAccess: [] };
    expect(getEffectiveAccess(oldUser, company, ['sales', 'scm'])).toEqual(['sales', 'scm']);
    expect(getEffectiveAccess(newUser, company, ['sales', 'scm'])).toEqual([]);
  });

  it('compatibility mode: legacy invite without module_access gets subscribed modules', () => {
    const company = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { sales: { status: 'ACTIVE' }, finance: { status: 'ACTIVE' } },
    };
    const users: UserLike[] = [];
    const legacyInvite: InviteLike = { id: 'i1', status: 'PENDING' };
    const tally = tallySeats(users, [legacyInvite], ['sales', 'finance'], company);
    expect(tally.sales.used).toBe(1);
    expect(tally.finance.used).toBe(1);
  });

  it('canUseModule accurately verifies permission', () => {
    const company = {
      subscriptionStatus: 'ACTIVE',
      seat_assignment_started_at: '2026-10-03',
      activeModules: { sales: { status: 'ACTIVE' } },
    };
    const assignedUser: UserLike = { uid: 'u1', moduleAccess: ['sales'] };
    const unassignedUser: UserLike = { uid: 'u2', moduleAccess: ['scm'] };
    expect(canUseModule(assignedUser, company, 'sales').allowed).toBe(true);
    expect(canUseModule(unassignedUser, company, 'sales').allowed).toBe(false);
  });
});
