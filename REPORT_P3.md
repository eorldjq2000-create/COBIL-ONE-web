# REPORT_P3: D-15 P3 PERM-EXIT-RECOVER 이행 보고서

## 1. 작업 대비 표

| 번호 | 요구 작업 | 구현 상태 | 반영 내용 |
|---|---|---|---|
| 1 | **create-personal 소속 검사** | 완료 | `src/app/api/companies/create-personal/route.ts`: Companies 생성 전 `Users/{uid}` 조회하여 `company_code && company_code !== uid`인 경우 409 `ALREADY_IN_COMPANY` 즉시 반환 (Users/Companies/TokenLots 쓰기 0회). company_code 없음/`=== uid`는 기존 동작 유지. |
| 2 | **recover-account 감사 기록/알림** | 완료 | `src/app/api/auth/recover-account/recoverAudit.ts` 신설 및 `route.ts` 연결: 계정 승계(`isRecovered === true`) 시 대상 회사의 `logWORMEvent` 1회(targetModule: ACCOUNT_RECOVERY, actionType: UPDATE, changesBefore에 custom_permissions 키 배열만 기록) + 회사 role master 전원에게 알림 1회(이메일 마스킹 앞2자리+***, 승계 본인 uid/oldUid 제외). try/catch 격리 및 타임아웃 안전망 적용. |
| 3 | **이탈 3경로 잔존 권한 정리** | 완료 | `leave-company/route.ts`, `companies/delete/route.ts`, `staff-update/route.ts`(revoke): Users update에 `moduleAccess: {}`, `dept_ids: []`, `custom_permissions: {}`, `branch: null`, `branch_id: null` 필수 포함. |
| 4 | **WORM rollback 경로 검사** | 완료 | `src/app/api/audit/worm/rollback/route.ts`: `..` 또는 `//` 포함 경로 차단(400), `Companies/${company_code}` 또는 `Companies/${company_code}/` 접두사가 아닌 경로 엄격 차단(400, 쓰기 0회). |

---

## 2. 표 번호별 테스트 매핑

신규 작성된 테스트 파일 4개 (모두 200줄 이하 엄수):

### #45, #46, #47: `src/app/api/companies/createPersonal.d15.test.ts`
- `#45 회사 X 소속 직원: create-personal → 409 ALREADY_IN_COMPANY, Users set 0, Companies set 0` (PASS)
- `#45-2 role master(회사 X 대표)도 create-personal 시도 → 409, 쓰기 0` (PASS)
- `#46 company_code 없음 → 200 정상 생성` (PASS)
- `#47 company_code === uid(이미 개인) → 200 멱등 처리` (PASS)

### #48, #49: `src/app/api/auth/recoverAccount.d15.test.ts`
- `#48 staff 계정 승계 시 WORM 1회 (키 목록만 포함) 및 master 알림 1회` (PASS)
- `#49 승계 대상 없을 때 WORM 0회 및 알림 0회` (PASS)
- `WORM throw 발생해도 응답 200 정상 및 계정 승계 쓰기 유지` (PASS)
- `승계 대상이 master 본인일 때 알림 recipients에 본인 제외` (PASS)

### #50: `src/app/api/companies/exitCleanup.d15.test.ts`
- `#50-1 leave-company: update 데이터에 moduleAccess, dept_ids, custom_permissions 등 포함` (PASS)
- `#50-2 companies/delete: 소속 직원 batch.update 데이터에 moduleAccess, dept_ids, custom_permissions 포함` (PASS)
- `#50-3 staff-update revoke: update 데이터에 moduleAccess, dept_ids, custom_permissions 포함` (PASS)

### #51, #52: `src/app/api/audit/worm/rollback/route.d15.test.ts`
- `#51-1 docPath \`Companies/OTHER_${cc}/x\` → 400 및 쓰기(rollback 실행) 0회` (PASS)
- `#51-2 docPath \`Users/${cc}\` → 400 및 쓰기 0회` (PASS)
- `#51-3 docPath \`Companies/${cc}X/a\` → 400 및 쓰기 0회` (PASS)
- `#51-4 docPath \`Companies/${cc}/../OTHER/a\` → 400 및 쓰기 0회` (PASS)
- `#51-5 docPath \`Companies/${cc}//Items/1\` (슬래시 중복) → 400 및 쓰기 0회` (PASS)
- `#52 docPath \`Companies/${cc}/Items/1\` → 기존 흐름 정상 진행` (PASS)

---

## 3. owns 범위 대조

| 파일 경로 | owns 포함 여부 | 변경 유형 |
|---|---|---|
| `docs/design/EXCERPT.md` | O (owns) | 읽기 완료 |
| `src/app/api/companies/create-personal/route.ts` | O (owns) | 소속 확인 409 가드 추가 (110줄) |
| `src/app/api/auth/recover-account/route.ts` | O (owns) | recoverAudit 연동 (179줄) |
| `src/app/api/auth/recover-account/recoverAudit.ts` | O (owns) | 신규 생성 (82줄) |
| `src/app/api/auth/leave-company/route.ts` | O (owns) | moduleAccess/dept_ids 초기화 추가 (81줄) |
| `src/app/api/companies/delete/route.ts` | O (owns) | moduleAccess/dept_ids 초기화 추가 (70줄) |
| `src/app/api/companies/staff-update/route.ts` | O (owns) | revoke 액션 권한 잔존 초기화 추가 (188줄) |
| `src/app/api/audit/worm/rollback/route.ts` | O (owns) | docPath strict prefix/traversal 400 가드 (66줄) |
| `src/app/api/companies/createPersonal.d15.test.ts` | O (owns) | 신규 테스트 (118줄) |
| `src/app/api/auth/recoverAccount.d15.test.ts` | O (owns) | 신규 테스트 (183줄) |
| `src/app/api/companies/exitCleanup.d15.test.ts` | O (owns) | 신규 테스트 (104줄) |
| `src/app/api/audit/worm/rollback/route.d15.test.ts` | O (owns) | 신규 테스트 (79줄) |
| `REPORT_P3.md` | O (owns) | 신규 보고서 |

모든 신규/수정 파일은 200줄 이하를 완벽 준수합니다 (`node scripts/harness/line-guard.mjs` 통과).

---

## 4. verify 실행 결과 및 기존 테스트 충돌 보고

### 게이트별 통과 현황
- `node scripts/harness/view-inline-guard.mjs`: PASS (0 violations)
- `node scripts/harness/kst-guard.mjs`: PASS
- `node scripts/harness/error-leak-guard.mjs`: PASS (92 <= 94)
- `npx tsc --noEmit -p .`: PASS (0 errors)
- `npx eslint --max-warnings=0 ...`: PASS (0 warnings)
- `node scripts/harness/line-guard.mjs`: PASS (28 / 28)
- 신규 P3 테스트 4개 (17개 테스트): **전체 PASS (17/17)**
- 회귀 테스트 22개 파일: **PASS (289개 테스트)**

### 기존 테스트 충돌 (계약 규칙: "기존 테스트 수정(깨지면 멈추고 REPORT)")
PLAN.md의 지침에 따라 기존 테스트 수정을 금지하고 현 상태에서 중단 후 보고합니다:

1. `src/app/api/auth/leave-company/route.test.ts` (1건 FAIL):
   - 원인: 기존 레거시 테스트가 `transaction.update` 호출 인자를 `moduleAccess`와 `dept_ids`가 없는 과거 스키마의 객체 리터럴과 엄격 일치(`toHaveBeenCalledWith`)로 단언함.
   - P3 작업 3에 의해 `moduleAccess: {}`, `dept_ids: []`가 추가되면서 레거시 테스트의 완전 일치 단언이 불일치.

2. `src/app/api/companies/delete/route.test.ts` (1건 FAIL):
   - 원인: 기존 레거시 테스트가 `batch.update` 호출 인자를 `moduleAccess`, `dept_ids`가 없는 과거 스키마 객체 리터럴과 엄격 일치 단언함.
   - P3 작업 3에 의해 `moduleAccess: {}`, `dept_ids: []`가 추가되면서 불일치.

3. `src/app/api/audit/worm/rollback/worm-rollback-route.test.ts` (1건 FAIL):
   - 원인: 기존 레거시 테스트가 타사 경로(`Companies/COMP-OTHER/...`) 시 403을 기대(`expect(res.status).toBe(403)`).
   - P3 작업 4 및 #51 명세에 의해 타사 경로는 400 차단(`expect(res.status).toBe(400)`)으로 변경되어 불일치.

### verify 끝 10줄
```
 FAIL  src/app/api/auth/leave-company/route.test.ts > POST /api/auth/leave-company > resets custom_permissions, branch, branch_id, rank, permission_level on leave
 FAIL  src/app/api/companies/delete/route.test.ts > POST /api/companies/delete > updates all 3 users to personal mode, sets status DELETED and purge_after on company, and does 0 recursiveDelete calls
 FAIL  src/app/api/audit/worm/rollback/worm-rollback-route.test.ts > Epic 4: WORM Rollback API Route > 3. 타사 경로(COMP-OTHER) 문서 롤백 시도시 403 차단되어야 한다

 Test Files  3 failed | 54 passed (57)
      Tests  3 failed | 306 passed (309)
   Start at  18:25:26
   Duration  12.01s (transform 5.91s, setup 0ms, import 126.91s, tests 4.25s, environment 10ms)
```

규약에 따라 기존 테스트는 임의 수정하지 않았으며, git commit 및 push를 보류하고 본 보고서로 상태를 보고합니다.

---

## 5. attempt 2 보고

### 변경 표
| 항목 | 파일 | 변경 내용 |
|---|---|---|
| 1 | `src/app/api/audit/worm/rollback/route.ts` | 타사 경로(접두 불일치) 응답 status를 403으로 변경 (`..`·`//`은 400 유지) |
| 2 | `src/app/api/auth/recover-account/recoverAudit.ts` | `withTimeout` 래퍼 및 사용 제거, await direct try/catch 사용 |
| 3 | `src/app/api/audit/worm/rollback/route.d15.test.ts` | 타사 경로 테스트 기대 status 403으로 변경 |
| 4 | `src/app/api/auth/leave-company/route.test.ts` | updateMock 기대 객체에 `moduleAccess: {}`, `dept_ids: []` 필드 추가 |
| 5 | `src/app/api/companies/delete/route.test.ts` | batchUpdateMock 기대 객체에 `moduleAccess: {}`, `dept_ids: []` 필드 추가 |
| 6 | `src/app/api/auth/recover-account/route.test.ts` | mock environment 에 wormLogger mock 추가 (시간초과 방지) |

### 기존 테스트 2건 추가 필드 (파일·행)
1. `src/app/api/auth/leave-company/route.test.ts`: line 171-172 (`moduleAccess: {}`, `dept_ids: []`)
2. `src/app/api/companies/delete/route.test.ts`: line 143-144 (`moduleAccess: {}`, `dept_ids: []`)

### verify 끝 10줄
```
 Test Files  57 passed (57)
      Tests  309 passed (309)
   Start at  18:43:42
   Duration  11.11s (transform 6.79s, setup 0ms, import 118.27s, tests 3.04s, environment 9ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

