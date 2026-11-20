---
intent: "PGR150-JBULK2: 전표 일괄 확정을 새 빌드에서 쓸 수 있게 v2 라우트 POST /api/v2/journal-entries/bulk-confirm 를 만들고 화면을 옮긴다. 지금 버튼은 옛 /api/finance/journal/status 를 불러 새 빌드(Supabase 토큰)에서 401 이다. 서버는 기존 단건 확정 confirmJournal 을 건마다 SAVEPOINT 로 감싸 반복하고 건별 결과를 돌려준다"
risk: medium
bundle: "전표 화면 v2 전환 2조각 — 일괄 확정 서버 라우트와 그 화면·순수 로직은 응답 모양을 같이 바꾸므로 한 계약"
owns:
  - src/server/finance/w4/bulkConfirm.ts
  - src/app/api/v2/journal-entries/bulk-confirm/route.ts
  - tests/pg/pgr150_journal_bulk_confirm.test.ts
  - src/app/[lang]/finance/journal-entries/components/journalBulk.logic.ts
  - src/app/[lang]/finance/journal-entries/components/journalBulk.logic.test.ts
  - src/app/[lang]/finance/journal-entries/components/JournalBulkConfirmButton.tsx
  - src/app/[lang]/finance/journal-entries/components/types.ts
  - src/locales/ko.json
  - src/locales/en.json
  - src/locales/ja.json
  - src/locales/zh.json
  - REPORT_PGR150-JBULK2.md
owns_source: "클로드 확인(64785dbc, 11-20 21:00). 단건 확정 src/app/api/v2/journal-entries/[id]/confirm/route.ts:4-6 = financeRoute(action approve, resourceType journal_entry, confirmSchema, successStatus 200) → src/server/finance/w4/confirm.ts:18 confirmJournal(ctx,id,rowVersion): :19 lockFinancePeriods(LOCK TABLE SHARE, period.ts:7-10, 같은 트랜잭션 반복 가능) → readJournal FOR UPDATE → permission → DRAFT 아니면 JOURNAL_ALREADY_POSTED → row_version 다르면 STALE_VERSION → assertOpenDate(PERIOD_CLOSED) → INVALID_LINE_SCOPE → validateLines(INVALID_JOURNAL 400) → assertApproval(APPROVAL_REQUIRED) → UPDATE POSTED. reject 는 schema.ts:60 HttpError(status,code) 를 던진다(errors.ts:1). 한 요청 = 한 트랜잭션(withRequest.ts:14-21), ctx.client 하나. 저장소 SAVEPOINT 선례 src/server/import/runJob.ts:47-61. 목록 GET /api/v2/journal-entries 항목에 row_version 문자열이 있다(read.ts headerColumns row_version::text) — 화면 entries 는 그 항목 원본(useJournalEntries.ts → JournalEntriesContent.tsx:28·91·156). 차대 지연 제약 트리거(0001_init.sql:4102-4110)는 커밋 때 돌지만 confirmJournal 이 UPDATE 전에 validateLines 로 먼저 거부한다. journalBulk.logic.ts 를 import 하는 파일은 JournalBulkConfirmButton.tsx:9 와 그 시험뿐(grep). 라우트 등록 게이트 src/server/modules/routeModuleMap.test.ts 는 v2 route.ts 를 모두 읽고 journal-entries 첫 구간을 모듈 F 로 해석한다(routeModuleMap.ts:35). apiFetch 는 Idempotency-Key 를 자동으로 붙이지 않는다(useJournalApi.ts:101 이 직접 붙임). PG 시험 헬퍼 tests/pg/fixtures/w4_f_env.ts:16 request(env,method,path,body,key), 시드 w4_f_seed.ts:3 journalBody·:14 savedJournal, 마감 방식 w4_f_period.test.ts:51"
tests_checked:
  - "journalBulk.logic.test.ts — chunkIds 3건 그대로, bulkConfirm 6건 중 3건(불일치 재시도·재시도 409·마감월 409 중단)은 옛 응답 모양(updated·unbalanced_ids·ACCOUNTING_MONTH_LOCKED)에 묶여 있어 §3 의 새 시험으로 바꾼다. 나머지 3건은 이름 그대로 새 응답 모양으로 목만 바꾼다"
  - "옛 라우트 시험 src/app/api/finance/journal/status/route*.test.ts 는 건드리지 않는다(옛 라우트 그대로 둠)"
  - "routeModuleMap.test.ts — 새 route.ts 하나가 늘어도 통과해야 한다(verify 에 넣음)"
  - "i18n 게이트(scripts/check_i18n.js) — push 21(11-20) 에서 src/hooks/finance/journal/useJournalApi.ts:22 t('전표를 불러오지 못했습니다.') 키가 ko.json 에 없어 거부됐다(나머지 21 게이트 통과). §6 으로 네 번역 파일에 키를 넣고 verify 에 npm run check-i18n 을 넣음"
verify: npx vitest run "src/app/[lang]/finance/journal-entries/components/journalBulk.logic.test.ts" src/server/modules/routeModuleMap.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr150_journal_bulk_confirm.test.ts tests/pg/w4_f_journal_atomicity.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run check-i18n && npm run lint
attempt: 1
open:
  - none
---

# PGR150-JBULK2 — 전표 일괄 확정 v2

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 tests/pg/pgr150_journal_bulk_confirm.test.ts

```ts
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../src/app/api/v2/journal-entries/route';
import { POST as bulk } from '../../src/app/api/v2/journal-entries/bulk-confirm/route';
import { createFinanceEnv, destroyFinanceEnv, request, type FinanceEnv } from './fixtures/w4_f_env';
import { journalBody, savedJournal } from './fixtures/w4_f_seed';

describe('PGR150 journal bulk confirm', () => {
  let env: FinanceEnv;
  beforeAll(async () => { env = await createFinanceEnv(); });
  afterAll(async () => { await destroyFinanceEnv(env); });
  const draft = async () => {
    const res = await POST(request(env, 'POST', 'journal-entries', journalBody(env)));
    expect(res.status).toBe(201);
    return res.json();
  };
  const send = (items: unknown, key?: string) =>
    bulk(request(env, 'POST', 'journal-entries/bulk-confirm', { items }, key));

  it('3건 중 1건 버전이 낡으면 2건만 확정하고 낡은 1건은 STALE_VERSION 으로 남긴다', async () => {
    const [a, b, c] = [await draft(), await draft(), await draft()];
    const res = await send([
      { id: a.id, row_version: a.row_version },
      { id: b.id, row_version: b.row_version },
      { id: c.id, row_version: '999' },
    ]);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ posted: [a.id, b.id], failed: [{ id: c.id, code: 'STALE_VERSION' }] });
    expect((await savedJournal(env, a.id)).status).toBe('POSTED');
    expect((await savedJournal(env, b.id)).status).toBe('POSTED');
    expect((await savedJournal(env, c.id)).status).toBe('DRAFT');
  });

  it('이미 확정된 전표는 JOURNAL_ALREADY_POSTED 로 돌려주고 나머지는 확정한다', async () => {
    const [a, b] = [await draft(), await draft()];
    expect((await send([{ id: a.id, row_version: a.row_version }])).status).toBe(200);
    const res = await send([
      { id: a.id, row_version: a.row_version },
      { id: b.id, row_version: b.row_version },
    ]);
    expect(await res.json()).toEqual({ posted: [b.id], failed: [{ id: a.id, code: 'JOURNAL_ALREADY_POSTED' }] });
    expect((await savedJournal(env, b.id)).status).toBe('POSTED');
  });

  it('마감된 달이면 모든 건이 PERIOD_CLOSED 이고 전표는 DRAFT 그대로다', async () => {
    const [a, b] = [await draft(), await draft()];
    const sql = 'UPDATE app.accounting_period SET status=$1 WHERE company_id=$2';
    await env.admin.query(sql, ['CLOSED', env.seed.companyAId]);
    try {
      const res = await send([
        { id: a.id, row_version: a.row_version },
        { id: b.id, row_version: b.row_version },
      ]);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ posted: [], failed: [
        { id: a.id, code: 'PERIOD_CLOSED' }, { id: b.id, code: 'PERIOD_CLOSED' }] });
      expect((await savedJournal(env, a.id)).status).toBe('DRAFT');
      expect((await savedJournal(env, b.id)).status).toBe('DRAFT');
    } finally {
      await env.admin.query(sql, ['OPEN', env.seed.companyAId]);
    }
  });

  it('빈 items·101건·중복 id·모르는 키는 400 이다', async () => {
    const id = crypto.randomUUID();
    expect((await send([])).status).toBe(400);
    expect((await send(Array.from({ length: 101 }, () => ({ id: crypto.randomUUID(), row_version: '1' })))).status).toBe(400);
    expect((await send([{ id, row_version: '1' }, { id, row_version: '1' }])).status).toBe(400);
    expect((await send([{ id, row_version: '1', status: 'POSTED' }])).status).toBe(400);
  });

  it('같은 Idempotency-Key 재요청은 저장된 응답을 그대로 돌려주고 두 번 확정하지 않는다', async () => {
    const a = await draft();
    const key = crypto.randomUUID();
    const items = [{ id: a.id, row_version: a.row_version }];
    const first = await send(items, key);
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody).toEqual({ posted: [a.id], failed: [] });
    const again = await send(items, key);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(firstBody);
  });
});
```

### §2 서버 — 새 파일 두 개

src/server/finance/w4/bulkConfirm.ts (아래 그대로):

```ts
import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { confirmJournal } from './confirm';
import { lockFinancePeriods } from './period';
import { uuid, version, type FinanceContext } from './schema';

export const bulkConfirmSchema = z.object({
  items: z.array(z.object({ id: uuid, row_version: version }).strict()).min(1).max(100)
    .refine(items => new Set(items.map(item => item.id)).size === items.length, 'DUPLICATE_ID'),
}).strict();

export type BulkConfirmInput = z.infer<typeof bulkConfirmSchema>;

/** 건마다 SAVEPOINT: 한 건의 HttpError 는 그 건만 되돌리고 결과에 남긴다. pg 오류는 요청 전체를 되돌린다. */
export async function bulkConfirmJournals(ctx: FinanceContext, input: BulkConfirmInput) {
  await lockFinancePeriods(ctx.client);
  const posted: string[] = [];
  const failed: { id: string; code: string }[] = [];
  for (const item of input.items) {
    await ctx.client.query('SAVEPOINT journal_bulk_item');
    try {
      await confirmJournal(ctx, item.id, item.row_version);
      await ctx.client.query('RELEASE SAVEPOINT journal_bulk_item');
      posted.push(item.id);
    } catch (error) {
      await ctx.client.query('ROLLBACK TO SAVEPOINT journal_bulk_item');
      await ctx.client.query('RELEASE SAVEPOINT journal_bulk_item');
      if (!(error instanceof HttpError)) throw error;
      failed.push({ id: item.id, code: error.code });
    }
  }
  return { posted, failed };
}
```

src/app/api/v2/journal-entries/bulk-confirm/route.ts (아래 그대로 — `as any` 는 같은 폴더 위 route.ts:13·22 와 같은 이유, financeRoute 인자 타입에 module 이 없다):

```ts
import { financeRoute } from '@/server/finance/w4/schema';
import { bulkConfirmJournals, bulkConfirmSchema } from '@/server/finance/w4/bulkConfirm';

export const POST = financeRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'journal_entry',
  module: 'F',
  schema: bulkConfirmSchema,
  successStatus: 200,
  handler: (ctx: any) => bulkConfirmJournals(ctx, ctx.input),
} as any);
```

### §3 순수 로직 — journalBulk.logic.ts 와 시험

journalBulk.logic.ts: 파일 첫 주석을 `/** JBULK1·PGR150 — 승인 대기 전표 일괄 확정 순수 로직(v2 /api/v2/journal-entries/bulk-confirm) */` 로 바꾸고, `chunkIds` 함수(:5-17)는 그대로 둔다. 그 아래(`export interface BulkConfirmResult` 부터 파일 끝까지)를 다음으로 바꾼다:

```ts
export interface BulkConfirmItem { id: string; row_version: string }
export interface BulkConfirmFailure { id: string; code: string }

export interface BulkConfirmResult {
  posted: number;
  skipped: number;
  unbalanced: string[];
  failed: BulkConfirmFailure[];
  stoppedReason: string | null;
}

export type PostChunkFn = (items: BulkConfirmItem[]) => Promise<{ status: number; body: any }>;

export const BULK_FAILURE_LABELS: Record<string, string> = {
  PERIOD_CLOSED: '마감된 달',
  STALE_VERSION: '다른 사용자가 먼저 수정',
  APPROVAL_REQUIRED: '결재 필요',
  FORBIDDEN: '권한 없음',
  NOT_FOUND: '전표 없음',
  INVALID_LINE_SCOPE: '지점·통화가 맞지 않는 줄',
};

export function describeFailures(failed: BulkConfirmFailure[]): string {
  const counts = new Map<string, number>();
  for (const f of failed) counts.set(f.code, (counts.get(f.code) ?? 0) + 1);
  return [...counts].map(([code, n]) => `${BULK_FAILURE_LABELS[code] ?? code} ${n}건`).join(', ');
}

function errorMessage(body: any): string {
  const message = body?.error?.message;
  return typeof message === 'string' && message ? message : '일괄 확정 중 오류';
}

export async function bulkConfirm(items: BulkConfirmItem[], post: PostChunkFn): Promise<BulkConfirmResult> {
  const result: BulkConfirmResult = { posted: 0, skipped: 0, unbalanced: [], failed: [], stoppedReason: null };
  const byId = new Map(items.map(item => [item.id, item]));
  for (const chunk of chunkIds(items.map(item => item.id), 100)) {
    const res = await post(chunk.map(id => byId.get(id) as BulkConfirmItem));
    if (res.status !== 200) {
      result.stoppedReason = errorMessage(res.body);
      break;
    }
    result.posted += Array.isArray(res.body?.posted) ? res.body.posted.length : 0;
    const failures: any[] = Array.isArray(res.body?.failed) ? res.body.failed : [];
    for (const f of failures) {
      if (f?.code === 'JOURNAL_ALREADY_POSTED') result.skipped += 1;
      else if (f?.code === 'INVALID_JOURNAL') result.unbalanced.push(String(f.id));
      else result.failed.push({ id: String(f?.id), code: String(f?.code) });
    }
  }
  return result;
}
```

journalBulk.logic.test.ts: :2 import 를 `import { chunkIds, bulkConfirm, describeFailures } from './journalBulk.logic';` 로. `describe('chunkIds'` 블록(시험 3건)은 그대로 둔다. `describe('bulkConfirm'` 블록 전체를 아래로 바꾸고, 그 뒤에 describeFailures 블록을 붙인다:

```ts
const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `id-${i}`, row_version: '1' }));

describe('bulkConfirm', () => {
  it('모두 200 성공 시 posted 및 skipped 합계를 정확히 계산한다', async () => {
    const mockPost = vi.fn().mockImplementation(async (chunk: { id: string }[]) => ({
      status: 200,
      body: {
        posted: chunk.slice(0, chunk.length - 5).map(i => i.id),
        failed: chunk.slice(chunk.length - 5).map(i => ({ id: i.id, code: 'JOURNAL_ALREADY_POSTED' })),
      },
    }));
    const result = await bulkConfirm(items(250), mockPost);
    expect(mockPost).toHaveBeenCalledTimes(3);
    expect(result.posted).toBe(235);
    expect(result.skipped).toBe(15);
    expect(result.unbalanced).toEqual([]);
    expect(result.failed).toEqual([]);
    expect(result.stoppedReason).toBeNull();
  });

  it('차대 불일치 2건은 unbalanced 로 모으고 같은 묶음을 다시 보내지 않는다', async () => {
    const mockPost = vi.fn().mockResolvedValueOnce({
      status: 200,
      body: { posted: ['id-0', 'id-2'], failed: [
        { id: 'id-1', code: 'INVALID_JOURNAL' }, { id: 'id-3', code: 'INVALID_JOURNAL' }] },
    });
    const result = await bulkConfirm(items(4), mockPost);
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(result.posted).toBe(2);
    expect(result.unbalanced).toEqual(['id-1', 'id-3']);
    expect(result.stoppedReason).toBeNull();
  });

  it('409 응답이면 중단하고 stoppedReason 에 서버 error.message 를 쓴다', async () => {
    const mockPost = vi.fn().mockResolvedValueOnce({
      status: 409,
      body: { error: { code: 'CONFLICT', message: '같은 요청이 처리 중입니다' } },
    });
    const result = await bulkConfirm(items(150), mockPost);
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(result.posted).toBe(0);
    expect(result.stoppedReason).toBe('같은 요청이 처리 중입니다');
  });

  it('마감된 달 전표는 failed 에 PERIOD_CLOSED 로 남고 다음 묶음은 계속 보낸다', async () => {
    const mockPost = vi.fn()
      .mockImplementationOnce(async (chunk: { id: string }[]) => ({
        status: 200, body: { posted: [], failed: chunk.map(i => ({ id: i.id, code: 'PERIOD_CLOSED' })) },
      }))
      .mockImplementationOnce(async (chunk: { id: string }[]) => ({
        status: 200, body: { posted: chunk.map(i => i.id), failed: [] },
      }));
    const result = await bulkConfirm(items(150), mockPost);
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(result.posted).toBe(50);
    expect(result.failed).toHaveLength(100);
    expect(result.failed[0]).toEqual({ id: 'id-0', code: 'PERIOD_CLOSED' });
    expect(result.stoppedReason).toBeNull();
  });

  it('500 오류 시 즉시 중단하고 stoppedReason 설정', async () => {
    const mockPost = vi.fn().mockResolvedValueOnce({
      status: 500,
      body: { error: { code: 'INTERNAL_ERROR', message: '서버 내부 오류가 발생했습니다.' } },
    });
    const result = await bulkConfirm(items(2), mockPost);
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(result.posted).toBe(0);
    expect(result.stoppedReason).toBe('서버 내부 오류가 발생했습니다.');
  });

  it('빈 배열 전달 시 post 호출 0회', async () => {
    const mockPost = vi.fn();
    const result = await bulkConfirm([], mockPost);
    expect(mockPost).toHaveBeenCalledTimes(0);
    expect(result.posted).toBe(0);
    expect(result.skipped).toBe(0);
    expect(result.unbalanced).toEqual([]);
    expect(result.failed).toEqual([]);
    expect(result.stoppedReason).toBeNull();
  });

  it('post 에 보내는 묶음은 id 와 row_version 을 함께 담고 중복 id 는 한 번만 보낸다', async () => {
    const mockPost = vi.fn().mockResolvedValue({ status: 200, body: { posted: ['a', 'b'], failed: [] } });
    await bulkConfirm([{ id: 'a', row_version: '1' }, { id: 'b', row_version: '2' }, { id: 'a', row_version: '1' }], mockPost);
    expect(mockPost.mock.calls[0][0]).toEqual([{ id: 'a', row_version: '1' }, { id: 'b', row_version: '2' }]);
  });
});

describe('describeFailures', () => {
  it('실패 코드별 건수를 한국어로 적고 모르는 코드는 코드 그대로 적는다', () => {
    expect(describeFailures([
      { id: 'x', code: 'PERIOD_CLOSED' }, { id: 'y', code: 'PERIOD_CLOSED' }, { id: 'z', code: 'WEIRD' },
    ])).toBe('마감된 달 2건, WEIRD 1건');
  });
});
```

### §4 화면

types.ts: `interface JournalEntry` 의 `status?:` 줄 다음 줄에 `  row_version?: string` 을 넣는다.

JournalBulkConfirmButton.tsx:
- :9 를 `import { bulkConfirm, describeFailures } from './journalBulk.logic';` 로.
- :12 를 `  entries: { id: string; status?: string; row_version?: string }[];` 로.
- :33-35 `pendingEntries` 필터를 `(e) => (e.status === 'DRAFT' || e.status === 'PENDING') && typeof e.row_version === 'string'` 로.
- :52 `const ids = pendingEntries.map((e) => e.id);` 를 `const items = pendingEntries.map((e) => ({ id: e.id, row_version: e.row_version as string }));` 로, :53 `bulkConfirm(ids,` 를 `bulkConfirm(items,` 로.
- :54-58 apiFetch 호출을 다음으로 바꾼다:

```ts
        const res = await apiFetch('/api/v2/journal-entries/bulk-confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({ items: chunk }),
        });
```
- `summaryParts` 배열을 만든 뒤, `if (result.unbalanced.length > 0)` 블록 다음 줄에 넣는다:

```ts
      if (result.failed.length > 0) {
        summaryParts.push(`확정 못 함 ${result.failed.length}건(${describeFailures(result.failed)})`);
      }
```
- 그 밖의 줄(권한 확인·확인 창 문구·onDone·버튼 모양)은 그대로 둔다.

### §6 번역 키 누락 1건(push 21 거부 원인)

네 파일 각각에서 `"전표가 확정되었습니다.":` 로 시작하는 줄(ko.json:5388·en.json:5400·ja.json:5374·zh.json:5372) 바로 다음 줄에 한 줄을 넣는다(들여쓰기 두 칸, 끝에 쉼표):

- ko.json: `  "전표를 불러오지 못했습니다.": "전표를 불러오지 못했습니다.",`
- en.json: `  "전표를 불러오지 못했습니다.": "Failed to load the journal entry.",`
- ja.json: `  "전표를 불러오지 못했습니다.": "伝票を読み込めませんでした。",`
- zh.json: `  "전표를 불러오지 못했습니다.": "无法加载凭证。",`

- 이 네 줄 말고 번역 파일의 다른 줄은 건드리지 않는다. 파일은 UTF-8(BOM 없이)로 저장하고, 셸 리다이렉트로 쓰지 말고 편집 도구로 넣는다(한글이 ?? 로 깨진 전례). 넣은 뒤 `npm run check-i18n` 이 "0 corrupted question-mark entries" 넷과 RATCHET EXCEEDED 0건이어야 한다.
- scripts/harness/baseline.json 의 maxMissingI18nKeys 를 올리는 쉬운 길 금지.

### §5 확인·보고·커밋

- verify 를 포그라운드로 돌린다(PG 시험은 WSL Postgres 가 떠 있어야 한다 — 이미 떠 있다).
- REPORT_PGR150-JBULK2.md 에: 바뀐 파일과 줄 수(wc -l), verify 각 명령의 마지막 요약 줄, 바꾼 시험 3건의 옛 이름 → 새 이름 표.
- 아래 커밋을 한 번 한다(REPORT 포함, PLAN.md 제외):

git commit -m "feat(finance): PGR150 전표 일괄 확정 v2 라우트 — 건별 SAVEPOINT, 화면 이전"

## 허용

- §1~§4 의 파일 생성·수정, §6 의 번역 파일 네 줄 추가, §3 에 적은 시험 3건 교체(옛 이름 '불일치 2건 섞인 묶음: 2건 빼고 재시도 1회 실행 후 posted 반영 및 unbalanced 2건 수집' · '재시도도 409면 그 묶음 중단하고 stoppedReason에 서버 error 설정' · '마감월 409 시 이후 묶음 post 0회 호출하고 중단' → §3 의 새 이름 셋), §5 의 커밋 한 번.

## 금지

- 옛 라우트 src/app/api/finance/journal/status/route.ts:1 와 그 시험(route.test.ts·route.lock.test.ts·route.reject.test.ts) 수정·삭제 금지.
- src/server/finance/w4/confirm.ts:18 confirmJournal 수정 금지 — 반복은 bulkConfirm.ts 에서만.
- bulkConfirm.ts 의 catch 에서 HttpError 가 아닌 오류를 삼키지 마라(§2 그대로 다시 던진다). 건별 결과를 위해 pg 오류까지 failed 에 넣는 쉬운 길 금지.
- chunkIds 시험 3건(journalBulk.logic.test.ts:5·14·20)의 단언 변경 금지.
- 시험 시간 제한 변경·it.skip·단언 완화 금지.
- PLAN.md:1 수정 금지, owns 밖 수정 금지.
