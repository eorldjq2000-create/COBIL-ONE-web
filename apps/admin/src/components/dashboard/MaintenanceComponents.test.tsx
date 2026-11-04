import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MaintenanceToggleButton } from './MaintenanceToggleButton';
import { MaintenanceScheduleCard } from './MaintenanceScheduleCard';

vi.mock('./MaintenanceScheduleModal', () => ({
  MaintenanceScheduleModal: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? React.createElement('div', { 'data-testid': 'schedule-modal' }, 'Schedule Modal Open') : null,
}));

describe('Maintenance Dashboard Components', () => {
  it('MaintenanceToggleButton renders toggle and open-modal buttons', () => {
    const onToggle = vi.fn();
    const html = renderToStaticMarkup(
      React.createElement(MaintenanceToggleButton, { isMaintenance: false, onToggle })
    );

    expect(html).toContain('긴급 점검 모드 켜기');
    expect(html).toContain('점검 예약 및 미리보기');
  });

  it('MaintenanceToggleButton reflects active maintenance mode state', () => {
    const onToggle = vi.fn();
    const html = renderToStaticMarkup(
      React.createElement(MaintenanceToggleButton, { isMaintenance: true, onToggle })
    );

    expect(html).toContain('긴급 점검 모드 활성화됨');
  });

  it('MaintenanceScheduleCard renders card content and buttons', () => {
    const html = renderToStaticMarkup(
      React.createElement(MaintenanceScheduleCard, { isMaintenance: false })
    );

    expect(html).toContain('시스템 점검 관리');
    expect(html).toContain('예약 및 미리보기');
  });
});
