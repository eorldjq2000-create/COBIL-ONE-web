# REPORT_T-2b

## 1. 개요 및 구현 요약
- **목적**: 무역서류 업로드 안전 검사 및 쪽수 세기 순수 모듈 구현 (T-2b)
- **핵심 변경**:
  - 문자열 스캔 방식 폐기 및 `pdfjs-dist`(6.3.289) 구조 파서 기반 검사 도입
  - `src/lib/trade/pdfInspect.ts`: `getDocument` 비동기 파싱, 타임아웃, 예외 처리 및 `loadingTask.destroy()` 메모리/워커 안전 해제
  - `src/lib/trade/uploadSafety.ts`: 매직 넘버 기반 MIME 검증, 본문 위장 탐색(`%PDF-`), PDF/이미지(PNG/JPEG) 규격 검증 및 화소 폭탄(6천만 화소) 차단
  - `src/lib/trade/testing/pdfFixtures.ts`: 손 조립 PDF 표본 생성기 (객체 스트림 FlateDecode 압축, 증분 업데이트, 이스케이프 이름, RC4 MD5 암호화)
  - `src/lib/trade/pdfInspect.test.ts` & `src/lib/trade/uploadSafety.test.ts`: 전수 단위 시험 작성

## 2. 표본별 결과 표

| 표본 | 대상 검사 | 파서/안전 검사 판정 | 결과 (Status) |
|---|---|---|---|
| 정상 1쪽 PDF | 기본 1쪽 서류 | `ok: true`, `numPages: 1`, `kind: 'pdf'` | PASS |
| 정상 100쪽 PDF | 한도 경계 서류 | `ok: true`, `numPages: 100`, `kind: 'pdf'` | PASS |
| 101쪽 객체 스트림 PDF | FlateDecode 압축된 페이지 은닉 | `numPages: 101` -> `TOO_MANY_PAGES` | PASS |
| `/J#61vaScript` 이스케이프 OpenAction | 16진 인코딩 이름 자바스크립트 실행 | `hasOpenAction: true`, `hasJsActions: true` -> `PDF_UNSAFE` | PASS |
| 객체 스트림 안 JS NameTree | FlateDecode 압축된 스크립트 은닉 | `hasJsActions: true` -> `PDF_UNSAFE` | PASS |
| 증분 업데이트 첨부 파일 | `/Prev` 트레일러로 덧붙인 `EmbeddedFiles` | `attachmentCount: 1` -> `PDF_UNSAFE` | PASS |
| 목적지만 있는 OpenAction | 특정 페이지 펼침 (`[3 0 R /Fit]`) | `hasOpenAction: false`, 정상 허용 | PASS |
| `%%EOF` 누락 PDF | 끝 1024바이트 내 EOF 부재 | 파서 진입 전 즉시 차단 -> `PDF_CORRUPT` | PASS |
| 손상된 xref PDF | 깨진 xref 구조 | 파서 파싱 에러 -> `PDF_CORRUPT` (원문 비노출) | PASS |
| 소유자 암호화 PDF | Standard 보안 핸들러 (RC4 40bit V1 R2) | `encrypted: true` -> `PDF_ENCRYPTED` | PASS |
| 정상 1x1 PNG | 유효한 PNG 서명 및 IHDR | `ok: true`, `pageCount: 1`, `kind: 'png'` | PASS |
| 정상 JPEG | 유효한 JPEG SOF0 헤더 | `ok: true`, `pageCount: 1`, `kind: 'jpeg'` | PASS |
| PNG 8000x8000 | 64,000,000 화소 폭탄 | `IMAGE_TOO_LARGE` | PASS |
| JPEG 9000x7000 | 63,000,000 화소 폭탄 | `IMAGE_TOO_LARGE` | PASS |
| 화소 경계 (10000x6000) | 정확히 60,000,000 화소 | 정상 통과 (`ok: true`) | PASS |
| 화소 경계 (10000x6001) | 60,010,000 화소 | 차단 (`IMAGE_TOO_LARGE`) | PASS |
| PNG 형식 위장 | PNG 서명 뒤 `%PDF-` 바이트열 포함 | 형식 위장 감지 -> `TYPE_MISMATCH` | PASS |
| declaredMime 불일치 | 파일 서명과 요청 MIME 불일치 | 불일치 감지 -> `TYPE_MISMATCH` | PASS |

## 3. 생략한 표본 및 사유
- **생략한 표본**: 없음
- **사유**: 소유자 비밀번호만 걸린 암호화 표본(RC4 40bit V1 R2 + MD5)은 node 내장 crypto의 OpenSSL 3 레거시 알고리즘 비활성화 제약을 우회하기 위해 순수 JS RC4 알고리즘을 직접 경량 구현하여 누락 없이 100% 정상 구현 및 검증 완료.

## 4. 파일 라인 수 검증 (Line Guard 200줄 기준선)
- `src/lib/trade/uploadSafety.ts`: 146줄 (PASS, < 200)
- `src/lib/trade/uploadSafety.test.ts`: 162줄 (PASS, < 200)
- `src/lib/trade/pdfInspect.ts`: 137줄 (PASS, < 200)
- `src/lib/trade/pdfInspect.test.ts`: 87줄 (PASS, < 200)
- `src/lib/trade/testing/pdfFixtures.ts`: 189줄 (PASS, < 200)

## 5. Verify 실제 실행 결과

```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
(tsc --noEmit -p .) exit 0
(eslint --max-warnings 0 src/lib/trade) exit 0
(vitest run src/lib/trade) Test Files 14 passed (14) / Tests 134 passed (134)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
(grep 금지 토큰 검사 실측)
src/lib/trade/uploadSafety.ts: 0건
src/lib/trade/pdfInspect.ts: 0건
```
