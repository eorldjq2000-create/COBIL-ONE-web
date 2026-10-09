import { describe, it, expect } from 'vitest';
import {
  filterContracts,
  tabCounts,
  signedDateBounds,
  terminateDateBounds,
  canTerminate,
  priceStatusLabelKey,
  terminateResultKey,
  pdfFileName,
  formatTemplate,
  type ContractListItem,
} from './contractScreens.logic';

describe('contractScreens.logic', () => {
  const dummyList: ContractListItem[] = [
    {
      id: 'c1',
      contract_no: 'SC-20261009-0001',
      client: { name: '(주) 가나' },
      valid_from: '2026-10-10',
      valid_to: '2027-10-09',
      status: 'ACTIVE',
      signed_on: null,
      display_state: 'SCHEDULED',
      days_left: 365,
    },
    {
      id: 'c2',
      contract_no: 'SC-20261009-0002',
      client: { name: 'Gana Trading' },
      valid_from: '2026-05-01',
      valid_to: '2027-04-30',
      status: 'ACTIVE',
      signed_on: '2026-05-02',
      display_state: 'ACTIVE_RUNNING',
      days_left: 200,
    },
    {
      id: 'c3',
      contract_no: 'SC-20261009-0003',
      client: { name: '(주) 다라' },
      valid_from: '2026-01-01',
      valid_to: '2026-10-31',
      status: 'ACTIVE',
      signed_on: '2026-01-05',
      display_state: 'EXPIRING',
      days_left: 22,
    },
    {
      id: 'c4',
      contract_no: 'SC-20261009-0004',
      client: { name: '마바상사' },
      valid_from: '2025-01-01',
      valid_to: '2025-12-31',
      status: 'ACTIVE',
      signed_on: '2025-01-03',
      display_state: 'EXPIRED',
      days_left: -280,
    },
    {
      id: 'c5',
      contract_no: 'SC-20261009-0005',
      client: { name: '아자물산' },
      valid_from: '2026-02-01',
      valid_to: '2026-12-31',
      status: 'TERMINATED',
      signed_on: null,
      display_state: 'TERMINATED',
      days_left: 0,
    },
  ];

  it('calculates tabCounts correctly including SCHEDULED in ACTIVE_RUNNING', () => {
    const counts = tabCounts(dummyList);
    expect(counts.all).toBe(5);
    expect(counts.ACTIVE_RUNNING).toBe(2); // c1 (SCHEDULED) + c2 (ACTIVE_RUNNING)
    expect(counts.EXPIRING).toBe(1);
    expect(counts.EXPIRED).toBe(1);
    expect(counts.TERMINATED).toBe(1);
  });

  it('filters by tabs correctly', () => {
    expect(filterContracts(dummyList, { tab: 'all' })).toHaveLength(5);
    expect(filterContracts(dummyList, { tab: 'ACTIVE_RUNNING' })).toHaveLength(2);
    expect(filterContracts(dummyList, { tab: 'EXPIRING' })).toHaveLength(1);
    expect(filterContracts(dummyList, { tab: 'EXPIRED' })).toHaveLength(1);
    expect(filterContracts(dummyList, { tab: 'TERMINATED' })).toHaveLength(1);
  });

  it('filters with query variations (whitespace and case insensitive)', () => {
    // "(주) 가나" vs "가나"
    const byGana = filterContracts(dummyList, { tab: 'all', query: '가나' });
    expect(byGana.map(c => c.id)).toContain('c1');

    // "(주)가나" with no space
    const byJuGana = filterContracts(dummyList, { tab: 'all', query: '(주)가나' });
    expect(byJuGana.map(c => c.id)).toContain('c1');

    // Case insensitive: "gana" vs "GANA"
    const byLower = filterContracts(dummyList, { tab: 'all', query: 'gana' });
    const byUpper = filterContracts(dummyList, { tab: 'all', query: 'GANA' });
    expect(byLower.map(c => c.id)).toContain('c2');
    expect(byUpper.map(c => c.id)).toContain('c2');
  });

  it('filters unsignedOnly correctly', () => {
    const unsigned = filterContracts(dummyList, { tab: 'all', unsignedOnly: true });
    expect(unsigned.map(c => c.id)).toEqual(['c1', 'c5']);
  });

  it('signedDateBounds returns todayKst as max', () => {
    expect(signedDateBounds('2026-10-09')).toEqual({ max: '2026-10-09' });
  });

  it('terminateDateBounds handles valid and invalid ranges', () => {
    const today = '2026-10-09';

    // 종료일이 내일(2026-10-10) -> 최대일은 오늘(2026-10-09), 해지 가능
    const b1 = terminateDateBounds({ valid_to: '2026-10-10' }, today);
    expect(b1.min).toBe('2026-10-09');
    expect(b1.max).toBe('2026-10-09');
    expect(b1.canTerminate).toBe(true);

    // 종료일이 오늘(2026-10-09) -> 최대일은 어제(2026-10-08), 해지 불가
    const b2 = terminateDateBounds({ valid_to: '2026-10-09' }, today);
    expect(b2.min).toBe('2026-10-09');
    expect(b2.max).toBe('2026-10-08');
    expect(b2.canTerminate).toBe(false);

    // 종료일이 2027-10-09 -> 최대일 2027-10-08
    const b3 = terminateDateBounds({ valid_to: '2027-10-09' }, today);
    expect(b3.min).toBe('2026-10-09');
    expect(b3.max).toBe('2027-10-08');
    expect(b3.canTerminate).toBe(true);
  });

  it('canTerminate boundary checks (TERMINATED, EXPIRED cannot be terminated)', () => {
    const today = '2026-10-09';
    // ACTIVE with future end date
    expect(canTerminate({ status: 'ACTIVE', display_state: 'ACTIVE_RUNNING', valid_to: '2027-10-09' }, today)).toBe(true);
    expect(canTerminate({ status: 'ACTIVE', display_state: 'SCHEDULED', valid_to: '2027-10-09' }, today)).toBe(true);
    expect(canTerminate({ status: 'ACTIVE', display_state: 'EXPIRING', valid_to: '2026-10-31' }, today)).toBe(true);

    // TERMINATED status
    expect(canTerminate({ status: 'TERMINATED', display_state: 'TERMINATED', valid_to: '2027-10-09' }, today)).toBe(false);

    // EXPIRED display state
    expect(canTerminate({ status: 'ACTIVE', display_state: 'EXPIRED', valid_to: '2025-12-31' }, today)).toBe(false);

    // Ending today (cannot terminate on or after end date)
    expect(canTerminate({ status: 'ACTIVE', display_state: 'EXPIRING', valid_to: '2026-10-09' }, today)).toBe(false);
  });

  it('removes forbidden characters from pdfFileName', () => {
    const fn1 = pdfFileName({
      contract_no: 'SC-20261009-0007',
      client: { name: 'A/B\\C:D*E?F"G<H>I|J' },
    });
    expect(fn1).toBe('단가계약서_SC-20261009-0007_ABCDEFGHIJ');
    expect(fn1).not.toMatch(/[\\/:*?"<>|]/);
  });

  it('verifies priceStatus and terminateResult keys are distinct', () => {
    const okKey = priceStatusLabelKey('OK');
    const missingKey = priceStatusLabelKey('MISSING');
    expect(okKey).not.toBe(missingKey);
    expect(okKey).toBe('contract.screen.price_status.OK');
    expect(missingKey).toBe('contract.screen.price_status.MISSING');

    const actions = ['SHORTEN', 'DELETE', 'MISSING', 'ALREADY_ENDED'] as const;
    const actionKeys = actions.map(terminateResultKey);
    const keySet = new Set(actionKeys);
    expect(keySet.size).toBe(4);
    for (const act of actions) {
      expect(terminateResultKey(act)).toBe(`contract.screen.action.${act}`);
    }
  });

  it('formats templates with variables correctly', () => {
    expect(formatTemplate('계약 {no} 전환', { no: 'SC-01' })).toBe('계약 SC-01 전환');
    expect(formatTemplate('{days}일 남음 ({count}건)', { days: 30, count: 5 })).toBe('30일 남음 (5건)');
  });
});
