# SPEC — 직원 엑셀 일괄 등록

## 0. 현황 (2026-10-02 코드 조사, 읽기 전용)

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 가입 | 클라이언트가 Auth 계정 생성 → 토큰으로 `register-staff` 호출. 실패 시 Auth 계정 삭제 | `register-staff/hooks/useRegisterStaffForm.ts:58,67,100-102` |
| 가입 API | 트랜잭션: Users 존재 확인(`ALREADY_REGISTERED`) → `BR-` 코드면 지점 해석 → 회사·PERSONAL·`is_blocked` 검사 | `src/app/api/auth/register-staff/route.ts:33-73` |
| 정원 | `currentStaffCount`(0이면 Users 개수) `>= getPlanLimits().maxStaff` → `LIMIT_EXCEEDED` 403, 통과 시 +1 | `route.ts:76-95`, `src/lib/planLimits.ts` |
| 생성 필드 | uid,email,company_code,company_name,branch,role:'staff',rank:'사원',custom_permissions:{},user_name,permission_level:1,is_approved:false,joined_at,sessionId,marketing_* | `route.ts:100-116` |
| 승인 | 대표 또는 직급 가중치 6(부장) 이상, 같은 회사, `is_approved:true` 로 갱신 | `src/app/api/companies/approve-staff/route.ts:37-66` |
| HR 편집 | `canManageHrServer` → `allowedKeys`(rank,employee_id,join_date,…). 사번 중복 검사는 Users 쿼리 | `src/app/api/hr/staff/route.ts:32,76,124-141` |
| 입사일 검증 | `YYYY-MM-DD`, 실존 일자, 1950-01-01 ~ 오늘+31일 (KST) | `hr/staff/route.ts:88-121` |
| 직급→레벨 | `RANK_PERMISSION_LEVELS`(대표 99, 이사 9 … 사원 1) | `src/lib/noticePermission.ts:8-` |
| 엑셀 읽기 | `worksheetToJson(ws,{headerRowIndex})` — 첫 행 헤더 문자열→값. 빈 행 제외 | `src/lib/excel/exceljsRead.ts:64-126` |
| 파일 검증 | 10MB, `.xlsx/.xls`, MIME, 매직바이트, `MAX_SHEETS` 20, `MAX_ROWS` 10000, `BATCH_CHUNK_SIZE` 400 | `src/lib/excelValidation.ts:1-10,39-78` |
| 업로드 라우트 선례 | multipart `formData` → 검증 → `exceljs` 동적 import → `worksheetToJson` | `src/app/api/inventory/excel-import/route.ts:34-70` |
| 다운로드 | 클라이언트 `downloadWorkbook(workbook, filename)` | `src/lib/excel/downloadWorkbook.ts:1` |
| 규칙 | `Companies/{cc}/**` 쓰기 전면 거부(admin SDK만). `StaffInvites` 읽기 규칙은 **없음 → 기본 거부** | `firestore.rules:5-9` |
| 인원 과금 | `maxStaff` 한 곳. 모듈형만 `5 + 모듈×5 + extraStaffSlots` | `src/lib/planLimits.ts:98-105` |
| KST | `toKstDateString()` | `src/lib/kst.ts:35` |

## 1. 데이터 모델 — `Companies/{cc}/StaffInvites/{inviteId}`

inviteId = Firestore 자동 ID. **서버(admin SDK)만 읽고 쓴다.** 클라이언트 규칙 변경 없음(규칙 배포 불필요). 구현 시 `grep StaffInvites firestore.rules` 0건과 rules-parity 게이트 통과를 확인한다.

| 필드 | 타입 | 설명 |
|---|---|---|
| name | string | 필수, 1~50자 |
| email | string? | 참고용. **매칭에 쓰지 않는다** |
| phone | string? | 숫자만 저장(`010-…` 하이픈 제거), 9~11자리 |
| rank | string | 허용: 사원·주임·대리·과장·차장·팀장·부장. 빈 값 = '사원'. 호출자 직급 이상은 거부(§3) |
| department | string? | 자유 문자열 (Users.department 와 동일 관례, `severance/provision/route.ts:45`) |
| join_date | string? | KST `YYYY-MM-DD`. `Users.join_date` 와 같은 이름·같은 검증 |
| employee_id | string? | 사번. `Users.employee_id` 와 같은 이름(SYNTHESIS 의 employee_no 대신 기존 필드명 사용) |
| code_hash | string | sha256(정규화된 코드). 원문 저장 금지 |
| status | PENDING \| ACCEPTED \| EXPIRED \| CANCELED | 만료는 `expires_at < now` 로 **읽을 때 계산**(스케줄러 없음). 저장값 EXPIRED 는 재발급·목록 조회 시 정리 |
| expires_at | Timestamp | 발급 + 30일 |
| created_by, created_at | uid, Timestamp | |
| accepted_uid?, accepted_at? | | 가입 완료 시 |

(join_date 는 hire_date 가 아니다 — SYNTHESIS 표기는 기존 Users 필드명으로 정정.)

## 2. 초대 코드

- 8자, 알파벳 `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`(0/O/1/I 제외, 32종), `crypto.randomInt`. 조합 약 1.1×10¹².
- 입력 정규화: 공백·하이픈 제거, 대문자. 표시는 `ABCD-EFGH`.
- 조회는 회사 하위 `where('code_hash','==',h)` 단일 필드 쿼리(자동 인덱스, 복합 인덱스 불필요). 회사 밖 코드는 찾을 수 없다.
- 가입 링크: `/{lang}/register-staff?cc={회사코드}&invite={코드}` (실제 가입 화면 = `src/app/[lang]/register-staff`; `/signup` 경로는 없다). 현재 가입 화면은 쿼리를 읽지 않으므로 `cc`·`invite` 를 읽어 회사 코드 칸 고정·초대 코드 칸 채움이 필요하다. 프록시 허용 경로에 이미 있음(`src/proxy.ts:7`).

## 3. API (모두 `verifyUser` + `canManageHrServer`, 회사 코드는 `auth.userData.company_code` 에서만)

### 3-1. POST `/api/hr/staff-invites/import` (multipart)
필드: `file`(xlsx), `mode`=`preview`|`commit`. 파일 검증은 `validateSpreadsheetFile`+`validateMagicBytes` 재사용, 행 상한은 **400**(`BATCH_CHUNK_SIZE`, 한 트랜잭션 쓰기 ≤500 한도 때문). commit 은 같은 파일을 다시 올린다(서버에 미리보기 상태를 저장하지 않는다).

열 별칭(첫 행 헤더, 공백 제거·소문자 비교): 이름=`이름|성명|name` / 이메일=`이메일|email` / 휴대폰=`휴대폰|전화|연락처|phone` / 직급=`직급|rank` / 부서=`부서|department` / 입사일=`입사일|입사일자|join_date` / 사번=`사번|employee_id`. `주민등록번호|주민번호|계좌|계좌번호` 열은 값을 읽지 않고 응답 `ignoredColumns` 에만 올린다.

preview 응답 200:
```json
{ "mode":"preview","total":3,"valid":2,"invalid":1,
  "seat":{"max":10,"current":4,"pending":2,"adding":2,"remaining":2},
  "ignoredColumns":["주민등록번호"],
  "rows":[
   {"row":2,"ok":true,"data":{"name":"김민수","rank":"대리","department":"영업","join_date":"2023-03-02","employee_id":"A-102","phone":"01012345678"}},
   {"row":4,"ok":false,"errors":[{"code":"NAME_REQUIRED","message":"이름이 비었습니다."}]}]}
```
commit 성공 201 (원문 코드는 **이 응답에서만 한 번**):
```json
{ "mode":"commit","created":2,"expires_at":"2026-11-01",
  "items":[{"inviteId":"a1","row":2,"name":"김민수","code":"K7QX9M2P","link":"https://…/ko/register-staff?cc=ACME&invite=K7QX9M2P"}] }
```
commit 은 **전부 아니면 전무**: 한 행이라도 오류면 400 `ROW_ERRORS`(rows 포함)이고 쓰기 0건. 정원은 트랜잭션 안에서 `현재 직원(currentStaffCount, 0이면 Users 개수) + 유효 대기 초대 + 이번 신규 ≤ maxStaff` 확인, 아니면 400 `SEAT_LIMIT`(`seat` 포함). 중복(사번)은 같은 트랜잭션에서 Users·PENDING 초대 양쪽을 조회한다.

### 3-2. GET `/api/hr/staff-invites?status=`
→ `{ "items":[{"inviteId","name","rank","department","join_date","employee_id","status","expires_at","created_at","accepted_at"}] }`. `code_hash`·코드 원문은 절대 내려주지 않는다. 만료 계산값을 status 로 반환.

### 3-3. POST `/api/hr/staff-invites/{id}/reissue`
PENDING 또는 만료된 초대만. 새 코드 발급(이전 해시 폐기)·`expires_at` 재연장·status PENDING. 만료였다면 정원 재확인(`SEAT_LIMIT` 가능). 응답 `{inviteId,code,link,expires_at}`. ACCEPTED/CANCELED → 409 `INVITE_NOT_REISSUABLE`.

### 3-4. POST `/api/hr/staff-invites/{id}/cancel`
PENDING 만 → CANCELED(정원 반환). 이미 ACCEPTED → 409 `INVITE_ALREADY_ACCEPTED`. 응답 `{success:true}`.

공통: 다른 회사 inviteId → 404(존재 노출 안 함). 직급 규칙: 대표·이사·지점장은 일괄 등록 불가(상향은 `hr/staff` 편집), 호출자 직급 가중치(`src/constants/rankWeight.ts`) 이상 직급은 `RANK_NOT_ALLOWED` — 권한 상승 경로 차단(대표·master 호출자는 부장까지).

## 4. register-staff 변경 (`src/app/api/auth/register-staff/route.ts`)

선택 필드 `invite_code`. **없으면 기존 동작 + 정원 계산에 유효 대기 초대 수를 더한다**(`currentStaffCount + pending >= maxStaff` → `LIMIT_EXCEEDED`; 안 그러면 일반 가입이 예약석을 가져간다).
있으면 같은 `runTransaction` 안에서:
1. `actualCompanyCode`(BR- 해석 후) 하위에서 `code_hash` 조회 → 없으면 `INVALID_INVITE` 400.
2. status 가 PENDING 이 아니면 `INVITE_USED`(ACCEPTED) 409 / `INVITE_CANCELED` 400. `expires_at < now` → `INVITE_EXPIRED` 400.
3. 정원: 유효 대기 초대 수에서 **이 초대 1건을 뺀** 값 + `currentStaffCount` `>= maxStaff` 이면 `LIMIT_EXCEEDED`. 통과 시 `currentStaffCount + 1`.
4. Users 생성: 기존 필드 + `user_name`=명부 이름, `rank`, `permission_level=RANK_PERMISSION_LEVELS[rank]`, `department`, `join_date`, `employee_id`, `phone`, **`is_approved:true`**, `invited_via: inviteId`. 초대 → `ACCEPTED`, `accepted_uid`, `accepted_at`.
5. 코드가 틀리면 일반 가입으로 떨어지지 않는다. 클라이언트는 실패 시 방금 만든 Auth 계정을 삭제한다(기존 흐름 유지).
- 사번 충돌: commit 이후 같은 사번이 수동으로 Users 에 생겼다면 `DUPLICATE_EMPLOYEE_ID` 409 로 가입 거부(초대는 PENDING 유지, 관리자가 정리).

## 5. 오류 코드

| code | HTTP | 발생 |
|---|---|---|
| NAME_REQUIRED / NAME_TOO_LONG | 행 오류 | 이름 비었음/50자 초과 |
| DATE_INVALID | 행 오류 | 입사일 형식·실존·범위 위반 |
| RANK_UNKNOWN / RANK_NOT_ALLOWED | 행 오류 | 목록 밖/대표·이사·지점장/호출자 이상 |
| DUPLICATE_IN_FILE / DUPLICATE_EMPLOYEE_ID / DUPLICATE_PENDING | 행 오류 | 파일 내 중복 사번 / Users·대기 초대에 사번 존재 / 같은 이름+휴대폰 대기 초대 |
| PHONE_INVALID | 행 오류 | 숫자 9~11자리 아님 |
| ROW_ERRORS | 400 | commit 에 오류 행 존재 |
| FILE_INVALID / TOO_MANY_ROWS / NO_ROWS | 400 | 파일 검증 실패 / 400행 초과 / 데이터 행 0 |
| SEAT_LIMIT | 400 | 정원 초과 (commit·reissue) |
| 403 FORBIDDEN | 403 | `canManageHrServer` 아님 |
| INVALID_INVITE / INVITE_EXPIRED / INVITE_CANCELED | 400 | 가입 시 |
| INVITE_USED / DUPLICATE_EMPLOYEE_ID | 409 | 재사용 코드 / 사번 충돌 |

## 6. 테스트해야 할 변형 입력 (vitest, 쓰기 0건 단언 포함)

1. 빈 이름 / 공백만 / 51자 이름. 2. 파일 내 중복 사번, 기존 직원과 중복 사번, 대기 초대와 중복 사번(대소문자·앞뒤 공백 차이 포함).
3. 정원: 정확히 꽉 참(=통과), +1(=SEAT_LIMIT, **Invites 쓰기 0회·company 문서 불변**), 대기 초대가 정원을 차지한 상태에서 일반 가입 거부.
4. 만료 코드(`expires_at` 과거) 가입 → INVITE_EXPIRED, reissue 후 가입 성공. 5. 취소된 코드. 6. 다른 회사 코드(회사 A 코드로 B 의 company_code 가입) → INVALID_INVITE.
7. 재사용 코드(ACCEPTED) → 409, 두 번째 Users 문서 없음. 8. **동시 가입 2건 같은 코드**: 하나만 성공, 정원 +1 정확히 1회, 나머지 409.
9. 입사일 `2024/01/01`·`2099-12-31`·`2023-02-30`·엑셀 Date 셀·숫자 시리얼. 10. 직급 `대표`·`이사`·`지점장`·호출자보다 높은 직급·빈 값.
11. 주민번호 열 포함 파일 → 값이 어떤 문서에도 없음(ignoredColumns 만). 12. 10MB 초과·위조 확장자·매직바이트 불일치·401행 초과.
13. 권한 없는 사용자 403, 토큰 없음 401, 다른 회사 inviteId 로 reissue/cancel → 404. 14. 응답·GET 목록에 `code_hash` 부재.
15. commit 두 번 연속(같은 파일) → 두 번째는 DUPLICATE_* 로 전체 거부(중복 초대 0건).
