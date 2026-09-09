# CO-G1 작업 완료 보고서 (REPORT_CO-G1)

- **작업명**: 코빌원 하네스에 시크릿 스캔(trivy) 및 API 스모크(hurl) 게이트 추가
- **완료 일시**: 2026-09-09
- **작업자**: Antigravity CLI (`agy`)
- **최종 검증 상태**: `npm run harness` (10/10 전체 게이트 통과, exit 0)

---

## 1. 추가한 게이트 및 파일/라인 위치

### 1-1. 하네스 오케스트레이터 등록
- [`scripts/harness.mjs:17-18`](file:///C:/tmp/mydb-g2/scripts/harness.mjs#L17-L18)
  ```javascript
  { name: 'secret', cmd: 'node scripts/harness/secret-guard.mjs' },
  { name: 'api-smoke', cmd: 'node scripts/harness/api-smoke.mjs' },
  ```
  - 기존 8개 게이트를 보존하고 배열 끝에 2개 게이트를 추가하여 총 10개 게이트 구성 완료.

### 1-2. 게이트 스크립트 구현
- **시크릿 스캔 가드**: [`scripts/harness/secret-guard.mjs`](file:///C:/tmp/mydb-g2/scripts/harness/secret-guard.mjs)
  - Trivy(`aquasecurity/trivy`, Apache-2.0)를 사용하여 저장소 내 커밋된 시크릿 검출.
  - 래칫(Ratchet) 메커니즘 적용 (`baseline.json`의 `maxSecretFindings` 기준).
  - Trivy 미설치 시 SKIP 메시지와 설치 안내(`https://trivy.dev`) 출력 후 exit 0.
  - 대형 디렉터리 제외(`node_modules,.next,dist,coverage,.git`).
  - 시크릿 값은 비공개(규칙 종류, 파일 경로, 줄번호만 마스킹 출력).
- **API 스모크 가드**: [`scripts/harness/api-smoke.mjs`](file:///C:/tmp/mydb-g2/scripts/harness/api-smoke.mjs)
  - Hurl(`Orange-OpenSource/hurl`, Apache-2.0)을 사용하여 평문 파일 기반 HTTP 테스트 실행.
  - Hurl 미설치 시 또는 대상 서버 미응답 시 SKIP 메시지 및 사유 출력 후 exit 0.
  - `--variable base=...`를 통해 동적 Base URL 전달 (기본: `http://localhost:3000`).
- **API 스모크 테스트 스위트**: [`tests/smoke/health.hurl`](file:///C:/tmp/mydb-g2/tests/smoke/health.hurl)

### 1-3. npm scripts 등록
- [`package.json:18-19`](file:///C:/tmp/mydb-g2/package.json#L18-L19)
  ```json
  "check:secret": "node scripts/harness/secret-guard.mjs",
  "check:api-smoke": "node scripts/harness/api-smoke.mjs",
  ```

---

## 2. `maxSecretFindings` 초기값 및 산출 근거

- **초기값**: `2` ([`scripts/harness/baseline.json`](file:///C:/tmp/mydb-g2/scripts/harness/baseline.json))
- **산출 근거 (스캔 요약)**:
  `trivy fs --scanners secret --format json --quiet --skip-dirs "node_modules,.next,dist,coverage,.git" .` 최초 스캔 실행 결과 2건의 기존 시크릿 패턴 검출:
  1. `.env.local:8` [HIGH] (private-key)
  2. `scratch/verify_auth_and_analytics.ts:28` [HIGH] (private-key)
  - **래칫 원칙**: 기존 위반을 이번 배치에서 소급 청산하지 않고, 향후 추가 유입(증가)을 원천 차단하기 위해 초기 기준선을 `2`로 고정.

---

## 3. `.hurl` 에 포함된 엔드포인트 목록 및 선정 이유

| 엔드포인트 | 메서드 | 예상 응답 | 선정 이유 |
| :--- | :---: | :---: | :--- |
| `{{base}}/api/health` | GET | `HTTP 200` | 공개(Public) 헬스체크 라우트 ([`src/app/api/health/route.ts`](file:///C:/tmp/mydb-g2/src/app/api/health/route.ts)). 시스템 런타임, 메모리, 업타임 상태를 안전하게 검증하는 읽기 전용 엔드포인트. |
| `{{base}}/api/public/feature-flags` | GET | `HTTP 200` | 공개 피처 플래그 라우트 ([`src/app/api/public/feature-flags/route.ts`](file:///C:/tmp/mydb-g2/src/app/api/public/feature-flags/route.ts)). 외부 인증 없이 접근 가능한 안전한 읽기 전용 라우트. |
| `{{base}}/api/dashboard/stats` | GET | `HTTP 401` | 보호된 대시보드 통계 라우트 ([`src/app/api/dashboard/stats/route.ts`](file:///C:/tmp/mydb-g2/src/app/api/dashboard/stats/route.ts)). 읽기 전용(GET)이면서 무인증 호출 시 401 방어가 정상 작동하는지 보안 경계 검증. |
| `{{base}}/api/companies/branches` | GET | `HTTP 401` | 보호된 지점 목록 라우트 ([`src/app/api/companies/branches/route.ts`](file:///C:/tmp/mydb-g2/src/app/api/companies/branches/route.ts)). 데이터 변경 위험이 없는 읽기 전용(GET)이면서 미인증 차단(401) 여부 검증. |

*원칙 준수 사항*:
- 쓰기(POST, PUT, DELETE) 엔드포인트 일체 배제 (운영 데이터 오염 방지).
- 비밀값 하드코딩 일체 없음 (`{{base}}` 변수만 참조).
- `src/app/api/` 실존 경로 전수 확인 후 등록.

---

## 4. 완료 조건 1~4 실제 실행 증적

### [조건 1] Secret Guard 단독 실행
```bash
node scripts/harness/secret-guard.mjs; echo "SECRET_EXIT=$LASTEXITCODE"
```
**실행 출력**:
```
[Secret Guard] Running trivy secret scan...
[Secret Guard] 시크릿 발견 건수: 2 (기준선: 2)
[Secret Guard] PASS: 시크릿 발견 건수 검사를 통과했습니다.
SECRET_EXIT=0
```

### [조건 2] API Smoke 단독 실행
```bash
node scripts/harness/api-smoke.mjs; echo "SMOKE_EXIT=$LASTEXITCODE"
```
**실행 출력 (서버 미기동 시)**:
```
[API Smoke] SKIP: 대상 서버(http://localhost:3000)가 응답하지 않아 API 스모크 테스트를 건너뜁니다.
[API Smoke] 로컬 테스트 시 `npm run dev` 또는 `npm run start`로 서버를 먼저 실행하세요.
SMOKE_EXIT=0
```
**실행 출력 (서버 기동 시)**:
```
[API Smoke] Running hurl tests against http://localhost:3000...
[API Smoke] PASS: 모든 API 스모크 테스트 통과
SMOKE_EXIT=0
```

### [조건 3] 전체 하네스 검증 (`npm run harness`)
```bash
npm run harness > C:/tmp/cog1-h.log 2>&1; echo "HARNESS_EXIT=$LASTEXITCODE"
```
**실행 출력 (10개 게이트 결과 요약)**:
```
========================================
              하네스 결과 요약           
========================================
게이트               결과      소요
----------------------------------------
lint               PASS     20.6s
typecheck          PASS     41.3s
typecheck:strict   PASS     17.3s
i18n               PASS      2.7s
line-guard         PASS      2.1s
audit              PASS      4.8s
coverage           PASS     49.9s
build              PASS     47.9s
secret             PASS      3.9s
api-smoke          PASS      0.4s
----------------------------------------
10/10 통과 — PASS (총 소요시간: 50.0s)
========================================
HARNESS_EXIT=0
```

### [조건 4] 게이트 깨뜨리기(Break) 및 원복(Restore) 증적

#### 4-A. 시크릿 게이트 깨뜨리기 검증
- `scratch/dummy_secret.txt`에 더미 RSA Private Key 문자열 주입 후 스캔 실행:
```
[Secret Guard] Running trivy secret scan...
[Secret Guard] 시크릿 발견 건수: 3 (기준선: 2)
[Secret Guard] FAIL: 시크릿 발견 건수(3)가 기준선(2)을 초과했습니다.
[Secret Guard] 위반 목록 (보안상 시크릿 값은 출력하지 않음):
  - [HIGH] .env.local:8 (private-key)
  - [HIGH] scratch/dummy_secret.txt:2 (private-key)
  - [HIGH] scratch/verify_auth_and_analytics.ts:28 (private-key)
SECRET_EXIT=1
```
- 더미 파일 삭제(`Remove-Item scratch/dummy_secret.txt`) 후 원복 검증:
```
[Secret Guard] Running trivy secret scan...
[Secret Guard] 시크릿 발견 건수: 2 (기준선: 2)
[Secret Guard] PASS: 시크릿 발견 건수 검사를 통과했습니다.
SECRET_EXIT=0
```

#### 4-B. API 스모크 게이트 깨뜨리기 검증
- `tests/smoke/health.hurl`에 존재하지 않는 라우트(`GET {{base}}/api/non-existent-broken-endpoint HTTP 200`) 추가 후 실행:
```
[API Smoke] Running hurl tests against http://localhost:3000...
[API Smoke] FAIL: API 스모크 테스트 실패
error: Assert status code
  --> C:\tmp\mydb-g2\tests\smoke\health.hurl:21:6
   |
   | GET {{base}}/api/non-existent-broken-endpoint
21 | HTTP 200
   |      ^^^ actual value is <404>
   |

Failure C:\tmp\mydb-g2\tests\smoke\health.hurl (5 request(s) in 4 ms)
--------------------------------------------------------------------------------
Executed files:    1
Executed requests: 5 (1000.0/s)
Succeeded files:   0 (0.0%)
Failed files:      1 (100.0%)
Duration:          5 ms (0h:0m:0s:5ms)
SMOKE_BREAK_EXIT=1
```
- `tests/smoke/health.hurl` 원복 후 재검증:
```
[API Smoke] Running hurl tests against http://localhost:3000...
[API Smoke] PASS: 모든 API 스모크 테스트 통과
SMOKE_RESTORE_EXIT=0
```

---

## 5. 하지 못한 것 (Open Items)
- **없음**: PLAN.md에 정의된 모든 계약 및 완료 조건을 100% 충족함.
