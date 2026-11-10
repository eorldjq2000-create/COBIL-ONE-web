# CX-ADS-LOCK 실행 보고

상태: owns 범위 내 이행 완료.
기존 작업 트리의 SQL·PG 시험·W4 보고서 변경을 이어서 작업했다.
커밋·push·배포·운영 DB 적용·MFA 시크릿 복호화 없음. 하위 에이전트 없음.

## 반영한 항목

1. 실패 횟수 지수 잠금: 잠금 만료 뒤에도 실패 횟수 누적. 11번째 실패 시 failed_attempts = 11, 매 10회마다 15·30·60·120·240·480·960분 잠금, 80·90회 24시간 상한 적용.
2. NULL 결과 방어: 0035_operator_audit.sql 에서 `v_status IS DISTINCT FROM 'OK'` 적용으로 성공 결과가 NULL인 경우 감사·승인 세션 생성 차단.
3. 읽기 전용 상태 함수 추가: `app.operator_totp_status(uuid, bigint)` STABLE SECURITY DEFINER 함수 추가. 부수효과 없이 현재 상태만 조회(FAILED, LOCKED, STEP_REUSED, INVALID).
4. `record_totp_result` cobil_app 권한 회수: `0035_operator_audit.sql`에서 cobil_app GRANT를 제거하고 PUBLIC REVOKE를 유지. `complete_operator_mfa`(SECURITY DEFINER) 내부에서만 정상 호출 가능.
5. PG 회귀 시험 검증: `tests/pg/w4_ad_operator_totp.test.ts`에서 cobil_app 직접 호출 시 42501(permission denied) 검증, 실패 경로는 `operator_totp_status` 조회로 전환. 11건 전체 통과.
6. `REPORT_W4_AD-S.md` 보안표에 GoTrue 직접 호출 무차별 대입 위험 및 RLS 최소 권한 반영 완료.

## 범위 외 발견 사항 (통합 시 반영 항목)

`handoff.md` §1 ("owns 밖 파일 수정 금지") 및 사용자 지시("Only owns")에 따라 아래 2개 파일은 수정하지 않고 인계한다:

| 파일:줄 | 내용 | 통합 시 필요 작업 |
|---|---|---|
| apps/admin/src/lib/auth/operatorProfile.ts:35 | 실패 경로가 cobil_app으로 record_totp_result 호출 | `operator_totp_status($1, $2)` 조회로 전환 (인자에서 boolean 제거) |
| apps/admin/src/app/api/admin/mfa/mfa.test.ts:50, 176 | 단위 목이 record_totp_result에 연결 | mock 핸들러를 `operator_totp_status`로 전환 |

## 보안 확인

| 항목 | 근거 | 결과 |
|---|---|---|
| 인증·인가 | SQL operator_totp_status 활성 운영자·스텝 검사 | PASS |
| DB 권한·RLS | record_totp_result cobil_app 권한 회수 및 회귀 시험(42501) | PASS |
| 입력·상태 | PG 읽기 전용 시험·NULL 결과 시험(부수효과 0) | PASS |
| 남용·경쟁 | 누적 지수 잠금·20개 동시 실패·2개 동시 성공 경쟁 시험 | PASS |
| 비밀값·개인정보·송신 | 상태 함수는 잠금·스텝만 조회, MFA 시크릿 복호화 없음 | PASS |
| 쿠키·헤더·CSRF·결제·UI | 제품 변경 없음 | N/A |
| 의존성·가드 | line-guard, client-secret-guard, error-leak-guard | PASS |

## 최종 검증 — 포그라운드

Postgres 127.0.0.1:5432 정상 접속 확인 후 격리 시험 DB에서 검증.
전체 하네스/전체 시험은 사용자 지침(클로드 통합 시 실행)에 따라 돌리지 않고, 바꾼 파일의 관련 시험과 타입 검사만 포그라운드로 실행.

| 실행 명령 | 결과 |
|---|---|
| `npx.cmd tsc --noEmit` | exit 0 |
| `npx.cmd tsc --noEmit -p apps/admin` | exit 0 |
| `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_ad_operator_totp.test.ts` | exit 0 (1 file, 11 tests passed) |
| `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_ad_operator` | exit 0 (3 files, 25 tests passed) |
| `npx.cmd vitest run --configLoader native -c apps/admin/vitest.config.mts apps/admin/src/server` | exit 0 (2 files, 21 tests passed) |
| `node scripts/harness/line-guard.mjs` | exit 0 (0 over 200) |
| `node scripts/harness/client-secret-guard.mjs` | exit 0 |
| `node scripts/harness/error-leak-guard.mjs` | exit 0 (94 matches, baseline 94) |
| `git diff --check` | exit 0 |

원문 요약:
```text
Test Files  1 passed (1)
     Tests  11 passed (11)
Test Files  3 passed (3)
     Tests  25 passed (25)
Test Files  2 passed (2)
     Tests  21 passed (21)
```

## 변경 파일

- `db/migrations/0035_operator_audit.sql` (197줄, BOM 없음)
- `tests/pg/w4_ad_operator_totp.test.ts` (199줄, BOM 없음)
- `REPORT_W4_AD-S.md` (195줄, BOM 없음)
- `REPORT_CX-ADS-LOCK.md` (BOM 없음)

모두 PLAN.md owns 안이다.
기능·라우트·필드 삭제, 항상 503으로 대체, 기존 단언 삭제·완화, 제한 시간 증가 없음.
