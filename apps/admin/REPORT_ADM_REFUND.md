# C3 ADM-REFUND 구현 보고서 (Attempt 2)

## 설계 대 구현 대조
| 항목 | 설계 (PAYMENTS_POLICY_DESIGN_20261006.md §7 C3) | 구현 | 상태 |
|---|---|---|---|
| 1. refundModules | `qms` 허용목록 추가 | `src/lib/billing/refundModules.ts`에 `qms` 추가 완료 | PASS |
| 2. subscriptionRefundPlan | charge_kind 별 되돌림 로직 | `subscriptionRefundPlan.ts`: INITIAL(모듈 회수·만료), MID_TERM(추가 모듈만 회수·좌석 복귀), RENEWAL/SAME_CONFIG(만료일 되돌림·과거면 EXPIRED) | PASS |
| 3. subscriptionRefund 파일 분할 | 200줄 이하 분할(approve, reject, auto) | `subscriptionRefundTypes.ts`(40줄), `subscriptionRefundApprove.ts`(171줄), `subscriptionRefundReject.ts`(72줄), `subscriptionRefundAuto.ts`(35줄), `subscriptionRefund.ts`(39줄) 재수출 및 `listSubscriptionRefundRequests` 유지 | PASS |
| 4. 수동 환불 라우트 | MID_TERM added_modules 회수, billing 필드 정리 | `src/app/api/admin/refund/route.ts`(195줄) 정리, `src/app/api/admin/refund/route.billing.test.ts`(146줄) 검증 | PASS |
| 5. refundRequiredStatuses | 3개 상태 추가 | `PAID_AFTER_FAILED_REFUND_REQUIRED`, `UNMATCHED_PAID_REVIEW_REQUIRED`, `RENEWAL_APPLY_FAILED_REVIEW_REQUIRED` | PASS |
| 6. 테스트 변형 입력 11종 | 설계 §7 C3 변형 입력 전수 검증 | `subscriptionRefund.approve.test.ts`(193줄, 6건), `subscriptionRefund.reject.test.ts`(145줄, 6건), `subscriptionRefund.auto.test.ts`(150줄, 5건), `route.billing.test.ts`(146줄, 3건), `route.test.ts`(90줄, 7건) | PASS |
| 7. 엄격 tx 및 거절 경로 단언 | reads-before-writes, 0 writes, 0 PG | 엄격 tx 목(`src/lib/testing/strictTx.ts`) 적용, 거절 시 write 0/PG 0 단언, `set()` 데이터 점(.) 키·undefined 없음 단언 헬퍼 탑재 | PASS |
| 8. 200줄 래칫 (line-guard) | 모든 신규/수정 파일 <= 200줄 | 200줄 초과 파일 개수 26개 (기준선 26개와 일치, 위반 0) | PASS |

## verify 결과 (끝 10줄)
```
> cobil-admin@1.1.4 typecheck
> tsc --noEmit

 RUN  v4.1.10 A:/안티그래비티/코빌원/COBIL-admin-c3

 Test Files  10 passed (10)
      Tests  65 passed (65)
   Duration  1.03s (transform 619ms, setup 0ms, import 3.54s, tests 128ms, environment 1ms)

[line-guard] 현재 200줄 초과 파일 개수: 26 (기준선: 26)
[line-guard] 통과: 200줄 초과 파일 개수가 기준선과 일치합니다.
```
