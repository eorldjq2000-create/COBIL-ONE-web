import type { PoolClient } from 'pg';

export interface FieldDef {
  required: boolean;
  maxLength?: number;
  pattern?: RegExp;
}

export interface ImportTarget {
  type: string;
  table: string;
  fields: Record<string, FieldDef>;
  sourceKeyField: string;
  validateRow?(
    client: PoolClient,
    companyId: string,
    normalized: Record<string, any>,
    raw: Record<string, string>
  ): Promise<string[]>;
  insert(
    client: PoolClient,
    companyId: string,
    memberId: string | null,
    normalized: Record<string, any>
  ): Promise<string>;
  cancel(
    client: PoolClient,
    companyId: string,
    memberId: string | null,
    targetId: string,
    reason: string
  ): Promise<void>;
}
