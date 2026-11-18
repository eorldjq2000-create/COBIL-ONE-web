---
intent: "PGR93-AUDITEXC: picomatch ReDoS(GHSA-fc5q-39xc-vjpf, 고친 판 없음)가 @sentry/nextjs 의 빌드 전용 경로로 운영 의존성에 잡혀 audit 게이트가 배포를 막는다. 사장님 11-18 승인(B안): 이 취약점 하나만, 허용 패키지 4개 안에서만, 만료일 2026-12-31 까지 받는 '빌드 전용' 예외를 감사 정책에 추가한다. 다른 운영 취약점은 그대로 막는다"
risk: medium
base: 1ac3a141
owns:
  - scripts/harness/auditPolicy.mjs
  - scripts/harness/auditPolicy.test.mjs
  - scripts/harness/audit-exceptions.json
  - scripts/harness.mjs
  - REPORT_PGR93-AUDITEXC.md
owns_source: "클로드 조사(1ac3a141). auditPolicy.mjs:62-223 evaluateAudit, :79-90 예외 필드 검사, :123 운영 기준선 비교, :157 noneInProd, :172-175 운영 존재 시 예외 거부 사유, :208 ok 계산. audit-exceptions.json 은 braces 예외 1건. harness.mjs:25 audit 게이트 명령. auditPolicy.test.mjs 는 node:test 로 Case 1~6 이 있으나 어떤 게이트도 실행하지 않는다(package.json·harness.mjs 에 node --test 없음). 실제 운영 감사(npm audit --omit=dev) 결과: high 4 = picomatch(via GHSA-fc5q-39xc-vjpf, effects pluginutils·plugin-commonjs) · @rollup/pluginutils(via picomatch) · @rollup/plugin-commonjs(via pluginutils·picomatch) · @sentry/nextjs(via plugin-commonjs 와 moderate 인 bundler-plugins·webpack-plugin). 문제 부품은 node_modules/@sentry/nextjs/build/cjs/config/loaders/wrappingLoader.js:3 에서만 불리고 그 로더는 config/webpack.js:137·149·164 에서만 등록된다."
tests_checked:
  - "scripts/harness/auditPolicy.test.mjs Case 1~6 은 고치지 않고 그대로 통과해야 한다(특히 Case 2: scope 없는 예외는 운영에 있으면 여전히 FAIL)"
  - "scripts/harness/schedule.test.mjs 는 gates 의 name 만 본다 — audit 의 cmd 문자열을 바꿔도 깨지지 않는다(:65·:81)"
verify: node --test scripts/harness/auditPolicy.test.mjs && node --test scripts/harness/schedule.test.mjs && node scripts/harness/audit-guard.mjs
attempt: 1
open:
  - none
---

# PGR93-AUDITEXC — 빌드 전용 기한부 감사 예외

## 확정 사실

- 지금 규칙: 예외 GHSA 가 운영 감사에도 있으면 무조건 거부(auditPolicy.mjs:157 `noneInProd`, :172-175). 운영 high 수가 기준선 0 을 넘으면 실패(:123, :208).
- 예외 파일 형식(audit-exceptions.json): `{ ghsa, reason, expires }` 배열. 필드 검사는 :79-90.
- `getGhsasForPackage(pkg, vulns, new Set(), { includeAllSeverities: false })` 는 high/critical 사슬만 따라간다. 위 운영 결과에서 네 패키지 모두 `{GHSA-FC5Q-39XC-VJPF}` 하나만 돌려준다(@sentry/nextjs 의 moderate via 는 건너뜀).

## 할 일

### §1 실패하는 시험 먼저 (auditPolicy.test.mjs 끝, Case 6 뒤에 추가)

공통 픽스처 — 실제 운영 감사 모양을 그대로 쓴다:
```js
const FC5Q = 'https://github.com/advisories/GHSA-fc5q-39xc-vjpf';
const chainVulns = () => ({
  picomatch: { name: 'picomatch', severity: 'high', via: [{ url: FC5Q, severity: 'high', range: '<=4.0.7' }] },
  '@rollup/pluginutils': { name: '@rollup/pluginutils', severity: 'high', via: ['picomatch'] },
  '@rollup/plugin-commonjs': { name: '@rollup/plugin-commonjs', severity: 'high', via: ['@rollup/pluginutils', 'picomatch'] },
  '@sentry/nextjs': { name: '@sentry/nextjs', severity: 'high', via: ['@rollup/plugin-commonjs', '@sentry/bundler-plugins'] },
  '@sentry/bundler-plugins': { name: '@sentry/bundler-plugins', severity: 'moderate', via: [{ url: 'https://github.com/advisories/GHSA-3g3m-2fjr-6pw4', severity: 'moderate' }] },
});
const buildOnlyEx = {
  ghsa: 'GHSA-fc5q-39xc-vjpf', reason: 'test', expires: '2026-12-31', scope: 'build-only',
  allowedPackages: ['picomatch', '@rollup/pluginutils', '@rollup/plugin-commonjs', '@sentry/nextjs'],
};
```
full·prod 모두 `{ vulnerabilities: chainVulns(), metadata: { vulnerabilities: { critical: 0, high: 4, moderate: 1, low: 0 } } }` 를 기본으로 쓰고 today 는 `'2026-11-18'`, baseline 은 기존 `defaultBaseline`.

| 이름 | 입력 변형 | 단언 |
|---|---|---|
| Case 7: 빌드 전용 예외, 허용 패키지 4개 안 → PASS | 기본 그대로, exceptions `[buildOnlyEx]` | `result.ok === true`, `result.counts.high === 0`, `result.excepted.map(e=>e.pkg).sort()` 가 허용 4개를 정렬한 배열과 같다 |
| Case 8: 허용 밖 패키지가 같은 GHSA 를 운영에 들고 오면 FAIL | prod·full 에 `foo: { name:'foo', severity:'high', via:['picomatch'] }` 추가, high 5 | `ok === false`, reasons 중 하나가 `foo` 와 `allowedPackages` 를 둘 다 포함 |
| Case 9: 다른 운영 high 는 그대로 FAIL | prod·full 에 `bar: { name:'bar', severity:'high', via:[{ url:'https://github.com/advisories/GHSA-aaaa-bbbb-cccc', severity:'high' }] }` 추가, high 5 | `ok === false`, reasons 중 하나가 `운영 의존성(prod)` 포함 |
| Case 10: build-only 인데 allowedPackages 없음 → FAIL | `{ ...buildOnlyEx, allowedPackages: undefined }` | `ok === false`, reasons 중 하나가 `allowedPackages` 포함 |
| Case 11: build-only 만료일이 기준일+92일 초과 → FAIL | `{ ...buildOnlyEx, expires: '2027-03-01' }` | `ok === false`, reasons 중 하나가 `92일` 포함 |
| Case 12: scope 값이 build-only 가 아니면 FAIL | `{ ...buildOnlyEx, scope: 'prod' }` | `ok === false`, reasons 중 하나가 `scope` 포함 |
| Case 13: build-only 예외도 만료되면 FAIL | today `'2027-01-01'` | `ok === false`, reasons 중 하나가 `만료` 포함 |

먼저 이 7건이 지금 코드에서 Case 7 만 실패(나머지는 이미 FAIL 이라 통과할 수도 있음)하는 것을 `node --test scripts/harness/auditPolicy.test.mjs` 로 확인하고 보고서에 적는다.

### §2 auditPolicy.mjs 수정

1. :79-90 필드 검사 뒤(:90 `continue;` 블록 다음, :92 `const ghsaKey` 앞)에 추가 검사:
   - `ex.scope !== undefined && ex.scope !== 'build-only'` → reasons `예외 scope 값이 올바르지 않습니다: ${ex.scope} (허용: build-only) (ghsa: ${ex.ghsa})`, hasExceptionError, continue.
   - `ex.scope === 'build-only'` 이고 `allowedPackages` 가 비어 있지 않은 문자열 배열이 아니면 → reasons `빌드 전용 예외에 allowedPackages(문자열 배열)가 필요합니다 (ghsa: ${ex.ghsa})`, hasExceptionError, continue.
   - `ex.scope === 'build-only'` 이고 `Date.parse(expires) - Date.parse(checkDate) > 92 * 86400000` → reasons `빌드 전용 예외의 만료일은 기준일로부터 92일 이내여야 합니다: ${ex.ghsa} (만료일: ${expires})`, hasExceptionError, continue.
   - 만료 검사(:95)는 지금 자리 그대로 둔다(빌드 전용도 같은 검사를 받는다).
2. :101 `validExceptionsMap.set` 값에 `scope: ex.scope, allowedPackages: ex.allowedPackages ? new Set(ex.allowedPackages) : null` 를 더한다.
3. 함수 안 지역 함수 하나: `const buildOnlyAllows = (g, pkg) => { const e = validExceptionsMap.get(g); return !!e && e.scope === 'build-only' && e.allowedPackages.has(pkg); };`
4. 운영 검사(:110-127): :118 뒤에서 운영 high/critical 패키지마다 `getGhsasForPackage(pkg, prodVulns, new Set(), { includeAllSeverities: false })` 를 구하고, 비어 있지 않고 모든 g 가 `buildOnlyAllows(g, pkg)` 이면 심각도별로 `prodExceptedCritical`·`prodExceptedHigh` 를 센다. 어떤 g 가 build-only 예외인데 `pkg` 가 allowedPackages 밖이면 reasons `${pkg}: 빌드 전용 예외(${g})의 allowedPackages 밖에서 발견되어 예외를 적용할 수 없습니다.` 를 넣고 hasExceptionError = true.
   그다음 `const effProdCritical = Math.max(0, prodCritical - prodExceptedCritical)`, `effProdHigh` 도 같게. :123 비교·:125 문구·:208 ok 계산을 eff 값으로 바꾼다.
5. :157 `noneInProd` 를 `ghsaList.every((g) => !prodGhsas.has(g) || (validExceptionsMap.get(g)?.scope === 'build-only' && (!prodVulns[pkgName] || buildOnlyAllows(g, pkgName))))` 로 바꾼다. :172-175 의 거부 사유 문구는 그대로 둔다.
6. `excepted` 에는 지금처럼 full 반복(:163-166)에서만 넣는다(운영 쪽에서 또 넣지 마라 — 중복).

### §3 예외 등록 (audit-exceptions.json 배열 끝에 추가)

```json
{
  "ghsa": "GHSA-fc5q-39xc-vjpf",
  "reason": "picomatch ≤4.0.7 ReDoS, 고친 판 없음(최신 4.0.7, 2026-08-24). @sentry/nextjs 의 웹팩 감싸기 로더(build/cjs/config/loaders/wrappingLoader.js)가 빌드 때만 부르는 @rollup/plugin-commonjs 경유 — 고객 요청 경로 없음, 터보팩 빌드에서는 로더가 등록되지 않음. 사장님 2026-11-18 승인(B안)",
  "expires": "2026-12-31",
  "scope": "build-only",
  "allowedPackages": ["picomatch", "@rollup/pluginutils", "@rollup/plugin-commonjs", "@sentry/nextjs"]
}
```
기존 braces 항목은 한 글자도 바꾸지 마라.

### §4 감사 시험을 게이트에 연결 (harness.mjs:25)

`{ name: 'audit', cmd: 'node --test scripts/harness/auditPolicy.test.mjs && node scripts/harness/audit-guard.mjs' }` 로 바꾼다. 다른 게이트 줄은 건드리지 않는다.

### §5 확인·보고서·커밋

- verify 를 포그라운드로 돌려 세 명령의 종료 코드를 적는다. `node scripts/harness/audit-guard.mjs` 출력에서 `[예외 적용]` 줄과 `현재 취약점:` 줄을 그대로 붙인다(기대: high=0, PASS).
- `REPORT_PGR93-AUDITEXC.md`: §1 의 수정 전 실행 결과, 수정 후 시험 13건 결과, verify 결과, `git diff --stat`. 커밋 1개: `fix(harness): PGR93 picomatch 빌드 전용 기한부 감사 예외`.

## 허용

- §1~§4 에 적은 네 파일 수정과 보고서 작성.

## 금지

- auditPolicy.test.mjs Case 1~6(:13-222)의 입력·단언을 바꾸거나 지우지 마라.
- scope 없는 예외의 동작(auditPolicy.mjs:157·:172-175 — 운영에 있으면 거부)을 느슨하게 만들지 마라. Case 2 가 계속 FAIL 을 단언해야 한다.
- baseline.json 의 audit 기준선(high 0)을 올리지 마라. package.json·잠금 파일·node_modules 를 건드리지 마라. `npm audit fix` 금지.
- allowedPackages 에 와일드카드·빈 문자열을 받지 마라. 만료일 상한(92일)을 빼거나 늘리지 마라.
- audit-guard.mjs(:66 날짜 계산 포함)는 고치지 마라.
- harness.mjs 의 다른 게이트(:21-24, :26-42)를 바꾸지 마라.
