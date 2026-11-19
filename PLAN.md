---
intent: "PGR130-HOLDTARGET: 두 등록이 항상 400 이다. ① LOT 보류 등록(src/components/qms/useQmsDashboard.ts:114)이 placed_at 을 날짜만('YYYY-MM-DD') 보내는데 quality-holds 스키마는 시각대 포함 datetime 만 받는다(src/server/resources/domains/quality_finance_claims.ts:8 timestamp). ② 영업 목표 저장(src/components/sales/SalesTargetCard.tsx:79~85)이 스키마에 없는 period 키와 숫자 금액을 보내는데 sales-targets 는 target_year·target_period 필수, target_amount_krw 는 숫자 문자열(src/server/resources/domains/sales_purchase_sales.ts:21~31, groupware_service_fields.ts:12 krw)이고 createSchema 는 strict 다. 또 같은 달 목표를 다시 저장하면 새 행이 쌓여 요약 합계(src/server/sales/summary.ts:45~50)가 부풀므로, 같은 연·월 행이 있으면 그 행을 row_version 으로 PATCH 하고 없을 때만 POST 한다"
risk: medium
base: 6704e439
owns:
  - src/components/qms/useQmsDashboard.ts
  - src/components/sales/SalesTargetCard.tsx
  - src/components/sales/__tests__/sales_target_save.ui.test.tsx
  - src/components/qms/__tests__/qms_hold_create.ui.test.tsx
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all 6704e439). SalesTargetCard 를 렌더하는 곳은 src/components/sales/SalesClientWrapper.tsx 하나이고 이 카드를 보는 시험은 없다. sales-targets 의 filters 는 target_year·target_period(sales_purchase_sales.ts:40)라 v2List(src/lib/v2/client.ts:123~132)의 filters 로 찾을 수 있다. 수정 불가 키는 target_year·target_period·member_id·org_unit_id(같은 파일 :31)라 PATCH 본문은 target_amount_krw·row_version 만 보낸다. 표의 유일 제약 unique(company_id, target_year, target_period, member_id, org_unit_id)(db/migrations/0001_init.sql:404)은 member_id·org_unit_id 가 null 이면 중복을 막지 못한다. SalesTargetCard.tsx 는 194줄이라 바꾸는 블록은 줄 수를 늘리지 않는다(line-guard 200줄). useQmsDashboard 를 보는 시험은 src/components/qms/__tests__/qms_hold_release.ui.test.tsx(해제만)이고 수정 없이 통과해야 한다. 요약이 연도 구분 없이 모든 목표를 더하는 문제(summary.ts:45~50)는 이 계약 밖이다(사장님 결정 목록)"
tests_checked:
  - "src/components/qms/__tests__/qms_hold_release.ui.test.tsx 는 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts src/components/sales/__tests__/sales_target_save.ui.test.tsx src/components/qms/__tests__/qms_hold_create.ui.test.tsx src/components/qms/__tests__/qms_hold_release.ui.test.tsx && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 2
prior_failure:
  - "1차(PGR130-HOLDTARGET-1)는 §2 소스 변경 세 곳을 계약대로 했으나, 클로드가 준 시험 원문 qms_hold_create.ui.test.tsx:21 이 useQmsDashboard() 를 인자 없이 불러 tsc TS2554(Expected 1 arguments)로 verify 가 실패했다. 이번 계약은 그 줄을 기존 시험(qms_hold_release.ui.test.tsx:44)과 같이 useQmsDashboard({ onSpecSaved: vi.fn() }) 로 바꿨다. 작업 트리에 1차 변경(소스 2파일·새 시험 2파일·REPORT.md)이 남아 있다 — 소스 2파일과 sales_target_save.ui.test.tsx 는 맞으니 되돌리지 말고 그대로 둔다. qms_hold_create.ui.test.tsx 는 §1 새 원문으로 통째로 덮어쓴다. REPORT.md 는 새로 쓴다. verify 는 포그라운드로 한 번 돌리고 끝날 때까지 기다린다(1차는 백그라운드 대기로 끝나 커밋이 없었다)"
open:
  - none
---

# PGR130-HOLDTARGET — LOT 보류 등록 시각 형식, 영업 목표 저장 스키마·같은 달 갱신

이 계약의 커밋 명령: `git commit -m "PGR130-HOLDTARGET: LOT 보류 등록 placed_at 을 시각 포함으로, 영업 목표 저장을 target_year·target_period·문자열 금액으로 바꾸고 같은 달 행은 row_version PATCH 로 갱신"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일 두 개를 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 그 뒤 `npx vitest run -c vitest.ui.config.mts src/components/sales/__tests__/sales_target_save.ui.test.tsx src/components/qms/__tests__/qms_hold_create.ui.test.tsx` 를 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언(expected/received)을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 3개 모두 실패.

`src/components/sales/__tests__/sales_target_save.ui.test.tsx`:
```tsx
// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k, formatCurrency: (n: number) => String(n) }) }));
vi.mock('@/lib/v2/client', () => ({
  v2Fetch: vi.fn(async () => ({ targets: { target: '0', achieved: '0', rate: 0 } })),
  v2List: vi.fn(async () => ({ rows: [], total: 0 })),
  v2Mutate: vi.fn(async () => ({})),
}));

import { v2List, v2Mutate } from '@/lib/v2/client';
import SalesTargetCard from '../SalesTargetCard';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-20T03:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.mocked(v2Mutate).mockClear();
  vi.mocked(v2List).mockClear();
});

async function save(value: string) {
  render(<SalesTargetCard role="master" />);
  fireEvent.click(await screen.findByRole('button', { name: '목표 설정' }));
  fireEvent.change(screen.getByPlaceholderText('목표 금액 입력 (원)'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(v2Mutate).toHaveBeenCalledTimes(1));
}

describe('PGR130 영업 목표 저장', () => {
  it('같은 달 목표가 없으면 target_year·target_period·문자열 금액으로 등록한다', async () => {
    await save('5000000');
    expect(v2List).toHaveBeenCalledWith('sales-targets', { limit: 1, filters: { target_year: 2026, target_period: '2026-11' } });
    const [url, init] = vi.mocked(v2Mutate).mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe('/api/v2/r/sales-targets');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ target_year: 2026, target_period: '2026-11', target_amount_krw: '5000000' });
  });

  it('같은 달 목표가 있으면 그 행을 row_version 으로 PATCH 한다', async () => {
    vi.mocked(v2List).mockResolvedValueOnce({ rows: [{ id: 'st-1', row_version: '4' }], total: 1 } as never);
    await save('7000000');
    const [url, init] = vi.mocked(v2Mutate).mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe('/api/v2/r/sales-targets/st-1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ target_amount_krw: '7000000', row_version: '4' });
  });
});
```

`src/components/qms/__tests__/qms_hold_create.ui.test.tsx`:
```tsx
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/v2/client', () => ({ v2Mutate: vi.fn(async () => ({})) }));
vi.mock('../useQmsData', () => ({
  useQmsData: () => ({ inspections: [], ncrs: [], holds: [], loading: false, error: null, holdsError: false, fetchQmsData: vi.fn() }),
}));

import { v2Mutate } from '@/lib/v2/client';
import { useQmsDashboard } from '../useQmsDashboard';

afterEach(() => {
  vi.mocked(v2Mutate).mockClear();
});

describe('PGR130 LOT 보류 등록', () => {
  it('보류 등록 placed_at 은 시각대가 붙은 ISO 시각이다', async () => {
    const { result } = renderHook(() => useQmsDashboard({ onSpecSaved: vi.fn() }));
    act(() => { result.current.setHoldForm({ lot_id: 'lot-1', hold_qty: 1, reason: '불량' }); });
    await act(async () => { await result.current.handleHoldLot({ preventDefault: () => {} } as never); });
    const [url, init] = vi.mocked(v2Mutate).mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe('/api/v2/r/quality-holds');
    const body = JSON.parse(init.body);
    expect(body.lot_id).toBe('lot-1');
    expect(body.placed_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
  });
});
```

### §2 고칠 줄 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base 6704e439 기준이다. 각 항목은 "파일:줄 의 찾을 줄 → 바꿀 줄" 이다.

1. src/components/qms/useQmsDashboard.ts:114 `          placed_at: new Date().toISOString().slice(0, 10),` → `          placed_at: new Date().toISOString(),`
2. src/components/sales/SalesTargetCard.tsx:7 `import { v2Fetch, v2Mutate } from '@/lib/v2/client';` → `import { v2Fetch, v2List, v2Mutate } from '@/lib/v2/client';`
3. src/components/sales/SalesTargetCard.tsx:79~85 의 일곱 줄(:79 `      await v2Mutate('/api/v2/r/sales-targets', {` 부터 :85 `      });` 까지)을 아래 일곱 줄로 바꾼다:
```
      const period = data?.month || new Date().toISOString().slice(0, 7);
      const found = await v2List<{ id: string; row_version: number | string }>('sales-targets', { limit: 1, filters: { target_year: Number(period.slice(0, 4)), target_period: period } });
      const row = found.rows?.[0];
      await v2Mutate(row ? `/api/v2/r/sales-targets/${row.id}` : '/api/v2/r/sales-targets', {
        method: row ? 'PATCH' : 'POST',
        body: JSON.stringify(row ? { target_amount_krw: trimmed, row_version: row.row_version } : { target_year: Number(period.slice(0, 4)), target_period: period, target_amount_krw: trimmed }),
      });
```
   (`trimmed` 는 같은 함수 :66 에서 이미 만든 숫자 문자열이다. :71 의 `const num` 줄과 :72~75 범위 검사는 그대로 둔다.)

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/components/qms/useQmsDashboard.ts src/components/sales/SalesTargetCard.tsx src/components/sales/__tests__/sales_target_save.ui.test.tsx src/components/qms/__tests__/qms_hold_create.ui.test.tsx`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 두 파일의 통과 수(3/3 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 두 파일, §2 의 항목 1~3, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험 밖에서 기대값·단언(toBe·toEqual·toMatch)을 고치거나 지우거나 skip 하지 마라. src/components/qms/__tests__/qms_hold_release.ui.test.tsx:1 수정 금지. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- row_version 을 1 로 하드코딩하거나 `?? 1`·`|| 1` 기본값을 넣지 마라. PATCH 본문에 target_year·target_period 를 넣지 마라(수정 불가 키).
- useQmsDashboard.ts:141~153 handleDisposition 수정 금지(화면에서 부르지 않는 경로). useQmsDashboard.ts:125~139 handleReleaseHold 수정 금지.
- 서버 파일(src/server/resources/domains/sales_purchase_sales.ts:1, src/server/resources/domains/quality_finance_claims.ts:1, src/server/sales/summary.ts:1) 수정 금지. src/components/sales/SalesClientWrapper.tsx:1 수정 금지.
- 마이그레이션 추가 금지. --no-verify 금지. owns 밖 파일 수정 금지.
