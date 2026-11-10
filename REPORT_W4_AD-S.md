# W4 합류 보정 실행 보고 — attempt 5

상태: 보정 반영, 전체 검증 미충족으로 미완료. 루트·관리자 하네스까지 끝까지 실행했고 둘 다 exit 1이다.
기준 HEAD: `f719cc41f7dfcbb8d2d6b912725c2c2ea6eec289`. 커밋·push·배포 없음.

## 적용 범위와 결과

PLAN.md 마지막 「W4 합류 보정」 및 그 아래 항목만 적용했다.
시작 시 tracked 변경은 없었고, 기존 untracked 로그·폴더 20항목은 보존했다.
새 `tests/pg/w4_ad_operator_totp.test.ts`는 본문의 “새 PG 시험 파일” 및 감사 시험 두 파일 분리 지시에 따른 추가다.

- GoTrue 호출 전 단일 UPSERT로 시도를 예약한다. 현재 행의 횟수 +1, 잠금 시각 갱신, RETURNING을 같은 문장에서 실행한다.
- 열 번째 미성공 시도 예약 시 15분 잠금. 잠금·재사용이면 GoTrue 호출 전에 거부한다. CX-ADS-LOCK 보정으로 잠금 만료 뒤에도 실패 횟수를 유지하고 매 10회마다 30분·60분으로 늘리며 상한은 24시간이다.
- 성공은 조건부 UPDATE로 스텝을 소비한다. `last_used_step >= p_step - 2`이면 거부하며 성공한 한 요청만 횟수를 0으로 만든다.
- 공급자 호출 중 30초 경계를 넘는 경우도 재사용 창을 유지하도록, 성공 기록은 공급자 검증이 끝난 시점의 스텝을 쓴다. 지연 시험 1개가 먼저 실패했고 보정 후 관리자 전체 재실행은 exit 0이었다.
- `complete_operator_mfa`가 스텝 소비·성공 감사·세션 승인을 한 트랜잭션에서 처리한다. 감사 실패·다른 운영자의 세션 ID 충돌이면 전부 롤백한다.
- `operatorAuth`는 서명된 AAL2와 PG에 승인된 동일 운영자·session_id 조합을 요구한다. 미승인 AAL2는 허용된 MFA 대기 경로에서만 AAL1로 취급한다.
- 재확인 시간은 서버 승인 시각으로 상한을 두어, 승인 후 GoTrue 직접 재호출로 step-up 유효 시간을 연장하지 못한다.
- 시도 예약·결과 기록·승인 조회의 DB 오류와 비정상 반환은 503으로 닫는다. 실패 시 성공 쿠키를 발급하지 않는다.
- 실제 공급자 응답의 사용자·session_id·AAL·최근 TOTP amr 및 refresh token 형식을 승인 전에 검사한다.
- Supabase 전용: 기존 GoTrue TOTP challenge/verify와 서명된 JWT AAL·amr·session_id. 저장·동시성·권한은 표준 Postgres다. [세션 claim 공식 문서](https://supabase.com/docs/guides/auth/sessions#access-token-jwt-claims)
- 동일 session_id 유지 조건은 [GoTrue updateMFASessionAndClaims 원문](https://github.com/supabase/auth/blob/master/internal/api/token.go#L347)에서 기존 claim의 세션을 갱신하고 그 ID로 새 토큰을 발급하는 것을 확인했다.

## 남은 막음

owns 경로 검색에서 연결 가능한 업무 기능을 막는 `*_REQUIRED`·`*_UNSUPPORTED` 503은 없었다.
인증 실패의 503 `AUTH_UNAVAILABLE`·`AUDIT_UNAVAILABLE`는 실제 실패 차단이다.
아래 두 501은 기존 미구현 복구 경로이며, 연결할 검증된 복구 구현은 저장소에서 찾지 못했다.

| 코드 파일:줄 | 현재 막음 | 기다리는 묶음 |
|---|---|---|
| apps/admin/src/app/api/admin/mfa/backup-codes/route.ts:9 | 501 RECOVERY_UNSUPPORTED | AD-R: PG 기반 백업 코드·검증된 계정 복구 |
| apps/admin/src/app/api/admin/mfa/reset/route.ts:9 | 501 RECOVERY_UNSUPPORTED | AD-R: 운영자 신원 재확인·복구 승인 절차 |

## 기존 단언 → 대체 단언

계약 인용: “GoTrue 호출 전에 함수 하나로 시도 횟수를 먼저 +1”, “성공 시 0으로”,
“last_used_step >= p_step - 2면 거부”, “기록된 session_id의 AAL2만 인정한다”.

| 기존 위치·단언 | 대체 위치·근거 |
|---|---|
| w4_ad_operator_audit.test.ts:153 이후 순차 잠금·재사용 | w4_ad_operator_totp.test.ts:47. 동일·다음 두 스텝 거부, +3 스텝 허용, 예약·실패·잠금 각각 단언. 위 계약의 드리프트 창 적용 |
| 같은 파일 TOTP 블록 분리 | 감사·컨텍스트·SYSTEM_ACTOR 단언은 원래 파일에 유지. 두 파일 모두 200줄 이하 |
| mfa.test.ts 성공 시 record_operator_audit 직접 호출 | mfa.test.ts:65·83의 complete_operator_mfa 인자 단언 + 새 PG 시험 :74의 실제 성공 감사 행 단언 |
| mfa.test.ts 성공 감사 실패 시 목 ROLLBACK 호출 | mfa.test.ts:128의 쿠키·승인 조회 부수효과 0 + 새 PG 시험 :90의 횟수·스텝·세션·감사 실제 롤백 단언 |
| mfa.test.ts -3600/+3600 | :101의 -301/+61 거부와 :65의 -300/0/+60 성공. 고정 시계·시험 실행 시각에 경계값 생성으로 import 시점 오차 제거 |
| AAL2 성공 fixture | api-auth·verifyAdmin·blockedAdmin·operatorAuth 시험은 승인 조회 fixture 추가. 실제 PG fixture는 승인 함수를 호출하고 :167에서 미승인 세션 양쪽 입구 거부·쓰기 0 추가 |
| mfa.rules.test.ts:process.cwd() | :21에서 해당 시험 파일 기준 apps/admin 경로 고정. 기존 단언·5000ms 제한 유지, 관리자 허용 목록을 실제 검사 |
| mfa.test.ts 미지원 경로 400·송신 0 | mfa.rules.test.ts:10으로 동일 단언 이동. 200줄 제약 안에서 지연 경계 시험 추가 |

새 PG 시험: :62 동시 실패 20건 → 횟수 10·잠금, :74 같은 스텝 성공 2건 → 정확히 1건 승인,
:90 감사 실패 롤백, :103 정지 운영자·직접 테이블 접근 거부, :121 타 운영자 세션 충돌 롤백.
`0035` 컨텍스트 함수는 동일 조건의 SQL 표현으로 정리해 200줄을 지켰다. 기존 컨텍스트 단언은 유지했다.

## 호출부·보안 확인

`rg -l verifyAdmin apps/admin/src` 결과 225개 파일. 두 공개 래퍼는 같은 authenticateOperator를 계속 호출한다.
`checkTotpRateLimit`·`recordTotpAttempt`의 제품 호출부는 operatorProfile.ts의 completeTotp이며, 두 MFA 라우트가 이를 호출한다.
내보내는 관리자 래퍼·화면 props·최소 프로필 모양은 유지했다.
저장소 밖 partners-recruiting의 호출부는 미확인이다.

| 항목 | 근거 | 결과 |
|---|---|---|
| 인증·운영자 권한·직접 GoTrue 우회 | operatorAuth.ts:94·104, w4_ad_operator.test.ts:167 | 활성 운영자 + 승인 세션만 업무 진입 |
| GoTrue 직접 호출 무차별 대입 | operatorProfile.ts:131, 0035_operator_audit.sql:90 | GoTrue /factors/{id}/verify 직접 호출 무차별 대입은 서버 카운터에 안 잡힘 — Supabase MFA 검증 훅 필요(요금제·로컬 지원 미확인) |
| RLS·최소 권한 | 0035_operator_audit.sql:122·154·192 | 상태 함수 읽기 전용·PUBLIC 실행 철회, record_totp_result의 cobil_app 권한 회수 및 직접 호출 거부(42501) 검증 완료 |
| 입력·계정 전환 | operatorProfile.ts:123·139 | strict 코드·UUID 검증, 공급자 sub·session_id 일치 |
| 남용·동시성 | 0035_operator_audit.sql:104·143 | UPSERT 예약, 조건부 UPDATE, 실제 PG 경쟁 시험 |
| 감사·원자성 | 0035_operator_audit.sql:167 | 성공 감사·스텝·승인 원자화, 실패 롤백 |
| 비밀값·개인정보 | operatorAuth.ts 세션 non-enumerable, operatorProfile.ts authRequest·setSession | JWT·OTP·시크릿 로그/응답 기록 없음, 기존 공용 safeFetch 사용 |
| 쿠키·캐시·CSRF | operatorProfile.ts setSession/noStore, operatorAuth.ts requireSameOrigin | HttpOnly·SameSite strict·운영 Secure 유지, 기존 CSRF 시험 유지 |
| 결제·금전·UI | 변경 없음 | N/A — 인증 보정 범위 |
| 의존성·빌드·가드 | 아래 검증 | 의존성 변경 없음. 보안 가드 exit 0, 전체 하네스 exit 1 |

실제 MFA 시크릿을 조회·복호화하지 않았다. 시험은 생성한 JWT 키·가짜 공급자 응답과 격리된 실제 PG를 사용했다.
실제 공급자 MFA E2E 또는 AD 업무 전체 전환 완료를 주장하지 않는다.

## C-U 중복 감사 정리안

현재 `db/migrations/0034_w4_foundation.sql` 및 `app.operator_audit_event` 정의는 저장소에 없다.
해당 파일은 수정하지 않았다. C-U 합류 시 열·WORM·권한을 비교하고,
단일 감사 테이블로 record_operator_audit를 연결한 뒤 기존 자료 이관·중복 폐기를 별도 계약에서 처리하는 안이다.

## 최종 검증 — 포그라운드

Postgres 127.0.0.1:5432 접속 및 SELECT 1 성공. 서버 버전 18.6.
모든 시험은 foreground spawnSync 또는 직접 CLI를 기다려 실행했다.
공유 node_modules/.vite-temp 쓰기 EPERM으로 Vitest에는 `--configLoader native`를 적용했다.
하네스의 Vitest 자식에도 임시 NODE_OPTIONS preload로 같은 CLI 옵션만 추가했다(힙 8192MB).
검증 로그는 `C:/Users/cs376/AppData/Local/Temp/pgr16-adsd-w4-divPMi`에 비밀값을 가려 저장했다.

| 명령 | 실제 exit·결과 |
|---|---|
| npx tsc --noEmit | 0 |
| npx tsc --noEmit -p apps/admin | 최초 2(인증 수준 unknown 타입) → 보정 후 0, 마지막 재검사도 0 |
| npx vitest run --configLoader native | 0, 1994 files passed / 1 skipped; 12228 tests passed / 1 skipped |
| npx vitest run --configLoader native -c apps/admin/vitest.config.mts apps/admin | 최초 1(cwd 스캔 시간 초과) → 1(정의 시점 +61 경계 오차) → 보정 후 0. 지연 경계 보정 후 전체 1276개도 exit 0 |
| npx vitest run --configLoader native -c vitest.ui.config.mts | 0, 82 files / 267 tests passed |
| npx vitest run --configLoader native -c vitest.pg.config.mts | 1, 4 files failed / 252 passed; 3 tests failed / 1290 passed / 16 skipped |
| 위 PG 명령 + tests/pg/fk_index.test.ts tests/pg/w4_ad_operator_audit.test.ts tests/pg/w4_ad_operator.test.ts tests/pg/w4_ad_operator_totp.test.ts | 0, 4 files / 22 tests passed |
| node scripts/harness/client-secret-guard.mjs | 0, PASS |
| node scripts/harness/error-leak-guard.mjs | 0, 94 / 기준선 94, PASS |
| node scripts/harness/line-guard.mjs | 0, 200줄 초과 0 / 기준선 0, PASS |
| node scripts/check_i18n.js | 0 |
| node scripts/harness/kst-guard.mjs | 0, A=69·B=1, PASS |
| npm run harness | 1, 17/21 PASS·4 FAIL(lint·pg·build·api-smoke), 2110.49초 |
| npm --prefix apps/admin run harness | 1, 10/12 PASS·2 FAIL(line-guard·build), 133.91초 |

원문 요약:
```text
 Test Files  1994 passed | 1 skipped (1995)
      Tests  12228 passed | 1 skipped (12229)
 Test Files  178 passed (178)
      Tests  1276 passed (1276)
 Test Files  82 passed (82)
      Tests  267 passed (267)
 Test Files  4 failed | 252 passed (256)
      Tests  3 failed | 1290 passed | 16 skipped (1309)
 Test Files  4 passed (4)
      Tests  22 passed (22)
 Test Files  4 failed | 252 passed (256)
      Tests  5 failed | 1288 passed | 16 skipped (1309)
17/21 통과 (4 실패) — FAIL (총 소요시간: 2110.0s)
최종 결과: 10/12 통과
하네스 검증 실패 (exit code 1)
```

단위의 기존 skip은 src/lib/finance/taxInvoice/popbillSmoke.live.test.ts:8의 수동 외부 실서버 시험이다.
PG 16개 skip은 백업 준비 단계 실패로 몸체가 실행되지 않은 결과이며 통과로 세지 않았다.
TDD 최초 새 PG 파일 6개 시험은 6개 모두 실패했고, 구현 후 통과를 확인했다.

## 전체 검증 차단 — 추가 수정 중단

| 파일:줄 | 관측 결과·이유 |
|---|---|
| src/server/backup/backupService.ts:75 | backup_restore.test.ts 2개 실패, backup_restore_safety.test.ts·w4_z_backup.test.ts 준비 단계 실패: Backup failed; no successful backup was published |
| src/server/backup/pgCommand.ts:16 | Windows pg_dump·pg_restore 검색 결과 없음. WSL --exec 각 --version은 Wsl/Service/CreateInstance/E_ACCESSDENIED. 사용 가능한 백업 CLI 실행 경로 없음 |
| tests/pg/cx1_migrate_lock.test.ts:28 | 전역 advisory lock 결과가 빈 배열이어야 하는 단언 실패. 소유 PID 귀속은 미확인. 클러스터 공유 동시 실행이 관측됨 |
| src/app/[lang]/billing/components/paymentSession.ts:8 등 | 루트 lint: 0 errors·35 warnings, --max-warnings=0으로 exit 1. 경고 위치는 모두 owns 밖이며 전체 목록은 12.log |
| next.config.ts / apps/admin/next.config.ts:17 | 루트: next/package.json 탐색 실패. 관리자: Turbopack 1771 errors(picocolors·@ 별칭·의존성 해석 등). 근본 원인은 미확인 |
| scripts/harness.mjs api-smoke 게이트 | build 실패로 실행 불가, FAIL 처리. 임의 대체 서버로 통과시키지 않음 |

관리자 line-guard: 기존 200줄 초과 8개 / 기준선 0. 아래 중 구독 청구 route.test.ts만 owns에 있으며 이번에 수정하지 않은 기존 결제 시험이다.
| apps/admin/ 아래 파일 | 줄 수 |
|---|---|
| src/app/api/admin/payments/refund-required/route.test.ts | 202 |
| src/app/api/cron/subscription-invoices/route.test.ts | 402 |
| src/components/companies/DemoCompanyManagerCard.tsx | 216 |
| src/lib/subscriptionInvoice/popbillClient.test.ts | 204 |
| src/lib/subscriptionInvoice/service.idempotency.test.ts | 248 |
| src/lib/subscriptionInvoice/service.test.ts | 450 |
| src/lib/subscriptionInvoice/service.ts | 212 |
| src/lib/subscriptionInvoice/serviceRefund.ts | 226 |

PLAN의 owns 밖 파일·기준선·단언·타임아웃은 변경하지 않았다. WSL 종료·Docker 재시작도 하지 않았다.

## 판단 보류 항목과 선택지 — 추가 AGENTS 규칙 적용

| 항목 | 조사 사실 | 선택지·보류 이유 |
|---|---|---|
| 복구 501 해제 | 검증된 앱 복구 함수·승인 정책이 없음 | AD-R의 PG 복구 계약을 받아 연결 / 공급자 복구와 별도 신원 확인·승인 절차를 새 계약으로 정의. 현 계약에서 정책을 선택하지 않고 해당 해제는 보류 |
| 전체 백업 시험 | 네이티브 도구 검색 실패, PG_DUMP_PATH·PG_RESTORE_PATH 미설정, WSL E_ACCESSDENIED | WSL 실행이 허용된 검증 환경 / 네이티브 pg 도구를 갖춘 검증 환경에서 동일 명령 실행. 환경 확장 및 owns 밖 백업 코드 수정은 보류 |
| 전역 잠금 시험 | 전역 advisory lock 잔존 단언 실패 | 클러스터 독점 실행으로 경합 구분 / C-U 계약에서 잠금 검사 범위 검토. PID 귀속·해결 방향은 미확인으로 남김 |
| 기존 결제 시험 분할 | 소유 경로 subscription-invoices/route.test.ts 402줄, 새 분할 경로 owns 미기재 | 결제 시험 분할 경로를 계약에 추가 / 해당 결제 레인에서 분할. 추가 경로 소유권이 모호하여 보류 |
| 빌드 환경·별칭 | node_modules는 A:/lanes/pgr6-ui0로 연결, apps/admin/node_modules/next 없음, 공유 대상은 writable root 밖 | 독립 의존성을 갖춘 검증 환경 / 공용 모듈 별칭·Turbopack 탐색 경계를 별도 계약으로 점검. 설정·의존성을 임의 확장하지 않고 보류 |

## 변경 파일

- db/migrations/0035_operator_audit.sql
- apps/admin/src/server/operatorAuth.ts
- apps/admin/src/lib/auth/operatorProfile.ts
- apps/admin/src/server/operatorAuth.test.ts
- apps/admin/src/lib/api-auth.test.ts
- apps/admin/src/lib/auth/verifyAdmin.test.ts
- apps/admin/src/lib/auth/blockedAdmin.test.ts
- apps/admin/src/app/api/admin/mfa/mfa.test.ts
- apps/admin/src/app/api/admin/mfa/mfa.rules.test.ts
- tests/pg/w4_ad_operator.test.ts
- tests/pg/w4_ad_operator_audit.test.ts
- tests/pg/w4_ad_operator_totp.test.ts
- REPORT_W4_AD-S.md

삭제 파일 없음. 기능·라우트 삭제, 항상 실패하는 코드로 대체, skip 추가 없음.
변경 13개 파일은 최대 198줄, 모두 BOM 없음. 최종 git diff --check exit 0. HEAD는 시작과 같다.
최종 client-secret·error-leak·루트 line-guard 재실행도 exit 0. 기존 untracked 20항목과 새 PG 시험만 남겼다.
하네스 후 slotManifest.generated.ts가 status에는 M으로 나오지만 HEAD와 바이트 동일·실제 diff 없음을 확인했다. 원인은 미확인으로 두고 내용을 건드리지 않았다.
원문 하네스 로그: 검증 로그 폴더의 12.log(루트), 13.log(관리자). 영구 DB에는 적용하지 않았고 격리 시험 DB만 사용했다.

## CX-ADS-LOCK 후속 실행

기존 지수 잠금·NULL 상태 차단 보정을 유지하고 읽기 전용 `operator_totp_status`와 PG 회귀 시험을 추가했다.
`0035_operator_audit.sql`에서 `record_totp_result`의 cobil_app 권한을 회수하여 직접 호출 거부(42501) 시험을 통과했다.
실패 경로는 읽기 전용 `operator_totp_status`를 사용하며, owns 격리 원칙에 따라 관리자 호출부 전환 명세는 REPORT_CX-ADS-LOCK에 기록했다.
MFA 시크릿 복호화 없음. 포그라운드 관련 단위·PG 시험 및 가드 검증 exit 0 통과.
현재 계약의 검증 원문·미해결 파일:줄·변경 파일은 `REPORT_CX-ADS-LOCK.md`에 기록한다. 위 attempt 5의 검증 내역은 과거 실행 기록이다.
