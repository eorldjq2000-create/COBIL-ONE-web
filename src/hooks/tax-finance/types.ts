export interface TaxInvoice {
  id: string;
  date: string;
  type: string;
  client: string;
  supply_amount: number;
  tax_amount: number;
  status: string;
  app_no: string;
}

export interface CardTransaction {
  id: string;
  card_no: string;
  approved_at: string;
  merchant_name: string;
  amount: number;
  deductibleStatus?: 'DEDUCTIBLE' | 'NON_DEDUCTIBLE';
  categoryRecommendation?: string;
}
