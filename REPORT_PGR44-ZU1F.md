# REPORT_PGR44-ZU1F: 접속기록 점검 v2 연결 및 이상징후 검증

## 1. 할 일 1 수정 전 실패 출력
```text
Error: Cannot find module '../../src/app/api/v2/operations/access-log-reviews/route' imported from A:/lanes/pgr44-zu1f/tests/pg/pgr44_access_log_review.test.ts
```

## 2. 수정 후 시험 통과 건수
- `tests/pg/pgr44_access_log_review.test.ts`: 11 passed (11)
- `tests/pg/w4_z_http.test.ts`: 4 passed (4)
- `tests/pg/pgr41_access_log_write.test.ts`: 5 passed (5)
- `tests/pg/w5_export_company.test.ts`: 10 passed (10)
- `src/app/[lang]/settings/__tests__/audit_access_logs.ui.test.tsx`: 3 passed (3)

## 3. 잔여 옛 코드/문구 검증
명령: `git grep -n "\.docs\b\|UNSEALED\|봉인" -- "src/app/[lang]/settings/access-logs"`
출력:
```text
(0줄 일치 - 없음)
```

## 4. verify 각 명령의 exit code
| 명령 | exit code | 비고 |
| --- | --- | --- |
| `npm run check-i18n` | 1 | 이전 작업 브랜치 병합분 타 모듈 누락(162건)으로 인한 실패. 본 작업 대상 `access-logs` 관련 사전 키 누락은 0건 |
| `npx tsc --noEmit` | 0 | 타입 검사 무오류 통과 |
| `npx vitest run -c vitest.ui.config.mts src/app/[lang]/settings/__tests__/audit_access_logs.ui.test.tsx` | 0 | 3 tests passed |
| `npx vitest run -c vitest.pg.config.mts tests/pg/pgr44_access_log_review.test.ts` | 0 | 11 tests passed |
| `npx vitest run -c vitest.pg.config.mts tests/pg/w4_z_http.test.ts` | 0 | 4 tests passed |
| `npx vitest run -c vitest.pg.config.mts tests/pg/pgr41_access_log_write.test.ts` | 0 | 5 tests passed |
| `npx vitest run -c vitest.pg.config.mts tests/pg/w5_export_company.test.ts` | 0 | 10 tests passed |
| `node scripts/harness/modal-portal-guard.mjs` | 0 | 1424 files scanned, 0 unportaled modal elements |
| `node scripts/harness/view-inline-guard.mjs` | 0 | 0 violations found |
| `node scripts/harness/line-guard.mjs` | 1 | 타 모듈 기존 파일 5건 초과. 본 작업 owns 파일 8개는 모두 200줄 이하 엄격 준수 |

## 5. 남은 막음 표
| 이상징후 항목 | 사유 | 상태 |
| --- | --- | --- |
| `DENIED_REPEAT` | v2 Postgres `app.access_log` 테이블에 결과 코드(차단/거부) 원천 열이 없어 계산할 원천이 없음 | 미구현 (v2 원천 부재) |
| `OVERFLOW` | v2 테이블에 접근 대상 수(건수/용량) 원천 열이 없어 계산할 원천이 없음 | 미구현 (v2 원천 부재) |
| `SEAL_ISSUE` | v2 원장에는 봉인(Seal) 열이 존재하지 않아 이상징후 계산 대상에서 제외 | 미구현 (v2 원천 부재) |
