---
intent: "PGR38-QS — 품질 검사 실행 v2 서버 신설. 화면(src/hooks/qms/useInspectionEntry.ts:94-107)은 이미 POST /api/v2/qms/inspections/{id}/execute 를 부르는데 서버 경로가 없어 실패하고, 시험(tests/pg/w4_qms_inspection_entry.test.ts:87-95)은 import 실패를 가짜 404 로 삼켜 이를 가렸다. 시료 판정·결과 기록·불합격 시 로트 보류까지 PG 로 만든다."
risk: high
owns:
  - "src/app/api/v2/qms/inspections/[id]/execute/route.ts"
  - "src/server/quality/judge.ts"
  - "src/server/quality/judge.test.ts"
  - "src/server/quality/executeInspection.ts"
  - "db/migrations/0044_quality_inspection_execute.sql"
  - "tests/pg/w4_qms_inspection_entry.test.ts"
  - "tests/pg/w4_qms_execute.test.ts"
  - "REPORT_PGR38-QS.md"
owns_source: "클로드 확인(11-10 21:00, 조사 에이전트 보고 + 직접 확인) — 합류 레인 pgr35-all a4c47772. src/app/api/v2/qms 폴더 없음. 표 db/migrations/0001_init.sql:1288 quality_spec(sampling_plan jsonb, valid_to), :1300 quality_spec_item(sequence_no, characteristic, lower_limit, upper_limit), :1311-1321 quality_inspection(status PLANNED/IN_PROGRESS/PASSED/FAILED/CONCESSION/CANCELLED, 판정·비고 열 없음), :1323 quality_result(unique company_id·inspection_id·spec_item_id), :710 inventory_lot(status AVAILABLE/HOLD/EXPIRED/RECALLED), :1356-1364 quality_hold(lot_id, reason). 자원 src/server/resources/domains/quality_finance_quality.ts:58-75(resourceType quality_inspection, 전이 PLANNED→IN_PROGRESS→PASSED/FAILED). 표준 경로 예 src/app/api/v2/inventory/movements/route.ts:1-24, 동적 경로 src/app/api/v2/engines/mrp/[id]/route.ts, 성공 본문은 handler 반환값 그대로(src/server/http/defineRoute.ts:153-163), 오류 본문 {error:{code,message}}(src/server/http/errors.ts:13-21). 옛 판정 src/lib/qms/judgeBySpec.ts:70-177(행에 NG 하나면 불량 시료, 불량 시료 수가 합격 판정 개수보다 크면 FAIL). 시험 기준서 시드 tests/pg/fixtures/pgr3_5_seed.ts:5-14(sampling_plan {sample_size:5}, 항목 행 없음). 마이그레이션 마지막 번호 0043(진행 중 레인 pgr37-* 계약에 마이그레이션 없음 — 클로드가 grep 으로 확인)."
verify: "npx tsc --noEmit && npx vitest run src/server/quality && npx vitest run -c vitest.pg.config.mts tests/pg/w4_qms_inspection_entry.test.ts tests/pg/w4_qms_execute.test.ts tests/pg/pgr3_"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**시험 안에서 표 구조 변경(ALTER/CREATE/DROP) 금지 — 구조는 0044 마이그레이션으로만. 시험의 오류 삼키기 금지. 단언 약화·skip 금지. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 확정된 규칙 (이대로 구현)
- 경로: `defineRoute({ method:'POST', action:'update', resourceType:'quality_inspection', schema, successStatus:200, handler })`, id 는 `ctx.params.id`(uuid 아니면 400 VALIDATION_ERROR).
- 입력(strict): `{ spec_id: uuid, samples: Array<Record<string, number|string>> (1~500개), notes?: string(최대 2000) }`.
- 시료 키는 `String(quality_spec_item.sequence_no)`. 항목 종류: lower_limit 또는 upper_limit 가 null 이 아니면 **수치 항목**(값은 유한한 number 여야 함, 하한 미만·상한 초과면 NG, 경계값은 합격), 둘 다 null 이면 **합부 항목**(값은 정확히 'OK' 또는 'NG').
- 판정: 한 시료 행에 NG 가 하나라도 있으면 불량 시료. `sample_size = sampling_plan.sample_size`(양의 정수), `accept_number = sampling_plan.accept_number`(0 이상 정수, 없으면 0). 불량 시료 수 > accept_number 면 FAILED, 아니면 PASSED.
- 거부(모두 트랜잭션 전체 되돌림, 부수 효과 0):
  - 검사 행 없음(RLS 로 안 보이는 다른 회사 포함) → 404 NOT_FOUND
  - 검사 상태가 PLANNED·IN_PROGRESS 가 아님 → 409 ALREADY_INSPECTED
  - spec_id ≠ 검사 행 quality_spec_id → 400 SPEC_MISMATCH
  - 기준서 valid_to 가 있고 KST 오늘보다 이전 → 409 SPEC_EXPIRED
  - 기준서 항목 0개 → 409 SPEC_HAS_NO_ITEMS
  - sample_size 가 양의 정수가 아님 → 409 SPEC_SAMPLING_PLAN_INVALID
  - samples 개수 ≠ sample_size → 400 SAMPLE_SIZE_MISMATCH
  - 시료 행에 기준서에 없는 키, 빠진 키, 수치 항목에 숫자 아닌 값·NaN, 합부 항목에 'OK'/'NG' 외 값 → 400 INVALID_MEASUREMENT
- 성공 시 쓰기(같은 트랜잭션):
  1. 검사 행 `SELECT ... FOR UPDATE`.
  2. quality_result 에 기준서 항목마다 1행: measured_value = 수치 항목의 평균(소수 6자리 반올림, 합부 항목은 null), text_value = `OK <ok수>/NG <ng수>`, passed = 그 항목 NG 0개.
  3. quality_inspection: status 최종값(PASSED/FAILED — PLANNED 에서 바로 가도 된다, 이 경로가 실행 전이를 맡는다), defect_count, notes, inspected_at = clock_timestamp(), inspected_by = ctx.memberId, row_version + 1.
  4. FAILED 이고 lot_id 가 있으면 quality_hold 1행(reason `품질검사 <document_no> 불합격`), inventory_lot.status 를 'HOLD' 로(현재 'AVAILABLE' 일 때만). PASSED 면 로트를 건드리지 않는다. 부적합 보고서(NCR) 자동 생성은 하지 않는다(옛 경로도 안 했다).
- 응답 200: `{ id, document_no, status, defect_count, sample_size, accept_number, item_summary: [{ sequence_no, characteristic, n, ng, min, max, mean }] }`(합부 항목은 min·max·mean null).

## 할 일
1. **실패하는 시험 먼저.** src/server/quality/judge.test.ts(순수 함수 시험): 수치 항목 하한 10·상한 20 에서 10·20 합격, 9.999·20.001 NG / 합부 'OK'·'NG' / 'ok'(소문자)·'' → INVALID_MEASUREMENT / NaN·'12'(문자열 숫자) → INVALID_MEASUREMENT / 모르는 키·빠진 키 → INVALID_MEASUREMENT / accept_number 1 에 불량 1 → PASSED, 불량 2 → FAILED / 개수 불일치 → SAMPLE_SIZE_MISMATCH. 단언마다 코드까지 확인.
2. **판정 함수** src/server/quality/judge.ts: `judgeInspection(items, samplingPlan, samples)` — DB 를 모르는 순수 함수, 위 규칙 그대로. 오류는 `HttpError`(src/server/http 의 기존 것)로 던진다.
3. **마이그레이션** db/migrations/0044_quality_inspection_execute.sql: app.quality_inspection 에 `defect_count integer check(defect_count >= 0)`, `notes text`, `inspected_at timestamptz`, `inspected_by uuid` 4개 열 추가(모두 nullable). 다른 표는 건드리지 않는다.
4. **실행 모듈** src/server/quality/executeInspection.ts(위 쓰기 1~4) 와 **경로** src/app/api/v2/qms/inspections/[id]/execute/route.ts.
5. **기존 시험 바로잡기** tests/pg/w4_qms_inspection_entry.test.ts:
   - :87-95 의 import 실패를 404 로 바꾸는 catch 를 없애고 경로 모듈을 파일 맨 위에서 정적 import 한다.
   - 시험 안에서 이 기준서에 quality_spec_item 1행(sequence_no 1, characteristic '외관', 상하한 null)을 INSERT 한다(데이터 넣기는 허용, 구조 변경은 금지). 공용 시드 tests/pg/fixtures/pgr3_5_seed.ts 는 고치지 않는다.
   - 본문 samples 를 'OK' 5행으로 보내고 :118-119 단언을 `status 200`, `body.status === 'PASSED'`, `body.defect_count === 0` 으로, DB 의 검사 행 status 'PASSED'·quality_result 1행·passed true 단언 추가.
6. **새 PG 시험** tests/pg/w4_qms_execute.test.ts(200줄 이하, 준비 코드는 w4_qms_inspection_entry.test.ts 를 따른다):
   (a) 수치 항목(하한 10·상한 20) + sample_size 5, 로트 있는 검사, 값 하나 25 → 200 FAILED, defect_count 1, quality_hold 1행, inventory_lot.status 'HOLD'.
   (b) 시료 4개 → 400 SAMPLE_SIZE_MISMATCH, 검사 status 그대로 'PLANNED', quality_result 0행.
   (c) 모르는 키 '9' → 400 INVALID_MEASUREMENT, 부수 효과 0(위와 같은 두 단언).
   (d) PASSED 된 검사를 새 멱등키로 다시 실행 → 409 ALREADY_INSPECTED, quality_result 행 수 그대로.
   (e) 같은 멱등키·같은 본문 재전송 → 같은 응답, quality_result 행 수 그대로.
   (f) 다른 기준서 id → 400 SPEC_MISMATCH, 부수 효과 0.
   (g) 권한 없는 사용자(tests/pg/fixtures/seed.ts:10 userNoPermId) → 403, 부수 효과 0.
   (h) B 회사 사용자가 자기 회사 헤더로 A 회사 검사 id 실행 → 404, 부수 효과 0.
7. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): verify 전체 원문 요약 줄, 새 시험 파일별 expect 수를 REPORT 에. 화면 쪽(src/hooks/qms/useInspectionEntry.ts:77-90 이 시료 키를 item_no 로 만든다)과 위 규칙(sequence_no)이 맞는지 읽기만 하고 차이를 REPORT "남은 일"에 파일:줄로 적는다(화면은 고치지 않는다).

## 금지
- src/app/api/qms/** 옛 경로·src/lib/qms/judgeBySpec.ts 수정이나 삭제, 옛 판정 함수 재사용(입력 모양이 다르다).
- 시험에서 경로 import 실패나 오류를 다른 상태 코드로 바꿔 삼키는 것.
- tests/pg/fixtures/** 수정, owns 밖 파일 수정.
- 판정 실패를 200 으로 돌려주는 것, 거부 때 일부만 기록되는 것.
