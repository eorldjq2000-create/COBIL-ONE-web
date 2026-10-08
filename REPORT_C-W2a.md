# REPORT: C-W2a 이벤트·즉시 발송·전송 이력

## 1. 작업 번호별 대비 표

| 작업 번호 | 요구사항 | 구현 파일 | 완료 상태 |
|---|---|---|---|
| 작업 1 | `WEBHOOK_EVENT_TYPES` 5종 + `WEBHOOK_TEST_EVENT`<br>`webhookEventId(type, cc, entityKey)` (sha256 32자)<br>`buildWebhookPayload` (version: 1, KST +09:00)<br>`serializeWebhookBody` (64KB 상한, 200→50→0 배열 축소, `*_truncated`)<br>`loadEventData` (수주만 `SalesOrders` 1회 get 후 `toApiObject` 변환) | `src/lib/webhooks/webhookEvents.ts`<br>`src/lib/webhooks/webhookEvents.test.ts` | 완료 |
| 작업 2 | `deliverToEndpoint` (복호화 → 서명 헤더 → `postWebhook`, 키 부재 시 `WEBHOOK_KEY_MISSING` 및 postWebhook 0회)<br>순수 함수 `nextDeliveryState` (성공 DELIVERED / 실패 attempts≥4 DEAD, 아니면 RETRY)<br>`markEndpointHealth` (전환 시에만 `endpoints.${epId}.failing_since` update) | `src/lib/webhooks/webhookDelivery.ts`<br>`src/lib/webhooks/webhookDelivery.test.ts` | 완료 |
| 작업 3 | `emitWebhook` (`after` 감싸기, 요청 범위 밖 예외 시 조용히 무시, void 반환)<br>`runEmit` (§2.3 2단계 오케스트레이션, 킬스위치 확인, WebhookConfigs get 1회, 병렬 발송, `doc("${eventId}__${epId}").create` 전송 이력 기록 및 `ALREADY_EXISTS` 무시, 건강 전환, 에러 코드만 로깅) | `src/lib/webhooks/emitWebhook.ts`<br>`src/lib/webhooks/emitWebhook.test.ts` | 완료 |

## 2. 변형 입력 테스트 목록

| 변형 입력 테스트 항목 | 테스트 파일 및 테스트 케이스 명칭 | 결과 |
|---|---|---|
| 스위치 꺼짐 → 설정 get 0, 쓰기 0 | `emitWebhook.test.ts`: `stops if kill switch is disabled (get 0, writes 0)` | 통과 |
| 설정 문서 없음 → get 1, 쓰기 0 | `emitWebhook.test.ts`: `stops if WebhookConfigs doc does not exist (get 1, writes 0)` | 통과 |
| 엔드포인트 DISABLED 또는 미구독 → 쓰기 0 | `emitWebhook.test.ts`: `stops with 0 writes if endpoints are DISABLED or not subscribed` | 통과 |
| 구독 2개 → postWebhook 2회(병렬), create 2회, 문서 ID 결정론적 | `emitWebhook.test.ts`: `sends to 2 active subscribers in parallel, creates deterministic IDs, and swallows ALREADY_EXISTS` | 통과 |
| 같은 runEmit 2회 → ALREADY_EXISTS 삼키고 throw 없음 | `emitWebhook.test.ts`: `sends to 2 active subscribers in parallel, creates deterministic IDs, and swallows ALREADY_EXISTS` | 통과 |
| 실패 → RETRY, attempts 1. failing_since null일 때만 1회 update, 2회차 0회 | `webhookDelivery.test.ts`: `updates failing_since on first failure and skips on subsequent failure` | 통과 |
| 실패 이력 있는 엔드포인트 성공 → null로 update 1회 | `webhookDelivery.test.ts`: `clears failing_since to null on success if previously failing` | 통과 |
| 키 env 없음 → postWebhook 0, RETRY WEBHOOK_KEY_MISSING | `webhookDelivery.test.ts`: `returns WEBHOOK_KEY_MISSING with 0 postWebhook calls if master key env is missing` | 통과 |
| 수주 로더: 문서 없음 → 전송 0, 쓰기 0 / 있음 → data 키 화이트리스트 | `emitWebhook.test.ts`: `loads sales order data automatically when missing, or aborts if order not found`<br>`webhookEvents.test.ts`: `returns exact allowed fields matching toApiObject schema` | 통과 |
| payload: 같은 입력 id 동일, timestamp +09:00, version 1 | `webhookEvents.test.ts`: `generates deterministic id starting with evt_`<br>`webhookEvents.test.ts`: `sets version 1, KST +09:00 timestamp and given fields` | 통과 |
| 70KB data → 잘린 뒤 ≤64KB 및 `*_truncated` | `webhookEvents.test.ts`: `truncates arrays and adds *_truncated when payload exceeds 64KB (~70KB)` | 통과 |
| 서명 헤더 독립 HMAC 검증 | `webhookDelivery.test.ts`: `decrypts secret, signs header, and posts webhook with verified HMAC` | 통과 |
| emitWebhook: after 미지원 throw → 예외 없음, DB 호출 0 / after 목 실행 → runEmit 1회 | `emitWebhook.test.ts`: `handles after throwing with 0 DB calls and runs callback when supported` | 통과 |
| db.get throw → 삼키고 console에 URL·비밀·body 없음 | `emitWebhook.test.ts`: `swallows errors when db throws and logs only the code without leaking secrets or urls` | 통과 |

## 3. verify 실제 실행 결과 (exit 0) 및 끝 10줄

실행 명령어:
```bash
cmd /c "npx vitest run src/lib/webhooks/ && npx tsc --noEmit -p tsconfig.strict.json && npx eslint src/lib/webhooks/webhookEvents.ts src/lib/webhooks/webhookEvents.test.ts src/lib/webhooks/webhookDelivery.ts src/lib/webhooks/webhookDelivery.test.ts src/lib/webhooks/emitWebhook.ts src/lib/webhooks/emitWebhook.test.ts --max-warnings=0 && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs"
```

실행 출력 (끝 10줄):
```text
Test Files  7 passed (7)
     Tests  46 passed (46)
  Start at  11:44:17
  Duration  548ms (transform 329ms, setup 0ms, import 665ms, tests 81ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```
Exit Code: `0`

## 4. 수정한 파일 목록 (owns 대조)

- `src/lib/webhooks/webhookEvents.ts` (신규, 122줄) - owns 일치
- `src/lib/webhooks/webhookEvents.test.ts` (신규, 168줄) - owns 일치
- `src/lib/webhooks/webhookDelivery.ts` (신규, 123줄) - owns 일치
- `src/lib/webhooks/webhookDelivery.test.ts` (신규, 167줄) - owns 일치
- `src/lib/webhooks/emitWebhook.ts` (신규, 153줄) - owns 일치
- `src/lib/webhooks/emitWebhook.test.ts` (신규, 182줄) - owns 일치
- `REPORT_C-W2a.md` (신규) - owns 일치
