import { PoolClient } from 'pg';
import { z } from 'zod';
import { AuthUser } from '../auth/types';

export interface RouteContext<TInput = any> {
  req: Request;
  client: PoolClient;
  authUser: AuthUser;
  companyId: string;
  branchId?: string | null;
  user_id: string;
  memberId: string;
  input: TInput;
  params: Record<string, string>;
  idempotencyKey?: string | null;
}

export interface RouteDefinition<TInput = any, TOutput = any> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  action?: string;
  resourceType?: string;
  schema?: z.ZodType<TInput>;
  readOnly?: boolean;
  successStatus?: number;
  idempotencyStoreBody?: boolean;
  handler: (ctx: RouteContext<TInput>) => Promise<TOutput>;
}
