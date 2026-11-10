import { describe, it, expect } from 'vitest';
import { privacyRequestNo } from './requestNo';

describe('privacyRequestNo', () => {
  it('(a) formats request number with KST date and last 8 hex chars of id in uppercase', () => {
    const id = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
    const received_at = '2026-11-10T15:30:00.000Z'; // KST 2026-11-11 00:30
    const no = privacyRequestNo({ id, received_at });
    expect(no).toBe('PR-20261111-2E3F4A5B');
  });

  it('(b) produces distinct numbers for ids with identical first 8 chars and same received_at', () => {
    const received_at = '2026-11-10T15:30:00.000Z';
    const id1 = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
    const id2 = '0193a1b2-c3d4-7e5f-8a9b-999988887777';
    const no1 = privacyRequestNo({ id: id1, received_at });
    const no2 = privacyRequestNo({ id: id2, received_at });

    expect(no1).not.toBe(no2);
    expect(no1).toBe('PR-20261111-2E3F4A5B');
    expect(no2).toBe('PR-20261111-88887777');
  });

  it('(c) produces the same result when received_at is a Date instance', () => {
    const id = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
    const dateObj = new Date('2026-11-10T15:30:00.000Z');
    const no = privacyRequestNo({ id, received_at: dateObj });
    expect(no).toBe('PR-20261111-2E3F4A5B');
  });
});
