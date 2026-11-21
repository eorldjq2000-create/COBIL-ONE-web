import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

const nav = vi.hoisted(() => ({ path: '/ko/hr/my-leave' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path }));
vi.mock('@/components/common/RoleGuard', () => ({
  default: ({ children, requiredPermission }: { children: ReactNode; requiredPermission: string }) => (
    <div data-testid="guard" data-permission={requiredPermission}>{children}</div>),
}));

import HrLayoutGate from '../HrLayoutGate';

afterEach(() => cleanup());

it.each(['/ko/hr/my-leave', '/hr/my-leave', '/en/hr/my-leave/x', '/ko/hr/contracts', '/ko/hr/wbs-timesheet'])(
  '%s 는 본인용이라 인사 권한 문을 거치지 않는다', (path) => {
    nav.path = path;
    render(<HrLayoutGate><p>본문</p></HrLayoutGate>);
    expect(screen.getByText('본문')).toBeTruthy();
    expect(screen.queryByTestId('guard')).toBeNull();
  });

it.each(['/ko/hr', '/ko/hr/payroll', '/ko/hr/my-leave-admin', '/ko/hr/xmy-leave'])('%s 는 canViewHR 문을 거친다', (path) => {
  nav.path = path;
  render(<HrLayoutGate><p>본문</p></HrLayoutGate>);
  expect(screen.getByTestId('guard').getAttribute('data-permission')).toBe('canViewHR');
});
