# REPORT_S3_PARITY.md

## 1. 수정 파일 및 라인 (owns 대조)

- `scripts/harness/rules-parity.mjs`: 1~167행 (신설)
- `scripts/harness.mjs`: 15행 (기존 5게이트 뒤에 `rules-parity` 게이트 추가)
- `REPORT_S3_PARITY.md`: 신설 (본 보고서)

> `owns` 목록 (`scripts/harness/rules-parity.mjs`, `scripts/harness.mjs`, `REPORT_S3_PARITY.md`) 범위 내 작업 완료.

---

## 2. verify 명령 실행 결과 (`npm run harness`)

- Exit code: **0**

```
> cobil-admin@1.1.4 harness
> node scripts/harness.mjs

========================================
   COBIL-admin Harness Verification    
========================================

[Running] typecheck (npm run typecheck)...
[Running] line-guard (node scripts/harness/line-guard.mjs)...
[Running] test (npm run test)...
[Running] coverage (npx vitest run --coverage)...
[Running] build (npm run build)...
[Running] rules-parity (node scripts/harness/rules-parity.mjs)...

========================================
             Harness Results            
========================================
최종 결과: 6/6 통과

| 순서 | 게이트명 | 실행 명령 | Exit Code | 소요 시간 | 결과 |
|---|---|---|---|---|---|
| 1 | typecheck | `npm run typecheck` | 0 | 9.63s | PASS |
| 2 | line-guard | `node scripts/harness/line-guard.mjs` | 0 | 0.17s | PASS |
| 3 | test | `npm run test` | 0 | 2.94s | PASS |
| 4 | coverage | `npx vitest run --coverage` | 0 | 5.07s | PASS |
| 5 | build | `npm run build` | 0 | 19.26s | PASS |
| 6 | rules-parity | `node scripts/harness/rules-parity.mjs` | 0 | 0.11s | PASS |

모든 게이트 통과 (exit code 0)
```

---

## 3. 완료 조건 1~9 점검 및 실제 출력 원문

### 조건 1: 자체 시험 (`node scripts/harness/rules-parity.mjs --self-test`)
- Exit code: **0**
- 출력:
```
[Rules Parity Self-Test] 자체 시험 실행 시작...
  [PASS] 시험 1: 두 내용이 코드부 동일(주석만 다름) -> PASS
  [PASS] 시험 2: 한쪽 코드 한 줄이 다름 -> FAIL 감지 성공
    차이 줄 (2번째 줄):
      COBIL-admin : "allow read: if true;"
      MY-DB       : "allow read: if false;"
  [PASS] 시험 3: 상대 파일 없음 -> FAIL 확인: 상대 저장소 규칙 파일이 존재하지 않습니다: C:\Users\cs376\AppData\Local\Temp\rules-parity-test-044Im4\missing.rules
  [PASS] 시험 4: 빈 줄·CRLF 만 다름 -> PASS
[Rules Parity Self-Test] 전체 자체 시험 통과 (4/4 PASS)
```

### 조건 2: 기본 모드 (`node scripts/harness/rules-parity.mjs`)
- Exit code: **0**
- 출력:
```
[Rules Parity] PASS: firestore.rules 두 사본이 일치합니다. (코드부 514줄)
```

### 조건 3: 방향 확인 (상대 경로가 `../MY-DB/firestore.rules`)
`scripts/harness/rules-parity.mjs` 136~137행:
```javascript
  const localRulesPath = path.join(rootDir, 'firestore.rules');
  const targetRulesPath = path.resolve(rootDir, '../MY-DB/firestore.rules');
```

### 조건 4: 게이트 등록 (하네스 출력에서 6게이트 및 rules-parity 이름 확인)
`scripts/harness.mjs` 9~16행:
```javascript
const gates = [
  { name: 'typecheck', command: 'npm run typecheck' },
  { name: 'line-guard', command: 'node scripts/harness/line-guard.mjs' },
  { name: 'test', command: 'npm run test' },
  { name: 'coverage', command: 'npx vitest run --coverage' },
  { name: 'build', command: 'npm run build' },
  { name: 'rules-parity', command: 'node scripts/harness/rules-parity.mjs' },
];
```
하네스 결과 테이블 6번째 행:
```
| 6 | rules-parity | `node scripts/harness/rules-parity.mjs` | 0 | 0.11s | PASS |
```

### 조건 5: 자체 시험이 실제 로직을 태우는가
- 기본 모드 (`main()`):
```javascript
const result = verifyRulesParity(localRulesPath, targetRulesPath);
```
- `verifyRulesParity()` 내부:
```javascript
export function verifyRulesParity(localPath, targetPath) {
  ...
  const localContent = fs.readFileSync(localPath, 'utf8');
  const targetContent = fs.readFileSync(targetPath, 'utf8');
  return compareRulesContent(localContent, targetContent);
}
```
- `runSelfTest()` 내부:
```javascript
// 시험 1, 2, 4에서 동일한 compareRulesContent 호출
const r1 = compareRulesContent(s1Local, s1Target);
const r2 = compareRulesContent(s2Local, s2Target);
const r4 = compareRulesContent(s4Local, s4Target);

// 시험 3에서 동일한 verifyRulesParity 호출
const r3 = verifyRulesParity(localFile, nonExistentFile);
```
기본 모드와 자체 시험 모드가 동일한 `compareRulesContent` 및 `verifyRulesParity` 핵심 로직 함수를 직접 호출합니다.

### 조건 6: 규칙 무손상 (`diff` 명령)
명령:
`bash -c "diff <(sed 's|//.*||' firestore.rules | tr -d '\r' | grep -v '^[[:space:]]*$') <(sed 's|//.*||' ../MY-DB/firestore.rules | tr -d '\r' | grep -v '^[[:space:]]*$')"`
- Exit code: **0**
- 출력: (출력 없음, 100% 일치)

### 조건 7: 상대 저장소 무손상 (`git -C ../MY-DB status --short`)
- Exit code: **0**
- `firestore.rules` 및 `scripts/` 변경 사항 없음 확인:
```
 M PLAN.md
?? .agents/rules/common-security.md
?? .handoff-bom-stripped.log
?? .handoff-snapshot.json
?? B0_agy_stderr.txt
?? B0_agy_stderr2.txt
?? B0_agy_stderr3.txt
?? B0_agy_stdout.txt
?? B0_agy_stdout2.txt
?? B0_agy_stdout3.txt
?? B0_prompt.txt
?? B0_prompt2.txt
?? B0_prompt3.txt
?? B3_agy_stderr.txt
?? B3_agy_stdout.txt
?? N2-push-main/
?? PLAN_API_HARDENING.md
?? PLAN_APPROVAL_POLICY_SERVER_ENFORCEMENT.md
?? PLAN_ARIA.md
?? PLAN_COMMIT_PUSH_5ENGINES.md
?? PLAN_COMMIT_PUSH_APPROVAL_POLICY.md
?? PLAN_COMMIT_PUSH_I18N_29KEYS.md
?? PLAN_COMMIT_PUSH_MULTICURRENCY.md
?? PLAN_CRYPTO.md
?? PLAN_DEPENDABOT.md
?? PLAN_DEPLOY_ALL_APPROVED.md
?? PLAN_DYNAMIC_CLASSIFY.md
?? PLAN_ENV_SECRET_REQUIRED_REVERT.md
?? PLAN_FETCH_TIMEOUT_FINAL.md
?? PLAN_FIX_FINANCE_ROUTE_AUTH_CONSISTENCY.md
?? PLAN_FOLLOWUP.md
?? PLAN_I18N_MISSING_29_KEYS.md
?? PLAN_INFRA.md
?? PLAN_LOGIN_SESSION_FAIL_UX.md
?? PLAN_MFA.md
?? PLAN_MFA_BACKUP_CODES.md
?? PLAN_MFA_CROSS_TAB_GATE.md
?? PLAN_MFA_EMAIL_RECOVERY.md
?? PLAN_MFA_LOGIN_RECOVERY.md
?? PLAN_MFA_MODAL_LAYOUT_AND_REAUTH_TODO.md
?? PLAN_MFA_MODAL_SCOPE_FIX.md
?? PLAN_MFA_RECOVERY_DEBUG_LOG.md
?? PLAN_MFA_RECOVERY_JOIN_COMPANY_RACE_FIX.md
?? PLAN_MFA_RECOVERY_REDIRECT_FIX.md
?? PLAN_MFA_REDIRECT_LOOP_FIX.md
?? PLAN_MFA_RENAME_AND_RECOVERY_FIX.md
?? PLAN_MFA_RESET_AND_KEYPAD.md
?? PLAN_MFA_SECURITY_FIX.md
?? PLAN_MFA_TEST_MOCK_FIX.md
?? PLAN_OG_IMAGE_FIX.md
?? PLAN_POLICY.md
?? PLAN_QMS_DATA_INTEGRITY.md
?? PLAN_QMS_LOGIC.md
?? PLAN_RATELIMIT_ONLY.md
?? PLAN_REMAINING.md
?? PLAN_RESTORE_ROUTES.md
?? PLAN_RETENTION.md
?? PLAN_SECURITY.md
?? PLAN_SEO_DOMAIN_FIX.md
?? PLAN_SESSION_RATELIMIT_FIX.md
?? PLAN_URGENT_ENV_CRASH_FIX.md
?? PLAN_WORM_ARCHIVE.md
?? S2_agy_stderr.txt
?? S2_agy_stdout.txt
?? _batch_B3_APICFG.md
?? _batch_PLAN_PREV_SAVED.md
?? _batch_S2_RULESYNC.md
?? _prod_batches/CO-P1_PLAN.md
?? _prod_batches/N2-push-main/
?? _prod_batches/P1/
?? _prod_batches/REPORT_CO-P1.md
?? scripts/check_line_counts.js
```

### 조건 8: 줄 수 확인
- 파일: `scripts/harness/rules-parity.mjs`
- 줄 수: **167줄** (200줄 이하 제한 충족)

### 조건 9: owns 밖 무손상 (`git status --short`)
```
 M AGENTS.md
 M PLAN.md
 M scripts/harness.mjs
?? .agents/rules/common-security.md
?? .handoff-snapshot.json
?? PLAN_C4_SAVED.md
?? PLAN_PUSH_SAVED.md
?? REPORT_PUSH.md
?? REPORT_S3_PARITY.md
?? _batch/
?? scripts/harness/rules-parity.mjs
?? src/app/api/admin/update-subscription/route.test.ts
?? src/app/api/cron/expire-subscriptions/route.test.ts
?? src/app/api/subscriptions/credit/route.test.ts
```
> 이번 작업으로 새로 변경/생성된 파일은 오직 `owns`에 명시된 `scripts/harness/rules-parity.mjs`, `scripts/harness.mjs`, `REPORT_S3_PARITY.md` 3개뿐입니다.

---

## 4. 하지 못한 것 (Items Not Done)

- **없음**: PLAN.md의 모든 지침 및 완료 조건(1~10) 100% 이행 완료.
