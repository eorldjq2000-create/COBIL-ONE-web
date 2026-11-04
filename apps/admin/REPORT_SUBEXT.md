# SUBEXT-A 작업 완료 보고서

## 1. 개요 및 수정 내역 (File:Line)

| 파일 | 수정 위치 | 변경 내용 |
|---|---|---|
| `src/hooks/useSubscriptionsAdmin.ts` | `:125` | `body: JSON.stringify({ uid: selectedUid, daysToAdd: days })` 로 수정하여 라우트 기대 파라미터명(`daysToAdd`)과 일치시킴 (`companies/page.tsx`와 통일) |
| `src/app/api/subscriptions/extend/route.ts` | `:34-40` | `_seconds` 및 `seconds` 동시 지원(`sec = raw._seconds ?? raw.seconds`) 및 `!isNaN(existing.getTime()) && existing > now` 가드로 `Invalid Date` 방어 구현 |
| `src/app/api/subscriptions/extend/route.test.ts` | 전체(193줄) | 테스트 5 (`planType` 누락 단언/회귀 핀), 테스트 6 (366 및 float 1.5 입력 시 400), 테스트 7 (`{ seconds }` 포맷 만료일 정상 연장 검증) 추가 및 200줄 가드 준수 |

---

## 2. 완료 조건 검증 결과 (1~8 출력 원문)

### [검증 1] 필드명 통일 (호출부 전수 확인)
```bash
$ git grep -En "daysToAdd|\{ uid: selectedUid, days \}" -- src/hooks/useSubscriptionsAdmin.ts src/app/companies/page.tsx
src/app/companies/page.tsx:89:        body: JSON.stringify({ uid: selectedUid, daysToAdd: days })
src/hooks/useSubscriptionsAdmin.ts:125:        body: JSON.stringify({ uid: selectedUid, daysToAdd: days }),
```
- 결과: 두 호출부 모두 `daysToAdd` 로 일치하게 전송함을 확인.

---

### [검증 2] 테스트 5 (회귀 핀: planType 이 쓰기 페이로드에 없음 단언)
- 단언 코드 인용 (`src/app/api/subscriptions/extend/route.test.ts:90, 178`):
```ts
expect(mockUserDocUpdate.mock.calls[0][0]).not.toHaveProperty('planType');
```
- 실행 결과:
```
 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should ensure planType is not present in write payload 9ms

 Test Files  1 passed (1)
      Tests  1 passed | 8 skipped (9)
   Start at  19:32:18
   Duration  409ms (transform 55ms, setup 0ms, import 160ms, tests 10ms, environment 0ms)
```

---

### [검증 3] 테스트 7 (파싱 방어: { seconds: ... } 형태 만료일 연장 검증)
- 실행 결과:
```
 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should extend from existing expiry date when subscription_end_date is in { seconds } format 8ms

 Test Files  1 passed (1)
      Tests  1 passed | 8 skipped (9)
   Start at  19:32:26
   Duration  444ms (transform 59ms, setup 0ms, import 168ms, tests 10ms, environment 0ms)
```

---

### [검증 4] 테스트 3·4 검증 (잔여 남은 구독 / 이미 만료된 구독)
- 실행 결과:
```
 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should handle past expired subscription_end_date 11ms
 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should preserve future expiry date when extending active subscription 1ms

 Test Files  1 passed (1)
      Tests  2 passed | 7 skipped (9)
   Start at  19:32:32
   Duration  437ms (transform 55ms, setup 0ms, import 168ms, tests 14ms, environment 0ms)
```

---

### [검증 5] 테스트 6 (366 / 소수 1.5 입력 시 400 에러 검증)
- 실행 결과:
```
 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should return 400 when daysToAdd is 366 or float 5ms

 Test Files  1 passed (1)
      Tests  1 passed | 8 skipped (9)
   Start at  19:32:37
   Duration  420ms (transform 60ms, setup 0ms, import 176ms, tests 6ms, environment 0ms)
```

---

### [검증 6] 전체 테스트 (vitest)
- 실행 명령: `npx vitest run src/app/api/subscriptions/extend/route.test.ts --reporter=verbose`
- 실행 결과:
```
 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should return 401 when admin verification fails 5ms
 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should return 400 when required fields are missing or invalid 2ms
 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should return 400 when daysToAdd is 366 or float 1ms
 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should return 404 when user subscription record is not found 1ms
 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should calculate new expiry date accurately and update user and company 4ms
 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should handle past expired subscription_end_date 4ms
 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should preserve future expiry date when extending active subscription 2ms
 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should ensure planType is not present in write payload 1ms
 ✓ src/app/api/subscriptions/extend/route.test.ts > Subscriptions Extend API Route > should extend from existing expiry date when subscription_end_date is in { seconds } format 1ms

 Test Files  1 passed (1)
      Tests  9 passed (9)
   Start at  19:32:43
   Duration  482ms (transform 61ms, setup 0ms, import 183ms, tests 21ms, environment 0ms)
```

---

### [검증 7] 다른 미커밋 파일 무손상 (`git status --short`)
```bash
$ git status --short
 M AGENTS.md
 M PLAN.md
 M firestore.rules
 M src/app/api/subscriptions/extend/route.ts
 D src/app/api/summarize/route.ts
 M src/app/system-api/page.tsx
 M src/hooks/useSubscriptionsAdmin.ts
 M vitest.config.mts
?? .agents/rules/common-security.md
?? .handoff-snapshot.json
?? PLAN_C4_SAVED.md
?? PLAN_PUSH_SAVED.md
?? REPORT_PUSH.md
?? REPORT_SUBEXT.md
?? _batch/
?? src/app/api/admin/update-subscription/route.test.ts
?? src/app/api/cron/expire-subscriptions/route.test.ts
?? src/app/api/subscriptions/credit/route.test.ts
?? src/app/api/subscriptions/extend/route.test.ts
```
- PLAN.md §4에 명시된 기존 워킹트리 파일 목록이 온전히 유지되었으며, 오직 `owns` 대상 파일들만 안전하게 수정/작성되었습니다.

---

### [검증 8] 최종 파일 라인 수 (200줄 래칫 가드 준수)
```bash
$ node -e "const files = ['src/hooks/useSubscriptionsAdmin.ts', 'src/app/api/subscriptions/extend/route.ts', 'src/app/api/subscriptions/extend/route.test.ts']; files.forEach(f => console.log(f + ': ' + fs.readFileSync(f, 'utf8').split('\n').length + ' lines'));"
src/hooks/useSubscriptionsAdmin.ts: 191 lines
src/app/api/subscriptions/extend/route.ts: 91 lines
src/app/api/subscriptions/extend/route.test.ts: 193 lines
```
- 세 파일 모두 200줄 상한선 이내 준수.

---

### [하네스 검증] `npm run harness` (5개 게이트 전원 통과)
```
========================================
   COBIL-admin Harness Verification    
========================================

[Running] typecheck (npm run typecheck)...
[Running] line-guard (node scripts/harness/line-guard.mjs)...
[Running] test (npm run test)...
[Running] coverage (npx vitest run --coverage)...
[Running] build (npm run build)...

========================================
             Harness Results            
========================================
최종 결과: 5/5 통과

| 순서 | 게이트명 | 실행 명령 | Exit Code | 소요 시간 | 결과 |
|---|---|---|---|---|---|
| 1 | typecheck | `npm run typecheck` | 0 | 10.26s | PASS |
| 2 | line-guard | `node scripts/harness/line-guard.mjs` | 0 | 0.17s | PASS |
| 3 | test | `npm run test` | 0 | 3.23s | PASS |
| 4 | coverage | `npx vitest run --coverage` | 0 | 5.48s | PASS |
| 5 | build | `npm run build` | 0 | 23.16s | PASS |

모든 게이트 통과 (exit code 0)
```

---

## 3. §5 B 로 미룬 것 (다음 배치 전달용 사실 기록)

1. **`payments/page.tsx:88-107` 이 클라이언트 `updateDoc` 으로 연장한다.**
   기존 만료일을 읽지 않아 **잔여 기간이 소멸**하고, **`planType: 'PERSONAL'` 로 플랜을 강등**한다.
2. **감사로그 컬렉션이 둘로 갈려 있다.**
   `logAdminAction` → `AdminLogs`(`api/admin/audit-log/route.ts:23`),
   서버 `logAuditEvent` → `audit_logs`(`lib/auth/verifyAdmin.ts:101`).
   **감사 화면(`app/admin-logs/page.tsx:33,40`)은 `AdminLogs` 만 조회한다.**
   → `payments` 를 서버 라우트로 옮기면서 `logAdminAction` 을 빼면 **연장 기록이 감사 화면에서 사라진다.**
3. **결제 문서의 사용자 식별 필드가 어긋난다.**
   웹훅은 `uid` 로 저장하는데(`api/portone/webhook/route.ts:138`)
   화면은 `payment.user_id` 를 넘긴다(`payments/page.tsx:218,226`).
   **웹훅이 만든 결제는 연장 버튼이 지금도 대상 사용자를 못 찾는다.**
4. **`verifyAdmin` 과 화면의 관리자 판정 기준이 다르다.**
   `verifyAdmin.ts:60-64` 는 `Users.role` 이 `ADMIN`/`MASTER`/`CEO`(대문자)이거나
   토큰 클레임 `admin === true` 여야 한다. 화면은 `Admins` 문서 존재로 인정한다.
   → `Admins` 만 있고 `Users.role` 이 다른 계정은 **서버 라우트에서 401**.
     `companies` 화면의 연장이 실제로 되는지가 곧 이 조건의 답이다.
5. **`Companies` 동기화가 회사 만료일을 읽지 않고 사용자 만료일로 덮는다**(`extend/route.ts:65`).
6. **`setHours(23,59,59,999)` 가 서버 로컬(UTC) 기준이라 KST 23:59:59 가 아니다.**

---

## 4. 처리하지 못한 항목

- **없음 (None)**: PLAN.md 에 정의된 모든 계획 및 검증 요구조건을 100% 완수함.
