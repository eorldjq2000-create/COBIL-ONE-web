---
intent: "PGR117-SMALLFIX: 소형 2건 묶음. §A en/ja/zh 번역 파일에 한글이 ? 로 깨진 죽은 키가 15개씩(11-04 9b5872f6 I18N-FINAL 유입, 같은 문장의 정상 키는 따로 있음)과 ja 의 vat.* 값 6개가 '??? ???' 로 남아 있고, 번역 검사(scripts/check_i18n.js:120)는 ko.json 만 봐서 못 잡는다. 지우고 고친 뒤 en/ja/zh 도 검사한다. §B 직원 권한 로더(src/hooks/staff-management/memberPermissionsApi.ts:79)가 직원을 처음 열거나 바꾼 첫 렌더에서 ready 를 돌려준다(작업목록 17, PGR112 후속) — 읽는 중으로 계산한다"
risk: medium
base: 62d9ef87
bundle: "작업목록 17(권한 로더)과 번역 파일 정리를 한 계약으로 묶음 — 둘 다 소형이라 따로 보내지 않는다"
owns:
  - src/locales/en.json
  - src/locales/ja.json
  - src/locales/zh.json
  - scripts/check_i18n.js
  - src/hooks/staff-management/memberPermissionsApi.ts
  - src/components/staff/__tests__/memberPermissionsLoader.ui.test.tsx
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all). 번역 파일은 작업 트리 CRLF·저장소 LF(git ls-files --eol), JSON.stringify(obj,null,2) 로 다시 쓰면 줄바꿈 말고는 원문과 같다(11-20 확인). ko.json 에는 ?? 키 0개. en·zh 는 깨진 키를 지우면 ?? 값 0개, ja 는 vat.addon_required·provider_not_configured·cert_required·job_not_found·rate_limited·forbidden 6개 값이 깨져 있다. 번역 파일을 import 하는 시험: src/components/__tests__/TopNavBrand.ui.test.tsx:5, src/components/SCM/edi/ediItemMap.logic.test.ts:12~13 외 edi 2개·carrierContract — 깨진 키는 쓰지 않는다. check_i18n.js 180줄, ko 오염 검사 :119~134, 그 다음 :136 '// 1. 점(Dot) 노테이션 누락 검사'. 로더 훅 호출부 src/hooks/useStaffManagement.ts(permissionsLoadState 로 반환), 시험 src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx:131~173(수정 없이 통과해야 함, 188줄이라 새 시험은 새 파일). vitest.ui.config.mts include 에 src/components/**/__tests__/*.ui.test.tsx 있음"
tests_checked:
  - "src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx·src/components/__tests__/TopNavBrand.ui.test.tsx·src/components/SCM/edi/ediItemMap.logic.test.ts 는 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npm run check-i18n && npx vitest run -c vitest.ui.config.mts src/components/staff/__tests__/memberPermissionsLoader.ui.test.tsx src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 1
open:
  - none
---

# PGR117-SMALLFIX — 깨진 번역 정리 + 권한 로더 첫 렌더

이 계약의 커밋 명령: `git commit -m "PGR117-SMALLFIX: en/ja/zh 깨진 ?? 번역 키 삭제·ja vat 문구 복구·번역 검사에 3개 언어 추가, 권한 로더 첫 렌더를 읽는 중으로"`

## 할 일 (순서대로, 글자 그대로)

### §A1 번역 검사 먼저 — scripts/check_i18n.js
136번 줄 `// 1. 점(Dot) 노테이션 누락 검사 (Must be 0)` 바로 앞에 빈 줄 하나와 아래 블록을 넣는다.
```js
// 0-2. en/ja/zh 물음표 오염 검사 (PGR117) — ko 에 없는 ?? 키, ?? 가 든 값
for (const lang of ['en', 'ja', 'zh']) {
  const dict = JSON.parse(fs.readFileSync(path.join(__dirname, `../src/locales/${lang}.json`), 'utf8'));
  const bad = Object.entries(dict).filter(([k, v]) =>
    (k.includes('??') && !registeredKeys.has(k)) || (typeof v === 'string' && v.includes('??')));
  if (bad.length > 0) {
    console.error(`❌ [i18n-checker] CRITICAL: Detected ${bad.length} corrupted question-mark entries in ${lang}.json!`);
    for (const [k] of bad) console.error(` 🚨 [CORRUPTED ENTRY] ${lang}.json "${k}"`);
    hasError = true;
  } else {
    console.log(`✅ [i18n-checker] 0 corrupted question-mark entries in ${lang}.json.`);
  }
}
```
- 넣은 뒤 `npm run check-i18n` 을 돌려 en 15·ja 21·zh 15 건으로 실패하는 것을 확인하고 REPORT.md 에 세 줄(`Detected N corrupted ... in xx.json`)을 적는다.

### §A2 번역 파일 고치기 — 손으로 편집하지 말고 아래 명령 한 줄을 그대로 실행한다
번역 파일을 편집기·셸 치환으로 고치지 마라(셸이 한글·일본어를 ? 로 바꾼다 — 이 깨진 키들이 그렇게 생겼다). 아래 명령은 ASCII 만 쓴다.
```
node -e "const fs=require('fs');const ko=JSON.parse(fs.readFileSync('src/locales/ko.json','utf8'));const fix={'vat.addon_required':'ホームタックス付加価値税自動連携オプションのご契約が必要です。','vat.provider_not_configured':'ホームタックス連携APIキーが設定されていません。','vat.cert_required':'Popbillにホームタックス証明書の登録が必要です。','vat.job_not_found':'ジョブが見つかりません。','vat.rate_limited':'リクエストが多すぎます。しばらくしてから再度お試しください。','vat.forbidden':'財務の作成権限がありません。'};for(const l of ['en','ja','zh']){const p='src/locales/'+l+'.json';const d=JSON.parse(fs.readFileSync(p,'utf8'));let n=0;for(const k of Object.keys(d)){if(k.includes('??')&&!(k in ko)){delete d[k];n++;}}if(l==='ja'){for(const[k,v]of Object.entries(fix)){if(!(k in d))throw new Error('missing '+k);d[k]=v;}}fs.writeFileSync(p,JSON.stringify(d,null,2)+'\n');console.log(l,'deleted',n);}"
```
- 출력이 `en deleted 15`·`ja deleted 15`·`zh deleted 15` 세 줄이어야 한다. 숫자가 다르면 §B 로 가지 말고 출력을 REPORT.md 에 적고 멈춘다.
- 실행 뒤 `git diff --stat src/locales` 가 en 15·ja 21·zh 15 줄 안팎의 변경만 보여야 한다(파일 전체가 바뀌어 보이면 멈추고 보고). `npm run check-i18n` 이 exit 0 이어야 한다.

### §B1 실패하는 시험 먼저 — src/components/staff/__tests__/memberPermissionsLoader.ui.test.tsx (새 파일)
```tsx
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/v2/client", () => ({ v2Fetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { v2Fetch } from "@/lib/v2/client";
import { useMemberPermissionsLoader, type PermissionsLoadState } from "@/hooks/staff-management/memberPermissionsApi";
import type { StaffUser } from "@/hooks/staff-management/types";

const CID = "11111111-1111-4111-8111-111111111111";
const MID_A = "22222222-2222-4222-8222-222222222222";
const MID_B = "33333333-3333-4333-8333-333333333333";
const staff = (uid: string, member_id: string | null) =>
  ({ uid, user_name: uid, email: `${uid}@x.kr`, role: "staff", member_id }) as StaffUser;

describe("useMemberPermissionsLoader 첫 렌더 상태 (PGR117, 작업목록 17)", () => {
  beforeEach(() => { vi.mocked(v2Fetch).mockReset(); });

  it("직원을 처음 연 첫 렌더부터 읽는 중이고, 다른 직원으로 바꾼 첫 렌더도 읽는 중이다", async () => {
    vi.mocked(v2Fetch).mockImplementation(async (url: string) => {
      if (url.includes(MID_A)) return { permissions: { canViewSales: true } } as never;
      return new Promise(() => {}) as never;
    });
    const setPerms = vi.fn();
    const seen: PermissionsLoadState[] = [];
    const { rerender } = renderHook(({ u }: { u: StaffUser }) => {
      const state = useMemberPermissionsLoader(u, CID, setPerms);
      seen.push(state);
      return state;
    }, { initialProps: { u: staff("u-a", MID_A) } });
    expect(seen[0]).toBe("loading");
    await waitFor(() => expect(seen[seen.length - 1]).toBe("ready"));

    const mark = seen.length;
    rerender({ u: staff("u-b", MID_B) });
    expect(seen[mark]).toBe("loading");
    expect(seen.slice(mark)).not.toContain("ready");
  });

  it("member_id 가 없는 직원은 첫 렌더부터 ready 다", () => {
    const seen: PermissionsLoadState[] = [];
    renderHook(() => {
      const state = useMemberPermissionsLoader(staff("u-c", null), CID, vi.fn());
      seen.push(state);
      return state;
    });
    expect(seen[0]).toBe("ready");
    expect(vi.mocked(v2Fetch)).not.toHaveBeenCalled();
  });
});
```
- §B2 전에 이 시험을 돌려 첫 시험이 `seen[0]` 에서 "ready" 로 실패하는 것을 확인하고 REPORT.md 에 그 줄을 적는다.

### §B2 src/hooks/staff-management/memberPermissionsApi.ts — useMemberPermissionsLoader
79번 줄 `const [loadState, setLoadState] = useState<PermissionsLoadState>("ready");` 를 아래로 바꾼다.
```ts
  // 어느 직원(member_id)의 읽기 상태인지 같이 둔다 — 직원이 바뀐 첫 렌더에 이전 직원의 ready 가 새지 않게(PGR117)
  const [load, setLoad] = useState<{ memberId: string | null; state: PermissionsLoadState }>({ memberId: null, state: "ready" });
```
효과 안(:80~113)의 `setLoadState(...)` 네 곳을 아래처럼 바꾼다. 효과 맨 앞에 `const memberId = user?.member_id ?? null;` 를 `setPerms(...)` 줄 다음에 넣는다.
- 82~85번 줄 `if (!user?.member_id) { setLoadState("ready"); return; }`(여러 줄) → `if (!memberId) { setLoad({ memberId: null, state: "ready" }); return; }`
- `setLoadState("loading");` → `setLoad({ memberId, state: "loading" });`
- `.then` 안 `setLoadState("ready");` → `setLoad({ memberId, state: "ready" });`
- `.catch` 안 `setLoadState("error");` → `setLoad({ memberId, state: "error" });`
- `v2Fetch(memberPermissionsPath(user.member_id), ...)` 는 `memberPermissionsPath(memberId)` 로 바꾼다.
114번 줄 `return loadState;` 를 아래로 바꾼다.
```ts
  const currentMemberId = user?.member_id ?? null;
  if (!currentMemberId) return "ready";
  return load.memberId === currentMemberId ? load.state : "loading";
```
- 효과의 의존성 배열 `[user, companyId, setPerms]` 와 토스트 문구는 그대로 둔다.

### §C verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
`git add src/locales/en.json src/locales/ja.json src/locales/zh.json scripts/check_i18n.js src/hooks/staff-management/memberPermissionsApi.ts src/components/staff/__tests__/memberPermissionsLoader.ui.test.tsx`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 §A1·§B1 의 실패 줄, §A2 출력 세 줄, verify 출력 마지막 20줄, 두 시험 파일의 통과 수를 적는다.

## 허용
- 새 시험 파일 작성, §A1 블록 추가, §A2 명령 실행, §B2 의 바꿈, REPORT.md 작성.

## 금지
- 번역 파일을 편집기·sed·PowerShell 치환으로 고치지 마라(§A2 명령만). ko.json 수정 금지. 깨진 키 말고 다른 키를 지우거나 값을 바꾸지 마라(ja vat.* 6개만 예외).
- scripts/check_i18n.js 의 기존 검사(:119~134 ko 오염, 점 키·래칫·동적 t() 검사)와 scripts/harness/baseline.json 수정 금지. 새 검사를 경고로 낮추지 마라.
- src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx·src/components/staff/StaffEditModal.tsx·src/hooks/useStaffManagement.ts 수정 금지. 기존 단언 삭제·완화·skip 금지. §B1 단언을 바꾸지 마라.
- 시험이 계속 실패하면 다른 구조(useRef·useMemo 등)로 갈아엎지 말고 실패 시험 이름과 출력을 보고서에 적고 멈춘다.
- --no-verify 금지. owns 밖 파일 수정 금지(scripts/harness/baseline.json:1 포함).
