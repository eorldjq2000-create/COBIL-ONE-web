---
intent: "PGR30-AS2 — 결재 의견·반려 사유를 v2 결재 서버에서 받게 한다: 감사 로그에서 의견 원문을 가리고 act.ts:14 의 503 막음을 푼다. 반려는 의견 필수."
risk: high
owns:
  - "db/migrations/0039_approval_comment_redaction.sql"
  - "src/server/engines/approval/act.ts"
  - "src/server/engines/approval/types.ts"
  - "src/server/engines/approval/approval.test.ts"
  - "tests/pg/pgr7_approval_comment.test.ts"
  - "REPORT_PGR30-AS2.md"
owns_source: "클로드 확인(11-10 10:40) — 서브에이전트 조사로 원인 확정: act.ts:14 503, 0033_audit_redaction_registry.sql:116-148 등록부 방식, 0034_w4_foundation.sql:15-17 선례. 0037·0038 은 다른 레인이 점유(pgr26-wl4b, pgr27-export) → 0039."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.pg.config.mts"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 원인 (클로드가 확정했다 — 다시 조사하지 마라)
- src/server/engines/approval/act.ts:14 가 comment 가 있으면 503 APPROVAL_COMMENT_INTEGRATION_REQUIRED 를 던진다. 이 줄이 APPROVE·REJECT·WITHDRAW 전부의 의견을 막는다.
- 의견은 이미 저장 자리가 있다: app.approval_action.comment (db/migrations/0001_init.sql:2351). act.ts:55(WITHDRAW)와 decision.ts:99(APPROVE·REJECT)가 이미 이 컬럼에 input.comment 를 넣는다 — decision.ts 는 고치지 마라.
- 막은 이유: DB 트리거 app.record_audit_event (0033_audit_redaction_registry.sql:157-223) 가 approval_action INSERT 를 app.audit_event.diff_summary.after 에 남기는데, comment 열이 가림 등록부에 없어 원문이 감사 로그에 남는다. 가림은 app.redact_audit_jsonb(0033:116-148)가 등록부 app.audit_redaction_registry 를 보고 값을 '[REDACTED]' 로 바꾸는 방식이다.

## 할 일
1. **실패하는 시험 먼저**: tests/pg/pgr7_approval_comment.test.ts 신규(200줄 이하). 환경·결재 생성은 tests/pg/pgr7_approval_withdraw.test.ts:1-60 의 initApprovalDb·createOrder·정의 INSERT·callSubmit 패턴을 복사해 쓴다(그 파일은 고치지 마라). 결재 행위는 callAct(tests/pg/fixtures/pgr7_approval_fixtures.ts:125). 시험:
   - (a) '승인 의견 저장': APPROVE + comment '승인의견-<무작위 uuid>' → 200, `SELECT id, comment FROM app.approval_action WHERE approval_instance_id=$1 ORDER BY occurred_at DESC LIMIT 1`(컬럼 0001_init.sql:2341-2351) 값이 입력 문자열과 같다.
   - (b) '반려 의견 저장': REJECT + comment → 200, 결재 상태 REJECTED, comment 저장.
   - (c) '감사 로그에 의견 원문 없음': (a)(b) 각각 그 approval_action 행 id 로 `SELECT diff_summary FROM app.audit_event WHERE company_id=$1 AND resource_type='approval_action' AND resource_id=$2` → 1행 이상, `JSON.stringify(rows)` 가 의견 문자열을 포함하지 않음, `diff_summary.after.comment === '[REDACTED]'`(패턴 tests/pg/audit_redaction.test.ts:50-60). WITHDRAW + comment 도 같은 단언.
   - (d) '반려 의견 필수': it.each 3건 — comment 없음 / '' / '   ' 로 REJECT → 400, body.code === 'COMMENT_REQUIRED', approval_action 행 수·approval_instance 의 status 와 row_version 이 요청 전과 같다.
   - (e) '503 없음': comment 가 있는 APPROVE 응답 status !== 503 이고 body.code !== 'APPROVAL_COMMENT_INTEGRATION_REQUIRED'.
   - (f) '의견 1001자': → 400 VALIDATION_ERROR, 행 수 불변.
   - (g) '승인·회수는 의견 선택': comment 없는 APPROVE → 200 (기존 동작 유지).
   시험을 돌려 (a)(b)(c)(e) 가 503 으로 실패하는 원문을 REPORT 에.
2. db/migrations/0039_approval_comment_redaction.sql 신규, 내용은 다음 한 줄과 주석뿐: `select app.register_audit_redaction_column('approval_action','comment');` (선례 0034_w4_foundation.sql:15-17).
3. src/server/engines/approval/types.ts:19 의 comment 를 `z.string().trim().max(1000).optional()` 로(앞뒤 공백 제거 후 저장).
4. src/server/engines/approval/act.ts:14 줄을 다음으로 바꾼다: `if (input.action === 'REJECT' && !input.comment) throw new HttpError(400, 'COMMENT_REQUIRED', '반려 사유를 입력해 주세요');` — trim 뒤 빈 문자열도 !input.comment 로 걸린다. 서버는 src/lib/approval/approvalPolicy.ts 를 import 하지 마라(클라이언트 정책 파일이다). 이 검사는 VERSION_REQUIRED 검사(:13) 바로 뒤, DB 조회 전이어야 부수효과 0 이다.
5. src/server/engines/approval/approval.test.ts:46-65 근처에 ActApprovalSchema 단위 시험 2건 추가: comment '  가  ' → parse 결과 '가', 1001자 → 실패.
6. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.pg.config.mts tests/pg/pgr7_approval_comment.test.ts, 그다음 PG 결재 시험 전체 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr7_approval tests/pg/pgr3_7_approval_flow.test.ts tests/pg/w4_p_approval.test.ts tests/pg/audit_redaction.test.ts tests/pg/sensitive_columns_registry.test.ts`, 마지막으로 PG 전체. 각 요약 줄 원문을 REPORT 최종 검증 절에. 기존 시험이 깨지면 그 시험 파일:줄과 실패 원문을 REPORT 에 적고 멈춘다(owns 밖 시험을 고치지 마라).

## 금지
- act.ts:14 를 지우기만 하고 반려 의견 검사를 빼는 것, 반려 검사를 DB 조회 뒤에 두는 것.
- 0033_audit_redaction_registry.sql 이나 record_audit_event 함수 수정, 0037·0038 번호 사용, 기존 마이그레이션 파일 수정.
- 감사 로그 가림을 앱 코드에서 하는 것(트리거가 한다), approval_action 을 UPDATE 로 사후 가리는 것(append-only 트리거 0001_init.sql:4272).
- 서명(signatureDataUrl·signature_id) 관련 수정 — 이번 범위가 아니다. snapshot.ts:37 의 503 은 그대로 둔다.
- decision.ts, documentAccess.ts, 라우트 파일 수정.
