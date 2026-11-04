import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SetupFeeTable } from './SetupFeeTable';
import { SetupFeeRow } from '@/lib/ediSetupFeePolicy';

describe('SetupFeeTable', () => {
  const onAction = vi.fn();

  const makeRow = (
    state: 'UNBILLED' | 'BILLED' | 'PAID',
    status = 'SETUP',
    cName = 'Company A',
    cc = 'cc1'
  ): SetupFeeRow => ({
    company_code: cc,
    company_name: cName,
    partner_id: 'p1',
    client_name: 'Client Alpha',
    transport: 'SFTP',
    status,
    setup_fee: {
      state,
      note: '',
      changed_at: 1700000000000,
      changed_by: 'admin1',
    },
  });

  it('renders correct button labels across the 3 fee states', () => {
    // UNBILLED -> 청구함
    const htmlUnbilled = renderToStaticMarkup(
      <SetupFeeTable rows={[makeRow('UNBILLED')]} isSuperAdmin={true} busyKey={null} onAction={onAction} />
    );
    const buttonsUnbilled = htmlUnbilled.match(/<button[^>]*>.*?<\/button>/g)?.join(' ') || '';
    expect(buttonsUnbilled).toContain('청구함');
    expect(buttonsUnbilled).not.toContain('입금 확인');
    expect(buttonsUnbilled).not.toContain('되돌리기');

    // BILLED -> 입금 확인 + 되돌리기
    const htmlBilled = renderToStaticMarkup(
      <SetupFeeTable rows={[makeRow('BILLED')]} isSuperAdmin={true} busyKey={null} onAction={onAction} />
    );
    const buttonsBilled = htmlBilled.match(/<button[^>]*>.*?<\/button>/g)?.join(' ') || '';
    expect(buttonsBilled).toContain('입금 확인');
    expect(buttonsBilled).toContain('되돌리기');

    // PAID -> 되돌리기 only
    const htmlPaid = renderToStaticMarkup(
      <SetupFeeTable rows={[makeRow('PAID')]} isSuperAdmin={true} busyKey={null} onAction={onAction} />
    );
    const buttonsPaid = htmlPaid.match(/<button[^>]*>.*?<\/button>/g)?.join(' ') || '';
    expect(buttonsPaid).toContain('되돌리기');
    expect(buttonsPaid).not.toContain('입금 확인');
    expect(buttonsPaid).not.toContain('청구함');
  });

  it('disables rollback and shows reason for LIVE partner with PAID status', () => {
    const html = renderToStaticMarkup(
      <SetupFeeTable rows={[makeRow('PAID', 'LIVE')]} isSuperAdmin={true} busyKey={null} onAction={onAction} />
    );
    expect(html).toContain('운영 중인 거래처는 되돌릴 수 없습니다');
    expect(html).toContain('disabled');
  });

  it('disables all action buttons when isSuperAdmin is false', () => {
    const html = renderToStaticMarkup(
      <SetupFeeTable rows={[makeRow('BILLED')]} isSuperAdmin={false} busyKey={null} onAction={onAction} />
    );
    // Every action button should have disabled attribute
    const buttonMatches = html.match(/<button[^>]*>/g) || [];
    expect(buttonMatches.length).toBeGreaterThan(0);
    for (const b of buttonMatches) {
      expect(b).toContain('disabled');
    }
  });

  it('renders empty rows notice when rows is empty', () => {
    const html = renderToStaticMarkup(
      <SetupFeeTable rows={[]} isSuperAdmin={true} busyKey={null} onAction={onAction} />
    );
    expect(html).toContain('처리할 구축비가 없습니다');
  });

  it('displays company code when company name is empty', () => {
    const html = renderToStaticMarkup(
      <SetupFeeTable rows={[makeRow('UNBILLED', 'SETUP', '', 'COMPANY_CODE_99')]} isSuperAdmin={true} busyKey={null} onAction={onAction} />
    );
    expect(html).toContain('COMPANY_CODE_99');
  });
});
