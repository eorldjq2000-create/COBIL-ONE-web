---
intent: "PGR33-TU6 — 조사 보고서(ag-inv-tu/REPORT_AG-INV-TU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/trade/TradeUpload.tsx"
  - "src/components/trade/useTradeUpload.ts"
  - "src/components/trade/useTradeDoc.ts"
  - "src/components/trade/useLcRegistry.ts"
  - "src/app/[lang]/orders/trade-docs/[id]/page.tsx"
  - "src/app/[lang]/orders/trade-docs/__tests__/trade-docs.ui.test.tsx"
  - "src/app/[lang]/orders/trade-docs/__tests__/trade-doc-detail.ui.test.tsx"
  - "src/app/[lang]/orders/trade-docs/__tests__/lc.ui.test.tsx"
  - "REPORT_PGR33-TU6.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### 묶음 6: T-U6 — 무역 서류 업로드·OCR 심사 및 신용장(LC) 관리 화면 연결 계약
- **intent**: 무역 서류 업로드 모달을 v2 파일 인텐트 및 extract/review 전용 라우트로 연결하고 LC 삭제 결함 수정
- **owns**:
  - `src/components/trade/TradeUpload.tsx`
  - `src/components/trade/useTradeUpload.ts`
  - `src/components/trade/useTradeDoc.ts`
  - `src/components/trade/useLcRegistry.ts`
  - `src/app/[lang]/orders/trade-docs/[id]/page.tsx`
  - `src/app/[lang]/orders/trade-docs/__tests__/trade-docs.ui.test.tsx`
  - `src/app/[lang]/orders/trade-docs/__tests__/trade-doc-detail.ui.test.tsx`
  - `src/app/[lang]/orders/trade-docs/__tests__/lc.ui.test.tsx`
- **실패하는 시험 후보**:
  - 이름: `should upload trade doc via upload-intent, trigger extract, and review via v2`
  - 단언:
    - `expect(intentRes.status).toBe(200)` (POST `/api/v2/files/upload-intent`)
    - `expect(extractRes.status).toBe(200)` (POST `/api/v2/trade/documents/${id}/extract`)
    - `expect(reviewRes.status).toBe(200)` (POST `/api/v2/trade/documents/${id}/review`)
    - `expect(cancelRes.status).toBe(200)` (POST `/api/v2/r/letter-of-credits/${id}/cancel`)
- **서버가 "없음"이라 막히는 항목**:
  - 서류 및 신용장 삭제 시 `DELETE` 대신 `POST .../cancel` 라우트로 파라미터를 넘겨 취소 전이를 수행하도록 프론트 수정 필요.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/orders/trade-docs` | `src/components/trade/TradeUpload.tsx` | Stub 모달 · `TradePending:39` ("무역 서류 업로드 및 AI 인식 기능은 준비 중입니다.") | 파일 업로드 인텐트: `POST /api/v2/files/upload-intent` (`src/app/api/v2/files/upload-intent/route.ts:15`)<br>파일 완료: `POST /api/v2/files/[id]/complete`<br>전용 추출: `POST /api/v2/trade/documents/[id]/extract` (`src/app/api/v2/trade/documents/[id]/extract/route.ts:6`) | 서류 파일 업로드 및 OCR/필드 추출 실행 | 준비중(미연결) |
  | `[lang]/orders/trade-docs/[id]` | `src/components/trade/useTradeDoc.ts` | v2 클라이언트 · `v2Fetch('/api/v2/r/trade-documents/${id}')` (`:30`) | 범용 상세: `GET /api/v2/r/trade-documents/[id]` (`src/app/api/v2/r/[resource]/[id]/route.ts:12`) | 삭제 시도: `DELETE /api/v2/r/trade-documents/${id}` (`:51`) → 대응 v2: 취소 전이 `POST /api/v2/r/trade-documents/[id]/cancel` (`src/app/api/v2/r/[resource]/[id]/cancel/route.ts:18`) | 부분 (조회 정상, DELETE 메서드 미지원 결함) |
  | `[lang]/orders/trade-docs/lc` | `src/components/trade/useLcRegistry.ts` | v2 클라이언트 · `v2Fetch('/api/v2/r/letter-of-credits')` (`:39`)<br>`useV2Realtime('letter_of_credit')` (`:57`) | 범용 목록: `GET /api/v2/r/letter-of-credits` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>전용 대조: `POST /api/v2/trade/letters-of-credit/[id]/check` (`src/app/api/v2/trade/letters-of-credit/[id]/check/route.ts:6`) | ① LC 등록: `POST /api/v2/r/letter-of-credits` (`:97`)<br>② LC 수정: `PATCH /api/v2/r/letter-of-credits/${id}` (`:77`)<br>③ LC 삭제: `DELETE /api/v2/r/letter-of-credits/${id}` (`:118`) → 취소 `POST /api/v2/r/letter-of-credits/[id]/cancel` 로 전환 필요 | 부분 (등록/수정 정상, DELETE 메서드 미지원 결함) |
  | `trade/documents/[id]/route.ts` | `useTradeDoc.ts:30` 호출; 서류 상세 | `GET /api/v2/r/trade-documents/[id]` | **v2 범용 자원 등록 완료**. |
  | `trade/letters-of-credit/route.ts` | `useLcRegistry.ts:39, 97` 호출; LC 목록 및 생성 | `GET /api/v2/r/letter-of-credits`, `POST /api/v2/r/letter-of-credits` | **v2 범용 자원 등록 완료**. |
  | `trade/letters-of-credit/[id]/route.ts` | `useLcRegistry.ts:77` 호출; LC 수정/상태 | `PATCH /api/v2/r/letter-of-credits/[id]` | **v2 범용 자원 등록 완료**. |
