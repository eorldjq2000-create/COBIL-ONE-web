import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import {
  ACCESS_LOG_RETENTION_DAYS,
  isAccessLoggedPath,
  isServerDownload,
  isValidScreenForKind,
  requestPathname,
} from './accessLogScope';

describe('accessLogScope', () => {
  it('범위 판정: 포함 경로 올바르게 판정', () => {
    const included = [
      '/api/hr',
      '/api/hr/payroll/',
      '/api/hr/staff-invites/x/cancel',
      '/api/finance/bank/transactions/x/match',
      '/api/audit/access-logs',
      '/api/audit/access-log-reviews',
      '/api/companies/approve-staff',
      '/api/settings/rank-permissions',
      '/api/approval/doc',
    ];
    for (const path of included) {
      expect(isAccessLoggedPath(path), `Expected ${path} to be logged`).toBe(true);
    }
  });

  it('범위 판정: 제외 경로 판정 (비개인정보, 신호 API 자체, 접두어 오인 차단)', () => {
    const excluded = [
      '/api/hrx',
      '/api/finance/ledger',
      '/api/inventory/items',
      '/api/audit/access',
      '/api/companies/profile',
      '/api/settings/other',
      '/api/dashboard/stats',
      '',
    ];
    for (const path of excluded) {
      expect(isAccessLoggedPath(path), `Expected ${path} NOT to be logged`).toBe(false);
    }
  });

  it('DOWNLOAD 판정: download-sar 및 backups는 POST만 DOWNLOAD, GET은 API', () => {
    expect(isServerDownload('POST', '/api/hr/recruiting/download-sar')).toBe(true);
    expect(isServerDownload('POST', '/api/settings/backups')).toBe(true);
    expect(isServerDownload('POST', '/api/settings/backups/')).toBe(true);

    expect(isServerDownload('GET', '/api/hr/recruiting/download-sar')).toBe(false);
    expect(isServerDownload('GET', '/api/settings/backups')).toBe(false);
    expect(isServerDownload('GET', '/api/hr/staff')).toBe(false);
  });

  it('requestPathname: nextUrl 및 standard Request url 지원', () => {
    const nextReq = new NextRequest('http://localhost:3000/api/hr/staff?foo=bar');
    expect(requestPathname(nextReq)).toBe('/api/hr/staff');

    const stdReq = new Request('http://localhost:3000/api/approval/doc');
    expect(requestPathname(stdReq)).toBe('/api/approval/doc');

    const emptyReq = {} as Request;
    expect(requestPathname(emptyReq)).toBe('');
  });

  it('화면 ID 및 kind 유효성 검증', () => {
    expect(isValidScreenForKind('VIEW', 'hr.staff')).toBe(true);
    expect(isValidScreenForKind('VIEW', 'dl.staff')).toBe(false);
    expect(isValidScreenForKind('DOWNLOAD', 'dl.staff')).toBe(true);
    expect(isValidScreenForKind('DOWNLOAD', 'hr.staff')).toBe(false);
    expect(isValidScreenForKind('VIEW', 'invalid.screen')).toBe(false);
  });

  it('보존 기간 상수 730일', () => {
    expect(ACCESS_LOG_RETENTION_DAYS).toBe(730);
  });
});
