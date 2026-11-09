---
intent: "CX-ADS-LOCK — AD-S 관리자 TOTP 잠금 후퇴 수정(잠금 만료 뒤 실패 횟수 1 로 리셋 → 하루 864회 추측) 과 opus 적대 검수 보정 4건."
risk: high
bundle: "11-09 심야 일괄 — 클로드 사용량 소진 중 코덱스·안티 최대 가동."
owns:
  - "db/migrations/0035_operator_audit.sql"
  - "tests/pg/w4_ad_operator_totp.test.ts"
  - "apps/admin/src/server/**"
  - "REPORT_W4_AD-S.md"
  - "REPORT_CX-ADS-LOCK.md"
owns_source: "클로드 확인(11-09 23:30) — 통합 브랜치 b537fc12. 근거 문서 A:/lanes/_HANDOFF_20261109_2300.md, A:/lanes/pgr24-wl0/REPORT_PGR24-WL0.md, A:/lanes/_w4plan/W4_BUNDLES.md."
verify: "npx tsc --noEmit && npx vitest run"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.
검증(전부 포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

## 할 일 (원인은 클로드·opus 가 확정 — 그대로 고친다)
1. 실패하는 시험 먼저(tests/pg/w4_ad_operator_totp.test.ts): 10회 실패 → 15분 잠금, 잠금 만료 뒤 11번째 실패에서 failed_attempts 가 11(1 이 아님), 20번째 실패에서 30분 잠금, 30번째에서 60분 — 지수 증가, 상한 24시간.
2. db/migrations/0035_operator_audit.sql:105-107 을 다음으로: `failed_attempts = t.failed_attempts + 1, locked_until = CASE WHEN (t.failed_attempts+1) % 10 = 0 THEN clock_timestamp() + least(interval '24 hours', interval '15 minutes' * power(2, least((t.failed_attempts+1)/10 - 1, 7))) ELSE NULL END`. 기존 w4_ad_operator_totp.test.ts:119 기대값은 11 로 바꾼다(강화).
3. 0035:175 의 `v_status <> 'OK'` 를 `v_status IS DISTINCT FROM 'OK'` 로.
4. record_totp_result 의 cobil_app 실행 권한을 회수하고, 실패 경로가 쓰는 읽기 전용 상태 함수를 따로 둔다(기존 호출부 3곳 grep 으로 전부 고침). 시험: cobil_app 으로 record_totp_result 직접 호출 → 권한 오류.
5. REPORT_W4_AD-S.md 보안표에 "GoTrue /factors/{id}/verify 직접 호출 무차별 대입은 서버 카운터에 안 잡힘 — Supabase MFA 검증 훅 필요(요금제·로컬 지원 미확인)" 행 추가.
6. 관리자 앱 시험도: npx vitest run -c apps/admin/vitest.config.mts apps/admin
