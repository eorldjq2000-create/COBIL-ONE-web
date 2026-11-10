---
intent: "PGR33-TU1 — 조사 보고서(ag-inv-tu/REPORT_AG-INV-TU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/orders/edi/page.tsx"
  - "src/components/SCM/edi/EdiInbox.tsx"
  - "src/components/SCM/edi/EdiInboxTable.tsx"
  - "src/components/SCM/edi/EdiInboundDraft.tsx"
  - "src/components/SCM/edi/EdiUploadDialog.tsx"
  - "src/hooks/scm/useEdiDocuments.ts"
  - "src/components/SCM/edi/__tests__/edi-inbox.ui.test.tsx"
  - "REPORT_PGR33-TU1.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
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

### 묶음 1: T-U1 — EDI 수신 문서함 및 발주 수신·확정 화면 연결 계약
- **intent**: EDI 수신 문서함 화면을 v2 전용 엔드포인트(`receive`, `confirm`, `validate`)로 100% 전환
- **owns**:
  - `src/app/[lang]/orders/edi/page.tsx`
  - `src/components/SCM/edi/EdiInbox.tsx`
  - `src/components/SCM/edi/EdiInboxTable.tsx`
  - `src/components/SCM/edi/EdiInboundDraft.tsx`
  - `src/components/SCM/edi/EdiUploadDialog.tsx`
  - `src/hooks/scm/useEdiDocuments.ts`
  - `src/components/SCM/edi/__tests__/edi-inbox.ui.test.tsx` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should load documents via /api/v2/r/edi-documents and confirm draft via /api/v2/edi/documents/[id]/confirm`
  - 단언:
    - `expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/v2/r/edi-documents'), expect.anything())`
    - `expect(confirmRes.status).toBe(200)` (POST `/api/v2/edi/documents/${id}/confirm`)
    - `expect(screen.getByText('CONFIRMED')).toBeInTheDocument()`
- **서버가 "없음"이라 막히는 항목**:
  - EDI 원문 다운로드(`raw`) 및 반려 사유 전이 엔드포인트는 `POST /api/v2/r/edi-documents/[id]/cancel`로 폴백 연결 필요.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/orders/edi` | `src/components/SCM/edi/EdiInbox.tsx` | 훅 호출 · `src/hooks/scm/useEdiPartners.ts:24`<br>`src/hooks/scm/useEdiDocuments.ts:55`<br>`src/hooks/scm/useEdiOutbound.ts:47` | 범용 파트너: `/api/v2/r/edi-partners` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>범용 문서: `/api/v2/r/edi-documents` (**readOnly**)<br>전용 수신: `/api/v2/edi/documents/receive`<br>전용 발송: `/api/v2/edi/documents/[id]/send` | 탭 전환 및 자식 컴포넌트 액션 위임 | 레거시의존 |
  | `[lang]/orders/edi` | `src/hooks/scm/useEdiDocuments.ts` | 옛 API · `GET /api/scm/edi/documents` (`src/hooks/scm/useEdiDocuments.ts:68`)<br>옛 API · `GET /api/scm/edi/documents/${id}` (`:92`)<br>옛 API · `GET /api/scm/edi/documents/${id}/raw` (`:176`) | 범용 목록: `/api/v2/r/edi-documents` (`src/app/api/v2/r/[resource]/route.ts:11`, **readOnly**)<br>범용 상세: `/api/v2/r/edi-documents/[id]` (`src/app/api/v2/r/[resource]/[id]/route.ts:12`)<br>원문 다운로드: **없음** (파일 객체 스토리지 연동 필요) | ① 수신 파일 업로드: 옛 `POST /api/scm/edi/inbound` (`:163`) → 대응 v2: `POST /api/v2/edi/documents/receive` (`src/app/api/v2/edi/documents/receive/route.ts:6`)<br>② 발주 확정(수주전환): 옛 `POST /api/scm/edi/documents/${id}/confirm` (`:127`) → 대응 v2: `POST /api/v2/edi/documents/[id]/confirm` (`src/app/api/v2/edi/documents/[id]/confirm/route.ts:6`)<br>③ 재매핑: 옛 `POST /api/scm/edi/documents/${id}/relink` (`:115`) → 대응 v2: `POST /api/v2/edi/documents/[id]/validate` (`src/app/api/v2/edi/documents/[id]/validate/route.ts:6`)<br>④ 반려: 옛 `POST /api/scm/edi/documents/${id}/reject` (`:138`) → 대응 v2: **없음** (취소는 `/api/v2/r/edi-documents/[id]/cancel`)<br>⑤ 재오픈: 옛 `POST /api/scm/edi/documents/${id}/reopen` (`:146`) → 대응 v2: **없음** | 레거시의존 |
  | `[lang]/orders/edi` | `src/components/SCM/edi/EdiUploadDialog.tsx` | Props 전달 (`isOpen`, `onClose`, `onUpload`, `partners`) | 전용 수신: `POST /api/v2/edi/documents/receive` (`src/app/api/v2/edi/documents/receive/route.ts:6`) | 수신 파일 업로드 실행 | 레거시의존 |
  | `scm/edi/documents/route.ts` | `useEdiDocuments.ts:68`, `useEdiOutbound.ts:59` 호출; Firestore `EdiDocuments` 쿼리 | `GET /api/v2/r/edi-documents` (`src/app/api/v2/r/[resource]/route.ts:11`, **readOnly**) | 범용 자원 조회로 완전 대체 가능 (`direction`, `status`, `edi_partner_id` 필터 지원). |
  | `scm/edi/documents/[id]/route.ts` | `useEdiDocuments.ts:92`, `useEdiOutbound.ts:97` 호출; 단일 문서 조회 | `GET /api/v2/r/edi-documents/[id]` (`src/app/api/v2/r/[resource]/[id]/route.ts:12`) | 범용 단일 자원 조회로 대체 가능. |
  | `scm/edi/documents/[id]/confirm/route.ts` | `useEdiDocuments.ts:127` 호출; 초안 확인 및 수주 전표 생성 트랜잭션 | `POST /api/v2/edi/documents/[id]/confirm` (`src/app/api/v2/edi/documents/[id]/confirm/route.ts:6`) | **v2 엔드포인트 구현 완료**. 클라이언트 훅의 엔드포인트 전환만으로 이전 가능. |
  | `scm/edi/documents/[id]/raw/route.ts` | `useEdiDocuments.ts:176`, `useEdiOutbound.ts:177` (GET), `useEdiOutbound.ts:183` (DELETE) 호출; 원문 다운로드/파기 | 대응 v2: **없음** (`raw_file_id`를 통한 `/api/v2/files/[id]/download` 연동 및 원문 삭제 액션 필요) | 파일 스토리지 및 감사로그 연계 필요. |
  | `scm/edi/documents/[id]/reject/route.ts` | `useEdiDocuments.ts:138` 호출; 수신 발주 반려 사유 기록 | 대응 v2: **없음** (취소는 `POST /api/v2/r/edi-documents/[id]/cancel`) | 취소 라우트로 사유(`reason`)를 전달해 대체 가능. |
  | `scm/edi/documents/[id]/relink/route.ts` | `useEdiDocuments.ts:115` 호출; 품목 마스터 매핑 재평가 | `POST /api/v2/edi/documents/[id]/validate` (`src/app/api/v2/edi/documents/[id]/validate/route.ts:6`) | **v2 엔드포인트 구현 완료** (`validate` 액션이 품번 매핑 및 데이터 검증을 재수행함). |
  | `scm/edi/documents/[id]/reopen/route.ts` | `useEdiDocuments.ts:146` 호출; 반려/취소 문서 재오픈 | 대응 v2: **없음** (상태 역전이 엔드포인트 부재) | 필요 시 전용 재오픈 라우트 신설. |
  | `scm/edi/inbound/route.ts` | `useEdiDocuments.ts:163` 호출; 수신 EDI 파일 업로드 및 파싱 | `POST /api/v2/edi/documents/receive` (`src/app/api/v2/edi/documents/receive/route.ts:6`) | **v2 엔드포인트 구현 완료**. 클라이언트 폼의 호출 전환 필요. |
