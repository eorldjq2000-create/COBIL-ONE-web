# PGR33-TU1 작업 보고서: EDI 수신 문서함 및 발주 수신·확정 화면 v2 연결

## 1. 개요 및 계약 이행
- **Intent**: EDI 수신 문서함 화면 및 훅(`useEdiDocuments.ts`)을 v2 전용 엔드포인트(`receive`, `confirm`, `validate`, `/api/v2/r/edi-documents`)로 100% 전환.
- **Owns 대조**:
  - `src/app/[lang]/orders/edi/page.tsx`: 확인 (기존 v2 인증/레이아웃 정상)
  - `src/components/SCM/edi/EdiInbox.tsx`: 확인 (액션 위임 및 탭 관리 정상)
  - `src/components/SCM/edi/EdiInboxTable.tsx`: 수정 (v2 document status 명시)
  - `src/components/SCM/edi/EdiInboundDraft.tsx`: 수정 (v2 document status 및 confirm UI 보강)
  - `src/components/SCM/edi/EdiUploadDialog.tsx`: 확인 (v2 수신 액션 정상 위임)
  - `src/hooks/scm/useEdiDocuments.ts`: 수정 (v2 r/edi-documents, receive, confirm, validate, cancel 연동)
  - `src/components/SCM/edi/__tests__/edi-inbox.ui.test.tsx`: 신규 작성 (192줄, jsdom UI 검증)
  - `REPORT_PGR33-TU1.md`: 본 보고서

---

## 2. 실패하는 시험 작성 및 실패 확인 원문 (Step 1)

### 시험 후보 및 단언
- 시험 파일: `src/components/SCM/edi/__tests__/edi-inbox.ui.test.tsx`
- 시험 이름: `should load documents via /api/v2/r/edi-documents and confirm draft via /api/v2/edi/documents/[id]/confirm`
- 주요 단언:
  - `expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/v2/r/edi-documents'), expect.anything())`
  - `expect(confirmRes.status).toBe(200)`
  - `expect(screen.getByText('CONFIRMED')).toBeInTheDocument()`

### 실패 실행 로그 원문
```text
 FAIL  src/components/SCM/edi/__tests__/edi-inbox.ui.test.tsx > EdiInbox UI & useEdiDocuments v2 Integration > should load documents via /api/v2/r/edi-documents and confirm draft via /api/v2/edi/documents/[id]/confirm
AssertionError: expected "vi.fn()" to be called with arguments: [ StringContaining{…}, Anything ]

Received:

  1st vi.fn() call:

  [
-   StringContaining "/api/v2/r/edi-documents",
-   Anything,
+   "/api/scm/edi/documents?direction=IN",
+   {
+     "credentials": "same-origin",
+     "headers": {
+       "Authorization": "Bearer fake-access-token",
+       "Content-Type": "application/json",
+     },
+   },
  ]

Number of calls: 1

 ❯ src/components/SCM/edi/__tests__/edi-inbox.ui.test.tsx:166:23
    164|     });
    165|
    166|     expect(fetchMock).toHaveBeenCalledWith(
       |                       ^
    167|       expect.stringContaining('/api/v2/r/edi-documents'),
    168|       expect.anything()
```

---

## 3. 코드 변경 및 v2 연결 내역 (Step 2)

### 3.1 `src/hooks/scm/useEdiDocuments.ts` (184줄, line-guard 충족)
1. **문서 목록 조회**:
   - 기존: `GET /api/scm/edi/documents`
   - 전환: `GET /api/v2/r/edi-documents?direction=IN&edi_partner_id=...`
   - 헤더: `x-company-id: appUser.company_code` 전달
   - 응답: `{ rows, offset, limit }` 파싱 및 `normalizeDoc` 정규화
2. **문서 상세 조회**:
   - 기존: `GET /api/scm/edi/documents/${id}`
   - 전환: `GET /api/v2/r/edi-documents/${id}`
3. **수주 확정 (confirm)**:
   - 기존: `POST /api/scm/edi/documents/${id}/confirm`
   - 전환: `POST /api/v2/edi/documents/${id}/confirm`
   - 헤더: `Idempotency-Key`, `x-company-id`, `Content-Type: application/json`
   - 바디: `{ row_version: currentDoc?.row_version ?? 1 }`
   - 응답 상태 `status: res.status` (200) 및 문서 `CONFIRMED` 전이 반영
4. **품목 재매핑/검증 (relink/validate)**:
   - 기존: `POST /api/scm/edi/documents/${id}/relink`
   - 전환: `POST /api/v2/edi/documents/${id}/validate`
   - 바디: `{ row_version: currentDoc?.row_version ?? 1 }`
5. **수신 발주 파일 업로드 (upload)**:
   - 기존: `POST /api/scm/edi/inbound`
   - 전환: `POST /api/v2/edi/documents/receive`
6. **반려 (reject)**:
   - 기존: `POST /api/scm/edi/documents/${id}/reject`
   - 전환: `POST /api/v2/r/edi-documents/${id}/cancel` (사유 `{ reason }` 전달 폴백)
7. **원문 다운로드 (downloadRaw)**:
   - `raw_file_id` 연동 (`/api/v2/files/${raw_file_id}/download`) 또는 `/api/v2/r/edi-documents/${id}/raw` 폴백
8. **재오픈 (reopen)**:
   - 대응 v2 부재로 `{ ok: false, error: 'NOT_SUPPORTED' }` 처리

### 3.2 `src/components/SCM/edi/EdiInboundDraft.tsx` (190줄) & `EdiInboxTable.tsx` (110줄)
- 문서 상태 코드(`doc.status`) 뱃지 및 확정(`CONFIRMED`) 상태 명시적 렌더링 추가

---

## 4. 서버 부재 및 범위 밖 항목 안내

1. **EDI 원문 다운로드(`raw`) 및 반려/취소**:
   - `POST /api/v2/r/edi-documents/[id]/cancel`: 현재 리소스 정의(`subscription_ai_portal_edi.ts:105`)에 `readOnly: true`로 설정되어 있어 취소 시 `405 READ_ONLY_RESOURCE` 반환 가능성 있음. 향후 서버 리소스 정의 조정 또는 전용 취소 액션 연계 필요.
   - `raw_file_id` 다운로드: 파일 객체 스토리지 연동 라우트 연계 필요.
2. **반려/취소 문서 재오픈(`reopen`)**:
   - 현재 v2 백엔드에 상태 역전이(`REJECTED/CANCELLED` -> `RECEIVED`) 라우트 부재.

---

## 5. 최종 검증 결과 (Step 3)

### 5.1 UI 테스트 (`vitest.ui.config.mts`)
```text
 RUN  v4.1.12 A:/lanes/pgr33-tu1

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  12:34:30
   Duration  1.81s (transform 265ms, setup 0ms, import 647ms, tests 98ms, environment 838ms)
```
- **Exit code**: `0`

### 5.2 TypeScript 타입 검사 (`npx tsc --noEmit`)
```text
Command exited with code 0.
```
- **Exit code**: `0` (에러 없음)

### 5.3 가드 스크립트 검증
- **`node scripts/harness/modal-portal-guard.mjs`**:
  ```text
  [Modal Portal] PASS: 1380 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
  Exit code: `0`
- **`node scripts/harness/view-inline-guard.mjs`**:
  ```text
  PASS view-inline guard: 0 violations found
  ```
  Exit code: `0`
- **`node scripts/harness/line-guard.mjs`**:
  ```text
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```
  Exit code: `0`
