---
intent: "PGR111-CLOCKPIN: push 3차(11-20)를 막은 coverage 게이트 실패 3건은 시험 픽스처의 고정 날짜가 실제 날짜(11-20)를 지나 생긴 시한폭탄이다. 두 시험 파일에서 시계를 고정하고, 깨진 경계(대상일 당일·60일 창 밖)를 새 시험으로 잠근다. 라우트 코드는 바꾸지 않는다"
risk: low
base: eb0a3a1b
bundle: "push 를 막는 시험 2개 파일만 고치는 단독 수정 — 진행 중인 다른 계약 없음, push 4차 직전에 넣어야 함"
owns:
  - src/app/api/billing/price-notices/[target]/route.test.ts
  - src/app/api/companies/onboarding/route.test.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all eb0a3a1b). 가격 공지 라우트 src/app/api/billing/price-notices/[target]/route.ts:40 은 today=toKstDateString(new Date()) 이고 :45 에서 today 가 target 보다 앞이어야 동의 창이 열린다. 시험 :50 target='2026-11-20' 이라 11-20 부터 AGREE(:108)·DECLINE(:135) 가 409. 온보딩 라우트 src/app/api/companies/onboarding/route.ts:46 nowMs=Date.now(), :62 생성일+60일(ONBOARDING_WINDOW_DAYS, src/lib/onboarding/steps.ts:4) 지나면 OUT_OF_WINDOW. 시험 :40 created_at='2026-09-20' 이라 11-19 부터 :70 visible 이 false. 두 파일만 단독 실행해도 3건 재현. 시계를 10일 앞당긴 전체 단위 시험(2049 파일)에서도 실제 날짜 실패는 이 두 파일뿐"
tests_checked:
  - "고치는 파일 자체가 시험이다. 라우트·steps.ts 는 바꾸지 않으므로 그것을 import 하는 다른 시험(src/lib/onboarding/steps.test.ts 등)은 영향 없음"
verify: npx vitest run src/app/api/companies/onboarding/route.test.ts "src/app/api/billing/price-notices/[target]/route.test.ts" && npx tsc --noEmit -p . && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs
attempt: 1
open:
  - none
---

# PGR111-CLOCKPIN — 시험 시계 고정

이 계약의 커밋 명령: `git commit -m "PGR111-CLOCKPIN: 가격 공지·온보딩 라우트 시험 시계 고정과 경계 시험 추가(고정 날짜 시한폭탄)"`

## 할 일 (순서대로, 글자 그대로)

### §1 src/app/api/billing/price-notices/[target]/route.test.ts

1-1. 1번 줄 `import { describe, it, expect, vi, beforeEach } from 'vitest';` 를 아래로 바꾼다.
```ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
```

1-2. 53~55번 줄의 `beforeEach(() => {` / `vi.clearAllMocks();` / `});` 세 줄(파일에 하나뿐)을 아래로 바꾼다.
```ts
  beforeEach(() => {
    vi.clearAllMocks();
    // 시계 고정: 대상일 10일 전(KST). 고정 날짜 픽스처가 실제 날짜를 지나며 깨지던 결함(11-20 push 3차 coverage)
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-10T00:00:00+09:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });
```

1-3. `  it('AGREE 정상 처리 시 notice status CONSENTED 업데이트', async () => {` 줄 바로 위에 아래 시험을 넣고, 그 뒤에 빈 줄 하나를 둔다.
```ts
  it('대상일 당일(오늘 == target)이면 PENDING 이어도 409 CONSENT_WINDOW_CLOSED 및 쓰기 0건', async () => {
    vi.setSystemTime(new Date('2026-11-20T09:00:00+09:00'));
    mockVerifyUser.mockResolvedValueOnce({ uid: 'u_master', userData: { role: 'master', company_code: 'c1' } });
    mockNoticeGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ status: 'PENDING', sent_on: '2020-01-01', target_charge_on: target }),
    });
    const req = new NextRequest(`http://localhost/api/billing/price-notices/${target}`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'AGREE' }),
    });
    const res = await POST(req, targetParams);
    const json = await res.json();
    expect(res.status).toBe(409);
    expect(json.error).toBe('CONSENT_WINDOW_CLOSED');
    expect(mockNoticeUpdate).not.toHaveBeenCalled();
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
  });
```

### §2 src/app/api/companies/onboarding/route.test.ts

2-1. 1번 줄 `import { beforeEach, describe, expect, it, vi } from 'vitest';` 를 아래로 바꾼다.
```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
```

2-2. 44번 줄 `    mocks.runAllDetectors.mockResolvedValue({});` 와 45번 줄 `  });` 를 아래로 바꾼다(맨 위 describe 의 beforeEach 를 닫는 줄까지).
```ts
    mocks.runAllDetectors.mockResolvedValue({});
    // 시계 고정: 생성일(2026-09-20) 11일 뒤 — 60일 표시 창 안. 실제 날짜가 창을 지나며 깨지던 결함(11-20 push 3차 coverage)
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });
```

2-3. 시험 `it('returns 200 for master and asserts 0 writes', async () => {` 를 닫는 `    });` 줄(지금 73번 줄) 바로 다음, `  });`(GET describe 닫기) 위에 빈 줄 하나와 아래 시험을 넣는다.
```ts
    it('생성 60일이 지나면 OUT_OF_WINDOW 로 숨기고 쓰기 0건', async () => {
      vi.setSystemTime(new Date('2026-11-20T00:00:00Z'));
      mocks.verifyUser.mockResolvedValue({ userData: { company_code: 'COMP-1', role: 'master' } });
      const res = await GET(new NextRequest('http://localhost/api/companies/onboarding'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.visible).toBe(false);
      expect(json.reason).toBe('OUT_OF_WINDOW');
      expect(mocks.update).toHaveBeenCalledTimes(0);
      expect(mocks.set).toHaveBeenCalledTimes(0);
    });
```

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
`git add "src/app/api/billing/price-notices/[target]/route.test.ts" src/app/api/companies/onboarding/route.test.ts`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 verify 출력 마지막 15줄과 두 파일의 시험 수(가격 공지 5→6, 온보딩 9→10)를 적는다.

## 허용
- REPORT.md 작성.
- 위 §1·§2 의 바꿈과 삽입만.

## 금지
- 라우트 코드 수정 금지(src/app/api/billing/price-notices/[target]/route.ts:45, src/app/api/companies/onboarding/route.ts:62 포함). 이 계약은 시험만 고친다.
- 기존 시험·단언 삭제·완화 금지: 가격 공지 route.test.ts:108·:135 의 toBe(200), 온보딩 route.test.ts:70 의 toBe(true) 를 그대로 둔다. 기대값 변경·skip·todo 금지.
- 픽스처 날짜(가격 공지 :50 target, 온보딩 :40·:117·:137 created_at)를 바꿔서 통과시키지 마라 — 시계 고정이 이 계약의 방법이다.
- vi.useFakeTimers 에 toFake: ['Date'] 말고 다른 대상(setTimeout 등)을 넣지 마라(라우트의 await 가 멈춘다).
- --no-verify 금지. owns 밖 파일 수정 금지.
