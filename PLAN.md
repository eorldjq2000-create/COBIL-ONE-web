---
intent: "PGR129-TRADEFIX: 무역 서류 업로드와 신용장 수정이 항상 400 이다. ① src/components/trade/useTradeUpload.ts:85~91 이 범용 PATCH 에 {file_object_id, status:'UPLOADED'} 를 보내는데, 범용 PATCH 는 updateSchema + row_version strict(src/app/api/v2/r/[resource]/[id]/route.ts:101~105)이고 trade-documents 스키마(src/server/resources/domains/sales_purchase_trade.ts:24~31)에 status 가 없으며 row_version 도 없다. 파일 연결은 등록 응답(docRes.row_version)으로 PATCH 하고, 상태는 전이 경로(DRAFT→UPLOADED, 같은 파일 :42~46)로 바꾼다. 읽기(추출) 요청(:116)은 row_version 을 1 로 고정해 보내는데 PATCH·전이가 각각 row_version 을 1 올리므로(src/server/resources/sql.ts:109·:119) 전이 응답의 row_version 을 숫자로 바꿔 보낸다(추출 스키마 src/server/trade/w4/schemas.ts:4 는 z.number). ② 신용장 목록 변환(src/components/trade/lcRequests.ts:64)은 옛 API 의 rev 만 읽고 없으면 1 로 둔다 — v2 목록 행의 row_version 을 rev 로 읽는다. 수정 PATCH(src/components/trade/useLcRegistry.ts:79)는 row_version 을 보내지 않으므로 editing.rev 를 row_version 으로 싣는다"
risk: medium
base: 96327a52
owns:
  - src/components/trade/useTradeUpload.ts
  - src/components/trade/lcRequests.ts
  - src/components/trade/useLcRegistry.ts
  - src/components/trade/__tests__/trade_row_version.ui.test.tsx
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all 96327a52). 파일 완료(src/server/files/completeService.ts:61~85)는 file_object·file_upload_session·연결 표만 고치고 trade_document 행은 건드리지 않으므로 등록 응답의 row_version 이 PATCH 때 그대로 유효하다. v2Fetch(src/lib/v2/client.ts:27~34)는 쓰기 요청에 Idempotency-Key 를 자동으로 붙인다. row_version 열은 bigint 라 응답에서 문자열로 올 수 있어 추출 본문은 Number() 로 바꾼다. useTradeUpload 를 쓰는 곳은 src/app/[lang]/orders/trade-docs/page.tsx:10·29 하나이고 resume(id)(page.tsx:44)는 목록 row_version 을 받지 않는다 — 재개 뒤 읽기는 이 계약에서 옛 값 1 을 유지한다(사장님 결정 목록). parseLcRow 를 단언하는 시험은 src/components/trade/lcRequests.test.ts:49(rev:2 픽스처, rev 가 있으면 그대로)이고 src/components/trade/lcForm.logic.test.ts:81 은 buildLcPatch 만 본다. buildLcPatch(src/components/trade/lcForm.logic.ts:97~110)는 lc_number 를 넣지 않으므로 lc_no 는 수정 본문에 들어가지 않는다. 신용장 화면의 은행·항구·메모 등은 v2 스키마(sales_purchase_trade.ts:55~62)에 없어 저장되지 않는다(사장님 결정 목록, 이 계약 밖)"
tests_checked:
  - "src/components/trade/lcRequests.test.ts, src/components/trade/lcForm.logic.test.ts, src/components/trade/tradeUpload.logic.test.ts 는 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts src/components/trade/__tests__/trade_row_version.ui.test.tsx && npx vitest run src/components/trade/lcRequests.test.ts src/components/trade/lcForm.logic.test.ts src/components/trade/tradeUpload.logic.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 1
open:
  - none
---

# PGR129-TRADEFIX — 무역 서류 업로드 전이·읽기 row_version, 신용장 수정 row_version

이 계약의 커밋 명령: `git commit -m "PGR129-TRADEFIX: 무역 서류 업로드를 파일 연결 PATCH(row_version)와 DRAFT→UPLOADED 전이로 나누고 읽기 요청에 실제 row_version, 신용장 목록 row_version 을 rev 로 읽어 수정 PATCH 에 실음"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일 `src/components/trade/__tests__/trade_row_version.ui.test.tsx` 를 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 그 뒤 `npx vitest run -c vitest.ui.config.mts src/components/trade/__tests__/trade_row_version.ui.test.tsx` 를 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언(expected/received)을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 4개 중 3개 실패('rev 가 있으면' 시험은 지금도 통과).

```tsx
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/v2/client', () => ({ v2Fetch: vi.fn() }));
vi.mock('../tradeUpload.logic', () => ({ sha256Hex: vi.fn(async () => 'ab'.repeat(32)) }));

import { v2Fetch } from '@/lib/v2/client';
import { useTradeUpload } from '../useTradeUpload';
import { parseLcRow } from '../lcRequests';

const file = { name: 'bl.pdf', type: 'application/pdf', size: 3, arrayBuffer: async () => new ArrayBuffer(3) } as unknown as File;

function mockServer() {
  vi.mocked(v2Fetch).mockImplementation(async (url: string) => {
    if (url === '/api/v2/r/trade-documents') return { id: 'td-1', row_version: '1' };
    if (url === '/api/v2/files/upload-intent') return { file_id: 'f-1', upload_url: '/api/v2/files/upload' };
    if (url === '/api/v2/r/trade-documents/td-1/transition') return { id: 'td-1', row_version: '3' };
    if (url === '/api/v2/r/trade-documents/td-1') return { id: 'td-1', row_version: '2' };
    return {};
  });
}

afterEach(() => {
  vi.mocked(v2Fetch).mockReset();
});

describe('PGR129 무역 서류·신용장 row_version', () => {
  it('업로드는 파일 연결 PATCH 에 등록 row_version 을 싣고 상태는 DRAFT→UPLOADED 전이로 바꾼다', async () => {
    mockServer();
    const { result } = renderHook(() => useTradeUpload({ access: { sw: true, w: true, v: true }, onChanged: vi.fn() }));
    let ok = false;
    await act(async () => { ok = await result.current.upload({ docType: 'BL', files: [file], lcId: null }); });
    expect(ok).toBe(true);
    const calls = vi.mocked(v2Fetch).mock.calls as unknown as [string, { method: string; body?: string }][];
    const patch = calls.find(([u, i]) => u === '/api/v2/r/trade-documents/td-1' && i.method === 'PATCH');
    expect(patch && JSON.parse(patch[1].body as string)).toEqual({ file_object_id: 'f-1', row_version: '1' });
    const trans = calls.find(([u]) => u === '/api/v2/r/trade-documents/td-1/transition');
    expect(trans && trans[1].method).toBe('POST');
    expect(trans && JSON.parse(trans[1].body as string)).toEqual({ from: 'DRAFT', to: 'UPLOADED' });
    expect(calls.findIndex(([u]) => u.endsWith('/transition'))).toBeGreaterThan(calls.indexOf(patch as never));
  });

  it('업로드 뒤 읽기 요청은 전이 응답의 row_version 을 숫자로 보낸다', async () => {
    mockServer();
    const { result } = renderHook(() => useTradeUpload({ access: { sw: true, w: true, v: true }, onChanged: vi.fn() }));
    await act(async () => { await result.current.upload({ docType: 'BL', files: [file], lcId: null }); });
    await act(async () => { await result.current.startRead(); });
    const calls = vi.mocked(v2Fetch).mock.calls as unknown as [string, { method: string; body?: string }][];
    const extract = calls.find(([u]) => u === '/api/v2/trade/documents/td-1/extract');
    expect(extract && JSON.parse(extract[1].body as string).row_version).toBe(3);
  });

  it('신용장 목록 행은 rev 가 없으면 row_version 을 rev 로 읽는다', () => {
    expect(parseLcRow({ id: 'lc-1', lc_no: 'M12AB', row_version: '5', amount: '10', currency_code: 'USD' })?.rev).toBe(5);
  });

  it('신용장 목록 행은 rev 가 있으면 그대로 쓴다', () => {
    expect(parseLcRow({ id: 'lc-1', lc_no: 'M12AB', rev: 2, row_version: '5' })?.rev).toBe(2);
  });
});
```

### §2 고칠 줄 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base 96327a52 기준이다. 각 항목은 "파일:줄 의 찾을 줄 → 바꿀 줄" 이다.

1. src/components/trade/useTradeUpload.ts:11 `  const [docId, setDocId] = useState<string | null>(null);` 줄 바로 아래에 `  const [rowVersion, setRowVersion] = useState<number | string | null>(null);` 한 줄을 넣는다.
2. src/components/trade/useTradeUpload.ts:25 `    setDocId(null);` 줄 바로 아래에 `    setRowVersion(null);` 한 줄을 넣는다.
3. src/components/trade/useTradeUpload.ts:85~91 의 일곱 줄(:85 `      await v2Fetch(`/api/v2/r/trade-documents/${encodeURIComponent(createdId)}`, {` 부터 :91 `      });` 까지)을 아래 네 줄로 바꾼다:
```
      const docUrl = `/api/v2/r/trade-documents/${encodeURIComponent(createdId)}`;
      await v2Fetch(docUrl, { method: 'PATCH', body: JSON.stringify({ file_object_id: intentRes.file_id, row_version: docRes.row_version }) });
      const uploaded = await v2Fetch<{ row_version: number | string }>(`${docUrl}/transition`, { method: 'POST', body: JSON.stringify({ from: 'DRAFT', to: 'UPLOADED' }) });
      setRowVersion(uploaded.row_version);
```
4. src/components/trade/useTradeUpload.ts:116 `          row_version: 1,` → `          row_version: rowVersion === null ? 1 : Number(rowVersion), // PGR129: 재개(resume) 경로는 목록 row_version 을 아직 받지 않아 옛 값 1 을 유지`
5. src/components/trade/useTradeUpload.ts:133 `  }, [docId, onChanged]);` → `  }, [docId, rowVersion, onChanged]);`
6. src/components/trade/lcRequests.ts:64 의 `rev: typeof raw.rev === 'number' ? raw.rev : 1,` 부분만 `rev: typeof raw.rev === 'number' ? raw.rev : (typeof raw.row_version === 'number' || (typeof raw.row_version === 'string' && /^[1-9]\d{0,14}$/.test(raw.row_version)) ? Number(raw.row_version) : 1),` 로 바꾼다(같은 줄의 `id: raw.id,` 와 `lc_number: lcNo,` 는 그대로).
7. src/components/trade/useLcRegistry.ts:79 `          body: JSON.stringify(Object.keys(v2Patch).length > 0 ? v2Patch : patch),` → `          body: JSON.stringify(Object.keys(v2Patch).length > 0 ? { ...v2Patch, row_version: editing.rev } : patch),`

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/components/trade/useTradeUpload.ts src/components/trade/lcRequests.ts src/components/trade/useLcRegistry.ts src/components/trade/__tests__/trade_row_version.ui.test.tsx`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 파일의 통과 수(4/4 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 파일, §2 의 항목 1~7, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험 밖에서 기대값·단언(toBe·toEqual·toContain·toMatchObject)을 고치거나 지우거나 skip 하지 마라. src/components/trade/lcRequests.test.ts:1, src/components/trade/lcForm.logic.test.ts:1, src/components/trade/tradeUpload.logic.test.ts:1 수정 금지. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- 파일 연결 PATCH 본문에 status 키를 넣지 마라. 전이 본문의 from 은 'DRAFT' 고정이다(등록 직후 상태, sales_purchase_trade.ts:42).
- src/components/trade/lcForm.logic.ts:97~110 buildLcPatch 수정 금지. useLcRegistry.ts:71~76 의 v2Patch 키 매핑 줄과 등록(POST) 본문(:84~95) 수정 금지.
- 서버 파일(src/server/resources/domains/sales_purchase_trade.ts:1, src/server/trade/w4/schemas.ts:1, src/app/api/v2/r/[resource]/[id]/route.ts:1) 수정 금지. src/app/[lang]/orders/trade-docs/page.tsx:1 수정 금지.
- 마이그레이션 추가 금지. --no-verify 금지. owns 밖 파일 수정 금지.
