---
intent: "PGR114-PROXYALLOW: 첫 관문 src/proxy.ts:145 는 보호할 화면을 정규식으로 나열(warehouse|finance|hr|sales|scm|settings|production|dashboard|crm)해서 approval·staff·board·ehs·system-notices·orders·billing·mobile 등은 로그인 없이도 화면 껍데기가 열린다. 새 화면이 생기면 조용히 뚫린다(작업목록 A2). 공개 화면만 허용목록으로 두고 나머지는 토큰이 없으면 로그인으로 보낸다"
risk: high
base: a5dd5fba
bundle: "proxy 한 파일 판정 뒤집기와 그 회귀 시험 — 같은 파일을 건드리는 진행 중 계약 없음"
owns:
  - src/proxy.ts
  - src/proxy.allowlist.test.ts
  - src/proxy.driver.test.ts
  - src/proxy.portal.test.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all a5dd5fba). src/proxy.ts 175줄, 보호 판정은 :144~151 한 곳. 공개 화면은 src/app/[lang] 최상위 폴더(ls)를 읽어 골랐다: login·register·register-staff·auth·pending-approval·join-company·forgot-password·verify-email·apply(:9 AUTH_PATHS 와 같음), mfa-recovery(로그인 전 복구, 화면에 useAuth 없음), privacy·terms·refund(약관, useAuth 없음), portal(:78 자체 로그인). support 는 SupportContent.tsx:16 이 appUser 를 써서 내부 화면, maintenance-preview 는 useAuth+redirect 라 내부 화면으로 둔다. 로그인 쿠키는 src/app/api/auth/session/route.ts:110 sameSite lax 라 결제 대행사에서 GET 으로 돌아올 때도 실린다. /driver·/api·/_next 는 :55~72 에서 먼저 빠져나가 영향 없음. 기존 proxy 시험 src/proxy.driver.test.ts:62~100·src/proxy.portal.test.ts:39~125 는 그대로 통과해야 한다"
tests_checked:
  - "src/proxy.driver.test.ts(미인증 /ko/dashboard→/ko/login, / → /ko, /api·_next 통과, /ko/login 200, /ko/mobile→/ko/mobile/dashboard)와 src/proxy.portal.test.ts 7건은 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run src/proxy.allowlist.test.ts src/proxy.driver.test.ts src/proxy.portal.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs
attempt: 1
open:
  - none
---

# PGR114-PROXYALLOW — 공개 화면 허용목록

이 계약의 커밋 명령: `git commit -m "PGR114-PROXYALLOW: proxy 화면 보호를 공개 화면 허용목록으로 뒤집음(나열 밖 화면은 미로그인 시 로그인으로)"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저 — src/proxy.allowlist.test.ts (새 파일)
```ts
import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from './proxy';

function internalJwt(): string {
  const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const p = Buffer.from(JSON.stringify({ sub: 'u-internal' })).toString('base64url');
  return `${h}.${p}.fakeSignature`;
}

const PROTECTED = [
  '/ko/approval', '/ko/staff', '/ko/board/notice', '/ko/ehs', '/ko/system-notices', '/ko/support',
  '/ko/orders/sales-orders', '/ko/mobile/dashboard', '/ko/meetings', '/en/billing', '/ja/service',
  '/ko/maintenance-preview', '/ko/no-such-screen', '/ko/registerx', '/ko/portalx',
];
const PUBLIC = [
  '/ko', '/ko/login', '/ko/register', '/ko/register-staff', '/ko/forgot-password', '/ko/verify-email',
  '/ko/join-company', '/ko/pending-approval', '/ko/apply', '/ko/mfa-recovery', '/ko/privacy',
  '/ko/terms', '/ko/refund', '/ko/portal/login', '/ko/auth/action', '/en/login',
];

describe('proxy 공개 화면 허용목록 (PGR114, 작업목록 A2)', () => {
  it.each(PROTECTED)('미로그인 %s 는 로그인으로 307', async (path) => {
    const res = await proxy(new NextRequest(`http://localhost:3000${path}`));
    expect(res.status).toBe(307);
    // 로그인 화면 언어는 경로가 아니라 쿠키·브라우저 언어·기본 ko 순(getLocale, src/proxy.ts:28) — 기존 동작 그대로
    expect(res.headers.get('location')).toBe('http://localhost:3000/ko/login');
  });

  it.each(PUBLIC)('미로그인 %s 는 로그인으로 보내지 않는다', async (path) => {
    const res = await proxy(new NextRequest(`http://localhost:3000${path}`));
    expect(res.headers.get('location') ?? '').not.toContain('/login');
    expect(res.status).toBe(200);
  });

  it('로그인 쿠키가 있으면 나열에 없던 화면(/ko/approval)도 통과한다', async () => {
    const req = new NextRequest('http://localhost:3000/ko/approval', {
      headers: { cookie: `session=${internalJwt()}` },
    });
    const res = await proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
  });

  it('로케일 없는 보호 화면(/approval)도 미로그인이면 로그인으로 307', async () => {
    const res = await proxy(new NextRequest('http://localhost:3000/approval'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/ko/login');
  });
});
```

### §2 src/proxy.ts

2-1. 9번 줄 `const AUTH_PATHS = [...]` 바로 다음 줄에 넣는다.
```ts
// 토큰 없이 열리는 화면(로케일 뒤 첫 경로 조각). 여기 없는 화면은 미로그인 시 로그인으로 보낸다 — 새 화면이 조용히 열리지 않게(PGR114)
const PUBLIC_SCREEN_SEGMENTS = ['login', 'register', 'register-staff', 'auth', 'pending-approval', 'join-company', 'forgot-password', 'verify-email', 'apply', 'mfa-recovery', 'privacy', 'terms', 'refund', 'portal'];
```

2-2. 지금 144~151번 줄
```ts
  // 4. 어드민 경로 보안 체크 (미인증 접근 시 로그인 페이지로 자동 리다이렉트)
  const isAdminRoute = /^\/(?:ko|en|ja|zh)?\/?(warehouse|finance|hr|sales|scm|settings|production|dashboard|crm)(\/.*)?$/i.test(pathname);

  if (isAdminRoute && !isPortalPath && !token) {
    const locale = getLocale(request);
    url.pathname = `/${locale}/login`;
    return NextResponse.redirect(url);
  }
```
을 아래로 바꾼다.
```ts
  // 4. 화면 보호 — 공개 화면 허용목록 밖은 미인증 시 로그인으로(서명 검증은 API 가 한다, 여기는 화면 껍데기 차단)
  const localeStripped = normalizedPath.replace(/^\/(?:ko|en|ja|zh)(?=\/|$)/, '');
  const firstSegment = localeStripped.split('/')[1] ?? '';
  const isPublicScreen = firstSegment === '' || PUBLIC_SCREEN_SEGMENTS.includes(firstSegment);

  if (!isPublicScreen && !isPortalPath && !token) {
    const locale = getLocale(request);
    url.pathname = `/${locale}/login`;
    return NextResponse.redirect(url);
  }
```

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
`git add src/proxy.ts src/proxy.allowlist.test.ts`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 verify 출력 마지막 20줄과 세 시험 파일의 통과 수를 적는다.

## 허용
- 새 시험 파일 작성, §2 의 두 곳 바꿈, REPORT.md 작성.

## 금지
- src/proxy.driver.test.ts·src/proxy.portal.test.ts 수정 금지(회귀 확인용, owns 에 있어도 바꾸지 않는다). 기존 단언 삭제·완화·skip 금지.
- src/proxy.ts:55~72(driver·api·_next 통과), :78~97(포털 쿠키 처리), :105~142(모바일 안내), :153~168(로케일 라우팅) 수정 금지.
- PUBLIC_SCREEN_SEGMENTS 에 위 목록 말고 다른 화면(support·maintenance-preview·billing·mobile 등)을 넣지 마라. 시험이 실패하면 목록을 늘려 통과시키지 말고 실패 시험 이름을 보고서에 적고 멈춘다.
- src/proxy.ts:171 config.matcher 수정 금지. --no-verify 금지. owns 밖 파일 수정 금지.
