# REPORT_H1C

## 1. 수정한 파일 목록 (owns 대조)
- `src/app/api/auth/register-staff/resolveJoinBranch.ts`: `p.codeDoc` 경로에서 최종 `branch_uid` 미해결 시 `p.switchOn === true` 면 `throw new Error('BRANCH_CHANGED')`, false 면 기존 반환값 유지
- `src/app/api/auth/register-staff/resolveJoinBranch.failclosed.test.ts`: 신규 작성 (5개 테스트 통과)
- `src/lib/branch/serverScope.ts`: `readBranchSwitch` Firestore 읽기 예외 시 `[BRANCH_SWITCH] read failed` 고정 로그 및 `true` 반환 (fail-closed)
- `src/lib/branch/serverScope.failclosed.test.ts`: 신규 작성 (4개 테스트 통과)
- `src/app/api/companies/staff-update/transferHandlers.ts`: `resolveBranchRef` 예외(`queryFailed`) 시 `readBranchSwitch` 확인, switchOn 이면 409 `BRANCH_CHANGED` 및 쓰기 0회, switchOff 면 기존 fallback 유지
- `src/app/api/companies/staff-update/transfer.failclosed.test.ts`: 신규 작성 (3개 테스트 통과)
- `REPORT_H1C.md`: 본 리포트 파일

(owns 외 파일 수정 0건)

---

## 2. 신규 테스트 결과 (3개 파일 12 tests)
`npx vitest run src/app/api/auth/register-staff/resolveJoinBranch.failclosed.test.ts src/lib/branch/serverScope.failclosed.test.ts src/app/api/companies/staff-update/transfer.failclosed.test.ts`
- Test Files: 3 passed (3)
- Tests: 12 passed (12)
- Exit Code: 0

---

## 3. Verify 실행 결과 및 기존 테스트 실패 분석

### Verify Gates 실행 상태
1. `node scripts/harness/error-leak-guard.mjs`: **PASS (exit 0)**
2. `npx tsc --noEmit -p .`: **PASS (exit 0)**
3. `npx eslint --max-warnings 0 ...`: **PASS (exit 0)**
4. `node scripts/harness/line-guard.mjs`: **PASS (exit 0)**
5. `npx vitest run src/lib/branch src/app/api/auth src/app/api/companies`: **FAIL (exit 1)** — 기존 테스트 2개 파일 3개 테스트 실패

### 기존 테스트 실패 내역 및 원인
PLAN.md 제5조 지침:
> `npx vitest run src/app/api/companies` 등에서 기존 테스트가 이 변경 때문에 실패하면 **고치지 말고** 멈춘 뒤 REPORT 에 실패 테스트 이름과 원인을 적어라(커밋하지 마라).

#### 1) `src/app/api/auth/register-staff/route.branch.test.ts` (1건 실패)
- **실패 테스트**: `가입 지점 해석 (BR-C1) > 코드의 uid·이름 둘 다 못 찾음 → 이름만 유지(uid null)`
- **실패 로그**: `Error: BRANCH_CHANGED` (expected `{ branch: '판교', branch_uid: null }`)
- **원인**: BR-C1 작성 시 코드 경로에서 `switchOn: true` 여도 `{ branch: '판교', branch_uid: null }`을 반환하던 레거시 동작(R3 취약점)을 단언하던 테스트입니다. H1C의 핵심 요구사항(`switchOn: true` 시 `BRANCH_CHANGED` throw)에 따라 정상적으로 차단되었으나, 기존 테스트 파일이 `owns` 밖이고 수정 금지 규격이므로 수정하지 않고 보존하여 테스트가 실패했습니다.

#### 2) `src/app/api/companies/staff-update/route.test.ts` (2건 실패)
- **실패 테스트 1**: `이사가 사원 acceptTransfer 200`
- **실패 테스트 2**: `acceptTransfer 정상 시 batch 1회에 문서 to_branch 사용(payload.toBranch 가 달라도)`
- **실패 로그**: `expected 409 to be 200` / stderr: `[BRANCH_SWITCH] read failed`
- **원인**: 기존 `route.test.ts`의 `Companies` 컬렉션 목(mock)에 `Branches` 하위 컬렉션 목이 정의되어 있지 않고, `Companies.doc(cc).get` 함수도 구현되어 있지 않습니다. 이로 인해 `resolveBranchRef`가 실패하여 `queryFailed = true`가 되고, fallback으로 호출된 `readBranchSwitch`에서 `doc(cc).get` 호출 시 `TypeError`가 발생합니다. H1C의 `readBranchSwitch` fail-closed 규격(예외 시 `true` 반환)에 따라 `switchOn = true`로 판정되어 409 `BRANCH_CHANGED`가 반환되었습니다. 기존 테스트 파일이 `owns` 밖이고 수정 금지 규격이므로 목 구성을 수정하지 않아 실패했습니다.

---

## 4. Verify 끝 10줄 (Vitest 실행 로그)
```
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/api/auth/register-staff/route.branch.test.ts > 가입 지점 해석 (BR-C1) > 코드의 uid·이름 둘 다 못 찾음 → 이름만 유지(uid null)
Error: BRANCH_CHANGED
 ❯ resolveJoinBranch src/app/api/auth/register-staff/resolveJoinBranch.ts:46:27
 ❯ src/app/api/auth/register-staff/route.branch.test.ts:35:12

 FAIL  src/app/api/companies/staff-update/route.test.ts > /api/companies/staff-update route tests > 이사가 사원 acceptTransfer 200
AssertionError: expected 409 to be 200

 FAIL  src/app/api/companies/staff-update/route.test.ts > /api/companies/staff-update route tests > acceptTransfer 정상 시 batch 1회에 문서 to_branch 사용(payload.toBranch 가 달라도)
AssertionError: expected 409 to be 200

 Test Files  2 failed | 70 passed (72)
      Tests  3 failed | 455 passed (458)
   Start at  22:45:53
   Duration  33.54s (transform 9.01s, setup 0ms, import 389.68s, tests 7.45s, environment 12ms)
```

---

## 5. 최종 상태 (1차)
기존 테스트 2개 파일 3건 실패로 인해 1차 시도에서 대기.

---

## 6. attempt 2 실행 결과

### 1) 기존 테스트 수정 (계약 허용 2곳)
- `src/app/api/auth/register-staff/route.branch.test.ts`:
  - 테스트 케이스 이름을 `'코드의 uid·이름 둘 다 못 찾음: 스위치 꺼짐 → 이름만(uid null), 켜짐 → BRANCH_CHANGED'`로 변경
  - `switchOn: false` -> `{ branch: '판교', branch_uid: null }`, `switchOn: true` -> `rejects.toThrow('BRANCH_CHANGED')` 단언 분리
- `src/app/api/companies/staff-update/route.test.ts`:
  - `Companies` 컬렉션 목 `doc` 객체에 `get: vi.fn(async () => ({ exists: true, data: () => ({}) }))` 1줄 추가 (스위치 필드 없음 = 꺼짐 판정)

### 2) Verify 전체 재실행 결과: PASS (exit 0)
- `node scripts/harness/error-leak-guard.mjs`: PASS (현재 93 / 기준선 94)
- `npx tsc --noEmit -p .`: PASS
- `npx eslint --max-warnings 0 ...`: PASS
- `npx vitest run src/lib/branch src/app/api/auth src/app/api/companies`: PASS (72 passed / 458 passed)
- `node scripts/harness/line-guard.mjs`: PASS (28개 / 기준선 28)

### 3) Verify 끝 10줄
```
 Test Files  72 passed (72)
      Tests  458 passed (458)
   Start at  23:07:53
   Duration  20.81s (transform 6.94s, setup 0ms, import 228.66s, tests 5.96s, environment 14ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

### 4) 완료 판정
모든 verify 게이트 통과 (exit code 0). owns 파일 커밋 진행.

