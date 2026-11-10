import { z } from 'zod';

export type CompanyExportStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED' | 'EXPIRED';

export interface CompanyExportManifestTable {
  name: string;
  rowCount: number;
  filename: string;
}

export interface CompanyExportManifest {
  exportId: string;
  companyId: string;
  schemaVersion: string;
  generatedAtKst: string;
  status: CompanyExportStatus;
  tables: CompanyExportManifestTable[];
  totalRows: number;
  checksum: string;
  format: 'CSV_ZIP';
  excluded_tables: string[];
}

export interface CompanyExportJobRow {
  id: string;
  company_id: string;
  branch_id?: string | null;
  created_at: string | Date;
  created_by?: string | null;
  updated_at: string | Date;
  requested_by: string;
  status: CompanyExportStatus;
  format: string;
  scope: { tables?: string[] } | string;
  file_object_key?: string | null;
  file_size_bytes?: number | string | null;
  checksum?: string | null;
  manifest?: CompanyExportManifest | string | null;
  expires_at?: string | Date | null;
  downloaded_at?: string | Date | null;
  download_count: number;
  error_message?: string | null;
}

export const CreateCompanyExportSchema = z.object({
  company_id: z.string().uuid().optional(),
  companyId: z.string().uuid().optional(),
  scope: z
    .object({
      tables: z.array(z.string()).optional(),
    })
    .optional(),
  tables: z.array(z.string()).optional(),
});

export type CreateCompanyExportInput = z.infer<typeof CreateCompanyExportSchema>;
