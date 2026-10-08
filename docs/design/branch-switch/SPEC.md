# 지점 격리 스위치 화면 — SPEC

> C4 Level 3 (Component). 2026-10-08 클로드 작성. 근거 파일:줄은 10-08 main(04b57d39) 기준.

## 0. 확인된 사실 (설계 전제)
| # | 사실 | 근거 |
|---|---|---|
| F1 | 스위치 값은 `Companies/{cc}.branch_isolation === true` 만 켜짐으로 본다 | `src/lib/branch/serverScope.ts:12`, `src/contexts/auth/buildAppUser.ts:152` |
| F2 | 클라이언트는 회사 문서 구독으로 `appUser.branch_isolation` 을 이미 받는다(새 리스너 불필요) | `src/contexts/auth/buildAppUser.ts:47,152`, `useUserDocSubscription.ts:84` |
| F3 | 전사 판정은 `isCompanyWide(user)` 한 함수 | `src/lib/branch/branchScope.ts:36` |
| F4 | **화면의 승인 버튼은 `/api/hr/staff` 에 `{is_approved:true}` 를 보낸다** — 지점 필수 검사가 있는 `/api/companies/approve-staff` 는 화면 호출처 0건(`handleApproveStaff` 는 export 만 됨) | `src/hooks/staff-management/staffActions.ts:29-40`, `src/hooks/useStaffManagement.ts:180,190`, `src/components/staff/StaffTableRow.tsx:43` |
| F5 | approve-staff 는 스위치 켠 회사에서 지점 없으면 400 `BRANCH_REQUIRED` | `src/app/api/companies/approve-staff/route.ts:79-92` |
| F6 | `/api/hr/staff` 허용 키: custom_permissions, is_approved, work_type, rank, employee_id, join_date | `src/app/api/hr/staff/route.ts:81` |
| F7 | 클라이언트 Firestore 는 다중 탭 IndexedDB 캐시 사용 | `src/lib/firebase.ts:2` (`enableMultiTabIndexedDbPersistence`) |
| F8 | 지점 마스터 해석 헬퍼 `resolveBranchRef(db, cc, {branch_uid})` | approve-staff/route.ts:83 |
| F9 | 격리 컬렉션 26종 목록 `ISOLATED_COLLECTIONS` | `src/lib/branch/docBranch.ts:17-44` |

## 1. API — `src/app/api/companies/branch-isolation/route.ts` (새)
인증 `verifyTokenWithMfa`, 회사는 토큰 사용자의 `company_code`. **role === 'master' 아니면 403**(admin 포함 거부).

### GET → 200
```
{ enabled: boolean,
  checklist: {
    residual: { total: number, byCollection: { [name]: number } },   // 0 이 아닌 것만 byCollection 에
    companyWideStaff: [{ uid, name, rank, reasons: ('HQ'|'ROLE'|'RANK'|'ALL_BRANCHES'|'EXTRA_BRANCHES')[] }],
                                             // 승인 직원 중 isCompanyWide 참(사유 HQ·ROLE·RANK·ALL_BRANCHES) 또는 allowed_branch_uids 보유(EXTRA_BRANCHES). role master 본인 제외 (REVIEW R5·R9)
    orphan: { staff: number, branchNames: number },
    hqListVersion: string,                   // `uid:사유정렬` 을 uid 순 정렬해 이은 문자열의 sha256 앞 16자
    ready: boolean } }                       // residual.total===0 && orphan 합 0
```
- residual: 26종마다 `count()` − `count(where('branch_uid','>',''))`(집계 쿼리 52회, 문서 읽기 없음). `''`·문자열 아닌 값·필드 없음이 모두 잔여(REVIEW R7). `checklist.ts` 의 순수 함수로 합산.
- orphan.staff: 승인 직원 중 `branch`(이름)가 본사 별칭(`본사`·`HQ`·`hq`)이 아니고 비어 있지 않은데 `branch_uid` 가 없는 수.
- orphan.branchNames: `Settings/HR.branches` 이름 중 같은 `name` 의 ACTIVE `Branches` 문서가 없는 수.
- 이름·이메일은 hqStaff 의 `name` 외 응답 금지(대표는 이미 직원 목록을 보는 사람).

### POST `{ enabled: boolean, confirmHqListVersion?: string }` (zod, strict)
- `enabled:false` → 언제나 허용.
- `enabled:true` → 서버가 GET 과 같은 점검표를 **다시 계산**해 `ready && confirmHqListVersion === hqListVersion` 일 때만, 아니면 409 `{code:'CHECKLIST_NOT_READY'|'HQ_LIST_CHANGED', checklist}`.
- 이미 같은 값이면 200 `{changed:false}`(멱등, 로그 없음).
- 변경 시 `Companies/{cc}.update({branch_isolation, branch_isolation_changed_at, branch_isolation_changed_by})` + `logWORMEvent({actionType:'UPDATE', targetModule:'Companies.branch_isolation', changesBefore, changesAfter, reason})`. 감사 로그 실패는 기존 패턴대로 console.error 후 계속(approve-staff/route.ts:98-112).

## 2. 승인 경로 지점 필수 (F4 구멍 막기)
- `/api/hr/staff`: `updates.is_approved === true` 이고 대상이 아직 미승인이면 — 요청 본문 최상위 `approveBranchUid?: string` 을 받는다(허용 키 목록 F6 은 **안 바꾼다** — 별도 필드).
  - 값이 있으면 `resolveBranchRef` 로 검증(없으면 400 `BRANCH_NOT_FOUND`), `branch_uid`·`branch` 를 같은 배치에 기록.
  - 값이 없고 스위치 켠 회사이고 대상 `branch_uid` 가 없으면 400 `BRANCH_REQUIRED`.
  - **스위치 끈 회사는 `approveBranchUid` 를 읽지도 않는다**(와도 무시, 응답·쓰기 기존과 동일 — REVIEW R12).
- approve-staff 는 이미 F5 — 수정 없음.

## 3. 화면
- `src/components/settings/BranchIsolationSection.tsx`(새): WorkspaceTabContent 에 `appUser.role === 'master'` 일 때만 렌더. 상세는 WIREFRAME.
- 승인 버튼: `appUser.branch_isolation === true` 이고 대상이 미승인·`branch_uid` 없음이면 지점 선택 모달(기존 지점 목록 소스 재사용 — `Settings/HR.branches` 가 아니라 지점 장부 API `GET /api/companies/branches` 의 uid·이름) → `approveBranchUid` 포함 요청. 스위치 끈 회사는 지금처럼 바로 승인.
- 순수 로직은 `*.logic.ts` 로 분리(MY-DB 테스트는 node 환경, testing-library 없음).

## 4. 전환 훅 — `src/hooks/useBranchSwitchTransition.ts`(새)
- AuthContext 에서 1회 호출. 입력은 3상태 `'unknown'|'off'|'on'`(회사 문서를 아직 못 받았으면 unknown — buildAppUser 의 false 기본값과 구분, REVIEW R11). 직전 **확정** 값(off/on)을 ref 로 들고 **off→on 전환**이고 `!isCompanyWide(appUser)` 이고 `sessionStorage['branchPurged:{cc}:{uid}']` 가 없을 때만:
  표시 저장 → 안내 토스트 → `terminate(db)` → `clearIndexedDbPersistence(db)` 시도(실패 무시) → `location.reload()`.
- unknown 은 prev 로 기록하지 않는다. 첫 확정 값(직전 확정 값 없음)에는 아무것도 안 한다. on→off 는 아무것도 안 함. sessionStorage 접근 예외는 "표시 없음"으로 보지 말고 정리를 건너뛴다(재로드 반복 방지가 우선).
- 판정은 순수 함수 `shouldPurgeOnSwitch(prev, next, companyWide, alreadyPurged)` 로 떼어 테스트.

## 5. i18n
새 문구는 4개 로케일(ko·en·ja·zh)에 같은 키. `t()` 인자는 문자열 리터럴만.

## 6. 테스트(새 파일만, 기존 단언 수정 금지)
- route.test: master 아님 403(admin 포함) / GET 집계 합산 / POST 켜기 — 잔여>0 409, orphan>0 409, 버전 불일치 409, 통과 200 + update 1회 + WORM 1회 / 끄기 언제나 200 / 같은 값 200 changed:false·update 0회 / zod: `"true"` 문자열 400.
- checklist.test: 잔여 합산·0 제외, orphan 판정(본사 별칭·빈 값·공백), hqListVersion 이 uid 순서와 무관.
- staff 승인: 켠 회사·지점 없음 400 + **쓰기 0회** / 켠 회사·approveBranchUid 유효 → branch_uid 기록 / 없는 지점 400 + 쓰기 0회 / 끈 회사·값 없음 → 기존과 동일 응답.
- shouldPurgeOnSwitch: (없음→on)=false, (off→on, 지점직원)=true, (off→on, 전사)=false, (off→on, 이미 정리)=false, (on→off)=false, (on→on)=false, (off→unknown→on)=true(unknown 은 prev 를 바꾸지 않음), (unknown→on)=false.
- 꺼진 회사 승인: `approveBranchUid` 를 보내도 응답·Users 쓰기가 값 없을 때와 동일.
