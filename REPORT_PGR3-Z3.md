# PGR3-Z3 실행 보고

- 계약: 이 디렉터리의 `PLAN.md`, attempt 1.
- 작업 브랜치: `rebuild/pgr3-z3`.
- 작업 시작 HEAD: `98fd9b753b73a24444862f1db955d28f952407a9`.
- 결과: 시험 파일 5개를 새 정책에 맞게 수정하고, 지정된 검증 5개를 모두 exit 0으로 확인했다.
- 실행 제약: 모든 시험은 포그라운드로 실행했다. 전체 하네스, 하위 에이전트, 커밋, push, 배포는 실행하지 않았다.

## 변경 줄 목록

줄 번호는 수정 후 파일 기준이다.

| 파일 | 바꾼 줄 | 내용 | 추가/삭제 |
| --- | --- | --- | --- |
| `tests/pg/pgr3_0_registry.test.ts` | 37, 39~41 | 시험 이름 변경, 같은 객체 재등록 허용·조회 객체 동일성·같은 이름의 복사본 거부 확인 | +4/-2 |
| `tests/pg/pgr3_6_registry.test.ts` | 3, 40, 42~43 | `getResource` 추가, 재등록 허용 및 모든 자원의 원본 동일성·복사본 거부 확인 | +4/-2 |
| `tests/pg/pgr3_9_registry.test.ts` | 63~68 | 시험 이름 변경, 재등록 허용 및 모든 자원의 원본 동일성·복사본 거부 확인 | +6/-4 |
| `tests/pg/pgr3_8_registry.test.ts` | 160, 170 | 시험 이름을 10개로 변경하고 정렬된 readOnly 기대 목록에 `meeting` 추가 | +2/-1 |
| `tests/pg/pgr2c_auth_expired.test.ts` | 38, 41, 49 | 같은 시험의 지역 변수와 사용처를 `userId`에서 `user_id`로 변경 | +3/-3 |
| `REPORT_PGR3-Z3.md` | 전체(신규) | 변경 줄, 검증 명령·출력·환경 대응, 커밋 제안 기록 | 신규 |

`src/server/resources/registry.ts`의 객체 동일성 정책과 `src/server/resources/domains/groupware_service_board.ts`의 `meeting` 정의를 읽고 기대값을 맞췄다. 복사본 거부 단언은 세 파일 모두 `/이미 등록된 자원 이름/` 메시지를 검사한다. 기존의 다른 검증 단언은 유지했다.

## 검증 명령과 결과

Windows PowerShell에서 실행했으므로 `npx` 대신 같은 CLI의 `npx.cmd` 진입점을 사용했다. PG 시험에는 아래에 설명한 설정 로더 옵션만 추가했다.

| 명령 | exit code | 결과 |
| --- | --- | --- |
| `npx.cmd tsc --noEmit -p .` | 0 | 출력 없음, 타입 검사 통과 |
| `npx.cmd vitest run -c vitest.pg.config.mts --configLoader runner` | 0 | 101개 파일, 448개 시험 통과 |
| `npx.cmd eslint src/server src/app/api/v2 tests/pg --max-warnings=0` | 0 | ESLint 출력 없음, 오류·경고 없음 |
| `node scripts/harness/line-guard.mjs` | 0 | 200줄 초과 파일 0개, 기준선 0 |
| `git diff --quiet HEAD -- src db` | 0 | 운영 코드·DB 변경 없음 |
| `git diff --quiet HEAD -- 'tests/pg/pgr3_z_*.test.ts'` | 0 | 수정 금지 시험 변경 없음 |

### 전체 PG 시험 끝 15줄

전체 PG 시험 로그에 `Get-Content -Tail 15`를 적용한 실제 결과다. 로그 전체가 15줄 미만이어서 모두 포함됐다.

```text

 RUN  v4.1.12 A:/lanes/pgr3-z3


 Test Files  101 passed (101)
      Tests  448 passed (448)
   Start at  16:39:28
   Duration  222.60s (transform 2.28s, setup 0ms, import 34.17s, tests 166.30s, environment 9ms)

```

시험 실행 셸의 종료 코드 확인 출력:

```text
PG_EXIT_CODE=0
```

`tuple concurrently updated` 실패는 없었으며, 시험 파일 재실행은 하지 않았다.

### ESLint 출력

ESLint 자체 출력은 없었다. 실행 셸의 종료 코드 확인 출력은 다음과 같다.

```text
ESLINT_EXIT_CODE=0
```

### 줄 수 검사 출력

```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

### 실행 환경 대응

1. 최초 `npx tsc --noEmit -p .`는 PowerShell 실행 정책이 `C:\Program Files\nodejs\npx.ps1`을 차단해 exit 1로 끝났다. 실행 정책을 바꾸지 않고 `npx.cmd`로 실행해 통과했다.
2. 최초 `npx.cmd vitest run -c vitest.pg.config.mts`는 설정을 읽는 단계에서 공유 `node_modules/.vite-temp` 쓰기 권한 오류(`EPERM`, exit 1)가 났다. `node_modules`가 작업 공간 밖을 가리키는 junction임을 확인했다.
3. 설치된 Vitest 도움말에서 `--configLoader runner` 지원을 확인한 뒤 그 옵션으로 전체 PG 시험을 실행했다. 설정 파일·시험 대상·단언·시간 제한은 변경하지 않았다.
4. Git 검사에서 전역 ignore 파일(`C:\Users\cs376/.config/git/ignore`)을 읽지 못한다는 경고가 나왔지만, 두 무변경 검사 모두 exit 0이었다.

## 범위 및 남은 항목

- `owns`에 있는 시험 파일 5개와 이 보고서만 수정했다.
- 시작 시 이미 `PLAN.md`가 수정 상태였으며 이번 작업에서는 편집하지 않았다.
- `src/**`, `db/**`, `tests/pg/pgr3_z_*.test.ts`, 기준선 파일은 수정하지 않았다.
- 처리하지 못한 계약 항목: 없음.
- 전체 하네스는 사용자 지시에 따라 실행하지 않았다. 이 보고서의 통과 범위는 위에 적은 검증 명령이다.

커밋 제안 메시지: `test(pg): align registry assertions with idempotent registration and read-only meetings`
