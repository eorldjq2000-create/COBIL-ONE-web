# REPORT — HTAX-1 (홈택스 수집·카드 매입 집계 서버)

## 1. 개요 및 구현 내역 (SPEC §2 ~ §6 완결)

### (1) 공급자 추상화 및 팝빌·목 연동 (SPEC §3)
- `src/lib/finance/taxInvoice/hometaxProvider.ts`:
  - `HometaxCollectProvider` 인터페이스 정의 (`checkCertificate`, `getCertificatePopUpURL`, `requestJob`, `getJobState`, `search`).
  - 작업 상태 (`WAITING`, `RUNNING`, `COMPLETED`, `FAILED`), 인증서 결과, 팝업 URL, 검색 결과 타입 정의.
- `src/lib/finance/taxInvoice/hometaxMockProvider.ts`:
  - 모의 수집 작업 생성, 단계별 상태 전이(RUNNING -> COMPLETED), 인증서 등록/미등록 모의, 커스텀 항목 반환 구현.
- `src/lib/finance/taxInvoice/hometaxPopbillSpec.ts` & `hometaxPopbillTransport.ts`:
  - 팝빌 HTTaxinvoice 연동 규격(Linkhub Scope `111`), HMAC SHA-256 서명, 세션 토큰 캐싱 및 비밀값 마스킹 전송 계층 구현.
- `src/lib/finance/taxInvoice/hometaxPopbillProvider.ts`:
  - 팝빌 홈택스 전자세금계산서 API 연동 및 `VatItem` 규격으로 정규화 매핑.
- `src/lib/finance/taxInvoice/hometaxProviderFactory.server.ts`:
  - `VERCEL_ENV`, `system_config/global_apis` 기반 모드 결정 및 팝빌 키 복호화, 미설정 시 `PROVIDER_NOT_CONFIGURED` 반환.

### (2) 결정적 저장 및 엑셀 업로드와의 중복 방지 (SPEC §1, §3)
- `src/services/finance/vat/hometaxService.ts`:
  - 분기(`YYYYQ[1-4]`) 날짜 범위 변환 및 수집 작업 시작.
  - 최대 60초 서버 폴링 루프 지원 (초과 시 `RUNNING` 상태로 반환하여 클라이언트 재조회 유도).
  - `HTAX-0`에서 정의한 `buildVatDocId`를 그대로 사용하여 `approval_no`(승인번호) 기준 결정적 문서 ID로 `Companies/{cc}/VatTransactions/{docId}`에 저장.
  - 엑셀 업로드와 홈택스 자동 수집이 동일한 승인번호를 공유하여 중복 누적 원천 차단 (`inserted`, `duplicates` 계량).

### (3) 카드 매입 집계 (SPEC §4)
- `src/services/finance/vat/cardSummaryService.ts`:
  - 분기 `CardTransactions` 중 승인 건 집계.
  - `cancel_status === 'CANCELLED'` 및 `deductibleStatus === 'NON_DEDUCTIBLE'` 필터링.
  - KST 분기 경계(UTC 15:00 = KST 00:00) 정확 계산.
  - 카드사별 요약 1행을 `card|{quarter}|{org}` 결정적 ID로 `VatTransactions`에 저장.

### (4) 부가세 분기 요약 및 출처별 차이 집계 (SPEC §5)
- `src/services/finance/vat/vatSummaryService.ts`:
  - `period === quarter` 기준 `EXCEL`, `POPBILL_HOMETAX`, `CARD` 출처별 공급가액/세액/건수 집계.
  - 엑셀과 홈택스 수집 간의 공급가액/세액 차이 계산 (`differences`).

### (5) API 엔드포인트 및 게이트 순서 (SPEC §5)
1. `POST /api/finance/vat/hometax/collect`:
   - 권한 검사: `canWriteFinance` (없으면 403)
   - 부가 옵션 검사: `activeModules.addon_hometax.status === 'ACTIVE'` (없으면 403 `ADDON_REQUIRED`)
   - 키 설정 검사: 공급자 팩토리 확인 (미설정 시 409 `PROVIDER_NOT_CONFIGURED`)
   - 인증서 등록 확인: 팝빌 인증서 미등록 시 409 `HOMETAX_CERT_REQUIRED` + 팝업 URL 반환
   - 수집 폴링 실행 및 결과 반환
2. `GET /api/finance/vat/hometax/jobs/[jobId]`:
   - 수집 작업 상태 조회 및 폴링 지연 완료 시 후속 결과 동기화.
3. `GET /api/finance/vat/hometax/certificate`:
   - 팝빌 인증서 등록 상태 및 관리자 등록 팝업 URL 제공.
4. `POST /api/finance/vat/card-summary`:
   - 분기 카드 매입 집계 실행 및 `VatTransactions` 반영.
5. `GET /api/finance/vat/summary`:
   - 분기별 출처별(EXCEL / POPBILL_HOMETAX / CARD) 합계 및 차이 반환.
6. `GET & POST /api/finance/vat`:
   - `Settings/VatApiConfig.provider` 읽기/쓰기 시 `POPBILL_HOMETAX` / `EXCEL_ONLY`로 변환 정규화 (`vatProviderNormalize.ts`).

---

## 2. 파일 소유권 (`owns`) 준수 확인

| 파일 경로 | 작업 내용 | 라인 수 (`<= 199`) |
|---|---|---|
| `src/app/api/finance/vat/route.ts` | provider 값 읽기/쓰기 시 정규화 | 183줄 |
| `src/app/api/finance/vat/card-summary/route.ts` | 카드 매입 집계 API | 49줄 |
| `src/app/api/finance/vat/card-summary/route.test.ts` | 카드 매입 집계 API 테스트 | 66줄 |
| `src/app/api/finance/vat/hometax/collect/route.ts` | 홈택스 수집 시작 API (옵션->키->인증서 게이트) | 90줄 |
| `src/app/api/finance/vat/hometax/collect/route.test.ts` | 홈택스 수집 API 게이트별 테스트 | 126줄 |
| `src/app/api/finance/vat/hometax/jobs/[jobId]/route.ts` | 홈택스 작업 상태 조회 API | 73줄 |
| `src/app/api/finance/vat/hometax/jobs/[jobId]/route.test.ts` | 홈택스 작업 상태 조회 테스트 | 96줄 |
| `src/app/api/finance/vat/hometax/certificate/route.ts` | 인증서 등록 확인 & 팝업 URL API | 58줄 |
| `src/app/api/finance/vat/hometax/certificate/route.test.ts` | 인증서 등록 확인 API 테스트 | 72줄 |
| `src/app/api/finance/vat/summary/route.ts` | 분기별 출처별 부가세 요약 API | 47줄 |
| `src/app/api/finance/vat/summary/route.test.ts` | 부가세 요약 API 테스트 | 69줄 |
| `src/lib/finance/taxInvoice/hometaxProvider.ts` | 공급자 추상화 인터페이스 | 67줄 |
| `src/lib/finance/taxInvoice/hometaxMockProvider.ts` | 모의 수집 공급자 구현 | 169줄 |
| `src/lib/finance/taxInvoice/hometaxMockProvider.test.ts` | 모의 공급자 단위 테스트 | 78줄 |
| `src/lib/finance/taxInvoice/hometaxPopbillSpec.ts` | 팝빌 규격 상수 표 | 24줄 |
| `src/lib/finance/taxInvoice/hometaxPopbillTransport.ts` | 팝빌 REST 전송 및 HMAC 서명 | 141줄 |
| `src/lib/finance/taxInvoice/hometaxPopbillProvider.ts` | 팝빌 홈택스 공급자 구현 | 157줄 |
| `src/lib/finance/taxInvoice/hometaxPopbillProvider.test.ts` | 팝빌 홈택스 공급자 단위 테스트 | 108줄 |
| `src/lib/finance/taxInvoice/hometaxProviderFactory.server.ts` | 공급자 팩토리 구현 | 98줄 |
| `src/lib/finance/taxInvoice/hometaxProviderFactory.server.test.ts` | 공급자 팩토리 테스트 | 82줄 |
| `src/lib/finance/vat/vatProviderNormalize.ts` | provider 값 읽기/쓰기 변환 정규화 | 17줄 |
| `src/lib/finance/vat/vatProviderNormalize.test.ts` | provider 정규화 단위 테스트 | 24줄 |
| `src/lib/finance/vat/vatQuarterHelper.ts` | 분기 및 KST 날짜 변환 헬퍼 | 57줄 |
| `src/lib/finance/vat/vatQuarterHelper.test.ts` | 분기 및 KST 경계 조건 테스트 | 33줄 |
| `src/services/finance/vat/hometaxService.ts` | 홈택스 수집 및 중복 방지 저장 서비스 | 154줄 |
| `src/services/finance/vat/hometaxService.test.ts` | 홈택스 수집 서비스 테스트 | 155줄 |
| `src/services/finance/vat/cardSummaryService.ts` | 카드 매입 집계 서비스 | 106줄 |
| `src/services/finance/vat/cardSummaryService.test.ts` | 카드 매입 집계 테스트 | 164줄 |
| `src/services/finance/vat/vatSummaryService.ts` | 부가세 요약 집계 서비스 | 125줄 |
| `src/services/finance/vat/vatSummaryService.test.ts` | 부가세 요약 서비스 테스트 | 86줄 |

- UTF-8 BOM: 0건
- 원화 특수기호(U+20A9): 0건 (모두 '원' 표기)
- `owns` 외 파일 수정: 0건

---

## 3. 검증 결과 (Verification Results)

1. **Vitest (src/lib/finance, src/app/api/finance/vat, src/services/finance/vat)**:
   - 결과: 75 passed, 1 skipped (live smoke) / 435 tests passed
   - Exit code: 0
2. **ESLint (`src/lib/finance/vat`, `src/lib/finance/taxInvoice`, `src/app/api/finance/vat`, `src/services/finance/vat`)**:
   - `npx eslint --ext .ts,.tsx --max-warnings 0 ...`
   - 결과: 0 problems (0 errors, 0 warnings)
   - Exit code: 0
3. **Line Guard (`scripts/harness/line-guard.mjs`)**:
   - 결과: 200줄 초과 파일 개수: 0 (기준선: 0) PASS
   - Exit code: 0
4. **Error Leak Guard (`scripts/harness/error-leak-guard.mjs`)**:
   - 결과: 에러 원문 노출 매치 건수: 94 (기준선: 94) PASS (0건 추가)
   - Exit code: 0

---

## 4. 신규 다국어(i18n) 문구 키 건의 (오케스트레이터 병합용)

오케스트레이터가 `src/locales/ko.json`에 병합할 수 있도록 제안 키를 보고합니다:
```json
{
  "vat.addon_required": "홈택스 부가세 자동 연동 옵션 구독이 필요합니다.",
  "vat.provider_not_configured": "홈택스 연동 API 키가 설정되지 않았습니다.",
  "vat.cert_required": "팝빌에 홈택스 인증서 등록이 필요합니다.",
  "vat.job_not_found": "작업을 찾을 수 없습니다.",
  "vat.rate_limited": "요청이 너무 많습니다. 잠시 후 다시 시도하세요.",
  "vat.forbidden": "재무 작성 권한이 없습니다."
}
```
