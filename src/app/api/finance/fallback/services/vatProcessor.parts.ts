import { parseTaxInvoiceExcelRow } from '@/lib/excelParser';

export interface PreparedRow {
  parsed: NonNullable<ReturnType<typeof parseTaxInvoiceExcelRow>>;
  journalData?: any;
  journalDocId?: string;
  invoiceDocId: string;
  journalSkippedReason?: string;
}
