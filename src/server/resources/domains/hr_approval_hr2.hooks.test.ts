import { describe, expect, it } from 'vitest';
import * as hr2 from './hr_approval_hr2';

const resources = Object.entries(hr2).filter(([, v]) => typeof v === 'object' && v !== null && 'resourceType' in v);

describe('PGR158-FIX1 휴가 훅은 휴가 신청 자원에만', () => {
  it('leaveRequestsResource 는 afterTransition·beforeCancel 을 둘 다 가진다', () => {
    expect(typeof hr2.leaveRequestsResource.afterTransition).toBe('function');
    expect(typeof hr2.leaveRequestsResource.beforeCancel).toBe('function');
  });
  it('다른 자원(평가·채용 등)은 afterTransition·beforeCancel 이 없다', () => {
    const others = resources.filter(([name]) => name !== 'leaveRequestsResource');
    expect(others.length).toBeGreaterThan(3);
    for (const [name, def] of others) {
      expect({ name, after: 'afterTransition' in def, before: 'beforeCancel' in def }).toEqual({ name, after: false, before: false });
    }
  });
});
