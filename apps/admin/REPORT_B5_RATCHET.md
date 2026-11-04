# B5 — 커버리지 래칫 교정 완료 보고서

## 실측치 및 설정 요약
- **클린 체크아웃 실측 functions**: 1.55%
- **설정된 임계값**: 1.5%
- **여유율**: 0.05%p
- **기타 임계값**: statements 5.1%, branches 4.5%, lines 5.4% (변경 없음 유지)

---

## 1. 바뀐 값 (`grep -n -A5 "thresholds" vitest.config.mts`)

```
11:      thresholds: {
12-        statements: 5.1,
13-        branches: 4.5,
14-        functions: 1.5,
15-        lines: 5.4,
16-      },
```

---

## 2. 미커밋 테스트 3개 미추적 확인 (`git status --short`)

```
 M AGENTS.md
 M PLAN.md
 M vitest.config.mts
?? .agents/rules/common-security.md
?? .handoff-snapshot.json
?? PLAN_C4_SAVED.md
?? PLAN_PUSH_SAVED.md
?? REPORT_PUSH.md
?? _batch/
?? src/app/api/admin/update-subscription/route.test.ts
?? src/app/api/cron/expire-subscriptions/route.test.ts
?? src/app/api/subscriptions/credit/route.test.ts
```

> **확인 결과**:
> - `src/app/api/admin/update-subscription/route.test.ts`
> - `src/app/api/cron/expire-subscriptions/route.test.ts`
> - `src/app/api/subscriptions/credit/route.test.ts`
> 위 3개 테스트 파일은 커밋/스테이징/원복/stash 없이 여전히 미추적(`??`) 상태로 보존되었습니다.

---

## 3. 하네스 검증 결과 (`npm run harness`)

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

========================================
             Harness Results            
========================================
최종 결과: 5/5 통과

| 순서 | 게이트명 | 실행 명령 | Exit Code | 소요 시간 | 결과 |
|---|---|---|---|---|---|
| 1 | typecheck | `npm run typecheck` | 0 | 9.50s | PASS |
| 2 | line-guard | `node scripts/harness/line-guard.mjs` | 0 | 0.18s | PASS |
| 3 | test | `npm run test` | 0 | 2.77s | PASS |
| 4 | coverage | `npx vitest run --coverage` | 0 | 4.87s | PASS |
| 5 | build | `npm run build` | 0 | 20.39s | PASS |

모든 게이트 통과 (exit code 0)
```
