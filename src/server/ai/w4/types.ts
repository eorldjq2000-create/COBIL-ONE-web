export interface AiPolicy {
  id: string;
  company_id: string;
  version_no: number;
  opted_in: boolean;
  save_prompt: boolean;
  allowed_purposes: string[];
  allowed_models: string[];
  training_allowed: false;
  interaction_retention_days: number;
  valid_from: Date | string;
  valid_to: Date | string | null;
}

export interface AiInteraction {
  id: string;
  company_id: string;
  policy_id: string;
  purpose: string;
  model: string;
  prompt_ciphertext?: Buffer | null;
  response_ciphertext?: Buffer | null;
  redaction_summary: Record<string, unknown>;
  status: 'RECEIVED' | 'REDACTED' | 'SENT' | 'COMPLETED' | 'FAILED';
  occurred_at: Date | string;
}

export interface ExecuteAiInput {
  purpose: string;
  model: string;
  prompt: string;
  system_instructions?: string;
  context_params?: Record<string, unknown>;
}

export interface ExecuteAiOutput {
  interaction_id: string;
  model: string;
  content: string;
  status: 'COMPLETED' | 'FAILED';
  usage: {
    input_tokens: number;
    output_tokens: number;
    cost_krw: number;
  };
}

export interface RedactionSummary {
  rrn_count: number;
  account_count: number;
  card_count: number;
  phone_count: number;
  email_count: number;
}

export interface RedactionResult {
  sanitizedPrompt: string;
  redactionSummary: RedactionSummary;
  hasProhibitedPii: boolean;
}

export interface AiUsageSummary {
  total_requests: number;
  total_input_tokens: string;
  total_output_tokens: string;
  total_cost_krw: string;
  by_model: Record<
    string,
    {
      requests: number;
      input_tokens: string;
      output_tokens: string;
      cost_krw: string;
    }
  >;
}
