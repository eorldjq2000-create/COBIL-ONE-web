import { describe, it, expect } from 'vitest';
import { generateReceiptPrintHtml, escapeHtml } from './receiptPrint.logic';
import { buildReceiptData } from './receiptData.logic';
import { UNVERIFIED_DISCLAIMER } from './statementColumns';

describe('receiptPrint.logic', () => {
  const sampleInput = {
    uid: 'emp-001',
    employee_name: '홍길동',
    year: 2026,
    monthsCount: 12,
    annual: { gross: 45_000_000, nonTaxable: 2_400_000, taxablePay: 42_600_000, pension: 1_800_000, health: 1_400_000, employment: 380_000 },
    computed: {
      earnedIncomeDeduction: 11_880_000,
      personalDeduction: 1_500_000,
      insuranceDeduction: 3_580_000,
      taxBase: 25_640_000,
      calculatedTax: 2_586_000,
      taxCredits: 740_000,
      determinedTax: 1_846_000,
      determinedLocalTax: 184_600,
      paidTax: 2_000_000,
      localTaxPaid: 200_000,
      settlement: -154_000,
      localSettlement: -15_400,
      verified: false,
    },
  };

  it('escapeHtml 유틸리티가 특수문자를 올바르게 이스케이프한다', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(escapeHtml('홍 & 김')).toBe('홍 &amp; 김');
    expect(escapeHtml(null)).toBe('');
  });

  it('verified:false 일 때 상단 경고 배너가 출력되어야 한다', () => {
    const receipt = buildReceiptData({ ...sampleInput, verified: false });
    const html = generateReceiptPrintHtml(receipt);

    expect(html).toContain('<div class="warning-banner">');
    expect(html).toContain(UNVERIFIED_DISCLAIMER);
    expect(html).toContain('세무사 검증 전 참고용');
  });

  it('verified:true 일 때 상단 경고 배너가 출력되지 않아야 한다', () => {
    const receipt = buildReceiptData({
      ...sampleInput,
      verified: true,
      computed: { ...sampleInput.computed, verified: true },
    });
    const html = generateReceiptPrintHtml(receipt);

    expect(html).not.toContain('<div class="warning-banner">');
    expect(html).not.toContain(UNVERIFIED_DISCLAIMER);
  });

  it('HTML 테이블 내 주민등록번호는 항상 공란이어야 한다', () => {
    const receipt = buildReceiptData(sampleInput);
    const html = generateReceiptPrintHtml(receipt);

    expect(html).toContain('<th>주민등록번호</th>\n      <td></td>');
  });

  it('환급(음수) 금액과 0원이 정상적으로 표시되어야 한다', () => {
    const receipt = buildReceiptData(sampleInput);
    const html = generateReceiptPrintHtml(receipt);

    expect(html).toContain('class="negative">-154,000원');
    expect(html).toContain('class="negative">-169,400원'); // 총 차감징수세액

    const zeroInput = {
      ...sampleInput,
      computed: { ...sampleInput.computed, settlement: 0, localSettlement: 0 },
    };
    const zeroReceipt = buildReceiptData(zeroInput);
    const zeroHtml = generateReceiptPrintHtml(zeroReceipt);
    expect(zeroHtml).toContain('0원');
  });

  it('12개월 미만 직원은 [중도입사/퇴사] 태그와 근무월수가 출력되어야 한다', () => {
    const partialInput = { ...sampleInput, monthsCount: 6 };
    const receipt = buildReceiptData(partialInput);
    const html = generateReceiptPrintHtml(receipt);

    expect(html).toContain('[중도입사/퇴사]');
    expect(html).toContain('6개월 (12개월 미만)');
  });

  it('입력에 주민번호 13자리가 있어도 HTML 출력 전체에서 0건이어야 한다', () => {
    const dirtyInput = {
      ...sampleInput,
      employee_name: '홍길동 950505-1234567',
      resident_number: '9505051234567',
      rrn: '950505-1234567',
    };
    const receipt = buildReceiptData(dirtyInput);
    const html = generateReceiptPrintHtml(receipt);

    const matchHyphen = html.match(/(?<!\d)\d{6}-\d{7}(?!\d)/g) ?? [];
    const match13 = html.match(/(?<!\d)\d{13}(?!\d)/g) ?? [];

    expect(matchHyphen).toHaveLength(0);
    expect(match13).toHaveLength(0);
  });
});
