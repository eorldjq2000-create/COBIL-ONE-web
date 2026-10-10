# REPORT: T-4c — 무역서류 목록·상세·원본 열기·삭제·취소

## 1. 개요 및 항목별 결과

- **intent**: T-4c 무역서류 API 의 조회·파일·삭제·취소 조각 구현 (설계 F5·F8, §12-1 T-4)
- **결과 요약**:
  1. **어댑터 읽기 서명 추가 (`TradeObjectStore`)**:
     - `src/lib/trade/adapters/tradeAdapterTypes.ts`: `presignDownload` 시그니처 1줄 추가 (기존 코드 무삭제)
     - `src/lib/trade/adapters/tradeObjectStore.ts`: `createR2TradeStore` 에 `presignDownload` 구현 추가 (FIN_REGEX 검증, GetObjectCommand 인라인 서명 300초, 기존 코드 무삭제, 200줄 이하 유지)
     - `src/lib/trade/adapters/testing/mockAdapters.ts`: `createMemoryTradeStore` 에 `presignDownload` 구현 추가 (기존 코드 무삭제)
     - `src/lib/trade/adapters/tradeObjectStore.download.test.ts`: 3개 테스트 전체 통과
  2. **응답 단일 관문 (`tradeDocView.ts`)**:
     - `toDocView`: 새 객체 생성 기반 화이트리스트 키 복사. 창고 전용(WV) 사용자는 `lc_id`, `lc_check` 키 완전 제거. `upload_key`, `r2_key`, `sha256`, `request_hash`, `charge_key`, `lease_until`, `attempts` 절대 미노출.
     - `toListItem`: `id`, `doc_type`, `key_value` (BL/INVOICE/PACKING 대응), `status`, `uncertain_count`, `created_at` 및 권한별 `lc_summary` 반환.
     - `src/lib/trade/tradeDocView.test.ts`: 6개 테스트 전체 통과
  3. **조회 서비스 (`tradeDocQuery.ts`)**:
     - `loadVisibleDoc`: docId 검증, 권한(`v` 또는 `w`), 기능 플래그, DELETING 제외, 지점 격리(filterByScope), 서류 유형 접근 권한 검증 단일화. 미인가 시 404로 존재 은닉.
     - `getTradeDocument`: `toDocView` 거쳐 200 반환.
     - `getTradeFileUrl`: n 인덱스 검증, R2 key 확인, `presignDownload` 호출 300초 서명 URL 반환.
     - `listTradeDocuments`: 2개 이상 복합 필터 차단(400), 인자 검증, 50건 페이징(next_cursor), 메모리 내 지점 격리 및 권한 필터링.
     - `src/services/trade/tradeDocQuery.test.ts`: 5개 테스트 전체 통과
  4. **삭제 및 취소 서비스 (`tradeDocDelete.ts`)**:
     - `deleteTradeDocument`: 1차 트랜잭션으로 DELETING 표시 및 리스/상태 검사 -> 트랜잭션 밖에서 R2 파일 제거 -> 2차 트랜잭션으로 Firestore 문서 원자적 삭제. 동시 요청 멱등성 보장.
     - `voidTradeDocument`: master/admin 전용, 사유 trim(1~200자), CONFIRMED 상태 검증, 출하 연결 해제(bl_doc_id 일치 시).
     - `src/services/trade/tradeDocDelete.test.ts`: 6개 테스트 전체 통과
  5. **라우트 엔드포인트**:
     - `src/app/api/trade/documents/route.ts`: 기존 POST 보존 및 GET 핸들러 추가
     - `src/app/api/trade/documents/[id]/route.ts`: GET 및 DELETE (삭제 전 R2 스토어 생성 검증으로 503 방어)
     - `src/app/api/trade/documents/[id]/void/route.ts`: POST (1024바이트 초과 시 413)
     - `src/app/api/trade/documents/[id]/file/[n]/route.ts`: GET (`Cache-Control: no-store`)
     - 라우트 단위 테스트 4종 14개 테스트 전체 통과

## 2. 수정 및 생성 파일 목록 (owns 대조)

- [x] `src/lib/trade/tradeDocView.ts` (신규)
- [x] `src/lib/trade/tradeDocView.test.ts` (신규)
- [x] `src/lib/trade/adapters/tradeAdapterTypes.ts` (수정: 줄 추가만, 0 삭제)
- [x] `src/lib/trade/adapters/tradeObjectStore.ts` (수정: 줄 추가만, 0 삭제, 200줄 유지)
- [x] `src/lib/trade/adapters/testing/mockAdapters.ts` (수정: 줄 추가만, 0 삭제)
- [x] `src/lib/trade/adapters/tradeObjectStore.download.test.ts` (신규)
- [x] `src/services/trade/tradeDocQuery.ts` (신규)
- [x] `src/services/trade/tradeDocQuery.test.ts` (신규)
- [x] `src/services/trade/tradeDocDelete.ts` (신규)
- [x] `src/services/trade/tradeDocDelete.test.ts` (신규)
- [x] `src/app/api/trade/documents/route.ts` (수정: GET 추가)
- [x] `src/app/api/trade/documents/route.get.test.ts` (신규)
- [x] `src/app/api/trade/documents/[id]/route.ts` (신규)
- [x] `src/app/api/trade/documents/[id]/route.test.ts` (신규)
- [x] `src/app/api/trade/documents/[id]/void/route.ts` (신규)
- [x] `src/app/api/trade/documents/[id]/void/route.test.ts` (신규)
- [x] `src/app/api/trade/documents/[id]/file/[n]/route.ts` (신규)
- [x] `src/app/api/trade/documents/[id]/file/[n]/route.test.ts` (신규)
- [x] `REPORT_T-4c.md` (신규)

## 3. 시험 개수
- 신규 작성 테스트 파일 8종: 34개 테스트 전체 통과
- 무역 도메인 전체 테스트: 34개 파일 244개 테스트 전체 통과 (0 fail)

## 4. verify 실행 결과 및 끝 10줄

명령:
`node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/trade src/services/trade src/app/api/trade/documents && npx vitest run src/lib/trade src/services/trade src/app/api/trade/documents && node scripts/harness/line-guard.mjs && test "$(git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\(')" = 0 && test "$(git diff -U0 HEAD -- src/lib/trade/adapters/tradeAdapterTypes.ts src/lib/trade/adapters/tradeObjectStore.ts src/lib/trade/adapters/testing/mockAdapters.ts | grep -cE '^-[^-]')" = 0 && test "$(grep -rcE "typeof [A-Za-z_.]+ === 'function'" src/services/trade src/app/api/trade/documents src/lib/trade/tradeDocView.ts | grep -vc ':0$')" = 0`

종료 코드: `0`

출력 끝 10줄:
```text
Test Files  34 passed (34)
     Tests  244 passed (244)
  Start at  15:30:01
  Duration  2.29s (transform 6.56s, setup 0ms, import 11.83s, tests 1.08s, environment 6ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
=== VERIFY_SUCCESS exit 0 ===
```

## 5. 미수행 항목 및 범위 밖 발견 사항
- 미수행 항목: 없음 (계약 전체 100% 완료)
- 범위 밖 발견 사항:
  - `firestore.indexes.json`에 `TradeDocuments` 복합 인덱스가 없어, 운영 환경에서 상태/출하/신용장 필터 쿼리 실행 전 T-6 인덱스 배포 필요 (계약 지침에 따라 `firestore.indexes.json`은 owns 밖이므로 미수정).
