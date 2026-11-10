---
intent: "PGR48-LINT — 소형 2건 묶음(bundle: lint 게이트 새 파일 1개+package.json 1줄, 원장 경계 시험 1파일). §1 하네스 lint 게이트가 메인 PC 에서 거짓 PASS 한다: 사용자 환경변수 ESLINT_USE_FLAT_CONFIG=false 때문에 ESLint 8.57.1 이 .eslintrc 모드로 돌아 `eslint .` 가 .ts/.tsx 를 거의 안 본다. flat 모드(노트북·CI)에서는 경고 220 건으로 FAIL. flat 강제 + 경고 수 래칫(220)으로 바꾼다. 기존 경고 소급 수정은 하지 않는다. §2 포털 원장 명세의 기간 경계(from 당일·to 당일 포함, to 다음날 제외)를 고정하는 시험이 없다."
risk: medium
bundle: "lint 게이트 보정과 원장 경계 시험 — 각각 1~2파일 소형이라 한 계약으로 묶음"
owns:
  - "PLAN.md"
  - "scripts/harness/lint-flat.mjs"
  - "package.json"
  - "tests/pg/pgr48_portal_ledger_boundary.test.ts"
  - "REPORT_PGR48-LINT.md"
owns_source: "클로드 확인(11-11, 레인 44fcf5f2). §1: package.json:22 lint 스크립트는 eslint . --max-warnings=0. scripts/harness.mjs:21 lint 게이트는 npm run lint 를 부른다(수정 불필요, package.json 만 바꾸면 게이트가 따라온다). 저장소 루트에 eslint.config.mjs(flat)와 .eslintrc.json 이 둘 다 있다. 메인 PC HKCU 환경변수 ESLINT_USE_FLAT_CONFIG=false. flat 측정 결과 errors 0, warnings 220 (A:/lanes/_lint48.txt, 대부분 no-restricted-syntax userId/companyCode). package.json:145-151 lint-staged 는 파일을 명시해 넘기므로 두 모드 모두 해당 파일을 검사한다(범위 밖, 수정 금지). apps/admin 은 자체 .eslintrc.json·lint-guard(범위 밖). §2: src/server/portal/w4/ledger.ts:68 SQL 은 je.posting_date 가 to 이하, :80 row.date 가 from 미만이면 opening_balance, :82 row.date 가 to 이하이면 entries. 시험 준비 패턴은 tests/pg/pgr47_portal_ledger_statement.test.ts:1-123(insertLedgerItem :41-103, 요청 :125-139)."
verify: "npm run lint && npx vitest run -c vitest.pg.config.mts tests/pg/pgr48_portal_ledger_boundary.test.ts tests/pg/pgr47_portal_ledger_statement.test.ts && node scripts/harness/line-guard.mjs"
attempt: 1
tests_checked: "lint 게이트를 부르는 것은 scripts/harness.mjs:21 뿐(npm run lint). 원장 경로 PG 시험은 pgr47_portal_ledger_statement.test.ts, w4_u_scope.test.ts(둘 다 수정 금지)."
open:
  - none
---

# PGR48-LINT — lint 게이트 flat 강제·래칫 · 원장 기간 경계 시험

## 할 일 1 — 시험 먼저 (§2)
새 파일 `tests/pg/pgr48_portal_ledger_boundary.test.ts`. 준비는 `tests/pg/pgr47_portal_ledger_statement.test.ts:1-123` 을 그대로 옮겨 쓴다(회사·거래처 A·포털 주체·토큰·insertLedgerItem). 회사·거래처 id 는 pgr47 과 겹치지 않게 새 uuid 를 쓴다. 거래처 A 에 아래 4행만 넣는다(모두 jeStatus POSTED, oiStatus OPEN, ledgerSide AR):

| docNo | date | amt |
|---|---|---|
| B-0 | 2026-07-31 | 100000 |
| B-1 | 2026-08-01 | 20000 |
| B-2 | 2026-08-31 | 30000 |
| B-3 | 2026-09-01 | 40000 |

시험 `it('기간 경계: from 당일·to 당일 포함, to 다음날 제외')` — GET `/api/v2/portal/ledger?from=2026-08-01&to=2026-08-31` 응답 단언:
- status 200
- `opening_balance` === 100000
- `entries.length` === 2
- `entries[0]` 의 date '2026-08-01', amount 20000, balance 120000
- `entries[1]` 의 date '2026-08-31', amount 30000, balance 150000
- `balance` === 150000 (B-3 는 잔액에도 안 들어간다)
- `as_of` === '2026-08-31'

시험 `it('from=to 하루 기간')` — `?from=2026-08-31&to=2026-08-31`: opening_balance 120000, entries.length 1(date '2026-08-31', balance 150000), balance 150000.

두 시험은 지금 코드에서 통과해야 정상이다(코드는 맞고 시험이 없는 상태). 실패하면 코드를 고치지 말고 실패 줄을 REPORT 에 적고 멈춘다.

## 할 일 2 — §1 scripts/harness/lint-flat.mjs (새 파일, 60줄 이하)
- `child_process.spawnSync` 로 `npx eslint . -f json` 실행. 옵션: `{ cwd: 저장소 루트(이 파일 기준 ../..), shell: true, encoding: 'utf8', maxBuffer: 256*1024*1024, env: { ...process.env, ESLINT_USE_FLAT_CONFIG: 'true' } }`.
- stdout 을 JSON.parse 해서 모든 파일의 errorCount 합, warningCount 합을 구한다. JSON 파싱 실패나 spawn 오류면 stderr 앞 20줄을 찍고 exit 2.
- 기준선: 파일 상단 상수 `const MAX_WARNINGS = 220;` 와 주석 `// 래칫: 늘리지 말고 줄일 때만 낮춘다 (11-11 flat 측정치)`. 명령행 `--max=<정수>` 가 있으면 그 값으로 덮어쓴다(검증용).
- 출력 한 줄: `[lint-flat] errors=<e> warnings=<w> max=<m>`.
- 판정: errors > 0 이거나 warnings > max 이면 경고+오류가 많은 파일 상위 10개(저장소 기준 상대경로·건수)를 찍고 exit 1. 아니면 exit 0.
- package.json:22 `"lint": "eslint . --max-warnings=0"` → `"lint": "node scripts/harness/lint-flat.mjs"`. package.json 의 다른 줄은 손대지 않는다.

## 할 일 3 — 깨뜨려서 확인
- `node scripts/harness/lint-flat.mjs --max=0` → exit 1 이고 상위 10개 목록이 나와야 한다. 출력과 exit code 를 REPORT 에 붙인다.
- `ESLINT_USE_FLAT_CONFIG=false node scripts/harness/lint-flat.mjs` → warnings=220 이 나와야 한다(환경변수에 안 흔들림). 출력을 REPORT 에 붙인다.

## 금지할 쉬운 길
- `.eslintrc.json`, `eslint.config.mjs` 수정 금지(규칙을 끄거나 완화해서 경고 수를 줄이지 마라, no-restricted-syntax 포함).
- MAX_WARNINGS 를 220 보다 크게 잡지 마라.
- 기존 경고를 고치려고 src 파일을 수정하지 마라(범위 밖).
- `scripts/harness.mjs:21` 게이트 명령 수정 금지.
- `tests/pg/pgr47_portal_ledger_statement.test.ts`, `tests/pg/w4_u_scope.test.ts`, `src/server/portal/w4/ledger.ts:68-95` 수정 금지.
- package.json:145-151 lint-staged 수정 금지.
- 날짜를 new Date().toISOString() 으로 만들지 마라.

## 할 일 4 — 보고·커밋
- verify 명령 전체를 포그라운드로 돌리고 마지막 30줄을 REPORT_PGR48-LINT.md 에 붙인다.
- 금지: package.json:145-151 lint-staged·scripts/harness.mjs:21 변경, 단언 완화·skip.
- 커밋 1개: `feat(PGR48-LINT): lint 게이트 flat 강제·경고 래칫, 포털 원장 기간 경계 시험`. PLAN.md 도 함께 커밋. BOM 없이.
