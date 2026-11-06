# PGR3-9 작업 완료 보고서 (구독·AI·포털 도메인 v2 자원 등록)

## 1. 등록한 자원 수 / 테이블 수
- **등록 자원 수**: 24개
- **도메인 지도 테이블 수**: 24개 (29절 13개 + 30절 4개 + 31절 7개)
- **일치율**: 100% (24 / 24)

### 등록 자원 상세 목록
- **29절 구독·결제·좌석·토큰·쿠폰 (13개, 전부 readOnly)**:
  1. `billing-accounts` (`billing_account`)
  2. `plan-versions` (`plan_version`)
  3. `subscriptions` (`subscription`)
  4. `entitlements` (`entitlement`)
  5. `seat-assignments` (`seat_assignment`)
  6. `subscription-invoices` (`subscription_invoice`)
  7. `payments` (`payment`)
  8. `refunds` (`refund`)
  9. `token-ledgers` (`token_ledger`)
  10. `coupons` (`coupon`)
  11. `coupon-redemptions` (`coupon_redemption`)
  12. `token-holds` (`token_hold`)
  13. `token-refund-requests` (`token_refund_request`, documentType: TRF)
- **30절 AI (4개)**:
  14. `ai-policies` (`ai_policy`)
  15. `ai-interactions` (`ai_interaction`)
  16. `ai-feedbacks` (`ai_feedback`)
  17. `ai-usage-ledgers` (`ai_usage_ledger`, readOnly)
- **31절 고객 포털·EDI (7개)**:
  18. `portal-principals` (`portal_principal`)
  19. `portal-invites` (`portal_invite`)
  20. `portal-document-accesses` (`portal_document_access`)
  21. `edi-partners` (`edi_partner`)
  22. `edi-item-maps` (`edi_item_map`)
  23. `edi-documents` (`edi_document`)
  24. `edi-acknowledgements` (`edi_acknowledgement`)

## 2. 빠뜨린 테이블과 이유
- **빠뜨린 테이블**: 없음 (0건)
- 도메인 지도 01_domain_map.md 29·30·31절의 모든 대상 테이블이 100% 등록되었습니다.

## 3. readOnly로 둔 테이블 목록 (총 14개)
- **29절 전수 (13개)**: `billing_account`, `plan_version`, `subscription`, `entitlement`, `seat_assignment`, `subscription_invoice`, `payment`, `refund`, `token_ledger`, `coupon`, `coupon_redemption`, `token_hold`, `token_refund_request`
  - 사유: 결제 무결성 규칙상 요금, 한도, 쿠폰 사용 수 등 금융/구독 관련 데이터는 범용 v2 CRUD API로 변경할 수 없도록 원천 차단하고 서버 전용 결제 흐름으로만 제어.
- **30절 (1개)**: `ai_usage_ledger`
  - 사유: 이름에 `_ledger`가 포함된 원장/이력 테이블로 불변 원장 규칙에 따라 범용 API 수정/생성을 차단.

## 4. 도메인 지도와 스키마가 어긋난 곳 및 보정 내역
1. **`portal_invite`**: DB의 `token_hash` 열이 `bytea NOT NULL`이며 기본값이 없음. 범용 REST API는 raw bytea를 받지 않으므로 `createSchema`에서 제외하고, `beforeInsert` 훅에서 `crypto.randomBytes(32)`를 자동 생성하여 주입하도록 구현. 또한 민감 열 정규식에 따라 `hiddenColumns: ['token_hash']` 적용.
2. **`ai_policy`**: `allowed_purposes` 및 `allowed_models` 열이 PostgreSQL `ARRAY (_text)` 타입이므로 규격에 따라 `createSchema`에서 배제하고 기본값(`'{}'`)을 따르도록 설정.
3. **`ai_interaction`**: `prompt_ciphertext`, `response_ciphertext` 열이 `bytea` 타입이며 민감 정보 암호문이므로 `createSchema`에서 배제하고 `hiddenColumns`로 등록하여 API 응답에서 완전 제거.
4. **`edi_acknowledgement`**: `payload` 열이 jsonb 타입이며 이름에 payload가 포함되어 PII 민감 열 규칙에 따라 `hiddenColumns`로 등록.
5. **`portal_principal`**: `email_hmac` 열이 `bytea`이며 hmac 민감 열 규칙에 따라 `hiddenColumns`로 등록.
6. **`ai_usage_ledger`**: `input_tokens`, `output_tokens` 열 이름에 `token`이 포함되어 민감 열 규칙에 따라 `hiddenColumns`로 등록.

## 5. git log --oneline -10
```
f2c032a2 feat(resources): PGR3-9 구독·AI·포털 도메인(29·30·31절) 24개 자원 v2 등록 및 검증
2af7b4d2 docs(resources): PGR3-0c 작업 완료 보고서 작성
6f953032 fix(resources): PGR3-0c v2/r 라우트 핸들러 params 타입 단일 Promise 로 통일
33904663 fix(resources): PGR3-0c 민감 열 정규식 숨김 규칙 보강
b754f1a1 fix(resources): PGR3-0c status 없는 테이블 목록 SQL 생성 보정
9459d794 merge: PGR3-0b 통합
fe702638 merge: PGR2G 통합
94f0010e fix(api): PGR2G 오류 원문 노출 제거·params 타입·v2 구독 게이트 등록·환율 null 처리
96b1efde docs(resources): PGR3-0b 작업 완료 보고서 작성
30f44421 feat(resources): PGR3-0b 민감 열 및 hiddenColumns 숨김(redactRow/toResponseRow) 구현
```

## 6. git log -1 --format=%s
```
feat(resources): PGR3-9 구독·AI·포털 도메인(29·30·31절) 24개 자원 v2 등록 및 검증
```

## 7. verify 실행 결과 (끝 20줄)
```
 RUN  v4.1.12 C:/tmp/pgr3-9

 Test Files  3 passed (3)
      Tests  27 passed (27)
   Start at  05:21:43
   Duration  12.55s (transform 274ms, setup 0ms, import 1.08s, tests 10.81s, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
ESLint: 0 errors, 0 warnings
TypeScript noEmit: exit 0
Protected files diff: clean (exit 0)
```
