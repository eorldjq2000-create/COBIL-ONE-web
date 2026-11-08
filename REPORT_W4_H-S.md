# W4 H-S 실행 보고

## 1. 최초 기능 RED 증거
명령: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_h_shifts.test.ts`
exit code: **1**. 실제 격리 PostgreSQL, 실제 인증·라우트·트랜잭션 사용. 목/skip 없음.
실패 원인: `09:00~09:00, break=0`, `22:00~06:00, break=480/481`을 기존 자원 POST가 201로 저장함.
실제 단언: `AssertionError: expected 201 to be 400 // Object.is equality`.
```text
Test Files  1 failed (1)
     Tests  3 failed | 1 passed (4)
  Start at  01:01:53
  Duration  6.57s (transform 3.88s, setup 0ms, import 4.37s, tests 1.60s, environment 0ms)
```

## 2. 범위와 시작 상태
시작 `git status --short`, `git diff --name-only`: 출력 없음(깨끗함).
git 공통 ignore 경로 읽기 권한 경고만 있었음. 기존 파일을 되돌리지 않음.
PLAN.md owns 안만 편집. 하위 에이전트·커밋·push·배포 없음. 모든 시험은 포그라운드.
상태: 구현·검증 진행 중. 최종 통과 선언 전 필수 공유 계약 합류와 harness 검증 필요.
