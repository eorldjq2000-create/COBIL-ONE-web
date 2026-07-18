export type ValidationLevel = 'HARD_BLOCK' | 'SOFT_WARN' | 'PASS';

export interface ValidationResult {
  level: ValidationLevel;
  message: string;
  legalBasis: string; // 법적 근거 (예: 근로기준법 제56조)
}

export interface ComplianceRule<T = any> {
  id: string;
  name: string;
  description: string;
  
  /**
   * Validate a given setting value against the rule.
   * @param value The value to validate
   * @param companyPolicy Optional internal company policy baseline
   */
  validate(value: T, companyPolicy?: T): ValidationResult;
}
