import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  determineBanner,
  formatMonthlyIncome,
  formatEmployeeName,
  getInsuranceStatusBadge,
  getEventTypeBadge,
  getFilingStateBadge,
  getLedgerMismatchBadges,
  hasLedgerMismatch,
  validateLedgerMonth,
  computeLedgerSummary,
  canAccessInsuranceTab,
  getVisibleInsuranceTabs,
} from './insuranceView.logic';
import type { InsurancePremiumLedgerRow } from '@/lib/hr/insurance/types';

describe('insuranceView.logic unit tests', () => {
  it('1. 빈 목록: 빈 장부 행 배열에 대해 요약 계산 및 불일치 배지 검사 안전 처리', () => {
    const summary = computeLedgerSummary([]);
    expect(summary).toEqual({
      totalCount: 0,
      mismatchCount: 0,
      totalWorker: 0,
      totalEmployer: 0,
    });
    expect(getLedgerMismatchBadges(null)).toEqual([]);
    expect(getLedgerMismatchBadges({ mismatch_flags: [] } as any)).toEqual([]);
    expect(hasLedgerMismatch(null)).toBe(false);
  });

  it('2. 경고만 있는 장부: 모든 행에 mismatch_flags가 있는 경우 요약 및 배지 결정', () => {
    const sampleRows: InsurancePremiumLedgerRow[] = [
      {
        month: '2026-03', uid: 'u1', payroll_id: 'p1', insurable_base: 3000000,
        worker: { pension: 135000, health: 106350, ltc: 13770, employment: 27000 },
        employer: { pension: 135000, health: 106350, ltc: 13770, employment: 34500, industrial: 24000 },
        rates_version: '2026.1', verified: false, mismatch_flags: ['PENSION_MISMATCH', 'HEALTH_MISMATCH'],
      },
      {
        month: '2026-03', uid: 'u2', payroll_id: 'p2', insurable_base: 4000000,
        worker: { pension: 180000, health: 141800, ltc: 18360, employment: 36000 },
        employer: { pension: 180000, health: 141800, ltc: 18360, employment: 46000, industrial: 32000 },
        rates_version: '2026.1', verified: false, mismatch_flags: ['EMPLOYMENT_MISMATCH'],
      },
    ];

    const summary = computeLedgerSummary(sampleRows);
    expect(summary.totalCount).toBe(2);
    expect(summary.mismatchCount).toBe(2);
    expect(summary.totalWorker).toBe(282120 + 376160);

    const badges0 = getLedgerMismatchBadges(sampleRows[0]);
    expect(badges0).toEqual(['국민연금 불일치', '건강보험 불일치']);
    const badges1 = getLedgerMismatchBadges(sampleRows[1]);
    expect(badges1).toEqual(['고용보험 불일치']);
  });

  it('3. 보수월액 null 행 표시: null/undefined/NaN 입력 시 미입력 반환 및 정상 금액 포맷팅', () => {
    expect(formatMonthlyIncome(null)).toBe('미입력');
    expect(formatMonthlyIncome(undefined)).toBe('미입력');
    expect(formatMonthlyIncome(NaN)).toBe('미입력');
    expect(formatMonthlyIncome(3500000)).toBe('3,500,000원');
    expect(formatMonthlyIncome(0)).toBe('0원');
  });

  it('4. 긴 이름: 20자 초과 긴 이름 절삭 처리 및 빈 문자열 안전 처리', () => {
    expect(formatEmployeeName(null)).toBe('-');
    expect(formatEmployeeName('')).toBe('-');
    expect(formatEmployeeName('  ')).toBe('-');
    expect(formatEmployeeName('김철수')).toBe('김철수');

    const longName = '김수한무거북이와두루미삼천갑자동방삭치치카포사리사리센타';
    const formatted = formatEmployeeName(longName, 10);
    expect(formatted).toBe('김수한무거북이와두루...');
    expect(formatted.length).toBe(13);
  });

  it('5. 월 미선택: null, undefined, 빈 문자열 및 잘못된 형식 유효성 검사', () => {
    expect(validateLedgerMonth('')).toEqual({
      isValid: false,
      error: '조회할 연월(YYYY-MM)을 선택해주세요.',
    });
    expect(validateLedgerMonth(null)).toEqual({
      isValid: false,
      error: '조회할 연월(YYYY-MM)을 선택해주세요.',
    });
    expect(validateLedgerMonth(undefined)).toEqual({
      isValid: false,
      error: '조회할 연월(YYYY-MM)을 선택해주세요.',
    });
    expect(validateLedgerMonth('2026-13')).toEqual({
      isValid: false,
      error: '유효한 YYYY-MM 형식이어야 합니다.',
    });
    expect(validateLedgerMonth('2026-03')).toEqual({ isValid: true });
  });

  it('6. layoutVerified true/false 배너 결정: 배너 및 안내문구 노출 여부 판정', () => {
    const unverified = determineBanner({ layoutVerified: false });
    expect(unverified.showBanner).toBe(true);
    expect(unverified.notice).toContain('layoutVerified: false');
    expect(unverified.residentNumberGuide).toBe(
      '주민등록번호는 저장되지 않습니다. 다운로드 후 직접 입력하세요'
    );

    const verified = determineBanner({ layoutVerified: true });
    expect(verified.showBanner).toBe(false);
    expect(verified.notice).toBe('');

    const defaultBanner = determineBanner();
    expect(defaultBanner.showBanner).toBe(true);
  });

  it('7. 모든 사용자 표시 문자열이 리터럴 키로만 구성됨 (소스 grep 테스트)', () => {
    const componentDir = path.resolve(__dirname, './');
    const hookPath = path.resolve(__dirname, '../../../../hooks/hr/useInsuranceFiling.ts');

    const filesToScan: string[] = [
      ...fs.readdirSync(componentDir)
        .filter((f) => f.endsWith('.tsx') || (f.endsWith('.ts') && !f.includes('.test.')))
        .map((f) => path.join(componentDir, f)),
      hookPath,
    ];

    expect(filesToScan.length).toBeGreaterThanOrEqual(5);

    const dynamicTCalls: Array<{ file: string; line: string }> = [];

    for (const file of filesToScan) {
      if (!fs.existsSync(file)) continue;
      const content = fs.readFileSync(file, 'utf-8');
      const lines = content.split(/\r?\n/);

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        // Match t(
        let idx = 0;
        while ((idx = line.indexOf('t(', idx)) !== -1) {
          // Check word boundary before 't('
          if (idx > 0 && /[a-zA-Z0-9_$]/.test(line[idx - 1])) {
            idx += 2;
            continue;
          }
          const afterOpen = line.slice(idx + 2).trimStart();
          const firstChar = afterOpen[0];
          if (firstChar !== "'" && firstChar !== '"') {
            dynamicTCalls.push({ file: path.basename(file), line: line.trim() });
          } else {
            // Check that it's a closed quote followed by closing parenthesis
            const quote = firstChar;
            const endQuote = afterOpen.indexOf(quote, 1);
            if (endQuote === -1) {
              dynamicTCalls.push({ file: path.basename(file), line: line.trim() });
            } else {
              const afterCloseQuote = afterOpen.slice(endQuote + 1).trimStart();
              if (!afterCloseQuote.startsWith(')')) {
                dynamicTCalls.push({ file: path.basename(file), line: line.trim() });
              }
            }
          }
          idx += 2;
        }
      }
    }

    expect(dynamicTCalls).toEqual([]);
  });

  it('8. 탭 권한 및 뱃지 보조 로직 검증', () => {
    expect(canAccessInsuranceTab('status', { role: 'master' })).toBe(true);
    expect(canAccessInsuranceTab('status', { role: 'admin' })).toBe(true);
    expect(canAccessInsuranceTab('ledger', { rank: '대표' })).toBe(true);
    expect(canAccessInsuranceTab('ledger', { custom_permissions: { canViewAllPayroll: true } })).toBe(true);
    expect(canAccessInsuranceTab('ledger', { role: 'staff', custom_permissions: { canViewHR: true } })).toBe(false);

    expect(getVisibleInsuranceTabs({ role: 'master' })).toEqual(['calculator', 'status', 'draft', 'ledger']);
    expect(getVisibleInsuranceTabs({ role: 'staff' })).toEqual(['calculator']);

    expect(getInsuranceStatusBadge('ACTIVE')).toEqual({ label: '가입', variant: 'active' });
    expect(getInsuranceStatusBadge('LOST')).toEqual({ label: '상실', variant: 'lost' });
    expect(getInsuranceStatusBadge(null)).toEqual({ label: '미가입', variant: 'not_enrolled' });

    expect(getEventTypeBadge('ACQUIRE')).toEqual({ label: '취득신고', variant: 'acquire' });
    expect(getEventTypeBadge('LOSE')).toEqual({ label: '상실신고', variant: 'lose' });

    expect(getFilingStateBadge('DRAFT')).toEqual({ label: '초안', variant: 'draft' });
    expect(getFilingStateBadge('EXPORTED')).toEqual({ label: '다운로드완료', variant: 'exported' });
    expect(getFilingStateBadge('FILED')).toEqual({ label: '신고완료', variant: 'filed' });
  });
});
