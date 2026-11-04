---
intent: PERF-1 — 대량 데이터(1만 건) 목록·집계 응답 측정
risk: low
owns:
  - "tests/perf/**"
  - "scripts/e2e/seed/**"
  - "docs/design/e2e-verification/PERF_RESULTS.md"
  - REPORT_PERF-1.md
verify: npm run test:e2e:emu -- tests/perf && node scripts/harness/line-guard.mjs && npx eslint --ext .ts --max-warnings 0 tests/e2e scripts/e2e
attempt: 1
prior_failure:
  - "앱 클라이언트에는 에뮬레이터 연결 코드가 없다(E2E-0 이 추가) — 운영 조건에서 절대 연결되지 않게 3중 조건"
  - "firebase-admin 은 FIREBASE_PRIVATE_KEY 형식을 검사한다 — 시험용 1회 RSA 키 생성(저장소에 넣지 않음), 프로젝트 id 는 demo- 접두"
  - "고정 sleep 금지 — expect.poll·요소 조건으로 대기. 재시도로 불안정 시험을 숨기지 마라"
open:
  - none
design:
  - docs/design/e2e-verification/
---

# PERF-1 — 대량 데이터(1만 건) 목록·집계 응답 측정

## 할 일
시드 확장(수주 1만·재고 이동 1만·전표 1만, 배치 쓰기) → 주요 목록 화면 첫 표시 시간(Playwright)·집계 API(재무제표·재고 평가·매출 분석) 응답 시간 3회 중앙값 → `PERF_RESULTS.md` 표(기준 제안: 목록 1.5s·집계 3s). **기준 초과는 실패가 아니라 기록** — 각 초과 항목에 원인 추정(전수 읽기·인덱스 없음 등)과 코드 위치. verify 는 측정 스크립트가 끝까지 도는지만.

## 공통
- 설계 `docs/design/e2e-verification/`(PRD·SPEC) 먼저. 포그라운드만, 하위 에이전트·push 금지, owns 밖 수정 금지.
- 시험이 앱 결함을 찾으면 **앱 코드를 고치지 말고**(owns 밖) 시험에 `test.fixme` 대신 **실패로 남기고** REPORT "발견한 결함" 표(재현 단계·스크린샷)로 보고. 단, 시험이 통과해야 verify 가 exit 0 이므로 결함 시험은 `tests/e2e/known-defects/` 로 옮기고 config 의 기본 실행에서 제외 — 결함 수정 계약이 생기면 다시 포함.
- 단계별 스크린샷 `test-results/e2e/<ID>/NN-<단계>.png` 를 REPORT 에 첨부.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `test(perf): PERF-1 1만 건 시드 목록·집계 응답 시간 측정표`
