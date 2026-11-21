---
intent: 166 병합(134dd3c1) 하네스의 i18n·ui 실패 2건을 고친다 — LVFS2 가 넣은 번역 키 2개 누락, staffPermissionsV2 시험의 me 목 데이터에 memberships 없음
risk: low
bundle: 같은 병합 하네스 실패 2건을 한 계약으로 묶었고 더 묶을 대기 계약이 없음(레인 병합 차단 해제용)
owns:
  - src/locales/ko.json
  - src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx
  - REPORT_PGR166-LVFS3.md
owns_source: 하네스 로그 A:/lanes/_rv/pgr35-all-134dd3c1-harness.log 의 i18n 실패 줄(키 2개, ko.json 만 검사 — scripts/check_i18n.js:5)과 ui 실패 시험 경로 1개에서 열거, git ls-files 로 두 파일 실존 확인
verify: npx vitest run -c vitest.ui.config.mts src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx src/components/staff/__tests__/JoinDateField.ui.test.tsx && npm run check-i18n && node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx tsc --noEmit -p tsconfig.json
attempt: 1
open:
  - none
---

# PGR166-LVFS3 — 병합 하네스 실패 2건 보정

## 원인 (클로드가 확정)
1. i18n 게이트: `src/components/approval/ApprovalFormModal.tsx:100` 의 `t('휴가를 신청했습니다. 승인은 인사 > 휴가에서 진행됩니다.')` 와 `src/components/hr/HrLeaveFormModal.tsx:63` 의 `t('승인은 휴가 승인 권한자가 인사 > 휴가 화면에서 합니다.')` 키가 `src/locales/ko.json` 에 없다(`scripts/check_i18n.js` 는 ko.json 만 본다, 기준선 0).
2. ui 게이트: `src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx:7` 의 `AUTH_VALUE.me` 가 `{ currentCompanyId: CID }` 뿐이다. LVFS2 이후 `StaffEditModal` 안의 `JoinDateField` 가 `useHrScope`(`src/hooks/hr/useHrScope.ts:31` `identity?.memberships.filter`)를 부르는데, 실제 스키마(`src/lib/v2/profile.ts:41`)에서 `memberships` 는 필수 배열이라 목 데이터가 모양이 틀렸다. 그래서 시험 "저장 버튼은 읽는 중·실패에는 잠기고 다 읽으면 열린다" 가 `TypeError: Cannot read properties of undefined (reading 'filter')` 로 죽는다.

## 할 일
### §1 ko.json 키 2개 추가
`src/locales/ko.json` 에서 줄 `  "사유·시간별 자동 차감은 준비 중입니다.": "사유·시간별 자동 차감은 준비 중입니다.",` (10635행 근처, 파일 안에 이 줄은 하나뿐) **바로 아래에** 다음 두 줄을 그대로 넣는다(값 = 키, 들여쓰기 공백 2칸, 줄 끝 쉼표, 파일의 기존 CRLF 줄바꿈 유지, BOM 없음):
```
  "휴가를 신청했습니다. 승인은 인사 > 휴가에서 진행됩니다.": "휴가를 신청했습니다. 승인은 인사 > 휴가에서 진행됩니다.",
  "승인은 휴가 승인 권한자가 인사 > 휴가 화면에서 합니다.": "승인은 휴가 승인 권한자가 인사 > 휴가 화면에서 합니다.",
```

### §2 시험 목 데이터 모양 맞추기
`src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx:7` 의
```
const AUTH_VALUE = { appUser: { uid: "u-admin", company_code: "COMP_A", company_id: CID }, me: { currentCompanyId: CID } };
```
를
```
const AUTH_VALUE = { appUser: { uid: "u-admin", company_code: "COMP_A", company_id: CID }, me: { currentCompanyId: CID, memberships: [] } };
```
로 바꾼다. 이 파일의 다른 줄은 고치지 않는다.

## 금지
- `useHrScope.ts`·`JoinDateField.tsx`·`ApprovalFormModal.tsx`·`HrLeaveFormModal.tsx` 수정 금지(제품 코드는 맞다, 목 데이터와 번역 키만 틀렸다).
- 시험 단언 삭제·완화, `it.skip`, 시험 제목 변경, timeout 변경 금지.
- `scripts/harness/baseline.json` 기준선 올리기 금지.
- en/ja/zh.json 수정 금지(이 게이트는 ko.json 만 본다).

## 허용
- 위 두 파일의 지정한 줄만 고친다.
- 커밋: `git commit -m "fix(hr): PGR166-LVFS3 병합 하네스 보정 — 휴가 안내 번역 키 2개, staffPermissionsV2 목 me 에 memberships"`

## 보고
`REPORT_PGR166-LVFS3.md`: verify 세 명령 결과(통과 시험 수·i18n 결과 줄·tsc exit).
