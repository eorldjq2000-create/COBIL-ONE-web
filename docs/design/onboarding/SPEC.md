# SPEC — 첫 설정 마법사

## 0. 현황 (2026-10-03 코드 조사, 읽기 전용) — 경로는 `src/` 기준

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 회사 만들기 | `POST /api/auth/register-master` 한 트랜잭션: 코드 8자 생성 → 회사 문서(`planType:'FREE'`, `subscriptionStatus:'TRIAL'`, 14일, `maxStaff:1`) + SIGNUP 토큰 + Users(`role:'master'`). `activeModules` 는 **안 만든다** | `app/api/auth/register-master/route.ts:34-135` (:66-79, :114-132) |
| 개인용 창고 | 회사 코드 = uid, `role:'personal'`, `maxStaff:50` | `app/api/companies/create-personal/route.ts:22,28-40,77-92` |
| 판매 모듈 | 카탈로그 8개 중 `sellable:true` 는 **6개**(core·production·sales·finance·hr·approval). scm·qms 는 `false` | `lib/subscription/moduleCatalog.ts:15-104` (:36,:102) |
| 구독 판정 | `TRIAL` 이면 **모듈과 무관하게 전부 허용**, `ACTIVE` 는 `activeModules[id].status` 가 ACTIVE/TRIAL 일 때만 | `lib/subscription/trialRule.ts:68-73,82-84` |
| API 모듈 게이트 | `/api/companies` 면제, `/api/inventory`=core, `/api/hr`=hr, `/api/finance`=finance, `/api/approval`=approval·hr·finance·sales(any-of), `/api/scm/clients`=core·sales·scm. `verifyUser` 가 호출마다 적용, `role==='admin'` 은 항상 통과 | `lib/subscription/apiModuleGate.ts:14,38,42,60,66,75,138-177`, `lib/api-auth.ts:171-175` |
| 회사 문서 정보(C4) | `PUT /api/companies/profile`(master·admin·ceo·대표), 저장 필드 `document_profile`, GET 은 없으면 `company_name` 폴백 | `app/api/companies/profile/route.ts:6-17,49,99-107` |
| 창고 만들기 | **API 없음.** 클라이언트가 `Inventory_Lists` 에 직접 `addDoc`, 규칙이 `canManageWarehouse()` 로 허용 | `hooks/sidebar/useWarehouseMutations.ts:23`, `firestore.rules:434-437` |
| 품목 엑셀(C2a) | `POST /api/inventory/excel-import`(`canManageWarehouse`, `listId` 필수, `mode` preview/commit, 최대 10,000행), 품목은 `Lists/{listId}/Items` | `app/api/inventory/excel-import/route.ts:28,33,36`, `lib/excelValidation.ts:8-9`, `services/inventory/excelImportCommit.ts:60` |
| 거래처 | `POST /api/scm/clients` 단건뿐, 로그인만 확인(권한 검사 없음). **엑셀 일괄 없음** | `app/api/scm/clients/route.ts:6-43` (:12-15) |
| 직원 초대(C3) | `POST /api/hr/staff-invites/import`(master·admin, 400명, 정원 초과 `SEAT_LIMIT`), 목록 GET 은 `canManageHrServer` | `app/api/hr/staff-invites/import/route.ts:31,54,101,103`, `route.ts:14` |
| 기초잔액(H3b) | `POST/GET /api/finance/opening-balance`(master·admin), 전표 `source:'OPENING'`, 재입력은 409 `OPENING_EXISTS` | `app/api/finance/opening-balance/route.ts:62,96,128-129` |
| 결재선 | 양식별 `default_approval_line`, `POST /api/approval/forms`(master·admin). 기본 문구 "과장 -> 부장 -> 대표" 라 **편집했는지 데이터로 구분 불가** | `components/approval/form-manage/ApprovalFormEditLineModal.tsx:19,41`, `app/api/approval/forms/route.ts:21` |
| 데모 시딩 | `POST /api/companies/seed-demo`(master·admin), 호출하는 화면 없음, `is_sample` 읽는 코드 없음, 정리 API 없음 | `seed-demo/route.ts:30,37,88-118` |
| 기존 투어 | `WelcomeTourPrompt`(localStorage `cobil_welcome_tour_v1`), 대시보드 투어 4스텝 | `components/common/WelcomeTourPrompt.tsx:11`, `components/dashboard/CustomDashboardTab.tsx:38-61,177` |
| 첫 화면 | `/dashboard`, 기본 탭 `ai`. 창고 0개면 `FirstDataEmptyState` | `hooks/useMydbDashboard.ts:20`, `DashboardContent.tsx:120-122` |

## 1. 단계 정의 (`lib/onboarding/steps.ts`, 순수 데이터 + 순수 함수)

| id | 이름 | 보이는 조건 | 완료 감지(서버, 읽기만) | 이동 |
|---|---|---|---|---|
| `profile` | 회사 문서 정보 | 항상 | `document_profile` 객체 존재 | `/{lang}/settings?tab=workspace` |
| `warehouse` | 창고 만들기 | core | `Inventory_Lists` `is_deleted==false` 1건 | `/{lang}/warehouse` |
| `items` | 품목 엑셀 이관 | core | 위 창고(최대 20개) 중 `Lists/{id}/Items` 1건 이상 | `/{lang}/warehouse` (창고 상세의 엑셀 가져오기) |
| `clients` | 거래처 등록 | core | `Clients` 1건 | `/{lang}/warehouse/clients` |
| `staff` | 직원 초대 | hr | `StaffInvites` 1건 또는 `Users`(같은 `company_code`) 2명 이상 | `/{lang}/hr?tab=staff` |
| `opening` | 기초잔액 | finance | `JournalEntries` `source=='OPENING'` 이면서 `reversed_by` 없는 것 | `/{lang}/finance/journal-entries` (기초잔액 버튼) |
| `approval` | 결재선 | approval | **감지 없음 — 수동 완료 표시만** | `/{lang}/approval` (양식 관리) |

- "보이는 조건" = `moduleOn(id)`: `activeModules[id].status` 가 `ACTIVE`/`TRIAL`, 또는 `subscriptionStatus==='TRIAL'` 이고 `id==='core'`. **`trialRule` 을 재사용하지 않는 이유**: 체험 중에는 전 모듈이 허용이라 7단계가 전부 떠 첫날 장벽이 높아진다. 구매 의사(구독 기록)가 있는 모듈의 단계만 보인다.
- 이동 화면이 core 가드(`warehouse/[[...slug]]/page.tsx:19-25`)라 `warehouse`·`items`·`clients` 는 core 전용으로 둔다. `items` 는 API 게이트(`apiModuleGate.ts:38`)도 core 전용이다.
- `items` 는 `warehouse` 가 `todo` 일 때 `blocked_by:'warehouse'` 를 함께 내려 화면이 "먼저 창고를 만드세요"를 보인다(건너뛰기·이동은 막지 않는다).
- 단계 순서는 위 표 순서 고정. 모듈 미구독 단계는 응답에 **아예 없다**(숨김).

## 2. 데이터 모델 — `Companies/{cc}.onboarding` (새 컬렉션 없음)

```
onboarding: {
  step_done:    { profile: "2026-10-03T01:02:03.000Z", approval: "..." },  // 수동 완료만 기록(감지 완료는 저장 안 함)
  step_skipped: { clients: "2026-10-03T..." },
  dismissed_at: "ISO" | null,     // 카드 닫음
  reopened_at:  "ISO" | null,     // 설정에서 다시 열기(60일 창 무시)
  updated_by:   "uid", updated_at: "ISO"
}
```
- 값은 ISO 문자열(`create-personal` 선례 `trial_ends_at`). 쓰기는 **점 경로 update**(`'onboarding.step_done.approval'`)만 — 두 관리자가 동시에 눌러도 서로의 키를 지우지 않는다.
- 상태 우선순위: `done`(감지 또는 `step_done`) > `skipped` > `todo`. 건너뛴 단계가 나중에 감지로 완료되면 `done`.
- 구독이 빠져 숨겨진 단계의 기록은 **삭제하지 않는다**(재구독 시 복원).

## 3. API — `/api/companies/onboarding` (경로가 `/api/companies` 아래라 모듈 게이트 면제)

공통: `verifyUser` → `userData.company_code`(본문·쿼리의 회사·uid 는 읽지 않는다) → `role` 이 `master`/`admin` 아니면 403 `FORBIDDEN`(개인용 `personal` 포함, `seed-demo/route.ts:30` 와 같은 판정).

**GET** → 200
```json
{ "success": true, "visible": true, "reason": null, "remaining": 3, "dismissed": false,
  "steps": [ {"id":"profile","state":"done","source":"detected","module":null,"href":"/ko/settings?tab=workspace"},
             {"id":"items","state":"todo","blocked_by":"warehouse","module":"core","href":"/ko/warehouse"} ] }
```
- `visible:false` 와 `reason`: `DISMISSED`(닫음, 이때는 문서 1건만 읽고 감지 쿼리 생략) · `COMPLETED`(남은 0) · `OUT_OF_WINDOW`(회사 생성 60일 초과이고 `reopened_at` 없음) · `SUBSCRIPTION_INACTIVE`(`EXPIRED`, 또는 `CANCELED` 이고 종료일 지남). `DISMISSED`·`OUT_OF_WINDOW` 는 감지 쿼리를 생략하므로 `steps:[]`·`remaining:null` — 설정의 "다시 보기"는 숫자 없이 표시한다.
- 감지 쿼리는 전부 `limit(1~2)` 읽기, `Promise.all`. 한 쿼리가 실패하면 그 단계만 `todo`(fail-open: 카드가 덜 정확할 뿐 막지 않는다)로 두고 서버 로그.

**POST** 본문 `{ "action": "DONE" | "SKIP" | "UNSKIP" | "DISMISS" | "REOPEN", "step"?: "<id>" }` → 200 `{success:true, onboarding:{…위 저장 필드}}`
- `DONE`·`SKIP`·`UNSKIP` 은 `step` 필수. `DONE` 은 **감지 가능 단계에는 허용하지 않는다**(400 `STEP_AUTO_DETECTED`; 데이터가 진실이다) — `approval` 만 허용. `SKIP` 은 모든 보이는 단계. `UNSKIP` 은 `step_skipped` 키 제거(`FieldValue.delete()`).
- 단계가 현재 구독으로 숨겨져 있으면 409 `STEP_NOT_AVAILABLE`.
- `DISMISS`: `dismissed_at=now`. `REOPEN`: `dismissed_at=null`, `reopened_at=now`.
- 멱등: 같은 요청을 다시 보내도 같은 결과(키 불필요). 이미 `step_done[id]` 가 있으면 값을 덮어쓰지 않는다(처음 시각 유지).
- 회사 문서가 없으면 404 `COMPANY_NOT_FOUND`(update 가 문서를 새로 만들지 않도록 읽고 쓴다).

## 4. 오류 코드

| code | HTTP | 발생 |
|---|---|---|
| UNAUTHORIZED | 401 | 토큰 없음·무효(`verifyUser` 결과 그대로, MFA 미통과 포함) |
| FORBIDDEN | 403 | master/admin 아님(직원·개인용) |
| INVALID_COMPANY | 400 | 토큰 사용자에 `company_code` 없음 |
| COMPANY_NOT_FOUND | 404 | 회사 문서 없음 |
| INVALID_ACTION / INVALID_STEP | 400 | `action` 목록 밖 / `step` 누락·목록 밖(`__proto__` 등 포함) |
| STEP_AUTO_DETECTED | 400 | 감지 가능 단계에 `DONE` |
| STEP_NOT_AVAILABLE | 409 | 구독으로 숨겨진 단계 |
| SERVER_ERROR | 500 | 그 밖(내부 메시지 노출 금지 — `profile/route.ts:55` 처럼 `error.message` 를 그대로 내보내지 않는다) |

## 5. 파일 (모두 200줄 이내, 신규)

`lib/onboarding/steps.ts`(정의·`computeOnboarding`) · `lib/onboarding/detect.ts`(서버 감지 쿼리) · `app/api/companies/onboarding/route.ts` · `hooks/useOnboarding.ts` · `components/dashboard/OnboardingCard.tsx`. 수정: `DashboardContent.tsx`(카드 삽입 한 줄, `:120` 앞), `WorkspaceTabContent.tsx`("첫 설정 다시 보기" 링크), `locales/{ko,en,ja,zh}.json`(키 래칫 확인).

## 6. 테스트할 변형 입력 (vitest, **실패 케이스는 `update/set` 0회 단언**)

1. **모듈 1개만 구독**: `activeModules:{hr:ACTIVE}`, `subscriptionStatus:'ACTIVE'` → 단계 `profile`·`staff` 2개뿐. finance 1개 → `profile`·`opening`. core 없이 sales 만 → `profile` 1개(다음 확인 1).
2. **전 모듈**: 7단계 순서 고정, `remaining` 계산(done·skipped 제외).
3. **체험 중**(`TRIAL`, `activeModules` 없음): `profile`+core 3단계(warehouse·items·clients)만. hr 가 `activeModules` 에 생기면 `staff` 추가.
4. **직원 계정**: role `staff`·`personal`·빈 값 → 403, Firestore 읽기·쓰기 0회. `role:'admin'` 은 통과하되 단계 목록은 master 와 동일(`moduleEntitlement.ts:19` 의 admin 전면 허용을 쓰지 않는다).
5. **진행 중 구독 변경**: core 해지 → 해당 3단계 사라지고 `step_skipped.clients` 는 문서에 남음. 재구독 시 복원. hr 추가 → `remaining` +1, `dismissed_at` 이 있으면 카드는 여전히 숨김(`DISMISSED`) 이지만 REOPEN 후 반영.
6. **이미 데이터가 있는 회사**: 창고 2개·품목·거래처·초대 있음 → 각 단계 `done/detected`, `COMPLETED`. 창고는 있는데 전부 `is_deleted:true` → `warehouse` todo. 창고 25개 중 품목이 21번째에만 → 20개 상한으로 `items` todo(알려진 한계, 코멘트 `ponytail:`).
7. **기초잔액**: `OPENING` 전표가 `reversed_by` 로 역분개됨 → `opening` todo(`opening-balance/route.ts:62-69` 와 같은 판정).
8. **오남용**: 본문에 `company_code`·`master_uid`·`remaining` 을 넣어도 무시. `step:'__proto__'`·`'constructor'`·`'profile.x'` → 400. `action` 소문자·공백 → 400. `DONE` + `items` → 400(쓰기 0). 같은 `DONE approval` 2회 → 시각 유지·쓰기 1회분.
9. **동시성**: 두 `SKIP` 이 서로 다른 단계를 거의 동시에(점 경로라 둘 다 남는지), 같은 단계 `SKIP`/`UNSKIP` 교차(마지막 요청이 이긴다, 오류 없음).
10. **윈도우**: 회사 생성 59일/61일 경계, `created_at` 이 Timestamp·Date·ISO 문자열·없음 4형태(`trialRule.toEpochMs` 재사용), `reopened_at` 있으면 61일도 표시. 없음 → 오래된 회사로 취급.
11. **감지 쿼리 실패**: `Clients` 조회만 reject → 응답 200, `clients` todo, 나머지 정상(전체 500 아님).
12. **GET 은 쓰기 0회**(상태 갱신·`completed_at` 기록 없음 — 조회가 문서를 바꾸지 않는다).
