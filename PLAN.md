---
intent: "PGR115-SEOERR: PGR114 로 로그인 없이 열리지 않게 된 공지 게시판(/board/notice)을 sitemap·robots 가 아직 공개 주소로 내놓고 있어 검색엔진에 로그인으로 넘어가는 주소를 알린다. 같은 묶음으로 error.tsx 가 없는 기능 폴더 5곳(작업목록 A4)에 기능 이름이 붙은 오류 화면을 넣고, 공통 오류 화면이 운영에서도 error.stack(내부 파일 경로)을 보여주던 것을 개발 환경에서만 보이게 한다"
risk: medium
base: 7c96c2c0
bundle: "sitemap·robots 2줄 보정과 A4 오류 화면, 오류 상세 노출 정리를 한 계약으로 묶음(소형 묶음 규칙)"
owns:
  - src/app/sitemap.ts
  - src/app/robots.ts
  - src/app/sitemapRobots.test.ts
  - src/app/[lang]/ehs/error.tsx
  - src/app/[lang]/service/error.tsx
  - src/app/[lang]/portal/error.tsx
  - src/app/[lang]/system-notices/error.tsx
  - src/app/[lang]/(dashboard)/error.tsx
  - src/components/common/SegmentErrorFallback.tsx
  - src/components/common/__tests__/segmentErrors.ui.test.tsx
  - src/locales/ko.json
  - src/locales/en.json
  - src/locales/ja.json
  - src/locales/zh.json
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all 7c96c2c0). src/app/sitemap.ts:15-16 과 src/app/robots.ts:8 이 /board/notice 를 공개로 둔다. 공지 화면 src/app/[lang]/board/notice/useNotices.ts:12 는 회사 범위(scope.context)로 board-posts 를 읽는 내부 화면이라 로그인 없이는 빈 껍데기다. error.tsx 는 src/app/[lang] 아래 ehs·service·portal·system-notices·(dashboard) 에 없고(ls), 선례는 src/app/[lang]/board/error.tsx(SegmentErrorFallback + t 제목). SegmentErrorFallback.tsx:29-38 의 details 가 error.stack 을 그대로 그린다. 이 컴포넌트를 원문 검사하는 시험은 없다(git grep 0). 번역 키는 각 로케일의 '고객지원 페이지 오류 발생' 줄(ko 8857·en 9044·ja 9061·zh 8890) 바로 다음에 넣는다. 번역 검사 scripts/check_i18n.js 는 ko.json 키를 기준으로 본다. sitemap·robots 를 읽는 시험은 없다(git grep board/notice 0)"
tests_checked:
  - "src/app/[lang]/board/notice/__tests__/notice.ui.test.tsx 는 sitemap·robots 와 무관하고 수정하지 않는다"
  - "SegmentErrorFallback 을 쓰는 기존 error.tsx 17곳은 props 가 그대로라 영향 없다(tsc 로 확인)"
verify: npx tsc --noEmit -p . && npx vitest run src/app/sitemapRobots.test.ts && npx vitest run -c vitest.ui.config.mts src/components/common/__tests__/segmentErrors.ui.test.tsx && npm run check-i18n && node -e "const k={'환경·안전 페이지 오류 발생':{en:'Environment & safety page error occurred',ja:'環境・安全ページでエラーが発生しました',zh:'环境与安全页面出现错误'},'AS·서비스 페이지 오류 발생':{en:'A/S & service page error occurred',ja:'A/S・サービスページでエラーが発生しました',zh:'售后服务页面出现错误'},'시스템 공지 페이지 오류 발생':{en:'System notice page error occurred',ja:'システム告知ページでエラーが発生しました',zh:'系统公告页面出现错误'},'거래처 포털 페이지 오류 발생':{en:'Partner portal page error occurred',ja:'取引先ポータルページでエラーが発生しました',zh:'客户门户页面出现错误'},'분석·매뉴얼 페이지 오류 발생':{en:'Analytics & manual page error occurred',ja:'分析・マニュアルページでエラーが発生しました',zh:'分析与手册页面出现错误'}};const fs=require('fs');const d={};for(const l of ['ko','en','ja','zh'])d[l]=JSON.parse(fs.readFileSync('src/locales/'+l+'.json','utf8'));for(const [key,v] of Object.entries(k)){if(d.ko[key]!==key)throw new Error('ko '+key);for(const l of ['en','ja','zh'])if(d[l][key]!==v[l])throw new Error(l+' '+key);}console.log('locale keys ok')" && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/lint-flat.mjs
attempt: 1
open:
  - none
---

# PGR115-SEOERR — 사이트맵 보정·기능별 오류 화면·오류 상세 숨김

이 계약의 커밋 명령: `git commit -m "PGR115-SEOERR: 사이트맵·robots 에서 내부 공지 화면 제외, 기능 폴더 5곳 오류 화면 추가, 운영에서 오류 스택 숨김"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저

1-1. 새 파일 src/app/sitemapRobots.test.ts
```ts
import { describe, it, expect } from 'vitest';
import sitemap from './sitemap';
import robots from './robots';

describe('sitemap·robots 는 로그인 없이 열리는 화면만 알린다 (PGR115)', () => {
  it('sitemap 에 내부 공지 화면(/board/notice)이 없다', () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls.some((u) => u.includes('/board/notice'))).toBe(false);
    expect(urls.some((u) => u.endsWith('/ko/login'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/ko/terms'))).toBe(true);
    expect(urls).toHaveLength(9);
  });

  it('robots allow 에 /board/notice 가 없고 공개 화면은 남는다', () => {
    const rules = robots().rules;
    const rule = Array.isArray(rules) ? rules[0] : rules;
    const allow = ([] as string[]).concat(rule.allow ?? []);
    expect(allow).not.toContain('/board/notice');
    expect(allow).toEqual(['/', '/login', '/register', '/terms', '/privacy']);
  });
});
```

1-2. 새 파일 src/components/common/__tests__/segmentErrors.ui.test.tsx
```tsx
// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

import { SegmentErrorFallback } from '@/components/common/SegmentErrorFallback';
import EhsError from '@/app/[lang]/ehs/error';
import ServiceError from '@/app/[lang]/service/error';
import PortalError from '@/app/[lang]/portal/error';
import SystemNoticesError from '@/app/[lang]/system-notices/error';
import DashboardGroupError from '@/app/[lang]/(dashboard)/error';

function boom(): Error {
  const e = new Error('화면 오류');
  e.stack = 'Error: 화면 오류\n    at secret (C:/internal/path.ts:1:1)';
  return e;
}

describe('기능별 오류 화면과 오류 상세 노출 (PGR115)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each([
    ['ehs', EhsError, '환경·안전 페이지 오류 발생'],
    ['service', ServiceError, 'AS·서비스 페이지 오류 발생'],
    ['portal', PortalError, '거래처 포털 페이지 오류 발생'],
    ['system-notices', SystemNoticesError, '시스템 공지 페이지 오류 발생'],
    ['(dashboard)', DashboardGroupError, '분석·매뉴얼 페이지 오류 발생'],
  ])('%s 오류 화면은 기능 이름 제목과 다시 시도 버튼을 보여준다', (_name, Comp, title) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reset = vi.fn();
    render(<Comp error={boom()} reset={reset} />);
    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    screen.getByRole('button', { name: '다시 시도' }).click();
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('운영(production)에서는 오류 상세(스택)를 그리지 않는다', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('NODE_ENV', 'production');
    const { container } = render(<SegmentErrorFallback error={boom()} reset={() => {}} />);
    expect(screen.queryByText('오류 상세 보기')).toBeNull();
    expect(container.textContent ?? '').not.toContain('C:/internal/path.ts');
  });

  it('개발 환경에서는 오류 상세(스택)를 그대로 보여준다', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('NODE_ENV', 'development');
    const { container } = render(<SegmentErrorFallback error={boom()} reset={() => {}} />);
    expect(screen.getByText('오류 상세 보기')).toBeTruthy();
    expect(container.textContent ?? '').toContain('C:/internal/path.ts');
  });
});
```

### §2 src/app/sitemap.ts
15·16번 줄 `    '/ko/board/notice',` 와 `    '/en/board/notice',` 두 줄을 지운다. 다른 줄은 그대로.

### §3 src/app/robots.ts
8번 줄
```ts
        allow: ['/', '/login', '/register', '/terms', '/privacy', '/board/notice'],
```
을 아래로 바꾼다.
```ts
        allow: ['/', '/login', '/register', '/terms', '/privacy'],
```

### §4 오류 화면 5개 (새 파일, src/app/[lang]/board/error.tsx 와 같은 모양)
각 파일 내용은 아래 틀에서 `<제목>` 자리의 문자열만 다르다.
```tsx
"use client";

import { SegmentErrorFallback } from "@/components/common/SegmentErrorFallback";
import { useLanguage } from "@/contexts/LanguageContext";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLanguage();
  return <SegmentErrorFallback error={error} reset={reset} title={t("<제목>")} />;
}
```
- src/app/[lang]/ehs/error.tsx — `환경·안전 페이지 오류 발생`
- src/app/[lang]/service/error.tsx — `AS·서비스 페이지 오류 발생`
- src/app/[lang]/portal/error.tsx — `거래처 포털 페이지 오류 발생`
- src/app/[lang]/system-notices/error.tsx — `시스템 공지 페이지 오류 발생`
- src/app/[lang]/(dashboard)/error.tsx — `분석·매뉴얼 페이지 오류 발생`

### §5 src/components/common/SegmentErrorFallback.tsx
29번 줄 `        {error.stack && (` 를 아래로 바꾼다(닫는 `)}` 줄은 그대로).
```tsx
        {process.env.NODE_ENV !== "production" && error.stack && (
```

### §6 번역 키 (4개 파일, 파일 편집 도구로만)
각 파일에서 `"고객지원 페이지 오류 발생"` 줄(ko 8857·en 9044·ja 9061·zh 8890) 바로 다음 줄에 아래 5줄을 넣는다. 각 줄 끝은 쉼표.
- ko.json: 키와 값이 같다.
```
  "환경·안전 페이지 오류 발생": "환경·안전 페이지 오류 발생",
  "AS·서비스 페이지 오류 발생": "AS·서비스 페이지 오류 발생",
  "시스템 공지 페이지 오류 발생": "시스템 공지 페이지 오류 발생",
  "거래처 포털 페이지 오류 발생": "거래처 포털 페이지 오류 발생",
  "분석·매뉴얼 페이지 오류 발생": "분석·매뉴얼 페이지 오류 발생",
```
- en.json
```
  "환경·안전 페이지 오류 발생": "Environment & safety page error occurred",
  "AS·서비스 페이지 오류 발생": "A/S & service page error occurred",
  "시스템 공지 페이지 오류 발생": "System notice page error occurred",
  "거래처 포털 페이지 오류 발생": "Partner portal page error occurred",
  "분석·매뉴얼 페이지 오류 발생": "Analytics & manual page error occurred",
```
- ja.json
```
  "환경·안전 페이지 오류 발생": "環境・安全ページでエラーが発生しました",
  "AS·서비스 페이지 오류 발생": "A/S・サービスページでエラーが発生しました",
  "시스템 공지 페이지 오류 발생": "システム告知ページでエラーが発生しました",
  "거래처 포털 페이지 오류 발생": "取引先ポータルページでエラーが発生しました",
  "분석·매뉴얼 페이지 오류 발생": "分析・マニュアルページでエラーが発生しました",
```
- zh.json
```
  "환경·안전 페이지 오류 발생": "环境与安全页面出现错误",
  "AS·서비스 페이지 오류 발생": "售后服务页面出现错误",
  "시스템 공지 페이지 오류 발생": "系统公告页面出现错误",
  "거래처 포털 페이지 오류 발생": "客户门户页面出现错误",
  "분석·매뉴얼 페이지 오류 발생": "分析与手册页面出现错误",
```

### §7 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
`git add src/app/sitemap.ts src/app/robots.ts src/app/sitemapRobots.test.ts "src/app/[lang]/ehs/error.tsx" "src/app/[lang]/service/error.tsx" "src/app/[lang]/portal/error.tsx" "src/app/[lang]/system-notices/error.tsx" "src/app/[lang]/(dashboard)/error.tsx" src/components/common/SegmentErrorFallback.tsx src/components/common/__tests__/segmentErrors.ui.test.tsx src/locales/ko.json src/locales/en.json src/locales/ja.json src/locales/zh.json`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 verify 출력 마지막 20줄과 두 시험 파일의 통과 수(sitemapRobots 2, segmentErrors 7)를 적는다.

## 허용
- 위 §1~§6 의 새 파일과 바꿈, REPORT.md 작성.

## 금지
- 번역 파일(src/locales/*.json)을 셸 명령(echo·sed·PowerShell Set-Content 등)으로 쓰지 마라 — 한글·일본어가 `???` 로 깨진다. 파일 편집 도구로만 넣는다. 기존 줄(ja.json:9062 의 깨진 줄 포함)은 고치거나 지우지 마라.
- SegmentErrorFallback.tsx:22-27(제목·메시지)·:39-44(다시 시도 버튼) 수정 금지. error.message 표시는 그대로 둔다.
- 기존 error.tsx(src/app/[lang]/board/error.tsx:1 등 17곳) 수정 금지. src/proxy.ts 수정 금지.
- sitemap.ts 의 나머지 공개 주소(''·login·register·terms·privacy)를 빼거나 더하지 마라. robots.ts:9-19 disallow 목록 수정 금지.
- 시험 기대값을 바꿔 통과시키지 마라. 실패하면 실패한 시험 이름을 보고서에 적고 멈춘다. --no-verify 금지. owns 밖 파일 수정 금지.
