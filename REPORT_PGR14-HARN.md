# PGR14-HARN 완료 보고서

> **작업 일시**: 2026-11-08  
> **계약(PLAN)**: `PGR14-HARN`  
> **목표**: 통합 하네스 20+1 게이트 직렬화 및 api-smoke 자체 기동, direct-fetch-ratchet 등록, 하네스 자체 시험 통과  
> **원칙 준수**: 포그라운드 실행, 커밋 금지, BOM 없음, src·db·tests 수정 금지, 기준선 완화 금지

---

## 1. 바뀐 것 (Changes Made)

### 1-1. 무거운 게이트 동시 상한 1(직렬) 및 빠른 실패 순서 재배치 (`scripts/harness.mjs`)
- `scheduleGates`의 `maxHeavyConcurrency` 기본값을 `2`에서 `1`로 변경하여 무거운 게이트들이 동시 실행 없이 완전 직렬로 구동되도록 전환했습니다.
- 게이트 순서를 빠른 실패 순서로 재배열했습니다:
  1. 14개 경량 게이트 병렬 즉시 실행 (`lint`, `i18n`, `line-guard`, `audit`, `secret`, `portal-auth-points`, `kst-guard`, `error-leak`, `view-inline`, `modal-portal`, `route-params-guard`, `firebase-ratchet`, `direct-fetch-ratchet`, `client-secret`)
  2. 무거운 게이트 직렬 실행: `typecheck` → `typecheck:strict` → `pg` (1.5초 내 DB 검증) → `ui` (메모리 경쟁 없이 단독 실행하여 워커 타임아웃 차단) → `coverage` → `build`
  3. `api-smoke`: `build` 게이트 완료 후 실행

### 1-2. `smoke-server.mjs` 신설 및 `api-smoke` 자동 기동 연동
- **`scripts/harness/smoke-server.mjs`**:
  - `findAvailablePort(preferredPort, host)`: 미사용 포트 동적 탐색 및 포트 충돌 자동 회피.
  - `waitForReady(url, { timeoutMs, child })`: `/api/health` 헬스체크 폴링 및 자식 프로세스 조기 비정상 종료 즉시 감지.
  - `startSmokeServer(options)`: `next start -p <port> -H 127.0.0.1` 구동 및 controller 반환.
  - `stopSmokeServer(controller)`: Windows `taskkill /pid <pid> /f /t` 프로세스 트리 강제 종료 및 `SIGTERM`/`SIGKILL` 폴백, 프로세스 비정상 종료 시 자동 정리를 위한 `exit`/`SIGINT`/`SIGTERM` 훅 등록(종료 보장).
- **`scripts/harness.mjs` 연동**:
  - `build` 게이트 성공 시 `smoke-server`를 빈 포트로 기동하고 `SMOKE_BASE_URL`을 주입하여 `api-smoke` 실행. `finally` 블록에서 서버 종료 보장.
  - `build` 게이트 실패 시 `api-smoke`는 `SKIP`이 아닌 `FAIL`("build 실패로 실행 불가")로 확정.
- **`scripts/harness/api-smoke.mjs`**:
  - `SMOKE_BASE_URL` 주입 시 서버 미응답이면 `FAIL`(1) 반환, 환경변수 미제공(로컬 테스트) 시 안내 후 `SKIP`(0) 반환하도록 분기 정리.

### 1-3. `direct-fetch-ratchet` 게이트 등록 (`scripts/harness.mjs`)
- SECFIX3에서 생성된 직접 fetch 감시 스크립트를 하네스 `gates` 배열에 공식 등록 (`node scripts/harness/direct-fetch-ratchet.mjs`).
- 총 게이트 수: 21개 게이트.

### 1-4. 하네스 자체 시험 추가 및 보강 (`scripts/harness/*.test.mjs`)
- **`scripts/harness/smoke-server.test.mjs`**: 포트 선택, 가상 서버 기동, 준비 신호 대기, 종료 보장, 조기 종료 오류 처리 5개 시험 작성.
- **`scripts/harness/api-smoke.test.mjs`**: hurl 설치 검사, 서버 상태 확인, `SMOKE_BASE_URL` 유무에 따른 FAIL/SKIP 분기 6개 시험 작성.
- **`scripts/harness/schedule.test.mjs`**: 기본 직렬(동시 1개) 실행 검증, 빠른 실패 순서 검증, `direct-fetch-ratchet` 등록 검증, 가벼운 게이트 즉시 실행 검증, `build` 실패 시 `api-smoke` FAIL 검증, `build` 성공 시 `smoke-server` 구동 및 종료 보장 검증 7개 시험 작성.

---

## 2. 예상 소요 (Estimated Duration)

- **경량 게이트 14개 (병렬)**: 약 1~3초 내 전체 완료
- **무거운 게이트 6개 (직렬, maxHeavyConcurrency: 1)**:
  - `typecheck` / `typecheck:strict`: ~5초
  - `pg`: ~1.5초 (Postgres 미연결 시 1.5초 만에 fail-fast)
  - `ui`: ~15~20초 (메모리 경쟁 없이 단독 실행되어 vitest forks worker 시작 시간 초과 방지)
  - `coverage`: ~20~25초
  - `build`: ~25~35초
- **`api-smoke`**: smoke server 기동 ~2~3초 + hurl 스모크 테스트 ~0.3초 = ~3초
- **총 예상 소요 시간**: 약 1분 15초 ~ 1분 30초 (모든 게이트 안정 직렬 격리 완주)

---

## 3. 남은 위험 (Remaining Risks)

1. **Postgres 미구동 시 `pg` 게이트 실패**:
   - 하네스 실행 환경(WSL/로컬)에서 127.0.0.1:5432가 열려있지 않으면 `pg` 게이트가 1.5초 만에 올바르게 FAIL 처리됩니다.
2. **`build` 실패 시 `api-smoke` FAIL 전파**:
   - 계약 요구사항에 따라 `build`가 실패하면 `api-smoke`는 `SKIP`이 아닌 `FAIL`("build 실패로 실행 불가") 처리되므로 빌드 통과가 선행되어야 합니다.
3. **hurl 미설치 환경**:
   - `hurl` CLI가 없는 환경에서는 `api-smoke.mjs`가 안내와 함께 SKIP 처리됩니다(현재 Windows 환경에는 hurl 8.0.1이 정상 설치되어 있음 확인).

---

## 4. 기계적 검증 결과 (Verification Results)

```bash
cmd.exe /c "node --test scripts/harness/*.test.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/line-guard.mjs && git diff --quiet HEAD -- src db tests scripts/harness/baseline.json scripts/harness/direct-fetch-baseline.json"
```

- **하네스 자체 시험 (`scripts/harness/*.test.mjs`)**: 52 tests, 52 pass, 0 fail (소요 시간 2.56초)
- **직접 fetch 래칫 (`scripts/harness/direct-fetch-ratchet.mjs`)**: PASS (현재 129개 / 기준선 129개)
- **200줄 래칫 (`scripts/harness/line-guard.mjs`)**: PASS (0개 초과 / 기준선 0개)
- **보호 경로 diff 검증 (`src`, `db`, `tests`, `baseline.json`, `direct-fetch-baseline.json`)**: exit 0 (0 diff)
- **수정 파일 소유권(`owns`) 검증**:
  - `scripts/harness.mjs` (수정)
  - `scripts/harness/api-smoke.mjs` (수정)
  - `scripts/harness/schedule.test.mjs` (수정)
  - `scripts/harness/smoke-server.mjs` (신규)
  - `scripts/harness/smoke-server.test.mjs` (신규)
  - `scripts/harness/api-smoke.test.mjs` (신규)
  - `REPORT_PGR14-HARN.md` (신규)
  - `owns` 외 파일 변경 0건
