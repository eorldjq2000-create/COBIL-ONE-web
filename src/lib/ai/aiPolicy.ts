export interface AiPolicy {
  daily_token_cap_per_user: number;
  allowed_models: string[];
  max_input_chars: number;
  monthly_company_cap?: number;
  updated_at?: any;
  updated_by?: string;
}

export const DEFAULT_ALLOWED_MODELS: string[] = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-flash-latest',
];

export const DEFAULT_AI_POLICY: AiPolicy = {
  daily_token_cap_per_user: 1000,
  allowed_models: DEFAULT_ALLOWED_MODELS,
  max_input_chars: 8000,
};

export class AiPolicyReadError extends Error {
  public readonly code = 'AI_POLICY_UNAVAILABLE';
  constructor(message = 'Failed to read AI policy') {
    super(message);
    this.name = 'AiPolicyReadError';
  }
}

export function parseAiPolicyData(data: any): AiPolicy {
  if (!data || typeof data !== 'object') {
    return { ...DEFAULT_AI_POLICY };
  }

  let cap = DEFAULT_AI_POLICY.daily_token_cap_per_user;
  if (typeof data.daily_token_cap_per_user === 'number' && !isNaN(data.daily_token_cap_per_user)) {
    cap = data.daily_token_cap_per_user < 0 ? 1000 : data.daily_token_cap_per_user;
  }

  const allowedModels = Array.isArray(data.allowed_models) && data.allowed_models.length > 0
    ? data.allowed_models.filter((m: any) => typeof m === 'string')
    : DEFAULT_AI_POLICY.allowed_models;

  let maxChars = DEFAULT_AI_POLICY.max_input_chars;
  if (typeof data.max_input_chars === 'number' && data.max_input_chars > 0) {
    maxChars = data.max_input_chars;
  }

  const result: AiPolicy = {
    daily_token_cap_per_user: cap,
    allowed_models: allowedModels,
    max_input_chars: maxChars,
  };

  if (typeof data.monthly_company_cap === 'number' && !isNaN(data.monthly_company_cap)) {
    result.monthly_company_cap = data.monthly_company_cap;
  }

  return result;
}

export async function getAiPolicy(
  db: any,
  companyCode: string,
  tx?: any
): Promise<AiPolicy> {
  if (!db || typeof db.collection !== 'function') {
    return { ...DEFAULT_AI_POLICY };
  }

  try {
    const compCol = db.collection('Companies');
    if (!compCol || typeof compCol.doc !== 'function') return { ...DEFAULT_AI_POLICY };
    const compDoc = compCol.doc(companyCode);
    if (!compDoc || typeof compDoc.collection !== 'function') return { ...DEFAULT_AI_POLICY };
    const settingsCol = compDoc.collection('Settings');
    if (!settingsCol || typeof settingsCol.doc !== 'function') return { ...DEFAULT_AI_POLICY };
    const policyRef = settingsCol.doc('ai_policy');

    const snap = tx ? await tx.get(policyRef) : await policyRef.get();
    if (snap && snap.exists) {
      return parseAiPolicyData(snap.data());
    }

    try {
      const sysCol = db.collection('SystemConfig');
      if (sysCol && typeof sysCol.doc === 'function') {
        const defaultRef = sysCol.doc('AiPolicyDefaults');
        const defaultSnap = tx ? await tx.get(defaultRef) : await defaultRef.get();
        if (defaultSnap && defaultSnap.exists) {
          return parseAiPolicyData(defaultSnap.data());
        }
      }
    } catch (e) {
      if (e instanceof AiPolicyReadError) throw e;
    }

    return { ...DEFAULT_AI_POLICY };
  } catch (err: any) {
    if (err instanceof AiPolicyReadError) throw err;
    throw new AiPolicyReadError();
  }
}

export interface AiValidationResult {
  valid: boolean;
  status?: number;
  code?: string;
  message?: string;
}

export function validateAiInput(
  policy: AiPolicy,
  inputChars: number,
  model?: string
): AiValidationResult {
  if (inputChars > policy.max_input_chars) {
    return {
      valid: false,
      status: 413,
      code: 'AI_INPUT_TOO_LONG',
      message: `입력 길이가 허용 상한(${policy.max_input_chars}자)을 초과했습니다.`,
    };
  }

  if (model && Array.isArray(policy.allowed_models) && !policy.allowed_models.includes(model)) {
    return {
      valid: false,
      status: 403,
      code: 'AI_MODEL_NOT_ALLOWED',
      message: `허용되지 않은 AI 모델입니다: ${model}`,
    };
  }

  return { valid: true };
}
