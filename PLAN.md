---
intent: "PGR157-LINT: 연차 조각 A·C 의 시험 코드가 lint 규칙 no-restricted-syntax('userId' 대신 'user_id')에 걸린 경고 5건을 없앤다. 레인마다 따로는 경고 상한(220) 안이었지만 통합 브랜치에서 합치자 222 로 넘어 C 병합 커밋의 pre-commit 하네스 lint 가 FAIL 했다"
risk: low
bundle: "통합 브랜치 경고 래칫 초과 해소 — C 병합 커밋이 이 수정 없이는 들어가지 못해 다음 계약에 묶어 기다릴 수 없다. 시험 코드의 식별자 이름만 바꾼다"
owns:
  - tests/pg/fixtures/pg_leave_accrual_fixture.ts
  - tests/pg/pg_leave_read.test.ts
  - tests/pg/pg_leave_accrual_schema.test.ts
  - REPORT_PGR157-LINT.md
owns_source: "클로드 확인(레인 152ef1a8, 11-20 23:10). ESLINT_USE_FLAT_CONFIG=true npx eslint -f unix 로 새 파일을 검사해 경고 5건을 찾았다: pg_leave_accrual_fixture.ts:15:50 과 :18:35, pg_leave_accrual_schema.test.ts:124:25 과 :124:118, pg_leave_read.test.ts:15:56 — 전부 [Warning/no-restricted-syntax] 유저 ID는 DB 스키마와 통일하기 위해 'userId' 대신 'user_id'를 사용하세요. RequestAs 를 쓰는 곳은 pg_leave_accrual_fixture.ts:17 inRequest 하나이고, 그 o 인자에 userId 를 넣는 곳은 pg_leave_read.test.ts:15 asB 하나뿐이다(asB 는 :46·:65·:107 에서 인자로만 넘긴다). 다른 PG 픽스처(pgr70_token_fixture.ts 의 o.userId 등)는 이 계약과 무관하고 건드리지 않는다. 경고 총합 상한은 scripts/harness/lint-flat.mjs 의 MAX_WARNINGS(220)."
tests_checked:
  - "tests/pg/pg_leave_read.test.ts 8건·tests/pg/pg_leave_accrual_schema.test.ts 전부 — 이름·단언은 그대로, 식별자만 바뀐다"
verify: npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR157-LINT — 연차 시험 코드의 userId 식별자 정리

## 할 일
### §1 tests/pg/fixtures/pg_leave_accrual_fixture.ts
- 15줄 `export interface RequestAs { companyId?: string; userId?: string; branchId?: string | null }` 의 `userId?: string` 을 `user_id?: string` 으로 바꾼다.
- 18줄 `o.userId ?? env.seed.userAId` 를 `o.user_id ?? env.seed.userAId` 로 바꾼다. 같은 줄의 나머지(`user_id:` 키, companyId·branchId)는 그대로 둔다.

### §2 tests/pg/pg_leave_read.test.ts
- 15줄 `const asB = () => ({ companyId: env.seed.companyBId, userId: env.seed.userBId });` 의 `userId:` 를 `user_id:` 로 바꾼다. `env.seed.userBId` 는 그대로다.

### §3 tests/pg/pg_leave_accrual_schema.test.ts
- 124줄 `const seen = async (userId: string, companyId: string, branchId: string | null) => (await withRequest({ user_id: userId, companyId, branchId },` 에서 인자 이름 `userId` 를 `user_id` 로 바꾸고, 객체는 `{ user_id, companyId, branchId }` 로 쓴다. 같은 화살표 함수 몸통 안에서 `userId` 를 쓰는 다른 곳이 있으면 모두 `user_id` 로 바꾼다. `seen(...)` 을 부르는 쪽은 위치 인자라 바꾸지 않는다.

### §4 확인·보고·커밋
- `ESLINT_USE_FLAT_CONFIG=true npx eslint -f unix tests/pg/fixtures/pg_leave_accrual_fixture.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts` 출력이 경고 0건이어야 한다.
- verify 를 포그라운드로 한 번 돌린다. `npm run lint` 출력의 `[lint-flat] errors=0 warnings=N max=220` 줄을 REPORT 에 적는다(N 은 220 이하).
- REPORT_PGR157-LINT.md: 바꾼 줄(파일:줄 전·후), eslint 경고 수, verify 끝 15줄과 exit code.

## 허용
- owns 의 4개 파일만 고친다. verify exit 0 이면 아래 한 줄로 커밋한다.
git commit -m "fix(test): PGR157 연차 시험 코드 userId 식별자를 user_id 로 — lint 경고 5건 제거"

## 보고
1. 수정한 파일과 `wc -l`
2. verify 출력 끝 15줄과 exit code
3. `git log -1 --stat`

## 금지
- tests/pg/pg_leave_read.test.ts·tests/pg/pg_leave_accrual_schema.test.ts 의 it() 이름·expect 단언·순서를 바꾸거나 지우지 않는다. 식별자 이름만 바꾼다.
- eslint-disable 주석으로 경고를 숨기지 않는다. scripts/harness/lint-flat.mjs 의 MAX_WARNINGS 나 eslint.config.mjs 규칙을 고치지 않는다.
- tests/pg/fixtures/pgr70_token_fixture.ts 등 owns 밖 파일의 userId 는 건드리지 않는다. 운영 DB·push 금지. BOM 없이 쓴다.
