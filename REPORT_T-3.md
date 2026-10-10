# T-3 무역서류 외부 어댑터 구현 보고서

## 1. 개요 및 계약 이행 내역
- **작업 계약**: `PLAN.md` (T-3)
- **파일 편집 + CLI 만으로 완료 가능**: yes
- **원칙 준수**: 하위 에이전트 미사용, `owns` 지정 파일만 변경, BOM 없음, 실키/실R2 호출 0(의존성 주입식 목), 파일당 200줄 이하 원칙 준수, 원본 에러 message 은닉.

## 2. 항목별 구현 내역 (할 일 1~15)
1. `src/lib/ai/geminiModels.ts`: `GEMINI_TRADE_MODEL = GEMINI_FLASH` 상수 추가 (평가셋 주석 포함).
2. `src/lib/trade/adapters/tradeAdapterTypes.ts`: `TradeAdapterError`, `TradeAdapterErrorCode`, `TradeDocType`, `TradeMime`, `TradeFile`, `ExtractedField`, `TradeExtractResult`, `TradeExtractor`, `FieldRetryExtractor`, `TradeObjectStore`, `TRADE_LIMITS` 정의.
3. `src/lib/trade/adapters/tradeFieldSpecs.ts`: `TRADE_FIELD_SPECS` (BL 15, INVOICE 8, PACKING 5), `LINE_SHAPES`, `allowedFieldNames`, `buildExtractSchema` (평평한 스키마), `buildFlatSchema`, `buildClassifySchema`.
4. `src/lib/trade/adapters/tradeFieldSpecs.test.ts`: `fieldTrust.json` 키 동기화 검증, 필수 칸(BL 10, INVOICE 6, PACKING 2) 단언, 스키마 구조 검증.
5. `src/lib/trade/adapters/geminiTransport.ts`: `createGeminiTransport` (무작위 1개 키 선택, AbortSignal.timeout, inlineData base64), `createDefaultGeminiTransport`.
6. `src/lib/trade/adapters/tradeExtractor.ts`: `createGeminiExtractor` (입력 파일 유효성 7종 방어, `guardExtractResponse` 통과, `EMPTY` 감지, `classify` 구현).
7. `src/lib/trade/adapters/tradeExtractor.test.ts`: 정상 BL/INVOICE 100줄, 변형 응답 8종 방어, 입력 변형 방어, classify 검증.
8. `src/lib/trade/adapters/geminiTransport.test.ts`: 키 선택, NOT_CONFIGURED, generateContent 인자 및 Timeout/시크릿 은닉 검증.
9. `src/lib/trade/adapters/upstagePolicy.ts`: `UPSTAGE_DATA_POLICY` (provisional: true), `UPSTAGE_TERMS_VERIFIED` (false).
10. `src/lib/trade/adapters/fieldRetry.ts`: `readUpstageKey`, `createUpstageRetry`, `createDefaultUpstageRetry`.
11. `src/lib/trade/adapters/fieldRetry.test.ts`: Upstage API 계약 및 URL/헤더/스키마 검증, 변형 응답 방어, 정책 플래그 확인.
12. `src/lib/trade/adapters/tradeObjectStore.ts`: `tradeUploadKey`, `tradeFinalKey`, 세그먼트/n/ext 검증, `createR2TradeStore`, `createDefaultTradeStore` (비공개 버킷만 사용).
13. `src/lib/trade/adapters/tradeObjectStore.test.ts`: 오프라인 S3 presign 검증, head/read/promote/remove 원자성 및 오류 은닉 검증.
14. `src/lib/trade/adapters/testing/mockAdapters.ts`: `createMockExtractor`, `createMockRetry`, `createMemoryTradeStore`.
15. `src/lib/trade/adapters/testing/mockAdapters.test.ts`: 목 3종 인터페이스 검증, calls 기록, 실구현 동일 거부 검증.

## 3. 핵심 검증 상세 결과

### 3-1. 서명 헤더 단언 결과 (S3 presignUpload 오프라인 시험)
- **URL 경로**: `trade-docs/CC1/DOC1/up/0` 정상 포함
- **서명 만료 시간**: `X-Amz-Expires=300` 정상 주입
- **X-Amz-SignedHeaders**: `content-length`, `content-type`, `host` 모두 서명에 포함됨 확인.
- **서명 고유성**: `sizeBytes` 및 `mime` 변경 시 각각 다른 `X-Amz-Signature` 생성 확인.
- **비공개 보장**: 공개 도메인(`assets.cobil.kr`) 문자열 0건 확인.

### 3-2. 평평한 스키마 vs 래퍼 깊이 시험 결과
- INVOICE 평평한 스키마(`lines` 100개): `guardExtractResponse` -> `ok: true` (통과)
- INVOICE 평평한 스키마(`lines` 101개): `guardExtractResponse` -> `ok: false`, reason: `LINES_LIMIT_EXCEEDED`
- 래퍼 형태 스키마(`{fields: {lines: {value: [...]}}}`): `guardExtractResponse` -> `ok: false`, reason: `DEPTH_LIMIT_EXCEEDED` (깊이 > 4 한도로 인해 거부됨을 증명)

## 4. Verify 최종 실행 결과 (Exit Code: 0)

```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-t-3

 Test Files  21 passed (21)
      Tests  160 passed (160)
   Start at  13:24:58
   Duration  2.35s (transform 2.68s, setup 0ms, import 5.82s, tests 381ms, environment 6ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

- `npx tsc --noEmit -p .`: exit 0 (0 error)
- `npx eslint --max-warnings 0 src/lib/trade src/lib/ai`: exit 0 (0 warning)
- `test "$(git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\(')" = 0`: PASS (0)
- `test "$(grep -rlE 'console\.|key=' src/lib/trade/adapters --include=*.ts --exclude='*.test.ts' | wc -l)" = 0`: PASS (0)
- `test "$(grep -rl 'process\.env' src/lib/trade/adapters --include=*.ts --exclude='*.test.ts' | grep -vc 'tradeObjectStore.ts')" = 0`: PASS (0)

## 5. 수정 및 생성된 파일 목록 (owns 대조)
- `src/lib/ai/geminiModels.ts`
- `src/lib/trade/adapters/tradeAdapterTypes.ts`
- `src/lib/trade/adapters/tradeFieldSpecs.ts`
- `src/lib/trade/adapters/tradeFieldSpecs.test.ts`
- `src/lib/trade/adapters/geminiTransport.ts`
- `src/lib/trade/adapters/geminiTransport.test.ts`
- `src/lib/trade/adapters/tradeExtractor.ts`
- `src/lib/trade/adapters/tradeExtractor.test.ts`
- `src/lib/trade/adapters/upstagePolicy.ts`
- `src/lib/trade/adapters/fieldRetry.ts`
- `src/lib/trade/adapters/fieldRetry.test.ts`
- `src/lib/trade/adapters/tradeObjectStore.ts`
- `src/lib/trade/adapters/tradeObjectStore.test.ts`
- `src/lib/trade/adapters/testing/mockAdapters.ts`
- `src/lib/trade/adapters/testing/mockAdapters.test.ts`
- `REPORT_T-3.md`

`owns` 목록 밖의 파일 수정 0건.
