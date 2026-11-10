---
intent: "PGR35-SIG — 결재 서명 증거 서버. 승인 엔진이 서명 이미지를 받아 approval_action 행에 서명 파일 id·sha256·서명 시점 원문 버전을 묶어 남기게 한다. 지금 3곳이 503 으로 막혀 서명 필수 양식의 승인·반려·회수가 전부 불가능하다(snapshot.ts:37, form.ts:21, ActApprovalSchema 에 서명 필드 없음). 이걸 풀면 모바일 결재(A-U7)를 v2 로 연결할 수 있다."
risk: high
owns:
  - "db/migrations/0043_approval_signature.sql"
  - "src/server/engines/approval/signature.ts"
  - "src/server/engines/approval/types.ts"
  - "src/server/engines/approval/form.ts"
  - "src/server/engines/approval/snapshot.ts"
  - "src/server/engines/approval/submit.ts"
  - "src/server/engines/approval/act.ts"
  - "src/server/engines/approval/decision.ts"
  - "src/server/engines/approval/approval.test.ts"
  - "tests/pg/pgr35_approval_signature.test.ts"
  - "tests/pg/pgr3_7_approval_flow.test.ts"
  - "tests/pg/pgr3_7_registry.test.ts"
  - "tests/pg/pgr7_approval_comment.test.ts"
  - "tests/pg/pgr7_approval_edge.test.ts"
  - "tests/pg/w4_i_http.test.ts"
  - "tests/pg/fixtures/pgr3_7_seed.ts"
  - "tests/pg/fixtures/pgr7_approval_scenarios.ts"
  - "tests/pg/fixtures/w4_a_db.ts"
  - "REPORT_PGR35-SIG.md"
owns_source: "클로드 확인(11-10 19:00) — 합류 레인 pgr35-all a6a192af. 설계 검토 A:/lanes/_design_sig/DESIGN.md 를 클로드가 읽고 확정(질문 7개 전부 파일:줄 근거). 막음 위치: src/server/engines/approval/snapshot.ts:37(submit 의 signature_id), form.ts:21-23(signature_required 양식), types.ts:16-22(ActApprovalSchema strict, 서명 필드 없음). 원문 변조 탐지는 이미 있다: snapshot.ts:11-16 SnapshotSource, :88-92 verifySource(409), act.ts:236. approval_action 열 db/migrations/0001_init.sql:2341-2351, append-only 트리거 :4272. 파일 모델 db/migrations/0001_init.sql:3020-3052(file_object·file_link), 업로드 완료 src/server/files/completeService.ts:36-65. 영향 시험은 git grep -l approval_action 결과(tests 아래 8개)이며 호출부는 git grep -lE createSnapshot·validateForm·SubmitApprovalSchema·ActApprovalSchema·processActDecision 결과(src 아래 engines/approval 7개와 라우트 2개). 마이그레이션 최신 0041, 0042 는 pgr35-cadm 이 사용 → 0043."
verify: "npx tsc --noEmit && npx vitest run src/server/engines/approval && npx vitest run -c vitest.pg.config.mts tests/pg/pgr35_approval_signature.test.ts tests/pg/pgr3_7_approval_flow.test.ts tests/pg/pgr3_7_registry.test.ts tests/pg/pgr7_approval_all.test.ts tests/pg/pgr7_approval_comment.test.ts tests/pg/pgr7_approval_edge.test.ts tests/pg/pgr7_approval_flow.test.ts tests/pg/pgr7_approval_generic.test.ts tests/pg/pgr7_approval_parity.test.ts tests/pg/pgr7_approval_submit.test.ts tests/pg/pgr7_approval_withdraw.test.ts tests/pg/w4_i_http.test.ts tests/pg/w4_p_approval.test.ts"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 기존에 되던 결재 동작은 하나도 막지 않는다(회귀 금지). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 설계 (클로드가 확정 — 바꾸지 마라)
- 서명 이미지는 기존 파일 흐름으로 올린다(upload-intent → PUT → complete). 승인 API 는 `signature_file_id`(uuid)만 받는다. 이름은 HR 계약 서명(src/server/hr/w4/contracts.ts:13)과 같게 `signature_file_id`. submit 의 옛 `signature_id`(types.ts:11)는 이름을 바꾼다(보내는 클라이언트 0건 — git grep signature_id 로 확인해 REPORT 에).
- 서명은 approval_action 행에 묶는다(별도 표 없음). 0043: `alter table app.approval_action add column signature_file_id uuid, add column signature_sha256 bytea, add column signed_document_version integer;` + check `(signature_file_id is null) = (signature_sha256 is null) and (signature_file_id is null) = (signed_document_version is null)` + 부분 유일 인덱스 `(company_id, signature_file_id) where signature_file_id is not null`. 열 값은 uuid·해시·정수라 감사 로그 가림 등록은 하지 않는다.
- 새 헬퍼 src/server/engines/approval/signature.ts 의 `requireSignatureFile(ctx, fileId)` → `{ id, sha256, version }`. 한 트랜잭션 안에서 `app.file_object` 를 `id=$1 AND company_id=$2 FOR UPDATE` 로 잠그고 다음을 **이 순서로** 검사(열 이름은 0001_init.sql:3020-3052 와 completeService.ts 로 확정):
  1. 행 없음(다른 회사 포함) → 404 `SIGNATURE_FILE_NOT_FOUND`
  2. created_by 가 요청자 memberId 가 아님 → 403 `SIGNATURE_FILE_FORBIDDEN`
  3. status 가 AVAILABLE 이 아니거나 취소됨 → 409 `SIGNATURE_FILE_NOT_READY`
  4. mime_type 이 image/png 가 아님, 또는 저장소 바이트(getObjectStore().get(object_key), completeService.ts:43 방식)의 앞 8바이트가 PNG 시그니처(89 50 4E 47 0D 0A 1A 0A)가 아님 → 400 `SIGNATURE_FILE_INVALID`
  5. size_bytes > 204800 → 400 `SIGNATURE_FILE_TOO_LARGE`
  6. app.file_link 에 이 파일의 링크가 정확히 1건이고 owner_type='approval_signature' AND owner_id=요청자 memberId AND purpose='signature' 가 아님(예: owner_type='purchase_order' 로 올린 파일 — 원문 첨부로 잡혀 원문이 바뀐다, documentAccess.ts:156-161) → 403 `SIGNATURE_FILE_FORBIDDEN`
  7. 이미 approval_action 행에 쓴 파일(`signature_file_id` 일치) → 409 `SIGNATURE_FILE_ALREADY_USED`
  모든 거부는 DB 쓰기 전에 일어난다(부작용 0).
- API: submit `signature_file_id` = 기안자 서명 → SUBMIT 행(submit.ts:296-299 INSERT)에 저장. act `signature_file_id` = 승인자 서명 → `ActApprovalSchema`(types.ts:16-22)에 optional 로 추가, `action !== 'APPROVE'` 에 들어오면 400 `VALIDATION_ERROR`(반려·회수는 서명 안 받음). 저장은 APPROVE 행(decision.ts:95-100 INSERT)에 `signature_file_id`, `signature_sha256`(= file_object.sha256), `signed_document_version`(= 스냅샷 source.version, verifySource 를 통과한 값).
- 서명 필수 판정: 스냅샷 form.signature_required(schema.ts:60). 필수인데 서명이 없으면 400 `SIGNATURE_REQUIRED`. submit 은 createSnapshot 안에서 INSERT(submit.ts:277) 전에, act 는 readSnapshot(act.ts:210) 직후 첫 쓰기(act.ts:224, decision.ts:91) 전에 검사. 필수가 아닌 양식에 서명을 보내면 허용·저장.
- form.ts:21-23 의 503 은 지운다(서명은 양식 값이 아니고, 이 503 이 snapshot.ts:73-75 readSnapshot 을 거쳐 서명 필수 양식의 모든 승인·반려·회수를 막고 있다). snapshot.ts:37 의 503 은 requireSignatureFile 호출로 바꾼다.

## 할 일
1. **실패하는 시험 먼저** tests/pg/pgr35_approval_signature.test.ts(200줄 이하 — 넘으면 pgr35_approval_signature_neg.test.ts 로 나눈다). 환경·결재 생성은 tests/pg/pgr7_approval_withdraw.test.ts:1-60 의 initApprovalDb·createOrder·정의 INSERT·callSubmit·callAct 패턴을 복사해 쓴다(그 파일은 고치지 마라). 서명 필수 양식은 정의의 condition_snapshot 의 form 에 `signature_required: true` 를 넣는다. 서명 파일 준비는 관리자 연결로 file_object·file_link 행을 직접 INSERT(status AVAILABLE, mime image/png, sha256·size 지정)하고 저장소는 시험용 메모리 저장소에 PNG 바이트를 넣는다(getObjectStore 선례: tests 아래 files 시험 git grep -l getObjectStore tests). 각 변형 뒤 공통 단언: approval_instance(status·row_version), approval_step_instance 상태, approval_action 건수, file_object.status 가 호출 전과 같다(submit 변형은 instance 0건도).
   - (V1) 다른 회사 파일 id → 404 SIGNATURE_FILE_NOT_FOUND
   - (V2) 같은 회사 다른 사람이 올린 파일 → 403 SIGNATURE_FILE_FORBIDDEN
   - (V3) PENDING_UPLOAD 파일 → 409 SIGNATURE_FILE_NOT_READY
   - (V4a) mime image/jpeg → 400 SIGNATURE_FILE_INVALID, (V4b) mime image/png 선언인데 바이트가 PNG 가 아님 → 400 SIGNATURE_FILE_INVALID
   - (V5) 204801 바이트 → 400 SIGNATURE_FILE_TOO_LARGE, 204800 바이트 → 성공(경계)
   - (V6) 이미 쓴 파일 재사용 → 409 SIGNATURE_FILE_ALREADY_USED
   - (V7) 서명 필수 양식에서 서명 없이 submit, 서명 없이 APPROVE → 각각 400 SIGNATURE_REQUIRED
   - (V8) 상신 뒤 원문 행 row_version 이 오른 상태에서 서명 붙여 APPROVE → 409 APPROVAL_SOURCE_CHANGED(snapshot.ts:90)
   - (V9) REJECT·WITHDRAW 에 signature_file_id → 400 VALIDATION_ERROR
   - (V10) owner_type='purchase_order' 로 링크된 파일 → 403 SIGNATURE_FILE_FORBIDDEN
   - (P1) 양성: 정상 PNG 로 APPROVE → 200, 그 action 행의 signature_file_id = 입력, signature_sha256 = file_object.sha256, signed_document_version = 스냅샷 source.version, 같은 행 UPDATE 시도 → append-only 예외. (P2) 서명 필수가 아닌 양식 + 서명 없음 → 200(기존 동작 유지). (P3) 서명 필수 양식에서 submit 서명 → SUBMIT 행에 저장. (P4) 서명 필수 양식의 REJECT·WITHDRAW 는 서명 없이 200 — 지금까지 503 으로 막혔던 것이 풀렸음을 증명.
   시험을 돌려 V·P 가 503 또는 스키마 거부로 실패하는 원문을 REPORT 에.
2. db/migrations/0043_approval_signature.sql 을 위 설계대로 만든다(멱등: 열 추가는 `ADD COLUMN IF NOT EXISTS`, 제약·인덱스는 이름을 정하고 존재 확인).
3. signature.ts 를 만들고 types.ts·form.ts·snapshot.ts·submit.ts·act.ts·decision.ts 를 설계대로 고친다. 호출부 전부: createSnapshot 은 submit.ts:275 한 곳, processActDecision 은 act.ts:237 한 곳, validateForm 은 snapshot.ts:38·:73, readSnapshot 은 act.ts:210 — 바꾸는 시그니처가 있으면 이 호출부를 전부 고친다.
4. src/server/engines/approval/approval.test.ts 에 ActApprovalSchema 단위 시험 추가: signature_file_id uuid 허용, 형식 틀린 값 거부, SubmitApprovalSchema 의 signature_file_id 허용·옛 signature_id 거부(strict).
5. 기존 PG 시험: approval_action 행을 `SELECT *` 로 비교(toEqual)하는 곳이 있으면 새 3열(null)을 기대값에 더한다 — 단언을 지우거나 느슨하게 하지 않는다. 고친 파일:줄을 REPORT 에.
6. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): verify 전체. 그다음 PG 전체 `npx vitest run -c vitest.pg.config.mts`(다른 PG 작업과 겹치지 않게). 요약 줄 원문을 REPORT 에. REPORT "남은 일": ① 서명 파일이 파기 요청(src/server/destruction/w4/worker.ts:10-34 가 destruction_item 대상 파일을 삭제)에 걸리면 이미지는 사라지고 action 행의 sha256 만 남는다 — 보관 잠금(RETENTION_LOCKED) 여부는 별도 결정, ② 열람 때 저장소 바이트 해시와 signature_sha256 대조 화면, ③ HR 근로계약 서명(contracts.ts:13,44)은 이 헬퍼를 가져다 쓸 수 있다.

## 금지
- 서명 없이 기존 승인·반려·회수가 막히는 것(회귀), 서명 필수가 아닌 양식의 동작 변경.
- 검사 순서 바꾸기·DB 쓰기 뒤에 거부하기, 파일 소유자·링크 용도 검사 생략.
- approval_action 에 UPDATE 로 서명을 사후에 붙이는 것(append-only 트리거 0001_init.sql:4272), 별도 서명 표 신설, 서명 이미지 바이트를 DB 열에 저장.
- snapshot 스키마(snapshot.ts:21-26 SnapshotSchema)에 필드 추가(strict 라 저장된 옛 스냅샷이 거부된다).
- src/server/files/ 아래 파일·0043 이외 마이그레이션 수정, 시험 삭제·skip·단언 완화, owns 밖 파일 수정.
