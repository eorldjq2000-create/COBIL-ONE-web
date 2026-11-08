# W4 F-S 실행 보고 (진행 중)

## 첫 실행 원문 — 기능 RED
명령: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_f_journal.test.ts`
exit code: 1. 실제 격리 PostgreSQL 생성·마이그레이션·인증 키 준비 성공 후 POST 미구현을 검출했다.
```text
 RUN  v4.1.12 A:/lanes/pgr18-fs
 ❯ tests/pg/w4_f_journal.test.ts (11 tests | 11 failed) 1728ms
AssertionError: expected undefined to be type of 'function'
Expected: "function"
Received: "undefined"
 Test Files  1 failed (1)
      Tests  11 failed (11)
   Start at  01:02:30
   Duration  3.27s (transform 790ms, setup 0ms, import 1.28s, tests 1.73s, environment 0ms)
```

## 시작 상태
`git status --short`, `git diff --name-only`: 출력 없음. 브랜치 `rebuild/pgr18-fs`, 기존 분리 worktree.
기존 `src/data/landing/slotManifest.generated.ts` 변경 없음. 이후 생성 변경은 이 작업에 포함하지 않는다.
`npm.cmd audit --omit=dev --json`: exit 1, 정상 JSON.
원문 metadata.vulnerabilities: `{"info":0,"low":0,"moderate":20,"high":0,"critical":0,"total":20}`.
계약 기준 moderate 13 초과는 시작부터 존재: 공유 의존성 변경은 C 소유이므로 차단으로 남긴다.
Firebase 조사: `rg -l 'firebase/|@/lib/firebase|firebase-admin' src apps scripts tests packages` 2143파일.
finance 및 5개 소유 엔진의 해당 참조는 0. 프로젝트 전체 제거와 이 owns의 제거를 구분한다.

## 동결 DTO
POST journal-entries: strict `{header:{posting_date,description},lines:[{account_id,dimension_id?,party_id?,base_debit_amount,base_credit_amount,memo?}]}`.
KRW는 부호·공백·지수·소수·선행 0 없는 정수 문자열, 2~500행, 합계 1~9223372036854775807. 각 행 차대 한쪽만 양수.
PATCH /{id}: row_version + 위 header/전체 lines. confirm: row_version. reverse: row_version/posting_date/reason.
서버 간 L/H/N DTO: `createPostedJournal(FinanceContext, JournalInput, JournalSource)`; 동일 client 트랜잭션, 내부 commit 없음.
source: SHIPMENT/PAYROLL/COSTING/DEPRECIATION/ASSET_DISPOSAL/IMPORT/PERIOD_CLOSE/BANK/EXPENSE + UUID id + 업무 고유 key.
공개 입력에서 company/branch/source/status/번호/승인자/posted/reversal 조작 불가. 각 행 소유권/유효일 재검사.
GET의 items/lines 계약은 유지하며 명시 열만 반환한다. row_version 및 KRW 합계는 문자열이다.
권한: create/update/read/approve journal_entry, 마감 approve accounting_period, 재개 reopen accounting_period + MFA.
오류: INVALID_JOURNAL/INVALID_ACCOUNT/INVALID_REFERENCE/INVALID_DATE/INVALID_SCOPE 400, FORBIDDEN 403,
NOT_FOUND 404, STALE_VERSION/JOURNAL_IMMUTABLE/PERIOD_CLOSED/APPROVAL_REQUIRED/ALREADY_REVERSED 409.

## 합류 차단 (구현·시험 진행 중)
DB 직접 접근의 이전 날짜 보호·역분개 UNIQUE·공용 기간 잠금·원장 호출부 합류는 C 제출 필요.
외부 은행/세무/OCR는 업체 계약·C 공용 송신·X 실행기 확인 전 성공으로 표시하지 않는다.
H 급여/N 원가의 기존 직접 전표 SQL은 같은 서비스로 합류 필요. 소유 범위 밖 호출부는 수정하지 않는다.
표준 Postgres만 신규 사용. Supabase 전용 신규 사용처 없음. 기존 인증 JWT 경계 재사용.
security-audit run-1~3 및 각 두 검증기 통과는 아직 실행·확인하지 않았으며 이정표 승인을 주장하지 않는다.
