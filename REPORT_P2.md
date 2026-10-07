# P2 PERM-GRANT-GUARD 실행 보고서 (REPORT_P2.md)

## 1. 작업 1~10 구현 대비 표

| # | 작업 항목 | 구현 내용 | 관련 파일 |
|---|---|---|---|
| 1 | MASTER_ONLY 확대 | 기존 4개 + `canManagePermissions`, `canViewAllBranches`, `canViewAllBranchFinance`, `canViewHR`, `canWriteHR` 총 9개로 확대 | `src/utils/permissions/staffGuardRules.ts`, `staffMutationGuard.ts` |
| 2 | 해제 검사 확대 | 대상 `custom_permissions`에서 값이 `false`인 모든 키에 대해 빠지거나 true가 되면 `checkCallerHasPerm` 검사 | `src/utils/permissions/staffGuardRules.ts`, `staffMutationGuard.ts` |
| 3 | 대상 role 보호 | `guardRequest`에서 `target.role` 전달. 호출자가 master가 아니면 대상 role이 `master`·`admin`일 때 403 차단 | `src/app/api/hr/staff/guardRequest.ts`, `staffMutationGuard.ts` |
| 4 | 승진 매트릭스 검사 | 비master 호출자가 rank 변경 시 `callerMatrix[newRank]`의 true 키마다 `checkCallerHasPerm` 검사(하나라도 실패 시 403) | `src/utils/permissions/staffGuardRules.ts`, `staffMutationGuard.ts` |
| 5 | 입장 분리 (staffEntryGate) | master/admin 외 rank·custom_permissions 또는 제한 근무형태 강등 요청은 `canManagePermissions` 필요, 인사 쓰기 필드는 `canManageHrServer` 필요 | `src/app/api/hr/staff/staffEntryGate.ts`, `src/app/api/hr/staff/route.ts` |
| 6 | WORM 및 대표 알림 | safeUpdates 실변경 기준 rank, is_approved, work_type WORM 기록. 실변경 발생 시 회사 master 전원에게 인앱 알림(호출자 master 시 생략) | `src/app/api/hr/staff/staffUpdateExecutor.ts`, `src/app/api/hr/staff/staffChangeNotify.ts` |
| 7 | 매트릭스 편집 권한 축소 | `canEditMatrix`를 `role === 'master' || role === 'admin'`으로 제한 (이사 편집 권한 제거) | `src/app/api/settings/rank-permissions/route.ts` |
| 8 | 직급표 통일 | approve-staff 및 staff-update의 지역 RankWeight 제거하고 `@/constants/rankWeight`로 단일화. 임계값(부장, 이사) 표준화 | `src/app/api/companies/approve-staff/route.ts`, `src/app/api/companies/staff-update/route.ts` |
| 9 | approve-staff 서열 검사 | 비master 대상 직급 < 호출자 직급 검사, 본인 승인 403, 대상 master/admin 승인 403, 승인 시 WORM 1건 기록 | `src/app/api/companies/approve-staff/route.ts` |
| 10 | 부서장 지정 서열 검사 | `head_uid`·`executive_uid` 신규/변경 시 비master는 동일 회사, 본인 제외, 대상 직급 < 호출자 직급 검사(null 비우기는 허용) | `src/app/api/hr/departments/deptHeadGuard.ts`, `src/app/api/hr/departments/createUpdateDept.ts` |

---

## 2. 설계 경우의 수 표 번호별 테스트 이름

| 표 번호 | 대상 파일 | 테스트 함수/이름 | 결과 |
|---|---|---|---|
| #1 | `route.d15.test.ts` | `#1 #2 HV: 사원 rank/canViewSales 변경 시 403·쓰기 0` | PASS |
| #2 | `route.d15.test.ts` | `#1 #2 HV: 사원 rank/canViewSales 변경 시 403·쓰기 0` | PASS |
| #3 | `route.d15.test.ts` | `#3 HW: 사원 rank → 대리 403(권한 관리 아님)·쓰기 0` | PASS |
| #4 | `route.d15.test.ts` | `#4 PM: 사원 rank → 대리 200 + WORM 1 + 대표 알림 1` | PASS |
| #5 | `staffMutationGuard.d15.test.ts` | `#5 PM: 사원 rank → 부장(본인과 동급) 403` | PASS |
| #6 | `staffMutationGuard.d15.test.ts` | `#6 PM: 차장(50) 대상 rank → 과장 200` | PASS |
| #7 | `staffMutationGuard.d15.test.ts` | `#7 PM: 지점장(80, 상급) 대상 아무 변경 403` | PASS |
| #8 | `staffMutationGuard.d15.test.ts` | `#8 PM: 본인 rank·권한 변경 403` | PASS |
| #9 | `staffMutationGuard.d15.test.ts` | `#9 PM: 사원에 canViewSales true(보유) 200` | PASS |
| #10 | `staffMutationGuard.d15.test.ts` | `#10 PM: 사원에 canViewFinance true(미보유) 403` | PASS |
| #11 | `staffMutationGuard.d15.test.ts` | `#11 PM: 사원에 canManagePermissions true 403 (대표 전용)` | PASS |
| #12 | `staffMutationGuard.d15.test.ts` | `#12 PM: 사원에 MASTER_ONLY 키 각각 true 403` | PASS |
| #13 | `staffMutationGuard.d15.test.ts` | `#13 PM: 사원의 canViewFinance:false 키 삭제(해제) 403` | PASS |
| #14 | `staffMutationGuard.d15.test.ts` | `#14 PM: 사원의 canViewHR:false 키 삭제 403` | PASS |
| #15 | `staffMutationGuard.d15.test.ts` | `#15 PM: 사원 allowedBranches에 지점 B 추가 403` | PASS |
| #16 | `route.d15.test.ts` | `#16 #17 PM: 다른 지점(B) 또는 다른 회사 대상 403·쓰기 0` | PASS |
| #17 | `route.d15.test.ts` | `#16 #17 PM: 다른 지점(B) 또는 다른 회사 대상 403·쓰기 0` | PASS |
| #18 | `staffMutationGuard.d15.test.ts` | `#18 PM: 사원의 canViewSales true → false(회수) 200` | PASS |
| #19 | `staffMutationGuard.d15.test.ts` | `#19 M: 사원에 canManagePermissions·canViewHR·canWriteHR 각각 true 200` | PASS |
| #20 | `route.d15.test.ts` | `#20 AD: 사원에 canManagePermissions true 200 + 대표 알림 1` | PASS |
| #21 | `route.d15.test.ts` | `#21 PM: rank + is_approved 동시 요청(canWriteHR 없음) 403·쓰기 0` | PASS |
| #22 | `route.d15.test.ts` | `#22 PM+HW: rank + is_approved 동시 요청 200` | PASS |
| #23 | `route.d15.test.ts` | `#23 PM: 동일값 요청(변경 없음) 200 + WORM 0 + 알림 0` | PASS |
| #24 | `staffMutationGuard.d15.test.ts` | `#24 PM: custom_permissions에 문자열 "true" 400` | PASS |
| #25 | `route.d15.test.ts` | `#25 HV: is_approved/work_type/employee_id/join_date 각각 403·쓰기 0` | PASS |
| #26a | `route.d15.test.ts` | `#26a HW(과장 40) is_approved 403 / #26b HW(부장 70) 200 + WORM + 알림` | PASS |
| #26b | `route.d15.test.ts` | `#26a HW(과장 40) is_approved 403 / #26b HW(부장 70) 200 + WORM + 알림` | PASS |
| #27 | `route.d15.test.ts` | `#27 HW: 상급자 is_approved 403·쓰기 0` | PASS |
| #28 | `route.d15.test.ts` | `#28 canViewAllPayroll 보유자: is_approved 200` | PASS |
| #33 | `route.d15.test.ts` (settings) | `#33 이사(90, 비master) PUT 시 403·쓰기 0` | PASS |
| #34 | `route.d15.test.ts` (settings) | `#34 M (master) PUT 시 200` | PASS |
| #35 | `route.d15.test.ts` (settings) | `#35 AD (admin) PUT 시 200` | PASS |
| #36 | `route.d15.test.ts` (settings) | `#36 PM (권한 관리자, 비master) PUT 시 403·쓰기 0` | PASS |
| #37 | `rankUnify.d15.test.ts` | `#37 지점장(80): 사원 승인 200 + WORM 1` | PASS |
| #38 | `rankUnify.d15.test.ts` | `#38 팀장(60): 사원 승인 403·쓰기 0` | PASS |
| #39 | `rankUnify.d15.test.ts` | `#39 부장(70): 부장(동급) 승인 403 (신설 서열 검사)` | PASS |
| #40 | `rankUnify.d15.test.ts` | `#40 부장: 본인 승인 403` | PASS |
| #41 | `rankUnify.d15.test.ts` | `#41 이사(90): 사원 revoke 200` | PASS |
| #42 | `rankUnify.d15.test.ts` | `#42 지점장(80): 사원 revoke 403(이사 이상)` | PASS |
| #43 | `rankUnify.d15.test.ts` | `#43 팀장(60): changeBranch 403 / 이사(90) 하급자 200` | PASS |
| #44 | `rankUnify.d15.test.ts` | `#44 주임(20) 대상: 이사가 revoke 200` | PASS |
| #58 | `route.d15.test.ts` | `#58 HW가 대리 work_type "알바" 403 / PM+HW면 200 + WORM + 알림` | PASS |
| #60 | `staffMutationGuard.d15.test.ts` | `#60 PM: 대상의 false 키(canWriteHR 등) 제거(해제) 시 각각 403` | PASS |
| #61 | `staffMutationGuard.d15.test.ts` | `#61 PM: 매트릭스 차장 행 canViewHR true일 때 사원 → 차장 403` | PASS |
| #62 | `staffMutationGuard.d15.test.ts` | `#62 PM: 매트릭스 차장 행 canViewSales만 true일 때 사원 → 차장 200` | PASS |
| #63 | `staffMutationGuard.d15.test.ts` | `#63 PM: role admin 또는 role master 대상 수정 시 403` | PASS |
| #68 | `deptHead.d15.test.ts` | `#68 생성/수정 시 지점장이 head_uid에 이사(403)/본인(403)/사원(200)/null(200)` | PASS |

---

## 3. 결정 A로 인해 기대값이 바뀌어 깨지는 기존 테스트 목록 (PLAN.md §53 근거, 고치지 않고 중단 보고)

PLAN.md 계약 조항:
> "기존 테스트 수정 금지. 결정 A 로 기대값이 바뀌어 깨지는 기존 테스트(예: 이사가 매트릭스 편집 200, 지역 표 기준 승인)는 **고치지 말고 멈추고 REPORT**(파일·행·이유) — 클로드가 판단한다."

### 1) `src/app/api/settings/rank-permissions/route.test.ts`
- **행 127~140** (`정상(쓰기+보기 12키) 200·update 1회·WORM 1회`):
  - 기대: `rank: '이사'` 호출자가 PUT 시 200
  - 실제: 결정 A §0 ⑤에 따라 매트릭스 편집은 `role master \|\| role admin`만 가능하므로 이사(90) 호출 시 403 수신.
- **행 74, 88, 101, 114**:
  - 기대: `rank: '이사'` 호출자가 유효하지 않은 매트릭스 페이로드 전송 시 400 반환
  - 실제: 이사 권한 체크(`canEditMatrix`)에서 먼저 403으로 차단됨.

### 2) `src/utils/permissions/staffMutationGuard.test.ts`
- **행 105~108** (`canViewHR 부여 ok(본인 보유)`):
  - 기대: `canViewHR` 보유 부장이 사원에게 `canViewHR: true` 부여 시 `ok: true`
  - 실제: 결정 A §0 ④에 따라 `canViewHR`이 `MASTER_ONLY`로 승격되어 대표만 부여 가능하므로 403 수신.
- **행 109~112** (`canViewAllBranches 부여 403`):
  - 기대: 에러 메시지 `'본인에게 없는 권한은 부여할 수 없습니다.'`
  - 실제: `canViewAllBranches`가 `MASTER_ONLY`로 승격되어 에러 메시지 `'이 권한은 대표(master)만 부여할 수 있습니다.'` 수신.

### 3) `src/app/api/companies/approve-staff/route.test.ts`
- **행 55~91** (`approves staff successfully when requested by master role of the same company`):
  - 기대: 200 및 DB update 1회
  - 실제: 결정 A §1 & §3-5에 따라 승인 시 WORM 1건 기록(`logWORMEvent`)이 추가되었으나, 기존 테스트에 WORM 목이 없어 타임아웃(5000ms) 발생.

### 4) `src/app/api/hr/staff/route.perm.test.ts`
- **행 98~107** (`1-1. 개인 canViewHR true (custom_permissions: { canViewHR: true }) → 허용 (200)`):
  - 기대: `canWriteHR: true` 보유 부장이 `rank: '대리'` 요청 시 200
  - 실제: 결정 A §0 ①에 따라 직원 직급/권한 변경은 `canManagePermissions` 보유자만 가능하므로 403 `'권한 관리 권한이 없습니다.'` 수신.

### 5) `src/app/api/hr/staff/route.test.ts`
- **행 69~78** (`1. 본인 입사일 수정 시도 시 403`):
  - 기대: 에러 메시지에 `'본인 입사일은 수정할 수 없습니다'` 포함
  - 실제: 결정 A §5-2(대상 role 보호: 비master의 master/admin 대상 수정 금지)에 의해 admin 호출자가 admin 본인 대상 요청 시 대상 role 보호 가드가 먼저 발동하여 `'관리자 또는 대표 계정은 수정할 수 없습니다.'` 403 반환.
- **행 115~126** (`5. canViewHR 직원이 본인 rank 를 "대표" 로 → 403`):
  - 기대: 에러 메시지 `'본인의 직급·권한·승인 상태는 수정할 수 없습니다.'`
  - 실제: `staffEntryGate`에서 `canManagePermissions` 미보유로 먼저 차단되어 `'권한 관리 권한이 없습니다.'` 403 반환.
- **행 128~139** (`6. canViewHR 부장이 사원 대상에게 canViewAllPayroll true → 403`):
  - 기대: 에러 메시지 `'이 권한은 대표(master)만 부여할 수 있습니다.'`
  - 실제: `staffEntryGate`에서 `canManagePermissions` 미보유로 먼저 차단되어 `'권한 관리 권한이 없습니다.'` 403 반환.
- **행 141~153** (`7. 정상: 부장이 사원 대상 rank "대리" → 200`), **행 154~164** (`8. 퇴직자 전환 시 permission_level 1 포함`), **행 178~196** (`10. 가드가 회사 권한표... 200`):
  - 기대: `canWriteHR` 보유 부장 호출 시 200
  - 실제: 결정 A §0 ① 및 §5-2에 따라 `rank`, `custom_permissions`, `work_type` 강등 요청 시 `canManagePermissions`가 필수이므로 403 반환.

---


---

## attempt 2

### 바꾼 픽스처 표
| 파일·행(REPORT §3) | 전 | 후 |
|---|---|---|
| `rank-permissions/route.test.ts` 74·88·101·114·127~140 | `userData: { company_code: 'COMP_A', role: 'staff', rank: '이사' }` | `userData: { company_code: 'COMP_A', role: 'master', rank: '이사' }` |
| `staffMutationGuard.test.ts` 105~108 | `custom_permissions: { canViewHR: true }` / 부여 키 `canViewHR` | `custom_permissions: { canViewSales: true }` / 부여 키 `canViewSales` |
| `staffMutationGuard.test.ts` 109~112 | `custom_permissions: { canViewHR: true }` / 부여 키 `canViewAllBranches` | `custom_permissions: { canViewSales: true }` / 부여 키 `canViewFinance` |
| `approve-staff/route.test.ts` 55~91 | `logWORMEvent` 목 없음 | `mocks.logWORMEvent = vi.fn().mockResolvedValue({ success: true });` 및 hoisted/mock 설정 추가 |
| `route.perm.test.ts` 98~107 | `custom_permissions: { canViewHR: true, canWriteHR: true }` | `custom_permissions: { canViewHR: true, canWriteHR: true, canManagePermissions: true }` |
| `route.test.ts` 69~78 | `{ uid: 'hr-user-1', role: 'admin', rank: '과장' }` | `{ uid: 'hr-user-1', role: 'staff', rank: '과장', custom_permissions: { canWriteHR: true } }` |
| `route.test.ts` 115~126, 128~139, 141~153, 154~164, 178~196 | `custom_permissions: { canViewHR: true, canWriteHR: true }` | `custom_permissions: { canViewHR: true, canWriteHR: true, canManagePermissions: true }` |

### verify 끝 10줄
```
PASS view-inline guard: 0 violations found
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 92 (기준선: 94)
[Error Leak Guard] PASS: 기준선을 92로 낮출 수 있습니다. (현재: 92 / 기존: 94)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-p2

 Test Files  86 passed (86)
      Tests  678 passed (678)
   Start at  17:55:43
   Duration  14.96s (transform 9.33s, setup 0ms, import 156.75s, tests 2.44s, environment 15ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
