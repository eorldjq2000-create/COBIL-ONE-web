# REPORT C-W2b

- **작업명**: C-W2b 실패분 일일 재시도, DEAD 전환, 자동 중지 알림, 14일 보존을 dispatcher에 붙이고, 백업·파기와도 맞춘다.
- **실행일시**: 2026-10-08
- **결과**: 전체 게이트 및 테스트 통과 (exit code 0)

---

## 1. 작업 번호별 대비 표

| 작업 번호 | 항목 | 변경 파일 | 내용 요약 |
|---|---|---|---|
| 작업 1 | runWebhookMaintenance 구현 | `src/lib/webhooks/webhookMaintenance.ts` | 킬스위치 확인, WebhookConfigs 조회, 회사 유료여부 판정, 비유료 시 일괄 DISABLED(PLAN_ENDED) 및 RETRY->DEAD(ENDPOINT_INACTIVE), 유료 시 RETRY 재전송 및 72h 초과 시 AUTO_FAILING & System_DLQ 알림, 동일 회차 실패 엔드포인트 skip, 14일 경과 보존 삭제(최대 300건), 20초 예산 준수 |
| 작업 2 | dispatcher 연동 | `src/app/api/cron/minutely-dispatcher/route.ts`<br>`src/app/api/cron/minutely-dispatcher/route.test.ts`<br>`src/app/api/cron/minutely-dispatcher/route.accessLog.test.ts` | dispatchCron 맨 끝에 try/catch로 runWebhookMaintenance 호출, results.webhookMaintenance = 200\|500 반영, 요약 console.log 기록. 기존 테스트에 vi.mock 1줄 추가로 200줄 이내 유지 |
| 작업 3 | 백업 제외 목록 | `src/lib/backup/exportCompanyData.ts` | `EXCLUDED_COLLECTIONS`에 `'WebhookDeliveries'` 추가 |
| 작업 4 | 회사 파기 연동 | `src/app/api/cron/company-purge/route.ts`<br>`src/app/api/cron/company-purge/route.test.ts` | 하위 컬렉션 재귀 삭제 후 툼스톤 전에 `WebhookConfigs/{cc}` 삭제 및 `PublicApiKeys where company_code==cc` 삭제. 실패 시 PURGED 덮어쓰지 않고 중단. 기존 테스트 mock 보강 |

---

## 2. 변형 입력 테스트 목록

### `src/lib/webhooks/webhookMaintenance.test.ts`
1. `1. 스위치 꺼짐 -> 전송 0, 쓰기 0`
2. `2. 비유료 회사 -> 엔드포인트 일괄 DISABLED(PLAN_ENDED) update 1, RETRY -> DEAD`
3. `3. attempts 1 -> 성공 DELIVERED·2 / 실패 RETRY·2`
4. `4. attempts 3에서 실패 -> DEAD·4`
5. `5. 엔드포인트 삭제 -> DEAD`
6. `6. 같은 실행에서 같은 엔드포인트 두 번째 건 -> 건너뜀(쓰기 0, attempts 그대로)`
7. `7. failing_since 72h + 실패 -> DISABLED(AUTO_FAILING) + System_DLQ 1건`
8. `8. 71h -> 중지 없음`
9. `9. 예산 초과(가짜 시계) -> 남은 건은 손대지 않음`
10. `10. 14일 1분 지남 -> 삭제, 13일 -> 유지`

### `src/app/api/cron/minutely-dispatcher/route.webhook.test.ts`
1. `1. maintenance throw -> webhookMaintenance:500, 나머지 단계 결과는 그대로`
2. `2. maintenance 성공 시 -> webhookMaintenance:200`

### `src/lib/backup/exportCompanyData.webhook.test.ts`
1. `1. EXCLUDED_COLLECTIONS 에 WebhookDeliveries 가 포함되어 있음`
2. `2. exportCompanyData 실행 시 WebhookDeliveries 컬렉션은 백업 대상에서 건너뜀`

### `src/app/api/cron/company-purge/route.integrations.test.ts`
1. `1. 대상 회사의 키 2개와 설정 1개를 삭제하고, 다른 회사 키는 0개 삭제`
2. `2. 키 삭제가 throw -> PURGED 쓰기 0`

---

## 3. verify 실행 결과 (끝 10줄)

```text
Test Files  11 passed (11)
      Tests  51 passed (51)
   Start at  15:56:37
   Duration  1.93s (transform 721ms, setup 0ms, import 10.23s, tests 220ms, environment 2ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```
