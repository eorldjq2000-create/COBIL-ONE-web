---
intent: "PGR147-JRNL1: 재무 전표 화면 v2 전환 1조각. ① 전표 확정·역분개가 row_version 을 '1' 로 고정해 보낸다(src/hooks/finance/journal/useJournalApi.ts:87, :132). 서버는 문자열 비교로 버전을 검사하므로(src/server/finance/w4/confirm.ts:24) 한 번이라도 수정된 전표는 확정·역분개가 항상 409 STALE_VERSION 이다. 서버의 현재 row_version 을 읽어 보내게 고친다. ② 전표 입력·총계정원장·엑셀 올리기 3곳이 옛 /api/finance/initial-data(Firebase 토큰만 받아 새 빌드에서 401)를 부른다. v2 목록(accounts·parties·projects)을 읽어 옛 응답 모양으로 바꾸는 도우미 하나로 옮긴다"
risk: medium
base: 489977ad
bundle: "전표 화면 v2 전환 1조각 — 확정·역분개 버전 버그와 초기 데이터 전환은 같은 화면 묶음이라 한 계약"
owns:
  - src/hooks/finance/journal/useJournalApi.ts
  - src/hooks/finance/journal/useJournalApi.rowVersion.test.ts
  - src/lib/finance/journalInitialData.ts
  - src/lib/finance/journalInitialData.test.ts
  - src/hooks/useJournalEntryForm.ts
  - src/components/finance/ledger/useGeneralLedger.ts
  - src/app/[lang]/finance/journal-entries/components/useJournalExcelUpload.ts
  - REPORT.md
owns_source: "클로드·서브에이전트 확인(489977ad, 11-20). 단건 조회 GET /api/v2/journal-entries/[id] 는 readJournal 을 돌려주고 row_version(문자열)을 담는다(src/app/api/v2/journal-entries/[id]/route.ts:5-6, src/server/finance/w4/read.ts:15-35). confirm 스키마는 {row_version} 하나(src/server/finance/w4/schema.ts:39), reverse 는 {row_version, posting_date, reason}(:40). 확정은 DRAFT 만 받고(confirm.ts:23) 버전이 다르면 STALE_VERSION(:24) 이라 같은 요청이 두 번 와도 두 번 확정되지 않는다. 확정 호출부 JournalEntriesContent.tsx:77·82·87 은 id 만 넘기므로 버전은 훅 안에서 읽는다(화면 호출부는 바꾸지 않는다). useJournalApi 에는 useEffect 가 없다(grep 0). initial-data 를 부르는 곳은 정확히 3곳(grep): src/hooks/useJournalEntryForm.ts:66, src/components/finance/ledger/useGeneralLedger.ts:34, src/app/[lang]/finance/journal-entries/components/useJournalExcelUpload.ts:34. 옛 응답은 {accounts(활성, code 정렬), clients{id,client_name}, projects{id,project_name}}(src/app/api/finance/initial-data/route.ts:99-117). v2List 는 src/lib/v2/client.ts:123, 결과 {rows,limit,offset}(:20), limit 상한 200. accounts 자원 listColumns·filters·initialStatus ACTIVE 는 src/server/resources/domains/quality_finance_accounts.ts:87-97, parties 는 legal_name(src/server/resources/domains/master.ts:12), projects 는 name(src/server/resources/domains/master2_project.ts:42). 기존 시험 src/hooks/__tests__/fu1LedgerJournal.test.ts:110 은 총계정원장 v2 호출만 단언하고 initial-data 를 단언하지 않는다(grep). 일괄 확정(JournalBulkConfirmButton.tsx:54)과 반려(useJournalApi.ts:85 /status)는 v2 짝이 없어 다음 계약(서버 일괄 라우트)으로 미룬다"
tests_checked:
  - "src/hooks/__tests__/fu1LedgerJournal.test.ts 는 useJournalApi·useGeneralLedger 를 쓰지만 confirm·reverse·initial-data 를 단언하지 않는다. 흉내 fetch 가 initial-data 에 400 을 돌려줘 기본 계정표로 떨어지는 흐름이라, v2List 가 실패해도 같은 catch 로 간다. src/app/api/finance/initial-data/route*.test.ts 는 옛 라우트를 지우지 않으므로 그대로"
verify: npx vitest run src/hooks/finance/journal/useJournalApi.rowVersion.test.ts src/lib/finance/journalInitialData.test.ts && npx vitest run src/hooks/__tests__/fu1LedgerJournal.test.ts src/hooks/finance/useJournalEntries.v2.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR147-JRNL1 — 전표 확정·역분개 버전 + 초기 데이터 v2

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 `src/hooks/finance/journal/useJournalApi.rowVersion.test.ts`

```ts
// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useJournalApi } from './useJournalApi';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (s: string) => s }) }));
vi.mock('sonner', () => ({ toast: { loading: vi.fn(), dismiss: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/logger', () => ({ reportError: vi.fn() }));

const ID = 'j0000000-0000-4000-8000-000000000001';
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

// PGR147: 확정·역분개는 서버의 현재 row_version 을 읽어 보낸다('1' 고정이면 수정된 전표는 409 STALE_VERSION).
describe('PGR147 전표 확정·역분개는 서버 row_version 을 보낸다', () => {
  let apiFetch: ReturnType<typeof vi.fn>;
  beforeEach(() => { apiFetch = vi.fn(); });
  const hook = () => renderHook(() => useJournalApi({ company_code: 'C1', apiFetch })).result;

  it('1. 확정은 단건 조회의 row_version(3)을 confirm 본문에 넣는다', async () => {
    apiFetch
      .mockResolvedValueOnce(json({ id: ID, row_version: '3', status: 'DRAFT' }))
      .mockResolvedValueOnce(json({ id: ID, row_version: '4', status: 'POSTED' }));
    const r = hook();
    let ok = false;
    await act(async () => { ok = await r.current.handleStatusChange(ID, 'POSTED'); });
    expect(ok).toBe(true);
    expect(apiFetch.mock.calls[0][0]).toBe(`/api/v2/journal-entries/${ID}`);
    expect(apiFetch.mock.calls[1][0]).toBe(`/api/v2/journal-entries/${ID}/confirm`);
    expect(JSON.parse(apiFetch.mock.calls[1][1].body)).toEqual({ row_version: '3' });
  });

  it('2. 역분개도 단건 조회의 row_version(5)을 보낸다', async () => {
    apiFetch
      .mockResolvedValueOnce(json({ id: ID, row_version: '5', status: 'POSTED' }))
      .mockResolvedValueOnce(json({ id: 'r1', status: 'POSTED' }));
    const r = hook();
    let ok = false;
    await act(async () => { ok = await r.current.handleReverse(ID, '오류 정정'); });
    expect(ok).toBe(true);
    expect(apiFetch.mock.calls[1][0]).toBe(`/api/v2/journal-entries/${ID}/reverse`);
    const body = JSON.parse(apiFetch.mock.calls[1][1].body);
    expect(body.row_version).toBe('5');
    expect(body.reason).toBe('오류 정정');
  });

  it('3. 단건 조회가 실패하면 false 이고 confirm 을 부르지 않는다', async () => {
    apiFetch.mockResolvedValueOnce(json({ error: { code: 'NOT_FOUND', message: 'x' } }, 404));
    const r = hook();
    let ok = true;
    await act(async () => { ok = await r.current.handleStatusChange(ID, 'POSTED'); });
    expect(ok).toBe(false);
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });
});
```

### §2 실패하는 시험 먼저 — 새 파일 `src/lib/finance/journalInitialData.test.ts`

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { v2List } = vi.hoisted(() => ({ v2List: vi.fn() }));
vi.mock('@/lib/v2/client', () => ({ v2List }));

import { loadJournalInitialData } from './journalInitialData';

// PGR147: 옛 /api/finance/initial-data 대신 v2 목록 3개를 읽어 옛 응답 모양으로 바꾼다.
describe('PGR147 전표 초기 데이터 v2', () => {
  beforeEach(() => { v2List.mockReset(); });

  it('1. 계정(code 정렬·active)·거래처(client_name)·프로젝트(project_name)를 옛 모양으로 바꾼다', async () => {
    v2List.mockImplementation(async (resource: string) => {
      if (resource === 'accounts') return { rows: [
        { id: 'a2', code: '201', name: '미지급금', status: 'ACTIVE' },
        { id: 'a1', code: '101', name: '현금', status: 'ACTIVE' },
      ], limit: 200, offset: 0 };
      if (resource === 'parties') return { rows: [{ id: 'p1', legal_name: '가나상사' }], limit: 200, offset: 0 };
      return { rows: [{ id: 'r1', name: '본사 공사' }], limit: 200, offset: 0 };
    });
    const data = await loadJournalInitialData();
    expect(data.accounts.map((a) => a.code)).toEqual(['101', '201']);
    expect(data.accounts[0].active).toBe(true);
    expect(data.accounts[0].id).toBe('a1');
    expect(data.clients).toEqual([{ id: 'p1', client_name: '가나상사' }]);
    expect(data.projects).toEqual([{ id: 'r1', project_name: '본사 공사' }]);
    expect(v2List).toHaveBeenCalledWith('accounts', { limit: 200, offset: 0, filters: { status: 'ACTIVE' } });
  });

  it('2. 한 쪽이 200행으로 차면 다음 쪽(offset 200)을 더 읽는다', async () => {
    const full = Array.from({ length: 200 }, (_, i) => ({ id: `a${i}`, code: String(1000 + i), name: 'x', status: 'ACTIVE' }));
    v2List.mockImplementation(async (resource: string, params: { offset: number }) => {
      if (resource === 'accounts') {
        return params.offset === 0
          ? { rows: full, limit: 200, offset: 0 }
          : { rows: [{ id: 'last', code: '9999', name: 'y', status: 'ACTIVE' }], limit: 200, offset: 200 };
      }
      return { rows: [], limit: 200, offset: 0 };
    });
    const data = await loadJournalInitialData();
    expect(data.accounts).toHaveLength(201);
    const offsets = v2List.mock.calls.filter((c) => c[0] === 'accounts').map((c) => c[1].offset);
    expect(offsets).toEqual([0, 200]);
  });

  it('3. 목록 하나가 실패하면 오류를 그대로 던진다(호출부 catch 가 처리)', async () => {
    v2List.mockImplementation(async (resource: string) => {
      if (resource === 'parties') throw new Error('401');
      return { rows: [], limit: 200, offset: 0 };
    });
    await expect(loadJournalInitialData()).rejects.toThrow('401');
  });
});
```
- 이 상태로 verify 의 첫 vitest 를 돌려 두 파일이 실패(함수·파일 없음, '1' 고정)하는지 먼저 본다.

### §3 새 파일 `src/lib/finance/journalInitialData.ts`

```ts
import { v2List } from '@/lib/v2/client';

// PGR147: 옛 /api/finance/initial-data(Firebase 토큰 전용) 대신 v2 목록 3개를 읽어 옛 응답 모양으로 바꾼다.
type Row = Record<string, any>;
const PAGE = 200;
const MAX_ROWS = 2000; // ponytail: 목록당 2000행 상한, 넘는 회사가 생기면 서버 묶음 조회로

async function listAll(resource: string, filters?: Record<string, string>): Promise<Row[]> {
  const out: Row[] = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    const page = await v2List<Row>(resource, { limit: PAGE, offset, ...(filters ? { filters } : {}) });
    out.push(...page.rows);
    if (page.rows.length < PAGE) break;
  }
  return out;
}

export async function loadJournalInitialData() {
  const [accounts, parties, projects] = await Promise.all([
    listAll('accounts', { status: 'ACTIVE' }),
    listAll('parties'),
    listAll('projects'),
  ]);
  return {
    accounts: accounts
      .map((a) => ({ ...a, active: a.status === 'ACTIVE' }))
      .sort((a, b) => String(a.code ?? '').localeCompare(String(b.code ?? ''))),
    clients: parties.map((p) => ({ id: p.id, client_name: p.legal_name })),
    projects: projects.map((p) => ({ id: p.id, project_name: p.name })),
  };
}
```
- §2 시험 1 의 `toHaveBeenCalledWith('accounts', { limit: 200, offset: 0, filters: { status: 'ACTIVE' } })` 와 맞도록 filters 가 없을 때는 키를 넣지 않는다(위 코드 그대로).

### §4 `src/hooks/finance/journal/useJournalApi.ts`

- :17 `  const reverseIdemRef = useRef<{ sig: string; key: string } | null>(null);` 바로 뒤에 넣는다:
```ts
  // PGR147: 확정·역분개는 서버의 현재 row_version 을 읽어 보낸다('1' 고정이면 수정된 전표는 409 STALE_VERSION).
  const readRowVersion = async (id: string): Promise<string> => {
    const res = await apiFetch(`/api/v2/journal-entries/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(t('전표를 불러오지 못했습니다.'));
    const data = await res.json();
    return String(data.row_version);
  };
```
- handleStatusChange 안 :87 `      const body = isConfirm ? { row_version: '1' } : { id, status: newStatus, reason };` → `      const body = isConfirm ? { row_version: await readRowVersion(id) } : { id, status: newStatus, reason };`
- handleReverse 안 `      const body = JSON.stringify({` 바로 위에 한 줄: `      const rowVersion = await readRowVersion(entryId);` 그리고 그 객체의 `        row_version: '1',` → `        row_version: rowVersion,`
- 그 밖의 줄(반려의 /status 분기 :85, 오류 문구, 멱등 키 처리)은 바꾸지 않는다.

### §5 초기 데이터 호출 3곳 — 각 파일 import 끝에 `import { loadJournalInitialData } from '@/lib/finance/journalInitialData';` 한 줄을 더한다

- `src/hooks/useJournalEntryForm.ts` loadInitialData 안 :66-69 의 네 줄
  `      const res = await apiFetch('/api/finance/initial-data')` / `      if (!res.ok) throw new Error('Failed to load initial data')` / 빈 줄 / `      const data = await res.json()`
  → 한 줄 `      const data = await loadJournalInitialData()`. 아래 setAccounts·setClients·setProjects·catch 는 그대로. :15 `const apiFetch = useApiClient()` 는 :98 에서 계속 쓰므로 그대로 둔다.
- `src/components/finance/ledger/useGeneralLedger.ts` loadAccounts 안 :34-38
  `        const res = await fetch('/api/finance/initial-data', {` / `          headers: { 'x-company-id': company_code },` / `        });` / `        if (res.ok && isMounted) {` / `          const data = await res.json();`
  → 두 줄 `        const data = await loadJournalInitialData();` / `        if (isMounted) {`. 그 아래 accounts 필터·정렬·return, catch, DEFAULT_KOREAN_ACCOUNTS 대체는 그대로.
- `src/app/[lang]/finance/journal-entries/components/useJournalExcelUpload.ts` loadKnownCodes 안 :34-36
  `    const res = await fetch('/api/finance/initial-data');` / `    if (res.ok) {` / `      const data = await res.json();`
  → 두 줄 `    const data = await loadJournalInitialData();` / `    if (data) {`. 그 아래 codes 계산·catch·console.error 는 그대로.

### §6 커밋·보고서

git commit -m "PGR147-JRNL1: 전표 확정·역분개가 서버 row_version 을 보내고, 초기 데이터를 v2 목록으로"

- `git add` 는 owns 의 코드·시험 파일 7개만. REPORT.md 에 verify 출력 마지막 40줄. REPORT.md 는 커밋하지 않는다.

## 허용

- §1~§6 의 변경, 커밋 1개, REPORT.md 작성.

## 금지

- 옛 라우트 src/app/api/finance/initial-data/route.ts:1 과 src/app/api/finance/journal/status/route.ts:1 을 바꾸거나 지우지 마라(옛 빌드가 쓴다).
- 반려 분기(useJournalApi.ts:85 의 /status)를 지우거나 다른 경로로 바꾸지 마라(다음 계약에서 서버 라우트를 만든다).
- JournalBulkConfirmButton.tsx:54 와 journalBulk.logic.ts:1 을 바꾸지 마라.
- JournalEntriesContent.tsx:77 등 화면 호출부의 인자를 바꾸지 마라.
- src/hooks/__tests__/fu1LedgerJournal.test.ts:1 과 src/hooks/finance/useJournalEntries.v2.test.ts:1 의 단언을 지우거나 바꾸지 마라. skip·todo·시간 제한 변경 금지.
- `--no-verify` 금지, 백그라운드 실행 금지.
