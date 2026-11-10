# PGR48-LINT 보고서 — lint 게이트 flat 강제·경고 래칫 · 원장 기간 경계 시험

## 1. 개요 및 할 일 목록

- **할 일 1 — 포털 원장 기간 경계 시험 (§2)**: `tests/pg/pgr48_portal_ledger_boundary.test.ts` 신규 작성 및 통과 확인 (from 당일·to 당일 포함, to 다음날 제외, from=to 하루 기간 2건 시험 완료).
- **할 일 2 — lint 게이트 flat 강제·경고 수 래칫 (§1)**: `scripts/harness/lint-flat.mjs` 신규 작성 (59줄, <=60줄 충족), `package.json` lint 스크립트 연결.
- **할 일 3 — 깨뜨려서 확인**:
  1. `--max=0` 지정 시 exit 1 반환 및 상위 10개 이슈 파일 목록 출력 확인.
  2. `ESLINT_USE_FLAT_CONFIG=false` 주입 환경에서도 `warnings=220` 도출 확인 (환경변수 무력화 및 flat 모드 강제 검증).
- **할 일 4 — verify 검증 및 보고서 작성**: verify 명령 정상 통과(exit 0) 확인.

---

## 2. 할 일 3 — 깨뜨려서 확인 실행 증적

### 1) `node scripts/harness/lint-flat.mjs --max=0` (exit code: 1)
```
[lint-flat] errors=0 warnings=220 max=0
  src\hooks\useTreasuryFlows.ts: 12
  src\app\[lang]\orders\request\components\useRequisitions.ts: 9
  src\hooks\finance\useClientLedger.ts: 9
  src\app\[lang]\settings\backups\components\BackupsContent.tsx: 8
  src\hooks\approval\useMobileApproval.ts: 8
  tests\rules\impersonation.rules.test.ts: 8
  src\app\[lang]\production\mps\components\MpsContent.tsx: 7
  src\components\dashboard\custom\useCustomDashboardData.ts: 7
  src\components\settings\useBranchIsolation.ts: 7
  src\server\production\w4\subcontract.ts: 7
```

### 2) `ESLINT_USE_FLAT_CONFIG=false node scripts/harness/lint-flat.mjs` (exit code: 0)
```
[lint-flat] errors=0 warnings=220 max=220
```

---

## 3. verify 명령 전체 실행 결과 (마지막 30줄)

명령: `npm run lint && npx vitest run -c vitest.pg.config.mts tests/pg/pgr48_portal_ledger_boundary.test.ts tests/pg/pgr47_portal_ledger_statement.test.ts && node scripts/harness/line-guard.mjs`

```
> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=220 max=220

 RUN  v4.1.12 A:/lanes/pgr48-lint

 ✓ tests/pg/pgr48_portal_ledger_boundary.test.ts (2 tests) 2991ms
   ✓ PGR48: 포털 원장 기간 경계 (Portal Ledger Boundary) > 기간 경계: from 당일·to 당일 포함, to 다음날 제외 22ms
   ✓ PGR48: 포털 원장 기간 경계 (Portal Ledger Boundary) > from=to 하루 기간 14ms
 ✓ tests/pg/pgr47_portal_ledger_statement.test.ts (6 tests) 5005ms
   ✓ PGR47: 포털 원장 기간 명세 (Portal Ledger Statement) > 기간 명세 23ms
   ✓ PGR47: 포털 원장 기간 명세 (Portal Ledger Statement) > 기존 목록 키 유지 13ms
   ✓ PGR47: 포털 원장 기간 명세 (Portal Ledger Statement) > 기본 기간 14ms
   ✓ PGR47: 포털 원장 기간 명세 (Portal Ledger Statement) > 역순 기간은 400 9ms
   ✓ PGR47: 포털 원장 기간 명세 (Portal Ledger Statement) > 형식 오류는 400 13ms
   ✓ PGR47: 포털 원장 기간 명세 (Portal Ledger Statement) > 알 수 없는 키는 400 10ms

 Test Files  2 passed (2)
      Tests  8 passed (8)
   Start at  06:19:09
   Duration  6.55s (transform 127ms, setup 0ms, import 668ms, tests 5.42s, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 4. 수정한 파일 목록 (`owns` 대조)

| 파일 경로 | 수정 유형 | 상태 |
|---|---|---|
| `PLAN.md` | 기획 계약 파일 | 유지 (`owns` 포함) |
| `scripts/harness/lint-flat.mjs` | flat 강제 및 경고 래칫 실행기 (59줄) | 신규 생성 (`owns` 포함) |
| `package.json` | lint 스크립트 변경 (라인 22) | 수정 (`owns` 포함) |
| `tests/pg/pgr48_portal_ledger_boundary.test.ts` | 포털 원장 기간 경계 PG 시험 (145줄) | 신규 생성 (`owns` 포함) |
| `REPORT_PGR48-LINT.md` | 결과 보고서 | 신규 생성 (`owns` 포함) |

모든 변경 파일이 `owns` 범위 내에 정확히 부합하며, 금지된 파일 수정(`src/server/portal/w4/ledger.ts`, `tests/pg/pgr47_portal_ledger_statement.test.ts`, `scripts/harness.mjs`, `lint-staged`)이나 단언 완화 없이 안전하게 완수되었습니다.
