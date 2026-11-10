# REPORT: PGR36-AU7 모바일 결재 화면 v2 연결 및 서명 업로드 이행

## 1. 개요 (Intent & Bundle)
- **작업명**: PGR36-AU7 — 모바일 결재 화면 연결 (W4 화면 연결 묶음 7)
- **목적**: 모바일 결재 화면(`[lang]/mobile/approval`)에서 옛 v1 API(`/api/approval/docs`, `/api/approval/doc`, `/api/approval/approve`) 대신 v2 inbox(`/api/v2/engines/approval/inbox`), v2 리소스(`approval-instances`), v2 act(`/api/v2/engines/approval/act`)를 연결하고, 서명 업로드 흐름(upload-intent → PUT → complete → act with `signature_file_id`) 완성.

---

## 2. 실패하는 시험 먼저 작성 및 실패 확인 (Step 1)

### (a) `src/lib/approval/uploadSignature.test.ts`
- **실패 확인 원문**:
```text
 FAIL  src/lib/approval/uploadSignature.test.ts [ src/lib/approval/uploadSignature.test.ts ]
Error: Cannot find module '/src/lib/approval/uploadSignature' imported from A:/lanes/pgr36-au7/src/lib/approval/uploadSignature.test.ts
 ❯ src/lib/approval/uploadSignature.test.ts:2:1
      1| import { describe, it, expect, vi, beforeEach } from 'vitest';
      2| import { uploadSignaturePng } from './uploadSignature';
       | ^
```

### (b) `src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx`
- **시험명**: `should load mobile approval list via v2 inbox and act via v2 act`
- **실패 확인 원문**:
```text
 FAIL  src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx > MobileApproval v2 UI > should load mobile approval list via v2 inbox and act via v2 act
AssertionError: expected "vi.fn()" to be called with arguments: [ StringContaining{…}, Anything ]

Received:
  1st vi.fn() call:
  [
-   StringContaining "/api/v2/engines/approval/inbox",
-   Anything,
+   "/api/approval/docs?month=2026-11&pending=1&slim=1",
+   {
+     "headers": {
+       "Authorization": "Bearer test-token",
+       "Content-Type": "application/json",
+     },
+   },
  ]
```

---

## 3. 구현 내역 (Step 2)

### (1) `src/lib/approval/uploadSignature.ts` (신규, 147줄)
- `uploadSignaturePng(dataUrl, memberId, ctx)`:
  1. PNG data URL 파싱 및 정규식 검증 (`image/png` 아니면 오류, 업로드 호출 0회).
  2. 200KB(204800바이트) 초과 시 사전 오류 차단.
  3. `crypto.subtle.digest('SHA-256', bytes)`로 실제 해시 계산.
  4. 1단계 `POST /api/v2/files/upload-intent` 등록 (`owner_type: 'approval_signature'`, `owner_id: memberId`, `purpose: 'signature'`).
  5. 2단계 `PUT targetUrl`로 바이너리 스트림 전송 (`Content-Type: application/octet-stream`).
  6. 3단계 `POST /api/v2/files/:file_id/complete` 완료 확인.
  7. 최종 `file_id` 반환.
- `stampUrlToDataUrl(imageUrl)`: 도장 이미지를 HTML Canvas에 그려 `image/png` data URL로 변환하는 헬퍼 제공.

### (2) `src/app/[lang]/mobile/approval/approvalActionHelper.ts` (122줄)
- `POST /api/v2/engines/approval/act`로 v2 전환:
  - 본문: `{ instance_id, action, expected_version, comment?, signature_file_id? }`.
  - `action`: `APPROVE` / `REJECT`.
  - APPROVE 이고 서명(data URL 또는 도장 URL)이 있을 시 `uploadSignaturePng`를 통해 발급받은 `signature_file_id`를 첨부.
  - REJECT 에는 `signature_file_id`를 절대 전송하지 않음(서버 400 방지).
  - Idempotency-Key: `options.idempotencyKey`를 headers에 주입.
  - 409 응답 시 '이미 처리된 결재 문서입니다' 토스트 및 `onAlreadyProcessed` 콜백 실행.
  - 400 `SIGNATURE_REQUIRED` → '서명이 필요합니다', 400 `COMMENT_REQUIRED` → '반려 사유를 입력하세요' 안내.

### (3) `src/hooks/approval/useMobileApproval.ts` (160줄)
- 목록 조회: `GET /api/v2/engines/approval/inbox` 연동.
- 상세 조회: `GET /api/v2/r/approval-instances/:id` 연동.
- `idemKeysRef`: `useRef<Map<string, string>>`를 통해 `${instance_id}:${action}`별로 Idempotency-Key를 유지하여 재시도 시 동일한 키 재전송 보장.
- `companyCode`, `userUid`, `branch` 값으로 스코프를 좁혀 의존성 배열 최적화.

### (4) `src/app/[lang]/mobile/approval/components/MobileApprovalSheetActions.tsx` (138줄)
- 도장 승인 시 `stampUrlToDataUrl`을 거쳐 캔버스 렌더링 후 PNG data URL로 변환하여 서명 파일 업로드 흐름으로 승인 실행.

---

## 4. 검증 결과 (Step 3)

### (1) 단위 테스트: `src/lib/approval/uploadSignature.test.ts`
```text
 RUN  v4.1.12 A:/lanes/pgr36-au7

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  236ms
```
- (a) PNG data URL -> upload-intent -> PUT -> complete -> file_id 반환 확인: PASS
- (b) image/jpeg data URL -> 업로드 0회, 오류 발생 확인: PASS
- (c) 204801바이트 초과 -> 업로드 0회, 오류 발생 확인: PASS
- (d) complete 실패 시 file_id 반환 차단 및 오류 발생 확인: PASS

### (2) 단위 테스트: `src/hooks/approval/useMobileApproval.test.ts`
```text
 RUN  v4.1.12 A:/lanes/pgr36-au7

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Duration  657ms
```
- classifyApprovalDocs 순차/ALL합의/ANY합의/내기안 분류: PASS
- 409 STEP_ALREADY_PROCESSED 응답 토스트 및 콜백: PASS
- 성공 200 시 v2 act 호출 및 결과 반환: PASS

### (3) UI 화면 테스트: `src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx`
```text
 RUN  v4.1.12 A:/lanes/pgr36-au7

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  1.59s
```
- 단언 1: `fetchMock.toHaveBeenCalledWith(expect.stringContaining('/api/v2/engines/approval/inbox'), expect.anything())` 통과.
- 단언 2: `fetchMock.toHaveBeenCalledWith('/api/v2/engines/approval/act', expect.objectContaining({ method: 'POST' }))` 통과.
- 서명 패드로 승인 시 업로드 3단계 거쳐 act 본문에 `signature_file_id` 포함 확인.
- 도장 승인 시에도 동일하게 업로드 거쳐 `signature_file_id` 포함 확인.
- 반려 시 `signature_file_id` 없이 `comment` 포함 확인.
- 승인 재시도 시 두 act 요청의 `Idempotency-Key` 동일 확인.
- 옛 `/api/approval/approve` 호출 0회 확인.

### (4) 타입 검사 (`npx tsc --noEmit`)
- `Exit code: 0` (전체 프로젝트 컴파일 오류 0건)

### (5) 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`:
  `[Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements`
- `node scripts/harness/view-inline-guard.mjs`:
  `PASS view-inline guard: 0 violations found`
- 파일 200줄 래칫 가드 (`node scripts/harness/line-guard.mjs`):
  수정 및 생성된 모든 owns 파일 200줄 이하 (16~182줄) 준수.

---

## 5. owns 파일 목록 및 줄 수 검증 (전부 199줄 이하)

| 파일 경로 | 줄 수 | 상태 |
|---|---|---|
| `src/app/[lang]/mobile/approval/page.tsx` | 16줄 | 기존 유지 |
| `src/app/[lang]/mobile/approval/components/MobileApprovalContent.tsx` | 180줄 | 기존 유지 |
| `src/app/[lang]/mobile/approval/components/MobileApprovalCard.tsx` | 127줄 | 기존 유지 |
| `src/app/[lang]/mobile/approval/components/MobileApprovalLine.tsx` | 153줄 | 기존 유지 |
| `src/app/[lang]/mobile/approval/components/MobileApprovalSheet.tsx` | 182줄 | 기존 유지 |
| `src/app/[lang]/mobile/approval/components/MobileApprovalSheetActions.tsx` | 138줄 | 수정 완료 |
| `src/hooks/approval/useMobileApproval.ts` | 160줄 | 수정 완료 |
| `src/app/[lang]/mobile/approval/approvalActionHelper.ts` | 122줄 | 수정 완료 |
| `src/hooks/approval/useMobileApproval.test.ts` | 100줄 | 수정 완료 |
| `src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx` | 171줄 | 신규 생성 |
| `src/lib/approval/uploadSignature.ts` | 147줄 | 신규 생성 |
| `src/lib/approval/uploadSignature.test.ts` | 87줄 | 신규 생성 |

---

## 6. owns 밖 미수정 항목 보고
- `src/hooks/production/fetchProductionData.scope.test.ts` (289줄):
  이전 커밋 `7f5676ca` (PGR35-OLDT1)에서 유입된 파일로 `line-guard.mjs` 검사 시 200줄 초과로 표시되나, 본 작업(PGR36-AU7)의 `owns` 목록 밖 파일이므로 손대지 않고 보존함.
