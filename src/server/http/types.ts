import { PoolClient } from 'pg';
import { z } from 'zod';
import { AuthUser } from '../auth/types';

export interface BeforeTxContext<TInput = any> {
  req: Request;
  authUser: AuthUser;
  companyId: string;
  branchId?: string | null;
  memberId: string;
  input: TInput;
  params: Record<string, string>;
  idempotencyKey?: string | null;
}

export interface RouteContext<TInput = any> extends BeforeTxContext<TInput> {
  client: PoolClient;
  user_id: string;
  pre?: unknown;
}

export interface RouteDefinition<TInput = any, TOutput = any> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  action?: string;
  resourceType?: string;
  schema?: z.ZodType<TInput>;
  readOnly?: boolean;
  successStatus?: number;
  idempotencyStoreBody?: boolean;
  beforeTx?: (ctx: BeforeTxContext<TInput>) => Promise<unknown>;
  handler: (ctx: RouteContext<TInput>) => Promise<TOutput>;
}
