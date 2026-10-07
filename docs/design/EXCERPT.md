# 권한 부여 구조 정비 설계 (D-15, 사장님 결정 A) — 2026-10-07

> 근거: `PERM_WRITERS_SURVEY_20261007.md`(전수 조사, 클로드가 핵심 경로 코드로 재확인), 업계 조사(SAP B1·Google: 최고관리자만 / BC: 별도 SECURITY 세트 + 본인 보유 이내 / NetSuite: 별도 권한 기본 미부여).
> 사장님 지시: "세세하게, 빠뜨리지 말고, 여러 경우의 수".
> 이 문서가 계약 P1~P4 의 기준이다. 계약은 이 문서의 **§3 경우의 수 표를 테스트로 옮긴다.**

## 0. 결정 A (사장님) 와 클로드 세부 확정

| # | 사장님 결정 A | 클로드 세부 확정(기술) |
|---|---|---|
| ① | 직원 직급·권한 수정은 "권한 관리" 보유자만, "인사 보기"는 보기만 | 새 키 2개. **`canManagePermissions`**(직원 rank·custom_permissions 변경) / **`canWriteHR`**(인사 쓰기: 교육·계약·채용·연차 조정·근무형태·사번·입사일·승인·WBS 승인). 다른 모듈의 보기/쓰기 쌍(`canViewFinance`/`canWriteFinance`)과 같은 구조. `canViewHR` 는 **보기만** |
| ② | "권한 관리"는 대표만 부여, 재위임 불가 | `canManagePermissions` 를 MASTER_ONLY 에. 권한 관리자는 이 키를 남에게 못 준다(MASTER_ONLY 라서 자동) |
| ③ | 권한 관리자는 기존 규칙 유지 | 본인 보유 권한만·하급자만·자기 지점만·본인 수정 금지·본인 직급 이상 승진 금지 — `guardStaffMutation` 그대로 |
| ④ | 대표만 부여: 전 지점 보기·전사 재무 보기·인사 보기·권한 관리 | MASTER_ONLY = 기존 4개(`canViewAllPayroll`·`canRollbackWORM`·`canManageBranches`·`canManageSettings`) + **`canManagePermissions`·`canViewAllBranches`·`canViewAllBranchFinance`(D-13 신설 키, 이번엔 키만 등록·부여 제한, 사용처는 지점 격리 계약)·`canViewHR`·`canWriteHR`**. `canWriteHR` 는 `canViewHR` 의 상위라 같이 대표 전용(클로드 판단) |
| ⑤ | 직급별 기본 권한표 편집은 대표만 | `canEditMatrix` = master·admin 만(이사 제거). **매트릭스로 MASTER_ONLY 키를 켜는 것도 대표만 가능하므로 우회 없음** |
| ⑥ | 권한·직급 변경 시 대표 알림 | hr/staff 에서 rank·custom_permissions·is_approved 가 실제로 바뀌면 회사 master 전원(Users role master, 같은 company_code)에게 인앱 알림, `recipients` 명시. 호출자가 master 본인이면 알림 생략 |

## 1. 범위 — 경로별 처리 (조사 문서 §2 번호)

| 경로 | 지금 | 바꿀 것 | 계약 |
|---|---|---|---|
| #1 hr/staff POST | 입장 = `canManageHrServer`(=canViewHR 보기 키) | 입장: rank·custom_permissions 변경 → master·admin·`canManagePermissions` / 그 외 필드(is_approved·work_type·employee_id·join_date) → master·admin·`canWriteHR`·`canViewAllPayroll`(기존 호환) / 둘 다 보내면 둘 다 필요. **rank·is_approved 변경에도 WORM**(지금은 custom_permissions 만). 실제 변경 시 대표 알림. rank 변경 시 Auth claim `rankWeight` 갱신(기존 claims 보존 merge) | P1 |
| `canManageHrServer` 소비 6곳(education·leave/adjust·contracts·recruiting·wbs-timesheet·staff) | 보기 키로 쓰기 허용 | 쓰기 판정은 새 `canWriteHrServer`(master·admin·`canWriteHR`·`canViewAllPayroll`), 보기 판정은 `canViewHrServer`. recruiting 의 `resolveViewPermission(…'canViewHR')` 로 쓰기 허용하던 것 제거 | P1 |
| 클라이언트 `canManageHr` 7곳 | canViewHR 로 버튼 노출 | `canWriteHR` 기준(서버와 같은 식) | P1 |
| approval/doc:112·verify:50 `userData.canViewHR`(최상위, 항상 false) | 죽은 판정 | `custom_permissions` 기준 `hasPermission(…,'canViewHR')` 로 — **결과가 넓어지는 변경이므로 대상 문서·조건을 그대로 두고 키 위치만 바로잡는다** | P1 |
| guardStaffMutation | MASTER_ONLY 4개 | §0 ④ 목록. 그 외 로직 그대로 | P2 |
| #2 rank-permissions PUT | 이사 이상 편집 | master·admin 만 | P2 |
| #11 approve-staff, #12 staff-update | 지역 직급표(주임·팀장·지점장 누락 → 1) | `constants/rankWeight.ts` 로 통일. 임계값 환산: approve `>=6` → `>= RankWeight['부장']`(70), staff-update `isDirectorOrAbove >=7` → `>= RankWeight['이사']`(90), `isManagerOrAbove >=6` → `>= RankWeight['부장']`. approve-staff 에 **대상 서열(하급자만)·본인 승인 금지** 추가, WORM 추가 | P2 |
| #9 create-personal | 회사 소속이어도 덮어씀 | `company_code` 가 있고 `!== uid` 면 409 `ALREADY_IN_COMPANY`(먼저 회사 나가기). 쓰기 0 | P3 |
| #15 recover-account | 무로그 통째 승계 | 동작 유지 + 병합 성공 시 WORM(대상 회사, operator=새 uid, before/after 의 uid·role·rank·company_code·custom_permissions 키 목록) + 그 회사 master 알림. **role master 문서 승계는 그대로 허용(본인 복구)** | P3 |
| #13 leave-company, #14 companies/delete, #12 revoke | moduleAccess·dept_ids 잔존 | 셋 다 `moduleAccess: {}`·`dept_ids: []`·`allowedBranches` 포함 custom_permissions `{}` 정리 | P3 |
| #19 WORM rollback | `docPath.includes(company_code)` | `docPath.startsWith(\`Companies/${company_code}/\`)` 또는 `=== \`Companies/${company_code}\`` | P3 |
| 관리자앱 users/[uid] PATCH | rank·permission_level·company_code 무검증, 일반 관리자 가능 | rank ∈ RankWeight(관리자앱 복사본) 아니면 400, permission_level 은 rank 에서 계산(요청값 무시), company_code 변경은 superAdmin 만 + 대상 회사 존재 확인, 변경 전후를 logAuditEvent | P4 |

**범위 밖(이번에 안 함, 이유)**: set-claims 라우트 자체(master·admin 전용·같은 회사·가중치 상한 — 문제 없음, P1 이 자동 갱신으로 대체 보완) / register-staff·register-master·join(신규 가입 기본값 — 권한 없음·미승인 기본, 위험 없음) / 초대 3종(master·admin 전용, 직급 상한 있음) / Admins·role·claim 3중 신원 정리(플랫폼 관리자 체계 — 별도 설계 필요, 이번 결정과 독립) / 오프라인 스크립트 4개(운영 실행 없음).

## 2. 키 정의 (P1 이 만든다)

| 키 | 종류 | 매트릭스 | 부여 | 의미 |
|---|---|---|---|---|
| `canViewHR` | 보기 | 있음(기존) | 대표만(④) | 인사 화면·문서 읽기 |
| `canWriteHR` | 쓰기 | **없음**(개인 부여만 — 매트릭스 스키마 12키 그대로, 관리자앱 rules-parity·스키마 영향 0) | 대표만 | 인사 쓰기(§1 표) |
| `canManagePermissions` | 관리 | 없음 | 대표만, 재위임 불가 | 하급자 rank·custom_permissions 변경(③ 규칙 안에서) |
| `canViewAllBranchFinance` | 보기 범위 | 없음 | 대표만 | (D-13) 지점 격리 계약에서 사용. 이번엔 타입·MASTER_ONLY 등록만 |

기존 호환: `canViewAllPayroll`(대표 전용) 보유자는 지금처럼 인사 쓰기 가능(급여 전권자). `canViewHR` 만 가진 기존 사용자는 **인사 쓰기를 잃는다** — 운영 고객 0명(DPA1 계약 기록)이라 이전 작업 없음, 사장님 결정 A 의 의도된 결과.

## 3. 경우의 수 표 (테스트로 옮길 것)

행위자: **M**=대표(master) / **AD**=admin / **PM**=권한 관리자(`canManagePermissions`, 부장 70, 지점 A, 보유: canViewSales·canWriteSales) / **HW**=인사 쓰기(`canWriteHR`, 과장 40) / **HV**=인사 보기만(`canViewHR`, 과장 40) / **E**=일반(대리 30). 대상: 사원(10) 지점 A 동일 회사(달리 적지 않으면).

### 3-1. hr/staff — rank·custom_permissions
| # | 행위자 | 요청 | 기대 | 쓰기 |
|---|---|---|---|---|
| 1 | HV | 사원 rank → 대리 | 403 | 0 |
| 2 | HV | 사원에 canViewSales true | 403 | 0 |
| 3 | HW | 사원 rank → 대리 | 403(권한 관리 아님) | 0 |
| 4 | PM | 사원 rank → 대리 | 200 + WORM 1 + 대표 알림 1 + claim rankWeight 갱신 | 1 |
| 5 | PM | 사원 rank → 부장(본인과 동급) | 403 | 0 |
| 6 | PM | 차장(50) 대상 rank → 과장 | 200(하급자) | 1 |
| 7 | PM | 지점장(80, 상급) 대상 아무 변경 | 403 | 0 |
| 8 | PM | 본인 rank·권한 변경 | 403 | 0 |
| 9 | PM | 사원에 canViewSales true(보유) | 200 | 1 |
| 10 | PM | 사원에 canViewFinance true(미보유) | 403 | 0 |
| 11 | PM | 사원에 canManagePermissions true | 403(대표 전용 → 재위임 불가) | 0 |
| 12 | PM | 사원에 canViewHR / canWriteHR / canViewAllBranches / canViewAllBranchFinance / canViewAllPayroll true — **각각** | 403 | 0 |
| 13 | PM | 사원의 기존 `canViewFinance:false` 를 키 삭제(차단 해제) | 403(미보유 키 해제) | 0 |
| 14 | PM | 사원의 `canViewHR:false` 를 키 삭제 | 403(대표 전용 키 해제) | 0 |
| 15 | PM | 사원 allowedBranches 에 지점 B 추가(PM 은 A 만) | 403 | 0 |
| 16 | PM | 다른 지점(B) 사원 변경 | 403 | 0 |
| 17 | PM | 다른 회사 직원 | 403 | 0 |
| 18 | PM | 사원의 canViewSales true → false(회수) | 200 | 1 |
| 19 | M | 사원에 canManagePermissions·canViewHR·canWriteHR 각각 true | 200, 알림 생략(본인이 대표) | 1 |
| 20 | AD | 위 19 와 같음 | 200, 대표 알림 1 | 1 |
| 21 | PM | rank·custom_permissions·is_approved 를 한 요청에(canWriteHR 없음) | 403(쓰기 필드 권한 없음), 부분 쓰기 0 | 0 |
| 22 | PM+HW(둘 다 보유) | 21 과 같음 | 200 | 1 |
| 23 | PM | 값이 그대로인 요청(변경 없음) | 200, WORM·알림 0 | 0 또는 동일값 |
| 24 | PM | custom_permissions 에 문자열 "true" | 400 | 0 |

### 3-2. hr/staff — 인사 쓰기 필드
| # | 행위자 | 요청 | 기대 |
|---|---|---|---|
| 25 | HV | is_approved / work_type / employee_id / join_date 각각 | 403·쓰기 0 |
| 26 | HW | is_approved false→true(사원) | 200 + WORM + 대표 알림 |
| 27 | HW | 상급자 is_approved | 403 |
| 28 | `canViewAllPayroll` 보유(대표가 준 사람) | is_approved | 200(기존 호환) |

### 3-3. 인사 쓰기 라우트 6곳 (각 라우트마다)
| # | 행위자 | 기대 |
|---|---|---|
| 29 | HV | 쓰기 동작 403·쓰기 0, 보기(GET) 200 |
| 30 | HW | 쓰기 200 |
| 31 | 매트릭스로 canViewHR 만 켜진 직급(개인 부여 없음) | recruiting 포함 쓰기 403 |
| 32 | E | 보기 403(또는 기존 보기 규칙대로), 쓰기 403 |

### 3-4. 매트릭스(rank-permissions PUT)
| # | 행위자 | 기대 |
|---|---|---|
| 33 | 이사(90, 비master) | 403·쓰기 0 |
| 34 | M | 200 |
| 35 | AD | 200 |
| 36 | PM | 403 |

### 3-5. approve-staff / staff-update (직급표 통일)
| # | 행위자 | 요청 | 기대 |
|---|---|---|---|
| 37 | 지점장(80) | 사원 승인 | 200 (지금은 403 — 회귀 수정) |
| 38 | 팀장(60) | 사원 승인 | 403 |
| 39 | 부장(70) | 부장(동급) 승인 | 403 (신설 서열 검사) |
| 40 | 부장 | 본인 승인 | 403 |
| 41 | 이사(90) | 사원 revoke | 200 |
| 42 | 지점장(80) | 사원 revoke | 403(이사 이상) |
| 43 | 팀장(60) | changeBranch | 403 / 이사(90) 하급자 200 |
| 44 | 주임(20)이 대상 | 이사가 revoke | 200 (지금은 주임이 1 로 떨어져 판정은 같지만 표 통일 확인) |

### 3-6. 이탈·복구·기타 (P3)
| # | 경로 | 상황 | 기대 |
|---|---|---|---|
| 45 | create-personal | 회사 X 소속 직원(company_code X) | 409 ALREADY_IN_COMPANY·Users 쓰기 0·Companies 생성 0 |
| 46 | create-personal | company_code 없음 | 200(지금 동작) |
| 47 | create-personal | company_code === uid(이미 개인) | 200(멱등, 지금 동작) |
| 48 | recover-account | 같은 인증 이메일의 staff 문서 승계 | 200 + 대상 회사 WORM 1 + 그 회사 master 알림 1 |
| 49 | recover-account | 승계 대상 없음 | WORM 0·알림 0 |
| 50 | leave-company / delete / revoke | moduleAccess·dept_ids 있던 사용자 | 셋 다 `moduleAccess {}`·`dept_ids []`·`custom_permissions {}` |
| 51 | WORM rollback | docPath `Companies/OTHER_X_Companies/{cc}/…`·`Users/{uid}`(cc 부분문자열 포함) | 400·쓰기 0 |
| 52 | WORM rollback | `Companies/{cc}/Items/1` | 기존대로 진행 |

### 3-7. 관리자앱 users/[uid] PATCH (P4)
| # | 행위자 | 요청 | 기대 |
|---|---|---|---|
| 53 | 일반 관리자 | rank "회장"(표에 없음) | 400·쓰기 0 |
| 54 | 일반 관리자 | rank "과장" + permission_level 99 | 200, 저장 permission_level = 과장 값(요청 99 무시) |
| 55 | 일반 관리자 | company_code 변경 | 403·쓰기 0 |
| 56 | superAdmin | 존재하지 않는 company_code | 400·쓰기 0 |
| 57 | superAdmin | 존재하는 회사로 변경 | 200 + 감사 로그(전·후) |

## 4. 계약 순서
> `status:` 대체됨 → §5 — Opus 적대 검수로 "rules 변경 없음"·"매트릭스 우회 없음"·claim 갱신 방식이 틀린 것으로 판명. 아래 §5 가 기준.

## 5. Opus 적대 검수 반영 (2026-10-07, 클로드가 코드로 재확인한 것만)

### 5-1. 반드시 고칠 3가지 (검수 판정 "수정 후 계약")
1. **기본 허용 함정**: `hasPermission` 은 목록에 없는 키를 기본 허용(`clientPermissions.ts:124` `return permValue !== false`), 엄격 목록은 3개뿐(`:50-54`). 새 키를 안 넣으면 **전 직원이 인사 쓰기·권한 관리를 가진다.** → `STRICT_OPT_IN_KEYS` 에 `canWriteHR`·`canManagePermissions`·`canViewAllBranches`·`canViewAllBranchFinance` 추가(서버 `hasStrictOptInServer` 와 같은 의미). 차단 해제 검사(`staffMutationGuard.ts:147`)는 VIEW_KEYS+쓰기 5개만 돈다 → **대상 custom_permissions 에서 값이 false 인 키 전부**로 확대.
2. **규칙 우회**: `Timesheets` 가 소속원 누구나 `read, write`(rules:749) — 서버를 canWriteHR 로 나눠도 클라이언트 SDK 로 `status:'APPROVED'` 직접 기록 가능. 클라이언트 직접 쓰기 코드 0건(클로드 grep) → `write: if false`. 같은 이유로 `Companies/{cc}/Notifications`(rules:757, 클라이언트 쓰기 0건 — 알림은 `Users/{uid}/Notifications` 에 씀, notification-trigger.service.ts:61·67) 도 `write: if false`.
3. **승진으로 권한 우회**: 직급 변경 가드는 "새 직급 < 호출자"만 본다(:89-94). 매트릭스 차장 행에 canViewHR·canWriteFinance 가 켜져 있으면 그 키가 없는 PM 이 사원을 차장으로 올려 권한을 넘긴다(§0 ⑤ "우회 없음"은 틀림). → 비master 가 rank 를 바꾸면 `matrix[newRank]` 에서 true 인 키마다 `checkCallerHasPerm` 적용(MASTER_ONLY 키가 있으면 403).

### 5-2. 추가 확정
- **대상 role 보호**: 비master 호출자가 대상 `role` master·admin 문서를 건드리면 403(지금은 직급 없음=사원 취급이라 PM 이 admin 을 미승인으로 잠글 수 있음).
- **근무형태 강등**: work_type 을 퇴직·프리랜서·알바로 바꾸면 rank 사원·권한 삭제·부서장 해제가 함께 일어난다(staffUpdateExecutor.ts:38-42) → **`canManagePermissions` 도 요구**. WORM·대표 알림은 요청값이 아니라 **최종 `safeUpdates` 기준**.
- **승인 상태**: 기존 가드(부장 이상, :104) 유지 + `canWriteHR`. 표 #26 정정: HW 과장 → 403, HW 부장 → 200.
- **staff-invites GET**(route.ts:14): 7번째 소비처, 보기 → `canViewHrServer`.
- **부서장 지정**(createUpdateDept.ts:44·128, 부서장 = MBO 평가 권한): 비master 는 **자기보다 낮은 직급만** head_uid·executive_uid 로 지정(본인 지정 금지). P2.
- **claim**: 규칙이 읽는 claim 은 `token.company_code`(rules:139-143, 프로필보다 우선)·`token.rankWeight`(:559)뿐. → claim 갱신 대신 **규칙을 프로필 기준으로**: `getUserCompanyCode` 는 프로필만, PurchaseOrders 의 `token.rankWeight >= 50` → `rankLevelOf(getUserProfile()) >= 5`(차장, rules 미러 기준). 그러면 낡은 claim 은 무해 — P1 의 claim 갱신 항목 **삭제**.
- **범위 밖이지만 지점 격리 계약 필수 항목으로 이관**: changeBranch 가 지점명 무검증(`HQ`·`본사`로 옮기면 hasBranchAccess 전 지점), acceptTransfer 가 승인자 지점 무관, BranchTransfers 를 소속원 누구나 생성(rules:410). 지금은 지점 격리 꺼짐이라 실효 0 — 지점 격리 켜기 전 차단 조건에 추가.

### 5-3. 테스트 표 추가 (§3 에 더한다)
| # | 경우 | 기대 |
|---|---|---|
| 26a | HW(과장 40) 사원 is_approved | 403 |
| 26b | HW(부장 70) 사원 is_approved | 200 + WORM + 대표 알림 |
| 58 | HW 가 대리 work_type '알바' | 403(권한 관리 아님) / PM+HW 면 200 + WORM + 알림(최종 rank 사원 기준) |
| 59 | 개인 부여 없는 E — 클라이언트 `hasPermission(E,'canWriteHR')`·`'canManagePermissions'`·서버 판정 | 전부 false |
| 60 | 대상이 `{canWriteHR:false}` / `{canManagePermissions:false}` / `{canViewAllBranches:false}` / `{canViewAllPayroll:false}` — PM 이 그 키를 빼고 보냄(각각) | 403·쓰기 0 |
| 61 | 매트릭스 차장 행 canViewHR·canWriteFinance true, PM 은 둘 다 없음, 사원 → 차장 | 403·쓰기 0 |
| 62 | 매트릭스 차장 행 canViewSales 만 true, PM 보유, 사원 → 차장 | 200 |
| 63 | PM 이 role admin(직급 없음) 대상에 is_approved false / role master 대상 | 403 |
| 64 | (rules) E 가 SDK 로 `Companies/{cc}/Timesheets/x` set·update | 거부 / read 는 허용 |
| 65 | (rules) E 가 SDK 로 `Companies/{cc}/Notifications/x` 쓰기 | 거부 / read 허용 |
| 66 | (rules) 프로필 company_code A, 토큰 claim company_code B 인 사용자가 B 회사 문서 읽기 | 거부 |
| 67 | (rules) 프로필 차장·지점 다름 → PurchaseOrders 읽기 허용 / 대리·지점 다름 → 거부 | |
| 68 | 지점장(80, 비master)이 부서 head_uid 에 이사(90) / 본인 / 사원 지정 | 403 / 403 / 200 |

### 5-4. 최종 계약 (병렬·직렬)
- **P1 (MY-DB)** 키 4개·엄격 목록·HR 보기/쓰기 분리(소비처 7곳+클라이언트 7곳)·approval 최상위 필드 판정 정정. 
- **PR (MY-DB, P1 과 병렬 — 파일 겹침 없음)** firestore.rules 3곳(Timesheets·Notifications 쓰기 차단, 회사 코드 프로필 기준, PurchaseOrders 프로필 직급) + rules 테스트 새 파일(#64~67). 규칙 **배포는 사장님 계정**(firebase deploy --only firestore:rules) — 코드 배포 전에. 관리자앱 rules 복사본 동기화는 P4 끝 단계.
- **P2 (MY-DB, P1 뒤)** hr/staff 입장 분리·가드(MASTER_ONLY 확대·해제 검사 확대·대상 role 보호·승진 매트릭스 검사·근무형태)·WORM·대표 알림, 매트릭스 편집 대표만, approve-staff·staff-update 직급표 통일·서열 검사, 부서장 지정 서열.
- **P3 (MY-DB, P2 뒤)** create-personal·recover-account·이탈 3경로·WORM 롤백.
- **P4 (COBIL-admin, 지금 병렬)** users/[uid] PATCH 검증 + (PR 합류 뒤) firestore.rules 동기화.
