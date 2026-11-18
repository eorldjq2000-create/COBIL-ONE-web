# REPORT: PGR93-AUDITEXC

## 1. 개요 및 요약
- **목적**: picomatch ReDoS(GHSA-fc5q-39xc-vjpf)가 `@sentry/nextjs`의 빌드 전용 경로로 인해 운영 의존성(prod)에 잡혀 audit 게이트를 막는 문제를 해결하기 위해, 허용 패키지 4개(`picomatch`, `@rollup/pluginutils`, `@rollup/plugin-commonjs`, `@sentry/nextjs`) 및 만료일(2026-12-31) 한정 '빌드 전용(`build-only`)' 예외 정책을 추가.
- **수정 파일 (owns 대조)**:
  - `scripts/harness/auditPolicy.mjs` (owns)
  - `scripts/harness/auditPolicy.test.mjs` (owns)
  - `scripts/harness/audit-exceptions.json` (owns)
  - `scripts/harness.mjs` (owns)
  - `REPORT_PGR93-AUDITEXC.md` (owns)

---

## 2. §1 수정 전 테스트 실행 결과 (Case 7~13 추가 직후)
명령: `node --test scripts/harness/auditPolicy.test.mjs`
종료 코드: 1 (5건 실패)

```text
▶ auditPolicy evaluateAudit
  ✔ Case 1: 예외 GHSA 만 있는 dev high → PASS (1.7002ms)
  ✔ Case 2: 같은 GHSA 가 prod 에도 있으면 FAIL (0.275ms)
  ✔ Case 3: 예외 만료(today > expires) FAIL (0.1747ms)
  ✔ Case 4: 예외에 없는 새 high FAIL (0.1328ms)
  ✔ Case 5: 필드 누락 예외 FAIL (0.18ms)
  ✔ Case 6: 한 패키지에 예외 GHSA + 다른 GHSA 섞이면 FAIL (0.1999ms)
  ✖ Case 7: 빌드 전용 예외, 허용 패키지 4개 안 → PASS (1.0805ms)
  ✖ Case 8: 허용 밖 패키지가 같은 GHSA 를 운영에 들고 오면 FAIL (0.3677ms)
  ✔ Case 9: 다른 운영 high 는 그대로 FAIL (0.3605ms)
  ✖ Case 10: build-only 인데 allowedPackages 없음 → FAIL (0.4254ms)
  ✖ Case 11: build-only 만료일이 기준일+92일 초과 → FAIL (0.7318ms)
  ✖ Case 12: scope 값이 build-only 가 아니면 FAIL (0.2234ms)
  ✔ Case 13: build-only 예외도 만료되면 FAIL (0.1694ms)
✖ auditPolicy evaluateAudit (7.3908ms)
ℹ tests 13
ℹ suites 1
ℹ pass 8
ℹ fail 5
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 85.3822
```

---

## 3. §2~§4 수정 후 테스트 13건 결과
명령: `node --test scripts/harness/auditPolicy.test.mjs`
종료 코드: 0 (전체 통과)

```text
▶ auditPolicy evaluateAudit
  ✔ Case 1: 예외 GHSA 만 있는 dev high → PASS (2.046ms)
  ✔ Case 2: 같은 GHSA 가 prod 에도 있으면 FAIL (0.3389ms)
  ✔ Case 3: 예외 만료(today > expires) FAIL (0.1731ms)
  ✔ Case 4: 예외에 없는 새 high FAIL (0.1375ms)
  ✔ Case 5: 필드 누락 예외 FAIL (0.2071ms)
  ✔ Case 6: 한 패키지에 예외 GHSA + 다른 GHSA 섞이면 FAIL (0.1808ms)
  ✔ Case 7: 빌드 전용 예외, 허용 패키지 4개 안 → PASS (0.3097ms)
  ✔ Case 8: 허용 밖 패키지가 같은 GHSA 를 운영에 들고 오면 FAIL (0.2302ms)
  ✔ Case 9: 다른 운영 high 는 그대로 FAIL (0.2262ms)
  ✔ Case 10: build-only 인데 allowedPackages 없음 → FAIL (0.6583ms)
  ✔ Case 11: build-only 만료일이 기준일+92일 초과 → FAIL (0.1855ms)
  ✔ Case 12: scope 값이 build-only 가 아니면 FAIL (0.1511ms)
  ✔ Case 13: build-only 예외도 만료되면 FAIL (0.1345ms)
✔ auditPolicy evaluateAudit (6.2394ms)
ℹ tests 13
ℹ suites 1
ℹ pass 13
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 96.7007
```

---

## 4. Verify 실행 결과
명령: `node --test scripts/harness/auditPolicy.test.mjs && node --test scripts/harness/schedule.test.mjs && node scripts/harness/audit-guard.mjs`
종료 코드: 0

### 세부 실행 출력:
- `node --test scripts/harness/auditPolicy.test.mjs`: exit 0 (13 passed, 0 failed)
- `node --test scripts/harness/schedule.test.mjs`: exit 0 (7 passed, 0 failed)
- `node scripts/harness/audit-guard.mjs`: exit 0

`audit-guard.mjs` 출력 발췌:
```text
[Audit Guard] Running npm audit --json...
[Audit Guard] Running npm audit --omit=dev --json...
[Audit Guard] 예외 적용된 취약점 목록:
  - [예외 적용] @rollup/plugin-commonjs (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] @rollup/pluginutils (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] @sentry/nextjs (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] @ts-morph/common (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] @typescript-eslint/typescript-estree (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] anymatch (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] chokidar (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] eslint-import-resolver-typescript (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] fast-glob (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] lint-staged (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] micromatch (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] node-gyp (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] picomatch (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] re2 (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] readdirp (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] sucrase (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] tailwindcss (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] tinyglobby (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] vite (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
  - [예외 적용] vitest (GHSA-fc5q-39xc-vjpf, 만료일: 2026-12-31)
[Audit Guard] 현재 취약점: critical=0, high=0, moderate=26, low=1 (기준선: critical=0, high=0)
[Audit Guard] PASS: 보안 취약점 래칫 검사를 통과했습니다.
```

---

## 5. `git diff --stat`
```text
 scripts/harness.mjs                   |   2 +-
 scripts/harness/audit-exceptions.json |   7 ++
 scripts/harness/auditPolicy.mjs       |  74 +++++++++++-
 scripts/harness/auditPolicy.test.mjs  | 208 ++++++++++++++++++++++++++++++++++
 4 files changed, 286 insertions(+), 5 deletions(-)
```

---

## 6. 금지 사항 준수 확인
- [x] auditPolicy.test.mjs Case 1~6 입력·단언 변경 없음
- [x] scope 없는 예외 동작 유지 (Case 2 FAIL 유지)
- [x] baseline.json 기준선 미변경
- [x] package.json, package-lock.json 미변경 (npm audit fix 실행 안 함)
- [x] allowedPackages 와일드카드·빈 문자열 차단, 만료일 상한(92일) 적용
- [x] audit-guard.mjs 미변경
- [x] harness.mjs 내 audit 게이트 외 다른 게이트 미변경
