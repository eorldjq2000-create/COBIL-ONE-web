# T-4a 무역서류 등록 및 업로드 확인 구현 보고서

## 1. 개요 및 목적
- **작업명**: T-4a — 무역서류 등록 + 업로드 확인
- **주요 내용**:
  1. `POST /api/trade/documents`: 권한 검사, 기능 활성화 확인, 본문 및 제약 검증, `Idempotency-Key` 기반 해시 멱등성 보장, 서류 생성 및 R2 업로드 서명 URL 발급
  2. `POST /api/trade/documents/[id]/uploaded`: 업로드 크기·형식 확인, `checkUploadSafety` 안전성 검사, SHA-256 검증, 불변 키(`v1/{n}.{ext}`) 복사 및 재해시 검증, `UPLOADED` 상태 전이
  3. `next.config.ts`: `pdfjs-dist` 외부 패키지 지정 및 `outputFileTracingIncludes` 번들 추적 설정

---

## 2. 수정한 파일 목록 (`owns` 대조)
모든 변경 파일은 PLAN.md의 `owns` 목록 내에 완벽히 일치합니다:
- `src/lib/trade/tradeDocModel.ts`
- `src/lib/trade/tradeDocInput.ts`
- `src/lib/trade/tradeDocInput.test.ts`
- `src/lib/trade/tradeAccess.ts`
- `src/lib/trade/tradeAccess.test.ts`
- `src/services/trade/tradeDocCreate.ts`
- `src/services/trade/tradeDocCreate.test.ts`
- `src/services/trade/tradeUploadVerify.ts`
- `src/services/trade/tradeEstimate.ts`
- `src/services/trade/tradeDocUploaded.ts`
- `src/services/trade/tradeDocUploaded.test.ts`
- `src/app/api/trade/documents/_http.ts`
- `src/app/api/trade/documents/route.ts`
- `src/app/api/trade/documents/route.test.ts`
- `src/app/api/trade/documents/[id]/uploaded/route.ts`
- `src/app/api/trade/documents/[id]/uploaded/route.test.ts`
- `next.config.ts`
- `REPORT_T-4a.md`

---

## 3. 항목별 구현 내역
1. **`tradeDocModel.ts`**:
   - `TRADE_DOC_STATUSES` 및 `TradeDocStatus`, `TradeDocTypeInput`, `TRADE_LEASE_MS` 정의
   - 33개 에러 코드와 HTTP 상태 코드 매핑(`TRADE_ERROR_STATUS`) 및 한국어 고정 안내 메시지(`TRADE_ERROR_MESSAGES`)
   - `TradeDocError` 커스텀 에러 클래스, `tradeDocsCol`, `tradeIdemCol` 컬렉션 헬퍼
2. **`tradeDocInput.ts`**:
   - `parseCreateInput`: 파일 수(1~20), 단일 PDF 제약, 전체 크기 15MB 및 단일 파일 20MiB 상한, SHA-256 포맷, MIME 허용 목록 등 순차적 엄격 검증. 모르는 키 제거.
   - `createRequestHash`: 표준화된 JSON 직렬화를 통한 멱등성 검증용 SHA-256 해시 생성
3. **`tradeAccess.ts`**:
   - `resolveTradeAccess`: `viewer`(0회 조회 전부 false), `master`/`admin`(0회 조회 전부 true), 일반 사용자는 `checkWritePermission` 및 `checkViewPermission` 병렬 조회
   - 종류별 쓰기/읽기 권한(`canWriteType`, `canReadType`), 신용장 노출 권한(`canSeeLcFields`)
   - `isTradeOpen`: `SystemSettings/FeatureFlags.isTradeDocReady` 또는 `Companies/{cc}/Settings/FeatureFlags.tradeDocPilot` 확인 (기본 false)
4. **`tradeEstimate.ts`**:
   - `getUsagePricing` 및 `UsageTrials.trade_doc_used` 조회 후 `planUsage` 연동하여 예상 소모 코인 및 잔여 무료 횟수 계산 (DB 쓰기 0)
5. **`tradeDocCreate.ts`**:
   - 확정 검증 순서: ①쓰기권한(403) → ②키형식(400) → ③본문검증(400/422) → ④종류/신용장권한(403) → ⑤기능열림(409) → ⑥지점격리 및 멱등 트랜잭션
   - 트랜잭션 내에서 모든 읽기 선행 후 쓰기 수행, 재전송 시 200 반환 및 서명 주소 재발급
   - 민감 내부 필드(`request_hash`, `charge_key`, `upload_key`, `r2_key` 등) 노출 원천 차단
6. **`tradeUploadVerify.ts`**:
   - Phase 1: 전체 파일 head 확인(존재/크기/MIME), read 바이트 읽기, `checkUploadSafety` 안전성 검사, SHA-256 일치 확인
   - Phase 2: 최종 키(`v1/{n}.{ext}`) promote 후 복사본 재해시를 통한 TOCTOU 덮어쓰기 위변조 방어
7. **`tradeDocUploaded.ts`**:
   - 90초 리스 획득 트랜잭션(`lease_until`), `UPLOAD_MISSING` 발생 시 리스 롤백, 위반 파일 발생 시 R2 삭제 및 `FAILED` 상태 전이
   - 성공 시 완료 트랜잭션 수행(`rev` 증가, `lease_until` null), `LEASE_LOST` 감지 시 R2 롤백
8. **`_http.ts` & API Routes**:
   - `createDefaultTradeStore` 선행 호출을 통해 버킷 미설정 시 즉시 503 반환
   - `authorizeTrade`, `readJsonBody`(32KB 상한), `tradeErrorResponse`(에러 원문/스택 은닉 고정 문구)
9. **`next.config.ts`**:
   - `serverExternalPackages`에 `'pdfjs-dist'` 추가
   - `outputFileTracingIncludes` 설정: `'/api/trade/documents/\\[id\\]/uploaded': ['./node_modules/pdfjs-dist/legacy/build/**/*']`
   - 설정 근거: `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/output.md:80~100` 및 `node_modules/pdfjs-dist/legacy/build/pdf.mjs:22951~22957`

---

## 4. 검증(verify) 실행 결과
- **Exit Code**: `0`
- **시험 스위트 결과**:
  - `src/lib/trade/tradeDocInput.test.ts` (PASS)
  - `src/lib/trade/tradeAccess.test.ts` (PASS)
  - `src/services/trade/tradeDocCreate.test.ts` (PASS)
  - `src/services/trade/tradeDocUploaded.test.ts` (PASS)
  - `src/app/api/trade/documents/route.test.ts` (PASS)
  - `src/app/api/trade/documents/[id]/uploaded/route.test.ts` (PASS)
  - 전체 Vitest: 26 passed, 210 passed (0 failed)

### Verify 명령 출력 끝 10줄
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-t-4a

 Test Files  26 passed (26)
      Tests  210 passed (210)
   Start at  15:10:06
   Duration  4.01s (transform 6.27s, setup 0ms, import 12.67s, tests 2.13s, environment 5ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- `git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\('` = 0 (기존 테스트 삭제 0)
- `typeof ... === 'function'` grep count = 0 (함수 타입 확인 우회 금지 통과)
- `grep -c "pdfjs-dist" next.config.ts` = 2 (설정 통과)
