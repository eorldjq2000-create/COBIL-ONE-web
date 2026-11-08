# W4 L-S 인계 보고

## 첫 HTTP+PG RED — 2026-11-09

명령: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_l_shipment.test.ts` — exit 1.
격리 Postgres 마이그레이션·인증·승인 수주 생성 성공 후, 부분 출하 HTTP 201 기대에 실제 503.
원인: `LOGISTICS_RESERVATION_CONTRACT_REQUIRED`; 접속/컴파일 오류가 아닌 기능 RED다.
```text
 Test Files  1 failed (1)
      Tests  1 failed (1)
```
이 최초 단언은 유지한다. 기존 wip HEAD `a678e11855f9e168d5120071120ef677247e63ff`에 REPORT는 없었다.

## 시작 상태

`git log -4`, `git show --stat HEAD`, `git status --short`, `git diff --name-only` — 모두 exit 0.
시작 작업 트리·diff 출력은 비어 있었다. 기존 slotManifest 변경 없음.
`npm.cmd audit --omit=dev --json` — exit 1; JSON 정상, moderate 20 / high 0 / critical 0 / low 0.
계약 고정 기준 moderate 13을 시작부터 초과한다. 의존성·lockfile은 owns 밖이며 수정하지 않는다.
`node scripts/harness/firebase-ratchet.mjs` — exit 0; 전체 src 895개(기준선 902).

## 진행 상태

부분/차단. I/S/A/C/F/X 필수 인터페이스는 이 체크아웃에 아직 합류하지 않았다.
승인된 owns 밖 마이그레이션·공용 인증·실행기·F 함수는 변경하지 않는다.
스킬 원문: supabase-postgres-best-practices, workers-best-practices, security-best-practices, supabase.
Next.js 설치본 `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md` 확인.
Supabase 전용 신규 사용처: 없음(표준 pg). Workers/R2 신규 사용처: 없음.

## 최종 검증

진행 중. 최종 명령·exit code·Test Files/Tests 원문은 검증 종료 후 기록한다.
