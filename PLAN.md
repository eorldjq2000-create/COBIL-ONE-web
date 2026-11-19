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
attempt: 2
prior_failure:
  - "1차(11-20 02:5x)는 §A1·§A2·§B2 를 모두 계약대로 편집했고(작업 트리에 미커밋으로 남아 있음 — 그대로 둔다), verify 중 tsc·check-i18n·가드 6개·staffPermissionsV2 10건은 통과했으나 새 시험 memberPermissionsLoader.ui.test.tsx 가 JavaScript heap out of memory 로 죽어 커밋하지 못했다. 원인은 클로드가 확정했다: 그 시험 둘째 경우가 렌더마다 새 직원 객체(staff(...))와 새 vi.fn() 을 넘겨 효과 의존성 [user, companyId, setPerms] 가 매번 바뀌고, 새 코드의 setLoad({ ... }) 는 매번 새 객체라 렌더가 끝없이 반복됐다. 실제 호출부 src/hooks/useStaffManagement.ts:24 는 useState 값과 setter 를 넘겨 안정적이다. 이번에는 시험 인자를 고정하고, 같은 값이면 상태를 바꾸지 않게 한다"
open:
  - none
---

# PGR117-SMALLFIX (2차) — 메모리 초과 시험 보정 후 커밋

이 계약의 커밋 명령: `git commit -m "PGR117-SMALLFIX: en/ja/zh 깨진 ?? 번역 키 삭제·ja vat 문구 복구·번역 검사에 3개 언어 추가, 권한 로더 첫 렌더를 읽는 중으로"`

작업 트리에 1차 편집(scripts/check_i18n.js, src/locales/en.json·ja.json·zh.json, src/hooks/staff-management/memberPermissionsApi.ts, 새 시험 파일)이 미커밋으로 있다. 번역 파일·check_i18n.js 는 이미 맞다 — 다시 손대지 마라. 아래 두 곳만 고친다.

## 할 일 (순서대로, 글자 그대로)

### §1 src/components/staff/__tests__/memberPermissionsLoader.ui.test.tsx — 둘째 시험 인자 고정
`it("member_id 가 없는 직원은 첫 렌더부터 ready 다", () => {` 안의
```tsx
    const seen: PermissionsLoadState[] = [];
    renderHook(() => {
      const state = useMemberPermissionsLoader(staff("u-c", null), CID, vi.fn());
```
를 아래로 바꾼다(나머지 줄·단언은 그대로).
```tsx
    const seen: PermissionsLoadState[] = [];
    const user = staff("u-c", null);
    const setPerms = vi.fn();
    renderHook(() => {
      const state = useMemberPermissionsLoader(user, CID, setPerms);
```
첫째 시험은 바꾸지 마라.

### §2 src/hooks/staff-management/memberPermissionsApi.ts — 같은 값이면 상태를 바꾸지 않기
useEffect 안 `const memberId = user?.member_id ?? null;` 줄 바로 다음 줄에 넣는다.
```ts
    // 같은 직원·같은 상태면 이전 객체를 그대로 둔다 — 새 객체로 렌더가 반복되지 않게(PGR117 2차)
    const put = (state: PermissionsLoadState) =>
      setLoad((prev) => (prev.memberId === memberId && prev.state === state ? prev : { memberId, state }));
```
그리고 효과 안의 setLoad 네 곳을 바꾼다.
- `if (!memberId) { setLoad({ memberId: null, state: "ready" }); return; }` → `if (!memberId) { put("ready"); return; }`
- `setLoad({ memberId, state: "loading" });` → `put("loading");`
- `.then` 안 `setLoad({ memberId, state: "ready" });` → `put("ready");`
- `.catch` 안 `setLoad({ memberId, state: "error" });` → `put("error");`
useState 줄, 함수 끝의 currentMemberId 세 줄, 의존성 배열은 그대로 둔다.

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/locales/en.json src/locales/ja.json src/locales/zh.json scripts/check_i18n.js src/hooks/staff-management/memberPermissionsApi.ts src/components/staff/__tests__/memberPermissionsLoader.ui.test.tsx`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 맨 아래에 "## 2차" 절을 덧붙여 verify 출력 마지막 20줄과 두 시험 파일의 통과 수를 적는다(1차 내용은 지우지 마라).

## 허용
- §1·§2 의 바꿈, verify 실행, 커밋, REPORT.md 덧붙이기.

## 금지
- src/locales/*.json·scripts/check_i18n.js:136 블록·scripts/harness/baseline.json:1 수정 금지(1차 결과 그대로).
- src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx:131·src/hooks/useStaffManagement.ts:24·src/components/staff/StaffEditModal.tsx:145 수정 금지. 기존 단언 삭제·완화·skip 금지. 새 시험의 단언(loading·ready·not.toContain·not.toHaveBeenCalled)을 바꾸거나 지우지 마라.
- 다시 메모리 초과가 나면 NODE_OPTIONS 로 메모리를 늘려 넘기지 말고, 출력을 REPORT.md 에 적고 멈춘다.
- --no-verify 금지. owns 밖 파일 수정 금지.
