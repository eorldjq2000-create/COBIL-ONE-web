import { describe, it, expect } from 'vitest';
import { buildStatementRows, escapeCsvCell } from './statementRows.logic';
import { UNVERIFIED_DISCLAIMER, NOTICE_STATEMENT_UNVERIFIED } from './statementColumns';

describe('statementRows.logic', () => {
  const sampleEmployees = [
    {
      uid: 'emp-1',
      employee_name: '홍길동',
      monthsCount: 12,
      annual: { gross: 40_000_000, nonTaxable: 2_000_000, pension: 1_800_000, health: 1_400_000, employment: 360_000 },
      computed: { determinedTax: 1_500_000, determinedLocalTax: 150_000, settlement: 200_000, localSettlement: 20_000 },
    },
    {
      uid: 'emp-2',
      employee_name: '이순신',
      monthsCount: 8,
      annual: { gross: 30_000_000, nonTaxable: 1_200_000, pension: 1_200_000, health: 1_000_000, employment: 270_000 },
      computed: { determinedTax: 900_000, determinedLocalTax: 90_000, settlement: -150_000, localSettlement: -15_000 },
    },
    {
      uid: 'emp-3',
      employee_name: '강감찬',
      monthsCount: 12,
      annual: { gross: 60_000_000, nonTaxable: 2_400_000, pension: 2_700_000, health: 2_100_000, employment: 540_000 },
      computed: { determinedTax: 3_800_000, determinedLocalTax: 380_000, settlement: 0, localSettlement: 0 },
    },
  ];

  it('지급명세서 1행/직원 및 합계행이 올바르게 생성되고 주민번호는 공란이어야 한다', () => {
    const result = buildStatementRows(sampleEmployees);

    expect(result.rows.length).toBe(3);
    expect(result.totalRow.isTotal).toBe(true);
    expect(result.allRows.length).toBe(4);
    expect(result.layoutVerified).toBe(false);

    for (const row of result.rows) {
      expect(row.resident_no).toBe('');
      expect(row.주민등록번호).toBe('');
      expect(row.지급총액).toBeGreaterThan(0);
      expect(row.비과세).toBeGreaterThan(0);
      expect(row.보험료).toBeGreaterThan(0);
      expect(row.소득세).toBeGreaterThan(0);
      expect(row.지방소득세).toBeGreaterThan(0);
    }
  });

  it('합계행은 개별 행의 합과 완벽히 일치해야 하며 소수점이 없어야 한다', () => {
    const result = buildStatementRows(sampleEmployees);
    const { rows, totalRow } = result;

    const expectedGross = rows.reduce((s, r) => s + r.gross_pay, 0);
    const expectedNonTaxable = rows.reduce((s, r) => s + r.non_taxable, 0);
    const expectedTaxable = rows.reduce((s, r) => s + r.taxable_pay, 0);
    const expectedInsurance = rows.reduce((s, r) => s + r.insurance_total, 0);
    const expectedIncomeTax = rows.reduce((s, r) => s + r.income_tax, 0);
    const expectedLocalTax = rows.reduce((s, r) => s + r.local_tax, 0);
    const expectedNetSettlement = rows.reduce((s, r) => s + r.net_settlement, 0);

    expect(totalRow.gross_pay).toBe(expectedGross);
    expect(totalRow.non_taxable).toBe(expectedNonTaxable);
    expect(totalRow.taxable_pay).toBe(expectedTaxable);
    expect(totalRow.insurance_total).toBe(expectedInsurance);
    expect(totalRow.income_tax).toBe(expectedIncomeTax);
    expect(totalRow.local_tax).toBe(expectedLocalTax);
    expect(totalRow.net_settlement).toBe(expectedNetSettlement);

    // 정수 검증 (소수 없음)
    expect(Number.isInteger(totalRow.gross_pay)).toBe(true);
    expect(Number.isInteger(totalRow.insurance_total)).toBe(true);
    expect(Number.isInteger(totalRow.income_tax)).toBe(true);
    expect(Number.isInteger(totalRow.net_settlement)).toBe(true);
  });

  it('변형 입력 테스트: 이름에 쉼표와 = 기호가 있어도 CSV 수식 주입이 차단되고 안전하게 처리된다', () => {
    expect(escapeCsvCell('=CMD|calc')).toBe(`'=CMD|calc`);
    expect(escapeCsvCell('+SUM(A1:A10)')).toBe(`'+SUM(A1:A10)`);
    expect(escapeCsvCell('홍,길동')).toBe(`"홍,길동"`);

    const specialEmployees = [
      {
        uid: 'emp-special',
        employee_name: '=홍,길동',
        annual: { gross: 10_000_000 },
        computed: { determinedTax: 100_000, determinedLocalTax: 10_000, settlement: 0 },
      },
    ];
    const result = buildStatementRows(specialEmployees);
    const csv = result.toCsvString();

    expect(csv).toContain(`"'=홍,길동"`);
  });

  it('변형 입력 테스트: verified:false 시 경고 문구가 포함되어야 한다 (누락 시 테스트 실패)', () => {
    const unverified = buildStatementRows(sampleEmployees, { verified: false });
    expect(unverified.verified).toBe(false);
    expect(unverified.warningNote).toBe(UNVERIFIED_DISCLAIMER);
    expect(unverified.notice).toBe(NOTICE_STATEMENT_UNVERIFIED);
    expect(unverified.toCsvString()).toContain('세무사 검증 전 참고용');

    const verified = buildStatementRows(sampleEmployees, { verified: true });
    expect(verified.verified).toBe(true);
    expect(verified.warningNote).toBe('');
    expect(verified.toCsvString()).not.toContain('세무사 검증 전 참고용');
  });

  it('변형 입력 테스트: 주민번호 13자리가 입력에 있어도 출력 객체 및 CSV에 0건이어야 한다', () => {
    const dirtyEmployees = [
      {
        uid: 'emp-dirty',
        employee_name: '장보고 920202-1234567',
        resident_number: '9202021234567',
        rrn: '920202-1234567',
        annual: { gross: 20_000_000 },
        computed: { determinedTax: 200_000, determinedLocalTax: 20_000, settlement: 0 },
      },
    ];
    const result = buildStatementRows(dirtyEmployees);
    expect(result.rows[0].resident_no).toBe('');
    expect(result.rows[0].주민등록번호).toBe('');

    const jsonStr = JSON.stringify(result);
    const csvStr = result.toCsvString();

    expect(jsonStr.match(/(?<!\d)\d{6}-\d{7}(?!\d)/g) ?? []).toHaveLength(0);
    expect(jsonStr.match(/(?<!\d)\d{13}(?!\d)/g) ?? []).toHaveLength(0);
    expect(csvStr.match(/(?<!\d)\d{6}-\d{7}(?!\d)/g) ?? []).toHaveLength(0);
    expect(csvStr.match(/(?<!\d)\d{13}(?!\d)/g) ?? []).toHaveLength(0);
  });

  it('변형 입력 테스트: 12개월 미만 직원은 별도 라벨 및 isPartialYear 플래그가 설정되어야 한다', () => {
    const result = buildStatementRows(sampleEmployees);
    const partialEmp = result.rows.find((r) => r.uid === 'emp-2');
    expect(partialEmp?.isPartialYear).toBe(true);
    expect(partialEmp?.period_label).toContain('8개월');
    expect(partialEmp?.period_label).toContain('12개월 미만');

    const fullEmp = result.rows.find((r) => r.uid === 'emp-1');
    expect(fullEmp?.isPartialYear).toBe(false);
    expect(fullEmp?.period_label).toBe('12개월');
  });
});
