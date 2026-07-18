import { ComplianceRule, ValidationResult } from './types';

class ValidationRegistry {
  private rules: Map<string, ComplianceRule> = new Map();

  register(rule: ComplianceRule) {
    this.rules.set(rule.id, rule);
  }

  getRule(id: string): ComplianceRule | undefined {
    return this.rules.get(id);
  }

  getAllRules(): ComplianceRule[] {
    return Array.from(this.rules.values());
  }

  validateAll(settings: Record<string, any>, companyPolicies: Record<string, any> = {}): Record<string, ValidationResult> {
    const results: Record<string, ValidationResult> = {};
    for (const [key, value] of Object.entries(settings)) {
      const rule = this.rules.get(key);
      if (rule) {
        results[key] = rule.validate(value, companyPolicies[key]);
      }
    }
    return results;
  }
}

export const complianceRegistry = new ValidationRegistry();
