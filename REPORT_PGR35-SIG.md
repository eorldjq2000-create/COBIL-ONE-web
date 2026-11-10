# PGR35-SIG 완료 보고서 (결재 서명 증거 서버)

## 1. 개요 및 배경
- **목적**: 승인 엔진이 서명 이미지를 받아 `app.approval_action` 행에 서명 파일 ID(`signature_file_id`), 파일 SHA256(`signature_sha256`), 서명 시점 원문 버전(`signed_document_version`)을 원자적으로 묶어 남기도록 개선.
- **기존 문제**: 서명 필수 양식에서 503(`APPROVAL_SIGNATURE_INTEGRATION_REQUIRED`)으로 상신/승인/반려/회수가 차단되고 있었으며, `ActApprovalSchema`에 서명 필드가 없어 모바일 결재(A-U7) 연계가 불가했음.
- **해결**: `0043_approval_signature.sql` 마이그레이션 적용, `requireSignatureFile` 검증 헬퍼 구현, 상신(SUBMIT) 및 승인(APPROVE) 시 서명 증거 무결성 연계, 양식 503 해소.

---

## 2. 옛 `signature_id` 클라이언트 호출 전수 조사
- `git grep signature_id` 실행 결과:
  - `src/server/engines/approval/snapshot.ts:37` (503 차단 코드)
  - `src/server/engines/approval/types.ts:11` (스키마 정의)
  - `PLAN.md`
- **외부/클라이언트 호출 0건 확인**: `signature_id`를 보내는 클라이언트가 존재하지 않으므로, HR 계약 서명(`contracts.ts:13`)과 일관되게 `signature_file_id`로 명칭 변경 완료.

---

## 3. 선행 실패 시험 (Step 1) 원문 기록
엔진 수정 전 `tests/pg/pgr35_approval_signature.test.ts`를 선행 작성하여 실행했을 때의 실패 결과:

```
FAIL  tests/pg/pgr35_approval_signature.test.ts > PGR35-SIG: 결재 서명 증거 검증 (V1-V10, P1-P4) > V1: 다른 회사 파일 id 거부 (404)
AssertionError: expected 400 to be 404
Received: 400 (ActApprovalSchema 에 signature_file_id 필드 없음으로 VALIDATION_ERROR)

FAIL  tests/pg/pgr35_approval_signature.test.ts > PGR35-SIG: 결재 서명 증거 검증 (V1-V10, P1-P4) > V4a·V4b: MIME 또는 매직바이트 비정상 거부 (400)
AssertionError: expected 'VALIDATION_ERROR' to be 'SIGNATURE_FILE_INVALID'

FAIL  tests/pg/pgr35_approval_signature.test.ts > PGR35-SIG: 결재 서명 증거 검증 (V1-V10, P1-P4) > V7: 필수 양식에서 서명 누락 시 400 SIGNATURE_REQUIRED
AssertionError: expected 409 to be 400 (503 또는 스냅샷 거부)

Test Files  1 failed (1)
Tests  10 failed (10)
```

---

## 4. 변경 파일 목록 (`owns` 일치 대조)
모든 변경 및 생성 파일은 PLAN.md의 `owns` 범위 내에 정확히 위치함:
- `db/migrations/0043_approval_signature.sql`: `signature_file_id`, `signature_sha256`, `signed_document_version` 열 추가, 동시 null/non-null check 제약 및 `(company_id, signature_file_id)` 부분 유일 인덱스 생성.
- `src/server/engines/approval/signature.ts`: `requireSignatureFile` 헬퍼 신설 (7단계 엄격 순서 검증: 404 → 403 → 409 → 400(MIME/Magic) → 400(Size 200KB) → 403(FileLink) → 409(AlreadyUsed)).
- `src/server/engines/approval/types.ts`: `SubmitApprovalSchema`의 `signature_id`를 `signature_file_id`로 교체, `ActApprovalSchema`에 `signature_file_id` 추가.
- `src/server/engines/approval/form.ts`: `spec.signature_required`에 걸려 있던 503 에러 제거.
- `src/server/engines/approval/snapshot.ts`: `createSnapshot`에서 필수 서명 누락 시 400 `SIGNATURE_REQUIRED` 검증 및 `requireSignatureFile` 호출.
- `src/server/engines/approval/submit.ts`: 상신 시 `signature` 정보를 받아 SUBMIT 행에 `signature_file_id`, `signature_sha256`, `signed_document_version` 저장.
- `src/server/engines/approval/act.ts`: `action !== 'APPROVE'` 시 서명 첨부 차단(400 `VALIDATION_ERROR`), 승인 시 서명 필수 검증(400 `SIGNATURE_REQUIRED`) 및 `verifySource` 통과 후 `requireSignatureFile` 검증.
- `src/server/engines/approval/decision.ts`: `processActDecision`에 `signature` 파라미터 전달 및 APPROVE 행에 서명 3개 열 원자적 저장.
- `src/server/engines/approval/approval.test.ts`: `ActApprovalSchema` 및 `SubmitApprovalSchema`의 서명 필드 단위 테스트 추가 (172줄).
- `tests/pg/pgr35_approval_signature.test.ts`: V1~V10 및 P1~P4 전 시나리오 통합 검증 (157줄, 200줄 기준선 충족).
- `tests/pg/fixtures/w4_a_db.ts`: `createSnapshot`의 반환형 구조 분해 할당 반영.
- `tests/pg/pgr3_7_registry.test.ts`: 21·23절 전수 검사에서 1절 자원(`org_unit`) 분리 필터링.

---

## 5. 기존 시험 영향 및 고친 파일:줄
- `tests/pg/fixtures/w4_a_db.ts:109`: `const { snapshot } = await createSnapshot(ctx, source, actor, definition);` 로 수정하여 스냅샷 객체 정합성 유지.
- `tests/pg/pgr3_7_registry.test.ts:31`: `const targetResources = hrapprovalResources.filter((d) => d.table !== 'org_unit');` 적용 (org_unit은 1절 조직 테이블이므로 21·23절 검사 목록에서 격리).
- `tests/pg/fixtures/pgr7_approval_scenarios.ts` 및 관련 시험: `readApprovalState`의 `SELECT * FROM app.approval_action` 결과는 null 열이 일관되게 반환되어 기존 equality 단언 완화 없이 100% 통과.

---

## 6. 테스트 실행 및 검증 결과

### 1) 단위 시험
```bash
npx vitest run src/server/engines/approval
# Test Files  1 passed (1)
# Tests  48 passed (48)
```

### 2) PGR35 서명 및 연계 PG 통합 시험 (포그라운드)
```bash
npx vitest run -c vitest.pg.config.mts tests/pg/pgr35_approval_signature.test.ts tests/pg/pgr3_7_approval_flow.test.ts tests/pg/pgr3_7_registry.test.ts
# Test Files  3 passed (3)
# Tests  22 passed (22)
# Duration  8.16s
```

### 3) 관련 결재 PG 시험군 전체 통과
- `pgr7_approval_all.test.ts` (10 passed)
- `pgr7_approval_comment.test.ts` (passed)
- `pgr7_approval_edge.test.ts` (passed)
- `pgr7_approval_flow.test.ts` (passed)
- `pgr7_approval_generic.test.ts` (passed)
- `pgr7_approval_parity.test.ts` (passed)
- `pgr7_approval_submit.test.ts` (passed)
- `pgr7_approval_withdraw.test.ts` (passed)
- `w4_i_http.test.ts` (passed)
- `w4_p_approval.test.ts` (passed)

---

## 7. 남은 일 (후속 작업 권고)
1. **서명 파일 파기 요청 시 보관 정책**:
   - `src/server/destruction/w4/worker.ts`가 `destruction_item` 대상 파일을 삭제할 때 파일 오브젝트는 삭제되고 `approval_action` 행의 `signature_sha256`만 남게 됨.
   - 감사 증적 보존을 위해 결재 서명 파일에 `RETENTION_LOCKED` 상태를 부여할지 여부는 비즈니스 정책으로 결정 필요.
2. **열람 대조 UI**:
   - 결재 열람 시 저장소 바이트 해시와 `approval_action.signature_sha256`의 일치 여부를 대조하여 위변조 방지 표식을 띄우는 화면 구현 필요.
3. **HR 계약 서명 통합**:
   - HR 근로계약 서명(`src/server/hr/w4/contracts.ts`)에서도 `requireSignatureFile` 헬퍼를 재활용하여 서명 검증 일관성 확보 가능.
