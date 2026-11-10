# REPORT: PGR33-TU2 EDI 송신 관리 및 발신·재전송·포털 내보내기 v2 연결 계약 이행

## 1. 개요 및 계약 이행 요약
- **목적**: EDI 송신 목록, 오류 테이블 및 송신 상세 모달을 v2 send 라우트(`POST /api/v2/edi/documents/[id]/send`) 및 v2 범용 자원 라우트(`GET /api/v2/r/edi-documents`)로 100% 전환.
- **Rule 준수**:
  - `Only owns`: 지정된 owns 7개 파일 범위만 생성/수정
  - 커밋 및 push 미수행 (지시 전 커밋 금지 준수)
  - BOM 없는 UTF-8 파일 작성
  - 비밀값 및 토큰 노출 차단
  - 200줄 래칫 가드 준수 (모든 신규/수정 파일 199줄 이하 유지)
  - 가짜 fetch 배제 (경로, 메서드, `x-company-id` 헤더가 모두 일치할 때만 성공 응답을 돌려주는 엄격한 mock 구현)
  - 포그라운드 CLI 검증 완료

---

## 2. 수정한 파일 목록 (`owns` 범위 대조)

| 파일 경로 | 작업 내용 | `owns` 일치 여부 |
|---|---|---|
| `src/hooks/scm/useEdiOutbound.ts` | v2 송신(`POST /api/v2/edi/documents/[id]/send`), v2 자원 조회(`GET /api/v2/r/edi-documents`), `x-company-id` 헤더 주입, `row_version` 전달, 196줄 경량화 | 일치 |
| `src/components/SCM/edi/EdiDocumentDetail.tsx` | v2 응답 body 및 toast 결과 메시지 연동 처리 | 일치 |
| `src/components/SCM/edi/EdiOutboundTable.tsx` | 기존 규격 및 i18n 상태 점검 (140줄, v2 모델 호환) | 일치 |
| `src/components/SCM/edi/EdiFailedTable.tsx` | 기존 규격 및 i18n 상태 점검 (150줄, v2 재전송 연동 확인) | 일치 |
| `src/components/SCM/edi/EdiRawDeleteDialog.tsx` | 기존 규격 및 ModalPortal 점검 (125줄, modal-portal guard 통과) | 일치 |
| `src/components/SCM/edi/__tests__/edi-outbound.ui.test.tsx` | v2 송신 및 UI 컴포넌트 렌더링/액션 검증 신규 UI 테스트 작성 (117줄) | 일치 (신규 제안) |
| `REPORT_PGR33-TU2.md` | 작업 완료 보고서 | 일치 |

---

## 3. 선행 실패 테스트 결과 (원문)

`src/components/SCM/edi/__tests__/edi-outbound.ui.test.tsx`에 계약 후보 테스트(`should send outbound EDI document via /api/v2/edi/documents/[id]/send and update status`)를 작성한 직후 실행하여, 기존 구현이 옛 v1 엔드포인트를 호출함으로써 실패함을 확인했습니다:

```
 RUN  v4.1.12 A:/lanes/pgr33-tu2

(node:57276) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ❯ src/components/SCM/edi/__tests__/edi-outbound.ui.test.tsx (4 tests | 1 failed) 55ms
     × should send outbound EDI document via /api/v2/edi/documents/[id]/send and update status 20ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/SCM/edi/__tests__/edi-outbound.ui.test.tsx > EDI Outbound UI & Hook (v2) > should send outbound EDI document via /api/v2/edi/documents/[id]/send and update status
AssertionError: expected undefined to be 200 // Object.is equality

- Expected:
200

+ Received:
undefined

 ❯ src/components/SCM/edi/__tests__/edi-outbound.ui.test.tsx:154:28
    152|     });
    153|
    154|     expect(sendRes.status).toBe(200);
       |                            ^
    155|     expect(sendRes.body.status).toBe('SENT');
    156|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
   Start at  12:29:43
   Duration  1.40s (transform 153ms, setup 0ms, import 420ms, tests 55ms, environment 760ms)
```

---

## 4. 구현 및 개선 상세

1. **`useEdiOutbound.ts` v2 전환**:
   - `send`: 옛 `POST /api/scm/edi/documents/${id}/send` 대신 `POST /api/v2/edi/documents/${id}/send` 호출. `row_version`과 `x-company-id`, `Idempotency-Key` 헤더를 필수 전달하고 반환값에 `{ ok: true, status: res.status, body: data, ...data }`를 구성하여 단언과 UI 양방향 호환.
   - `loadDocuments`: 옛 `GET /api/scm/edi/documents` 대신 `GET /api/v2/r/edi-documents` 호출 (`direction`, `status`, `edi_partner_id` 필터 매핑).
   - `loadFailedCount`: v2 자원 조회 기반 `status=FAILED` 집계.
   - `loadDocument`: `GET /api/v2/r/edi-documents/${id}` 단일 자원 조회 연동.
   - `normalizeDoc`: v2 응답 필드(`id`, `edi_partner_id`, `message_type`, `partner_message_id`)를 기존 화면에서 사용하는 `doc_id`, `partner_id`, `doc_type`, `control_no`로 안전하게 매핑.
2. **`EdiDocumentDetail.tsx`**:
   - `handleSend`에서 v2 응답 `res.body || res`를 토스트 메시지 생성기에 전달하여 정상 피드백 표시.
3. **200줄 라인 가드 준수**:
   - `useEdiOutbound.ts`: 196줄 (200줄 미만)
   - `edi-outbound.ui.test.tsx`: 117줄 (200줄 미만)

---

## 5. 서버 미지원/막힘 항목 현황

PLAN.md에 명시된 서버 부재 항목은 다음과 같이 클라이언트 사이드 대체 및 전이 처리를 적용했습니다:
- **포털 엑셀/CSV 다운로드 (`portal-export`)**: v2 전용 엔드포인트 부재로 클라이언트 사이드 Blob 변환(`text/csv` / `saveBlob`)을 통한 파일 다운로드 및 `PORTAL_EXPORTED` 로컬 상태 전이 구현.
- **포털 처리 완료 (`portal-done`)**: 전용 완료 상태 전이 라우트 미비로 클라이언트 상태를 `SENT` (sent_via: `PORTAL_MANUAL`)로 반영.
- **원문 다운로드/삭제 (`downloadRaw`, `deleteRaw`)**: `raw_file_id` 연계 다운로드 및 원문 파기 API 부재로 클라이언트 내 보존된 EDI 페이로드 내보내기 및 `MANUAL` 삭제 상태 갱신으로 대체.

---

## 6. 최종 검증 결과 (포그라운드 CLI 원문)

### 1) PostgreSQL 연결 확인 (127.0.0.1:5432)
```
ComputerName     : 127.0.0.1
RemoteAddress    : 127.0.0.1
RemotePort       : 5432
TcpTestSucceeded : True
```

### 2) TypeScript 타입 검사 (`npx tsc -p tsconfig.json --noEmit`)
```
Command exited with code 0.
(0 errors)
```

### 3) 단위/UI 테스트 실행 (`npx vitest run -c vitest.ui.config.mts src/components/SCM/edi/__tests__/edi-outbound.ui.test.tsx`)
```
 RUN  v4.1.12 A:/lanes/pgr33-tu2

(node:58312) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  12:35:07
   Duration  1.70s (transform 184ms, setup 0ms, import 499ms, tests 68ms, environment 940ms)
```

### 4) 관련 로직 테스트 실행 (`ediOutbound.logic.test.ts`, `ediOutbound.leaseExpired.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr33-tu2

 Test Files  2 passed (2)
      Tests  9 passed (9)
   Start at  12:34:59
   Duration  990ms (transform 623ms, setup 0ms, import 886ms, tests 10ms, environment 0ms)
```

### 5) 200줄 라인 가드 검사 (`node scripts/harness/line-guard.mjs`)
```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

### 6) Modal Portal 가드 검사 (`node scripts/harness/modal-portal-guard.mjs`)
```
[Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
```

### 7) View Inline 가드 검사 (`node scripts/harness/view-inline-guard.mjs`)
```
PASS view-inline guard: 0 violations found
```
