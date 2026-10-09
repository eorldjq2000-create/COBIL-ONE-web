# E-5a 발주(850) 파일 올리기·초안 조회·다시 연결·반려 결과 보고서

## 1. 수정/생성 파일 목록 (`owns` 대조)
- `src/app/api/scm/edi/inbound/route.ts` (신규)
- `src/app/api/scm/edi/inbound/route.test.ts` (신규)
- `src/app/api/scm/edi/documents/route.ts` (신규)
- `src/app/api/scm/edi/documents/route.test.ts` (신규)
- `src/app/api/scm/edi/documents/[id]/route.ts` (신규)
- `src/app/api/scm/edi/documents/[id]/relink/route.ts` (신규)
- `src/app/api/scm/edi/documents/[id]/reject/route.ts` (신규)
- `src/app/api/scm/edi/documents/[id]/reopen/route.ts` (신규)
- `src/app/api/scm/edi/documents/[id]/actions.test.ts` (신규)
- `src/app/api/scm/edi/documents/isolation.test.ts` (신규)
- `src/services/scm/edi/inboundService.ts` (신규)
- `src/services/scm/edi/inboundService.test.ts` (신규)
- `src/services/scm/edi/ediDocumentService.ts` (신규)
- `src/services/scm/edi/ediDocumentService.test.ts` (신규)
- `REPORT_E-5a.md` (신규)

기존 파일 수정 0건 (`owns` 범위 엄격 준수, PLAN.md 수정분 커밋 미포함).

## 2. 업로드 본문 방식
- `POST /api/scm/edi/inbound`:
  - `multipart/form-data`: `formData.get('partner_id')` 및 `formData.get('file')` 파싱 지원.
  - 원시 바이트: HTTP Request Body raw bytes + `?partner_id=` 쿼리 파라미터 파싱 지원.
  - 파일 크기 상한: 819,200 바이트 (`PAYLOAD_TOO_LARGE`).
  - 인코딩: UTF-8 필수 (`INVALID_ENCODING`).
  - 보관 기한: `EDI_RAW_RETENTION_DAYS` (기본값 1825일).

## 3. verify 실행 결과 (전체 게이트 통과, exit 0)
- error-leak-guard: PASS (94/94)
- kst-guard: PASS (A=86, B=2, C=1)
- portal-auth-points: PASS (모든 검사 통과)
- view-inline-guard: PASS (0 violations)
- tsc --noEmit: PASS (0 errors)
- eslint --max-warnings 0: PASS (0 errors, 0 warnings)
- vitest: PASS (36 test files, 222 tests passed)
- line-guard: PASS (28/28 기준선 유지, 전 파일 200줄 이하)
- 금지 AST 구문 검증: PASS (OK)

### verify 끝 10줄 출력 원문
```
 Test Files  36 passed (36)
      Tests  222 passed (222)
   Start at  05:33:55
   Duration  3.60s (transform 4.05s, setup 0ms, import 27.03s, tests 2.90s, environment 6ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
==================================================
ALL VERIFY GATES PASSED (EXIT 0)
```
