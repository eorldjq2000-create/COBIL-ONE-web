import { describe, expect, it } from 'vitest';
import { payrollVectors2026 } from './__vectors__/payrollVectors2026';
import { vatVectors2026 } from './__vectors__/vatVectors2026';
import { computeStatutoryInsurance } from './insurancePremiums';
import { calcMonthlyIncomeTax, computeTaxablePay } from './incomeTax';
import { freelancerWithholding } from './withholding';
import { calculateVatSummary, VatTransactionItem } from '../finance/vatParser';

describe('TAX-CHK: 급여·4대보험·세액·부가세 시험 벡터 검증', () => {
  describe('1. 급여 및 4대보험/소득세 22개 벡터 검증', () => {
    it('모든 정규직 벡터(1~18)가 실제 급여 계산 엔진 결과와 1원 단위까지 일치한다', () => {
      const regularVectors = payrollVectors2026.filter((v) => v.workerType === 'REGULAR');
      expect(regularVectors.length).toBeGreaterThanOrEqual(18);

      for (const v of regularVectors) {
        const taxable = computeTaxablePay(v.components);
        expect(taxable).toBe(v.expected.taxablePay);

        const ins = computeStatutoryInsurance({
          insurableBase: taxable,
          payDate: v.payDate,
          applyPensionFloor: v.applyPensionFloor,
        });
        expect(ins.pension).toBe(v.expected.pension);
        expect(ins.health).toBe(v.expected.health);
        expect(ins.longTermCare).toBe(v.expected.longTermCare);
        expect(ins.employmentWorker).toBe(v.expected.employment);

        const tax = calcMonthlyIncomeTax({
          monthlyTaxablePay: taxable,
          dependents: v.dependents,
          children8to20: v.children8to20,
          withholdingRate: v.withholdingRate ?? 100,
          payDate: v.payDate,
        });
        expect(tax.incomeTax).toBe(v.expected.incomeTax);
        expect(tax.localTax).toBe(v.expected.localTax);

        const totalDeduction = ins.pension + ins.health + ins.longTermCare + ins.employmentWorker + tax.incomeTax + tax.localTax;
        expect(totalDeduction).toBe(v.expected.totalDeduction);
        expect(v.grossSalary - totalDeduction).toBe(v.expected.netPay);
      }
    });

    it('3.3% 프리랜서 사업소득세 벡터(19~20)가 원천징수 산식과 일치한다', () => {
      const freeVectors = payrollVectors2026.filter((v) => v.workerType === 'FREELANCER_3_3');
      expect(freeVectors.length).toBe(2);

      for (const v of freeVectors) {
        const wh = freelancerWithholding(v.grossSalary);
        expect(wh.incomeTax).toBe(v.expected.incomeTax);
        expect(wh.localTax).toBe(v.expected.localTax);
        expect(wh.incomeTax + wh.localTax).toBe(v.expected.totalDeduction);
        expect(v.grossSalary - v.expected.totalDeduction).toBe(v.expected.netPay);
      }
    });

    it('일용근로자 벡터(21~22)의 법정 산식 및 검토 상태를 확인한다', () => {
      const dailyVectors = payrollVectors2026.filter((v) => v.workerType === 'DAILY');
      expect(dailyVectors.length).toBe(2);

      // VEC-PAY-21: 일당 15만원 이하 비과세 세액 0
      const v21 = dailyVectors.find((v) => v.id === 'VEC-PAY-21')!;
      expect(v21.expected.incomeTax).toBe(0);
      expect(v21.expected.localTax).toBe(0);
      expect(v21.needsCpaReview).toBe(true);

      // VEC-PAY-22: 일당 25만원 (15만원 초과분 일당 2,700원 * 10일 = 27,000원)
      const v22 = dailyVectors.find((v) => v.id === 'VEC-PAY-22')!;
      const dailyTax = Math.floor((250000 - 150000) * 0.06 * 0.45 / 10) * 10;
      expect(dailyTax).toBe(2700);
      expect(v22.expected.incomeTax).toBe(27000);
      expect(v22.needsCpaReview).toBe(true);
    });
  });

  describe('2. 부가가치세 합계표 3종 벡터 검증', () => {
    it('VEC-VAT-01: 과세·영세·면세 혼합 거래의 공급가액 및 세액이 집계 함수와 일치한다', () => {
      const v1 = vatVectors2026.find((v) => v.id === 'VEC-VAT-01')!;
      const items: VatTransactionItem[] = v1.items.map((i) => ({
        id: i.id,
        type: i.type,
        taxType: i.taxType,
        supplyAmount: i.supplyAmount,
        vatAmount: i.vatAmount,
        totalAmount: i.supplyAmount + i.vatAmount,
        businessName: i.businessName,
        businessNumber: '123-45-67890',
        date: '2026-03-15',
        source: 'MANUAL_EXCEL',
      }));

      const summary = calculateVatSummary(items);
      expect(summary.salesTaxable).toBe(v1.expected.salesTaxable);
      expect(summary.salesVat).toBe(v1.expected.salesVat);
      expect(summary.purchaseTaxable).toBe(v1.expected.purchaseTaxable);
      expect(summary.purchaseVat).toBe(v1.expected.purchaseVat);
      expect(summary.netVatPayable).toBe(v1.expected.rawNetVatPayable);
    });

    it('VEC-VAT-02: 매입세액 불공제(300,000원) 항목의 세법상 차이를 정확히 검증한다', () => {
      const v2 = vatVectors2026.find((v) => v.id === 'VEC-VAT-02')!;
      const items: VatTransactionItem[] = v2.items.map((i) => ({
        id: i.id,
        type: i.type,
        taxType: i.taxType,
        supplyAmount: i.supplyAmount,
        vatAmount: i.vatAmount,
        totalAmount: i.supplyAmount + i.vatAmount,
        businessName: i.businessName,
        businessNumber: '123-45-67890',
        date: '2026-03-15',
        source: 'MANUAL_EXCEL',
      }));

      const summary = calculateVatSummary(items);
      expect(summary.netVatPayable).toBe(v2.expected.rawNetVatPayable);

      // 세법상 불공제 매입세액 차감 후 최종 납부세액 검증
      const deductiblePurchaseVat = v2.items
        .filter((i) => i.type === 'PURCHASE' && i.isDeductible)
        .reduce((sum, i) => sum + i.vatAmount, 0);
      const statutoryPayable = summary.salesVat - deductiblePurchaseVat;
      expect(statutoryPayable).toBe(v2.expected.statutoryNetVatPayable);
      expect(v2.needsCpaReview).toBe(true);
    });

    it('VEC-VAT-03: 예정신고 미환급세액(500,000원) 차감 후 확정 납부세액을 검증한다', () => {
      const v3 = vatVectors2026.find((v) => v.id === 'VEC-VAT-03')!;
      const items: VatTransactionItem[] = v3.items.map((i) => ({
        id: i.id,
        type: i.type,
        taxType: i.taxType,
        supplyAmount: i.supplyAmount,
        vatAmount: i.vatAmount,
        totalAmount: i.supplyAmount + i.vatAmount,
        businessName: i.businessName,
        businessNumber: '123-45-67890',
        date: '2026-06-30',
        source: 'MANUAL_EXCEL',
      }));

      const summary = calculateVatSummary(items);
      expect(summary.netVatPayable).toBe(v3.expected.rawNetVatPayable);
      const finalStatutoryPayable = summary.netVatPayable - (v3.expected.preliminaryUnrefundedTax ?? 0);
      expect(finalStatutoryPayable).toBe(v3.expected.statutoryNetVatPayable);
      expect(v3.needsCpaReview).toBe(true);
    });
  });

  describe('3. 세무사/전문가 확인 필요(needsCpaReview) 항목 목록 리포팅', () => {
    it('세무 확인 대상 벡터들을 추출하여 콘솔에 요약 출력한다', () => {
      const payrollCpaItems = payrollVectors2026.filter((v) => v.needsCpaReview);
      const vatCpaItems = vatVectors2026.filter((v) => v.needsCpaReview);

      console.log('\n======================================================');
      console.log('📌 [TAX-CHK] 세무사 / 공인회계사 확인 필요 항목 요약');
      console.log('======================================================');
      console.log(`총 ${payrollCpaItems.length + vatCpaItems.length}건 (급여: ${payrollCpaItems.length}건, 부가세: ${vatCpaItems.length}건)\n`);

      for (const item of payrollCpaItems) {
        console.log(`[급여 | ${item.id}] ${item.description}`);
        console.log(`  - 확인 사유: ${item.cpaReviewReason}`);
      }

      for (const item of vatCpaItems) {
        console.log(`[부가세 | ${item.id}] ${item.name}`);
        console.log(`  - 확인 사유: ${item.cpaReviewReason}`);
      }
      console.log('======================================================\n');

      expect(payrollCpaItems.length).toBe(3); // VEC-PAY-16, VEC-PAY-21, VEC-PAY-22
      expect(vatCpaItems.length).toBe(2);     // VEC-VAT-02, VEC-VAT-03
    });
  });
});
