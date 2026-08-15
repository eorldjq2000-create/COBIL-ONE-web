export interface MarketingConsentUser {
  uid: string;
  user_name: string;
  email: string;
  branch?: string;
  rank?: string;
  marketing_consent: boolean;
  marketing_consent_date?: any;
  joined_at?: any;
}

export type MarketingFilterStatus = "ALL" | "AGREED" | "DISAGREED";
