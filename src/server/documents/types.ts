import type { z } from 'zod';

export interface DocumentDef {
  name: string;
  header: string;
  lineTable: string;
  lineFk: string;
  lineSchema: z.ZodObject<any>;
  lineNoColumn?: string;
  minLines?: number;
  maxLines?: number;
  totals?: Array<{
    headerColumn: string;
    lineExpr: 'sum';
    lineColumn: string;
  }>;
  confirmTo: string;
  editableStatus: string;
}

export type RegisteredDocument = DocumentDef & { minLines: number; maxLines: number };
