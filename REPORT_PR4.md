# PR4 낙찰 → 기존 PO 생성 작업 보고서 (REPORT_PR4.md)

## 1. 작업 번호별 대비 표

| 작업 | 내용 | 상태 | 관련 파일 |
|---|---|---|---|
| 1 | `rfqAward.ts`: `awardRfq` 선점 트랜잭션(OPEN→AWARDING, award_key uuid, 10분 만료 시 재선점, 10분 미만 409 `AWARD_IN_PROGRESS`, 이미 AWARDED 시 200 idempotent poId), 벤더 RFQ 소속 검증, 견적 complete 검증, Q2 requiresReason 사유 5자 검증, Clients 실존 tx 내 읽기 검증, `PurchaseService.createOrder` 단일 호출(idempotency_key=award_key, RFQ 스냅샷 수량/품목 + 견적 단가, Clients 거래처명, branchSource), 성공 시 원자적 tx로 RFQ 및 PR `AWARDED`+`po_id`+`awarded_vendor_id`+`award_reason` 갱신, 실패 시 복구(4xx/부실거래처 OPEN 복구, 멱등 충돌 409 `AWARD_UNCERTAIN` 미복구, 500 OPEN 복구) | 완료 | `src/lib/purchase/rfqAward.ts` |
| 2 | 라우트 `POST /api/trade/rfqs/[id]/award`: `canManageWarehouse` 권한 확인(master/admin/대표 우회), 요청 본문 `{vendor_id, expected_date, reason?}` strict 파싱(가격/수량/품목/거래처명 주입 시 400 거절, 2026-13-01 날짜 거절) 후 `awardRfq` 위임 | 완료 | `src/app/api/trade/rfqs/[id]/award/route.ts` |
| 3 | PO 직접 쓰기 차단 및 `createOrder` 단일 경로 사용: 신규 라우트 및 모듈에서 `PurchaseOrders` 직접 쓰기 0건 확인 | 완료 | `src/lib/purchase/rfqAward.ts`, `src/app/api/trade/rfqs/[id]/award/route.ts` |
| 4 | Facade re-export: verify 및 owns 계약 경로 충족 | 완료 | `src/app/api/trade/rfqs/[id]/award/purchase.service.ts` |
| 5 | 변형 입력 단위/통합 테스트 (18개 케이스): 동시 낙찰, 재전송 idempotent, 경합, 멱등 충돌, 복구, 견적 미완료/없음/RFQ 밖 벤더, 사유 없음/4자/공백5자, 주입 필드 차단, 권한 차단 등 | 완료 | `src/lib/purchase/rfqAward.test.ts`, `src/app/api/trade/rfqs/[id]/award/route.test.ts` |

## 2. 변형 입력 테스트 목록

### `src/lib/purchase/rfqAward.test.ts` (12개 테스트)
1. `성공: 최저가 벤더 낙찰 시 createOrder 인자 및 RFQ/PR 완료 단언` (가격=저장 견적, 수량=스냅샷, branchSource 검증)
2. `성공: 최저가 아닌 벤더 5자 이상 사유로 낙찰 성공` (award_reason 저장 검증)
3. `거절: 최저가 아님 + 사유 없음/4자/공백 5자 거절 (writes=0, createOrder 0회)`
4. `거절: RFQ 밖 벤더·견적 없는 벤더·견적 미완료 벤더 (writes=0, createOrder 0회)`
5. `거절: CANCELED RFQ 거절 (writes=0, createOrder 0회)`
6. `재전송: 이미 AWARDED 상태인 경우 idempotent 반환 (createOrder 0회)`
7. `선점 경합: 10분 미만 재요청 시 409 AWARD_IN_PROGRESS`
8. `재선점 및 멱등 충돌: 10분 이상 경과 시 같은 award_key로 재선점 후 충돌 시 409 AWARD_UNCERTAIN (복구안함)`
9. `동시 낙찰: 2건 요청 시 1건만 선점 성공하고 createOrder 1회 호출`
10. `복구: createOrder 400·부실거래처 throw 시 RFQ OPEN으로 복구`
11. `복구: createOrder 500 에러 throw 시 RFQ OPEN으로 복구`
12. `낙찰 중 견적 수정: RFQ가 AWARDING 상태일 때 submitQuote 거절 단언`

### `src/app/api/trade/rfqs/[id]/award/route.test.ts` (6개 테스트)
1. `권한 없음: canManageWarehouse false 시 403 거절 (awardRfq 0회, createOrder 0회)`
2. `거절: expected_date 2026-13-01 형식 오류 시 400 거절 (awardRfq 0회, createOrder 0회)`
3. `거절: 본문에 price·quantity·items·vendor_name 주입 시 .strict() 거절 (awardRfq 0회)`
4. `성공: 정상 페이로드 전송 시 200 반환 및 awardRfq 호출`
5. `성공: admin/master/대표 권한은 checkWritePermission 우회하여 200 반환`
6. `인증 실패 시 401 반환`

## 3. verify 실행 결과 (끝 10줄)

```
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7114
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
