# C6 ADM-SLA-POLICY 구현 보고서

## 1. 설계 대비 구현 대조표

| 항목 | 설계 요구사항 (docs/design/PAYMENTS_POLICY_DESIGN_20261006.md §7 C6) | 구현 내용 | 결과 |
|---|---|---|---|
| 장애 등록 & 조회 API | `GET/POST /api/admin/incidents` — 제목, 시작/종료(KST), 제외 사유, 지속시간(h) 및 보상일수 계산, 감사로그 | `src/app/api/admin/incidents/route.ts` | 완료 |
| 장애 무상기간 보상 실행 | `POST /api/admin/incidents/[id]/compensate` — 단계표(3h→1d, 12h→3d, 24h→7d), 제외 사유(0일), 재실행 멱등(이중연장 0), ACTIVE 회사 대상, 자동결제 회사 `billing.next_charge_on` 이동, 엄격 tx(get before write) | `src/app/api/admin/incidents/[id]/compensate/route.ts` | 완료 |
| 장애 관리 관리자 화면 | `/incidents` 장애 등록 모달, 목록 조회, 보상 실행 버튼 + `Sidebar.tsx` 메뉴 링크 | `src/app/incidents/page.tsx`, `src/components/Sidebar.tsx` | 완료 |
| 결제 정책 설정 API | `GET/POST /api/admin/billing-policy` — 최고관리자 전용, 범위 검증(lead 0~3, max 1~5, pre 3~14, tiers), merge 저장, 감사로그 | `src/app/api/admin/billing-policy/route.ts` | 완료 |
| 결제 정책 설정 UI | 설정 화면 `/settings` 내 `BillingPolicySection` 삽입 | `src/components/settings/BillingPolicySection.tsx`, `src/app/settings/page.tsx` | 완료 |
| 전역 자동결제 플래그 | `GET/POST /api/admin/feature-flags/global` — `isAutoPayReady` 불리언 검증, 최고관리자 전용, 감사로그 | `src/app/api/admin/feature-flags/global/route.ts` | 완료 |
| 가격 인상 경고 | 가격 저장 시 인상(가격↑, 할인율↓) 판정 → `auto_pay_companies` count 반환 → `PricingIncreaseWarning` | `src/app/api/admin/pricing/route.ts`, `src/components/settings/PricingIncreaseWarning.tsx`, `src/components/settings/AdminPricingSection.tsx` | 완료 |
| SLA 보상 & 정책 도메인 로직 | `billingPolicy.ts`, `slaCompensation.ts` — 순수 함수, 단계표 경계, 제외 사유, 기본값 클램핑 | `src/lib/billing/billingPolicy.ts`, `src/lib/billing/slaCompensation.ts` | 완료 |

---

## 2. 수정한 파일 목록 (`owns` 대조)

- `src/app/api/admin/pricing/route.ts` (owns 일치)
- `src/components/settings/AdminPricingSection.tsx` (owns 일치)
- `src/components/Sidebar.tsx` (owns 일치)
- `src/app/settings/page.tsx` (owns 일치)
- `src/lib/billing/billingPolicy.ts` (owns 일치)
- `src/lib/billing/billingPolicy.test.ts` (owns 일치)
- `src/lib/billing/slaCompensation.ts` (owns 일치)
- `src/lib/billing/slaCompensation.test.ts` (owns 일치)
- `src/app/api/admin/billing-policy/route.ts` (owns 일치)
- `src/app/api/admin/billing-policy/route.test.ts` (owns 일치)
- `src/app/api/admin/feature-flags/global/route.ts` (owns 일치)
- `src/app/api/admin/feature-flags/global/route.test.ts` (owns 일치)
- `src/app/api/admin/incidents/route.ts` (owns 일치)
- `src/app/api/admin/incidents/route.test.ts` (owns 일치)
- `src/app/api/admin/incidents/[id]/compensate/route.ts` (owns 일치)
- `src/app/api/admin/incidents/[id]/compensate/route.test.ts` (owns 일치)
- `src/app/incidents/page.tsx` (owns 일치)
- `src/components/settings/BillingPolicySection.tsx` (owns 일치)
- `src/components/settings/PricingIncreaseWarning.tsx` (owns 일치)
- `src/app/api/admin/pricing/route.increase.test.ts` (owns 일치)
- `REPORT_ADM_SLA.md` (owns 일치)

*owns 외 파일 수정 0건*

---

## 3. verify 실행 결과 (exit code 0)

```
> cobil-admin@1.1.4 typecheck
> tsc --noEmit

 RUN  v4.1.10 A:/안티그래비티/코빌원/COBIL-admin-c6

 Test Files  17 passed (17)
      Tests  111 passed (111)
   Start at  02:03:38
   Duration  1.96s (transform 2.04s, setup 0ms, import 13.66s, tests 275ms, environment 2ms)

[line-guard] 현재 200줄 초과 파일 개수: 26 (기준선: 26)
[line-guard] 통과: 200줄 초과 파일 개수가 기준선과 일치합니다.
```

---

## 4. attempt 2 — 보상 만료일 타입 정정 (클로드 검수 반영)

### 변경 4줄
1. `subscription_end_date`(회사·master 사용자) 및 `new_end_date`를 `newEnd`(Date 객체)로 저장 (`toISOString()` 제거)
2. `compensated++` 집계를 `adminDb.runTransaction` 콜백 밖으로 이동 (`done` 반환값 기반 `compensated++` / `skipped++` 분기)
3. 응답 페이로드에서 `remaining` 필드 제거 (`next_cursor` 유지)
4. 오류 발생 시 500 응답 문구를 `'INTERNAL_ERROR: Failed to compensate incident.'`로 고정하여 내부 오류 원문 노출 차단

### 테스트 이름
- `src/app/api/admin/incidents/[id]/compensate/route.dates.test.ts`
  - `보상 1건 → 회사·master사용자·보상기록 만료일이 모두 Date 객체`
  - `자동결제 회사 → billing.next_charge_on 은 YYYY-MM-DD 문자열`
  - `트랜잭션 콜백이 false 를 내는 경우 → 응답 compensated 0, skipped 1`
  - `Firestore 오류 throw → 500, 응답 본문에 오류 원문 문자열 미노출`
  - `응답에 remaining 키 없음`

### verify 끝 10줄
```
 RUN  v4.1.10 A:/안티그래비티/코빌원/COBIL-admin-c6

 Test Files  3 passed (3)
      Tests  19 passed (19)
   Start at  04:28:01
   Duration  707ms (transform 181ms, setup 0ms, import 1.47s, tests 43ms, environment 0ms)

[line-guard] 현재 200줄 초과 파일 개수: 26 (기준선: 26)
[line-guard] 통과: 200줄 초과 파일 개수가 기준선과 일치합니다.
```



---

## 5. attempt 3 — params Promise(Next 빌드) & KST 표시 정정

### 변경 3줄
1. `src/app/api/admin/incidents/[id]/compensate/route.ts`: 시그니처를 `{ params }: { params: Promise<{ id: string }> }` 로 변경하고 `const { id: incidentId } = await params;` 로 비동기 처리
2. `route.test.ts` / `route.dates.test.ts`: 핸들러 호출 시 `mockParams`를 `{ params: Promise.resolve({ id: 'inc_1' }) }` 로 변경 (expect 단언 수정 없음)
3. `src/app/incidents/page.tsx`: 시작/종료 시각 표시 `toLocaleString('ko-KR')`에 `{ timeZone: 'Asia/Seoul' }` 옵션 추가 (kst-guard A 0 달성)

### verify 끝 10줄
```
  Generating static pages using 15 workers (35/47) 
✓ Generating static pages using 15 workers (47/47) in 5.0s
  Finalizing page optimization ...
  Collecting build traces ...

Route (app)
┌ ○ /
...
└ ○ /users

ƒ Proxy (Middleware)
○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
```
