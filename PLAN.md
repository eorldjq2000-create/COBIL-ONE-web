---
intent: "PGR36-AU7 — 조사 보고서(ag-inv-au/REPORT_AG-INV-AU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/mobile/approval/page.tsx"
  - "src/app/[lang]/mobile/approval/components/MobileApprovalContent.tsx"
  - "src/app/[lang]/mobile/approval/components/MobileApprovalCard.tsx"
  - "src/app/[lang]/mobile/approval/components/MobileApprovalLine.tsx"
  - "src/app/[lang]/mobile/approval/components/MobileApprovalSheet.tsx"
  - "src/app/[lang]/mobile/approval/components/MobileApprovalSheetActions.tsx"
  - "src/hooks/approval/useMobileApproval.ts"
  - "src/app/[lang]/mobile/approval/approvalActionHelper.ts"
  - "src/hooks/approval/useMobileApproval.test.ts"
  - "src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx"
  - "src/lib/approval/uploadSignature.ts"
  - "src/lib/approval/uploadSignature.test.ts"
  - "REPORT_PGR36-AU7.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx vitest run src/lib/approval/uploadSignature.test.ts && npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### 묶음 7: A-U7 — 모바일 결재 화면 연결
- **목적**: 모바일 결재 화면(`[lang]/mobile/approval`)에서 옛 v1 route 대신 v2 inbox 및 act 라우트를 호출하여 모바일 승인/반려 완성.
- **owns 범위 (컴포넌트·훅 6개, 시험 2개)**:
  - `src/app/[lang]/mobile/approval/page.tsx`
  - `src/app/[lang]/mobile/approval/components/MobileApprovalContent.tsx`
  - `src/app/[lang]/mobile/approval/components/MobileApprovalCard.tsx`
  - `src/app/[lang]/mobile/approval/components/MobileApprovalLine.tsx`
  - `src/app/[lang]/mobile/approval/components/MobileApprovalSheet.tsx`
  - `src/app/[lang]/mobile/approval/components/MobileApprovalSheetActions.tsx`
  - `src/hooks/approval/useMobileApproval.ts`
  - `src/app/[lang]/mobile/approval/approvalActionHelper.ts`
  - `src/hooks/approval/useMobileApproval.test.ts`
  - `tests/ui/w4_mobile_approval.test.tsx` (신규 제안)
- **실패하는 시험 후보 (이름과 단언)**:
  - 시험명: `should load mobile approval list via v2 inbox and act via v2 act`
  - 단언 1: `expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/v2/engines/approval/inbox'), expect.anything())`
  - 단언 2: `expect(fetchMock).toHaveBeenCalledWith('/api/v2/engines/approval/act', expect.objectContaining({ method: 'POST' }))`
- **서버가 "없음"이라 막히는 항목**:
  - 모바일 단일 문서 조회 시 대역폭 절약을 위한 경량 서명 제거(`slim`) DTO 처리 로직.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/mobile/approval/page.tsx` | `useMobileApproval.ts` (`src/hooks/approval/`) | 옛 API · `useMobileApproval.ts:77`<br>`GET /api/approval/docs?month=...&pending=1&slim=1`<br>옛 API · `useMobileApproval.ts:97`<br>`GET /api/approval/doc?id=...&collection=...` | `src/app/api/v2/engines/approval/inbox/route.ts`<br>`src/app/api/v2/r/[resource]/route.ts` (`approval-instances`)<br>`src/app/api/v2/r/[resource]/[id]/route.ts` | **승인/반려 액션**: `processMobileApprovalAction` 경유 `POST /api/v2/engines/approval/act/route.ts` |
  | `[lang]/mobile/approval/page.tsx` | `approvalActionHelper.ts` (`src/app/[lang]/mobile/approval/`) | 옛 API · `approvalActionHelper.ts:25`<br>`POST /api/approval/approve` (`action: "PROCESS"`) | `src/app/api/v2/engines/approval/act/route.ts` | **모바일 승인/반려**: `POST /api/v2/engines/approval/act/route.ts` |

## 서명 연결 (클로드가 확정 — 위 보고서 절보다 이 절이 우선)
배경: 서명 서버가 합류 레인에 들어갔다(PGR35-SIG). 승인 API 는 `signature_file_id` 를 받고, 서명 파일은 owner_type 'approval_signature'·owner_id 본인 memberId·purpose 'signature' 로 올린 PNG(≤204800바이트)여야 한다(src/server/engines/approval/signature.ts). 업로드 흐름 선례는 src/components/trade/useTradeUpload.ts:46-90(upload-intent → PUT → complete), 업로드 의도 형식 src/app/api/v2/files/upload-intent/route.ts:5-13. 지금 모바일 화면은 옛 /api/approval/approve 에 signatureDataUrl 을 보낸다(src/app/[lang]/mobile/approval/approvalActionHelper.ts:25-36). 설계 근거 A:/lanes/_design_sig/DESIGN.md 6절.
1. **실패하는 시험 먼저** src/lib/approval/uploadSignature.test.ts: (a) PNG data URL → v2Fetch 호출 순서가 upload-intent(본문 original_name 'signature.png', mime_type 'image/png', size_bytes 실제 바이트 수, sha256 실제 16진수, owner_type 'approval_signature', owner_id 입력 memberId, purpose 'signature') → PUT(upload_url) → POST /api/v2/files/<file_id>/complete, 반환값은 file_id. (b) image/jpeg data URL → 업로드 호출 0회, 오류. (c) 204801바이트 → 업로드 호출 0회, 오류. (d) complete 실패 → 오류(파일 id 를 돌려주지 않는다).
2. src/lib/approval/uploadSignature.ts 신규: `uploadSignaturePng(dataUrl, memberId, ctx)` — 위 순서, 업로드 전에 PNG·크기 검사. PUT 경로 규칙은 useTradeUpload.ts:70-72 와 같게.
3. approvalActionHelper.ts 를 v2 로: POST /api/v2/engines/approval/act 본문 `{ instance_id, action, comment, expected_version }`, APPROVE 이고 서명(data URL 또는 도장)이 있으면 먼저 uploadSignaturePng 로 올린 file_id 를 `signature_file_id` 로 넣는다. REJECT 에는 signature_file_id 를 넣지 않는다(서버가 400). 같은 결재·같은 동작의 재시도는 같은 Idempotency-Key(useRef 에 `${instance_id}:${action}` 별로 보관, v2Fetch 에 headers 로 전달). 409 → '이미 처리된 결재 문서입니다', 400 SIGNATURE_REQUIRED → '서명이 필요합니다', 400 COMMENT_REQUIRED → '반려 사유를 입력하세요'.
4. 도장: MobileApprovalSheetActions.tsx:96-97 의 userStampUrl 은 URL 이다. 이미지를 불러와 canvas 에 그려 `toDataURL('image/png')` 로 바꾼 뒤 같은 uploadSignaturePng 로 올린다(서명 파일은 1회만 쓸 수 있으므로 매 승인마다 새로 올린다).
5. 목록·상세의 데이터 출처는 위 보고서 절대로 v2 결재함으로. instance_id·row_version 은 v2 응답 값을 쓴다.
6. 화면 시험 src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx(수집 경로 — vitest.ui.config.mts:10-16): 서명 패드로 승인 → 업로드 3단계 후 act 본문에 signature_file_id, 도장 승인도 같은 흐름, 반려 → signature_file_id 없음·comment 있음, 승인 재시도 → 두 act 요청의 Idempotency-Key 동일, 옛 /api/approval/approve 호출 0회. 가짜 응답은 경로·메서드·x-company-id 가 맞을 때만 성공.
7. src/hooks/approval/useMobileApproval.test.ts 의 옛 v1 기대는 지우지 말고 v2 기대로 바꾼다(단언 수 유지 이상).

### 서명 연결 금지
- 서명 이미지를 data URL 그대로 act 에 보내는 것, 옛 /api/approval/approve 로 대체하는 것, 승인 실패를 삼키는 것.
- 서버 파일(src/server/**) 수정 — 서버가 막으면 파일:줄과 이유를 REPORT 에 적고 멈춘다(근거 예: src/server/engines/approval/signature.ts:47).
