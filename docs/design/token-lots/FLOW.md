# FLOW — AI 토큰 유료/보너스 분리

> 화면 번호(W1~W5)는 WIREFRAME.md와 맞춘다. 서버 규칙은 SPEC.md §2~§8. 사장님 확정안(2026-09-26) 기준.

## 0. 부품 지도
> C4 Level 3 (Component) — MY-DB·COBIL-admin 안에서 토큰이 생기고(구매·지급·가입·이관), 쓰이고(소비처 11곳), 돌아오고(OCR 실패), 사라지는(만료·환불) 모든 길. 굵은 화살표가 이번에 새로 생기거나 바뀌는 길.

```mermaid
flowchart LR
  subgraph MYDB[MY-DB]
    direction TB
    subgraph 소비처
      OCR[명함·영수증·세금 OCR<br/>C1~C3 라우트]
      SW[크론 sweep-ocr-jobs<br/>C4]
      FIX[ocr-submit · 전표/QMS 연장<br/>채용 · 요약 · 고급AI · 감사로그 구독<br/>C5~C11]
    end
    WH[PortOne 웹훅<br/>paymentProcessor]
    SU[가입<br/>register-master · create-personal]
    LK[ocrTokenLock]
    TL[tokenLedger<br/>readTokenState · writeConsume<br/>writeRestore · writeGrant]
    TP[tokenPolicy<br/>차감순서 · 반환 · 견적 · 만료]
    RR["api/ai/tokens<br/>refund-requests"]
    CR[크론 token-lots<br/>tokenExpiry]
    UI[설정 › AI<br/>W1 묶음 · W2 사용내역]
  end
  subgraph ADMIN[COBIL-admin]
    direction TB
    GR["companies/code PATCH<br/>GRANT_TOKENS · SET_TOKEN_CONTRACT_MODE"]
    CC["create-company"]
    AW["PortOne 웹훅 · 관리자"]
    RF["token-refunds API + tokenRefund"]
    LB["token-liability API · 대시보드 카드"]
    AL[tokenLots 복사본<br/>quoteRefund · writeLotGrant]
  end
  L[("Companies/cc/TokenLots")]
  C[("Companies/cc<br/>ai_token_balance 합계 사본")]
  X[("Companies/cc/CoinTransactions<br/>원장 정본")]
  R[(TokenRefundRequests)]
  M[("AdminMetrics/token_liability")]
  N[("Companies/cc/Notifications")]
  PG{{PortOne}}

  OCR ==> LK ==> TL
  SW ==> LK
  FIX ==> TL
  WH ==>|PAID 묶음| TL
  SU ==>|SIGNUP 보너스| TL
  TL --> TP
  TL ==> L & C & X
  UI ==> RR ==> TL
  RR ==> R
  CR ==> L & C & X & N & M
  GR ==> AL ==> L & C & X
  CC ==> AL
  RF ==> R & L
  RF ==>|부분취소| PG
  LB ==> M
  AW -.->|토큰 결제면 구독연장 X| C
```

## 1. 직원이 명함 OCR을 쓴다 — 성공·실패·타임아웃
```
POST /api/crm/ocr/business-card  (idempotencyKey)
 └ acquireOcrLock  tx: get RateLimits/uid → get 회사 → get ACTIVE 묶음
      → [쓰기] rate · IdempotencyKeys{PROCESSING, ledger_id, tokens:10}
      → writeConsume(10): 보너스(만료 빠른 순) → 유료
         묶음 remaining↓(0이면 DEPLETED) · ai_token_balance = Σ ACTIVE · 원장 USAGE PROCESSING{allocations}
      부족 → 402 "잔여 토큰 부족"(기존 문구), 쓰기 0회
 ├ OCR 성공 → completeOcrLock: 키 COMPLETED · 원장 COMPLETED
 ├ OCR 예외 → refundOcrLock: get 키(PROCESSING?) → get 원장 → get 배분 묶음 → get 회사 → get ACTIVE
 │     → 배분대로 원래 묶음에 되돌림(ACTIVE 복귀). 원래 묶음이 만료·환불됐으면 RESTORE 보너스 묶음(1년)
 │     → 원 원장 FAILED · 반환 원장 REFUND{restores} · 키 FAILED
 └ 응답 없이 죽음 → 다음 날 09:00 KST sweep-ocr-jobs → 1분 넘은 PROCESSING 키마다 refundOcrLock(키 REFUNDED)
       · 배포 전 옛 키(ledger_id 없음) → 10 레거시 반환(이관 회사면 RESTORE 보너스)
```

## 2. 대표가 토큰을 산다 (지금 흐름 + 묶음)
```
W3 구매 화면 [결제] (고지 문구: 유료 5년·7일 미사용 전액·이후 잔여 90%)
 → POST /api/portone/prepare-token-purchase (변경 없음: PendingPayments amount 서버 계산)
 → PortOne 결제창 → PortOne 웹훅
    ├ MY-DB /api/portone/webhook → PortOne 단건 조회·금액 대조(기존)
    │   → processAiTokenPurchase tx: get processedPayments → (있으면 끝) → get 회사 → get ACTIVE
    │      → pending SUCCESS · processedPayments · 묶음 PAY_{paymentId}{PAID, granted, paid_won, +60개월}
    │      → ai_token_balance 재계산 · 원장 PURCHASE
    │      (이관 전 회사면 묶음 없이 잔액만 + 원장 legacy — 이관 스크립트가 processedPayments로 묶음 생성)
    └ COBIL-admin /api/portone/webhook(등록돼 있다면) → payments 기록만, PendingPayments.type이 토큰이면
        구독 연장·processedPayments 쓰기 건너뜀  ← A1 가드(없으면 MY-DB가 토큰을 못 넣는다)
```

## 3. 대표가 유료 묶음 환불을 요청하고 관리자가 처리한다 (W1 → W4)
```
W1 유료 묶음 행 [환불 요청] (견적 표시: "전액 11,000원(구매 7일 이내·미사용)" 또는 "9,900원(잔여의 90%)")
 → 확인창 "환불 요청 중에는 이 묶음의 토큰을 쓸 수 없습니다" → POST /api/ai/tokens/refund-requests {lot_id, idempotency_key}
    ├ 대표 아님 403 · INVOICED 409 · 보너스/만료/결제없음 400 — 쓰기 0회
    └ tx: get 요청(cc_lot) → (REQUESTED/PG_REQUESTED면 그 응답 그대로) → get 회사 → get 묶음 → get ACTIVE
       → 견적(요청 시각 기준) · 묶음 REFUND_PENDING · 잔액 재계산 · 요청 REQUESTED · 원장 REFUND_REQUEST(−remaining)
    → 커밋 뒤 WORM
 [요청 취소](REQUESTED일 때만) → DELETE → 묶음 ACTIVE 복귀 · 원장 REFUND_CANCEL(+)

관리자 W4 토큰 환불 목록 (REQUESTED · PG_REQUESTED)
 [승인] → POST /api/admin/token-refunds {APPROVE}
    1. tx: 요청 REQUESTED → PG_REQUESTED (이미 COMPLETED면 {alreadyProcessed})
    2. PortOne 단건 조회 → cancellations에 reason "TOKEN_REFUND:{요청ID}" 있음? → 3 건너뜀
    3. POST /payments/{id}/cancel {amount: quote_won, currentCancellableAmount: 조회값, reason}
       · 취소가능액 < 견적 → 502 CANCELLABLE_MISMATCH, PG_REQUESTED 유지(사람이 PortOne 콘솔 확인)
       · PG 오류 → 502, PG_REQUESTED 유지 → [승인] 다시 누르면 2부터(중복 취소 없음)
    4. tx: 요청 COMPLETED · 묶음 REFUNDED(remaining 0, refund_won) · 원장 REFUND_PAID · 감사로그
 [반려](사유 필수) → 요청 REJECTED · 묶음 ACTIVE 복귀 · 잔액 재계산 · 원장 REFUND_CANCEL · 감사로그
 → 고객 W1: 상태 "환불 완료 9,900원" / "반려: 사유"
```

## 4. 관리자가 보너스·계약 토큰을 넣는다 (W5)
```
고객사 목록 [AI 토큰 지급] → 수량·사유 입력(계약 회사면 종류 선택: 보너스 / 계약 토큰(금액·만료일))
 → PATCH /api/admin/companies/{cc} {GRANT_TOKENS, amount, reason, idempotency_key(창 열 때 1번 생성)}
    tx: get 묶음 GRANT_{key} → 있으면 {duplicate:true} → get 회사 → get ACTIVE
       → 묶음(BONUS 12개월 | CONTRACT 계약 만료일·null) · 잔액 재계산 · 원장 GRANT|CONTRACT
    → 커밋 뒤 감사로그 GRANT_AI_TOKENS(before·after·kind·reason)
고객사 상세 › 구독 탭 [기업계약(세금계산서)] 토글(superAdmin만) → SET_TOKEN_CONTRACT_MODE
    → INVOICED: 만료·알림 크론이 건너뛰고, 환불 요청 버튼 대신 "계약서에 따릅니다"
```

## 5. 매일 09:00 KST 크론 — 만료·알림·발행잔액
```
minutely-dispatcher(vercel.json 0 0 * * *) → sweep-ocr-jobs → outbox-relay → token-lots(신규)
 token-lots:
  1. collectionGroup TokenLots 전체 읽기(select 7필드)
  2. 회사별: 만료 지난 ACTIVE 또는 30일 안·미통지 ACTIVE가 있는 회사만 tx
       get 회사(INVOICED면 건너뜀) → get ACTIVE
       → 만료: EXPIRED · 원장 EXPIRE · 잔액 재계산
       → 알림: notice_sent_at · Notifications 1건(회사 관리자 브로드캐스트, link 설정›AI)
     회사 하나 실패 → 로그 후 다음 회사
  3. 유료(ACTIVE·REFUND_PENDING) floor(remaining × paid_won / granted) 합 → AdminMetrics/token_liability
관리자 대시보드 → GET /api/admin/token-liability → 카드(20억 이상 빨강, 36시간 지난 스냅샷은 "집계 지연")
```

## 6. 새 회사 가입
```
MY-DB register-master tx / create-personal / COBIL-admin create-company tx
 → 회사 문서에 ai_token_balance 10000 · token_lots_migrated_at
 → 묶음 SIGNUP{BONUS, 10000, +12개월} · 원장 SIGNUP
```

## 7. 이관 (배치 M, 사장님 승인 후 1회)
```
node token-lots-migrate.mjs <MY-DB> --all            ← dry-run: 회사별 표 + flags, 백업 JSON
  → 사장님 확인(특히 PURCHASE_ON_MISSING_FIELD · CANCELLED_PAYMENT · CHECK)
node token-lots-migrate.mjs <MY-DB> --all --apply
  회사마다 tx: 회사 재조회 → effective 재계산 → PAY_ 묶음(최근 구매부터 잔액 채움) · MIGRATION 보너스(+12개월)
             → ai_token_balance = effective · token_lots_migrated_at · 원장 MIGRATION
  옛 최상위 CoinTransactions → 하위 legacy_{id} 복사(원본 보존)
  재조회: 전 회사 Σ ACTIVE = ai_token_balance → 아니면 exit 3
```
- 이관 전·후 모두 서비스는 돌아간다: 이관 안 된 회사는 레거시 모드(잔액만), 된 회사는 묶음 모드. 스위치는 회사 문서의 `token_lots_migrated_at` 하나.

## 8. 배포 순서
```
G1 = T1 + T2a + T2b + T3  (MY-DB) + 규칙 배포(사장님 계정, 두 저장소 같은 파일)
   → 모든 소비처가 공용 함수를 쓴다. 기존 회사는 전부 레거시 모드라 동작 동일(+결함 3건 수정).
   → 사용 내역 화면이 하위 원장을 읽는다 — 규칙이 같이 나가야 한다(규칙 없이 화면만 나가면 권한 오류 문구).
   → T2만 먼저 나가면 원장이 하위로 옮겨 가는데 화면은 최상위를 읽는다 → G1은 한 번에.
G2 = A1 (+A1b)  (COBIL-admin)  — G1 뒤.
   → create-company가 묶음 모드 회사를 만든다. MY-DB가 G1 전이면 그 회사의 차감이 묶음을 안 건드려 합계가 어긋난다.
   → 웹훅 가드는 G1과 무관하게 빨리 나갈수록 좋다(현재 결함). 급하면 A1에서 웹훅 2파일만 먼저 따로.
M  = 이관 dry-run → 사장님 승인 → apply  — G1·G2 뒤(모든 쓰기 경로가 두 모드를 안 뒤).
G3 = T4 + T5 + T6 (MY-DB) + A2 (COBIL-admin) 같은 날
   → T4(환불 요청)만 나가고 A2가 없으면 요청이 처리되지 않고 묶음이 동결된 채 남는다.
   → T5 약관은 환불 버튼과 같이 보여야 한다. 공개 오픈 전 변호사 검토(REVIEW §3).
   → T6 크론은 이관 뒤라야 의미가 있다(이관 전엔 묶음이 가입분뿐). A2 대시보드 카드는 T6 첫 실행 전까지 "집계 전".
배포 뒤 확인: /api/health → 설정›AI 화면(W1·W2) 375px·데스크톱 스크린샷 → 관리자 대시보드 카드 → 테스트 회사로 OCR 1회 원장·묶음 재조회.
```
