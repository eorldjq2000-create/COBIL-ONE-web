---
trigger: always_on
---

# Payment & Subscription Integrity Rules

## 1. API 멱등성 및 원자적 트랜잭션
- 결제 요청, 구독 갱신, 크레딧 차감 등 금융/재무 트랜잭션은 **중복 실행 방지 멱등성 키(Idempotency Key)**를 필수로 구현합니다.
- Firestore 트랜잭션(`runTransaction`) 또는 배치 쓰기를 통해 상태 갱신이 부분 실패하지 않고 원자적으로 처리되도록 보장합니다.

## 2. 결제 금액 및 위변조 이중 검증 (Payment Integrity)
- 프론트엔드에서 전달된 결제 금액(`amount`)을 신뢰하지 마세요.
- 백엔드(Next.js API Route / Serverless)에서 포트원/토스페이먼츠 등 PG사 REST API를 직접 호출하여 실제 결제된 금액과 DB의 주문 금액이 1원 단위까지 완벽히 일치하는지 대조 검증합니다.

## 3. 웹훅 보안 및 서명 검증
- PG사 웹훅 수신 시 시크릿 키/서명(Signature)을 엄격히 검증하여 악의적인 페이크 웹훅 요청을 차단합니다.
- 이미 처리된 거래 ID(Payment ID)에 대한 중복 웹훅 호출 시 멱등하게 200 OK를 반환하고 중복 처리를 방지합니다.
