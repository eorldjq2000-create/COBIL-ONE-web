import { describe, it, expect } from 'vitest';
import type { HrFilingProfile } from './filingColumns';
import type { AcquireFilingRow, LoseFilingRow } from './filingRows.logic';
import { generateFilingCsv, escapeCsvCell } from './filingCsv.logic';

const validProfile: HrFilingProfile = {
  business_reg_no: '123-45-67890',
  insurance_site_no: '98765432100',
  employer_name: '대표자',
};

describe('filingCsv.logic', () => {
  it('CSV 문자열은 UTF-8 BOM(\\uFEFF)으로 시작해야 한다', () => {
    const rows: AcquireFilingRow[] = [
      {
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
      },
    ];

    const csv = generateFilingCsv(rows, validProfile);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.startsWith('\uFEFF')).toBe(true);
  });

  it('수식 주입 방어: =, +, -, @ 로 시작하는 셀은 작은따옴표(\')가 접두되어야 한다', () => {
    expect(escapeCsvCell('=cmd')).toBe("'=cmd");
    expect(escapeCsvCell('+12345')).toBe("'+12345");
    expect(escapeCsvCell('-calc')).toBe("'-calc");
    expect(escapeCsvCell('@mention')).toBe("'@mention");
  });

  it('특수문자 이스케이프: 쉼표, 따옴표, 개행 포함 시 쌍따옴표 래핑 및 치환', () => {
    expect(escapeCsvCell('홍,길,동')).toBe('"홍,길,동"');
    expect(escapeCsvCell('홍"길"동')).toBe('"홍""길""동"');
    expect(escapeCsvCell('홍\n동')).toBe('"홍\n동"');
    expect(escapeCsvCell('=cmd,foo"bar')).toBe('"\'=cmd,foo""bar"');
  });

  it('보수월액 null 시 기본적으로는 빈칸으로 생성되나 rejectOnMissing 옵션 시 예외 발생', () => {
    const rowWithMissing: AcquireFilingRow = {
      type: 'ACQUIRE',
      uid: 'u2',
      eventId: 'e2',
      employee_name: '이순신',
      resident_no: '',
      acquired_at: '2026-03-01',
      standard_monthly_income: null,
      pension_target: 'Y',
      health_target: 'Y',
      employment_target: 'Y',
      industrial_target: 'Y',
      reason_code: '1',
      missing: ['standard_monthly_income'],
      layoutVerified: false,
      성명: '이순신',
      주민등록번호: '',
      취득일: '2026-03-01',
      보수월액: null,
      국민연금: 'Y',
      건강보험: 'Y',
      고용보험: 'Y',
      산재보험: 'Y',
      사유코드: '1',
    };

    // 옵션 미지정 시 정상 생성 (보수월액 칸 빈 문자열)
    const normalCsv = generateFilingCsv([rowWithMissing], validProfile);
    expect(normalCsv).toContain('이순신,,2026-03-01,,Y,Y,Y,Y,1');

    // rejectOnMissing 지정 시 에러 발생
    expect(() =>
      generateFilingCsv([rowWithMissing], validProfile, { rejectOnMissing: true })
    ).toThrow('보수월액 등 필수 정보가 누락되어 CSV 생성이 거부되었습니다.');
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
      generateFilingCsv([row], { business_reg_no: '', insurance_site_no: '', employer_name: '' })
    ).toThrow('사업자등록번호가 누락되었습니다.');
  });

  it('결정적 생성: 동일 입력 시 CSV 출력이 100% 동일해야 함', () => {
    const row: LoseFilingRow = {
      type: 'LOSE',
      uid: 'u4',
      eventId: 'e4',
      employee_name: '을지문덕',
      resident_no: '',
      lost_at: '2026-06-01',
      reason_code: '11',
      missing: [],
      layoutVerified: false,
      성명: '을지문덕',
      주민등록번호: '',
      상실일: '2026-06-01',
      상실사유코드: '11',
    };

    const csv1 = generateFilingCsv([row], validProfile);
    const csv2 = generateFilingCsv([row], validProfile);
    expect(csv1).toBe(csv2);
  });
});
