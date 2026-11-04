---
intent: TAX-CHK — 급여·4대보험·세액·부가세 계산 시험 벡터 + 사람 확인표
risk: medium
owns:
  - "src/lib/payroll/__vectors__/**"
  - "src/lib/payroll/vectors.test.ts"
  - "docs/design/e2e-verification/TAX_CHECKLIST.md"
  - REPORT_TAX-CHK.md
verify: npm run test:e2e:emu -- --version && node scripts/harness/line-guard.mjs && npx eslint --ext .ts --max-warnings 0 tests/e2e scripts/e2e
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

# TAX-CHK — 급여·4대보험·세액·부가세 계산 시험 벡터 + 사람 확인표

## 할 일
1. 시험 벡터 표(입력: 월급·비과세·부양가족·자녀·근로자/프리랜서·기준월 → 기대: 국민연금·건강·장기요양·고용·소득세·지방세·실지급) 최소 20건 — 각 벡터에 근거 고시(요율 고시일·간이세액표 판) 표기. 기대값은 **공식 계산기/간이세액표로 사람이 계산한 값**만 넣고, 모르면 칸을 비워 `TAX_CHECKLIST.md` "세무사 확인 필요"로.
2. `vectors.test.ts`: 코드 결과 = 기대값(빈 칸 벡터는 skip 이 아니라 별도 목록 출력).
3. 부가세: 매출·매입 합계표 엑셀 샘플 3종 → 계산 결과 대조.
- verify 의 e2e 명령 대신 `npx vitest run src/lib/payroll` 로 판정(이 계약 한정).

## 공통
- 설계 `docs/design/e2e-verification/`(PRD·SPEC) 먼저. 포그라운드만, 하위 에이전트·push 금지, owns 밖 수정 금지.
- 시험이 앱 결함을 찾으면 **앱 코드를 고치지 말고**(owns 밖) 시험에 `test.fixme` 대신 **실패로 남기고** REPORT "발견한 결함" 표(재현 단계·스크린샷)로 보고. 단, 시험이 통과해야 verify 가 exit 0 이므로 결함 시험은 `tests/e2e/known-defects/` 로 옮기고 config 의 기본 실행에서 제외 — 결함 수정 계약이 생기면 다시 포함.
- 단계별 스크린샷 `test-results/e2e/<ID>/NN-<단계>.png` 를 REPORT 에 첨부.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `test(tax): TAX-CHK 급여·4대보험·세액·부가세 시험 벡터와 세무 확인표`
