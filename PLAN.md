---
intent: "PGR38-ZF — 개인정보 요청 v2 응답(PGR37-ZU3) 보정: 접수번호를 uuidv7 앞 8자리로 만들어 약 1분(2^16 ms) 안에 접수된 요청끼리 번호가 같아지고, 정보주체 참조(subject_ref)를 접수번호로 덮어써 없는 값을 지어냈다. 겹치지 않는 접수번호로 바꾸고 subject_ref 날조를 없앤다."
risk: medium
bundle: "PGR37-ZU3 검수 보정 1건(+같은 레인에 ZU2 를 미리 병합해 둠) — 클로드가 diff 로 확정."
owns:
  - "src/app/api/v2/operations/privacy-requests/route.ts"
  - "src/server/privacy/requestNo.ts"
  - "src/server/privacy/requestNo.test.ts"
  - "src/app/[lang]/settings/__tests__/privacy_requests.ui.test.tsx"
  - "REPORT_PGR38-ZF.md"
owns_source: "클로드 검수(11-10 20:55) — 레인 pgr37-zu3 커밋 5ba1bcb1. src/app/api/v2/operations/privacy-requests/route.ts:20(목록)·:46(생성) 이 `PR-${String(id).slice(0, 8).toUpperCase()}` 로 접수번호를 만들고 :25·:52 에서 subject_ref 에 같은 값을 넣는다. id 는 app.uuidv7() 기본값(db/migrations/0028_res_edi_privacy.sql:24-44, 앞 48비트가 밀리초 시각이라 앞 8자리는 65.5초마다 바뀜). 표에 접수번호·subject_ref 열은 없고 subject_email_hash·received_at 이 있다. 화면 src/app/[lang]/settings/privacy-requests/components/PrivacyRequestsContent.tsx:163 은 `r.request_no || r.subject_ref || r.id` 를 표시. KST 날짜 도우미 src/lib/kst(toKstDateString). 관련 PG 시험 tests/pg/pgr8_r4_privacy_support.test.ts, tests/pg/w4_z_http.test.ts."
verify: "npx tsc --noEmit && npx vitest run src/server/privacy && npx vitest run -c vitest.ui.config.mts src/app/[lang]/settings/__tests__ && npx vitest run -c vitest.pg.config.mts tests/pg/pgr8_r4_privacy_support.test.ts tests/pg/w4_z_http.test.ts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**단언 삭제·완화·skip 금지. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일
1. **실패하는 시험 먼저** src/server/privacy/requestNo.test.ts — `privacyRequestNo({ id, received_at })`:
   (a) id '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b', received_at '2026-11-10T15:30:00.000Z'(KST 11-11 00:30) → 'PR-20261111-2E3F4A5B'.
   (b) 같은 앞 8자리·다른 뒷자리 id 두 개(시각 같음) → 서로 다른 번호.
   (c) received_at 이 Date 객체여도 같은 결과.
   지금은 파일이 없어 실패하는 원문을 REPORT 에.
2. **src/server/privacy/requestNo.ts** — `privacyRequestNo({ id, received_at })` = `PR-` + received_at 의 KST 날짜(toKstDateString 결과에서 '-' 제거, 8자리) + `-` + id 에서 '-' 를 뺀 문자열의 마지막 8자 대문자.
3. **route.ts** — :20·:46 의 번호 생성을 privacyRequestNo 로 바꾸고, :25·:52 의 `subject_ref: requestNo` 줄을 지운다(subject_ref 는 응답에 넣지 않는다). type·request_no 는 그대로 넣는다.
4. **화면 시험** src/app/[lang]/settings/__tests__/privacy_requests.ui.test.tsx — 가짜 응답의 subject_ref 를 지우고(서버가 더는 주지 않으므로), request_no 를 'PR-20261110-0000A001' 꼴로 바꾼다. 화면에 그 번호가 보이는 단언은 유지·갱신한다. 단언 수는 줄이지 않는다.
5. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): verify 전체 요약 줄, 바꾼 시험 expect 수 전후를 REPORT 에.

## 금지
- 표에 접수번호 열을 추가하는 마이그레이션(이번 범위 아님 — REPORT 남은 일에 "접수번호를 저장 열로 둘지 결정 필요"로 적는다).
- subject_ref 에 이메일 해시나 다른 값을 넣는 것.
- src/lib/privacy/stateMachine.ts·types.ts 수정, owns 밖 파일 수정.
