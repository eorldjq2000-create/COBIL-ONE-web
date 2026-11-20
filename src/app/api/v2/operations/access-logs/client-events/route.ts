import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { checkRateLimit } from '@/lib/rateLimit';
import { SCREEN_IDS, isValidScreenForKind } from '@/lib/audit/accessLogScope';

// PGR146: 클라이언트 개인정보 화면 조회·다운로드 접속기록. 권한 검사 없이 회사의 활성 회원이면 기록한다(본인 행위 기록).
const schema = z.object({
  kind: z.enum(['VIEW', 'DOWNLOAD']),
  screen: z.enum(SCREEN_IDS),
  ids: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)).max(50).default([]),
  count: z.number().int().min(0).max(1_000_000).optional(),
  q: z.string().max(200).optional(),
});

export const POST = defineRoute({
  method: 'POST',
  schema,
  successStatus: 201,
  beforeTx: async (ctx) => {
    const r = await checkRateLimit(`v2-access-beacon:${ctx.authUser.id}`, 120, 600);
    if (!r.success) throw new HttpError(429, 'TOO_MANY_REQUESTS', '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  },
  handler: async (ctx) => {
    const { kind, screen, ids, count, q } = ctx.input;
    if (!isValidScreenForKind(kind, screen)) {
      throw new HttpError(400, 'INVALID_SCREEN_FOR_KIND', '화면 구분이 기록 종류와 맞지 않습니다');
    }
    await ctx.client.query('SELECT app.record_client_access($1, $2, $3, $4, $5)', [kind, screen, ids, count ?? null, q ?? null]);
    return { recorded: true };
  },
});
