import { describe, it, expect } from 'vitest';
import type { HrFilingProfile } from './filingColumns';
import type { AcquireFilingRow, LoseFilingRow } from './filingRows.logic';
import {
  generateFilingPrintHtml,
  buildFilingPrintData,
  NOTICE_LAYOUT_UNVERIFIED,
} from './filingPrint.logic';

const validProfile: HrFilingProfile = {
  business_reg_no: '123-45-67890',
  insurance_site_no: '98765432100',
  employer_name: '대표자',
  company_name: '코빌테크',
};

describe('filingPrint.logic', () => {
  it('인쇄 데이터 및 HTML 상단에 layoutVerified:false 문구가 반드시 포함되어야 한다', () => {
    const row: AcquireFilingRow = {
      type: 'ACQUIRE',
      uid: 'u1',
      eventId: 'e1',
      employee_name: '홍길동',
      resident_no: '',
      acquired_at: '2026-03-01',
      standard_monthly_income: 3000000,
      pension_target: 'Y',
      health_target: 'Y',
      employment_target: 'Y',
      industrial_target: 'Y',
      reason_code: '1',
      missing: [],
      layoutVerified: false,
      성명: '홍길동',
      주민등록번호: '',
      취득일: '2026-03-01',
      보수월액: 3000000,
      국민연금: 'Y',
      건강보험: 'Y',
      고용보험: 'Y',
      산재보험: 'Y',
      사유코드: '1',
    };

    const data = buildFilingPrintData({ rows: [row], profile: validProfile });
    expect(data.layoutVerified).toBe(false);
    expect(data.notice).toBe(NOTICE_LAYOUT_UNVERIFIED);

    const html = generateFilingPrintHtml({ rows: [row], profile: validProfile });
    expect(html).toContain('layoutVerified: false');
    expect(html).toContain('세무사 검증 전 참고용');
  });

  it('HTML 테이블 내 주민등록번호는 항상 공란이어야 한다', () => {
    const row: AcquireFilingRow = {
      type: 'ACQUIRE',
      uid: 'u2',
      eventId: 'e2',
      employee_name: '이순신',
      resident_no: '',
      acquired_at: '2026-03-01',
      standard_monthly_income: 3500000,
      pension_target: 'Y',
      health_target: 'Y',
      employment_target: 'Y',
      industrial_target: 'Y',
      reason_code: '1',
      missing: [],
      layoutVerified: false,
      성명: '이순신',
      주민등록번호: '',
      취득일: '2026-03-01',
      보수월액: 3500000,
      국민연금: 'Y',
      건강보험: 'Y',
      고용보험: 'Y',
      산재보험: 'Y',
      사유코드: '1',
    };

    const html = generateFilingPrintHtml({ rows: [row], profile: validProfile });
    expect(html).toContain('<td>이순신</td>\n        <td></td>');
    expect(html.match(/\d{6}-?\d{7}/g)).toBeNull();
  });

  it('사업장 정보 누락 시 Err 발생', () => {
    const row: LoseFilingRow = {
      type: 'LOSE',
      uid: 'u3',
      eventId: 'e3',
      employee_name: '강감찬',
      resident_no: '',
      lost_at: '2026-05-01',
      reason_code: '11',
      missing: [],
      layoutVerified: false,
      성명: '강감찬',
      주민등록번호: '',
      상실일: '2026-05-01',
      상실사유코드: '11',
    };

    expect(() =>
      generateFilingPrintHtml({
        rows: [row],
        profile: null as unknown as HrFilingProfile,
      })
    ).toThrow('사업장 정보가 누락되었습니다.');
  });

  it('HTML 특수문자(<, >, &, ")가 안전하게 이스케이프되어야 한다', () => {
    const row: AcquireFilingRow = {
      type: 'ACQUIRE',
      uid: 'u4',
      eventId: 'e4',
      employee_name: '<script>alert("xss")</script>',
      resident_no: '',
      acquired_at: '2026-03-01',
      standard_monthly_income: 3000000,
      pension_target: 'Y',
      health_target: 'Y',
      employment_target: 'Y',
      industrial_target: 'Y',
      reason_code: '1',
      missing: [],
      layoutVerified: false,
      성명: '<script>alert("xss")</script>',
      주민등록번호: '',
      취득일: '2026-03-01',
      보수월액: 3000000,
      국민연금: 'Y',
      건강보험: 'Y',
      고용보험: 'Y',
      산재보험: 'Y',
      사유코드: '1',
    };

    const html = generateFilingPrintHtml({ rows: [row], profile: validProfile });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('결정적 생성: 동일 입력 시 HTML 결과가 100% 동일해야 함', () => {
    const row: LoseFilingRow = {
      type: 'LOSE',
      uid: 'u5',
      eventId: 'e5',
      employee_name: '김유신',
      resident_no: '',
      lost_at: '2026-07-01',
      reason_code: '11',
      missing: [],
      layoutVerified: false,
      성명: '김유신',
      주민등록번호: '',
      상실일: '2026-07-01',
      상실사유코드: '11',
    };

    const html1 = generateFilingPrintHtml({ rows: [row], profile: validProfile });
    const html2 = generateFilingPrintHtml({ rows: [row], profile: validProfile });
    expect(html1).toBe(html2);
  });
});
