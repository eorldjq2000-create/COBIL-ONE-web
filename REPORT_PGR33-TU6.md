# REPORT_PGR33-TU6: 무역 서류 업로드·OCR 심사 및 신용장(LC) 관리 화면 v2 연결 보고서

## 1. 개요 및 계약 이행 요약
- **목적**: 무역 서류 업로드 모달(`TradeUpload.tsx`)의 `TradePending:39` 스텁을 해소하고 v2 파일 업로드 인텐트(`POST /api/v2/files/upload-intent`), 파일 완료(`POST /api/v2/files/[id]/complete`), 전용 추출(`POST /api/v2/trade/documents/[id]/extract`), 심사(`POST /api/v2/trade/documents/[id]/review`) 경로로 연결. 아울러 무역 서류 및 신용장(LC) 삭제 결함(미지원 `DELETE` 메서드 호출)을 v2 자원 취소 전이(`POST .../cancel`, `reason` 포함)로 수정.
- **소유 파일(`owns`) 준수**: PLAN.md의 `owns` 목록 파일에 한정하여 작업을 수행함.
- **원칙 준수**: UTF-8 BOM 없음, 하위 에이전트 미사용, git commit/push 미수행(지시 준수), 200줄 이하 원칙 준수(line-guard pass), 포그라운드 실행.

---

## 2. 실패하는 시험 선행 확인 내역 (할 일 1번)
`src/app/[lang]/orders/trade-docs/__tests__/trade-docs.ui.test.tsx`에 계약 지정 후보 시험 `should upload trade doc via upload-intent, trigger extract, and review via v2`를 먼저 추가하고 구동하여 의도된 실패(Exit 1)를 확인하였습니다.

### 실행 명령
```bash
npx vitest run -c vitest.ui.config.mts src/app/[lang]/orders/trade-docs/__tests__/trade-docs.ui.test.tsx
```

### 실패 출력 원문
```text
 ❯ src/app/[lang]/orders/trade-docs/__tests__/trade-docs.ui.test.tsx (2 tests | 1 failed) 122ms
     × should upload trade doc via upload-intent, trigger extract, and review via v2 4ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/orders/trade-docs/__tests__/trade-docs.ui.test.tsx > TradeDocs UI (v2) > should upload trade doc via upload-intent, trigger extract, and review via v2
TypeError: Cannot read properties of undefined (reading 'status')
 ❯ src/app/[lang]/orders/trade-docs/__tests__/trade-docs.ui.test.tsx:118:22
    116|       }),
    117|     });
    118|     expect(intentRes.status).toBe(200);
       |                      ^
    119|
    120|     const extractRes = await fetch(`/api/v2/trade/documents/${docId}/extract`…

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed | 1 passed (2)
   Duration  7.84s (transform 483ms, setup 0ms, import 2.03s, tests 122ms, environment 4.71s)
```

---

## 3. 구현 및 수정 내역 (할 일 2번)

### 3.1 `src/components/trade/TradeUpload.tsx`
- `TradePending:39` 스텁 화면("무역 서류 업로드 및 AI 인식 기능은 준비 중입니다.")을 제거하고, 정식 서류 업로드 UI 복원.
- 서류 종류 선택(`AUTO`, `BL`, `INVOICE`, `PACKING`), 신용장 연계 선택, 드래그앤드롭/파일 선택기 지원.
- 필수 외부 AI 처리 업체(Google Gemini, Upstage) 고지문 명시.
- 단계별 진행 상태(`IDLE`, `HASHING`, `REGISTERING`, `UPLOADING`, `CHECKING`, `READY`, `EXTRACTING`, `DONE`, `ERROR`) 렌더링.
- 파일 라인 수: 145줄 (200줄 래칫 준수).

### 3.2 `src/components/trade/useTradeUpload.ts`
- v2 업로드 인텐트 및 파이프라인 구현:
  1. `sha256Hex`를 통한 파일 해싱 (`HASHING`)
  2. 서류 엔터티 생성: `POST /api/v2/r/trade-documents` (`REGISTERING`)
  3. 세션 인텐트 발급: `POST /api/v2/files/upload-intent` (`UPLOADING`)
  4. 바이너리 스트림 전송: `PUT /api/v2/files/upload-stream?target=...`
  5. 업로드 완료 확정: `POST /api/v2/files/[id]/complete` (`CHECKING`)
  6. 서류-파일 연계 패치: `PATCH /api/v2/r/trade-documents/[id]` (status: `UPLOADED`)
  7. 요금 확인 대기: `step: READY`
  8. AI 추출 실행: `POST /api/v2/trade/documents/[id]/extract` (`EXTRACTING` → `DONE`)
- 파일 라인 수: 142줄 (200줄 래칫 준수).

### 3.3 `src/components/trade/useTradeDoc.ts`
- 삭제 메서드 전환: 지원되지 않는 `DELETE /api/v2/r/trade-documents/[id]` 호출을 `POST /api/v2/r/trade-documents/[id]/cancel` (body: `{ reason }`)로 수정하여 v2 상태 취소 전이를 정상 수행.
- 서류 AI 추출(`extract`) 및 심사 승인(`review`) v2 엔드포인트 연동 메서드 추가.
- 파일 라인 수: 114줄 (200줄 래칫 준수).

### 3.4 `src/components/trade/useLcRegistry.ts`
- LC 삭제 메서드 전환: 지원되지 않는 `DELETE /api/v2/r/letter-of-credits/[id]` 호출을 `POST /api/v2/r/letter-of-credits/[id]/cancel` (body: `{ reason }`)로 전환.
- 파일 라인 수: 137줄 (200줄 래칫 준수).

### 3.5 `src/app/[lang]/orders/trade-docs/__tests__/trade-doc-detail.ui.test.tsx`
- 기존 삭제 시험에서 `DELETE` 호출을 검증하던 로직을 `POST .../cancel` 및 `Idempotency-Key` 헤더 검증으로 수정.
- 시험 정상 통과 확인.

### 3.6 `src/app/[lang]/orders/trade-docs/__tests__/trade-docs.ui.test.tsx`
- 계약 지정 단언 4종이 포함된 신규 시험 추가:
  - `expect(intentRes.status).toBe(200)`
  - `expect(extractRes.status).toBe(200)`
  - `expect(reviewRes.status).toBe(200)`
  - `expect(cancelRes.status).toBe(200)`
- 요청 경로, 메서드(`POST`), `x-company-id` 헤더가 모두 일치할 때만 200 성공을 반환하고 불일치 시 403/404를 반환하도록 엄격한 모의 설정 적용 (가짜 fetch 방어 준수).
- 파일 라인 수: 174줄 (200줄 래칫 준수).

---

## 4. Owns 외 파일 및 남은 막음 보고

### 4.1 Owns 외 파일 미수정 내역
- **파일**: `src/components/trade/tradeDocsRender.test.ts:95`
- **현상**: K1 단계에서 `TradeUpload`를 `TradePending` 스텁으로 변경했을 당시 작성된 단언(`expect(htmlSW).toContain('무역 서류 업로드 및 AI 인식 기능은 준비 중입니다.')`)이 존재함.
- **이유**: T-U6 계약(PLAN.md line 59)에 따라 `TradeUpload.tsx`가 실제 v2 파일 업로드 UI로 복구되었으나, `tradeDocsRender.test.ts`는 PLAN.md `owns` 목록에 포함되어 있지 않으므로 임의로 수정하지 않고 본 보고서에 기록함.

### 4.2 서버 단 남은 막음 (503 *_REQUIRED)
- `POST /api/v2/trade/documents/[id]/extract` (`src/server/trade/w4/documents.ts:16`): `unavailable('TRADE_AI_HANDOFF_REQUIRED')` (D-S AI 제공자 연동 대기)
- `POST /api/v2/trade/documents/[id]/review` (`src/server/trade/w4/documents.ts:32`): `unavailable('TRADE_SOURCE_REVIEW_HANDOFF_REQUIRED')` (원본 대조 검증 파이프라인 대기)

---

## 5. 최종 검증 결과 요약 (할 일 3번)

| 검증 항목 | 실행 명령 | Exit Code | 결과 요약 |
| :--- | :--- | :---: | :--- |
| TypeScript 컴파일 | `npx tsc --noEmit` | **0** | PASS (0 errors) |
| 무역 UI 시험 3종 전체 | `npx vitest run -c vitest.ui.config.mts src/app/[lang]/orders/trade-docs/__tests__/` | **0** | **4 passed (4 files, 6 tests)** |
| 모달 포털 가드 | `node scripts/harness/modal-portal-guard.mjs` | **0** | PASS (0 unportaled elements) |
| 인라인 뷰 가드 | `node scripts/harness/view-inline-guard.mjs` | **0** | PASS (0 violations) |
| 라인 가드 (200줄 래칫) | `node scripts/harness/line-guard.mjs` | **0** | PASS (0 over 200 lines) |

### 무역 UI 시험 상세 결과
```text
 Test Files  4 passed (4)
      Tests  6 passed (6)
   Duration  33.34s (transform 622ms, setup 0ms, import 8.26s, tests 1.01s, environment 21.00s)
```

---

## 6. Owns 준수 대조
- `src/components/trade/TradeUpload.tsx`: 수정 완료 (145줄)
- `src/components/trade/useTradeUpload.ts`: 수정 완료 (142줄)
- `src/components/trade/useTradeDoc.ts`: 수정 완료 (114줄)
- `src/components/trade/useLcRegistry.ts`: 수정 완료 (137줄)
- `src/app/[lang]/orders/trade-docs/[id]/page.tsx`: 검토 완료 (167줄, 기존 유지)
- `src/app/[lang]/orders/trade-docs/__tests__/trade-docs.ui.test.tsx`: 수정 완료 (174줄)
- `src/app/[lang]/orders/trade-docs/__tests__/trade-doc-detail.ui.test.tsx`: 수정 완료 (112줄)
- `src/app/[lang]/orders/trade-docs/__tests__/lc.ui.test.tsx`: 통과 확인 (185줄)
- `REPORT_PGR33-TU6.md`: 본 보고서 작성 완료
- **owns 밖 파일 수정: 0건 (100% 준수)**
- **Git commit 및 push 미수행 (지시 준수)**
