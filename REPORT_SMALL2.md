# REPORT_SMALL2

## 1. 작업 개요 및 항목별 결과
- **항목 1-1 (영업 보고서 API 인증 거부 상태코드 전달)**: `src/app/api/sales/report/route.ts`에서 인증 실패 시 401 고정이 아닌 `authResult.status` 및 `authResult.error`를 반환하도록 수정 (403 MFA_ENROLL_REQUIRED 등 전달).
- **항목 1-2 (품질 보고서/관리도 회사 없음 상태코드 변경)**: `src/app/api/qms/report/route.ts` 및 `src/app/api/qms/spc/route.ts`에서 `company_code` 부재 시 반환 status를 401에서 400으로 변경.
- **항목 2 (AI/OCR 구형 모델 교체 및 상수화)**: `src/lib/ai/geminiModels.ts` 신규 생성 (`GEMINI_FLASH = 'gemini-2.5-flash'`, `GEMINI_PRO = 'gemini-2.5-pro'`). 대상 4곳(`src/app/api/ai/advanced/route.ts`, `src/app/api/crm/ocr/business-card/cardOcrEngine.ts`, `src/app/api/finance/journal/ocr/journalOcrEngine.ts`, `src/app/api/finance/tax/ocr/ocrProviders.ts`)에서 구형 `gemini-1.5-flash`를 `GEMINI_FLASH` 상수로 전면 교체.
- **항목 3 (신규 테스트 작성 및 검증)**:
  - `src/app/api/sales/report/route.authStatus.test.ts`: verifyUser 403, 401, 정상 200(쿼리 1회) 검증 통과.
  - `src/lib/ai/geminiModels.test.ts`: 상수 정의 값 검증 및 대상 소스 4개 파일에 `gemini-1.5` 문자열 0건 검증 통과.

## 2. 수정 파일 목록 (owns 대조)
- `src/app/api/sales/report/route.ts` (owns 일치)
- `src/app/api/qms/report/route.ts` (owns 일치)
- `src/app/api/qms/spc/route.ts` (owns 일치)
- `src/app/api/sales/report/route.authStatus.test.ts` (owns 일치)
- `src/lib/ai/geminiModels.ts` (owns 일치)
- `src/lib/ai/geminiModels.test.ts` (owns 일치)
- `src/app/api/ai/advanced/route.ts` (owns 일치)
- `src/app/api/crm/ocr/business-card/cardOcrEngine.ts` (owns 일치)
- `src/app/api/finance/journal/ocr/journalOcrEngine.ts` (owns 일치)
- `src/app/api/finance/tax/ocr/ocrProviders.ts` (owns 일치)
- `REPORT_SMALL2.md` (owns 일치)

## 3. verify 실행 결과 (Exit Code: 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[Secret Guard] Running trivy secret scan...
[Secret Guard] WARNING: 예외 허용 경로에서 시크릿이 탐지되었습니다 (1건):
  - [WARNING] Rule ID: private-key, Path: .env.local:8
[Secret Guard] 미허용 시크릿 발견 건수: 0 (허용 기준선: 0)
[Secret Guard] PASS: 예외 목록 외 미허용 시크릿이 발견되지 않았습니다. (검사 통과)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-small2


 Test Files  69 passed (69)
      Tests  386 passed (386)
   Start at  05:50:56
   Duration  23.71s (transform 6.35s, setup 0ms, import 273.78s, tests 3.29s, environment 12ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미처리 항목
- 없음 (전 항목 완료)

## 5. 범위 밖 발견 사항
- 없음
