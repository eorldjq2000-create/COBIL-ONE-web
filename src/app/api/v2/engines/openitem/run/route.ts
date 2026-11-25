import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';
import { runSchema } from '@/server/engines/openitem/schema';
import { runOpenitem } from '@/server/engines/openitem/run';

const execute = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'open_item',
  schema: runSchema,
  handler: runOpenitem,
});

export async function POST(req: Request) {
  const headers = new Headers(req.headers);
  const key = headers.get('idempotency-key');
  if (key) {
    // 공통 캐시가 회사 단위이므로 다른 지점의 승인 응답을 재사용하지 않게 한다.
    const scope = ['openitem', headers.get('x-branch-id')?.toLowerCase() ?? null, key];
    headers.set('idempotency-key', `openitem:${crypto.createHash('sha256').update(JSON.stringify(scope)).digest('hex')}`);
  }
  const bodyText = await req.text();
  return execute(new Request(req.url, { method: req.method, headers, body: bodyText }));
}
