import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { resolveRouteModules, IMPORT_TARGET_MODULES } from './routeModuleMap';
import { assertModuleEnabled } from './checkModule';

export async function assertRouteModules(
  client: PoolClient,
  companyId: string,
  args: { declared?: string; req: Request; input: unknown }
): Promise<void> {
  const pathname = new URL(args.req.url).pathname;
  const r = resolveRouteModules({
    declared: args.declared,
    pathname,
    input: args.input,
  });

  if (r.kind === 'unmapped') {
    const targetType = (args.input as any)?.target_type;
    if (
      pathname === '/api/v2/imports' &&
      typeof targetType === 'string' &&
      !(targetType in IMPORT_TARGET_MODULES)
    ) {
      throw new HttpError(400, 'INVALID_TARGET_TYPE', '지원하지 않는 대상입니다');
    }
    throw new HttpError(403, 'MODULE_UNMAPPED', '모듈 대응표에 없는 경로입니다');
  }

  let ids: string[];

  if (r.kind === 'import_job') {
    const res = await client.query<{ target_type: string }>(
      `SELECT target_type FROM app.import_job WHERE id = $1 AND company_id = $2`,
      [r.jobId, companyId]
    );
    if (res.rows.length === 0) {
      ids = ['C'];
    } else {
      const targetType = res.rows[0].target_type;
      const mod = IMPORT_TARGET_MODULES[targetType];
      if (!mod) {
        throw new HttpError(403, 'MODULE_UNMAPPED', '모듈 대응표에 없는 경로입니다');
      }
      ids = [mod];
    }
  } else {
    ids = r.ids;
  }

  for (const id of ids) {
    await assertModuleEnabled(client, companyId, id, args.req.method);
  }
}
