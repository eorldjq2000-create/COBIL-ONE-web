# REPORT: PGR63-GEM 명함 OCR Gemini 직접 호출 + 동일 이미지 캐시

## 1. 바뀐 파일과 줄 수

| 파일 경로 | 작업 구분 | 줄 수 (`wc -l`) | 비고 |
|---|---|---|---|
| `src/server/outbound/hosts.ts` | 수정 | 94줄 | STATIC_ALLOWED_HOSTS에 `generativelanguage.googleapis.com` 추가 |
| `src/server/sales/businessCardOcr.ts` | 수정 | 101줄 | Gemini 호출 및 캐시 조회 모듈 연결, safeFetch 직접 참조 제거 |
| `src/server/sales/businessCardGemini.ts` | 신규 | 39줄 | Gemini 2.5 Flash 호출 모듈 (safeFetch 경유, JSON 추출) |
| `src/server/sales/businessCardCache.ts` | 신규 | 42줄 | sha256 기반 동일 이미지 OCR 결과 조회 및 캐싱 모듈 |
| `db/migrations/0056_platform_setting_keys.sql` | 수정 | 47줄 | 마지막 줄 중복 인덱스(`platform_setting_updated_by_fk_idx`) 제거 |
| `tests/pg/fixtures/gemini_mock.ts` | 신규 | 6줄 | Gemini 응답 형식의 Mock Response 생성 도우미 |
| `tests/pg/pgr62_ocr_token.test.ts` | 수정 | 195줄 | OCR_ENDPOINT 환경변수 및 목을 GEMINI_API_KEY/geminiOk로 교체 |
| `tests/pg/w4_s_ocr.test.ts` | 수정 | 104줄 | OCR_ENDPOINT 환경변수 및 목을 GEMINI_API_KEY/geminiOk로 교체 |
| `tests/pg/pgr63_ocr_gemini.test.ts` | 신규 | 197줄 | Gemini 직접 호출 및 캐시 적중/미적중 9개 테스트 케이스 |
| `REPORT_PGR63-GEM.md` | 신규 | - | 작업 결과 보고서 |

## 2. §0 구현 전 실패 테스트 (8건)

구현 전 `tests/pg/pgr63_ocr_gemini.test.ts` 실행 결과:
- `G1 요청 형식`: 503 != 201 실패 (OCR_ENDPOINT 미설정 오류)
- `G2 응답 해석`: TypeError (body.parsed_fields undefined) 실패
- `G3 응답 형식 오류`: 503 != 502 실패
- `C1 캐시 적중`: 503 != 201 실패
- `C2 필드 부족이면 다시 호출`: 503 != 201 실패
- `C3 다른 회사는 캐시 안 씀`: 503 != 201 실패
- `C4 sha256 없으면 캐시 안 씀`: 503 != 201 실패
- `C5 잔액 0 이어도 캐시 적중은 통과`: 503 != 201 실패
(G4 키 없음 케이스는 기존 미설정으로 우연히 503 통과 후, 구현 완료 시 GEMINI_API_KEY 공백 검증으로 정상 검증됨)

## 3. verify 단계별 결과

전체 검증 파이프라인 exit code 0 확인 완료.

### ① TypeScript 컴파일 검사
- 명령: `npx tsc --noEmit -p .`
- 결과: **PASS (exit code 0, 에러 0건)**

### ② PG 대상 테스트 스위트 (6개 파일, 37건)
- 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/pgr63_ocr_gemini.test.ts tests/pg/pgr62_ocr_token.test.ts tests/pg/w4_s_ocr.test.ts tests/pg/w4_s_ocr_failure.test.ts tests/pg/fk_index.test.ts tests/pg/pgr60_platform_setting.test.ts`
- 결과: **6 passed (6), 37 passed (37), exit code 0**
  - `tests/pg/pgr63_ocr_gemini.test.ts`: 9 passed
  - `tests/pg/pgr62_ocr_token.test.ts`: 7 passed
  - `tests/pg/w4_s_ocr.test.ts`: 2 passed
  - `tests/pg/w4_s_ocr_failure.test.ts`: 5 passed
  - `tests/pg/fk_index.test.ts`: 1 passed
  - `tests/pg/pgr60_platform_setting.test.ts`: 13 passed

### ③ Outbound Send 테스트 (1개 파일, 11건)
- 명령: `npx vitest run src/server/outbound/send.test.ts`
- 결과: **1 passed (1), 11 passed (11), exit code 0**

### ④ 라인 수 래칫 검사 (200줄 가드)
- 명령: `node scripts/harness/line-guard.mjs`
- 결과: **PASS (200줄 초과 파일 개수: 0, 기준선 0, exit code 0)**

### ⑤ 직접 fetch 호출 래칫 검사
- 명령: `node scripts/harness/direct-fetch-ratchet.mjs`
- 결과: **PASS (직접 호출 파일 수 117개 / 기준선 129개, exit code 0)**

### ⑥ 코드 린트 검사
- 명령: `npm run lint`
- 결과: **PASS (errors=0, warnings=206, max=220, exit code 0)**

## 4. 남은 막음 표

| 파일:줄 | 기다리는 기능 |
|---|---|
| 없음 | 없음 |
