export interface CalculatedDeductions {
  pension: number
  health: number
  longTermCare: number
  employment: number
  incomeTax: number
  localTax: number
}

export interface EditDeductionDefaults {
  pension: number
  health: number
  longTermCare: number
  employment: number
  incomeTax: number
  localTax: number
  otherDeduction: number
}

export function isCalculatedPayroll(payroll: any): boolean {
  return Boolean(payroll?.id?.startsWith('calc-') || payroll?.isCalculated)
}

export function isTotalOnlyPayroll(payroll: any): boolean {
  if (isCalculatedPayroll(payroll)) {
    return false
  }
  return (
    payroll?.pension === undefined &&
    payroll?.health === undefined &&
    payroll?.long_term_care === undefined &&
    payroll?.employment === undefined &&
    payroll?.income_tax === undefined &&
    payroll?.local_tax === undefined &&
    payroll?.other_deduction === undefined
  )
}

export function resolveEditDeductionDefaults(
  payroll: any,
  calculated: CalculatedDeductions
): EditDeductionDefaults {
  const isCalculated = isCalculatedPayroll(payroll)

  const pension =
    payroll?.pension !== undefined
      ? Number(payroll.pension)
      : isCalculated
        ? calculated.pension
        : 0

  const health =
    payroll?.health !== undefined
      ? Number(payroll.health)
      : isCalculated
        ? calculated.health
        : 0

  const longTermCare =
    payroll?.long_term_care !== undefined
      ? Number(payroll.long_term_care)
      : isCalculated
        ? calculated.longTermCare
        : 0

  const employment =
    payroll?.employment !== undefined
      ? Number(payroll.employment)
      : isCalculated
        ? calculated.employment
        : 0

  const incomeTax =
    payroll?.income_tax !== undefined
      ? Number(payroll.income_tax)
      : isCalculated
        ? calculated.incomeTax
        : 0

  const localTax =
    payroll?.local_tax !== undefined
      ? Number(payroll.local_tax)
      : isCalculated
        ? calculated.localTax
        : 0

  const calculatedTotal =
    calculated.pension +
    calculated.health +
    calculated.longTermCare +
    calculated.employment +
    calculated.incomeTax +
    calculated.localTax

  const otherDeduction =
    payroll?.other_deduction !== undefined
      ? Number(payroll.other_deduction)
      : isCalculated
        ? Number(payroll?.deduction || 0) - calculatedTotal
        : Number(payroll?.deduction || 0)

  return {
    pension,
    health,
    longTermCare,
    employment,
    incomeTax,
    localTax,
    otherDeduction,
  }
}

export function buildDeductionItemFields(
  payroll: any,
  v: {
    pension?: number
    health?: number
    longTermCare?: number
    employment?: number
    incomeTax?: number
    localTax?: number
    otherDeduction?: number
    [key: string]: any
  }
): Record<string, number> {
  const pension = Number(v?.pension || 0)
  const health = Number(v?.health || 0)
  const longTermCare = Number(v?.longTermCare || 0)
  const employment = Number(v?.employment || 0)
  const incomeTax = Number(v?.incomeTax || 0)
  const localTax = Number(v?.localTax || 0)
  const otherDeduction = Number(v?.otherDeduction || 0)

  if (
    isTotalOnlyPayroll(payroll) &&
    pension === 0 &&
    health === 0 &&
    longTermCare === 0 &&
    employment === 0 &&
    incomeTax === 0 &&
    localTax === 0
  ) {
    return {}
  }

  return {
    health,
    long_term_care: longTermCare,
    pension,
    employment,
    income_tax: incomeTax,
    local_tax: localTax,
    other_deduction: otherDeduction,
  }
}

