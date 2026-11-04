---
name: api-idempotency-standard
description: 중복 클릭, 네트워크 재시도 및 PG사/서버리스 분산 결제 처리 시 중복 트랜잭션을 원천 차단하고 데이터를 보호하기 위한 멱등성 설계 표준입니다.
---

# API 및 트랜잭션 멱등성 규격 (API & Transaction Idempotency Standard)

이 스킬은 사용자의 중복 클릭(Double Submission)이나 일시적인 네트워크 장애로 인한 재전송 시에도 서버와 데이터베이스에 오직 단 한 번만 작업이 반영되도록 보장하는 설계 표준입니다.

---

## 1. 프론트엔드 단 중복 클릭 원천 봉쇄 (UI-Level Double Click Lock)
* 모든 데이터 생성/수정/삭제 처리(예: 재고 추가, 지점 이동 상신, 전자결재 승인 등)를 진행하는 버튼 및 양식에는 비동기 상태 값(`isLoading`, `isSubmitting`)을 필수로 바인딩합니다.
* 비동기 작업이 활성화되는 즉시 제출 버튼을 `disabled` 처리하여 사용자의 다중 클릭으로 인한 이중 요청 생성을 원적으로 방지합니다.

```typescript
const [isSubmitting, setIsSubmitting] = useState(false);

const handleSubmit = async () => {
  if (isSubmitting) return;
  setIsSubmitting(true);
  try {
    await createTransaction(data);
  } finally {
    setIsSubmitting(false); // 완료 혹은 에러 발생 시에만 락 해제
  }
};
```

---

## 2. API 요청 식별자 및 멱등성 키 검증 (Request ID / Idempotency Key)
* 네트워크 순단으로 클라이언트가 실패로 오인하여 동일 요청을 재전송할 경우를 대비해, 모든 생성 요청에는 고유 식별자(`requestId` 또는 `merchant_uid` 등의 UUID)를 탑재합니다.
* **서버리스 API 단에서의 방어 메커니즘**:
  1. API 호출 수신 시, 요청 본문의 `requestId`가 Firestore의 `IdempotencyKeys` 컬렉션에 이미 기록되어 있는지 조회합니다.
  2. 이미 기록된 키라면 새로운 연산을 생략하고 기존에 저장해 두었던 결과 데이터나 성공 메시지를 그대로 리턴합니다.
  3. 존재하지 않는다면 트랜잭션 범위 안에서 멱등성 키를 생성하고 비즈니스 연산을 완료합니다.

---

## 3. 분산 트랜잭션 멱등성 및 결제 이벤트 처리 (Distributed Transaction Idempotency)
* 포트원 정기 결제나 외부 세무 API 등 가맹점 백엔드와 외부 솔루션 서버 간의 분산 처리 상황에서 멱등성을 지킵니다.
* **실천 규격**:
  * 외부 PG 웹훅이 알림을 보내올 때, 웹훅의 고유 이벤트 ID(`imp_uid` 또는 Toss `paymentKey`)를 데이터베이스에 유일 키로 설정하여 처리합니다.
  * 동일 웹훅이 재전송되더라도 Firestore 트랜잭션 내부에서 해당 이벤트 키가 이미 처리 완료(`status == 'COMPLETED'`)되었는지 확인하여, 결제 연장이나 회원 갱신이 중복 처리되지 않도록 Bypass 처리합니다.
