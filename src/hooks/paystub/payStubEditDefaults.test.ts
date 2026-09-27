import { describe, expect, it } from 'vitest'
import {
  buildDeductionItemFields,
  isCalculatedPayroll,
  isTotalOnlyPayroll,
  resolveEditDeductionDefaults,
} from './payStubEditDefaults'
import { updateCalculatedTaxes } from '@/components/hr/payStubTaxes'
import { defaultPayrollSettings } from '@/components/PayrollSettingsModal'


describe('payStubEditDefaults - 급여명세 편집 초기값 및 계산여부 판정', () => {
  it('isTotalOnlyPayroll: 7개 세금 항목이 모두 undefined이고 미계산 급여인 경우만 true', () => {
    expect(isTotalOnlyPayroll({ id: 'a', deduction: 33000 })).toBe(true)
    expect(isTotalOnlyPayroll({ id: 'a', deduction: 1, pension: 0 })).toBe(false)
    expect(isTotalOnlyPayroll({ id: 'calc-1' })).toBe(false)
  })

  it('isCalculatedPayroll: calc- 접두사, isCalculated 플래그 및 null 케이스 판정', () => {
    expect(isCalculatedPayroll({ id: 'calc-9' })).toBe(true)
    expect(isCalculatedPayroll({ id: 'p1' })).toBe(false)
    expect(isCalculatedPayroll(null)).toBe(false)
    expect(isCalculatedPayroll(undefined)).toBe(false)
    expect(isCalculatedPayroll({ isCalculated: true, deduction: 0 })).toBe(true)
    expect(isCalculatedPayroll({ isCalculated: false, deduction: 0 })).toBe(false)
  })

  it('알바 3.3% 저장 급여: 항목 없는 경우 6항목 전부 0, otherDeduction은 저장된 deduction (음수 방지)', () => {
    const albaPayroll = {
      id: 'abc',
      deduction: 33000,
      base_salary: 1000000,
      tax_type: 'FREELANCER_3_3',
    }
    const calculated = {
      pension: 47500,
      health: 35950,
      longTermCare: 4720,
      employment: 9000,
      incomeTax: 20000,
      localTax: 2000,
    }

    const result = resolveEditDeductionDefaults(albaPayroll, calculated)

    expect(result).toEqual({
      pension: 0,
      health: 0,
      longTermCare: 0,
      employment: 0,
      incomeTax: 0,
      localTax: 0,
      otherDeduction: 33000,
    })
    expect(result.otherDeduction).toBeGreaterThanOrEqual(0)
  })

  it('항목이 저장된 급여: DB에 저장된 각 항목 값 그대로 반환', () => {
    const savedPayroll = {
      id: 'x',
      deduction: 300000,
      pension: 100000,
      health: 80000,
      long_term_care: 10000,
      employment: 20000,
      income_tax: 50000,
      local_tax: 5000,
      other_deduction: 35000,
    }
    const calculated = {
      pension: 45000,
      health: 35000,
      longTermCare: 4000,
      employment: 9000,
      incomeTax: 10000,
      localTax: 1000,
    }

    const result = resolveEditDeductionDefaults(savedPayroll, calculated)

    expect(result).toEqual({
      pension: 100000,
      health: 80000,
      longTermCare: 10000,
      employment: 20000,
      incomeTax: 50000,
      localTax: 5000,
      otherDeduction: 35000,
    })
  })

  it('가상 계산 급여 (id calc- 시작): 6항목 = calculated, otherDeduction = deduction - calculated합', () => {
    const virtualPayroll = {
      id: 'calc-1',
      deduction: 150000,
    }
    const calculated = {
      pension: 47500,
      health: 35950,
      longTermCare: 4720,
      employment: 9000,
      incomeTax: 20000,
      localTax: 2000,
    }
    // 합: 47500 + 35950 + 4720 + 9000 + 20000 + 2000 = 119170

    const result = resolveEditDeductionDefaults(virtualPayroll, calculated)

    expect(result).toEqual({
      pension: 47500,
      health: 35950,
      longTermCare: 4720,
      employment: 9000,
      incomeTax: 20000,
      localTax: 2000,
      otherDeduction: 150000 - 119170, // 30830
    })
  })

  it('isCalculated가 true인 급여: 계산 급여로 판정되어 calculated 값 적용', () => {
    const calculatedPayroll = {
      isCalculated: true,
      deduction: 0,
    }
    const calculated = {
      pension: 10000,
      health: 8000,
      longTermCare: 1000,
      employment: 2000,
      incomeTax: 3000,
      localTax: 300,
    }

    const result = resolveEditDeductionDefaults(calculatedPayroll, calculated)

    expect(result.pension).toBe(10000)
    expect(result.health).toBe(8000)
    expect(result.otherDeduction).toBe(0 - (10000 + 8000 + 1000 + 2000 + 3000 + 300))
  })

  describe('buildDeductionItemFields - 합계만 저장 상태 유지 및 항목 저장 변환', () => {
    it('합계만 저장 3.3% 급여 + 6항목 0·otherDeduction → 빈 객체 반환', () => {
      const payroll = { id: 'a', deduction: 36300, tax_type: 'FREELANCER_3_3' }
      const editVals = { pension: 0, health: 0, longTermCare: 0, employment: 0, incomeTax: 0, localTax: 0, otherDeduction: 36300 }
      expect(buildDeductionItemFields(payroll, editVals)).toEqual({})
    })

    it('같은 급여 + 소득세/지방세 입력 시 7개 항목 키 전부 반환', () => {
      const payroll = { id: 'a', deduction: 36300, tax_type: 'FREELANCER_3_3' }
      const editVals = { pension: 0, health: 0, longTermCare: 0, employment: 0, incomeTax: 33000, localTax: 3300, otherDeduction: 0 }
      expect(buildDeductionItemFields(payroll, editVals)).toEqual({
        health: 0, long_term_care: 0, pension: 0, employment: 0, income_tax: 33000, local_tax: 3300, other_deduction: 0,
      })
    })

    it('항목 저장된 급여(pension: 0) + 6항목 0 → 7개 키 전부 반환', () => {
      const payroll = { id: 'b', deduction: 1000, pension: 0 }
      const editVals = { pension: 0, health: 0, longTermCare: 0, employment: 0, incomeTax: 0, localTax: 0, otherDeduction: 0 }
      expect(buildDeductionItemFields(payroll, editVals)).toEqual({
        health: 0, long_term_care: 0, pension: 0, employment: 0, income_tax: 0, local_tax: 0, other_deduction: 0,
      })
    })

    it('이중 공제 회귀 흐름: 합계만 저장 3.3% 급여 편집 시 공제 합 36,300 유지 (72,600 이중 공제 차단)', () => {
      const totalOnlyAlba = { id: 'p-1', base_salary: 1100000, deduction: 36300, tax_type: 'FREELANCER_3_3' }
      const calculated = { pension: 0, health: 0, longTermCare: 0, employment: 0, incomeTax: 0, localTax: 0 }
      const editValues = resolveEditDeductionDefaults(totalOnlyAlba, calculated)
      const fieldsToSave = buildDeductionItemFields(totalOnlyAlba, editValues)
      expect(fieldsToSave).toEqual({})

      const savedPayroll = { ...totalOnlyAlba, ...fieldsToSave }
      const totalOnly = isTotalOnlyPayroll(savedPayroll)
      expect(totalOnly).toBe(true)

      const reloadedVals = {
        baseSalary: 1100000, bonus: 0, meals: 0, carAllowance: 0, childAllowance: 0, tenureAllowance: 0, otherAllowance: 0,
        otherDeduction: editValues.otherDeduction,
      }
      const updated = updateCalculatedTaxes(reloadedVals, defaultPayrollSettings, undefined, {
        taxType: 'FREELANCER_3_3',
        totalOnly,
      })
      const totalDeductions =
        updated.pension + updated.health + updated.longTermCare + updated.employment +
        updated.incomeTax + updated.localTax + updated.otherDeduction
      expect(totalDeductions).toBe(36300)
      expect(totalDeductions).not.toBe(72600)
    })
  })
})

